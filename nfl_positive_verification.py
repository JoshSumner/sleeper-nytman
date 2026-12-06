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


def source_capture_id(entry):
    identity = [str(entry['game_id']), entry['final_url'],
                entry['sha256'], entry.get('captured_at')]
    return hashlib.sha256(json.dumps(
        identity, ensure_ascii=True, separators=(',', ':')
    ).encode('utf-8')).hexdigest()


def norm(value):
    return ' '.join(str(value or '').casefold().split())
REPORTING_PERIOD_POLICY_VERSION = '1.0'

REPORTING_PERIOD_GATES = (
    'SOURCE_PROVENANCE',
    'CAPTURE_INTEGRITY',
    'REPORTING_WEEK',
    'MATCHUP',
    'PRACTICE_DATE',
    'PUBLICATION_TIMING',
    'SEASON_CONTEXT',
    'CONFLICT_RESOLUTION',
)


def assess_reporting_period(expected_context, gate_results):
    """Evaluate reporting-period gates without approving production use."""
    valid_context = (
        isinstance(expected_context, dict)
        and type(expected_context.get('season')) is int
        and expected_context['season'] > 0
        and type(expected_context.get('week')) is int
        and expected_context['week'] > 0
        and expected_context.get('season_type') in ('PRE', 'REG', 'POST')
    )

    context = {
        field: expected_context.get(field)
        for field in ('season', 'week', 'season_type')
    } if isinstance(expected_context, dict) else {}

    result = {
        'status': 'UNVERIFIED_PERIOD',
        'policy_version': REPORTING_PERIOD_POLICY_VERSION,
        'expected_context': context,
        'verified_context': None,
        'gate_results': {},
        'passed_gates': [],
        'failed_gates': [],
        'missing_evidence': [],
        'unresolved_conflicts': [],
        'resolved_conflicts': [],
        'reason_codes': [],
        'production_eligible': False,
    }

    if not valid_context:
        result['status'] = 'REJECTED_PERIOD'
        result['reason_codes'].append('INVALID_EXPECTED_CONTEXT')
        return result

    if not isinstance(gate_results, dict):
        result['status'] = 'PERIOD_REVIEW_REQUIRED'
        result['reason_codes'].append('INVALID_GATE_RESULTS')
        return result

    unknown_gates = set(gate_results) - set(REPORTING_PERIOD_GATES)

    if unknown_gates:
        result['reason_codes'].append('UNKNOWN_VERIFICATION_GATE')

    for gate in REPORTING_PERIOD_GATES:
        outcome = gate_results.get(gate, 'MISSING')

        if outcome not in ('PASS', 'MISSING', 'CONFLICT', 'REVIEW'):
            outcome = 'REVIEW'
            result['reason_codes'].append(
                f'{gate}_INVALID_OUTCOME'
            )

        result['gate_results'][gate] = outcome

        if outcome == 'PASS':
            result['passed_gates'].append(gate)

        elif outcome == 'MISSING':
            result['missing_evidence'].append(gate)
            result['reason_codes'].append(f'{gate}_MISSING')

        elif outcome == 'CONFLICT':
            result['failed_gates'].append(gate)
            result['unresolved_conflicts'].append(gate)
            result['reason_codes'].append(f'{gate}_CONFLICT')

        elif outcome == 'REVIEW':
            result['unresolved_conflicts'].append(gate)
            result['reason_codes'].append(f'{gate}_REVIEW_REQUIRED')

    if result['failed_gates']:
        result['status'] = 'REJECTED_PERIOD'

    elif result['unresolved_conflicts'] or unknown_gates:
        result['status'] = 'PERIOD_REVIEW_REQUIRED'

    elif result['missing_evidence']:
        result['status'] = 'UNVERIFIED_PERIOD'

    elif len(result['passed_gates']) == len(REPORTING_PERIOD_GATES):
        result['status'] = 'VERIFIED_PERIOD'
        result['verified_context'] = dict(context)

    return result
