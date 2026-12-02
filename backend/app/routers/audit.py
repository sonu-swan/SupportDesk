from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import Principal, require_roles
from app.models import Activity, Ticket, User

router = APIRouter(prefix="/audit", tags=["audit"])


@router.get("")
def audit_trail(
    type: str | None = None,
    limit: int = Query(100, ge=1, le=500),
    p: Principal = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    q = db.query(Activity).filter(Activity.team_id == p.team_id)
    if type:
        q = q.filter(Activity.type == type)
    rows = q.order_by(Activity.id.desc()).limit(limit).all()
    actors = {u.id: u.name for u in db.query(User).filter(User.team_id == p.team_id).all()}
    nums = {
        t.id: t.number
        for t in db.query(Ticket.id, Ticket.number)
        .filter(
            Ticket.team_id == p.team_id, Ticket.id.in_([r.ticket_id for r in rows if r.ticket_id])
        )
        .all()
    }
    return {
        "items": [
            {
                "id": r.id,
                "type": r.type,
                "actor": actors.get(r.actor_id, "AI / System"),
                "ticket_id": r.ticket_id,
                "ticket_number": nums.get(r.ticket_id),
                "data": r.data,
                "created_at": r.created_at,
            }
            for r in rows
        ]
    }
