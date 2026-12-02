"""Demo data: `python -m app.seed` creates the "Acme Cloud" workspace with a knowledge base, agents,
customers and ~36 tickets spread over 30 days. DEMO ONLY: all demo accounts share one known password.
"""

import random
from datetime import timedelta

from app import models
from app.activity import notify
from app.ai.service import classify_ticket, generate_draft
from app.db import SessionLocal, init_db
from app.models import Activity, KnowledgeDocument, Message, Team, Ticket, User
from app.rag.ingest import process_document
from app.security import hash_password
from app.serializers import now

DEMO_PASSWORD = "Demo@12345"
SLUG = "acme-cloud"
N_TICKETS = 48

DOCS = {
    "Refund and Billing Policy": """# Refund policy
Customers can request a refund within 30 days of purchase, including annual plans bought by mistake. Refunds are returned to the original payment method within 5 to 7 business days after approval.

# Duplicate charges
If a customer was charged twice for the same subscription, support refunds the duplicate charge immediately and confirms by email.

# Plan upgrades and proration
When you upgrade mid-month, the price difference is prorated daily and appears as a line item on your next invoice.""",
    "Invoices and VAT": """# Invoices
Invoices are available under Billing > Invoices. To add a company VAT number, open Billing settings and enter the VAT ID, then ask support to re-issue the invoice.

# Re-issued invoices
Support re-issues invoices with updated company details within 1 business day. Past invoices cannot be edited, only replaced.""",
    "Password Reset and Locked Accounts": """# Password reset
To reset a forgotten password, open the login page and choose Forgot password. A reset link is emailed and stays valid for 60 minutes. If the link expired, request a new one.

# Locked accounts
After 5 failed sign-in attempts an account locks for 15 minutes and then unlocks automatically.

# Two-factor authentication
If SMS codes do not arrive, switch to an authenticator app under Security settings. Support can disable two-factor after verifying your identity.""",
    "Single Sign-On Setup": """# SAML single sign-on
Go to Settings > Security > Single sign-on. Paste the identity provider metadata URL and save. Okta and Azure AD are supported.

# Inviting teammates
Open Settings > Team and choose Invite member. Roles are Admin, Agent and Customer. Admins manage billing and security settings.""",
    "API Rate Limits and Webhooks": """# Rate limits
The API allows 100 requests per minute per key. When exceeded it returns HTTP 429 with a Retry-After header. Use exponential backoff and honour Retry-After.

# Webhooks
Your endpoint must respond with a 2xx status within 10 seconds. A 500 error from your endpoint makes us retry up to 5 times with backoff, and then the delivery is marked failed.

# Dashboard performance
Large workspaces may load slowly. Narrow the date range and clear saved filters to speed up the dashboard.""",
    "Shipping and Delivery": """# Tracking
Tracking pages update within 48 hours of dispatch. If tracking has not moved for 7 days, contact support and we will open a courier investigation.

# Address changes
The delivery address can be changed only before the parcel ships. Reply with the new address as soon as possible.

# Damaged items
If an item arrives damaged, send a photo within 7 days and we will ship a replacement or refund you.""",
    "Data Retention": """# Data retention
Ticket data is retained for 24 months after a ticket is closed. You can request deletion of your personal data at any time and we complete it within 30 days.""",
}

