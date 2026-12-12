import unittest
from player_intelligence_data import build_snapshot

START = '2026-12-07T00:00:00Z'
END = '2026-12-11T00:00:00Z'
URL = 'https://www.commanders.com/news/sample'
DIRECTORY = {'12345': {'full_name': 'Jayden Daniels', 'team': 'WAS'}, '67890': {'full_name': 'Alex Smith Jr.', 'team': 'WAS'}}


def event(**overrides):
    e = {'name': 'Jayden Daniels', 'team': 'WAS', 'kind': 'medical', 'text': 'Daniels had encouraging MRI results.', 'sourceUrl': URL, 'publishedAt': '2026-12-08T00:00:00Z'}
    e.update(overrides)
    return e


def run(events, directory=None):
    return build_snapshot(events, DIRECTORY if directory is None else directory, 2026, 14, START, END, {'www.commanders.com'})


class PlayerIntelligenceTests(unittest.TestCase):
    def test_exact_sleeper_id(self):
        self.assertEqual(list(run([event()])['players']), ['12345'])

    def test_suffix_normalization(self):
        self.assertIn('67890', run([event(name='Alex Smith')])['players'])

    def test_unknown_name_rejected(self):
        self.assertEqual(run([event(name='Other Player')])['players'], {})

    def test_ambiguous_name_rejected(self):
        directory = {**DIRECTORY, 'another': {'full_name': 'Jayden Daniels', 'team': 'WAS'}}
        self.assertEqual(run([event()], directory)['players'], {})

    def test_team_mismatch(self):
        self.assertFalse(run([event(team='SF')])['players'])

    def test_supplied_id_mismatch(self):
        self.assertFalse(run([event(playerId='67890')])['players'])

    def test_stale_and_future(self):
        self.assertFalse(run([event(publishedAt='2026-12-01T00:00:00Z'), event(publishedAt='2026-12-12T00:00:00Z')])['players'])

    def test_unapproved_domain(self):
        self.assertFalse(run([event(sourceUrl='https://other.example/news')])['players'])

    def test_duplicate(self):
        self.assertEqual(len(run([event(), event()])['players']['12345']['sources']), 1)

    def test_newer_availability_supersedes_practice(self):
        p = run([event(kind='practice_limited', text='Daniels was limited in practice.'),
                 event(kind='cleared', text='Daniels was cleared to play.', publishedAt='2026-12-09T00:00:00Z')])['players']['12345']
        self.assertEqual(p['summary'], 'Daniels was cleared to play.')

    def test_preserves_medical_context(self):
        p = run([event(), event(kind='active', text='Daniels was active for the game.', publishedAt='2026-12-09T00:00:00Z')])['players']['12345']
        self.assertIn('MRI results.', p['summary'])
        self.assertIn('active for the game.', p['summary'])

    def test_out_supersedes_context(self):
        p = run([event(), event(kind='out', text='Daniels was ruled out.', publishedAt='2026-12-09T00:00:00Z')])['players']['12345']
        self.assertEqual(p['summary'], 'Daniels was ruled out.')

    def test_conflicting_latest_withheld(self):
        self.assertFalse(run([event(kind='out', text='Daniels was ruled out.'), event(kind='active', text='Daniels was active.')])['players'])

    def test_missing_timezone_rejected(self):
        self.assertFalse(run([event(publishedAt='2026-12-08T00:00:00')])['players'])

    def test_unrecognized_kind_rejected(self):
        self.assertFalse(run([event(kind='prediction')])['players'])

    def test_empty_event_list(self):
        self.assertEqual(run([])['players'], {})

    def test_invalid_week_rejected(self):
        with self.assertRaises(ValueError):
            build_snapshot([], DIRECTORY, 2026, 19, START, END, {'www.commanders.com'})

    def test_does_not_accept_demo_ids(self):
        self.assertFalse(run([event()], {'demo_1': {'full_name': 'Jayden Daniels', 'team': 'WAS'}})['players'])


if __name__ == '__main__':
    unittest.main()
