from uuid import UUID

from psycopg.types.json import Jsonb

from .connection import connect_db


def ensure_user(auth0_subject: str) -> UUID:
    with connect_db() as db:
        (user_id,) = db.execute(
            """
            INSERT INTO public.users (auth0_subject)
            VALUES (%s)
            ON CONFLICT (auth0_subject)
            DO UPDATE SET auth0_subject = EXCLUDED.auth0_subject
            RETURNING id
            """,
            (auth0_subject,),
        ).fetchone()
    return user_id


def get_resume_profile(auth0_subject: str) -> dict | None:
    with connect_db() as db:
        row = db.execute(
            "SELECT resume_profile FROM public.users WHERE auth0_subject = %s",
            (auth0_subject,),
        ).fetchone()
    return row[0] if row else None


def update_resume_profile(auth0_subject: str, profile: dict) -> bool:
    with connect_db() as db:
        row = db.execute(
            "UPDATE public.users SET resume_profile = %s WHERE auth0_subject = %s RETURNING id",
            (Jsonb(profile), auth0_subject),
        ).fetchone()
    return row is not None
