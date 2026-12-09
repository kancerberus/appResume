from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI

from .api.templates import router as templates_router
from .api.applications import router as applications_router
from .api.auth import router as auth_router
from .api.health import router as health_router
from .api.jobs import router as jobs_router
from .api.resumes import router as resumes_router
from .api.resume_profile import router as resume_profile_router
from .api.resume_import import router as resume_import_router

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

app = FastAPI(title="appResume API")
app.include_router(auth_router)
app.include_router(jobs_router)
app.include_router(resumes_router)
app.include_router(resume_profile_router)
app.include_router(resume_import_router)
app.include_router(health_router)
app.include_router(templates_router)
app.include_router(applications_router)
