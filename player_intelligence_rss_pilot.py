"""Review-only RSS headline fact pilot. No network access or article scraping.

RSS is untrusted source material. Only narrowly recognized player-specific headlines
are converted to candidate facts; generic descriptions are never inferred as facts.
"""
from __future__ import annotations
import argparse
import json
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET
from player_intelligence_data import build_snapshot, normalize_name, registry_index, timestamp
from player_intelligence_sleeper_audit import download_directory

HOST_TEAMS = {'www.commanders.com':'WAS', 'www.denverbroncos.com':'DEN', 'www.49ers.com':'SF', 'www.packers.com':'GB'}

RULES = (
    (re.compile(r'^(.+?) (?:was |has been )?placed on injured reserve$', re.I), 'ir', '{name} was placed on injured reserve.'),
    (re.compile(r'^(.+?) (?:was |has been )?cleared to play$', re.I), 'cleared', '{name} was cleared to play.'),
    (re.compile(r'^(.+?) (?:was |has been )?ruled out$', re.I), 'out', '{name} was ruled out.'),
    (re.compile(r'^(.+?) (?:was |has been )?activated from injured reserve$', re.I), 'active', '{name} was activated from injured reserve.'),
    (re.compile(r'^(.+?) (?:was |has been )?designated to return from injured reserve$', re.I), 'designated_return', '{name} was designated to return from injured reserve.'),
)

# These patterns are intentionally anchored to the entire headline.  Do not infer
# injury facts from article descriptions, general news, or unsupported verbs.
TEAM_PREFIX = {'DEN': 'Broncos', 'WAS': 'Commanders', 'SF': '49ers', 'GB': 'Packers'}
POSITION = r'(?:QB|RB|WR|TE|DL|DT|DE|LB|OL|OT|OG|C|S|CB|DB|K|P)'
NAME = r"([A-Za-z][A-Za-z .\'-]{1,70}?)"
DENVER_RULES = (
    (re.compile(r'^Broncos designate ' + POSITION + r' ' + NAME + r' for return from IR$', re.I),
     'designated_return', '{name} was designated to return from injured reserve.'),
    (re.compile(r'^Broncos activate ' + POSITION + r' ' + NAME + r' from IR$', re.I),
     'active', '{name} was activated from injured reserve.'),
    (re.compile(r'^Injury Report: ' + POSITION + r' ' + NAME + r' a full participant in return to Broncos practice$', re.I),
     'practice_full', '{name} participated fully in practice.'),
)


def headline_fact(title, team):
    """Return a supported (name, kind, sentence), or None; no fuzzy matching."""
    if team == 'DEN':
        for pattern, kind, template in DENVER_RULES:
            match = pattern.fullmatch(title)
            if match:
                name = match.group(1).strip()
                return name, kind, template.format(name=name)
    for pattern, kind, template in RULES:
        match = pattern.fullmatch(title)
        if match:
            name = match.group(1).strip()
            return name, kind, template.format(name=name)
    return None


def explicit_week(title):
    """Only explicit 'Week N' labels are evidence of a reporting-week mismatch."""
    matches = {int(x) for x in re.findall(r'\bWeek\s+(\d{1,2})\b', title, re.I)}
    return matches


def classify_headline(title):
    """Coarse review category, never a medical or player fact."""
    value = title.casefold()
    if any(word in value for word in ('injury report', 'practice report', 'practice participation')):
        return 'structured_practice_report'
    if any(word in value for word in ('injured reserve', 'from ir', 'return from ir', 'activated', 'designated to return', 'roster move', 'transaction', 'signed', 'waived')):
        return 'transaction_or_return'
    if any(word in value for word in ('injury', 'injuries', 'hurt', 'surgery', 'mri', 'questionable', 'ruled out', 'cleared to play')):
        return 'potential_injury_context'
    if any(word in value for word in ('coach', 'press conference', 'shanahan', 'payton', 'notebook')):
        return 'coaching_or_team_update'
    return 'other_news'


