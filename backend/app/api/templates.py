from io import BytesIO
from typing import Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from pypdf import PdfWriter

from ..db.templates import list_document_templates
from .auth import current_user

router = APIRouter(prefix="/api/v1", dependencies=[Depends(current_user)])


class DocumentTemplate(BaseModel):
    slug: str
    name: str
    html: str


@router.get("/document-templates")
def document_templates() -> list[DocumentTemplate]:
    try:
        rows = list_document_templates()
    except psycopg.Error as error:
        raise HTTPException(503, "Document templates are unavailable.") from error
    return [DocumentTemplate(slug=slug, name=name, html=html) for slug, name, html in rows]


PDF_PRINT_STYLES = """
@media print {
  body { background: white; }
  .cv-container, .document { min-height: 0; max-width: none; }
  .cv-container { font-size: 10.5pt; }
  .cv-container h1 { margin-top: 0; font-size: 24pt; }
  .cv-container .line { margin: 5px 0 8px; }
  .cv-container .contact { margin-bottom: 9px; }
  .cv-container .skills-columns { margin-top: 4px; column-gap: 12px; }
  .cv-container .section-title, .document .section-title {
    margin: 9px 0 4px; padding: 3px 0; font-size: 10pt;
  }
  .cv-container p, .document p { margin-bottom: 4px; line-height: 1.35; }
  .cv-container ul, .document ul { margin-top: 3px; margin-bottom: 5px; }
  .document li { margin-bottom: 2px; }
  .cv-container .job, .cv-container .education-entry,
  .document .job, .document .education-entry { margin-bottom: 6px; }
  .document .top-section { padding: 12px 16px; gap: 10px; }
  .document h1 { font-size: 24pt; }
  .document .main-column, .document .sidebar { padding: 12px 14px; }
  .document .contact-item { margin-bottom: 4px; }
}
"""


class PdfDocument(BaseModel):
    html: str = Field(min_length=1, max_length=500000)


def render_pdf(document: PdfDocument) -> bytes:
    from playwright.sync_api import Error, sync_playwright

    # Render the document without scripts or access to external resources.
    with sync_playwright() as playwright:
        try:
            browser = playwright.chromium.launch()
            try:
                page = browser.new_page(java_script_enabled=False, offline=True, service_workers="block")
                page.route("**/*", lambda route: route.abort())
                page.set_default_timeout(10000)
                html = f"{document.html}<style>{PDF_PRINT_STYLES}</style>"
                page.set_content(html, wait_until="domcontentloaded")
                # Measure at the printable Letter width with the print styles active.
                margin = "0.35in"
                page.emulate_media(media="print")
                page.set_viewport_size({"width": 748, "height": 1})
                height = page.evaluate("document.documentElement.scrollHeight")
                printable_height = (11 - 2 * 0.35) * 96
                fit_scale = min(1.0, (printable_height - 2) / max(height, 1))
                pdf = page.pdf(
                    format="Letter",
                    print_background=True,
                    scale=fit_scale if fit_scale >= 0.90 else 1.0,
                    margin=dict.fromkeys(("top", "bottom", "left", "right"), margin),
                )
            finally:
                browser.close()
        except Error as error:
            raise HTTPException(503, "Unable to prepare the PDF. Please try again.") from error
    return pdf


@router.post("/document-templates/pdf")
def download_document(document: PdfDocument) -> Response:
    return Response(render_pdf(document), media_type="application/pdf")


class ApplicationDocument(PdfDocument):
    kind: Literal["Resume", "Cover letter"]


class ApplicationDownload(BaseModel):
    documents: list[ApplicationDocument] = Field(min_length=1, max_length=2)


@router.post("/document-templates/download")
def download_application(request: ApplicationDownload) -> Response:
    names = {"Resume": "resume.pdf", "Cover letter": "cover-letter.pdf"}
    if len({document.kind for document in request.documents}) != len(request.documents):
        raise HTTPException(422, "Include each document only once.")
    if len(request.documents) == 1:
        document = request.documents[0]
        return Response(render_pdf(document), media_type="application/pdf", headers={
            "Content-Disposition": f'attachment; filename="{names[document.kind]}"',
        })

    with BytesIO() as buffer:
        with PdfWriter() as writer:
            for document in sorted(request.documents, key=lambda item: item.kind != "Resume"):
                writer.append(BytesIO(render_pdf(document)))
            writer.write(buffer)
        pdf = buffer.getvalue()
    return Response(pdf, media_type="application/pdf", headers={
        "Content-Disposition": 'attachment; filename="application-documents.pdf"',
    })
