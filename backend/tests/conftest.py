"""Shared pytest fixtures for BlanketRun backend tests."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, Optional

import pytest

# Force local dev / in-memory store before importing backend modules
os.environ["LOCAL_DEV_MODE"] = "true"
os.environ["USE_IN_MEMORY_DB"] = "true"
os.environ["LOCAL_JWT_SECRET"] = "test-secret-blanketrun-2026-super-strong-key-32bytes"
os.environ["ALLOWED_ORIGIN"] = "http://localhost:5173"

SRC_DIR = str(Path(__file__).resolve().parent.parent / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

import app as api_app  # noqa: E402
from auth import hash_password, issue_local_token  # noqa: E402
from db import MemoryDynamoStore, set_store  # noqa: E402
from responses import utc_now_iso  # noqa: E402


def invoke(
    method: str,
    path: str,
    *,
    body: Optional[Dict[str, Any]] = None,
    token: Optional[str] = None,
    query: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    headers: Dict[str, str] = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    event: Dict[str, Any] = {
        "httpMethod": method,
        "path": path,
        "headers": headers,
        "queryStringParameters": query,
        "body": json.dumps(body) if body is not None else "",
        "requestContext": {},
    }
    resp = api_app.lambda_handler(event, None)
    parsed = json.loads(resp["body"]) if resp.get("body") else None
    return {"status": resp["statusCode"], "body": parsed, "headers": resp["headers"]}


@pytest.fixture()
def store() -> MemoryDynamoStore:
    mem = MemoryDynamoStore()
    set_store(mem)
    return mem


def make_user(
    store: MemoryDynamoStore,
    *,
    user_id: str,
    email: str,
    name: str,
    role: str,
    password: str = "WinterAid@2026",
) -> Dict[str, Any]:
    now = utc_now_iso()
    pw_hash, pw_salt = hash_password(password)
    user = store.put_user({
        "user_id": user_id,
        "owner_id": user_id,
        "email": email,
        "name": name,
        "role": role,
        "phone": "+91-9800000000",
        "address": "Test Street",
        "city": "Chennai",
        "organization_name": "Test Org" if role == "SHELTER" else "",
        "status": "Active",
        "password_hash": pw_hash,
        "password_salt": pw_salt,
        "created_at": now,
        "updated_at": now,
    })
    return {"user": user, "token": issue_local_token(user)}


@pytest.fixture()
def actors(store: MemoryDynamoStore) -> Dict[str, Dict[str, Any]]:
    admin = make_user(store, user_id="usr_admin_1", email="admin@test.dev", name="Admin One", role="ADMIN")
    donor = make_user(store, user_id="usr_donor_1", email="donor1@test.dev", name="Donor One", role="DONOR")
    donor2 = make_user(store, user_id="usr_donor_2", email="donor2@test.dev", name="Donor Two", role="DONOR")
    vol1 = make_user(store, user_id="usr_vol_1", email="vol1@test.dev", name="Volunteer One", role="VOLUNTEER")
    vol2 = make_user(store, user_id="usr_vol_2", email="vol2@test.dev", name="Volunteer Two", role="VOLUNTEER")
    shelter = make_user(store, user_id="usr_shl_1", email="shelter1@test.dev", name="Shelter One", role="SHELTER")
    shelter2 = make_user(store, user_id="usr_shl_2", email="shelter2@test.dev", name="Shelter Two", role="SHELTER")
    now = utc_now_iso()
    shelter_rec = store.put_shelter({
        "shelter_id": "shl_test_1",
        "owner_id": "usr_shl_1",
        "name": "Hope Shelter",
        "contact_person": "Shelter One",
        "email": "shelter1@test.dev",
        "phone": "+91-9800000004",
        "address": "10 Relief Road",
        "city": "Chennai",
        "capacity": 100,
        "current_occupancy": 60,
        "notes": "",
        "status": "Active",
        "created_at": now,
        "updated_at": now,
    })
    return {
        "admin": admin,
        "donor": donor,
        "donor2": donor2,
        "vol1": vol1,
        "vol2": vol2,
        "shelter": shelter,
        "shelter2": shelter2,
        "shelter_rec": shelter_rec,
    }
