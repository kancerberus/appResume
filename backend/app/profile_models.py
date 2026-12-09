import re
from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


ShortText = Annotated[str, Field(min_length=1, max_length=150)]


class HistoryEntry(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: ShortText
    organization: ShortText
    start_date: str = Field(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")
    end_date: str = Field(default="", pattern=r"^([0-9]{4}-(0[1-9]|1[0-2]))?$")
    description: str = Field(default="", max_length=4000)

    @field_validator("end_date")
    @classmethod
    def check_dates(cls, end_date, info):
        if end_date and end_date < info.data.get("start_date", ""):
            raise ValueError("End date must follow the start date")
        return end_date


class Certification(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: ShortText
    issuer: str = Field(default="", max_length=150)
    date: str = Field(default="", pattern=r"^([0-9]{4}(-(0[1-9]|1[0-2]))?)?$")


class ResumeProfile(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: ShortText
    email: EmailStr
    phone: str = Field(min_length=7, max_length=40, pattern=r"^[+0-9(). xX-]+$")
    city: ShortText
    province: ShortText
    country: ShortText
    summary: str = Field(default="", max_length=4000)
    skills: list[str] = Field(default_factory=list, max_length=50)
    work: list[HistoryEntry] = Field(default_factory=list, max_length=30)
    education: list[HistoryEntry] = Field(default_factory=list, max_length=30)
    certifications: list[Certification] = Field(default_factory=list, max_length=30)
    reference: str = Field(default="", max_length=20000)

    @field_validator("skills")
    @classmethod
    def check_skills(cls, skills):
        normalized = []
        seen = set()
        for skill in skills:
            skill = " ".join(skill.split())
            if not re.fullmatch(r"[\w+#./&()-]+(?: [\w+#./&()-]+){0,5}", skill) or len(skill) > 50 or not any(c.isalnum() for c in skill) or skill.endswith("."):
                raise ValueError("Use short skill names, up to six words and 50 characters")
            if skill.casefold() in seen:
                raise ValueError("Skills must be unique")
            seen.add(skill.casefold())
            normalized.append(skill)
        return normalized




class CompleteResumeProfile(ResumeProfile):
    summary: str = Field(min_length=50, max_length=4000)
    skills: list[str] = Field(min_length=6, max_length=50)
