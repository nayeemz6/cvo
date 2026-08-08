import re
from typing import Iterable
from pydantic import EmailStr


_email_re = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def has_email(text: str) -> bool:
    return bool(_email_re.search(text or ""))


def normalize_sections(text: str) -> set[str]:
    lines = [line.strip().lower() for line in (text or "").split("\n")]
    return {line for line in lines if line and len(line) <= 40}


def has_hallucinated_sections(input_text: str, output_text: str, allowed: Iterable[str]) -> bool:
    if not output_text:
        return True
    output_sections = normalize_sections(output_text)
    allowed_set = {a.strip().lower() for a in allowed if a}
    for section in output_sections:
        if section in {"experience", "education", "skills", "projects", "certifications", "summary"}:
            if section not in allowed_set:
                return True
    return False


def safe_email(value: str | None) -> str | None:
    if not value:
        return None
    try:
        EmailStr.validate(value)
        return value
    except Exception:
        return None