TEMPLATES = [
    (
        "Charged twice for my subscription",
        "I noticed two charges for the same subscription this month. Can you refund the duplicate charge?",
        "Billing",
    ),
    (
        "Refund request for annual plan",
        "I bought the annual plan by mistake yesterday and would like a refund within the 30 day window.",
        "Billing",
    ),
    (
        "Need invoice with VAT number",
        "Could you re-issue my last invoice with our company VAT number added? Our accounting team needs it.",
        "Billing",
    ),
    (
        "Upgrade plan proration question",
        "If I upgrade from Starter to Business mid-month, how is the proration calculated on my next invoice?",
        "Billing",
    ),
    (
        "Cannot log in after password reset",
        "I reset my password but the reset link says it expired. I am locked out of my account, please help urgently.",
        "Account & Access",
    ),
    (
        "SSO setup with Okta",
        "We want to configure SAML single sign-on with Okta for our workspace. Where do I paste the metadata?",
        "Account & Access",
    ),
    (
        "Add a teammate to our workspace",
        "How do I invite a new teammate and what roles can I choose?",
        "Account & Access",
    ),
    (
        "Two factor codes not arriving",
        "My 2FA SMS codes never arrive so I cannot sign in. Can you disable it temporarily?",
        "Account & Access",
    ),
    (
        "API returns 429 too many requests",
        "Our integration started getting 429 errors from the API. What are the rate limits and how should we retry?",
        "Technical",
    ),
    (
        "Webhook deliveries failing with 500",
        "Webhook deliveries to our endpoint show failed with error 500 since this morning. Please investigate.",
        "Technical",
    ),
    (
        "Dashboard is very slow to load",
        "The dashboard takes more than 30 seconds to load since yesterday, this is blocking our team.",
        "Technical",
    ),
    (
        "Export to CSV missing columns",
        "When I export tickets to CSV the created date column is missing. Is this a bug?",
        "Technical",
    ),
    (
        "Where is my order?",
        "My order shipped 9 days ago and the tracking page has not updated. Where is my package?",
        "Shipping & Delivery",
    ),
    (
        "Wrong delivery address",
        "I entered the wrong delivery address. Can you change it before the parcel ships?",
        "Shipping & Delivery",
    ),
    (
        "Damaged item received",
        "The package arrived damaged and the item is broken. I would like a replacement or refund, this is terrible.",
        "Shipping & Delivery",
    ),
    (
        "Feature request: dark mode",
        "Would love a dark mode for the dashboard. Thanks for the great product!",
        None,
    ),
    (
        "Question about data retention",
        "How long do you keep our ticket data and can we request deletion?",
        "General",
    ),
    (
        "Thanks for the quick help",
        "Just wanted to say thank you, the support was great and fast.",
        "General",
    ),
]
AGENTS = [("Ava Martin", "ava"), ("Liam Chen", "liam"), ("Noor Rahman", "noor")]
CUSTOMERS = [
    "Jordan Blake",
    "Sofia Alvarez",
    "Mateo Rossi",
    "Hannah Weber",
    "Kenji Sato",
    "Amara Okafor",
    "Lucas Meyer",
    "Isla Campbell",
]
REPLIES = [
    "Thanks for reaching out, I'm looking into this now.",
    "Happy to help. Could you share a few more details about what you see?",
    "I've checked your account and applied a fix. Please let us know if it persists.",
]


