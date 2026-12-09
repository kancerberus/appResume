import os
import re

from fastapi import APIRouter, Body, Depends, HTTPException, Query

from ..job_search import adzuna, careerbeacon
from ..job_search.locations import PROVINCES
from ..job_search.models import JobListing
from .auth import current_user

router = APIRouter(prefix="/api/v1", tags=["Jobs"])
PROVIDERS = {"adzuna": adzuna.search, "careerbeacon": careerbeacon.search}


@router.get("/jobs", dependencies=[Depends(current_user)])
def search_jobs(
    keyword: str = Query(min_length=1, max_length=100),
    location: str = Query(min_length=1, max_length=100),
    employment_type: str = "full-time",
    page_number: int = Query(default=1, ge=1, le=10),
    max_days_old: int | None = Query(default=None, ge=0, le=365),
) -> list[JobListing]:
    city, separator, province = location.rpartition(",")
    city, region = city.strip(), province.strip()
    if not keyword.strip() or not separator or not all(re.fullmatch(r"[\w .'’-]+", part) for part in (city, region)):
        raise HTTPException(422, "Enter a job title and a location such as Dieppe, NB or Dieppe, Westmorland.")
    if employment_type not in {"all", "full-time", "part-time"}:
        raise HTTPException(422, "Select an employment type.")

    for source, provider in PROVIDERS.items():
        if provider_enabled(source):
            if source == "careerbeacon":
                region = region.upper()
                if region not in PROVINCES:
                    raise HTTPException(422, "Enter a city and province code such as Dieppe, NB.")
            return provider(keyword.strip(), f"{city}, {region}", employment_type, page_number, max_days_old)

    raise HTTPException(503, "Job search is currently unavailable.")


def provider_enabled(source: str) -> bool:
    return os.getenv(f"{source.upper()}_ENABLED", "false").strip().lower() in {"true", "1", "yes"}


@router.get("/jobs/careerbeacon/description", dependencies=[Depends(current_user)])
def careerbeacon_description(url: str = Query(max_length=2_000)) -> dict[str, str]:
    if not provider_enabled("careerbeacon"):
        raise HTTPException(503, "CareerBeacon is currently unavailable.")
    return {"description": careerbeacon.fetch_description(url)}


@router.post("/jobs/adzuna/description", dependencies=[Depends(current_user)])
def adzuna_description(url: str = Body(embed=True, max_length=2_000)) -> dict[str, str]:
    if not provider_enabled("adzuna"):
        raise HTTPException(503, "Adzuna is currently unavailable.")
    return adzuna.fetch_posting_details(url)
