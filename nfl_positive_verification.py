#!/usr/bin/env python3
"""Diagnostic-only positive verification for dated official matchup articles."""
import argparse
import hashlib
import json
import re
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile
from bs4 import BeautifulSoup
from nfl_report_evidence_validation import classify, inspect_source, local_date, POSITION_GROUPS


def norm(value):
    return ' '.join(str(value or '').casefold().split())

def dated_article_metadata(html, soup, article, source_url):
    """Preserve article metadata without treating it as verified evidence."""
    title = article.select_one('h1.nfl-c-article__title')
    headline = title.get_text(' ', strip=True) if title else None

    metadata = {
        'article_headline': headline,
        'article_published_at': None,
        'article_modified_at': None,
        'article_description': None,
        'article_keywords': [],
        'article_season_candidates': [],
        'article_metadata_status': 'MISSING',
        'html_sha256': hashlib.sha256(
            html.encode('utf-8')
        ).hexdigest(),
        'extraction_method': 'DATED_LIST',
        'practice_date_evidence': 'EXPLICIT_MONTH_DAY_WEEKDAY',
        'practice_year_basis': 'CAPTURE_CALENDAR_YEAR',
    }

    matches = []

    for script in soup.select('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.get_text())
        except (ValueError, TypeError):
            continue

        if not isinstance(data, dict):
            continue

        if data.get('@type') != 'NewsArticle':
            continue

        if data.get('url') != source_url:
            continue

        if not headline or norm(data.get('headline')) != norm(headline):
            continue

        matches.append(data)

    if len(matches) > 1:
        metadata['article_metadata_status'] = 'AMBIGUOUS'
        return metadata

    if not matches:
        return metadata

    data = matches[0]
    metadata['article_metadata_status'] = 'MATCHED'

    for source_key, target_key in (
        ('datePublished', 'article_published_at'),
        ('dateModified', 'article_modified_at'),
        ('description', 'article_description'),
    ):
        value = data.get(source_key)

        if isinstance(value, str) and value.strip():
            metadata[target_key] = value.strip()

    keywords = data.get('keywords', [])

    if isinstance(keywords, str):
        keywords = keywords.split(',')

    if isinstance(keywords, list):
        metadata['article_keywords'] = [
            keyword.strip()
            for keyword in keywords
            if isinstance(keyword, str) and keyword.strip()
        ]

    seasons = set()

    for keyword in metadata['article_keywords']:
        match = re.fullmatch(
            r'(\d{4}) Injury Report',
            keyword,
            re.I
        )

        if match:
            seasons.add(int(match[1]))

    metadata['article_season_candidates'] = sorted(seasons)

    return metadata

def dated_article_candidates(html, entry, schedule, directory):
    """Extract dated article candidates without granting verification."""
    from injury_dated_list_parser import extract_dated_list

    if entry.get('source_type') != 'NEWS_ARTICLE':
        return []

    if schedule.get('season_type') != 'REG':
        return []

    teams = entry.get('teams', [])
    if len(teams) != 2 or len(set(teams)) != 2:
        return []

    if any(team not in directory for team in teams):
        return []

    url = entry.get('final_url', '')
    if not isinstance(url, str):
        return []

    try:
        parsed = urlsplit(url)
        hosts = {
            urlsplit(directory[team]['domain']).hostname
            for team in teams
        }
        if (
            parsed.scheme != 'https'
            or parsed.hostname not in hosts
            or parsed.username
            or parsed.password
            or parsed.port is not None
        ):
            return []
    except (ValueError, TypeError):
        return []

    game_id = entry.get('game_id')
    if not game_id:
        return []

    if any(
        schedule['teams'].get(team, {}).get('game_id') != game_id
        for team in teams
    ):
        return []

    try:
        captured = local_date(entry['captured_at'])
    except (KeyError, ValueError, TypeError, AttributeError):
        return []

    soup = BeautifulSoup(html, 'html.parser')
    articles = soup.select('article.nfl-c-article')

    if len(articles) != 1:
        return []

    names = {
        norm(directory[team]['name']): team
        for team in teams
    }

    source_metadata = dated_article_metadata(
        html,
        soup,
        articles[0],
        url
    )

    candidates = []
    for record in extract_dated_list(
        str(articles[0]),
        captured.year
    ):
        team = names.get(norm(record['team']))

        if not team or record['week'] != schedule['week']:
            continue

        calendar = schedule['teams'][team]

        if calendar.get('calendar_status') != 'EXPECTED':
            continue

        practice_date = record['practice_date']

        if practice_date > captured.isoformat():
            continue

        reports = [
            report for report in calendar['reports']
            if report['date'] == practice_date
        ]

        if len(reports) != 1:
            continue

        candidates.append({
            **record,
            'source_metadata': source_metadata,
            'team': team,
            'game_id': game_id,
            'day': reports[0]['day'],
            'source_url': url,
            'captured_at': entry['captured_at'],
            'verification_status': 'UNVERIFIED_PERIOD',
            'article_supported': False,
            'production_eligible': False,
        })

    return candidates

def article_rows(html, entry, schedule, directory):
    """Return report-bound rows only for a supported, dated regular-season article."""
    if entry['source_type'] != 'NEWS_ARTICLE' or schedule['season_type'] != 'REG':
        return set()
    url = entry['final_url']
    parsed = urlsplit(url)
    teams = entry['teams']
    if len(set(teams)) != 2 or any(t not in directory for t in teams):
        return set()
    hosts = {urlsplit(directory[t]['domain']).hostname for t in teams}
    if parsed.scheme != 'https' or parsed.hostname not in hosts or parsed.username or parsed.password or parsed.port is not None:
        return set()
    if any(schedule['teams'].get(t, {}).get('game_id') != entry['game_id'] for t in teams):
        return set()
    soup = BeautifulSoup(html, 'html.parser')
    articles = soup.select('article.nfl-c-article')
    if not articles:
        return set()
    article = articles[0]
    title = article.select_one('h1.nfl-c-article__title')
    if not title:
        return set()
    metadata = []
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.get_text())
        except ValueError:
            continue
        if isinstance(data, dict) and data.get('@type') == 'NewsArticle' and data.get('url') == url and norm(data.get('headline')) == norm(title.get_text(' ', strip=True)):
            metadata.append(data)
    if len(metadata) != 1:
        return set()
    data = metadata[0]
    try:
        published = local_date(data['datePublished'])
        captured = local_date(entry['captured_at'])
        if datetime.fromisoformat(data['datePublished'].replace('Z','+00:00')) > datetime.fromisoformat(entry['captured_at'].replace('Z','+00:00')):
            return set()
    except (KeyError, ValueError, TypeError):
        return set()
    if published.year != schedule['season'] or published > captured:
        return set()
    names = {norm(directory[t]['name']): t for t in teams}
    # Require the matchup and week in one visible introductory paragraph,
    # corroborated by article-specific structured description.
    def matches(text):
        text = norm(text)
        weeks = {int(w) for w in re.findall(r'\bweek\s+(\d+)\b', text)}
        return weeks == {schedule['week']} and all(re.search(r'\b'+re.escape(n)+r'\b', text) for n in names)
    first_table = article.find('table')
    if not first_table or not matches(data.get('description')):
        return set()
    intro = []
    for node in article.find_all(['p','table']):
        if node is first_table:
            break
        if node.name == 'p':
            intro.append(node.get_text(' ', strip=True))
    if not any(matches(p) for p in intro):
        return set()
    rows = set()
    for table in article.select('table'):
        heading = table.find_previous('h2')
        if heading is None or article not in heading.parents:
            continue
        team = names.get(norm(heading.get_text(' ', strip=True)))
        if not team:
            continue
        calendar = schedule['teams'][team]
        if calendar.get('calendar_status') != 'EXPECTED':
            continue
        days = [r for r in calendar['reports'] if r['date'] == published.isoformat()]
        if len(days) != 1:
            continue
        day = days[0]['day']
        headers = [norm(h.get_text(' ', strip=True)) for h in table.select('thead th')]
        labels = [day, day[:3]]
        columns = [i for i,h in enumerate(headers) if h in labels]
        if len(columns) != 1 or headers.count('player') != 1:
            continue
        for row in table.select('tbody tr'):
            cells = [c.get_text(' ', strip=True) for c in row.find_all('td', recursive=False)]
            if len(cells) != len(headers):
                continue
            player = norm(cells[headers.index('player')])
            status = cells[columns[0]].upper()
            if status in {'LP','FP','DNP'}:
                rows.add((team, player, day, status))
    return rows


