from tests.helpers import PASSWORD, add_staff, hdr, make_customer, make_team, new_ticket


def test_register_login_and_me(client):
    slug, admin, data = make_team(client)
    assert data["user"]["role"] == "admin" and slug == "acme"
    r = client.post("/auth/login", json={"email": "admin@acme.io", "password": PASSWORD})
    assert r.status_code == 200
    me = client.get("/auth/me", headers=hdr(r.json()["access_token"])).json()
    assert me["team"]["slug"] == "acme" and me["user"]["role"] == "admin"


def test_bad_password_duplicate_email_and_unknown_workspace(client):
    slug, *_ = make_team(client)
    assert (
        client.post(
            "/auth/login", json={"email": "admin@acme.io", "password": "wrong-password"}
        ).status_code
        == 401
    )
    r = client.post(
        "/auth/register-team",
        json={"team_name": "Other", "name": "X", "email": "ADMIN@acme.io", "password": PASSWORD},
    )
    assert r.status_code == 409
    r = client.post(
        "/auth/register",
        json={"team_slug": "nope", "name": "X", "email": "x@example.com", "password": PASSWORD},
    )
    assert r.status_code == 404
    assert (
        client.post(
            "/auth/register",
            json={"team_slug": slug, "name": "X", "email": "x@example.com", "password": "short"},
        ).status_code
        == 422
    )


def test_login_is_throttled(client):
    make_team(client)
    codes = [
        client.post(
            "/auth/login", json={"email": "admin@acme.io", "password": "bad-password"}
        ).status_code
        for _ in range(12)
    ]
    assert codes[:10] == [401] * 10 and codes[10] == 429


def test_unauthenticated_requests_are_rejected(client):
    for path in (
        "/tickets",
        "/team",
        "/analytics/overview",
        "/knowledge/documents",
        "/notifications",
        "/audit",
    ):
        assert client.get(path).status_code == 401, path


def test_customer_cannot_use_staff_endpoints(client):
    slug, admin, _ = make_team(client)
    cust, _ = make_customer(client, slug)
    for path in (
        "/analytics/overview",
        "/knowledge/documents",
        "/knowledge/stats",
        "/team/members",
        "/audit",
    ):
        assert client.get(path, headers=cust).status_code == 403, path
    assert client.patch("/team/settings", headers=cust, json={"name": "Hacked"}).status_code == 403
    t = new_ticket(client, cust)
    assert (
        client.patch(f"/tickets/{t['id']}", headers=cust, json={"status": "closed"}).status_code
        == 403
    )
    assert client.post(f"/tickets/{t['id']}/ai-draft", headers=cust).status_code == 403


def test_customer_sees_only_own_tickets_and_no_internal_data(client):
    slug, admin, _ = make_team(client)
    agent_id, agent = add_staff(client, admin, "agent@acme.io")
    c1, _ = make_customer(client, slug, "c1@example.com")
    c2, _ = make_customer(client, slug, "c2@example.com")
    t1 = new_ticket(client, c1)
    t2 = new_ticket(client, c2, subject="Another problem entirely")
    assert client.get(f"/tickets/{t1['id']}", headers=c2).status_code == 404
    assert [t["id"] for t in client.get("/tickets", headers=c1).json()["items"]] == [t1["id"]]
    client.post(
        f"/tickets/{t1['id']}/messages",
        headers=agent,
        json={"body": "Private: customer seems upset", "kind": "internal"},
    )
    client.post(
        f"/tickets/{t1['id']}/messages",
        headers=agent,
        json={"body": "We are on it.", "kind": "public"},
    )
    view = client.get(f"/tickets/{t1['id']}", headers=c1).json()
    assert all(m["kind"] == "public" for m in view["messages"]) and len(view["messages"]) == 2
    assert "ai" not in view and "events" not in view and "health" not in view
    assert (
        client.post(
            f"/tickets/{t1['id']}/messages", headers=c1, json={"body": "sneaky", "kind": "internal"}
        ).status_code
        == 403
    )
    assert client.get(f"/tickets/{t2['id']}", headers=c1).status_code == 404


def test_tenant_isolation_between_companies(client):
    slug_a, admin_a, _ = make_team(client, "Acme", "a@acme.io")
    slug_b, admin_b, _ = make_team(client, "Globex", "b@globex.io")
    cust_a, _ = make_customer(client, slug_a, "ca@example.com")
    t = new_ticket(client, cust_a)
    assert client.get(f"/tickets/{t['id']}", headers=admin_b).status_code == 404
    assert (
        client.patch(f"/tickets/{t['id']}", headers=admin_b, json={"status": "closed"}).status_code
        == 404
    )
    assert client.get("/tickets", headers=admin_b).json()["total"] == 0
    assert client.get("/tickets", headers=admin_a).json()["total"] == 1
    other_agent, _ = add_staff(client, admin_b, "agent@globex.io")
    r = client.patch(f"/tickets/{t['id']}", headers=admin_a, json={"assignee_id": other_agent})
    assert r.status_code == 422  # cannot assign to someone from another company
    assert not any(
        m["email"].endswith("acme.io")
        for m in client.get("/team/members", headers=admin_b).json()["items"]
    )


def test_team_admin_rules(client):
    slug, admin, data = make_team(client)
    agent_id, agent = add_staff(client, admin, "agent@acme.io")
    assert client.patch("/team/settings", headers=agent, json={"name": "Nope"}).status_code == 403
    assert (
        client.post(
            "/team/members",
            headers=agent,
            json={"name": "A", "email": "z@x.com", "role": "agent", "password": PASSWORD},
        ).status_code
        == 403
    )
    admin_id = data["user"]["id"]
    assert (
        client.patch(f"/team/members/{admin_id}", headers=admin, json={"role": "agent"}).status_code
        == 409
    )  # last admin
    assert (
        client.patch(
            f"/team/members/{admin_id}", headers=admin, json={"is_active": False}
        ).status_code
        == 409
    )
    assert (
        client.patch(
            f"/team/members/{agent_id}", headers=admin, json={"is_active": False}
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/auth/login", json={"email": "agent@acme.io", "password": PASSWORD}
        ).status_code
        == 401
    )
    assert (
        client.get("/tickets", headers=agent).status_code == 401
    )  # existing token stops working too
    r = client.patch(
        "/team/settings",
        headers=admin,
        json={"sla_first_response_minutes": 30, "categories": ["A", "B", "A"]},
    )
    assert (
        r.json()["settings"]["categories"] == ["A", "B"]
        and r.json()["settings"]["sla_first_response_minutes"] == 30
    )
    assert (
        client.patch(
            "/team/settings", headers=admin, json={"sla_first_response_minutes": 1}
        ).status_code
        == 422
    )
