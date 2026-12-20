"""Explicit offline local development server for BlanketRun API.

Wraps the exact same `app.lambda_handler` over stdlib HTTP so developers can test
every role workflow locally BEFORE deploying to AWS.

IMPORTANT: Development-only fixture seeding is strictly gated behind
LOCAL_DEV_MODE=true and USE_IN_MEMORY_DB=true. Production AWS Lambda never runs
this file.
"""

from __future__ import annotations

import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

# Set local dev flags before importing config/app
os.environ.setdefault("LOCAL_DEV_MODE", "true")
os.environ.setdefault("USE_IN_MEMORY_DB", "true")
os.environ.setdefault("ALLOWED_ORIGIN", "http://localhost:5173")
os.environ.setdefault("LOCAL_JWT_SECRET", "blanketrun-local-dev-secret-change-in-prod-2026")

_SRC_DIR = str(Path(__file__).resolve().parent)
if _SRC_DIR not in sys.path:
    sys.path.insert(0, _SRC_DIR)

from app import lambda_handler  # noqa: E402
from auth import hash_password  # noqa: E402
from db import get_store  # noqa: E402
from responses import utc_now_iso  # noqa: E402


def seed_dev_fixtures() -> None:
    """Seed clearly labeled development-only fixtures for interactive local demo."""
    store = get_store()
    if store.list_users():
        return

    now = utc_now_iso()
    dev_password = os.getenv("DEV_SEED_PASSWORD", "WinterAid@2026")
    pw_hash, pw_salt = hash_password(dev_password)

    users = [
        ("usr_admin_dev", "admin@blanketrun.dev", "Manoj Coordinator", "ADMIN", "+91-9800000001", "Central Winter Hub", "Chennai", "CODE TITANS"),
        ("usr_donor_dev", "donor@blanketrun.dev", "Gayathri Donor", "DONOR", "+91-9800000002", "12 Anna Nagar West", "Chennai", ""),
        ("usr_vol_dev", "volunteer@blanketrun.dev", "Deekshidha Volunteer", "VOLUNTEER", "+91-9800000003", "45 Adyar Main Rd", "Chennai", ""),
        ("usr_shelter_dev", "shelter@blanketrun.dev", "Hope Night Shelter", "SHELTER", "+91-9800000004", "88 Egmore High Rd", "Chennai", "Hope Night Shelter"),
    ]
    for uid, email, name, role, phone, address, city, org in users:
        store.put_user({
            "user_id": uid,
            "owner_id": uid,
            "email": email,
            "name": name,
            "role": role,
            "phone": phone,
            "address": address,
            "city": city,
            "organization_name": org,
            "status": "Active",
            "password_hash": pw_hash,
            "password_salt": pw_salt,
            "created_at": now,
            "updated_at": now,
        })

    store.put_shelter({
        "shelter_id": "shl_hope_dev",
        "owner_id": "usr_shelter_dev",
        "name": "Hope Night Shelter",
        "contact_person": "Shelter Coordinator",
        "email": "shelter@blanketrun.dev",
        "phone": "+91-9800000004",
        "address": "88 Egmore High Rd",
        "city": "Chennai",
        "capacity": 120,
        "current_occupancy": 92,
        "notes": "Priority support for elderly and families during cold wave.",
        "status": "Active",
        "created_at": now,
        "updated_at": now,
    })

    # Seed realistic dev inventory
    for iid, cat, cond, avail, alloc, deliv in [
        ("inv_blk_new", "Blankets", "New", 85, 20, 40),
        ("inv_jkt_good", "Jackets", "Good", 54, 10, 25),
        ("inv_swt_like", "Sweaters", "Like New", 60, 0, 18),
        ("inv_glv_new", "Gloves & Caps", "New", 110, 0, 30),
    ]:
        store.put_inventory({
            "inventory_id": iid,
            "owner_id": "usr_admin_dev",
            "category": cat,
            "condition": cond,
            "available_quantity": avail,
            "allocated_quantity": alloc,
            "delivered_quantity": deliv,
            "total_quantity": avail + alloc + deliv,
            "warehouse_location": "Central Winter Hub",
            "status": "Available",
            "version": 1,
            "created_at": now,
            "updated_at": now,
        })

    # Seed sample donations
    for did, cat, qty, cond, status, month in [
        ("don_dev_001", "Blankets", 30, "New", "In Inventory", "2026-10-12T09:00:00Z"),
        ("don_dev_002", "Jackets", 18, "Good", "Pending", "2026-11-18T11:30:00Z"),
        ("don_dev_003", "Sweaters", 25, "Like New", "Approved", "2026-12-05T14:20:00Z"),
        ("don_dev_004", "Blankets", 15, "Good", "Pending", "2026-12-15T10:00:00Z"),
    ]:
        store.put_donation({
            "donation_id": did,
            "owner_id": "usr_donor_dev",
            "donor_id": "usr_donor_dev",
            "donor_name": "Gayathri Donor",
            "donor_email": "donor@blanketrun.dev",
            "donor_phone": "+91-9800000002",
            "category": cat,
            "quantity": qty,
            "condition": cond,
            "pickup_address": "12 Anna Nagar West, Chennai",
            "city": "Chennai",
            "description": "Development fixture donation for local demo testing.",
            "preferred_pickup_date": "2026-12-22",
            "image_keys": [],
            "status": status,
            "status_history": [{"status": status, "timestamp": month, "actor": "System Seed", "note": "Local dev fixture."}],
            "created_at": month,
            "updated_at": month,
        })

    # Seed sample supply request
    store.put_request({
        "request_id": "req_dev_001",
        "owner_id": "usr_shelter_dev",
        "shelter_id": "shl_hope_dev",
        "shelter_name": "Hope Night Shelter",
        "shelter_address": "88 Egmore High Rd, Chennai",
        "contact_phone": "+91-9800000004",
        "category": "Blankets",
        "quantity": 25,
        "fulfilled_quantity": 0,
        "urgency": "High",
        "needed_by": "2026-12-24",
        "notes": "Urgent blankets needed for incoming night shelter residents.",
        "status": "Pending",
        "created_at": now,
        "updated_at": now,
    })

    # Seed an available volunteer task & a delivery
    store.put_delivery({
        "delivery_id": "dlv_dev_001",
        "owner_id": "usr_shelter_dev",
        "request_id": "req_dev_000",
        "inventory_id": "inv_blk_new",
        "shelter_id": "shl_hope_dev",
        "shelter_name": "Hope Night Shelter",
        "shelter_address": "88 Egmore High Rd, Chennai",
        "category": "Blankets",
        "quantity": 20,
        "pickup_address": "Central Winter Hub, Guindy",
        "volunteer_id": "",
        "volunteer_name": "",
        "task_id": "tsk_dev_001",
        "status": "Scheduled",
        "notes": "DEV FIXTURE delivery ready to be claimed.",
        "created_at": now,
        "updated_at": now,
    })

    store.put_task({
        "task_id": "tsk_dev_001",
        "owner_id": "usr_admin_dev",
        "task_type": "Delivery",
        "title": "Deliver 20 Blankets to Hope Night Shelter",
        "request_id": "req_dev_000",
        "delivery_id": "dlv_dev_001",
        "shelter_id": "shl_hope_dev",
        "shelter_name": "Hope Night Shelter",
        "category": "Blankets",
        "quantity": 20,
        "pickup_address": "Central Winter Hub, Guindy",
        "dropoff_address": "88 Egmore High Rd, Chennai",
        "contact_name": "Hope Night Shelter",
        "contact_phone": "+91-9800000004",
        "assigned_volunteer_id": "",
        "assigned_volunteer_name": "",
        "notes": "DEV FIXTURE task ready to be claimed.",
        "status": "Available",
        "created_at": now,
        "updated_at": now,
    })

    store.put_activity_log({
        "log_id": "log_dev_seed",
        "log_partition": "ACTIVITY",
        "actor_id": "system",
        "actor_name": "Dev Seed",
        "actor_role": "SYSTEM",
        "action": "DEV_SEED_INITIALIZED",
        "entity_type": "System",
        "entity_id": "blanketrun-local",
        "summary": "Initialized local development fixtures (NOT production data).",
        "metadata": {},
        "status": "Recorded",
        "created_at": now,
        "updated_at": now,
    })


