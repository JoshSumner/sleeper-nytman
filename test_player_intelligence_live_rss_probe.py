import io
import unittest
from datetime import datetime, timezone
from player_intelligence_live_rss_probe import fetch_feed, run_probe, FEED_URL

DIR = {'123': {'full_name': 'Alex Example', 'team': 'DEN'}}
DATE = 'Thu, 10 Dec 2026 12:00:00 GMT'
NOW = datetime(2026, 12, 10, 18, tzinfo=timezone.utc)

def xml(title='Alex Example cleared to play', url='https://www.denverbroncos.com/news/a', date=DATE):
    return ('<rss version="2.0"><channel><item><title>%s</title><link>%s</link><pubDate>%s</pubDate></item></channel></rss>' % (title, url, date)).encode()

class Response:
    status = 200
    headers = {'Content-Type': 'application/rss+xml'}
    def __init__(self, data, url=FEED_URL): self.data, self.url = data, url
    def geturl(self): return self.url
    def read(self, n): return self.data[:n]
    def __enter__(self): return self
    def __exit__(self, *args): pass

class LiveProbeTests(unittest.TestCase):
    def test_fetch_one_request(self):
        calls = []
        def opener(req, timeout):
            calls.append((req.full_url, timeout)); return Response(xml())
        self.assertEqual(fetch_feed(opener), xml())
        self.assertEqual(calls, [(FEED_URL, 30)])
    def test_redirect_rejected(self):
        with self.assertRaisesRegex(ValueError, 'redirect'):
            fetch_feed(lambda req, timeout: Response(xml(), 'https://example.com/rss'))
    def test_empty_rejected(self):
        with self.assertRaisesRegex(ValueError, 'empty'):
            fetch_feed(lambda req, timeout: Response(b''))
    def test_oversize_rejected(self):
        with self.assertRaisesRegex(ValueError, 'oversized'):
            fetch_feed(lambda req, timeout: Response(b'x' * 2_000_001))
    def test_bad_content_type(self):
        class Bad(Response): headers = {'Content-Type': 'text/html'}
        with self.assertRaisesRegex(ValueError, 'content type'):
            fetch_feed(lambda req, timeout: Bad(xml()))
    def test_known_headline(self):
        result = run_probe(xml(), DIR, 2026, 14, NOW)
        self.assertEqual(list(result['players']), ['123'])
        self.assertFalse(result['publicationAllowed'])
        self.assertFalse(result['reportingPeriodVerified'])
        self.assertFalse(result['sourcePermissionForPublicReuseVerified'])
    def test_generic_withheld(self):
        result = run_probe(xml('Denver Broncos injury report'), DIR, 2026, 14, NOW)
        self.assertEqual(result['players'], {})
        self.assertEqual(result['sourceReports'][0]['diagnostics']['withheld'], 1)
    def test_stale_withheld(self):
        result = run_probe(xml(date='Mon, 30 Nov 2026 12:00:00 GMT'), DIR, 2026, 14, NOW)
        self.assertEqual(result['players'], {})
        self.assertEqual(result['sourceReports'][0]['diagnostics']['outside_window'], 1)
    def test_other_host_withheld(self):
        self.assertEqual(run_probe(xml(url='https://other.example/a'), DIR, 2026, 14, NOW)['players'], {})
    def test_wrong_team_withheld(self):
        self.assertEqual(run_probe(xml(), {'123': {'full_name': 'Alex Example', 'team': 'SF'}}, 2026, 14, NOW)['players'], {})
    def test_bad_week_rejected(self):
        with self.assertRaises(ValueError): run_probe(xml(), DIR, 2026, 19, NOW)
    def test_no_entity_or_doctype(self):
        with self.assertRaises(ValueError): run_probe(b'<!DOCTYPE rss><rss/>', DIR, 2026, 14, NOW)

if __name__ == '__main__': unittest.main()
