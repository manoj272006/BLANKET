"""End-to-end tests for donation -> inventory -> request -> allocation -> task -> delivery -> confirmation."""

from __future__ import annotations

from conftest import invoke


SAMPLE_GEO = {"lat": 13.0827, "lng": 80.2707, "accuracy_m": 10.2, "captured_at": "2026-12-20T07:00:00Z"}
SAMPLE_DON_IMG = ["donations/usr_donor_1/sample.jpg"]


def test_full_end_to_end_relief_workflow(store, actors):
    # 1. Donor submits donation (with compulsory geo-tagged photo)
    don_res = invoke(
        "POST",
        "/donations",
        token=actors["donor"]["token"],
        body={
            "category": "Blankets",
            "quantity": 40,
            "condition": "New",
            "pickup_address": "12 Anna Nagar West, Chennai",
            "description": "Woolen winter blankets",
            "image_keys": SAMPLE_DON_IMG,
            "geo_tag": SAMPLE_GEO,
        },
    )
    assert don_res["status"] == 201
    donation_id = don_res["body"]["data"]["donation_id"]
    assert don_res["body"]["data"]["status"] == "Pending"

    # IDOR check: donor2 cannot view donor1's donation
    idor = invoke("GET", f"/donations/{donation_id}", token=actors["donor2"]["token"])
    assert idor["status"] == 403

    # 2. Admin approves donation
    approve = invoke(
        "PATCH",
        f"/donations/{donation_id}/status",
        token=actors["admin"]["token"],
        body={"status": "Approved", "note": "Verified by coordinator"},
    )
    assert approve["status"] == 200
    assert approve["body"]["data"]["status"] == "Approved"

    # 3. Admin moves donation into inventory atomically
    inv_in = invoke(
        "PATCH",
        f"/donations/{donation_id}/status",
        token=actors["admin"]["token"],
        body={"status": "In Inventory", "note": "Stored at Hub A"},
    )
    assert inv_in["status"] == 200
    assert inv_in["body"]["data"]["status"] == "In Inventory"
    inv_list = invoke("GET", "/inventory", token=actors["admin"]["token"])
    assert len(inv_list["body"]["data"]) == 1
    inv_id = inv_list["body"]["data"][0]["inventory_id"]
    assert inv_list["body"]["data"][0]["available_quantity"] == 40

    # 4. Shelter creates supply request
    req_res = invoke(
        "POST",
        "/requests",
        token=actors["shelter"]["token"],
        body={
            "category": "Blankets",
            "quantity": 25,
            "urgency": "High",
            "notes": "Needed before cold wave",
        },
    )
    assert req_res["status"] == 201
    request_id = req_res["body"]["data"]["request_id"]

    # 5. Admin allocates inventory atomically -> creates delivery & volunteer task
    alloc = invoke(
        "POST",
        f"/requests/{request_id}/allocate",
        token=actors["admin"]["token"],
        body={"inventory_id": inv_id, "quantity": 25},
    )
    assert alloc["status"] == 201
    assert alloc["body"]["data"]["request"]["status"] == "Fulfilled"
    assert alloc["body"]["data"]["inventory"]["available_quantity"] == 15
    assert alloc["body"]["data"]["inventory"]["allocated_quantity"] == 25
    task_id = alloc["body"]["data"]["task"]["task_id"]
    delivery_id = alloc["body"]["data"]["delivery"]["delivery_id"]

    # Donor donation status reflects allocation immediately
    don_after_alloc = invoke("GET", f"/donations/{donation_id}", token=actors["donor"]["token"])
    assert don_after_alloc["body"]["data"]["status"] == "Allocated"

    # 6. Volunteer claims task
    claim = invoke("POST", f"/tasks/{task_id}/claim", token=actors["vol1"]["token"])
    assert claim["status"] == 200
    assert claim["body"]["data"]["assigned_volunteer_id"] == "usr_vol_1"

    # Second volunteer cannot claim same task
    claim2 = invoke("POST", f"/tasks/{task_id}/claim", token=actors["vol2"]["token"])
    assert claim2["status"] == 409

    # 7. Volunteer marks task In Progress -> Delivered (must include proof photo + GPS geo-tag)
    assert invoke("PATCH", f"/tasks/{task_id}/status", token=actors["vol1"]["token"], body={"status": "In Progress"})["status"] == 200
    assert invoke("PATCH", f"/tasks/{task_id}/status", token=actors["vol1"]["token"], body={"status": "Delivered"})["status"] == 400
    assert invoke(
        "PATCH",
        f"/tasks/{task_id}/status",
        token=actors["vol1"]["token"],
        body={"status": "Delivered", "proof_image_key": f"proofs/{task_id}/delivery_abc.jpg"},
    )["status"] == 400
    assert invoke(
        "PATCH",
        f"/tasks/{task_id}/status",
        token=actors["vol1"]["token"],
        body={"status": "Delivered", "proof_image_key": f"proofs/{task_id}/delivery_abc.jpg", "geo_tag": SAMPLE_GEO},
    )["status"] == 200

    # Delivery should automatically be Delivered
    dlv = invoke("GET", f"/deliveries/{delivery_id}", token=actors["shelter"]["token"])
    assert dlv["status"] == 200
    assert dlv["body"]["data"]["status"] == "Delivered"

    # 8. Shelter confirms receipt -> moves allocated -> delivered in inventory
    confirm = invoke(
        "PATCH",
        f"/deliveries/{delivery_id}/status",
        token=actors["shelter"]["token"],
        body={"status": "Confirmed", "note": "Received 25 blankets in great condition."},
    )
    assert confirm["status"] == 200
    assert confirm["body"]["data"]["status"] == "Confirmed"

    updated_inv = invoke("GET", "/inventory", token=actors["admin"]["token"])["body"]["data"][0]
    assert updated_inv["available_quantity"] == 15
    assert updated_inv["allocated_quantity"] == 0
    assert updated_inv["delivered_quantity"] == 25

    # 9. Admin dashboard & analytics reflect real DB records
    dash = invoke("GET", "/admin/dashboard", token=actors["admin"]["token"])
    assert dash["status"] == 200
    metrics = dash["body"]["data"]["metrics"]
    assert metrics["total_donations"] == 1
    assert metrics["available_blankets"] == 15
    assert metrics["completed_deliveries"] == 1

    analytics = invoke("GET", "/admin/analytics", token=actors["admin"]["token"])
    assert analytics["status"] == 200
    assert analytics["body"]["data"]["donations_by_category"][0]["name"] == "Blankets"

    logs = invoke("GET", "/admin/activity", token=actors["admin"]["token"])
    assert logs["status"] == 200
    assert len(logs["body"]["data"]) >= 5


