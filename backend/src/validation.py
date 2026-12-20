"""Strict request payload validation and sanitization helpers."""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, Iterable, List, Optional

from responses import ValidationError

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")
PHONE_RE = re.compile(r"^[0-9+\-\s()]{7,20}$")
SAFE_S3_KEY_RE = re.compile(r"^donations/[A-Za-z0-9_\-/]+\.(jpg|jpeg|png|webp)$")
SAFE_PROOF_KEY_RE = re.compile(r"^proofs/[A-Za-z0-9_\-/]+\.(jpg|jpeg|png|webp)$")
SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_\-]{4,80}$")


def require_str(
    data: Dict[str, Any],
    field: str,
    *,
    min_len: int = 1,
    max_len: int = 300,
    label: Optional[str] = None,
) -> str:
    value = data.get(field)
    name = label or field
    if not isinstance(value, str):
        raise ValidationError(f"'{name}' is required and must be text.")
    cleaned = value.strip()
    if len(cleaned) < min_len:
        raise ValidationError(f"'{name}' must be at least {min_len} characters.")
    if len(cleaned) > max_len:
        raise ValidationError(f"'{name}' must not exceed {max_len} characters.")
    return cleaned


def optional_str(
    data: Dict[str, Any],
    field: str,
    *,
    max_len: int = 500,
    default: str = "",
) -> str:
    value = data.get(field)
    if value is None or value == "":
        return default
    if not isinstance(value, str):
        raise ValidationError(f"'{field}' must be text.")
    cleaned = value.strip()
    if len(cleaned) > max_len:
        raise ValidationError(f"'{field}' must not exceed {max_len} characters.")
    return cleaned


def require_email(data: Dict[str, Any], field: str = "email") -> str:
    email = require_str(data, field, min_len=5, max_len=254, label="Email").lower()
    if not EMAIL_RE.match(email):
        raise ValidationError("Please provide a valid email address.")
    return email


def require_password(data: Dict[str, Any], field: str = "password") -> str:
    pw = data.get(field)
    if not isinstance(pw, str):
        raise ValidationError("Password is required.")
    if len(pw) < 8 or len(pw) > 128:
        raise ValidationError("Password must be between 8 and 128 characters.")
    if not re.search(r"[A-Z]", pw):
        raise ValidationError("Password must include at least one uppercase letter.")
    if not re.search(r"[a-z]", pw):
        raise ValidationError("Password must include at least one lowercase letter.")
    if not re.search(r"[0-9]", pw):
        raise ValidationError("Password must include at least one number.")
    if not re.search(r"[^A-Za-z0-9]", pw):
        raise ValidationError("Password must include at least one symbol.")
    return pw


def optional_phone(data: Dict[str, Any], field: str = "phone") -> str:
    phone = optional_str(data, field, max_len=24)
    if phone and not PHONE_RE.match(phone):
        raise ValidationError("Please provide a valid phone number.")
    return phone


def require_int(
    data: Dict[str, Any],
    field: str,
    *,
    min_val: int = 1,
    max_val: int = 100000,
) -> int:
    value = data.get(field)
    if isinstance(value, bool) or value is None:
        raise ValidationError(f"'{field}' must be an integer.")
    try:
        num = int(value)
    except (ValueError, TypeError) as exc:
        raise ValidationError(f"'{field}' must be an integer.") from exc
    if str(value).strip() != str(num) and not isinstance(value, int):
        raise ValidationError(f"'{field}' must be a whole number.")
    if num < min_val or num > max_val:
        raise ValidationError(f"'{field}' must be between {min_val} and {max_val}.")
    return num


def optional_int(
    data: Dict[str, Any],
    field: str,
    *,
    min_val: int = 0,
    max_val: int = 100000,
    default: Optional[int] = None,
) -> Optional[int]:
    if field not in data or data.get(field) is None or data.get(field) == "":
        return default
    return require_int(data, field, min_val=min_val, max_val=max_val)


def require_enum(data: Dict[str, Any], field: str, allowed: Iterable[str]) -> str:
    value = require_str(data, field, min_len=1, max_len=80)
    allowed_set = set(allowed)
    if value not in allowed_set:
        raise ValidationError(f"'{field}' must be one of: {', '.join(sorted(allowed_set))}.")
    return value


def validate_safe_id(value: str, label: str = "id") -> str:
    if not value or not SAFE_ID_RE.match(value):
        raise ValidationError(f"Invalid {label} format.")
    return value


def validate_image_keys(raw_keys: Any) -> List[str]:
    if raw_keys is None:
        return []
    if not isinstance(raw_keys, list):
        raise ValidationError("'image_keys' must be a list of uploaded image keys.")
    if len(raw_keys) > 5:
        raise ValidationError("A maximum of 5 images can be attached per donation.")
    cleaned: List[str] = []
    for key in raw_keys:
        if not isinstance(key, str) or ".." in key or not SAFE_S3_KEY_RE.match(key.strip()):
            raise ValidationError("Invalid donation image key provided.")
        cleaned.append(key.strip())
    return cleaned


def validate_proof_key(raw_key: Any) -> str:
    if raw_key is None or raw_key == "":
        return ""
    if not isinstance(raw_key, str) or ".." in raw_key or not SAFE_PROOF_KEY_RE.match(raw_key.strip()):
        raise ValidationError("Invalid proof image key provided.")
    return raw_key.strip()


def require_geo_tag(raw: Any, label: str = "GPS geo-tag") -> Dict[str, Any]:
    """Validate mandatory GPS coordinates and return DynamoDB-safe Decimal values."""
    if not isinstance(raw, dict):
        raise ValidationError(f"{label} is required. Please enable location services and recapture the photo.")
    try:
        lat = Decimal(str(raw.get("lat")))
        lng = Decimal(str(raw.get("lng")))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValidationError(f"Invalid {label} coordinates.") from exc
    if not lat.is_finite() or not lng.is_finite():
        raise ValidationError(f"Invalid {label} coordinates.")
    if lat < Decimal("-90") or lat > Decimal("90"):
        raise ValidationError("Latitude must be between -90 and 90.")
    if lng < Decimal("-180") or lng > Decimal("180"):
        raise ValidationError("Longitude must be between -180 and 180.")

    geo: Dict[str, Any] = {
        "lat": round(lat, 6),
        "lng": round(lng, 6),
    }
    raw_acc = raw.get("accuracy_m")
    if raw_acc is not None and raw_acc != "":
        try:
            acc = Decimal(str(raw_acc))
            if acc.is_finite() and acc >= 0 and acc <= Decimal("100000"):
                geo["accuracy_m"] = round(acc, 1)
        except (InvalidOperation, TypeError, ValueError):
            pass
    raw_ts = raw.get("captured_at")
    if isinstance(raw_ts, str) and raw_ts.strip():
        geo["captured_at"] = raw_ts.strip()[:40]
    return geo
