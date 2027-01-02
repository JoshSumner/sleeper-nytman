# Local testing guide

How to run Command Center and its tests on a Mac. Workflow files in `.github/workflows/` are authoritative for versions; update this guide when they change.

## One-time setup

1. Install Node 22 from [nodejs.org](https://nodejs.org/dist/latest-v22.x/) (the `.pkg` file).
2. Install [Python 3.11.9](https://www.python.org/ftp/python/3.11.9/python-3.11.9-macos11.pkg), then run **Applications → Python 3.11 → Install Certificates.command**.
3. Reopen Terminal and create the Python environment, outside the repository:

```sh
python3.11 -m venv ~/.venvs/sleeper
source ~/.venvs/sleeper/bin/activate
python -m pip install beautifulsoup4 tzdata numpy==2.2.6 scipy==1.15.3
```

4. From the repository root, install the browser test tools:

```sh
npm install --no-save --package-lock=false @playwright/test@1.51.1
npx playwright install chromium
```

Run `source ~/.venvs/sleeper/bin/activate` again in each new Terminal window before testing. The browser tests also need it, because they start a server with the `python` command.

## Try the app

From the repository root, on the branch you want to test:

```sh
python3 serve_local.py
```

This server tells the browser to keep no copies. Others, such as `python3 -m http.server`, leave that to the browser, which may then mix old and new files ("… is not a function").

| Address | Shows |
|---|---|
| `http://localhost:8000/` | Normal local behavior |
| `http://localhost:8000/?injuryPreview=1` | Injury report beta |
| `http://localhost:8000/?intelligencePreview=1` | Player Intelligence preview, from its local fixture |
| `http://localhost:8000/?season=lastweek` | Week 18: most leagues are finished, the NFL is not |
| `http://localhost:8000/?season=playoffs` | The NFL playoffs |
| `http://localhost:8000/?season=offseason` | The offseason, before any league is renewed |
| `http://localhost:8000/?season=renewed` | The offseason, after your leagues are renewed |
| `http://localhost:8000/?season=preseason` | The preseason, with the date of Week 1 and renewed leagues |
| `http://localhost:8000/?season=chopped&week=7` | Your Chopped leagues as they were on the Tuesday of week 7 of 2026, after the last chop and before the waivers, with the points a game up to then (any week from 1 to 17, and `&year=2025`). Injuries of that time are not known; other leagues show today's teams |

The `season` addresses show your real, finished 2025 leagues as if it were that part of the year, so they say 2025 where the real app will say 2026; the note on Today, Lineups and Live says so. They work only on your own computer. Rosters and results are from 2025; market values and injuries are today's. In `renewed` and `preseason` your 2026 leagues stand in for the renewed ones, with today's rosters, no games and no draft yet.

Stop the server with Control+C. If a change does not appear, check the branch with `git branch --show-current`, then hard-refresh the page (Command+Shift+R).

The injury beta needs a current-period `nfl_injuries_staging.json` in the repository root. Check its `season` and `week` first. Never overwrite `nfl_injuries_combined.json` for beta testing.

### What to check

- The change itself, plus nearby features that share its code
- Desktop, and phone widths of 390px and 320px: no sideways scrolling or cut-off text
- Light and dark appearance
- Keyboard use and visible focus
- Missing, stale, conflicting and ambiguous data

## Run the automated tests

Stop the local server first: the browser tests need port 8000.

```sh
node --test $(ls test_*.js | grep -v test_command_center_browser.js)
python -m unittest discover -p 'test_*.py'
npx playwright test --config=playwright.config.js --fully-parallel --workers=3
node prepare_command_center_pages.js "$(mktemp -d)/site"
```

In order, these are the Node tests, Python tests, browser tests and deployment packaging check. Also run `node --check <file>` on each changed JavaScript file.

Results on `main` at `17dedf3` (2026-12-24, 4-core Intel Mac):

| Suite | Result | Time |
|---|---|---|
| Node | 1031 passed | 4 seconds |
| Python | 699 passed | 2 minutes 10 seconds |
| Browser | 255 passed | 4 minutes |

CI splits the browser tests over four machines, each running one at a time, and runs every Node test file. `browser-regression` passes only if all of them pass. If a test fails only in the parallel run, repeat it alone with `--workers=1 -g "<test name>"` and record the result either way.

After a browser failure, `npx playwright show-report` opens the report with screenshots. Test output and `node_modules/` are ignored by Git.