def test_invalid_payloads_rejected(store, actors):
    assert invoke("POST", "/donations", token=actors["donor"]["token"], body={"category": "Invalid", "quantity": -5, "condition": "New", "pickup_address": "12345 Street"})["status"] == 400
    assert invoke("POST", "/donations", token=actors["donor"]["token"], body={"category": "Blankets", "quantity": 5, "condition": "New", "pickup_address": "No"})["status"] == 400
    # Missing compulsory photo or GPS geo-tag rejected
    assert invoke("POST", "/donations", token=actors["donor"]["token"], body={"category": "Blankets", "quantity": 5, "condition": "New", "pickup_address": "12 Valid Street"})["status"] == 400
    assert invoke("POST", "/donations", token=actors["donor"]["token"], body={"category": "Blankets", "quantity": 5, "condition": "New", "pickup_address": "12 Valid Street", "image_keys": SAMPLE_DON_IMG})["status"] == 400
    assert invoke("POST", "/donations/upload-url", token=actors["donor"]["token"], body={"filename": "hack.exe", "content_type": "application/x-msdownload", "file_size": 100})["status"] == 400
    assert invoke("POST", "/donations/upload-url", token=actors["donor"]["token"], body={"filename": "huge.png", "content_type": "image/png", "file_size": 99999999})["status"] == 400


