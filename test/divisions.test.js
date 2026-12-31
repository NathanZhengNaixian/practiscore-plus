'use strict';
// Divisions the user does not want to see: hidden and not counted. Run: node --test divisions.test.js
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { launch } = require('./harness');
const { getMatch } = require('./server');
const { withoutDivisions, buildModel, whatIf } = require('./load.js');
const script = path.resolve(process.env.SCRIPT || path.join(__dirname, '../practiscore-plus.user.js'));

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: got ${a}, expected ${b}`);
const divsOf = (m) => [...new Set(m.matchDef.match_shooters.map((s) => s.sh_dvp))];
const who = (m) => new Map(m.matchDef.match_shooters.map((s) => [s.sh_uid, s]));

test('one Division left: the whole field gets exactly its official Division numbers', () => {
  for (const spec of ['uspsa-80-6', 'uspsa-300-12']) {
    const m = getMatch(spec);
    for (const div of divsOf(m)) {
      const out = withoutDivisions(m.matchDef, m.results, new Set(divsOf(m).filter((d) => d !== div)));
      out.forEach((list, level) => {
        assert.deepEqual(new Set(list.map((r) => who(m).get(r.shooterId).sh_dvp)), new Set([div]));
        list.filter((r) => !who(m).get(r.shooterId).sh_dq).forEach((r) => {
          assert.equal(r.rankCombined, r.rank, `${spec} ${div} level ${level} place`);
          near(+r.percentCombined, +r.percent, 0.0101, `${spec} ${div} level ${level} %`);
          near(+r.resultCombined, +r.result, 0.003, `${spec} ${div} level ${level} points`);
        });
      });
    }
  }
});

test('several Divisions left: they are scored together, checked from the hit factors', () => {
  let moved = 0;
  for (const keep of [['Carry Optics', 'Limited Optics', 'Production'], ['Limited Optics', 'Limited', 'Production'], ['Open', 'PCC', 'Production', 'Single Stack']]) {
    const m = getMatch('uspsa-300-12');
    const before = JSON.stringify(m.results);
    const out = withoutDivisions(m.matchDef, m.results, new Set(divsOf(m).filter((d) => !keep.includes(d))));
    assert.equal(JSON.stringify(m.results), before, 'the original data stays');
    const ok = (r) => !who(m).get(r.shooterId).sh_dq;
    const total = new Map();
    out.slice(1).forEach((list, i) => {
      const max = Math.max(...m.results[i + 1].filter(ok).map((r) => +r.resultCombined)); // full Stage points
      const best = Math.max(...list.filter(ok).map((r) => +r.details.HF));
      list.filter(ok).forEach((r) => {
        const points = best > 0 ? (+r.details.HF / best) * max : 0;
        near(+r.resultCombined, points, 0.01, `Stage ${i + 1} points`);
        total.set(r.shooterId, (total.get(r.shooterId) || 0) + points);
      });
    });
    const order = [...total.values()].sort((a, b) => b - a);
    out[0].filter(ok).forEach((r) => {
      const old = m.results[0].find((x) => x.shooterId === r.shooterId);
      const official = m.results.slice(1).reduce((n, l) => n + +((l.find((x) => x.shooterId === r.shooterId) || {}).resultCombined || 0), 0);
      if (Math.abs(official - old.resultCombined) > 0.05) return; // a match penalty
      const v = total.get(r.shooterId);
      near(+r.resultCombined, v, 0.05, 'match points');
      near(+r.percentCombined, (v / order[0]) * 100, 0.02, 'match %');
      near(r.rankCombined, 1 + order.filter((x) => x > v + 0.01).length, 1, 'match place');
      if (r.percentCombined !== old.percentCombined) moved += 1;
      assert.deepEqual([r.rank, r.percent, r.result], [old.rank, old.percent, old.result], 'inside the Division nothing changes');
    });
    const def = { ...m.matchDef, match_shooters: m.matchDef.match_shooters.filter((s) => keep.includes(s.sh_dvp)) };
    const model = buildModel(def, null, out);
    const w = whatIf(model, out[0][1].shooterId, {}, {});
    assert.equal(w.after.rank, 2, 'What if starts from the new places');
  }
  assert.ok(moved > 10, 'the numbers do change');
});

test('nothing to hide, or another sport: no change', () => {
  const m = getMatch('uspsa-80-6');
  assert.equal(withoutDivisions(m.matchDef, m.results, new Set()), null);
  const idpa = getMatch('idpa-40-5');
  assert.equal(withoutDivisions(idpa.matchDef, idpa.results, new Set([divsOf(idpa)[0]])), null);
});

let h;
before(async () => { h = await launch(); });
after(() => h.close());
const open = async (hideDivs, storage = {}, query = '?resultsExperience=1', extra = {}) => { // classic view: there the panel has its own Division list
  const t = await h.open('/results/all/uspsa-80-6' + query, { script, storage: { hideDivs, ...storage }, ...extra });
  await t.panelReady(); await t.idle(200);
  return t;
};
const divsShown = async (t) => [...new Set((await t.panel()).map((r) => r.group.split(' · ')[0]))].sort();

test('results page: panel, chips and charts leave them out, the list of the site stays official, one click brings them back', async () => {
  const m = getMatch('uspsa-80-6');
  const all = divsOf(m).sort();
  const hidden = all.filter((d) => !['Carry Optics', 'Limited Optics', 'Production'].includes(d));
  assert.ok(hidden.length && all.length - hidden.length >= 2);
  for (const query of ['', '?resultsExperience=1']) {
    const t = await open(hidden, {}, query);
    const plain = await open([], {}, query);
    const official = await plain.panel();
    const site = await plain.table();
    assert.deepEqual(await t.table(), site);
    assert.deepEqual(await divsShown(t), all.filter((d) => !hidden.includes(d)));
    assert.equal(await t.shadow((r) => r.getElementById('gone').hidden), false);
    assert.equal(await plain.shadow((r) => r.getElementById('gone').hidden), true, 'nobody else sees the button');
    const rows = await t.panel();
    assert.deepEqual([rows[0].rank, rows[0].pct], ['1', '100.00%']);
    const want = withoutDivisions(m.matchDef, m.results, new Set(hidden))[0].filter((x) => !who(m).get(x.shooterId).sh_dq);
    assert.deepEqual(rows.filter((r) => r.rank !== 'DQ').map((r) => [r.rank, r.pct]), want.map((x) => [String(x.rankCombined), `${x.percentCombined}%`]));
    await t.click('#leave');
    assert.match(await t.text('#scope'), /without/);
    // Stage view
    await t.site('level', 2);
    assert.equal((await t.panel())[0].pct, '100.00%'); assert.deepEqual((await divsShown(t)).filter((d) => hidden.includes(d)), []);
    await t.site('level', 0);
    // inside a Division nothing changes, also not in one that is left out
    for (const d of ['Carry Optics', hidden[0]]) {
      await t.site('div', d); await plain.site('div', d);
      assert.deepEqual(await t.panel(), await plain.panel(), d);
    }
    await t.site('div', 0);
    assert.deepEqual(await divsShown(t), all.filter((d) => !hidden.includes(d)));
    // and back
    await t.click('#gone button'); await t.idle(100);
    assert.deepEqual(await t.panel(), official, 'exactly the official numbers again');
    await t.click('#gone button'); await t.idle(100);
    assert.deepEqual(await t.panel(), rows);
    for (const tab of ['heat', 'trend', 'whatif']) { await t.click(`#tab-${tab}`); assert.doesNotMatch(await t.html('#body'), /NaN|undefined|Infinity/, tab); }
    assert.deepEqual(t.errors, []);
    await t.close(); await plain.close();
  }
});

