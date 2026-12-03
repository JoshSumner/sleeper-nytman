import json
import unittest
from nfl_positive_verification import article_rows


class TestPositiveVerification(unittest.TestCase):
    def setUp(self):
        self.url = 'https://www.giants.com/news/test'
        self.entry = dict(source_type='NEWS_ARTICLE', final_url=self.url, teams=['NYG','SF'], game_id='1', captured_at='2026-12-03T02:00:00Z')
        self.directory = {'NYG':dict(name='New York Giants',domain='https://www.giants.com'), 'SF':dict(name='San Francisco 49ers',domain='https://www.49ers.com')}
        team = dict(game_id='1',calendar_status='EXPECTED',reports=[dict(date='2026-12-02',day='wednesday')])
        self.schedule = dict(season=2026,season_type='REG',week=13,teams={'NYG':team,'SF':team})
        self.intro = 'Week 13 matchup between New York Giants and San Francisco 49ers.'
        self.meta = {'@type':'NewsArticle','url':self.url,'headline':'Injury Report','description':self.intro,'datePublished':'2026-12-02T21:00:00Z'}

    def rows(self):
        html = f'''<script type="application/ld+json">{json.dumps(self.meta)}</script><article class="nfl-c-article"><h1 class="nfl-c-article__title">Injury Report</h1><p>{self.intro}</p><h2>New York Giants</h2><table><thead><tr><th>Player</th><th>Wed</th></tr></thead><tbody><tr><td>RB Test Player</td><td>LP</td></tr></tbody></table></article>'''
        return article_rows(html,self.entry,self.schedule,self.directory)

    def test_supported(self):
        self.assertEqual(self.rows(),{('NYG','rb test player','wednesday','LP')})

    def test_wrong_week(self):
        self.schedule['week']=12
        self.assertFalse(self.rows())

    def test_wrong_season(self):
        self.schedule['season']=2025
        self.assertFalse(self.rows())

    def test_wrong_opponent(self):
        self.intro=self.intro.replace('San Francisco 49ers','Indianapolis Colts')
        self.assertFalse(self.rows())

    def test_wrong_domain(self):
        self.entry['final_url']='https://example.com/news/test'
        self.meta['url']=self.entry['final_url']
        self.assertFalse(self.rows())

    def test_future_publication(self):
        self.meta['datePublished']='2026-12-03T03:00:00Z'
        self.assertFalse(self.rows())

    def test_previous_day(self):
        self.meta['datePublished']='2026-12-01T21:00:00Z'
        self.assertFalse(self.rows())

    def test_postseason_not_supported(self):
        self.schedule['season_type']='POST'
        self.assertFalse(self.rows())


if __name__ == '__main__':
    unittest.main()
