from __future__ import annotations

import re
from typing import Iterable, List, Sequence

MONTH_PATTERN = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*"
DATE_RANGE_RE = re.compile(
    rf"(?i)\b({MONTH_PATTERN}\s+\d{{4}}|\d{{1,2}}/\d{{4}}|\d{{4}})\s*(?:-|to|–|—)\s*(present|current|now|{MONTH_PATTERN}\s+\d{{4}}|\d{{1,2}}/\d{{4}}|\d{{4}})\b"
)
SINGLE_DATE_RE = re.compile(rf"(?i)\b({MONTH_PATTERN}\s+\d{{4}}|\d{{1,2}}/\d{{4}}|\d{{4}})\b")
EMAIL_RE = re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.I)
PHONE_RE = re.compile(r"(?:(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{3,4})")
URL_RE = re.compile(r"https?://\S+|www\.\S+", re.I)
LINKEDIN_RE = re.compile(r"linkedin\.com/\S+", re.I)
GITHUB_RE = re.compile(r"github\.com/\S+", re.I)

ACTION_VERBS = {
    "built",
    "created",
    "delivered",
    "developed",
    "designed",
    "led",
    "managed",
    "implemented",
    "improved",
    "reduced",
    "increased",
    "optimized",
    "analyzed",
    "supported",
    "collaborated",
    "launched",
    "automated",
    "streamlined",
    "coordinated",
    "mentored",
    "owned",
    "produced",
    "drove",
    "executed",
    "resolved",
    "enhanced",
    "monitored",
    "reported",
    "evaluated",
}

SOFT_SKILLS = {
    "communication",
    "leadership",
    "stakeholder management",
    "collaboration",
    "problem solving",
    "analytical thinking",
    "teamwork",
    "presentation",
    "planning",
    "organization",
    "adaptability",
    "time management",
    "attention to detail",
    "mentoring",
    "customer service",
    "negotiation",
}

TECH_CATALOG = {
    "languages": {
        "python",
        "javascript",
        "typescript",
        "java",
        "c#",
        "c++",
        "go",
        "rust",
        "php",
        "ruby",
        "sql",
        "r",
        "scala",
        "kotlin",
        "swift",
        "html",
        "css",
    },
    "frameworks": {
        "react",
        "next.js",
        "nextjs",
        "angular",
        "vue",
        "node.js",
        "nodejs",
        "express",
        "fastapi",
        "django",
        "flask",
        "spring",
        "laravel",
        "tailwind",
        "bootstrap",
        "pandas",
        "numpy",
        "scikit-learn",
        "tensorflow",
        "pytorch",
        "spark",
    },
    "databases": {
        "postgresql",
        "postgres",
        "mysql",
        "mongodb",
        "sql server",
        "sqlite",
        "redis",
        "oracle",
        "dynamodb",
        "firebase",
        "bigquery",
    },
    "cloud": {"aws", "azure", "gcp", "google cloud", "docker", "kubernetes", "terraform"},
    "tools": {
        "excel",
        "power bi",
        "tableau",
        "jira",
        "confluence",
        "git",
        "github",
        "gitlab",
        "figma",
        "postman",
        "airflow",
        "snowflake",
        "looker",
        "sap",
        "salesforce",
        "hubspot",
        "powerpoint",
    },
}

CERTIFICATION_TERMS = {
    "aws certified",
    "azure certification",
    "pmp",
    "scrum master",
    "csm",
    "google analytics",
    "salesforce certified",
    "cissp",
    "comptia",
    "microsoft certified",
}

INDUSTRY_TERMS = {
    "technology": {"software", "saas", "platform", "engineering", "developer", "application", "cloud"},
    "finance": {"finance", "banking", "fintech", "investment", "accounting"},
    "healthcare": {"healthcare", "clinical", "patient", "medical", "hospital"},
    "education": {"education", "student", "curriculum", "school", "learning"},
    "retail": {"retail", "e-commerce", "ecommerce", "customer", "merchandising"},
    "consulting": {"consulting", "advisory", "client services"},
    "marketing": {"marketing", "campaign", "brand", "seo", "content"},
    "operations": {"operations", "supply chain", "logistics", "procurement"},
}

ROLE_KEYWORDS = {
    "data analyst": {"sql", "python", "power bi", "tableau", "excel", "dashboard", "analytics"},
    "data scientist": {"python", "machine learning", "statistics", "pandas", "scikit-learn", "sql"},
    "software engineer": {"python", "java", "javascript", "typescript", "api", "git"},
    "backend engineer": {"python", "java", "node.js", "sql", "api", "postgresql"},
    "frontend engineer": {"javascript", "typescript", "react", "css", "html"},
    "full stack developer": {"javascript", "typescript", "react", "node.js", "sql"},
    "project manager": {"jira", "stakeholder management", "planning", "delivery", "reporting"},
    "business analyst": {"requirements gathering", "stakeholder management", "process mapping", "excel"},
    "marketing manager": {"seo", "campaign management", "analytics", "content strategy"},
}