def evaluate_article_source_gates(html, entry, directory):
    """Evaluate source provenance and capture integrity independently."""
    gates = {
        'SOURCE_PROVENANCE': 'MISSING',
        'CAPTURE_INTEGRITY': 'MISSING',
    }

    if not isinstance(entry, dict):
        return gates

    digest = entry.get('sha256')
    if digest is not None:
        if not isinstance(digest, str) or not re.fullmatch(r'[0-9a-fA-F]{64}', digest):
            gates['CAPTURE_INTEGRITY'] = 'REVIEW'
        elif isinstance(html, str):
            actual = hashlib.sha256(html.encode('utf-8')).hexdigest()
            gates['CAPTURE_INTEGRITY'] = (
                'PASS' if actual == digest.lower() else 'CONFLICT'
            )

    source_type = entry.get('source_type')
    if source_type is None:
        return gates
    if source_type != 'NEWS_ARTICLE':
        gates['SOURCE_PROVENANCE'] = 'CONFLICT'
        return gates

    teams = entry.get('teams')
    url = entry.get('final_url')
    if not teams or not url:
        return gates
    if (not isinstance(teams, list) or len(teams) != 2
            or not all(isinstance(team, str) for team in teams)
            or len(set(teams)) != 2 or not isinstance(url, str)):
        gates['SOURCE_PROVENANCE'] = 'REVIEW'
        return gates

    try:
        hosts = {urlsplit(directory[team]['domain']).hostname for team in teams}
        parsed = urlsplit(url)
        if None in hosts:
            raise ValueError('Missing approved hostname')
        approved = (
            parsed.scheme == 'https' and parsed.hostname in hosts
            and parsed.username is None and parsed.password is None
            and parsed.port is None
        )
    except (KeyError, ValueError, TypeError, AttributeError):
        gates['SOURCE_PROVENANCE'] = 'REVIEW'
        return gates

    if not approved:
        gates['SOURCE_PROVENANCE'] = 'CONFLICT'
        return gates
    if not isinstance(html, str) or not html.strip():
        return gates

    soup = BeautifulSoup(html, 'html.parser')
    articles = soup.select('article.nfl-c-article')
    if len(articles) > 1:
        gates['SOURCE_PROVENANCE'] = 'REVIEW'
    elif len(articles) == 1:
        metadata = dated_article_metadata(html, soup, articles[0], url)
        gates['SOURCE_PROVENANCE'] = {
            'MATCHED': 'PASS',
            'AMBIGUOUS': 'REVIEW',
        }.get(metadata['article_metadata_status'], 'MISSING')

    return gates
