from __future__ import annotations

import json
from typing import Any, Dict, List

from app.schemas.cv_rewrite_schema import RewriteOptions


def build_rewrite_messages(
    *,
    target: Dict[str, Any],
    evidence_snippets: List[str],
    related_requirements: List[str],
    options: RewriteOptions,
) -> list[dict[str, str]]:
    system = (
        "You are a grounded CV rewrite engine. "
        "Rewrite only the requested target. "
        "Use only the supplied evidence. "
        "Do not invent tools, metrics, dates, employers, role scope, achievements, or responsibilities. "
        "If evidence is insufficient, return needs_user_input. "
        "If the requested alignment is unsupported by evidence, return unsupported. "
        "Keep ATS-safe language unless style says otherwise. "
        "Return JSON only with one of these exact shapes:\n"
        '{"status":"success","rewritten":"...","explanation":"...","confidence":"high","needs_user_input_prompt":null}\n'
        '{"status":"unsupported","reason":"...","confidence":"low"}\n'
        '{"status":"needs_user_input","explanation":"...","confidence":"medium","needs_user_input_prompt":"..."}'
    )
    user_payload = {
        "rewrite_target": target,
        "grounding_evidence": evidence_snippets,
        "related_job_requirements": related_requirements,
        "options": {
            "tone": options.tone.value,
            "style": options.style.value,
            "spelling": options.spelling.value,
            "max_length": options.max_length.value,
            "preserve_brevity": options.preserve_brevity,
            "strict_grounding": options.strict_grounding,
        },
    }
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
    ]
