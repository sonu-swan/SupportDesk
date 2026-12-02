"""Hybrid retrieval over a team's knowledge base: pgvector cosine + Postgres full-text, fused with RRF.

Every query is filtered by team_id, so one company can never retrieve another company's documents.
"""

import re
from dataclasses import dataclass, field

from sqlalchemy import bindparam, text
from sqlalchemy.orm import Session

from app.config import settings
from app.rag.embeddings import embed_query, tokenize
from app.safety.injection import neutralize
from app.safety.redaction import redact


@dataclass
class Hit:
    chunk_id: str
    document_id: str
    document_name: str
    page: int | None
    text: str
    cosine: float
    fused: float
    relevant: bool
    flags: list = field(default_factory=list)


def search(db: Session, team_id: str, query: str, k: int = 5) -> list[Hit]:
    n = max(20, k * 5)
    qvec = "[" + ",".join(f"{x:.6f}" for x in embed_query(query)) + "]"
    base = "FROM knowledge_chunks c JOIN knowledge_documents d ON d.id = c.document_id WHERE c.team_id = :t AND d.status = 'ready'"
    vec = db.execute(
        text(f"SELECT c.id {base} ORDER BY c.embedding <=> CAST(:q AS vector) LIMIT :n"),
        {"t": team_id, "q": qvec, "n": n},
    ).all()
    toks = sorted({t for t in tokenize(query) if re.fullmatch(r"[a-z0-9]{3,}", t)})[:24]
    kw = []
    if toks:
        kw = db.execute(
            text(
                f"SELECT c.id {base} AND to_tsvector('english', c.text) @@ to_tsquery('english', :tsq) "
                "ORDER BY ts_rank_cd(to_tsvector('english', c.text), to_tsquery('english', :tsq)) DESC LIMIT :n"
            ),
            {"t": team_id, "tsq": " | ".join(toks), "n": n},
        ).all()

    fused: dict[str, float] = {}
    for ranking in (vec, kw):
        for rank, row in enumerate(ranking):
            fused[row[0]] = fused.get(row[0], 0.0) + 1.0 / (60 + rank + 1)
    if not fused:
        return []
    ids = sorted(fused, key=lambda i: -fused[i])[: max(k * 3, 10)]
    rows = db.execute(
        text(
            "SELECT c.id, c.document_id, d.name, c.page, c.text, 1 - (c.embedding <=> CAST(:q AS vector)) AS cos "
            "FROM knowledge_chunks c JOIN knowledge_documents d ON d.id = c.document_id "
            "WHERE c.team_id = :t AND c.id IN :ids"
        ).bindparams(bindparam("ids", expanding=True)),
        {"t": team_id, "q": qvec, "ids": ids},
    ).all()
    hits = []
    q_terms = {t for t in tokenize(query) if len(t) >= 4}
    for cid, did, dname, page, body, cos in rows:
        clean, flags = neutralize(body)
        clean, _ = redact(clean)
        cos = float(cos)
        # Relevant if clearly similar, OR moderately similar AND sharing several real keywords with the question.
        shared = len(q_terms & set(tokenize(body)))
        relevant = cos >= settings.retrieval_min_score or (
            cos >= settings.retrieval_min_score * 0.55 and shared >= 3
        )
        hits.append(
            Hit(cid, did, dname, page, clean, round(cos, 4), round(fused[cid], 5), relevant, flags)
        )
    hits.sort(key=lambda h: -h.fused)
    return hits[:k]
