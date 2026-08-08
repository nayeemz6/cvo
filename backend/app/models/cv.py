from typing import Optional
from sqlmodel import SQLModel, Field


class CV(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: Optional[int] = Field(default=None, index=True)
    raw_text: str
    optimized_text: Optional[str] = None