class BlanketRunHTTPHandler(BaseHTTPRequestHandler):
    def _handle(self, method: str) -> None:
        parsed = urlparse(self.path)
        content_len = int(self.headers.get("Content-Length", "0") or "0")
        body = self.rfile.read(content_len).decode("utf-8") if content_len > 0 else ""
        query = {k: v[0] for k, v in parse_qs(parsed.query).items()}
        event = {
            "httpMethod": method,
            "path": parsed.path,
            "headers": dict(self.headers.items()),
            "queryStringParameters": query or None,
            "body": body,
            "requestContext": {},
        }
        resp = lambda_handler(event, None)
        self.send_response(resp["statusCode"])
        for k, v in resp.get("headers", {}).items():
            self.send_header(k, v)
        self.end_headers()
        raw = resp.get("body", "")
        if raw:
            self.wfile.write(raw.encode("utf-8"))

    def do_GET(self) -> None:
        self._handle("GET")

    def do_POST(self) -> None:
        self._handle("POST")

    def do_PATCH(self) -> None:
        self._handle("PATCH")

    def do_PUT(self) -> None:
        self._handle("PUT")

    def do_DELETE(self) -> None:
        self._handle("DELETE")

    def do_OPTIONS(self) -> None:
        self._handle("OPTIONS")

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return


def main() -> None:
    port = int(os.getenv("PORT", "8000"))
    seed_dev_fixtures()
    server = ThreadingHTTPServer(("127.0.0.1", port), BlanketRunHTTPHandler)
    print(f"[BlanketRun LOCAL_DEV_MODE] Listening on http://127.0.0.1:{port}")
    print("  NOTE: Using in-memory dev store with clearly labeled DEV FIXTURES.")
    print("  Demo accounts (password: WinterAid@2026 unless DEV_SEED_PASSWORD is set):")
    print("    ADMIN:     admin@blanketrun.dev")
    print("    DONOR:     donor@blanketrun.dev")
    print("    VOLUNTEER: volunteer@blanketrun.dev")
    print("    SHELTER:   shelter@blanketrun.dev")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down local server.")
        server.server_close()


if __name__ == "__main__":
    main()
