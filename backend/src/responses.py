"""Consistent JSON API responses, safe errors, CORS headers, and pagination."""

from __future__ import annotations

import base64
import json
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from config import ALLOWED_ORIGIN, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT


class ApiError(Exception):
    """Base structured HTTP error."""

    status_code: int = 400
    error_code: str = "BAD_REQUEST"

    def __init__(self, message: str, status_code: Optional[int] = None, error_code: Optional[str] = None, details: Any = None):
        super().__init__(message)
        self.message = message
        if status_code is not None:
            self.status_code = status_code
        if error_code is not None:
            self.error_code = error_code
        self.details = details


class ValidationError(ApiError):
    status_code = 400
    error_code = "VALIDATION_ERROR"


class UnauthorizedError(ApiError):
    status_code = 401
    error_code = "UNAUTHORIZED"


class ForbiddenError(ApiError):
    status_code = 403
    error_code = "FORBIDDEN"


class NotFoundError(ApiError):
    status_code = 404
    error_code = "NOT_FOUND"


class ConflictError(ApiError):
    status_code = 409
    error_code = "CONFLICT"


class ServiceUnavailableError(ApiError):
    status_code = 503
    error_code = "SERVICE_UNAVAILABLE"


class DecimalEncoder(json.JSONEncoder):
    def default(self, obj: Any) -> Any:
        if isinstance(obj, Decimal):
            if obj % 1 == 0:
                return int(obj)
            return float(obj)
        return super().default(obj)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def cors_headers(origin: Optional[str] = None) -> Dict[str, str]:
    allowed = ALLOWED_ORIGIN
    allow_origin = allowed
    if allowed == "*":
        allow_origin = "*"
    elif origin and origin in {o.strip() for o in allowed.split(",")}:
        allow_origin = origin
    else:
        allow_origin = allowed.split(",")[0].strip()

    return {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": allow_origin,
        "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Api-Key,X-Amz-Security-Token",
        "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Cache-Control": "no-store",
    }


def make_response(
    status_code: int,
    data: Any = None,
    *,
    meta: Optional[Dict[str, Any]] = None,
    error: Optional[Dict[str, Any]] = None,
    request_origin: Optional[str] = None,
) -> Dict[str, Any]:
    body: Dict[str, Any] = {"success": 200 <= status_code < 300}
    if body["success"]:
        body["data"] = data
        if meta is not None:
            body["meta"] = meta
    else:
        body["error"] = error or {"code": "ERROR", "message": "Request failed."}

    return {
        "statusCode": status_code,
        "headers": cors_headers(request_origin),
        "body": json.dumps(body, cls=DecimalEncoder),
    }


def ok(data: Any = None, status_code: int = 200, meta: Optional[Dict[str, Any]] = None, origin: Optional[str] = None) -> Dict[str, Any]:
    return make_response(status_code, data=data, meta=meta, request_origin=origin)


def fail(err: ApiError, origin: Optional[str] = None) -> Dict[str, Any]:
    payload: Dict[str, Any] = {"code": err.error_code, "message": err.message}
    if err.details is not None:
        payload["details"] = err.details
    return make_response(err.status_code, error=payload, request_origin=origin)


def parse_json_body(event: Dict[str, Any]) -> Dict[str, Any]:
    raw = event.get("body")
    if raw is None or raw == "":
        return {}
    if event.get("isBase64Encoded"):
        try:
            raw = base64.b64decode(raw).decode("utf-8")
        except Exception as exc:
            raise ValidationError("Invalid base64 request body.") from exc
    if isinstance(raw, dict):
        return raw
    try:
        parsed = json.loads(raw)
    except (json.JSONDecodeError, TypeError) as exc:
        raise ValidationError("Request body must be valid JSON.") from exc
    if not isinstance(parsed, dict):
        raise ValidationError("Request body must be a JSON object.")
    return parsed


def parse_pagination(query: Dict[str, str]) -> Tuple[int, Optional[str]]:
    raw_limit = query.get("limit", str(DEFAULT_PAGE_LIMIT))
    try:
        limit = int(raw_limit)
    except (ValueError, TypeError) as exc:
        raise ValidationError("Query parameter 'limit' must be an integer.") from exc
    if limit < 1 or limit > MAX_PAGE_LIMIT:
        raise ValidationError(f"Query parameter 'limit' must be between 1 and {MAX_PAGE_LIMIT}.")
    cursor = query.get("cursor") or None
    return limit, cursor


def paginate_list(items: List[Dict[str, Any]], limit: int, cursor: Optional[str] = None) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    offset = 0
    if cursor:
        try:
            decoded = base64.urlsafe_b64decode(cursor.encode("ascii")).decode("ascii")
            offset = int(decoded)
            if offset < 0:
                raise ValueError("negative offset")
        except Exception as exc:
            raise ValidationError("Invalid pagination cursor.") from exc

    page = items[offset : offset + limit]
    next_offset = offset + limit
    next_cursor = None
    if next_offset < len(items):
        next_cursor = base64.urlsafe_b64encode(str(next_offset).encode("ascii")).decode("ascii")

    meta = {
        "count": len(page),
        "total": len(items),
        "limit": limit,
        "next_cursor": next_cursor,
        "has_more": next_cursor is not None,
    }
    return page, meta
