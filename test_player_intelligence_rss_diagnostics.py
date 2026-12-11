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
