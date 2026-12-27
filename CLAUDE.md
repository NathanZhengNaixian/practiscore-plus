# PractiScore Plus

Tampermonkey userscript for practiscore.com. Published on Greasy Fork (script 598787) and in this public repo. GPL-3.0-or-later.

`practiscore-plus.user.js` in the root is BUILD OUTPUT. Never edit it by hand; edit `src/` and run `npm run build`.

The owner writes Chinese. Answer in Chinese, in short sentences, with technical terms in English.

## Commands
- `npm install`, then `npx playwright install chromium` (optional: without it the tests use the Edge or Chrome on this computer)
- `npm run build` – header + `src/*.js` in one function; the version comes from `package.json`
- `npm test` – builds, then runs all tests (Node test runner, real browser on a local copy of the site, about 1 to 2 minutes)
- `npm run serve` – local copy of the site on http://127.0.0.1:8099, e.g. `/results/all/uspsa-80-6`, `/dashboard`, `/demo-match/squadding`, `/demo-match/shooter/abc`

## Layout
| File | What |
|---|---|
| `src/core.js` | storage (`psplus_` prefix), `esc()`, name matching, Class order, colors, shared panel CSS |
| `src/model.js` | all scoring, no DOM: percents, stage order, averages, What if, mistake cost, match story, time or points |
| `src/history.js` | the user's own saved results |
| `src/calendar.js` | squad time parsing, `.ics` file, what is in the calendar already |
| `src/card.js` | result card: its data and the drawing on a canvas |
| `src/results.js`, `results-css.js` | results pages |
| `src/squad.js` | squadding page and the private registration page |
| `src/dashboard.js` | Dashboard: Division and squad tags, calendar button, saved results |
| `src/main.js` | picks the module by URL; must stay last in the build |
| `docs/SITE.md` | how practiscore.com works, data shapes, scoring interface. READ THIS before touching scoring or selectors |
| `test/` | `fixtures.js` (invented people), `server.js` (fake site), `harness.js` (runs the script like Tampermonkey) |

Modules are plain declarations joined into one scope: no imports, no exports, no name twice.

## Rules
- English everywhere the user or the public sees it: UI, comments, `@description`, changelog.
- Every version gets a `CHANGELOG.md` entry, in English, newest first.
- Versions go up by 0.01-style steps (0.4.3 → 0.4.4), also for new features. Only the owner decides on a bigger step.
- Publish or push only when the owner says so.
- Do not change `@name`, `@namespace` or the storage keys: installed copies would lose updates or settings.
- `@description` at most 500 characters. No minified code (Greasy Fork rules).
- `@grant none`, no third-party requests, no external libraries.
- Never click squad radios, submit forms or register for the user. The registration page is private.
- Results and search pages sit behind a Cloudflare check. Never fetch them in the background and never try to get round the check.
- Save only the account holder's own results. No profiles of other shooters across matches.
- Everything from the page goes through `esc()` before it becomes HTML. Fixtures use invented names only: this repo is public.
- The numbers must match the site: 100% = winner of the Division (or of the whole field); a Class or Category filter hides rows but never changes %. What if starts from the official result.
- An unknown match type must fail quietly: show nothing rather than a wrong number.

## Design taste
Compact, readable at a glance, answers in place without opening anything, columns lined up. Division in site order, Class strongest first.
Removed before because it was clutter, do not bring back: Division × Class matrix, "My Div / My Class" selector, an icon on every row for the calendar.
Turned down: checking posted scores for errors (scores are uploaded after the match), squad time clash warnings, comparing two guns.

## Releasing
1. Set `version` in `package.json`, write the `CHANGELOG.md` entry, update `README.md` if a feature changed.
2. `npm test` must pass. Then check on the real site (below).
3. After the owner's OK: commit and push `main`.
4. Greasy Fork: if sync is set up (script page → Admin → sync from `https://raw.githubusercontent.com/NathanZhengNaixian/practiscore-plus/main/practiscore-plus.user.js`), it follows the push. Else upload the file under Update and paste the changelog as Markdown.
5. The owner clicks update on Greasy Fork and once more in Tampermonkey.

## Checking on the real site
In Tampermonkey, allow file access for the extension, switch the Greasy Fork copy off, and make a local script with the same header plus
`// @require file:///<path>/practiscore-plus.user.js`. After each build, reload the page. Compare rank and % with the site's own table.
Open pages like a normal visitor, look only, change nothing.

## Known limits and next ideas
- Phones: results pages are fine; on the Dashboard the squad time ends off-screen after long match names, and the filter area on results pages takes almost half a screen. Phone layout is done in the Android app (repo `psplus-android`, `mobile.js`), not here.
- iPhone and a real phone were never tested, nor Firefox and Safari.
- Saved results and calendar marks do not sync between devices (Backup / Restore for results).
- Google Calendar can only import the file on a computer. Whether a second import replaces a changed event there is unverified.
- Ideas not built: Steel Challenge run card (which run cost you), new matches at followed clubs, per-target misses from `ts`.
