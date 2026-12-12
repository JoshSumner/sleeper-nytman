"""Read-only Bluesky four-account injury evidence pilot; never publish as verified news."""
from __future__ import annotations
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import json
import re
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo
from player_intelligence_sleeper_audit import download_directory
from player_intelligence_data import registry_index, normalize_name

API = 'https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed'
ACCOUNTS = ('rotoworld-fb.bsky.social', 'profootballtalk.bsky.social',
            'news.optimusfantasy.com', 'fantasynowplus.com')
MAX_PAGES = 8
MAX_BYTES = 1_500_000
MAX_POSTS = 800
# Deliberately narrow: explicit injury availability claims only, not prognosis inference.
CLAIMS = (
    ('ruled_out', re.compile(r'\b(?:ruled out|will not play|won.t play|inactive for|out for (?:the )?(?:game|week))\b', re.I)),
    ('cleared_to_play', re.compile(r'\b(?:cleared to play|will play|active for (?:the )?game)\b', re.I)),
    ('questionable', re.compile(r'\b(?:listed as questionable|is questionable)\b', re.I)),
    ('doubtful', re.compile(r'\b(?:listed as doubtful|is doubtful)\b', re.I)),
    ('limited_practice', re.compile(r'\b(?:limited (?:in|at) practice|limited participant)\b', re.I)),
    ('did_not_practice', re.compile(r'\b(?:did not practice|missed practice|dnp)\b', re.I)),
)
INJURY_HINT = re.compile(r'\b(injur\w*|ankle|knee|hamstring|shoulder|concussion|practice|questionable|doubtful|ruled out|will not play|cleared to play|inactive|mri|surgery|ir)\b', re.I)


def parse_time(value):
    if not isinstance(value, str):
        raise ValueError('missing timestamp')
    result = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if result.tzinfo is None:
        raise ValueError('naive timestamp')
    return result.astimezone(timezone.utc)


def window_start(now):
    local = now.astimezone(ZoneInfo('America/Chicago'))
    monday = (local - timedelta(days=local.weekday())).replace(hour=5, minute=0, second=0, microsecond=0)
    if local < monday:
        monday -= timedelta(days=7)
    return monday.astimezone(timezone.utc)


def api_page(handle, cursor=None, opener=urlopen):
    if handle not in ACCOUNTS:
        raise ValueError('unapproved account')
    query = {'actor': handle, 'limit': '100', 'filter': 'posts_no_replies'}
    if cursor:
        query['cursor'] = cursor
    url = API + '?' + urlencode(query)
    request = Request(url, headers={'Accept': 'application/json', 'User-Agent': 'SleeperCommandCenter-BlueskyResearch/1.0'})
    with opener(request, timeout=25) as response:
        if response.geturl() != url:
            raise ValueError('redirect not allowed')
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError('response too large')
    data = json.loads(raw)
    if not isinstance(data, dict) or not isinstance(data.get('feed'), list):
        raise ValueError('invalid feed')
    return data


def collect_account(handle, now, opener=urlopen):
    cutoff = window_start(now)
    collected, cursors, next_cursor = [], set(), None
    reason = 'page_limit'
    for _ in range(MAX_PAGES):
        cursor = next_cursor
        data = api_page(handle, cursor, opener)
        entries = data['feed']
        oldest = None
        for item in entries:
            post = item.get('post', {})
            record = post.get('record', {})
            try:
                stamp = parse_time(record.get('createdAt'))
            except (ValueError, TypeError):
                continue
            oldest = min(oldest, stamp) if oldest else stamp
            if cutoff <= stamp <= now and item.get('reason') is None and not record.get('reply'):
                collected.append(item)
            if len(collected) >= MAX_POSTS:
                return collected[:MAX_POSTS], 'post_limit'
        if oldest and oldest < cutoff:
            return collected, 'window_reached'
        next_cursor = data.get('cursor')
        if not entries or not next_cursor:
            return collected, 'feed_exhausted'
        if next_cursor in cursors:
            return collected, 'cursor_loop'
        cursors.add(next_cursor)
    return collected, reason


def _players(directory):
    """Only unique active full-name matches; avoid surname-only guessing."""
    idx = registry_index(directory)
    names = defaultdict(set)
    for (team, normalized), ids in idx.items():
        if team and len(ids) == 1 and len(normalized.split()) >= 2:
            names[normalized].add((team, next(iter(ids))))
    return [(name, next(iter(ids))) for name, ids in names.items() if len(ids) == 1]


