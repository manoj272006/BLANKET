"""Authentication, Cognito JWT verification, and server-side RBAC.

Security guarantees:
- In production (LOCAL_DEV_MODE=false), tokens are verified against Amazon Cognito
  (either API Gateway CognitoAuthorizer claims or RS256 JWKS verification).
- User roles and ownership are NEVER trusted from request payloads.
  Canonical role is loaded from DynamoDB UsersTable / verified Cognito groups.
- ADMIN cannot be self-assigned during public registration.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import time
import urllib.request
from typing import Any, Dict, Iterable, Optional, Tuple

import jwt
from jwt import PyJWKClient

from config import (
    ALL_ROLES,
    AWS_REGION,
    COGNITO_CLIENT_ID,
    COGNITO_USER_POOL_ID,
    LOCAL_DEV_MODE,
    ROLE_ADMIN,
    ROLE_DONOR,
)
from responses import ForbiddenError, UnauthorizedError

# Ephemeral dev-only secret used ONLY when LOCAL_DEV_MODE=true.
_LOCAL_JWT_SECRET = os.getenv("LOCAL_JWT_SECRET") or secrets.token_hex(32)
_JWKS_CLIENT: Optional[PyJWKClient] = None


def hash_password(password: str, salt: Optional[str] = None) -> Tuple[str, str]:
    """PBKDF2-HMAC-SHA256 salted password hash (used strictly in LOCAL_DEV_MODE)."""
    chosen_salt = salt or secrets.token_hex(16)
    derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        chosen_salt.encode("utf-8"),
        120_000,
    ).hex()
    return derived, chosen_salt


def verify_password(password: str, stored_hash: str, salt: str) -> bool:
    candidate, _ = hash_password(password, salt)
    return hmac.compare_digest(candidate, stored_hash)


def issue_local_token(user: Dict[str, Any], ttl_seconds: int = 3600 * 8) -> str:
    if not LOCAL_DEV_MODE:
        raise RuntimeError("Local token issuance is disabled outside LOCAL_DEV_MODE.")
    now = int(time.time())
    payload = {
        "sub": user["user_id"],
        "email": user["email"],
        "name": user["name"],
        "cognito:groups": [user["role"]],
        "token_use": "id",
        "iat": now,
        "exp": now + ttl_seconds,
        "iss": "blanketrun-local-dev",
    }
    return jwt.encode(payload, _LOCAL_JWT_SECRET, algorithm="HS256")


def _extract_bearer_token(event: Dict[str, Any]) -> Optional[str]:
    headers = event.get("headers") or {}
    auth_header = headers.get("Authorization") or headers.get("authorization") or ""
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        return token or None
    return None


def _get_jwks_client() -> PyJWKClient:
    global _JWKS_CLIENT
    if _JWKS_CLIENT is None:
        if not COGNITO_USER_POOL_ID:
            raise UnauthorizedError("Cognito User Pool is not configured.")
        jwks_url = f"https://cognito-idp.{AWS_REGION}.amazonaws.com/{COGNITO_USER_POOL_ID}/.well-known/jwks.json"
        _JWKS_CLIENT = PyJWKClient(jwks_url, cache_keys=True)
    return _JWKS_CLIENT


def _verify_cognito_jwt(token: str) -> Dict[str, Any]:
    try:
        jwks_client = _get_jwks_client()
        signing_key = jwks_client.get_signing_key_from_jwt(token)
        issuer = f"https://cognito-idp.{AWS_REGION}.amazonaws.com/{COGNITO_USER_POOL_ID}"
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            issuer=issuer,
            options={"verify_aud": False},
        )
        token_use = claims.get("token_use")
        if token_use == "id" and COGNITO_CLIENT_ID and claims.get("aud") != COGNITO_CLIENT_ID:
            raise UnauthorizedError("Token audience mismatch.")
        if token_use == "access" and COGNITO_CLIENT_ID and claims.get("client_id") != COGNITO_CLIENT_ID:
            raise UnauthorizedError("Token client mismatch.")
        if token_use not in {"id", "access"}:
            raise UnauthorizedError("Invalid token type.")
        return claims
    except UnauthorizedError:
        raise
    except Exception as exc:
        raise UnauthorizedError("Invalid or expired authentication token.") from exc


def _extract_claims_from_event(event: Dict[str, Any]) -> Dict[str, Any]:
    # 1. API Gateway Cognito Authorizer claims (trusted in AWS Lambda runtime)
    rc = event.get("requestContext") or {}
    authorizer = rc.get("authorizer") or {}
    claims = authorizer.get("claims")
    if isinstance(claims, dict) and claims.get("sub"):
        return claims

    # 2. Direct bearer token verification
    token = _extract_bearer_token(event)
    if not token:
        raise UnauthorizedError("Authentication token is required.")

    if LOCAL_DEV_MODE:
        try:
            decoded = jwt.decode(
                token,
                _LOCAL_JWT_SECRET,
                algorithms=["HS256"],
                issuer="blanketrun-local-dev",
            )
            return decoded
        except Exception as exc:
            raise UnauthorizedError("Invalid or expired authentication token.") from exc

    return _verify_cognito_jwt(token)


def _groups_from_claims(claims: Dict[str, Any]) -> list[str]:
    raw = claims.get("cognito:groups")
    if isinstance(raw, list):
        return [str(g).upper() for g in raw]
    if isinstance(raw, str):
        cleaned = raw.strip()
        if cleaned.startswith("[") and cleaned.endswith("]"):
            try:
                parsed = json.loads(cleaned.replace("'", '"'))
                if isinstance(parsed, list):
                    return [str(g).upper() for g in parsed]
            except Exception:
                pass
        return [g.strip().upper() for g in cleaned.split(",") if g.strip()]
    return []


def require_auth(event: Dict[str, Any], store: Any) -> Dict[str, Any]:
    claims = _extract_claims_from_event(event)
    user_id = str(claims.get("sub") or "").strip()
    if not user_id:
        raise UnauthorizedError("Invalid authentication claims.")

    profile = store.get_user(user_id)
    groups = _groups_from_claims(claims)

    # Canonical role resolution:
    # 1. Prefer Cognito ADMIN group if present.
    # 2. Otherwise use server-side DynamoDB user record role.
    # 3. Fallback to verified Cognito group (never client body!).
    if ROLE_ADMIN in groups:
        resolved_role = ROLE_ADMIN
    elif profile and profile.get("role") in ALL_ROLES:
        resolved_role = profile["role"]
    else:
        non_admin_groups = [g for g in groups if g in ALL_ROLES and g != ROLE_ADMIN]
        resolved_role = non_admin_groups[0] if non_admin_groups else ROLE_DONOR

    if not profile:
        # First request after Cognito signup outside /auth/register
        email = str(claims.get("email") or "").lower()
        name = str(claims.get("name") or email.split("@")[0] or "User")
        if email:
            existing_by_email = store.get_user_by_email(email)
            if existing_by_email:
                profile = existing_by_email
                user_id = profile["user_id"]
                resolved_role = profile.get("role", resolved_role)
        if not profile:
            raise UnauthorizedError("User profile not found. Please complete registration.")

    if profile.get("status") == "Disabled":
        raise ForbiddenError("Your account has been disabled by an administrator.")

    return {
        "user_id": user_id,
        "email": profile.get("email", claims.get("email", "")),
        "name": profile.get("name", claims.get("name", "")),
        "role": resolved_role,
        "profile": profile,
    }


def require_role(user: Dict[str, Any], allowed_roles: Iterable[str]) -> None:
    allowed = set(allowed_roles)
    if user.get("role") not in allowed:
        raise ForbiddenError("You do not have permission to perform this action.")
