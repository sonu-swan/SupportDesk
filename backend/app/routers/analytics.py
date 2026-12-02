from datetime import timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.ai.service import team_settings
from app.db import get_db
from app.deps import Principal, require_roles
from app.models import PRIORITIES, Message, Team, Ticket, User
from app.serializers import now

router = APIRouter(prefix="/analytics", tags=["analytics"])


def _mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 1) if xs else None


def _frt(t: Ticket):
    return (
        (t.first_response_at - t.created_at).total_seconds() / 60 if t.first_response_at else None
    )


def _res(t: Ticket):
    return (t.resolved_at - t.created_at).total_seconds() / 3600 if t.resolved_at else None


@router.get("/overview")
def overview(
    days: int = Query(30, ge=1, le=365),
    p: Principal = Depends(require_roles("admin", "agent")),
    db: Session = Depends(get_db),
):
    cfg = team_settings(db.get(Team, p.team_id))
    at = now()
    start, prev_start = at - timedelta(days=days), at - timedelta(days=2 * days)
    rows = (
        db.query(Ticket).filter(Ticket.team_id == p.team_id, Ticket.created_at >= prev_start).all()
    )
    cur = [t for t in rows if t.created_at >= start]
    prev = [t for t in rows if t.created_at < start]
    status = dict(
        db.query(Ticket.status, func.count())
        .filter(Ticket.team_id == p.team_id)
        .group_by(Ticket.status)
        .all()
    )
    sla = cfg["sla_first_response_minutes"]
    window = timedelta(minutes=sla)
    met = sum(1 for t in cur if t.first_response_at and _frt(t) <= sla)
    breached = sum(
        1
        for t in cur
        if (t.first_response_at and _frt(t) > sla)
        or (
            not t.first_response_at
            and t.status in ("open", "pending")
            and at - t.created_at > window
        )
    )

    created: dict[str, int] = {}
    for t in cur:
        d = t.created_at.date().isoformat()
        created[d] = created.get(d, 0) + 1
    resolved: dict[str, int] = {}
    for (ra,) in db.query(Ticket.resolved_at).filter(
        Ticket.team_id == p.team_id, Ticket.resolved_at >= start
    ):
        d = ra.date().isoformat()
        resolved[d] = resolved.get(d, 0) + 1
    volume = []
    for i in range(days, -1, -1):
        d = (at - timedelta(days=i)).date().isoformat()
        volume.append({"date": d, "created": created.get(d, 0), "resolved": resolved.get(d, 0)})

    def count_by(attr):
        out: dict[str, int] = {}
        for t in cur:
            v = getattr(t, attr)
            if v:
                out[v] = out.get(v, 0) + 1
        return out

    open_by_agent = dict(
        db.query(Ticket.assignee_id, func.count())
        .filter(
            Ticket.team_id == p.team_id,
            Ticket.status.in_(("open", "pending")),
            Ticket.assignee_id.isnot(None),
        )
        .group_by(Ticket.assignee_id)
        .all()
    )
    agents = []
    for u in (
        db.query(User)
        .filter(User.team_id == p.team_id, User.role.in_(("admin", "agent")), User.is_active)
        .all()
    ):
        mine = [t for t in cur if t.assignee_id == u.id]
        done = [t for t in mine if t.resolved_at]
        agents.append(
            {
                "id": u.id,
                "name": u.name,
                "assigned": len(mine),
                "resolved": len(done),
                "open_now": open_by_agent.get(u.id, 0),
                "avg_first_response_min": _mean([_frt(t) for t in mine]),
                "avg_resolution_h": _mean([_res(t) for t in done]),
                "sla_met_pct": (
                    round(
                        100
                        * sum(1 for t in mine if t.first_response_at and _frt(t) <= sla)
                        / len(mine)
                    )
                    if mine
                    else None
                ),
            }
        )
    agents.sort(key=lambda a: -a["resolved"])

    ai_msgs = (
        db.query(Message)
        .filter(
            Message.team_id == p.team_id, Message.ai_assisted.is_(True), Message.created_at >= start
        )
        .all()
    )
    classified = [t for t in cur if t.ai_status == "done"]
    unchanged = sum(1 for m in ai_msgs if not m.ai_edited)
    overrides = sum(1 for t in classified if t.priority_overridden)
    return {
        "days": days,
        "sla_first_response_minutes": sla,
        "totals": {
            "all_time": sum(status.values()),
            "created": len(cur),
            "created_prev": len(prev),
            **{s: status.get(s, 0) for s in ("open", "pending", "resolved", "closed")},
        },
        "avg_first_response_min": _mean([_frt(t) for t in cur]),
        "avg_resolution_h": _mean([_res(t) for t in cur]),
        "avg_first_response_prev_min": _mean([_frt(t) for t in prev]),
        "sla": {
            "met": met,
            "breached": breached,
            "compliance_pct": round(100 * met / (met + breached)) if met + breached else None,
        },
        "by_status": status,
        "by_category": count_by("category"),
        "by_priority": count_by("priority"),
        "by_sentiment": count_by("ai_sentiment"),
        "first_response_by_priority": [
            {
                "priority": pr,
                "avg_min": _mean([_frt(t) for t in cur if t.priority == pr]),
                "count": sum(1 for t in cur if t.priority == pr),
            }
            for pr in reversed(PRIORITIES)
        ],
        "volume": volume,
        "agents": agents,
        "ai": {
            "classified": len(classified),
            "drafts_generated": sum(
                1 for t in cur if t.ai_draft_status in ("ready", "sent", "discarded")
            ),
            "drafts_sent": len(ai_msgs),
            "sent_unchanged": unchanged,
            "sent_edited": len(ai_msgs) - unchanged,
            "unchanged_pct": round(100 * unchanged / len(ai_msgs)) if ai_msgs else None,
            "priority_overrides": overrides,
            "override_pct": round(100 * overrides / len(classified)) if classified else None,
        },
    }
