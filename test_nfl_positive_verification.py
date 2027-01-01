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
    def test_expected_reporting_context_preserved(self):
        records = self.candidates()
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record['season'], self.schedule['season'])
        self.assertEqual(record['week'], self.schedule['week'])
        self.assertEqual(record['season_type'], self.schedule['season_type'])
        self.assertEqual(record['reporting_context_basis'], 'EXPECTED_SCHEDULE')
        self.assertEqual(record['verification_status'], 'UNVERIFIED_PERIOD')
        self.assertIs(record['article_supported'], False)
        self.assertIs(record['production_eligible'], False)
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

class TestDatedEvidenceDeduplication(unittest.TestCase):

    def candidate(self, **changes):
        record = {
            'team': 'NYG',
            'player': 'Test Player',
            'position': 'RB',
            'game_id': '1',
            'week': 13,
            'practice_date': '2026-12-02',
            'day': 'wednesday',
            'status': 'LP',
            'injury': 'Ankle',
            'estimated': None,
            'source_url': 'https://www.giants.com/news/test',
            'captured_at': '2026-12-03T02:00:00Z',
            'source_metadata': {
                'html_sha256': 'a' * 64,
                'extraction_method': 'DATED_LIST',
            },
            'verification_status': 'UNVERIFIED_PERIOD',
            'article_supported': False,
            'production_eligible': False,
        }
        record.update(changes)
        return record

    def deduplicate(self, *records):
        from nfl_positive_verification import deduplicate_dated_candidates

        return deduplicate_dated_candidates(list(records))

    def assert_distinct(self, **changes):
        records = self.deduplicate(
            self.candidate(),
            self.candidate(**changes)
        )
        self.assertEqual(len(records), 2)
        return records

    def test_identical_observations_deduplicated(self):
        original = self.candidate()
        records = self.deduplicate(
            original,
            self.candidate()
        )
        self.assertEqual(len(records), 1)
        self.assertEqual(
            records[0]['capture_timestamps'],
            [original['captured_at']]
        )
        self.assertNotIn('capture_timestamps', original)
        self.assertEqual(
            records[0]['source_metadata'],
            original['source_metadata']
        )

    def test_repeated_captures_preserve_timestamps(self):
        records = self.deduplicate(
            self.candidate(),
            self.candidate(
                captured_at='2026-12-03T02:05:00Z'
            )
        )
        self.assertEqual(len(records), 1)
        self.assertEqual(
            records[0]['capture_timestamps'],
            [
                '2026-12-03T02:00:00Z',
                '2026-12-03T02:05:00Z',
            ]
        )

    def test_different_source_urls_preserved(self):
        self.assert_distinct(
            source_url='https://www.49ers.com/news/test'
        )

    def test_changed_html_digest_preserved(self):
        self.assert_distinct(
            source_metadata={
                'html_sha256': 'b' * 64,
                'extraction_method': 'DATED_LIST',
            }
        )

    def test_changed_participation_preserved(self):
        records = self.assert_distinct(status='FP')
        self.assertEqual(
            [r['status'] for r in records],
            ['LP', 'FP']
        )

    def test_changed_injury_description_preserved(self):
        records = self.assert_distinct(injury='Knee')
        self.assertEqual(
            [r['injury'] for r in records],
            ['Ankle', 'Knee']
        )

    def test_changed_estimated_status_preserved(self):
        records = self.assert_distinct(estimated=False)
        self.assertIsNone(records[0]['estimated'])
        self.assertIs(records[1]['estimated'], False)

    def test_different_practice_dates_preserved(self):
        self.assert_distinct(
            practice_date='2026-12-03',
            day='thursday'
        )

    def test_different_teams_preserved(self):
        self.assert_distinct(team='SF')

    def test_different_game_ids_preserved(self):
        self.assert_distinct(game_id='2')

    def test_missing_source_url_preserved_separately(self):
        records = self.deduplicate(
            self.candidate(source_url=None),
            self.candidate(source_url=None)
        )
        self.assertEqual(len(records), 2)

    def test_missing_html_digest_preserved_separately(self):
        records = self.deduplicate(
            self.candidate(source_metadata={}),
            self.candidate(source_metadata={})
        )
        self.assertEqual(len(records), 2)

    def test_accumulated_capture_history_preserved(self):
        first = self.candidate(
            capture_timestamps=[
                '2026-12-03T02:00:00Z',
                '2026-12-03T02:05:00Z',
            ]
        )
        second = self.candidate(
            captured_at='2026-12-03T02:10:00Z',
            capture_timestamps=[
                '2026-12-03T02:05:00Z',
                '2026-12-03T02:10:00Z',
            ]
        )

        records = self.deduplicate(first, second)

        self.assertEqual(len(records), 1)
        self.assertEqual(
            records[0]['capture_timestamps'],
            [
                '2026-12-03T02:00:00Z',
                '2026-12-03T02:05:00Z',
                '2026-12-03T02:10:00Z',
            ]
        )
        self.assertEqual(
            first['capture_timestamps'],
            [
                '2026-12-03T02:00:00Z',
                '2026-12-03T02:05:00Z',
            ]
        )

    def test_repeated_deduplication_preserves_history(self):
        first_pass = self.deduplicate(
            self.candidate(),
            self.candidate(
                captured_at='2026-12-03T02:05:00Z'
            )
        )

        second_pass = self.deduplicate(*first_pass)

        self.assertEqual(first_pass, second_pass)


