"""Central configuration, domain enums, and workflow transition rules."""

from __future__ import annotations

import os
from typing import Dict, List, Set

# Environment
ENVIRONMENT: str = os.getenv("ENVIRONMENT", "dev")
AWS_REGION: str = os.getenv("AWS_REGION", os.getenv("AWS_DEFAULT_REGION", "ap-south-1"))
ALLOWED_ORIGIN: str = os.getenv("ALLOWED_ORIGIN", "http://localhost:5173")
LOCAL_DEV_MODE: bool = os.getenv("LOCAL_DEV_MODE", "false").lower() == "true"
USE_IN_MEMORY_DB: bool = os.getenv("USE_IN_MEMORY_DB", "false").lower() == "true"

# DynamoDB Table Names
USERS_TABLE: str = os.getenv("USERS_TABLE", "blanketrun-users-dev")
DONATIONS_TABLE: str = os.getenv("DONATIONS_TABLE", "blanketrun-donations-dev")
SHELTERS_TABLE: str = os.getenv("SHELTERS_TABLE", "blanketrun-shelters-dev")
SUPPLY_REQUESTS_TABLE: str = os.getenv("SUPPLY_REQUESTS_TABLE", "blanketrun-supply-requests-dev")
INVENTORY_TABLE: str = os.getenv("INVENTORY_TABLE", "blanketrun-inventory-dev")
VOLUNTEER_TASKS_TABLE: str = os.getenv("VOLUNTEER_TASKS_TABLE", "blanketrun-volunteer-tasks-dev")
DELIVERIES_TABLE: str = os.getenv("DELIVERIES_TABLE", "blanketrun-deliveries-dev")
ACTIVITY_LOGS_TABLE: str = os.getenv("ACTIVITY_LOGS_TABLE", "blanketrun-activity-logs-dev")

# AWS Cognito & S3
COGNITO_USER_POOL_ID: str = os.getenv("COGNITO_USER_POOL_ID", "")
COGNITO_CLIENT_ID: str = os.getenv("COGNITO_CLIENT_ID", "")
UPLOADS_BUCKET: str = os.getenv("UPLOADS_BUCKET", "")

# Security limits
MAX_UPLOAD_SIZE_BYTES: int = 5 * 1024 * 1024  # 5 MB
ALLOWED_IMAGE_CONTENT_TYPES: Set[str] = {
    "image/jpeg",
    "image/png",
    "image/webp",
}
CONTENT_TYPE_EXTENSIONS: Dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

# Roles
ROLE_DONOR = "DONOR"
ROLE_VOLUNTEER = "VOLUNTEER"
ROLE_SHELTER = "SHELTER"
ROLE_ADMIN = "ADMIN"

ALL_ROLES: Set[str] = {ROLE_DONOR, ROLE_VOLUNTEER, ROLE_SHELTER, ROLE_ADMIN}
SELF_REGISTERABLE_ROLES: Set[str] = {ROLE_DONOR, ROLE_VOLUNTEER, ROLE_SHELTER}

# Winter Aid Categories
ITEM_CATEGORIES: List[str] = [
    "Blankets",
    "Jackets",
    "Sweaters",
    "Thermal Wear",
    "Gloves & Caps",
    "Socks",
    "Sleeping Bags",
    "Footwear",
    "Other Winter Essentials",
]
ITEM_CATEGORIES_SET: Set[str] = set(ITEM_CATEGORIES)

ITEM_CONDITIONS: List[str] = ["New", "Like New", "Good", "Usable"]
ITEM_CONDITIONS_SET: Set[str] = set(ITEM_CONDITIONS)

URGENCY_LEVELS: List[str] = ["Low", "Medium", "High", "Critical"]
URGENCY_LEVELS_SET: Set[str] = set(URGENCY_LEVELS)

# Donation Statuses & Allowed Transitions
DONATION_STATUSES: Set[str] = {
    "Pending",
    "Approved",
    "Pickup Assigned",
    "Collected",
    "In Inventory",
    "Allocated",
    "Delivered",
    "Rejected",
}

DONATION_TRANSITIONS: Dict[str, Set[str]] = {
    "Pending": {"Approved", "Rejected"},
    "Approved": {"Pickup Assigned", "In Inventory"},
    "Pickup Assigned": {"Collected", "In Inventory"},
    "Collected": {"In Inventory"},
    "In Inventory": {"Allocated", "Delivered"},
    "Allocated": {"Delivered", "In Inventory"},
    "Delivered": set(),
    "Rejected": set(),
}

# Supply Request Statuses & Allowed Transitions
REQUEST_STATUSES: Set[str] = {
    "Pending",
    "Approved",
    "Partially Fulfilled",
    "Fulfilled",
    "Rejected",
}

REQUEST_TRANSITIONS: Dict[str, Set[str]] = {
    "Pending": {"Approved", "Partially Fulfilled", "Fulfilled", "Rejected"},
    "Approved": {"Partially Fulfilled", "Fulfilled", "Rejected"},
    "Partially Fulfilled": {"Fulfilled", "Approved"},
    "Fulfilled": {"Partially Fulfilled", "Approved"},
    "Rejected": set(),
}

# Volunteer Task Statuses & Allowed Transitions
TASK_STATUSES: Set[str] = {
    "Available",
    "Assigned",
    "In Progress",
    "Collected",
    "Delivered",
    "Cancelled",
}

TASK_TRANSITIONS: Dict[str, Set[str]] = {
    "Available": {"Assigned", "Cancelled"},
    "Assigned": {"In Progress", "Collected", "Cancelled"},
    "In Progress": {"Collected", "Delivered", "Cancelled"},
    "Collected": {"Delivered", "Cancelled"},
    "Delivered": set(),
    "Cancelled": set(),
}

# Delivery Statuses & Allowed Transitions
DELIVERY_STATUSES: Set[str] = {
    "Scheduled",
    "Assigned",
    "In Transit",
    "Delivered",
    "Confirmed",
    "Cancelled",
}

DELIVERY_TRANSITIONS: Dict[str, Set[str]] = {
    "Scheduled": {"Assigned", "In Transit", "Cancelled"},
    "Assigned": {"In Transit", "Delivered", "Cancelled"},
    "In Transit": {"Delivered", "Cancelled"},
    "Delivered": {"Confirmed"},
    "Confirmed": set(),
    "Cancelled": set(),
}

# Default pagination
DEFAULT_PAGE_LIMIT = 20
MAX_PAGE_LIMIT = 100
