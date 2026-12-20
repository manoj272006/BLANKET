"""Tests for authentication, RBAC enforcement, and privilege escalation prevention."""

from __future__ import annotations

from conftest import invoke


def test_health_and_public_stats(store):
    res = invoke("GET", "/health")
    assert res["status"] == 200
    assert res["body"]["data"]["status"] == "healthy"

    stats = invoke("GET", "/public/stats")
    assert stats["status"] == 200
    assert stats["body"]["data"]["is_live"] is True


def test_register_login_and_me(store):
    reg = invoke(
        "POST",
        "/auth/register",
        body={
            "name": "Aarav Donor",
            "email": "aarav@example.com",
            "password": "StrongPassword@1",
            "role": "DONOR",
            "city": "Chennai",
        },
    )
    assert reg["status"] == 201
    assert reg["body"]["data"]["user"]["role"] == "DONOR"
    token = reg["body"]["data"]["tokens"]["id_token"]

    me = invoke("GET", "/auth/me", token=token)
    assert me["status"] == 200
    assert me["body"]["data"]["user"]["email"] == "aarav@example.com"
    assert "password_hash" not in me["body"]["data"]["user"]

    login = invoke(
        "POST",
        "/auth/login",
        body={"email": "aarav@example.com", "password": "StrongPassword@1"},
    )
    assert login["status"] == 200
    assert login["body"]["data"]["tokens"]["id_token"]


def test_cannot_self_register_as_admin(store):
    res = invoke(
        "POST",
        "/auth/register",
        body={
            "name": "Evil Actor",
            "email": "evil@example.com",
            "password": "StrongPassword@1",
            "role": "ADMIN",
        },
    )
    assert res["status"] == 400
    assert res["body"]["success"] is False


def test_unauthorized_access_blocked(store, actors):
    assert invoke("GET", "/donations")["status"] == 401
    assert invoke("GET", "/admin/dashboard")["status"] == 401
    assert invoke("GET", "/admin/dashboard", token=actors["donor"]["token"])["status"] == 403
    assert invoke("GET", "/admin/users", token=actors["volunteer" if "volunteer" in actors else "vol1"]["token"])["status"] == 403
    assert invoke("POST", "/inventory", token=actors["shelter"]["token"], body={"category": "Blankets", "condition": "New", "quantity": 10})["status"] == 403


def test_profile_update_cannot_escalate_role(store, actors):
    res = invoke(
        "PATCH",
        "/auth/me",
        token=actors["donor"]["token"],
        body={"name": "Donor Renamed", "role": "ADMIN", "status": "Active"},
    )
    assert res["status"] == 200
    assert res["body"]["data"]["user"]["name"] == "Donor Renamed"
    assert res["body"]["data"]["user"]["role"] == "DONOR"
