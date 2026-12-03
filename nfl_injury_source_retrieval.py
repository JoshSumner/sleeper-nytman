#!/usr/bin/env python3
"""Retrieve official NFL injury report source candidates."""

import re
import time
import urllib.request

from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit, urlunsplit

from bs4 import BeautifulSoup


REQUEST_TIMEOUT = 20
MAX_ATTEMPTS = 3
MAX_RESPONSE_BYTES = 8 * 1024 * 1024
MAX_ARTICLE_CANDIDATES = 10

RETRYABLE_HTTP_CODES = {
    408, 429, 500, 502, 503, 504
}


def validate_url(url, allowed_hosts):
    """Allow HTTPS requests to configured official hosts."""

    parsed = urlsplit(url)

    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.hostname.lower() not in allowed_hosts
        or parsed.username
        or parsed.password
        or parsed.port is not None
    ):
        raise ValueError(
            f"Unapproved source URL: {url}"
        )

    return urlunsplit((
        parsed.scheme,
        parsed.netloc,
        parsed.path or "/",
        parsed.query,
        ""
    ))


class OfficialRedirectHandler(
    urllib.request.HTTPRedirectHandler
):
    """Reject redirects outside approved official hosts."""

    def __init__(self, allowed_hosts):
        super().__init__()
        self.allowed_hosts = allowed_hosts

    def redirect_request(
        self, req, fp, code, msg, headers, newurl
    ):
        validate_url(
            newurl,
            self.allowed_hosts
        )

        return super().redirect_request(
            req, fp, code, msg, headers, newurl
        )


def retrieve_html(
    url,
    allowed_hosts,
    attempts=MAX_ATTEMPTS
):
    """Retrieve HTML with bounded retries."""

    url = validate_url(url, allowed_hosts)

    opener = urllib.request.build_opener(
        OfficialRedirectHandler(allowed_hosts)
    )

    for attempt in range(1, attempts + 1):
        try:
            request = urllib.request.Request(
                url,
                headers={
                    "User-Agent":
                        "SleeperCommandCenterResearch/1.0",
                    "Accept":
                        "text/html,application/xhtml+xml"
                }
            )

            with opener.open(
                request,
                timeout=REQUEST_TIMEOUT
            ) as response:

                final_url = validate_url(
                    response.geturl(),
                    allowed_hosts
                )

                content_type = (
                    response.headers.get_content_type()
                )

                if content_type not in (
                    "text/html",
                    "application/xhtml+xml"
                ):
                    raise ValueError(
                        f"Unexpected content type: "
                        f"{content_type}"
                    )

                body = response.read(
                    MAX_RESPONSE_BYTES + 1
                )

                if len(body) > MAX_RESPONSE_BYTES:
                    raise ValueError(
                        "Response exceeds size limit"
                    )

                charset = (
                    response.headers
                    .get_content_charset()
                    or "utf-8"
                )

                html = body.decode(
                    charset,
                    errors="replace"
                )

                if not html.strip():
                    raise ValueError(
                        "Empty HTML response"
                    )

                return {
                    "requested_url": url,
                    "final_url": final_url,
                    "http_status": response.status,
                    "attempts": attempt,
                    "html": html
                }

        except HTTPError as error:
            if (
                error.code not in RETRYABLE_HTTP_CODES
                or attempt == attempts
            ):
                raise

        except (URLError, TimeoutError):
            if attempt == attempts:
                raise

        time.sleep(2 ** (attempt - 1))

    raise RuntimeError("Source retrieval failed")


def normalize_text(value):
    """Normalize text for candidate matching."""

    return re.sub(
        r"[^a-z0-9]+",
        " ",
        str(value or "").lower()
    ).strip()


def extract_article_candidates(
    html,
    page_url,
    allowed_hosts,
    week,
    team_names
):
    """Find potentially relevant injury report articles."""

    soup = BeautifulSoup(
        html,
        "html.parser"
    )

    candidates = {}

    week_pattern = re.compile(
        rf"\bweek\s+0?{week}\b",
        re.IGNORECASE
    )

    any_week_pattern = re.compile(
        r"\bweek\s+(\d{1,2})\b",
        re.IGNORECASE
    )

    for anchor in soup.select("a[href]"):
        href = anchor.get("href")

        if not href:
            continue

        try:
            url = validate_url(
                urljoin(page_url, href),
                allowed_hosts
            )
        except ValueError:
            continue

        path = urlsplit(url).path

        if not path.startswith("/news/"):
            continue

        if path.rstrip("/") == "/news":
            continue

        title = anchor.get_text(
            " ",
            strip=True
        )

        combined = normalize_text(
            f"{title} {path}"
        )

        if not any(
            phrase in combined
            for phrase in (
                "injury report",
                "injury update",
                "practice report"
            )
        ):
            continue

        mentioned_weeks = {
            int(value)
            for value in
            any_week_pattern.findall(combined)
        }

        if (
            mentioned_weeks
            and mentioned_weeks != {week}
        ):
            continue

        score = 0

        if week_pattern.search(combined):
            score += 10

        if "injury report" in combined:
            score += 5

        if "practice report" in combined:
            score += 3

        for name in team_names:
            normalized = normalize_text(name)

            if not normalized:
                continue

            nickname = normalized.split()[-1]

            if re.search(
                rf"\b{re.escape(nickname)}\b",
                combined
            ):
                score += 3

        candidate = {
            "url": url,
            "title": title,
            "score": score,
            "verification_status": "UNVERIFIED"
        }

        previous = candidates.get(url)

        if (
            previous is None
            or score > previous["score"]
        ):
            candidates[url] = candidate

    ranked = sorted(
        candidates.values(),
        key=lambda item: (
            -item["score"],
            item["url"]
        )
    )

    return ranked[:MAX_ARTICLE_CANDIDATES]
