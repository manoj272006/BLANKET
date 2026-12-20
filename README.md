# BlanketRun — Winter Aid Coordinator

**Every Blanket Counts. Every Delivery Matters.**

*AWS Winter Hacks 2026 · Team CODE TITANS*

BlanketRun is a cloud-native, serverless winter relief coordination platform that connects **donors**, **volunteers**, **partner shelters**, and **coordinators (admins)** in one secure, transparent workflow. It replaces manual spreadsheets and fragmented messaging apps with **camera-only GPS-watermarked proof of custody**, concurrency-safe multi-hub inventory allocation, mid-route atomic stock returns, conflict-free volunteer task claiming, shelter-to-donor thank-you chat notifications, and downloadable donor Impact Certificates.

---

## Live AWS Deployment (`ap-south-1`)

| Component | Live Resource |
| --- | --- |
| **Frontend (AWS Amplify Hosting)** | https://main.d3ckeip4v3hmf6.amplifyapp.com |
| **REST API (API Gateway + Lambda)** | `https://noemqbz088.execute-api.ap-south-1.amazonaws.com/dev` |
| **Health Check** | `https://noemqbz088.execute-api.ap-south-1.amazonaws.com/dev/health` |
| **Cognito User Pool** | `ap-south-1_W5GwVkj1i` |
| **Private S3 Uploads Bucket** | `blanketrun-uploads-dev-976725466084` |
| **CloudFormation Stack** | `blanketrun-dev` |

> **Security headers live on Amplify:** `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(self), microphone=(), geolocation=(self)`.

---

## Key Capabilities

- **4 Role-Based Workspaces**: Donor, Volunteer, Shelter Partner, and Coordinator (Admin) with strict server-side RBAC.
- **Complete End-to-End Relief Flow**: Donation Submission (live camera + GPS) → Review & Photo Verification → Atomic Multi-Hub Inventory Ingestion → Urgency-Sorted Shelter Request → Atomic Inventory Allocation → Conflict-Free Task Claiming → Live GPS-Verified Pickup & Delivery Proof → Shelter Receipt Confirmation → Shelter-to-Donor Thank-You Chat → Downloadable **Impact Certificate** (PNG / Print PDF).
- **Camera-Only, GPS-Watermarked Chain of Custody**:
  - Live `getUserMedia` viewfinder (no gallery/file upload inputs anywhere) with rear/front camera toggle.
  - Compulsory high-accuracy GPS lock (`navigator.geolocation`) stamped permanently onto the captured JPEG canvas (`lat`, `lng`, `±accuracy`, timestamp, context tag) and stored as DynamoDB-safe `Decimal` attributes.
  - Strictly enforced **server-side** (`400 VALIDATION_ERROR` if photo or `geo_tag` is missing) with short-lived presigned URLs against the regional S3 endpoint (`s3.ap-south-1.amazonaws.com`).
  - Clickable **GPS-Verified · Map** badges visible across Donor, Volunteer, Shelter, and Admin views.
- **Concurrency & Mid-Route Safety**:
  - DynamoDB conditional writes prevent two volunteers from claiming the same task (`409 Conflict`).
  - DynamoDB `transact_write_items` prevents over-allocating inventory to concurrent shelter requests.
  - **Mid-route cancellations & request adjustments**: Cancelling an in-flight delivery (`Scheduled`/`Assigned`/`In Transit`) atomically returns stock to the originating hub, decrements `fulfilled_quantity`, cancels the volunteer task, reverts linked donation status, and writes an immutable audit log.
- **Multi Collection-Point Hubs**: Track separate inventory batches across `Central Winter Hub`, `Anna Nagar Drop Point`, `Adyar Hub`, and `Egmore Relief Point` (with hub filtering and automatic origin assignment on allocation).
- **Trust & Gratitude Loop**:
  - Automatic FIFO donation status sync (`In Inventory` → `Allocated` → `Delivered`) showing the receiving shelter name and city (without leaking private phone numbers).
  - Two-way **thank-you chat notifications** between partner shelters and donors with an unread bell badge in the top bar.
  - One-click downloadable **Impact Certificate** (high-res PNG & printable PDF) once a donation reaches `Delivered`.
- **Security & Performance**:
  - Amazon Cognito JWT verification, server-side role resolution (public signup strictly forbids `ADMIN`), IDOR ownership enforcement, private S3 bucket (`donations/*` & `proofs/*`), structured CloudWatch JSON logs with redaction, and immutable `ActivityLogs`.
  - Lazy-loaded React routes (Recharts isolated to `/admin/analytics`), keeping the initial JS bundle at **`~287 kB`** (`93 kB` gzip).
- **Serverless & Free-Tier Friendly**: On-demand DynamoDB (`PAY_PER_REQUEST`), Python 3.12 Lambda, API Gateway REST API with throttling, private S3 bucket, Amplify Hosting, and CloudWatch log retention limits.

---

## Repository Structure

