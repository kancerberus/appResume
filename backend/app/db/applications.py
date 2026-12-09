from uuid import UUID

from psycopg.types.json import Jsonb

from .connection import connect_db


def list_applications(subject: str) -> list[dict]:
    with connect_db() as db:
        rows = db.execute(
            """
            SELECT a.id, a.saved_at, a.details
            FROM public.job_applications a
            JOIN public.users u ON u.id = a.user_id
            WHERE u.auth0_subject = %s
            ORDER BY a.saved_at DESC, a.id
            """,
            (subject,),
        ).fetchall()
    return [dict(details, id=identifier, saved=saved_at) for identifier, saved_at, details in rows]


def save_application(subject: str, identifier: UUID, slug: str, details: dict) -> dict | None:
    with connect_db() as db:
        row = db.execute(
            """
            INSERT INTO public.job_applications (user_id, id, details)
            SELECT u.id, %s, %s::jsonb || jsonb_build_object(
                'template', jsonb_build_object('slug', t.slug, 'name', t.name, 'html', t.html)
            )
            FROM public.users u
            CROSS JOIN public.document_templates t
            WHERE u.auth0_subject = %s AND t.slug = %s
            ON CONFLICT (user_id, id) DO UPDATE
                SET details = EXCLUDED.details, saved_at = now()
            RETURNING id, saved_at, details
            """,
            (identifier, Jsonb(details), subject, slug),
        ).fetchone()
    if row is None:
        return None
    saved_id, saved_at, saved_details = row
    return dict(saved_details, id=saved_id, saved=saved_at)


class TemplateUnavailable(Exception):
    pass


def update_resume(
    subject: str, identifier: UUID, resume: dict, *, template_slug: str | None = None
) -> dict | None:
    content = {key: resume[key] for key in ("professional_summary", "skill_groups")}
    profile_sections = {key: resume["profile"][key] for key in ("skills", "work", "education", "certifications")}
    with connect_db() as db:
        template_change = {}
        if template_slug is not None:
            template = db.execute(
                "SELECT slug, name, html FROM public.document_templates WHERE slug = %s",
                (template_slug,),
            ).fetchone()
            if template is None:
                raise TemplateUnavailable()
            slug, name, html = template
            template_change = {"template": {"slug": slug, "name": name, "html": html}}
        row = db.execute(
            """
            UPDATE public.job_applications a
            SET details = jsonb_set(
                a.details, '{resume}',
                (a.details->'resume') || %s::jsonb || jsonb_build_object(
                    'profile', (a.details->'resume'->'profile') || %s::jsonb
                )
            ) || %s::jsonb, saved_at = now()
            FROM public.users u
            WHERE a.user_id = u.id AND u.auth0_subject = %s AND a.id = %s
                AND jsonb_typeof(a.details->'resume') = 'object'
            RETURNING a.id, a.saved_at, a.details
            """,
            (Jsonb(content), Jsonb(profile_sections), Jsonb(template_change), subject, identifier),
        ).fetchone()
    if row is None:
        return None
    saved_id, saved_at, details = row
    return dict(details, id=saved_id, saved=saved_at)