def test_donation_syncs_to_delivered_when_fully_delivered(store, actors):
    don = invoke(
        "POST",
        "/donations",
        token=actors["donor"]["token"],
        body={"category": "Jackets", "quantity": 5, "condition": "Good", "pickup_address": "50 Mount Rd, Chennai", "image_keys": SAMPLE_DON_IMG, "geo_tag": SAMPLE_GEO},
    )["body"]["data"]
    did = don["donation_id"]
    invoke("PATCH", f"/donations/{did}/status", token=actors["admin"]["token"], body={"status": "Approved"})
    invoke("PATCH", f"/donations/{did}/status", token=actors["admin"]["token"], body={"status": "In Inventory"})
    inv_id = invoke("GET", "/inventory", token=actors["admin"]["token"])["body"]["data"][0]["inventory_id"]

    req_id = invoke(
        "POST",
        "/requests",
        token=actors["shelter"]["token"],
        body={"category": "Jackets", "quantity": 5, "urgency": "High"},
    )["body"]["data"]["request_id"]
    alloc = invoke(
        "POST",
        f"/requests/{req_id}/allocate",
        token=actors["admin"]["token"],
        body={"inventory_id": inv_id, "quantity": 5},
    )["body"]["data"]

    assert invoke("GET", f"/donations/{did}", token=actors["donor"]["token"])["body"]["data"]["status"] == "Allocated"

    task_id = alloc["task"]["task_id"]
    invoke("POST", f"/tasks/{task_id}/claim", token=actors["vol1"]["token"])
    invoke("PATCH", f"/tasks/{task_id}/status", token=actors["vol1"]["token"], body={"status": "In Progress"})
    invoke(
        "PATCH",
        f"/tasks/{task_id}/status",
        token=actors["vol1"]["token"],
        body={"status": "Delivered", "proof_image_key": f"proofs/{task_id}/delivery_xyz.jpg", "geo_tag": SAMPLE_GEO},
    )

    don_final = invoke("GET", f"/donations/{did}", token=actors["donor"]["token"])["body"]["data"]
    assert don_final["status"] == "Delivered"
    statuses = [e["status"] for e in don_final["status_history"]]
    assert "Allocated" in statuses and "Delivered" in statuses


