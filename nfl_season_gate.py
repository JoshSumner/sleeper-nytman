"""Whether the injury report jobs have anything to collect (YEAR.3).

Prints live=true or live=false for a GitHub Actions output. The jobs read practice
reports of regular season weeks only. They rest only when Sleeper clearly says the season is not being played. An answer
that can't be read counts as live, so that the jobs run and fail in the open.
"""
import sys

import nfl_schedule

RESTING = ("post", "off", "pre")


def is_live(state):
    return not (isinstance(state, dict) and str(state.get("season_type") or "").strip().lower() in RESTING)


def main():
    try:
        state = nfl_schedule.fetch_json(nfl_schedule.SLEEPER_STATE_URL)
    except Exception as error:
        print(f"Sleeper's season could not be read: {error}", file=sys.stderr)
        state = None
    print(f"live={str(is_live(state)).lower()}")


if __name__ == "__main__":
    main()
