from __future__ import annotations
from groq import Groq
from app.core.config import get_settings
from app.utils.text_cleaner import clean_text


def _groq_client() -> Groq:
    settings = get_settings()
    return Groq(api_key=settings.groq_api_key)


def _closing_name(full_name: str | None) -> str:
    if full_name:
        return full_name.strip()
    return "Candidate"


def _length_instruction(length: str) -> str:
    if length == "short":
        return "Keep the cover letter concise at roughly 180 to 230 words."
    if length == "detailed":
        return "Write a fuller cover letter at roughly 320 to 420 words."
    return "Keep the cover letter at a standard professional length of roughly 240 to 320 words."


async def generate_cover_letter(
    cv_text: str,
    job_description: str,
    tone: str,
    full_name: str | None = None,
    *,
    length: str = "standard",
    target_role: str | None = None,
    company_name: str | None = None,
    requirement_context: str | None = None,
) -> str:
    settings = get_settings()
    cv_text = clean_text(cv_text)
    job_description = clean_text(job_description)
    requirement_context = clean_text(requirement_context or "")

    if not settings.groq_api_key:
        return (
            f"Dear Hiring Manager,\n\n"
            f"I am interested in the {target_role or 'role described'}. My background aligns with the requirements, "
            f"including relevant skills and recent projects. I focus on clear communication, "
            f"measurable outcomes, and collaborative delivery.\n\n"
            f"I would welcome the opportunity to discuss how I can contribute.\n\n"
            f"Sincerely,\n{_closing_name(full_name)}"
        )

    system = (
        "You are a cover letter assistant. Use ONLY the provided CV text and structured job context. "
        "Do not invent achievements, employers, or dates. Tailor to the job description. "
        "Avoid generic filler and avoid copying the job description verbatim. "
        "Return only the cover letter text. End the letter with the provided full name if available."
    )

    user = (
        f"CV TEXT:\n{cv_text}\n\n"
        f"JOB DESCRIPTION:\n{job_description}\n\n"
        f"TARGET ROLE: {target_role or ''}\n"
        f"COMPANY NAME: {company_name or ''}\n"
        f"JOB REQUIREMENT CONTEXT:\n{requirement_context or ''}\n\n"
        f"TONE: {tone}\n"
        f"LENGTH: {length}\n"
        f"{_length_instruction(length)}\n"
        f"FULL NAME: {full_name or ''}"
    )

    client = _groq_client()
    completion = client.chat.completions.create(
        model=settings.groq_model,
        messages=[
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        temperature=0.3,
        max_completion_tokens=800,
        top_p=1,
        stream=False,
    )
    return completion.choices[0].message.content.strip()
