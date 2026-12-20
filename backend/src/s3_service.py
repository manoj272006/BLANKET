"""Amazon S3 presigned URL service for secure private donation image uploads."""

from __future__ import annotations

import re
import uuid
from typing import Dict

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from config import (
    ALLOWED_IMAGE_CONTENT_TYPES,
    AWS_REGION,
    CONTENT_TYPE_EXTENSIONS,
    MAX_UPLOAD_SIZE_BYTES,
    UPLOADS_BUCKET,
    USE_IN_MEMORY_DB,
)
from responses import ServiceUnavailableError, ValidationError

SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9_\-.]")


def _get_s3_client():
    # Use the regional S3 endpoint so presigned URLs don't trigger a 307 redirect
    # from global s3.amazonaws.com (which breaks browser CORS preflight for PUT).
    return boto3.client(
        "s3",
        region_name=AWS_REGION,
        endpoint_url=f"https://s3.{AWS_REGION}.amazonaws.com",
        config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
    )


def create_donation_upload_url(
    *,
    owner_id: str,
    filename: str,
    content_type: str,
    file_size: int,
) -> Dict[str, object]:
    if content_type not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise ValidationError(
            f"Unsupported image type. Allowed types: {', '.join(sorted(ALLOWED_IMAGE_CONTENT_TYPES))}."
        )
    if file_size <= 0 or file_size > MAX_UPLOAD_SIZE_BYTES:
        raise ValidationError(f"File size must be between 1 byte and {MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)} MB.")

    safe_owner = SAFE_FILENAME_RE.sub("", owner_id)[:40] or "donor"
    ext = CONTENT_TYPE_EXTENSIONS[content_type]
    object_key = f"donations/{safe_owner}/{uuid.uuid4().hex}{ext}"

    if USE_IN_MEMORY_DB or not UPLOADS_BUCKET:
        return {
            "upload_url": "",
            "object_key": object_key,
            "content_type": content_type,
            "max_size_bytes": MAX_UPLOAD_SIZE_BYTES,
            "expires_in": 300,
            "mode": "local_stub",
        }

    try:
        s3 = _get_s3_client()
        url = s3.generate_presigned_url(
            ClientMethod="put_object",
            Params={
                "Bucket": UPLOADS_BUCKET,
                "Key": object_key,
                "ContentType": content_type,
            },
            ExpiresIn=300,
        )
        return {
            "upload_url": url,
            "object_key": object_key,
            "content_type": content_type,
            "max_size_bytes": MAX_UPLOAD_SIZE_BYTES,
            "expires_in": 300,
            "mode": "s3",
        }
    except ClientError as exc:
        raise ServiceUnavailableError("Could not generate upload URL right now.") from exc


def create_proof_upload_url(
    *,
    task_id: str,
    proof_type: str,
    content_type: str,
    file_size: int,
) -> Dict[str, object]:
    if content_type not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise ValidationError(
            f"Unsupported image type. Allowed types: {', '.join(sorted(ALLOWED_IMAGE_CONTENT_TYPES))}."
        )
    if file_size <= 0 or file_size > MAX_UPLOAD_SIZE_BYTES:
        raise ValidationError(f"File size must be between 1 byte and {MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)} MB.")

    safe_task = SAFE_FILENAME_RE.sub("", task_id)[:40] or "task"
    safe_kind = "pickup" if proof_type == "pickup" else "delivery"
    ext = CONTENT_TYPE_EXTENSIONS[content_type]
    object_key = f"proofs/{safe_task}/{safe_kind}_{uuid.uuid4().hex}{ext}"

    if USE_IN_MEMORY_DB or not UPLOADS_BUCKET:
        return {
            "upload_url": "",
            "object_key": object_key,
            "content_type": content_type,
            "max_size_bytes": MAX_UPLOAD_SIZE_BYTES,
            "expires_in": 300,
            "mode": "local_stub",
        }

    try:
        s3 = _get_s3_client()
        url = s3.generate_presigned_url(
            ClientMethod="put_object",
            Params={
                "Bucket": UPLOADS_BUCKET,
                "Key": object_key,
                "ContentType": content_type,
            },
            ExpiresIn=300,
        )
        return {
            "upload_url": url,
            "object_key": object_key,
            "content_type": content_type,
            "max_size_bytes": MAX_UPLOAD_SIZE_BYTES,
            "expires_in": 300,
            "mode": "s3",
        }
    except ClientError as exc:
        raise ServiceUnavailableError("Could not generate proof upload URL right now.") from exc


def create_download_url(object_key: str) -> str:
    if USE_IN_MEMORY_DB or not UPLOADS_BUCKET or not object_key:
        return ""
    try:
        s3 = _get_s3_client()
        return s3.generate_presigned_url(
            ClientMethod="get_object",
            Params={"Bucket": UPLOADS_BUCKET, "Key": object_key},
            ExpiresIn=900,
        )
    except ClientError:
        return ""
