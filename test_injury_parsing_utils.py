
#!/usr/bin/env python3
"""Regression tests for NFL injury parsing utilities."""

import unittest


from injury_parsing_utils import (
    normalize_text,
    normalize_status,
    parse_player_entry,
    split_day_and_player,
    fuzzy_practice_status,
)



class InjuryParsingTests(unittest.TestCase):

    def test_footnote_marker(self):
        result = parse_player_entry(
            "^No. 15 WR Ben Skowronek (Calf) – Out"
        )
        self.assertTrue(result.ok, result.error)
        self.assertEqual(result.record["player"], "Ben Skowronek")
        self.assertEqual(result.record["status"], "Out")
        self.assertEqual(result.record["footnote_markers"], "^")

    def test_different_separator(self):
        for separator in ("-", "–", "—", ":"):
            with self.subTest(separator=separator):
                result = parse_player_entry(
                    f"No. 15 WR Ben Skowronek (Calf) "
                    f"{separator} OUT"
                )
                self.assertTrue(result.ok, result.error)
                self.assertEqual(result.record["status"], "Out")

    def test_starred_day_heading(self):
        result = split_day_and_player(
            "*Thursday, November 26 *"
            "No. 13 WR Pat Bryant (Ankle) – FP"
        )
        self.assertEqual(result["day"], "thursday")
        self.assertTrue(
            result["remainder"].startswith("No. 13 WR")
        )

        player = parse_player_entry(result["remainder"])
        self.assertTrue(player.ok, player.error)
        self.assertEqual(player.record["player"], "Pat Bryant")
        self.assertEqual(player.record["status"], "FP")

    def test_malformed_injury_with_roster(self):
        result = parse_player_entry(
            "TE Tommy Tremble knee) – LP",
            roster_names=["Tommy Tremble"]
        )
        self.assertTrue(result.ok, result.error)
        self.assertEqual(result.record["player"], "Tommy Tremble")
        self.assertEqual(result.record["injury"], "knee")
        self.assertEqual(result.record["status"], "LP")

    def test_ambiguous_entry_is_rejected(self):
        result = parse_player_entry(
            "TE Tommy Tremble knee) – LP"
        )
        self.assertFalse(result.ok)
        self.assertIn("Ambiguous", result.error)

    def test_unknown_status_is_rejected(self):
        result = parse_player_entry(
            "WR Example Player (Knee) – UNKNOWN"
        )
        self.assertFalse(result.ok)

    def test_normalization(self):
        self.assertEqual(
            normalize_status("QUESTIONABLE"),
            "Questionable"
        )
        self.assertEqual(
            normalize_status("Full Participation"),
            "FP"
        )
        self.assertEqual(
            normalize_text("  Knee\xa0 —   Ankle  "),
            "Knee - Ankle"
        )


    def test_fuzzy_practice_typos(self):
        examples = {
            "Full Participaton": "FP",
            "Limited Particiption": "LP",
            "Did Not Particpate": "DNP",
        }

        for raw, expected in examples.items():
            with self.subTest(raw=raw):
                result = fuzzy_practice_status(raw)
                self.assertEqual(
                    result["status"], expected
                )

    def test_fuzzy_rejects_unknown(self):
        result = fuzzy_practice_status(
            "Player did some drills"
        )
        self.assertIsNone(result["status"])

    def test_fuzzy_exact_match(self):
        result = fuzzy_practice_status(
            "Full Participation"
        )
        self.assertEqual(result["status"], "FP")
        self.assertEqual(result["method"], "exact")
        
    def test_repeated_exact_statuses(self):
        samples = [
            ("Did Not Participate", "DNP"),
            ("Full Participation", "FP"),
            ("Limited Participation", "LP"),
        ]

        for raw, expected in samples:
            for _ in range(10):
                self.assertEqual(
                    normalize_status(raw),
                    expected
                )

    def test_identical_practice_statuses(self):
        from injury_report_extractor import extract

        html = """
        <html>
          <head><title>Test Injury Report</title></head>
          <body>
            <h3>Tennessee Titans</h3>
            <table>
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Position</th>
                  <th>Injury</th>
                  <th>Wednesday</th>
                  <th>Thursday</th>
                  <th>Friday</th>
                  <th>Game Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Terrell Burgess</td>
                  <td>S</td>
                  <td>Knee</td>
                  <td>Did Not Participate</td>
                  <td>Did Not Participate</td>
                  <td>Did Not Participate</td>
                  <td>Out</td>
                </tr>
              </tbody>
            </table>
          </body>
        </html>
        """

        report = extract(html)

        self.assertEqual(report["warnings"], [])
        self.assertEqual(len(report["teams"]), 1)

        player = report["teams"][0]["players"][0]

        for day in ("wednesday", "thursday", "friday"):
            self.assertEqual(
                player["practice"][day]["status"],
                "DNP"
            )


if __name__ == "__main__":
    unittest.main(verbosity=2)