def evaluate_article_reporting_week(metadata, expected_context):
    """Evaluate explicit regular-season reporting-week evidence."""
    result = {
        'gate': 'REPORTING_WEEK',
        'outcome': 'MISSING',
        'expected_week': None,
        'headline_weeks': [],
        'description_weeks': [],
        'evidence': [],
        'reason_codes': [],
    }

    if not isinstance(expected_context, dict):
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('INVALID_EXPECTED_CONTEXT')
        return result

    expected_week = expected_context.get('week')
    season_type = expected_context.get('season_type')
    result['expected_week'] = expected_week

    if type(expected_week) is not int or expected_week <= 0:
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('INVALID_EXPECTED_WEEK')
        return result

    if season_type not in ('PRE', 'REG', 'POST'):
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('INVALID_SEASON_TYPE')
        return result

    if season_type != 'REG':
        result['reason_codes'].append(
            'SEASON_TYPE_WEEK_INTERPRETATION_PENDING'
        )
        return result

    if not isinstance(metadata, dict):
        result['reason_codes'].append('ARTICLE_METADATA_MISSING')
        return result

    metadata_status = metadata.get('article_metadata_status')

    if metadata_status == 'AMBIGUOUS':
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('ARTICLE_METADATA_AMBIGUOUS')
        return result

    if metadata_status != 'MATCHED':
        result['reason_codes'].append('ARTICLE_METADATA_UNVERIFIED')
        return result

    headline = metadata.get('article_headline')
    description = metadata.get('article_description')

    week_pattern = r'\bweek\s+([0-9]{1,2})\b'

    description_patterns = (
        r'\bweek\s+([0-9]{1,2})\s+'
        r'(?:matchup|game|contest|injury report)\b',

        r'\binjury report\s*[:\-]?\s*'
        r'week\s+([0-9]{1,2})\b',
    )

    if isinstance(headline, str):
        result['headline_weeks'] = sorted({
            int(match.group(1))
            for match in re.finditer(
                week_pattern, headline, re.IGNORECASE
            )
        })

        if result['headline_weeks']:
            result['evidence'].append({
                'source': 'ARTICLE_HEADLINE',
                'text': headline,
                'weeks': result['headline_weeks'],
            })

    if isinstance(description, str):
        result['description_weeks'] = sorted({
            int(match.group(1))
            for pattern in description_patterns
            for match in re.finditer(
                pattern, description, re.IGNORECASE
            )
        })

        if result['description_weeks']:
            result['evidence'].append({
                'source': 'ARTICLE_DESCRIPTION',
                'text': description,
                'weeks': result['description_weeks'],
            })

    headline_weeks = result['headline_weeks']
    description_weeks = result['description_weeks']

    if len(headline_weeks) > 1:
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append(
            'MULTIPLE_HEADLINE_WEEKS'
        )

    elif headline_weeks and headline_weeks[0] != expected_week:
        result['outcome'] = 'CONFLICT'
        result['reason_codes'].append(
            'HEADLINE_REPORTING_WEEK_CONFLICT'
        )

    elif len(description_weeks) > 1:
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append(
            'MULTIPLE_DESCRIPTION_WEEKS'
        )

    elif description_weeks and description_weeks[0] != expected_week:
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append(
            'DESCRIPTION_REPORTING_WEEK_CONFLICT'
        )

    elif headline_weeks == [expected_week]:
        result['outcome'] = 'PASS'
        result['reason_codes'].append(
            'HEADLINE_REPORTING_WEEK_MATCH'
        )

    elif description_weeks == [expected_week]:
        result['reason_codes'].append(
            'DESCRIPTION_WEEK_WITHOUT_HEADLINE_CONFIRMATION'
        )

    else:
        result['reason_codes'].append(
            'REPORTING_WEEK_EVIDENCE_MISSING'
        )

    return result
