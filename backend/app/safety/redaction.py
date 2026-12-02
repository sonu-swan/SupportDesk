"""Secrets redaction applied to retrieved text."""

import re

_PATTERNS = [
    ("aws_key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("github_token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b")),
    ("api_key", re.compile(r"\bsk-[A-Za-z0-9_\-]{20,}\b")),
    ("bearer", re.compile(r"(?i)\bBearer\s+[A-Za-z0-9\-._~+/]{20,}=*")),
    ("jwt", re.compile(r"\beyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\b")),
    (
        "private_key",
        re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----"),
    ),
    (
        "password",
        re.compile(r"(?i)\b(password|passwd|secret|api[_-]?key)\s*[:=]\s*['\"]?[^\s'\"]{6,}"),
    ),
]


def redact(text: str) -> tuple[str, int]:
    count = 0
    for name, rx in _PATTERNS:

        def _sub(m, _name=name):
            nonlocal count
            count += 1
            return (
                f"{m.group(1)}=[REDACTED:{_name}]" if _name == "password" else f"[REDACTED:{_name}]"
            )

        text = rx.sub(_sub, text)
    return text, count