```text
BLANKET/
├── template.yaml              # AWS SAM IaC (Cognito, 8 DynamoDB tables, S3, API GW, Lambda, IAM, CloudWatch)
├── amplify.yml                # AWS Amplify Hosting build config + security/camera/geo headers
├── samconfig.toml.example     # Example SAM deployment configuration
├── docs/
│   ├── architecture.md        # System & DynamoDB architecture + Mermaid diagram
│   ├── api-reference.md       # Complete REST API contract
│   ├── deployment-guide.md    # Step-by-step AWS SAM & Amplify deployment guide
│   └── demo-script.md         # 3-minute hackathon demo video script & plan
├── backend/
│   ├── requirements.txt       # Points to src/requirements.txt (single source of truth)
│   ├── requirements-dev.txt   # Local test/dev dependencies
│   ├── src/
│   │   ├── requirements.txt   # Runtime deps inside SAM CodeUri (PyJWT[crypto])
│   │   ├── app.py             # Unified Lambda router
│   │   ├── auth.py            # Cognito JWT verifier + server-side RBAC
│   │   ├── config.py          # Domain enums & workflow transition matrices
│   │   ├── db.py              # DynamoStore (AWS boto3, sparse GSI helper) + MemoryDynamoStore
│   │   ├── local_server.py    # Offline local HTTP dev server with DEV FIXTURES
│   │   ├── s3_service.py      # Regional S3 presigned URLs (donations/* & proofs/*)
│   │   ├── sync.py            # FIFO donation status, shelter destination & proof sync
│   │   ├── validation.py      # Strict payload & GPS geo-tag validation (Decimal)
│   │   ├── responses.py       # Standard JSON envelopes, CORS & pagination
│   │   ├── logger.py          # Structured JSON CloudWatch logger with redaction
│   │   ├── audit.py           # Immutable ActivityLogs helper
│   │   └── handlers/          # Modular REST endpoint handlers
│   └── tests/                 # Automated pytest suite (13 tests: RBAC, E2E, concurrency, mid-route, GPS, chat)
└── frontend/
    ├── public/                # Generated BlanketRun favicons, apple-touch-icon, icon-512
    ├── package.json
    ├── .env.example
    └── src/
        ├── api/               # Axios client + endpoint service helpers
        ├── components/        # CameraGeoCapture, GeoBadge, ImpactCertificateModal, NotificationBell, etc.
        ├── context/           # AuthContext & ToastContext
        ├── pages/             # Lazy-loaded Public, Donor, Volunteer, Shelter, and Admin pages
        └── App.jsx            # React Router + Suspense + role-protected routes
```

---

## Quick Start (Local Development — Offline Mode)

### 1. Start the Backend API (Terminal 1)

```powershell
python -m pip install -r backend/requirements-dev.txt
python backend/src/local_server.py
```

Listens on `http://127.0.0.1:8000` using `MemoryDynamoStore` with dev seed fixtures (password: `WinterAid@2026`):
- `admin@blanketrun.dev` · `donor@blanketrun.dev` · `volunteer@blanketrun.dev` · `shelter@blanketrun.dev`

### 2. Start the Frontend (Terminal 2)

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open `http://localhost:5173`. *(To point local frontend at live AWS, set `VITE_API_BASE_URL=https://noemqbz088.execute-api.ap-south-1.amazonaws.com/dev` in `frontend/.env`.)*

---

## Automated Testing & Build Verification

```powershell
python -m pytest backend/tests -v
```
**13/13 tests pass**, covering:
- Public health & live stats endpoints
- Registration, login, `/auth/me`, password hashing, and blocking public `ADMIN` signup / role escalation
- Unauthorized (`401`) and forbidden (`403`) access enforcement + IDOR checks
- Compulsory photo & GPS geo-tag server-side enforcement (`400`) and ownership checks on proof upload URLs
- Complete end-to-end relief workflow (`Donation → Approved → In Inventory → Request → Atomic Allocation → Volunteer Claim → GPS Proof → Shelter Confirmation → Thank-You Chat & Reply`)
- Concurrent volunteer task claiming (`409 Conflict`) and concurrent inventory allocation
- **Mid-route delivery cancellation & atomic stock return** + request quantity adjustment guards
- Multi collection-point hub inventory separation

```powershell
npm.cmd --prefix frontend run build
```

---

## Team — CODE TITANS

| Member | Focus Area |
| --- | --- |
| **Manoj** | Technical architecture, backend development, AWS integration, security & deployment |
| **Dilli Durai** | Frontend architecture, main dashboard & UI components |
| **Gayathri Sri** | Donor module, shelter module & frontend integration |
| **Deekshidha KR** | Volunteer module, testing, documentation & demo preparation |

---

## Documentation

- [Architecture & Data Model](docs/architecture.md)
- [REST API Reference](docs/api-reference.md)
- [AWS Deployment Guide](docs/deployment-guide.md)
- [3-Minute Demo Script & Video Plan](docs/demo-script.md)
