"""Diagnostic table corroboration; never grants production eligibility."""
import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile
from bs4 import BeautifulSoup
from nfl_positive_verification import (
    analyze,
    norm,
    source_capture_id,
    assess_reporting_period,
    evaluate_article_source_gates,
    evaluate_article_reporting_week,
    evaluate_article_matchup,
    dated_article_metadata,
)
from nfl_report_evidence_validation import inspect_source, positions_agree

FAMILIES = {p: group for group, labels in {
    'OL': 'OL OT T LT RT G OG LG RG C C/G',
    'DL': 'DL DT DE NT', 'LB': 'LB OLB ILB MLB',
    'DB': 'DB CB S SAF FS SS', 'RB': 'RB HB',
}.items() for p in labels.split()}


def position_compatible(positions):
    return positions_agree(positions, FAMILIES)


def table_rows(html, entry, schedule, directory):
    if entry['source_type'] not in ('EXPLICIT_WEEK_PAGE', 'GENERAL_INJURY_PAGE'):
        return set()
    teams = entry['teams']
    if len(set(teams)) != 2 or any(t not in directory for t in teams):
        return set()
    url = urlsplit(entry['final_url'])
    hosts = {urlsplit(directory[t]['domain']).hostname for t in teams}
    if url.scheme != 'https' or url.hostname not in hosts or url.username or url.password or url.port is not None:
        return set()
    if url.path.rstrip('/') not in ('/team/injury-report', f"/team/injury-report/week/{schedule['season_type']}-{schedule['week']}"):
        return set()
    if any(schedule['teams'].get(t, {}).get('game_id') != entry['game_id'] for t in teams):
        return set()
    if inspect_source(html)['selected_periods'] != [(schedule['season_type'], schedule['week'])]:
        return set()
    names = {norm(directory[t]['name']): t for t in teams}
    soup = BeautifulSoup(html, 'html.parser')
    rows = set()
    for section in soup.select('.nfl-o-injury-report__container'):
        title = section.select_one('.nfl-o-injury-report__title')
        team = names.get(norm(title.get_text(' ', strip=True))) if title else None
        if not team:
            continue
        for table in section.select('table'):
            headers = [norm(h.get_text(' ', strip=True)) for h in table.select('thead th')]
            if any(headers.count(h) != 1 for h in ('player', 'position', 'injury')):
                continue
            for row in table.select('tbody tr'):
                cells = [c.get_text(' ', strip=True) for c in row.find_all('td', recursive=False)]
                if len(cells) != len(headers):
                    continue
                for report in schedule['teams'][team]['reports']:
                    day = report['day']
                    cols = [i for i, h in enumerate(headers) if h in (day, day[:3])]
                    if len(cols) != 1 or cells[cols[0]] not in ('LP', 'FP', 'DNP'):
                        continue
                    rows.add((team, norm(cells[headers.index('player')]), cells[headers.index('position')].upper(), day, cells[cols[0]]))
    return rows


def extract_source_metadata(html, entry):
    """Retain descriptive source evidence without granting verification."""
    evaluation = entry.get('evaluation') or {}
    metadata = evaluation.get('metadata') or {}
    freshness = evaluation.get('freshness') or {}
    selected = evaluation.get('selected_week') or {}

    headline = None

    if entry.get('source_type') == 'NEWS_ARTICLE':
        soup = BeautifulSoup(html, 'html.parser')
        title = soup.select_one('h1.nfl-c-article__title')

        if title:
            headline = title.get_text(' ', strip=True) or None

    return {
        'url': entry['final_url'],
        'game_id': entry['game_id'],
        'source_type': entry['source_type'],
        'html_sha256': entry.get('sha256'),
        'headline': headline,
        'published_at': metadata.get('published_at'),
        'modified_at': metadata.get('modified_at'),
        'captured_at': entry.get('captured_at'),
        'reported_season': metadata.get('season'),
        'reported_week': metadata.get('week'),
        'reported_season_type': metadata.get('season_type'),
        'selected_week': selected.get('week'),
        'selected_season_type': selected.get('season_type'),
        'selected_week_source': selected.get('source'),
        'freshness_status': freshness.get('status'),
        'freshness_evidence': freshness.get('evidence') or [],
        'period_conflicts': evaluation.get('period_conflicts') or []
    }


