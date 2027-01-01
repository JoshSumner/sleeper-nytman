#!/usr/bin/env python3
"""Conservative offline validation of captured injury report evidence."""
import argparse
import hashlib
import json
import re
from collections import defaultdict
from datetime import datetime, date
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo
from zipfile import ZipFile
from bs4 import BeautifulSoup

ET = ZoneInfo('America/New_York')
POSITION_GROUPS = {'OLB':'LB','ILB':'LB','MLB':'LB','SAF':'S','FS':'S','SS':'S',
                   'DT':'DL','DE':'DL','NT':'DL','OT':'T','LT':'T','RT':'T',
                   'HB':'RB'}


def positions_agree(labels, groups=POSITION_GROUPS):
    """Whether all labels share a position (owner rule PRACTICE-REPORTS.3).

    HB is RB, and a combined label such as WR/CB fits each of its parts.
    RB and WR, or WR and CB from two sources, still disagree.
    """
    families = []
    for label in labels:
        label = str(label or '').strip().upper()
        parts = [label] if label in groups else [p.strip() for p in label.split('/') if p.strip()] or [label]
        families.append({groups.get(p, p) for p in parts})
    return bool(families) and bool(set.intersection(*families))


def local_date(value):
    dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if dt.tzinfo is None:
        raise ValueError('Timestamp must include timezone')
    return dt.astimezone(ET).date()


def inspect_source(html):
    soup = BeautifulSoup(html, 'html.parser')
    selected = set()
    for option in soup.select('option[selected]'):
        match = re.search(r'/week/(PRE|REG|POST)-(\d+)/?$', option.get('value',''))
        if match:
            selected.add((match[1], int(match[2])))
    sections = [node.get_text(' ', strip=True) for node in
                soup.select('.nfl-o-injury-report__title')]
    return {'selected_periods': sorted(selected), 'table_sections': sections,
            'title': soup.title.get_text(' ', strip=True) if soup.title else ''}


def classify(record, entry, schedule, evidence):
    evaluation = entry['evaluation']
    team = schedule['teams'].get(record['team'])
    result = dict(record, game_id=entry['game_id'], season=schedule['season'],
                  week=schedule['week'], season_type=schedule['season_type'],
                  practice_date=None, verification_status='UNVERIFIED_PERIOD')
    def outcome(status):
        result['verification_status'] = status
        return result
    if not team or team['game_id'] != entry['game_id'] or record['team'] not in entry['teams']:
        return outcome('REJECTED_MATCHUP')
    if evaluation.get('period_conflicts') or record.get('verification_status') == 'REJECTED_PERIOD':
        return outcome('REJECTED_PERIOD')
    periods = {tuple(p) for p in evidence['selected_periods']}
    if periods and periods != {(schedule['season_type'], schedule['week'])}:
        return outcome('REJECTED_PERIOD')
    reports = team.get('reports', [])
    dates = [date.fromisoformat(r['date']) for r in reports if r['day'] == record['day']]
    if len(dates) != 1:
        return outcome('UNVERIFIED_DATE')
    day = dates[0]
    result['practice_date'] = day.isoformat()
    captured = local_date(entry['captured_at'])
    published = evaluation.get('metadata', {}).get('published_at')
    if entry['source_type'] == 'NEWS_ARTICLE' and published:
        publication = local_date(published)
        first = min(date.fromisoformat(r['date']) for r in reports)
        if publication < first or publication > date.fromisoformat(team['game_date']):
            return outcome('REJECTED_PUBLICATION_WINDOW')
        if day > captured:
            return outcome('REJECTED_FUTURE_DATE')
        if day > publication:
            return outcome('UNVERIFIED_DATE')
    if day > captured:
        return outcome('REJECTED_FUTURE_DATE')
    # A selected week, publication window and matching team alone do not
    # establish a report-bound season or an explicit practice date.
    return outcome('UNVERIFIED_PERIOD')


def consolidate(records):
    groups = defaultdict(list)
    for r in records:
        if r['verification_status'] != 'UNVERIFIED_PERIOD' or not r['practice_date']:
            continue
        key = (r['season'], r['season_type'], r['week'], r['game_id'], r['team'],
               r['player'].strip().casefold(), r['practice_date'])
        groups[key].append(r)
    output = []
    for entries in groups.values():
        signatures = {(r['status'], r['estimated']) for r in entries}
        positions = sorted({r['position'] for r in entries})
        # Do not merge incompatible positions into an assumed player identity.
        conflict = len(signatures) != 1 or not positions_agree(positions)
        output.append({'player': entries[0]['player'], 'team': entries[0]['team'],
                       'game_id': entries[0]['game_id'], 'practice_date': entries[0]['practice_date'],
                       'positions': positions, 'verification_status': 'CONFLICT' if conflict else 'UNVERIFIED_PERIOD',
                       'observations': entries})
    return output


def analyze_archive(path):
    records = []
    with ZipFile(path) as archive:
        manifest = json.loads(archive.read('manifest.json'))
        schedule = manifest['schedule']
        for entry in manifest['sources']:
            if 'evaluation' not in entry:
                continue
            raw = archive.read(entry['html_file'])
            if hashlib.sha256(raw).hexdigest() != entry['sha256']:
                raise ValueError('HTML digest mismatch')
            evidence = inspect_source(raw.decode('utf-8'))
            for record in entry['evaluation']['records']:
                records.append(classify(record, entry, schedule, evidence))
    groups = consolidate(records)
    counts = defaultdict(int)
    for record in records:
        counts[record['verification_status']] += 1
    return {'observation_counts': dict(counts), 'candidate_events': len(groups),
            'conflicts': sum(g['verification_status']=='CONFLICT' for g in groups),
            'verified_records': 0, 'records': records, 'groups': groups}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('archive')
    parser.add_argument('--output', default='report-evidence-validation.json')
    args = parser.parse_args()
    result = analyze_archive(args.archive)
    with open(args.output, 'w', encoding='utf-8') as file:
        json.dump(result, file, indent=2)
    print(json.dumps({k:v for k,v in result.items() if k not in ('records','groups')}, indent=2))