test('your own Division stays, saved results and the result card stay official', async () => {
  const m = getMatch('uspsa-80-6');
  const s = m.matchDef.match_shooters.find((x) => !x.sh_dq && x.sh_dvp === 'Carry Optics' && m.results[0].some((r) => r.shooterId === x.sh_uid));
  const others = divsOf(m).filter((d) => d !== 'Carry Optics');
  const t = await open(['Carry Optics', others[0]], { me: `${s.sh_fn} ${s.sh_ln}` });
  const shown = await divsShown(t);
  assert.ok(shown.includes('Carry Optics')); assert.ok(!shown.includes(others[0]));
  await t.click('#tab-trend'); await t.click('#card-open');
  const label = await t.shadow((r) => r.getElementById('card').getAttribute('aria-label'));
  const row = m.results[0].find((r) => r.shooterId === s.sh_uid);
  assert.match(label, new RegExp(`${row.rankCombined}(st|nd|rd|th) of \\d+ overall`));
  assert.deepEqual(t.errors, []);
  await t.close();
});

test('Leave out: pick Divisions on the page, kept for the next match', async () => {
  const m = getMatch('uspsa-80-6');
  const all = divsOf(m);
  const s = m.matchDef.match_shooters.find((x) => !x.sh_dq && x.sh_dvp === 'Carry Optics' && m.results[0].some((r) => r.shooterId === x.sh_uid));
  const t = await open([], { me: `${s.sh_fn} ${s.sh_ln}` });
  const official = await t.panel();
  const pick = (d) => t.click(`#out [data-out="${d}"]`);
  const saved = () => t.page.evaluate(() => JSON.parse(localStorage.getItem('psplus_hideDivs')));
  assert.equal(await t.shadow((r) => r.getElementById('out').hidden), true, 'closed at first');
  await t.click('#leave');
  assert.deepEqual(await t.texts('#out .chip'), await t.page.evaluate(() => [...document.querySelector('#divisionLevel').options].slice(1).map((o) => o.text)), 'same order as on the site');
  assert.equal((await t.texts('#out .chip')).length, all.length);
  assert.equal(await t.shadow((r) => r.querySelector('#out [data-out="Carry Optics"]').disabled), true, 'your own Division stays');
  await pick('Open'); await t.idle(300); await pick('PCC'); await t.idle(300);
  assert.deepEqual(await saved(), ['Open', 'PCC']);
  assert.deepEqual(await divsShown(t), all.filter((d) => !['Open', 'PCC'].includes(d)).sort());
  const want = withoutDivisions(m.matchDef, m.results, new Set(['Open', 'PCC']))[0];
  assert.deepEqual((await t.panel()).filter((r) => r.rank !== 'DQ').map((r) => r.pct), want.filter((x) => !who(m).get(x.shooterId).sh_dq).map((x) => `${x.percentCombined}%`));
  assert.deepEqual(await t.shadow((r) => [...r.querySelectorAll('#out [aria-pressed=true]')].map((c) => c.textContent).sort()), ['Open', 'PCC']);
  // the choice is used on the next page, too
  const keep = await saved();
  const next = await open(keep);
  assert.ok(!(await divsShown(next)).includes('Open'));
  // the last Division left cannot be picked
  await next.click('#leave');
  for (const d of all.filter((x) => !['Open', 'PCC', 'Production'].includes(x))) { await next.click(`#out [data-out="${d}"]`); await next.idle(250); }
  assert.deepEqual(await divsShown(next), ['Production']);
  assert.equal(await next.shadow((r) => r.querySelector('#out [data-out="Production"]').disabled), true);
  assert.deepEqual(next.errors, []);
  await next.close();
  await pick('Open'); await t.idle(300); await pick('PCC'); await t.idle(300);
  assert.deepEqual(await saved(), []);
  assert.deepEqual(await t.panel(), official, 'nothing picked = the official table');
  assert.deepEqual(t.errors, []);
  await t.close();
});

