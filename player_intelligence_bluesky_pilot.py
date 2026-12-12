"""Read-only seven-account injury evidence pilot; never publish as verified news."""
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
            'news.optimusfantasy.com', 'fantasynowplus.com',
            'nflnewsposter.bsky.social', 'adamscheftermirror.bsky.social',
            'lateroundqb.bsky.social')
# A mirror is not an independently verified original reporting source.
MIRROR_ACCOUNTS = frozenset({'adamscheftermirror.bsky.social'})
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


def _player_catalog(directory):
    """Unique normalized full names, plus unambiguous display names for review only."""
    indexed = registry_index(directory)
    names = defaultdict(set)
    for (team, normalized), ids in indexed.items():
        if team and len(ids) == 1 and len(normalized.split()) >= 2:
            names[normalized].add((team, str(next(iter(ids)))))
    catalog = []
    for normalized, identities in names.items():
        if len(identities) != 1:
            continue
        team, player_id = next(iter(identities))
        entry = directory.get(player_id, {})
        display = entry.get('full_name') or entry.get('fullName') or normalized.title()
        catalog.append((normalized, (team, player_id), display))
    return catalog


def _players(directory):
    """Backwards-compatible unique name/identity pairs."""
    return [(name, identity) for name, identity, _ in _player_catalog(directory)]


def identify(text, players):
    normalized = normalize_name(text)
    found = []
    for name, identity in players:
        if re.search(r'(?<!\w)' + re.escape(name) + r'(?!\w)', normalized):
            found.append(identity)
    return list(set(found))


def _match_diagnostic(text, catalog):
    normalized = normalize_name(text)
    matches = [(identity, display) for name, identity, display in catalog
               if re.search(r'(?<!\w)' + re.escape(name) + r'(?!\w)', normalized)]
    unique = {(team, pid): display for (team, pid), display in matches}
    if len(unique) == 1:
        identity = next(iter(unique))
        return identity, unique[identity], None
    if len(unique) > 1:
        return None, None, 'multiple_player_matches'
    # A single-token surname match is diagnostic only, never a basis for matching.
    surnames = {name.split()[-1] for name, _, _ in catalog if len(name.split()) >= 2}
    if any(re.search(r'(?<!\w)' + re.escape(surname) + r'(?!\w)', normalized)
           for surname in surnames if len(surname) >= 4):
        return None, None, 'surname_only_or_incomplete_name'
    return None, None, 'no_full_name_match'


def _practice_day(stamp):
    return stamp.astimezone(ZoneInfo('America/Chicago')).date().isoformat()



# These are statements about *posts*, not independently verified player statuses.
AVAILABILITY_KINDS = frozenset({'ruled_out', 'cleared_to_play', 'questionable', 'doubtful'})
PRACTICE_KINDS = frozenset({'limited_practice', 'did_not_practice'})
CLAIM_LANGUAGE = {
    'ruled_out': 'ruled out',
    'cleared_to_play': 'cleared to play',
    'questionable': 'listed as questionable',
    'doubtful': 'listed as doubtful',
    'limited_practice': 'limited in practice',
    'did_not_practice': 'not participating in practice',
}