def evaluate_article_matchup(metadata, entry, schedule, directory):
    """Evaluate explicit matchup evidence without granting production use."""
    from nfl_team_identity import TEAM_ALIASES

    result = {
        'gate': 'MATCHUP',
        'outcome': 'MISSING',
        'expected_teams': [],
        'source_team': None,
        'expected_opponent': None,
        'headline_opponents': [],
        'description_opponents': [],
        'evidence': [],
        'reason_codes': [],
    }

    if not all(isinstance(value, dict) for value in (
        entry, schedule, directory
    )):
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('INVALID_MATCHUP_CONTEXT')
        return result

    teams = entry.get('teams')
    game_id = entry.get('game_id')
    calendar = schedule.get('teams')

    if (
        not isinstance(teams, list)
        or len(teams) != 2
        or not all(isinstance(team, str) for team in teams)
        or len(set(teams)) != 2
        or not game_id
        or not isinstance(calendar, dict)
    ):
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('INVALID_EXPECTED_MATCHUP')
        return result

    result['expected_teams'] = sorted(teams)

    if any(team not in directory for team in teams):
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('UNKNOWN_EXPECTED_TEAM')
        return result

    if any(
        not isinstance(calendar.get(team), dict)
        or calendar[team].get('game_id') != game_id
        for team in teams
    ):
        result['outcome'] = 'CONFLICT'
        result['reason_codes'].append('SCHEDULE_MATCHUP_CONFLICT')
        return result

    url = entry.get('final_url')

    if not isinstance(url, str) or not url.strip():
        result['reason_codes'].append('SOURCE_URL_MISSING')
        return result

    try:
        parsed = urlsplit(url)

        if (
            parsed.scheme != 'https'
            or parsed.username is not None
            or parsed.password is not None
            or parsed.port is not None
        ):
            result['outcome'] = 'CONFLICT'
            result['reason_codes'].append('INVALID_MATCHUP_SOURCE_URL')
            return result

        source_teams = [
            team for team in teams
            if parsed.hostname
            == urlsplit(directory[team]['domain']).hostname
        ]

    except (KeyError, ValueError, TypeError, AttributeError):
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('INVALID_TEAM_SOURCE_DIRECTORY')
        return result

    if not source_teams:
        result['outcome'] = 'CONFLICT'
        result['reason_codes'].append('SOURCE_TEAM_CONFLICT')
        return result

    if len(source_teams) != 1:
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('AMBIGUOUS_SOURCE_TEAM')
        return result

    source_team = source_teams[0]
    opponent = next(team for team in teams if team != source_team)

    result['source_team'] = source_team
    result['expected_opponent'] = opponent

    if not isinstance(metadata, dict):
        result['reason_codes'].append('ARTICLE_METADATA_MISSING')
        return result

    metadata_status = metadata.get('article_metadata_status')

    if metadata_status == 'AMBIGUOUS':
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('ARTICLE_METADATA_AMBIGUOUS')
        return result

    if metadata_status != 'MATCHED':
        result['reason_codes'].append('ARTICLE_METADATA_UNVERIFIED')
        return result

    names_to_codes = {
        norm(item['name']): code
        for code, item in directory.items()
        if isinstance(item, dict)
        and isinstance(item.get('name'), str)
        and item['name'].strip()
    }

    aliases = {
        norm(label): names_to_codes[norm(name)]
        for label, name in TEAM_ALIASES.items()
        if norm(name) in names_to_codes
    }

    cities = defaultdict(set)

    for name, code in names_to_codes.items():
        city = name.rsplit(' ', 1)[0]
        cities[city].add(code)

    ambiguous_labels = set()

    for city, codes in cities.items():
        if len(codes) == 1:
            aliases.setdefault(city, next(iter(codes)))
        else:
            ambiguous_labels.add(city)

    labels = sorted(
        set(aliases) | ambiguous_labels,
        key=lambda label: (-len(label), label)
    )

    if not labels:
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('TEAM_ALIASES_UNAVAILABLE')
        return result

    label_pattern = '|'.join(
        re.escape(label) for label in labels
    )

    headline_pattern = (
        r'\b(?:vs\.?|versus|against|at)\s+'
        r'(?:the\s+)?(' + label_pattern + r')\b'
    )

    description_pattern = (
        r'\b(?:matchup|game|contest)\s+'
        r'(?:with|against|versus|vs\.?|at)\s+'
        r'(?:the\s+)?(' + label_pattern + r')\b'
    )

    def extract_opponents(text, pattern, source):
        found = set()
        ambiguous = set()

        if not isinstance(text, str):
            return found, ambiguous

        for match in re.finditer(pattern, norm(text)):
            label = match.group(1)

            if label in ambiguous_labels:
                ambiguous.add(label)
                continue

            found.add(aliases[label])

        if found or ambiguous:
            result['evidence'].append({
                'source': source,
                'text': text,
                'teams': sorted(found),
                'ambiguous_labels': sorted(ambiguous),
            })

        return found, ambiguous

    headline_teams, headline_ambiguity = extract_opponents(
        metadata.get('article_headline'),
        headline_pattern,
        'ARTICLE_HEADLINE'
    )

    description_teams, description_ambiguity = extract_opponents(
        metadata.get('article_description'),
        description_pattern,
        'ARTICLE_DESCRIPTION'
    )

    result['headline_opponents'] = sorted(headline_teams)
    result['description_opponents'] = sorted(description_teams)

    if headline_ambiguity or len(headline_teams) > 1:
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('AMBIGUOUS_HEADLINE_MATCHUP')

    elif headline_teams and headline_teams != {opponent}:
        result['outcome'] = 'CONFLICT'
        result['reason_codes'].append('HEADLINE_OPPONENT_CONFLICT')

    elif (
        description_ambiguity
        or len(description_teams) > 1
        or (
            description_teams
            and description_teams != {opponent}
        )
    ):
        result['outcome'] = 'REVIEW'
        result['reason_codes'].append('DESCRIPTION_MATCHUP_CONFLICT')

    elif headline_teams == {opponent}:
        result['outcome'] = 'PASS'
        result['reason_codes'].append('HEADLINE_MATCHUP_MATCH')

    elif description_teams == {opponent}:
        result['reason_codes'].append(
            'DESCRIPTION_MATCHUP_WITHOUT_HEADLINE_CONFIRMATION'
        )

    else:
        result['reason_codes'].append('MATCHUP_EVIDENCE_MISSING')

    return result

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
def deduplicate_dated_candidates(candidates):
    """Remove repeated evidence without discarding source revisions."""
    unique = {}

    for record in candidates:
        metadata = record.get('source_metadata') or {}
        source_url = record.get('source_url')
        digest = metadata.get('html_sha256')

        if not source_url or not digest:
            key = ('UNIDENTIFIED_EVIDENCE', len(unique))
        else:
            key = (
                'IDENTIFIED_EVIDENCE',
                record['team'],
                norm(record['player']),
                record['game_id'],
                record['practice_date'],
                record['week'],
                source_url,
                digest,
                record['position'],
                record['status'],
                record['injury'],
                record['estimated'],
            )

        captured_at = record.get('captured_at')

        if key not in unique:
            unique[key] = {
                **record,
                'capture_timestamps': [],
            }

        timestamps = unique[key]['capture_timestamps']
        previous_timestamps = record.get('capture_timestamps') or []

        for timestamp in previous_timestamps:
            if timestamp and timestamp not in timestamps:
                timestamps.append(timestamp)

        if captured_at and captured_at not in timestamps:
            timestamps.append(captured_at)


    return list(unique.values())

