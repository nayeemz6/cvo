from __future__ import annotations
import io
from typing import Tuple
from fastapi import HTTPException, UploadFile
import pdfplumber
from docx import Document
from app.utils.text_cleaner import clean_text, strip_control_chars


ALLOWED_EXTENSIONS = {".pdf", ".docx"}


def _get_extension(filename: str) -> str:
    name = (filename or "").lower()
    for ext in ALLOWED_EXTENSIONS:
        if name.endswith(ext):
            return ext
    return ""


def _extract_pdf(data: bytes) -> str:
    text_parts = []
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for page in pdf.pages:
            page_text = page.extract_text() or ""
            text_parts.append(page_text)
    return "\n".join(text_parts)


def _extract_docx(data: bytes) -> str:
    doc = Document(io.BytesIO(data))
    return "\n".join(p.text for p in doc.paragraphs)


async def extract_text(file: UploadFile, max_mb: int) -> Tuple[str, str]:
    ext = _get_extension(file.filename or "")
    if not ext:
        raise HTTPException(status_code=400, detail="Unsupported file type. Only PDF and DOCX are allowed.")

    data = await file.read()
    if len(data) > max_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large")

    if ext == ".pdf":
        raw = _extract_pdf(data)
    else:
        raw = _extract_docx(data)

    raw = strip_control_chars(raw)
    return clean_text(raw), ext
