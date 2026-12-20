"""DynamoDB repository layer with real conditional writes and atomic transactions.

Production uses DynamoStore (boto3 DynamoDB + transact_write_items).
Tests and explicit offline local dev use MemoryDynamoStore (thread-safe RLock +
identical conditional write and transaction rollback semantics).
"""

from __future__ import annotations

import copy
import threading
import uuid
from decimal import Decimal
from typing import Any, Dict, List, Optional

import boto3
from boto3.dynamodb.conditions import Attr, Key
from boto3.dynamodb.types import TypeSerializer
from botocore.exceptions import ClientError

from config import (
    ACTIVITY_LOGS_TABLE,
    AWS_REGION,
    DELIVERIES_TABLE,
    DONATIONS_TABLE,
    INVENTORY_TABLE,
    SHELTERS_TABLE,
    SUPPLY_REQUESTS_TABLE,
    USE_IN_MEMORY_DB,
    USERS_TABLE,
    VOLUNTEER_TASKS_TABLE,
)
from responses import ConflictError, NotFoundError, utc_now_iso

_serializer = TypeSerializer()


def _to_ddb_item(item: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    return {k: _serializer.serialize(v) for k, v in item.items()}


def _strip_empty_keys(item: Dict[str, Any], keys: tuple[str, ...]) -> Dict[str, Any]:
    """Omit empty-string/None values for DynamoDB GSI key attributes (sparse index)."""
    return {k: v for k, v in item.items() if not (k in keys and (v is None or v == ""))}


def _sort_desc(items: List[Dict[str, Any]], key: str = "created_at") -> List[Dict[str, Any]]:
    return sorted(items, key=lambda x: x.get(key, ""), reverse=True)


def _strip_sensitive_user(user: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if user is None:
        return None
    return {k: v for k, v in user.items() if k not in {"password_hash", "password_salt"}}


class DynamoStore:
    """Production AWS DynamoDB store using boto3 with GSIs, conditional writes, and transactions."""

    def __init__(self, region: str = AWS_REGION):
        self._resource = boto3.resource("dynamodb", region_name=region)
        self._client = boto3.client("dynamodb", region_name=region)
        self.users = self._resource.Table(USERS_TABLE)
        self.donations = self._resource.Table(DONATIONS_TABLE)
        self.shelters = self._resource.Table(SHELTERS_TABLE)
        self.requests = self._resource.Table(SUPPLY_REQUESTS_TABLE)
        self.inventory = self._resource.Table(INVENTORY_TABLE)
        self.tasks = self._resource.Table(VOLUNTEER_TASKS_TABLE)
        self.deliveries = self._resource.Table(DELIVERIES_TABLE)
        self.activity_logs = self._resource.Table(ACTIVITY_LOGS_TABLE)

    def _query_all(self, table: Any, index_name: str, key_expr: Any, scan_forward: bool = False) -> List[Dict[str, Any]]:
        items: List[Dict[str, Any]] = []
        kwargs: Dict[str, Any] = {
            "IndexName": index_name,
            "KeyConditionExpression": key_expr,
            "ScanIndexForward": scan_forward,
        }
        while True:
            resp = table.query(**kwargs)
            items.extend(resp.get("Items", []))
            lek = resp.get("LastEvaluatedKey")
            if not lek:
                break
            kwargs["ExclusiveStartKey"] = lek
        return items

    def _scan_all(self, table: Any) -> List[Dict[str, Any]]:
        items: List[Dict[str, Any]] = []
        kwargs: Dict[str, Any] = {}
        while True:
            resp = table.scan(**kwargs)
            items.extend(resp.get("Items", []))
            lek = resp.get("LastEvaluatedKey")
            if not lek:
                break
            kwargs["ExclusiveStartKey"] = lek
        return items

    # ---------------- USERS ----------------
    def put_user(self, user: Dict[str, Any]) -> Dict[str, Any]:
        try:
            self.users.put_item(
                Item=user,
                ConditionExpression="attribute_not_exists(user_id)",
            )
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise ConflictError("An account with this ID already exists.") from exc
            raise
        return _strip_sensitive_user(user)  # type: ignore[return-value]

    def get_user(self, user_id: str, include_secrets: bool = False) -> Optional[Dict[str, Any]]:
        item = self.users.get_item(Key={"user_id": user_id}).get("Item")
        return item if include_secrets else _strip_sensitive_user(item)

    def get_user_by_email(self, email: str, include_secrets: bool = False) -> Optional[Dict[str, Any]]:
        items = self._query_all(self.users, "EmailIndex", Key("email").eq(email.lower()))
        if not items:
            return None
        return items[0] if include_secrets else _strip_sensitive_user(items[0])

    def update_user(self, user_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        updates = {**updates, "updated_at": utc_now_iso()}
        expr_parts = []
        names: Dict[str, str] = {}
        values: Dict[str, Any] = {}
        for idx, (k, v) in enumerate(updates.items()):
            nk, vk = f"#k{idx}", f":v{idx}"
            names[nk] = k
            values[vk] = v
            expr_parts.append(f"{nk} = {vk}")
        try:
            resp = self.users.update_item(
                Key={"user_id": user_id},
                UpdateExpression="SET " + ", ".join(expr_parts),
                ConditionExpression="attribute_exists(user_id)",
                ExpressionAttributeNames=names,
                ExpressionAttributeValues=values,
                ReturnValues="ALL_NEW",
            )
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise NotFoundError("User not found.") from exc
            raise
        return _strip_sensitive_user(resp["Attributes"])  # type: ignore[return-value]

    def list_users(self, role: Optional[str] = None) -> List[Dict[str, Any]]:
        if role:
            items = self._query_all(self.users, "RoleIndex", Key("role").eq(role))
        else:
            items = _sort_desc(self._scan_all(self.users))
        return [_strip_sensitive_user(u) for u in items if u is not None]  # type: ignore[misc]

    # ---------------- DONATIONS ----------------
    def put_donation(self, donation: Dict[str, Any]) -> Dict[str, Any]:
        self.donations.put_item(
            Item=donation,
            ConditionExpression="attribute_not_exists(donation_id)",
        )
        return donation

    def get_donation(self, donation_id: str) -> Optional[Dict[str, Any]]:
        return self.donations.get_item(Key={"donation_id": donation_id}).get("Item")

    def list_donations(self, *, donor_id: Optional[str] = None, status: Optional[str] = None) -> List[Dict[str, Any]]:
        if donor_id:
            items = self._query_all(self.donations, "DonorIndex", Key("donor_id").eq(donor_id))
            if status:
                items = [i for i in items if i.get("status") == status]
            return items
        if status:
            return self._query_all(self.donations, "StatusIndex", Key("status").eq(status))
        return _sort_desc(self._scan_all(self.donations))

    def transition_donation_status(
        self,
        donation_id: str,
        expected_status: str,
        new_status: str,
        extra_updates: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        updates = {**(extra_updates or {}), "status": new_status, "updated_at": utc_now_iso()}
        names = {"#status": "status"}
        values: Dict[str, Any] = {":expected": expected_status}
        set_parts = []
        for idx, (k, v) in enumerate(updates.items()):
            nk = "#status" if k == "status" else f"#k{idx}"
            vk = f":v{idx}"
            names[nk] = k
            values[vk] = v
            set_parts.append(f"{nk} = {vk}")
        try:
            resp = self.donations.update_item(
                Key={"donation_id": donation_id},
                UpdateExpression="SET " + ", ".join(set_parts),
                ConditionExpression="attribute_exists(donation_id) AND #status = :expected",
                ExpressionAttributeNames=names,
                ExpressionAttributeValues=values,
                ReturnValues="ALL_NEW",
            )
            return resp["Attributes"]
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise ConflictError("Donation status changed concurrently. Please refresh and retry.") from exc
            raise

    # ---------------- SHELTERS ----------------
    def put_shelter(self, shelter: Dict[str, Any]) -> Dict[str, Any]:
        self.shelters.put_item(
            Item=shelter,
            ConditionExpression="attribute_not_exists(shelter_id)",
        )
        return shelter

    def get_shelter(self, shelter_id: str) -> Optional[Dict[str, Any]]:
        return self.shelters.get_item(Key={"shelter_id": shelter_id}).get("Item")

    def list_shelters(self, owner_id: Optional[str] = None) -> List[Dict[str, Any]]:
        if owner_id:
            return self._query_all(self.shelters, "OwnerIndex", Key("owner_id").eq(owner_id))
        return _sort_desc(self._scan_all(self.shelters))

    def update_shelter(self, shelter_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        updates = {**updates, "updated_at": utc_now_iso()}
        names: Dict[str, str] = {}
        values: Dict[str, Any] = {}
        set_parts = []
        for idx, (k, v) in enumerate(updates.items()):
            nk, vk = f"#k{idx}", f":v{idx}"
            names[nk] = k
            values[vk] = v
            set_parts.append(f"{nk} = {vk}")
        try:
            resp = self.shelters.update_item(
                Key={"shelter_id": shelter_id},
                UpdateExpression="SET " + ", ".join(set_parts),
                ConditionExpression="attribute_exists(shelter_id)",
                ExpressionAttributeNames=names,
                ExpressionAttributeValues=values,
                ReturnValues="ALL_NEW",
            )
            return resp["Attributes"]
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise NotFoundError("Shelter not found.") from exc
            raise

    # ---------------- SUPPLY REQUESTS ----------------
    def put_request(self, req: Dict[str, Any]) -> Dict[str, Any]:
        self.requests.put_item(
            Item=req,
            ConditionExpression="attribute_not_exists(request_id)",
        )
        return req

    def get_request(self, request_id: str) -> Optional[Dict[str, Any]]:
        return self.requests.get_item(Key={"request_id": request_id}).get("Item")

    def list_requests(self, *, shelter_id: Optional[str] = None, status: Optional[str] = None) -> List[Dict[str, Any]]:
        if shelter_id:
            items = self._query_all(self.requests, "ShelterIndex", Key("shelter_id").eq(shelter_id))
            if status:
                items = [i for i in items if i.get("status") == status]
            return items
        if status:
            return self._query_all(self.requests, "StatusIndex", Key("status").eq(status))
        return _sort_desc(self._scan_all(self.requests))

    def transition_request_status(
        self,
        request_id: str,
        expected_status: str,
        new_status: str,
        extra_updates: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        updates = {**(extra_updates or {}), "status": new_status, "updated_at": utc_now_iso()}
        names = {"#status": "status"}
        values: Dict[str, Any] = {":expected": expected_status}
        set_parts = []
        for idx, (k, v) in enumerate(updates.items()):
            nk = "#status" if k == "status" else f"#k{idx}"
            vk = f":v{idx}"
            names[nk] = k
            values[vk] = v
            set_parts.append(f"{nk} = {vk}")
        try:
            resp = self.requests.update_item(
                Key={"request_id": request_id},
                UpdateExpression="SET " + ", ".join(set_parts),
                ConditionExpression="attribute_exists(request_id) AND #status = :expected",
                ExpressionAttributeNames=names,
                ExpressionAttributeValues=values,
                ReturnValues="ALL_NEW",
            )
            return resp["Attributes"]
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise ConflictError("Supply request was updated concurrently. Please refresh.") from exc
            raise

    # ---------------- INVENTORY ----------------
    def put_inventory(self, item: Dict[str, Any]) -> Dict[str, Any]:
        self.inventory.put_item(
            Item=item,
            ConditionExpression="attribute_not_exists(inventory_id)",
        )
        return item

    def get_inventory(self, inventory_id: str) -> Optional[Dict[str, Any]]:
        return self.inventory.get_item(Key={"inventory_id": inventory_id}).get("Item")

    def list_inventory(self, category: Optional[str] = None) -> List[Dict[str, Any]]:
        if category:
            return self._query_all(self.inventory, "CategoryIndex", Key("category").eq(category))
        return _sort_desc(self._scan_all(self.inventory), key="updated_at")

    def find_inventory_by_category_condition(self, category: str, condition: str) -> Optional[Dict[str, Any]]:
        for item in self.list_inventory(category=category):
            if item.get("condition") == condition:
                return item
        return None

    def adjust_inventory(
        self,
        inventory_id: str,
        *,
        available_delta: int = 0,
        allocated_delta: int = 0,
        delivered_delta: int = 0,
        total_delta: int = 0,
        extra_updates: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        names = {
            "#avail": "available_quantity",
            "#alloc": "allocated_quantity",
            "#deliv": "delivered_quantity",
            "#total": "total_quantity",
            "#ver": "version",
            "#upd": "updated_at",
        }
        values: Dict[str, Any] = {
            ":da": Decimal(available_delta),
            ":dl": Decimal(allocated_delta),
            ":dd": Decimal(delivered_delta),
            ":dt": Decimal(total_delta),
            ":one": Decimal(1),
            ":now": now,
        }
        cond = "attribute_exists(inventory_id)"
        if available_delta < 0:
            values[":need_avail"] = Decimal(abs(available_delta))
            cond += " AND #avail >= :need_avail"
        if allocated_delta < 0:
            values[":need_alloc"] = Decimal(abs(allocated_delta))
            cond += " AND #alloc >= :need_alloc"

        set_parts = ["#upd = :now"]
        for idx, (k, v) in enumerate((extra_updates or {}).items()):
            nk, vk = f"#e{idx}", f":e{idx}"
            names[nk] = k
            values[vk] = v
            set_parts.append(f"{nk} = {vk}")

        add_expr = "ADD #avail :da, #alloc :dl, #deliv :dd, #total :dt, #ver :one"
        try:
            resp = self.inventory.update_item(
                Key={"inventory_id": inventory_id},
                UpdateExpression=f"SET {', '.join(set_parts)} {add_expr}",
                ConditionExpression=cond,
                ExpressionAttributeNames=names,
                ExpressionAttributeValues=values,
                ReturnValues="ALL_NEW",
            )
            return resp["Attributes"]
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise ConflictError("Insufficient inventory or concurrent update detected.") from exc
            raise

    def add_donation_to_inventory_atomic(
        self,
        *,
        donation_id: str,
        expected_status: str,
        new_status: str,
        inventory_item: Dict[str, Any],
        is_new_inventory: bool,
        quantity: int,
        activity_log: Dict[str, Any],
    ) -> None:
        now = utc_now_iso()
        transact_items: List[Dict[str, Any]] = [
            {
                "Update": {
                    "TableName": DONATIONS_TABLE,
                    "Key": _to_ddb_item({"donation_id": donation_id}),
                    "UpdateExpression": "SET #s = :new_s, #inv = :inv_id, #u = :now",
                    "ConditionExpression": "attribute_exists(donation_id) AND #s = :exp_s AND attribute_not_exists(#inv)",
                    "ExpressionAttributeNames": {"#s": "status", "#inv": "inventory_id", "#u": "updated_at"},
                    "ExpressionAttributeValues": _to_ddb_item({
                        ":new_s": new_status,
                        ":exp_s": expected_status,
                        ":inv_id": inventory_item["inventory_id"],
                        ":now": now,
                    }),
                }
            },
            {
                "Put": {
                    "TableName": ACTIVITY_LOGS_TABLE,
                    "Item": _to_ddb_item(activity_log),
                }
            },
        ]
        if is_new_inventory:
            transact_items.append({
                "Put": {
                    "TableName": INVENTORY_TABLE,
                    "Item": _to_ddb_item(inventory_item),
                    "ConditionExpression": "attribute_not_exists(inventory_id)",
                }
            })
        else:
            transact_items.append({
                "Update": {
                    "TableName": INVENTORY_TABLE,
                    "Key": _to_ddb_item({"inventory_id": inventory_item["inventory_id"]}),
                    "UpdateExpression": "SET #u = :now ADD #a :q, #t :q, #v :one",
                    "ConditionExpression": "attribute_exists(inventory_id)",
                    "ExpressionAttributeNames": {
                        "#a": "available_quantity",
                        "#t": "total_quantity",
                        "#v": "version",
                        "#u": "updated_at",
                    },
                    "ExpressionAttributeValues": _to_ddb_item({
                        ":q": Decimal(quantity),
                        ":one": Decimal(1),
                        ":now": now,
                    }),
                }
            })
        try:
            self._client.transact_write_items(TransactItems=transact_items)
        except ClientError as exc:
            if exc.response["Error"]["Code"] in {"TransactionCanceledException", "ConditionalCheckFailedException"}:
                raise ConflictError("Could not move donation into inventory due to concurrent update.") from exc
            raise

    def allocate_inventory_atomic(
        self,
        *,
        inventory_id: str,
        request_id: str,
        allocate_qty: int,
        new_fulfilled_qty: int,
        new_request_status: str,
        expected_request_status: str,
        delivery: Dict[str, Any],
        task: Dict[str, Any],
        activity_log: Dict[str, Any],
    ) -> None:
        now = utc_now_iso()
        transact_items = [
            {
                "Update": {
                    "TableName": INVENTORY_TABLE,
                    "Key": _to_ddb_item({"inventory_id": inventory_id}),
                    "UpdateExpression": "SET #u = :now ADD #avail :neg_q, #alloc :q, #ver :one",
                    "ConditionExpression": "attribute_exists(inventory_id) AND #avail >= :q",
                    "ExpressionAttributeNames": {
                        "#avail": "available_quantity",
                        "#alloc": "allocated_quantity",
                        "#ver": "version",
                        "#u": "updated_at",
                    },
                    "ExpressionAttributeValues": _to_ddb_item({
                        ":q": Decimal(allocate_qty),
                        ":neg_q": Decimal(-allocate_qty),
                        ":one": Decimal(1),
                        ":now": now,
                    }),
                }
            },
            {
                "Update": {
                    "TableName": SUPPLY_REQUESTS_TABLE,
                    "Key": _to_ddb_item({"request_id": request_id}),
                    "UpdateExpression": "SET #s = :new_s, #fq = :fq, #u = :now",
                    "ConditionExpression": "attribute_exists(request_id) AND #s = :exp_s",
                    "ExpressionAttributeNames": {"#s": "status", "#fq": "fulfilled_quantity", "#u": "updated_at"},
                    "ExpressionAttributeValues": _to_ddb_item({
                        ":new_s": new_request_status,
                        ":exp_s": expected_request_status,
                        ":fq": Decimal(new_fulfilled_qty),
                        ":now": now,
                    }),
                }
            },
            {"Put": {"TableName": DELIVERIES_TABLE, "Item": _to_ddb_item(_strip_empty_keys(delivery, ("volunteer_id", "shelter_id")))}},
            {"Put": {"TableName": VOLUNTEER_TASKS_TABLE, "Item": _to_ddb_item(_strip_empty_keys(task, ("assigned_volunteer_id",)))}},
            {"Put": {"TableName": ACTIVITY_LOGS_TABLE, "Item": _to_ddb_item(_strip_empty_keys(activity_log, ("actor_id", "entity_type")))}},
        ]
        try:
            self._client.transact_write_items(TransactItems=transact_items)
        except ClientError as exc:
            if exc.response["Error"]["Code"] in {"TransactionCanceledException", "ConditionalCheckFailedException"}:
                raise ConflictError("Allocation failed: insufficient stock or concurrent request update.") from exc
            raise

    def cancel_delivery_and_return_stock_atomic(
        self,
        *,
        delivery_id: str,
        expected_delivery_status: str,
        inventory_id: str,
        request_id: str,
        task_id: str,
        quantity: int,
        new_fulfilled_qty: int,
        new_request_status: str,
        reason: str,
        activity_log: Dict[str, Any],
    ) -> None:
        now = utc_now_iso()
        transact_items: List[Dict[str, Any]] = [
            {
                "Update": {
                    "TableName": DELIVERIES_TABLE,
                    "Key": _to_ddb_item({"delivery_id": delivery_id}),
                    "UpdateExpression": "SET #s = :cancelled, #n = :reason, #ca = :now, #u = :now",
                    "ConditionExpression": "attribute_exists(delivery_id) AND #s = :exp_s",
                    "ExpressionAttributeNames": {"#s": "status", "#n": "notes", "#ca": "cancelled_at", "#u": "updated_at"},
                    "ExpressionAttributeValues": _to_ddb_item({
                        ":cancelled": "Cancelled",
                        ":reason": reason or "Cancelled mid-route; stock returned to inventory.",
                        ":exp_s": expected_delivery_status,
                        ":now": now,
                    }),
                }
            },
            {"Put": {"TableName": ACTIVITY_LOGS_TABLE, "Item": _to_ddb_item(_strip_empty_keys(activity_log, ("actor_id", "entity_type")))}},
        ]
        if inventory_id and quantity > 0:
            transact_items.append({
                "Update": {
                    "TableName": INVENTORY_TABLE,
                    "Key": _to_ddb_item({"inventory_id": inventory_id}),
                    "UpdateExpression": "SET #u = :now ADD #avail :q, #alloc :neg_q, #ver :one",
                    "ConditionExpression": "attribute_exists(inventory_id) AND #alloc >= :q",
                    "ExpressionAttributeNames": {
                        "#avail": "available_quantity",
                        "#alloc": "allocated_quantity",
                        "#ver": "version",
                        "#u": "updated_at",
                    },
                    "ExpressionAttributeValues": _to_ddb_item({
                        ":q": Decimal(quantity),
                        ":neg_q": Decimal(-quantity),
                        ":one": Decimal(1),
                        ":now": now,
                    }),
                }
            })
        if request_id:
            transact_items.append({
                "Update": {
                    "TableName": SUPPLY_REQUESTS_TABLE,
                    "Key": _to_ddb_item({"request_id": request_id}),
                    "UpdateExpression": "SET #s = :new_s, #fq = :fq, #u = :now",
                    "ConditionExpression": "attribute_exists(request_id)",
                    "ExpressionAttributeNames": {"#s": "status", "#fq": "fulfilled_quantity", "#u": "updated_at"},
                    "ExpressionAttributeValues": _to_ddb_item({
                        ":new_s": new_request_status,
                        ":fq": Decimal(max(0, new_fulfilled_qty)),
                        ":now": now,
                    }),
                }
            })
        if task_id:
            transact_items.append({
                "Update": {
                    "TableName": VOLUNTEER_TASKS_TABLE,
                    "Key": _to_ddb_item({"task_id": task_id}),
                    "UpdateExpression": "SET #s = :cancelled, #pn = :reason, #u = :now",
                    "ConditionExpression": "attribute_exists(task_id) AND #s <> :delivered",
                    "ExpressionAttributeNames": {"#s": "status", "#pn": "progress_note", "#u": "updated_at"},
                    "ExpressionAttributeValues": _to_ddb_item({
                        ":cancelled": "Cancelled",
                        ":delivered": "Delivered",
                        ":reason": reason or "Cancelled because shelter request changed mid-route.",
                        ":now": now,
                    }),
                }
            })
        try:
            self._client.transact_write_items(TransactItems=transact_items)
        except ClientError as exc:
            if exc.response["Error"]["Code"] in {"TransactionCanceledException", "ConditionalCheckFailedException"}:
                raise ConflictError("Could not cancel delivery: status or inventory changed concurrently.") from exc
            raise

    # ---------------- TASKS ----------------
    def put_task(self, task: Dict[str, Any]) -> Dict[str, Any]:
        clean = _strip_empty_keys(task, ("assigned_volunteer_id",))
        self.tasks.put_item(
            Item=clean,
            ConditionExpression="attribute_not_exists(task_id)",
        )
        return clean

    def get_task(self, task_id: str) -> Optional[Dict[str, Any]]:
        return self.tasks.get_item(Key={"task_id": task_id}).get("Item")

    def list_tasks(self, *, status: Optional[str] = None, volunteer_id: Optional[str] = None) -> List[Dict[str, Any]]:
        if volunteer_id:
            items = self._query_all(self.tasks, "VolunteerIndex", Key("assigned_volunteer_id").eq(volunteer_id))
            if status:
                items = [i for i in items if i.get("status") == status]
            return items
        if status:
            return self._query_all(self.tasks, "StatusIndex", Key("status").eq(status))
        return _sort_desc(self._scan_all(self.tasks))

    def claim_task_conditional(self, task_id: str, volunteer_id: str, volunteer_name: str) -> Dict[str, Any]:
        now = utc_now_iso()
        try:
            resp = self.tasks.update_item(
                Key={"task_id": task_id},
                UpdateExpression="SET #s = :assigned, #vid = :vid, #vname = :vname, #claimed = :now, #u = :now",
                ConditionExpression="attribute_exists(task_id) AND #s = :available AND (attribute_not_exists(#vid) OR #vid = :empty)",
                ExpressionAttributeNames={
                    "#s": "status",
                    "#vid": "assigned_volunteer_id",
                    "#vname": "assigned_volunteer_name",
                    "#claimed": "claimed_at",
                    "#u": "updated_at",
                },
                ExpressionAttributeValues={
                    ":assigned": "Assigned",
                    ":available": "Available",
                    ":vid": volunteer_id,
                    ":vname": volunteer_name,
                    ":empty": "",
                    ":now": now,
                },
                ReturnValues="ALL_NEW",
            )
            return resp["Attributes"]
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise ConflictError("Task is no longer available or has already been claimed by another volunteer.") from exc
            raise

    def transition_task_status(
        self,
        task_id: str,
        expected_status: str,
        new_status: str,
        extra_updates: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        updates = {**(extra_updates or {}), "status": new_status, "updated_at": utc_now_iso()}
        names = {"#status": "status"}
        values: Dict[str, Any] = {":expected": expected_status}
        set_parts = []
        for idx, (k, v) in enumerate(updates.items()):
            nk = "#status" if k == "status" else f"#k{idx}"
            vk = f":v{idx}"
            names[nk] = k
            values[vk] = v
            set_parts.append(f"{nk} = {vk}")
        try:
            resp = self.tasks.update_item(
                Key={"task_id": task_id},
                UpdateExpression="SET " + ", ".join(set_parts),
                ConditionExpression="attribute_exists(task_id) AND #status = :expected",
                ExpressionAttributeNames=names,
                ExpressionAttributeValues=values,
                ReturnValues="ALL_NEW",
            )
            return resp["Attributes"]
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise ConflictError("Task status changed concurrently. Please refresh.") from exc
            raise

    # ---------------- DELIVERIES ----------------
    def put_delivery(self, delivery: Dict[str, Any]) -> Dict[str, Any]:
        clean = _strip_empty_keys(delivery, ("volunteer_id", "shelter_id"))
        self.deliveries.put_item(
            Item=clean,
            ConditionExpression="attribute_not_exists(delivery_id)",
        )
        return clean

    def get_delivery(self, delivery_id: str) -> Optional[Dict[str, Any]]:
        return self.deliveries.get_item(Key={"delivery_id": delivery_id}).get("Item")

    def list_deliveries(
        self,
        *,
        status: Optional[str] = None,
        shelter_id: Optional[str] = None,
        volunteer_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        if shelter_id:
            items = self._query_all(self.deliveries, "ShelterIndex", Key("shelter_id").eq(shelter_id))
        elif volunteer_id:
            items = self._query_all(self.deliveries, "VolunteerIndex", Key("volunteer_id").eq(volunteer_id))
        elif status:
            items = self._query_all(self.deliveries, "StatusIndex", Key("status").eq(status))
        else:
            items = _sort_desc(self._scan_all(self.deliveries))
        if status and (shelter_id or volunteer_id):
            items = [i for i in items if i.get("status") == status]
        return items

    def update_delivery(self, delivery_id: str, updates: Dict[str, Any], expected_status: Optional[str] = None) -> Dict[str, Any]:
        updates = {**updates, "updated_at": utc_now_iso()}
        names: Dict[str, str] = {}
        values: Dict[str, Any] = {}
        set_parts = []
        for idx, (k, v) in enumerate(updates.items()):
            nk, vk = f"#k{idx}", f":v{idx}"
            names[nk] = k
            values[vk] = v
            set_parts.append(f"{nk} = {vk}")
        cond = "attribute_exists(delivery_id)"
        if expected_status is not None:
            names["#exp_status"] = "status"
            values[":exp_status"] = expected_status
            cond += " AND #exp_status = :exp_status"
        try:
            resp = self.deliveries.update_item(
                Key={"delivery_id": delivery_id},
                UpdateExpression="SET " + ", ".join(set_parts),
                ConditionExpression=cond,
                ExpressionAttributeNames=names,
                ExpressionAttributeValues=values,
                ReturnValues="ALL_NEW",
            )
            return resp["Attributes"]
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise ConflictError("Delivery status changed concurrently. Please refresh.") from exc
            raise

    # ---------------- ACTIVITY LOGS ----------------
    def put_activity_log(self, log_entry: Dict[str, Any]) -> Dict[str, Any]:
        clean = _strip_empty_keys(log_entry, ("actor_id", "entity_type"))
        self.activity_logs.put_item(Item=clean)
        return clean

    def list_activity_logs(self, *, entity_type: Optional[str] = None, actor_id: Optional[str] = None) -> List[Dict[str, Any]]:
        if entity_type:
            return self._query_all(self.activity_logs, "EntityIndex", Key("entity_type").eq(entity_type))
        if actor_id:
            return self._query_all(self.activity_logs, "ActorIndex", Key("actor_id").eq(actor_id))
        return self._query_all(self.activity_logs, "TimelineIndex", Key("log_partition").eq("ACTIVITY"))


class MemoryDynamoStore:
    """Thread-safe in-memory store mirroring DynamoStore conditional writes & transactions.

    Used strictly for automated unit/integration tests and explicit LOCAL_DEV_MODE.
    """

    def __init__(self):
        self._lock = threading.RLock()
        self.users: Dict[str, Dict[str, Any]] = {}
        self.donations: Dict[str, Dict[str, Any]] = {}
        self.shelters: Dict[str, Dict[str, Any]] = {}
        self.requests: Dict[str, Dict[str, Any]] = {}
        self.inventory: Dict[str, Dict[str, Any]] = {}
        self.tasks: Dict[str, Dict[str, Any]] = {}
        self.deliveries: Dict[str, Dict[str, Any]] = {}
        self.activity_logs: Dict[str, Dict[str, Any]] = {}

    def reset(self) -> None:
        with self._lock:
            self.users.clear()
            self.donations.clear()
            self.shelters.clear()
            self.requests.clear()
            self.inventory.clear()
            self.tasks.clear()
            self.deliveries.clear()
            self.activity_logs.clear()

    # ---------------- USERS ----------------
    def put_user(self, user: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if user["user_id"] in self.users:
                raise ConflictError("An account with this ID already exists.")
            email = user["email"].lower()
            if any(u.get("email", "").lower() == email for u in self.users.values()):
                raise ConflictError("An account with this email already exists.")
            self.users[user["user_id"]] = copy.deepcopy(user)
            return _strip_sensitive_user(copy.deepcopy(user))  # type: ignore[return-value]

    def get_user(self, user_id: str, include_secrets: bool = False) -> Optional[Dict[str, Any]]:
        with self._lock:
            item = copy.deepcopy(self.users.get(user_id))
            return item if include_secrets else _strip_sensitive_user(item)

    def get_user_by_email(self, email: str, include_secrets: bool = False) -> Optional[Dict[str, Any]]:
        with self._lock:
            target = email.lower()
            for u in self.users.values():
                if u.get("email", "").lower() == target:
                    item = copy.deepcopy(u)
                    return item if include_secrets else _strip_sensitive_user(item)
            return None

    def update_user(self, user_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if user_id not in self.users:
                raise NotFoundError("User not found.")
            self.users[user_id].update({**updates, "updated_at": utc_now_iso()})
            return _strip_sensitive_user(copy.deepcopy(self.users[user_id]))  # type: ignore[return-value]

    def list_users(self, role: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock:
            items = list(self.users.values())
            if role:
                items = [u for u in items if u.get("role") == role]
            return [_strip_sensitive_user(copy.deepcopy(u)) for u in _sort_desc(items)]  # type: ignore[misc]

    # ---------------- DONATIONS ----------------
    def put_donation(self, donation: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if donation["donation_id"] in self.donations:
                raise ConflictError("Donation ID already exists.")
            self.donations[donation["donation_id"]] = copy.deepcopy(donation)
            return copy.deepcopy(donation)

    def get_donation(self, donation_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            return copy.deepcopy(self.donations.get(donation_id))

    def list_donations(self, *, donor_id: Optional[str] = None, status: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock:
            items = list(self.donations.values())
            if donor_id:
                items = [i for i in items if i.get("donor_id") == donor_id]
            if status:
                items = [i for i in items if i.get("status") == status]
            return copy.deepcopy(_sort_desc(items))

    def transition_donation_status(
        self,
        donation_id: str,
        expected_status: str,
        new_status: str,
        extra_updates: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        with self._lock:
            item = self.donations.get(donation_id)
            if not item or item.get("status") != expected_status:
                raise ConflictError("Donation status changed concurrently. Please refresh and retry.")
            item.update({**(extra_updates or {}), "status": new_status, "updated_at": utc_now_iso()})
            return copy.deepcopy(item)

    # ---------------- SHELTERS ----------------
    def put_shelter(self, shelter: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if shelter["shelter_id"] in self.shelters:
                raise ConflictError("Shelter ID already exists.")
            self.shelters[shelter["shelter_id"]] = copy.deepcopy(shelter)
            return copy.deepcopy(shelter)

    def get_shelter(self, shelter_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            return copy.deepcopy(self.shelters.get(shelter_id))

    def list_shelters(self, owner_id: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock:
            items = list(self.shelters.values())
            if owner_id:
                items = [i for i in items if i.get("owner_id") == owner_id]
            return copy.deepcopy(_sort_desc(items))

    def update_shelter(self, shelter_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            item = self.shelters.get(shelter_id)
            if not item:
                raise NotFoundError("Shelter not found.")
            item.update({**updates, "updated_at": utc_now_iso()})
            return copy.deepcopy(item)

    # ---------------- SUPPLY REQUESTS ----------------
    def put_request(self, req: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if req["request_id"] in self.requests:
                raise ConflictError("Request ID already exists.")
            self.requests[req["request_id"]] = copy.deepcopy(req)
            return copy.deepcopy(req)

    def get_request(self, request_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            return copy.deepcopy(self.requests.get(request_id))

    def list_requests(self, *, shelter_id: Optional[str] = None, status: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock:
            items = list(self.requests.values())
            if shelter_id:
                items = [i for i in items if i.get("shelter_id") == shelter_id]
            if status:
                items = [i for i in items if i.get("status") == status]
            return copy.deepcopy(_sort_desc(items))

    def transition_request_status(
        self,
        request_id: str,
        expected_status: str,
        new_status: str,
        extra_updates: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        with self._lock:
            item = self.requests.get(request_id)
            if not item or item.get("status") != expected_status:
                raise ConflictError("Supply request was updated concurrently. Please refresh.")
            item.update({**(extra_updates or {}), "status": new_status, "updated_at": utc_now_iso()})
            return copy.deepcopy(item)

    # ---------------- INVENTORY ----------------
    def put_inventory(self, item: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if item["inventory_id"] in self.inventory:
                raise ConflictError("Inventory ID already exists.")
            self.inventory[item["inventory_id"]] = copy.deepcopy(item)
            return copy.deepcopy(item)

    def get_inventory(self, inventory_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            return copy.deepcopy(self.inventory.get(inventory_id))

    def list_inventory(self, category: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock:
            items = list(self.inventory.values())
            if category:
                items = [i for i in items if i.get("category") == category]
            return copy.deepcopy(_sort_desc(items, key="updated_at"))

    def find_inventory_by_category_condition(self, category: str, condition: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            for item in self.inventory.values():
                if item.get("category") == category and item.get("condition") == condition:
                    return copy.deepcopy(item)
            return None

    def adjust_inventory(
        self,
        inventory_id: str,
        *,
        available_delta: int = 0,
        allocated_delta: int = 0,
        delivered_delta: int = 0,
        total_delta: int = 0,
        extra_updates: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        with self._lock:
            item = self.inventory.get(inventory_id)
            if not item:
                raise NotFoundError("Inventory record not found.")
            new_avail = int(item.get("available_quantity", 0)) + available_delta
            new_alloc = int(item.get("allocated_quantity", 0)) + allocated_delta
            new_deliv = int(item.get("delivered_quantity", 0)) + delivered_delta
            new_total = int(item.get("total_quantity", 0)) + total_delta
            if new_avail < 0 or new_alloc < 0 or new_deliv < 0 or new_total < 0:
                raise ConflictError("Insufficient inventory or concurrent update detected.")
            item.update({
                **(extra_updates or {}),
                "available_quantity": new_avail,
                "allocated_quantity": new_alloc,
                "delivered_quantity": new_deliv,
                "total_quantity": new_total,
                "version": int(item.get("version", 1)) + 1,
                "updated_at": utc_now_iso(),
            })
            return copy.deepcopy(item)

    def add_donation_to_inventory_atomic(
        self,
        *,
        donation_id: str,
        expected_status: str,
        new_status: str,
        inventory_item: Dict[str, Any],
        is_new_inventory: bool,
        quantity: int,
        activity_log: Dict[str, Any],
    ) -> None:
        with self._lock:
            donation = self.donations.get(donation_id)
            if not donation or donation.get("status") != expected_status:
                raise ConflictError("Could not move donation into inventory due to concurrent update.")
            if donation.get("inventory_id"):
                raise ConflictError("Donation has already been received into inventory.")
            now = utc_now_iso()
            if is_new_inventory:
                if inventory_item["inventory_id"] in self.inventory:
                    raise ConflictError("Inventory record already exists.")
                self.inventory[inventory_item["inventory_id"]] = copy.deepcopy(inventory_item)
            else:
                inv = self.inventory.get(inventory_item["inventory_id"])
                if not inv:
                    raise ConflictError("Inventory record missing.")
                inv["available_quantity"] = int(inv.get("available_quantity", 0)) + quantity
                inv["total_quantity"] = int(inv.get("total_quantity", 0)) + quantity
                inv["version"] = int(inv.get("version", 1)) + 1
                inv["updated_at"] = now
            donation["status"] = new_status
            donation["inventory_id"] = inventory_item["inventory_id"]
            donation["updated_at"] = now
            self.activity_logs[activity_log["log_id"]] = copy.deepcopy(activity_log)

    def allocate_inventory_atomic(
        self,
        *,
        inventory_id: str,
        request_id: str,
        allocate_qty: int,
        new_fulfilled_qty: int,
        new_request_status: str,
        expected_request_status: str,
        delivery: Dict[str, Any],
        task: Dict[str, Any],
        activity_log: Dict[str, Any],
    ) -> None:
        with self._lock:
            inv = self.inventory.get(inventory_id)
            req = self.requests.get(request_id)
            if not inv or not req:
                raise ConflictError("Allocation failed: record not found.")
            if int(inv.get("available_quantity", 0)) < allocate_qty:
                raise ConflictError("Allocation failed: insufficient stock or concurrent request update.")
            if req.get("status") != expected_request_status:
                raise ConflictError("Allocation failed: supply request updated concurrently.")
            now = utc_now_iso()
            inv["available_quantity"] = int(inv.get("available_quantity", 0)) - allocate_qty
            inv["allocated_quantity"] = int(inv.get("allocated_quantity", 0)) + allocate_qty
            inv["version"] = int(inv.get("version", 1)) + 1
            inv["updated_at"] = now

            req["status"] = new_request_status
            req["fulfilled_quantity"] = new_fulfilled_qty
            req["updated_at"] = now

            self.deliveries[delivery["delivery_id"]] = copy.deepcopy(delivery)
            self.tasks[task["task_id"]] = copy.deepcopy(task)
            self.activity_logs[activity_log["log_id"]] = copy.deepcopy(activity_log)

    def cancel_delivery_and_return_stock_atomic(
        self,
        *,
        delivery_id: str,
        expected_delivery_status: str,
        inventory_id: str,
        request_id: str,
        task_id: str,
        quantity: int,
        new_fulfilled_qty: int,
        new_request_status: str,
        reason: str,
        activity_log: Dict[str, Any],
    ) -> None:
        with self._lock:
            dlv = self.deliveries.get(delivery_id)
            if not dlv or dlv.get("status") != expected_delivery_status:
                raise ConflictError("Could not cancel delivery: status changed concurrently.")
            task = self.tasks.get(task_id) if task_id else None
            if task and task.get("status") == "Delivered":
                raise ConflictError("Cannot cancel a delivery whose task is already Delivered.")
            if inventory_id and quantity > 0:
                inv = self.inventory.get(inventory_id)
                if not inv or int(inv.get("allocated_quantity", 0)) < quantity:
                    raise ConflictError("Could not return stock: allocated inventory mismatch.")
                inv["available_quantity"] = int(inv.get("available_quantity", 0)) + quantity
                inv["allocated_quantity"] = int(inv.get("allocated_quantity", 0)) - quantity
                inv["version"] = int(inv.get("version", 1)) + 1
                inv["updated_at"] = utc_now_iso()
            now = utc_now_iso()
            dlv["status"] = "Cancelled"
            dlv["notes"] = reason or "Cancelled mid-route; stock returned to inventory."
            dlv["cancelled_at"] = now
            dlv["updated_at"] = now
            if request_id and request_id in self.requests:
                req = self.requests[request_id]
                req["fulfilled_quantity"] = max(0, new_fulfilled_qty)
                req["status"] = new_request_status
                req["updated_at"] = now
            if task:
                task["status"] = "Cancelled"
                task["progress_note"] = reason or "Cancelled because shelter request changed mid-route."
                task["updated_at"] = now
            self.activity_logs[activity_log["log_id"]] = copy.deepcopy(activity_log)

    # ---------------- TASKS ----------------
    def put_task(self, task: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if task["task_id"] in self.tasks:
                raise ConflictError("Task ID already exists.")
            self.tasks[task["task_id"]] = copy.deepcopy(task)
            return copy.deepcopy(task)

    def get_task(self, task_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            return copy.deepcopy(self.tasks.get(task_id))

    def list_tasks(self, *, status: Optional[str] = None, volunteer_id: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock:
            items = list(self.tasks.values())
            if volunteer_id:
                items = [i for i in items if i.get("assigned_volunteer_id") == volunteer_id]
            if status:
                items = [i for i in items if i.get("status") == status]
            return copy.deepcopy(_sort_desc(items))

    def claim_task_conditional(self, task_id: str, volunteer_id: str, volunteer_name: str) -> Dict[str, Any]:
        with self._lock:
            task = self.tasks.get(task_id)
            if not task or task.get("status") != "Available" or task.get("assigned_volunteer_id"):
                raise ConflictError("Task is no longer available or has already been claimed by another volunteer.")
            now = utc_now_iso()
            task["status"] = "Assigned"
            task["assigned_volunteer_id"] = volunteer_id
            task["assigned_volunteer_name"] = volunteer_name
            task["claimed_at"] = now
            task["updated_at"] = now
            return copy.deepcopy(task)

    def transition_task_status(
        self,
        task_id: str,
        expected_status: str,
        new_status: str,
        extra_updates: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        with self._lock:
            task = self.tasks.get(task_id)
            if not task or task.get("status") != expected_status:
                raise ConflictError("Task status changed concurrently. Please refresh.")
            task.update({**(extra_updates or {}), "status": new_status, "updated_at": utc_now_iso()})
            return copy.deepcopy(task)

    # ---------------- DELIVERIES ----------------
    def put_delivery(self, delivery: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if delivery["delivery_id"] in self.deliveries:
                raise ConflictError("Delivery ID already exists.")
            self.deliveries[delivery["delivery_id"]] = copy.deepcopy(delivery)
            return copy.deepcopy(delivery)

    def get_delivery(self, delivery_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            return copy.deepcopy(self.deliveries.get(delivery_id))

    def list_deliveries(
        self,
        *,
        status: Optional[str] = None,
        shelter_id: Optional[str] = None,
        volunteer_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        with self._lock:
            items = list(self.deliveries.values())
            if shelter_id:
                items = [i for i in items if i.get("shelter_id") == shelter_id]
            if volunteer_id:
                items = [i for i in items if i.get("volunteer_id") == volunteer_id]
            if status:
                items = [i for i in items if i.get("status") == status]
            return copy.deepcopy(_sort_desc(items))

    def update_delivery(self, delivery_id: str, updates: Dict[str, Any], expected_status: Optional[str] = None) -> Dict[str, Any]:
        with self._lock:
            item = self.deliveries.get(delivery_id)
            if not item:
                raise NotFoundError("Delivery not found.")
            if expected_status is not None and item.get("status") != expected_status:
                raise ConflictError("Delivery status changed concurrently. Please refresh.")
            item.update({**updates, "updated_at": utc_now_iso()})
            return copy.deepcopy(item)

    # ---------------- ACTIVITY LOGS ----------------
    def put_activity_log(self, log_entry: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            entry = copy.deepcopy(log_entry)
            if "log_id" not in entry:
                entry["log_id"] = f"log_{uuid.uuid4().hex[:16]}"
            self.activity_logs[entry["log_id"]] = entry
            return copy.deepcopy(entry)

    def list_activity_logs(self, *, entity_type: Optional[str] = None, actor_id: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock:
            items = list(self.activity_logs.values())
            if entity_type:
                items = [i for i in items if i.get("entity_type") == entity_type]
            if actor_id:
                items = [i for i in items if i.get("actor_id") == actor_id]
            return copy.deepcopy(_sort_desc(items))


_STORE_INSTANCE: Optional[Any] = None


def get_store() -> Any:
    global _STORE_INSTANCE
    if _STORE_INSTANCE is None:
        if USE_IN_MEMORY_DB:
            _STORE_INSTANCE = MemoryDynamoStore()
        else:
            _STORE_INSTANCE = DynamoStore()
    return _STORE_INSTANCE


def set_store(store: Any) -> None:
    """Allow dependency injection in automated tests."""
    global _STORE_INSTANCE
    _STORE_INSTANCE = store