def build_review_outlooks(groups, conflicts):
    """Construct conservative *reported-claim* summaries, never verified designations.

    Different availability claims cannot be reconciled from post timestamps alone:
    they may concern different games or refer to the same original report. Likewise,
    post publication dates are not independently verified practice dates.
    """
    by_player = defaultdict(list)
    for group in groups:
        by_player[group['playerId']].append(group)
    conflicted = {c['playerId'] for c in conflicts}
    outlooks = []
    for pid in sorted(by_player):
        own = by_player[pid]
        availability = [g for g in own if g['kind'] in AVAILABILITY_KINDS]
        practice = [g for g in own if g['kind'] in PRACTICE_KINDS]
        # A later post does not prove that a game designation changed.
        conflicting_availability = len({g['kind'] for g in availability}) > 1
        if conflicting_availability or pid in conflicted:
            outlooks.append({'playerId': pid, 'playerName': own[0]['playerName'],
                             'team': own[0]['team'], 'summary': None,
                             'status': 'withheld_conflicting_availability',
                             'reason': 'Different reported availability claims; game and event times not verified.',
                             'sources': _review_sources(own), 'reportingAccounts': len({e['sourceAccount'] for g in own for e in g['evidence']}),
                             'independentConfirmations': 0, 'claimsVerified': False})
            continue
        parts = []
        used = []
        if availability:
            g = availability[0]
            parts.append(('Multiple Bluesky accounts reported ' if g['reportingAccounts'] > 1 else 'A Bluesky account reported ') + own[0]['playerName'] + ' ' + CLAIM_LANGUAGE[g['kind']] + '.')
            used.append(g)
        if practice:
            # Only use the latest post if no two different practice claims share its
            # publication date. This is a post-date proxy, not a practice-day claim.
            latest = max(max(e['publishedAt'] for e in g['evidence']) for g in practice)
            most_recent = [g for g in practice if max(e['publishedAt'] for e in g['evidence']) == latest]
            if len(most_recent) == 1:
                g = most_recent[0]
                parts.append('A recent post reported ' + own[0]['playerName'] + ' ' + CLAIM_LANGUAGE[g['kind']] + '.')
                used.append(g)
        if not parts:
            outlooks.append({'playerId': pid, 'playerName': own[0]['playerName'],
                             'team': own[0]['team'], 'summary': None,
                             'status': 'withheld_insufficient_unambiguous_evidence',
                             'sources': _review_sources(own), 'reportingAccounts': len({e['sourceAccount'] for g in own for e in g['evidence']}),
                             'independentConfirmations': 0, 'claimsVerified': False})
            continue
        # Avoid redundant second sentences about the same underlying event.
        summary = ' '.join(parts[:2])
        outlooks.append({'playerId': pid, 'playerName': own[0]['playerName'],
                         'team': own[0]['team'], 'summary': summary,
                         'status': 'unverified_reported_claim',
                         'sources': _review_sources(own), 'summarySupportingSources': _review_sources(used),
                         'reportingAccounts': len({e['sourceAccount'] for g in used for e in g['evidence']}),
                         'independentConfirmations': 0, 'claimsVerified': False,
                         'practiceDateVerified': False,
                         'reportingPeriodVerified': False})
    return outlooks


def _review_sources(groups):
    seen = set()
    sources = []
    for group in groups:
        for evidence in group['evidence']:
            url = evidence['sourceUrl']
            if url in seen:
                continue
            seen.add(url)
            sources.append({'url': url, 'account': evidence['sourceAccount'],
                            'publishedAt': evidence['publishedAt'],
                            'sourceRole': evidence['sourceRole'],
                            'independenceVerified': False})
    return sorted(sources, key=lambda x: (x['publishedAt'], x['url']))