def unique_preserve(items: Iterable[str]) -> List[str]:
    seen: set[str] = set()
    output: List[str] = []
    for item in items:
        value = clean_item(item)
        if not value:
            continue
        key = value.casefold()
        if key in seen:
            continue
        seen.add(key)
        output.append(value)
    return output


def clean_item(value: str | None) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value)).strip(" \t\r\n-•|,;")


def split_lines(text: str | None) -> List[str]:
    if not text:
        return []
    return [clean_item(line) for line in re.split(r"\r?\n+", text) if clean_item(line)]


def split_inline_items(text: str | None) -> List[str]:
    if not text:
        return []
    return [clean_item(part) for part in re.split(r"\s*[|,/;]\s*|\s{2,}", text) if clean_item(part)]


def split_bullets(text: str | list[str] | None) -> List[str]:
    if not text:
        return []
    if isinstance(text, list):
        return unique_preserve([clean_item(item) for item in text])
    items: List[str] = []
    current = ""
    for raw_line in re.split(r"\r?\n", text):
        line = raw_line.strip()
        if not line:
            continue
        is_new_bullet = bool(re.match(r"^(?:[-•\u2022]\s*|\u25cf\s*)", line))
        normalized = re.sub(r"^(?:[-•\u2022]\s*|\u25cf\s*)", "", line).strip()
        if is_new_bullet:
            if current:
                items.append(clean_item(current))
            current = normalized
        else:
            if current:
                current = f"{current} {normalized}".strip()
            else:
                current = normalized
    if current:
        items.append(clean_item(current))
    return unique_preserve(items)


def sentence_split(text: str | None) -> List[str]:
    if not text:
        return []
    parts = re.split(r"(?<=[.!?])\s+", text.strip())
    return [clean_item(part) for part in parts if clean_item(part)]


def contains_metric(text: str | None) -> bool:
    if not text:
        return False
    return bool(re.search(r"\b\d+(?:[.,]\d+)?%?\b", text))


def extract_known_terms(text: str | None, groups: Sequence[str] | None = None) -> dict[str, List[str]]:
    normalized = (text or "").lower()
    result: dict[str, List[str]] = {}
    for group_name, terms in TECH_CATALOG.items():
        if groups and group_name not in groups:
            continue
        matched = []
        for term in sorted(terms, key=len, reverse=True):
            if re.search(rf"(?<!\w){re.escape(term.lower())}(?!\w)", normalized):
                matched.append(term)
        result[group_name] = unique_preserve(matched)
    return result


def infer_industry(text: str | None) -> str | None:
    normalized = (text or "").lower()
    best_label = None
    best_score = 0
    for label, terms in INDUSTRY_TERMS.items():
        score = sum(1 for term in terms if term in normalized)
        if score > best_score:
            best_label = label.title()
            best_score = score
    return best_label


def infer_role_terms(role_text: str | None) -> List[str]:
    normalized = (role_text or "").lower()
    for role, terms in ROLE_KEYWORDS.items():
        if role in normalized:
            return unique_preserve(sorted(terms))
    return []


def detect_date_range(text: str | None) -> tuple[str | None, str | None, bool]:
    if not text:
        return None, None, False
    match = DATE_RANGE_RE.search(text)
    if match:
        start = clean_item(match.group(1))
        end = clean_item(match.group(2))
        if end.lower() in {"present", "current", "now"}:
            return start, None, True
        return start, end, False
    singles = SINGLE_DATE_RE.findall(text)
    if len(singles) >= 2:
        return clean_item(singles[0]), clean_item(singles[1]), False
    if len(singles) == 1:
        return clean_item(singles[0]), None, False
    return None, None, False


def extract_emails(text: str | None) -> List[str]:
    return unique_preserve(EMAIL_RE.findall(text or ""))


def extract_urls(text: str | None) -> List[str]:
    return unique_preserve(URL_RE.findall(text or ""))


def extract_phone(text: str | None) -> str | None:
    for match in PHONE_RE.findall(text or ""):
        candidate = clean_item(match)
        digits = re.sub(r"\D", "", candidate)
        if len(digits) >= 7:
            return candidate
    return None


def find_first_matching(lines: Sequence[str], predicate) -> str | None:
    for line in lines:
        if predicate(line):
            return line
    return None
