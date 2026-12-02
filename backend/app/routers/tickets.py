import re
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import case, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.activity import log, notify
from app.ai import service as ai
from app.config import settings
from app.db import get_db
from app.deps import Principal, get_principal, require_roles
from app.models import PRIORITIES, STATUSES, Activity, Message, Team, Ticket, User
from app.serializers import now, ticket_item

router = APIRouter(prefix="/tickets", tags=["tickets"])
_PRIO_ORDER = case({"urgent": 4, "high": 3, "normal": 2, "low": 1}, value=Ticket.priority, else_=0)


def _load(db: Session, p: Principal, ticket_id: str) -> Ticket:
    t = db.get(Ticket, ticket_id)
    # 404 (not 403) for other tenants / other customers: do not reveal that the ticket exists
    if t is None or t.team_id != p.team_id or (p.role == "customer" and t.customer_id != p.id):
        raise HTTPException(404, "Ticket not found")
    return t


def _users(db: Session, ids) -> dict:
    ids = {i for i in ids if i}
    return {u.id: u for u in db.query(User).filter(User.id.in_(ids)).all()} if ids else {}


def _detail(db: Session, p: Principal, t: Ticket, team: Team) -> dict:
    cfg = ai.team_settings(team)
    msgs_q = db.query(Message).filter(Message.ticket_id == t.id).order_by(Message.created_at)
    if not p.is_staff:
        msgs_q = msgs_q.filter(Message.kind == "public")
    msgs = msgs_q.all()
    users = _users(db, [t.customer_id, t.assignee_id] + [m.sender_id for m in msgs])
    out = ticket_item(t, users, cfg, p.is_staff)
    out["description"] = t.description
    out["customer_details"] = t.customer_details or {}
    out["messages"] = [
        {
            "id": m.id,
            "sender": (
                {"id": m.sender_id, "name": users[m.sender_id].name}
                if m.sender_id in users
                else None
            ),
            "sender_role": m.sender_role,
            "kind": m.kind,
            "body": m.body,
            "created_at": m.created_at,
            **({"ai_assisted": m.ai_assisted, "ai_edited": m.ai_edited} if p.is_staff else {}),
        }
        for m in msgs
    ]
    if not p.is_staff:
        return out
    events = db.query(Activity).filter(Activity.ticket_id == t.id).order_by(Activity.id).all()
    actors = _users(db, [e.actor_id for e in events])
    out["events"] = [
        {
            "type": e.type,
            "data": e.data,
            "created_at": e.created_at,
            "actor": actors[e.actor_id].name if e.actor_id in actors else "AI / System",
        }
        for e in events
    ]
    out["ai"] = {
        "status": t.ai_status,
        "category": t.ai_category,
        "sentiment": t.ai_sentiment,
        "priority": t.ai_priority,
        "summary": t.ai_summary,
        "confidence": t.ai_confidence,
        "provider": t.ai_provider,
        "draft": t.ai_draft,
        "draft_status": t.ai_draft_status,
        "draft_sources": t.ai_draft_sources or [],
        "draft_at": t.ai_draft_at,
        "priority_overridden": t.priority_overridden,
    }
    others = (
        db.query(Ticket)
        .filter(Ticket.team_id == t.team_id, Ticket.customer_id == t.customer_id, Ticket.id != t.id)
        .order_by(Ticket.created_at.desc())
        .limit(5)
        .all()
    )
    out["customer_history"] = [
        {
            "id": o.id,
            "number": o.number,
            "subject": o.subject,
            "status": o.status,
            "created_at": o.created_at,
        }
        for o in others
    ]
    return out


class TicketIn(BaseModel):
    subject: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=10, max_length=10000)
    category: str | None = Field(default=None, max_length=40)
    customer_details: dict | None = None