def process(feeds, directory, now):
    cutoff = window_start(now)
    catalog = _player_catalog(directory)
    posts, reasons, facts = [], Counter(), defaultdict(list)
    seen = set()
    # Never persist post bodies or guessed player identities in diagnostics.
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
            body = record.get('text', '')
            if not isinstance(body, str) or not INJURY_HINT.search(body):
                reasons['not_injury_related'] += 1
                continue
            # Do not invert negated or hypothetical status language into a positive claim.
            if re.search(r'\b(?:not|never|hasn.t been|wasn.t|isn.t)\s+(?:been\s+)?(?:ruled out|cleared to play|listed as questionable|listed as doubtful)\b', body, re.I) or re.search(r'\b(?:if|whether)\s+[^.!?]{0,80}\b(?:ruled out|cleared to play)\b', body, re.I):
                reasons['negated_or_hypothetical_claim'] += 1
                continue
            matches = [(kind, pattern.search(body)) for kind, pattern in CLAIMS if pattern.search(body)]
            if len(matches) != 1:
                reasons['no_unique_supported_claim'] += 1
                continue
            identity, display, match_reason = _match_diagnostic(body, catalog)
            if match_reason:
                reasons[match_reason] += 1
                continue
            did = author.get('did', '')
            if not re.fullmatch(r'did:[a-z0-9]+:[A-Za-z0-9._:%-]+', did):
                reasons['invalid_author_did'] += 1
                continue
            rkey = uri.rsplit('/', 1)[-1]
            if not re.fullmatch(r'[A-Za-z0-9]+', rkey):
                reasons['invalid_post_uri'] += 1
                continue
            team, player_id = identity
            kind = matches[0][0]
            fact = {'playerId': str(player_id), 'playerName': display, 'team': team, 'kind': kind,
                    'practiceDate': _practice_day(stamp) if kind in ('limited_practice', 'did_not_practice') else None,
                    'sourceAccount': handle, 'sourceRole': 'mirror_or_republisher' if handle in MIRROR_ACCOUNTS else 'independence_unverified',
                    'sourceUrl': f'https://bsky.app/profile/{did}/post/{rkey}',
                    'publishedAt': stamp.isoformat(), 'underlyingOrigin': 'unknown',
                    'independentConfirmationVerified': False}
            # Practice-day grouping is a reporting-date proxy, not proof of the actual practice date.
            facts[(str(player_id), kind, fact['practiceDate'])].append(fact)
            posts.append(fact)
    groups = []
    for (player_id, kind, practice_date), evidence in sorted(facts.items(), key=lambda pair: str(pair[0])):
        groups.append({'playerId': player_id, 'playerName': evidence[0]['playerName'],
                       'team': evidence[0]['team'], 'kind': kind,
                       'practiceDate': practice_date, 'practiceDateBasis': 'post_publication_date_only' if practice_date else None,
                       'reportingAccounts': len(set(e['sourceAccount'] for e in evidence)),
                       'independentConfirmations': 0, 'independence': 'unverified',
                       'mirrorOrRepublisherPresent': any(e['sourceRole'] == 'mirror_or_republisher' for e in evidence),
                       'evidence': sorted(evidence, key=lambda e: e['publishedAt'])})
    conflicts = []
    by_player = defaultdict(set)
    for group in groups:
        by_player[group['playerId']].add(group['kind'])
    for pid, kinds in by_player.items():
        if 'ruled_out' in kinds and 'cleared_to_play' in kinds:
            conflicts.append({'playerId': pid, 'kinds': ['ruled_out', 'cleared_to_play'],
                              'resolution': 'withheld_pending_review'})
    timelines = []
    for pid in sorted(by_player):
        own = [g for g in groups if g['playerId'] == pid]
        events = sorted(own, key=lambda g: min(e['publishedAt'] for e in g['evidence']))
        timelines.append({'playerId': pid, 'playerName': own[0]['playerName'],
                          'team': own[0]['team'], 'events': [
                              {'kind': g['kind'], 'practiceDate': g['practiceDate'],
                               'firstReportedAt': min(e['publishedAt'] for e in g['evidence']),
                               'lastReportedAt': max(e['publishedAt'] for e in g['evidence']),
                               'reportingAccounts': g['reportingAccounts'],
                               'sourceUrls': [e['sourceUrl'] for e in g['evidence']]}
                              for g in events],
                          'availabilityResolution': 'withheld_pending_review' if any(c['playerId'] == pid for c in conflicts) else 'not_verified'})
    return {'schemaVersion': 1, 'prototypeOnly': True, 'reviewOnly': True, 'publicationAllowed': False,
            'sourceClaimsVerifiedByPipeline': False, 'sourcePermissionForPublicReuseVerified': False,
            'reportingPeriodVerified': False, 'windowStart': cutoff.isoformat(), 'windowEnd': now.isoformat(),
            'accounts': list(ACCOUNTS), 'factGroups': groups, 'playerTimelines': timelines,
            'playerOutlooks': build_review_outlooks(groups, conflicts),
            'conflicts': conflicts, 'diagnostics': {'recognizedPostCount': len(posts),
            'withheldReasons': dict(reasons)},
            'notice': 'Outlooks summarize unverified Bluesky reporting, not medical facts or official designations. Post publication day is not verified practice day. Account counts are not independent confirmations. Do not publish.'}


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