class TestCandidateConflictEvaluation(unittest.TestCase):

    def candidate(self, **changes):
        record = {
            'team': 'NYG',
            'player': 'Test Player',
            'position': 'RB',
            'game_id': '1',
            'practice_date': '2026-12-02',
            'status': 'LP',
            'estimated': False,
            'verification_status': 'UNVERIFIED_PERIOD',
            'article_supported': False,
            'production_eligible': False,
        }
        record.update(changes)
        return record

    def evaluate(self, *records):
        from nfl_positive_verification import evaluate_candidate_conflicts

        return evaluate_candidate_conflicts(list(records))

    def assert_participation_conflict(self, first, second):
        result = self.evaluate(
            self.candidate(status=first),
            self.candidate(status=second)
        )
        self.assertTrue(result['participation_conflict'])
        self.assertFalse(result['estimated_conflict'])
        self.assertIsNone(result['status'])
        self.assertEqual(
            result['verification_status'],
            'CONFLICT'
        )
        self.assertIn(
            'PARTICIPATION_CONFLICT',
            result['conflict_reasons']
        )

    def test_identical_participation_agreement(self):
        result = self.evaluate(
            self.candidate(),
            self.candidate()
        )
        self.assertEqual(result['observation_count'], 2)
        self.assertEqual(result['status'], 'LP')
        self.assertIs(result['estimated'], False)
        self.assertFalse(result['estimated_uncertain'])
        self.assertEqual(result['conflict_reasons'], [])
        self.assertEqual(
            result['verification_status'],
            'UNVERIFIED_PERIOD'
        )

    def test_dnp_versus_limited_conflict(self):
        self.assert_participation_conflict('DNP', 'LP')

    def test_limited_versus_full_conflict(self):
        self.assert_participation_conflict('LP', 'FP')

    def test_dnp_versus_full_conflict(self):
        self.assert_participation_conflict('DNP', 'FP')

    def test_unknown_versus_false_estimated_status(self):
        result = self.evaluate(
            self.candidate(estimated=None),
            self.candidate(estimated=False)
        )
        self.assertEqual(result['status'], 'LP')
        self.assertIsNone(result['estimated'])
        self.assertTrue(result['estimated_uncertain'])
        self.assertFalse(result['estimated_conflict'])
        self.assertEqual(result['conflict_reasons'], [])

    def test_unknown_versus_true_estimated_status(self):
        result = self.evaluate(
            self.candidate(estimated=None),
            self.candidate(estimated=True)
        )
        self.assertEqual(result['status'], 'LP')
        self.assertIsNone(result['estimated'])
        self.assertTrue(result['estimated_uncertain'])
        self.assertFalse(result['estimated_conflict'])
        self.assertEqual(result['conflict_reasons'], [])

    def test_true_versus_false_estimated_conflict(self):
        result = self.evaluate(
            self.candidate(estimated=True),
            self.candidate(estimated=False)
        )
        self.assertTrue(result['estimated_conflict'])
        self.assertFalse(result['participation_conflict'])
        self.assertIsNone(result['status'])
        self.assertIsNone(result['estimated'])
        self.assertEqual(
            result['verification_status'],
            'CONFLICT'
        )
        self.assertIn(
            'ESTIMATED_CONFLICT',
            result['conflict_reasons']
        )

    def test_all_estimated_statuses_unknown(self):
        result = self.evaluate(
            self.candidate(estimated=None),
            self.candidate(estimated=None)
        )
        self.assertEqual(result['status'], 'LP')
        self.assertIsNone(result['estimated'])
        self.assertTrue(result['estimated_uncertain'])
        self.assertFalse(result['estimated_conflict'])
        self.assertEqual(result['conflict_reasons'], [])

    def test_incompatible_positions_conflict(self):
        result = self.evaluate(
            self.candidate(position='RB'),
            self.candidate(position='WR')
        )
        self.assertTrue(result['position_conflict'])
        self.assertIsNone(result['status'])
        self.assertEqual(
            result['verification_status'],
            'CONFLICT'
        )
        self.assertIn(
            'POSITION_CONFLICT',
            result['conflict_reasons']
        )

    def test_compatible_positions_agree(self):
        result = self.evaluate(
            self.candidate(position='LB'),
            self.candidate(position='OLB')
        )
        self.assertFalse(result['position_conflict'])
        self.assertEqual(result['status'], 'LP')
        self.assertEqual(result['conflict_reasons'], [])

    def test_half_back_and_combined_positions_agree(self):
        for first, second, conflict in (('HB', 'RB', False), ('WR/CB', 'CB', False), ('WR', 'CB', True)):
            with self.subTest(first=first, second=second):
                result = self.evaluate(self.candidate(position=first), self.candidate(position=second))
                self.assertEqual(result['position_conflict'], conflict)

    def test_empty_observation_collection(self):
        result = self.evaluate()
        self.assertEqual(result['observation_count'], 0)
        self.assertTrue(result['invalid_evidence'])
        self.assertIsNone(result['status'])
        self.assertIn(
            'NO_OBSERVATIONS',
            result['conflict_reasons']
        )
        self.assertIs(result['production_eligible'], False)

    def test_mixed_player_events_rejected(self):
        for changes in (
            {'player': 'Another Player'},
            {'team': 'SF'},
            {'game_id': '2'},
            {'practice_date': '2026-12-03'},
        ):
            with self.subTest(changes=changes):
                result = self.evaluate(
                    self.candidate(),
                    self.candidate(**changes)
                )
                self.assertTrue(result['invalid_evidence'])
                self.assertIsNone(result['status'])
                self.assertIn(
                    'MIXED_PLAYER_EVENTS',
                    result['conflict_reasons']
                )
                self.assertIs(
                    result['production_eligible'],
                    False
                )

    def test_invalid_evidence_values_rejected(self):
        for changes in (
            {'status': 'Questionable'},
            {'status': None},
            {'estimated': 'false'},
            {'estimated': 0},
            {'position': None},
            {'position': ''},
        ):
            with self.subTest(changes=changes):
                result = self.evaluate(
                    self.candidate(**changes)
                )
                self.assertTrue(result['invalid_evidence'])
                self.assertIsNone(result['status'])
                self.assertEqual(
                    result['verification_status'],
                    'CONFLICT'
                )
                self.assertIn(
                    'INVALID_EVIDENCE',
                    result['conflict_reasons']
                )

    def test_production_eligibility_remains_disabled(self):
        for estimated in (True, False, None):
            with self.subTest(estimated=estimated):
                result = self.evaluate(
                    self.candidate(
                        estimated=estimated,
                        article_supported=True,
                        production_eligible=True
                    )
                )
                self.assertEqual(result['status'], 'LP')
                self.assertEqual(
                    result['verification_status'],
                    'UNVERIFIED_PERIOD'
                )
                self.assertIs(
                    result['article_supported'],
                    False
                )
                self.assertIs(
                    result['production_eligible'],
                    False
                )
