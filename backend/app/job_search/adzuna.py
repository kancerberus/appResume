import json
import os
import re
from datetime import date, datetime, timezone
from html import unescape
from html.parser import HTMLParser
from math import isfinite
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urljoin, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener, urlopen

from fastapi import HTTPException

from .models import JobListing

CAD_AMOUNT = r"CAD\s*\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?"
ANNUAL_CAD_RANGE = re.compile(
    rf"{CAD_AMOUNT}\s*/\s*Yr\.?\s*[-\u2013\u2014]\s*{CAD_AMOUNT}\s*/\s*Yr\b\.?",
    re.IGNORECASE,
)


def _posted_date(value: str | None) -> date | None:
    try:
        created = datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return created.astimezone(timezone.utc).date()


def _salary_amount(value: object) -> float | None:
    try:
        amount = float(str(value))
    except ValueError:
        return None
    return amount if isfinite(amount) and amount > 0 else None


def search(
    keyword: str,
    location: str,
    employment_type: str,
    page_number: int,
    max_days_old: int | None,
) -> list[JobListing]:
    app_id = os.getenv("ADZUNA_APP_ID", "").strip()
    app_key = os.getenv("ADZUNA_APP_KEY", "").strip()
    if not app_id or not app_key:
        raise HTTPException(503, "Adzuna is currently unavailable.")

    base_url = os.getenv("ADZUNA_BASE_URL", "https://api.adzuna.com/v1/api").rstrip("/")
    params = {
        "app_id": app_id,
        "app_key": app_key,
        "what": keyword,
        "where": location,
        "results_per_page": 20,
    }
    if max_days_old is not None:
        params["max_days_old"] = max_days_old
    if employment_type != "all":
        params[employment_type.replace("-", "_")] = 1
    request = Request(
        f"{base_url}/jobs/ca/search/{page_number}?{urlencode(params)}",
        headers={"Accept": "application/json"},
    )
    try:
        with urlopen(request, timeout=10) as response:
            payload = json.load(response)
    except HTTPError as error:
        if error.code in {401, 403, 410}:
            raise HTTPException(503, "Adzuna rejected the configured API access for Canada.") from None
        if error.code == 429:
            raise HTTPException(503, "Adzuna's search limit was reached. Try again later.") from None
        raise HTTPException(502, "Adzuna could not complete the search.") from None
    except (OSError, URLError, ValueError):
        raise HTTPException(502, "Adzuna could not complete the search.") from None

    if not isinstance(payload, dict) or not isinstance(payload.get("results"), list):
        raise HTTPException(502, "Adzuna returned an unexpected search response.")

    today = datetime.now(timezone.utc).date()
    listings = {}
    for item in payload["results"]:
        if not isinstance(item, dict):
            continue
        title = (item.get("title") or "").strip()
        url = item.get("redirect_url") or ""
        link = urlparse(url)
        if not title or link.scheme not in {"http", "https"} or not link.hostname:
            continue
        posted_date = _posted_date(item.get("created"))
        days_old = max(0, (today - posted_date).days) if posted_date is not None else None
        description = (item.get("description") or "").strip()
        salary_match = ANNUAL_CAD_RANGE.search(unescape(description))
        has_reported_salary = str(item.get("salary_is_predicted", 0)) == "0"
        salary_min = _salary_amount(item.get("salary_min")) if has_reported_salary else None
        salary_max = _salary_amount(item.get("salary_max")) if has_reported_salary else None
        listings[url] = JobListing(
            source="adzuna",
            description=description,
            salary_text=" ".join(salary_match.group().split()) if salary_match else None,
            title=title,
            company=(item.get("company") or {}).get("display_name") or "",
            location=(item.get("location") or {}).get("display_name") or "",
            url=url,
            days_old=days_old,
            employment_type={"full_time": "Full time", "part_time": "Part time"}.get(item.get("contract_time")),
            posted_date=posted_date,
            salary_min=salary_min,
            salary_max=salary_max,
            salary_currency="CAD" if salary_min is not None or salary_max is not None else None,
        )
    return list(listings.values())


