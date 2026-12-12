"""Read-only, artifact-only audit of names against Sleeper's NFL player directory."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from urllib.request import Request, urlopen
from player_intelligence_data import registry_index, normalize_name

SLEEPER_URL = 'https://api.sleeper.app/v1/players/nfl'
MAX_BYTES = 30_000_000


def download_directory(opener=urlopen):
    request = Request(SLEEPER_URL, headers={'User-Agent': 'SleeperCommandCenter-PlayerIntelligence-Audit/1.0', 'Accept': 'application/json'})
    with opener(request, timeout=45) as response:
        if response.geturl() != SLEEPER_URL:
            raise ValueError('unexpected Sleeper endpoint redirect')
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError('Sleeper directory exceeds size limit')
    directory = json.loads(raw)
    if not isinstance(directory, dict) or not directory:
        raise ValueError('invalid Sleeper directory')
    return directory


def audit(directory, candidates):
    if not isinstance(candidates, list):
        raise ValueError('candidates must be a list')
    index = registry_index(directory)
    results = []
    for item in candidates:
        if not isinstance(item, dict) or not isinstance(item.get('name'), str) or not isinstance(item.get('team'), str):
            raise ValueError('invalid candidate')
        name = item['name'].strip()
        team = item['team'].strip().upper()
        if not name or not team:
            raise ValueError('blank name or team')
        ids = sorted(index.get((team, normalize_name(name)), set()))
        status = 'matched' if len(ids) == 1 else ('ambiguous' if ids else 'unmatched')
        result = {'name': name, 'team': team, 'status': status}
        if len(ids) == 1:
            result['sleeperPlayerId'] = ids[0]
        results.append(result)
    return {'prototypeOnly': True, 'auditOnly': True, 'directoryPlayerCount': len(directory),
            'results': results, 'counts': {k: sum(r['status'] == k for r in results)
                                          for k in ('matched', 'ambiguous', 'unmatched')}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--candidates', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = audit(download_directory(), json.loads(args.candidates.read_text(encoding='utf-8')))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print('Sleeper identity audit:', result['counts'], '; no article retrieval or publication')


if __name__ == '__main__':
    main()
