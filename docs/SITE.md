# practiscore.com: what the script relies on, and the scoring interface

Verified read-only on live pages, 2026-12-26. No real names may be used in fixtures.

## 1. What a results page gives us  (`/results/<x>/<uuid>`)
Page globals (bare identifiers; may be `var` or `let`): `matchDef`, `scores`, `results`.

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
* A DQ'd shooter (`sh_dq` truthy) may be missing from results; the site appends them with rank "DQ", 0 / 0%.

`matchDef`: match_type, match_subtype, match_name, match_date, match_cats (Divisions), match_cls (Classes; the site SORTS IT IN PLACE alphabetically,
the raw inline <script> text still has the match's own low→high order), match_ctgs (JSON string), match_stages[] {stage_number, stage_name, stage_uuid,
stage_deleted?, stage_scoretype, stage_classifier, stage_classifiercode, stage_targets[{target_reqshots,target_deleted?}], stage_poppers},
match_shooters[] {sh_uid (== results.shooterId == scores.shtr), sh_uuid, sh_fn, sh_ln, sh_id (member #), sh_dvp, sh_grd (Class), sh_ctgs (JSON string or array), sh_pf, sh_sqd (squad no.), sh_dq?, sh_del?}.

`scores.match_scores[]` = {stage_number, stage_uuid, stage_stagescores:[{shtr, mod:"2026-09-13 13:36:28.428", ...}]}.
`mod` ordering gives the real shooting order (live check: squads 1-6 → 1-2-3-4-5-6, 2-3-4-5-6-1, …; squad 6 mostly 6-1-3-4-5-2; a few shooters deviate because of late edits).

## 2. How the site draws the table
* Selects `#resultLevel #divisionLevel #classLevel #categoryLevel`; options carry `index` and `key` attributes; index 0 = Match / "Combined" / "Classes" / "Categories".
* `updateTable()` (Stage or Division changed) replaces the whole innerHTML of `#mainResultsDiv` with a new `<table id="mainResultsTable">`, already filtered by Division AND Class AND Category, sorted by rank, then
  `DataTable({paging:false, ordering:false, info:false, fixedColumns:true, scrollX:true, scrollCollapse:true, destroy:true, scroller:true, initComplete: …filter()…})`.
* Class / Category change only runs `filter()`: column search + draw() (class is a *substring* search: "M" also matches "GM").
  Site bug: with Class C on, switch Division (table now contains only C rows), then clear Class → the other rows never come back.
* Division on: % and Pts are `percent`/`result` and rank; Division = Combined: the `*Combined` ones. Class/Category never change %, they hide rows.
* First column: `<td><a class="shooterLink" shooterId="UID">RANK-First Last</a></td>` + optional badge. FixedColumns 3 clones the first column into `.DTFC_Cloned`.
* changes are written to the URL (q_result, q_division, q_class, q_category) with pushState.

Columns: uspsa Match `Name,%,Pts,Time,% psbl,Div,Class,Cats,PF,Mem #,A,C,D,M,NPM,NS,Proc,Apen`; Stage `Name,%,Stg Pts,Pts,HF,Time,Div,Class,Cats,PF,Mem #,A…Apen` (Pts here = raw points: major 5/4/2, minor 5/3/1, −10 per M/NS/P).
timeplus Match `Name,Final,Pen,Div,Class,Cats,Mem #,<pens>,Time`; Stage the same with `Time` (= result) instead of Final and no % column.
scsa Match `Name,USPSA#,Class,Div,Time,%,1: name…`; Stage `…,Time,%,S1 raw…S5 raw`. idpa `Name,Final,PD,Bon,Pen,Raw,Div,Class,Cats,Mem #`.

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
Data bars, hide empty columns, "I am" (name fragment(s) or member #), type badge, Division/Class chips (click the active one to clear; Division in site order, Class strongest first by the match's own order, X last), % range slider (one track, two handles, keyboard), Reset (keeps I am, checkboxes, Hide charts), Hide/Show charts, tabs Rank + hits (Top 40 / Show all) / Stage heat map / Personal trend (★ Me when outside the filter) / What if, Start Stage. All UI text English. localStorage keys psplus_hideDivs (array of Division names, chosen with Leave out, or written by the Android app, which then also sets window.psPlusDivs),me,bars,hideEmpty,tab,hideCharts,sqFriends,sqOpenOnly,sqMode,sqHide,sqWatch:<slug>,squadStart. No third-party requests, no page scripts changed, never clicks squad radios.

## 5. More facts found later (live, read-only)
* Every page sends `<meta name="viewport" content="width=device-width, initial-scale=1">`, so phones use the narrow layout.
* Hits: A+B+C+D+M+NPM equals the required shots for every shot row on Comstock Stages (479 of 479 checked).
* `stage_scoretype` seen in five USPSA matches: `Comstock`, `Comstock2`, `Virginia`. No Fixed Time Stage was found, so its shape in `scores` and `results` (Time 0? HF?) is unknown.
* `ts` in `scores` packs the hits per target: 2 = 2A, 257 = A+C, 512 = 2C, 4097 = A+D, 4352 = C+D (inferred; the miss and no-shoot bits are not decoded).
* Withdrawn shooters have `sh_del` and are missing from `results`; the site's own code does not filter `sh_del`.
* Opening one shooter hides `#mainResultsDiv` (inline style); our panel follows that.
* Dashboard (`/dashboard`, `/dashboard/home`): title `<account name> | Dashboard | PractiScore`; panels "Upcoming Events" (links `/<match>/shooter/<private id>`) and "Recent Events" (`tr[matchid]`, links `/results/new/<match id>`). Upcoming table sits in `.table-responsive`.
* Own registration page: `dt/dd` pairs Division and Class, own squad = `.alert-success > label.radio`, text "Match starts: Saturday, January 02, 2027 @ 8:30 AM Match ends: …". Squad names may hold weekday and time ("Squad Sunday 1:00 12").
* Can be fetched in the background, same origin: dashboard, registration, squadding, register, club, public profile, Find Events pages.
* CANNOT: `/results/*` and `/search/*` answer background requests with a Cloudflare check. Do not try to get round it; results are saved when the user opens them.
