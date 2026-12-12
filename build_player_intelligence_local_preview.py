"""Convert a downloaded review-only Bluesky artifact to a local-only UI fixture.

No network requests, no public publication. The operator explicitly supplies the
NFL season/week; the Bluesky research artifact itself does not verify either.
"""
import argparse
import json
from pathlib import Path
from datetime import datetime


def convert(data, season, week, publish=False):
    if not (data.get('prototypeOnly') is True and data.get('reviewOnly') is True
            and data.get('publicationAllowed') is False):
        raise ValueError('Input is not a review-only artifact')
    if not isinstance(data.get('playerOutlooks'), list):
        raise ValueError('Missing player outlooks')
    players = {}
    for record in data['playerOutlooks']:
        pid = str(record.get('playerId', ''))
        summary = record.get('summary')
        if not pid.isdigit() or not isinstance(summary, str) or not summary.strip() or len(summary) > 450:
            continue
        sources = []
        for item in record.get('summarySupportingSources', []):
            url = item.get('url', '')
            if not isinstance(url, str) or not url.startswith('https://bsky.app/profile/') or '/post/' not in url:
                continue
            try:
                datetime.fromisoformat(item['publishedAt'].replace('Z', '+00:00'))
            except (ValueError, KeyError, AttributeError):
                continue
            sources.append({'url':url, 'account':item.get('account', 'Bluesky'), 'publishedAt':item['publishedAt']})
        if len(sources) > 30:
            continue
        if pid in players:
            raise ValueError('Duplicate player ID: ' + pid)
        players[pid] = {'summary':summary, 'sources':sources}
    return {'schemaVersion':1, 'prototypeOnly':not publish, 'reviewOnly':not publish,
            'publicationAllowed':bool(publish), 'season':season, 'week':week, 'players':players}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', required=True)
    parser.add_argument('--publish', action='store_true', help='Explicit public snapshot authorization')
    parser.add_argument('--output', default='player_intelligence_preview_fixture.json')
    parser.add_argument('--season', type=int, required=True)
    parser.add_argument('--week', type=int, required=True)
    args = parser.parse_args()
    if not 2020 <= args.season <= 2100 or not 1 <= args.week <= 18:
        parser.error('Invalid season or week')
    result = convert(json.loads(Path(args.input).read_text()), args.season, args.week, publish=args.publish)
    Path(args.output).write_text(json.dumps(result, indent=2) + '\n')
    print('Generated', 'public snapshot' if args.publish else 'local-only fixture', 'with', len(result['players']), 'players')


if __name__ == '__main__':
    main()
