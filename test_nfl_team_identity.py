import unittest

from nfl_team_identity import (
    TEAM_FULL_NAMES,
    TEAM_NICKNAMES,
    resolve_team_name,
)

from injury_daily_parser import extract_daily_report
from injury_list_parser import extract_list_report
from injury_numbered_parser import extract_numbered_report


class TestNFLTeamIdentity(unittest.TestCase):

    def test_all_full_team_names(self):
        self.assertEqual(
            len(TEAM_FULL_NAMES), 32
        )

    def test_all_team_nicknames(self):
        self.assertEqual(
            len(TEAM_NICKNAMES), 32
        )

    def test_team_identity_resolution(self):
        cases = {
            "PHI": "Philadelphia Eagles",
            "Eagles": "Philadelphia Eagles",
            "Cardinals": "Arizona Cardinals",
            "NYG": "New York Giants",
            "49ers": "San Francisco 49ers",
            "Chiefs": "Kansas City Chiefs",
            "Seattle Seahawks": "Seattle Seahawks"
        }

        for label, expected in cases.items():
            with self.subTest(label=label):
                self.assertEqual(
                    resolve_team_name(label),
                    expected
                )

    def test_unknown_team_rejected(self):
        for label in (
            "",
            "Unknown Team",
            "New York",
            "Los Angeles"
        ):
            with self.subTest(label=label):
                self.assertIsNone(
                    resolve_team_name(label)
                )

    def test_daily_parser_new_matchup(self):
        html = """
        <article>
          <h2>Wednesday Injury Report</h2>

          <h3>Eagles Injury Report</h3>
          <p>Limited Participation<br>
          RB Test Player (Ankle)</p>

          <h3>Cardinals Injury Report</h3>
          <p>Full Participation<br>
          WR Second Player (Knee)</p>
        </article>
        """

        report = extract_daily_report(html)

        teams = {
            team["team"]: team["players"]
            for team in report["teams"]
        }

        self.assertEqual(
            set(teams),
            {
                "Philadelphia Eagles",
                "Arizona Cardinals"
            }
        )

        self.assertEqual(
            teams["Philadelphia Eagles"][0]
            ["practice"]["wednesday"]["status"],
            "LP"
        )

        self.assertEqual(
            teams["Arizona Cardinals"][0]
            ["practice"]["wednesday"]["status"],
            "FP"
        )

    def test_daily_parser_original_matchup(self):
        html = """
        <article>
          <h2>Tuesday Injury Report</h2>
          <h3>Cowboys Injury Report</h3>
          <p>Did Not Participate<br>
          WR Test Player (Ankle)</p>
        </article>
        """

        report = extract_daily_report(html)

        self.assertEqual(
            report["teams"][0]["team"],
            "Dallas Cowboys"
        )

        self.assertEqual(
            report["teams"][0]["players"][0]
            ["practice"]["tuesday"]["status"],
            "DNP"
        )

    def test_list_parser_new_matchup(self):
        html = """
        <article>
          <h3>Giants</h3>
          <ul>
            <li>RB Test Player (Ankle) - LP (Wed)</li>
          </ul>

          <h3>49ers</h3>
          <ul>
            <li>WR Second Player (Knee) - FP (Wed)</li>
          </ul>
        </article>
        """

        report = extract_list_report(html)

        teams = {
            team["team"]: team["players"]
            for team in report["teams"]
        }

        self.assertEqual(
            set(teams),
            {
                "New York Giants",
                "San Francisco 49ers"
            }
        )

        self.assertEqual(
            teams["New York Giants"][0]
            ["practice"]["wednesday"]["status"],
            "LP"
        )

    def test_list_parser_original_team(self):
        html = """
        <article>
          <h3>Buccaneers</h3>
          <ul>
            <li>WR Test Player (Knee) - DNP (Thu)</li>
          </ul>
        </article>
        """

        report = extract_list_report(html)

        self.assertEqual(
            report["teams"][0]["team"],
            "Tampa Bay Buccaneers"
        )

    def test_numbered_parser_new_matchup(self):
        html = """
        <article>
          <p>Kansas City Chiefs Participation/Injury Report</p>
          <p>Monday, November 30<br>
          No. 10 RB Test Player (Ankle) - LP</p>

          <p>Los Angeles Rams Participation/Injury Report</p>
          <p>Monday, November 30<br>
          No. 11 WR Second Player (Knee) - FP</p>
        </article>
        """

        report = extract_numbered_report(html)

        teams = {
            team["team"]: team["players"]
            for team in report["teams"]
        }

        self.assertEqual(
            set(teams),
            {
                "Kansas City Chiefs",
                "Los Angeles Rams"
            }
        )

        self.assertEqual(
            teams["Kansas City Chiefs"][0]
            ["practice"]["monday"]["status"],
            "LP"
        )

    def test_numbered_parser_original_team(self):
        html = """
        <article>
          <p>Pittsburgh Steelers Participation/Injury Report</p>
          <p>Wednesday, December 2<br>
          No. 10 RB Test Player (Ankle) - DNP</p>
        </article>
        """

        report = extract_numbered_report(html)

        self.assertEqual(
            report["teams"][0]["team"],
            "Pittsburgh Steelers"
        )

        self.assertEqual(
            report["teams"][0]["players"][0]
            ["practice"]["wednesday"]["status"],
            "DNP"
        )


if __name__ == "__main__":
    unittest.main()