class TestDatedEventAssociation(unittest.TestCase):

    def candidate(self, **changes):
        record = {
            'team': 'PHI',
            'player': 'Test Player',
            'game_id': '1',
            'practice_date': '2026-12-02',
            'position': 'RB',
            'status': 'LP',
            'estimated': None,
            'injury': 'Ankle',
            'article_supported': False,
            'production_eligible': False,
        }
        record.update(changes)
        return record

    def event(self, **changes):
        record = self.candidate(estimated=False, **changes)
        return {
            'team': record['team'],
            'player': record['player'],
            'game_id': record['game_id'],
            'practice_date': record['practice_date'],
            'status': record['status'],
            'verification_status': 'UNVERIFIED_PERIOD',
            'observations': [record],
        }

    def associate(self, events, candidates):
        from nfl_positive_verification import associate_dated_candidates

        return associate_dated_candidates(events, candidates)

    def assert_unassociated(self, **changes):
        result = self.associate(
            [self.event()],
            [self.candidate(**changes)]
        )
        self.assertEqual(
            result['associations'][0]['association_status'],
            'UNASSOCIATED'
        )
        self.assertEqual(result['counts']['matched_candidates'], 0)
        self.assertEqual(result['counts']['unassociated_candidates'], 1)

    def test_exact_event_association(self):
        result = self.associate(
            [self.event()],
            [self.candidate()]
        )
        association = result['associations'][0]

        self.assertEqual(association['association_status'], 'MATCHED')
        self.assertEqual(association['matching_event_count'], 1)
        self.assertEqual(result['counts']['matched_events'], 1)
        self.assertIs(association['production_eligible'], False)

    def test_player_name_capitalization_normalized(self):
        result = self.associate(
            [self.event()],
            [self.candidate(player='TEST PLAYER')]
        )
        self.assertEqual(result['counts']['matched_candidates'], 1)

    def test_player_name_whitespace_normalized(self):
        result = self.associate(
            [self.event()],
            [self.candidate(player='  Test   Player  ')]
        )
        self.assertEqual(result['counts']['matched_candidates'], 1)

    def test_different_team_unassociated(self):
        self.assert_unassociated(team='ARI')

    def test_different_game_unassociated(self):
        self.assert_unassociated(game_id='2')

    def test_different_practice_date_unassociated(self):
        self.assert_unassociated(practice_date='2026-12-03')

    def test_different_player_unassociated(self):
        self.assert_unassociated(player='Another Player')

    def test_missing_suffix_remains_unassociated(self):
        for full_name, short_name in (
            ('Example Player II', 'Example Player'),
            ('Another Player Jr.', 'Another Player'),
        ):
            with self.subTest(full_name=full_name):
                result = self.associate(
                    [self.event(player=full_name)],
                    [self.candidate(player=short_name)]
                )
                self.assertEqual(
                    result['counts']['unassociated_candidates'],
                    1
                )
                self.assertEqual(
                    result['counts']['matched_candidates'],
                    0
                )

    def test_ambiguous_event_detection(self):
        result = self.associate(
            [self.event(), self.event()],
            [self.candidate()]
        )
        association = result['associations'][0]

        self.assertEqual(
            association['association_status'],
            'AMBIGUOUS'
        )
        self.assertEqual(association['matching_event_count'], 2)
        self.assertEqual(result['counts']['ambiguous_candidates'], 1)
        self.assertEqual(result['counts']['matched_events'], 0)

    def test_multiple_candidates_for_one_event(self):
        result = self.associate(
            [self.event()],
            [
                self.candidate(),
                self.candidate(status='FP'),
            ]
        )
        self.assertEqual(result['counts']['matched_candidates'], 2)
        self.assertEqual(result['counts']['matched_events'], 1)
        self.assertEqual(len(result['associations']), 2)

    def test_association_count_reconciliation(self):
        events = [
            self.event(),
            self.event(player='Ambiguous Player'),
            self.event(player='Ambiguous Player'),
        ]
        candidates = [
            self.candidate(),
            self.candidate(player='Missing Player'),
            self.candidate(player='Ambiguous Player'),
        ]

        result = self.associate(events, candidates)
        counts = result['counts']

        self.assertEqual(counts['candidates_evaluated'], 3)
        self.assertEqual(counts['matched_candidates'], 1)
        self.assertEqual(counts['unassociated_candidates'], 1)
        self.assertEqual(counts['ambiguous_candidates'], 1)
        self.assertEqual(
            counts['candidates_evaluated'],
            counts['matched_candidates']
            + counts['unassociated_candidates']
            + counts['ambiguous_candidates']
        )

    def test_existing_event_data_unchanged(self):
        from copy import deepcopy

        events = [self.event()]
        candidates = [self.candidate()]
        original_events = deepcopy(events)
        original_candidates = deepcopy(candidates)

        self.associate(events, candidates)

        self.assertEqual(events, original_events)
        self.assertEqual(candidates, original_candidates)