@router.post("", status_code=201)
def create_ticket(
    body: TicketIn,
    bg: BackgroundTasks,
    p: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
):
    team = db.get(Team, p.team_id)
    cfg = ai.team_settings(team)
    cat = body.category if body.category in cfg["categories"] else None
    details = {
        str(k)[:40]: str(v)[:200] for k, v in list((body.customer_details or {}).items())[:10]
    }
    t = None
    for _ in range(5):
        number = (
            db.query(func.coalesce(func.max(Ticket.number), 0))
            .filter(Ticket.team_id == team.id)
            .scalar()
            or 0
        ) + 1
        t = Ticket(
            team_id=team.id,
            number=number,
            subject=body.subject.strip(),
            description=body.description.strip(),
            category=cat,
            customer_id=p.id,
            customer_details=details,
            ai_status="pending" if cfg["ai_enabled"] else "off",
        )
        db.add(t)
        try:
            db.flush()
            break
        except IntegrityError:
            db.rollback()
            t = None
    if t is None:
        raise HTTPException(503, "Could not allocate a ticket number, please retry")
    db.add(
        Message(
            team_id=team.id,
            ticket_id=t.id,
            sender_id=p.id,
            sender_role=p.role,
            kind="public",
            body=t.description,
        )
    )
    log(db, team.id, p.id, "ticket_created", t.id, {"number": t.number})
    staff = [
        u.id
        for u in db.query(User).filter(
            User.team_id == team.id, User.role.in_(("admin", "agent")), User.is_active
        )
    ]
    notify(
        db, team.id, staff, "new_ticket", f"New ticket #{t.number}", t.subject, t.id, exclude=p.id
    )
    db.commit()
    if cfg["ai_enabled"]:
        (ai.run_ticket_ai(t.id) if settings.ai_sync else bg.add_task(ai.run_ticket_ai, t.id))
        db.refresh(t)
    return _detail(db, p, t, team)


