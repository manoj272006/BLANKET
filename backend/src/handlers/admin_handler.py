"""Admin dashboard, analytics, user management, activity logs, and public stats handlers."""

from __future__ import annotations

from collections import defaultdict
from typing import Any, Dict

import boto3
from botocore.exceptions import ClientError

from audit import record_activity
from auth import require_role
from config import ALL_ROLES, AWS_REGION, COGNITO_USER_POOL_ID, LOCAL_DEV_MODE, ROLE_ADMIN, ROLE_DONOR, ROLE_SHELTER, ROLE_VOLUNTEER
from responses import ApiError, ConflictError, NotFoundError, ValidationError, ok, paginate_list, parse_json_body, parse_pagination
from validation import require_enum, validate_safe_id


def handle_public_stats(store: Any, origin: str | None = None) -> Dict[str, Any]:
    """Read-only aggregate metrics for the public landing page (no PII exposed)."""
    donations = store.list_donations()
    shelters = store.list_shelters()
    volunteers = store.list_users(role=ROLE_VOLUNTEER)
    deliveries = store.list_deliveries()
    inventory = store.list_inventory()

    total_items_donated = sum(int(d.get("quantity", 0)) for d in donations if d.get("status") != "Rejected")
    completed_deliveries = sum(1 for d in deliveries if d.get("status") in {"Delivered", "Confirmed"})
    available_items = sum(int(i.get("available_quantity", 0)) for i in inventory)

    return ok(
        {
            "total_donations": len(donations),
            "total_items_donated": total_items_donated,
            "available_items": available_items,
            "registered_shelters": len(shelters),
            "registered_volunteers": len(volunteers),
            "completed_deliveries": completed_deliveries,
            "is_live": True,
        },
        origin=origin,
    )


def handle_admin_dashboard(user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN})
    donations = store.list_donations()
    inventory = store.list_inventory()
    shelters = store.list_shelters()
    users = store.list_users()
    requests = store.list_requests()
    deliveries = store.list_deliveries()
    logs = store.list_activity_logs()[:10]

    available_blankets = sum(int(i.get("available_quantity", 0)) for i in inventory if i.get("category") == "Blankets")
    available_jackets = sum(int(i.get("available_quantity", 0)) for i in inventory if i.get("category") == "Jackets")
    total_available_inventory = sum(int(i.get("available_quantity", 0)) for i in inventory)

    metrics = {
        "total_donations": len(donations),
        "pending_donations": sum(1 for d in donations if d.get("status") == "Pending"),
        "available_blankets": available_blankets,
        "available_jackets": available_jackets,
        "total_available_inventory": total_available_inventory,
        "registered_shelters": len(shelters),
        "registered_volunteers": sum(1 for u in users if u.get("role") == ROLE_VOLUNTEER),
        "registered_donors": sum(1 for u in users if u.get("role") == ROLE_DONOR),
        "pending_requests": sum(1 for r in requests if r.get("status") == "Pending"),
        "active_deliveries": sum(1 for d in deliveries if d.get("status") in {"Scheduled", "Assigned", "In Transit"}),
        "completed_deliveries": sum(1 for d in deliveries if d.get("status") in {"Delivered", "Confirmed"}),
    }

    return ok({"metrics": metrics, "recent_activity": logs}, origin=origin)


