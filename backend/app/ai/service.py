"""AI orchestration: classify tickets and draft cited replies. Never sends anything to a customer."""

import logging
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.activity import log as activity
from app.activity import notify
from app.ai.provider import get_provider
from app.db import SessionLocal
from app.models import (
    PRIORITIES,
    SENTIMENTS,
    KnowledgeDocument,
    Message,
    Team,
    Ticket,
    User,
    default_settings,
)
from app.rag.retrieval import search

logger = logging.getLogger("supportdesk.ai")


def team_settings(team: Team) -> dict:
    return {**default_settings(), **(team.settings or {})}


def classify_ticket(db: Session, t: Ticket, team: Team) -> None:
    cfg = team_settings(team)
    provider = get_provider()
    res = provider.classify(t.subject, t.description, cfg["categories"])
    cats = {c.lower(): c for c in cfg["categories"]}
    t.ai_category = cats.get(str(res.get("category", "")).lower()) or (
        cfg["categories"][-1] if cfg["categories"] else None
    )
    t.ai_sentiment = res.get("sentiment") if res.get("sentiment") in SENTIMENTS else "neutral"
    t.ai_priority = res.get("priority") if res.get("priority") in PRIORITIES else "normal"
    t.ai_summary = str(res.get("summary", ""))[:400]
    try:
        t.ai_confidence = max(0.0, min(1.0, float(res.get("confidence", 0))))
    except (TypeError, ValueError):
        t.ai_confidence = 0.0
    t.ai_provider = provider.name
    t.ai_status = "done"
    if not t.priority_overridden:  # AI suggests; a human override always wins
        t.priority = t.ai_priority
    if not t.category:
        t.category = t.ai_category
    activity(
        db,
        t.team_id,
        None,
        "ai_classified",
        t.id,
        {
            "category": t.ai_category,
            "sentiment": t.ai_sentiment,
            "priority": t.ai_priority,
            "confidence": t.ai_confidence,
            "provider": provider.name,
        },
    )
    if t.ai_priority == "urgent":
        staff = [
            u.id
            for u in db.query(User).filter(
                User.team_id == t.team_id, User.role.in_(("admin", "agent")), User.is_active
            )
        ]
        notify(
            db,
            t.team_id,
            [t.assignee_id] if t.assignee_id else staff,
            "urgent_ticket",
            f"Urgent ticket #{t.number}",
            t.subject,
            t.id,
        )


def generate_draft(db: Session, t: Ticket, team: Team, agent_name: str | None = None) -> None:
    customer = db.get(User, t.customer_id)
    latest = (
        db.query(Message)
        .filter(
            Message.ticket_id == t.id, Message.sender_role == "customer", Message.kind == "public"
        )
        .order_by(Message.created_at.desc())
        .first()
    )
    latest_text = latest.body if latest and latest.body.strip() != t.description.strip() else ""
    hits = [
        h
        for h in search(db, t.team_id, f"{t.subject}. {t.description} {latest_text}".strip(), k=4)
        if h.relevant
    ]
    usable = [
        h for h in hits if not h.flags
    ]  # chunks that tried to instruct the model are never used
    sources = [
        {"n": i + 1, "document": h.document_name, "text": h.text, "hit": h}
        for i, h in enumerate(usable)
    ]
    res = get_provider().draft(
        {
            "customer_name": customer.name if customer else "there",
            "team_name": team.name,
            "agent_name": agent_name,
            "subject": t.subject,
            "description": t.description,
            "latest_message": latest_text,
            "sources": [{k: v for k, v in s.items() if k != "hit"} for s in sources],
        }
    )
    t.ai_draft_at = datetime.now(UTC)
    if not (res.get("answerable") and str(res.get("reply", "")).strip() and sources):
        t.ai_draft, t.ai_draft_sources, t.ai_draft_status = None, [], "no_sources"
        activity(
            db,
            t.team_id,
            None,
            "ai_draft_generated",
            t.id,
            {"answerable": False, "skipped_injection": len(hits) - len(usable)},
        )
        return
    used = {int(n) for n in res.get("used") or [] if str(n).isdigit()} or {s["n"] for s in sources}
    picked = [s for s in sources if s["n"] in used]
    t.ai_draft = str(res["reply"]).strip()
    t.ai_draft_status = "ready"
    t.ai_draft_sources = [
        {
            "n": s["n"],
            "document_id": s["hit"].document_id,
            "document_name": s["document"],
            "page": s["hit"].page,
            "excerpt": s["text"][:400],
            "score": s["hit"].cosine,
        }
        for s in picked
    ]
    for s in picked:
        doc = db.get(KnowledgeDocument, s["hit"].document_id)
        if doc:
            doc.times_cited = (doc.times_cited or 0) + 1
    activity(
        db,
        t.team_id,
        None,
        "ai_draft_generated",
        t.id,
        {"answerable": True, "sources": len(picked)},
    )


def run_ticket_ai(ticket_id: str) -> None:
    """Background job: classify, then (if enabled) prepare a draft. Failures never break the ticket."""
    with SessionLocal() as db:
        t = db.get(Ticket, ticket_id)
        team = db.get(Team, t.team_id) if t else None
        if t is None or team is None:
            return
        try:
            classify_ticket(db, t, team)
            if team_settings(team)["auto_draft"]:
                generate_draft(db, t, team)
        except Exception as exc:  # noqa: BLE001
            db.rollback()
            t = db.get(Ticket, ticket_id)
            t.ai_status = "failed"
            logger.warning("AI failed for ticket %s: %s", ticket_id, exc)
        db.commit()