def extract(xml_bytes, team, host, directory, start, end, review_details=False, reporting_week=None):
    if not isinstance(xml_bytes, bytes) or len(xml_bytes) > 2_000_000 or b'<!DOCTYPE' in xml_bytes.upper() or b'<!ENTITY' in xml_bytes.upper():
        raise ValueError('invalid or oversized RSS XML')
    if not isinstance(team, str) or HOST_TEAMS.get(host) != team:
        raise ValueError('invalid team')
    root = ET.fromstring(xml_bytes)
    if root.tag != 'rss' or root.find('channel') is None:
        raise ValueError('expected RSS 2.0 channel')
    if reporting_week is not None and (not isinstance(reporting_week, int) or not 1 <= reporting_week <= 18):
        raise ValueError('invalid reporting week')
    index = registry_index(directory)
    start_dt, end_dt = timestamp(start), timestamp(end)
    events, diagnostics = [], {'items': 0, 'recognized': 0, 'withheld': 0, 'outside_window': 0}
    seen = set()
    if review_details:
        diagnostics['recentArticles'] = []
        diagnostics['reasonCounts'] = {}
    from email.utils import parsedate_to_datetime
    for item in root.findall('./channel/item')[:150]:
        diagnostics['items'] += 1
        title = (item.findtext('title') or '').strip()
        link = (item.findtext('link') or '').strip()
        date = (item.findtext('pubDate') or '').strip()
        url = urlsplit(link)
        # Diagnostics never include article bodies or RSS descriptions.
        review = None
        if review_details:
            review = {'title': ' '.join(title.split())[:180], 'url': link[:600],
                      'publishedAt': None, 'classification': classify_headline(title),
                      'outcome': 'withheld', 'reason': None}
        def record(reason, *, recent=True, outcome='withheld'):
            if review is None or not recent:
                return
            review['reason'] = reason
            review['outcome'] = outcome
            diagnostics['recentArticles'].append(review)
            counts = diagnostics['reasonCounts']
            counts[reason] = counts.get(reason, 0) + 1
        if url.scheme != 'https' or url.hostname != host or url.username or url.password or url.port not in (None, 443):
            diagnostics['withheld'] += 1; record('invalid_source_url'); continue
        try:
            published = parsedate_to_datetime(date)
            if published.tzinfo is None: raise ValueError('missing timezone')
            when = timestamp(published.isoformat())
            if review is not None: review['publishedAt'] = when.isoformat()
        except (ValueError, TypeError, OverflowError, IndexError):
            diagnostics['withheld'] += 1; record('invalid_publication_date'); continue
        if not start_dt <= when <= end_dt:
            diagnostics['outside_window'] += 1; continue
        match_data = None
        reason = 'unrecognized_headline_pattern'
        weeks = explicit_week(title)
        if reporting_week is not None and weeks and weeks != {reporting_week}:
            diagnostics['withheld'] += 1; record('explicit_week_mismatch'); continue
        fact = headline_fact(title, team)
        if fact:
            name, kind, sentence = fact
            ids = index.get((team, normalize_name(name)), set())
            if len(ids) == 0: reason = 'no_unique_player_match'
            elif len(ids) > 1: reason = 'ambiguous_player_match'
            else: match_data = (name, kind, sentence, next(iter(ids)))
        if not match_data:
            diagnostics['withheld'] += 1; record(reason); continue
        name, kind, fact, player_id = match_data
        key = (player_id, kind, link, when)
        if key in seen:
            record('duplicate_recognized_record'); continue
        seen.add(key)
        events.append({'name': name, 'team': team, 'playerId': player_id, 'kind': kind,
                       'text': fact, 'sourceUrl': link, 'publishedAt': when.isoformat()})
        diagnostics['recognized'] += 1
        record('recognized_supported_fact', outcome='recognized')
    return events, diagnostics

def generate(manifest, directory, base_dir):
    if manifest.get('fixtureOnly') is not True or manifest.get('collectionEnabled') is not False:
        raise ValueError('only offline fixture mode is authorized')
    season, week, start, end = (manifest[k] for k in ('season','week','windowStart','asOf'))
    events, reports, hosts = [], [], set()
    for source in manifest.get('sources', []):
        host, team = source['host'], source['team']
        if HOST_TEAMS.get(host) != team:
            raise ValueError('unsupported pilot source')
        rel = Path(source['fixture'])
        if rel.is_absolute() or '..' in rel.parts or rel.suffix.lower() != '.xml':
            raise ValueError('unsafe fixture path')
        facts, diagnostic = extract((base_dir / rel).read_bytes(), team, host, directory, start, end)
        events.extend(facts); hosts.add(host)
        reports.append({'team':team, 'host':host, 'diagnostics':diagnostic})
    if not hosts: raise ValueError('no fixture sources')
    snapshot = build_snapshot(events, directory, season, week, start, end, hosts)
    snapshot.update({'reviewOnly': True, 'publicationAllowed': False, 'sourceClaimsVerifiedByPipeline': False,
                     'inputProvenance': 'synthetic_rss_headline_fixture_not_live_collection',
                     'collectionEnabled': False, 'sourceReports': reports})
    return snapshot

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text(encoding='utf-8'))
    snapshot = generate(manifest, download_directory(), args.manifest.parent)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(snapshot, indent=2, ensure_ascii=False)+'\n', encoding='utf-8')
    print('Offline RSS fixture pilot:', len(snapshot['players']), 'players; no live articles or publication')

if __name__ == '__main__': main()
