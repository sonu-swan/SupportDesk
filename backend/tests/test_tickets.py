from datetime import timedelta

from app.db import SessionLocal
from app.models import Ticket
from app.serializers import now
from tests.helpers import add_staff, make_customer, make_team, new_ticket


def _setup(client):
    slug, admin, _ = make_team(client)
    agent_id, agent = add_staff(client, admin, "agent@acme.io", name="Ava Agent")
    cust, cust_id = make_customer(client, slug)
    return slug, admin, agent_id, agent, cust, cust_id


def test_customer_view_has_no_ai_block(client):
    *_, cust, _ = _setup(client)
    t = new_ticket(
        client,
        cust,
        subject="Charged twice - urgent",
        description="I was charged twice for my subscription and I am frustrated. Please refund.",
    )
    assert t["number"] == 1 and t["status"] == "open" and "ai" not in t


def test_ai_suggests_priority_and_human_override_wins(client):
    slug, admin, agent_id, agent, cust, _ = _setup(client)
    t = new_ticket(
        client,
        cust,
        subject="Charged twice - urgent",
        description="I was charged twice for my subscription, this is urgent, please refund immediately.",
    )
    d = client.get(f"/tickets/{t['id']}", headers=agent).json()
    assert (
        d["ai"]["status"] == "done"
        and d["ai"]["category"] == "Billing"
        and d["ai"]["priority"] == "urgent"
    )
    assert (
        d["priority"] == "urgent" and d["ai"]["priority_overridden"] is False
    )  # AI value is the default
    r = client.patch(f"/tickets/{t['id']}", headers=agent, json={"priority": "low"}).json()
    assert (
        r["priority"] == "low"
        and r["ai"]["priority"] == "urgent"
        and r["ai"]["priority_overridden"] is True
    )
    again = client.post(f"/tickets/{t['id']}/reclassify", headers=agent).json()
    assert again["priority"] == "low"  # reclassifying must not undo a human decision
    types = [e["type"] for e in again["events"]]
    assert "priority_changed" in types and "ai_classified" in types


def test_customer_chosen_category_is_kept_and_ai_category_is_separate(client):
    slug, admin, agent_id, agent, cust, _ = _setup(client)
    t = new_ticket(
        client,
        cust,
        subject="Where is my parcel",
        description="My package tracking has not moved for a week, where is my delivery?",
        category="General",
    )
    d = client.get(f"/tickets/{t['id']}", headers=agent).json()
    assert d["category"] == "General" and d["ai"]["category"] == "Shipping & Delivery"
    ok = client.patch(
        f"/tickets/{t['id']}", headers=agent, json={"category": d["ai"]["category"]}
    ).json()
    assert ok["category"] == "Shipping & Delivery"
    assert (
        client.patch(
            f"/tickets/{t['id']}", headers=agent, json={"category": "Nonsense"}
        ).status_code
        == 422
    )


def test_lifecycle_timestamps_and_status_rules(client):
    slug, admin, agent_id, agent, cust, _ = _setup(client)
    tid = new_ticket(client, cust)["id"]
    assert client.get(f"/tickets/{tid}", headers=agent).json()["first_response_at"] is None
    r = client.post(
        f"/tickets/{tid}/messages", headers=agent, json={"body": "Hi, looking into it now."}
    ).json()
    assert r["status"] == "pending" and r["first_response_at"] is not None
    first = r["first_response_at"]
    r = client.post(
        f"/tickets/{tid}/messages", headers=cust, json={"body": "Thanks, any update?"}
    ).json()
    assert r["status"] == "open"
    r = client.post(
        f"/tickets/{tid}/messages", headers=agent, json={"body": "Another reply"}
    ).json()
    assert r["first_response_at"] == first  # only the first public reply counts
    r = client.patch(f"/tickets/{tid}", headers=agent, json={"status": "resolved"}).json()
    assert r["resolved_at"] is not None
    r = client.post(
        f"/tickets/{tid}/messages", headers=cust, json={"body": "Actually still broken"}
    ).json()
    assert (
        r["status"] == "open" and "resolved_at" not in r
    )  # staff-only field hidden from customers
    staff = client.get(f"/tickets/{tid}", headers=agent).json()
    assert staff["resolved_at"] is None
    assert [e["type"] for e in staff["events"]].count("status_changed") >= 3
    assert (
        client.patch(f"/tickets/{tid}", headers=agent, json={"status": "closed"}).json()["status"]
        == "closed"
    )
    assert (
        client.post(f"/tickets/{tid}/messages", headers=cust, json={"body": "hello?"}).status_code
        == 409
    )
    assert (
        client.patch(f"/tickets/{tid}", headers=agent, json={"status": "bogus"}).status_code == 422
    )
    assert (
        client.post(
            f"/tickets/{tid}/messages",
            headers=agent,
            json={"body": "internal only", "kind": "internal"},
        ).status_code
        == 201
    )


