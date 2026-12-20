"""Keep donor-facing Donation statuses, delivery destinations, and proof photos in sync."""

from __future__ import annotations

from typing import Any, Dict, List

from responses import ConflictError, utc_now_iso

_RANK = {"In Inventory": 1, "Allocated": 2, "Delivered": 3}


def _resolve_shelter_city(store: Any, shelter_id: str) -> str:
    if not shelter_id:
        return ""
    shelter = store.get_shelter(shelter_id)
    return (shelter or {}).get("city", "") if shelter else ""


def sync_donations_for_inventory(
    store: Any,
    *,
    inventory_id: str,
    actor_name: str,
    shelter_name: str = "",
    note: str = "",
    allow_revert: bool = False,
) -> None:
    """Advance linked donations (FIFO) from In Inventory -> Allocated -> Delivered.

    Also propagates delivery destination (shelter name & city, never private phone),
    delivery timestamp, shelter receipt confirmation, and volunteer proof photo keys.
    Idempotent under repeated calls.
    """
    if not inventory_id:
        return

    deliveries = sorted(
        [
            d for d in store.list_deliveries()
            if d.get("inventory_id") == inventory_id and d.get("status") != "Cancelled"
        ],
        key=lambda x: x.get("created_at", ""),
    )
    total_allocated = sum(int(d.get("quantity", 0)) for d in deliveries)
    delivered_list = [d for d in deliveries if d.get("status") in {"Delivered", "Confirmed"}]
    total_delivered = sum(int(d.get("quantity", 0)) for d in delivered_list)

    latest_dlv = delivered_list[-1] if delivered_list else (deliveries[-1] if deliveries else None)
    dest_shelter_id = (latest_dlv or {}).get("shelter_id", "")
    dest_shelter_name = (latest_dlv or {}).get("shelter_name", "") or shelter_name
    dest_shelter_city = _resolve_shelter_city(store, dest_shelter_id)

    donations: List[Dict[str, Any]] = [
        don for don in store.list_donations()
        if don.get("inventory_id") == inventory_id and don.get("status") in _RANK
    ]
    donations.sort(key=lambda x: x.get("created_at", ""))

    rem_delivered = total_delivered
    rem_allocated = total_allocated
    now = utc_now_iso()

    for don in donations:
        qty = int(don.get("quantity", 0))
        current = don.get("status", "In Inventory")

        if rem_delivered >= qty and qty > 0:
            target = "Delivered"
            rem_delivered -= qty
            rem_allocated = max(0, rem_allocated - qty)
        elif rem_allocated > 0 and qty > 0:
            target = "Allocated"
            rem_allocated = max(0, rem_allocated - qty)
        else:
            target = "In Inventory"

        should_revert = allow_revert and current == "Allocated" and target == "In Inventory"
        effective_status = target if (_RANK[target] > _RANK[current] or should_revert) else current

        extra: Dict[str, Any] = {}
        if latest_dlv and effective_status in {"Allocated", "Delivered"}:
            if not don.get("delivered_shelter_name") or dest_shelter_name != don.get("delivered_shelter_name"):
                extra["delivered_shelter_name"] = dest_shelter_name
            if dest_shelter_id and don.get("delivered_shelter_id") != dest_shelter_id:
                extra["delivered_shelter_id"] = dest_shelter_id
            if dest_shelter_city and don.get("delivered_shelter_city") != dest_shelter_city:
                extra["delivered_shelter_city"] = dest_shelter_city
            if don.get("delivered_delivery_id") != latest_dlv["delivery_id"]:
                extra["delivered_delivery_id"] = latest_dlv["delivery_id"]
            if latest_dlv.get("delivery_proof_key") and don.get("delivery_proof_key") != latest_dlv["delivery_proof_key"]:
                extra["delivery_proof_key"] = latest_dlv["delivery_proof_key"]
            if latest_dlv.get("delivery_proof_at") and don.get("delivery_proof_at") != latest_dlv["delivery_proof_at"]:
                extra["delivery_proof_at"] = latest_dlv["delivery_proof_at"]
            if latest_dlv.get("delivery_proof_geo") and don.get("delivery_proof_geo") != latest_dlv["delivery_proof_geo"]:
                extra["delivery_proof_geo"] = latest_dlv["delivery_proof_geo"]
            if effective_status == "Delivered" and not don.get("delivered_at"):
                extra["delivered_at"] = latest_dlv.get("delivered_at") or now
            if latest_dlv.get("status") == "Confirmed" and not don.get("shelter_confirmed_at"):
                extra["shelter_confirmed_at"] = latest_dlv.get("confirmed_at") or now

        should_advance = _RANK[target] > _RANK[current] or should_revert
        if not should_advance and not extra:
            continue

        if should_advance:
            default_note = (
                f"Delivered to {dest_shelter_name}." if target == "Delivered" and dest_shelter_name
                else f"Allocated to {dest_shelter_name}." if target == "Allocated" and dest_shelter_name
                else f"Returned to inventory." if should_revert
                else f"Marked as {target}."
            )
            history = list(don.get("status_history") or [])
            history.append({
                "status": target,
                "timestamp": now,
                "actor": actor_name,
                "note": note or default_note,
            })
            extra["status_history"] = history

        try:
            store.transition_donation_status(
                don["donation_id"],
                current,
                effective_status,
                extra_updates=extra,
            )
        except ConflictError:
            continue