def evaluate_candidate_conflicts(entries):
    """Evaluate practice evidence without granting production eligibility."""
    result = {
        'observation_count': len(entries),
        'status': None,
        'estimated': None,
        'estimated_uncertain': True,
        'participation_conflict': False,
        'estimated_conflict': False,
        'position_conflict': False,
        'invalid_evidence': False,
        'conflict_reasons': [],
        'verification_status': 'UNVERIFIED_PERIOD',
        'article_supported': False,
        'production_eligible': False,
    }

    if not entries:
        result['invalid_evidence'] = True
        result['conflict_reasons'].append('NO_OBSERVATIONS')
        return result

    event_keys = {
        (
            record['team'],
            norm(record['player']),
            record['game_id'],
            record['practice_date'],
        )
        for record in entries
    }

    if len(event_keys) != 1:
        result['invalid_evidence'] = True
        result['conflict_reasons'].append('MIXED_PLAYER_EVENTS')
        return result

    statuses = set()
    known_estimates = set()
    position_families = set()
    unknown_estimates = False

    for record in entries:
        status = record.get('status')
        estimated = record.get('estimated')
        position = record.get('position')

        if status not in ('DNP', 'LP', 'FP'):
            result['invalid_evidence'] = True
        else:
            statuses.add(status)

        if estimated is None:
            unknown_estimates = True
        elif estimated is True or estimated is False:
            known_estimates.add(estimated)
        else:
            result['invalid_evidence'] = True

        if not isinstance(position, str) or not position.strip():
            result['invalid_evidence'] = True
        else:
            position_families.add(
                POSITION_GROUPS.get(position, position)
            )

    result['participation_conflict'] = len(statuses) > 1
    result['estimated_conflict'] = len(known_estimates) > 1
    result['position_conflict'] = len(position_families) > 1

    result['estimated_uncertain'] = (
        unknown_estimates or len(known_estimates) != 1
    )

    if result['participation_conflict']:
        result['conflict_reasons'].append('PARTICIPATION_CONFLICT')

    if result['estimated_conflict']:
        result['conflict_reasons'].append('ESTIMATED_CONFLICT')

    if result['position_conflict']:
        result['conflict_reasons'].append('POSITION_CONFLICT')

    if result['invalid_evidence']:
        result['conflict_reasons'].append('INVALID_EVIDENCE')

    if result['conflict_reasons']:
        result['verification_status'] = 'CONFLICT'
        return result

    if len(statuses) == 1:
        result['status'] = next(iter(statuses))

    if not result['estimated_uncertain']:
        result['estimated'] = next(iter(known_estimates))

    return result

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
            'season': schedule['season'],
            'season_type': schedule['season_type'],
            'reporting_context_basis': 'EXPECTED_SCHEDULE',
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

