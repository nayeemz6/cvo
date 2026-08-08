from __future__ import annotations
import hashlib
import re
from collections import Counter
from typing import Dict, List
import asyncio

try:
    import redis.asyncio as redis
except Exception:
    redis = None

from app.core.config import get_settings
from app.utils.text_cleaner import clean_text


_stopwords = {
    "the", "and", "with", "for", "to", "of", "in", "on", "a", "an", "as", "is", "are", "be",
    "by", "or", "from", "this", "that", "you", "your", "our", "we", "us", "at", "will",
}


_word_re = re.compile(r"[A-Za-z][A-Za-z0-9+.#-]{1,}")


def _keywords(text: str, top_n: int = 20) -> List[str]:
    words = [w.lower() for w in _word_re.findall(text or "")]
    words = [w for w in words if w not in _stopwords and len(w) > 2]
    counts = Counter(words)
    return [w for w, _ in counts.most_common(top_n)]


def _paragraph_lengths(text: str) -> List[int]:
    paragraphs = [p.strip() for p in (text or "").split("\n\n") if p.strip()]
    return [len(p) for p in paragraphs]


def _score(cv_text: str, job_description: str) -> Dict[str, object]:
    cv_text = clean_text(cv_text)
    job_description = clean_text(job_description)

    keywords = _keywords(job_description, top_n=25)
    cv_words = set([w.lower() for w in _word_re.findall(cv_text)])

    matched = [k for k in keywords if k in cv_words]
    missing = [k for k in keywords if k not in cv_words]

    match_pct = 0.0
    if keywords:
        match_pct = (len(matched) / len(keywords)) * 100.0

    score = 70
    score += int(match_pct * 0.3)

    suggestions = []
    if not re.search(r"\d", cv_text):
        score -= 10
        suggestions.append("Add measurable outcomes (numbers, percentages, or time saved)")

    avg_para = 0
    lengths = _paragraph_lengths(cv_text)
    if lengths:
        avg_para = sum(lengths) / len(lengths)
    if avg_para > 400:
        score -= 8
        suggestions.append("Break long paragraphs into bullets for readability")

    if len(missing) > 8:
        score -= 8
        suggestions.append("Address key job keywords where relevant")

    score = max(0, min(100, score))

    return {
        "score": score,
        "keyword_match_percentage": round(match_pct, 2),
        "matched_keywords": matched,
        "missing_keywords": missing,
        "suggestions": suggestions,
    }


async def ats_score(cv_text: str, job_description: str) -> Dict[str, object]:
    settings = get_settings()
    cache_key = hashlib.sha256(f"{cv_text}||{job_description}".encode("utf-8")).hexdigest()

    if settings.redis_url and redis:
        try:
            client = redis.from_url(settings.redis_url, encoding="utf-8", decode_responses=True)
            cached = await client.get(cache_key)
            if cached:
                await client.close()
                return json.loads(cached)
        except Exception:
            pass

    result = _score(cv_text, job_description)

    if settings.redis_url and redis:
        try:
            client = redis.from_url(settings.redis_url, encoding="utf-8", decode_responses=True)
            await client.setex(cache_key, 3600, json.dumps(result))
            await client.close()
        except Exception:
            pass

    await asyncio.sleep(0)
    return result

import json  # noqa: E402
