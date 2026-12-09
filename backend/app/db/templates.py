from .connection import connect_db


def list_document_templates() -> list[tuple[str, str, str]]:
    with connect_db() as db:
        return db.execute(
            "SELECT slug, name, html FROM public.document_templates ORDER BY slug"
        ).fetchall()
