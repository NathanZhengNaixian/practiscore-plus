'use strict';
/* Deterministic fixture generator. Every name, number and match below is invented.
 *   makeMatch({sport, shooters, stages, squads, seed}) -> { matchDef, scores, results, truth }
 *   makeSquadding({sport, shooters, squads, stages})   -> { title, squads:[{label, group, cap, mine, people:[{name,div,cls,title,text}]}] }
 * sport: 'uspsa' | 'idpa' | 'timeplus' | 'scsa' | 'hf'
 * `truth` is not on the real page. It says where the special cases are, so tests can assert on them.
 */

// ---------- seeded PRNG ----------
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seedStr) {
  let a = hash(seedStr);
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.weighted = (pairs) => { let x = f() * pairs.reduce((s, p) => s + p[1], 0); for (const [v, w] of pairs) { x -= w; if (x < 0) return v; } return pairs[pairs.length - 1][0]; };
  f.gauss = () => (f() + f() + f() + f() - 2) / 0.5774; // ~N(0,1), bounded
  f.uuid = () => { let s = ''; for (let i = 0; i < 32; i++) s += Math.floor(f() * 16).toString(16); return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20)}`; };
  return f;
}

// ---------- sport definitions ----------
// cls = the match's own order, low -> high (the site sorts it alphabetically in place)
const USPSA_CLS = [['U', 10], ['D', 12], ['C', 26], ['B', 22], ['A', 14], ['M', 11], ['GM', 5]];
const SKILL = { U: 0.45, D: 0.36, C: 0.49, B: 0.63, A: 0.76, M: 0.87, GM: 0.96, UN: 0.45, NV: 0.38, MM: 0.48, SS: 0.6, EX: 0.73, MA: 0.86, DM: 0.95, Novice: 0.42, Intermediate: 0.62, Expert: 0.85 };
const SPORTS = {
  uspsa: { type: 'uspsa_p', sub: 'uspsa', label: 'USPSA', name: 'Cedar Hollow USPSA Monthly', lower: false,
    div: [['Carry Optics', 34], ['Limited Optics', 27], ['Open', 13], ['PCC', 12], ['Limited', 8], ['Production', 4], ['Single Stack', 2]], cls: USPSA_CLS },
  hf: { type: 'uspsa_p', sub: 'hitfactor', label: 'HIT FACTOR', name: 'Cedar Hollow Outlaw Night', lower: false,
    div: [['Optics', 45], ['Irons', 25], ['Unlimited', 15], ['Long Gun', 15]], cls: [] },
  idpa: { type: 'idpa', sub: 'idpa', label: 'IDPA', name: 'Cedar Hollow IDPA Classic', lower: true,
    div: [['SSP', 26], ['ESP', 20], ['CO', 34], ['CCP', 12], ['PCC', 8]], cls: [['UN', 9], ['NV', 14], ['MM', 24], ['SS', 23], ['EX', 16], ['MA', 10], ['DM', 4]] },
  timeplus: { type: 'timeplus', sub: '', label: 'TIME PLUS', name: 'Cedar Hollow 2 Gun Challenge', lower: true,
    div: [['2 Gun', 50], ['Carry Optics', 25], ['Limited', 15], ['PCC', 10]], cls: [['Novice', 40], ['Intermediate', 40], ['Expert', 20]] },
  scsa: { type: 'sc', sub: 'scsa', label: 'SCSA', name: 'Cedar Hollow Steel Match', lower: true,
    div: [['CO', 26], ['LO', 14], ['OPN', 12], ['PROD', 6], ['RFRO', 22], ['PCCO', 12], ['RFPO', 8]], cls: USPSA_CLS },
};
const CTGS = ['Junior', 'Lady', 'Law Enforcement', 'Military', 'Senior', 'Super Senior'];
const TP_PENS = [['Miss', 5], ['Hit To Non-threat', 10], ['Procedural', 10], ['Failure to Engage', 15]];
const MINOR_ONLY = new Set(['Carry Optics', 'Limited Optics', 'PCC', 'Production', 'Optics', 'Long Gun']);

const FIRST = ['Alder', 'Brin', 'Casey', 'Dorian', 'Ellis', 'Farrah', 'Gale', 'Harlan', 'Indra', 'Joss', 'Kerrin', 'Lowell', 'Marlo', 'Nico', 'Orla', 'Perrin', 'Quill', 'Rowan', 'Selby', 'Tamsin', 'Ulric', 'Vesna', 'Wren', 'Xan', 'Yara', 'Zeke'];
const L1 = ['Tal', 'Brook', 'Quen', 'Mar', 'Dun', 'Vel', 'Thorn', 'Cald', 'Fen', 'Gris', 'Hob', 'Ister', 'Jun', 'Kest', 'Lor', 'Nev', 'Oth', 'Pell', 'Rusk', 'Stav', 'Wick', 'Yar'];
const L2 = ['vern', 'mire', 'dale', 'wick', 'sten', 'bury', 'grove', 'lock', 'worth', 'field', 'ric', 'ova', 'elli', 'mont', 'quist', 'der'];
const STAGE_NAMES = ['Hammer Down', 'Say "When" [Again]', 'Left & <i>Right</i>', "Miller's Crossing", 'Back \\ Forth', 'Can You Count (Short)', 'Window Shopping', 'No Shoot Alley', 'Long Way Home', 'Six Pack', 'Steel "n" Paper', 'Corner <Office>', 'Speed Trap', 'The Gauntlet', 'Porch Light', 'Last Call'];
const SC_NAMES = ['5 To Go', 'Showdown', 'Smoke & Hope', 'Outer Limits', 'Accelerator', 'The Pendulum', 'Speed Option', 'Roundabout'];

const f2 = (n) => n.toFixed(2);
const f4 = (n) => n.toFixed(4);
const pad = (n, w = 2) => String(n).padStart(w, '0');
const stamp = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(d.getUTCMilliseconds(), 3)}`; };

