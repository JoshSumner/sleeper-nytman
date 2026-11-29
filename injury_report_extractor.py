
#!/usr/bin/env python3
"""Parse NFL team injury-report HTML into structured JSON. No network calls."""
import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from bs4 import BeautifulSoup

DAY_ALIASES = {"mon": "monday", "tue": "tuesday", "tues": "tuesday", "wed": "wednesday", "thu": "thursday", "thur": "thursday", "thurs": "thursday", "fri": "friday", "sat": "saturday", "sun": "sunday"}
DAY_NAMES = set(DAY_ALIASES.values())
STATUS_MAP = {"DNP": "DNP", "LP": "LP", "FP": "FP", "-": None, "": None}


def clean(value):
    return re.sub(r"\s+", " ", value or "").strip()


def extract(html, source_url=None):
    soup = BeautifulSoup(html, "html.parser")
    canonical = soup.select_one('link[rel="canonical"]')
    source_url = source_url or (canonical.get('href') if canonical else None)
    published = None
    modified = None
    for tag in soup.select('script[type="application/ld+json"]'):
        try:
            obj = json.loads(tag.string or tag.get_text())
            if isinstance(obj, dict) and obj.get('@type') == 'NewsArticle':
                published = obj.get('datePublished')
                modified = obj.get('dateModified')
                break
        except (ValueError, TypeError):
            pass
    title = clean(soup.title.get_text(' ', strip=True)) if soup.title else ''
    season_match = re.search(r'\b(20\d{2})\b', html)
    week_match = re.search(r'\bWeek\s+(\d+)\b', title, re.I)
    # Never infer season from a random HTML match; publication date is stronger.
    season = int(published[:4]) if published and re.match(r'^20\d{2}', published) else None
    week = int(week_match.group(1)) if week_match else None
    teams = []
    warnings = []
    for table in soup.select('table'):
        headers = [clean(th.get_text(' ', strip=True)) for th in table.select('thead th')]
        normalized = [re.sub(r'\*', '', h).lower() for h in headers]
        
        normalized = [
            DAY_ALIASES.get(h.replace(" participation", "").strip(),
                            h.replace(" participation", "").strip())
            for h in normalized
        ]

        if not all(k in normalized for k in ('player', 'position', 'injury', 'game status')):
            continue
        day_columns = [(i, normalized[i], '*' in headers[i]) for i in range(len(headers)) if normalized[i] in DAY_NAMES]
        if not day_columns:
            continue
        # On Raiders articles the team heading immediately precedes the table container.
        
        
        # First, use the NFL injury-report component's
        # own team label when one is available.
        container = table.find_parent(
            class_='nfl-o-injury-report__container'
        )

        team_label = (
            container.select_one(
                '.nfl-o-injury-report__title'
            )
            if container else None
        )

        if not team_label and container:
            team_label = container.find(
                ['h2', 'h3', 'h4', 'h5']
            )

        # Otherwise, use the closest preceding heading.
        heading = table.find_previous(
            ['h2', 'h3', 'h4', 'h5']
        )

        # Some article layouts identify the team in
        # a paragraph immediately preceding the table.
        paragraph = table.find_previous('p')

        if team_label:
            team = clean(
                team_label.get_text(' ', strip=True)
            ).rstrip(':')
        elif heading:
            team = clean(
                heading.get_text(' ', strip=True)
            ).rstrip(':')
        elif paragraph:
            team = clean(
                paragraph.get_text(' ', strip=True)
            ).rstrip(':')
        else:
            team = None


        if not team or len(team) > 90:
            warnings.append('Could not confidently identify team heading')
            team = None
        rows = []
        for tr in table.select('tbody tr'):
            cells = [clean(td.get_text(' ', strip=True)) for td in tr.find_all(['td', 'th'], recursive=False)]
            if len(cells) != len(headers):
                warnings.append(f'Skipped row with {len(cells)} cells, expected {len(headers)}')
                continue
            by_col = dict(zip(normalized, cells))
            practice = {}
            for index, day, estimated in day_columns:
                raw = cells[index].upper()
                status = STATUS_MAP.get(raw, raw or None)
                practice[day] = {'status': status, 'estimated': estimated}
            designation = by_col.get('game status')
            rows.append({
                'player': by_col['player'], 'position': by_col['position'],
                'injury': by_col['injury'] or None,
                'practice': practice,
                'game_status': None if designation in ('', '-') else designation,
            })
        teams.append({'team': team, 'players': rows})
    if not teams:
        warnings.append('No matching injury report tables found')
    return {
        'source_url': source_url, 'title': title,
        'season': season, 'week': week,
        'published_at': published, 'modified_at': modified,
        'extracted_at': datetime.now(timezone.utc).isoformat(),
        'teams': teams, 'warnings': warnings,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('html_file', type=Path)
    parser.add_argument('-o', '--output', type=Path, default=Path('injury_report.json'))
    args = parser.parse_args()
    data = extract(args.html_file.read_text(encoding='utf-8', errors='replace'))
    args.output.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print('Teams:', [(t['team'], len(t['players'])) for t in data['teams']])
    print('Total players:', sum(len(t['players']) for t in data['teams']))
    print('Warnings:', data['warnings'])
    print('Saved:', args.output)


if __name__ == '__main__':
    main()
