from __future__ import annotations
import re
from typing import List


_skill_map = {
    "python": ["python"],
    "fastapi": ["fastapi", "api", "rest"],
    "sql": ["sql", "postgres", "mysql", "database"],
    "aws": ["aws", "lambda", "s3", "ec2"],
    "docker": ["docker", "container"],
    "kubernetes": ["kubernetes", "k8s"],
    "javascript": ["javascript", "typescript", "node"],
    "react": ["react"],
    "data analysis": ["pandas", "numpy", "analysis"],
}


def suggest_skills(cv_text: str, job_description: str | None = None) -> List[str]:
    text = f"{cv_text}\n{job_description or ''}".lower()
    suggested = []
    for skill, keywords in _skill_map.items():
        if any(re.search(rf"\\b{re.escape(k)}\\b", text) for k in keywords):
            suggested.append(skill)
    return sorted(set(suggested))
