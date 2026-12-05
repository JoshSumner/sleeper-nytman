#!/usr/bin/env python3
"""Regression tests for Sleeper NFL schedule retrieval."""

import copy
import json
import unittest
import urllib.error

from unittest.mock import MagicMock, patch

import nfl_sleeper_schedule_fetch as fetch


def response(payload, status=200):
    """Create a mocked HTTP response."""
    result = MagicMock()
    result.status = status
    result.read.return_value = json.dumps(
        payload
    ).encode("utf-8")

    result.__enter__.return_value = result

    return result


def raw_response(payload):
    """Create a mocked response containing raw bytes."""
    result = response([])
    result.read.return_value = payload
    return result


def http_error(code):
    """Create a mocked HTTP error."""
    return urllib.error.HTTPError(
        "https://api.sleeper.app/example",
        code,
        "Test HTTP error",
        None,
        None
    )


class SleeperScheduleFetchTests(unittest.TestCase):

    def setUp(self):
        urlopen_patcher = patch(
            "nfl_sleeper_schedule_fetch."
            "urllib.request.urlopen"
        )

        sleep_patcher = patch(
            "nfl_sleeper_schedule_fetch.time.sleep"
        )

        self.urlopen = urlopen_patcher.start()
        self.sleep = sleep_patcher.start()

        self.addCleanup(urlopen_patcher.stop)
        self.addCleanup(sleep_patcher.stop)

        self.url = (
            "https://api.sleeper.app/"
            "schedule/nfl/regular/2026"
        )

    def test_constructs_season_schedule_url(self):
        self.assertEqual(
            fetch.season_schedule_url(2026),
            self.url
        )

    def test_constructs_weekly_scores_url(self):
        self.assertEqual(
            fetch.weekly_scores_url(2026, 13),
            "https://api.sleeper.app/"
            "scores/nfl/regular/2026/13"
        )

    def test_accepts_valid_reporting_period(self):
        fetch.validate_period(2026, 13, "REG")

    def test_accepts_regular_season_boundaries(self):
        fetch.validate_period(2026, 1, "REG")
        fetch.validate_period(2026, 18, "REG")

    def test_rejects_invalid_season(self):
        for season in [
            2020, 2101, "2026", None, True
        ]:
            with self.subTest(season=season):
                with self.assertRaises(ValueError):
                    fetch.validate_period(
                        season, 13, "REG"
                    )

    def test_rejects_invalid_week(self):
        for week in [
            0, 19, "13", None, True
        ]:
            with self.subTest(week=week):
                with self.assertRaises(ValueError):
                    fetch.validate_period(
                        2026, week, "REG"
                    )

    def test_rejects_unsupported_season_type(self):
        for season_type in [
            "PRE", "POST", "regular", None
        ]:
            with self.subTest(
                season_type=season_type
            ):
                with self.assertRaises(ValueError):
                    fetch.validate_period(
                        2026, 13, season_type
                    )

    def test_invalid_period_does_not_request_api(self):
        with self.assertRaises(ValueError):
            fetch.fetch_sleeper_schedule(
                2026, 19, "REG"
            )

        self.urlopen.assert_not_called()
        self.sleep.assert_not_called()

    def test_retrieves_valid_json_array(self):
        payload = [
            {"game_id": "example"}
        ]

        self.urlopen.return_value = response(
            payload
        )

        result = fetch.fetch_json_array(
            self.url
        )

        self.assertEqual(result, payload)
        self.urlopen.assert_called_once()
        self.sleep.assert_not_called()

    def test_uses_configured_request_timeout(self):
        self.urlopen.return_value = response(
            [{"game_id": "example"}]
        )

        fetch.fetch_json_array(self.url)

        self.assertEqual(
            self.urlopen.call_args.kwargs[
                "timeout"
            ],
            fetch.REQUEST_TIMEOUT
        )

    def test_sends_expected_request_headers(self):
        self.urlopen.return_value = response(
            [{"game_id": "example"}]
        )

        fetch.fetch_json_array(self.url)

        request = self.urlopen.call_args.args[0]

        self.assertEqual(
            request.full_url,
            self.url
        )

        self.assertEqual(
            request.get_header("Accept"),
            "application/json"
        )

        self.assertEqual(
            request.get_header("User-agent"),
            "SleeperCommandCenterResearch/1.0"
        )

    def test_retries_temporary_http_failure(self):
        payload = [{"game_id": "example"}]

        self.urlopen.side_effect = [
            http_error(503),
            response(payload)
        ]

        self.assertEqual(
            fetch.fetch_json_array(self.url),
            payload
        )

        self.assertEqual(
            self.urlopen.call_count,
            2
        )

        self.sleep.assert_called_once_with(2)

    def test_retries_rate_limit_response(self):
        payload = [{"game_id": "example"}]

        self.urlopen.side_effect = [
            http_error(429),
            response(payload)
        ]

        self.assertEqual(
            fetch.fetch_json_array(self.url),
            payload
        )

        self.sleep.assert_called_once_with(2)

    def test_retries_network_timeout(self):
        payload = [{"game_id": "example"}]

        self.urlopen.side_effect = [
            TimeoutError("Timed out"),
            response(payload)
        ]

        self.assertEqual(
            fetch.fetch_json_array(self.url),
            payload
        )

        self.sleep.assert_called_once_with(2)

    def test_retries_connection_error(self):
        payload = [{"game_id": "example"}]

        self.urlopen.side_effect = [
            urllib.error.URLError(
                "Connection unavailable"
            ),
            response(payload)
        ]

        self.assertEqual(
            fetch.fetch_json_array(self.url),
            payload
        )

        self.sleep.assert_called_once_with(2)

    def test_recovers_on_third_attempt(self):
        payload = [{"game_id": "example"}]

        self.urlopen.side_effect = [
            http_error(503),
            TimeoutError("Timed out"),
            response(payload)
        ]

        self.assertEqual(
            fetch.fetch_json_array(self.url),
            payload
        )

        self.assertEqual(
            self.urlopen.call_count,
            3
        )

        self.assertEqual(
            [
                call.args[0]
                for call in self.sleep.call_args_list
            ],
            [2, 4]
        )

    def test_stops_after_retry_exhaustion(self):
        self.urlopen.side_effect = [
            http_error(503),
            http_error(503),
            http_error(503)
        ]

        with self.assertRaisesRegex(
            fetch.SleeperScheduleFetchError,
            "failed after 3 attempts"
        ):
            fetch.fetch_json_array(self.url)

        self.assertEqual(
            self.urlopen.call_count,
            3
        )

        self.assertEqual(
            self.sleep.call_count,
            2
        )

    def test_does_not_retry_http_404(self):
        self.urlopen.side_effect = http_error(
            404
        )

        with self.assertRaisesRegex(
            fetch.SleeperScheduleFetchError,
            "Non-retryable HTTP error 404"
        ):
            fetch.fetch_json_array(self.url)

        self.urlopen.assert_called_once()
        self.sleep.assert_not_called()

    def test_does_not_retry_http_403(self):
        self.urlopen.side_effect = http_error(
            403
        )

        with self.assertRaises(
            fetch.SleeperScheduleFetchError
        ):
            fetch.fetch_json_array(self.url)

        self.urlopen.assert_called_once()
        self.sleep.assert_not_called()

    def test_retries_invalid_json(self):
        payload = [{"game_id": "example"}]

        self.urlopen.side_effect = [
            raw_response(b"not valid JSON"),
            response(payload)
        ]

        self.assertEqual(
            fetch.fetch_json_array(self.url),
            payload
        )

        self.sleep.assert_called_once_with(2)

    def test_rejects_persistent_invalid_json(self):
        self.urlopen.return_value = raw_response(
            b"not valid JSON"
        )

        with self.assertRaises(
            fetch.SleeperScheduleFetchError
        ):
            fetch.fetch_json_array(self.url)

        self.assertEqual(
            self.urlopen.call_count,
            3
        )

    def test_rejects_invalid_utf8(self):
        self.urlopen.return_value = raw_response(
            b"\xff\xfe"
        )

        with self.assertRaises(
            fetch.SleeperScheduleFetchError
        ):
            fetch.fetch_json_array(self.url)

        self.assertEqual(
            self.urlopen.call_count,
            3
        )

    def test_retries_empty_json_array(self):
        payload = [{"game_id": "example"}]

        self.urlopen.side_effect = [
            response([]),
            response(payload)
        ]

        self.assertEqual(
            fetch.fetch_json_array(self.url),
            payload
        )

        self.sleep.assert_called_once_with(2)

    def test_rejects_persistent_empty_array(self):
        self.urlopen.return_value = response([])

        with self.assertRaises(
            fetch.SleeperScheduleFetchError
        ):
            fetch.fetch_json_array(self.url)

        self.assertEqual(
            self.urlopen.call_count,
            3
        )

    def test_rejects_nonarray_json(self):
        self.urlopen.return_value = response(
            {"error": "Unexpected object"}
        )

        with self.assertRaises(
            fetch.SleeperScheduleFetchError
        ):
            fetch.fetch_json_array(self.url)

        self.assertEqual(
            self.urlopen.call_count,
            3
        )

    def test_rejects_unexpected_http_status(self):
        self.urlopen.return_value = response(
            [{"game_id": "example"}],
            status=201
        )

        with self.assertRaises(
            fetch.SleeperScheduleFetchError
        ):
            fetch.fetch_json_array(self.url)

    def test_retrieves_both_schedule_endpoints(self):
        season = [{"game_id": "season-game"}]
        weekly = [{"game_id": "weekly-game"}]

        self.urlopen.side_effect = [
            response(season),
            response(weekly)
        ]

        result = fetch.fetch_sleeper_schedule(
            2026, 13
        )

        self.assertEqual(
            result["source"],
            "Sleeper"
        )

        self.assertEqual(
            result["expected_period"],
            {
                "season": 2026,
                "week": 13,
                "season_type": "REG"
            }
        )

        self.assertEqual(
            result["season_schedule"],
            season
        )

        self.assertEqual(
            result["weekly_scores"],
            weekly
        )

        self.assertEqual(
            self.urlopen.call_count,
            2
        )

        urls = [
            call.args[0].full_url
            for call in self.urlopen.call_args_list
        ]

        self.assertEqual(
            urls,
            [
                self.url,
                "https://api.sleeper.app/"
                "scores/nfl/regular/2026/13"
            ]
        )

    def test_records_collection_diagnostics(self):
        self.urlopen.side_effect = [
            response([{"game_id": "one"}]),
            response([
                {"game_id": "one"},
                {"game_id": "two"}
            ])
        ]

        timestamps = [
            "2026-12-04T14:00:00.000Z",
            "2026-12-04T14:00:01.000Z",
            "2026-12-04T14:00:02.000Z"
        ]

        with patch(
            "nfl_sleeper_schedule_fetch.utc_now",
            side_effect=timestamps
        ):
            result = fetch.fetch_sleeper_schedule(
                2026, 13
            )

        collection = result["collection"]

        self.assertEqual(
            collection["started_at"],
            timestamps[0]
        )

        self.assertEqual(
            collection["completed_at"],
            timestamps[2]
        )

        self.assertEqual(
            collection["season_schedule"],
            {
                "url": self.url,
                "retrieved_at": timestamps[1],
                "record_count": 1
            }
        )

        self.assertEqual(
            collection["weekly_scores"],
            {
                "url":
                    "https://api.sleeper.app/"
                    "scores/nfl/regular/2026/13",
                "retrieved_at": timestamps[2],
                "record_count": 2
            }
        )

    def test_preserves_complete_raw_metadata(self):
        season = [{"game_id": "example"}]

        weekly = [{
            "game_id": "example",
            "metadata": {
                "channel": "NBC/Peacock",
                "forecast_wind_speed": 16,
                "stadium_details": {
                    "name": "Example Stadium",
                    "playing_surface": "artificial"
                },
                "home_score": 17,
                "away_score": 10,
                "future_unknown_field": {
                    "nested": [1, 2, 3]
                }
            },
            "reactions": {"heart": 100},
            "total_views": 1000
        }]

        original = copy.deepcopy(weekly)

        self.urlopen.side_effect = [
            response(season),
            response(weekly)
        ]

        result = fetch.fetch_sleeper_schedule(
            2026, 13
        )

        self.assertEqual(
            result["weekly_scores"],
            original
        )

        self.assertEqual(
            weekly,
            original
        )

    def test_stops_if_season_retrieval_fails(self):
        self.urlopen.side_effect = http_error(
            404
        )

        with self.assertRaises(
            fetch.SleeperScheduleFetchError
        ):
            fetch.fetch_sleeper_schedule(
                2026, 13
            )

        self.urlopen.assert_called_once()

    def test_rejects_partial_collection(self):
        self.urlopen.side_effect = [
            response([{"game_id": "example"}]),
            http_error(503),
            http_error(503),
            http_error(503)
        ]

        with self.assertRaises(
            fetch.SleeperScheduleFetchError
        ):
            fetch.fetch_sleeper_schedule(
                2026, 13
            )

        self.assertEqual(
            self.urlopen.call_count,
            4
        )

        self.assertEqual(
            self.sleep.call_count,
            2
        )

    def test_leaves_schedule_completeness_to_adapter(self):
        payload = [{"game_id": "only-one-game"}]

        self.urlopen.return_value = response(
            payload
        )

        result = fetch.fetch_json_array(
            self.url
        )

        self.assertEqual(result, payload)

    def test_returns_utc_collection_timestamp(self):
        timestamp = fetch.utc_now()

        self.assertRegex(
            timestamp,
            r"^\d{4}-\d{2}-\d{2}T"
            r"\d{2}:\d{2}:\d{2}\.\d{3}Z$"
        )


if __name__ == "__main__":
    unittest.main()
