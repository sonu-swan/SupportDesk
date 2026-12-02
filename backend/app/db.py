import logging

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import settings

log = logging.getLogger("supportdesk.db")


class Base(DeclarativeBase):
    pass


engine = create_engine(settings.sqlalchemy_url, pool_pre_ping=True, pool_size=10, max_overflow=20)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    for ddl in (
        "CREATE INDEX IF NOT EXISTS ix_chunks_fts ON knowledge_chunks USING GIN (to_tsvector('english', text))",
        "CREATE INDEX IF NOT EXISTS ix_chunks_embedding ON knowledge_chunks USING hnsw (embedding vector_cosine_ops)",
    ):
        try:
            with engine.begin() as conn:
                conn.execute(text(ddl))
        except Exception as exc:
            log.warning("index creation skipped: %s", exc)
