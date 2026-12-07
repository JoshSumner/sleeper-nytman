import unittest

from unittest.mock import patch

from nfl_injury_report_verification import evaluate_report


class TestNFLInjuryReportVerification(
    unittest.TestCase
):

    def setUp(self):
        self.schedule = {
            "season": 2026,
            "week": 13,
            "season_type": "REG"
        }

        self.matchup = {
            "home_team": "ARI",
            "away_team": "PHI"
        }

        self.url = (
            "https://www.philadelphiaeagles.com/"
            "news/test-injury-report"
        )

        self.html = """
        <article>
          <h2>Wednesday Injury Report</h2>
          <h3>Eagles Injury Report</h3>
          <p>Limited Participation<br>
          RB Test Player (Ankle)</p>
        </article>
        """

    def evaluate(self, html=None):
        return evaluate_report(
            self.html if html is None else html,
            self.url,
            self.schedule,
            self.matchup
        )

    def test_daily_parser_extraction(self):
        result = self.evaluate()

        self.assertEqual(
            result["record_count"], 1
        )

        record = result["records"][0]

        self.assertEqual(record["team"], "PHI")
        self.assertEqual(record["day"], "wednesday")
        self.assertEqual(record["status"], "LP")

    def test_all_parsers_evaluated(self):
        result = self.evaluate()

        self.assertEqual(
            {
                item["parser"]
                for item in result["parser_results"]
            },
            {"table", "daily", "list", "numbered"}
        )

    def test_extracted_records_remain_unverified(self):
        result = self.evaluate()

        self.assertEqual(
            result["verified_record_count"], 0
        )

        self.assertEqual(
            result["records"][0]
            ["verification_status"],
            "UNVERIFIED"
        )

    def test_unexpected_team_excluded(self):
        html = self.html.replace(
            "Eagles Injury Report",
            "Cowboys Injury Report"
        )

        result = self.evaluate(html)

        self.assertEqual(
            result["record_count"], 0
        )

        daily = next(
            item for item in result["parser_results"]
            if item["parser"] == "daily"
        )

        self.assertIn(
            "Dallas Cowboys",
            daily["unexpected_teams"]
        )

    def test_empty_report(self):
        result = self.evaluate(
            "<html><body>No report</body></html>"
        )

        self.assertEqual(
            result["record_count"], 0
        )

        self.assertEqual(
            result["verified_record_count"], 0
        )

    def test_wrong_selected_week(self):
        html = self.html + """
        <select>
          <option selected
            value="/team/injury-report/week/REG-12">
            Week 12
          </option>
        </select>
        """

        result = self.evaluate(html)

        self.assertIn(
            "Selected report week mismatch",
            result["period_conflicts"]
        )

        self.assertEqual(
            result["records"][0]
            ["verification_status"],
            "REJECTED_PERIOD"
        )

    def test_wrong_selected_season_type(self):
        html = self.html + """
        <select>
          <option selected
            value="/team/injury-report/week/PRE-13">
            Week 13
          </option>
        </select>
        """

        result = self.evaluate(html)

        self.assertIn(
            "Selected report season type mismatch",
            result["period_conflicts"]
        )

    def make_report(self, status):
        return {
            "teams": [{
                "team": "Philadelphia Eagles",
                "players": [{
                    "player": "Test Player",
                    "position": "RB",
                    "injury": "Ankle",
                    "practice": {
                        "wednesday": {
                            "status": status,
                            "estimated": False
                        }
                    }
                }]
            }],
            "warnings": []
        }

    def test_duplicate_observations_merged(self):
        report = self.make_report("LP")

        with patch.dict(
            "nfl_injury_report_verification.PARSERS",
            {
                "daily": lambda *a, **k: report,
                "list": lambda *a, **k: report
            },
            clear=True
        ):
            result = self.evaluate()

        self.assertEqual(
            result["record_count"], 1
        )

        self.assertEqual(
            result["records"][0]["parsers"],
            ["daily", "list"]
        )

    def test_game_designation_preserved_without_changing_practice_status(self):
        first = self.make_report("LP")
        second = self.make_report("LP")
        first["teams"][0]["players"][0]["game_status"] = "Questionable"
        with patch.dict("nfl_injury_report_verification.PARSERS", {
            "daily": lambda *a, **k: first,
            "list": lambda *a, **k: second
        }, clear=True):
            record = self.evaluate()["records"][0]
            self.assertEqual(record["game_status"], "QUESTIONABLE")
            self.assertEqual(record["status"], "LP")
            self.assertFalse(record["game_status_conflict"])
            second["teams"][0]["players"][0]["game_status"] = "Out"
            record = self.evaluate()["records"][0]
            self.assertIsNone(record["game_status"])
            self.assertTrue(record["game_status_conflict"])
            self.assertEqual(record["status"], "LP")

    def test_conflicting_statuses_isolated(self):
        limited = self.make_report("LP")
        full = self.make_report("FP")

        with patch.dict(
            "nfl_injury_report_verification.PARSERS",
            {
                "daily": lambda *a, **k: limited,
                "list": lambda *a, **k: full
            },
            clear=True
        ):
            result = self.evaluate()

        self.assertEqual(
            result["record_count"], 0
        )

        self.assertEqual(
            result["conflict_count"], 1
        )

    def test_parser_failure_isolated(self):
        def fail(*args, **kwargs):
            raise ValueError("Unsupported format")

        report = self.make_report("LP")

        with patch.dict(
            "nfl_injury_report_verification.PARSERS",
            {
                "daily": lambda *a, **k: report,
                "list": fail
            },
            clear=True
        ):
            result = self.evaluate()

        self.assertEqual(
            result["record_count"], 1
        )

        failed = next(
            item for item in result["parser_results"]
            if item["parser"] == "list"
        )

        self.assertEqual(
            failed["status"], "FAILED"
        )


if __name__ == "__main__":
    unittest.main()
