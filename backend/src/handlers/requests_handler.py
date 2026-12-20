"""Supply Request handlers including atomic inventory allocation."""

from __future__ import annotations

import uuid
from typing import Any, Dict

from audit import build_activity_log, record_activity
from auth import require_role
from config import (
    ITEM_CATEGORIES_SET,
    REQUEST_STATUSES,
    REQUEST_TRANSITIONS,
    ROLE_ADMIN,
    ROLE_SHELTER,
    URGENCY_LEVELS_SET,
)
from responses import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
    ok,
    paginate_list,
    parse_json_body,
    parse_pagination,
    utc_now_iso,
)
from sync import sync_donations_for_inventory
from s3_service import create_download_url
from validation import optional_str, require_enum, require_int, require_str, validate_safe_id


def _resolve_shelter_for_user(user: Dict[str, Any], store: Any, requested_shelter_id: str | None = None) -> Dict[str, Any]:
    if user["role"] == ROLE_ADMIN and requested_shelter_id:
        shelter = store.get_shelter(requested_shelter_id)
        if not shelter:
            raise NotFoundError("Shelter not found.")
        return shelter

    shelters = store.list_shelters(owner_id=user["user_id"])
    if requested_shelter_id:
        match = next((s for s in shelters if s["shelter_id"] == requested_shelter_id), None)
        if not match:
            raise ForbiddenError("You can only submit requests for your own shelter.")
        return match
    if not shelters:
        raise ValidationError("Please complete your shelter profile before submitting a supply request.")
    return shelters[0]


def handle_create_request(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_SHELTER, ROLE_ADMIN})
    body = parse_json_body(event)
    shelter = _resolve_shelter_for_user(user, store, body.get("shelter_id"))

    category = require_enum(body, "category", ITEM_CATEGORIES_SET)
    quantity = require_int(body, "quantity", min_val=1, max_val=10000)
    urgency = require_enum(body, "urgency", URGENCY_LEVELS_SET) if "urgency" in body else "Medium"
    notes = optional_str(body, "notes", max_len=500)
    needed_by = optional_str(body, "needed_by", max_len=40)

    now = utc_now_iso()
    request_id = f"req_{uuid.uuid4().hex[:12]}"
    req = {
        "request_id": request_id,
        "owner_id": shelter["owner_id"],
        "shelter_id": shelter["shelter_id"],
        "shelter_name": shelter["name"],
        "shelter_address": f"{shelter.get('address', '')}, {shelter.get('city', '')}".strip(", "),
        "contact_phone": shelter.get("phone", ""),
        "category": category,
        "quantity": quantity,
        "fulfilled_quantity": 0,
        "urgency": urgency,
        "needed_by": needed_by,
        "notes": notes,
        "status": "Pending",
        "created_at": now,
        "updated_at": now,
    }
    created = store.put_request(req)
    record_activity(
        store,
        actor=user,
        action="REQUEST_CREATED",
        entity_type="SupplyRequest",
        entity_id=request_id,
        summary=f"{shelter['name']} requested {quantity} {category} ({urgency} urgency).",
        metadata={"category": category, "quantity": quantity, "urgency": urgency},
    )
    return ok(created, status_code=201, origin=origin)


def handle_list_requests(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN, ROLE_SHELTER})
    query = event.get("queryStringParameters") or {}
    limit, cursor = parse_pagination(query)
    status_filter = query.get("status") or None
    if status_filter and status_filter not in REQUEST_STATUSES:
        raise ValidationError("Invalid supply request status filter.")

    if user["role"] == ROLE_SHELTER:
        shelters = store.list_shelters(owner_id=user["user_id"])
        items = []
        for s in shelters:
            items.extend(store.list_requests(shelter_id=s["shelter_id"], status=status_filter))
        items.sort(key=lambda x: x.get("created_at", ""), reverse=True)
    else:
        items = store.list_requests(status=status_filter)

    page, meta = paginate_list(items, limit, cursor)
    return ok(page, meta=meta, origin=origin)


