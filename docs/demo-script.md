# BlanketRun — 3-Minute Demo Script & Video Plan

**Team:** CODE TITANS · **Event:** AWS Winter Hacks 2026  
**Tagline:** *Every Blanket Counts. Every Delivery Matters.*

## Scene-by-Scene Plan (3:00 Total)

| Time | Scene | Screen & Action | Key Talking Point |
|---|---|---|---|
| **0:00–0:25** | Hook & Landing | Show Landing Page (`Warmth Should Reach Everyone.`) + live snapshot | Manual relief drives lose blankets to chat groups & spreadsheets. BlanketRun connects donors, volunteers, shelters, and coordinators on AWS. |
| **0:25–0:55** | Donor Flow | Sign in as Donor → Submit **25 Blankets (New)** → Track Timeline | Private S3 presigned photo uploads & end-to-end status tracking protect donor addresses via server-side RBAC. |
| **0:55–1:30** | Coordinator Approval & Inventory | Sign in as Admin → Approve donation → **Add to Stock** | One click moves verified donations atomically into DynamoDB inventory and writes an immutable audit log entry. |
| **1:30–2:00** | Shelter Request & Atomic Allocation | Show Shelter Request → Admin clicks **Allocate Stock** | DynamoDB `TransactWriteItems` deducts stock, updates request progress, schedules a Delivery, and opens a Volunteer Task simultaneously—impossible to over-allocate! |
| **2:00–2:30** | Volunteer Claim & Delivery | Sign in as Volunteer → **Claim Task** → `In Progress` → `Delivered` | Conditional writes prevent two volunteers from double-claiming the same run (HTTP `409 Conflict` if raced). |
| **2:30–2:50** | Shelter Confirmation & Analytics | Shelter clicks **Confirm Receipt** → Admin opens Analytics & Activity Logs | Confirming receipt closes the inventory loop (`allocated` → `delivered`), updating live Recharts dashboards & audit trail. |
| **2:50–3:00** | Architecture & Close | Show SAM template / Mermaid diagram | Fully serverless AWS architecture (Cognito, API GW, Lambda, DynamoDB, S3, Amplify, CloudWatch) built with free-tier efficiency. |
