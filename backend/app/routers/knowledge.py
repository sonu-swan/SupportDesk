from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.activity import log
from app.config import settings
from app.db import get_db
from app.deps import Principal, require_roles
from app.models import KnowledgeChunk, KnowledgeDocument, User
from app.rag.extract import SUPPORTED
from app.rag.ingest import process_document
from app.rag.retrieval import search

router = APIRouter(prefix="/knowledge", tags=["knowledge"])


def _doc(d: KnowledgeDocument, users: dict) -> dict:
    return {
        "id": d.id,
        "name": d.name,
        "filename": d.filename,
        "type": d.filename.rsplit(".", 1)[-1].upper(),
        "size_bytes": d.size_bytes,
        "status": d.status,
        "error": d.error,
        "chunk_count": d.chunk_count,
        "page_count": d.page_count,
        "times_cited": d.times_cited,
        "created_at": d.created_at,
        "uploaded_by": users.get(d.uploaded_by),
    }


@router.get("/documents")
def list_documents(
    q: str | None = None,
    p: Principal = Depends(require_roles("admin", "agent")),
    db: Session = Depends(get_db),
):
    qry = db.query(KnowledgeDocument).filter(KnowledgeDocument.team_id == p.team_id)
    if q:
        qry = qry.filter(KnowledgeDocument.name.ilike(f"%{q}%"))
    docs = qry.order_by(KnowledgeDocument.created_at.desc()).all()
    users = {u.id: u.name for u in db.query(User).filter(User.team_id == p.team_id).all()}
    return {"items": [_doc(d, users) for d in docs]}


@router.get("/stats")
def stats(p: Principal = Depends(require_roles("admin", "agent")), db: Session = Depends(get_db)):
    docs = db.query(KnowledgeDocument).filter(KnowledgeDocument.team_id == p.team_id).all()
    by = {s: sum(1 for d in docs if d.status == s) for s in ("ready", "processing", "failed")}
    top = sorted(docs, key=lambda d: -d.times_cited)[:5]
    return {
        "documents": len(docs),
        "chunks": sum(d.chunk_count for d in docs),
        "size_bytes": sum(d.size_bytes for d in docs),
        **by,
        "citations": sum(d.times_cited for d in docs),
        "top_cited": [
            {"id": d.id, "name": d.name, "times_cited": d.times_cited} for d in top if d.times_cited
        ],
    }


@router.post("/documents", status_code=201)
async def upload(
    files: list[UploadFile],
    bg: BackgroundTasks,
    p: Principal = Depends(require_roles("admin", "agent")),
    db: Session = Depends(get_db),
):
    if not files or len(files) > 10:
        raise HTTPException(422, "Upload between 1 and 10 files")
    limit = settings.max_upload_mb * 1024 * 1024
    created = []
    for f in files:
        name = f.filename or "document"
        if not name.lower().endswith(SUPPORTED):
            raise HTTPException(415, f"{name}: unsupported type. Use PDF, DOCX, TXT or MD.")
        data = await f.read()
        if len(data) > limit:
            raise HTTPException(413, f"{name}: larger than {settings.max_upload_mb} MB")
        if not data:
            raise HTTPException(422, f"{name}: file is empty")
        d = KnowledgeDocument(
            team_id=p.team_id,
            name=name.rsplit(".", 1)[0][:120],
            filename=name[:200],
            size_bytes=len(data),
            uploaded_by=p.id,
        )
        db.add(d)
        db.flush()
        log(db, p.team_id, p.id, "document_uploaded", data={"document": d.name})
        created.append((d, data))
    db.commit()
    for d, data in created:
        (
            process_document(d.id, data)
            if settings.ai_sync
            else bg.add_task(process_document, d.id, data)
        )
    for d, _ in created:
        db.refresh(d)
    return {"items": [_doc(d, {p.id: p.name}) for d, _ in created]}


@router.delete("/documents/{doc_id}", status_code=204)
def delete_document(
    doc_id: str, p: Principal = Depends(require_roles("admin")), db: Session = Depends(get_db)
):
    d = db.get(KnowledgeDocument, doc_id)
    if d is None or d.team_id != p.team_id:
        raise HTTPException(404, "Document not found")
    db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == d.id).delete()
    log(db, p.team_id, p.id, "document_deleted", data={"document": d.name})
    db.delete(d)
    db.commit()


class SearchIn(BaseModel):
    query: str = Field(min_length=2, max_length=500)
    k: int = Field(default=5, ge=1, le=10)


@router.post("/search")
def test_search(
    body: SearchIn,
    p: Principal = Depends(require_roles("admin", "agent")),
    db: Session = Depends(get_db),
):
    hits = search(db, p.team_id, body.query, k=body.k)
    return {
        "hits": [
            {
                "chunk_id": h.chunk_id,
                "document_id": h.document_id,
                "document": h.document_name,
                "page": h.page,
                "text": h.text,
                "cosine": h.cosine,
                "relevant": h.relevant,
                "flags": h.flags,
            }
            for h in hits
        ]
    }