def analyze(path, directory):
    groups = defaultdict(list)
    rejected = 0
    with ZipFile(path) as archive:
        manifest = json.loads(archive.read('manifest.json'))
        schedule = manifest['schedule']
        for entry in manifest['sources']:
            if 'evaluation' not in entry:
                continue
            raw = archive.read(entry['html_file'])
            if hashlib.sha256(raw).hexdigest() != entry['sha256']:
                raise ValueError('HTML digest mismatch')
            html = raw.decode('utf-8')
            evidence = inspect_source(html)
            rows = article_rows(html, entry, schedule, directory)
            for record in entry['evaluation']['records']:
                r = classify(record, entry, schedule, evidence)
                if r['verification_status'] != 'UNVERIFIED_PERIOD' or not r['practice_date']:
                    rejected += 1
                    continue
                key = (r['team'], norm(r['player']), r['game_id'], r['practice_date'])
                rowkey = (r['team'], norm(r['position']+' '+r['player']), r['day'], r['status'])
                r['article_supported'] = rowkey in rows and r['estimated'] is False
                groups[key].append(r)
    events = []
    for entries in groups.values():
        first = entries[0]
        signatures = {(r['status'],r['estimated']) for r in entries}
        families = {POSITION_GROUPS.get(r['position'],r['position']) for r in entries}
        supported = [r for r in entries if r['article_supported']]
        state = 'CONFLICT' if len(signatures)!=1 or len(families)!=1 else ('ARTICLE_SUPPORTED' if supported else 'UNVERIFIED_PERIOD')
        events.append(dict(player=first['player'], team=first['team'], game_id=first['game_id'], practice_date=first['practice_date'], status=first['status'] if len(signatures)==1 else None, verification_status=state, observations=entries))
    return {'events':events,'rejected_or_ineligible':rejected,'article_supported':sum(e['verification_status']=='ARTICLE_SUPPORTED' for e in events),'conflicts':sum(e['verification_status']=='CONFLICT' for e in events),'production_verified':0}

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
    p=argparse.ArgumentParser()
    p.add_argument('archive')
    p.add_argument('--directory',default='nfl_team_sources.json')
    p.add_argument('--output',default='positive-verification.json')
    args=p.parse_args()
    result=analyze(args.archive,json.loads(Path(args.directory).read_text())['teams'])
    Path(args.output).write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps({k:v for k,v in result.items() if k!='events'},indent=2))
    print('Focus:', [(e['player'],e['status'],e['verification_status']) for e in result['events'] if norm(e['player']) in {'saquon barkley','cam skattebo'}])