def assess_article_source_period(html, entry, schedule, directory):
    """Assess available article evidence without approving production use."""
    if entry.get('source_type') != 'NEWS_ARTICLE':
        return None

    context = {
        field: schedule.get(field)
        for field in ('season', 'week', 'season_type')
    }

    gates = evaluate_article_source_gates(
        html, entry, directory
    )

    soup = BeautifulSoup(html, 'html.parser')
    articles = soup.select('article.nfl-c-article')

    metadata = {}

    if len(articles) == 1:
        metadata = dated_article_metadata(
            html, soup, articles[0], entry['final_url']
        )
    elif len(articles) > 1:
        metadata['article_metadata_status'] = 'AMBIGUOUS'

    week_assessment = evaluate_article_reporting_week(
        metadata, context
    )

    matchup_assessment = evaluate_article_matchup(
        metadata, entry, schedule, directory
    )

    gates['REPORTING_WEEK'] = week_assessment['outcome']
    gates['MATCHUP'] = matchup_assessment['outcome']

    assessment = assess_reporting_period(context, gates)

    return {
        'status': assessment['status'],
        'policy_version': assessment['policy_version'],
        'gate_results': assessment['gate_results'],
        'reason_codes': assessment['reason_codes'],
        'reporting_week_reasons':
            week_assessment['reason_codes'],
        'matchup_reasons':
            matchup_assessment['reason_codes']
    }


def assess_table_source_period(html, entry, schedule, directory):
    """Assess injury report source evidence without approving production use."""
    if entry.get('source_type') not in (
        'EXPLICIT_WEEK_PAGE',
        'GENERAL_INJURY_PAGE'
    ):
        return None

    context = {
        field: schedule.get(field)
        for field in ('season', 'week', 'season_type')
    }

    gates = {
        'SOURCE_PROVENANCE': 'MISSING',
        'CAPTURE_INTEGRITY': 'MISSING',
        'REPORTING_WEEK': 'MISSING',
        'MATCHUP': 'MISSING',
    }

    digest = entry.get('sha256')

    if digest is not None:
        if (
            not isinstance(digest, str)
            or len(digest) != 64
            or any(c not in '0123456789abcdefABCDEF' for c in digest)
        ):
            gates['CAPTURE_INTEGRITY'] = 'REVIEW'
        elif isinstance(html, str):
            actual = hashlib.sha256(
                html.encode('utf-8')
            ).hexdigest()

            gates['CAPTURE_INTEGRITY'] = (
                'PASS' if actual == digest.lower()
                else 'CONFLICT'
            )

    teams = entry.get('teams')
    game_id = entry.get('game_id')
    source_url = entry.get('final_url')

    valid_teams = (
        isinstance(teams, list)
        and len(teams) == 2
        and all(isinstance(team, str) for team in teams)
        and len(set(teams)) == 2
        and all(team in directory for team in teams)
    )

    expected_path = (
        f"/team/injury-report/week/"
        f"{context['season_type']}-{context['week']}"
    )

    source_path = None
    approved_host = False

    if not valid_teams:
        gates['SOURCE_PROVENANCE'] = 'REVIEW'
        gates['MATCHUP'] = 'REVIEW'

    elif source_url:
        try:
            parsed = urlsplit(source_url)

            hosts = {
                urlsplit(directory[team]['domain']).hostname
                for team in teams
            }

            source_path = parsed.path.rstrip('/')

            approved_host = (
                None not in hosts
                and parsed.scheme == 'https'
                and parsed.hostname in hosts
                and parsed.username is None
                and parsed.password is None
                and parsed.port is None
            )

            if not approved_host:
                gates['SOURCE_PROVENANCE'] = 'CONFLICT'

            elif source_path in (
                '/team/injury-report',
                expected_path
            ):
                gates['SOURCE_PROVENANCE'] = 'PASS'

            else:
                gates['SOURCE_PROVENANCE'] = 'CONFLICT'

        except (KeyError, ValueError, TypeError, AttributeError):
            gates['SOURCE_PROVENANCE'] = 'REVIEW'

    if isinstance(html, str) and html.strip():
        selected = inspect_source(html)['selected_periods']

        if len(selected) > 1:
            gates['REPORTING_WEEK'] = 'REVIEW'

        elif selected:
            gates['REPORTING_WEEK'] = (
                'PASS'
                if selected == [
                    (context['season_type'], context['week'])
                ]
                else 'CONFLICT'
            )

    if (
        source_path
        and source_path.startswith('/team/injury-report/week/')
        and source_path != expected_path
    ):
        gates['REPORTING_WEEK'] = 'CONFLICT'

    calendars = schedule.get('teams')

    if valid_teams and game_id and isinstance(calendars, dict):
        if any(
            not isinstance(calendars.get(team), dict)
            or calendars[team].get('game_id') != game_id
            for team in teams
        ):
            gates['MATCHUP'] = 'CONFLICT'

        elif approved_host and isinstance(html, str):
            soup = BeautifulSoup(html, 'html.parser')

            expected_names = {
                norm(directory[team]['name'])
                for team in teams
            }

            reported_names = {
                norm(title.get_text(' ', strip=True))
                for title in soup.select(
                    '.nfl-o-injury-report__title'
                )
                if title.get_text(' ', strip=True)
            }

            if reported_names - expected_names:
                gates['MATCHUP'] = 'CONFLICT'

            elif reported_names == expected_names:
                gates['MATCHUP'] = 'PASS'

    assessment = assess_reporting_period(context, gates)

    return {
        'status': assessment['status'],
        'policy_version': assessment['policy_version'],
        'gate_results': assessment['gate_results'],
        'reason_codes': assessment['reason_codes']
    }


