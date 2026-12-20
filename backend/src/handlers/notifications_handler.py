"""Chat/notification handlers for shelter-to-donor thank-you messages and replies."""

from __future__ import annotations

import uuid
from typing import Any, Dict, List

from audit import record_activity
from auth import require_role
from config import ROLE_ADMIN, ROLE_DONOR, ROLE_SHELTER
from responses import ForbiddenError, NotFoundError, ok, parse_json_body, utc_now_iso
from validation import require_str, validate_safe_id


def handle_list_notifications(user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    """Return thank-you message notifications for the signed-in donor or shelter."""
    role = user["role"]
    items: List[Dict[str, Any]] = []

    if role == ROLE_DONOR:
        for don in store.list_donations(donor_id=user["user_id"]):
            for msg in don.get("thank_you_messages") or []:
                if msg.get("sender_role") == ROLE_DONOR:
                    continue
                items.append({
                    **msg,
                    "donation_id": don["donation_id"],
                    "category": don.get("category", ""),
                    "quantity": don.get("quantity", 0),
                    "unread": not bool(msg.get("read_by_donor", False)),
                })
    elif role == ROLE_SHELTER:
        shelters = store.list_shelters(owner_id=user["user_id"])
        for s in shelters:
            for dlv in store.list_deliveries(shelter_id=s["shelter_id"]):
                for msg in dlv.get("thank_you_messages") or []:
                    if msg.get("sender_role") == ROLE_SHELTER:
                        continue
                    items.append({
                        **msg,
                        "delivery_id": dlv["delivery_id"],
                        "request_id": dlv.get("request_id", ""),
                        "category": dlv.get("category", ""),
                        "quantity": dlv.get("quantity", 0),
                        "unread": not bool(msg.get("read_by_shelter", False)),
                    })
    elif role == ROLE_ADMIN:
        for dlv in store.list_deliveries():
            for msg in dlv.get("thank_you_messages") or []:
                items.append({
                    **msg,
                    "delivery_id": dlv["delivery_id"],
                    "request_id": dlv.get("request_id", ""),
                    "category": dlv.get("category", ""),
                    "quantity": dlv.get("quantity", 0),
                    "unread": False,
                })

    items.sort(key=lambda x: x.get("created_at", ""), reverse=True)
    unread_count = sum(1 for i in items if i.get("unread"))
    return ok({"items": items[:30], "unread_count": unread_count}, origin=origin)


def handle_mark_notifications_read(user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    """Mark all thank-you message notifications read for the signed-in donor or shelter."""
    role = user["role"]
    updated = 0

    if role == ROLE_DONOR:
        for don in store.list_donations(donor_id=user["user_id"]):
            msgs = list(don.get("thank_you_messages") or [])
            changed = False
            new_msgs = []
            for m in msgs:
                if m.get("sender_role") != ROLE_DONOR and not m.get("read_by_donor", False):
                    new_msgs.append({**m, "read_by_donor": True})
                    changed = True
                    updated += 1
                else:
                    new_msgs.append(m)
            if changed:
                store.transition_donation_status(
                    don["donation_id"],
                    don["status"],
                    don["status"],
                    extra_updates={"thank_you_messages": new_msgs},
                )
    elif role == ROLE_SHELTER:
        for s in store.list_shelters(owner_id=user["user_id"]):
            for dlv in store.list_deliveries(shelter_id=s["shelter_id"]):
                msgs = list(dlv.get("thank_you_messages") or [])
                changed = False
                new_msgs = []
                for m in msgs:
                    if m.get("sender_role") != ROLE_SHELTER and not m.get("read_by_shelter", False):
                        new_msgs.append({**m, "read_by_shelter": True})
                        changed = True
                        updated += 1
                    else:
                        new_msgs.append(m)
                if changed:
                    store.update_delivery(dlv["delivery_id"], {"thank_you_messages": new_msgs})

    return ok({"marked_read": updated}, origin=origin)


def handle_donor_reply(donation_id: str, event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    """Allow a donor to reply to a shelter's thank-you message."""
    require_role(user, {ROLE_DONOR, ROLE_ADMIN})
    validate_safe_id(donation_id, "donation ID")
    body = parse_json_body(event)
    message_text = require_str(body, "message", min_len=2, max_len=500, label="Reply message")

    don = store.get_donation(donation_id)
    if not don:
        raise NotFoundError("Donation not found.")
    if user["role"] == ROLE_DONOR and don.get("donor_id") != user["user_id"]:
        raise ForbiddenError("You can only reply on your own donations.")

    now = utc_now_iso()
    dlv_id = don.get("delivered_delivery_id", "")
    msg = {
        "message_id": f"msg_{uuid.uuid4().hex[:12]}",
        "delivery_id": dlv_id,
        "donation_id": donation_id,
        "sender_id": user["user_id"],
        "sender_name": user["name"],
        "sender_role": user["role"],
        "shelter_name": don.get("delivered_shelter_name", "Partner Shelter"),
        "message": message_text,
        "created_at": now,
        "read_by_donor": True,
        "read_by_shelter": False,
    }

    don_msgs = list(don.get("thank_you_messages") or [])
    don_msgs.append(msg)
    store.transition_donation_status(
        donation_id,
        don["status"],
        don["status"],
        extra_updates={"thank_you_messages": don_msgs},
    )

    if dlv_id:
        dlv = store.get_delivery(dlv_id)
        if dlv:
            dlv_msgs = list(dlv.get("thank_you_messages") or [])
            dlv_msgs.append(msg)
            store.update_delivery(dlv_id, {"thank_you_messages": dlv_msgs})

    record_activity(
        store,
        actor=user,
        action="DONOR_REPLIED",
        entity_type="Donation",
        entity_id=donation_id,
        summary=f"{user['name']} replied to {don.get('delivered_shelter_name', 'shelter')}.",
        metadata={"delivery_id": dlv_id},
    )
    return ok({"message": msg}, status_code=201, origin=origin)
