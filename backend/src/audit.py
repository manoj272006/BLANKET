"""Immutable audit trail writer for ActivityLogs table."""

from __future__ import annotations

import uuid
from typing import Any, Dict, Optional

from responses import utc_now_iso


def build_activity_log(
    *,
    actor: Dict[str, Any],
    action: str,
    entity_type: str,
    entity_id: str,
    summary: str,
    metadata: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    now = utc_now_iso()
    return {
        "log_id": f"log_{uuid.uuid4().hex[:16]}",
        "log_partition": "ACTIVITY",
        "actor_id": actor.get("user_id", "system"),
        "actor_name": actor.get("name", "System"),
        "actor_role": actor.get("role", "SYSTEM"),
        "action": action,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "summary": summary[:400],
        "metadata": metadata or {},
        "status": "Recorded",
        "created_at": now,
        "updated_at": now,
    }


def record_activity(
    store: Any,
    *,
    actor: Dict[str, Any],
    action: str,
    entity_type: str,
    entity_id: str,
    summary: str,
    metadata: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    entry = build_activity_log(
        actor=actor,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        summary=summary,
        metadata=metadata,
    )
    store.put_activity_log(entry)
    return entry