class TestDatedAssociationComparison(unittest.TestCase):

    def observation(self, **changes):
        record = {
            'team': 'PHI',
            'player': 'Test Player',
            'game_id': '1',
            'practice_date': '2026-12-02',
            'position': 'RB',
            'status': 'LP',
            'estimated': False,
            'injury': 'Ankle',
            'article_supported': False,
            'production_eligible': False,
        }
        record.update(changes)
        return record

    def event(self, observations=None):
        if observations is None:
            observations = [self.observation()]

        return {
            'team': 'PHI',
            'player': 'Test Player',
            'game_id': '1',
            'practice_date': '2026-12-02',
            'status': 'LP',
            'verification_status': 'UNVERIFIED_PERIOD',
            'observations': observations,
        }

    def compare(self, events, candidates):
        from nfl_positive_verification import (
            associate_dated_candidates,
            evaluate_dated_associations,
        )

        association = associate_dated_candidates(
            events,
            candidates
        )

        return evaluate_dated_associations(
            events,
            association['associations']
        )

    def test_complete_participation_agreement(self):
        result = self.compare(
            [self.event()],
            [self.observation()]
        )
        evaluation = result['evaluations'][0]

        self.assertEqual(evaluation['comparison_status'], 'AGREEMENT')
        self.assertEqual(result['counts']['agreement_events'], 1)
        self.assertEqual(evaluation['combined_assessment']['status'], 'LP')
        self.assertEqual(evaluation['new_conflict_reasons'], [])

    def test_agreement_with_estimated_uncertainty(self):
        result = self.compare(
            [self.event()],
            [self.observation(estimated=None)]
        )
        evaluation = result['evaluations'][0]

        self.assertEqual(
            evaluation['comparison_status'],
            'AGREEMENT_WITH_UNCERTAINTY'
        )
        self.assertEqual(
            result['counts']['agreement_with_uncertainty_events'],
            1
        )
        self.assertIsNone(
            evaluation['combined_assessment']['estimated']
        )
        self.assertEqual(evaluation['new_conflict_reasons'], [])

    def test_new_participation_conflict(self):
        result = self.compare(
            [self.event()],
            [self.observation(status='FP')]
        )
        evaluation = result['evaluations'][0]

        self.assertEqual(evaluation['comparison_status'], 'CONFLICT')
        self.assertEqual(result['counts']['participation_conflicts'], 1)
        self.assertIn(
            'PARTICIPATION_CONFLICT',
            evaluation['new_conflict_reasons']
        )
        self.assertIsNone(
            evaluation['combined_assessment']['status']
        )

    def test_new_estimated_participation_conflict(self):
        result = self.compare(
            [self.event()],
            [self.observation(estimated=True)]
        )
        evaluation = result['evaluations'][0]

        self.assertEqual(evaluation['comparison_status'], 'CONFLICT')
        self.assertEqual(result['counts']['estimated_conflicts'], 1)
        self.assertIn(
            'ESTIMATED_CONFLICT',
            evaluation['new_conflict_reasons']
        )

    def test_new_position_conflict(self):
        result = self.compare(
            [self.event()],
            [self.observation(position='WR')]
        )
        evaluation = result['evaluations'][0]

        self.assertEqual(evaluation['comparison_status'], 'CONFLICT')
        self.assertEqual(result['counts']['position_conflicts'], 1)
        self.assertIn(
            'POSITION_CONFLICT',
            evaluation['new_conflict_reasons']
        )

    def test_preexisting_position_conflict(self):
        event = self.event([
            self.observation(position='RB'),
            self.observation(position='WR'),
        ])

        result = self.compare(
            [event],
            [self.observation(position='RB', estimated=None)]
        )
        evaluation = result['evaluations'][0]

        self.assertEqual(evaluation['comparison_status'], 'CONFLICT')
        self.assertTrue(
            evaluation['baseline_assessment']['position_conflict']
        )
        self.assertTrue(
            evaluation['combined_assessment']['position_conflict']
        )
        self.assertEqual(evaluation['new_conflict_reasons'], [])

    def test_preexisting_participation_conflict(self):
        event = self.event([
            self.observation(status='LP'),
            self.observation(status='FP'),
        ])

        result = self.compare(
            [event],
            [self.observation(status='LP')]
        )
        evaluation = result['evaluations'][0]

        self.assertTrue(
            evaluation['baseline_assessment']['participation_conflict']
        )
        self.assertTrue(
            evaluation['combined_assessment']['participation_conflict']
        )
        self.assertEqual(evaluation['new_conflict_reasons'], [])

    def test_multiple_candidates_evaluated_together(self):
        result = self.compare(
            [self.event()],
            [
                self.observation(status='LP'),
                self.observation(status='FP'),
            ]
        )
        evaluation = result['evaluations'][0]

        self.assertEqual(result['counts']['events_evaluated'], 1)
        self.assertEqual(evaluation['dated_candidate_count'], 2)
        self.assertEqual(
            evaluation['combined_assessment']['observation_count'],
            3
        )
        self.assertEqual(evaluation['comparison_status'], 'CONFLICT')

    def test_unassociated_candidates_excluded(self):
        result = self.compare(
            [self.event()],
            [self.observation(player='Missing Player')]
        )

        self.assertEqual(result['counts']['events_evaluated'], 0)
        self.assertEqual(result['evaluations'], [])

    def test_ambiguous_candidates_excluded(self):
        result = self.compare(
            [self.event(), self.event()],
            [self.observation()]
        )

        self.assertEqual(result['counts']['events_evaluated'], 0)
        self.assertEqual(result['evaluations'], [])

    def test_invalid_baseline_evidence(self):
        result = self.compare(
            [self.event(observations=[])],
            [self.observation()]
        )
        evaluation = result['evaluations'][0]

        self.assertEqual(
            evaluation['comparison_status'],
            'INVALID_EVIDENCE'
        )
        self.assertEqual(
            result['counts']['invalid_evidence_events'],
            1
        )
        self.assertTrue(
            evaluation['baseline_assessment']['invalid_evidence']
        )

    def test_existing_events_unchanged_and_production_disabled(self):
        from copy import deepcopy

        events = [self.event()]
        candidates = [
            self.observation(
                estimated=None,
                article_supported=True,
                production_eligible=True
            )
        ]

        original_events = deepcopy(events)
        original_candidates = deepcopy(candidates)

        result = self.compare(events, candidates)
        evaluation = result['evaluations'][0]

        self.assertEqual(events, original_events)
        self.assertEqual(candidates, original_candidates)
        self.assertIs(evaluation['production_eligible'], False)
        self.assertIs(
            evaluation['combined_assessment']['production_eligible'],
            False
        )
        self.assertIs(
            evaluation['combined_assessment']['article_supported'],
            False
        )
        self.assertEqual(
            evaluation['existing_verification_status'],
            'UNVERIFIED_PERIOD'
        )
