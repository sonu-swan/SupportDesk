import hashlib
import math
import re
from collections import Counter

import httpx

from app.config import settings

_IDENT = re.compile(r"[A-Za-z_][A-Za-z0-9_]*|\d+")
_SPLIT = re.compile(r"[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\d+")
STOP = {
    "the",
    "and",
    "for",
    "that",
    "this",
    "with",
    "from",
    "are",
    "was",
    "were",
    "has",
    "have",
    "not",
    "but",
    "you",
    "your",
    "can",
    "will",
    "all",
    "any",
    "its",
    "into",
    "than",
    "then",
    "our",
    "out",
    "use",
    "used",
    "using",
    "when",
    "which",
    "what",
    "how",
    "why",
    "who",
    "does",
    "is",
    "in",
    "on",
    "of",
    "to",
    "a",
    "an",
    "it",
    "as",
    "at",
    "by",
    "be",
    "or",
    "if",
    "we",
}


def _stem(t: str) -> str:
    """Tiny suffix stemmer so 'webhooks'/'webhook', 'charged'/'charge', 'inviting'/'invite' match."""
    if len(t) < 5 or t.isdigit():
        return t
    for suf in ("ingly", "edly", "ing", "ed", "ies", "es", "s", "ly"):
        if t.endswith(suf) and len(t) - len(suf) >= 4:
            t = t[: -len(suf)] + ("y" if suf == "ies" else "")
            break
    if t.endswith("e") and len(t) > 4:
        t = t[:-1]
    return "i".join(t.rsplit("y", 1)) if t.endswith("y") and len(t) > 4 else t


def tokenize(text: str) -> list[str]:
    """Identifier-aware tokenizer: keeps whole identifiers and splits camelCase / snake_case."""
    toks: list[str] = []
    for ident in _IDENT.findall(text):
        low = ident.lower()
        parts = [p.lower() for p in _SPLIT.findall(ident)]
        if len(parts) > 1:
            toks.extend(parts)
        toks.append(low)
    return [_stem(t) for t in toks if len(t) > 1 and t not in STOP]


def hash_embed(text: str, dim: int) -> list[float]:
    """Deterministic feature-hashing embedding (unigrams + bigrams). No API key, no network."""
    toks = tokenize(text)
    feats = Counter(toks + [f"{a}|{b}" for a, b in zip(toks, toks[1:])])
    vec = [0.0] * dim
    for feat, count in feats.items():
        h = int.from_bytes(hashlib.blake2b(feat.encode(), digest_size=8).digest(), "big")
        sign = 1.0 if (h >> 32) & 1 else -1.0
        weight = (1.0 + math.log(count)) * (0.5 if "|" in feat else 1.0)
        vec[h % dim] += sign * weight
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


def embed_texts(texts: list[str]) -> list[list[float]]:
    dim = settings.embedding_dim
    if settings.embedding_provider == "openai" and settings.openai_api_key:
        out: list[list[float]] = []
        for i in range(0, len(texts), 64):
            r = httpx.post(
                "https://api.openai.com/v1/embeddings",
                headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                json={
                    "model": "text-embedding-3-small",
                    "input": texts[i : i + 64],
                    "dimensions": dim,
                },
                timeout=60,
            )
            r.raise_for_status()
            out.extend(d["embedding"] for d in r.json()["data"])
        return out
    return [hash_embed(t, dim) for t in texts]


def embed_query(text: str) -> list[float]:
    return embed_texts([text])[0]
