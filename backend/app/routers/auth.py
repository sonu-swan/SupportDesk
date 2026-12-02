import re
import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.activity import log
from app.db import get_db
from app.deps import Principal, get_principal
from app.models import Team, User
from app.security import create_access_token, hash_password, verify_password
from app.serializers import now

router = APIRouter(prefix="/auth", tags=["auth"])
_attempts: dict[str, deque] = defaultdict(deque)


def _throttle(key: str, limit: int = 10, window: int = 60) -> None:
    q, t = _attempts[key], time.time()
    while q and t - q[0] > window:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(429, "Too many attempts. Try again in a minute.")
    q.append(t)


class TeamRegisterIn(BaseModel):
    team_name: str = Field(min_length=2, max_length=80)
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)


class CustomerRegisterIn(BaseModel):
    team_slug: str = Field(min_length=2, max_length=80)
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


def _slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:40] or "team"


def _auth_payload(user: User, team: Team) -> dict:
    return {
        "access_token": create_access_token(user.id, user.team_id, user.role),
        "token_type": "bearer",
        "user": {"id": user.id, "name": user.name, "email": user.email, "role": user.role},
        "team": {"id": team.id, "name": team.name, "slug": team.slug},
    }


@router.post("/register-team", status_code=201)
def register_team(body: TeamRegisterIn, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(409, "An account with this email already exists")
    base = slug = _slugify(body.team_name)
    n = 1
    while db.query(Team).filter(Team.slug == slug).first():
        n += 1
        slug = f"{base}-{n}"
    team = Team(name=body.team_name.strip(), slug=slug)
    db.add(team)
    db.flush()
    user = User(
        team_id=team.id,
        name=body.name.strip(),
        email=email,
        password_hash=hash_password(body.password),
        role="admin",
    )
    db.add(user)
    db.flush()
    log(db, team.id, user.id, "team_created", data={"team": team.name})
    db.commit()
    return _auth_payload(user, team)


@router.post("/register", status_code=201)
def register_customer(body: CustomerRegisterIn, db: Session = Depends(get_db)):
    team = db.query(Team).filter(Team.slug == body.team_slug.lower()).first()
    if team is None:
        raise HTTPException(
            404, "Unknown workspace. Check the workspace code from your support provider."
        )
    email = body.email.lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(409, "An account with this email already exists")
    user = User(
        team_id=team.id,
        name=body.name.strip(),
        email=email,
        password_hash=hash_password(body.password),
        role="customer",
    )
    db.add(user)
    db.flush()
    log(db, team.id, user.id, "customer_registered")
    db.commit()
    return _auth_payload(user, team)


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    email = body.email.lower()
    _throttle(f"login:{email}")
    user = db.query(User).filter(User.email == email).first()
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    user.last_seen_at = now()
    db.commit()
    return _auth_payload(user, db.get(Team, user.team_id))


@router.get("/me")
def me(p: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    user = db.get(User, p.id)
    user.last_seen_at = now()
    db.commit()
    team = db.get(Team, p.team_id)
    return {
        "user": {"id": user.id, "name": user.name, "email": user.email, "role": user.role},
        "team": {"id": team.id, "name": team.name, "slug": team.slug},
    }


@router.get("/workspace/{slug}")
def workspace(slug: str, db: Session = Depends(get_db)):
    team = db.query(Team).filter(Team.slug == slug.lower()).first()
    if team is None:
        raise HTTPException(404, "Unknown workspace")
    return {"name": team.name, "slug": team.slug}
