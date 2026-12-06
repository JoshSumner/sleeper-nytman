import unittest
from nfl_page_evidence import position_compatible, table_rows, extract_source_metadata


class TestPageEvidence(unittest.TestCase):
    def setUp(self):
        self.directory = {'PHI': {'name':'Philadelphia Eagles','domain':'https://www.philadelphiaeagles.com'}, 'ARI': {'name':'Arizona Cardinals','domain':'https://www.azcardinals.com'}}
        self.schedule = {'season_type':'REG','week':13,'teams':{t:{'game_id':'1','reports':[{'day':'wednesday'}]} for t in self.directory}}
        self.entry = {'source_type':'EXPLICIT_WEEK_PAGE','teams':['PHI','ARI'],'game_id':'1','final_url':'https://www.philadelphiaeagles.com/team/injury-report/week/REG-13'}
        self.html = '''<select><option selected value="/team/injury-report/week/REG-13">Week 13</option></select><div class="nfl-o-injury-report__container"><div class="nfl-o-injury-report__title">Philadelphia Eagles</div><table><thead><tr><th>Player</th><th>Position</th><th>Injury</th><th>Wed</th></tr></thead><tbody><tr><td>Test Player</td><td>RB</td><td>Neck</td><td>LP</td></tr></tbody></table></div>'''

    def rows(self, html=None):
        return table_rows(self.html if html is None else html, self.entry, self.schedule, self.directory)

    def test_source_article_metadata(self):
        entry = dict(self.entry, source_type='NEWS_ARTICLE',
                     sha256='example-hash', captured_at='2026-12-04T19:59:00Z',
                     evaluation={'metadata': {'season': 2026,
                         'published_at': '2026-12-04T14:07:00Z'},
                         'freshness': {'status': 'UNVERIFIED',
                                       'evidence': ['season matches']}})
        result = extract_source_metadata(
            '<h1 class="nfl-c-article__title">Injury Report</h1>', entry)
        self.assertEqual(result['headline'], 'Injury Report')
        self.assertEqual(result['published_at'], '2026-12-04T14:07:00Z')
        self.assertEqual(result['captured_at'], '2026-12-04T19:59:00Z')
        self.assertEqual(result['html_sha256'], 'example-hash')
        self.assertEqual(result['reported_season'], 2026)
        self.assertEqual(result['freshness_status'], 'UNVERIFIED')
        self.assertNotIn('production_eligible', result)

    def test_source_missing_metadata(self):
        result = extract_source_metadata(self.html, self.entry)
        for key in ('headline', 'published_at', 'modified_at', 'captured_at',
                    'reported_season', 'reported_week', 'selected_week'):
            self.assertIsNone(result[key])
        self.assertEqual(result['freshness_evidence'], [])
        self.assertEqual(result['period_conflicts'], [])

    def test_source_selected_period_and_conflicts(self):
        entry = dict(self.entry, evaluation={
            'selected_week': {'week': 13, 'season_type': 'REG',
                              'source': 'selected_week_option'},
            'metadata': {'week': 12},
            'period_conflicts': ['week mismatch']})
        result = extract_source_metadata(self.html, entry)
        self.assertEqual(result['selected_week'], 13)
        self.assertEqual(result['selected_season_type'], 'REG')
        self.assertEqual(result['selected_week_source'], 'selected_week_option')
        self.assertEqual(result['reported_week'], 12)
        self.assertEqual(result['period_conflicts'], ['week mismatch'])
        self.assertIsNone(result['reported_season'])

    def test_offensive_line(self):
        self.assertTrue(position_compatible(['OL','C/G','OT']))

    def test_defensive_back(self):
        self.assertTrue(position_compatible(['CB','DB','SAF']))

    def test_incompatible(self):
        self.assertFalse(position_compatible(['RB','WR']))

    def test_row(self):
        self.assertEqual(self.rows(), {('PHI','test player','RB','wednesday','LP')})

    def test_wrong_week(self):
        self.assertFalse(self.rows(self.html.replace('REG-13','REG-12')))

    def test_wrong_host(self):
        self.entry['final_url'] = 'https://example.com/team/injury-report/week/REG-13'
        self.assertFalse(self.rows())

    def test_wrong_game(self):
        self.entry['game_id'] = '2'
        self.assertFalse(self.rows())

    def test_wrong_team(self):
        self.assertFalse(self.rows(self.html.replace('Philadelphia Eagles','Dallas Cowboys')))

    def test_blank_status(self):
        self.assertFalse(self.rows(self.html.replace('>LP<','><')))

    def test_wrong_path(self):
        self.entry['final_url'] = 'https://www.philadelphiaeagles.com/news/old-report'
        self.assertFalse(self.rows())


if __name__ == '__main__':
    unittest.main()