class TestReportingPeriodAssessment(unittest.TestCase):

    def context(self, **changes):
        context = {
            'season': 2026,
            'week': 13,
            'season_type': 'REG',
        }
        context.update(changes)
        return context

    def passing_gates(self):
        return {
            'SOURCE_PROVENANCE': 'PASS',
            'CAPTURE_INTEGRITY': 'PASS',
            'REPORTING_WEEK': 'PASS',
            'MATCHUP': 'PASS',
            'PRACTICE_DATE': 'PASS',
            'PUBLICATION_TIMING': 'PASS',
            'SEASON_CONTEXT': 'PASS',
            'CONFLICT_RESOLUTION': 'PASS',
        }

    def assess(self, context, gates):
        from nfl_positive_verification import assess_reporting_period

        return assess_reporting_period(context, gates)

    def test_all_mandatory_gates_pass(self):
        result = self.assess(
            self.context(),
            self.passing_gates()
        )

        self.assertEqual(result['status'], 'VERIFIED_PERIOD')
        self.assertEqual(len(result['passed_gates']), 8)
        self.assertEqual(result['failed_gates'], [])
        self.assertEqual(result['missing_evidence'], [])
        self.assertEqual(result['unresolved_conflicts'], [])
        self.assertEqual(result['reason_codes'], [])

    def test_each_mandatory_gate_missing(self):
        for gate in self.passing_gates():
            with self.subTest(gate=gate):
                gates = self.passing_gates()
                del gates[gate]

                result = self.assess(self.context(), gates)

                self.assertEqual(
                    result['status'],
                    'UNVERIFIED_PERIOD'
                )
                self.assertEqual(
                    result['gate_results'][gate],
                    'MISSING'
                )
                self.assertEqual(
                    result['missing_evidence'],
                    [gate]
                )
                self.assertEqual(len(result['passed_gates']), 7)
                self.assertIsNone(result['verified_context'])
                self.assertIs(result['production_eligible'], False)

    def test_each_mandatory_gate_conflicting(self):
        for gate in self.passing_gates():
            with self.subTest(gate=gate):
                gates = self.passing_gates()
                gates[gate] = 'CONFLICT'

                result = self.assess(self.context(), gates)

                self.assertEqual(
                    result['status'],
                    'REJECTED_PERIOD'
                )
                self.assertEqual(result['failed_gates'], [gate])
                self.assertIn(
                    gate,
                    result['unresolved_conflicts']
                )
                self.assertIn(
                    f'{gate}_CONFLICT',
                    result['reason_codes']
                )
                self.assertIsNone(result['verified_context'])
                self.assertIs(result['production_eligible'], False)

    def test_each_mandatory_gate_requires_review(self):
        for gate in self.passing_gates():
            with self.subTest(gate=gate):
                gates = self.passing_gates()
                gates[gate] = 'REVIEW'

                result = self.assess(self.context(), gates)

                self.assertEqual(
                    result['status'],
                    'PERIOD_REVIEW_REQUIRED'
                )
                self.assertEqual(result['failed_gates'], [])
                self.assertEqual(
                    result['unresolved_conflicts'],
                    [gate]
                )
                self.assertIn(
                    f'{gate}_REVIEW_REQUIRED',
                    result['reason_codes']
                )
                self.assertIsNone(result['verified_context'])

    def test_empty_gate_collection_remains_unverified(self):
        result = self.assess(self.context(), {})

        self.assertEqual(
            result['status'],
            'UNVERIFIED_PERIOD'
        )
        self.assertEqual(result['passed_gates'], [])
        self.assertEqual(len(result['missing_evidence']), 8)
        self.assertTrue(
            all(
                outcome == 'MISSING'
                for outcome in result['gate_results'].values()
            )
        )
        self.assertIsNone(result['verified_context'])

    def test_unknown_verification_gate_requires_review(self):
        gates = self.passing_gates()
        gates['UNRECOGNIZED_GATE'] = 'PASS'

        result = self.assess(self.context(), gates)

        self.assertEqual(
            result['status'],
            'PERIOD_REVIEW_REQUIRED'
        )
        self.assertIn(
            'UNKNOWN_VERIFICATION_GATE',
            result['reason_codes']
        )
        self.assertEqual(len(result['passed_gates']), 8)
        self.assertIsNone(result['verified_context'])

    def test_invalid_gate_outcome_requires_review(self):
        for outcome in (
            None,
            True,
            False,
            1,
            '',
            'VERIFIED',
            'pass',
            [],
            {},
        ):
            with self.subTest(outcome=outcome):
                gates = self.passing_gates()
                gates['REPORTING_WEEK'] = outcome

                result = self.assess(self.context(), gates)

                self.assertEqual(
                    result['status'],
                    'PERIOD_REVIEW_REQUIRED'
                )
                self.assertEqual(
                    result['gate_results']['REPORTING_WEEK'],
                    'REVIEW'
                )
                self.assertIn(
                    'REPORTING_WEEK_INVALID_OUTCOME',
                    result['reason_codes']
                )
                self.assertIsNone(result['verified_context'])

    def test_invalid_expected_context_rejected(self):
        contexts = [
            None,
            [],
            {},
            self.context(season=None),
            self.context(season='2026'),
            self.context(season=True),
            self.context(season=0),
            self.context(week=None),
            self.context(week='13'),
            self.context(week=True),
            self.context(week=0),
            self.context(week=-1),
            self.context(season_type=None),
            self.context(season_type='UNKNOWN'),
        ]

        for context in contexts:
            with self.subTest(context=context):
                result = self.assess(
                    context,
                    self.passing_gates()
                )

                self.assertEqual(
                    result['status'],
                    'REJECTED_PERIOD'
                )
                self.assertIn(
                    'INVALID_EXPECTED_CONTEXT',
                    result['reason_codes']
                )
                self.assertIsNone(result['verified_context'])
                self.assertIs(result['production_eligible'], False)

    def test_invalid_gate_collection_requires_review(self):
        for gates in (None, [], (), 'PASS', True, 1):
            with self.subTest(gates=gates):
                result = self.assess(self.context(), gates)

                self.assertEqual(
                    result['status'],
                    'PERIOD_REVIEW_REQUIRED'
                )
                self.assertIn(
                    'INVALID_GATE_RESULTS',
                    result['reason_codes']
                )
                self.assertIsNone(result['verified_context'])

    def test_rejection_takes_precedence_over_review(self):
        gates = self.passing_gates()
        gates['REPORTING_WEEK'] = 'CONFLICT'
        gates['MATCHUP'] = 'CONFLICT'
        gates['CONFLICT_RESOLUTION'] = 'REVIEW'
        gates['PUBLICATION_TIMING'] = 'MISSING'

        result = self.assess(self.context(), gates)

        self.assertEqual(result['status'], 'REJECTED_PERIOD')
        self.assertCountEqual(
            result['failed_gates'],
            ['REPORTING_WEEK', 'MATCHUP']
        )
        self.assertCountEqual(
            result['unresolved_conflicts'],
            ['REPORTING_WEEK', 'MATCHUP', 'CONFLICT_RESOLUTION']
        )
        self.assertIn(
            'PUBLICATION_TIMING',
            result['missing_evidence']
        )
        self.assertIsNone(result['verified_context'])

    def test_review_takes_precedence_over_missing_evidence(self):
        gates = self.passing_gates()
        gates['CONFLICT_RESOLUTION'] = 'REVIEW'
        gates['PUBLICATION_TIMING'] = 'MISSING'

        result = self.assess(self.context(), gates)

        self.assertEqual(
            result['status'],
            'PERIOD_REVIEW_REQUIRED'
        )
        self.assertIn(
            'CONFLICT_RESOLUTION',
            result['unresolved_conflicts']
        )
        self.assertIn(
            'PUBLICATION_TIMING',
            result['missing_evidence']
        )
        self.assertEqual(result['failed_gates'], [])
        self.assertIsNone(result['verified_context'])

    def test_verified_context_and_production_safeguards(self):
        from copy import deepcopy

        for season_type in ('PRE', 'REG', 'POST'):
            with self.subTest(season_type=season_type):
                context = self.context(
                    season_type=season_type,
                    production_eligible=True
                )
                gates = self.passing_gates()
                original_context = deepcopy(context)
                original_gates = deepcopy(gates)

                result = self.assess(context, gates)

                expected = {
                    'season': 2026,
                    'week': 13,
                    'season_type': season_type,
                }

                self.assertEqual(
                    result['status'],
                    'VERIFIED_PERIOD'
                )
                self.assertEqual(result['policy_version'], '1.0')
                self.assertEqual(
                    result['expected_context'],
                    expected
                )
                self.assertEqual(
                    result['verified_context'],
                    expected
                )
                self.assertIsNot(
                    result['verified_context'],
                    result['expected_context']
                )
                self.assertEqual(result['resolved_conflicts'], [])
                self.assertIs(result['production_eligible'], False)
                self.assertEqual(context, original_context)
                self.assertEqual(gates, original_gates)

