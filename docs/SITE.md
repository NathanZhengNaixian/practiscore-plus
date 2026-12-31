# practiscore.com: what the script relies on, and the scoring interface

The site was redesigned in December 2026. Sections 1, 2 and 5 describe the new pages, verified read-only on 2026-12-31. No real names may be used in fixtures.

## 1. What a results page gives us  (`/results/<x>/<uuid>`)
`<script id="results-runtime-config" type="application/json">` holds `matchDefinition`, `matchScores`, `results` (called `matchDef`, `scores`, `results` below; the shapes did not change), `useLocalStorage`, `query` and more.
With `useLocalStorage: true` the data would come from elsewhere. Never seen; the script shows nothing then.

`results[level][i]`: level 0 = Match, 1..N = the Stages of `matchDef.match_stages` that are not `stage_deleted`, in order.
Row = `{shooterId, division, rank, percent, result, rankCombined, percentCombined, resultCombined, details}`.
Numbers are mostly STRINGS ("100.00", "577.9870"); rank/rankCombined are numbers.
* `rank/percent/result` = inside the shooter's Division. `*Combined` = whole field.
* uspsa_p: result = match points (Match) / stage points (Stage). details: Match {A,C,D,M,NPM,NS,P,Apen,TotalTime}, Stage {A,C,D,M,...,Time,HF}
* timeplus: result = Final time (lower wins). details Match {Time, Pen?, Bon?}; Stage {Time, "<penalty name>": secs...}. Real rows:
  `{"division":"2 Gun","rank":6,"percent":"62.05","result":"344.74","percentCombined":"62.05","rankCombined":9,"resultCombined":"344.74","details":{"Pen":"80.00","Time":"264.74"}}`
* sc / scsa: result = time (lower wins). Stage details {S1:"⊗ 5.28",S2:"3.86",...,Time}. One person who enters 2 Divisions has 2 different shooterIds. Real row:
  `{"division":"CO","rank":1,"percent":"100.00","result":"61.82","percentCombined":"60.45","rankCombined":19,"resultCombined":"61.82","details":{"Time":"61.82"}}`
* idpa: result = Final (lower wins), details {PD, Time, Pen?, Bon?}. timeplus_p: result = points (higher wins), details {Time, Final}.
* `percent` semantics everywhere: 100 = best in scope.
* A DQ'd shooter (`sh_dq` truthy) may be missing from results; the classic view appends them with rank "DQ", 0 / 0%.

