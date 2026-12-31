# Changelog

Versions follow the Greasy Fork release history. Every version goes up by one small step (0.4.4 → 0.4.5), also for new features.

## 0.4.9 – Several Divisions in one match (2026-12-31)

- Fixed: a match you shot in several Divisions can have one row for each under `Recent Events`. Your results now show once, not on every row again.
- For the Android app: the Dashboard remembers when your last squad of a match starts, only in this browser. The app can then wait until you are done before it says that results are posted.

## 0.4.8 – No ads (2026-12-31)

- New: ads are hidden on every page of PractiScore: the sponsor banner and background, the `Community Feed` with shop offers, the `Trusted Gun Exchange` listings and the ad boxes at the side.
- A switch `Hide ads` in the gear menu at the top of the page turns this off and on. It works at once, on all pages.
- On the Dashboard, `Recent Events` uses the space that is left.
- The script now runs on all pages of practiscore.com for this. Everywhere else than on results, squadding, registration and Dashboard pages it only hides ads.

## 0.4.7 – Works with the new PractiScore (2026-12-31)

PractiScore got a new design in December 2026. The panel was missing on results pages, and the squadding page showed names of shooters as squads. This version works with the new pages.

**Results pages**

- Works in the new view and in `Classic view`. Division, Class and Stage stay the same in the panel and in the site's own list, whichever of the two you use.
- In the new view the panel uses the site's own Division buttons (on phones its list), and has its own list to pick a Stage. It shows on the `Leaderboard` tab.
- Changed: `Leave out` now works in the panel only. The site's own list below always shows everybody with the official numbers.
- Removed: data bars and `Hide empty cols`. The site's new table does not need them.

**Squadding, registration and Dashboard**

- Division | Class tags, squad mix, suggestions, friends, open-slot watch, squad times and the calendar button work again. Squads you were watching are kept.

## 0.4.6 – Leave out Divisions (2026-12-27)

**Results pages**

- New: `Leave out` lets you pick Divisions you never want to see in matches scored by hit factor (USPSA and others). The choice is kept for all of them. Without a choice nothing changes. They disappear from the table and the charts and do not count: places and % of the whole field are worked out again without them. A button `Without Open, PCC` switches back to the official numbers.
- The Division buttons moved into a drawer: `Division: All` shows what is picked and opens the list. Only one of the two drawers is open at a time, and a Division cannot be the only one shown and left out at once.
- Numbers inside a Division, saved results and the `Result card` stay official. A Division you shot yourself in that match is never left out.
- Fixed: in some matches the Class buttons ran from the weakest to the strongest Class.

## 0.4.5 – Time or points: Stages without a time (2026-12-27)

**Results pages, `Personal trend`**

- Fixed: one Stage without times (e.g. Fixed Time) made `Time or points?` disappear for everybody. The gap on such a Stage now counts as hits, and a note says which Stage it is. Time and hits still add up to the official gap.
- Changed: when the gap cannot be split, a line says why, e.g. `Not shown: no result with a time on S3`, instead of showing nothing.

## 0.4.4 – Time or points, result card (2026-12-26)

**Results pages, `Personal trend`**

- Added: `Time or points?` below the chart. The five shooters right above, how far each is ahead, and how much of that is time and how much is hits, e.g. `The 5 above lead by 35.5 match pts on average: time +31.7, hits +3.8. 4 of 5 were faster, 2 of 5 had better hits.` Red means they are better there, green means they are worse. Time Plus and IDPA split the seconds into time and penalties. The two parts add up to the official gap.
- It follows your Division and Class filter. Not shown for Steel Challenge (time only), and shooters without a result on every Stage are left out.
- Added: `Result card`. One match as a picture: Division %, place in the Division, in the Class and overall, every Stage and the hits. `Download picture` saves a PNG, `Copy picture` puts it on the clipboard. The picture is made in your browser and is not uploaded.

## 0.4.3 – One button for the whole calendar (2026-12-26)

