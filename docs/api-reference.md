# BlanketRun — REST API Reference

Base URL:
- Local Dev: `http://127.0.0.1:8000`
- Live AWS API Gateway (`ap-south-1`): `https://noemqbz088.execute-api.ap-south-1.amazonaws.com/dev`

All responses follow a consistent JSON envelope:
```json
{ "success": true, "data": {}, "meta": { "count": 10, "total": 24, "limit": 20, "next_cursor": null, "has_more": false } }
```
Errors return:
```json
{ "success": false, "error": { "code": "FORBIDDEN", "message": "You do not have permission to perform this action." } }
```

## Public Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Service health check (`mode: "aws"` in production) |
| `GET` | `/public/stats` | Read-only aggregate stats (no PII) |
| `POST` | `/auth/register` | Register a new `DONOR`, `VOLUNTEER`, or `SHELTER` (`ADMIN` blocked) |
| `POST` | `/auth/login` | Authenticate user and receive Cognito JWT token bundle |

## Authenticated Profile & Notifications

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/auth/me` | All | Current user profile (+ shelter profile for shelters) |
| `PATCH` | `/auth/me` | All | Update personal profile (cannot change `role` or `status`) |
| `GET` | `/notifications` | `DONOR`, `SHELTER`, `ADMIN` | List thank-you message notifications + `unread_count` |
| `POST` | `/notifications/read` | `DONOR`, `SHELTER`, `ADMIN` | Mark notifications read for the signed-in user |

## Donations

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `POST` | `/donations/upload-url` | `DONOR`, `ADMIN` | Generate 5-min regional S3 presigned PUT URL under `donations/*` (JPEG/PNG/WebP, ≤5 MB) |
| `POST` | `/donations` | `DONOR`, `ADMIN` | Submit a new donation (**requires** `image_keys` and GPS `geo_tag` `{lat, lng, accuracy_m, captured_at}`) |
| `GET` | `/donations` | `DONOR` (own), `ADMIN` (all) | Paginated donations list with signed image/proof URLs (`?status=&category=&limit=&cursor=`) |
| `GET` | `/donations/{id}` | `DONOR` (own), `VOLUNTEER`, `ADMIN` | Donation details, status history, destination shelter, GPS proof URLs & thank-you thread |
| `PATCH` | `/donations/{id}/status` | `ADMIN`, `VOLUNTEER` (collection only) | Enforce valid transitions; `In Inventory` accepts optional `warehouse_location` hub and runs atomic tx |
| `POST` | `/donations/{id}/reply` | `DONOR` (own), `ADMIN` | Reply to a shelter's thank-you message |

## Shelters & Supply Requests

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `POST` | `/shelters` | `SHELTER`, `ADMIN` | Create shelter profile |
| `GET` | `/shelters` | `SHELTER` (own), `VOLUNTEER`, `ADMIN` | List shelters |
| `GET` | `/shelters/{id}` | `SHELTER` (own), `VOLUNTEER`, `ADMIN` | Shelter details |
| `PATCH` | `/shelters/{id}` | `SHELTER` (own), `ADMIN` | Update shelter profile |
| `POST` | `/requests` | `SHELTER`, `ADMIN` | Submit supply request |
| `GET` | `/requests` | `SHELTER` (own), `ADMIN` (all) | List supply requests |
| `GET` | `/requests/{id}` | `SHELTER` (own), `ADMIN` | Request details + linked deliveries (with signed `delivery_proof_url` & messages) |
| `PATCH` | `/requests/{id}` | `SHELTER` (own), `ADMIN` | Adjust `quantity`, `urgency`, or `notes` mid-route (`409` if lowering below `fulfilled_quantity`) |
| `PATCH` | `/requests/{id}/status` | `ADMIN` | Approve or reject request |
| `POST` | `/requests/{id}/allocate` | `ADMIN` | Atomic tx: decrement hub inventory, update request, create delivery & task, sync donor status |

## Inventory (Multi Collection-Point Hubs)

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/inventory` | `ADMIN`, `SHELTER` | List stock batches (`?category=&hub=`) |
| `POST` | `/inventory` | `ADMIN` | Create or restock an inventory batch keyed by `(category, condition, warehouse_location)` |
| `PATCH` | `/inventory/{id}` | `ADMIN` | Adjust stock quantity conditionally |

## Volunteer Tasks & Deliveries

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/tasks` | `VOLUNTEER`, `ADMIN` | List tasks with signed proof URLs (`?status=&mine=true`) |
| `GET` | `/tasks/{id}` | `VOLUNTEER` (available/own), `ADMIN` | Task details + GPS proof URLs |
| `POST` | `/tasks` | `ADMIN` | Create pickup or delivery task (sparse `assigned_volunteer_id`) |
| `POST` | `/tasks/{id}/claim` | `VOLUNTEER` | Conditional claim (`409` if already claimed) |
| `POST` | `/tasks/{id}/upload-url` | `VOLUNTEER` (assigned), `ADMIN` | Generate 5-min regional S3 presigned PUT URL under `proofs/*` (`proof_type: pickup\|delivery`) |
| `PATCH` | `/tasks/{id}/status` | `VOLUNTEER` (own), `ADMIN` | Update progress; `Collected` and `Delivered` **require** `proof_image_key` + `geo_tag`; syncs delivery & donation |
| `GET` | `/deliveries` | `ADMIN`, `VOLUNTEER` (own), `SHELTER` (own) | List deliveries with signed `delivery_proof_url` & messages |
| `GET` | `/deliveries/{id}` | `ADMIN`, `VOLUNTEER` (own), `SHELTER` (own) | Delivery details |
| `PATCH` | `/deliveries/{id}/status` | `ADMIN`, `VOLUNTEER`, `SHELTER` (confirm/cancel) | Confirming updates ledger & syncs donation; `Cancelled` atomically returns stock & cancels volunteer task |
| `POST` | `/deliveries/{id}/thank-you` | `SHELTER` (own), `ADMIN` | Send a thank-you message to linked donor(s) |

## Admin & Analytics

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/admin/dashboard` | `ADMIN` | Real KPI counts + recent activity |
| `GET` | `/admin/analytics` | `ADMIN` | Aggregations for all 4 dashboard charts |
| `GET` | `/admin/users` | `ADMIN` | List users (`?role=`) |
| `PATCH` | `/admin/users/{id}` | `ADMIN` | Activate/disable user or update role |
| `GET` | `/admin/activity` | `ADMIN` | Paginated immutable audit logs (`?entity_type=&actor_id=`) |
