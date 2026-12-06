import unittest
from nfl_page_evidence import position_compatible, table_rows, extract_source_metadata, annotate
from nfl_positive_verification import source_capture_id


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

    def test_capture_identity_is_deterministic(self):
        entry = dict(self.entry, sha256='a' * 64,
                     captured_at='2026-12-04T19:59:00Z')
        identifier = source_capture_id(entry)
        self.assertRegex(identifier, r'^[0-9a-f]{64}$')
        self.assertEqual(identifier, source_capture_id(dict(entry)))
        self.assertEqual(identifier, source_capture_id(dict(entry, game_id=1)))

    def test_capture_identity_changes_with_source_version(self):
        entry = dict(self.entry, sha256='a' * 64,
                     captured_at='2026-12-04T19:59:00Z')
        for changes in ({'sha256': 'b' * 64},
                        {'captured_at': '2026-12-04T20:00:00Z'},
                        {'game_id': '2'},
                        {'final_url': self.entry['final_url'] + '/other'}):
            with self.subTest(changes=changes):
                self.assertNotEqual(source_capture_id(entry),
                                    source_capture_id(dict(entry, **changes)))

    def test_capture_identity_missing_timestamp(self):
        entry = dict(self.entry, sha256='a' * 64)
        self.assertEqual(source_capture_id(entry),
                         source_capture_id(dict(entry, captured_at=None)))
        self.assertNotEqual(source_capture_id(entry), source_capture_id(
            dict(entry, captured_at='2026-12-04T19:59:00Z')))

    def test_capture_metadata_links_to_original_observations(self):
        import hashlib
        import json
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from zipfile import ZipFile

        raw = self.html.encode('utf-8')
        schedule = dict(self.schedule, season=2026, teams={
            team: dict(game_id='1', reports=[dict(day='wednesday',
                      date='2026-12-02')]) for team in self.directory})
        record = dict(team='PHI', player='Test Player', position='RB',
                      injury='Neck', day='wednesday', status='LP',
                      estimated=False, source_url=self.entry['final_url'])
        entries = [dict(self.entry, html_file='report.html',
                        sha256=hashlib.sha256(raw).hexdigest(),
                        captured_at=timestamp, evaluation={'records': [record]})
                   for timestamp in ('2026-12-03T19:00:00Z',
                                     '2026-12-04T19:00:00Z')]
        with TemporaryDirectory() as directory:
            path = Path(directory) / 'evidence.zip'
            with ZipFile(path, 'w') as archive:
                archive.writestr('report.html', raw)
                archive.writestr('manifest.json', json.dumps(
                    dict(schedule=schedule, sources=entries)))
            result = annotate(path, self.directory)
        self.assertEqual(len(result['events']), 1)
        event = result['events'][0]
        self.assertEqual(event['verification_status'], 'UNVERIFIED_PERIOD')
        self.assertEqual(result['production_verified'], 0)
        registry = {m['source_capture_id']: m for m in result['source_metadata']}
        self.assertEqual(len(registry), 2)
        self.assertEqual(len(event['observations']), 2)
        for observation, entry in zip(event['observations'], entries):
            identifier = source_capture_id(entry)
            self.assertEqual(observation['source_capture_id'], identifier)
            self.assertEqual(registry[identifier]['captured_at'], entry['captured_at'])
            self.assertEqual(registry[identifier]['url'], observation['source_url'])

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
