from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, HTTPException

from .auth import Auth0Identity, current_user
from ..db.users import get_resume_profile, update_resume_profile
from ..profile_models import CompleteResumeProfile, ResumeProfile

router = APIRouter(prefix="/api/v1", tags=["Résumé profile"])
Identity = Annotated[Auth0Identity, Depends(current_user)]
@router.get("/me/resume-profile")
def read_profile(identity: Identity) -> ResumeProfile | None:
    try:
        data = get_resume_profile(identity.sub)
    except psycopg.Error as error:
        raise HTTPException(503, "Profile database unavailable.") from error
    return ResumeProfile.model_validate(data) if data is not None else None


@router.put("/me/resume-profile")
def save_profile(profile: CompleteResumeProfile, identity: Identity) -> ResumeProfile:
    try:
        updated = update_resume_profile(identity.sub, profile.model_dump(mode="json"))
    except psycopg.Error as error:
        raise HTTPException(503, "Profile database unavailable.") from error
    if not updated:
        raise HTTPException(404, "Account profile unavailable.")
    return profile




