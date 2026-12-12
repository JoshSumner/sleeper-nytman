import json
import unittest
from pathlib import Path
from player_intelligence_data import build_snapshot
from validate_player_intelligence_sample import validate

FIXTURES = Path(__file__).with_name('player_intelligence_fixtures')


class SampleWorkflowTests(unittest.TestCase):
    def make_snapshot(self):
        return build_snapshot(
            json.loads((FIXTURES / 'sample_events.json').read_text()),
            json.loads((FIXTURES / 'sample_players.json').read_text()),
            2026, 14, '2026-12-07T00:00:00Z', '2026-12-11T00:00:00Z', {'example.org'})

    def test_fixture_snapshot_validates(self):
        self.assertTrue(validate(self.make_snapshot()))

    def test_context_and_latest_event(self):
        s = self.make_snapshot()
        self.assertIn('encouraging imaging', s['players']['synthetic_001']['summary'])
        self.assertIn('cleared to play', s['players']['synthetic_001']['summary'])

    def test_rejects_non_prototype(self):
        s = self.make_snapshot(); s['prototypeOnly'] = False
        with self.assertRaises(ValueError): validate(s)

    def test_rejects_real_or_unknown_identity(self):
        s = self.make_snapshot(); s['players']['1234'] = s['players'].pop('synthetic_001')
        with self.assertRaises(ValueError): validate(s)

    def test_rejects_wrong_period(self):
        s = self.make_snapshot(); s['week'] = 15
        with self.assertRaises(ValueError): validate(s)

    def test_rejects_unapproved_source(self):
        s = self.make_snapshot(); s['players']['synthetic_002']['sources'][0]['url'] = 'https://unknown.example/path'
        with self.assertRaises(ValueError): validate(s)

    def test_rejects_missing_summary(self):
        s = self.make_snapshot(); s['players']['synthetic_002']['summary'] = ''
        with self.assertRaises(ValueError): validate(s)


if __name__ == '__main__': unittest.main()
