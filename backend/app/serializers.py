from datetime import UTC, datetime, timedelta

from app.models import Ticket, User


def now() -> datetime:
    return datetime.now(UTC)


def user_brief(u: User | None) -> dict | None:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role} if u else None


def sla_health(t: Ticket, cfg: dict, at: datetime) -> str:
    window = timedelta(minutes=cfg["sla_first_response_minutes"])
    due = t.created_at + window
    if t.first_response_at:
        return "On Track" if t.first_response_at <= due else "Breached"
    if t.status in ("resolved", "closed"):
        return "On Track"
    if at > due:
        return "Breached"
    return "Warning" if at > due - window * 0.25 else "On Track"


def ticket_item(t: Ticket, users: dict, cfg: dict, staff: bool) -> dict:
    at = now()
    d = {
        "id": t.id,
        "number": t.number,
        "subject": t.subject,
        "status": t.status,
        "priority": t.priority,
        "category": t.category,
        "created_at": t.created_at,
        "updated_at": t.updated_at,
        "assignee": user_brief(users.get(t.assignee_id)),
        "customer": user_brief(users.get(t.customer_id)),
    }
    if staff:
        d.update(
            {
                "health": sla_health(t, cfg, at),
                "ai_status": t.ai_status,
                "ai_sentiment": t.ai_sentiment,
                "ai_priority": t.ai_priority,
                "ai_category": t.ai_category,
                "priority_overridden": t.priority_overridden,
                "first_response_at": t.first_response_at,
                "resolved_at": t.resolved_at,
                "tags": t.tags or [],
                "first_response_due": t.created_at
                + timedelta(minutes=cfg["sla_first_response_minutes"]),
            }
        )
    else:
        d["customer"] = (
            {"id": d["customer"]["id"], "name": d["customer"]["name"]} if d["customer"] else None
        )
        if d["assignee"]:
            d["assignee"] = {"id": d["assignee"]["id"], "name": d["assignee"]["name"]}
    return d
