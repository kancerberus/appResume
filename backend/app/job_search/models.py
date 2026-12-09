from datetime import date

from pydantic import BaseModel


class JobListing(BaseModel):
    source: str
    description: str = ""
    title: str
    company: str
    location: str
    url: str
    days_old: int | None
    employment_type: str | None = None
    posted_date: date | None = None
    salary_text: str | None = None
    salary_min: float | None = None
    salary_max: float | None = None
    salary_currency: str | None = None