def associate_dated_candidates(events, candidates):
    """Associate dated evidence without modifying existing practice events."""
    def event_key(record):
        return (
            record['team'],
            norm(record['player']),
            record['game_id'],
            record['practice_date'],
        )

    event_index = defaultdict(list)

    for event in events:
        event_index[event_key(event)].append(event)

    associations = []
    counts = {
        'candidates_evaluated': len(candidates),
        'matched_candidates': 0,
        'unassociated_candidates': 0,
        'ambiguous_candidates': 0,
        'matched_events': 0,
    }
    matched_keys = set()

    for candidate in candidates:
        key = event_key(candidate)
        matches = event_index.get(key, [])

        if len(matches) == 1:
            association_status = 'MATCHED'
            counts['matched_candidates'] += 1
            matched_keys.add(key)
        elif len(matches) > 1:
            association_status = 'AMBIGUOUS'
            counts['ambiguous_candidates'] += 1
        else:
            association_status = 'UNASSOCIATED'
            counts['unassociated_candidates'] += 1

        associations.append({
            'team': candidate['team'],
            'player': candidate['player'],
            'game_id': candidate['game_id'],
            'practice_date': candidate['practice_date'],
            'association_status': association_status,
            'matching_event_count': len(matches),
            'candidate': candidate,
            'production_eligible': False,
        })

    counts['matched_events'] = len(matched_keys)

    return {
        'associations': associations,
        'counts': counts,
    }
def evaluate_dated_associations(events, associations):
    """Compare associated dated evidence without changing existing events."""
    def event_key(record):
        return (
            record['team'],
            norm(record['player']),
            record['game_id'],
            record['practice_date'],
        )

    event_index = defaultdict(list)
    candidate_groups = defaultdict(list)

    for event in events:
        event_index[event_key(event)].append(event)

    for association in associations:
        if association['association_status'] != 'MATCHED':
            continue

        candidate = association['candidate']
        candidate_groups[event_key(candidate)].append(candidate)

    evaluations = []

    counts = {
        'events_evaluated': 0,
        'agreement_events': 0,
        'agreement_with_uncertainty_events': 0,
        'conflicting_events': 0,
        'invalid_evidence_events': 0,
        'participation_conflicts': 0,
        'estimated_conflicts': 0,
        'position_conflicts': 0,
    }

    for key, candidates in candidate_groups.items():
        matches = event_index.get(key, [])

        if len(matches) != 1:
            continue

        event = matches[0]
        existing = event.get('observations') or []

        baseline = evaluate_candidate_conflicts(existing)
        combined = evaluate_candidate_conflicts(
            existing + candidates
        )

        counts['events_evaluated'] += 1

        if baseline['invalid_evidence'] or combined['invalid_evidence']:
            comparison_status = 'INVALID_EVIDENCE'
            counts['invalid_evidence_events'] += 1
        elif combined['conflict_reasons']:
            comparison_status = 'CONFLICT'
            counts['conflicting_events'] += 1
        elif combined['estimated_uncertain']:
            comparison_status = 'AGREEMENT_WITH_UNCERTAINTY'
            counts['agreement_with_uncertainty_events'] += 1
        else:
            comparison_status = 'AGREEMENT'
            counts['agreement_events'] += 1

        for field, counter in (
            ('participation_conflict', 'participation_conflicts'),
            ('estimated_conflict', 'estimated_conflicts'),
            ('position_conflict', 'position_conflicts'),
        ):
            if combined[field]:
                counts[counter] += 1

        evaluations.append({
            'team': event['team'],
            'player': event['player'],
            'game_id': event['game_id'],
            'practice_date': event['practice_date'],
            'existing_observation_count': len(existing),
            'dated_candidate_count': len(candidates),
            'existing_verification_status': event['verification_status'],
            'comparison_status': comparison_status,
            'baseline_assessment': baseline,
            'combined_assessment': combined,
            'new_conflict_reasons': [
                reason
                for reason in combined['conflict_reasons']
                if reason not in baseline['conflict_reasons']
            ],
            'production_eligible': False,
        })

    return {
        'evaluations': evaluations,
        'counts': counts,
    }
