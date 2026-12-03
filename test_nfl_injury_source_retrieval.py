import unittest

from unittest.mock import MagicMock, patch
from urllib.error import HTTPError, URLError

from nfl_injury_source_retrieval import (
    validate_url,
    extract_article_candidates,
    retrieve_html,
    OfficialRedirectHandler,
    MAX_RESPONSE_BYTES,
)


class TestNFLInjurySourceRetrieval(
    unittest.TestCase
):

    def setUp(self):
        self.hosts = {
            "www.philadelphiaeagles.com",
            "www.azcardinals.com"
        }

        self.page_url = (
            "https://www.philadelphiaeagles.com/news/"
        )

        self.team_names = [
            "Philadelphia Eagles",
            "Arizona Cardinals"
        ]

    def discover(self, html):
        return extract_article_candidates(
            html,
            self.page_url,
            self.hosts,
            13,
            self.team_names
        )

    def test_official_url_accepted(self):
        url = self.page_url

        self.assertEqual(
            validate_url(url, self.hosts),
            url
        )

    def test_external_domain_rejected(self):
        with self.assertRaises(ValueError):
            validate_url(
                "https://example.com/news/",
                self.hosts
            )

    def test_http_url_rejected(self):
        with self.assertRaises(ValueError):
            validate_url(
                "http://www.azcardinals.com/news/",
                self.hosts
            )

    def test_credentials_rejected(self):
        with self.assertRaises(ValueError):
            validate_url(
                "https://user@www.azcardinals.com/news/",
                self.hosts
            )

    def test_fragment_removed(self):
        self.assertEqual(
            validate_url(
                self.page_url + "#section",
                self.hosts
            ),
            self.page_url
        )

    def test_external_redirect_rejected(self):
        handler = OfficialRedirectHandler(
            self.hosts
        )

        with self.assertRaises(ValueError):
            handler.redirect_request(
                None,
                None,
                302,
                "Found",
                {},
                "https://example.com/news/"
            )

    def test_current_week_article(self):
        html = """
        <a href="/news/week-13-injury-report">
            Week 13 Injury Report
        </a>
        """

        result = self.discover(html)

        self.assertEqual(len(result), 1)

        self.assertEqual(
            result[0]["verification_status"],
            "UNVERIFIED"
        )

    def test_previous_week_excluded(self):
        html = """
        <a href="/news/week-12-injury-report">
            Week 12 Injury Report
        </a>
        """

        self.assertEqual(
            self.discover(html), []
        )

    def test_conflicting_weeks_excluded(self):
        html = """
        <a href="/news/week-12-injury-report">
            Week 13 Injury Report
        </a>
        """

        self.assertEqual(
            self.discover(html), []
        )

    def test_unrelated_article_excluded(self):
        html = """
        <a href="/news/week-13-game-preview">
            Week 13 Game Preview
        </a>
        """

        self.assertEqual(
            self.discover(html), []
        )

    def test_external_article_excluded(self):
        html = """
        <a href="https://example.com/news/injury-report">
            Week 13 Injury Report
        </a>
        """

        self.assertEqual(
            self.discover(html), []
        )

    def test_opponent_article_accepted(self):
        html = """
        <a href="https://www.azcardinals.com/news/week-13-injury-report">
            Cardinals Injury Report
        </a>
        """

        result = self.discover(html)

        self.assertEqual(len(result), 1)

    def test_duplicate_articles_removed(self):
        html = """
        <a href="/news/week-13-injury-report">
            Injury Report
        </a>
        <a href="/news/week-13-injury-report">
            Week 13 Injury Report
        </a>
        """

        self.assertEqual(
            len(self.discover(html)), 1
        )

    def test_article_ranking(self):
        html = """
        <a href="/news/practice-report">
            Practice Report
        </a>
        <a href="/news/eagles-cardinals-week-13-injury-report">
            Eagles Cardinals Week 13 Injury Report
        </a>
        """

        result = self.discover(html)

        self.assertEqual(len(result), 2)

        self.assertGreater(
            result[0]["score"],
            result[1]["score"]
        )

    def test_article_without_week_is_candidate(self):
        html = """
        <a href="/news/wednesday-practice-report">
            Wednesday Practice Report
        </a>
        """

        result = self.discover(html)

        self.assertEqual(len(result), 1)

        self.assertEqual(
            result[0]["verification_status"],
            "UNVERIFIED"
        )

    def test_candidate_limit(self):
        html = "".join(
            f'<a href="/news/week-13-injury-report-{i}">'
            f'Week 13 Injury Report {i}</a>'
            for i in range(20)
        )

        self.assertEqual(
            len(self.discover(html)), 10
        )

    def mock_response(self, opener):
        response = (
            opener.open.return_value
            .__enter__.return_value
        )

        response.status = 200
        response.geturl.return_value = self.page_url

        response.headers.get_content_type.return_value = (
            "text/html"
        )

        response.headers.get_content_charset.return_value = (
            "utf-8"
        )

        response.read.return_value = (
            b"<html>Test report</html>"
        )

        return response

    @patch(
        "nfl_injury_source_retrieval."
        "urllib.request.build_opener"
    )
    def test_successful_retrieval(
        self, mock_builder
    ):
        opener = MagicMock()

        mock_builder.return_value = opener

        self.mock_response(opener)

        result = retrieve_html(
            self.page_url,
            self.hosts
        )

        self.assertEqual(
            result["http_status"], 200
        )

        self.assertEqual(
            result["attempts"], 1
        )

        self.assertIn(
            "Test report",
            result["html"]
        )

    @patch(
        "nfl_injury_source_retrieval.time.sleep"
    )
    @patch(
        "nfl_injury_source_retrieval."
        "urllib.request.build_opener"
    )
    def test_temporary_failure_retried(
        self, mock_builder, mock_sleep
    ):
        opener = MagicMock()

        mock_builder.return_value = opener

        self.mock_response(opener)

        success = opener.open.return_value

        opener.open.side_effect = [
            URLError("Temporary failure"),
            success
        ]

        result = retrieve_html(
            self.page_url,
            self.hosts
        )

        self.assertEqual(
            result["attempts"], 2
        )

        mock_sleep.assert_called_once_with(1)

    @patch(
        "nfl_injury_source_retrieval."
        "urllib.request.build_opener"
    )
    def test_not_found_not_retried(
        self, mock_builder
    ):
        opener = MagicMock()

        mock_builder.return_value = opener

        opener.open.side_effect = HTTPError(
            self.page_url,
            404,
            "Not Found",
            None,
            None
        )

        with self.assertRaises(HTTPError):
            retrieve_html(
                self.page_url,
                self.hosts
            )

        opener.open.assert_called_once()

    @patch(
        "nfl_injury_source_retrieval."
        "urllib.request.build_opener"
    )
    def test_oversized_response_rejected(
        self, mock_builder
    ):
        opener = MagicMock()

        mock_builder.return_value = opener

        response = self.mock_response(opener)

        response.read.return_value = (
            b"x" * (MAX_RESPONSE_BYTES + 1)
        )

        with self.assertRaises(ValueError):
            retrieve_html(
                self.page_url,
                self.hosts
            )


if __name__ == "__main__":
    unittest.main()
