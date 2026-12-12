"""Regression coverage for review-only headline diagnostics."""
import unittest
from datetime import datetime, timezone
from player_intelligence_live_rss_probe import run_probe
from test_player_intelligence_live_rss_probe import DIR, NOW, DATE, xml


def feed(items):
    return ('<rss version="2.0"><channel>' + ''.join(
        '<item><title>%s</title><link>https://www.denverbroncos.com/news/%s</link><pubDate>%s</pubDate><description>Private body content must not be included</description></item>'
        % (title, i, date) for i, (title, date) in enumerate(items)
    ) + '</channel></rss>').encode()


class DiagnosticTests(unittest.TestCase):
    def test_unrecognized_injury_report_has_reason(self):
        result = run_probe(xml('Broncos Week 14 injury report'), DIR, 2026, 14, NOW)
        details = result['sourceReports'][0]['diagnostics']
        self.assertEqual(details['recentArticles'][0]['classification'], 'structured_practice_report')
        self.assertEqual(details['recentArticles'][0]['reason'], 'unrecognized_headline_pattern')
        self.assertEqual(details['reasonCounts']['unrecognized_headline_pattern'], 1)

    def test_recognized_record_has_source_and_outcome(self):
        result = run_probe(xml(), DIR, 2026, 14, NOW)
        row = result['sourceReports'][0]['diagnostics']['recentArticles'][0]
        self.assertEqual(row['outcome'], 'recognized')
        self.assertEqual(row['reason'], 'recognized_supported_fact')
        self.assertTrue(row['url'].startswith('https://www.denverbroncos.com/'))
        self.assertIn('2026-12-10', row['publishedAt'])

    def test_missing_identity_has_specific_reason(self):
        result = run_probe(xml('Unknown Player cleared to play'), DIR, 2026, 14, NOW)
        self.assertEqual(result['sourceReports'][0]['diagnostics']['recentArticles'][0]['reason'], 'no_unique_player_match')

    def test_ambiguous_identity_has_specific_reason(self):
        directory = {'1': {'full_name':'Alex Example','team':'DEN'}, '2': {'full_name':'Alex Example','team':'DEN'}}
        result = run_probe(xml(), directory, 2026, 14, NOW)
        self.assertEqual(result['sourceReports'][0]['diagnostics']['recentArticles'][0]['reason'], 'ambiguous_player_match')

    def test_outside_window_excluded_from_recent_diagnostics(self):
        result = run_probe(feed([('Old article','Mon, 30 Nov 2026 12:00:00 GMT'),('New team news',DATE)]), DIR, 2026, 14, NOW)
        details = result['sourceReports'][0]['diagnostics']
        self.assertEqual(details['outside_window'], 1)
        self.assertEqual(len(details['recentArticles']), 1)
        self.assertEqual(details['recentArticles'][0]['title'], 'New team news')

    def test_no_article_body_retained(self):
        result = run_probe(feed([('Broncos team update', DATE)]), DIR, 2026, 14, NOW)
        self.assertNotIn('Private body content', str(result))

    def test_title_bounded(self):
        result = run_probe(xml('X' * 1000), DIR, 2026, 14, NOW)
        self.assertLessEqual(len(result['sourceReports'][0]['diagnostics']['recentArticles'][0]['title']), 180)

    def test_legacy_extract_contract_unchanged(self):
        from player_intelligence_rss_pilot import extract
        events, details = extract(xml(), 'DEN', 'www.denverbroncos.com', DIR,
                                  '2026-12-03T18:00:00+00:00', NOW.isoformat())
        self.assertNotIn('recentArticles', details)
        self.assertEqual(details['recognized'], 1)

if __name__ == '__main__': unittest.main()

class RealHeadlineRegressionTests(unittest.TestCase):
    """Real Denver headlines from prior live diagnostic artifact; synthetic XML wrappers."""
    def test_return_and_practice_headlines(self):
        directory = {'100': {'full_name': 'Eyioma Uwazurike', 'team': 'DEN'}}
        data = feed([
            ('Broncos designate DL Eyioma Uwazurike for return from IR', 'Wed, 09 Dec 2026 22:48:37 GMT'),
            ('Injury Report: DL Eyioma Uwazurike a full participant in return to Broncos practice', 'Wed, 09 Dec 2026 22:56:22 GMT'),
        ])
        result = run_probe(data, directory, 2026, 14, NOW)
        self.assertEqual(result['sourceReports'][0]['diagnostics']['recognized'], 2)
        self.assertEqual(len(result['players']), 1)
        player = result['players']['100']
        self.assertEqual(player['latestKind'], 'practice_full')
        self.assertIn('designated to return', player['summary'])
        self.assertIn('participated fully', player['summary'])
        self.assertEqual(len(player['sources']), 2)

    def test_ir_activation_supported_in_explicit_window(self):
        from player_intelligence_rss_pilot import extract
        directory = {'101': {'full_name': 'RJ Harvey', 'team': 'DEN'}}
        data = feed([('Broncos activate RB RJ Harvey from IR', 'Sat, 05 Dec 2026 21:38:00 GMT')])
        events, details = extract(data, 'DEN', 'www.denverbroncos.com', directory,
                                  '2026-12-04T00:00:00Z', '2026-12-11T00:00:00Z', reporting_week=14)
        self.assertEqual(details['recognized'], 1)
        self.assertEqual(events[0]['kind'], 'active')

    def test_week_13_questionable_withheld(self):
        directory = {'101': {'full_name': 'RJ Harvey', 'team': 'DEN'}}
        data = feed([("Injury Report: RB RJ Harvey listed as questionable for Broncos' Week 13 game vs. Dolphins", DATE)])
        result = run_probe(data, directory, 2026, 14, NOW)
        self.assertEqual(result['sourceReports'][0]['diagnostics']['reasonCounts']['explicit_week_mismatch'], 1)
        self.assertEqual(result['players'], {})

    def test_older_activation_not_current_week(self):
        directory = {'101': {'full_name': 'RJ Harvey', 'team': 'DEN'}}
        data = feed([('Broncos activate RB RJ Harvey from IR', 'Sat, 05 Dec 2026 21:38:00 GMT')])
        result = run_probe(data, directory, 2026, 14, NOW)
        self.assertEqual(result['sourceReports'][0]['diagnostics']['outside_window'], 1)
        self.assertFalse(result['players'])

    def test_nonmatching_or_ambiguous_names_withheld(self):
        directory = {'100': {'full_name': 'Eyioma Uwazurike', 'team': 'DEN'}, '101': {'full_name': 'Eyioma Uwazurike', 'team': 'DEN'}}
        data = feed([('Broncos designate DL Eyioma Uwazurike for return from IR', DATE)])
        result = run_probe(data, directory, 2026, 14, NOW)
        self.assertEqual(result['sourceReports'][0]['diagnostics']['reasonCounts']['ambiguous_player_match'], 1)
        self.assertFalse(result['players'])

    def test_no_guessing_from_general_headlines(self):
        directory = {'100': {'full_name': 'Eyioma Uwazurike', 'team': 'DEN'}}
        data = feed([('Broncos discuss DL Eyioma Uwazurike return to practice', DATE)])
        result = run_probe(data, directory, 2026, 14, NOW)
        self.assertEqual(result['sourceReports'][0]['diagnostics']['reasonCounts']['unrecognized_headline_pattern'], 1)
        self.assertFalse(result['players'])
