"""Regression check on the demo knowledge base: answerable questions must retrieve the right
document, and unanswerable ones must retrieve nothing relevant (so no draft is invented).
NOTE: a small hand-written set tuned on the demo corpus, not a held-out benchmark."""

import pytest

from app.seed import DOCS
from tests.helpers import add_staff, make_team, upload

ANSWERABLE = [
    (
        "Webhook returns 500 errors. Our webhook endpoint keeps failing with error 500 since this morning, deliveries show failed.",
        "API Rate Limits and Webhooks",
    ),
    (
        "Charged twice for my subscription. I noticed two charges for the same subscription this month. Can you refund the duplicate charge?",
        "Refund and Billing Policy",
    ),
    (
        "Where is my order? My order shipped 9 days ago and the tracking page has not updated.",
        "Shipping and Delivery",
    ),
    (
        "Dashboard is very slow to load. The dashboard takes more than 30 seconds to load since yesterday",
        "API Rate Limits and Webhooks",
    ),
    (
        "Add a teammate to our workspace. How do I invite a new teammate and what roles can I choose?",
        "Single Sign-On Setup",
    ),
    (
        "Cannot log in after password reset. I reset my password but the reset link says it expired. I am locked out",
        "Password Reset and Locked Accounts",
    ),
    (
        "Need invoice with VAT number. Could you re-issue my last invoice with our company VAT number added?",
        "Invoices and VAT",
    ),
    (
        "Question about data retention. How long do you keep our ticket data and can we request deletion?",
        "Data Retention",
    ),
]
UNANSWERABLE = [
    "Feature request: dark mode. Would love a dark mode for the dashboard. Thanks for the great product!",
    "Thanks for the quick help. Just wanted to say thank you, the support was great and fast.",
    "Export to CSV missing columns. When I export tickets to CSV the created date column is missing. Is this a bug?",
]


@pytest.fixture
def kb(client):
    slug, admin, _ = make_team(client)
    _, agent = add_staff(client, admin, "agent@acme.io")
    for name, body in DOCS.items():
        upload(client, agent, name.lower().replace(" ", "-") + ".md", body.encode())
    return agent


def _relevant(client, agent, q):
    hits = client.post("/knowledge/search", headers=agent, json={"query": q, "k": 4}).json()["hits"]
    return [h for h in hits if h["relevant"] and not h["flags"]]


@pytest.mark.parametrize("query,expected", ANSWERABLE)
def test_answerable_questions_find_the_right_document(client, kb, query, expected):
    hits = _relevant(client, kb, query)
    assert hits and hits[0]["document"].lower().replace(" ", "-") == expected.lower().replace(
        " ", "-"
    ), [h["document"] for h in hits]


@pytest.mark.parametrize("query", UNANSWERABLE)
def test_unanswerable_questions_retrieve_nothing_relevant(client, kb, query):
    assert _relevant(client, kb, query) == []