def test_proof_photos_and_shelter_thank_you_notifications(store, actors):
    # 1. Donor creates donation & admin assigns pickup task
    don = invoke(
        "POST",
        "/donations",
        token=actors["donor"]["token"],
        body={"category": "Blankets", "quantity": 6, "condition": "Good", "pickup_address": "10 Lake View Rd", "image_keys": SAMPLE_DON_IMG, "geo_tag": SAMPLE_GEO},
    )["body"]["data"]
    did = don["donation_id"]
    invoke("PATCH", f"/donations/{did}/status", token=actors["admin"]["token"], body={"status": "Approved"})
    pickup_res = invoke("PATCH", f"/donations/{did}/status", token=actors["admin"]["token"], body={"status": "Pickup Assigned"})
    pickup_task_id = pickup_res["body"]["data"]["pickup_task"]["task_id"]

    # 2. Volunteer claims pickup, requests upload URL, marks Collected with pickup proof
    invoke("POST", f"/tasks/{pickup_task_id}/claim", token=actors["vol1"]["token"])
    pu = invoke(
        "POST",
        f"/tasks/{pickup_task_id}/upload-url",
        token=actors["vol1"]["token"],
        body={"proof_type": "pickup", "content_type": "image/jpeg", "file_size": 1024},
    )
    assert pu["status"] == 200
    pickup_key = pu["body"]["data"]["object_key"]
    assert pickup_key.startswith(f"proofs/{pickup_task_id}/pickup_")
    assert invoke(
        "PATCH",
        f"/tasks/{pickup_task_id}/status",
        token=actors["vol1"]["token"],
        body={"status": "Collected", "proof_image_key": pickup_key, "geo_tag": SAMPLE_GEO, "note": "Picked up cleanly."},
    )["status"] == 200

    # Other volunteer cannot upload proof for a task they don't own
    assert invoke(
        "POST",
        f"/tasks/{pickup_task_id}/upload-url",
        token=actors["vol2"]["token"],
        body={"proof_type": "pickup", "content_type": "image/jpeg", "file_size": 1024},
    )["status"] == 403

    # 3. Admin adds to stock, shelter requests 6, admin allocates
    invoke("PATCH", f"/donations/{did}/status", token=actors["admin"]["token"], body={"status": "In Inventory"})
    inv_id = invoke("GET", "/inventory", token=actors["admin"]["token"])["body"]["data"][0]["inventory_id"]
    req_id = invoke(
        "POST",
        "/requests",
        token=actors["shelter"]["token"],
        body={"category": "Blankets", "quantity": 6, "urgency": "Critical"},
    )["body"]["data"]["request_id"]
    alloc = invoke(
        "POST",
        f"/requests/{req_id}/allocate",
        token=actors["admin"]["token"],
        body={"inventory_id": inv_id, "quantity": 6},
    )["body"]["data"]
    dlv_task_id = alloc["task"]["task_id"]
    dlv_id = alloc["delivery"]["delivery_id"]

    # 4. Volunteer claims delivery task, uploads delivery proof, marks Delivered
    invoke("POST", f"/tasks/{dlv_task_id}/claim", token=actors["vol1"]["token"])
    du = invoke(
        "POST",
        f"/tasks/{dlv_task_id}/upload-url",
        token=actors["vol1"]["token"],
        body={"proof_type": "delivery", "content_type": "image/png", "file_size": 2048},
    )
    assert du["status"] == 200
    delivery_key = du["body"]["data"]["object_key"]
    assert invoke(
        "PATCH",
        f"/tasks/{dlv_task_id}/status",
        token=actors["vol1"]["token"],
        body={"status": "In Progress"},
    )["status"] == 200
    assert invoke(
        "PATCH",
        f"/tasks/{dlv_task_id}/status",
        token=actors["vol1"]["token"],
        body={"status": "Delivered", "proof_image_key": delivery_key, "geo_tag": SAMPLE_GEO},
    )["status"] == 200

    # Donor sees shelter name + proof keys + verified GPS geo-tags on donation
    don_after = invoke("GET", f"/donations/{did}", token=actors["donor"]["token"])["body"]["data"]
    assert don_after["status"] == "Delivered"
    assert don_after["delivered_shelter_name"] == "Hope Shelter"
    assert don_after["pickup_proof_key"] == pickup_key
    assert don_after["delivery_proof_key"] == delivery_key
    assert str(don_after["pickup_proof_geo"]["lat"]) == "13.0827"
    assert str(don_after["delivery_proof_geo"]["lat"]) == "13.0827"

    # 5. Shelter confirms receipt & sends thank-you message
    invoke("PATCH", f"/deliveries/{dlv_id}/status", token=actors["shelter"]["token"], body={"status": "Confirmed"})
    ty = invoke(
        "POST",
        f"/deliveries/{dlv_id}/thank-you",
        token=actors["shelter"]["token"],
        body={"message": "Thank you so much for the warm blankets!"},
    )
    assert ty["status"] == 201
    assert ty["body"]["data"]["notified_donors"] == 1

    # 6. Donor sees unread notification, marks read, and replies
    notifs = invoke("GET", "/notifications", token=actors["donor"]["token"])["body"]["data"]
    assert notifs["unread_count"] == 1
    assert "warm blankets" in notifs["items"][0]["message"]

    invoke("POST", "/notifications/read", token=actors["donor"]["token"])
    assert invoke("GET", "/notifications", token=actors["donor"]["token"])["body"]["data"]["unread_count"] == 0

    reply = invoke(
        "POST",
        f"/donations/{did}/reply",
        token=actors["donor"]["token"],
        body={"message": "Happy to help! Stay warm."},
    )
    assert reply["status"] == 201
    shelter_notifs = invoke("GET", "/notifications", token=actors["shelter"]["token"])["body"]["data"]
    assert shelter_notifs["unread_count"] == 1
    assert "Stay warm" in shelter_notifs["items"][0]["message"]
