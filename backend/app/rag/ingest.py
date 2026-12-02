import logging

from app.db import SessionLocal
from app.models import KnowledgeChunk, KnowledgeDocument
from app.rag.embeddings import embed_texts
from app.rag.extract import chunk_pages, extract_pages

log = logging.getLogger("supportdesk.ingest")
MAX_CHUNKS = 2000


def process_document(doc_id: str, data: bytes) -> None:
    """Extract -> chunk -> embed -> store. Runs in the background; failures are recorded on the document."""
    with SessionLocal() as db:
        doc = db.get(KnowledgeDocument, doc_id)
        if doc is None:
            return
        try:
            pages = extract_pages(doc.filename, data)
            chunks = chunk_pages(pages)
            if len(chunks) > MAX_CHUNKS:
                raise ValueError(f"Document is too large ({len(chunks)} chunks, max {MAX_CHUNKS})")
            vectors = embed_texts([c["text"] for c in chunks])
            db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == doc.id).delete()
            for i, (c, v) in enumerate(zip(chunks, vectors)):
                db.add(
                    KnowledgeChunk(
                        team_id=doc.team_id,
                        document_id=doc.id,
                        idx=i,
                        page=c["page"],
                        text=c["text"],
                        embedding=v,
                    )
                )
            doc.status, doc.error = "ready", None
            doc.chunk_count = len(chunks)
            doc.page_count = len({p for p, _ in pages if p}) or 1
        except Exception as exc:  # noqa: BLE001 - surfaced to the user, not swallowed
            log.warning("document %s failed: %s", doc_id, exc)
            db.rollback()
            doc = db.get(KnowledgeDocument, doc_id)
            doc.status, doc.error = "failed", str(exc)[:500]
        db.commit()
