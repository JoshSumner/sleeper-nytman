"""Offline regression coverage for the historical evidence + live identity bridge."""
import copy
import json
import unittest
from pathlib import Path
from unittest.mock import patch
from player_intelligence_review_pipeline import generate, main

FIXTURE = json.loads((Path(__file__).parent / 'player_intelligence_fixtures/historical_article_facts.json').read_text())
DIRECTORY = {
    '11566': {'full_name': 'Jayden Daniels', 'team': 'WAS'},
    '11731': {'full_name': 'Malik Mustapha', 'team': 'SF'},
    '12649': {'full_name': 'C.J. West', 'team': 'SF'},
}


class ReviewPipelineTests(unittest.TestCase):
    def test_real_id_keys_and_review_only_metadata(self):
        result = generate(FIXTURE, DIRECTORY)
        self.assertEqual(set(result['players']), set(DIRECTORY))
        self.assertTrue(result['prototypeOnly'])
        self.assertTrue(result['reviewOnly'])
        self.assertFalse(result['publicationAllowed'])
        self.assertFalse(result['sourceClaimsVerifiedByPipeline'])

    def test_preserves_attributed_medical_fact(self):
        result = generate(FIXTURE, DIRECTORY)
        self.assertIn('MRI', result['players']['11566']['summary'])
        self.assertEqual(len(result['players']['11566']['sources']), 1)

    def test_rejects_unmatched_team_without_guessing(self):
        wrong = copy.deepcopy(DIRECTORY)
        wrong['11566']['team'] = 'SF'
        result = generate(FIXTURE, wrong)
        self.assertNotIn('11566', result['players'])
        self.assertEqual(result['diagnostics']['rejected']['unmatched_or_ambiguous'], 1)

    def test_rejects_ambiguous_identity(self):
        directory = copy.deepcopy(DIRECTORY)
        directory['99999'] = {'full_name': 'Jayden Daniels', 'team': 'WAS'}
        result = generate(FIXTURE, directory)
        self.assertNotIn('11566', result['players'])

    def test_no_matched_records_fails_closed(self):
        with self.assertRaisesRegex(ValueError, 'no uniquely matched'):
            generate(FIXTURE, {'other': {'full_name': 'Other Person', 'team': 'BUF'}})

    def test_rejects_unapproved_source(self):
        fixture = copy.deepcopy(FIXTURE)
        fixture['events'][0]['sourceUrl'] = 'https://evil.example/article'
        result = generate(fixture, DIRECTORY)
        self.assertEqual(result['diagnostics']['rejected']['invalid_record'], 1)

    def test_rejects_stale_record(self):
        fixture = copy.deepcopy(FIXTURE)
        fixture['events'][0]['publishedAt'] = '2026-11-01T00:00:00Z'
        result = generate(fixture, DIRECTORY)
        self.assertEqual(result['diagnostics']['rejected']['outside_window'], 1)

    def test_rejects_live_mode_or_unlabeled_input(self):
        for change in ({'fixtureOnly': False}, {'sourceMode': 'live'}, {'events': []}):
            fixture = {**FIXTURE, **change}
            with self.assertRaises(ValueError):
                generate(fixture, DIRECTORY)

    def test_conflicting_latest_reports_withheld(self):
        fixture = copy.deepcopy(FIXTURE)
        fixture['events'].append({**fixture['events'][0], 'kind': 'out', 'text': 'Jayden Daniels was ruled out.'})
        result = generate(fixture, DIRECTORY)
        self.assertNotIn('11566', result['players'])

    def test_no_live_directory_download_during_unit_tests(self):
        with patch('player_intelligence_review_pipeline.download_directory', side_effect=AssertionError('network forbidden')):
            result = generate(FIXTURE, DIRECTORY)
        self.assertEqual(len(result['players']), 3)


if __name__ == '__main__':
    unittest.main()
