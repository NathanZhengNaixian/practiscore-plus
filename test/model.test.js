'use strict';
// Independent oracle for src/model.js, derived from CONTRACT.md only. All names are invented.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { buildModel, pctOf, resOf, rankOf, inScope, squadOrder, shotOrder, stagePct, averages, whatIfMode, whatIf } = require('./load.js');

// ------------------------------------------------------------------ helpers
const clone = (x) => JSON.parse(JSON.stringify(x));
const near = (a, b, eps, msg) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= eps, `${msg || 'value'}: got ${a}, expected ${b} ±${eps}`);
const P = 0.011; // official % carry 2 decimals
const T = 0.002; // official points carry 4 decimals
const ALL = { div: '', cls: '', cat: '' };
const scope = (o) => ({ ...ALL, ...o });
const row = (m, level, id) => (m.rows[level] ? m.rows[level].get(id) : undefined);
const stg = (n, name, extra) => ({ stage_number: n, stage_name: name, stage_uuid: 'st-' + n, stage_scoretype: 'Comstock', stage_classifier: false, stage_classifiercode: '', stage_targets: [], stage_poppers: 0, ...extra });
const sh = (uid, fn, ln, dvp, grd, extra) => ({ sh_uid: uid, sh_uuid: 'uu-' + uid, sh_fn: fn, sh_ln: ln, sh_id: 'X' + uid, sh_dvp: dvp, sh_grd: grd, sh_ctgs: '[]', sh_pf: 'MINOR', sh_sqd: 1, ...extra });
// [rank, percent, result] inside the Division, then Combined
const rr = (id, division, [rank, percent, result], [rankCombined, percentCombined, resultCombined], details) =>
  ({ shooterId: id, division, rank, percent, result, rankCombined, percentCombined, resultCombined, details });
const listOf = (w) => Object.fromEntries(w.list.map((x) => [x.id, x]));
function checkList(w, expected, eps = T) { // expected: [[id, rank, was, total, pct]...] in rank order
  assert.deepEqual(w.list.map((x) => x.id), expected.map((x) => x[0]), 'list order');
  assert.equal(w.n, expected.length, 'n');
  for (const [id, rank, was, total, pct] of expected) {
    const x = listOf(w)[id];
    assert.equal(x.rank, rank, id + ' rank');
    assert.equal(x.was, was, id + ' was');
    near(x.total, total, eps, id + ' total');
    near(x.pct, pct, P, id + ' pct');
  }
}
function checkSide(s, rank, pct, total, eps = T) {
  assert.equal(s.rank, rank, 'rank'); near(s.pct, pct, P, 'pct'); near(s.total, total, eps, 'total');
}

// ------------------------------------------------------------------ fixtures (computed by hand)
/* USPSA, 2 Stages, max 100 and 50 points. HF = pts / time.
   CO : ann (GM)  S1 20A       100/10.00 = 10    S2 8A 2C      46/11.50 = 4
        bob (M)   S1 15A 5C     90/12.00 = 7.5   S2 10A        50/10.00 = 5
        cid (M)   S1 14A 5C 1M  75/15.00 = 5     S2 5A 5D      30/12.00 = 2.5
   LTD: dee (GM, major) S1 10A 10C 90/7.20 = 12.5  S2 10A      50/6.25  = 8
   CO points      S1 100/75/50     S2 40/50/25             Match 140/125/75
   Combined       S1 80/60/40/100  S2 25/31.25/15.625/50   Match 105/91.25/55.625/150 */
function uspsa() {
  const d = (A, C, D, M, Time, HF) => ({ A, C, D, M, NPM: 0, NS: 0, P: 0, Apen: 0, Time, HF });
  const t = (A, C, D, M, TotalTime) => ({ A, C, D, M, NPM: 0, NS: 0, P: 0, Apen: 0, TotalTime });
  return {
    def: {
      match_type: 'uspsa_p', match_subtype: 'uspsa', match_name: 'Test Cup', match_date: '2026-01-02',
      match_cats: ['CO', 'LTD'], match_cls: ['A', 'GM', 'M'], match_ctgs: '["Lady","Senior","Super Senior"]',
      match_stages: [stg(1, 'Alpha'), stg(2, 'Bravo', { stage_classifier: true, stage_classifiercode: '99-11' })],
      match_shooters: [
        sh('ann', 'Ann', 'Able', 'CO', 'GM', { sh_ctgs: '["Lady"]' }),
        sh('bob', 'Bob', 'Baker', 'CO', 'M', { sh_ctgs: '["Senior"]' }),
        sh('cid', 'Cid', 'Cole', 'CO', 'M', { sh_ctgs: '["Super Senior"]' }),
        sh('dee', 'Dee', 'Dunn', 'LTD', 'GM', { sh_pf: 'MAJOR', sh_sqd: 2 }),
      ],
    },
    results: [
      [
        rr('ann', 'CO', [1, '100.00', '140.0000'], [2, '70.00', '105.0000'], t(28, 2, 0, 0, '21.50')),
        rr('bob', 'CO', [2, '89.29', '125.0000'], [3, '60.83', '91.2500'], t(25, 5, 0, 0, '22.00')),
        rr('cid', 'CO', [3, '53.57', '75.0000'], [4, '37.08', '55.6250'], t(19, 5, 5, 1, '27.00')),
        rr('dee', 'LTD', [1, '100.00', '150.0000'], [1, '100.00', '150.0000'], t(20, 10, 0, 0, '13.45')),
      ],
      [
        rr('ann', 'CO', [1, '100.00', '100.0000'], [2, '80.00', '80.0000'], d(20, 0, 0, 0, '10.00', '10.0000')),
        rr('bob', 'CO', [2, '75.00', '75.0000'], [3, '60.00', '60.0000'], d(15, 5, 0, 0, '12.00', '7.5000')),
        rr('cid', 'CO', [3, '50.00', '50.0000'], [4, '40.00', '40.0000'], d(14, 5, 0, 1, '15.00', '5.0000')),
        rr('dee', 'LTD', [1, '100.00', '100.0000'], [1, '100.00', '100.0000'], d(10, 10, 0, 0, '7.20', '12.5000')),
      ],
      [
        rr('bob', 'CO', [1, '100.00', '50.0000'], [2, '62.50', '31.2500'], d(10, 0, 0, 0, '10.00', '5.0000')),
        rr('ann', 'CO', [2, '80.00', '40.0000'], [3, '50.00', '25.0000'], d(8, 2, 0, 0, '11.50', '4.0000')),
        rr('cid', 'CO', [3, '50.00', '25.0000'], [4, '31.25', '15.6250'], d(5, 0, 5, 0, '12.00', '2.5000')),
        rr('dee', 'LTD', [1, '100.00', '50.0000'], [1, '100.00', '50.0000'], d(10, 0, 0, 0, '6.25', '8.0000')),
      ],
    ],
    scores: { match_scores: [] },
  };
}
const find = (fx, level, id) => fx.results[level].find((r) => r.shooterId === id);
const drop = (fx, level, id) => { fx.results[level] = fx.results[level].filter((r) => r.shooterId !== id); };
const build = (fx) => { const m = buildModel(fx.def, fx.scores, fx.results); assert.ok(m, 'buildModel returned null'); return m; };

/* Time Plus. 2 Gun: fay 20+30=50, gus 25+35=60 (10 s penalties on S2), hal 40+40=80. PCC: ivy 16+24=40 */
function timeplus() {
  const e = (id, dv, a, b, details) => rr(id, dv, a, b, details);
  return {
    def: {
      match_type: 'timeplus', match_subtype: 'none', match_cats: ['2 Gun', 'PCC'], match_cls: ['A', 'B'], match_ctgs: '[]',
      match_stages: [stg(1, 'One', { stage_scoretype: 'TimePlus' }), stg(2, 'Two', { stage_scoretype: 'TimePlus' })],
      match_shooters: [sh('fay', 'Fay', 'Finn', '2 Gun', 'A'), sh('gus', 'Gus', 'Gray', '2 Gun', 'B'), sh('hal', 'Hal', 'Hart', '2 Gun', 'B'), sh('ivy', 'Ivy', 'Ives', 'PCC', 'A')],
    },
    results: [
      [
        e('fay', '2 Gun', [1, '100.00', '50.00'], [2, '80.00', '50.00'], { Time: '50.00' }),
        e('gus', '2 Gun', [2, '83.33', '60.00'], [3, '66.67', '60.00'], { Pen: '10.00', Time: '50.00' }),
        e('hal', '2 Gun', [3, '62.50', '80.00'], [4, '50.00', '80.00'], { Time: '80.00' }),
        e('ivy', 'PCC', [1, '100.00', '40.00'], [1, '100.00', '40.00'], { Time: '40.00' }),
      ],
      [
        e('fay', '2 Gun', [1, '100.00', '20.00'], [2, '80.00', '20.00'], { Time: '20.00' }),
        e('gus', '2 Gun', [2, '80.00', '25.00'], [3, '64.00', '25.00'], { Time: '25.00' }),
        e('hal', '2 Gun', [3, '50.00', '40.00'], [4, '40.00', '40.00'], { Time: '40.00' }),
        e('ivy', 'PCC', [1, '100.00', '16.00'], [1, '100.00', '16.00'], { Time: '16.00' }),
      ],
      [
        e('fay', '2 Gun', [1, '100.00', '30.00'], [2, '80.00', '30.00'], { Time: '30.00' }),
        e('gus', '2 Gun', [2, '85.71', '35.00'], [3, '68.57', '35.00'], { Time: '25.00', Miss: '10.00' }),
        e('hal', '2 Gun', [3, '75.00', '40.00'], [4, '60.00', '40.00'], { Time: '40.00' }),
        e('ivy', 'PCC', [1, '100.00', '24.00'], [1, '100.00', '24.00'], { Time: '24.00' }),
      ],
    ],
    scores: { match_scores: [] },
  };
}