- Changed: one button, `Add all to calendar`, replaces the 📅 on every row and the old file button. It downloads one file with all your entries; open it once and they are all added. For Google Calendar, a link opens its import page.
- Added: nothing is added twice. The script remembers what went into the file: those rows show ✓, and the next file holds only what is new or changed. The button says what it will do, e.g. `Add 1 new + Update 1 changed in calendar`.
- Added: if your squad, time or Division changes, the row says `changed` and the update carries the same event id, so calendars that follow the standard replace the old event. If you withdraw, you are told which event to delete.
- Added: `Not added? Undo`, for when you did not open the file.
- What it remembers (match name, Division, date, a fingerprint) stays in this browser.

## 0.4.2 – What your mistakes cost, match story, saved results, calendar (2026-12-26)

**Results pages, `Personal trend`**

- Added: what the mistakes cost, e.g. `4 misses + 4 no-shoots cost 68.8 match pts: without them 18th, not 22nd. C and D hits cost 42.1.` The whole match is scored again with every miss an A, no penalties and the same times. Time Plus and IDPA show the seconds.
- Added: your place after every Stage, under the chart, in the order your squad shot, and the Stages that cost or won the most places. Everybody is compared on the same Stages; the last number is the official place.

**Dashboard**

- Added: your own result on every row of `Recent Events`, e.g. `Carry Optics | C  22 of 28 · 53.3%`. PractiScore results cannot be read in the background, so a match is saved when you open it.
- Added: `My results` below that list: Division % over time, all saved matches, `Export CSV`, `Backup` / `Restore`, `Delete all`, and a switch to stop saving. If you register under another name too, put it in `Also me`.
- Added: calendar. The 📅 on an upcoming event opens Google Calendar with the match, Division, squad and time filled in. `Calendar file (.ics)` downloads all entries at once for Apple Calendar, Outlook or an import. Weekday and AM / PM come from the squad name and the match hours. A squad time counts as two hours. Export again after a squad change.

**Privacy**

- Only results under the name of your PractiScore account (or `Also me`) are saved, never anybody else's. They stay in this browser.
- Your registration pages are still not stored. Their private address is not in the calendar entry.
- Nothing is sent anywhere, unless you click 📅 yourself: that opens Google Calendar with that one event.

## 0.4.1 – Dashboard: your Division and squad next to every upcoming event (2026-12-26)

- Added: on your Dashboard, every row under `Upcoming Events` shows the Division, Class and squad you registered with, e.g. `Production | B  Sunday 11:30 · Squad 11`. They sit in the middle of the row and line up in columns. Several entries in the same match can now be told apart without opening them.
- How it works: the script reads your own registration pages on practiscore.com in the background, read-only. Only the Division, Class and squad are used, and nothing is stored or sent.
- Changed: `@match` adds `/dashboard*`. Tampermonkey will ask you to confirm this update.

## 0.4.0 – Rebuilt from the ground up (2026-12-26)

Same features and layout, new engine.

**Faster**

- Stage heat map, Personal trend and What if open instantly. Stage scores are now read from the data already in the page; 0.3.6 opened every Stage in a hidden page (about 5–10 s each).
- The panel stays in place when you switch Division, Class or Stage. It no longer disappears and gets rebuilt.
- The script listens to the results table only, not to the whole page.

**Correct**

- What if starts from the official match result and adds your change, so without edits every rank matches the site. Match-level penalties are kept.
- What if scores against your whole Division even when a Class is selected, and shows your Overall, Division and Class rank at the same time.
- What if can fill in a Stage you did not shoot.
- Start Stage is detected from the score time stamps, so the Stage columns follow the real order of the squad. You can still pick it by hand.
- Fixed: filters match exactly. Class `M` no longer lists `GM`, and `Senior` no longer lists `Super Senior` (site behavior).
- Fixed: after picking a Class and then a Division, other Classes stayed empty (site behavior).
- Fixed: on Time Plus, `%` changed when the slider or the search box hid the winner.
- Fixed: Personal trend mixed up the Divisions of a Steel Challenge shooter with several entries.
- Fixed: shooters with a DQ or a missing Stage no longer lower the averages.
- Fixed: `Reset` cleared only one of several active filters. It now also clears the search box and the What if edits.
- Fixed: both % handles could get stuck at one end.
- Fixed: your highlighted row lost its data bar.
- Fixed: on the squadding page, a lone IDPA class such as `MM` was read as a Division.

