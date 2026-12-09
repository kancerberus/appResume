import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from ..ai.cover_letter import CoverLetter, write_cover_letter
from ..ai.resume_tailoring import TailoredResume, tailor_resume
from ..db.users import get_resume_profile
from ..profile_models import CompleteResumeProfile, HistoryEntry, ResumeProfile
from .auth import Auth0Identity, current_user

router = APIRouter(prefix="/api/v1")
MAX_TITLE_AND_COMPANY_LENGTH = 120


class ResumeRequest(BaseModel):
    job_title: str = Field(min_length=1, max_length=MAX_TITLE_AND_COMPANY_LENGTH)
    company: str = Field(min_length=1, max_length=MAX_TITLE_AND_COMPANY_LENGTH)
    job_description: str = Field(min_length=1, max_length=10_000)

    model_config = ConfigDict(str_strip_whitespace=True)


class GeneratedResume(TailoredResume):
    source: str
    profile: ResumeProfile


def format_history(entry: HistoryEntry) -> str:
    dates = f"{entry.start_date} – {entry.end_date or 'Present'}"
    return "\n".join(filter(None, [f"{entry.title} · {entry.organization} · {dates}", entry.description]))


def professional_content(profile: ResumeProfile) -> str:
    sections = {
        "Professional summary": profile.summary,
        "Skills": ", ".join(profile.skills),
        "Work history": "\n\n".join(map(format_history, profile.work)),
        "Education": "\n\n".join(map(format_history, profile.education)),
        "Certifications & Training": "\n".join(
            " · ".join(filter(None, [entry.title, entry.issuer, entry.date])) for entry in profile.certifications
        ),
    }
    return "\n\n".join(f"{title}\n{content}" for title, content in sections.items() if content)


class GeneratedCoverLetter(CoverLetter):
    profile: ResumeProfile


def load_complete_profile(identity: Auth0Identity) -> CompleteResumeProfile:
    try:
        data = get_resume_profile(identity.sub)
    except psycopg.Error as error:
        raise HTTPException(503, "Profile database unavailable.") from error
    try:
        return CompleteResumeProfile.model_validate(data)
    except ValidationError as error:
        raise HTTPException(
            409, "Save a summary of at least 50 characters and six distinct skills in Profile."
        ) from error


@router.post("/resumes/generate", response_model=GeneratedResume)
def generate_resume(request: ResumeRequest, identity: Auth0Identity = Depends(current_user)) -> GeneratedResume:
    profile = load_complete_profile(identity)
    content = professional_content(profile)

    # Bound the prompt input while keeping the full profile in the preview.
    tailored = tailor_resume(resume_text=content[:20000], **request.model_dump())
    location = ", ".join([profile.city, profile.province, profile.country])
    source = f"{profile.name}\n{profile.email} · {profile.phone}\n{location}\n\n{content}"
    return GeneratedResume(**tailored.model_dump(), source=source, profile=profile.model_copy(update={"reference": ""}))

@router.post("/cover-letters/generate", response_model=GeneratedCoverLetter)
def generate_cover_letter(request: ResumeRequest, identity: Auth0Identity = Depends(current_user)) -> GeneratedCoverLetter:
    profile = load_complete_profile(identity)
    letter = write_cover_letter(resume_text=professional_content(profile)[:20000], **request.model_dump())
    return GeneratedCoverLetter(body=letter.body, profile=profile.model_copy(update={"reference": ""}))
