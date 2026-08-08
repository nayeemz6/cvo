from __future__ import annotations
from typing import List
import httpx
from app.core.config import get_settings
from app.schemas.response_schema import JobItem


async def fetch_jobs(query: str, location: str) -> List[JobItem]:
    settings = get_settings()
    api_url = getattr(settings, "jobs_api_url", None)

    if api_url:
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                resp = await client.get(api_url, params={"query": query, "location": location})
                resp.raise_for_status()
                items = resp.json()
            return [JobItem(**item) for item in items]
        except Exception:
            pass

    return [
        JobItem(
            title=f"{query.title()} Specialist",
            company="Example Corp",
            location=location or "Remote",
            description="Sample job listing (fallback). Use a compliant job API for live data.",
            url="https://example.com/jobs/placeholder",
        )
    ]
