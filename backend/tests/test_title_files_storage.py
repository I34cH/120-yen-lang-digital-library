import os
from uuid import uuid4

import boto3
import pytest
from moto import mock_aws

from backend.app.modules.documents.storage import ObjectStorage


def exercise_storage(storage):
    key = str(uuid4())
    data = b"storage round trip"
    try:
        storage.put(key, data, "application/octet-stream")
        assert storage.get(key) == data
    finally:
        storage.delete(key)
    with pytest.raises(Exception):
        storage.get(key)


def test_boto3_s3_round_trip_emulated():
    # Tests the actual boto3 adapter; Moto emulates S3, not a real MinIO instance.
    with mock_aws():
        client = boto3.client("s3", region_name="us-east-1")
        client.create_bucket(Bucket="title-files-test")
        exercise_storage(ObjectStorage(client, "title-files-test"))


def test_real_storage_round_trip_if_configured():
    endpoint = os.getenv("TEST_STORAGE_ENDPOINT")
    if not endpoint:
        pytest.skip("Set TEST_STORAGE_ENDPOINT/ACCESS_KEY/SECRET_KEY/BUCKET for real MinIO")
    client = boto3.client("s3", endpoint_url=endpoint, region_name="us-east-1",
                          aws_access_key_id=os.environ["TEST_STORAGE_ACCESS_KEY"],
                          aws_secret_access_key=os.environ["TEST_STORAGE_SECRET_KEY"])
    exercise_storage(ObjectStorage(client, os.environ["TEST_STORAGE_BUCKET"]))
