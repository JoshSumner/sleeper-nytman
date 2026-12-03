
#!/usr/bin/env python3
"""Parse NFL team injury-report HTML into structured JSON. No network calls."""
import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from bs4 import BeautifulSoup

from injury_parsing_utils import (
    normalize_status,
    remove_leading_markers,
)

DAY_ALIASES = {"mon": "monday", "tue": "tuesday", "tues": "tuesday", "wed": "wednesday", "thu": "thursday", "thur": "thursday", "thurs": "thursday", "fri": "friday", "sat": "saturday", "sun": "sunday"}
DAY_NAMES = set(DAY_ALIASES.values())
STATUS_MAP = {"DNP": "DNP", "LP": "LP", "FP": "FP", "-": None, "": None}


def clean(value):
    return re.sub(r"\s+", " ", value or "").strip()

def parse_player_cell(raw_name, separate_position=None):
    """Extract a position when it is embedded in the player cell."""
    raw_name = clean(raw_name)
    name, markers = remove_leading_markers(raw_name)

    # Preserve trailing footnote markers.
    while name.endswith(("*", "^")):
        markers += name[-1]
        name = name[:-1].rstrip()

    position = clean(separate_position)

    if not position:
        match = re.match(
            r"^([A-Z]{1,5})\s+(.+)$",
            name
        )

        if match:
            candidate = match.group(1).upper()

            known_positions = {
                "QB", "RB", "FB", "WR", "TE",
                "OL", "OT", "LT", "RT", "G",
                "LG", "RG", "C", "T", "OG",
                "DT", "DE", "DL", "NT", "LB",
                "ILB", "OLB", "MLB", "EDGE",
                "CB", "DB", "S", "FS", "SS",
                "K", "P", "LS"
            }

            if candidate in known_positions:
                position = candidate
                name = match.group(2).strip()

    return {
        "player": name,
        "position": position or None,
        "footnote_markers": markers,
        "raw_player": raw_name,
    }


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

        
        # Practice reports may be published before
        # official game status designations are issued.
        if not all(
            k in normalized
            for k in ('player', 'injury')
        ):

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


        
        # Normalize report subsection headings to team names.
        if team:
            normalized_team = team.lower().strip()

            if normalized_team == 'bengals game status':
                team = 'Cincinnati Bengals'
            elif normalized_team == 'saints game status':
                team = 'New Orleans Saints'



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
            
            if 'Terrell Burgess' in by_col.get('player', ''):
                wed = by_col.get('wednesday', '')
                thu = by_col.get('thursday', '')
                fri = by_col.get('friday', '')

                print("\nSTATUS EQUALITY DIAGNOSTIC")
                print("WED:", ascii(wed))
                print("THU:", ascii(thu))
                print("FRI:", ascii(fri))
                print("WED == THU:", wed == thu)
                print("THU == FRI:", thu == fri)
                print("WED LENGTH:", len(wed))
                print("THU LENGTH:", len(thu))
                print("WED NORMALIZED:", repr(normalize_status(wed)))
                print("THU NORMALIZED:", repr(normalize_status(thu)))
                print("FRI NORMALIZED:", repr(normalize_status(fri)))


            identity = parse_player_cell(
                by_col.get('player', ''),
                by_col.get('position')
            )

            if not identity['player']:
                warnings.append(
                    'Missing player name in injury table'
                )
                continue

            
            practice = {}

            for index, day, estimated in day_columns:
                raw = cells[index].strip()

                # Explicit missing-value markers.
                if raw.upper() in (
                    '', '-', '--', '—', '–',
                    '(-)', 'N/A', 'NA'
                ):
                    status = None
                else:
                    # Exact normalization first.
                    status = normalize_status(raw)
                    
                    if (
                        identity['player'] == 'Terrell Burgess'
                        and day == 'wednesday'
                    ):
                        import inspect
                        import injury_parsing_utils as utils

                        print("DEFINITIVE STATUS DIAGNOSTIC")
                        print("RAW:", ascii(raw))
                        print("NORMALIZED:", repr(status))
                        print(
                            "DIRECT CALL:",
                            repr(utils.normalize_status(raw))
                        )
                        print(
                            "FUNCTION SAME:",
                            normalize_status is utils.normalize_status
                        )
                        print(
                            "SOURCE:",
                            inspect.getsourcefile(
                                utils.normalize_status
                            )
                        )
                        print(
                            "NORMALIZED TEXT:",
                            ascii(utils.normalize_text(raw))
                        )
                        print(
                            "LOOKUP KEY:",
                            ascii(
                                utils.normalize_text(raw)
                                .upper()
                                .strip("*^ ")
                            )
                        )

                    

                    # Fuzzy matching only if exact fails.
                    if status not in ('DNP', 'LP', 'FP'):
                        from injury_parsing_utils import (
                            fuzzy_practice_status
                        )

                        result = fuzzy_practice_status(raw)

                        if result['status'] in (
                            'DNP', 'LP', 'FP'
                        ):
                            status = result['status']

                            warnings.append(
                                f"Fuzzy practice match for "
                                f"{identity['player']} "
                                f"on {day}: {raw} "
                                f"-> {status}"
                            )
                        
                        else:
                            # Preserve uncertain data without
                            # treating it as a verified status.
                            status = "UNK"

                            warnings.append(
                                f"RECOVERABLE: Unknown practice "
                                f"status for {identity['player']} "
                                f"on {day}: {raw!r}"
                            )


                
                practice[day] = {
                    'status': status,
                    'estimated': estimated,
                    'raw_status': raw
                }


            raw_designation = clean(
                by_col.get('game status')
            )

            if raw_designation in (
                '', '-', '—', '–', '(-)'
            ):
                designation = None
            else:
                designation = normalize_status(
                    raw_designation
                )

                if designation not in (
                    'Out', 'Doubtful', 'Questionable'
                ):
                    # Preserve other source values,
                    # including Unspecified.
                    designation = raw_designation

            rows.append({
                'player': identity['player'],
                'position': identity['position'],
                'injury': by_col['injury'] or None,
                'practice': practice,
                'game_status': designation,
                'raw_player': identity['raw_player'],
                'footnote_markers':
                    identity['footnote_markers'],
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
