from sqlalchemy.orm import Session

from app.models import Activity, Notification


def log(
    db: Session,
    team_id: str,
    actor_id: str | None,
    type_: str,
    ticket_id: str | None = None,
    data: dict | None = None,
) -> None:
    db.add(
        Activity(
            team_id=team_id, ticket_id=ticket_id, actor_id=actor_id, type=type_, data=data or {}
        )
    )


def notify(
    db: Session,
    team_id: str,
    user_ids,
    type_: str,
    title: str,
    body: str = "",
    ticket_id: str | None = None,
    exclude: str | None = None,
) -> None:
    for uid in {u for u in user_ids if u and u != exclude}:
        db.add(
            Notification(
                team_id=team_id,
                user_id=uid,
                type=type_,
                title=title,
                body=body[:300],
                ticket_id=ticket_id,
            )
        )