`matchDef`: match_type, match_subtype, match_name, match_date, match_cats (Divisions), match_cls (Classes, in the match's own low→high order), match_ctgs (JSON string), match_stages[] {stage_number, stage_name, stage_uuid,
stage_deleted?, stage_scoretype, stage_classifier, stage_classifiercode, stage_targets[{target_reqshots,target_deleted?}], stage_poppers},
match_shooters[] {sh_uid (== results.shooterId == scores.shtr), sh_uuid, sh_fn, sh_ln, sh_id (member #), sh_dvp, sh_grd (Class), sh_ctgs (JSON string or array), sh_pf, sh_sqd (squad no.), sh_dq?, sh_del?}.

`scores.match_scores[]` = {stage_number, stage_uuid, stage_stagescores:[{shtr, mod:"2026-09-13 13:36:28.428", ...}]}.
`mod` ordering gives the real shooting order (live check: squads 1-6 → 1-2-3-4-5-6, 2-3-4-5-6-1, …; squad 6 mostly 6-1-3-4-5-2; a few shooters deviate because of late edits).

## 2. How the site shows the results
Bootstrap 5 with `data-bs-theme`, a Vite bundle, no jQuery and no DataTables. Both views sit in `#resultsBaseHolder > article.results-workspace > header.results-masthead (.results-masthead__meta > span = "USPSA") + #resultPanel`.

New view (default), everything in `.rxa`:
* `nav.rs-tabs a.rxa-viewtab[data-view]` (`.is-selected`), `.rxa-toolbar`, `.rxa-stage`. These three elements stay; their content is made anew after every choice. An element put between toolbar and stage survives.
* Toolbar, on every tab: `.rxa-division-pills button[data-division]`, selects `.rxa-division-select .rxa-class-input .rxa-category-input .rxa-power-input` (value `all` or the name). It writes `GM` for the Class `G` too, the data does not.
* Only on the tab `leaderboard`: `.rxa-board-stage-select` (value `match` or the Stage's uuid), rows `tr.rxa-board-row[data-shooter]`, 50 at a time.
* Set a select and dispatch `change`: the site draws at once. After a Stage it moves the focus to its own select.
* URL: `rx_division`, `rx_class`, `rx_boardstage`.

Classic view (`?resultsExperience=1`): selects `#resultLevel #divisionLevel #classLevel #categoryLevel` (index 0 = Match / Combined / Classes / Categories; `key` = text; Classes sorted by name), table `#mainResultsTable` in `#mainResultsDiv`, rows `tr[data-rx-row-shooter]`, columns Rank, Name, %, Pts, Time, Div, Class.

A Class or Category never changes %, it hides rows. Division on: numbers inside the Division; off: the `*Combined` ones.

## 3. Scoring modules (`src/`), plain function declarations, concatenated into ONE unminified IIFE userscript
`core.js`, `model.js` are pure enough to load in Node: test/load.js concatenates them and exports the functions.

### model.js (no DOM)
```
buildModel(matchDef, scores, results) -> model | null
 model = { type, sub, lower /*true: smaller result wins*/, additive /*match result = sum of stage results*/,
   stages:[{level, n, name, code, uuid}],                     // level = index into results
   shooters: Map(id -> {id,name,mem,div,cls,cats:[…],pf,squad,dq}),
   rows: [ level -> Map(id -> row) ] }
 row = { id, pctDiv, pctAll, resDiv, resAll, rankDiv, rankAll (null if DQ/absent), hf, time, pts /*raw points, hf sports*/, hits:{A,B,C,D,M,NS,NPM,Proc}, shot:boolean }
withoutDivisions(matchDef, results, Set of Divisions) -> results | null   // the *Combined numbers as if nobody had shot them; hit factor matches only
pctOf(row, div)  resOf(row, div)  rankOf(row, div)           // div '' = whole field
inScope(shooter, {div, cls, cat}) -> boolean                 // exact match, '' = any
squadOrder(model, scores, squad) -> number[] | null           // majority real order of Stage levels for that squad (≥3 shooters with a full set or all of a smaller squad, and > 50% agree on the FIRST stage); else null
shotOrder(model, order|null, startLevel|null) -> stage[]      // startLevel picked by the user → rotate numeric order; else order; else numeric
stagePct(model, id, level, div) -> number|null                // null when not shot. If the shooter is not in `div`: scaled against that Division's best on the Stage (hf/bestHf, or best/time)
averages(model, ids, div) -> (number|null)[] per stage        // DQ and not-shot excluded
mistakeCost(model, id, scope) -> {mode, count|seconds, points, hits, before, after} | null   // all misses/penalties removed at once, through whatIf
rankStory(model, id, scope, stages) -> (number|null)[]       // place after every Stage, everybody on the same Stages
timeOrPoints(model, id, scope, count=5) -> {mode, gap, time, hits, untimed:[stage], list:[{id, rank, gap, time, hits}]} | {why:'missed'|'scoring'|'above', stages} | null   // the shooters right above; time + hits = official gap; positive = they are better. untimed = Stages where nobody has a time: their whole gap is hits. why = cannot be split
whatIfMode(model) -> 'hf' | 'time' | null
whatIf(model, id, edits, {div, cls, cat}) -> { before:{rank,pct,total}, after:{rank,pct,total}, n, list:[{id,name,rank,was,total,pct}], stage:{level:{before:{pct,rank}, after:{pct,rank}, n}} }
   edits = {level: {pts,time} | {final}}
```
What-if rules
* Everybody's baseline = the OFFICIAL match result and order (Division values when div is set, Combined otherwise); an edit adds a delta, so with no edits before == after == official rank among the people in scope.
* hf: stage max points M = the Stage winner's official stage points in the scoring group (whole Division, or whole field — never only the Class subset). New HF = pts/time. If the edit changes the group's best HF, every other shooter's points on that Stage scale by oldBest/newBest. If the shooter WAS the unique best and gets worse, the others scale up.
* time: delta = newFinal − oldFinal. Lower wins. Shooters whom the official order puts below someone with a larger total (incomplete / DNF) stay below the complete ones.
* rank/n/list count only the people in scope (div+cls+cat, no DQ); pct is relative to the best of the whole scoring group.

## 4. Behaviour that must survive (from 0.3.6)
`bars` and `hideEmpty` may still be stored in old installs; nothing reads them.
"I am" (name fragment(s) or member #), type badge, Division/Class chips (click the active one to clear; Division in site order, Class strongest first by the match's own order, X last), % range slider (one track, two handles, keyboard), Reset (keeps I am, Hide charts), Hide/Show charts, tabs Rank + hits (Top 40 / Show all) / Stage heat map / Personal trend (★ Me when outside the filter) / What if, Start Stage. All UI text English. localStorage keys psplus_hideAds (false = show them), lastSquads ([{name, date, last}], read by the Android app), hideDivs (array of Division names, chosen with Leave out, or written by the Android app, which then also sets window.psPlusDivs),me,tab,hideCharts,sqFriends,sqOpenOnly,sqMode,sqHide,sqWatch:<slug>,squadStart. No third-party requests, no page scripts changed, never clicks squad radios.

## 5. More facts found later (live, read-only)
* Every page sends `<meta name="viewport" content="width=device-width, initial-scale=1">`, so phones use the narrow layout.
* Hits: A+B+C+D+M+NPM equals the required shots for every shot row on Comstock Stages (479 of 479 checked).
* `stage_scoretype` seen in five USPSA matches: `Comstock`, `Comstock2`, `Virginia`. No Fixed Time Stage was found, so its shape in `scores` and `results` (Time 0? HF?) is unknown.
* `ts` in `scores` packs the hits per target: 2 = 2A, 257 = A+C, 512 = 2C, 4097 = A+D, 4352 = C+D (inferred; the miss and no-shoot bits are not decoded).
* Withdrawn shooters have `sh_del` and are missing from `results`; the site's own code does not filter `sh_del`.
* Classic view: opening one shooter hides `#mainResultsDiv` (inline style); our panel follows that.
* Dashboard (`/dashboard`, `/dashboard/home`): title `<account name> | Dashboard | PractiScore`; `.card > .card-header h2` "Upcoming Events" (links `/<match>/shooter/<private id>`) and "Recent Events" (`#matchesTable`, links `/results/new/<match id>`). Tables sit in `.table-responsive`, dates are YYYY-MM-DD.
* Own registration page: `dt/dd` pairs in `dl#info` (Match starts: "Saturday, January 02, 2027 @ 8:30 AM") and `dl#shooterInfo` (Division, Class). Squads: `form#squad-form .alert > label > input[name="squad"] + span > .fw-semibold` "Squad Sunday 1:00 12", `[data-open-spots]` "2 open spots"; own squad = `.alert-success`. Shooters in `.squadList li` "Name - Division / Class".
* Squadding page: `article.squadBox > .ps-squad-box__header h3` "Sunday 1:00 12" (without "Squad", which the registration page has), slots `.ps-squad-spot` with `small.ps-squad-detail` "Open / U", or the text "Empty". `squadLabel()` makes both names the same, so a watched squad is found on both pages.
* Gear menu on every page: `#pageSettings .card-body` (theme color, text size).
* Ads: `.ps-sponsor-ad-slot` (banner) and an inline background on `.ps-shell-content-row`, both from `practiscore-sponsors.s3.amazonaws.com`; `[id^="div-gpt-ad"]`; `#trusted-gun-exchange-container`; "Community Feed" on the Dashboard = one iframe from pewcentric.com.
* Can be fetched in the background, same origin: dashboard, registration, squadding, register, club, public profile, Find Events pages.
* CANNOT: `/results/*` and `/search/*` answer background requests with a Cloudflare check. Do not try to get round it; results are saved when the user opens them.
