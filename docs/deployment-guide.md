# BlanketRun — AWS Deployment Guide

## Prerequisites

1. An AWS account with IAM permissions for CloudFormation, Lambda, API Gateway, DynamoDB, Cognito, S3, IAM, CloudWatch, and Amplify.
2. Install **AWS CLI v2** and **AWS SAM CLI**:
   - AWS CLI v2: https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html
   - AWS SAM CLI: https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html
3. Authenticate locally (never commit credentials):
   ```powershell
   aws configure
   aws sts get-caller-identity
   ```

## Step 1 — Deploy Backend Infrastructure with AWS SAM

```powershell
Copy-Item samconfig.toml.example samconfig.toml
sam build
sam deploy --guided
```

Suggested parameters:
- `Stack Name`: `blanketrun-dev`
- `AWS Region`: `ap-south-1` (or your preferred free-tier region)
- `Environment`: `dev`
- `AllowedOrigin`: `http://localhost:5173` (update to your Amplify URL after Step 2)
- `EnablePITR`: `false` (keeps DynamoDB dev cost at zero idle)

Record the CloudFormation **Outputs**:
- `ApiUrl`
- `UserPoolId`
- `UserPoolClientId`
- `UploadsBucketName`

## Step 2 — Deploy Frontend with AWS Amplify

1. Push the repository to GitHub (`https://github.com/manoj272006/BLANKET`).
2. In **AWS Amplify Console** → **Create new app** → Connect GitHub repository & branch `main`.
3. Amplify automatically detects `amplify.yml` (`appRoot: frontend`).
4. Add Environment Variable in Amplify:
   - `VITE_API_BASE_URL` = `<ApiUrl output from Step 1>`
5. Deploy and copy the resulting Amplify URL (e.g., `https://main.xxxxxx.amplifyapp.com`).
6. Update `AllowedOrigin` on your SAM stack so API Gateway and S3 CORS strictly allow your Amplify URL:
   ```powershell
   sam deploy --parameter-overrides "Environment=dev AllowedOrigin=https://main.xxxxxx.amplifyapp.com"
   ```

## Step 3 — Promote First Coordinator (ADMIN) User

Public signup intentionally blocks the `ADMIN` role. To create your first coordinator:
1. Register an account normally via the BlanketRun UI (e.g., `admin@yourdomain.com`).
2. Add the user to the Cognito `ADMIN` group:
   ```powershell
   aws cognito-idp admin-add-user-to-group `
     --user-pool-id <UserPoolId> `
     --username admin@yourdomain.com `
     --group-name ADMIN
   ```
3. Update their role in DynamoDB `blanketrun-users-dev` to `"ADMIN"`.
4. Sign out and sign back in — you will be routed to `/admin`.

## Step 4 — Verify Deployment

- Open `https://<ApiUrl>/health` → expects `"status": "healthy", "mode": "aws"`.
- Run through the full workflow: Donor submits → Admin approves & moves to inventory → Shelter requests → Admin allocates → Volunteer claims & delivers → Shelter confirms receipt.
- Check CloudWatch Log Group `/aws/lambda/blanketrun-api-dev` to confirm structured JSON logs without secrets or passwords.

## Live Deployment Status (`ap-south-1`)

The production dev stack is already deployed and verified:
- **Frontend (AWS Amplify, App ID `d3ckeip4v3hmf6`):** https://main.d3ckeip4v3hmf6.amplifyapp.com
- **Backend API (`blanketrun-dev`):** `https://noemqbz088.execute-api.ap-south-1.amazonaws.com/dev`
- **Cognito User Pool:** `ap-south-1_W5GwVkj1i` (`UserPoolClientId`: `7df539sqkjv74ltg7iq4lcda71`)
- **Uploads S3 Bucket:** `blanketrun-uploads-dev-976725466084` *(private, regional endpoint, `donations/*` & `proofs/*`)*

### Important Notes Learned During Deployment
- **Lambda dependencies:** Runtime dependencies live in `backend/src/requirements.txt` (inside `CodeUri`). If building on Windows without Docker Desktop, install Linux `manylinux_2_28_x86_64` Python 3.12 wheels into `.aws-sam/build/BlanketRunApiFunction/`.
- **API Gateway CORS redeployment:** After changing `AllowedOrigin` on an existing stack, run `aws apigateway create-deployment --rest-api-id <api-id> --stage-name dev` so `OPTIONS` preflight responses pick up the new origin immediately.
- **Amplify SPA routing & headers:** Use a `200` regex rewrite rule for client routes (`/login`, `/admin/...`) and set `Permissions-Policy: camera=(self), microphone=(), geolocation=(self)` so the in-app camera and GPS watermark features work.
- **S3 presigned URLs:** Always use the regional S3 endpoint (`https://s3.ap-south-1.amazonaws.com`) with SigV4 virtual addressing to avoid `307 Temporary Redirect` CORS failures.

---

## Step 5 — Cost Guardrails & Cleanup

- Enable an AWS Budgets alert (e.g., `$5` threshold) before the hackathon.
- When finished with the demo stack, remove resources cleanly:
  ```powershell
  # Empty S3 bucket first if any images were uploaded
  aws s3 rm s3://<UploadsBucketName> --recursive
  sam delete --stack-name blanketrun-dev
  ```
