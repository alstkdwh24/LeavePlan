# 스모크 테스트용 환경 준비. main.py는 import할 때 RSA 키 파일을 읽고 DB에 테이블을 만들므로(create_all)
# main을 import하기 전에 키를 임시로 만들고 환경변수를 채운다. DB·Redis는 CI의 service 컨테이너(또는 로컬 compose)를 쓴다.
import os
import tempfile

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa


def _write_test_keys() -> tuple[str, str]:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    key_dir = tempfile.mkdtemp(prefix="leaveplanner-test-keys-")
    private_path = os.path.join(key_dir, "private.pem")
    public_path = os.path.join(key_dir, "public.pem")
    with open(private_path, "wb") as f:
        f.write(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                  serialization.NoEncryption()))
    with open(public_path, "wb") as f:
        f.write(key.public_key().public_bytes(serialization.Encoding.PEM,
                                              serialization.PublicFormat.SubjectPublicKeyInfo))
    return private_path, public_path


# 키 경로는 테스트마다 새로 만든다. 나머지는 밖에서 준 값(CI env)이 있으면 그대로 쓴다
_private, _public = _write_test_keys()
os.environ["SECRET_PRIVATE_KEY_PATH"] = _private
os.environ["SECRET_PUBLIC_KEY_PATH"] = _public
os.environ.setdefault("JWT_ISSUER", "leaveplanner-test")
os.environ.setdefault("JWT_AUDIENCE", "leaveplanner-test")
os.environ.setdefault("SESSION_SECRET", "test-session-secret")
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    import main

    with TestClient(main.app) as c:
        yield c
