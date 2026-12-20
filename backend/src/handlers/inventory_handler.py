"""Inventory management handlers (admin mutations, conditional concurrency safety)."""

from __future__ import annotations

import uuid
from typing import Any, Dict

from audit import record_activity
from auth import require_role
from config import ITEM_CATEGORIES_SET, ITEM_CONDITIONS_SET, ROLE_ADMIN, ROLE_SHELTER
from responses import NotFoundError, ValidationError, ok, paginate_list, parse_json_body, parse_pagination, utc_now_iso
from validation import optional_int, optional_str, require_enum, require_int, validate_safe_id


def handle_list_inventory(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    # Admin sees full inventory; shelters can see aggregate availability to make informed requests.
    require_role(user, {ROLE_ADMIN, ROLE_SHELTER})
    query = event.get("queryStringParameters") or {}
    limit, cursor = parse_pagination(query)
    category = query.get("category") or None
    if category and category not in ITEM_CATEGORIES_SET:
        raise ValidationError("Invalid category filter.")

    items = store.list_inventory(category=category)
    hub = query.get("hub") or None
    if hub:
        items = [i for i in items if (i.get("warehouse_location") or "Central Winter Hub") == hub]
    page, meta = paginate_list(items, limit, cursor)
    return ok(page, meta=meta, origin=origin)


def handle_create_inventory(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN})
    body = parse_json_body(event)
    category = require_enum(body, "category", ITEM_CATEGORIES_SET)
    condition = require_enum(body, "condition", ITEM_CONDITIONS_SET)
    quantity = require_int(body, "quantity", min_val=1, max_val=50000)
    warehouse_location = optional_str(body, "warehouse_location", max_len=200, default="Central Winter Hub")

    existing = next(
        (
            i for i in store.list_inventory(category=category)
            if i.get("condition") == condition and (i.get("warehouse_location") or "Central Winter Hub") == warehouse_location
        ),
        None,
    )
    if existing:
        updated = store.adjust_inventory(
            existing["inventory_id"],
            available_delta=quantity,
            total_delta=quantity,
        )
        record_activity(
            store,
            actor=user,
            action="INVENTORY_RESTOCKED",
            entity_type="Inventory",
            entity_id=existing["inventory_id"],
            summary=f"Added {quantity} {category} ({condition}) to {warehouse_location}.",
            metadata={"delta": quantity, "hub": warehouse_location},
        )
        return ok(updated, origin=origin)

    now = utc_now_iso()
    inv_id = f"inv_{uuid.uuid4().hex[:12]}"
    item = {
        "inventory_id": inv_id,
        "owner_id": user["user_id"],
        "category": category,
        "condition": condition,
        "available_quantity": quantity,
        "allocated_quantity": 0,
        "delivered_quantity": 0,
        "total_quantity": quantity,
        "warehouse_location": warehouse_location,
        "status": "Available",
        "version": 1,
        "created_at": now,
        "updated_at": now,
    }
    created = store.put_inventory(item)
    record_activity(
        store,
        actor=user,
        action="INVENTORY_CREATED",
        entity_type="Inventory",
        entity_id=inv_id,
        summary=f"Created inventory batch: {quantity} {category} ({condition}).",
        metadata={"quantity": quantity},
    )
    return ok(created, status_code=201, origin=origin)


def handle_update_inventory(inventory_id: str, event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN})
    validate_safe_id(inventory_id, "inventory ID")
    existing = store.get_inventory(inventory_id)
    if not existing:
        raise NotFoundError("Inventory record not found.")

    body = parse_json_body(event)
    adjustment = optional_int(body, "adjustment", min_val=-10000, max_val=10000, default=0) or 0
    warehouse_location = optional_str(body, "warehouse_location", max_len=200)
    extra: Dict[str, Any] = {}
    if warehouse_location:
        extra["warehouse_location"] = warehouse_location

    if adjustment == 0 and not extra:
        raise ValidationError("Provide 'adjustment' or 'warehouse_location' to update inventory.")

    updated = store.adjust_inventory(
        inventory_id,
        available_delta=adjustment,
        total_delta=adjustment,
        extra_updates=extra,
    )
    record_activity(
        store,
        actor=user,
        action="INVENTORY_ADJUSTED",
        entity_type="Inventory",
        entity_id=inventory_id,
        summary=f"Adjusted {existing['category']} ({existing['condition']}) by {adjustment:+d}.",
        metadata={"adjustment": adjustment, "new_available": updated["available_quantity"]},
    )
    return ok(updated, origin=origin)
