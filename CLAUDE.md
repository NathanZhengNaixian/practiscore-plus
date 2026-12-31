# PractiScore Plus

Tampermonkey userscript for practiscore.com. Published on Greasy Fork (script 598787) and in this public repo. GPL-3.0-or-later.

`practiscore-plus.user.js` in the root is BUILD OUTPUT. Never edit it by hand; edit `src/` and run `npm run build`.

The owner writes Chinese. Answer in Chinese, in short sentences, with technical terms in English.

## Commands
- `npm install`, then `npx playwright install chromium` (optional: without it the tests use the Edge or Chrome on this computer)
- `npm run build` – header + `src/*.js` in one function; the version comes from `package.json`
- `npm test` – builds, then runs all tests (Node test runner, real browser on an imitation of the site, about 1 to 2 minutes)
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
| `src/ads.js` | hides the ads on every page, only with CSS, and adds the switch to the site's gear menu (not in the app, which has its own `adblock.js`) |
| `src/main.js` | starts at document-start for the ads, picks the module by URL when the page is ready; must stay last in the build |
| `docs/SITE.md` | how practiscore.com works, data shapes, scoring interface. READ THIS before touching scoring or selectors |
| `test/` | `fixtures.js` (invented people), `server.js` (fake site), `harness.js` (runs the script like Tampermonkey) |

Modules are plain declarations joined into one scope: no imports, no exports, no name twice.

## Rules
- English everywhere the user or the public sees it: UI, comments, `@description`, changelog.
- Every version gets a `CHANGELOG.md` entry, in English, newest first.
- Versions go up by 0.01-style steps (0.4.3 → 0.4.4), also for new features. Only the owner decides on a bigger step.
- Pushing is publishing: Greasy Fork syncs from `main` by itself, so a push with a higher `@version` goes live to everybody. Show the change first and wait for the owner's OK before every push.
- Only the userscript is maintained here. No Chrome extension.
- In the browser, use only tabs you opened yourself. Never touch the tabs the owner is using.
- After a release, leave the Greasy Fork page open.
- If a file is missing, ask the owner for it. Do not spend tokens on rebuilding it.
- Do not change `@name`, `@namespace` or the storage keys: installed copies would lose updates or settings.
- `@description` at most 500 characters. No minified code (Greasy Fork rules).
- `@grant none`, no third-party requests, no external libraries.
- Never click squad radios, submit forms or register for the user. The registration page is private.
- Results and search pages sit behind a Cloudflare check. Never fetch them in the background and never try to get round the check.
- Save only the account holder's own results. No profiles of other shooters across matches.
- Everything from the page goes through `esc()` before it becomes HTML. Fixtures use invented names only: this repo is public.
- The numbers must match the site: 100% = winner of the Division (or of the whole field); a Class or Category filter hides rows but never changes %. What if starts from the official result.
  One exception, wanted by the owner: Divisions in `hideDivs` do not count (`withoutDivisions()`); the panel says so and one click brings the official numbers back. Only the panel leaves them out: the site's own list, saved results and the result card always stay official.
- An unknown match type must fail quietly: show nothing rather than a wrong number.

## Design taste
Compact, readable at a glance, answers in place without opening anything, columns lined up. Division in site order, Class strongest first.
Removed before because it was clutter, do not bring back: Division × Class matrix, "My Div / My Class" selector, an icon on every row for the calendar.
Removed with the redesign of the site (December 2026): data bars and hiding empty columns.
Turned down: checking posted scores for errors (scores are uploaded after the match), squad time clash warnings, comparing two guns.

## Releasing
1. Set `version` in `package.json`, write the `CHANGELOG.md` entry, update `README.md` if a feature changed.
2. `npm test` must pass. Then check on the real site (below).
3. After the owner's OK: commit and push `main`.
4. Greasy Fork follows the push through a GitHub webhook (push event). It posts the commit message as the changelog, as Markdown, so the message of the release commit is the whole changelog entry of that version, in English. If several commits of one push change `practiscore-plus.user.js`, all their messages are joined: commit the build output once per release. The changelog of a posted version cannot be edited. If nothing arrives, look at GitHub → Settings → Webhooks → Recent Deliveries.
5. Check that the version is live on Greasy Fork and leave the page open. The owner updates in Tampermonkey.

## Checking on the real site
In Tampermonkey, allow file access for the extension, switch the Greasy Fork copy off, and make a local script with the same header plus
`// @require file:///<path>/practiscore-plus.user.js`. After each build, reload the page. Compare rank and % with the site's own table.
Open pages like a normal visitor, look only, change nothing.

## Known limits and next ideas
- Phones: results pages are fine; the Dashboard needs sideways scrolling. Phone layout is done in the Android app (repo `psplus-android`, `mobile.js`), not here.
- iPhone and a real phone were never tested, nor Firefox and Safari.
- Saved results and calendar marks do not sync between devices (Backup / Restore for results).
- The `.ics` file was never really imported into any calendar. Only its content and the button flow are tested.
- A match name that differs from the account name is only recognised after the owner adds it under `Also me` on the Dashboard.
- Fixed Time Stages were never seen on the real site. `Time or points?` handles a Stage without times, tested on invented data only.
- Google Calendar can only import the file on a computer. Whether a second import replaces a changed event there is unverified.
- Ideas not built: Steel Challenge run card (which run cost you), new matches at followed clubs, per-target misses from `ts`.
