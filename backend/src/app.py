"""BlanketRun unified AWS Lambda REST API router."""

from __future__ import annotations

import re
import sys
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

# Ensure src directory is importable in both AWS Lambda and pytest
_SRC_DIR = str(Path(__file__).resolve().parent)
if _SRC_DIR not in sys.path:
    sys.path.insert(0, _SRC_DIR)

from auth import require_auth
from config import ENVIRONMENT, LOCAL_DEV_MODE
from db import get_store
from handlers.admin_handler import (
    handle_admin_activity,
    handle_admin_analytics,
    handle_admin_dashboard,
    handle_admin_update_user_status,
    handle_admin_users,
    handle_public_stats,
)
from handlers.auth_handler import handle_login, handle_me, handle_register, handle_update_me
from handlers.deliveries_handler import (
    handle_get_delivery,
    handle_list_deliveries,
    handle_send_thank_you,
    handle_update_delivery_status,
)
from handlers.notifications_handler import (
    handle_donor_reply,
    handle_list_notifications,
    handle_mark_notifications_read,
)
from handlers.donations_handler import (
    handle_create_donation,
    handle_get_donation,
    handle_list_donations,
    handle_update_donation_status,
    handle_upload_url,
)
from handlers.inventory_handler import (
    handle_create_inventory,
    handle_list_inventory,
    handle_update_inventory,
)
from handlers.requests_handler import (
    handle_allocate_request,
    handle_create_request,
    handle_get_request,
    handle_list_requests,
    handle_update_request,
    handle_update_request_status,
)
from handlers.shelters_handler import (
    handle_create_shelter,
    handle_get_shelter,
    handle_list_shelters,
    handle_update_shelter,
)
from handlers.tasks_handler import (
    handle_claim_task,
    handle_create_task,
    handle_get_task,
    handle_list_tasks,
    handle_task_upload_url,
    handle_update_task_status,
)
from logger import get_logger, log_event
from responses import ApiError, NotFoundError, cors_headers, fail, ok, utc_now_iso

logger = get_logger("blanketrun.api")

# Regex route definitions: (method, pattern, requires_auth, handler)
RouteEntry = Tuple[str, re.Pattern[str], bool, Callable[..., Dict[str, Any]]]


def _normalize_path(event: Dict[str, Any]) -> str:
    raw_path = event.get("path") or event.get("rawPath") or "/"
    # Strip stage prefix if present (e.g., /dev/donations -> /donations)
    stage = (event.get("requestContext") or {}).get("stage")
    if stage and raw_path.startswith(f"/{stage}/"):
        raw_path = raw_path[len(stage) + 1 :]
    elif stage and raw_path == f"/{stage}":
        raw_path = "/"
    if len(raw_path) > 1 and raw_path.endswith("/"):
        raw_path = raw_path[:-1]
    return raw_path


def _extract_origin(event: Dict[str, Any]) -> Optional[str]:
    headers = event.get("headers") or {}
    return headers.get("origin") or headers.get("Origin")


