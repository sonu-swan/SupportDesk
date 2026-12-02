from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.activity import log
from app.ai.service import team_settings
from app.db import get_db
from app.deps import Principal, get_principal, require_roles
from app.models import Team, Ticket, User
from app.security import hash_password
from app.serializers import now

router = APIRouter(prefix="/team", tags=["team"])


def _member(u: User) -> dict:
    age = (now() - u.last_seen_at) if u.last_seen_at else None
    presence = (
        "offline"
        if age is None or age > timedelta(minutes=30)
        else ("online" if age <= timedelta(minutes=5) else "idle")
    )
    return {
        "id": u.id,
        "name": u.name,
        "email": u.email,
        "role": u.role,
        "is_active": u.is_active,
        "presence": presence,
        "created_at": u.created_at,
        "last_seen_at": u.last_seen_at,
    }


@router.get("")
def get_team(p: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    team = db.get(Team, p.team_id)
    out = {
        "id": team.id,
        "name": team.name,
        "slug": team.slug,
        "categories": team_settings(team)["categories"],
    }
    if p.is_staff:
        roles = dict(
            db.query(User.role, func.count())
            .filter(User.team_id == team.id, User.is_active)
            .group_by(User.role)
            .all()
        )
        out.update(
            {
                "settings": team_settings(team),
                "members": roles,
                "tickets": db.query(func.count(Ticket.id))
                .filter(Ticket.team_id == team.id)
                .scalar(),
            }
        )
    return out


class SettingsIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    sla_first_response_minutes: int | None = Field(default=None, ge=5, le=10080)
    sla_resolution_hours: int | None = Field(default=None, ge=1, le=720)
    ai_enabled: bool | None = None
    auto_draft: bool | None = None
    categories: list[str] | None = Field(default=None, min_length=1, max_length=12)


@router.patch("/settings")
def update_settings(
    body: SettingsIn, p: Principal = Depends(require_roles("admin")), db: Session = Depends(get_db)
):
    team = db.get(Team, p.team_id)
    changes = body.model_dump(exclude_none=True)
    if "name" in changes:
        team.name = changes.pop("name").strip()
    if "categories" in changes:
        cats = [c.strip()[:40] for c in changes["categories"] if c.strip()]
        if not cats:
            raise HTTPException(422, "At least one category is required")
        changes["categories"] = list(dict.fromkeys(cats))
    team.settings = {**team_settings(team), **changes}
    log(
        db,
        team.id,
        p.id,
        "settings_updated",
        data={"changed": sorted(body.model_dump(exclude_none=True))},
    )
    db.commit()
    return {"name": team.name, "settings": team_settings(team)}


@router.get("/members")
def members(
    role: str | None = None,
    p: Principal = Depends(require_roles("admin", "agent")),
    db: Session = Depends(get_db),
):
    q = db.query(User).filter(User.team_id == p.team_id)
    q = q.filter(User.role == role) if role else q.filter(User.role.in_(("admin", "agent")))
    return {"items": [_member(u) for u in q.order_by(User.created_at).all()]}


class MemberIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    role: str = Field(pattern="^(admin|agent|customer)$")
    password: str = Field(min_length=8, max_length=72)


@router.post("/members", status_code=201)
def add_member(
    body: MemberIn, p: Principal = Depends(require_roles("admin")), db: Session = Depends(get_db)
):
    email = body.email.lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(409, "An account with this email already exists")
    u = User(
        team_id=p.team_id,
        name=body.name.strip(),
        email=email,
        password_hash=hash_password(body.password),
        role=body.role,
    )
    db.add(u)
    db.flush()
    log(db, p.team_id, p.id, "member_added", data={"member": u.email, "role": u.role})
    db.commit()
    return _member(u)


class MemberPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    role: str | None = Field(default=None, pattern="^(admin|agent|customer)$")
    is_active: bool | None = None


def _admin_count(db: Session, team_id: str) -> int:
    return (
        db.query(func.count(User.id))
        .filter(User.team_id == team_id, User.role == "admin", User.is_active)
        .scalar()
    )


@router.patch("/members/{user_id}")
def update_member(
    user_id: str,
    body: MemberPatch,
    p: Principal = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    u = db.get(User, user_id)
    if u is None or u.team_id != p.team_id:
        raise HTTPException(404, "Member not found")
    losing_admin = u.role == "admin" and (
        (body.role and body.role != "admin") or body.is_active is False
    )
    if losing_admin and _admin_count(db, p.team_id) <= 1:
        raise HTTPException(409, "A workspace needs at least one active admin")
    changes = body.model_dump(exclude_none=True)
    for k, v in changes.items():
        setattr(u, k, v)
    log(db, p.team_id, p.id, "member_updated", data={"member": u.email, **changes})
    db.commit()
    return _member(u)
