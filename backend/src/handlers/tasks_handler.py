"""Volunteer task handlers with DynamoDB conditional claiming to prevent double-claims."""

from __future__ import annotations

import re
import uuid
from typing import Any, Dict

from audit import record_activity
from auth import require_role
from config import (
    ITEM_CATEGORIES_SET,
    ROLE_ADMIN,
    ROLE_VOLUNTEER,
    TASK_STATUSES,
    TASK_TRANSITIONS,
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
from s3_service import create_download_url, create_proof_upload_url
from validation import optional_str, require_enum, require_geo_tag, require_int, require_str, validate_proof_key, validate_safe_id


def _attach_task_proof_urls(task: Dict[str, Any]) -> Dict[str, Any]:
    out = dict(task)
    if task.get("pickup_proof_key"):
        out["pickup_proof_url"] = create_download_url(task["pickup_proof_key"])
    if task.get("delivery_proof_key"):
        out["delivery_proof_url"] = create_download_url(task["delivery_proof_key"])
    return out


def handle_task_upload_url(task_id: str, event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_VOLUNTEER, ROLE_ADMIN})
    validate_safe_id(task_id, "task ID")
    task = store.get_task(task_id)
    if not task:
        raise NotFoundError("Task not found.")
    if user["role"] == ROLE_VOLUNTEER and task.get("assigned_volunteer_id") != user["user_id"]:
        raise ForbiddenError("You can only upload proof photos for tasks assigned to you.")
    body = parse_json_body(event)
    proof_type = require_enum(body, "proof_type", {"pickup", "delivery"})
    content_type = require_str(body, "content_type", min_len=3, max_len=60).lower()
    file_size = require_int(body, "file_size", min_val=1, max_val=5 * 1024 * 1024)
    result = create_proof_upload_url(
        task_id=task_id,
        proof_type=proof_type,
        content_type=content_type,
        file_size=file_size,
    )
    return ok(result, origin=origin)


def handle_list_tasks(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN, ROLE_VOLUNTEER})
    query = event.get("queryStringParameters") or {}
    limit, cursor = parse_pagination(query)
    status_filter = query.get("status") or None
    if status_filter and status_filter not in TASK_STATUSES:
        raise ValidationError("Invalid task status filter.")
    mine = (query.get("mine") or "").lower() == "true"

    if user["role"] == ROLE_VOLUNTEER:
        if mine:
            items = store.list_tasks(volunteer_id=user["user_id"], status=status_filter)
        elif status_filter == "Available":
            items = store.list_tasks(status="Available")
        else:
            # Default: show available tasks + tasks assigned to this volunteer
            available = store.list_tasks(status="Available")
            assigned = store.list_tasks(volunteer_id=user["user_id"])
            merged = {t["task_id"]: t for t in (available + assigned)}
            items = sorted(merged.values(), key=lambda x: x.get("created_at", ""), reverse=True)
            if status_filter:
                items = [i for i in items if i.get("status") == status_filter]
    else:
        items = store.list_tasks(status=status_filter)

    page, meta = paginate_list(items, limit, cursor)
    return ok([_attach_task_proof_urls(i) for i in page], meta=meta, origin=origin)


def handle_get_task(task_id: str, user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN, ROLE_VOLUNTEER})
    validate_safe_id(task_id, "task ID")
    task = store.get_task(task_id)
    if not task:
        raise NotFoundError("Task not found.")
    if (
        user["role"] == ROLE_VOLUNTEER
        and task.get("status") != "Available"
        and task.get("assigned_volunteer_id") != user["user_id"]
    ):
        raise ForbiddenError("You can only view available tasks or tasks assigned to you.")
    return ok(_attach_task_proof_urls(task), origin=origin)


