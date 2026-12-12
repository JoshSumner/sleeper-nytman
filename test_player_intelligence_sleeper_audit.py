import io
import json
import unittest
from player_intelligence_sleeper_audit import audit, download_directory, SLEEPER_URL, MAX_BYTES


class FakeResponse:
    def __init__(self, payload, url=SLEEPER_URL):
        self.payload = payload
        self.url = url
    def __enter__(self): return self
    def __exit__(self, *args): return False
    def geturl(self): return self.url
    def read(self, size): return self.payload[:size]


class AuditTests(unittest.TestCase):
    def setUp(self):
        self.directory = {'101': {'full_name': 'Jayden Daniels', 'team': 'WAS'},
                          '102': {'full_name': 'Brock Purdy', 'team': 'SF'},
                          '103': {'full_name': 'Same Name', 'team': 'DEN'},
                          '104': {'full_name': 'Same Name', 'team': 'DEN'}}

    def test_exact_identity(self):
        result = audit(self.directory, [{'name': 'Jayden Daniels', 'team': 'WAS'}])
        self.assertEqual(result['results'][0]['sleeperPlayerId'], '101')
        self.assertTrue(result['auditOnly'])

    def test_team_mismatch_withheld(self):
        self.assertEqual(audit(self.directory, [{'name': 'Jayden Daniels', 'team': 'SF'}])['counts']['unmatched'], 1)

    def test_ambiguous_withheld(self):
        result = audit(self.directory, [{'name': 'Same Name', 'team': 'DEN'}])
        self.assertEqual(result['results'][0]['status'], 'ambiguous')
        self.assertNotIn('sleeperPlayerId', result['results'][0])

    def test_missing_withheld(self):
        self.assertEqual(audit(self.directory, [{'name': 'Missing Person', 'team': 'SF'}])['counts']['unmatched'], 1)

    def test_invalid_candidate_rejected(self):
        with self.assertRaises(ValueError): audit(self.directory, [{'name': 'X'}])

    def test_download_json(self):
        payload = json.dumps(self.directory).encode()
        self.assertEqual(download_directory(lambda req, timeout: FakeResponse(payload)), self.directory)

    def test_redirect_rejected(self):
        with self.assertRaises(ValueError):
            download_directory(lambda req, timeout: FakeResponse(b'{}', 'https://example.org'))

    def test_large_download_rejected(self):
        with self.assertRaises(ValueError):
            download_directory(lambda req, timeout: FakeResponse(b' ' * (MAX_BYTES + 1)))

    def test_bad_json_rejected(self):
        with self.assertRaises(json.JSONDecodeError):
            download_directory(lambda req, timeout: FakeResponse(b'not-json'))


if __name__ == '__main__': unittest.main()
