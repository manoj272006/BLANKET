"""Delivery tracking handlers including shelter receipt confirmation."""

from __future__ import annotations

import uuid
from typing import Any, Dict

from audit import build_activity_log, record_activity
from auth import require_role
from config import DELIVERY_STATUSES, DELIVERY_TRANSITIONS, ROLE_ADMIN, ROLE_SHELTER, ROLE_VOLUNTEER
from responses import ConflictError, ForbiddenError, NotFoundError, ValidationError, ok, paginate_list, parse_json_body, parse_pagination, utc_now_iso
from s3_service import create_download_url
from sync import sync_donations_for_inventory
from validation import optional_str, require_enum, require_str, validate_safe_id


def _attach_delivery_proof(delivery: Dict[str, Any]) -> Dict[str, Any]:
    out = dict(delivery)
    if delivery.get("delivery_proof_key"):
        out["delivery_proof_url"] = create_download_url(delivery["delivery_proof_key"])
    return out


def handle_list_deliveries(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN, ROLE_VOLUNTEER, ROLE_SHELTER})
    query = event.get("queryStringParameters") or {}
    limit, cursor = parse_pagination(query)
    status_filter = query.get("status") or None
    if status_filter and status_filter not in DELIVERY_STATUSES:
        raise ValidationError("Invalid delivery status filter.")

    role = user["role"]
    if role == ROLE_ADMIN:
        items = store.list_deliveries(status=status_filter)
    elif role == ROLE_VOLUNTEER:
        items = store.list_deliveries(volunteer_id=user["user_id"], status=status_filter)
    else:
        shelters = store.list_shelters(owner_id=user["user_id"])
        items = []
        for s in shelters:
            items.extend(store.list_deliveries(shelter_id=s["shelter_id"], status=status_filter))
        items.sort(key=lambda x: x.get("created_at", ""), reverse=True)

    page, meta = paginate_list(items, limit, cursor)
    return ok([_attach_delivery_proof(i) for i in page], meta=meta, origin=origin)


def handle_get_delivery(delivery_id: str, user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    validate_safe_id(delivery_id, "delivery ID")
    delivery = store.get_delivery(delivery_id)
    if not delivery:
        raise NotFoundError("Delivery not found.")

    role = user["role"]
    if role == ROLE_VOLUNTEER and delivery.get("volunteer_id") != user["user_id"]:
        raise ForbiddenError("You can only view deliveries assigned to you.")
    if role == ROLE_SHELTER and delivery.get("owner_id") != user["user_id"]:
        raise ForbiddenError("You can only view deliveries for your shelter.")
    require_role(user, {ROLE_ADMIN, ROLE_VOLUNTEER, ROLE_SHELTER})
    return ok(_attach_delivery_proof(delivery), origin=origin)


def handle_update_delivery_status(delivery_id: str, event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN, ROLE_VOLUNTEER, ROLE_SHELTER})
    validate_safe_id(delivery_id, "delivery ID")
    body = parse_json_body(event)
    new_status = require_enum(body, "status", DELIVERY_STATUSES)
    note = optional_str(body, "note", max_len=300)

    delivery = store.get_delivery(delivery_id)
    if not delivery:
        raise NotFoundError("Delivery not found.")

    role = user["role"]
    if role == ROLE_SHELTER:
        if delivery.get("owner_id") != user["user_id"]:
            raise ForbiddenError("You can only update deliveries for your own shelter.")
        if new_status not in {"Confirmed", "Cancelled"}:
            raise ForbiddenError("Shelters can only confirm receipt or cancel an in-flight delivery.")
    elif role == ROLE_VOLUNTEER:
        if delivery.get("volunteer_id") != user["user_id"]:
            raise ForbiddenError("You can only update deliveries assigned to you.")
        if new_status not in {"In Transit", "Delivered"}:
            raise ForbiddenError("Volunteers can only update deliveries to In Transit or Delivered.")

    current_status = delivery.get("status", "Scheduled")
    if new_status == current_status:
        return ok(_attach_delivery_proof(delivery), origin=origin)
    if new_status not in DELIVERY_TRANSITIONS.get(current_status, set()):
        raise ConflictError(f"Cannot transition delivery from '{current_status}' to '{new_status}'.")

    # Mid-route cancellation: atomically return reserved stock back to inventory,
    # decrement the supply request's fulfilled quantity, and cancel the volunteer task.
    if new_status == "Cancelled":
        qty = int(delivery.get("quantity", 0))
        req_id = delivery.get("request_id", "")
        inv_id = delivery.get("inventory_id", "")
        task_id = delivery.get("task_id", "")
        req = store.get_request(req_id) if req_id else None
        new_fq = max(0, int((req or {}).get("fulfilled_quantity", 0)) - qty)
        req_qty = int((req or {}).get("quantity", 0))
        if new_fq == 0:
            new_req_status = "Approved"
        elif new_fq < req_qty:
            new_req_status = "Partially Fulfilled"
        else:
            new_req_status = "Fulfilled"

        reason = note or f"Cancelled mid-route by {user['name']}; {qty} returned to inventory."
        log_entry = build_activity_log(
            actor=user,
            action="DELIVERY_CANCELLED_STOCK_RETURNED",
            entity_type="Delivery",
            entity_id=delivery_id,
            summary=f"{user['name']} cancelled delivery {delivery_id}; returned {qty} {delivery.get('category', '')} to inventory.",
            metadata={"inventory_id": inv_id, "request_id": req_id, "task_id": task_id, "quantity_returned": qty, "reason": reason},
        )
        store.cancel_delivery_and_return_stock_atomic(
            delivery_id=delivery_id,
            expected_delivery_status=current_status,
            inventory_id=inv_id,
            request_id=req_id,
            task_id=task_id,
            quantity=qty,
            new_fulfilled_qty=new_fq,
            new_request_status=new_req_status,
            reason=reason,
            activity_log=log_entry,
        )
        if inv_id:
            sync_donations_for_inventory(
                store,
                inventory_id=inv_id,
                actor_name=user["name"],
                shelter_name=delivery.get("shelter_name", ""),
                note=f"Allocation cancelled; {qty} returned to inventory.",
                allow_revert=True,
            )
        cancelled = store.get_delivery(delivery_id) or {**delivery, "status": "Cancelled"}
        return ok(_attach_delivery_proof(cancelled), origin=origin)

    updates: Dict[str, Any] = {"status": new_status}
    if note:
        updates["notes"] = note
    now = utc_now_iso()
    if new_status == "Delivered":
        updates["delivered_at"] = now
    if new_status == "Confirmed":
        updates["confirmed_at"] = now
        updates["confirmed_by"] = user["name"]

    updated = store.update_delivery(delivery_id, updates, expected_status=current_status)

    # When shelter confirms receipt, move allocated_quantity -> delivered_quantity in inventory
    if new_status == "Confirmed" and delivery.get("inventory_id"):
        qty = int(delivery.get("quantity", 0))
        if qty > 0:
            try:
                store.adjust_inventory(
                    delivery["inventory_id"],
                    allocated_delta=-qty,
                    delivered_delta=qty,
                )
            except ConflictError:
                pass

    if new_status in {"Delivered", "Confirmed"} and delivery.get("inventory_id"):
        sync_donations_for_inventory(
            store,
            inventory_id=delivery["inventory_id"],
            actor_name=user["name"],
            shelter_name=delivery.get("shelter_name", ""),
            note=note or (
                f"Receipt confirmed by {delivery.get('shelter_name', 'shelter')}."
                if new_status == "Confirmed"
                else f"Delivered to {delivery.get('shelter_name', 'shelter')}."
            ),
        )

    record_activity(
        store,
        actor=user,
        action=f"DELIVERY_{new_status.upper().replace(' ', '_')}",
        entity_type="Delivery",
        entity_id=delivery_id,
        summary=f"{user['name']} marked delivery {delivery_id} as {new_status}.",
        metadata={"note": note, "shelter_name": delivery.get("shelter_name", "")},
    )
    return ok(_attach_delivery_proof(updated), origin=origin)