**Easier to read**

- The panel now fits phones.
- The heat map keeps names, header and averages in view while you scroll, and uses one color (white to blue) that also works with color blindness.
- A short line next to the tabs says what 100% means, e.g. `100% = Carry Optics Stage winner`.
- `I am` finds names in any word order, and your row stays visible below the Top 40.
- Chips, tabs, the % slider and the heat map work with the keyboard and screen readers.

**Notes**

- The heat map has no `Reload` button any more: the data is already in the page.
- If a page does not carry the match data, the table tools still work and the Stage tabs say so.
- Settings from 0.3.x are kept.
- No new permissions and no new sites. Still no third-party requests.

## 0.3.6 – Non-USPSA matches: Time Plus, Steel Challenge, Hit Factor (2026-11-12)

- Fixed: Time Plus style matches (3-gun, 2-gun, night shoots, falling steel). Stage views have no `Final`, only `Time`; `What if` said there was no data and the heat map / trend showed 0%. The first `Time` column (time incl. penalties) is now the Stage result.
- Added: `What if` for Steel Challenge (SCSA). Change a Stage time and see the new total and rank (lower total wins).
- Fixed: Steel Challenge shooters entered in several Divisions were merged into one. Division is now part of the shooter key, and duplicate names show their Division (e.g. `Name · RFPO`).
- Fixed: Steel Challenge member numbers are read from the `USPSA#` column.
- Fixed: the match type badge showed the club name too; it now shows only the type.
- Changed: Stage cache bumped to `stage4` (rows now store Division); Stage data reloads once.

## 0.3.5 – What if (2026-11-12)

- Added: `What if` tab on results pages. Pick a shooter and a Stage, change points and time (or Final for Time Plus / IDPA), and see the new match rank, match %, match points and Stage rank instantly. Several Stages can be edited at once; edited Stages are marked `*`. `Clear edits` resets.
- HF matches are re-scored the real way: Stg Pts = HF / best HF × Stage max. If your new HF beats the Stage winner, everyone's points on that Stage are re-scaled.
- Time Plus / IDPA: total = sum of Stage Final, lower wins.
- Ranks are within the current filter; pick a Division to see your Division rank. A note appears if recomputed points differ from the official ones (e.g. DQ).
- Changed: Stage cache bumped to `stage3` (rows now store `Stg Pts`); Stage data reloads once.

## 0.3.4 – Registration page: same Division | Class tags as the squadding page (2026-10-09)

- Changed: on your registration page, names now show the colored `Division | Class` tag (e.g. `CO | C`) instead of the site's plain `Name - Division / Class` text. The original text is kept in the page (hidden), so nothing is lost.
- Tags dim along with names when a highlight is on, same as the squadding page.

## 0.3.3 – Squad tools on your registration page (2026-10-09)

- Added: the squad panel now also runs on your registration page (`practiscore.com/<match>/shooter/<id>`), where you pick your own squad. Same tools as the squadding page: summary, Division / Class chips with highlighting, squad suggestions, Friends, `Only squads with open slots`, watch (👁), and Division / Class mix bars.
- The squad you are in (the green box on that page) is marked `★ you` and counts as a friend.
- Squads are grouped by their section (e.g. match day vs. set-up day). The group name shows in the table, and suggestions are ranked within each group.
- No name tags on this page: it already prints `Name - Division / Class`.
- The script never selects a squad or clicks anything on the page.
- Changed: watched squads and the highlight are now stored per match, so they are shared between the squadding page and your registration page for the same match. Watches set on 0.3.1 / 0.3.2 need to be set again.
- Changed: `@match` adds `*/shooter/*`. Tampermonkey will ask you to confirm this update. `@description` updated.
- Note: unlike the squadding page, the registration page does not refresh itself, so a watch alert only appears when you reload it.

## 0.3.2 – Squadding: Division | Class tags back on names, matrix removed (2026-10-09)

