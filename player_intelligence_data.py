"""Offline Player Intelligence data foundation; no network, scraping or publishing."""
from __future__ import annotations
import argparse
import json
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

KINDS = {'medical', 'practice_expected', 'designated_return', 'practice_limited', 'practice_full', 'questionable', 'active', 'cleared', 'out', 'ir'}
CONSEQUENTIAL = {'active', 'cleared', 'out', 'ir'}


def timestamp(value):
    if not isinstance(value, str):
        raise ValueError('timestamp must be text')
    date = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if date.tzinfo is None:
        raise ValueError('timestamp requires timezone')
    return date.astimezone(timezone.utc)


def normalize_name(value):
    value = re.sub(r'[^a-z0-9 ]', '', str(value or '').lower().replace('-', ' ').replace("'", ''))
    return re.sub(r'\s+(jr|sr|ii|iii|iv|v)$', '', ' '.join(value.split()))


def registry_index(directory):
    if not isinstance(directory, dict) or not directory:
        raise ValueError('Sleeper directory must be a nonempty object keyed by player ID')
    index = defaultdict(set)
    for player_id, row in directory.items():
        if not isinstance(row, dict) or not isinstance(player_id, str) or not player_id or player_id.startswith('demo_'):
            continue
        team = str(row.get('team') or '').upper()
        name = row.get('full_name') or ' '.join(str(row.get(k) or '') for k in ('first_name', 'last_name')).strip()
        if team and normalize_name(name):
            index[(team, normalize_name(name))].add(player_id)
    return index


def validate_url(value, allowed_hosts):
    if not isinstance(value, str):
        return False
    u = urlsplit(value)
    return u.scheme == 'https' and u.hostname in allowed_hosts and not u.username and not u.password and u.port in (None, 443)


def build_snapshot(events, directory, season, week, start, end, allowed_hosts):
    if not isinstance(events, list) or not isinstance(season, int) or not isinstance(week, int) or season < 2000 or not 1 <= week <= 18:
        raise ValueError('invalid events or regular season/week')
    start, end = timestamp(start), timestamp(end)
    if start > end or not allowed_hosts:
        raise ValueError('invalid reporting window or source allowlist')
    index = registry_index(directory)
    accepted = defaultdict(list)
    rejected = defaultdict(int)
    for event in events:
        if not isinstance(event, dict):
            rejected['invalid_record'] += 1; continue
        try:
            name = str(event['name']); team = str(event['team']).upper()
            kind = event['kind']; text = event['text']; source = event['sourceUrl']
            published = timestamp(event['publishedAt'])
            if kind not in KINDS or not isinstance(text, str) or not text.strip() or len(text) > 350 or len(re.findall(r'[.!?](?:\s|$)', text)) != 1:
                raise ValueError('invalid fact')
            if not validate_url(source, allowed_hosts):
                raise ValueError('unapproved source')
            if not start <= published <= end:
                rejected['outside_window'] += 1; continue
            ids = index.get((team, normalize_name(name)), set())
            if len(ids) != 1:
                rejected['unmatched_or_ambiguous'] += 1; continue
            player_id = next(iter(ids))
            if event.get('playerId') is not None and event['playerId'] != player_id:
                rejected['identity_mismatch'] += 1; continue
            accepted[player_id].append((published, kind, text.strip(), source, name, team))
        except (KeyError, TypeError, ValueError, OverflowError):
            rejected['invalid_record'] += 1
    players = {}
    for player_id, rows in accepted.items():
        rows = sorted(set(rows), key=lambda x: (x[0], x[1], x[2], x[3]))
        latest_time = rows[-1][0]
        latest = [r for r in rows if r[0] == latest_time]
        # Multiple different facts at the same timestamp are not assumed to agree.
        if len({(r[1], r[2]) for r in latest}) > 1:
            rejected['conflicting_latest'] += 1; continue
        selected = [latest[0]]
        if latest[0][1] not in {'out', 'ir'}:
            context = [r for r in rows if r[0] < latest_time and r[1] == 'medical']
            if context:
                selected.insert(0, context[-1])
        summary = ' '.join(r[2] for r in selected)
        if len(summary) > 600 or len(selected) > 2:
            rejected['summary_invalid'] += 1; continue
        sources = [{'url': r[3], 'publishedAt': r[0].isoformat().replace('+00:00', 'Z')} for r in selected]
        players[player_id] = {
            'name': selected[-1][4], 'team': selected[-1][5], 'summary': summary,
            'latestSourceAt': latest_time.isoformat().replace('+00:00', 'Z'),
            'latestKind': selected[-1][1], 'sources': sources,
        }
    return {'schemaVersion': 1, 'prototypeOnly': True, 'season': season, 'week': week,
            'windowStart': start.isoformat().replace('+00:00', 'Z'),
            'asOf': end.isoformat().replace('+00:00', 'Z'),
            'players': dict(sorted(players.items())), 'diagnostics': {'rejected': dict(sorted(rejected.items()))}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--events', type=Path, required=True)
    parser.add_argument('--sleeper-directory', type=Path, required=True)
    parser.add_argument('--season', type=int, required=True)
    parser.add_argument('--week', type=int, required=True)
    parser.add_argument('--start', required=True)
    parser.add_argument('--end', required=True)
    parser.add_argument('--allow-host', action='append', required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    snapshot = build_snapshot(json.loads(args.events.read_text()), json.loads(args.sleeper_directory.read_text()),
                              args.season, args.week, args.start, args.end, set(args.allow_host))
    args.output.write_text(json.dumps(snapshot, indent=2, ensure_ascii=False) + '\n')
    print(f"Prototype snapshot: {len(snapshot['players'])} matched players; not published")


if __name__ == '__main__':
    main()