def identify(text, players):
    normalized = normalize_name(text)
    found = []
    for name, identity in players:
        if re.search(r'(?<!\w)' + re.escape(name) + r'(?!\w)', normalized):
            found.append(identity)
    return list(set(found))


def process(feeds, directory, now):
    cutoff = window_start(now)
    players = _players(directory)
    posts, reasons, facts = [], Counter(), defaultdict(list)
    seen = set()
    for handle in ACCOUNTS:
        for item in feeds.get(handle, []):
            post = item.get('post', {})
            record = post.get('record', {})
            uri = post.get('uri', '')
            if uri in seen:
                reasons['duplicate_post'] += 1
                continue
            seen.add(uri)
            author = post.get('author', {})
            if author.get('handle') != handle or item.get('reason') or record.get('reply'):
                reasons['not_original_post'] += 1
                continue
            try:
                stamp = parse_time(record.get('createdAt'))
            except (TypeError, ValueError):
                reasons['invalid_timestamp'] += 1
                continue
            if not cutoff <= stamp <= now:
                reasons['outside_window'] += 1
                continue
            text = record.get('text', '')
            if not isinstance(text, str) or not INJURY_HINT.search(text):
                reasons['not_injury_related'] += 1
                continue
            ids = identify(text, players)
            matches = [(kind, pattern.search(text)) for kind, pattern in CLAIMS if pattern.search(text)]
            if len(ids) != 1:
                reasons['ambiguous_or_unmatched_player'] += 1
                continue
            if len(matches) != 1:
                reasons['no_unique_supported_claim'] += 1
                continue
            did = author.get('did', '')
            if not re.fullmatch(r'did:[a-z0-9]+:[A-Za-z0-9._:%-]+', did):
                reasons['invalid_author_did'] += 1
                continue
            rkey = uri.rsplit('/', 1)[-1]
            if not re.fullmatch(r'[A-Za-z0-9]+', rkey):
                reasons['invalid_post_uri'] += 1
                continue
            player_team, player_id = ids[0]
            kind = matches[0][0]
            source_url = f'https://bsky.app/profile/{did}/post/{rkey}'
            # No original post body in artifact, and no unsupported probability score.
            fact = {'playerId': str(player_id), 'team': player_team, 'kind': kind,
                    'sourceAccount': handle, 'sourceUrl': source_url, 'publishedAt': stamp.isoformat(),
                    'underlyingOrigin': 'unknown', 'independentConfirmationVerified': False}
            facts[(str(player_id), kind)].append(fact)
            posts.append(fact)
    groups = []
    for (player_id, kind), evidence in sorted(facts.items()):
        groups.append({'playerId': player_id, 'kind': kind, 'reportingAccounts': len(set(e['sourceAccount'] for e in evidence)),
                       'independentConfirmations': 0, 'independence': 'unverified', 'evidence': evidence})
    conflicts = []
    by_player = defaultdict(set)
    for group in groups:
        by_player[group['playerId']].add(group['kind'])
    for pid, kinds in by_player.items():
        if 'ruled_out' in kinds and 'cleared_to_play' in kinds:
            conflicts.append({'playerId': pid, 'kinds': ['ruled_out', 'cleared_to_play'], 'resolution': 'withheld_pending_review'})
    return {'schemaVersion': 1, 'prototypeOnly': True, 'reviewOnly': True, 'publicationAllowed': False,
            'sourceClaimsVerifiedByPipeline': False, 'sourcePermissionForPublicReuseVerified': False,
            'reportingPeriodVerified': False, 'windowStart': cutoff.isoformat(), 'windowEnd': now.isoformat(),
            'accounts': list(ACCOUNTS), 'factGroups': groups, 'conflicts': conflicts,
            'diagnostics': {'recognizedPostCount': len(posts), 'withheldReasons': dict(reasons)},
            'notice': 'Account counts are not independent confirmations. Do not publish or use as medical advice.'}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--output', type=Path, required=True)
    args = p.parse_args()
    now = datetime.now(timezone.utc)
    feeds, status = {}, {}
    for account in ACCOUNTS:
        try:
            feeds[account], status[account] = collect_account(account, now)
        except Exception as exc:
            feeds[account] = []
            status[account] = 'retrieval_failed_' + type(exc).__name__
    # A partial retrieval must not masquerade as complete coverage.
    directory = download_directory()
    result = process(feeds, directory, now)
    result['retrievalStatus'] = status
    result['coverageComplete'] = all(v in ('window_reached', 'feed_exhausted') for v in status.values())
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')
    print('Bluesky review-only pilot:', result['diagnostics'], status)


if __name__ == '__main__':
    main()