test('Leave out is only there for USPSA, and not in the Android app', async () => {
  const idpa = await h.open('/results/all/idpa-40-5', { script });
  await idpa.panelReady();
  assert.equal(await idpa.shadow((r) => r.getElementById('leave').hidden), true);
  await idpa.close();
  const t = await open(['Open']);
  assert.equal(await t.shadow((r) => r.getElementById('leave').hidden), false);
  await t.page.evaluate(() => { window.psPlusDivs = true; });
  await t.site('cls', 1);
  assert.equal(await t.shadow((r) => r.getElementById('leave').hidden), true);
  await t.close();
});

test('Division drawer and Leave out drawer: one place, and they never contradict each other', async () => {
  const t = await open([]);
  const official = await t.panel();
  const shut = (id) => t.shadow((r, x) => r.getElementById(x).hidden, id);
  const expanded = () => t.shadow((r) => [...r.querySelectorAll('[data-drawer]')].map((b) => b.getAttribute('aria-expanded')).join());
  assert.deepEqual([await shut('div'), await shut('out'), await expanded()], [true, true, 'false,false']);
  await t.click('#only'); assert.deepEqual([await shut('div'), await shut('out'), await expanded()], [false, true, 'true,false']);
  await t.click('#leave'); assert.deepEqual([await shut('div'), await shut('out'), await expanded()], [true, false, 'false,true'], 'the other one closes');
  await t.page.keyboard.press('Escape'); assert.deepEqual([await shut('div'), await shut('out')], [true, true]);
  // picking one Division closes the drawer and the button says what is shown
  await t.click('#only'); await t.click('#div .chip:text-is("PCC")'); await t.idle(300);
  assert.equal(await shut('div'), true); assert.equal(await t.text('#only'), 'Division: PCC'); assert.deepEqual(await divsShown(t), ['PCC']);
  // leave out another one: PCC stays alone, and the panel says when it starts
  await t.click('#leave'); await t.click('#out [data-out="Open"]'); await t.idle(300);
  assert.deepEqual(await divsShown(t), ['PCC']); assert.equal(await shut('gone'), true);
  assert.match(await t.text('#out .note'), /Now only PCC is shown/);
  // leave out the one that is shown: back to everybody else
  await t.click('#out [data-out="PCC"]'); await t.idle(400);
  assert.equal(await t.text('#only'), 'Division: All'); assert.equal(await shut('gone'), false);
  const now = await divsShown(t); assert.ok(now.length > 1 && !now.includes('PCC') && !now.includes('Open'), String(now));
  // a Division left out is not offered in the other drawer
  await t.click('#only'); const offered = await t.texts('#div .chip'); assert.ok(!offered.includes('PCC') && !offered.includes('Open') && offered.includes('Production'));
  // Reset closes the drawer and keeps the choice
  await t.click('#reset'); await t.idle(300);
  assert.equal(await shut('div'), true); assert.deepEqual(await divsShown(t), now);
  await t.click('#leave'); await t.click('#out [data-out="PCC"]'); await t.idle(250); await t.click('#out [data-out="Open"]'); await t.idle(300);
  assert.deepEqual(await t.panel(), official);
  assert.deepEqual(t.errors, []);
  await t.close();
});

