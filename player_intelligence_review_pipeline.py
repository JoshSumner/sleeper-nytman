"""Generate a review-only snapshot from supplied, historical evidence fixtures and live Sleeper IDs.

This module DOES NOT retrieve articles, verify source claims, or publish anything.
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from player_intelligence_data import build_snapshot, timestamp
from player_intelligence_sleeper_audit import download_directory

ALLOWED_HOSTS = frozenset({'www.commanders.com', 'www.49ers.com'})


def generate(fixture, directory):
    if not isinstance(fixture, dict) or fixture.get('fixtureOnly') is not True:
        raise ValueError('only explicitly labeled, supplied fixtures are supported')
    if fixture.get('sourceMode') != 'historical_manual_transcription':
        raise ValueError('unsupported provenance; live collection is not enabled')
    events = fixture.get('events')
    if not isinstance(events, list) or not events:
        raise ValueError('nonempty fixture events required')
    season, week = fixture.get('season'), fixture.get('week')
    start, end = fixture.get('windowStart'), fixture.get('asOf')
    timestamp(start); timestamp(end)
    snapshot = build_snapshot(events, directory, season, week, start, end, ALLOWED_HOSTS)
    if not snapshot['players']:
        raise ValueError('no uniquely matched player facts; refusing empty review artifact')
    snapshot['reviewOnly'] = True
    snapshot['inputProvenance'] = 'historical_manual_transcription_not_live_collection'
    snapshot['publicationAllowed'] = False
    snapshot['sourceClaimsVerifiedByPipeline'] = False
    return snapshot


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fixture', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    fixture = json.loads(args.fixture.read_text(encoding='utf-8'))
    result = generate(fixture, download_directory())
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f"Review-only historical fixture snapshot: {len(result['players'])} matched players; not published")


if __name__ == '__main__':
    main()
