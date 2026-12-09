import os
from functools import lru_cache
from typing import Annotated
from uuid import UUID

import jwt
import psycopg
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from ..db.users import ensure_user

router = APIRouter(prefix="/api/v1", tags=["Authentication"])
bearer_scheme = HTTPBearer(auto_error=False)


class Auth0Identity(BaseModel):
    sub: str


class UserProfile(Auth0Identity):
    id: UUID


def unauthorized(detail: str) -> HTTPException:
    return HTTPException(401, detail, headers={"WWW-Authenticate": "Bearer"})


@lru_cache(maxsize=1)
def auth0_keys(issuer: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{issuer}.well-known/jwks.json", timeout=5)


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> Auth0Identity:
    if credentials is None:
        raise unauthorized("Access token required")

    domain = os.getenv("AUTH0_DOMAIN")
    audience = os.getenv("AUTH0_AUDIENCE")
    if not domain or not audience:
        raise HTTPException(503, "Auth0 configuration unavailable")

    issuer = f"https://{domain}/"
    token = credentials.credentials
    try:
        header = jwt.get_unverified_header(token)
        if header.get("alg") != "RS256":
            raise unauthorized("Invalid access token")

        key = auth0_keys(issuer).get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            key.key,
            algorithms=["RS256"],
            issuer=issuer,
            audience=audience,
            options={"require": ["sub", "iss", "aud", "exp"]},
        )
    except jwt.PyJWKClientConnectionError as error:
        raise HTTPException(503, "Auth0 signing keys unavailable") from error
    except (jwt.InvalidTokenError, jwt.PyJWKClientError) as error:
        raise unauthorized("Invalid or expired access token") from error

    subject = claims["sub"]
    if not subject or subject.endswith("@clients") or claims.get("gty") == "client-credentials":
        raise unauthorized("User access token required")
    return Auth0Identity(sub=subject)


@router.get("/me", responses={401: {"description": "Invalid or missing access token"}})
def me(identity: Annotated[Auth0Identity, Depends(current_user)]) -> Auth0Identity:
    return identity


@router.put("/me", responses={401: {"description": "Invalid or missing access token"}})
def ensure_profile(identity: Annotated[Auth0Identity, Depends(current_user)]) -> UserProfile:
    try:
        profile_id = ensure_user(identity.sub)
    except psycopg.OperationalError as error:
        raise HTTPException(503, "Profile database unavailable") from error

    return UserProfile(id=profile_id, sub=identity.sub)