POSTING_HOSTS = {"adzuna.ca", "www.adzuna.ca"}
POSTING_PATH = re.compile(r"/(?:(?:jobs/)?land/ad|details)/[0-9]+/?")
MAX_POSTING_BYTES = 2 * 1024 * 1024


def _posting_url(url: str) -> str:
    if any(ord(character) <= 32 or character == "\\" for character in url):
        raise ValueError("Invalid Adzuna posting URL")
    parts = urlparse(url)
    if (
        parts.scheme not in {"http", "https"}
        or parts.netloc.lower() not in POSTING_HOSTS
        or not POSTING_PATH.fullmatch(parts.path)
        or parts.params
    ):
        raise ValueError("Invalid Adzuna posting URL")
    return parts._replace(scheme="https", fragment="").geturl()


class _PostingRedirects(HTTPRedirectHandler):
    max_redirections = 3

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, _posting_url(newurl))


class _PostingDetails(HTMLParser):
    block_tags = {"p", "div", "ul", "ol", "br", "li", "h1", "h2", "h3", "h4", "h5", "h6"}
    excluded_tags = {"script", "style", "template"}

    def __init__(self):
        super().__init__()
        self.sections = 0
        self.excluded = 0
        self.complete = False
        self.parts: list[str] = []
        self.apply_href = ""

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if not self.sections and tag == "a" and attributes.get("data-js") == "apply":
            self.apply_href = self.apply_href or attributes.get("href") or ""
        if self.complete:
            return
        if not self.sections:
            if tag == "section" and "adp-body" in (attributes.get("class") or "").split():
                self.sections = 1
            return
        if tag in self.excluded_tags:
            self.excluded += 1
        if self.excluded:
            return
        if tag == "section":
            self.sections += 1
        if tag in self.block_tags:
            self.parts.append("\n- " if tag == "li" else "\n")

    def handle_endtag(self, tag):
        if not self.sections:
            return
        if tag in self.excluded_tags:
            self.excluded = max(0, self.excluded - 1)
            return
        if self.excluded:
            return
        if tag == "section":
            self.sections -= 1
            self.complete = self.sections == 0
            self.parts.append("\n")
        elif tag in self.block_tags:
            self.parts.append("\n")

    def handle_data(self, data):
        if self.sections and not self.excluded:
            self.parts.append(re.sub(r"\s+", " ", data))

    def description(self) -> str:
        if not self.complete:
            return ""
        lines = "".join(self.parts).splitlines()
        return "\n".join(line.strip() for line in lines if line.strip())


def fetch_posting_details(url: str) -> dict[str, str]:
    try:
        posting_url = _posting_url(url)
    except ValueError:
        raise HTTPException(422, "Invalid Adzuna posting URL.") from None

    request = Request(posting_url, headers={"Accept": "text/html"})
    try:
        with build_opener(_PostingRedirects()).open(request, timeout=6) as response:
            if response.headers.get_content_type() != "text/html":
                return {"description": "", "apply_url": ""}
            html = response.read(MAX_POSTING_BYTES + 1)
            if len(html) > MAX_POSTING_BYTES:
                return {"description": "", "apply_url": ""}
            final_url = response.geturl()
            charset = response.headers.get_content_charset() or "utf-8"
    except (OSError, ValueError):
        return {"description": "", "apply_url": ""}

    parser = _PostingDetails()
    try:
        parser.feed(html.decode(charset, errors="replace"))
        parser.close()
    except (LookupError, ValueError):
        return {"description": "", "apply_url": ""}
    apply_url = ""
    if parser.apply_href:
        try:
            apply_url = _posting_url(urljoin(final_url, parser.apply_href))
        except ValueError:
            pass
    return {"description": parser.description(), "apply_url": apply_url}