def handle_create_task(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN})
    body = parse_json_body(event)
    title = require_str(body, "title", min_len=3, max_len=160, label="Title")
    task_type = require_enum(body, "task_type", {"Pickup", "Delivery"})
    category = require_enum(body, "category", ITEM_CATEGORIES_SET)
    quantity = require_int(body, "quantity", min_val=1, max_val=10000)
    pickup_address = require_str(body, "pickup_address", min_len=5, max_len=300, label="Pickup address")
    dropoff_address = require_str(body, "dropoff_address", min_len=5, max_len=300, label="Dropoff address")
    notes = optional_str(body, "notes", max_len=400)
    assign_volunteer_id = optional_str(body, "assigned_volunteer_id", max_len=80)

    assigned_name = ""
    status = "Available"
    if assign_volunteer_id:
        vol = store.get_user(assign_volunteer_id)
        if not vol or vol.get("role") != ROLE_VOLUNTEER:
            raise ValidationError("Assigned volunteer not found.")
        assigned_name = vol.get("name", "")
        status = "Assigned"

    now = utc_now_iso()
    task_id = f"tsk_{uuid.uuid4().hex[:12]}"
    task = {
        "task_id": task_id,
        "owner_id": user["user_id"],
        "task_type": task_type,
        "title": title,
        "category": category,
        "quantity": quantity,
        "pickup_address": pickup_address,
        "dropoff_address": dropoff_address,
        "assigned_volunteer_name": assigned_name,
        "notes": notes,
        "status": status,
        "created_at": now,
        "updated_at": now,
    }
    if assign_volunteer_id:
        task["assigned_volunteer_id"] = assign_volunteer_id
    created = store.put_task(task)
    record_activity(
        store,
        actor=user,
        action="TASK_CREATED",
        entity_type="VolunteerTask",
        entity_id=task_id,
        summary=f"Created {task_type} task '{title}'.",
        metadata={"task_type": task_type, "status": status},
    )
    return ok(created, status_code=201, origin=origin)