def handle_admin_analytics(user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN})
    donations = store.list_donations()
    requests = store.list_requests()
    deliveries = store.list_deliveries()

    by_category: Dict[str, int] = defaultdict(int)
    by_status: Dict[str, int] = defaultdict(int)
    monthly: Dict[str, int] = defaultdict(int)
    demand: Dict[str, int] = defaultdict(int)

    for d in donations:
        by_category[d.get("category", "Other")] += int(d.get("quantity", 0))
        by_status[d.get("status", "Pending")] += 1
        month = str(d.get("created_at", ""))[:7] or "Unknown"
        monthly[month] += int(d.get("quantity", 0))

    for r in requests:
        if r.get("status") != "Rejected":
            demand[r.get("category", "Other")] += int(r.get("quantity", 0))

    return ok(
        {
            "donations_by_category": [{"name": k, "quantity": v} for k, v in sorted(by_category.items(), key=lambda x: -x[1])],
            "donation_status_distribution": [{"name": k, "count": v} for k, v in sorted(by_status.items())],
            "shelter_supply_demand": [{"name": k, "requested": v} for k, v in sorted(demand.items(), key=lambda x: -x[1])],
            "monthly_donation_trends": [{"month": k, "quantity": v} for k, v in sorted(monthly.items())],
            "delivery_summary": {
                "total": len(deliveries),
                "completed": sum(1 for d in deliveries if d.get("status") in {"Delivered", "Confirmed"}),
                "in_transit": sum(1 for d in deliveries if d.get("status") == "In Transit"),
            },
        },
        origin=origin,
    )


def handle_admin_users(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN})
    query = event.get("queryStringParameters") or {}
    limit, cursor = parse_pagination(query)
    role_filter = query.get("role") or None
    if role_filter and role_filter not in ALL_ROLES:
        raise ValidationError("Invalid role filter.")

    users = store.list_users(role=role_filter)
    page, meta = paginate_list(users, limit, cursor)
    return ok(page, meta=meta, origin=origin)


def handle_admin_update_user_status(target_user_id: str, event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN})
    validate_safe_id(target_user_id, "user ID")
    target = store.get_user(target_user_id)
    if not target:
        raise NotFoundError("User not found.")

    body = parse_json_body(event)
    updates: Dict[str, Any] = {}
    if "status" in body:
        updates["status"] = require_enum(body, "status", {"Active", "Disabled"})
    if "role" in body:
        updates["role"] = require_enum(body, "role", ALL_ROLES)
    if not updates:
        raise ValidationError("Provide 'status' or 'role' to update.")

    if target_user_id == user["user_id"]:
        if updates.get("status") == "Disabled":
            raise ConflictError("You cannot disable your own administrator account.")
        if "role" in updates and updates["role"] != ROLE_ADMIN:
            raise ConflictError("You cannot remove your own ADMIN role.")

    # Keep Amazon Cognito groups in sync so demoting an ADMIN actually takes effect
    if "role" in updates and not LOCAL_DEV_MODE and COGNITO_USER_POOL_ID:
        new_role = updates["role"]
        cognito_username = target.get("email") or target_user_id
        cognito = boto3.client("cognito-idp", region_name=AWS_REGION)
        try:
            existing = cognito.admin_list_groups_for_user(
                UserPoolId=COGNITO_USER_POOL_ID,
                Username=cognito_username,
            ).get("Groups", [])
            existing_names = {g.get("GroupName") for g in existing}
            if new_role not in existing_names:
                cognito.admin_add_user_to_group(
                    UserPoolId=COGNITO_USER_POOL_ID,
                    Username=cognito_username,
                    GroupName=new_role,
                )
            for grp in existing_names:
                if grp in ALL_ROLES and grp != new_role:
                    cognito.admin_remove_user_from_group(
                        UserPoolId=COGNITO_USER_POOL_ID,
                        Username=cognito_username,
                        GroupName=grp,
                    )
        except ClientError as exc:
            raise ApiError("Could not sync user role with Cognito. Please try again.", status_code=502) from exc

    updated = store.update_user(target_user_id, updates)
    record_activity(
        store,
        actor=user,
        action="USER_UPDATED_BY_ADMIN",
        entity_type="User",
        entity_id=target_user_id,
        summary=f"Admin updated user {target.get('email')}: {updates}.",
        metadata=updates,
    )
    return ok(updated, origin=origin)


def handle_admin_activity(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    require_role(user, {ROLE_ADMIN})
    query = event.get("queryStringParameters") or {}
    limit, cursor = parse_pagination(query)
    entity_type = query.get("entity_type") or None
    actor_id = query.get("actor_id") or None

    logs = store.list_activity_logs(entity_type=entity_type, actor_id=actor_id)
    page, meta = paginate_list(logs, limit, cursor)
    return ok(page, meta=meta, origin=origin)