function makeMatch(opt) {
  const o = Object.assign({ sport: 'uspsa', shooters: 80, stages: 6 }, opt);
  const S = SPORTS[o.sport];
  if (!S) throw new Error('unknown sport ' + o.sport);
  if (o.shooters < 12) throw new Error('need at least 12 shooters');
  const nSq = o.squads || Math.max(2, Math.min(o.shooters >> 2, Math.round(o.shooters / 10)));
  const r = rng(`${o.sport}|${o.shooters}|${o.stages}|${nSq}|${o.seed || 1}`);
  const isHF = o.sport === 'uspsa' || o.sport === 'hf';

  // ----- Stages: one deleted Stage in the list, so list index != results level -----
  const delAt = Math.min(2, o.stages); // position (0-based) in match_stages
  const match_stages = [];
  for (let i = 0; i < o.stages + 1; i++) {
    const del = i === delAt;
    const k = i > delAt ? i - 1 : i;
    const pool = o.sport === 'scsa' ? SC_NAMES : STAGE_NAMES;
    const nm = del ? 'Scrapped <Rain> [x]' : pool[k % pool.length] + (k >= pool.length ? ' II' : '');
    const nT = r.int(4, 13);
    const targets = [];
    for (let t = 0; t < nT; t++) targets.push({ target_number: t + 1, target_reqshots: 2 });
    if (i % 3 === 1) targets.push({ target_number: nT + 1, target_reqshots: 2, target_deleted: true });
    const classifier = o.sport === 'uspsa' && i === o.stages;
    const st = { stage_number: i + 1, stage_name: nm, stage_uuid: r.uuid(), stage_scoretype: isHF ? 'Comstock' : 'Unlimited',
      stage_classifier: classifier, stage_classifiercode: classifier ? '99-99' : '', stage_targets: targets, stage_poppers: r.int(0, 5),
      stage_strings: o.sport === 'scsa' ? (nm.startsWith('Outer Limits') ? 4 : 5) : 1 };
    if (del) st.stage_deleted = true;
    match_stages.push(st);
  }
  const live = match_stages.filter((s) => !s.stage_deleted);
  const rounds = (s) => s.stage_targets.filter((t) => !t.target_deleted).reduce((a, t) => a + t.target_reqshots, 0) + s.stage_poppers;

  // ----- Shooters -----
  const nTwin = o.sport === 'scsa' ? Math.max(2, Math.round(o.shooters * 0.08)) : 0; // same person, second Division, second uid
  const used = new Set();
  const shooters = [];
  const twins = [];
  for (let i = 0; i < o.shooters; i++) {
    if (i >= o.shooters - nTwin) {
      const a = shooters[12 <= o.shooters - nTwin - 1 ? (i - (o.shooters - nTwin)) * 2 % (o.shooters - nTwin) : 0];
      const others = S.div.map((d) => d[0]).filter((d) => d !== a.sh_dvp);
      const b = Object.assign({}, a, { sh_uid: r.uuid(), sh_uuid: r.uuid(), sh_dvp: r.pick(others) });
      delete b.sh_dq;
      shooters.push(b); twins.push([a.sh_uid, b.sh_uid]);
      continue;
    }
    let fn, ln;
    do { fn = r.pick(FIRST); ln = r.pick(L1) + r.pick(L2); } while (used.has(fn + ln));
    if (i === 3) { fn = 'Shay'; ln = "O'Tarrin"; }
    if (i === 5) { fn = 'Tess <b>'; ln = 'Quillmar'; }
    used.add(fn + ln);
    const div = r.weighted(S.div);
    const cats = r() < 0.35 ? [r.pick(CTGS)] : [];
    if (cats.length && r() < 0.15) { const c = r.pick(CTGS); if (!cats.includes(c)) cats.push(c); }
    shooters.push({ sh_uid: r.uuid(), sh_uuid: r.uuid(), sh_fn: fn, sh_ln: ln,
      sh_id: r() < 0.12 ? '' : (o.sport === 'idpa' ? 'ZZ' : 'ZQ') + (900000 + i * 7), sh_dvp: div, sh_grd: S.cls.length ? r.weighted(S.cls) : '',
      sh_ctgs: i % 2 ? JSON.stringify(cats) : cats, sh_pf: isHF ? (MINOR_ONLY.has(div) || r() < 0.25 ? 'MINOR' : 'MAJOR') : '',
      sh_sqd: 0 });
  }
  shooters.forEach((s, i) => { s.sh_sqd = (i % nSq) + 1; });
  // Every Class appears at least once in the biggest Division, so a "M" filter meets "GM" rows
  S.cls.forEach(([c], k) => { const s = shooters[12 + k]; if (s && 12 + k < o.shooters - nTwin) { s.sh_grd = c; s.sh_dvp = S.div[0][0]; if (isHF) s.sh_pf = 'MINOR'; } });
  twins.forEach(([a, b]) => { // the block above may have moved the first entry
    const x = shooters.find((s) => s.sh_uid === a), y = shooters.find((s) => s.sh_uid === b);
    y.sh_grd = x.sh_grd; y.sh_sqd = x.sh_sqd; if (y.sh_dvp === x.sh_dvp) y.sh_dvp = S.div[1][0];
  });
  const dqGone = shooters[7], dqZero = shooters[9]; // first: absent from results; second: present with zeros
  [dqGone, dqZero].forEach((s) => { s.sh_dq = true; s.sh_dqrule = '0.0.0'; });
  const missGone = shooters[10], missZero = shooters[11]; // first: no row on that Stage; second: a zero row
  const missLevelGone = Math.min(2, o.stages), missLevelZero = o.stages;
  const deleted = { sh_uid: r.uuid(), sh_uuid: r.uuid(), sh_fn: 'Gone', sh_ln: 'Withdrew', sh_id: '', sh_dvp: S.div[0][0], sh_grd: S.cls.length ? S.cls[0][0] : '', sh_ctgs: '[]', sh_pf: isHF ? 'MINOR' : '', sh_sqd: 1, sh_del: true };

  // ----- One performance per shooter and Stage -----
  const skill = new Map();
  shooters.forEach((s) => {
    const tw = twins.find((t) => t[1] === s.sh_uid);
    const base = tw ? skill.get(tw[0]) * (0.92 + r() * 0.12) : (SKILL[s.sh_grd] || 0.35 + r() * 0.6) + r.gauss() * 0.035;
    skill.set(s.sh_uid, Math.max(0.2, Math.min(1.02, base)));
  });
  // perf -> { v: HF or final time (number, exact at the printed precision), det: details, raw: scored numbers for match_scores }
  function perform(s, st) {
    const k = Math.max(0.18, skill.get(s.sh_uid) * (1 + r.gauss() * 0.06));
    if (isHF) {
      const n = rounds(st);
      let A = 0, C = 0, D = 0, M = 0;
      const pA = 0.5 + 0.38 * k, pC = (1 - pA) * 0.78, pM = (1 - pA) * (0.02 + 0.16 * (1 - k));
      for (let q = 0; q < n; q++) { const x = r(); if (x < pA) A++; else if (x < pA + pC) C++; else if (x < 1 - pM) D++; else M++; }
      const NS = r() < 0.05 * (1.3 - k) ? 1 : 0, P = r() < 0.05 * (1.3 - k) ? 1 : 0, NPM = r() < 0.006 ? 1 : 0;
      if (NPM && A > 0) A--;
      const major = s.sh_pf === 'MAJOR';
      const pts = Math.max(0, A * 5 + C * (major ? 4 : 3) + D * (major ? 2 : 1) - 10 * (M + NS + P));
      const time = Math.round((2 + n * 0.62) / (k * (0.96 + r() * 0.08)) * 100) / 100;
      const hf = +f4(pts / time);
      return { v: hf, det: { A, C, D, M, NPM, NS, P, Apen: 0, Time: f2(time), HF: f4(hf) }, time };
    }
    const size = 6 + (st.stage_number * 37 % 11) * 1.7;
    if (o.sport === 'scsa') {
      const nS = st.stage_strings, str = [];
      const best = 1.9 + (st.stage_number * 13 % 7) * 0.25;
      for (let q = 0; q < nS; q++) str.push(Math.round(Math.min(30, best / k * (0.93 + r() * 0.2) + (r() < 0.05 * (1.4 - k) ? 3 : 0)) * 100));
      const drop = str.indexOf(Math.max(...str));
      const v = str.reduce((a, b, i) => a + (i === drop ? 0 : b), 0) / 100;
      const det = {};
      str.forEach((x, i) => { det['S' + (i + 1)] = (i === drop ? '\u2297 ' : '') + f2(x / 100); });
      det.Time = f2(v);
      return { v, det, time: v, str: str.map((x) => x / 100) };
    }
    const time = Math.round(size / k * (0.95 + r() * 0.1) * 100) / 100;
    if (o.sport === 'idpa') {
      const pd = Math.max(0, Math.round((1.15 - k) * 14 * r()));
      const pen = r() < 0.08 * (1.4 - k) ? 3 : 0, bon = st.stage_number % 4 === 0 && r() < 0.3 ? 1 : 0;
      const det = { PD: pd, Time: f2(time) };
      if (pen) det.Pen = f2(pen);
      if (bon) det.Bon = f2(bon);
      return { v: Math.round((time + pd + pen - bon) * 100) / 100, det, time, pd, pen, bon };
    }
    const det = { Time: f2(time) };
    let pen = 0;
    TP_PENS.forEach(([n, sec]) => { const c = r() < 0.16 * (1.25 - k) ? r.int(1, 2) : 0; if (c) { det[n] = f2(c * sec); pen += c * sec; } });
    return { v: Math.round((time * 2 + pen) * 100) / 100, det: Object.assign(det, { Time: f2(Math.round(time * 200) / 100) }), time: time * 2, pen };
  }
  const perf = live.map((st) => new Map(shooters.map((s) => [s.sh_uid, perform(s, st)])));

  // ----- results: Division and Combined scope, computed from the printed precision -----
  const inRes = (s) => s !== dqGone;
  const zero = (s, lv) => s === dqZero || (s === missZero && lv === missLevelZero);
  const absent = (s, lv) => !inRes(s) || (s === missGone && lv === missLevelGone);
  const divs = S.div.map((d) => d[0]);
  const scopes = [null].concat(divs); // null = Combined
  const acc = new Map(shooters.map((s) => [s.sh_uid, { c: 0, d: 0, n: 0 }])); // integer sums (1e-4 pts or 1e-2 s)
  const U = isHF ? 1e4 : 100;
  const out = isHF ? f4 : f2;
  const ranker = (list, better) => { list.sort((a, b) => better(a, b) || 0); let rk = 0; list.forEach((x, i) => { if (i === 0 || better(list[i - 1], x) !== 0) rk = i + 1; x.rank = rk; }); };
  const results = [];
  live.forEach((st, li) => {
    const lv = li + 1;
    const max = rounds(st) * 5;
    const rows = new Map();
    scopes.forEach((dv) => {
      const grp = shooters.filter((s) => (dv === null || s.sh_dvp === dv) && !absent(s, lv))
        .map((s) => ({ s, v: zero(s, lv) ? 0 : perf[li].get(s.sh_uid).v }));
      const ok = grp.filter((g) => g.v > 0);
      const best = ok.length ? (S.lower ? Math.min(...ok.map((g) => g.v)) : Math.max(...ok.map((g) => g.v))) : 0;
      grp.forEach((g) => {
        g.pct = g.v > 0 ? (S.lower ? best / g.v : g.v / best) * 100 : 0;
        g.res = isHF ? Math.round((best ? g.v / best : 0) * max * 1e4) : Math.round(g.v * 100);
      });
      ranker(grp, (a, b) => (S.lower ? ((b.v > 0) - (a.v > 0)) || (a.v - b.v) : b.v - a.v));
      grp.forEach((g) => {
        const id = g.s.sh_uid;
        const row = rows.get(id) || rows.set(id, { shooterId: id, division: g.s.sh_dvp }).get(id);
        const x = dv === null ? '' : 1;
        if (x) { row.rank = g.rank; row.percent = f2(g.pct); row.result = out(g.res / U); acc.get(id).d += g.res; }
        else { row.rankCombined = g.rank; row.percentCombined = f2(g.pct); row.resultCombined = out(g.res / U); acc.get(id).c += g.res; if (g.v > 0) acc.get(id).n++; }
        const p = perf[li].get(id);
        row.details = zero(g.s, lv) ? (isHF ? { A: 0, C: 0, D: 0, M: 0, NPM: 0, NS: 0, P: 0, Apen: 0, Time: '0.00', HF: '0.0000' } : { Time: '0.00' }) : p.det;
      });
    });
    const order = ['shooterId', 'division', 'rank', 'percent', 'result', 'rankCombined', 'percentCombined', 'resultCombined', 'details'];
    results.push([...rows.values()].map((x) => Object.fromEntries(order.map((k) => [k, x[k]]))).sort((a, b) => a.rankCombined - b.rankCombined));
  });

  // Match level
  const matchRows = new Map();
  scopes.forEach((dv) => {
    const grp = shooters.filter((s) => (dv === null || s.sh_dvp === dv) && inRes(s)).map((s) => {
      const a = acc.get(s.sh_uid);
      return { s, v: dv === null ? a.c : a.d, full: a.n === live.length };
    });
    const elig = grp.filter((g) => g.v > 0 && (!S.lower || g.full));
    const best = elig.length ? (S.lower ? Math.min(...elig.map((g) => g.v)) : Math.max(...elig.map((g) => g.v))) : 0;
    grp.forEach((g) => { g.pct = g.v > 0 && best && (!S.lower || g.full) ? (S.lower ? best / g.v : g.v / best) * 100 : 0; });
    // lower-wins: incomplete shooters go below the complete ones, zero totals last
    ranker(grp, (a, b) => (S.lower ? (b.full - a.full) || ((b.v > 0) - (a.v > 0)) || (a.v - b.v) : b.v - a.v));
    grp.forEach((g) => {
      const id = g.s.sh_uid;
      const row = matchRows.get(id) || matchRows.set(id, { shooterId: id, division: g.s.sh_dvp }).get(id);
      if (dv === null) { row.rankCombined = g.rank; row.percentCombined = f2(g.pct); row.resultCombined = out(g.v / U); }
      else { row.rank = g.rank; row.percent = f2(g.pct); row.result = out(g.v / U); }
    });
  });
  matchRows.forEach((row, id) => {
    const s = shooters.find((x) => x.sh_uid === id);
    const ps = live.map((_, i) => (absent(s, i + 1) || zero(s, i + 1) ? null : perf[i].get(id))).filter(Boolean);
    const sum = (f) => ps.reduce((a, p) => a + Math.round((+f(p) || 0) * 100), 0) / 100;
    let det;
    if (isHF) {
      det = {};
      ['A', 'C', 'D', 'M', 'NPM', 'NS', 'P', 'Apen'].forEach((k) => { det[k] = sum((p) => p.det[k]); });
      det.TotalTime = f2(sum((p) => p.det.Time));
    } else {
      det = { Time: f2(sum((p) => p.det.Time)) };
      if (o.sport === 'idpa') det = Object.assign({ PD: sum((p) => p.pd) }, det);
      const pen = sum((p) => p.pen), bon = sum((p) => p.bon);
      if (pen) det.Pen = f2(pen);
      if (bon) det.Bon = f2(bon);
    }
    row.details = det;
  });
  const order = ['shooterId', 'division', 'rank', 'percent', 'result', 'rankCombined', 'percentCombined', 'resultCombined', 'details'];
  results.unshift([...matchRows.values()].map((x) => Object.fromEntries(order.map((k) => [k, x[k]]))).sort((a, b) => a.rankCombined - b.rankCombined));

  // ----- scores: timestamps follow each squad's rotation -----
  const N = live.length;
  const squadOrder = {};
  for (let q = 1; q <= nSq; q++) {
    let ord = live.map((_, i) => ((q - 1 + i) % N) + 1);
    if (q === nSq && N >= 4) { const t = ord[1]; ord = ord.slice(); ord.splice(1, 1); ord.push(t); } // last squad skipped a Stage and came back: e.g. 6-2-3-4-5-1
    squadOrder[q] = ord;
  }
  const t0 = Date.UTC(2026, 9, 4, 8, 30, 0);
  const lateEdits = [];
  const wantLate = Math.max(3, Math.round(o.shooters * 0.04));
  const lateSet = new Set();
  for (let i = 0; i < wantLate; i++) { const s = shooters[(13 + i * 11) % o.shooters]; lateSet.add(s.sh_uid + '|' + r.int(1, N)); }
  const entry = (s, p, ms, extra) => Object.assign({ shtr: s.sh_uid, mod: stamp(ms), aprv: true, str: p.str || [+p.time.toFixed(2)] }, isHF ? { proc: p.det.P, popm: 0 } : {}, extra);
  const match_scores = match_stages.map((st) => {
    const lv = live.indexOf(st) + 1;
    const list = [];
    shooters.forEach((s, i) => {
      const inSq = Math.floor(i / nSq);
      if (!lv) { // deleted Stage: squad 1 had shot it before it was scrapped
        if (s.sh_sqd === 1) list.push({ shtr: s.sh_uid, mod: stamp(t0 - 3600e3 + inSq * 90e3 + r.int(0, 999)), aprv: true, str: [12.34] });
        return;
      }
      const slot = squadOrder[s.sh_sqd].indexOf(lv);
      if ((s === dqGone || s === dqZero) && slot >= Math.ceil(N / 2)) return; // sent home half way
      if (s === missGone && lv === missLevelGone) return;
      const flight = Math.floor((s.sh_sqd - 1) / N); // more squads than Stages: next flight
      let ms = t0 + (flight * N + slot) * 40 * 60e3 + inSq * 130e3 + r.int(0, 60e3);
      if (lateSet.has(s.sh_uid + '|' + lv)) { ms = t0 + 86400e3 + r.int(0, 40) * 3600e3 + r.int(0, 3599999); lateEdits.push({ id: s.sh_uid, level: lv, squad: s.sh_sqd }); }
      list.push(entry(s, perf[lv - 1].get(s.sh_uid), ms, s === missZero && lv === missLevelZero ? { dnf: true, str: [] } : null));
    });
    list.sort((a, b) => (a.mod < b.mod ? -1 : a.mod > b.mod ? 1 : 0));
    return { stage_number: st.stage_number, stage_uuid: st.stage_uuid, stage_stagescores: list };
  });

  const matchDef = {
    match_id: r.uuid(), match_name: S.name, match_type: S.type, match_subtype: S.sub, match_date: '2026-10-04', match_level: 'Level I',
    match_cats: divs, match_cls: S.cls.map((c) => c[0]), match_ctgs: JSON.stringify(CTGS),
    match_penalties: o.sport === 'timeplus' ? TP_PENS.map(([n, v]) => ({ pen_name: n, pen_val: v })) : [],
    match_stages, match_shooters: shooters.concat(deleted),
  };
  const truth = {
    sport: o.sport, label: S.label, lower: S.lower, squads: nSq, stages: N, clsLowHigh: S.cls.map((c) => c[0]),
    dq: { absent: dqGone.sh_uid, zeroRow: dqZero.sh_uid },
    missing: [{ id: missGone.sh_uid, level: missLevelGone, kind: 'absent' }, { id: missZero.sh_uid, level: missLevelZero, kind: 'zero' }],
    deletedStageNumber: delAt + 1, deletedShooter: deleted.sh_uid, squadOrder, lateEdits, twins,
    apostrophe: shooters[3].sh_uid, html: shooters[5].sh_uid,
    stageMax: live.map((s) => (isHF ? rounds(s) * 5 : null)),
  };
  return { matchDef, scores: { match_id: matchDef.match_id, match_scores }, results, truth };
}