def handle_claim_task(task_id: str, user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    """Atomic conditional claim: prevents two volunteers from ever claiming the same task."""
    require_role(user, {ROLE_VOLUNTEER})
    validate_safe_id(task_id, "task ID")

    if not store.get_task(task_id):
        raise NotFoundError("Task not found.")

    claimed = store.claim_task_conditional(task_id, user["user_id"], user["name"])

    # Sync linked delivery record if present
    delivery_id = claimed.get("delivery_id")
    if delivery_id:
        delivery = store.get_delivery(delivery_id)
        if delivery and delivery.get("status") in {"Scheduled", "Assigned"}:
            store.update_delivery(
                delivery_id,
                {
                    "volunteer_id": user["user_id"],
                    "volunteer_name": user["name"],
                    "status": "Assigned",
                },
            )

    record_activity(
        store,
        actor=user,
        action="TASK_CLAIMED",
        entity_type="VolunteerTask",
        entity_id=task_id,
        summary=f"{user['name']} claimed task '{claimed.get('title', task_id)}'.",
        metadata={"delivery_id": delivery_id},
    )
    return ok(claimed, origin=origin)


def handle_update_task_status(task_id: str, event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_VOLUNTEER, ROLE_ADMIN})
    validate_safe_id(task_id, "task ID")
    body = parse_json_body(event)
    new_status = require_enum(body, "status", TASK_STATUSES)
    note = optional_str(body, "note", max_len=300)
    proof_key = validate_proof_key(body.get("proof_image_key"))
    if proof_key:
        safe_task = re.sub(r"[^A-Za-z0-9_\-.]", "", task_id)[:40] or "task"
        if not proof_key.startswith(f"proofs/{safe_task}/"):
            raise ForbiddenError("Proof photo key does not belong to this task.")
    geo_tag = None
    if new_status in {"Collected", "Delivered"}:
        if not proof_key:
            raise ValidationError(f"A live geo-tagged camera photo is required before marking a task as '{new_status}'.")
        geo_tag = require_geo_tag(body.get("geo_tag"), label=f"{new_status} proof GPS geo-tag")
    elif body.get("geo_tag") is not None:
        geo_tag = require_geo_tag(body.get("geo_tag"))

    task = store.get_task(task_id)
    if not task:
        raise NotFoundError("Task not found.")

    if user["role"] == ROLE_VOLUNTEER and task.get("assigned_volunteer_id") != user["user_id"]:
        raise ForbiddenError("You can only update tasks assigned to you.")

    current_status = task.get("status", "Available")
    if new_status == current_status:
        return ok(_attach_task_proof_urls(task), origin=origin)

    if new_status not in TASK_TRANSITIONS.get(current_status, set()):
        raise ConflictError(f"Cannot transition task from '{current_status}' to '{new_status}'.")

    # Prevent cancelling a linked delivery task directly (leaves reserved stock stranded)
    if new_status == "Cancelled" and task.get("delivery_id"):
        raise ConflictError("Cancel linked deliveries via the Deliveries endpoint so reserved stock is returned atomically.")

    now = utc_now_iso()
    extra: Dict[str, Any] = {}
    if note:
        extra["progress_note"] = note
    if new_status == "Collected" and proof_key:
        extra["pickup_proof_key"] = proof_key
        extra["pickup_proof_at"] = now
        if geo_tag:
            extra["pickup_proof_geo"] = geo_tag
    if new_status == "Delivered":
        extra["completed_at"] = now
        if proof_key:
            extra["delivery_proof_key"] = proof_key
            extra["delivery_proof_at"] = now
            if geo_tag:
                extra["delivery_proof_geo"] = geo_tag

    updated = store.transition_task_status(task_id, current_status, new_status, extra_updates=extra)

    # Sync linked delivery progress (+ delivery proof photo & GPS geo-tag)
    delivery_id = task.get("delivery_id")
    if delivery_id:
        delivery = store.get_delivery(delivery_id)
        if delivery:
            dlv_map = {
                "In Progress": "In Transit",
                "Collected": "In Transit",
                "Delivered": "Delivered",
                "Cancelled": "Cancelled",
            }
            if new_status in dlv_map and delivery.get("status") != "Confirmed":
                updates: Dict[str, Any] = {"status": dlv_map[new_status]}
                if new_status == "Delivered":
                    updates["delivered_at"] = now
                    if proof_key:
                        updates["delivery_proof_key"] = proof_key
                        updates["delivery_proof_at"] = now
                    if geo_tag:
                        updates["delivery_proof_geo"] = geo_tag
                store.update_delivery(delivery_id, updates)
            elif new_status == "Delivered" and proof_key:
                dlv_extra: Dict[str, Any] = {"delivery_proof_key": proof_key, "delivery_proof_at": now}
                if geo_tag:
                    dlv_extra["delivery_proof_geo"] = geo_tag
                store.update_delivery(delivery_id, dlv_extra)
            if new_status == "Delivered" and delivery.get("inventory_id"):
                sync_donations_for_inventory(
                    store,
                    inventory_id=delivery["inventory_id"],
                    actor_name=user["name"],
                    shelter_name=delivery.get("shelter_name", ""),
                    note=note or f"Delivered to {delivery.get('shelter_name', 'shelter')}.",
                )

    # Sync linked donation status (+ pickup proof photo & GPS geo-tag) on pickup collection
    donation_id = task.get("donation_id")
    if donation_id and new_status == "Collected":
        donation = store.get_donation(donation_id)
        if donation and donation.get("status") == "Pickup Assigned":
            history = list(donation.get("status_history") or [])
            history.append({
                "status": "Collected",
                "timestamp": now,
                "actor": user["name"],
                "note": note or "Collected with live geo-tagged pickup proof photo.",
            })
            don_updates: Dict[str, Any] = {"status_history": history}
            if proof_key:
                don_updates["pickup_proof_key"] = proof_key
                don_updates["pickup_proof_at"] = now
            if geo_tag:
                don_updates["pickup_proof_geo"] = geo_tag
            store.transition_donation_status(
                donation_id,
                "Pickup Assigned",
                "Collected",
                extra_updates=don_updates,
            )
        elif donation and proof_key:
            don_extra: Dict[str, Any] = {"pickup_proof_key": proof_key, "pickup_proof_at": now}
            if geo_tag:
                don_extra["pickup_proof_geo"] = geo_tag
            store.transition_donation_status(
                donation_id,
                donation["status"],
                donation["status"],
                extra_updates=don_extra,
            )

    record_activity(
        store,
        actor=user,
        action=f"TASK_{new_status.upper().replace(' ', '_')}",
        entity_type="VolunteerTask",
        entity_id=task_id,
        summary=f"{user['name']} updated task {task_id} to {new_status}.",
        metadata={"note": note, "has_proof": bool(proof_key), "has_geo": bool(geo_tag)},
    )
    return ok(_attach_task_proof_urls(updated), origin=origin)
