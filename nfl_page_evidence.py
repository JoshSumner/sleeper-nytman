"""Diagnostic table corroboration; never grants production eligibility."""
import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile
from bs4 import BeautifulSoup
from nfl_positive_verification import analyze, norm
from nfl_report_evidence_validation import inspect_source

FAMILIES = {p: group for group, labels in {
    'OL': 'OL OT T LT RT G OG LG RG C C/G',
    'DL': 'DL DT DE NT', 'LB': 'LB OLB ILB MLB',
    'DB': 'DB CB S SAF FS SS',
}.items() for p in labels.split()}


def position_compatible(positions):
    return len({FAMILIES.get(p.upper(), p.upper()) for p in positions}) == 1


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


def annotate(path, directory):
    result = analyze(path, directory)
    evidence = defaultdict(set)
    with ZipFile(path) as archive:
        manifest = json.loads(archive.read('manifest.json'))
        for entry in manifest['sources']:
            if 'evaluation' not in entry:
                continue
            raw = archive.read(entry['html_file'])
            if hashlib.sha256(raw).hexdigest() != entry['sha256']:
                raise ValueError('HTML digest mismatch')
            evidence[(entry['game_id'], entry['final_url'])].update(table_rows(raw.decode('utf-8'), entry, manifest['schedule'], directory))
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
    return result


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('archive')
    p.add_argument('--directory', default='nfl_team_sources.json')
    p.add_argument('--output', default='page-evidence.json')
    args = p.parse_args()
    result = annotate(args.archive, json.loads(Path(args.directory).read_text())['teams'])
    Path(args.output).write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps({k:v for k,v in result.items() if k not in {'events', 'dated_candidates'}}, indent=2))(json.dumps({k:v for k,v in result.items() if k != 'events'}, indent=2))