// ---------- squadding / registration page ----------
function makeSquadding(opt) {
  const o = Object.assign({ sport: 'uspsa', shooters: 150, squads: 12, stages: 6 }, opt);
  const m = makeMatch(o);
  const live = m.matchDef.match_stages.filter((s) => !s.stage_deleted);
  const extra = [0, 1, 3, 0, 2, 0, 4, 1, 0, 0, 2, 5];
  const squads = [];
  for (let q = 1; q <= o.squads; q++) {
    const people = m.matchDef.match_shooters.filter((s) => s.sh_sqd === q && !s.sh_del).map((s, i) => {
      const name = `${s.sh_fn} ${s.sh_ln}`;
      const lone = (o.sport === 'idpa' ? i === 1 || i === 6 : q === 4 && i === 2); // a lone Class, no Division
      const cls = lone && o.sport === 'idpa' ? 'MM' : s.sh_grd;
      const bare = q === 5 && i === 3; // Division only
      const tail = lone ? cls : bare ? s.sh_dvp : [s.sh_dvp, cls].filter(Boolean).join(' / ');
      return { name, div: lone ? '' : s.sh_dvp, cls: bare ? '' : cls, title: `${name} (${tail})`, text: `${name} - ${tail}` };
    });
    squads.push({ n: q, label: `Squad ${q} - Start Stage ${live[m.truth.squadOrder[q][0] - 1].stage_number}`,
      group: q <= 3 ? 'Saturday (staff)' : 'Sunday (match day)', cap: people.length + extra[(q - 1) % extra.length], mine: q === 7, people });
  }
  return { title: m.matchDef.match_name, squads };
}

module.exports = { makeMatch, makeSquadding, SPORTS, rng };
if (require.main === module) { // node fixtures.js uspsa 80 6 [squads] -> JSON on stdout
  const [sport = 'uspsa', a = 80, b = 6, c] = process.argv.slice(2);
  process.stdout.write(JSON.stringify(makeMatch({ sport, shooters: +a, stages: +b, squads: c ? +c : undefined })));
}