test('typing "I am" brings your own Division back at once', async () => {
  const m = getMatch('uspsa-80-6');
  const s = m.matchDef.match_shooters.find((x) => !x.sh_dq && x.sh_dvp === 'PCC' && m.results[0].some((r) => r.shooterId === x.sh_uid));
  const t = await open(['PCC', 'Open']);
  assert.ok(!(await divsShown(t)).includes('PCC'));
  await t.click('#leave');
  await (await t.locator('#me')).fill(`${s.sh_fn} ${s.sh_ln}`); await t.idle(600);
  const now = await divsShown(t); assert.ok(now.includes('PCC') && !now.includes('Open'), String(now));
  assert.equal(await t.text('#gone'), 'Without Open');
  assert.equal(await t.shadow((r) => r.querySelector('#out [data-out="PCC"]').disabled), true);
  await (await t.locator('#me')).fill(''); await t.idle(600);
  assert.ok(!(await divsShown(t)).includes('PCC'));
  assert.deepEqual(t.errors, []);
  await t.close();
});

test('Class buttons run from the strongest down, whichever way round the match stores its Classes', async () => {
  const want = ['All Class', 'GM', 'M', 'A', 'B', 'C', 'D', 'U'];
  for (const stored of [['U', 'D', 'C', 'B', 'A', 'M', 'GM'], ['GM', 'M', 'A', 'B', 'C', 'D', 'U'], ['D', 'C', 'B', 'A', 'M', 'GM', 'U'], ['U', 'GM', 'M', 'A', 'B', 'C', 'D'], ['A', 'B', 'C', 'D', 'GM', 'M', 'U']]) {
    const t = await open([], {}, '', { patch: (c) => { c.matchDefinition.match_cls = stored; } });
    const got = await t.texts('#cls .chip');
    assert.deepEqual(got, want, stored.join());
    await t.close();
  }
});

test('the filters keep a row of their own at every width, and Reset stays on the first one', async () => {
  const t = await open(['Open']);
  for (const width of [2552, 1600, 1200, 900]) {
    await t.page.setViewportSize({ width, height: 900 }); await t.idle(150);
    const y = await t.shadow((r) => ['reset', 'only', 'leave', 'cls', 'gone'].map((id) => { const b = r.getElementById(id).getBoundingClientRect(); return b.top + b.height / 2; }));
    assert.ok(y[1] > y[0] + 15, `${width}: below Reset`);
    assert.ok(Math.abs(y[1] - y[2]) < 4, `${width}: both buttons in one row`);
    if (width >= 1200) assert.ok(Math.abs(y[1] - y[3]) < 4 && Math.abs(y[1] - y[4]) < 4, `${width}: Class and Without next to them`);
  }
  await t.close();
});

