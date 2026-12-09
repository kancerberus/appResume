"""Extract editable profile fields from an uploaded or pasted résumé."""

import io
from pathlib import Path
from xml.etree import ElementTree
from urllib.parse import unquote
from zipfile import BadZipFile, ZipFile

from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool
from starlette.requests import ClientDisconnect

from ..ai.resume_extraction import MAX_RESUME_TEXT, ImportedProfile, convert_text
from .resume_profile import Identity

router = APIRouter(prefix="/api/v1", tags=["Résumé import"])

MAX_FILE = 5 * 1024 * 1024
WORD_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
def extract_file(filename: str, data: bytes) -> str:
    ext = Path(filename).suffix.lower()
    if ext == ".docx":
        with ZipFile(io.BytesIO(data)) as archive:
            document = archive.getinfo("word/document.xml")
            if document.file_size > MAX_FILE:
                raise ValueError("Word document content is too large")
            root = ElementTree.fromstring(archive.read(document))
            return "\n".join(
                "".join(node.text or "" for node in paragraph.iter(WORD_NS + "t"))
                for paragraph in root.iter(WORD_NS + "p")
            )
    if ext == ".pdf":
        from pypdf import PdfReader
        from pypdf.errors import PyPdfError
        try:
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted or len(reader.pages) > 30:
                raise ValueError("Unsupported PDF")
            return "\n".join(page.extract_text() or "" for page in reader.pages)
        except PyPdfError as error:
            raise ValueError("Unreadable PDF") from error
    raise HTTPException(415, "Choose a PDF or a Word .docx file.")


@router.post("/me/resume-profile/import")
async def import_profile(request: Request, identity: Identity) -> ImportedProfile:
    filename = unquote(request.headers.get("x-resume-filename", ""))
    limit = MAX_FILE if filename else MAX_RESUME_TEXT * 4
    body = bytearray()
    try:
        async for chunk in request.stream():
            if len(body) + len(chunk) > limit:
                raise HTTPException(413, "The résumé exceeds the upload limit.")
            body.extend(chunk)
        text = (
            await run_in_threadpool(extract_file, filename, bytes(body))
            if filename else body.decode("utf-8")
        ).strip()
    except ImportError as error:
        raise HTTPException(503, "PDF import is unavailable.") from error
    except (ValueError, KeyError, BadZipFile, ElementTree.ParseError, OSError, RuntimeError, ClientDisconnect) as error:
        raise HTTPException(422, "Unable to read this résumé. Try pasting the text.") from error
    return await run_in_threadpool(convert_text, text)




