"""Donation handlers with RBAC, ownership protection, S3 upload URLs, and inventory ingestion."""

from __future__ import annotations

import re
import uuid
from typing import Any, Dict, List

from audit import build_activity_log, record_activity
from auth import require_role
from config import (
    DONATION_STATUSES,
    DONATION_TRANSITIONS,
    ITEM_CATEGORIES_SET,
    ITEM_CONDITIONS_SET,
    ROLE_ADMIN,
    ROLE_DONOR,
    ROLE_VOLUNTEER,
)
from responses import ConflictError, ForbiddenError, NotFoundError, ValidationError, ok, paginate_list, parse_json_body, parse_pagination, utc_now_iso
from s3_service import create_donation_upload_url, create_download_url
from validation import optional_str, require_enum, require_geo_tag, require_int, require_str, validate_image_keys, validate_safe_id


def _attach_signed_urls(donation: Dict[str, Any]) -> Dict[str, Any]:
    keys = donation.get("image_keys") or []
    urls = [create_download_url(k) for k in keys if k]
    out = {**donation, "image_urls": [u for u in urls if u]}
    if donation.get("pickup_proof_key"):
        out["pickup_proof_url"] = create_download_url(donation["pickup_proof_key"])
    if donation.get("delivery_proof_key"):
        out["delivery_proof_url"] = create_download_url(donation["delivery_proof_key"])
    return out


def handle_upload_url(event: Dict[str, Any], user: Dict[str, Any], origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_DONOR, ROLE_ADMIN})
    body = parse_json_body(event)
    filename = require_str(body, "filename", min_len=1, max_len=160)
    content_type = require_str(body, "content_type", min_len=3, max_len=60).lower()
    file_size = require_int(body, "file_size", min_val=1, max_val=5 * 1024 * 1024)
    result = create_donation_upload_url(
        owner_id=user["user_id"],
        filename=filename,
        content_type=content_type,
        file_size=file_size,
    )
    return ok(result, origin=origin)


def handle_create_donation(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_DONOR, ROLE_ADMIN})
    body = parse_json_body(event)

    category = require_enum(body, "category", ITEM_CATEGORIES_SET)
    quantity = require_int(body, "quantity", min_val=1, max_val=10000)
    condition = require_enum(body, "condition", ITEM_CONDITIONS_SET)
    pickup_address = require_str(body, "pickup_address", min_len=5, max_len=300, label="Pickup address")
    city = optional_str(body, "city", max_len=100, default=user["profile"].get("city", ""))
    description = optional_str(body, "description", max_len=600)
    preferred_pickup_date = optional_str(body, "preferred_pickup_date", max_len=40)
    image_keys = validate_image_keys(body.get("image_keys"))
    if not image_keys:
        raise ValidationError("A live geo-tagged camera photo is required to submit a donation.")
    if user["role"] != ROLE_ADMIN:
        safe_owner = re.sub(r"[^A-Za-z0-9_\-.]", "", user["user_id"])[:40] or "donor"
        expected_prefix = f"donations/{safe_owner}/"
        if any(not k.startswith(expected_prefix) for k in image_keys):
            raise ForbiddenError("You can only attach donation photos uploaded by your own account.")
    geo_tag = require_geo_tag(body.get("geo_tag"), label="Donation photo GPS geo-tag")

    now = utc_now_iso()
    donation_id = f"don_{uuid.uuid4().hex[:12]}"
    donation: Dict[str, Any] = {
        "donation_id": donation_id,
        "owner_id": user["user_id"],
        "donor_id": user["user_id"],
        "donor_name": user["name"],
        "donor_email": user["email"],
        "donor_phone": user["profile"].get("phone", ""),
        "category": category,
        "quantity": quantity,
        "condition": condition,
        "pickup_address": pickup_address,
        "city": city,
        "description": description,
        "preferred_pickup_date": preferred_pickup_date,
        "image_keys": image_keys,
        "geo_tag": geo_tag,
        "status": "Pending",
        "status_history": [{"status": "Pending", "timestamp": now, "actor": user["name"], "note": "Donation submitted."}],
        "created_at": now,
        "updated_at": now,
    }
    created = store.put_donation(donation)
    record_activity(
        store,
        actor=user,
        action="DONATION_CREATED",
        entity_type="Donation",
        entity_id=donation_id,
        summary=f"{user['name']} submitted {quantity} {category} ({condition}).",
        metadata={"category": category, "quantity": quantity, "condition": condition},
    )
    return ok(_attach_signed_urls(created), status_code=201, origin=origin)


def handle_list_donations(
    event: Dict[str, Any],
    user: Dict[str, Any],
    store: Any,
    origin: str | None = None,
) -> Dict[str, Any]:
    query = event.get("queryStringParameters") or {}
    limit, cursor = parse_pagination(query)
    status_filter = query.get("status") or None
    if status_filter and status_filter not in DONATION_STATUSES:
        raise ValidationError("Invalid donation status filter.")

    role = user["role"]
    if role == ROLE_ADMIN:
        items = store.list_donations(status=status_filter)
    elif role == ROLE_DONOR:
        items = store.list_donations(donor_id=user["user_id"], status=status_filter)
    else:
        raise ForbiddenError("You do not have permission to list donations.")

    category_filter = query.get("category") or None
    if category_filter:
        items = [i for i in items if i.get("category") == category_filter]

    page, meta = paginate_list(items, limit, cursor)
    return ok([_attach_signed_urls(i) for i in page], meta=meta, origin=origin)