test('official totals of 0 stay 0, Stages without results stay as they are, similar Division names are kept apart', async () => {
  const m = getMatch('uspsa-80-6');
  const zero = m.results.map((l, i) => (i === 0 ? l.map((r, k) => (k === l.length - 1 ? { ...r, resultCombined: '0.0000', result: '0.0000' } : r)) : l));
  const last = zero[0][zero[0].length - 1].shooterId;
  const out = withoutDivisions(m.matchDef, zero, new Set(['Open', 'PCC'].filter((d) => who(m).get(last).sh_dvp !== d)));
  assert.equal(+out[0].find((r) => r.shooterId === last).resultCombined, 0);
  const hole = m.results.slice(); hole[3] = null;
  assert.equal(withoutDivisions(m.matchDef, hole, new Set(['Open']))[3], null);
  // "PCC Optics" and "Production Optics" both shorten to PO
  const long = { PCC: 'PCC Optics', Production: 'Production Optics' };
  const t = await open(['PCC Optics'], {}, '', { patch: (c) => { c.matchDefinition.match_shooters.forEach((x) => { x.sh_dvp = long[x.sh_dvp] || x.sh_dvp; }); c.matchDefinition.match_cats = c.matchDefinition.match_cats.map((d) => long[d] || d); } });
  const shown = await divsShown(t);
  assert.ok(shown.includes('Production Optics') && !shown.includes('PCC Optics'), String(shown));
  await t.close();
});

test('What if names an Overall without some Divisions; a first name that fits many protects nobody', async () => {
  const t = await open(['Open', 'PCC'], {});
  await t.click('#only'); await t.click('#div .chip:text-is("Carry Optics")'); await t.idle(300);
  await t.click('#tab-whatif');
  assert.match(await t.text('#wi-out'), /Overall without (Open, PCC|PCC, Open): \d+ of/);
  await t.click('#reset'); await t.click('#tab-rank'); await t.idle(300);
  const m = getMatch('uspsa-80-6');
  const letter = 'e';
  assert.ok(new Set(m.matchDef.match_shooters.filter((s) => `${s.sh_fn} ${s.sh_ln}`.toLowerCase().includes(letter)).map((s) => s.sh_dvp)).size > 3);
  await (await t.locator('#me')).fill(letter); await t.idle(500);
  assert.ok(!(await divsShown(t)).includes('Open'), 'one letter is not a name');
  const [a, b] = ['PCC', 'Open'].map((d) => m.matchDef.match_shooters.find((s) => s.sh_dvp === d && !s.sh_dq && m.results[0].some((r) => r.shooterId === s.sh_uid)));
  await (await t.locator('#me')).fill(`${a.sh_fn} ${a.sh_ln}, ${b.sh_fn} ${b.sh_ln}`); await t.idle(500);
  const now = await divsShown(t); assert.ok(now.includes('PCC') && !now.includes('Open'), 'the first name is you, the others are friends');
  assert.deepEqual(t.errors, []);
  await t.close();
});

test('every Division on the list; another tab; the search box; long button on a phone', async () => {
  const m = getMatch('uspsa-80-6');
  const t = await open(divsOf(m));
  await t.click('#leave');
  assert.match(await t.text('#out .note'), /All Divisions of this match are on your list/);
  // chosen in another tab
  await t.page.evaluate(() => { localStorage.setItem('psplus_hideDivs', '["Open"]'); window.dispatchEvent(new StorageEvent('storage', { key: 'psplus_hideDivs' })); });
  await t.idle(500);
  assert.ok(!(await divsShown(t)).includes('Open')); assert.equal(await t.text('#gone'), 'Without Open');
  await t.click('#reset'); await t.idle(300);
  await t.click('#leave');
  for (const d of ['Limited', 'Limited Optics', 'Production', 'Single Stack']) { await t.click(`#out [data-out="${d}"]`); await t.idle(200); }
  await t.page.setViewportSize({ width: 360, height: 800 }); await t.idle(300);
  const [chip, panel] = await t.shadow((r) => [r.querySelector('#gone .chip').getBoundingClientRect().right, r.querySelector('.panel').getBoundingClientRect().right]);
  assert.ok(chip <= panel, `${chip} inside ${panel}`);
  assert.deepEqual(t.errors, []);
  await t.close();
});
