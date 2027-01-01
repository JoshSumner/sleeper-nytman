import unittest
from copy import deepcopy
from nfl_report_evidence_validation import classify, consolidate, inspect_source


class TestEvidenceValidation(unittest.TestCase):
    def setUp(self):
        self.schedule = {'season': 2026, 'week': 13, 'season_type': 'REG',
                         'teams': {'NYG': {'game_id': '1', 'game_date': '2026-12-06',
                                           'reports': [{'day': 'wednesday', 'date': '2026-12-02'},
                                                       {'day': 'thursday', 'date': '2026-12-03'}]}}}
        self.entry = {'game_id': '1', 'teams': ['NYG','SF'], 'source_type': 'NEWS_ARTICLE',
                      'captured_at': '2026-12-03T03:19:00Z',
                      'evaluation': {'metadata': {'published_at': '2026-12-02T17:00:00Z'}}}
        self.record = {'team': 'NYG', 'player': 'Test Player', 'position': 'RB',
                       'day': 'wednesday', 'status': 'LP', 'estimated': False}
        self.evidence = inspect_source('<select><option selected value="/team/injury-report/week/REG-13">Week 13</option></select>')

    def result(self):
        return classify(self.record, self.entry, self.schedule, self.evidence)

    def test_current_remains_unverified(self):
        self.assertEqual(self.result()['verification_status'], 'UNVERIFIED_PERIOD')
        self.assertEqual(self.result()['practice_date'], '2026-12-02')

    def test_historical_article(self):
        self.entry['evaluation']['metadata']['published_at'] = '2026-11-27T21:00:00Z'
        self.assertEqual(self.result()['verification_status'], 'REJECTED_PUBLICATION_WINDOW')

    def test_future_day(self):
        self.record['day'] = 'thursday'
        self.assertEqual(self.result()['verification_status'], 'REJECTED_FUTURE_DATE')

    def test_wrong_week(self):
        self.evidence['selected_periods'] = [('REG',12)]
        self.assertEqual(self.result()['verification_status'], 'REJECTED_PERIOD')

    def test_wrong_game(self):
        self.entry['game_id'] = '2'
        self.assertEqual(self.result()['verification_status'], 'REJECTED_MATCHUP')

    def test_extra_day_unverified(self):
        self.record['day'] = 'saturday'
        self.assertEqual(self.result()['verification_status'], 'UNVERIFIED_DATE')

    def test_duplicate(self):
        record = self.result()
        self.assertEqual(len(consolidate([record, deepcopy(record)])), 1)

    def test_status_conflict(self):
        record = self.result()
        other = dict(record, status='DNP')
        self.assertEqual(consolidate([record, other])[0]['verification_status'], 'CONFLICT')

    def test_position_alias(self):
        record = dict(self.result(), position='OLB')
        other = dict(record, position='LB')
        self.assertEqual(consolidate([record, other])[0]['verification_status'], 'UNVERIFIED_PERIOD')

    def test_half_back_and_combined_positions(self):
        for first, second, expected in (('HB', 'RB', 'UNVERIFIED_PERIOD'), ('WR/CB', 'CB', 'UNVERIFIED_PERIOD'),
                                        ('WR', 'WR/CB', 'UNVERIFIED_PERIOD'), ('WR', 'CB', 'CONFLICT'),
                                        ('WR/CB', 'RB', 'CONFLICT'), ('HB', 'FB', 'CONFLICT')):
            with self.subTest(first=first, second=second):
                record = dict(self.result(), position=first)
                other = dict(record, position=second)
                self.assertEqual(consolidate([record, other])[0]['verification_status'], expected)

    def test_position_ambiguity(self):
        record = self.result()
        other = dict(record, position='QB')
        self.assertEqual(consolidate([record, other])[0]['verification_status'], 'CONFLICT')


if __name__ == '__main__':
    unittest.main()
