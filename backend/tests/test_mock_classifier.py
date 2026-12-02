"""Sanity check for the key-free mock classifier against the demo tickets.

NOTE: the keyword lists were tuned on these same 18 demo tickets, so this guards against regressions
(for example, the stemming bug where unstemmed keywords silently stopped matching). It is NOT a
measure of accuracy on real customer tickets. Use LLM_PROVIDER=openai|anthropic for that.
"""

import pytest

from app.ai.provider import MockProvider
from app.models import DEFAULT_CATEGORIES
from app.seed import TEMPLATES

CASES = [(s, d, c) for s, d, c in TEMPLATES if c is not None]


@pytest.mark.parametrize("subject,description,category", CASES)
def test_mock_classifier_matches_demo_categories(subject, description, category):
    assert MockProvider().classify(subject, description, DEFAULT_CATEGORIES)["category"] == category


def test_priority_and_sentiment_signals():
    m = MockProvider()
    urgent = m.classify(
        "Charged twice",
        "I was charged twice, this is urgent, refund immediately.",
        DEFAULT_CATEGORIES,
    )
    assert urgent["priority"] == "urgent" and urgent["category"] == "Billing"
    angry = m.classify(
        "Broken again", "This is terrible and unacceptable, still broken again.", DEFAULT_CATEGORIES
    )
    assert angry["sentiment"] == "negative"
    happy = m.classify("Thanks", "Thank you, the support was great and fast.", DEFAULT_CATEGORIES)
    assert happy["sentiment"] == "positive" and happy["priority"] == "low"
