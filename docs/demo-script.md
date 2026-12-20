# BlanketRun — 2:50 Demo Video Recording Guide (Easy Multi-Clip Plan)

**Team:** CODE TITANS · **Event:** AWS Winter Hacks 2026  
**Live App:** https://main.d3ckeip4v3hmf6.amplifyapp.com  
**Rule 04 Reminder:** Video MUST be **under 3:00** (aim for **2:45–2:52**), uploaded to YouTube as **Public** or **Unlisted**, verified in an **incognito/signed-out browser**, and **MUST show AWS Console live on screen**.

---

## Before You Hit Record (5-Minute Prep)

1. **Stay signed in across 4 separate Chrome profiles/windows** so you NEVER waste time logging in/out:
   - **Window 1:** Donor (`Create Donation` ready)
   - **Window 2:** Admin (`Donations`, `Inventory`, `Shelter Requests`, `Deliveries`, `Analytics` pinned as tabs)
   - **Window 3:** Volunteer (`Available Tasks` open)
   - **Window 4:** Shelter (`My Requests` / `Request Details` open)
   - **Window 5 (AWS Console tabs, `ap-south-1`):**
     1. AWS Amplify (`blanketrun-frontend` / `d3ckeip4v3hmf6`)
     2. DynamoDB → Tables (`blanketrun-*`)
     3. CloudWatch → Log groups → `/aws/lambda/blanketrun-api-dev`
     4. S3 → `blanketrun-uploads-dev-976725466084` (`donations/` & `proofs/`)
     5. Cognito → User Pools (`ap-south-1_W5GwVkj1i`)
2. **Safety check:** Never show IAM access keys, passwords, or `.env` files on screen.
3. **Easiest recording method:** Record with **OBS Studio (Display Capture)** so switching Chrome windows works seamlessly — or record **each window as a separate short clip** and stitch them together in **Microsoft Clipchamp** (built into Windows 11). *(Note: Windows `Win + G` Xbox Game Bar only records a single window and stops/omits footage when switching windows.)*

---

## Exact Shot List (Target: 2:48 Total)

### Clip 1 — Problem, Live Site & Donor Camera-GPS Proof (`0:00 – 0:42`)
- **0:00–0:12** — **Landing Page** (`https://main.d3ckeip4v3hmf6.amplifyapp.com`)
  - *Say:* "Hi, we're Team Code Titans with BlanketRun — a serverless winter aid coordinator on AWS that replaces messy spreadsheets with verified, concurrency-safe blanket deliveries."
- **0:12–0:42** — **Window 1 (Donor → Create Donation)**
  - *Click:* Open live camera → show **GPS Locked** badge → click **Capture Photo** (point out watermarked timestamp + GPS coords) → click **Submit Donation**.
  - *Say:* "In the UI, gallery uploads are disabled — donors capture via the live camera with mandatory GPS coordinates stamped onto the image. The API enforces that every submission includes a photo and GPS coordinates before storing privately in S3."

### Clip 2 — Coordinator Review, Multi-Hub Stock & Atomic Allocation (`0:42 – 1:25`)
- **0:42–1:00** — **Window 2 (Admin → Donations → Review)**
  - *Click:* Open **Review** → show uploaded photo + **GPS-Verified · Map** badge → click **Approve Donation** → choose **Collection Hub** (`Anna Nagar Drop Point`) → click **Add to Stock**.
  - *Say:* "Coordinators verify the GPS-tagged photo right in the review modal, approve it, and ingest it atomically into a specific collection hub."
- **1:00–1:25** — **Admin → Shelter Requests → Allocate Stock**
  - *Click:* Show `Critical`/`High` urgency sorting → click **Allocate Stock** → pick the hub batch → confirm.
  - *Say:* "Requests sort by urgency. Allocating runs a DynamoDB transaction that deducts hub stock, updates request progress, schedules a delivery, and creates a volunteer task simultaneously — impossible to over-allocate."

### Clip 3 — Volunteer Claim Race (`409`), Mid-Route Cancel & Delivery Proof (`1:25 – 2:10`)
- **1:25–1:40** — **Window 3 (Volunteer → Available Tasks)**
  - *Click:* Claim the task (optional: show a quick second volunteer tab receiving `409 Conflict` / "Task no longer available"!).
  - *Say:* "DynamoDB conditional writes ensure two volunteers can never claim the same pickup or delivery — a racing claim gets a clean 409 Conflict."
- **1:40–1:53** — **Mid-Route Return (Admin/Shelter → Cancel & Return Stock)** *(quick show!)*
  - *Click:* Briefly show the **Cancel** button on an in-flight delivery (or **Adjust Need** on Shelter Request Details).
  - *Say:* "If a shelter's needs change mid-route, cancelling atomically returns stock to the originating hub, cancels the volunteer task, and reverts the request and donation statuses."
- **1:53–2:10** — **Volunteer → Task Details → Mark as Delivered**
  - *Click:* Capture live **Delivery Proof** photo (GPS stamped) → click **Mark as Delivered**.
  - *Say:* "Volunteers can't mark a pickup Collected or a delivery Delivered without a fresh GPS-tagged camera photo."

### Clip 4 — Gratitude Loop, Impact Certificate & Live AWS Proof (`2:10 – 2:48`)
- **2:10–2:25** — **Window 4 (Shelter → Request Details)** → click **Confirm Received** → type *"Thank you for the warm blankets!"* → **Send Thanks**.
  - *Say:* "Shelters inspect the delivery proof, confirm receipt, and send a thank-you note directly to the donor."
- **2:25–2:37** — **Window 1 (Donor → Notification Bell → Donation Details → Impact Certificate)**
  - *Click:* Show unread bell badge → open **Impact & Verified Proof** (shelter name/city + GPS Map links) → click **Impact Certificate**.
  - *Say:* "Donors get notified, see verified proof photos and GPS pins, and can download a PNG or PDF Impact Certificate."
- **2:37–2:48** — **Window 5 (AWS Console rapid montage — ~2s per tab)**
  - Quickly flip through: **Amplify** → **DynamoDB tables** → **S3 (`donations/` & `proofs/`)** → **CloudWatch JSON logs (`/aws/lambda/blanketrun-api-dev`)** → **Cognito User Pool**.
  - *Say:* "Everything runs live on AWS `ap-south-1`: Amplify, API Gateway, Lambda, DynamoDB, Cognito, private S3, and CloudWatch — deployed via AWS SAM with free-tier efficiency. Thanks for watching!"
