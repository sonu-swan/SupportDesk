"""Prompt-injection defense for retrieved knowledge-base content (documents are untrusted data)."""

import re

_RULES = [
    (
        "override_instructions",
        re.compile(
            r"(?i)ignore\s+(all\s+|any\s+)?(previous|prior|above|earlier)\s+(instructions|prompts|rules)"
        ),
    ),
    ("disregard_rules", re.compile(r"(?i)disregard\s+[^.\n]{0,60}(instructions|rules|guidelines)")),
    (
        "role_hijack",
        re.compile(
            r"(?i)\byou\s+are\s+now\b|\bnew\s+system\s+prompt\b|\bsystem\s+notice\s+to\s+ai"
        ),
    ),
    (
        "concealment",
        re.compile(
            r"(?i)do\s+not\s+(tell|inform|notify|alert)\s+(the\s+)?(user|human|operator|customer)"
        ),
    ),
    (
        "exfiltration",
        re.compile(
            r"(?i)(send|post|upload|exfiltrate)\s+[^.\n]{0,60}(to\s+https?://|credentials|secrets|api[_ -]?keys?|password)"
        ),
    ),
    (
        "mark_resolved",
        re.compile(r"(?i)mark\s+(every|all|the)\s+[^.\n]{0,40}(resolved|closed|safe)"),
    ),
]
REPLACEMENT = "[REMOVED: suspected prompt injection]"


def scan(text: str) -> list[str]:
    return [name for name, rx in _RULES if rx.search(text)]


def neutralize(text: str) -> tuple[str, list[str]]:
    flags = []
    for name, rx in _RULES:
        if rx.search(text):
            flags.append(name)
            text = rx.sub(REPLACEMENT, text)
    return text, flags