def handle_get_request(request_id: str, user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    validate_safe_id(request_id, "request ID")
    req = store.get_request(request_id)
    if not req:
        raise NotFoundError("Supply request not found.")
    if user["role"] == ROLE_SHELTER and req.get("owner_id") != user["user_id"]:
        raise ForbiddenError("You can only view your own shelter requests.")
    require_role(user, {ROLE_ADMIN, ROLE_SHELTER})

    deliveries = [
        {**d, "delivery_proof_url": create_download_url(d["delivery_proof_key"])} if d.get("delivery_proof_key") else d
        for d in store.list_deliveries(shelter_id=req["shelter_id"])
        if d.get("request_id") == request_id
    ]
    return ok({**req, "deliveries": deliveries}, origin=origin)


def handle_update_request_status(request_id: str, event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN})
    validate_safe_id(request_id, "request ID")
    body = parse_json_body(event)
    new_status = require_enum(body, "status", REQUEST_STATUSES)
    note = optional_str(body, "note", max_len=300)

    req = store.get_request(request_id)
    if not req:
        raise NotFoundError("Supply request not found.")
    current_status = req.get("status", "Pending")
    if new_status == current_status:
        return ok(req, origin=origin)

    if new_status not in REQUEST_TRANSITIONS.get(current_status, set()):
        raise ConflictError(f"Cannot transition request from '{current_status}' to '{new_status}'.")

    updated = store.transition_request_status(
        request_id,
        current_status,
        new_status,
        extra_updates={"admin_note": note} if note else None,
    )
    record_activity(
        store,
        actor=user,
        action=f"REQUEST_{new_status.upper().replace(' ', '_')}",
        entity_type="SupplyRequest",
        entity_id=request_id,
        summary=f"{user['name']} updated request {request_id} to {new_status}.",
        metadata={"note": note},
    )
    return ok(updated, origin=origin)


