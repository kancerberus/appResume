import logging
import re
from urllib.parse import quote, urlencode, urljoin, urlparse

from fastapi import HTTPException

from .locations import PROVINCES
from .models import JobListing

BASE_URL = "https://www.careerbeacon.com"
logger = logging.getLogger(__name__)

JOB_TYPE_IDS = {
    "full-time": 1,
    "part-time": 2
}

def build_careerbeacon_url(
    keyword,
    location,
    employment_type,
    page_number=1
):
    city, province_code = [
        x.strip() for x in location.split(",", 1)
    ]

    province = PROVINCES[province_code]

    keyword_url = quote(keyword.replace(" ", "-"), safe="")
    city_url = city.replace(" ", "-")
    province_url = province.replace(" ", "-")

    params = {}
    if employment_type != "all":
        params["filter-jobtype_id"] = JOB_TYPE_IDS[employment_type]

    url = (
        f"https://www.careerbeacon.com/en/search/"
        f"{keyword_url}-jobs-in-{city_url}_{province_url}"
    )

    if page_number > 1:
        params["page"] = page_number

    return f"{url}?{urlencode(params)}" if params else url

def extract_days_old(card_text):
    text = card_text.lower()

    if "today" in text:
        return 0

    if "yesterday" in text:
        return 1

    match = re.search(r"(\d+)\+?\s+days?\s+ago", text)

    if match:
        return int(match.group(1))

    return None

def extract_company_from_url(url):
    parts = urlparse(url).path.rstrip("/").split("/")

    try:
        for i, part in enumerate(parts):

            if part == "job" or re.fullmatch(r"job-\d+", part):
                company_slug = parts[i + 2]

                return company_slug.replace(
                    "-",
                    " "
                ).title()

    except (IndexError, AttributeError):
        pass

    return ""

def extract_location_from_url(url):
    parts = urlparse(url).path.rstrip("/").split("/")

    if not parts:
        return ""

    location_slug = parts[-1]

    if location_slug == "new-brunswick":
        return "New Brunswick"

    location_slug = location_slug.replace("-", " ")

    words = location_slug.split()

    if words:
        words = [
            word.upper() if len(word) == 2
            else word.title()
            for word in words
        ]

    return " ".join(words)


def search(
    keyword: str,
    location: str,
    employment_type: str,
    page_number: int,
    max_days_old: int | None,
) -> list[JobListing]:
    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError as error:
        raise HTTPException(503, "The job search browser is unavailable.") from error

    search_url = build_careerbeacon_url(keyword, location, employment_type, page_number)
    jobs = {}
    try:
        with sync_playwright() as playwright:
            try:
                browser = playwright.chromium.launch()
            except Error as error:
                raise HTTPException(503, "The job search browser is unavailable.") from error
            try:
                page = browser.new_page()
                response = page.goto(search_url, wait_until="domcontentloaded", timeout=20000)
                if response is None or not response.ok or urlparse(page.url).hostname != "www.careerbeacon.com":
                    logger.warning("CareerBeacon rejected job search (HTTP %s)", response.status if response else "no response")
                    raise HTTPException(502, detail={"message": "CareerBeacon did not return search results to appResume.", "search_url": search_url})
                text = page.locator("body").inner_text(timeout=5000)
                if "Performing security verification" in text or ("Ray ID:" in text and "Cloudflare" in text):
                    logger.warning("CareerBeacon requested browser verification")
                    raise HTTPException(502, detail={"message": "CareerBeacon requested browser verification.", "search_url": search_url})
                if page_number > 1 and f"page={page_number}" not in urlparse(page.url).query.split("&"):
                    return []

                for link in page.locator('a[href*="/en/job-"], a[href*="/en/job/"]').all():
                    href = link.get_attribute("href", timeout=2000) or ""
                    url = urlparse(urljoin(BASE_URL, href))
                    if url.scheme != "https" or url.netloc != "www.careerbeacon.com" or not re.search(r"/en/job(?:-\d+)?/\d+/", url.path):
                        continue
                    clean_url = BASE_URL + url.path
                    title = link.inner_text(timeout=2000).strip()
                    card = link.locator("xpath=ancestor::div[contains(@class, 'card')]").first
                    if not title or clean_url in jobs or not card.count():
                        continue
                    days_old = extract_days_old(card.inner_text(timeout=2000))
                    if max_days_old is None or days_old is None or days_old <= max_days_old:
                        jobs[clean_url] = JobListing(
                            employment_type={"full-time": "Full time", "part-time": "Part time"}.get(employment_type),
                            source="careerbeacon",
                            title=title,
                            company=extract_company_from_url(clean_url),
                            location=extract_location_from_url(clean_url),
                            url=clean_url,
                            days_old=days_old,
                        )
            finally:
                browser.close()
    except Error as error:
        logger.warning("CareerBeacon navigation failed: %s", str(error).splitlines()[0])
        raise HTTPException(502, detail={"message": "The CareerBeacon search could not be completed.", "search_url": search_url}) from error

    return list(jobs.values())


def fetch_description(url: str) -> str:
    try:
        parsed = urlparse(url)
    except ValueError:
        raise HTTPException(422, "Invalid CareerBeacon posting URL.") from None
    if (
        parsed.scheme != "https"
        or parsed.netloc != "www.careerbeacon.com"
        or not re.fullmatch(r"/en/job(?:-\d+)?/\d+/[\w%./-]+", parsed.path)
        or any(segment in {".", ".."} for segment in parsed.path.split("/"))
    ):
        raise HTTPException(422, "Invalid CareerBeacon posting URL.")

    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError:
        raise HTTPException(503, "The job search browser is unavailable.") from None

    posting_url = BASE_URL + parsed.path
    try:
        with sync_playwright() as playwright:
            with playwright.chromium.launch() as browser:
                page = browser.new_page()
                def serve_posting(route):
                    if route.request.url != posting_url or not route.request.is_navigation_request():
                        route.abort()
                        return
                    upstream = route.fetch(max_redirects=0, timeout=8000)
                    if not upstream.ok:
                        route.abort()
                        return
                    route.fulfill(
                        response=upstream,
                        headers={**upstream.headers, "content-security-policy": "default-src 'none'"},
                    )

                page.route("**/*", serve_posting)
                response = page.goto(posting_url, wait_until="domcontentloaded", timeout=8000)
                if response is None or not response.ok or page.url != posting_url:
                    return ""
                return page.evaluate("""() => {
                    const queue = []
                    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
                        try {
                            queue.push(JSON.parse(script.textContent))
                        } catch {
                            continue
                        }
                    }
                    while (queue.length > 0) {
                        const entry = queue.pop()
                        if (Array.isArray(entry)) {
                            for (const item of entry) queue.push(item)
                        } else if (entry && typeof entry === 'object') {
                            if ([entry['@type']].flat().includes('JobPosting') && typeof entry.description === 'string') {
                                const html = entry.description.replace(/<\\/?(?:br|p|div|li|ul|ol|h[1-6])\\b[^>]*>/gi, '\\n')
                                const text = new DOMParser().parseFromString(html, 'text/html')
                                for (const node of text.querySelectorAll('script, style')) node.remove()
                                return text.body.textContent.trim()
                            }
                            if (entry['@graph']) queue.push(entry['@graph'])
                        }
                    }
                    return ''
                }""")
    except Error:
        raise HTTPException(502, "CareerBeacon could not provide the job description.") from None