def test_assignment_notifications_and_validation(client):
    slug, admin, agent_id, agent, cust, cust_id = _setup(client)
    t = new_ticket(client, cust)
    assert (
        client.patch(
            f"/tickets/{t['id']}", headers=agent, json={"assignee_id": cust_id}
        ).status_code
        == 422
    )  # customers cannot be assignees
    assert (
        client.patch(f"/tickets/{t['id']}", headers=admin, json={"assignee_id": agent_id}).json()[
            "assignee"
        ]["id"]
        == agent_id
    )
    notes = client.get("/notifications", headers=agent).json()
    assert any(n["type"] == "assigned" for n in notes["items"]) and notes["unread"] >= 1
    client.post("/notifications/read-all", headers=agent)
    assert client.get("/notifications", headers=agent).json()["unread"] == 0
    client.post(f"/tickets/{t['id']}/messages", headers=cust, json={"body": "ping"})
    assert any(
        n["type"] == "customer_reply"
        for n in client.get("/notifications", headers=agent).json()["items"]
    )
    assert client.get("/notifications", headers=cust).json()["items"] == []


def test_list_filters_search_sort_and_pagination(client):
    slug, admin, agent_id, agent, cust, _ = _setup(client)
    subjects = [
        "Cannot login to my account",
        "Invoice is wrong",
        "Webhook returns 500 error",
        "Where is my package",
        "Refund please",
    ]
    ids = [
        new_ticket(
            client, cust, subject=s, description=f"{s}. Details follow here for the support team."
        )["id"]
        for s in subjects
    ]
    client.patch(
        f"/tickets/{ids[0]}", headers=agent, json={"status": "resolved", "assignee_id": agent_id}
    )
    r = client.get("/tickets?page_size=2&page=2&sort=number&order=asc", headers=agent).json()
    assert r["total"] == 5 and [t["number"] for t in r["items"]] == [3, 4]
    assert client.get("/tickets?status=resolved", headers=agent).json()["total"] == 1
    assert client.get("/tickets?assignee_id=me", headers=agent).json()["total"] == 1
    assert client.get("/tickets?assignee_id=unassigned", headers=agent).json()["total"] == 4
    assert client.get("/tickets?q=webhook", headers=agent).json()["total"] == 1
    assert client.get("/tickets?q=2", headers=agent).json()["items"][0]["number"] == 2
    assert client.get("/tickets?sort=bogus", headers=agent).status_code == 422
    stats = client.get("/tickets/stats", headers=agent).json()
    assert stats["total"] == 5 and stats["open"] == 4 and stats["resolved"] == 1


def test_ticket_numbers_are_per_company(client):
    s1, a1, *_ = make_team(client, "One", "one@one.io")
    s2, a2, *_ = make_team(client, "Two", "two@two.io")
    c1, _ = make_customer(client, s1, "c1@x.io")
    c2, _ = make_customer(client, s2, "c2@x.io")
    assert [new_ticket(client, c1)["number"] for _ in range(2)] == [1, 2]
    assert new_ticket(client, c2)["number"] == 1


def test_sla_health_values(client):
    slug, admin, agent_id, agent, cust, _ = _setup(client)
    ids = [new_ticket(client, cust, subject=f"Ticket {i} subject")["id"] for i in range(3)]
    with SessionLocal() as db:
        for tid, mins in zip(ids, (10, 100, 300)):  # default SLA is 120 minutes
            db.get(Ticket, tid).created_at = now() - timedelta(minutes=mins)
        db.commit()
    health = {
        t["number"]: t["health"]
        for t in client.get("/tickets?sort=number&order=asc", headers=agent).json()["items"]
    }
    assert health == {1: "On Track", 2: "Warning", 3: "Breached"}


def test_customers_get_categories_but_not_workspace_settings(client):
    slug, admin, agent_id, agent, cust, _ = _setup(client)
    as_customer = client.get("/team", headers=cust).json()
    assert (
        "Billing" in as_customer["categories"]
        and "settings" not in as_customer
        and "members" not in as_customer
    )
    assert "settings" in client.get("/team", headers=agent).json()
