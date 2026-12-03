import unittest

from injury_report_extractor import extract


class TestInjuryReportExtractor(unittest.TestCase):

    def build_report(self, include_game_status=False):
        game_header = (
            "<th>Game Status</th>"
            if include_game_status else ""
        )

        game_value = (
            "<td>Questionable</td>"
            if include_game_status else ""
        )

        return f"""
        <html>
          <head>
            <title>Week 13 Injury Report</title>
          </head>
          <body>
            <h2>Philadelphia Eagles</h2>
            <table>
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Position</th>
                  <th>Injury</th>
                  <th>Wednesday</th>
                  {game_header}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Test Player</td>
                  <td>RB</td>
                  <td>Ankle</td>
                  <td>LP</td>
                  {game_value}
                </tr>
              </tbody>
            </table>
          </body>
        </html>
        """

    def test_practice_without_game_status(self):
        report = extract(
            self.build_report()
        )

        self.assertEqual(len(report["teams"]), 1)
        self.assertEqual(report["warnings"], [])

        team = report["teams"][0]

        self.assertEqual(
            team["team"],
            "Philadelphia Eagles"
        )

        self.assertEqual(len(team["players"]), 1)

        player = team["players"][0]

        self.assertEqual(player["player"], "Test Player")
        self.assertEqual(player["position"], "RB")
        self.assertEqual(player["injury"], "Ankle")

        self.assertEqual(
            player["practice"]["wednesday"]["status"],
            "LP"
        )

        self.assertIsNone(player["game_status"])

    def test_practice_with_game_status(self):
        report = extract(
            self.build_report(
                include_game_status=True
            )
        )

        self.assertEqual(len(report["teams"]), 1)
        self.assertEqual(report["warnings"], [])

        player = report["teams"][0]["players"][0]

        self.assertEqual(
            player["practice"]["wednesday"]["status"],
            "LP"
        )

        self.assertEqual(
            player["game_status"],
            "Questionable"
        )

    def test_table_without_practice_days_is_skipped(self):
        html = self.build_report().replace(
            "<th>Wednesday</th>",
            "<th>Notes</th>"
        )

        report = extract(html)

        self.assertEqual(report["teams"], [])

class TestDatedListBaseline(unittest.TestCase):

    def test_dated_paragraph_report_is_not_a_table(self):
        html = """
        <article>
          <p><strong>Arizona Cardinals Injury Report Week 13</strong></p>
          <p>Wednesday, December 2<br/>
          RB Example Runner (Back) - DNP<br/>
          OG Example Guard (Ankle) - Limited</p>
          <p><strong>Philadelphia Eagles Injury Report Week 13</strong></p>
          <p>Wednesday, December 2<br/>
          WR Example Receiver (Knee) - Full</p>
        </article>
        """
        report = extract(html)
        self.assertEqual(report["teams"], [])
        self.assertIn(
            "No matching injury report tables found",
            report["warnings"]
        )
if __name__ == "__main__":
    unittest.main()
