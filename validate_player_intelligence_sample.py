"""Fail closed on synthetic review output; never approve for public deployment."""
import json
import sys
from pathlib import Path


def validate(snapshot):
    if snapshot.get('prototypeOnly') is not True or snapshot.get('schemaVersion') != 1:
        raise ValueError('not a prototype snapshot')
    if (snapshot.get('season'), snapshot.get('week')) != (2026, 14):
        raise ValueError('unexpected fixture reporting period')
    players = snapshot.get('players')
    if not isinstance(players, dict) or set(players) != {'synthetic_001', 'synthetic_002'}:
        raise ValueError('unexpected player identity or count')
    if players['synthetic_001']['latestKind'] != 'cleared':
        raise ValueError('newer availability not preserved')
    if players['synthetic_002']['latestKind'] != 'practice_limited':
        raise ValueError('practice fact missing')
    for player in players.values():
        if not player.get('summary') or not player.get('sources'):
            raise ValueError('missing summary or evidence')
        if any(not s.get('url', '').startswith('https://example.org/') for s in player['sources']):
            raise ValueError('unexpected source URL')
    return True


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python validate_player_intelligence_sample.py SNAPSHOT')
    validate(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8')))
    print('Synthetic Player Intelligence review snapshot validated; not publishable')
