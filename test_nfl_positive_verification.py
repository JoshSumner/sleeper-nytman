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

class TestDatedArticleCandidates(unittest.TestCase):

    def setUp(self):
        self.url = 'https://www.giants.com/news/test'
        self.entry = {
            'source_type': 'NEWS_ARTICLE',
            'final_url': self.url,
            'teams': ['NYG', 'SF'],
            'game_id': '1',
            'captured_at': '2026-12-03T02:00:00Z',
        }
        self.directory = {
            'NYG': {
                'name': 'New York Giants',
                'domain': 'https://www.giants.com',
            },
            'SF': {
                'name': 'San Francisco 49ers',
                'domain': 'https://www.49ers.com',
            },
        }
        self.schedule = {
            'season': 2026,
            'season_type': 'REG',
            'week': 13,
            'teams': {
                team: {
                    'game_id': '1',
                    'calendar_status': 'EXPECTED',
                    'reports': [{
                        'date': '2026-12-02',
                        'day': 'wednesday',
                    }],
                }
                for team in ('NYG', 'SF')
            },
        }

    def candidates(
        self,
        team='New York Giants',
        week=13,
        practice_date='Wednesday, December 2',
        extra_html=''
    ):
        from nfl_positive_verification import dated_article_candidates

        html = f"""
        <article class="nfl-c-article">
          <p><strong>{team} Injury Report Week {week}</strong></p>
          <p>{practice_date}<br/>
          RB Test Player (Back) - DNP</p>
          {extra_html}
        </article>
        """

        return dated_article_candidates(
            html,
            self.entry,
            self.schedule,
            self.directory
        )

    def test_valid_dated_article(self):
        records = self.candidates()
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]['team'], 'NYG')
        self.assertEqual(records[0]['player'], 'Test Player')
        self.assertEqual(records[0]['position'], 'RB')
        self.assertEqual(records[0]['injury'], 'Back')
        self.assertEqual(records[0]['status'], 'DNP')
        self.assertEqual(records[0]['game_id'], '1')
        self.assertEqual(records[0]['week'], 13)

    def test_two_team_article(self):
        records = self.candidates(extra_html="""
          <p><strong>San Francisco 49ers Injury Report Week 13</strong></p>
          <p>Wednesday, December 2<br/>
          WR Second Player (Ankle) - Limited</p>
        """)
        self.assertEqual(len(records), 2)
        self.assertEqual(
            [(r['team'], r['player'], r['status']) for r in records],
            [
                ('NYG', 'Test Player', 'DNP'),
                ('SF', 'Second Player', 'LP'),
            ]
        )

    def test_explicit_practice_date_preserved(self):
        records = self.candidates()
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]['practice_date'], '2026-12-02')
        self.assertEqual(records[0]['day'], 'wednesday')

    def test_source_url_preserved(self):
        records = self.candidates()
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]['source_url'], self.url)

    def test_capture_timestamp_preserved(self):
        records = self.candidates()
        self.assertEqual(len(records), 1)
        self.assertEqual(
            records[0]['captured_at'],
            self.entry['captured_at']
        )

    def test_unknown_estimated_status_preserved(self):
        records = self.candidates()
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0]['estimated'])

    def test_verification_remains_unverified(self):
        records = self.candidates()
        self.assertEqual(len(records), 1)
        self.assertEqual(
            records[0]['verification_status'],
            'UNVERIFIED_PERIOD'
        )
        self.assertIs(records[0]['article_supported'], False)

    def test_production_eligibility_disabled(self):
        records = self.candidates()
        self.assertEqual(len(records), 1)
        self.assertIs(records[0]['production_eligible'], False)

    def test_wrong_source_type_rejected(self):
        self.entry['source_type'] = 'GENERAL_INJURY_PAGE'
        self.assertEqual(self.candidates(), [])

    def test_unofficial_domain_rejected(self):
        self.entry['final_url'] = 'https://example.com/news/test'
        self.assertEqual(self.candidates(), [])

    def test_insecure_source_rejected(self):
        self.entry['final_url'] = 'http://www.giants.com/news/test'
        self.assertEqual(self.candidates(), [])

    def test_malformed_source_url_rejected(self):
        for url in (
            '',
            None,
            123,
            'https://[bad',
            'https://www.giants.com:bad/news/test',
            'https://www.giants.com:99999/news/test',
            'https://www.giants.com:443/news/test',
            'https://user@www.giants.com/news/test',
            'https://user:password@www.giants.com/news/test',
        ):
            with self.subTest(url=url):
                self.entry['final_url'] = url
                self.assertEqual(self.candidates(), [])

    def test_wrong_game_id_rejected(self):
        self.entry['game_id'] = '999'
        self.assertEqual(self.candidates(), [])

    def test_wrong_reporting_week_rejected(self):
        self.assertEqual(self.candidates(week=12), [])

    def test_future_practice_date_rejected(self):
        self.schedule['teams']['NYG']['reports'].append({
            'date': '2026-12-03',
            'day': 'thursday',
        })
        self.assertEqual(
            self.candidates(practice_date='Thursday, December 3'),
            []
        )

    def test_unexpected_calendar_date_rejected(self):
        self.assertEqual(
            self.candidates(practice_date='Tuesday, December 1'),
            []
        )

    def test_unrecognized_matchup_team_rejected(self):
        self.assertEqual(
            self.candidates(team='Philadelphia Eagles'),
            []
        )
        self.entry['teams'] = ['NYG', 'UNKNOWN']
        self.assertEqual(self.candidates(), [])

    def test_invalid_capture_timestamp_rejected(self):
        for timestamp in (
            None,
            123,
            '',
            'not-a-timestamp',
            '2026-12-02T21:00:00',
        ):
            with self.subTest(timestamp=timestamp):
                self.entry['captured_at'] = timestamp
                self.assertEqual(self.candidates(), [])

        self.entry.pop('captured_at')
        self.assertEqual(self.candidates(), [])
if __name__ == '__main__':
    unittest.main()