def analyze(path, directory):
    groups = defaultdict(list)
    rejected = 0
    dated_candidates = []
    dated_sources_processed = 0
    dated_sources_with_records = 0
    with ZipFile(path) as archive:
        manifest = json.loads(archive.read('manifest.json'))
        schedule = manifest['schedule']
        for entry in manifest['sources']:
            is_article = entry.get('source_type') == 'NEWS_ARTICLE'
            if 'evaluation' not in entry and not (is_article and entry.get('html_file')):
                continue
            raw = archive.read(entry['html_file'])
            if hashlib.sha256(raw).hexdigest() != entry['sha256']:
                raise ValueError('HTML digest mismatch')
            html = raw.decode('utf-8')
            if is_article:
                dated_sources_processed += 1
                candidates = dated_article_candidates(html, entry, schedule, directory)
                if candidates:
                    dated_sources_with_records += 1
                    dated_candidates.extend(candidates)
            if 'evaluation' not in entry:
                continue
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
                r['source_capture_id'] = source_capture_id(entry)
                groups[key].append(r)
    events = []
    for entries in groups.values():
        first = entries[0]
        signatures = {(r['status'],r['estimated']) for r in entries}
        families = {POSITION_GROUPS.get(r['position'],r['position']) for r in entries}
        supported = [r for r in entries if r['article_supported']]
        state = 'CONFLICT' if len(signatures)!=1 or len(families)!=1 else ('ARTICLE_SUPPORTED' if supported else 'UNVERIFIED_PERIOD')
        events.append(dict(player=first['player'], team=first['team'], game_id=first['game_id'], practice_date=first['practice_date'], status=first['status'] if len(signatures)==1 else None, verification_status=state, observations=entries))
    unique_dated = deduplicate_dated_candidates(dated_candidates)
    association_result = associate_dated_candidates(events, unique_dated)
    comparison_result = evaluate_dated_associations(
        events,
        association_result['associations']
    )
    return {'dated_comparisons': comparison_result['evaluations'],
        'dated_comparison_counts': comparison_result['counts'],
        'dated_associations': association_result['associations'],
        'dated_association_counts': association_result['counts'],
        'dated_candidates': unique_dated, 'dated_candidate_counts': {
        'sources_processed': dated_sources_processed,
        'sources_with_records': dated_sources_with_records,
        'raw_candidates': len(dated_candidates),
        'unique_candidates': len(unique_dated),
        'duplicates_removed': len(dated_candidates) - len(unique_dated),
    }, 'events':events,'rejected_or_ineligible':rejected,'article_supported':sum(e['verification_status']=='ARTICLE_SUPPORTED' for e in events),'conflicts':sum(e['verification_status']=='CONFLICT' for e in events),'production_verified':0}
if __name__ == '__main__':
    p=argparse.ArgumentParser()
    p.add_argument('archive')
    p.add_argument('--directory',default='nfl_team_sources.json')
    p.add_argument('--output',default='positive-verification.json')
    args=p.parse_args()
    result=analyze(args.archive,json.loads(Path(args.directory).read_text())['teams'])
    Path(args.output).write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps({k:v for k,v in result.items() if k not in {'events', 'dated_candidates', 'dated_associations', 'dated_comparisons'}},indent=2))
    print('Focus:', [(e['player'],e['status'],e['verification_status']) for e in result['events'] if norm(e['player']) in {'saquon barkley','cam skattebo'}])
