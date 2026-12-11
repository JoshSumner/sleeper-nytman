"""Manual, review-only single-feed RSS pilot. No article scraping or publication.

The source's RSS-specific noncommercial terms and broader website terms may conflict.
This diagnostic is NOT evidence of permission to publish derived summaries.
"""
from __future__ import annotations
import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlsplit

from player_intelligence_data import build_snapshot
from player_intelligence_rss_pilot import extract
from player_intelligence_sleeper_audit import download_directory

FEED_URL = 'https://www.denverbroncos.com/rss/news'
HOST = 'www.denverbroncos.com'
MAX_FEED_BYTES = 2_000_000


def fetch_feed(opener=urlopen):
    """Exactly one bounded HTTPS request; reject redirects and unexpected responses."""
    request = Request(FEED_URL, headers={
        'User-Agent': 'SleeperCommandCenter-ManualRSSResearch/1.0',
        'Accept': 'application/rss+xml, application/xml;q=0.9',
    })
    with opener(request, timeout=30) as response:
        if response.geturl() != FEED_URL:
            raise ValueError('RSS redirect is not approved')
        status = getattr(response, 'status', 200)
        if status != 200:
            raise ValueError('RSS response was not HTTP 200')
        content_type = response.headers.get('Content-Type', '').split(';')[0].strip().lower()
        if content_type not in {'application/rss+xml', 'application/xml', 'text/xml'}:
            raise ValueError('unexpected RSS content type')
        data = response.read(MAX_FEED_BYTES + 1)
    if not data or len(data) > MAX_FEED_BYTES:
        raise ValueError('empty or oversized RSS response')
    return data


def combine_ir_return_with_practice(snapshot, events):
    """Retain a confirmed earlier return designation with a later full practice.

    This narrow rule never changes source facts or invents an activation. The
    standard snapshot builder still controls identity and validity checks.
    """
    from collections import defaultdict
    from player_intelligence_data import timestamp
    grouped = defaultdict(list)
    for event in events:
        if event['kind'] in {'designated_return', 'practice_full'}:
            grouped[event['playerId']].append(event)
    for player_id, player in snapshot['players'].items():
        if player.get('latestKind') != 'practice_full':
            continue
        facts = sorted(grouped.get(player_id, []), key=lambda x: timestamp(x['publishedAt']))
        latest = next((e for e in reversed(facts) if e['kind'] == 'practice_full'), None)
        earlier = next((e for e in reversed(facts) if e['kind'] == 'designated_return' and
                        timestamp(e['publishedAt']) < timestamp(latest['publishedAt'])), None) if latest else None
        if not earlier or not latest:
            continue
        # Only enrich a record whose latest source and identity passed validation.
        if player['latestSourceAt'] != timestamp(latest['publishedAt']).isoformat().replace('+00:00', 'Z'):
            continue
        player['summary'] = earlier['text'] + ' ' + latest['text']
        player['sources'] = [
            {'url': e['sourceUrl'], 'publishedAt': timestamp(e['publishedAt']).isoformat().replace('+00:00', 'Z')}
            for e in (earlier, latest)
        ]
    return snapshot


def run_probe(feed, directory, season, week, as_of):
    if not isinstance(season, int) or not 2020 <= season <= 2100 or not isinstance(week, int) or not 1 <= week <= 18:
        raise ValueError('season and week must be supplied explicitly')
    if not isinstance(as_of, datetime) or as_of.tzinfo is None:
        raise ValueError('as_of must be timezone-aware')
    end = as_of.astimezone(timezone.utc)
    # Limit research to the current UTC Monday onward (also bounded to 7 days).
    # This is a calendar-week heuristic, NOT NFL schedule verification.
    start = max(end - timedelta(days=7), (end - timedelta(days=end.weekday())).replace(hour=0, minute=0, second=0, microsecond=0))
    events, feed_diagnostics = extract(feed, 'DEN', HOST, directory, start.isoformat(), end.isoformat(), review_details=True, reporting_week=week)
    snapshot = combine_ir_return_with_practice(build_snapshot(events, directory, season, week, start.isoformat(), end.isoformat(), {HOST}), events)
    snapshot.update({
        'reviewOnly': True, 'publicationAllowed': False, 'collectionEnabled': True,
        'sourceClaimsVerifiedByPipeline': False, 'reportingPeriodVerified': False,
        'sourcePermissionForPublicReuseVerified': False,
        'inputProvenance': 'live_official_denver_rss_headlines_only',
        'sourceReports': [{'team': 'DEN', 'host': HOST, 'feedUrl': FEED_URL,
                           'diagnostics': feed_diagnostics}],
        'limitations': [
            'One manually triggered RSS feed retrieval; no article HTML retrieval.',
            'Season/week are operator-supplied and not verified against the NFL calendar.',
            'Only exact headline patterns are considered; facts are not independently corroborated.',
            'The window starts no earlier than UTC Monday; this is not verified against the NFL schedule.',
            'Public redistribution and transformed-content rights remain unverified.',
        ],
    })
    return snapshot


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--season', type=int, required=True)
    parser.add_argument('--week', type=int, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    # Do not retain source XML or Sleeper directory in artifacts.
    snapshot = run_probe(fetch_feed(), download_directory(), args.season, args.week, datetime.now(timezone.utc))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(snapshot, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print('Manual live RSS research: %s items; %s candidates; review only, no publication' % (
        snapshot['sourceReports'][0]['diagnostics']['items'], len(snapshot['players'])))

if __name__ == '__main__':
    main()
