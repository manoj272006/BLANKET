"""Shelter registration and profile handlers."""

from __future__ import annotations

import uuid
from typing import Any, Dict

from audit import record_activity
from auth import require_role
from config import ROLE_ADMIN, ROLE_SHELTER, ROLE_VOLUNTEER
from responses import ForbiddenError, NotFoundError, ok, paginate_list, parse_json_body, parse_pagination, utc_now_iso
from validation import optional_int, optional_phone, optional_str, require_str, validate_safe_id


def handle_create_shelter(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_SHELTER, ROLE_ADMIN})
    body = parse_json_body(event)

    name = require_str(body, "name", min_len=2, max_len=160, label="Shelter name")
    address = require_str(body, "address", min_len=5, max_len=300, label="Address")
    city = require_str(body, "city", min_len=2, max_len=100, label="City")
    contact_person = optional_str(body, "contact_person", max_len=120, default=user["name"])
    phone = optional_phone(body) or user["profile"].get("phone", "")
    capacity = optional_int(body, "capacity", min_val=1, max_val=5000, default=50)
    current_occupancy = optional_int(body, "current_occupancy", min_val=0, max_val=5000, default=0)
    notes = optional_str(body, "notes", max_len=500)

    now = utc_now_iso()
    shelter_id = f"shl_{uuid.uuid4().hex[:12]}"
    shelter = {
        "shelter_id": shelter_id,
        "owner_id": user["user_id"],
        "name": name,
        "contact_person": contact_person,
        "email": user["email"],
        "phone": phone,
        "address": address,
        "city": city,
        "capacity": capacity,
        "current_occupancy": current_occupancy,
        "notes": notes,
        "status": "Active",
        "created_at": now,
        "updated_at": now,
    }
    created = store.put_shelter(shelter)
    record_activity(
        store,
        actor=user,
        action="SHELTER_REGISTERED",
        entity_type="Shelter",
        entity_id=shelter_id,
        summary=f"Shelter '{name}' registered in {city}.",
        metadata={"capacity": capacity},
    )
    return ok(created, status_code=201, origin=origin)


def handle_list_shelters(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN, ROLE_SHELTER, ROLE_VOLUNTEER})
    query = event.get("queryStringParameters") or {}
    limit, cursor = parse_pagination(query)

    if user["role"] == ROLE_SHELTER:
        items = store.list_shelters(owner_id=user["user_id"])
    else:
        items = store.list_shelters()

    page, meta = paginate_list(items, limit, cursor)
    return ok(page, meta=meta, origin=origin)


def handle_get_shelter(shelter_id: str, user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    validate_safe_id(shelter_id, "shelter ID")
    shelter = store.get_shelter(shelter_id)
    if not shelter:
        raise NotFoundError("Shelter not found.")
    if user["role"] == ROLE_SHELTER and shelter.get("owner_id") != user["user_id"]:
        raise ForbiddenError("You can only view your own shelter profile.")
    if user["role"] not in {ROLE_ADMIN, ROLE_SHELTER, ROLE_VOLUNTEER}:
        raise ForbiddenError("You do not have permission to view shelter details.")
    return ok(shelter, origin=origin)


def handle_update_shelter(shelter_id: str, event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    validate_safe_id(shelter_id, "shelter ID")
    shelter = store.get_shelter(shelter_id)
    if not shelter:
        raise NotFoundError("Shelter not found.")
    if user["role"] == ROLE_SHELTER and shelter.get("owner_id") != user["user_id"]:
        raise ForbiddenError("You can only update your own shelter profile.")
    require_role(user, {ROLE_SHELTER, ROLE_ADMIN})

    body = parse_json_body(event)
    updates: Dict[str, Any] = {}
    if "name" in body:
        updates["name"] = require_str(body, "name", min_len=2, max_len=160, label="Shelter name")
    if "address" in body:
        updates["address"] = require_str(body, "address", min_len=5, max_len=300, label="Address")
    if "city" in body:
        updates["city"] = require_str(body, "city", min_len=2, max_len=100, label="City")
    for field in ("contact_person", "notes"):
        if field in body:
            updates[field] = optional_str(body, field, max_len=300)
    if "phone" in body:
        updates["phone"] = optional_phone(body)
    if "capacity" in body:
        updates["capacity"] = optional_int(body, "capacity", min_val=1, max_val=5000, default=shelter.get("capacity", 50))
    if "current_occupancy" in body:
        updates["current_occupancy"] = optional_int(body, "current_occupancy", min_val=0, max_val=5000, default=0)

    updated = store.update_shelter(shelter_id, updates)
    return ok(updated, origin=origin)
