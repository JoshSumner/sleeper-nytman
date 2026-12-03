"""Regression tests for explicitly dated NFL injury report lists."""

import unittest

from injury_dated_list_parser import extract_dated_list


class TestDatedListParser(unittest.TestCase):

    def make_report(
        self,
        team="Arizona Cardinals",
        week=13,
        practice_date="Wednesday, December 2",
        player="RB Example Runner (Back) - DNP"
    ):
        return f"""
        <article>
          <p><strong>{team} Injury Report Week {week}</strong></p>
          <p>{practice_date}<br/>
          {player}</p>
        </article>
        """

    def parse(self, **kwargs):
        return extract_dated_list(
            self.make_report(**kwargs),
            2026
        )

    def test_single_team_report(self):
        records = self.parse()
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0], {
            "team": "Arizona Cardinals",
            "week": 13,
            "player": "Example Runner",
            "position": "RB",
            "injury": "Back",
            "practice_date": "2026-12-02",
            "status": "DNP",
            "estimated": None,
            "production_eligible": False,
        })

    def test_two_team_report(self):
        html = """
        <article>
          <p><strong>Arizona Cardinals Injury Report Week 13</strong></p>
          <p>Wednesday, December 2<br/>
          RB Example Runner (Back) - DNP</p>
          <p><strong>Philadelphia Eagles Injury Report Week 13</strong></p>
          <p>Wednesday, December 2<br/>
          WR Example Receiver (Knee) - Full</p>
        </article>
        """
        records = extract_dated_list(html, 2026)
        self.assertEqual(len(records), 2)
        self.assertEqual(
            [(r["team"], r["player"]) for r in records],
            [
                ("Arizona Cardinals", "Example Runner"),
                ("Philadelphia Eagles", "Example Receiver"),
            ]
        )

    def test_dnp_participation(self):
        records = self.parse(
            player="RB Example Runner (Back) - DNP"
        )
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["status"], "DNP")

    def test_limited_participation(self):
        records = self.parse(
            player="RB Example Runner (Back) - Limited"
        )
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["status"], "LP")

    def test_full_participation(self):
        records = self.parse(
            player="RB Example Runner (Back) - Full"
        )
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["status"], "FP")

    def test_multiple_practice_dates(self):
        html = """
        <article>
          <p><strong>Arizona Cardinals Injury Report Week 13</strong></p>
          <p>Wednesday, December 2<br/>
          RB Example Runner (Back) - DNP</p>
          <p>Thursday, December 3<br/>
          RB Example Runner (Back) - Limited</p>
          <p>Friday, December 4<br/>
          RB Example Runner (Back) - Full</p>
        </article>
        """
        records = extract_dated_list(html, 2026)
        self.assertEqual(len(records), 3)
        self.assertEqual(
            [(r["practice_date"], r["status"]) for r in records],
            [
                ("2026-12-02", "DNP"),
                ("2026-12-03", "LP"),
                ("2026-12-04", "FP"),
            ]
        )

    def test_multiple_injury_descriptions(self):
        records = self.parse(
            player="WR Example Receiver (Glute/Elbow) - Limited"
        )
        self.assertEqual(len(records), 1)
        self.assertEqual(
            records[0]["injury"],
            "Glute/Elbow"
        )

    def test_unknown_estimated_status(self):
        records = self.parse()
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0]["estimated"])

    def test_production_eligibility_disabled(self):
        records = self.parse(
            player=(
                "RB Example Runner (Back) - DNP<br/>"
                "WR Example Receiver (Knee) - Limited<br/>"
                "TE Example Tight End (Ankle) - Full"
            )
        )
        self.assertEqual(len(records), 3)
        for record in records:
            self.assertIs(
                record["production_eligible"],
                False
            )

    def test_unknown_team_rejected(self):
        self.assertEqual(
            self.parse(team="Unknown Football Team"),
            []
        )

    def test_invalid_reporting_week_rejected(self):
        for week in (0, 23, 99):
            with self.subTest(week=week):
                self.assertEqual(
                    self.parse(week=week),
                    []
                )

    def test_missing_practice_date_rejected(self):
        self.assertEqual(
            self.parse(practice_date=""),
            []
        )

    def test_invalid_calendar_date_rejected(self):
        self.assertEqual(
            self.parse(
                practice_date="Wednesday, February 30"
            ),
            []
        )

    def test_weekday_date_mismatch_rejected(self):
        self.assertEqual(
            self.parse(
                practice_date="Monday, December 2"
            ),
            []
        )

    def test_unknown_position_rejected(self):
        self.assertEqual(
            self.parse(
                player="XYZ Example Player (Back) - DNP"
            ),
            []
        )

    def test_unsupported_participation_rejected(self):
        for status in ("Questionable", "Out", "Unknown"):
            with self.subTest(status=status):
                self.assertEqual(
                    self.parse(
                        player=f"RB Example Runner (Back) - {status}"
                    ),
                    []
                )


if __name__ == "__main__":
    unittest.main()
