import unittest
from nfl_page_evidence import position_compatible, table_rows


class TestPageEvidence(unittest.TestCase):
    def setUp(self):
        self.directory = {'PHI': {'name':'Philadelphia Eagles','domain':'https://www.philadelphiaeagles.com'}, 'ARI': {'name':'Arizona Cardinals','domain':'https://www.azcardinals.com'}}
        self.schedule = {'season_type':'REG','week':13,'teams':{t:{'game_id':'1','reports':[{'day':'wednesday'}]} for t in self.directory}}
        self.entry = {'source_type':'EXPLICIT_WEEK_PAGE','teams':['PHI','ARI'],'game_id':'1','final_url':'https://www.philadelphiaeagles.com/team/injury-report/week/REG-13'}
        self.html = '''<select><option selected value="/team/injury-report/week/REG-13">Week 13</option></select><div class="nfl-o-injury-report__container"><div class="nfl-o-injury-report__title">Philadelphia Eagles</div><table><thead><tr><th>Player</th><th>Position</th><th>Injury</th><th>Wed</th></tr></thead><tbody><tr><td>Test Player</td><td>RB</td><td>Neck</td><td>LP</td></tr></tbody></table></div>'''

    def rows(self, html=None):
        return table_rows(self.html if html is None else html, self.entry, self.schedule, self.directory)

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