def annotate(path, directory):
    result = analyze(path, directory)
    evidence = defaultdict(set)
    source_metadata = {}
    with ZipFile(path) as archive:
        manifest = json.loads(archive.read('manifest.json'))
        for entry in manifest['sources']:
            if 'evaluation' not in entry:
                continue
            raw = archive.read(entry['html_file'])
            if hashlib.sha256(raw).hexdigest() != entry['sha256']:
                raise ValueError('HTML digest mismatch')
            html = raw.decode('utf-8')
            evidence[(entry['game_id'], entry['final_url'])].update(
                table_rows(html, entry, manifest['schedule'], directory)
            )

            source_key = source_capture_id(entry)

            source_metadata[source_key] = extract_source_metadata(
                html, entry
            )
            source_metadata[source_key]['source_capture_id'] = source_key

            assessment = assess_article_source_period(
                html, entry, manifest['schedule'], directory
            )

            if assessment is None:
                assessment = assess_table_source_period(
                    html, entry, manifest['schedule'], directory
                )

            if assessment is not None:
                source_metadata[source_key]['period_assessment'] = assessment
    for event in result['events']:
        observations = event['observations']
        positions = sorted({r['position'] for r in observations})
        signatures = {(r['status'], r['estimated']) for r in observations}
        event['position_labels'] = positions
        event['position_family_compatible'] = position_compatible(positions)
        event['participation_agrees'] = len(signatures) == 1
        event['table_content_supported'] = any(
            (r['team'], norm(r['player']), r['position'].upper(), r['day'], r['status'])
            in evidence[(r['game_id'], r['source_url'])] for r in observations)
        event['diagnostic_class'] = (
            'PARTICIPATION_CONFLICT' if len(signatures) != 1 else
            'POSITION_CONFLICT' if not event['position_family_compatible'] else
            'COMPATIBLE_POSITION_REVIEW' if event['verification_status'] == 'CONFLICT' else
            event['verification_status'])
    result['diagnostic_counts'] = dict(Counter(e['diagnostic_class'] for e in result['events']))
    result['table_content_supported'] = sum(e['table_content_supported'] for e in result['events'])
    result['source_metadata'] = [
        source_metadata[key]
        for key in sorted(source_metadata)
    ]
    return result


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('archive')
    p.add_argument('--directory', default='nfl_team_sources.json')
    p.add_argument('--output', default='page-evidence.json')
    args = p.parse_args()
    result = annotate(args.archive, json.loads(Path(args.directory).read_text())['teams'])
    Path(args.output).write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps({
        k: v for k, v in result.items()
        if k not in {
            'events',
            'dated_candidates',
            'dated_associations',
            'dated_comparisons',
            'source_metadata'
        }
    }, indent=2))
    print('Source metadata records:', len(result['source_metadata']))
