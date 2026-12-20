# BlanketRun — System Architecture & Data Model

## High-Level AWS Serverless Architecture

```mermaid
flowchart LR
    U["Users (Donor / Volunteer / Shelter / Admin)"] --> AMP["AWS Amplify Hosting\nReact + Vite + Tailwind"]
    AMP -->|"HTTPS REST + Bearer JWT"| APIGW["Amazon API Gateway\nREST API + Cognito Authorizer + Throttling"]
    AMP -.->|"Presigned PUT (JPEG/PNG/WebP <= 5MB)"| S3["Amazon S3\nPrivate Uploads Bucket (SSE-S3, Block Public)"]
    APIGW --> L["AWS Lambda (Python 3.12)\nBlanketRunApiFunction"]
    L <--> COG["Amazon Cognito\nUser Pool + Role Groups"]
    L <--> DDB["Amazon DynamoDB\n8 On-Demand Tables + GSIs"]
    L --> S3
    L --> CW["Amazon CloudWatch\nJSON Logs (14d) + Error Alarm"]
```

## Core AWS Services

| Service | Purpose | Cost / Security Controls |
| --- | --- | --- |
| **Amazon Cognito** | Authentication, password policy, JWT issuance, RBAC groups (`DONOR`, `VOLUNTEER`, `SHELTER`, `ADMIN`). | Public registration cannot join `ADMIN`; token revocation enabled. |
| **Amazon API Gateway** | REST API routing, CORS enforcement, throttling, Cognito Authorizer. | `50 req/s` steady / `100` burst throttle; explicit `AllowedOrigin`. |
| **AWS Lambda** | Modular Python 3.12 business logic & server-side RBAC. | Least-privilege IAM scoped only to 8 tables, `donations/*` S3 prefix, and User Pool ARN. |
| **Amazon DynamoDB** | 8 purpose-built tables with GSIs, conditional writes, and transactions. | `PAY_PER_REQUEST` (zero idle cost); SSE enabled; PITR configurable. |
| **Amazon S3** | Private donation image storage. | `BlockPublicAccess` all enabled; TLS-only bucket policy; 5-minute presigned URLs. |
| **AWS Amplify** | React SPA hosting with security headers (`amplify.yml`). | HSTS, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy. |
| **Amazon CloudWatch** | Structured JSON logs & error alarms. | Automatic PII/secret redaction; 14-day log retention to avoid storage drift. |

## DynamoDB Data Model (8 Tables)

All records include a unique ID, `owner_id`, `status`, and UTC ISO-8601 `created_at` / `updated_at` timestamps.

| Table | Partition Key | Global Secondary Indexes (GSIs) | Key Concurrency Rules |
| --- | --- | --- | --- |
| `Users` | `user_id` | `EmailIndex (email)`, `RoleIndex (role, created_at)` | `attribute_not_exists(user_id)` on insert |
| `Donations` | `donation_id` | `DonorIndex (donor_id, created_at)`, `StatusIndex (status, created_at)` | Conditional `#status = :expected` transitions |
| `Shelters` | `shelter_id` | `OwnerIndex (owner_id, created_at)` | Ownership check on read/update |
| `SupplyRequests` | `request_id` | `ShelterIndex (shelter_id, created_at)`, `StatusIndex (status, created_at)` | Conditional status transition inside allocation tx |
| `Inventory` | `inventory_id` | `CategoryIndex (category, updated_at)` | `#available_quantity >= :qty` + atomic `version` increment |
| `VolunteerTasks` | `task_id` | `StatusIndex (status, created_at)`, `VolunteerIndex (assigned_volunteer_id, created_at)` | Conditional claim: `#status = 'Available' AND empty(assigned_volunteer_id)` |
| `Deliveries` | `delivery_id` | `StatusIndex`, `ShelterIndex`, `VolunteerIndex` | Conditional status transitions; shelter receipt updates inventory |
| `ActivityLogs` | `log_id` | `TimelineIndex (log_partition, created_at)`, `EntityIndex`, `ActorIndex` | Append-only audit entries |

## Atomic Multi-Table Transactions (`TransactWriteItems`)

1. **Donation → Inventory (`add_donation_to_inventory_atomic`)**:
   - Verifies donation is in expected status and moves it to `In Inventory`.
   - Creates or increments the matching `(category, condition)` Inventory batch.
   - Appends an immutable `ActivityLogs` record.
2. **Shelter Request Allocation (`allocate_inventory_atomic`)**:
   - Conditionally decrements `available_quantity` and increments `allocated_quantity` in `Inventory`.
   - Updates `SupplyRequests.fulfilled_quantity` and status (`Partially Fulfilled` or `Fulfilled`).
   - Creates a linked `Deliveries` record (`Scheduled`).
   - Creates a linked `VolunteerTasks` record (`Available`).
   - Appends an immutable `ActivityLogs` record.

## Security Model Highlights

- **Defense in Depth**: Authorization is enforced at both API Gateway (`CognitoAuthorizer`) and Lambda (`require_auth` + `require_role` + record ownership checks).
- **Zero Client Trust**: Request payloads never control `role`, `owner_id`, or `donor_id`.
- **No Exposed Secrets**: Zero AWS keys in frontend `.env` or source code.
- **IDOR Prevention**: Donors only read their own donations; shelters only read their own requests/deliveries; volunteers only modify tasks they claimed.
