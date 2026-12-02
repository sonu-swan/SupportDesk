from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import Principal, get_principal
from app.models import Notification

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
def list_notifications(
    unread_only: bool = False,
    limit: int = 30,
    p: Principal = Depends(get_principal),
    db: Session = Depends(get_db),
):
    q = db.query(Notification).filter(
        Notification.user_id == p.id, Notification.team_id == p.team_id
    )
    unread = q.filter(Notification.read.is_(False)).with_entities(func.count()).scalar()
    if unread_only:
        q = q.filter(Notification.read.is_(False))
    rows = q.order_by(Notification.created_at.desc()).limit(min(limit, 100)).all()
    return {
        "unread": unread,
        "items": [
            {
                "id": n.id,
                "type": n.type,
                "title": n.title,
                "body": n.body,
                "ticket_id": n.ticket_id,
                "read": n.read,
                "created_at": n.created_at,
            }
            for n in rows
        ],
    }


@router.post("/read-all")
def read_all(p: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    db.query(Notification).filter(
        Notification.user_id == p.id, Notification.read.is_(False)
    ).update({"read": True})
    db.commit()
    return {"ok": True}


@router.post("/{notification_id}/read")
def read_one(
    notification_id: str, p: Principal = Depends(get_principal), db: Session = Depends(get_db)
):
    n = db.get(Notification, notification_id)
    if n is None or n.user_id != p.id:
        raise HTTPException(404, "Notification not found")
    n.read = True
    db.commit()
    return {"ok": True}
