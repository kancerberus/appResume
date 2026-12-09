from datetime import datetime
from typing import Literal
from uuid import UUID

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, TypeAdapter, ValidationError, field_validator, model_validator

from ..db import applications
from .auth import Auth0Identity, current_user
from .resumes import MAX_TITLE_AND_COMPANY_LENGTH, GeneratedCoverLetter, GeneratedResume
from .templates import DocumentTemplate

router = APIRouter(prefix="/api/v1/job-applications")
posting_url = TypeAdapter(HttpUrl)


class ApplicationDetails(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=250)
    company: str = Field(min_length=1, max_length=250)
    url: str = Field(default="", max_length=2000)
    description: str = Field(min_length=1, max_length=20000)
    resume: GeneratedResume | None = None
    letter: GeneratedCoverLetter | None = None

    @field_validator("url")
    @classmethod
    def validate_url(cls, value: str) -> str:
        if value:
            try:
                posting_url.validate_python(value)
            except ValidationError as error:
                raise ValueError("Enter an HTTP or HTTPS job posting URL.") from error
        return value

    @model_validator(mode="after")
    def require_document(self):
        if self.resume is None and self.letter is None:
            raise ValueError("Create at least one document before saving.")
        return self


class ApplicationInput(ApplicationDetails):
    title: str = Field(min_length=1, max_length=MAX_TITLE_AND_COMPANY_LENGTH)
    company: str = Field(min_length=1, max_length=MAX_TITLE_AND_COMPANY_LENGTH)
    template_slug: str = Field(min_length=1, max_length=100)


class SavedApplication(ApplicationDetails):
    id: UUID
    saved: datetime
    template: DocumentTemplate
    documents: list[Literal["Resume", "Cover letter"]]


def to_response(row: dict) -> SavedApplication:
    documents = [kind for kind, field in (("Resume", "resume"), ("Cover letter", "letter")) if row.get(field) is not None]
    return SavedApplication.model_validate(dict(row, documents=documents))


@router.get("", response_model=list[SavedApplication])
def list_saved_applications(identity: Auth0Identity = Depends(current_user)) -> list[SavedApplication]:
    try:
        rows = applications.list_applications(identity.sub)
    except psycopg.Error as error:
        raise HTTPException(503, "Saved applications are unavailable.") from error
    return [to_response(row) for row in rows]


@router.put("/{application_id}", response_model=SavedApplication)
def save_application(application_id: UUID, application: ApplicationInput, identity: Auth0Identity = Depends(current_user)) -> SavedApplication:
    try:
        row = applications.save_application(
            identity.sub, application_id, application.template_slug,
            application.model_dump(mode="json", exclude={"template_slug"}),
        )
    except psycopg.Error as error:
        raise HTTPException(503, "Unable to save the application. Please try again.") from error
    if row is None:
        raise HTTPException(409, "The account or selected template is unavailable.")
    return to_response(row)


class ResumeUpdate(GeneratedResume):
    template_slug: str | None = Field(default=None, min_length=1, max_length=100)


@router.patch("/{application_id}/resume", response_model=SavedApplication)
def update_application_resume(
    application_id: UUID, resume: ResumeUpdate, identity: Auth0Identity = Depends(current_user)
) -> SavedApplication:
    try:
        row = applications.update_resume(
            identity.sub, application_id, resume.model_dump(mode="json", exclude={"template_slug"}),
            template_slug=resume.template_slug,
        )
    except applications.TemplateUnavailable as error:
        raise HTTPException(409, "The selected template is unavailable.") from error
    except psycopg.Error as error:
        raise HTTPException(503, "Unable to save the resume. Please try again.") from error
    if row is None:
        raise HTTPException(404, "The saved resume is unavailable.")
    return to_response(row)