/* Steel Challenge. Jan Jolt shot CO (j1: 12+15=27) and RFRI (j2: 8+10=18); Kit Kerr CO (10+12=22). */
function steel(type = 'sc', sub = 'scsa') {
  const s = (a, Time) => ({ S1: a[0], S2: a[1], S3: a[2], S4: a[3], S5: a[4], Time });
  return {
    def: {
      match_type: type, match_subtype: sub, match_cats: ['CO', 'RFRI'], match_cls: ['A', 'B'], match_ctgs: '[]',
      match_stages: [stg(1, 'Five', { stage_scoretype: 'Steel' }), stg(2, 'Hope', { stage_scoretype: 'Steel' })],
      match_shooters: [sh('j1', 'Jan', 'Jolt', 'CO', 'B', { sh_id: 'SC7' }), sh('j2', 'Jan', 'Jolt', 'RFRI', 'A', { sh_id: 'SC7' }), sh('kit', 'Kit', 'Kerr', 'CO', 'A')],
    },
    results: [
      [rr('kit', 'CO', [1, '100.00', '22.00'], [2, '81.82', '22.00'], { Time: '22.00' }),
        rr('j1', 'CO', [2, '81.48', '27.00'], [3, '66.67', '27.00'], { Time: '27.00' }),
        rr('j2', 'RFRI', [1, '100.00', '18.00'], [1, '100.00', '18.00'], { Time: '18.00' })],
      [rr('kit', 'CO', [1, '100.00', '10.00'], [2, '80.00', '10.00'], s(['⊗ 5.28', '2.50', '2.50', '2.50', '2.50'], '10.00')),
        rr('j1', 'CO', [2, '83.33', '12.00'], [3, '66.67', '12.00'], s(['3.00', '⊗ 9.10', '3.00', '3.00', '3.00'], '12.00')),
        rr('j2', 'RFRI', [1, '100.00', '8.00'], [1, '100.00', '8.00'], s(['2.00', '2.00', '⊗ 2.80', '2.00', '2.00'], '8.00'))],
      [rr('kit', 'CO', [1, '100.00', '12.00'], [2, '83.33', '12.00'], s(['3.00', '3.00', '3.00', '3.00', '⊗ 3.10'], '⊗ 12.00')),
        rr('j1', 'CO', [2, '80.00', '15.00'], [3, '66.67', '15.00'], s(['4.00', '4.00', '4.00', '3.00', '⊗ 5.28'], '15.00')),
        rr('j2', 'RFRI', [1, '100.00', '10.00'], [1, '100.00', '10.00'], s(['2.50', '2.50', '2.50', '2.50', '⊗ 4.00'], '10.00'))],
    ],
    scores: { match_scores: [] },
  };
}

/* IDPA. Final = Time + PD + Pen.  CCP lia 15+30=45, max 20+30=50;  SSP ned 18+42=60 */
function idpa() {
  return {
    def: {
      match_type: 'idpa', match_subtype: '', match_cats: ['CCP', 'SSP'], match_cls: ['EX', 'MM', 'SS'], match_ctgs: '[]',
      match_stages: [stg(1, 'Alley', { stage_scoretype: 'IDPA' }), stg(2, 'Store', { stage_scoretype: 'IDPA' })],
      match_shooters: [sh('lia', 'Lia', 'Lund', 'CCP', 'EX'), sh('max', 'Max', 'Moss', 'CCP', 'SS'), sh('ned', 'Ned', 'Nash', 'SSP', 'SS')],
    },
    results: [
      [rr('lia', 'CCP', [1, '100.00', '45.00'], [1, '100.00', '45.00'], { PD: '5', Time: '40.00' }),
        rr('max', 'CCP', [2, '90.00', '50.00'], [2, '90.00', '50.00'], { PD: '4', Time: '43.00', Pen: '3.00' }),
        rr('ned', 'SSP', [1, '100.00', '60.00'], [3, '75.00', '60.00'], { PD: '0', Time: '60.00' })],
      [rr('lia', 'CCP', [1, '100.00', '15.00'], [1, '100.00', '15.00'], { PD: '0', Time: '15.00' }),
        rr('max', 'CCP', [2, '75.00', '20.00'], [3, '75.00', '20.00'], { PD: '4', Time: '16.00' }),
        rr('ned', 'SSP', [1, '100.00', '18.00'], [2, '83.33', '18.00'], { PD: '0', Time: '18.00' })],
      [rr('lia', 'CCP', [1, '100.00', '30.00'], [1, '100.00', '30.00'], { PD: '5', Time: '25.00' }),
        rr('max', 'CCP', [1, '100.00', '30.00'], [1, '100.00', '30.00'], { PD: '0', Time: '27.00', Pen: '3.00' }),
        rr('ned', 'SSP', [1, '100.00', '42.00'], [3, '71.43', '42.00'], { PD: '0', Time: '42.00' })],
    ],
    scores: { match_scores: [] },
  };
}