def handle_get_donation(
    donation_id: str,
    user: Dict[str, Any],
    store: Any,
    origin: str | None = None,
) -> Dict[str, Any]:
    validate_safe_id(donation_id, "donation ID")
    donation = store.get_donation(donation_id)
    if not donation:
        raise NotFoundError("Donation not found.")

    # IDOR protection: Donors can only view their own donations.
    role = user["role"]
    if role == ROLE_DONOR and donation.get("donor_id") != user["user_id"]:
        raise ForbiddenError("You can only view your own donations.")
    if role not in {ROLE_ADMIN, ROLE_DONOR, ROLE_VOLUNTEER}:
        raise ForbiddenError("You do not have permission to view this donation.")

    return ok(_attach_signed_urls(donation), origin=origin)


def handle_update_donation_status(
    donation_id: str,
    event: Dict[str, Any],
    user: Dict[str, Any],
    store: Any,
    origin: str | None = None,
) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN, ROLE_VOLUNTEER})
    validate_safe_id(donation_id, "donation ID")
    body = parse_json_body(event)
    new_status = require_enum(body, "status", DONATION_STATUSES)
    note = optional_str(body, "note", max_len=300)

    donation = store.get_donation(donation_id)
    if not donation:
        raise NotFoundError("Donation not found.")

    current_status = donation.get("status", "Pending")
    if new_status == current_status:
        return ok(_attach_signed_urls(donation), origin=origin)

    # Volunteers may only transition Assigned/Collected pickup statuses
    if user["role"] == ROLE_VOLUNTEER and new_status not in {"Collected", "In Inventory"}:
        raise ForbiddenError("Volunteers can only confirm pickup collection.")

    allowed_next = DONATION_TRANSITIONS.get(current_status, set())
    if new_status not in allowed_next:
        raise ConflictError(f"Cannot change donation status from '{current_status}' to '{new_status}'.")

    now = utc_now_iso()
    history: List[Dict[str, Any]] = list(donation.get("status_history") or [])
    history.append({"status": new_status, "timestamp": now, "actor": user["name"], "note": note or f"Marked as {new_status}."})

    # When moving into Inventory, use atomic transaction across Donations + Inventory + ActivityLogs
    if new_status == "In Inventory":
        hub_location = optional_str(body, "warehouse_location", max_len=160, default="Central Winter Hub")
        existing_inv = next(
            (
                i for i in store.list_inventory(category=donation["category"])
                if i.get("condition") == donation["condition"]
                and (i.get("warehouse_location") or "Central Winter Hub") == hub_location
            ),
            None,
        )
        qty = int(donation["quantity"])
        if existing_inv:
            inv_item = existing_inv
            is_new = False
        else:
            inv_id = f"inv_{uuid.uuid4().hex[:12]}"
            inv_item = {
                "inventory_id": inv_id,
                "owner_id": user["user_id"],
                "category": donation["category"],
                "condition": donation["condition"],
                "available_quantity": qty,
                "allocated_quantity": 0,
                "delivered_quantity": 0,
                "total_quantity": qty,
                "warehouse_location": hub_location,
                "status": "Available",
                "version": 1,
                "created_at": now,
                "updated_at": now,
            }
            is_new = True

        log_entry = build_activity_log(
            actor=user,
            action="DONATION_RECEIVED_IN_INVENTORY",
            entity_type="Donation",
            entity_id=donation_id,
            summary=f"Moved {qty} {donation['category']} ({donation['condition']}) into inventory.",
            metadata={"inventory_id": inv_item["inventory_id"], "quantity": qty},
        )
        store.add_donation_to_inventory_atomic(
            donation_id=donation_id,
            expected_status=current_status,
            new_status=new_status,
            inventory_item=inv_item,
            is_new_inventory=is_new,
            quantity=qty,
            activity_log=log_entry,
        )
        updated = store.get_donation(donation_id)
        if updated:
            # persist status_history update cleanly
            updated = store.transition_donation_status(
                donation_id,
                new_status,
                new_status,
                extra_updates={"status_history": history},
            )
        return ok(_attach_signed_urls(updated or donation), origin=origin)

    extra_updates: Dict[str, Any] = {"status_history": history}
    if note:
        extra_updates["admin_note"] = note

    updated = store.transition_donation_status(donation_id, current_status, new_status, extra_updates=extra_updates)

    # Optionally create a pickup volunteer task when admin marks Pickup Assigned
    created_task = None
    if new_status == "Pickup Assigned" and user["role"] == ROLE_ADMIN:
        task_id = f"tsk_{uuid.uuid4().hex[:12]}"
        created_task = store.put_task({
            "task_id": task_id,
            "owner_id": user["user_id"],
            "task_type": "Pickup",
            "title": f"Pickup {donation['quantity']} {donation['category']} from {donation['donor_name']}",
            "donation_id": donation_id,
            "category": donation["category"],
            "quantity": int(donation["quantity"]),
            "pickup_address": donation["pickup_address"],
            "dropoff_address": "Central Winter Hub",
            "contact_name": donation["donor_name"],
            "contact_phone": donation.get("donor_phone", ""),
            "assigned_volunteer_name": "",
            "notes": note or donation.get("description", ""),
            "status": "Available",
            "created_at": now,
            "updated_at": now,
        })

    record_activity(
        store,
        actor=user,
        action=f"DONATION_{new_status.upper().replace(' ', '_')}",
        entity_type="Donation",
        entity_id=donation_id,
        summary=f"{user['name']} changed donation {donation_id} from {current_status} to {new_status}.",
        metadata={"note": note, "task_id": created_task["task_id"] if created_task else None},
    )

    payload = _attach_signed_urls(updated)
    if created_task:
        payload["pickup_task"] = created_task
    return ok(payload, origin=origin)
