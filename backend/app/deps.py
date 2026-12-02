from dataclasses import dataclass

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import User
from app.security import decode_access_token

bearer = HTTPBearer(auto_error=False)


@dataclass
class Principal:
    id: str
    team_id: str
    role: str
    name: str
    email: str

    @property
    def is_staff(self) -> bool:
        return self.role in ("admin", "agent")


def get_principal(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)
) -> Principal:
    err = HTTPException(status.HTTP_401_UNAUTHORIZED, "Could not validate credentials")
    if creds is None:
        raise err
    payload = decode_access_token(creds.credentials)
    if not payload:
        raise err
    user = db.get(User, payload.get("sub"))
    if user is None or not user.is_active:
        raise err
    return Principal(user.id, user.team_id, user.role, user.name, user.email)


def require_roles(*roles: str):
    def dep(p: Principal = Depends(get_principal)) -> Principal:
        if p.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not have permission to do this")
        return p

    return dep