class TestArticleSourceGates(unittest.TestCase):

    def setUp(self):
        self.url = 'https://www.azcardinals.com/news/test-injury-report'
        self.headline = 'Injury Report: Week 13 vs Eagles'
        self.directory = {
            'ARI': {
                'domain': 'https://www.azcardinals.com',
            },
            'PHI': {
                'domain': 'https://www.philadelphiaeagles.com',
            },
        }

    def metadata(self):
        return {
            '@type': 'NewsArticle',
            'url': self.url,
            'headline': self.headline,
            'datePublished': '2026-12-02T23:32:00Z',
            'description': 'Week 13 matchup with the Eagles',
        }

    def make_html(self, metadata_count=1):
        import json

        scripts = ''.join(
            '<script type="application/ld+json">'
            + json.dumps(self.metadata())
            + '</script>'
            for _ in range(metadata_count)
        )

        return (
            '<html><head>'
            + scripts
            + '</head><body>'
            + '<article class="nfl-c-article">'
            + '<h1 class="nfl-c-article__title">'
            + self.headline
            + '</h1>'
            + '<p>Wednesday, December 2</p>'
            + '</article></body></html>'
        )

    def entry(self, html, **changes):
        import hashlib

        entry = {
            'source_type': 'NEWS_ARTICLE',
            'teams': ['ARI', 'PHI'],
            'final_url': self.url,
            'sha256': hashlib.sha256(
                html.encode('utf-8')
            ).hexdigest(),
        }
        entry.update(changes)
        return entry

    def evaluate(self, html, entry):
        from nfl_positive_verification import (
            evaluate_article_source_gates,
        )

        return evaluate_article_source_gates(
            html,
            entry,
            self.directory
        )

    def test_approved_article_and_matching_digest(self):
        html = self.make_html()
        result = self.evaluate(html, self.entry(html))

        self.assertEqual(result, {
            'SOURCE_PROVENANCE': 'PASS',
            'CAPTURE_INTEGRITY': 'PASS',
        })

    def test_changed_html_content_rejected(self):
        html = self.make_html()
        entry = self.entry(html)

        changed = html.replace(
            'Wednesday, December 2',
            'Thursday, December 3'
        )

        result = self.evaluate(changed, entry)

        self.assertEqual(
            result['SOURCE_PROVENANCE'],
            'PASS'
        )
        self.assertEqual(
            result['CAPTURE_INTEGRITY'],
            'CONFLICT'
        )

    def test_missing_digest_remains_unverified(self):
        html = self.make_html()
        entry = self.entry(html)
        del entry['sha256']

        result = self.evaluate(html, entry)

        self.assertEqual(
            result['SOURCE_PROVENANCE'],
            'PASS'
        )
        self.assertEqual(
            result['CAPTURE_INTEGRITY'],
            'MISSING'
        )

    def test_malformed_digest_requires_review(self):
        html = self.make_html()

        for digest in (
            '',
            'invalid',
            'a' * 63,
            'g' * 64,
            123,
            [],
            {},
        ):
            with self.subTest(digest=digest):
                result = self.evaluate(
                    html,
                    self.entry(html, sha256=digest)
                )

                self.assertEqual(
                    result['SOURCE_PROVENANCE'],
                    'PASS'
                )
                self.assertEqual(
                    result['CAPTURE_INTEGRITY'],
                    'REVIEW'
                )

    def test_unapproved_source_domain_rejected(self):
        for url in (
            'https://example.com/news/test',
            'https://www.azcardinals.com.example.com/news/test',
            'https://fake-azcardinals.com/news/test',
        ):
            with self.subTest(url=url):
                self.url = url
                html = self.make_html()

                result = self.evaluate(
                    html,
                    self.entry(html)
                )

                self.assertEqual(
                    result['SOURCE_PROVENANCE'],
                    'CONFLICT'
                )
                self.assertEqual(
                    result['CAPTURE_INTEGRITY'],
                    'PASS'
                )

    def test_insecure_http_source_rejected(self):
        self.url = self.url.replace('https://', 'http://')
        html = self.make_html()

        result = self.evaluate(html, self.entry(html))

        self.assertEqual(
            result['SOURCE_PROVENANCE'],
            'CONFLICT'
        )
        self.assertEqual(
            result['CAPTURE_INTEGRITY'],
            'PASS'
        )

    def test_embedded_url_credentials_rejected(self):
        for credentials in (
            'username@',
            'username:password@',
        ):
            with self.subTest(credentials=credentials):
                self.url = (
                    'https://'
                    + credentials
                    + 'www.azcardinals.com/news/test'
                )
                html = self.make_html()

                result = self.evaluate(
                    html,
                    self.entry(html)
                )

                self.assertEqual(
                    result['SOURCE_PROVENANCE'],
                    'CONFLICT'
                )
                self.assertEqual(
                    result['CAPTURE_INTEGRITY'],
                    'PASS'
                )

    def test_explicit_url_port_rejected(self):
        for port in (443, 8443):
            with self.subTest(port=port):
                self.url = (
                    f'https://www.azcardinals.com:{port}'
                    '/news/test'
                )
                html = self.make_html()

                result = self.evaluate(
                    html,
                    self.entry(html)
                )

                self.assertEqual(
                    result['SOURCE_PROVENANCE'],
                    'CONFLICT'
                )
                self.assertEqual(
                    result['CAPTURE_INTEGRITY'],
                    'PASS'
                )

    def test_incorrect_source_type_rejected(self):
        html = self.make_html()

        result = self.evaluate(
            html,
            self.entry(
                html,
                source_type='INJURY_TABLE'
            )
        )

        self.assertEqual(
            result['SOURCE_PROVENANCE'],
            'CONFLICT'
        )
        self.assertEqual(
            result['CAPTURE_INTEGRITY'],
            'PASS'
        )

    def test_missing_article_metadata_remains_unverified(self):
        html = self.make_html(metadata_count=0)

        result = self.evaluate(html, self.entry(html))

        self.assertEqual(
            result['SOURCE_PROVENANCE'],
            'MISSING'
        )
        self.assertEqual(
            result['CAPTURE_INTEGRITY'],
            'PASS'
        )

    def test_ambiguous_article_metadata_requires_review(self):
        html = self.make_html(metadata_count=2)

        result = self.evaluate(html, self.entry(html))

        self.assertEqual(
            result['SOURCE_PROVENANCE'],
            'REVIEW'
        )
        self.assertEqual(
            result['CAPTURE_INTEGRITY'],
            'PASS'
        )

    def test_source_and_integrity_evaluated_independently(self):
        from copy import deepcopy

        self.url = 'https://example.com/news/test'
        html = self.make_html()
        entry = self.entry(html, sha256='0' * 64)

        original_entry = deepcopy(entry)
        original_directory = deepcopy(self.directory)

        result = self.evaluate(html, entry)

        self.assertEqual(result, {
            'SOURCE_PROVENANCE': 'CONFLICT',
            'CAPTURE_INTEGRITY': 'CONFLICT',
        })

        self.assertEqual(entry, original_entry)
        self.assertEqual(
            self.directory,
            original_directory
        )