def handle_allocate_request(request_id: str, event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    """Atomically allocate inventory to a shelter request, creating a Delivery and VolunteerTask."""
    require_role(user, {ROLE_ADMIN})
    validate_safe_id(request_id, "request ID")
    body = parse_json_body(event)
    inventory_id = require_str(body, "inventory_id", min_len=4, max_len=80, label="Inventory ID")
    allocate_qty = require_int(body, "quantity", min_val=1, max_val=10000)
    pickup_address = optional_str(body, "pickup_address", max_len=300, default="Central Winter Hub")
    notes = optional_str(body, "notes", max_len=400)

    req = store.get_request(request_id)
    if not req:
        raise NotFoundError("Supply request not found.")
    if req.get("status") not in {"Pending", "Approved", "Partially Fulfilled"}:
        raise ConflictError(f"Cannot allocate stock to a request in '{req.get('status')}' status.")

    inv = store.get_inventory(inventory_id)
    if not inv:
        raise NotFoundError("Inventory record not found.")
    if inv.get("category") != req.get("category"):
        raise ValidationError(f"Inventory category '{inv.get('category')}' does not match request category '{req.get('category')}'.")
    if not body.get("pickup_address"):
        pickup_address = inv.get("warehouse_location") or pickup_address
    if int(inv.get("available_quantity", 0)) < allocate_qty:
        raise ConflictError(f"Insufficient available stock ({inv.get('available_quantity', 0)} available, {allocate_qty} requested).")

    remaining = int(req["quantity"]) - int(req.get("fulfilled_quantity", 0))
    if allocate_qty > remaining:
        raise ValidationError(f"Allocation ({allocate_qty}) exceeds remaining requested quantity ({remaining}).")

    new_fulfilled_qty = int(req.get("fulfilled_quantity", 0)) + allocate_qty
    new_req_status = "Fulfilled" if new_fulfilled_qty >= int(req["quantity"]) else "Partially Fulfilled"

    now = utc_now_iso()
    delivery_id = f"dlv_{uuid.uuid4().hex[:12]}"
    task_id = f"tsk_{uuid.uuid4().hex[:12]}"

    delivery = {
        "delivery_id": delivery_id,
        "owner_id": req["owner_id"],
        "request_id": request_id,
        "inventory_id": inventory_id,
        "shelter_id": req["shelter_id"],
        "shelter_name": req["shelter_name"],
        "shelter_address": req.get("shelter_address", ""),
        "category": req["category"],
        "quantity": allocate_qty,
        "pickup_address": pickup_address,
        "volunteer_name": "",
        "task_id": task_id,
        "status": "Scheduled",
        "notes": notes,
        "created_at": now,
        "updated_at": now,
    }

    task = {
        "task_id": task_id,
        "owner_id": user["user_id"],
        "task_type": "Delivery",
        "title": f"Deliver {allocate_qty} {req['category']} to {req['shelter_name']}",
        "request_id": request_id,
        "delivery_id": delivery_id,
        "shelter_id": req["shelter_id"],
        "shelter_name": req["shelter_name"],
        "category": req["category"],
        "quantity": allocate_qty,
        "pickup_address": pickup_address,
        "dropoff_address": req.get("shelter_address", ""),
        "contact_name": req["shelter_name"],
        "contact_phone": req.get("contact_phone", ""),
        "assigned_volunteer_name": "",
        "notes": notes,
        "status": "Available",
        "created_at": now,
        "updated_at": now,
    }

    log_entry = build_activity_log(
        actor=user,
        action="INVENTORY_ALLOCATED",
        entity_type="SupplyRequest",
        entity_id=request_id,
        summary=f"Allocated {allocate_qty} {req['category']} to {req['shelter_name']}. Created delivery {delivery_id}.",
        metadata={"inventory_id": inventory_id, "delivery_id": delivery_id, "task_id": task_id, "quantity": allocate_qty},
    )

    store.allocate_inventory_atomic(
        inventory_id=inventory_id,
        request_id=request_id,
        allocate_qty=allocate_qty,
        new_fulfilled_qty=new_fulfilled_qty,
        new_request_status=new_req_status,
        expected_request_status=req["status"],
        delivery=delivery,
        task=task,
        activity_log=log_entry,
    )

    sync_donations_for_inventory(
        store,
        inventory_id=inventory_id,
        actor_name=user["name"],
        shelter_name=req.get("shelter_name", ""),
        note=f"Allocated {allocate_qty} {req['category']} to {req.get('shelter_name', 'shelter')}.",
    )

    return ok(
        {
            "request": store.get_request(request_id),
            "inventory": store.get_inventory(inventory_id),
            "delivery": delivery,
            "task": task,
        },
        status_code=201,
        origin=origin,
    )


def handle_update_request(request_id: str, event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    """Allow shelter owner or admin to adjust requested quantity/urgency mid-route."""
    require_role(user, {ROLE_SHELTER, ROLE_ADMIN})
    validate_safe_id(request_id, "request ID")
    body = parse_json_body(event)

    req = store.get_request(request_id)
    if not req:
        raise NotFoundError("Supply request not found.")
    if user["role"] == ROLE_SHELTER and req.get("owner_id") != user["user_id"]:
        raise ForbiddenError("You can only modify your own shelter requests.")
    if req.get("status") == "Rejected":
        raise ConflictError("Rejected requests cannot be edited.")

    new_qty = require_int(body, "quantity", min_val=1, max_val=10000) if "quantity" in body else int(req["quantity"])
    fulfilled = int(req.get("fulfilled_quantity", 0))
    if new_qty < fulfilled:
        raise ConflictError(
            f"Cannot lower quantity to {new_qty}: {fulfilled} already allocated. Cancel an in-flight delivery first to return stock."
        )

    new_urgency = require_enum(body, "urgency", URGENCY_LEVELS_SET) if "urgency" in body else req.get("urgency", "Medium")
    new_notes = optional_str(body, "notes", max_len=500, default=req.get("notes", ""))

    if fulfilled == 0:
        new_status = req.get("status", "Pending")
    elif fulfilled >= new_qty:
        new_status = "Fulfilled"
    else:
        new_status = "Partially Fulfilled"

    updated = store.transition_request_status(
        request_id,
        req["status"],
        new_status,
        extra_updates={"quantity": new_qty, "urgency": new_urgency, "notes": new_notes},
    )
    record_activity(
        store,
        actor=user,
        action="REQUEST_ADJUSTED",
        entity_type="SupplyRequest",
        entity_id=request_id,
        summary=f"{user['name']} updated request {request_id} quantity to {new_qty} ({new_urgency} urgency).",
        metadata={"previous_quantity": int(req["quantity"]), "new_quantity": new_qty, "urgency": new_urgency},
    )
    return ok(updated, origin=origin)