def _dispatch(method: str, path: str, event: Dict[str, Any], store: Any, origin: Optional[str]) -> Dict[str, Any]:
    # ---------------- PUBLIC ROUTES ----------------
    if method == "GET" and path == "/health":
        return ok(
            {
                "service": "BlanketRun API",
                "status": "healthy",
                "environment": ENVIRONMENT,
                "mode": "local_dev" if LOCAL_DEV_MODE else "aws",
                "timestamp": utc_now_iso(),
            },
            origin=origin,
        )

    if method == "GET" and path == "/public/stats":
        return handle_public_stats(store, origin=origin)

    if method == "POST" and path == "/auth/register":
        return handle_register(event, store, origin=origin)

    if method == "POST" and path == "/auth/login":
        return handle_login(event, store, origin=origin)

    # ---------------- PROTECTED ROUTES ----------------
    user = require_auth(event, store)

    # Notifications & thank-you chat
    if path == "/notifications" and method == "GET":
        return handle_list_notifications(user, store, origin=origin)

    if path == "/notifications/read" and method == "POST":
        return handle_mark_notifications_read(user, store, origin=origin)

    # Auth / Profile
    if path == "/auth/me":
        if method == "GET":
            return handle_me(user, store, origin=origin)
        if method == "PATCH":
            return handle_update_me(event, user, store, origin=origin)

    # Donations
    if path == "/donations/upload-url" and method == "POST":
        return handle_upload_url(event, user, origin=origin)

    if path == "/donations":
        if method == "POST":
            return handle_create_donation(event, user, store, origin=origin)
        if method == "GET":
            return handle_list_donations(event, user, store, origin=origin)

    m = re.fullmatch(r"/donations/([^/]+)/status", path)
    if m and method == "PATCH":
        return handle_update_donation_status(m.group(1), event, user, store, origin=origin)

    m = re.fullmatch(r"/donations/([^/]+)/reply", path)
    if m and method == "POST":
        return handle_donor_reply(m.group(1), event, user, store, origin=origin)

    m = re.fullmatch(r"/donations/([^/]+)", path)
    if m and method == "GET":
        return handle_get_donation(m.group(1), user, store, origin=origin)

    # Shelters
    if path == "/shelters":
        if method == "POST":
            return handle_create_shelter(event, user, store, origin=origin)
        if method == "GET":
            return handle_list_shelters(event, user, store, origin=origin)

    m = re.fullmatch(r"/shelters/([^/]+)", path)
    if m:
        if method == "GET":
            return handle_get_shelter(m.group(1), user, store, origin=origin)
        if method == "PATCH":
            return handle_update_shelter(m.group(1), event, user, store, origin=origin)

    # Supply Requests
    if path == "/requests":
        if method == "POST":
            return handle_create_request(event, user, store, origin=origin)
        if method == "GET":
            return handle_list_requests(event, user, store, origin=origin)

    m = re.fullmatch(r"/requests/([^/]+)/status", path)
    if m and method == "PATCH":
        return handle_update_request_status(m.group(1), event, user, store, origin=origin)

    m = re.fullmatch(r"/requests/([^/]+)/allocate", path)
    if m and method == "POST":
        return handle_allocate_request(m.group(1), event, user, store, origin=origin)

    m = re.fullmatch(r"/requests/([^/]+)", path)
    if m:
        if method == "GET":
            return handle_get_request(m.group(1), user, store, origin=origin)
        if method == "PATCH":
            return handle_update_request(m.group(1), event, user, store, origin=origin)

    # Inventory
    if path == "/inventory":
        if method == "GET":
            return handle_list_inventory(event, user, store, origin=origin)
        if method == "POST":
            return handle_create_inventory(event, user, store, origin=origin)

    m = re.fullmatch(r"/inventory/([^/]+)", path)
    if m and method == "PATCH":
        return handle_update_inventory(m.group(1), event, user, store, origin=origin)

    # Volunteer Tasks
    if path == "/tasks":
        if method == "GET":
            return handle_list_tasks(event, user, store, origin=origin)
        if method == "POST":
            return handle_create_task(event, user, store, origin=origin)

    m = re.fullmatch(r"/tasks/([^/]+)/claim", path)
    if m and method == "POST":
        return handle_claim_task(m.group(1), user, store, origin=origin)

    m = re.fullmatch(r"/tasks/([^/]+)/upload-url", path)
    if m and method == "POST":
        return handle_task_upload_url(m.group(1), event, user, store, origin=origin)

    m = re.fullmatch(r"/tasks/([^/]+)/status", path)
    if m and method == "PATCH":
        return handle_update_task_status(m.group(1), event, user, store, origin=origin)

    m = re.fullmatch(r"/tasks/([^/]+)", path)
    if m and method == "GET":
        return handle_get_task(m.group(1), user, store, origin=origin)

    # Deliveries
    if path == "/deliveries" and method == "GET":
        return handle_list_deliveries(event, user, store, origin=origin)

    m = re.fullmatch(r"/deliveries/([^/]+)/status", path)
    if m and method == "PATCH":
        return handle_update_delivery_status(m.group(1), event, user, store, origin=origin)

    m = re.fullmatch(r"/deliveries/([^/]+)/thank-you", path)
    if m and method == "POST":
        return handle_send_thank_you(m.group(1), event, user, store, origin=origin)

    m = re.fullmatch(r"/deliveries/([^/]+)", path)
    if m and method == "GET":
        return handle_get_delivery(m.group(1), user, store, origin=origin)

    # Admin
    if path == "/admin/dashboard" and method == "GET":
        return handle_admin_dashboard(user, store, origin=origin)

    if path == "/admin/analytics" and method == "GET":
        return handle_admin_analytics(user, store, origin=origin)

    if path == "/admin/users" and method == "GET":
        return handle_admin_users(event, user, store, origin=origin)

    m = re.fullmatch(r"/admin/users/([^/]+)", path)
    if m and method == "PATCH":
        return handle_admin_update_user_status(m.group(1), event, user, store, origin=origin)

    if path == "/admin/activity" and method == "GET":
        return handle_admin_activity(event, user, store, origin=origin)

    raise NotFoundError(f"Route not found: {method} {path}")


def lambda_handler(event: Dict[str, Any], context: Any = None) -> Dict[str, Any]:
    origin = _extract_origin(event)
    method = str(
        event.get("httpMethod")
        or (event.get("requestContext") or {}).get("http", {}).get("method")
        or "GET"
    ).upper()
    path = _normalize_path(event)

    if method == "OPTIONS":
        return {"statusCode": 204, "headers": cors_headers(origin), "body": ""}

    store = get_store()
    try:
        resp = _dispatch(method, path, event, store, origin)
        log_event(logger, "INFO", "api_request", method=method, path=path, status=resp["statusCode"])
        return resp
    except ApiError as err:
        log_event(
            logger,
            "WARNING",
            "api_error",
            method=method,
            path=path,
            status=err.status_code,
            code=err.error_code,
        )
        return fail(err, origin=origin)
    except Exception:
        log_event(logger, "ERROR", "unhandled_exception", method=method, path=path)
        logger.exception("Unhandled exception while processing request")
        return fail(ApiError("An unexpected server error occurred.", status_code=500, error_code="INTERNAL_ERROR"), origin=origin)