@router.get("/stats")
def stats(p: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    q = db.query(Ticket.status, func.count()).filter(Ticket.team_id == p.team_id)
    base = db.query(func.count(Ticket.id)).filter(Ticket.team_id == p.team_id)
    if p.role == "customer":
        q, base = q.filter(Ticket.customer_id == p.id), base.filter(Ticket.customer_id == p.id)
    counts = dict(q.group_by(Ticket.status).all())
    t = now()
    last7 = base.filter(Ticket.created_at >= t - timedelta(days=7)).scalar()
    prev7 = base.filter(
        Ticket.created_at >= t - timedelta(days=14), Ticket.created_at < t - timedelta(days=7)
    ).scalar()
    return {
        "total": sum(counts.values()),
        **{s: counts.get(s, 0) for s in STATUSES},
        "created_last_7d": last7,
        "created_prev_7d": prev7,
    }


@router.get("")
def list_tickets(
    status: str | None = None,
    priority: str | None = None,
    category: str | None = None,
    assignee_id: str | None = None,
    q: str | None = Query(default=None, max_length=100),
    sort: Literal["created_at", "updated_at", "number", "priority", "status"] = "created_at",
    order: Literal["asc", "desc"] = "desc",
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    p: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
):
    qry = db.query(Ticket).filter(Ticket.team_id == p.team_id)
    if p.role == "customer":
        qry = qry.filter(Ticket.customer_id == p.id)
    if status:
        qry = qry.filter(Ticket.status.in_([s for s in status.split(",") if s in STATUSES]))
    if priority:
        qry = qry.filter(Ticket.priority.in_([s for s in priority.split(",") if s in PRIORITIES]))
    if category:
        qry = qry.filter(Ticket.category == category)
    if assignee_id and p.is_staff:
        if assignee_id == "unassigned":
            qry = qry.filter(Ticket.assignee_id.is_(None))
        else:
            qry = qry.filter(Ticket.assignee_id == (p.id if assignee_id == "me" else assignee_id))
    if q and q.strip():
        like = f"%{q.strip()}%"
        digits = re.sub(r"\D", "", q)
        cond = [Ticket.subject.ilike(like), Ticket.description.ilike(like)]
        if digits and len(digits) == len(q.strip().lstrip("#")):
            cond.append(Ticket.number == int(digits))
        qry = qry.filter(or_(*cond))
    total = qry.count()
    col = _PRIO_ORDER if sort == "priority" else getattr(Ticket, sort)
    qry = qry.order_by(col.desc() if order == "desc" else col.asc(), Ticket.number.desc())
    rows = qry.offset((page - 1) * page_size).limit(page_size).all()
    team = db.get(Team, p.team_id)
    users = _users(db, [t.customer_id for t in rows] + [t.assignee_id for t in rows])
    cfg = ai.team_settings(team)
    return {
        "items": [ticket_item(t, users, cfg, p.is_staff) for t in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.get("/{ticket_id}")
def get_ticket(
    ticket_id: str, p: Principal = Depends(get_principal), db: Session = Depends(get_db)
):
    return _detail(db, p, _load(db, p, ticket_id), db.get(Team, p.team_id))


class TicketPatch(BaseModel):
    status: str | None = None
    priority: str | None = None
    category: str | None = None
    assignee_id: str | None = None
    tags: list[str] | None = Field(default=None, max_length=10)


@router.patch("/{ticket_id}")
def update_ticket(
    ticket_id: str,
    body: TicketPatch,
    p: Principal = Depends(require_roles("admin", "agent")),
    db: Session = Depends(get_db),
):
    t = _load(db, p, ticket_id)
    team = db.get(Team, p.team_id)
    cfg = ai.team_settings(team)
    sent = body.model_fields_set
    if "status" in sent and body.status and body.status != t.status:
        if body.status not in STATUSES:
            raise HTTPException(422, f"status must be one of {STATUSES}")
        old, new, at = t.status, body.status, now()
        if old in ("resolved", "closed") and new in ("open", "pending"):
            t.reopened_count += 1
            t.resolved_at = t.closed_at = None
        if new == "resolved":
            t.resolved_at = t.resolved_at or at
        if new == "closed":
            t.closed_at = at
            t.resolved_at = t.resolved_at or at
        t.status = new
        log(db, team.id, p.id, "status_changed", t.id, {"from": old, "to": new})
        if new == "resolved":
            notify(
                db,
                team.id,
                [t.customer_id],
                "ticket_resolved",
                f"Ticket #{t.number} was resolved",
                t.subject,
                t.id,
            )
    if "priority" in sent and body.priority and body.priority != t.priority:
        if body.priority not in PRIORITIES:
            raise HTTPException(422, f"priority must be one of {PRIORITIES}")
        log(
            db,
            team.id,
            p.id,
            "priority_changed",
            t.id,
            {"from": t.priority, "to": body.priority, "ai_suggested": t.ai_priority},
        )
        t.priority = body.priority
        t.priority_overridden = t.ai_priority is None or body.priority != t.ai_priority
    if "category" in sent and body.category != t.category:
        if body.category is not None and body.category not in cfg["categories"]:
            raise HTTPException(422, "Unknown category")
        log(db, team.id, p.id, "category_changed", t.id, {"from": t.category, "to": body.category})
        t.category = body.category
    if "assignee_id" in sent and body.assignee_id != t.assignee_id:
        if body.assignee_id is not None:
            a = db.get(User, body.assignee_id)
            if (
                a is None
                or a.team_id != team.id
                or a.role not in ("admin", "agent")
                or not a.is_active
            ):
                raise HTTPException(422, "Assignee must be an active agent in this workspace")
            notify(
                db,
                team.id,
                [a.id],
                "assigned",
                f"Ticket #{t.number} assigned to you",
                t.subject,
                t.id,
                exclude=p.id,
            )
        log(db, team.id, p.id, "assigned", t.id, {"from": t.assignee_id, "to": body.assignee_id})
        t.assignee_id = body.assignee_id
    if "tags" in sent and body.tags is not None:
        t.tags = [x.strip()[:30] for x in body.tags if x.strip()]
    db.commit()
    return _detail(db, p, t, team)


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=10000)
    kind: Literal["public", "internal"] = "public"
    from_ai_draft: bool = False


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s or "").strip()


@router.post("/{ticket_id}/messages", status_code=201)
def add_message(
    ticket_id: str,
    body: MessageIn,
    p: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
):
    t = _load(db, p, ticket_id)
    team = db.get(Team, p.team_id)
    if not p.is_staff and (body.kind != "public" or body.from_ai_draft):
        raise HTTPException(403, "Customers can only post public replies")
    if t.status == "closed" and body.kind == "public":
        raise HTTPException(409, "This ticket is closed. Open a new ticket instead.")
    msg = Message(
        team_id=team.id,
        ticket_id=t.id,
        sender_id=p.id,
        sender_role=p.role,
        kind=body.kind,
        body=body.body.strip(),
    )
    if body.from_ai_draft:
        if not t.ai_draft:
            raise HTTPException(409, "There is no AI draft on this ticket")
        msg.ai_assisted, msg.ai_edited = True, _norm(body.body) != _norm(t.ai_draft)
        t.ai_draft_status = "sent"
        log(db, team.id, p.id, "ai_draft_sent", t.id, {"edited": msg.ai_edited})
    db.add(msg)
    at = now()
    if p.is_staff and body.kind == "public":
        t.first_response_at = t.first_response_at or at
        if t.status == "open":
            t.status = "pending"
        notify(
            db,
            team.id,
            [t.customer_id],
            "agent_reply",
            f"New reply on ticket #{t.number}",
            body.body,
            t.id,
            exclude=p.id,
        )
        log(db, team.id, p.id, "reply_sent", t.id)
    elif p.is_staff:
        log(db, team.id, p.id, "internal_note", t.id)
    else:
        if t.status in ("pending", "resolved"):
            if t.status == "resolved":
                t.reopened_count += 1
                t.resolved_at = None
            log(
                db,
                team.id,
                p.id,
                "status_changed",
                t.id,
                {"from": t.status, "to": "open", "reason": "customer_reply"},
            )
            t.status = "open"
        staff = [
            u.id
            for u in db.query(User).filter(
                User.team_id == team.id, User.role.in_(("admin", "agent")), User.is_active
            )
        ]
        notify(
            db,
            team.id,
            [t.assignee_id] if t.assignee_id else staff,
            "customer_reply",
            f"Customer replied on #{t.number}",
            body.body,
            t.id,
            exclude=p.id,
        )
        log(db, team.id, p.id, "customer_replied", t.id)
    t.updated_at = at
    db.commit()
    return _detail(db, p, t, team)


@router.post("/{ticket_id}/ai-draft")
def regenerate_draft(
    ticket_id: str,
    p: Principal = Depends(require_roles("admin", "agent")),
    db: Session = Depends(get_db),
):
    t = _load(db, p, ticket_id)
    team = db.get(Team, p.team_id)
    if not ai.team_settings(team)["ai_enabled"]:
        raise HTTPException(409, "AI assistance is turned off for this workspace")
    ai.generate_draft(db, t, team, agent_name=p.name)
    db.commit()
    return _detail(db, p, t, team)


@router.post("/{ticket_id}/ai-draft/discard")
def discard_draft(
    ticket_id: str,
    p: Principal = Depends(require_roles("admin", "agent")),
    db: Session = Depends(get_db),
):
    t = _load(db, p, ticket_id)
    if t.ai_draft_status == "ready":
        t.ai_draft_status = "discarded"
        log(db, p.team_id, p.id, "ai_draft_discarded", t.id)
        db.commit()
    return _detail(db, p, t, db.get(Team, p.team_id))


@router.post("/{ticket_id}/reclassify")
def reclassify(
    ticket_id: str,
    p: Principal = Depends(require_roles("admin", "agent")),
    db: Session = Depends(get_db),
):
    t = _load(db, p, ticket_id)
    team = db.get(Team, p.team_id)
    if not ai.team_settings(team)["ai_enabled"]:
        raise HTTPException(409, "AI assistance is turned off for this workspace")
    ai.classify_ticket(db, t, team)
    db.commit()
    return _detail(db, p, t, team)
