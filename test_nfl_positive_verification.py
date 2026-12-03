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
class TestDatedArticleMetadata(unittest.TestCase):

    def setUp(self):
        self.url = 'https://www.giants.com/news/test'
        self.headline = 'Week 13 Injury Report'
        self.meta = {
            '@type': 'NewsArticle',
            'url': self.url,
            'headline': self.headline,
            'datePublished': '2026-12-02T23:32:00Z',
            'dateModified': '2026-12-03T01:15:00Z',
            'description': 'Wednesday practice report',
            'keywords': [
                '2026 Injury Report',
                'New York Giants',
                'San Francisco 49ers',
            ],
        }

    def make_html(self, scripts=None):
        import json

        if scripts is None:
            scripts = [json.dumps(self.meta)]

        metadata_html = ''.join(
            '<script type="application/ld+json">'
            + script + '</script>'
            for script in scripts
        )

        return f"""
        <html>
          <head>{metadata_html}</head>
          <body>
            <article class="nfl-c-article">
              <h1 class="nfl-c-article__title">
                {self.headline}
              </h1>
              <p><strong>New York Giants Injury Report Week 13</strong></p>
              <p>Wednesday, December 2<br/>
              RB Test Player (Back) - DNP</p>
            </article>
          </body>
        </html>
        """

    def metadata(self, html=None):
        from bs4 import BeautifulSoup
        from nfl_positive_verification import dated_article_metadata

        if html is None:
            html = self.make_html()

        soup = BeautifulSoup(html, 'html.parser')
        article = soup.select_one('article.nfl-c-article')

        return dated_article_metadata(
            html,
            soup,
            article,
            self.url
        )

    def test_matching_article_metadata(self):
        result = self.metadata()
        self.assertEqual(
            result['article_metadata_status'],
            'MATCHED'
        )

    def test_article_headline_preserved(self):
        result = self.metadata()
        self.assertEqual(
            result['article_headline'],
            self.headline
        )

    def test_publication_timestamp_preserved(self):
        result = self.metadata()
        self.assertEqual(
            result['article_published_at'],
            self.meta['datePublished']
        )

    def test_modification_timestamp_preserved(self):
        result = self.metadata()
        self.assertEqual(
            result['article_modified_at'],
            self.meta['dateModified']
        )
        self.assertNotEqual(
            result['article_modified_at'],
            result['article_published_at']
        )

    def test_article_description_preserved(self):
        result = self.metadata()
        self.assertEqual(
            result['article_description'],
            self.meta['description']
        )

    def test_article_keywords_preserved(self):
        for keywords in (
            self.meta['keywords'],
            ', '.join(self.meta['keywords']),
        ):
            with self.subTest(keywords=keywords):
                self.meta['keywords'] = keywords
                result = self.metadata()
                self.assertEqual(
                    result['article_keywords'],
                    [
                        '2026 Injury Report',
                        'New York Giants',
                        'San Francisco 49ers',
                    ]
                )

    def test_article_season_candidates(self):
        result = self.metadata()
        self.assertEqual(
            result['article_season_candidates'],
            [2026]
        )

    def test_conflicting_season_keywords_preserved(self):
        self.meta['keywords'] = [
            '2026 Injury Report',
            '2025 Injury Report',
            '2026 Injury Report',
            'Washington Commanders at Arizona Cardinals (2026-REG-12)',
        ]

        result = self.metadata()

        self.assertEqual(
            result['article_season_candidates'],
            [2025, 2026]
        )
        self.assertEqual(
            result['article_keywords'],
            self.meta['keywords']
        )

    def test_missing_article_metadata(self):
        result = self.metadata(
            self.make_html(scripts=[])
        )
        self.assertEqual(
            result['article_metadata_status'],
            'MISSING'
        )
        self.assertIsNone(result['article_published_at'])
        self.assertEqual(
            result['article_season_candidates'],
            []
        )

    def test_ambiguous_article_metadata(self):
        import json

        result = self.metadata(
            self.make_html(scripts=[
                json.dumps(self.meta),
                json.dumps(self.meta),
            ])
        )
        self.assertEqual(
            result['article_metadata_status'],
            'AMBIGUOUS'
        )
        self.assertIsNone(result['article_published_at'])

    def test_incorrect_article_url_rejected(self):
        self.meta['url'] = 'https://www.giants.com/news/other'
        result = self.metadata()
        self.assertEqual(
            result['article_metadata_status'],
            'MISSING'
        )
        self.assertIsNone(result['article_published_at'])

    def test_incorrect_article_headline_rejected(self):
        self.meta['headline'] = 'Week 12 Injury Report'
        result = self.metadata()
        self.assertEqual(
            result['article_metadata_status'],
            'MISSING'
        )
        self.assertIsNone(result['article_published_at'])

    def test_malformed_json_ld_ignored(self):
        import json

        result = self.metadata(
            self.make_html(scripts=['{"invalid":'])
        )
        self.assertEqual(
            result['article_metadata_status'],
            'MISSING'
        )

        result = self.metadata(
            self.make_html(scripts=[
                '{"invalid":',
                json.dumps(self.meta),
            ])
        )
        self.assertEqual(
            result['article_metadata_status'],
            'MATCHED'
        )

    def test_html_content_digest(self):
        import hashlib

        html = self.make_html()
        result = self.metadata(html)

        self.assertEqual(
            result['html_sha256'],
            hashlib.sha256(
                html.encode('utf-8')
            ).hexdigest()
        )

        changed = self.metadata(html + '\n')

        self.assertNotEqual(
            result['html_sha256'],
            changed['html_sha256']
        )

    def test_practice_date_evidence_preserved(self):
        result = self.metadata()
        self.assertEqual(
            result['extraction_method'],
            'DATED_LIST'
        )
        self.assertEqual(
            result['practice_date_evidence'],
            'EXPLICIT_MONTH_DAY_WEEKDAY'
        )
        self.assertEqual(
            result['practice_year_basis'],
            'CAPTURE_CALENDAR_YEAR'
        )

    def test_metadata_does_not_grant_verification(self):
        from nfl_positive_verification import dated_article_candidates

        fixture = TestDatedArticleCandidates()
        fixture.setUp()

        records = dated_article_candidates(
            self.make_html(),
            fixture.entry,
            fixture.schedule,
            fixture.directory
        )

        self.assertEqual(len(records), 1)
        record = records[0]

        self.assertEqual(
            record['source_metadata']['article_metadata_status'],
            'MATCHED'
        )
        self.assertEqual(
            record['practice_date'],
            '2026-12-02'
        )
        self.assertEqual(
            record['verification_status'],
            'UNVERIFIED_PERIOD'
        )
        self.assertIsNone(record['estimated'])
        self.assertIs(record['article_supported'], False)
        self.assertIs(record['production_eligible'], False)

if __name__ == '__main__':
    unittest.main()