def seed(db) -> dict:
    if db.query(Team).filter(Team.slug == SLUG).first():
        return {"created": False, "slug": SLUG}
    rnd = random.Random(7)
    team = Team(name="Acme Cloud", slug=SLUG)
    db.add(team)
    db.flush()
    pw = hash_password(DEMO_PASSWORD)
    admin = User(
        team_id=team.id,
        name="Priya Nair",
        email="admin@acme-cloud.io",
        password_hash=pw,
        role="admin",
        last_seen_at=now(),
    )
    agents = [
        User(
            team_id=team.id,
            name=n,
            email=f"{e}@acme-cloud.io",
            password_hash=pw,
            role="agent",
            last_seen_at=now() - timedelta(minutes=m),
        )
        for (n, e), m in zip(AGENTS, (2, 12, 600))
    ]
    customers = [
        User(
            team_id=team.id,
            name=n,
            email=f"{n.split()[0].lower()}@customer-mail.io",
            password_hash=pw,
            role="customer",
        )
        for n in CUSTOMERS
    ]
    db.add_all([admin, *agents, *customers])
    db.flush()
    for name, body in DOCS.items():
        d = KnowledgeDocument(
            team_id=team.id,
            name=name,
            filename=name.lower().replace(" ", "-") + ".md",
            size_bytes=len(body),
            uploaded_by=admin.id,
        )
        db.add(d)
        db.flush()
        db.commit()
        process_document(d.id, body.encode())
    base = now()
    for n in range(N_TICKETS):
        subject, desc, cat = TEMPLATES[n % len(TEMPLATES)]
        cust = customers[rnd.randrange(len(customers))]
        # ~65% in the last 30 days, ~35% in the 30 days before, so period-over-period deltas look realistic
        span = rnd.uniform(0.1, 29.5) if rnd.random() < 0.65 else rnd.uniform(30.5, 58)
        created = base - timedelta(days=span, minutes=rnd.randrange(600))
        t = Ticket(
            team_id=team.id,
            number=n + 1,
            subject=subject,
            description=desc,
            category=cat,
            customer_id=cust.id,
            created_at=created,
            updated_at=created,
            ai_status="pending",
            customer_details={"plan": rnd.choice(["Starter", "Business", "Enterprise"])},
        )
        db.add(t)
        db.flush()
        db.add(
            Message(
                team_id=team.id,
                ticket_id=t.id,
                sender_id=cust.id,
                sender_role="customer",
                body=desc,
                created_at=created,
            )
        )
        db.add(
            Activity(
                team_id=team.id,
                ticket_id=t.id,
                actor_id=cust.id,
                type="ticket_created",
                data={"number": t.number},
                created_at=created,
            )
        )
        classify_ticket(db, t, team)
        if rnd.random() < 0.18:  # a human disagreed with the AI priority
            t.priority = rnd.choice([p for p in models.PRIORITIES if p != t.ai_priority])
            t.priority_overridden = True
        roll, age_h = rnd.random(), (base - created).total_seconds() / 3600
        if roll < 0.82 and age_h > 1:
            who = rnd.choice(agents)
            t.assignee_id = who.id
            slow = rnd.random() < 0.25
            frt = timedelta(minutes=rnd.uniform(130, 400) if slow else rnd.uniform(8, 110))
            t.first_response_at = min(created + frt, base - timedelta(minutes=5))
            generate_draft(db, t, team, agent_name=who.name)
            used_ai = t.ai_draft_status == "ready" and rnd.random() < 0.7
            body = t.ai_draft if used_ai else rnd.choice(REPLIES)
            db.add(
                Message(
                    team_id=team.id,
                    ticket_id=t.id,
                    sender_id=who.id,
                    sender_role="agent",
                    body=body,
                    created_at=t.first_response_at,
                    ai_assisted=used_ai,
                    ai_edited=used_ai and rnd.random() < 0.4,
                )
            )
            if used_ai:
                t.ai_draft_status = "sent"
            db.add(
                Activity(
                    team_id=team.id,
                    ticket_id=t.id,
                    actor_id=who.id,
                    type="reply_sent",
                    data={},
                    created_at=t.first_response_at,
                )
            )
            t.status = "pending"
            if rnd.random() < 0.55 and age_h > 6:
                res = rnd.uniform(2, min(60, age_h - 1))
                t.status, t.resolved_at = "resolved", created + timedelta(hours=res)
                if rnd.random() < 0.3 and age_h > 80:
                    t.status, t.closed_at = "closed", t.resolved_at + timedelta(hours=24)
                db.add(
                    Activity(
                        team_id=team.id,
                        ticket_id=t.id,
                        actor_id=who.id,
                        type="status_changed",
                        data={"from": "pending", "to": t.status},
                        created_at=t.resolved_at,
                    )
                )
            elif rnd.random() < 0.4:
                t.status = "open"
                db.add(
                    Message(
                        team_id=team.id,
                        ticket_id=t.id,
                        sender_id=cust.id,
                        sender_role="customer",
                        body="Thanks, but I'm still seeing the same problem.",
                        created_at=t.first_response_at + timedelta(hours=2),
                    )
                )
        else:
            t.status = "open"
            if rnd.random() < 0.4:
                t.assignee_id = rnd.choice(agents).id
            generate_draft(db, t, team)
        for a in db.query(Activity).filter(
            Activity.ticket_id == t.id, Activity.type.in_(("ai_classified", "ai_draft_generated"))
        ):
            a.created_at = created + timedelta(seconds=8)
        t.updated_at = t.resolved_at or t.first_response_at or created
        db.commit()
    notify(
        db,
        team.id,
        [admin.id, agents[0].id],
        "urgent_ticket",
        "Urgent ticket #34",
        "Webhook deliveries failing with 500",
    )
    notify(
        db,
        team.id,
        [agents[0].id],
        "assigned",
        "Ticket #12 assigned to you",
        "Dashboard is very slow to load",
    )
    db.commit()
    return {"created": True, "slug": SLUG, "tickets": N_TICKETS}


if __name__ == "__main__":
    init_db()
    with SessionLocal() as s:
        out = seed(s)
    if out["created"]:
        print(f"Seeded workspace '{SLUG}' with {out['tickets']} tickets.")
        print(f"Admin:    admin@acme-cloud.io / {DEMO_PASSWORD}")
        print(f"Agent:    ava@acme-cloud.io   / {DEMO_PASSWORD}")
        print(f"Customer: jordan@customer-mail.io / {DEMO_PASSWORD}   (workspace code: {SLUG})")
    else:
        print("Demo workspace already exists; nothing to do.")
