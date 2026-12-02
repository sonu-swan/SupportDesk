import os

os.environ.update(
    DATABASE_URL="postgresql://postgres:devpass@localhost:5432/supportdesk_test",
    AI_SYNC="true",
    LLM_PROVIDER="mock",
    EMBEDDING_PROVIDER="local",
    JWT_SECRET_KEY="test-secret",
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.db import engine  # noqa: E402
from app.main import app  # noqa: E402
from app.routers import auth  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def clean(client):
    with engine.begin() as conn:
        conn.execute(
            text(
                "TRUNCATE activity, notifications, knowledge_chunks, knowledge_documents, messages, "
                "tickets, users, teams RESTART IDENTITY CASCADE"
            )
        )
    auth._attempts.clear()
    yield
