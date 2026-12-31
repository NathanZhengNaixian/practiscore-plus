// ---------- Match model: everything is computed from the data the page already holds ----------
// results[0] = Match, results[1..N] = the Stages that are not deleted. No DOM and no network here.
const LOWER_WINS = { timeplus: true, idpa: true, sc: true, scsa: true, uspsa_p: false, timeplus_p: false };

function toNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function parseCats(v) {
  let list = v;
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return [];
    try { list = JSON.parse(s); } catch (e) { list = s.replace(/[[\]"]/g, '').split(','); }
  }
  return Array.isArray(list) ? list.map((x) => String(x).trim()).filter(Boolean) : [];
}

function buildModel(matchDef, scores, results) {
  try {
    if (!matchDef || !Array.isArray(results) || !Array.isArray(results[0]) || !Array.isArray(matchDef.match_shooters)) return null;
    const type = String(matchDef.match_type || '');
    const shooters = new Map();
    matchDef.match_shooters.forEach((s) => {
      if (!s || s.sh_uid == null) return;
      const alias = matchDef.match_subtype === 'sass' && s.sh_al;
      shooters.set(String(s.sh_uid), {
        id: String(s.sh_uid),
        name: String(alias || `${s.sh_fn || ''} ${s.sh_ln || ''}`).replace(/\s+/g, ' ').trim(),
        mem: String(s.sh_id || '').trim(),
        div: String(s.sh_dvp || ''),
        cls: String(s.sh_grd || ''),
        cats: parseCats(s.sh_ctgs),
        pf: String(s.sh_pf || '').toUpperCase(),
        squad: s.sh_sqd == null ? '' : String(s.sh_sqd),
        dq: !!s.sh_dq,
        deleted: !!s.sh_del,
      });
    });

    const stages = [];
    let level = 0;
    (matchDef.match_stages || []).forEach((st) => {
      if (!st || st.stage_deleted) return; // deleted Stages have no entry in results
      level += 1;
      if (!Array.isArray(results[level])) return;
      stages.push({
        level,
        n: st.stage_number || level,
        name: String(st.stage_name || ''),
        code: st.stage_classifier ? String(st.stage_classifiercode || '') : '',
        uuid: st.stage_uuid,
        chrono: /chrono/i.test(st.stage_scoretype || ''),
      });
    });

    const lower = type in LOWER_WINS ? LOWER_WINS[type] : inferLower(results[0]);
    const rows = [];
    [{ level: 0 }].concat(stages).forEach((st) => {
      rows[st.level] = readLevel(results[st.level], shooters, lower, st);
    });
    if (!rows[0].size) return null;
    const model = { type, sub: String(matchDef.match_subtype || ''), lower, stages, shooters, rows, additive: false, cache: new Map() };
    model.additive = isAdditive(model);
    return model;
  } catch (e) { return null; } // an unknown data shape must never break the page
}

// ---------- Divisions the user does not want to see ----------
// The page's results as if nobody had shot those Divisions. Only the numbers of the whole field change: on every
// Stage the best shooter left gets the full Stage points and everybody else moves up in proportion; what the match
// result has besides the Stages (penalties) stays. Numbers inside a Division are untouched.
// Only for hit factor matches; null when there is nothing to change.
function withoutDivisions(matchDef, results, gone) {
  if (!gone.size || !matchDef || matchDef.match_type !== 'uspsa_p') return null;
  const people = new Map(matchDef.match_shooters.filter(Boolean).map((s) => [String(s.sh_uid), s]));
  const kept = (r) => { const s = r && people.get(String(r.shooterId)); return !!s && !gone.has(String(s.sh_dvp || '')); };
  const counts = (r) => !people.get(String(r.shooterId)).sh_dq;
  const top = (list) => list.filter(counts).reduce((m, r) => Math.max(m, toNum(r.resultCombined)), 0);
  const more = new Map(); // shooter id -> points won on all Stages
  const level = (list, value) => { // new result, % and place of everybody left
    const now = list.map((r) => ({ r, old: toNum(r.rankCombined), v: value(r) }));
    const field = now.filter((x) => counts(x.r));
    const best = field.reduce((m, x) => Math.max(m, x.v), 0);
    const ahead = (a, b) => a.v > b.v + 1e-6 || (Math.abs(a.v - b.v) <= 1e-6 && a.old < b.old); // a tie stays a tie
    return now.map((x) => ({
      ...x.r,
      resultCombined: x.v.toFixed(4),
      percentCombined: (best > 0 ? (x.v / best) * 100 : 0).toFixed(2),
      rankCombined: counts(x.r) && x.old ? 1 + field.filter((y) => y.old && ahead(y, x)).length : x.r.rankCombined,
    })).sort((a, b) => toNum(a.rankCombined) - toNum(b.rankCombined));
  };
  const stages = results.slice(1).map((all) => {
    if (!Array.isArray(all)) return all; // a Stage without results
    const list = all.filter(kept);
    const [was, now] = [top(all.filter((r) => r && people.has(String(r.shooterId)))), top(list)];
    const scale = now > 0 ? was / now : 1;
    return level(list, (r) => {
      const old = toNum(r.resultCombined);
      const id = String(r.shooterId);
      more.set(id, (more.get(id) || 0) + old * (scale - 1));
      return old * scale;
    });
  });
  // An official total of 0 stays 0: how far below 0 the penalties went is not known
  const total = (r) => { const old = toNum(r.resultCombined); return old > 0 ? Math.max(0, old + (more.get(String(r.shooterId)) || 0)) : 0; };
  return [level(results[0].filter(kept), total), ...stages];
}

// Unknown sports: does the winner have the smaller result?
function inferLower(rows) {
  const ranked = (rows || []).filter((r) => r && toNum(r.rankCombined) > 0 && toNum(r.resultCombined) > 0)
    .sort((a, b) => toNum(a.rankCombined) - toNum(b.rankCombined));
  const best = ranked.length ? toNum(ranked[0].resultCombined) : 0;
  return ranked.filter((r) => toNum(r.resultCombined) > best).length * 2 > ranked.length - 1; // most, not all: someone may have missed a Stage
}

const given = (v) => (v == null || v === '' ? NaN : toNum(v)); // NaN = the site gave no value

function readLevel(list, shooters, lower, stage) {
  const out = new Map();
  (list || []).forEach((r) => {
    const id = r && String(r.shooterId);
    const s = shooters.get(id);
    if (!s) return;
    const d = r.details || {};
    const hits = {
      A: toNum(d.A), B: toNum(d.B), C: toNum(d.C), D: toNum(d.D), M: toNum(d.M), NS: toNum(d.NS), NPM: toNum(d.NPM), Proc: toNum(d.P != null ? d.P : d.Proc),
    };
    const resAll = toNum(r.resultCombined != null ? r.resultCombined : r.result);
    const resDiv = toNum(r.result != null ? r.result : r.resultCombined);
    const hf = toNum(d.HF);
    const time = toNum(d.Time != null ? d.Time : d.TotalTime);
    const shot = !stage.chrono && (time > 0 || hf > 0 || resAll > 0 || Object.values(hits).some((n) => n > 0));
    out.set(id, {
      id,
      pctDiv: given(r.percent),
      pctAll: given(r.percentCombined),
      resDiv,
      resAll,
      rankDiv: s.dq ? null : toNum(r.rank) || null,
      rankAll: s.dq ? null : toNum(r.rankCombined) || null,
      hf,
      time,
      pts: rawPoints(s, hits, hf, time),
      hits,
      extra: penaltyText(d),
      shot,
    });
  });
  fillPercents(out, shooters, lower);
  shooters.forEach((s) => { // the site lists DQs that are missing from the results
    if (s.dq && !out.has(s.id)) {
      out.set(s.id, {
        id: s.id, pctDiv: 0, pctAll: 0, resDiv: 0, resAll: 0, rankDiv: null, rankAll: null, hf: 0, time: 0, pts: 0,
        hits: { A: 0, B: 0, C: 0, D: 0, M: 0, NS: 0, NPM: 0, Proc: 0 }, extra: '', shot: false,
      });
    }
  });
  return out;
}

// Time sports: "PD 12 · Pen 5.00", or on a Time Plus Stage every penalty by name
function penaltyText(d) {
  return Object.keys(d).filter((k) => !/^(Total)?Time$|^Final$|^HF$|^S\d+$/i.test(k) && toNum(d[k]) > 0)
    .slice(0, 4).map((k) => `${k} ${d[k]}`).join(' · ');
}

// Value of every hit, before penalties
function hitPoints(s, h) {
  const major = s.pf === 'MAJOR';
  return 5 * h.A + (major ? 4 : 3) * (h.B + h.C) + (major ? 2 : 1) * h.D;
}
function rawPoints(s, h, hf, time) {
  if (hf > 0 && time > 0) return Math.round(hf * time); // also right when extra penalties apply
  return Math.max(0, hitPoints(s, h) - 10 * (h.M + h.NS + h.Proc));
}

// Derive % only where the site did not give one
function fillPercents(map, shooters, lower) {
  const rows = [...map.values()];
  if (!rows.some((r) => Number.isNaN(r.pctDiv) || Number.isNaN(r.pctAll))) return;
  const best = {};
  const better = (key, v) => {
    if (v > 0 && (!(key in best) || (lower ? v < best[key] : v > best[key]))) best[key] = v;
  };
  rows.forEach((r) => {
    const s = shooters.get(r.id);
    if (s.dq) return;
    better('all', r.resAll);
    better('div:' + s.div, r.resDiv);
  });
  const pct = (v, b) => (v > 0 && b > 0 ? (lower ? b / v : v / b) * 100 : 0);
  rows.forEach((r) => {
    if (Number.isNaN(r.pctAll)) r.pctAll = pct(r.resAll, best.all);
    if (Number.isNaN(r.pctDiv)) r.pctDiv = pct(r.resDiv, best['div:' + shooters.get(r.id).div]);
  });
}

function isAdditive(model) {
  let ok = 0;
  let all = 0;
  model.rows[0].forEach((r) => {
    if (!r.shot || model.shooters.get(r.id).dq) return;
    const sum = model.stages.reduce((t, st) => t + ((model.rows[st.level].get(r.id) || {}).resAll || 0), 0);
    all += 1;
    if (Math.abs(sum - r.resAll) <= 0.02 * (model.stages.length + 1)) ok += 1;
  });
  return all > 0 && ok / all >= 0.5;
}

// div '' = the whole field
const pctOf = (row, div) => (div ? row.pctDiv : row.pctAll);
const resOf = (row, div) => (div ? row.resDiv : row.resAll);
const rankOf = (row, div) => (div ? row.rankDiv : row.rankAll);

function inScope(s, scope) {
  const { div = '', cls = '', cat = '' } = scope || {};
  return (!div || s.div === div) && (!cls || s.cls === cls) && (!cat || s.cats.includes(cat));
}

function cached(model, key, make) {
  if (!model.cache.has(key)) model.cache.set(key, make());
  return model.cache.get(key);
}

// Best values of one Division (or the whole field) on one Stage
function stageBest(model, level, div) {
  return cached(model, `best|${level}|${div}`, () => {
    const best = { hf: 0, time: 0, pct: 0 };
    model.rows[level].forEach((r) => {
      const s = model.shooters.get(r.id);
      if (!r.shot || s.dq || (div && s.div !== div)) return;
      best.hf = Math.max(best.hf, r.hf);
      best.pct = Math.max(best.pct, r.pctAll);
      if (r.resAll > 0 && (!best.time || r.resAll < best.time)) best.time = r.resAll;
    });
    return best;
  });
}

function stagePct(model, id, level, div) {
  const r = model.rows[level] && model.rows[level].get(id);
  if (!r || !r.shot) return null;
  if (!div || model.shooters.get(id).div === div) return pctOf(r, div);
  // Someone from another Division: scale against this Division's best, so it can pass 100
  const best = stageBest(model, level, div);
  if (best.hf > 0) return (r.hf / best.hf) * 100;
  if (model.lower) return best.time > 0 && r.resAll > 0 ? (best.time / r.resAll) * 100 : null;
  return best.pct > 0 ? (r.pctAll / best.pct) * 100 : null;
}

function averages(model, ids, div) {
  return model.stages.map((st) => {
    let sum = 0;
    let n = 0;
    ids.forEach((id) => {
      const s = model.shooters.get(id);
      const v = s && !s.dq ? stagePct(model, id, st.level, div) : null;
      if (v !== null) { sum += v; n += 1; }
    });
    return n ? sum / n : null;
  });
}

// ---------- Real shooting order, from the time stamps of the scores ----------
function timeline(model, scores) {
  return cached(model, 'timeline', () => {
    const levelOf = new Map(model.stages.filter((st) => !st.chrono).map((st) => [st.uuid, st.level]));
    const byShooter = new Map();
    ((scores && scores.match_scores) || []).forEach((st) => {
      const level = levelOf.get(st.stage_uuid);
      if (level === undefined) return;
      (st.stage_stagescores || []).forEach((x) => {
        const id = String(x.shtr);
        if (!x.mod || !model.shooters.has(id)) return;
        if (!byShooter.has(id)) byShooter.set(id, []);
        const list = byShooter.get(id);
        if (!list.some((y) => y[1] === level)) list.push([String(x.mod), level]); // a double entry counts once
      });
    });
    const squads = new Map();
    model.shooters.forEach((s) => {
      const list = byShooter.get(s.id);
      if (!list || !s.squad) return;
      if (!squads.has(s.squad)) squads.set(s.squad, { size: 0, full: [] });
      const q = squads.get(s.squad);
      q.size += 1;
      if (list.length === levelOf.size) q.full.push(list.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((x) => x[1]));
    });
    return squads;
  });
}

function mostCommon(list) {
  const count = new Map();
  let top = null;
  list.forEach((k) => {
    count.set(k, (count.get(k) || 0) + 1);
    if (top === null || count.get(k) > count.get(top)) top = k;
  });
  return { key: top, n: top === null ? 0 : count.get(top) };
}

// A late score edit moves one shooter's time stamp, so the squad decides by majority
function squadOrder(model, scores, squad) {
  const q = timeline(model, scores).get(String(squad));
  if (!q || !q.full.length || (q.full.length < 3 && q.full.length < q.size)) return null;
  const first = mostCommon(q.full.map((o) => o[0]));
  if (first.n * 2 <= q.full.length) return null;
  return mostCommon(q.full.filter((o) => o[0] === first.key).map((o) => o.join(','))).key.split(',').map(Number);
}

function shotOrder(model, order, startLevel) {
  const list = model.stages;
  if (order && order.length && (startLevel == null || order[0] === startLevel)) {
    const seq = order.map((l) => list.find((st) => st.level === l)).filter(Boolean);
    return seq.concat(list.filter((st) => !seq.includes(st)));
  }
  const i = startLevel == null ? 0 : list.findIndex((st) => st.level === startLevel);
  return i > 0 ? list.slice(i).concat(list.slice(0, i)) : list.slice();
}

// ---------- What if ----------
function whatIfMode(model) {
  if (model.official) return whatIfMode(model.official); // Divisions left out: the match is still scored the same way
  // Results can be posted during the match: skip Stages nobody has shot yet
  const scored = model.stages.filter((st) => !st.chrono && [...model.rows[st.level].values()].some((r) => r.shot));
  const every = (test) => scored.length > 0 && scored.every((st) => [...model.rows[st.level].values()].some(test));
  if (model.lower) return every((r) => r.resAll > 0) ? 'time' : null;
  return every((r) => r.hf > 0 && r.resAll > 0) ? 'hf' : null;
}

// Starts from the official match result and adds the change of every edited Stage. Without edits the
// ranks are therefore the official ones, and match-level penalties are kept.
function whatIf(model, id, edits, scope) {
  const mode = whatIfMode(model);
  const div = (scope && scope.div) || '';
  const me = model.shooters.get(id);
  if (!mode || !me || me.dq || !model.rows[0].has(id) || (div && me.div !== div)) return null;

  // Scoring group: the whole Division or the whole field. A Class filter only decides who is listed.
  const group = [];
  model.rows[0].forEach((r) => {
    const s = model.shooters.get(r.id);
    if (s.dq || (div && s.div !== div)) return;
    group.push({ id: r.id, name: s.name, div: s.div, old: resOf(r, div), delta: 0, pct0: pctOf(r, div), rank0: rankOf(r, div) || Infinity, last: false });
  });
  const byRank = (a, b) => a.rank0 - b.rank0 || (model.lower ? a.old - b.old : b.old - a.old);
  group.sort(byRank);
  if (model.lower) { // someone below a larger total has not finished the match: keep them last
    let max = 0;
    group.forEach((x) => { if (x.old < max - 0.005 || !(x.old > 0)) x.last = true; else max = Math.max(max, x.old); });
  }
  group.forEach((x, i) => { x.i = i; });
  const byId = new Map(group.map((x) => [x.id, x]));

  const stage = {};
  model.stages.forEach((st) => {
    const e = edits && edits[st.level];
    if (!e || st.chrono) return;
    const had = model.rows[st.level].get(id);
    const mine = had && had.shot ? had : null; // a Stage that was not shot can be filled in too
    const rows = group.map((x) => model.rows[st.level].get(x.id)).filter((r) => r && r.shot);
    const val = mode === 'hf' ? (r) => r.hf : (r) => r.resAll;
    const others = rows.filter((r) => r.id !== id);
    const top = (list) => list.reduce((b, v) => (v > 0 && (!b || (model.lower ? v < b : v > b)) ? v : b), 0);
    let now;
    if (mode === 'hf') {
      if (!(e.pts >= 0) || !(e.time > 0) || !Number.isFinite(e.pts / e.time) || e.time === Infinity) return;
      now = Math.round((e.pts / e.time) * 1e4) / 1e4; // official hit factors have 4 decimals
    } else {
      if (!(e.final > 0) || e.final === Infinity) return;
      now = e.final;
    }
    const oldBest = top(rows.map(val));
    const newBest = top(others.map(val).concat(now));
    if (mode === 'hf') {
      const full = model.official ? [...model.official.rows[st.level].values()].filter((r) => !model.official.shooters.get(r.id).dq) : [];
      const max = Math.max(0, ...rows.map((r) => resOf(r, div)), ...full.map((r) => r.resAll)); // the Stage winner earns the Stage's full points
      byId.get(id).delta += (newBest > 0 ? (now / newBest) * max : 0) - (mine ? resOf(mine, div) : 0);
      if (oldBest > 0 && newBest > 0 && newBest !== oldBest) {
        others.forEach((r) => { byId.get(r.id).delta += resOf(r, div) * (oldBest / newBest - 1); });
      }
    } else {
      byId.get(id).delta += now - (mine ? mine.resAll : 0);
    }
    const pct = (v, b) => (v > 0 && b > 0 ? (model.lower ? b / v : v / b) * 100 : 0);
    const listed = others.filter((r) => inScope(model.shooters.get(r.id), scope));
    const rank = (v) => 1 + listed.filter((r) => val(r) > 0 && (model.lower ? val(r) < v : val(r) > v)).length;
    stage[st.level] = {
      before: mine ? { pct: pct(val(mine), oldBest), rank: rank(val(mine)) } : null,
      after: { pct: pct(now, newBest), rank: rank(now) },
      n: listed.length + 1,
    };
  });

  const edited = Object.keys(stage).length > 0;
  const self = byId.get(id);
  if (self.last && edited) { // every Stage has a time now: ranked with the finishers
    self.last = !model.stages.every((st) => st.chrono || stage[st.level] || (model.rows[st.level].get(id) || {}).shot);
  }
  group.forEach((x) => { x.total = Math.max(0, x.old + x.delta); });
  const after = edited
    ? group.slice().sort((a, b) => (a.last - b.last) || (model.lower ? a.total - b.total : b.total - a.total) || a.i - b.i)
    : group;
  const best = after.length ? after[0].total : 0;
  const pctNow = (x) => {
    if (!edited) return x.pct0;
    if (!(x.total > 0) || !(best > 0) || x.last) return 0;
    return (model.lower ? best / x.total : x.total / best) * 100;
  };
  const listed = (x) => x.id === id || inScope(model.shooters.get(x.id), scope);
  // Equal results share a rank, like on the site
  const ranks = (arr, same) => {
    const out = new Map();
    arr.forEach((x, i) => out.set(x.id, i && same(x, arr[i - 1]) ? out.get(arr[i - 1].id) : i + 1));
    return out;
  };
  const was = ranks(group.filter(listed), (x, y) => x.rank0 === y.rank0 && x.old === y.old);
  const shown = after.filter(listed);
  const now = edited ? ranks(shown, (x, y) => x.last === y.last && Math.abs(x.total - y.total) < 1e-9) : was;
  const list = shown.map((x) => ({ id: x.id, name: x.name, div: x.div, rank: now.get(x.id), was: was.get(x.id), total: x.total, pct: pctNow(x) }));
  const mineNow = list.find((x) => x.id === id);
  return {
    before: { rank: was.get(id), pct: self.pct0, total: self.old },
    after: { rank: mineNow.rank, pct: mineNow.pct, total: mineNow.total },
    n: list.length,
    list,
    stage,
  };
}

// ---------- What the mistakes cost ----------
// Scores the match again without them: every miss an A, no no-shoots, no procedurals, same times.
// Points and place come from whatIf(), all Stages at once (adding up places per Stage would be wrong).
// Returns null when the hits do not explain the official points (other penalties, odd scoring).
function mistakeCost(model, id, scope) {
  const mode = whatIfMode(model);
  const s = model.shooters.get(id);
  if (!mode || !s) return null;
  const rows = model.stages.map((st) => [st.level, model.rows[st.level].get(id)]).filter(([, r]) => r && r.shot);
  const clean = {}; // no misses, no-shoots, procedurals; or no added time
  if (mode === 'time') {
    if (!/^(timeplus|idpa)$/.test(model.type)) return null;
    let seconds = 0;
    for (const [level, r] of rows) {
      if (!(r.time > 0)) return null;
      const added = r.resAll - r.time;
      if (added > 0.005) { clean[level] = { final: r.time }; seconds += added; }
    }
    const m = model.rows[0].get(id);
    if (!m || !(m.time > 0) || Math.abs(m.resAll - m.time - seconds) > 0.05) return null; // the Stages must explain the match
    const w = whatIf(model, id, clean, scope);
    return w && { mode, seconds, before: w.before, after: w.after };
  }
  const allA = {}; // C and D count as A, mistakes stay
  const count = { M: 0, NS: 0, Proc: 0 };
  for (const [level, r] of rows) {
    const h = r.hits;
    const wrong = h.M + h.NS + h.Proc;
    const net = hitPoints(s, h) - 10 * wrong;
    if (Math.abs(Math.max(0, net) - r.pts) > 1.01 || !(r.time > 0)) return null;
    const perfect = 5 * (h.A + h.B + h.C + h.D);
    if (wrong) clean[level] = { pts: hitPoints(s, h) + 5 * h.M, time: r.time };
    if (perfect > hitPoints(s, h)) allA[level] = { pts: Math.max(0, perfect - 10 * wrong), time: r.time };
    Object.keys(count).forEach((k) => { count[k] += h[k]; });
  }
  const w = whatIf(model, id, clean, scope);
  const c = whatIf(model, id, allA, scope);
  return w && { mode, count, points: w.after.total - w.before.total, hits: c.after.total - c.before.total, before: w.before, after: w.after };
}

// ---------- Match story ----------
// Place after every Stage, in the given order, with everybody compared on the same Stages.
// null = this shooter has no result there (time sports: from there on).
function rankStory(model, id, scope, stages) {
  const div = (scope && scope.div) || '';
  const me = model.shooters.get(id);
  if (!me || me.dq || (div && me.div !== div)) return stages.map(() => null);
  const people = [...model.rows[0].keys()].filter((x) => { const s = model.shooters.get(x); return !s.dq && (x === id || inScope(s, scope)); });
  const total = new Map(people.map((x) => [x, 0]));
  const places = stages.map((st) => {
    people.forEach((x) => {
      const r = model.rows[st.level].get(x);
      total.set(x, total.get(x) + (r && r.shot ? resOf(r, div) : model.lower ? Infinity : 0));
    });
    const mine = total.get(id);
    const r = model.rows[st.level].get(id);
    if (!Number.isFinite(mine) || !r || !r.shot) return null;
    return 1 + people.filter((x) => (model.lower ? total.get(x) < mine - 1e-6 : total.get(x) > mine + 1e-6)).length;
  });
  return places;
}

// ---------- Time or points? ----------
// Splits the gap to the shooters right above into time and hits (points shot, with misses and penalties).
// Hit factor = points / time, so neither part stands alone: each is the mean of changing it first and changing
// it last. The two parts then add up to the official gap. Positive = they are better there.
// A Stage where nobody has a time (Fixed Time) can only differ in hits, so all of its official gap goes there.
// People without a result on every Stage, or whose gap the Stages do not explain, are left out.
// Returns null when there is nothing to say, { why, stages } when it cannot be split.
function timeOrPoints(model, id, scope, count = 5) {
  const div = (scope && scope.div) || '';
  const me = model.shooters.get(id);
  const match = model.rows[0].get(id);
  if (!/^(uspsa_p|timeplus|idpa)$/.test(model.type)) return null; // Steel Challenge is time only
  if (!me || me.dq || !match || !rankOf(match, div) || (div && me.div !== div)) return null;
  const above = [...model.rows[0].values()]
    .filter((r) => { const s = model.shooters.get(r.id); return !s.dq && inScope(s, scope) && rankOf(r, div) && rankOf(r, div) < rankOf(match, div); })
    .sort((a, b) => rankOf(b, div) - rankOf(a, div));
  if (!above.length) return null;

  const mode = model.lower ? 'time' : 'hf';
  const some = (st, test) => [...model.rows[st.level].values()].some(test);
  const shot = model.stages.filter((st) => !st.chrono && some(st, (r) => r.shot));
  const untimed = mode === 'hf' ? shot.filter((st) => !some(st, (r) => r.time > 0)) : [];
  const odd = shot.filter((st) => !untimed.includes(st) && !some(st, mode === 'hf' ? (r) => r.hf > 0 && r.time > 0 : (r) => r.time > 0));
  if (odd.length || !shot.length) return { why: 'scoring', stages: odd };
  const missed = shot.filter((st) => { const r = model.rows[st.level].get(id); return !r || !r.shot || !(r.time > 0 || untimed.includes(st)); });
  if (missed.length) return { why: 'missed', stages: missed };
  const stages = shot.map((st) => {
    const top = Math.max(0, ...[...model.rows[st.level].values()].filter((r) => !div || model.shooters.get(r.id).div === div).map((r) => resOf(r, div)));
    const { hf } = stageBest(model, st.level, div);
    return { level: st.level, untimed: untimed.includes(st), perHf: hf > 0 ? top / hf : 0 }; // match points for one hit factor
  });
  const split = (r) => {
    const gap = model.lower ? resOf(match, div) - resOf(r, div) : resOf(r, div) - resOf(match, div);
    let time = 0;
    let hits = 0;
    for (const { level, perHf, untimed: noTime } of stages) {
      const a = model.rows[level].get(id);
      const b = model.rows[level].get(r.id);
      if (!b || !b.shot || !(b.time > 0 || noTime)) return null;
      if (noTime) {
        hits += resOf(b, div) - resOf(a, div);
      } else if (mode === 'time') {
        time += a.time - b.time;
        hits += (a.resAll - a.time) - (b.resAll - b.time);
      } else {
        const [p, q] = [a.hf * a.time, b.hf * b.time]; // points, not rounded
        time += perHf * ((p + q) / 2) * (1 / b.time - 1 / a.time);
        hits += perHf * (q - p) * ((1 / a.time + 1 / b.time) / 2);
      }
    }
    if (Math.abs(time + hits - gap) > 0.02 * (stages.length + 1)) return null;
    return { id: r.id, rank: rankOf(r, div), gap, time, hits };
  };
  const list = above.map(split).filter(Boolean).slice(0, count).reverse();
  if (!list.length) return { why: 'above', stages: [] };
  const mean = (k) => list.reduce((n, x) => n + x[k], 0) / list.length;
  return { mode, list, untimed, gap: mean('gap'), time: mean('time'), hits: mean('hits') };
}
