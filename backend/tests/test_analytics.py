from datetime import timedelta

from app.db import SessionLocal
from app.models import Message, Ticket
from app.serializers import now
from tests.helpers import REFUND_DOC, add_staff, make_customer, make_team, new_ticket, upload


def test_analytics_numbers_are_computed_correctly(client):
    slug, admin, _ = make_team(client)
    a1_id, a1 = add_staff(client, admin, "a1@acme.io", name="Ann")
    a2_id, a2 = add_staff(client, admin, "a2@acme.io", name="Ben")
    cust, _ = make_customer(client, slug)
    ids = [new_ticket(client, cust, subject=f"Ticket number {i}")["id"] for i in range(4)]
    base = now()
    with SessionLocal() as db:
        # t0: Ann, first response after 30 min, resolved after 5h  (SLA met)
        # t1: Ann, first response after 200 min (SLA breached), resolved after 10h
        # t2: Ben, first response after 60 min (met), still open
        # t3: unanswered, 300 min old (breached because the 120 min window has passed)
        spec = [(a1_id, 30, 5), (a1_id, 200, 10), (a2_id, 60, None), (None, None, None)]
        ages = [timedelta(days=3), timedelta(days=2), timedelta(days=1), timedelta(minutes=300)]
        for tid, (asg, frt, res), age in zip(ids, spec, ages):
            t = db.get(Ticket, tid)
            t.created_at, t.assignee_id = base - age, asg
            t.first_response_at = t.created_at + timedelta(minutes=frt) if frt else None
            t.resolved_at = t.created_at + timedelta(hours=res) if res else None
            t.status = "resolved" if res else "open"
        first = db.get(Ticket, ids[0])
        db.add(
            Ticket(
                team_id=first.team_id,
                number=99,
                subject="old",
                description="old ticket outside the window",
                customer_id=first.customer_id,
                created_at=base - timedelta(days=45),
            )
        )
        db.commit()
    a = client.get("/analytics/overview?days=30", headers=admin).json()
    assert (
        a["totals"]["created"] == 4
        and a["totals"]["all_time"] == 5
        and a["totals"]["resolved"] == 2
    )
    assert a["avg_first_response_min"] == 96.7  # (30 + 200 + 60) / 3
    assert a["avg_resolution_h"] == 7.5  # (5 + 10) / 2
    assert a["sla"] == {"met": 2, "breached": 2, "compliance_pct": 50}
    assert (
        sum(v["created"] for v in a["volume"]) == 4 and sum(v["resolved"] for v in a["volume"]) == 2
    )
    ann = next(x for x in a["agents"] if x["name"] == "Ann")
    assert (
        ann["assigned"] == 2
        and ann["resolved"] == 2
        and ann["avg_first_response_min"] == 115.0
        and ann["sla_met_pct"] == 50
    )
    ben = next(x for x in a["agents"] if x["name"] == "Ben")
    assert ben["open_now"] == 1 and ben["resolved"] == 0
    assert a["by_category"] and a["ai"]["classified"] == 4
    assert client.get("/analytics/overview?days=0", headers=admin).status_code == 422
    assert (
        a["totals"]["created_prev"] == 1
    )  # the 45-day-old ticket falls in the previous 30-day window


def test_ai_acceptance_and_override_metrics(client):
    slug, admin, _ = make_team(client)
    _, agent = add_staff(client, admin, "agent@acme.io")
    cust, _ = make_customer(client, slug)
    upload(client, agent, "refund.md", REFUND_DOC)

    def mk(subject):
        return new_ticket(
            client,
            cust,
            subject=subject,
            description="I was charged twice for my subscription, please refund the duplicate charge.",
        )

    t1, t2 = mk("Refund one"), mk("Refund two")
    d1 = client.get(f"/tickets/{t1['id']}", headers=agent).json()
    d2 = client.get(f"/tickets/{t2['id']}", headers=agent).json()
    client.post(
        f"/tickets/{t1['id']}/messages",
        headers=agent,
        json={"body": d1["ai"]["draft"], "from_ai_draft": True},
    )
    client.post(
        f"/tickets/{t2['id']}/messages",
        headers=agent,
        json={"body": d2["ai"]["draft"] + " Extra.", "from_ai_draft": True},
    )
    client.patch(f"/tickets/{t1['id']}", headers=agent, json={"priority": "low"})
    ai = client.get("/analytics/overview", headers=admin).json()["ai"]
    assert (
        ai["drafts_sent"] == 2
        and ai["sent_unchanged"] == 1
        and ai["sent_edited"] == 1
        and ai["unchanged_pct"] == 50
    )
    assert ai["priority_overrides"] == 1 and ai["override_pct"] == 50
    with SessionLocal() as db:
        assert db.query(Message).filter(Message.ai_assisted.is_(True)).count() == 2


def test_audit_trail_records_who_did_what(client):
    slug, admin, _ = make_team(client)
    agent_id, agent = add_staff(client, admin, "agent@acme.io", name="Ava Agent")
    cust, _ = make_customer(client, slug)
    t = new_ticket(client, cust)
    client.patch(f"/tickets/{t['id']}", headers=agent, json={"status": "resolved"})
    items = client.get("/audit", headers=admin).json()["items"]
    assert {
        "team_created",
        "member_added",
        "ticket_created",
        "ai_classified",
        "status_changed",
    } <= {i["type"] for i in items}
    changed = next(i for i in items if i["type"] == "status_changed")
    assert (
        changed["actor"] == "Ava Agent"
        and changed["ticket_number"] == 1
        and changed["data"] == {"from": "open", "to": "resolved"}
    )
    assert client.get("/audit", headers=agent).status_code == 403
    assert (
        client.get("/audit?type=member_added", headers=admin).json()["items"][0]["data"]["role"]
        == "agent"
    )
