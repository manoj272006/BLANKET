"""Concurrency safety tests for volunteer task claiming and atomic inventory allocation."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

from conftest import invoke


def test_concurrent_volunteer_task_claim_only_one_succeeds(store, actors):
    task_res = invoke(
        "POST",
        "/tasks",
        token=actors["admin"]["token"],
        body={
            "title": "Urgent blanket pickup",
            "task_type": "Pickup",
            "category": "Blankets",
            "quantity": 10,
            "pickup_address": "10 North Street",
            "dropoff_address": "Central Winter Hub",
        },
    )
    assert task_res["status"] == 201
    task_id = task_res["body"]["data"]["task_id"]

    tokens = [actors["vol1"]["token"], actors["vol2"]["token"]]

    def try_claim(tok: str) -> int:
        return invoke("POST", f"/tasks/{task_id}/claim", token=tok)["status"]

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(try_claim, tokens))

    assert sorted(results) == [200, 409]


def test_concurrent_inventory_allocation_prevents_over_allocation(store, actors):
    inv_res = invoke(
        "POST",
        "/inventory",
        token=actors["admin"]["token"],
        body={"category": "Jackets", "condition": "Good", "quantity": 10},
    )
    inv_id = inv_res["body"]["data"]["inventory_id"]

    req1 = invoke(
        "POST",
        "/requests",
        token=actors["shelter"]["token"],
        body={"category": "Jackets", "quantity": 8, "urgency": "High"},
    )["body"]["data"]["request_id"]

    req2 = invoke(
        "POST",
        "/requests",
        token=actors["shelter"]["token"],
        body={"category": "Jackets", "quantity": 8, "urgency": "High"},
    )["body"]["data"]["request_id"]

    def try_allocate(req_id: str) -> int:
        return invoke(
            "POST",
            f"/requests/{req_id}/allocate",
            token=actors["admin"]["token"],
            body={"inventory_id": inv_id, "quantity": 8},
        )["status"]

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(try_allocate, [req1, req2]))

    assert sorted(results) == [201, 409]
    final_inv = store.get_inventory(inv_id)
    assert final_inv is not None
    assert final_inv["available_quantity"] == 2
    assert final_inv["allocated_quantity"] == 8


def test_shelter_idor_and_invalid_status_transitions(store, actors):
    req_id = invoke(
        "POST",
        "/requests",
        token=actors["shelter"]["token"],
        body={"category": "Sweaters", "quantity": 5, "urgency": "Medium"},
    )["body"]["data"]["request_id"]

    assert invoke("GET", f"/requests/{req_id}", token=actors["shelter2"]["token"])["status"] == 403
    assert invoke("PATCH", f"/requests/{req_id}/status", token=actors["admin"]["token"], body={"status": "Rejected"})["status"] == 200
    # Cannot transition from Rejected to Approved
    assert invoke("PATCH", f"/requests/{req_id}/status", token=actors["admin"]["token"], body={"status": "Approved"})["status"] == 409


def test_mid_route_cancellation_returns_stock_atomically(store, actors):
    don = invoke(
        "POST",
        "/donations",
        token=actors["donor"]["token"],
        body={
            "category": "Blankets",
            "quantity": 10,
            "condition": "New",
            "pickup_address": "1 Hub St",
            "image_keys": ["donations/usr_donor_1/sample.jpg"],
            "geo_tag": {"lat": 13.0827, "lng": 80.2707, "accuracy_m": 12.5, "captured_at": "2026-12-20T07:00:00Z"},
        },
    )["body"]["data"]
    did = don["donation_id"]
    invoke("PATCH", f"/donations/{did}/status", token=actors["admin"]["token"], body={"status": "Approved"})
    invoke("PATCH", f"/donations/{did}/status", token=actors["admin"]["token"], body={"status": "In Inventory", "warehouse_location": "Anna Nagar Drop Point"})
    inv_id = invoke("GET", "/inventory", token=actors["admin"]["token"], query={"hub": "Anna Nagar Drop Point"})["body"]["data"][0]["inventory_id"]

    # Separate hub keeps separate stock batch
    invoke("POST", "/inventory", token=actors["admin"]["token"], body={"category": "Blankets", "condition": "New", "quantity": 7, "warehouse_location": "Central Winter Hub"})
    assert len(invoke("GET", "/inventory", token=actors["admin"]["token"])["body"]["data"]) == 2

    req = invoke("POST", "/requests", token=actors["shelter"]["token"], body={"category": "Blankets", "quantity": 8, "urgency": "High"})["body"]["data"]
    req_id = req["request_id"]
    alloc = invoke("POST", f"/requests/{req_id}/allocate", token=actors["admin"]["token"], body={"inventory_id": inv_id, "quantity": 8})["body"]["data"]
    dlv_id = alloc["delivery"]["delivery_id"]
    task_id = alloc["task"]["task_id"]
    assert alloc["delivery"]["pickup_address"] == "Anna Nagar Drop Point"

    invoke("POST", f"/tasks/{task_id}/claim", token=actors["vol1"]["token"])
    invoke("PATCH", f"/tasks/{task_id}/status", token=actors["vol1"]["token"], body={"status": "In Progress"})

    # Guard: cannot lower requested qty below allocated 8
    assert invoke("PATCH", f"/requests/{req_id}", token=actors["shelter"]["token"], body={"quantity": 4})["status"] == 409

    # Cancel mid-route -> atomic stock return, task cancelled, request reset, donation reverted
    cancel = invoke("PATCH", f"/deliveries/{dlv_id}/status", token=actors["shelter"]["token"], body={"status": "Cancelled", "note": "Need changed mid-route"})
    assert cancel["status"] == 200
    assert cancel["body"]["data"]["status"] == "Cancelled"

    inv_after = invoke("GET", "/inventory", token=actors["admin"]["token"], query={"hub": "Anna Nagar Drop Point"})["body"]["data"][0]
    assert inv_after["available_quantity"] == 10
    assert inv_after["allocated_quantity"] == 0

    assert invoke("GET", f"/tasks/{task_id}", token=actors["admin"]["token"])["body"]["data"]["status"] == "Cancelled"

    req_after = invoke("GET", f"/requests/{req_id}", token=actors["shelter"]["token"])["body"]["data"]
    assert req_after["fulfilled_quantity"] == 0
    assert req_after["status"] == "Approved"

    assert invoke("GET", f"/donations/{did}", token=actors["donor"]["token"])["body"]["data"]["status"] == "In Inventory"

    edit_ok = invoke("PATCH", f"/requests/{req_id}", token=actors["shelter"]["token"], body={"quantity": 4, "urgency": "Medium"})
    assert edit_ok["status"] == 200
    assert edit_ok["body"]["data"]["quantity"] == 4
    assert edit_ok["body"]["data"]["urgency"] == "Medium"


def test_security_regression_fixes(store, actors):
    # 1. Donor 2 cannot attach Donor 1's S3 donation photo key (IDOR prevention)
    idor_img = invoke(
        "POST",
        "/donations",
        token=actors["donor2"]["token"],
        body={
            "category": "Blankets",
            "quantity": 2,
            "condition": "Good",
            "pickup_address": "10 Valid Street",
            "image_keys": ["donations/usr_donor_1/stolen.jpg"],
            "geo_tag": {"lat": 13.08, "lng": 80.27, "accuracy_m": 10},
        },
    )
    assert idor_img["status"] == 403

    # 2. Volunteer cannot attach a proof photo key belonging to another task
    t = invoke(
        "POST",
        "/tasks",
        token=actors["admin"]["token"],
        body={
            "title": "Legit Pickup",
            "task_type": "Pickup",
            "category": "Blankets",
            "quantity": 3,
            "pickup_address": "10 North Rd",
            "dropoff_address": "Central Winter Hub",
        },
    )["body"]["data"]
    tid = t["task_id"]
    invoke("POST", f"/tasks/{tid}/claim", token=actors["vol1"]["token"])
    bad_proof = invoke(
        "PATCH",
        f"/tasks/{tid}/status",
        token=actors["vol1"]["token"],
        body={
            "status": "Collected",
            "proof_image_key": "proofs/tsk_other_task/pickup_fake.jpg",
            "geo_tag": {"lat": 13.08, "lng": 80.27, "accuracy_m": 10},
        },
    )
    assert bad_proof["status"] == 403

    # 3. Admin cannot disable or demote themselves
    admin_id = actors["admin"]["user"]["user_id"]
    assert invoke("PATCH", f"/admin/users/{admin_id}", token=actors["admin"]["token"], body={"status": "Disabled"})["status"] == 409
    assert invoke("PATCH", f"/admin/users/{admin_id}", token=actors["admin"]["token"], body={"role": "DONOR"})["status"] == 409

    # 4. Shelter cannot blank out required name / city / address fields
    shelter_id = store.list_shelters(owner_id=actors["shelter"]["user"]["user_id"])[0]["shelter_id"]
    assert invoke("PATCH", f"/shelters/{shelter_id}", token=actors["shelter"]["token"], body={"name": ""})["status"] == 400
    assert invoke("PATCH", f"/shelters/{shelter_id}", token=actors["shelter"]["token"], body={"city": ""})["status"] == 400
    assert invoke("PATCH", f"/shelters/{shelter_id}", token=actors["shelter"]["token"], body={"address": "a"})["status"] == 400
