"""Authentication handlers: register, login, current user profile."""

from __future__ import annotations

import uuid
from typing import Any, Dict

import boto3
from botocore.exceptions import ClientError

from audit import record_activity
from auth import hash_password, issue_local_token, verify_password
from config import (
    AWS_REGION,
    COGNITO_CLIENT_ID,
    COGNITO_USER_POOL_ID,
    LOCAL_DEV_MODE,
    ROLE_SHELTER,
    SELF_REGISTERABLE_ROLES,
)
from responses import (
    ApiError,
    ConflictError,
    ServiceUnavailableError,
    UnauthorizedError,
    ValidationError,
    ok,
    parse_json_body,
    utc_now_iso,
)
from validation import optional_phone, optional_str, require_email, require_enum, require_password, require_str


def handle_register(event: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    body = parse_json_body(event)
    email = require_email(body)
    password = require_password(body)
    name = require_str(body, "name", min_len=2, max_len=120, label="Full name")
    # Security: NEVER allow public self-registration as ADMIN.
    role = require_enum(body, "role", SELF_REGISTERABLE_ROLES)
    phone = optional_phone(body)
    address = optional_str(body, "address", max_len=300)
    city = optional_str(body, "city", max_len=100)
    organization_name = optional_str(body, "organization_name", max_len=160)

    if store.get_user_by_email(email):
        raise ConflictError("An account with this email already exists.")

    now = utc_now_iso()
    token_bundle: Dict[str, Any] = {}

    if LOCAL_DEV_MODE:
        user_id = f"usr_{uuid.uuid4().hex[:16]}"
        pw_hash, pw_salt = hash_password(password)
        user_record: Dict[str, Any] = {
            "user_id": user_id,
            "owner_id": user_id,
            "email": email,
            "name": name,
            "role": role,
            "phone": phone,
            "address": address,
            "city": city,
            "organization_name": organization_name,
            "status": "Active",
            "password_hash": pw_hash,
            "password_salt": pw_salt,
            "created_at": now,
            "updated_at": now,
        }
        public_user = store.put_user(user_record)
        token_bundle = {
            "id_token": issue_local_token(public_user),
            "access_token": issue_local_token(public_user),
            "token_type": "Bearer",
            "expires_in": 28800,
        }
    else:
        if not COGNITO_USER_POOL_ID or not COGNITO_CLIENT_ID:
            raise ServiceUnavailableError("Authentication service is not configured.")
        cognito = boto3.client("cognito-idp", region_name=AWS_REGION)
        try:
            signup_resp = cognito.sign_up(
                ClientId=COGNITO_CLIENT_ID,
                Username=email,
                Password=password,
                UserAttributes=[
                    {"Name": "email", "Value": email},
                    {"Name": "name", "Value": name},
                ],
            )
            user_id = signup_resp["UserSub"]
            # Confirm user & assign non-admin Cognito group
            cognito.admin_confirm_sign_up(UserPoolId=COGNITO_USER_POOL_ID, Username=email)
            cognito.admin_add_user_to_group(
                UserPoolId=COGNITO_USER_POOL_ID,
                Username=email,
                GroupName=role,
            )
            auth_resp = cognito.initiate_auth(
                ClientId=COGNITO_CLIENT_ID,
                AuthFlow="USER_PASSWORD_AUTH",
                AuthParameters={"USERNAME": email, "PASSWORD": password},
            )
            res = auth_resp.get("AuthenticationResult", {})
            token_bundle = {
                "id_token": res.get("IdToken", ""),
                "access_token": res.get("AccessToken", ""),
                "refresh_token": res.get("RefreshToken", ""),
                "token_type": res.get("TokenType", "Bearer"),
                "expires_in": res.get("ExpiresIn", 3600),
            }
        except ClientError as exc:
            code = exc.response["Error"]["Code"]
            if code == "UsernameExistsException":
                raise ConflictError("An account with this email already exists.") from exc
            if code == "InvalidPasswordException":
                raise ValidationError("Password does not meet security requirements.") from exc
            raise ApiError("Registration could not be completed. Please try again.", status_code=400) from exc

        user_record = {
            "user_id": user_id,
            "owner_id": user_id,
            "email": email,
            "name": name,
            "role": role,
            "phone": phone,
            "address": address,
            "city": city,
            "organization_name": organization_name,
            "status": "Active",
            "created_at": now,
            "updated_at": now,
        }
        public_user = store.put_user(user_record)

    # Auto-create shelter record skeleton if registering as a shelter with org name
    shelter_profile = None
    if role == ROLE_SHELTER and organization_name:
        shelter_id = f"shl_{uuid.uuid4().hex[:12]}"
        shelter_profile = store.put_shelter({
            "shelter_id": shelter_id,
            "owner_id": user_id,
            "name": organization_name,
            "contact_person": name,
            "email": email,
            "phone": phone,
            "address": address or "Address pending update",
            "city": city or "City pending update",
            "capacity": 50,
            "current_occupancy": 0,
            "notes": "",
            "status": "Active",
            "created_at": now,
            "updated_at": now,
        })

    record_activity(
        store,
        actor=public_user,
        action="USER_REGISTERED",
        entity_type="User",
        entity_id=user_id,
        summary=f"{name} registered as {role}.",
        metadata={"role": role},
    )

    return ok(
        {
            "user": public_user,
            "shelter": shelter_profile,
            "tokens": token_bundle,
        },
        status_code=201,
        origin=origin,
    )


def handle_login(event: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    body = parse_json_body(event)
    email = require_email(body)
    password = body.get("password")
    if not isinstance(password, str) or not password:
        raise ValidationError("Password is required.")

    if LOCAL_DEV_MODE:
        user_record = store.get_user_by_email(email, include_secrets=True)
        if not user_record or not user_record.get("password_hash"):
            raise UnauthorizedError("Invalid email or password.")
        if not verify_password(password, user_record["password_hash"], user_record.get("password_salt", "")):
            raise UnauthorizedError("Invalid email or password.")
        if user_record.get("status") == "Disabled":
            raise UnauthorizedError("Your account has been disabled.")
        public_user = {k: v for k, v in user_record.items() if k not in {"password_hash", "password_salt"}}
        token_bundle = {
            "id_token": issue_local_token(public_user),
            "access_token": issue_local_token(public_user),
            "token_type": "Bearer",
            "expires_in": 28800,
        }
        return ok({"user": public_user, "tokens": token_bundle}, origin=origin)

    if not COGNITO_CLIENT_ID:
        raise ServiceUnavailableError("Authentication service is not configured.")
    cognito = boto3.client("cognito-idp", region_name=AWS_REGION)
    try:
        auth_resp = cognito.initiate_auth(
            ClientId=COGNITO_CLIENT_ID,
            AuthFlow="USER_PASSWORD_AUTH",
            AuthParameters={"USERNAME": email, "PASSWORD": password},
        )
    except ClientError as exc:
        code = exc.response["Error"]["Code"]
        if code in {"NotAuthorizedException", "UserNotFoundException"}:
            raise UnauthorizedError("Invalid email or password.") from exc
        raise ApiError("Sign in failed. Please try again.", status_code=400) from exc

    res = auth_resp.get("AuthenticationResult", {})
    public_user = store.get_user_by_email(email)
    if not public_user:
        raise UnauthorizedError("Account profile not found.")
    if public_user.get("status") == "Disabled":
        raise UnauthorizedError("Your account has been disabled.")

    return ok(
        {
            "user": public_user,
            "tokens": {
                "id_token": res.get("IdToken", ""),
                "access_token": res.get("AccessToken", ""),
                "refresh_token": res.get("RefreshToken", ""),
                "token_type": res.get("TokenType", "Bearer"),
                "expires_in": res.get("ExpiresIn", 3600),
            },
        },
        origin=origin,
    )


def handle_me(user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    profile = store.get_user(user["user_id"])
    shelters = store.list_shelters(owner_id=user["user_id"]) if user["role"] == ROLE_SHELTER else []
    return ok(
        {
            "user": profile,
            "shelter": shelters[0] if shelters else None,
        },
        origin=origin,
    )


def handle_update_me(event: Dict[str, Any], user: Dict[str, Any], store: Any, origin: str | None = None) -> Dict[str, Any]:
    body = parse_json_body(event)
    updates: Dict[str, Any] = {}
    if "name" in body:
        updates["name"] = require_str(body, "name", min_len=2, max_len=120, label="Full name")
    if "phone" in body:
        updates["phone"] = optional_phone(body)
    if "address" in body:
        updates["address"] = optional_str(body, "address", max_len=300)
    if "city" in body:
        updates["city"] = optional_str(body, "city", max_len=100)
    if "organization_name" in body:
        updates["organization_name"] = optional_str(body, "organization_name", max_len=160)
    if "availability_note" in body:
        updates["availability_note"] = optional_str(body, "availability_note", max_len=200)
    if not updates:
        raise ValidationError("No valid profile fields provided to update.")
    # Security: NEVER allow changing role or status via /auth/me!
    updated = store.update_user(user["user_id"], updates)
    return ok({"user": updated}, origin=origin)
