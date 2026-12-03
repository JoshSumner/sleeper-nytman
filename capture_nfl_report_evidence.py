#!/usr/bin/env python3
"""Capture diagnostic source evidence without publishing injury data."""
import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from nfl_schedule import get_current_schedule
from discover_nfl_injury_sources import load_directory, build_source_candidates
from nfl_injury_source_retrieval import retrieve_html, extract_article_candidates
from nfl_injury_report_verification import evaluate_report


def capture(output, selected):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    directory = load_directory()
    schedule = get_current_schedule()
    discovery = build_source_candidates(schedule, directory)
    hosts = {urlsplit(item['domain']).hostname for item in directory.values()}
    hosts.update(host.removeprefix('www.') for host in list(hosts))
    manifest = []
    cache = {}

    def fetch(url):
        if url not in cache:
            cache[url] = retrieve_html(url, hosts)
        return cache[url]

    for matchup in discovery['matchups']:
        teams = {matchup['home_team'], matchup['away_team']}
        if selected and not teams.intersection(selected):
            continue
        names = [directory[team]['name'] for team in sorted(teams)]
        articles = {}
        seen = set()

        def save(url, source_type):
            entry = {'url': url, 'game_id': matchup['game_id'],
                     'teams': sorted(teams), 'source_type': source_type}
            manifest.append(entry)
            try:
                response = fetch(url)
                html = response['html']
                final = response['final_url']
                digest = hashlib.sha256(html.encode('utf-8')).hexdigest()
                filename = digest + '.html'
                (output / filename).write_text(html, encoding='utf-8')
                entry.update(final_url=final, html_file=filename,
                             sha256=digest, captured_at=datetime.now(timezone.utc).isoformat())
                if source_type != 'NEWS_DISCOVERY_PAGE' and final not in seen:
                    seen.add(final)
                    entry['evaluation'] = evaluate_report(html, final, schedule, matchup)
                return response
            except Exception as error:
                entry['error'] = str(error)
                return None

        for candidate in matchup['candidates']:
            response = save(candidate['url'], candidate['source_type'])
            if response is None:
                continue
            for article in extract_article_candidates(response['html'], response['final_url'], hosts, schedule['week'], names):
                old = articles.get(article['url'])
                if old is None or article['score'] > old['score']:
                    articles[article['url']] = article
        for article in sorted(articles.values(), key=lambda a: (-a['score'], a['url']))[:8]:
            save(article['url'], 'NEWS_ARTICLE')

    result = {'schedule': schedule, 'selected_teams': sorted(selected), 'sources': manifest}
    (output / 'manifest.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    print('Sources captured:', sum('html_file' in item for item in manifest))
    print('Source errors:', sum('error' in item for item in manifest))
    if not any('html_file' in item for item in manifest):
        raise RuntimeError('No source evidence captured')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', default='nfl-report-evidence')
    parser.add_argument('--teams', nargs='+', default=['PHI', 'NYG'])
    args = parser.parse_args()
    selected = {team.upper() for team in args.teams}
    if selected - set(load_directory()):
        parser.error('Unknown NFL team')
    capture(args.output, selected)


if __name__ == '__main__':
    main()