class TestArticleReportingWeek(unittest.TestCase):

    def context(self, **changes):
        context = {
            'season': 2026,
            'week': 13,
            'season_type': 'REG',
        }
        context.update(changes)
        return context

    def metadata(self, **changes):
        metadata = {
            'article_metadata_status': 'MATCHED',
            'article_headline': 'Injury Report: Week 13 vs Eagles',
            'article_description': (
                'Check in on the health of the Cardinals '
                'heading into their Week 13 matchup with the Eagles'
            ),
        }
        metadata.update(changes)
        return metadata

    def evaluate(self, metadata, context):
        from nfl_positive_verification import (
            evaluate_article_reporting_week,
        )

        return evaluate_article_reporting_week(
            metadata,
            context
        )

    def test_matching_headline_and_description(self):
        from copy import deepcopy

        metadata = self.metadata()
        context = self.context()
        original_metadata = deepcopy(metadata)
        original_context = deepcopy(context)

        result = self.evaluate(metadata, context)

        self.assertEqual(result['gate'], 'REPORTING_WEEK')
        self.assertEqual(result['outcome'], 'PASS')
        self.assertEqual(result['expected_week'], 13)
        self.assertEqual(result['headline_weeks'], [13])
        self.assertEqual(result['description_weeks'], [13])
        self.assertIn(
            'HEADLINE_REPORTING_WEEK_MATCH',
            result['reason_codes']
        )
        self.assertEqual(len(result['evidence']), 2)
        self.assertEqual(
            result['evidence'][0]['source'],
            'ARTICLE_HEADLINE'
        )
        self.assertEqual(
            result['evidence'][0]['text'],
            metadata['article_headline']
        )
        self.assertEqual(
            result['evidence'][1]['source'],
            'ARTICLE_DESCRIPTION'
        )
        self.assertEqual(metadata, original_metadata)
        self.assertEqual(context, original_context)

    def test_matching_headline_without_description(self):
        for headline in (
            'Week 13 Injury Report',
            'Injury Report: WEEK 13 vs Eagles',
            'Injury Report: week   13 vs Eagles',
        ):
            with self.subTest(headline=headline):
                result = self.evaluate(
                    self.metadata(
                        article_headline=headline,
                        article_description=None
                    ),
                    self.context()
                )

                self.assertEqual(result['outcome'], 'PASS')
                self.assertEqual(result['headline_weeks'], [13])
                self.assertEqual(result['description_weeks'], [])
                self.assertEqual(len(result['evidence']), 1)

    def test_incorrect_headline_week_rejected(self):
        result = self.evaluate(
            self.metadata(
                article_headline='Injury Report: Week 12 vs Eagles'
            ),
            self.context()
        )

        self.assertEqual(result['outcome'], 'CONFLICT')
        self.assertEqual(result['headline_weeks'], [12])
        self.assertEqual(result['description_weeks'], [13])
        self.assertIn(
            'HEADLINE_REPORTING_WEEK_CONFLICT',
            result['reason_codes']
        )

    def test_contradictory_description_requires_review(self):
        result = self.evaluate(
            self.metadata(
                article_description='Week 12 matchup with the Eagles'
            ),
            self.context()
        )

        self.assertEqual(result['outcome'], 'REVIEW')
        self.assertEqual(result['headline_weeks'], [13])
        self.assertEqual(result['description_weeks'], [12])
        self.assertIn(
            'DESCRIPTION_REPORTING_WEEK_CONFLICT',
            result['reason_codes']
        )

    def test_multiple_headline_weeks_require_review(self):
        result = self.evaluate(
            self.metadata(
                article_headline='Week 12 and Week 13 Injury Reports'
            ),
            self.context()
        )

        self.assertEqual(result['outcome'], 'REVIEW')
        self.assertEqual(result['headline_weeks'], [12, 13])
        self.assertIn(
            'MULTIPLE_HEADLINE_WEEKS',
            result['reason_codes']
        )

    def test_multiple_description_weeks_require_review(self):
        result = self.evaluate(
            self.metadata(
                article_description=(
                    'Week 12 matchup and Week 13 matchup'
                )
            ),
            self.context()
        )

        self.assertEqual(result['outcome'], 'REVIEW')
        self.assertEqual(result['description_weeks'], [12, 13])
        self.assertIn(
            'MULTIPLE_DESCRIPTION_WEEKS',
            result['reason_codes']
        )

    def test_missing_reporting_week_evidence(self):
        result = self.evaluate(
            self.metadata(
                article_headline='Wednesday Injury Report',
                article_description='Latest practice participation'
            ),
            self.context()
        )

        self.assertEqual(result['outcome'], 'MISSING')
        self.assertEqual(result['headline_weeks'], [])
        self.assertEqual(result['description_weeks'], [])
        self.assertEqual(result['evidence'], [])
        self.assertIn(
            'REPORTING_WEEK_EVIDENCE_MISSING',
            result['reason_codes']
        )

    def test_description_alone_cannot_establish_verification(self):
        for description in (
            'Week 13 matchup with the Eagles',
            'Injury Report: Week 13',
        ):
            with self.subTest(description=description):
                result = self.evaluate(
                    self.metadata(
                        article_headline='Wednesday Injury Report',
                        article_description=description
                    ),
                    self.context()
                )

                self.assertEqual(result['outcome'], 'MISSING')
                self.assertEqual(result['headline_weeks'], [])
                self.assertEqual(result['description_weeks'], [13])
                self.assertIn(
                    'DESCRIPTION_WEEK_WITHOUT_HEADLINE_CONFIRMATION',
                    result['reason_codes']
                )

    def test_partial_number_matching_protection(self):
        for headline, expected_week, outcome, weeks in (
            ('Week 13 Injury Report', 1, 'CONFLICT', [13]),
            ('Week 1 Injury Report', 13, 'CONFLICT', [1]),
            ('Week 130 Injury Report', 13, 'MISSING', []),
            ('Week 13abc Injury Report', 13, 'MISSING', []),
        ):
            with self.subTest(
                headline=headline,
                expected_week=expected_week
            ):
                result = self.evaluate(
                    self.metadata(
                        article_headline=headline,
                        article_description=None
                    ),
                    self.context(week=expected_week)
                )

                self.assertEqual(result['outcome'], outcome)
                self.assertEqual(result['headline_weeks'], weeks)

    def test_incidental_historical_references_and_keywords(self):
        metadata = self.metadata(
            article_description=(
                'The player suffered an injury in Week 3 '
                'and is preparing for the Week 13 matchup.'
            ),
            article_keywords=[
                '2026 Injury Report',
                'Washington Commanders at Arizona Cardinals (2026-REG-12)',
            ]
        )

        result = self.evaluate(metadata, self.context())

        self.assertEqual(result['outcome'], 'PASS')
        self.assertEqual(result['headline_weeks'], [13])
        self.assertEqual(result['description_weeks'], [13])

        self.assertTrue(
            all(
                evidence['source'] in (
                    'ARTICLE_HEADLINE',
                    'ARTICLE_DESCRIPTION'
                )
                for evidence in result['evidence']
            )
        )

    def test_ambiguous_or_unmatched_metadata_protection(self):
        for metadata_status, expected_outcome, reason in (
            ('AMBIGUOUS', 'REVIEW', 'ARTICLE_METADATA_AMBIGUOUS'),
            ('UNMATCHED', 'MISSING', 'ARTICLE_METADATA_UNVERIFIED'),
            (None, 'MISSING', 'ARTICLE_METADATA_UNVERIFIED'),
        ):
            with self.subTest(metadata_status=metadata_status):
                result = self.evaluate(
                    self.metadata(
                        article_metadata_status=metadata_status
                    ),
                    self.context()
                )

                self.assertEqual(result['outcome'], expected_outcome)
                self.assertIn(reason, result['reason_codes'])
                self.assertEqual(result['headline_weeks'], [])
                self.assertEqual(result['description_weeks'], [])

        result = self.evaluate(None, self.context())

        self.assertEqual(result['outcome'], 'MISSING')
        self.assertIn(
            'ARTICLE_METADATA_MISSING',
            result['reason_codes']
        )

    def test_invalid_context_and_unsupported_season_types(self):
        for context, reason in (
            (None, 'INVALID_EXPECTED_CONTEXT'),
            ([], 'INVALID_EXPECTED_CONTEXT'),
            (self.context(week=True), 'INVALID_EXPECTED_WEEK'),
            (self.context(week='13'), 'INVALID_EXPECTED_WEEK'),
            (self.context(week=0), 'INVALID_EXPECTED_WEEK'),
            (self.context(week=-1), 'INVALID_EXPECTED_WEEK'),
            (self.context(season_type='UNKNOWN'), 'INVALID_SEASON_TYPE'),
        ):
            with self.subTest(context=context):
                result = self.evaluate(self.metadata(), context)

                self.assertEqual(result['outcome'], 'REVIEW')
                self.assertIn(reason, result['reason_codes'])

        for season_type in ('PRE', 'POST'):
            with self.subTest(season_type=season_type):
                result = self.evaluate(
                    self.metadata(),
                    self.context(season_type=season_type)
                )

                self.assertEqual(result['outcome'], 'MISSING')
                self.assertIn(
                    'SEASON_TYPE_WEEK_INTERPRETATION_PENDING',
                    result['reason_codes']
                )
                self.assertEqual(result['headline_weeks'], [])
                self.assertEqual(result['description_weeks'], [])
if __name__ == '__main__':
    unittest.main()


