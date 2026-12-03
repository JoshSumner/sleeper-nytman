import unittest

from datetime import datetime, timezone

from nfl_reporting_calendar import (
    build_reporting_calendar,
    parse_kickoff,
)


class TestNFLReportingCalendar(unittest.TestCase):

    def test_standard_game_schedules(self):
        cases = [
            (
                "2026-12-03T20:15:00-05:00",
                ["monday", "tuesday", "wednesday"]
            ),
            (
                "2026-12-04T20:15:00-05:00",
                ["tuesday", "wednesday", "thursday"]
            ),
            (
                "2026-12-05T20:15:00-05:00",
                ["tuesday", "wednesday", "thursday"]
            ),
            (
                "2026-12-06T13:00:00-05:00",
                ["wednesday", "thursday", "friday"]
            ),
            (
                "2026-12-07T20:15:00-05:00",
                ["thursday", "friday", "saturday"]
            ),
            (
                "2026-12-09T20:15:00-05:00",
                ["sunday", "monday", "tuesday"]
            ),
        ]

        for kickoff, expected in cases:
            with self.subTest(kickoff=kickoff):
                calendar = build_reporting_calendar(
                    kickoff
                )

                actual = [
                    report["day"]
                    for report in calendar["reports"]
                ]

                self.assertEqual(actual, expected)

                self.assertTrue(
                    calendar["reports"][-1]
                    ["game_status_expected"]
                )

                self.assertFalse(
                    any(
                        report["game_status_expected"]
                        for report in
                        calendar["reports"][:-1]
                    )
                )

    def test_sunday_reporting_dates(self):
        calendar = build_reporting_calendar(
            "2026-12-06T13:00:00-05:00"
        )

        self.assertEqual(
            [
                report["date"]
                for report in calendar["reports"]
            ],
            [
                "2026-12-02",
                "2026-12-03",
                "2026-12-04"
            ]
        )

    def test_upcoming_and_due_reports(self):
        now = datetime(
            2026, 12, 2, 23, 0,
            tzinfo=timezone.utc
        )

        calendar = build_reporting_calendar(
            "2026-12-06T13:00:00-05:00",
            now=now
        )

        self.assertEqual(
            [
                report["window_status"]
                for report in calendar["reports"]
            ],
            ["DUE", "UPCOMING", "UPCOMING"]
        )

    def test_deadline_boundary(self):
        kickoff = "2026-12-06T13:00:00-05:00"

        before = datetime(
            2026, 12, 2, 20, 59,
            tzinfo=timezone.utc
        )

        at_deadline = datetime(
            2026, 12, 2, 21, 0,
            tzinfo=timezone.utc
        )

        self.assertEqual(
            build_reporting_calendar(
                kickoff, now=before
            )["reports"][0]["window_status"],
            "UPCOMING"
        )

        self.assertEqual(
            build_reporting_calendar(
                kickoff, now=at_deadline
            )["reports"][0]["window_status"],
            "DUE"
        )

    def test_utc_kickoff_uses_eastern_game_day(self):
        kickoff = parse_kickoff(
            "2026-12-08T01:15:00Z"
        )

        self.assertEqual(
            kickoff.strftime("%A"),
            "Monday"
        )

        self.assertEqual(
            kickoff.date().isoformat(),
            "2026-12-07"
        )

    def test_daylight_saving_time(self):
        calendar = build_reporting_calendar(
            "2026-09-13T17:00:00Z"
        )

        self.assertEqual(
            calendar["reports"][0]["expected_by"],
            "2026-09-09T16:00:00-04:00"
        )

    def test_year_transition(self):
        calendar = build_reporting_calendar(
            "2027-01-03T13:00:00-05:00"
        )

        self.assertEqual(
            [
                report["date"]
                for report in calendar["reports"]
            ],
            [
                "2026-12-30",
                "2026-12-31",
                "2027-01-01"
            ]
        )

    def test_four_report_override(self):
        calendar = build_reporting_calendar(
            "2026-12-06T13:00:00-05:00",
            report_offsets=(-5, -4, -3, -2)
        )

        self.assertEqual(
            len(calendar["reports"]),
            4
        )

        self.assertEqual(
            calendar["calendar_basis"],
            "override"
        )

        self.assertEqual(
            calendar["reports"][0]["day"],
            "tuesday"
        )

    def test_unsupported_game_day(self):
        calendar = build_reporting_calendar(
            "2026-12-08T20:15:00-05:00"
        )

        self.assertEqual(
            calendar["calendar_status"],
            "UNVERIFIED"
        )

        self.assertEqual(
            calendar["reports"],
            []
        )

    def test_invalid_kickoff(self):
        for value in (
            None,
            "",
            "invalid",
            "2026-12-06T13:00:00"
        ):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    build_reporting_calendar(value)

    def test_invalid_report_offsets(self):
        for offsets in (
            (0,),
            (1,),
            ("-3",),
            (True,)
        ):
            with self.subTest(offsets=offsets):
                with self.assertRaises(ValueError):
                    build_reporting_calendar(
                        "2026-12-06T13:00:00-05:00",
                        report_offsets=offsets
                    )


if __name__ == "__main__":
    unittest.main()
