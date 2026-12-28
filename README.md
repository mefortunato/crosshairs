# Crosshairs

A daily game played on charts. You see an almost empty chart with a target on it, say a film first released in 1972 that grossed $150M. Name something that lands as close to the target as you can. Five targets a day, the same for everyone.

It is a static site: plain ES modules, no build step, no dependencies, no network calls beyond its own files.

## Run, test, deploy

| | |
|---|---|
| Play locally | `npm start`, then http://localhost:4173 (Node 20+) |
| Unit and data tests | `npm test` |
| Long-range puzzle check | `npm run check` (1,500 days) |
| Browser tests | `npm run test:browser` needs Playwright with Chromium. Add `-- shots` to save screenshots |
| Deploy | Serve `public/` from any static host. All paths are relative, so a subfolder works. Turn on gzip or brotli for `.json` |
| GitHub Pages | `.github/workflows/deploy.yml` tests and publishes `public/` on every push to `main`. Set Settings > Pages > Source to "GitHub Actions" first |

## Rules

- Two tries per target; the better one counts. Passing scores 0.
- **Accuracy, 0 to 100**, depends only on distance on the chart as drawn. The chart is square, so what looks close is close. Within 1.5% of the chart's width is 100; 5% away is about 87, 10% is 69, 20% is 40. The rings mark 90, 75 and 50.
- Axes spanning orders of magnitude (money, populations, weights) are logarithmic, so ratios count; the rest are linear.
- **Obscurity, up to +10.** Entries are ranked by fame and split into four tiers worth 0, 3, 6 or 10. The bonus is multiplied by accuracy and needs an accuracy of 50, so it never beats aim.
- Names that are misspelt, ambiguous, missing, off the chart or without a figure never cost a try. Only an exact, unique name plots by itself; anything else becomes a question ("Did you mean", "Which one?").

Constants are in `public/js/score.js`; axes, ranges and tiers are in `public/js/domains.js`.

## How puzzles are made

1. `tools/targets.mjs` chooses a pool of targets for each of the 27 charts and writes `public/data/targets.json`, which is committed. A spot qualifies only with at least 5 answers worth 90 and 12 worth 80, including 3 well-known ones worth 75. Countries, with 217 entries, need 1, 3 and 2.
2. `puzzleFor(day, pool)` in `public/js/daily.js` is a pure function of the local calendar date. Each day has three of the four core subjects (countries, films, lives, cities) and two of the others (television, books, companies, animals). Charts rotate through shuffled decks and targets don't repeat until a chart's pool runs out.
3. Practice draws from separate targets, so it can't reveal a daily.

**Rebuilding the data changes the target pool, and so changes future and current puzzles.** Release rebuilds with that in mind. A test pins puzzle 1 so this can't happen unnoticed; update the pinned value on purpose. A player's saved game for the day restarts if its targets changed; past scores are kept.

## Rebuilding the data

`npm run data` needs Python 3 (standard library only), a few minutes, 1 GB of memory and roughly 700 MB of downloads. The steps:

- `tools/fetch.py` downloads raw data to `data-raw/` (not committed). It skips what it already has; `--fresh` starts over.
- `tools/build.py` resolves conflicts, rejects bad records and writes `public/data/*.json`, with a count of every rejection in `build-report.json`.
- `tools/targets.mjs` regenerates the pool.
- To rebuild one subject and leave the rest alone, name it: `fetch.py anage animals text views`, `build.py animals`, then `targets.mjs`.
- AnAge sometimes asks scripts to pass a browser check. If so, `fetch.py` says where to download the file by hand.
- `tools/spotcheck.py [n] [domains]`, `spotcheck.py countries`, `spotcheck.py animals` and `spotcheck.py deaths` compare the result with other sources.

See [DATA.md](DATA.md) for sources, licences, filters and measured error rates.

## Layout

```
public/            the whole site
  js/domains.js    subjects, axes, number formats
  js/score.js      distance, accuracy, bonus
  js/daily.js      date to puzzle
  js/match.js      names, aliases, typos
  js/chart.js      canvas chart and animation
  js/store.js      localStorage, streaks, share text
  js/app.js        screens and flow
tools/             data pipeline, local server, range check
tests/             unit, data-integrity and browser tests
```