def handle_send_thank_you(delivery_id: str, event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    """Allow a partner shelter (or admin) to send a thank-you message to linked donor(s)."""
    require_role(user, {ROLE_SHELTER, ROLE_ADMIN})
    validate_safe_id(delivery_id, "delivery ID")
    body = parse_json_body(event)
    message_text = require_str(body, "message", min_len=2, max_len=500, label="Thank-you message")

    delivery = store.get_delivery(delivery_id)
    if not delivery:
        raise NotFoundError("Delivery not found.")
    if user["role"] == ROLE_SHELTER and delivery.get("owner_id") != user["user_id"]:
        raise ForbiddenError("You can only send thank-you messages for deliveries to your shelter.")
    if delivery.get("status") not in {"Delivered", "Confirmed"}:
        raise ConflictError("Thank-you messages can be sent once a delivery is marked Delivered or Confirmed.")

    now = utc_now_iso()
    msg = {
        "message_id": f"msg_{uuid.uuid4().hex[:12]}",
        "delivery_id": delivery_id,
        "sender_id": user["user_id"],
        "sender_name": user["name"],
        "sender_role": user["role"],
        "shelter_name": delivery.get("shelter_name", "Partner Shelter"),
        "message": message_text,
        "created_at": now,
        "read_by_donor": False,
        "read_by_shelter": True,
    }

    dlv_msgs = list(delivery.get("thank_you_messages") or [])
    dlv_msgs.append(msg)
    updated_dlv = store.update_delivery(delivery_id, {"thank_you_messages": dlv_msgs})

    # Propagate message to linked donations (by delivered_delivery_id or matching inventory_id)
    inv_id = delivery.get("inventory_id", "")
    notified = 0
    for don in store.list_donations():
        linked = (
            don.get("delivered_delivery_id") == delivery_id
            or (inv_id and don.get("inventory_id") == inv_id and don.get("status") in {"Allocated", "Delivered"})
        )
        if not linked:
            continue
        don_msgs = list(don.get("thank_you_messages") or [])
        don_msgs.append(msg)
        store.transition_donation_status(
            don["donation_id"],
            don["status"],
            don["status"],
            extra_updates={"thank_you_messages": don_msgs},
        )
        notified += 1

    record_activity(
        store,
        actor=user,
        action="THANK_YOU_SENT",
        entity_type="Delivery",
        entity_id=delivery_id,
        summary=f"{delivery.get('shelter_name', 'Shelter')} sent a thank-you note to {notified} donor(s).",
        metadata={"delivery_id": delivery_id, "notified_donors": notified},
    )
    return ok({"message": msg, "delivery": _attach_delivery_proof(updated_dlv), "notified_donors": notified}, status_code=201, origin=origin)