- Added back: a small `Division | Class` tag right after every name (e.g. `CO | C`), colored by Division, so you can read it without hovering. Tags dim along with names when a highlight is on.
- Removed: the Division × Class matrix. Division and Class chips (with counts) still do the highlighting.
- The Squads table now uses the full panel width.
- `@description` updated.

## 0.3.1 – Squadding: friends, squad suggestions, open-slot watch, start Stage carry-over (2026-10-09)

- Changed: `I am` on the squadding page is replaced by `Friends`, a comma-separated list of names (include yourself). Friends get an outline on the page; their squads get a blue border and a ★ in the table. Saved in the browser.
- Added: with a Division / Class picked, a focus line shows how many shooters you compete with in this match.
- Added: squad suggestions. With a Division / Class picked, the top 3 squads with open slots are marked `#1`–`#3` (green, also `Pick #n` under the squad header). Score = same-Division shooters, then Class fit. Toggle `similar class` (within one class level) or `stronger shooters`. Friends add a small bonus.
- Added: `Only squads with open slots`. Dims full squads on the page and hides them from the table.
- Added: watch (👁) a full squad. When a slot opens, the tab title starts with `● Open slot:` and the panel shows a green alert. Works while the tab stays open (the site refreshes the page every minute).
- Added: start Stage carry-over. If your squad's name contains the start Stage (e.g. `Squad 3 - Start Stage 5`), it is remembered using `I am` from the results pages. On that match's results page, `Start Stage` is preset and labelled `(from squadding)`. Picking a Stage by hand overrides it; `Reset` goes back to it.
- Changed: in the squads table, click the squad name (not the whole row) to jump to it, so the 👁 button can sit in the row.

## 0.3.0 – New: squadding page analysis (2026-10-09)

- Added: runs on match squadding pages (`practiscore.com/<match>/squadding`) and reads each shooter's Division and Class from the name tooltip.
- Panel above the squads: shooter count, open slots, squad count.
- Division and Class chips with counts. Click to highlight those shooters; everyone else is dimmed. Division and Class can be combined.
- Division × Class matrix with totals. Click a cell to highlight that combination.
- Squads table: filled / capacity, Division mix bar, Class mix bar, match count when a highlight is on. Click a row to jump to that squad.
- Summary line under each squad header (e.g. `9/12 · LO 5 · CO 4`).
- "I am" is shared with the results pages. Your name gets an outline; your squad gets a border and a ★ in the table.
- The highlight survives the page's automatic one-minute refresh.
- Hide details / Show details collapses the panel. Reset clears the highlight.
- Changed: `@match` now includes `*/squadding`. `@description` updated. The results module exits early on non-results pages.

## 0.2.20 – One Reset for everything (2026-10-05)

- Removed: the old Reset button (it only reset the % range).
- Added: a new Reset button next to Hide charts. One click resets the % range, Division / Class / Category filters, Start Stage, the trend pick and the Top 40 / Show all toggle.
- Kept: I am, the Data bars / Hide empty cols checkboxes and the charts on/off state.
- Resetting Division / Class goes through the site's own dropdown, so the panel rebuilds after the page reloads the results.

## 0.2.19 – Trend: compare yourself against a group you are not in (2026-10-05)

- Added: when the current filter does not include you, Personal trend gets a "me (not in current filter)" option first, selected by default.
- Solid line: your Stage % as if you were in that group (your HF ÷ the group's best HF; Final for Time Plus). Dashed line: group average, same baseline.
- Your rows are loaded from the unfiltered Stage pages in hidden iframes (3 at a time, cached per tab), with progress shown.
- Chart axis extends past 100 if you beat the group's best.
- Changed: Stage cache key bumped to `stage2` (rows now store final). The old cache is ignored.
- Known limit: the Stage heat map has no row for you yet.
- Changed: all on-page text is English. Chinese text removed from the source. No behaviour change.

## 0.2.17 (2026-10-05)

- Start Stage setting.

## 0.2.15 (2026-10-05)

## 0.2.14 (2026-10-05)

- First release on Greasy Fork.
