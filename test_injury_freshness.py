
#!/usr/bin/env python3
"""Tests for NFL injury-report freshness checks."""

import unittest

from injury_freshness import check_freshness


class FreshnessTests(unittest.TestCase):

    def test_current_report(self):
        report = {
            "season": 2026,
            "week": 12,
            "season_type": "REG",
        }

        result = check_freshness(
            report, 2026, 12, "REG"
        )

        self.assertEqual(
            result["status"], "CURRENT"
        )

    def test_old_week(self):
        report = {
            "season": 2026,
            "week": 11,
        }

        result = check_freshness(
            report, 2026, 12
        )

        self.assertEqual(
            result["status"], "STALE"
        )

    def test_old_season(self):
        report = {
            "season": 2025,
            "week": 12,
        }

        result = check_freshness(
            report, 2026, 12
        )

        self.assertEqual(
            result["status"], "STALE"
        )

    def test_missing_metadata(self):
        report = {
            "season": None,
            "week": None,
        }

        result = check_freshness(
            report, 2026, 12
        )

        self.assertEqual(
            result["status"], "UNVERIFIED"
        )

    def test_partial_metadata(self):
        report = {
            "season": 2026,
            "week": None,
        }

        result = check_freshness(
            report, 2026, 12
        )

        self.assertEqual(
            result["status"], "UNVERIFIED"
        )

    def test_wrong_season_type(self):
        report = {
            "season": 2026,
            "week": 12,
            "season_type": "PRE",
        }

        result = check_freshness(
            report, 2026, 12, "REG"
        )

        self.assertEqual(
            result["status"], "STALE"
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