// ------------------------------------------------------------------ buildModel
describe('buildModel', () => {
  test('USPSA: stages, shooters, rows', () => {
    const m = build(uspsa());
    assert.equal(m.lower, false); assert.equal(m.additive, true);
    assert.deepEqual(m.stages.map((s) => s.level), [1, 2]);
    assert.deepEqual(m.stages.map((s) => Number(s.n)), [1, 2]);
    assert.deepEqual(m.stages.map((s) => s.name), ['Alpha', 'Bravo']);
    assert.deepEqual(m.stages.map((s) => s.uuid), ['st-1', 'st-2']);
    assert.ok(!m.stages[0].code); assert.equal(m.stages[1].code, '99-11');
    const a = m.shooters.get('ann');
    assert.equal(a.id, 'ann'); assert.equal(a.name, 'Ann Able'); assert.equal(a.mem, 'Xann');
    assert.equal(a.div, 'CO'); assert.equal(a.cls, 'GM'); assert.deepEqual(a.cats, ['Lady']); assert.ok(!a.dq);
    assert.equal(m.shooters.size, 4);
    const r = row(m, 1, 'cid');
    assert.equal(r.id, 'cid'); assert.equal(r.hf, 5); assert.equal(r.time, 15); assert.equal(r.shot, true);
    assert.deepEqual({ ...r.hits }, { A: 14, B: 0, C: 5, D: 0, M: 1, NS: 0, NPM: 0, Proc: 0 });
    assert.equal(row(m, 0, 'ann').time, 21.5, 'Match time = TotalTime');
  });

  test('raw points: major 5/4/2, minor 5/3/1, −10 per M / NS / P', () => {
    const fx = uspsa();
    // cid S2: 5A 5D = 30 → give NS 1 → 20, P 1 → 10; HF 10/12.5 = 0.8
    Object.assign(find(fx, 2, 'cid').details, { NS: 1, P: 1, NPM: 1, Time: '12.50', HF: '0.8000' });
    const m = build(fx);
    assert.equal(row(m, 1, 'ann').pts, 100); assert.equal(row(m, 1, 'bob').pts, 90);
    assert.equal(row(m, 1, 'cid').pts, 75); assert.equal(row(m, 1, 'dee').pts, 90, 'major C = 4');
    assert.equal(row(m, 2, 'cid').pts, 10, 'NS and P cost 10 each, NPM nothing');
    assert.equal(row(m, 2, 'cid').hits.Proc, 1); assert.equal(row(m, 2, 'cid').hits.NS, 1); assert.equal(row(m, 2, 'cid').hits.NPM, 1);
  });

  test('Division vs Combined: pctOf / resOf / rankOf', () => {
    const m = build(uspsa()); const a = row(m, 0, 'ann'); const s = row(m, 1, 'ann');
    assert.equal(pctOf(a, 'CO'), 100); assert.equal(pctOf(a, ''), 70);
    assert.equal(resOf(a, 'CO'), 140); assert.equal(resOf(a, ''), 105);
    assert.equal(rankOf(a, 'CO'), 1); assert.equal(rankOf(a, ''), 2);
    assert.equal(pctOf(s, 'CO'), 100); assert.equal(pctOf(s, ''), 80);
    assert.deepEqual([a.pctDiv, a.pctAll, a.resDiv, a.resAll, a.rankDiv, a.rankAll], [100, 70, 140, 105, 1, 2]);
  });

  test('lower / additive for the time sports', () => {
    for (const fx of [timeplus(), steel(), steel('scsa', ''), idpa()]) {
      const m = build(fx);
      assert.equal(m.lower, true, fx.def.match_type); assert.equal(m.additive, true, fx.def.match_type);
      assert.equal(whatIfMode(m), 'time', fx.def.match_type);
    }
    assert.equal(whatIfMode(build(uspsa())), 'hf');
  });

  test('Time Plus rows: Final, penalties, %', () => {
    const m = build(timeplus()); const g = row(m, 0, 'gus');
    assert.equal(resOf(g, '2 Gun'), 60); near(pctOf(g, '2 Gun'), 83.33, 1e-9); near(pctOf(g, ''), 66.67, 1e-9);
    assert.equal(rankOf(g, ''), 3);
    assert.equal(resOf(row(m, 2, 'gus'), ''), 35);
    assert.ok(row(m, 1, 'fay').shot);
  });

  // The contract does not say whether `pen` on a Stage sums the named penalties

  test('IDPA rows', () => {
    const m = build(idpa()); const x = row(m, 0, 'max');
    assert.equal(resOf(x, 'CCP'), 50); assert.equal(pctOf(x, 'CCP'), 90); assert.equal(rankOf(x, 'CCP'), 2);
    near(stagePct(m, 'ned', 1, ''), 83.33, P); assert.equal(stagePct(m, 'max', 2, 'CCP'), 100);
  });

  test('Steel: "⊗ 5.28" strings never yield NaN', () => {
    const m = build(steel());
    assert.equal(row(m, 2, 'kit').time, 12, '"⊗ 12.00" → 12');
    assert.equal(resOf(row(m, 1, 'kit'), 'CO'), 10);
    for (const lv of [0, 1, 2]) for (const r of m.rows[lv].values()) {
      for (const [k, v] of Object.entries(r)) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${r.id} level ${lv} ${k} = ${v}`);
    }
  });

  test('timeplus_p: points, higher wins; not a time What if', () => {
    const fx = timeplus(); fx.def.match_type = 'timeplus_p';
    const pts = { fay: [180, 1, 2], gus: [150, 2, 3], hal: [90, 3, 4], ivy: [200, 1, 1] };
    const val = { fay: ['90', '90'], gus: ['80', '70'], hal: ['50', '40'], ivy: ['100', '100'] };
    fx.results.forEach((lv, i) => lv.forEach((r) => {
      const v = i ? val[r.shooterId][i - 1] : String(pts[r.shooterId][0]);
      const best = i ? 90 : 180; const bestAll = i ? 100 : 200;
      Object.assign(r, { result: v, resultCombined: v, rank: pts[r.shooterId][1], rankCombined: pts[r.shooterId][2], percent: r.division === 'PCC' ? '100.00' : (v / best * 100).toFixed(2), percentCombined: (v / bestAll * 100).toFixed(2), details: { Time: '30.00', Final: '30.00' } });
    }));
    const m = build(fx);
    assert.equal(m.lower, false); assert.equal(rankOf(row(m, 0, 'ivy'), ''), 1);
    assert.equal(whatIfMode(m), null);
  });

  test('numbers as strings or as numbers give the same model', () => {
    const deep = (x) => (Array.isArray(x) ? x.map(deep) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, deep(v)]))
      : typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : x);
    const str = (x) => (Array.isArray(x) ? x.map(str) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, str(v)]))
      : typeof x === 'number' ? String(x) : x);
    for (const make of [uspsa, timeplus, idpa]) {
      const a = build(make()); const n = make(); n.results = deep(n.results); const s = make(); s.results = str(s.results);
      const F = ['id', 'pctDiv', 'pctAll', 'resDiv', 'resAll', 'rankDiv', 'rankAll', 'hf', 'time', 'pts', 'pen', 'hits', 'shot']; // contract fields only
      const plain = (m) => m.rows.map((lv) => [...lv.values()].map((r) => Object.fromEntries(F.map((k) => [k, k === 'hits' ? { ...r.hits } : r[k]]))));
      assert.deepEqual(plain(build(n)), plain(a), 'numbers'); assert.deepEqual(plain(build(s)), plain(a), 'strings');
      assert.equal(typeof row(build(s), 0, make().results[0][0].shooterId).rankDiv, 'number');
    }
  });

  for (const how of ['delete', 'empty']) test(`missing percent (${how === 'delete' ? 'no field' : 'empty string'}) is derived from the results`, () => {
    for (const [make, div] of [[uspsa, 'CO'], [timeplus, '2 Gun'], [steel, 'CO'], [idpa, 'CCP']]) {
      const want = build(make()); const fx = make();
      fx.results.flat().forEach((r) => { if (how === 'delete') { delete r.percent; delete r.percentCombined; } else { r.percent = ''; r.percentCombined = ''; } });
      const got = build(fx);
      want.rows.forEach((rows, lv) => rows.forEach((r, id) => {
        near(pctOf(row(got, lv, id), ''), pctOf(r, ''), P, `${id} L${lv} Combined`);
        near(row(got, lv, id).pctDiv, r.pctDiv, P, `${id} L${lv} Division`);
      }));
      near(stagePct(got, make().results[1][1].shooterId, 1, div), stagePct(want, make().results[1][1].shooterId, 1, div), P);
    }
  });

  test('sh_ctgs: JSON string, array, empty, malformed', () => {
    const cats = (v) => { const fx = uspsa(); if (v === undefined) delete fx.def.match_shooters[0].sh_ctgs; else fx.def.match_shooters[0].sh_ctgs = v; return build(fx).shooters.get('ann').cats; };
    assert.deepEqual(cats('["Lady","Senior"]'), ['Lady', 'Senior']); assert.deepEqual(cats(['Lady', 'Senior']), ['Lady', 'Senior']);
    for (const v of ['', '[]', [], null, undefined]) assert.deepEqual(cats(v), [], JSON.stringify(v));
    for (const v of ['["Lad', '{oops', 'null', '7', 7, {}]) assert.ok(Array.isArray(cats(v)), JSON.stringify(v));
  });

  test('HTML in names stays raw', () => {
    const fx = uspsa(); Object.assign(fx.def.match_shooters[0], { sh_fn: '<b>Ann</b>', sh_ln: 'O"Abel & <i>Co</i>' }); fx.def.match_stages[0].stage_name = '<u>A</u> & B';
    const m = build(fx);
    assert.equal(m.shooters.get('ann').name, '<b>Ann</b> O"Abel & <i>Co</i>'); assert.equal(m.stages[0].name, '<u>A</u> & B');
    assert.equal(listOf(whatIf(m, 'ann', {}, ALL)).ann.name, '<b>Ann</b> O"Abel & <i>Co</i>');
  });

  test('null / empty / garbage input → null, never a throw', () => {
    const g = uspsa();
    const bad = [[null, null, null], [undefined, undefined, undefined], [{}, {}, []], [{}, null, {}], ['x', 'y', 'z'], [1, 2, 3], [[], [], []],
      [null, g.scores, g.results], [g.def, g.scores, null], [g.def, g.scores, undefined], [g.def, g.scores, []], [g.def, g.scores, {}], [g.def, g.scores, 'x'], [g.def, g.scores, 42]];
    bad.forEach((a, i) => assert.equal(buildModel(...a), null, 'case ' + i));
  });

  test('half-broken input: no throw; missing scores are no reason to give up', () => {
    const g = uspsa();
    assert.ok(buildModel(g.def, null, g.results)); assert.ok(buildModel(g.def, undefined, g.results));
    for (const k of ['match_shooters', 'match_stages', 'match_cats', 'match_ctgs', 'match_type']) { const fx = uspsa(); delete fx.def[k]; assert.doesNotThrow(() => buildModel(fx.def, fx.scores, fx.results), k); }
    assert.doesNotThrow(() => buildModel(g.def, g.scores, [[]])); assert.doesNotThrow(() => buildModel(g.def, g.scores, [null, null, null]));
    const fx = uspsa(); fx.results[0].push(null, {}, 5); fx.results[1].unshift(null); fx.def.match_shooters.push(null, {}); fx.def.match_stages.push(null);
    fx.results[1].push(rr('ghost', 'CO', [4, '1.00', '1.0'], [5, '1.00', '1.0'], null)); // unknown shooter, no details
    const m = build(fx);
    assert.equal(pctOf(row(m, 0, 'ann'), 'CO'), 100); assert.equal(stagePct(m, 'bob', 1, 'CO'), 75);
  });

  test('page objects are not modified', () => {
    for (const make of [uspsa, timeplus, steel, idpa]) {
      const fx = make(); const before = clone(fx); const m = build(fx);
      const id = fx.results[0][1].shooterId;
      whatIf(m, id, { 1: whatIfMode(m) === 'hf' ? { pts: 100, time: 5 } : { final: 5 } }, ALL); squadOrder(m, fx.scores, 1);
      assert.deepEqual(fx, before);
    }
  });
});

// ------------------------------------------------------------------ scope
describe('inScope', () => {
  const m = build(uspsa()); const s = (id) => m.shooters.get(id);
  test('empty filter = everybody; Division', () => {
    for (const x of m.shooters.values()) assert.equal(inScope(x, ALL), true);
    assert.equal(inScope(s('ann'), scope({ div: 'CO' })), true); assert.equal(inScope(s('dee'), scope({ div: 'CO' })), false);
  });
  test('Class is exact: "M" is not "GM"', () => {
    assert.equal(inScope(s('ann'), scope({ cls: 'M' })), false); assert.equal(inScope(s('bob'), scope({ cls: 'M' })), true); assert.equal(inScope(s('ann'), scope({ cls: 'GM' })), true);
  });
  test('Category is exact: "Senior" is not "Super Senior"', () => {
    assert.equal(inScope(s('bob'), scope({ cat: 'Senior' })), true); assert.equal(inScope(s('cid'), scope({ cat: 'Senior' })), false); assert.equal(inScope(s('dee'), scope({ cat: 'Senior' })), false);
  });
  test('all three together', () => {
    assert.equal(inScope(s('bob'), { div: 'CO', cls: 'M', cat: 'Senior' }), true); assert.equal(inScope(s('bob'), { div: 'LTD', cls: 'M', cat: 'Senior' }), false);
  });
});

// ------------------------------------------------------------------ levels
describe('Stage levels', () => {
  function withDeleted() { const fx = uspsa(); fx.def.match_stages = [stg(1, 'Alpha'), stg(2, 'Gone', { stage_deleted: true }), stg(3, 'Bravo')]; return fx; }
  test('deleted Stage takes no level', () => {
    const m = build(withDeleted());
    assert.deepEqual(m.stages.map((s) => [s.level, Number(s.n), s.name]), [[1, 1, 'Alpha'], [2, 3, 'Bravo']]);
    assert.equal(stagePct(m, 'ann', 2, 'CO'), 80); assert.equal(averages(m, ['ann', 'bob'], 'CO').length, 2);
  });
  test('Stage in matchDef without a results array (at the end)', () => {
    const fx = uspsa(); fx.def.match_stages.push(stg(3, 'Later')); const m = build(fx);
    assert.equal(stagePct(m, 'ann', 1, 'CO'), 100); assert.equal(stagePct(m, 'ann', 2, 'CO'), 80); assert.equal(stagePct(m, 'ann', 3, 'CO'), null);
    const av = averages(m, ['ann', 'bob'], 'CO'); assert.equal(av.length, m.stages.length);
    m.stages.forEach((s, i) => { if (s.level === 3) assert.equal(av[i], null); });
    checkSide(whatIf(m, 'bob', {}, scope({ div: 'CO' })).after, 2, 89.29, 125);
    assert.equal(whatIfMode(m), 'hf');
  });
  test('Stage in matchDef without a results array (hole in the middle) keeps the later levels', () => {
    for (const hole of [null, undefined]) {
      const fx = uspsa(); fx.def.match_stages = [stg(1, 'Alpha'), stg(2, 'Hole'), stg(3, 'Bravo')]; fx.results = [fx.results[0], fx.results[1], hole, fx.results[2]];
      const m = build(fx);
      assert.equal(m.stages.find((s) => s.name === 'Bravo').level, 3); assert.equal(stagePct(m, 'ann', 3, 'CO'), 80); assert.equal(stagePct(m, 'ann', 2, 'CO'), null);
      const av = averages(m, ['ann', 'bob'], 'CO'); assert.equal(av[m.stages.findIndex((s) => s.level === 3)], 90);
    }
  });
  test('Stage nobody has shot yet (empty results array) does not switch What if off', () => {
    for (const make of [uspsa, timeplus]) {
      const fx = make(); fx.def.match_stages.push(stg(3, 'Later')); fx.results.push([]); const m = build(fx);
      assert.equal(whatIfMode(m), make === uspsa ? 'hf' : 'time'); assert.equal(averages(m, [fx.results[0][0].shooterId], '').at(-1), null);
    }
  });
  test('Chrono Stage first: mode, averages and What if survive', () => {
    const zero = { A: 0, C: 0, D: 0, M: 0, NPM: 0, NS: 0, P: 0, Time: '0.00', HF: '0.0000' };
    for (const kind of ['no details', 'zeros', 'no rows']) {
      const fx = uspsa(); fx.def.match_stages = [stg(1, 'Chrono', { stage_scoretype: 'Chrono' }), stg(2, 'Alpha'), stg(3, 'Bravo')];
      const rows = kind === 'no rows' ? [] : fx.results[0].map((r) => rr(r.shooterId, r.division, [1, '0.00', '0.0000'], [1, '0.00', '0.0000'], kind === 'zeros' ? { ...zero } : {}));
      fx.results = [fx.results[0], rows, fx.results[1], fx.results[2]];
      const m = build(fx); assert.equal(whatIfMode(m), 'hf', kind); assert.equal(m.lower, false);
      const av = averages(m, ['ann', 'bob', 'cid'], 'CO');
      const at = (name) => av[m.stages.findIndex((s) => s.name === name)];
      near(at('Alpha'), 75, 1e-6, kind); near(at('Bravo'), 230 / 3, 1e-6, kind);
      if (m.stages.some((s) => s.name === 'Chrono')) assert.equal(at('Chrono'), null, kind + ': a Chrono has no average');
      checkSide(whatIf(m, 'cid', { 2: { pts: 100, time: 8 } }, scope({ div: 'CO' })).after, 1, 100, 125);
    }
  });
});

// ------------------------------------------------------------------ stagePct / averages
describe('stagePct and averages', () => {
  test('Division vs Combined', () => {
    const m = build(uspsa());
    assert.equal(stagePct(m, 'bob', 1, 'CO'), 75); assert.equal(stagePct(m, 'bob', 1, ''), 60);
    assert.deepEqual(averages(m, ['ann', 'bob'], 'CO'), [87.5, 90]); assert.deepEqual(averages(m, ['ann', 'bob'], ''), [70, 56.25]);
  });
  test('averages over a Class use the Division %, not a Class %', () => {
    const m = build(uspsa()); const ids = [...m.shooters.values()].filter((s) => inScope(s, { div: 'CO', cls: 'M', cat: '' })).map((s) => s.id);
    assert.deepEqual(ids.sort(), ['bob', 'cid']); assert.deepEqual(averages(m, ids, 'CO'), [62.5, 75]);
  });
  test('shooter from another Division is scaled to that Division\'s best', () => {
    const m = build(uspsa());
    near(stagePct(m, 'dee', 1, 'CO'), 125, 1e-6, '12.5 / 10'); near(stagePct(m, 'dee', 2, 'CO'), 160, 1e-6, '8 / 5'); near(stagePct(m, 'cid', 1, 'LTD'), 40, 1e-6, '5 / 12.5');
    near(averages(m, ['ann', 'dee'], 'CO')[0], 112.5, 1e-6);
    const t = build(timeplus()); near(stagePct(t, 'ivy', 1, '2 Gun'), 125, 1e-6, '20 / 16'); near(stagePct(t, 'hal', 2, 'PCC'), 60, 1e-6, '24 / 40');
    near(stagePct(build(steel()), 'j2', 1, 'CO'), 125, 1e-6, '10 / 8');
  });
  test('missing Stage → null and left out of the average', () => {
    const fx = uspsa(); drop(fx, 2, 'cid'); const m = build(fx);
    assert.equal(stagePct(m, 'cid', 2, 'CO'), null); assert.equal(stagePct(m, 'cid', 1, 'CO'), 50);
    assert.deepEqual(averages(m, ['ann', 'cid'], 'CO'), [75, 80]); assert.deepEqual(averages(m, ['cid'], 'CO'), [50, null]);
    assert.deepEqual(averages(m, [], 'CO'), [null, null]); assert.equal(stagePct(m, 'nobody', 1, 'CO'), null);
  });
  test('zero HF but shot → 0 %, counted in the average', () => {
    const fx = uspsa(); const r = find(fx, 2, 'cid'); // 2A 2D 6 NPM 2M: 10 + 2 − 20 < 0 → HF 0
    Object.assign(r, { percent: '0.00', result: '0.0000', percentCombined: '0.00', resultCombined: '0.0000', details: { ...r.details, A: 2, C: 0, D: 2, M: 2, NPM: 6, Time: '12.00', HF: '0.0000' } });
    const m = build(fx);
    assert.equal(row(m, 2, 'cid').shot, true); assert.equal(row(m, 2, 'cid').hf, 0); assert.ok(row(m, 2, 'cid').pts <= 0);
    assert.equal(stagePct(m, 'cid', 2, 'CO'), 0); assert.equal(averages(m, ['ann', 'cid'], 'CO')[1], 40); assert.equal(stagePct(m, 'cid', 2, 'LTD'), 0);
  });
  test('an all-zero row (no time, no hits) was not shot', () => {
    const fx = uspsa(); const r = find(fx, 2, 'cid');
    Object.assign(r, { percent: '0.00', result: '0.0000', percentCombined: '0.00', resultCombined: '0.0000', details: { A: 0, C: 0, D: 0, M: 0, NPM: 0, NS: 0, P: 0, Time: '0.00', HF: '0.0000' } });
    const m = build(fx); assert.equal(stagePct(m, 'cid', 2, 'CO'), null); assert.equal(averages(m, ['ann', 'cid'], 'CO')[1], 80);
  });
});

// ------------------------------------------------------------------ DQ
describe('DQ', () => {
  function withDq(present) {
    const fx = uspsa(); fx.def.match_shooters.push(sh('eve', 'Eve', 'East', 'CO', 'M', { sh_dq: true }));
    if (present) {
      fx.results[0].push(rr('eve', 'CO', ['DQ', '0.00', '0.0000'], ['DQ', '0.00', '0.0000'], { A: 9, C: 1, D: 0, M: 0, NPM: 0, NS: 0, P: 0, TotalTime: '9.00' }));
      fx.results[1].push(rr('eve', 'CO', ['DQ', '0.00', '0.0000'], ['DQ', '0.00', '0.0000'], { A: 9, C: 1, D: 0, M: 0, NPM: 0, NS: 0, P: 0, Time: '9.60', HF: '5.0000' }));
    }
    return fx;
  }
  for (const present of [true, false]) test(present ? 'present in results' : 'absent from results', () => {
    const m = build(withDq(present));
    assert.ok(m.shooters.get('eve').dq); assert.ok(!m.shooters.get('ann').dq);
    const r = row(m, 0, 'eve'); if (present) assert.ok(r, 'row kept'); if (r) { assert.equal(rankOf(r, 'CO'), null); assert.equal(rankOf(r, ''), null); }
    assert.deepEqual(averages(m, ['ann', 'bob', 'eve'], 'CO'), [87.5, 90]);
    const w = whatIf(m, 'cid', { 1: { pts: 100, time: 8 } }, scope({ div: 'CO' }));
    checkList(w, [['cid', 1, 3, 125, 100], ['ann', 2, 1, 120, 96], ['bob', 3, 2, 110, 88]]);
    assert.equal(whatIf(m, 'bob', {}, scope({ div: 'CO', cls: 'M' })).n, 2);
    assert.doesNotThrow(() => whatIf(m, 'eve', {}, scope({ div: 'CO' })));
  });
  test('numeric rank on a DQ row is still no rank', () => {
    const fx = withDq(true); fx.results[0].at(-1).rank = 4; fx.results[0].at(-1).rankCombined = 5; const m = build(fx);
    assert.equal(rankOf(row(m, 0, 'eve'), 'CO'), null); assert.equal(whatIf(m, 'bob', {}, scope({ div: 'CO' })).n, 3);
  });
  test('a registered no-show is not counted', () => {
    const fx = uspsa(); fx.def.match_shooters.push(sh('zoe', 'Zoe', 'Zeal', 'CO', 'M')); const m = build(fx);
    assert.equal(whatIf(m, 'bob', {}, scope({ div: 'CO' })).n, 3);
  });
});

test('one person, two Divisions: two independent entries', () => {
  const m = build(steel());
  assert.equal(m.shooters.size, 3); assert.equal(m.shooters.get('j1').name, m.shooters.get('j2').name); assert.equal(m.shooters.get('j1').mem, m.shooters.get('j2').mem);
  assert.equal(m.shooters.get('j1').div, 'CO'); assert.equal(m.shooters.get('j2').div, 'RFRI');
  near(stagePct(m, 'j1', 1, 'CO'), 83.33, P); assert.equal(stagePct(m, 'j2', 1, 'RFRI'), 100);
  // j1 S2 15 → 8: 27 → 20, passes kit in both views; j2 keeps 18
  checkList(whatIf(m, 'j1', { 2: { final: 8 } }, scope({ div: 'CO' })), [['j1', 1, 2, 20, 100], ['kit', 2, 1, 22, 90.91]]);
  checkList(whatIf(m, 'j1', { 2: { final: 8 } }, ALL), [['j2', 1, 1, 18, 100], ['j1', 2, 3, 20, 90], ['kit', 3, 2, 22, 81.82]]);
});

// ------------------------------------------------------------------ squad order
describe('squadOrder / shotOrder', () => {
  // orders: {id: [stage numbers in shooting order]}; squad sizes come from the def
  function squadFx(orders, { stages = [1, 2, 3], deleted = [], squad = 5, extra = [] } = {}) {
    const ids = [...Object.keys(orders), ...extra];
    const live = stages.filter((n) => !deleted.includes(n));
    const res = [ids.map((id, i) => rr(id, 'CO', [i + 1, '50.00', '10.0'], [i + 1, '50.00', '10.0'], {}))];
    live.forEach(() => res.push(ids.map((id, i) => rr(id, 'CO', [i + 1, '50.00', '10.0'], [i + 1, '50.00', '10.0'], { A: 2, Time: '5.00', HF: '2.0000' }))));
    const ms = stages.map((n) => ({ stage_number: n, stage_uuid: 'st-' + n, stage_stagescores: [] }));
    Object.entries(orders).forEach(([id, ord], i) => ord.forEach((n, k) => ms.find((s) => s.stage_number === n).stage_stagescores
      .push({ shtr: id, mod: `2026-09-13 ${String(8 + 2 * k).padStart(2, '0')}:${String(10 + i).padStart(2, '0')}:28.428` })));
    ms.reverse(); // array order must not matter
    return { def: { match_type: 'uspsa_p', match_subtype: 'uspsa', match_cats: ['CO'], match_cls: ['A'], match_ctgs: '[]', match_stages: stages.map((n) => stg(n, 'S' + n, deleted.includes(n) ? { stage_deleted: true } : {})), match_shooters: ids.map((id) => sh(id, id, 'Q', 'CO', 'A', { sh_sqd: squad })) }, results: res, scores: { match_scores: ms } };
  }
  const order = (fx, sq = 5) => squadOrder(build(fx), fx.scores, sq);

  test('everybody agrees', () => assert.deepEqual(order(squadFx({ a: [2, 3, 1], b: [2, 3, 1], c: [2, 3, 1] })), [2, 3, 1]));
  test('one deviates (late edit) → majority', () => {
    assert.deepEqual(order(squadFx({ a: [2, 3, 1], b: [1, 2, 3], c: [2, 3, 1], d: [2, 3, 1] })), [2, 3, 1]);
    assert.deepEqual(order(squadFx({ x: [6, 1, 3, 4, 5, 2], y: [6, 1, 3, 4, 5, 2], z: [6, 1, 2, 3, 4, 5], w: [6, 1, 3, 4, 5, 2], v: [1, 3, 4, 5, 2, 6] }, { stages: [1, 2, 3, 4, 5, 6] })), [6, 1, 3, 4, 5, 2]);
  });
  test('first Stage tied 50 / 50 → null', () => assert.equal(order(squadFx({ a: [1, 2, 3], b: [1, 2, 3], c: [2, 3, 1], d: [2, 3, 1] })), null));
  test('no majority for the first Stage → null', () => assert.equal(order(squadFx({ a: [1, 2, 3], b: [2, 3, 1], c: [3, 1, 2] })), null));
  test('majority for the first Stage only → a full order starting there', () => {
    const o = order(squadFx({ a: [2, 1, 3], b: [2, 3, 1], c: [1, 2, 3] })); assert.equal(o[0], 2); assert.deepEqual([...o].sort(), [1, 2, 3]);
  });
  test('smaller squad needs everybody; big squad needs three full sets', () => {
    assert.deepEqual(order(squadFx({ a: [3, 1, 2], b: [3, 1, 2] })), [3, 1, 2]);
    assert.equal(order(squadFx({ a: [3, 1, 2], b: [3, 1] })), null);
    assert.equal(order(squadFx({ a: [3, 1, 2], b: [3, 1, 2], c: [3, 1], d: [3], e: [3, 1] })), null);
    assert.deepEqual(order(squadFx({ a: [3, 1, 2], b: [3, 1, 2], c: [3, 1, 2], d: [1], e: [1, 3] })), [3, 1, 2], 'incomplete ones do not vote');
  });
  test('only that squad counts; squad number as string or number', () => {
    const fx = squadFx({ a: [2, 3, 1], b: [2, 3, 1], c: [2, 3, 1], p: [1, 2, 3], q: [1, 2, 3], r: [1, 2, 3], s: [1, 2, 3] });
    fx.def.match_shooters.forEach((s) => { if ('pqrs'.includes(s.sh_uid)) s.sh_sqd = 6; });
    assert.deepEqual(order(fx, 5), [2, 3, 1]); assert.deepEqual(order(fx, 6), [1, 2, 3]); assert.deepEqual(order(fx, '5'), [2, 3, 1]); assert.equal(order(fx, 9), null);
    fx.def.match_shooters.forEach((s) => { s.sh_sqd = String(s.sh_sqd); }); assert.deepEqual(order(fx, 5), [2, 3, 1]);
  });
  test('returns levels, not Stage numbers, when a Stage was deleted', () => {
    // numbers 1,2✗,3,4 → levels 1,2,3; shot 3-4-1 (and the later deleted 2 first)
    const fx = squadFx({ a: [2, 3, 4, 1], b: [2, 3, 4, 1], c: [2, 3, 4, 1] }, { stages: [1, 2, 3, 4], deleted: [2] }); assert.deepEqual(order(fx), [2, 3, 1]);
  });
  test('two-day match sorts by date, not only by time of day', () => {
    const fx = squadFx({ a: [2, 3, 1], b: [2, 3, 1], c: [2, 3, 1] }); // Stage 1 next morning, 07:00
    fx.scores.match_scores.find((s) => s.stage_number === 1).stage_stagescores.forEach((x) => { x.mod = '2026-09-14 07:00:00.000'; }); assert.deepEqual(order(fx), [2, 3, 1]);
  });
  test('a double entry for one Stage does not make a full set', () => {
    assert.equal(order(squadFx({ a: [1, 2, 1], b: [1, 2, 1], c: [1, 2, 1] })), null);
    assert.deepEqual(order(squadFx({ a: [2, 3, 1], b: [2, 3, 1], c: [2, 3, 1], d: [1, 2, 1], e: [1, 2, 1], f: [1, 2, 1], g: [1, 2, 1] })), [2, 3, 1]);
  });
  test('empty or broken scores → null', () => {
    const m = build(squadFx({ a: [1, 2, 3], b: [1, 2, 3], c: [1, 2, 3] }));
    for (const s of [null, undefined, {}, { match_scores: [] }, { match_scores: null }, { match_scores: [null, {}, { stage_number: 1, stage_uuid: 'st-1' }] }, 'x', 5]) assert.equal(squadOrder(m, s, 5), null, JSON.stringify(s));
    const fx = squadFx({ a: [1, 2, 3], b: [1, 2, 3], c: [1, 2, 3] }); fx.scores.match_scores.forEach((s) => s.stage_stagescores.forEach((x) => { delete x.mod; })); assert.equal(order(fx), null, 'no mod');
  });
  test('shotOrder: numeric, squad order, rotation', () => {
    const m = build(squadFx({ a: [1], b: [1] }, { stages: [1, 2, 3, 4, 5] })); const lv = (o, s) => shotOrder(m, o, s).map((x) => x.level);
    assert.deepEqual(lv(null, null), [1, 2, 3, 4, 5]); assert.deepEqual(lv([5, 1, 3, 4, 2], null), [5, 1, 3, 4, 2]);
    assert.deepEqual(lv(null, 3), [3, 4, 5, 1, 2]); assert.deepEqual(lv([5, 1, 3, 4, 2], 4), [4, 5, 1, 2, 3], 'the user\'s Start Stage wins');
    assert.deepEqual(lv(null, 1), [1, 2, 3, 4, 5]); assert.deepEqual(lv(null, 5), [5, 1, 2, 3, 4]);
    assert.equal(shotOrder(m, null, 2)[0], m.stages[1], 'returns the Stage objects'); assert.deepEqual(m.stages.map((s) => s.level), [1, 2, 3, 4, 5], 'model.stages untouched');
    assert.deepEqual(lv(null, 99).sort(), [1, 2, 3, 4, 5], 'unknown Start Stage loses nothing');
  });
});

// ------------------------------------------------------------------ What if, by hand
describe('What if (hf)', () => {
  const CO = scope({ div: 'CO' }); const m = build(uspsa());
  test('no edits = official', () => {
    for (const e of [{}, null, undefined]) { const w = whatIf(m, 'bob', e, CO); checkSide(w.before, 2, 89.29, 125); checkSide(w.after, 2, 89.29, 125); }
    checkList(whatIf(m, 'bob', {}, CO), [['ann', 1, 1, 140, 100], ['bob', 2, 2, 125, 89.29], ['cid', 3, 3, 75, 53.57]]);
    checkList(whatIf(m, 'bob', {}, ALL), [['dee', 1, 1, 150, 100], ['ann', 2, 2, 105, 70], ['bob', 3, 3, 91.25, 60.83], ['cid', 4, 4, 55.625, 37.08]]);
  });
  test('small improvement below the Stage winner changes only me', () => {
    // cid S2 40/10 = HF 4 → 4/5 × 50 = 40 (+15)
    checkList(whatIf(m, 'cid', { 2: { pts: 40, time: 10 } }, CO), [['ann', 1, 1, 140, 100], ['bob', 2, 2, 125, 89.29], ['cid', 3, 3, 90, 64.29]]);
  });
  test('beating the Stage winner shrinks the others', () => {
    // cid S1 100/8 = 12.5 → cid 100, ann 100×10/12.5 = 80, bob 60
    const w = whatIf(m, 'cid', { 1: { pts: 100, time: 8 } }, CO); checkSide(w.before, 3, 53.57, 75); checkSide(w.after, 1, 100, 125);
    checkList(w, [['cid', 1, 3, 125, 100], ['ann', 2, 1, 120, 96], ['bob', 3, 2, 110, 88]]);
    const s = w.stage[1]; assert.equal(s.before.rank, 3); near(s.before.pct, 50, P); assert.equal(s.after.rank, 1); near(s.after.pct, 100, P); assert.equal(s.n, 3);
  });
  test('Combined uses the whole field\'s winner', () => {
    // same run: 12.5 only ties dee → cid 100 + 15.625, nobody shrinks
    checkList(whatIf(m, 'cid', { 1: { pts: 100, time: 8 } }, ALL), [['dee', 1, 1, 150, 100], ['cid', 2, 4, 115.625, 77.08], ['ann', 3, 2, 105, 70], ['bob', 4, 3, 91.25, 60.83]]);
  });
  test('unique best getting worse grows the others', () => {
    // still best with HF 8: ann 100, bob 93.75, cid 62.5
    checkList(whatIf(m, 'ann', { 1: { pts: 80, time: 10 } }, CO), [['bob', 1, 2, 143.75, 100], ['ann', 2, 1, 140, 97.39], ['cid', 3, 3, 87.5, 60.87]]);
    // HF 5, bob (7.5) becomes best: bob 100, ann and cid 66.6667
    const w = whatIf(m, 'ann', { 1: { pts: 100, time: 20 } }, CO); checkList(w, [['bob', 1, 2, 150, 100], ['ann', 2, 1, 106.6667, 71.11], ['cid', 3, 3, 91.6667, 61.11]]);
    near(w.stage[1].after.pct, 66.67, P);
  });
  test('shared best: one gets worse, the others do not move', () => {
    const fx = uspsa(); // bob S1 ties ann: HF 10 → 100 + 50 = 150
    Object.assign(find(fx, 1, 'bob'), { rank: 1, percent: '100.00', result: '100.0000' }); Object.assign(find(fx, 1, 'bob').details, { A: 20, C: 0, Time: '10.00', HF: '10.0000' });
    Object.assign(find(fx, 0, 'bob'), { rank: 1, percent: '100.00', result: '150.0000' }); Object.assign(find(fx, 0, 'ann'), { rank: 2, percent: '93.33' }); Object.assign(find(fx, 0, 'cid'), { percent: '50.00' });
    checkList(whatIf(build(fx), 'ann', { 1: { pts: 100, time: 20 } }, CO), [['bob', 1, 1, 150, 100], ['ann', 2, 2, 90, 60], ['cid', 3, 3, 75, 50]]);
  });
  test('several edits at once', () => {
    // S1 12.5 as above; S2 50/8 = 6.25 → cid 50, ann 32, bob 40
    const w = whatIf(m, 'cid', { 1: { pts: 100, time: 8 }, 2: { pts: 50, time: 8 } }, CO); checkList(w, [['cid', 1, 3, 150, 100], ['ann', 2, 1, 112, 74.67], ['bob', 3, 2, 100, 66.67]]);
    near(w.stage[2].before.pct, 50, P); near(w.stage[2].after.pct, 100, P); assert.equal(w.stage[2].after.rank, 1);
  });
  test('zero points is a real edit', () => {
    // bob zeroes S2: ann becomes best (HF 4) → 50, cid 31.25
    checkList(whatIf(m, 'bob', { 2: { pts: 0, time: 10 } }, CO), [['ann', 1, 1, 150, 100], ['cid', 2, 3, 81.25, 54.17], ['bob', 3, 2, 75, 50]]);
  });
  test('time 0 or invalid edits are ignored', () => {
    for (const e of [{ pts: 100, time: 0 }, { pts: 100, time: -3 }, { pts: 100, time: NaN }, { pts: NaN, time: 5 }, { pts: 100, time: Infinity }, { pts: 100 }, { time: 'abc', pts: 100 }, {}, null]) {
      checkSide(whatIf(m, 'cid', { 1: e }, CO).after, 3, 53.57, 75);
      checkSide(whatIf(m, 'cid', { 1: e, 2: { pts: 40, time: 10 } }, CO).after, 3, 64.29, 90); // the valid one still counts
    }
    checkSide(whatIf(m, 'cid', { 99: { pts: 100, time: 1 }, 0: { pts: 100, time: 1 } }, CO).after, 3, 53.57, 75);
  });
  test('re-entering the official run changes nothing, even when tied on the Stage', () => {
    const fx = uspsa(); // ann and bob both 70/10.45 = 6.698565 → official 6.6986, both 100 points
    for (const id of ['ann', 'bob']) { Object.assign(find(fx, 1, id), { rank: 1, percent: '100.00', result: '100.0000' }); Object.assign(find(fx, 1, id).details, { A: 14, C: 0, Time: '10.45', HF: '6.6986' }); }
    const w = whatIf(build(fx), 'ann', { 1: { pts: 70, time: 10.45 } }, CO); near(w.after.total, 140, T); assert.equal(w.stage[1].after.rank, 1);
  });
  test('Class scope: ranks inside the Class, denominators stay Division-wide', () => {
    const M = { div: 'CO', cls: 'M', cat: '' };
    checkList(whatIf(m, 'bob', {}, M), [['bob', 1, 1, 125, 89.29], ['cid', 2, 2, 75, 53.57]]);
    const w = whatIf(m, 'cid', { 1: { pts: 100, time: 8 } }, M); checkList(w, [['cid', 1, 2, 125, 100], ['bob', 2, 1, 110, 88]]);
    assert.equal(w.stage[1].before.rank, 2); near(w.stage[1].before.pct, 50, P); assert.equal(w.stage[1].n, 2);
    // cid S1 80/10 = HF 8 tops the Class but not ann (10): 80 points, not 100
    const v = whatIf(m, 'cid', { 1: { pts: 80, time: 10 } }, M); checkList(v, [['bob', 1, 1, 125, 89.29], ['cid', 2, 2, 105, 75]]);
    assert.equal(v.stage[1].after.rank, 1); near(v.stage[1].after.pct, 80, P);
    checkList(whatIf(m, 'ann', {}, scope({ cls: 'GM' })), [['dee', 1, 1, 150, 100], ['ann', 2, 2, 105, 70]]);
    checkList(whatIf(m, 'bob', {}, scope({ div: 'CO', cat: 'Senior' })), [['bob', 1, 1, 125, 89.29]]);
  });
  test('match-level penalty stays as an offset', () => {
    const fx = uspsa(); Object.assign(find(fx, 0, 'bob'), { percent: '82.14', result: '115.0000', percentCombined: '54.17', resultCombined: '81.2500' }); const x = build(fx);
    checkSide(whatIf(x, 'bob', {}, CO).after, 2, 82.14, 115);
    checkSide(whatIf(x, 'bob', { 1: { pts: 90, time: 10 } }, CO).after, 2, 92.86, 130); // HF 9: +15
    checkList(whatIf(x, 'cid', { 1: { pts: 100, time: 8 } }, CO), [['cid', 1, 3, 125, 100], ['ann', 2, 1, 120, 96], ['bob', 3, 2, 100, 80]]);
  });
  test('editing a Stage I did not shoot adds it', () => {
    const fx = uspsa(); drop(fx, 2, 'cid'); Object.assign(find(fx, 0, 'cid'), { percent: '35.71', result: '50.0000', percentCombined: '26.67', resultCombined: '40.0000' });
    checkSide(whatIf(build(fx), 'cid', { 2: { pts: 40, time: 10 } }, CO).after, 3, 64.29, 90);
  });
  test('only shooter in the Division is always 100 %', () => checkSide(whatIf(m, 'dee', { 1: { pts: 50, time: 25 } }, scope({ div: 'LTD' })).after, 1, 100, 150));
});

describe('What if (time)', () => {
  const G = scope({ div: '2 Gun' }); const m = build(timeplus());
  test('no edits; Division and Combined', () => {
    checkList(whatIf(m, 'gus', {}, G), [['fay', 1, 1, 50, 100], ['gus', 2, 2, 60, 83.33], ['hal', 3, 3, 80, 62.5]]);
    checkList(whatIf(m, 'gus', {}, ALL), [['ivy', 1, 1, 40, 100], ['fay', 2, 2, 50, 80], ['gus', 3, 3, 60, 66.67], ['hal', 4, 4, 80, 50]]);
  });
  test('faster / slower', () => {
    const w = whatIf(m, 'gus', { 2: { final: 20 } }, G); checkSide(w.before, 2, 83.33, 60); checkList(w, [['gus', 1, 2, 45, 100], ['fay', 2, 1, 50, 90], ['hal', 3, 3, 80, 56.25]]);
    near(w.stage[2].before.pct, 85.71, P); assert.equal(w.stage[2].after.rank, 1); near(w.stage[2].after.pct, 100, P);
    checkList(whatIf(m, 'gus', { 2: { final: 20 } }, ALL), [['ivy', 1, 1, 40, 100], ['gus', 2, 3, 45, 88.89], ['fay', 3, 2, 50, 80], ['hal', 4, 4, 80, 50]]);
    checkList(whatIf(m, 'fay', { 1: { final: 45 } }, G), [['gus', 1, 2, 60, 100], ['fay', 2, 1, 75, 80], ['hal', 3, 3, 80, 75]]);
    checkSide(whatIf(m, 'gus', { 1: { final: 24 }, 2: { final: 30 } }, G).after, 2, 92.59, 54);
  });
  test('final 0 or invalid is ignored', () => { for (const e of [{ final: 0 }, { final: -1 }, { final: NaN }, { final: 'x' }, {}, null]) checkSide(whatIf(m, 'gus', { 2: e }, G).after, 2, 83.33, 60); });
  test('Class scope', () => {
    checkList(whatIf(m, 'hal', { 1: { final: 15 } }, { div: '2 Gun', cls: 'B', cat: '' }), [['hal', 1, 2, 55, 90.91], ['gus', 2, 1, 60, 83.33]]); // best is fay (50), outside the Class
  });
  test('match-level penalty stays as an offset', () => {
    const fx = timeplus(); Object.assign(find(fx, 0, 'gus'), { result: '65.00', resultCombined: '65.00', percent: '76.92', percentCombined: '61.54' }); const x = build(fx);
    checkSide(whatIf(x, 'gus', {}, G).after, 2, 76.92, 65); checkSide(whatIf(x, 'gus', { 2: { final: 25 } }, G).after, 2, 90.91, 55);
  });
  test('incomplete shooter with a small total stays below the complete ones', () => {
    const fx = timeplus(); fx.def.match_shooters.push(sh('oli', 'Oli', 'Orr', '2 Gun', 'B')); // S1 only, 22 s
    fx.results[0].push(rr('oli', '2 Gun', [4, '0.00', '22.00'], [5, '0.00', '22.00'], { Time: '22.00' })); fx.results[1].push(rr('oli', '2 Gun', [3, '90.91', '22.00'], [4, '72.73', '22.00'], { Time: '22.00' }));
    Object.assign(find(fx, 1, 'gus'), { rank: 3, rankCombined: 4 }); Object.assign(find(fx, 1, 'hal'), { rank: 4, rankCombined: 5 }); find(fx, 1, 'oli').rank = 2; find(fx, 1, 'oli').rankCombined = 3;
    const x = build(fx); const look = (id, e, f = G) => { const w = whatIf(x, id, e, f); return { ids: w.list.map((y) => y.id), w }; };
    let r = look('gus', {}); assert.deepEqual(r.ids, ['fay', 'gus', 'hal', 'oli']); checkSide(r.w.after, 2, 83.33, 60);
    r = look('gus', { 2: { final: 20 } }); assert.deepEqual(r.ids, ['gus', 'fay', 'hal', 'oli']); checkSide(r.w.after, 1, 100, 45); assert.equal(r.w.n, 4);
    r = look('fay', { 1: { final: 100 } }); assert.deepEqual(r.ids, ['gus', 'hal', 'fay', 'oli']); checkSide(r.w.after, 3, 46.15, 130);
    r = look('oli', { 1: { final: 18 } }); assert.equal(r.w.after.rank, 4); assert.equal(r.ids.at(-1), 'oli');
    r = look('oli', { 2: { final: 30 } }); checkSide(r.w.after, 2, 96.15, 52); assert.deepEqual(r.ids, ['fay', 'oli', 'gus', 'hal'], 'filling the missing Stage completes the match');
    r = look('gus', { 2: { final: 90 } }, { div: '2 Gun', cls: 'B', cat: '' }); assert.deepEqual(r.ids, ['hal', 'gus', 'oli']);
  });
  test('Steel and IDPA', () => {
    checkSide(whatIf(build(steel()), 'kit', { 1: { final: 16 } }, scope({ div: 'CO' })).after, 2, 96.43, 28);
    checkList(whatIf(build(idpa()), 'max', { 1: { final: 14 } }, scope({ div: 'CCP' })), [['max', 1, 2, 44, 100], ['lia', 2, 1, 45, 97.78]]);
    checkList(whatIf(build(idpa()), 'ned', { 2: { final: 28 } }, ALL), [['lia', 1, 1, 45, 100], ['ned', 2, 3, 46, 97.83], ['max', 3, 2, 50, 90]]);
  });
});

// ------------------------------------------------------------------ What if vs brute force
// The oracle rescores the WHOLE match from raw points / times with the edit applied and never looks at the model's method.
describe('What if vs brute force', () => {
  const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const r2 = (x) => Math.round(x * 100) / 100; const r4 = (x) => Math.round(x * 1e4) / 1e4;
  const DIVS = ['CO', 'LO', 'PCC']; const CLS = ['GM', 'M', 'A'];

  // people: {id, div, cls, dq, off, run: [per stage null | {pts,time,ns,A..} | {final}]}  → {total: Map, best: number, inc: Set}
  function scoreGroup(people, hf, maxPts) {
    const live = people.filter((p) => !p.dq); const stage = maxPts.map((M, i) => {
      const v = new Map(live.filter((p) => p.run[i]).map((p) => [p.id, hf ? r4(p.run[i].pts / p.run[i].time) : p.run[i].final]));
      const best = hf ? Math.max(0, ...v.values()) : Math.min(Infinity, ...v.values());
      return { best, v, pts: new Map([...v].map(([id, x]) => [id, hf ? (best ? r4(x / best * M) : 0) : x])), pct: new Map([...v].map(([id, x]) => [id, best ? (hf ? x / best : best / x) * 100 : 0])) };
    });
    const inc = new Set(hf ? [] : live.filter((p) => p.run.some((x) => !x)).map((p) => p.id));
    const total = new Map(live.map((p) => [p.id, stage.reduce((s, x) => s + (x.pts.get(p.id) || 0), 0) + p.off]));
    const full = live.filter((p) => !inc.has(p.id)).map((p) => total.get(p.id)); const best = hf ? Math.max(...full) : Math.min(...full);
    const ahead = (a, b, eps) => (inc.has(a) !== inc.has(b) ? inc.has(b) : hf ? total.get(a) > total.get(b) + eps : total.get(a) < total.get(b) - eps);
    return { live, stage, total, best, inc, ahead, pct: (id) => (hf ? total.get(id) / best : best / total.get(id)) * 100 };
  }
  // official-looking data from the two scorings
  function toPage(people, hf, maxPts) {
    const all = scoreGroup(people, hf, maxPts); const by = Object.fromEntries(DIVS.map((d) => [d, scoreGroup(people.filter((p) => p.div === d), hf, maxPts)]));
    const dec = hf ? 4 : 2;
    const mk = (p, get) => { const d = get(by[p.div]); const c = get(all); return rr(p.id, p.div, [d.rank, d.pct.toFixed(2), d.res.toFixed(dec)], [c.rank, c.pct.toFixed(2), c.res.toFixed(dec)], null); };
    const res = [all.live.map((p) => ({ ...mk(p, (g) => ({ rank: 1 + g.live.filter((q) => g.ahead(q.id, p.id, 1e-9)).length, pct: g.pct(p.id), res: g.total.get(p.id) })), details: hf ? { TotalTime: '99.00' } : { Time: all.total.get(p.id).toFixed(2) } }))];
    maxPts.forEach((M, i) => res.push(all.live.filter((p) => p.run[i]).map((p) => ({
      ...mk(p, (g) => { const s = g.stage[i]; const x = s.v.get(p.id); return { rank: 1 + [...s.v.values()].filter((y) => (hf ? y > x : y < x)).length, pct: s.pct.get(p.id), res: s.pts.get(p.id) }; }),
      details: hf ? { ...p.run[i].hits, NPM: 0, NS: 0, P: 0, Apen: 0, Time: p.run[i].time.toFixed(2), HF: r4(p.run[i].pts / p.run[i].time).toFixed(4) } : { Time: p.run[i].final.toFixed(2) } }))));
    return { def: { match_type: hf ? 'uspsa_p' : 'timeplus', match_subtype: hf ? 'uspsa' : '', match_cats: DIVS, match_cls: CLS, match_ctgs: '[]', match_stages: maxPts.map((_, i) => stg(i + 1, 'S' + (i + 1))), match_shooters: people.map((p) => sh(p.id, 'F' + p.id, 'L' + p.id, p.div, p.cls, p.dq ? { sh_dq: true } : {})) }, scores: { match_scores: [] }, results: res };
  }
  function randomMatch(R, hf) {
    const int = (a, b) => a + Math.floor(R() * (b - a + 1)); const nSt = int(2, 6); const maxPts = Array.from({ length: nSt }, () => 5 * int(8, 32));
    const people = Array.from({ length: int(4, 18) }, (_, k) => ({ id: 'p' + k, div: DIVS[k < 6 ? k % 3 : int(0, 2)], cls: CLS[int(0, 2)], dq: k > 5 && R() < 0.07, off: R() < 0.1 ? (hf ? -10 : 5) : 0,
      run: maxPts.map((M) => { if (!hf) return { final: r2(12 + R() * 40) }; if (R() < 0.03) return null; const shots = M / 5; const M_ = R() < 0.2 ? 1 : 0; const C = int(0, Math.floor(shots / 3)); const D = int(0, 2); const A = shots - C - D - M_;
        return { hits: { A, C, D, M: M_ }, pts: 5 * A + 3 * C + D - 10 * M_, time: r2(M / (3 + R() * 9)) }; }) }));
    if (hf && R() < 0.4 && people[3].run[0]) people[0].run[0] = clone(people[3].run[0]); // shared Stage HF inside one Division
    if (!hf && nSt >= 3 && R() < 0.4) { const p = people[int(0, 5)]; p.run[0] = null; const g = scoreGroup(people.filter((q) => q.div === p.div), false, maxPts); // only when the total itself shows it
      if (!g.live.some((q) => !g.inc.has(q.id) && g.total.get(q.id) > g.total.get(p.id) + 0.01)) p.run[0] = { final: 30 }; }
    return { people, maxPts };
  }
  function rankOk(g, ids, id, got, eps, msg) { const lo = 1 + ids.filter((x) => x !== id && g.ahead(x, id, eps)).length; const hi = 1 + ids.filter((x) => x !== id && !g.ahead(id, x, eps)).length; assert.ok(got >= lo && got <= hi, `${msg}: rank ${got}, expected ${lo}${hi > lo ? '..' + hi : ''}`); }

  for (const hf of [true, false]) test(`${hf ? 'hf' : 'time'}: 150 seeded matches`, () => {
    const EPS = hf ? 0.04 : 0.011;
    for (let seed = 1; seed <= 150; seed++) {
      const R = rng(seed * 7919 + (hf ? 0 : 1)); const { people, maxPts } = randomMatch(R, hf); const fx = toPage(people, hf, maxPts); const m = build(fx);
      assert.equal(whatIfMode(m), hf ? 'hf' : 'time');
      for (let k = 0; k < 6; k++) {
        const cand = people.filter((p) => !p.dq && (hf || p.run.every(Boolean))); const me = cand[Math.floor(R() * cand.length)];
        const f = { div: R() < 0.6 ? me.div : '', cls: R() < 0.4 ? me.cls : '', cat: '' }; const group = people.filter((p) => !f.div || p.div === f.div);
        const old = scoreGroup(group, hf, maxPts); const edits = {}; const run = me.run.slice();
        maxPts.forEach((M, i) => { if (R() > (k === 0 ? 0 : 0.5) || !(old.stage[i].best > 0) || !Number.isFinite(old.stage[i].best)) return;
          if (k === 0) return; const e = hf ? { pts: 5 * Math.round(M / 5 * (0.4 + 0.6 * R())), time: r2(M / (2 + R() * 13)) } : { final: r2(8 + R() * 45) }; edits[i + 1] = e; run[i] = e; });
        const now = scoreGroup(group.map((p) => (p === me ? { ...p, run } : p)), hf, maxPts);
        const ids = old.live.filter((p) => !f.cls || p.cls === f.cls).map((p) => p.id); const w = whatIf(m, me.id, edits, f); const tag = `seed ${seed}.${k} ${me.id} ${JSON.stringify(f)} ${JSON.stringify(edits)}`;
        assert.equal(w.n, ids.length, tag + ' n'); assert.deepEqual(w.list.map((x) => x.id).sort(), [...ids].sort(), tag + ' list');
        for (const [side, g] of [['before', old], ['after', now]]) { near(w[side].total, g.total.get(me.id), EPS, `${tag} ${side}.total`); near(w[side].pct, g.pct(me.id), 0.03, `${tag} ${side}.pct`); rankOk(g, ids, me.id, w[side].rank, side === 'before' ? 0.001 : EPS, `${tag} ${side}`); }
        for (const x of w.list) { near(x.total, now.total.get(x.id), EPS, `${tag} list ${x.id}`); rankOk(now, ids, x.id, x.rank, EPS, `${tag} list ${x.id}`); rankOk(old, ids, x.id, x.was, 0.001, `${tag} was ${x.id}`); if (!now.inc.has(x.id)) near(x.pct, now.pct(x.id), 0.03, `${tag} list pct ${x.id}`); }
        for (const [lv, e] of Object.entries(edits)) { const i = lv - 1; const s = w.stage[lv]; assert.ok(s, tag + ' stage ' + lv); near(s.after.pct, now.stage[i].pct.get(me.id), 0.03, `${tag} stage ${lv} after`); if (me.run[i]) near(s.before.pct, old.stage[i].pct.get(me.id), 0.03, `${tag} stage ${lv} before`);
          const mine = now.stage[i].v.get(me.id); const others = ids.filter((q) => q !== me.id && now.stage[i].v.has(q)).map((q) => now.stage[i].v.get(q)); const d = hf ? 0.0002 : 0.001;
          const lo = 1 + others.filter((y) => (hf ? y > mine + d : y < mine - d)).length; const hi = 1 + others.filter((y) => (hf ? y >= mine - d : y <= mine + d)).length; assert.ok(s.after.rank >= lo && s.after.rank <= hi, `${tag} stage ${lv} rank ${s.after.rank}, expected ${lo}..${hi}`); void e; }
        if (!Object.keys(edits).length) assert.deepEqual(w.after, w.before, tag + ' no edits');
      }
    }
  });
});

describe('What the mistakes cost, and the match story', () => {
  const { mistakeCost, rankStory } = require('./load.js');
  test('hf: misses become A, C and D counted apart (hand-computed)', () => {
    const m = build(uspsa()); const c = mistakeCost(m, 'cid', scope({ div: 'CO' }));
    assert.deepEqual(c.count, { M: 1, NS: 0, Proc: 0 });
    near(c.points, 10, 1e-6); near(c.hits, 70 / 3, 0.001); // S1 90/15 = HF 6 -> 60; all A: 56.67 + 41.67
    assert.equal(c.before.rank, 3); assert.equal(c.after.rank, 3);
    const a = mistakeCost(m, 'bob', scope({ div: 'CO' })); near(a.points, 0, 1e-9); assert.equal(a.after.rank, 2);
  });
  test('time: penalties taken off, place from the whole re-score', () => {
    const m = build(timeplus()); const c = mistakeCost(m, 'gus', ALL);
    near(c.seconds, 10, 1e-9); assert.equal(c.before.rank, 3); assert.equal(c.after.rank, 2); // 50.00 ties with fay
    assert.equal(mistakeCost(build(steel()), 'kit', ALL), null, 'Steel: nothing to split');
  });
  test('silent when the hits do not explain the score, or outside the Division', () => {
    const fx = uspsa(); find(fx, 1, 'cid').details.HF = '3.0000'; assert.equal(mistakeCost(build(fx), 'cid', ALL), null);
    assert.equal(mistakeCost(build(uspsa()), 'dee', scope({ div: 'CO' })), null);
  });
  test('story: place after each Stage in shooting order', () => {
    const m = build(uspsa()); const [one, two] = m.stages; const CO = scope({ div: 'CO' });
    assert.deepEqual(rankStory(m, 'ann', CO, [one, two]), [1, 1]); assert.deepEqual(rankStory(m, 'ann', CO, [two, one]), [2, 1]);
    assert.deepEqual(rankStory(m, 'dee', CO, [one, two]), [null, null]); assert.deepEqual(rankStory(m, 'ann', ALL, [one, two]), [2, 2]);
    const t = build(timeplus()); assert.deepEqual(rankStory(t, 'gus', ALL, t.stages), [3, 3]);
    const fx = timeplus(); drop(fx, 1, 'gus'); const u = build(fx); assert.deepEqual(rankStory(u, 'gus', ALL, u.stages), [null, null]); assert.equal(rankStory(u, 'fay', ALL, u.stages)[1], 2);
  });
});

describe('Time or points?', () => {
  const { timeOrPoints, rankOf: rank, resOf: res } = require('./load.js');
  const { makeMatch } = require('./fixtures.js');
  test('hf: hand-computed, both parts add up to the official gap', () => {
    const g = timeOrPoints(build(uspsa()), 'cid', scope({ div: 'CO' }));
    assert.deepEqual(g.list.map((x) => [x.id, x.rank]), [['ann', 1], ['bob', 2]]);
    const bob = g.list[1]; // S1 82.5 pts x (1/12 - 1/15) x 10 + S2 40 x (1/10 - 1/12) x 10
    near(bob.gap, 50, 1e-9); near(bob.time, 20.4167, 0.001); near(bob.hits, 29.5833, 0.001);
  });
  test('nothing above, another Division, Steel: null', () => {
    const m = build(uspsa());
    assert.equal(timeOrPoints(m, 'ann', scope({ div: 'CO' })), null); assert.equal(timeOrPoints(m, 'dee', scope({ div: 'CO' })), null);
    const st = build(steel()); st.shooters.forEach((s) => assert.equal(timeOrPoints(st, s.id, ALL), null));
  });
  test('a gap the Stages do not explain (match-level penalty) is left out', () => {
    const fx = uspsa(); find(fx, 0, 'bob').result = '115.0000';
    assert.deepEqual(timeOrPoints(build(fx), 'cid', scope({ div: 'CO' })).list.map((x) => x.id), ['ann']);
  });
  // Fixed Time: nobody has a time on the Stage. With and without a hit factor: the live shape was never seen
  const fixedTime = (level, hf) => {
    const fx = makeMatch({ sport: 'uspsa', shooters: 81, stages: 6 });
    fx.results[level].forEach((r) => { r.details = { ...r.details, Time: '0.00', HF: hf ? r.details.HF : '0.0000' }; });
    return buildModel(fx.matchDef, fx.scores, fx.results);
  };
  for (const hf of [true, false]) test(`a Stage without times, ${hf ? 'with' : 'without'} hit factors: its gap is all hits`, () => {
    const plain = makeMatch({ sport: 'uspsa', shooters: 81, stages: 6 }); const full = buildModel(plain.matchDef, plain.scores, plain.results);
    const m = fixedTime(3, hf); let seen = 0; let before = 0;
    m.shooters.forEach((s) => {
      const sc = scope({ div: s.div }); const was = timeOrPoints(full, s.id, sc); const g = timeOrPoints(m, s.id, sc);
      if (was && was.list) before += 1;
      if (!g || !g.list) return;
      seen += 1; assert.deepEqual(g.untimed.map((st) => st.level), [3]);
      g.list.forEach((x) => { near(x.time + x.hits, x.gap, 0.15, x.id); near(x.gap, res(m.rows[0].get(x.id), s.div) - res(m.rows[0].get(s.id), s.div), 1e-9); });
    });
    assert.ok(before > 50 && seen === before, `${seen} of ${before}`);
  });
  test('a Stage without times, hand-computed', () => {
    const fx = uspsa(); fx.results[2].forEach((r) => { r.details.Time = '0.00'; r.details.HF = '0.0000'; });
    const bob = timeOrPoints(build(fx), 'cid', scope({ div: 'CO' })).list[1];
    near(bob.time, 13.75, 0.001); near(bob.hits, 11.25 + 25, 0.001); near(bob.gap, 50, 1e-9); // S1 split as before, S2 50 - 25 points
  });
  test('says why when it cannot be split', () => {
    const CO = scope({ div: 'CO' }); const why = (fx, id = 'cid') => { const g = timeOrPoints(build(fx), id, CO); return [g.why, g.stages.map((st) => st.n)]; };
    let fx = uspsa(); drop(fx, 2, 'cid'); assert.deepEqual(why(fx), ['missed', [2]]);
    fx = uspsa(); find(fx, 1, 'cid').details.Time = '0.00'; assert.deepEqual(why(fx), ['missed', [1]]); // only this shooter has no time
    fx = uspsa(); fx.results[2].forEach((r) => { r.details.HF = '0.0000'; }); assert.deepEqual(why(fx), ['scoring', [2]]);
    fx = uspsa(); drop(fx, 1, 'ann'); assert.deepEqual(why(fx, 'bob'), ['above', []]);
  });
  for (const sport of ['uspsa', 'hf', 'idpa', 'timeplus']) test(`${sport}: every shooter, every scope`, () => {
    const fx = makeMatch({ sport, shooters: 80, stages: 7 }); const m = buildModel(fx.matchDef, fx.scores, fx.results);
    let seen = 0;
    m.shooters.forEach((s) => [ALL, scope({ div: s.div }), scope({ div: s.div, cls: s.cls })].forEach((sc) => {
      const g = timeOrPoints(m, s.id, sc); if (!g || !g.list) return;
      const mine = m.rows[0].get(s.id); seen += 1; assert.ok(g.list.length <= 5);
      g.list.forEach((x, i) => {
        const r = m.rows[0].get(x.id); near(x.time + x.hits, x.gap, 0.17, x.id); near(x.gap, Math.abs(res(r, sc.div) - res(mine, sc.div)), 1e-9);
        assert.ok(x.rank === rank(r, sc.div) && x.rank < rank(mine, sc.div) && (!i || x.rank >= g.list[i - 1].rank) && inScope(m.shooters.get(x.id), sc));
      });
    }));
    assert.ok(seen > 150, String(seen));
  });
});

describe('Result card', () => {
  const { cardData, cardFile } = require('./load.js');
  test('official places and Stage %, whatever the filter', () => {
    const fx = uspsa(); const c = cardData(build(fx), fx.def, 'cid');
    assert.deepEqual(c.places, [{ rank: 3, of: 3, label: 'CO' }, { rank: 2, of: 2, label: 'Class M' }, { rank: 4, of: 4, label: 'overall' }]);
    assert.deepEqual(c.stages, [{ label: 'S1', pct: 50 }, { label: 'S2', pct: 50 }]); assert.equal(c.pct, 53.57);
    assert.equal(c.facts, 'A 19  ·  C 5  ·  D 5  ·  M 1  ·  27.00 s'); assert.equal(cardFile(c), '2026-01-02 Test Cup Cid Cole.png');
    assert.equal(cardFile({ date: '2026-01-02', match: 'A/B: "C" <d>?', name: 'X\\Y' }), '2026-01-02 A B C d X Y.png');
  });
  test('no card for a DQ or without Stages', () => {
    const fx = uspsa(); fx.def.match_shooters[2].sh_dq = true; assert.equal(cardData(build(fx), fx.def, 'cid'), null);
    const m = build(uspsa()); m.stages = []; assert.equal(cardData(m, {}, 'ann'), null);
  });
});
