'use strict';
// Results page in a real browser, on the emulated site. Run: node --test results.test.js
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { launch } = require('./harness');
const script = path.resolve(process.env.SCRIPT || path.join(__dirname, '../practiscore-plus.user.js'));
let h;
before(async () => { h = await launch(); });
after(() => h.close());
const open = async (spec, storage = {}, extra = {}) => { const t = await h.open('/results/all/' + spec, { script, storage, ...extra }); await t.panelReady(); return t; };
const scopeIds = (t) => t.page.evaluate(() => { // the truth, straight from the page data
  const k = (s) => { const e = document.querySelector(s); return e.selectedIndex ? e.selectedOptions[0].getAttribute('key') : ''; };
  const [d, c] = [k('#divisionLevel'), k('#classLevel')];
  return matchDef.match_shooters.filter((s) => (!d || s.sh_dvp === d) && (!c || s.sh_grd === c)
    && (s.sh_dq || results[+document.querySelector('#resultLevel').value].some((r) => r.shooterId === s.sh_uid))).map((s) => s.sh_uid).sort();
});
const tableIds = async (t) => (await t.table()).map((r) => r.id).sort();

for (const spec of ['uspsa-80-6', 'hf-40-4', 'idpa-40-5', 'timeplus-40-5', 'scsa-40-5', 'uspsa-40-5-let']) {
  test(`${spec}: every tab renders, Stage tabs need no page loads`, async () => {
    const t = await open(spec);
    for (const tab of ['rank', 'heat', 'trend', 'whatif']) {
      await t.click(`#tab-${tab}`);
      const text = await t.text('#body');
      assert.ok(text.length > 60, `${tab}: ${text}`);
      assert.doesNotMatch(text, /NaN|undefined|null|Infinity/, tab);
      assert.doesNotMatch(await t.html('#body'), /NaN|undefined|Infinity/, tab);
    }
    assert.equal(t.frames.length, 0);
    assert.deepEqual(t.errors, []);
    await t.close();
  });
}

test('panel numbers equal the site table, Match and Stage, with and without Division', async () => {
  const t = await open('uspsa-80-6');
  for (const [level, div] of [[0, 0], [0, 1], [3, 1], [3, 0]]) {
    await t.choose('#resultLevel', level); await t.idle(50); await t.choose('#divisionLevel', div); await t.idle(100);
    if (await t.text('#more') === `Show all ${(await t.table()).length}`) await t.click('#more');
    const site = (await t.table()).map((r) => [r.label.split('-')[0], r.cells['%'].replace('%', '')]);
    const mine = await t.shadow((r) => [...r.querySelectorAll('.row')].map((x) => [x.querySelector('.r').textContent, x.querySelector('.pb b').textContent.replace('%', '')]));
    site.forEach(([rank, pct], i) => { assert.equal(mine[i][0], rank); if (rank !== 'DQ') assert.ok(Math.abs(mine[i][1] - pct) < 0.006, `${rank}: ${mine[i][1]} vs ${pct}`); });
  }
  await t.close();
});

test('heat map numbers equal the official Stage %', async () => {
  const t = await open('uspsa-80-6', { tab: 'heat' });
  await t.choose('#divisionLevel', 1); await t.idle(100);
  const bad = await t.page.evaluate(() => {
    const r = document.querySelector('#psplus').shadowRoot;
    const lv = [...r.querySelectorAll('thead th')].slice(1, -1).map((x) => +x.textContent.slice(1));
    const nums = matchDef.match_stages.filter((s) => !s.stage_deleted).map((s) => +s.stage_number);
    let bad = 0, seen = 0;
    r.querySelectorAll('tbody tr').forEach((tr) => {
      const id = tr.querySelector('[data-id]').dataset.id;
      [...tr.querySelectorAll('td')].slice(0, -1).forEach((td, i) => {
        const row = results[nums.indexOf(lv[i]) + 1].find((x) => x.shooterId === id);
        if (td.textContent === '—') return;
        seen++; if (Math.abs(parseFloat(td.textContent) - row.percent) > 0.051) bad++;
      });
    });
    return [bad, seen > 50];
  });
  assert.deepEqual(bad, [0, true]);
  await t.close();
});

test('Class M shows M only (the site also shows GM)', async () => {
  const t = await open('uspsa-80-6');
  await t.click('#cls .chip:text-is("M")'); await t.idle(100);
  assert.deepEqual([...new Set((await t.table()).map((r) => r.cells.Class))], ['M']);
  assert.equal(await t.shadow((r) => r.querySelector('#cls .chip.on').textContent), 'M');
  await t.click('#cls .chip.on'); await t.idle(100);
  assert.equal((await t.table()).length, 80);
  await t.close();
});

test('site bug repaired: Class C → Division → clear Class brings everybody back', async () => {
  const t = await open('uspsa-80-6');
  await t.click('#cls .chip:text-is("C")'); await t.click('#only'); await t.click('#div .chip:nth-of-type(2)'); await t.idle(100);
  assert.deepEqual(await tableIds(t), await scopeIds(t));
  await t.click('#cls .chip.on'); await t.idle(200);
  assert.deepEqual(await tableIds(t), await scopeIds(t));
  assert.ok(new Set((await t.table()).map((r) => r.cells.Class)).size > 1);
  await t.close();
});

test('switching straight from Class to Class after a Division, and from a q_class URL', async () => {
  const t = await open('uspsa-80-6');
  await t.click('#cls .chip:text-is("C")'); await t.click('#only'); await t.click('#div .chip:nth-of-type(2)');
  for (const c of ['M', 'GM', 'B', 'A', 'C']) { await t.click(`#cls .chip:text-is("${c}")`); await t.idle(80); assert.deepEqual(await tableIds(t), await scopeIds(t), c); }
  await t.close();
  const u = await open('uspsa-80-6?q_class=3');
  for (const c of ['GM', 'M', 'D']) { await u.click(`#cls .chip:text-is("${c}")`); await u.idle(80); const ids = await tableIds(u); assert.ok(ids.length, c); assert.deepEqual(ids, await scopeIds(u), c); }
  await u.close();
});

test('Category matches exactly (Senior is not Super Senior)', async () => {
  const t = await open('uspsa-300-12');
  await t.choose('#categoryLevel', 'Senior'); await t.idle(100);
  const cats = (await t.table()).map((r) => r.cells.Cats.split(',').map((x) => x.trim()));
  assert.ok(cats.length && cats.every((c) => c.includes('Senior')));
  await t.close();
});

test('page data that changes later is picked up', async () => {
  const t = await open('uspsa-80-6');
  await t.page.evaluate(() => { results = JSON.parse(JSON.stringify(results)); results[0].forEach((r) => { r.percent = '50.00'; }); });
  await t.choose('#divisionLevel', 1); await t.idle(100);
  assert.equal(await t.text('.row .pb b'), '50.00%');
  await t.close();
});

test('slider: handles on one spot can be pulled apart both ways', async () => {
  const t = await open('uspsa-80-6');
  const b = await (await t.locator('.trk')).boundingBox();
  const drag = async (from, to) => { await t.page.mouse.move(b.x + b.width * from, b.y + 12); await t.page.mouse.down(); await t.page.mouse.move(b.x + b.width * to, b.y + 12, { steps: 5 }); await t.page.mouse.up(); await t.idle(60); return t.text('.val'); };
  assert.equal(await drag(1, 0.5), '0% – 50%'); assert.equal(await drag(0, 0.5), '50% – 50%');
  assert.equal(await drag(0.51, 0.2), '20% – 50%'); assert.equal(await drag(0.2, 0.5), '50% – 50%'); assert.equal(await drag(0.49, 0.8), '50% – 80%');
  await t.close();
});

test('What if: tied shooters share the official rank', async () => {
  const t = await open('scsa-40-5', { tab: 'whatif' });
  const opts = await t.shadow((r) => [...r.querySelector('#wi-who').options].map((o) => [o.value, parseInt(o.textContent, 10)]));
  for (const [id, rank] of opts.slice(0, 38).filter((x, i, a) => a.some((y) => y !== x && y[1] === x[1]))) {
    await (await t.locator('#wi-who')).selectOption(id);
    assert.match(await t.text('.wi-big'), new RegExp(`^Rank ${rank} of`));
  }
  await t.close();
});

test('chips: Class strongest first, X/U last; Division in site order', async () => {
  const t = await open('uspsa-80-6');
  assert.deepEqual(await t.texts('#cls .chip'), ['All Class', 'GM', 'M', 'A', 'B', 'C', 'D', 'U']);
  const site = await t.page.evaluate(() => [...document.querySelector('#divisionLevel').options].slice(1).map((o) => o.text));
  assert.deepEqual((await t.texts('#div .chip')).slice(1), site);
  await t.close();
});

test('% slider filters table and panel; keyboard; nobody in range; Reset', async () => {
  const t = await open('uspsa-80-6', { me: 'keepme' });
  await (await t.locator('.th.hi')).focus();
  for (let i = 0; i < 3; i++) await t.page.keyboard.press('PageDown');
  await t.idle(200);
  const pct = (await t.table()).map((r) => parseFloat(r.cells['%']));
  assert.ok(pct.length && pct.length < 80 && pct.every((p) => p <= 70.006), String(pct.slice(0, 3)));
  assert.equal(await t.text('.val'), '0% – 70%');
  assert.equal(await t.shadow((r) => r.querySelector('.th.hi').getAttribute('aria-valuenow')), '70');
  // drag with the mouse to an empty range
  const b = await (await t.locator('.trk')).boundingBox();
  await t.page.mouse.move(b.x + b.width * 0.7, b.y + 12); await t.page.mouse.down(); await t.page.mouse.move(b.x + 1, b.y + 12, { steps: 4 }); await t.page.mouse.up(); await t.idle(100);
  if (!(await t.table()).length) assert.match(await t.text('#body'), /Nobody in this % range/);
  await t.click('#only'); await t.click('#div .chip:nth-of-type(3)'); await t.idle(100);
  await t.click('#reset'); await t.idle(200);
  assert.equal((await t.table()).length, 80);
  assert.equal(await t.text('.val'), 'All');
  assert.equal(await t.shadow((r) => r.querySelector('#me').value), 'keepme');
  assert.deepEqual(await t.texts('#picks .chip.on'), ['All Class']);
  assert.match(await t.text('#only'), /^Division: All/);
  await t.close();
});

test('panel survives Division and Stage switches: same node, focus kept', async () => {
  const t = await open('uspsa-80-6');
  await t.page.evaluate(() => { window.__host = document.querySelector('#psplus'); });
  await t.click('#only'); await t.click('#div .chip:nth-of-type(3)'); await t.idle(100);
  assert.equal(await t.page.evaluate(() => window.__host === document.querySelector('#psplus') && document.querySelectorAll('#psplus').length === 1), true);
  assert.equal(await t.shadow((r) => !!r.activeElement && r.activeElement.id === 'only'), true);
  await t.choose('#resultLevel', 2); await t.idle(100);
  assert.match(await t.text('#scope'), /Stage winner/);
  await t.close();
});

test('panel hides while the site shows a single shooter', async () => {
  const t = await open('uspsa-80-6');
  await t.page.evaluate(() => { document.querySelector('#mainResultsDiv').style.display = 'none'; }); await t.idle(50);
  assert.equal(await t.page.evaluate(() => getComputedStyle(document.querySelector('#psplus')).display), 'none');
  await t.page.evaluate(() => { document.querySelector('#mainResultsDiv').style.display = ''; }); await t.idle(50);
  assert.equal(await t.page.evaluate(() => getComputedStyle(document.querySelector('#psplus')).display), 'block');
  await t.close();
});

test('I am: highlight in table, fixed column and panel; no matter the word order', async () => {
  const t = await open('uspsa-80-6');
  const name = (await t.table())[60].label.replace(/^\d+-/, '');
  await (await t.locator('#me')).fill(name.split(' ').reverse().join(' ')); await t.idle(300);
  assert.ok(await t.page.evaluate(() => document.querySelectorAll('#mainResultsTable tr.psp-me').length) >= 1);
  assert.ok(await t.page.evaluate(() => document.querySelectorAll('.DTFC_Cloned tbody tr.psp-me').length) >= 1);
  assert.ok(await t.count('.row.me') >= 1, 'pinned below the top 40');
  await t.close();
});

test('What if: a better score moves you up, clearing returns to the official rank', async () => {
  const t = await open('uspsa-80-6', { tab: 'whatif' });
  const who = await t.shadow((r) => r.querySelector('#wi-who').options[20].value);
  await (await t.locator('#wi-who')).selectOption(who);
  assert.match(await t.text('.wi-big'), /^Rank 21 of 78 · /);
  await (await t.locator('#wi-time')).fill('3'); await t.idle(50);
  const m = (await t.text('.wi-big')).match(/^Rank 21 → (\d+)/);
  assert.ok(+m[1] < 21, m[0]);
  await (await t.locator('#wi-time')).fill('0'); assert.match(await t.text('#wi-out'), /above 0/);
  await t.click('#wi-clear'); assert.match(await t.text('.wi-big'), /^Rank 21 of 78/);
  await t.close();
});

test('data bars and hidden empty columns in the site table follow the checkboxes', async () => {
  const t = await open('uspsa-80-6');
  const look = () => t.page.evaluate(() => { const c = document.querySelector('#mainResultsTable tbody tr').cells; return [getComputedStyle(c[1]).backgroundImage, getComputedStyle(c[4]).backgroundImage, [...c].some((x) => getComputedStyle(x).display === 'none')]; });
  let [a, b, hid] = await look();
  assert.match(a, /linear-gradient.*100%/); assert.match(b, /linear-gradient/); assert.equal(hid, true);
  await t.click('#bars'); await t.click('#hide'); await t.idle(100);
  [a, b, hid] = await look();
  assert.deepEqual([a, b, hid], ['none', 'none', false]);
  await t.close();
});

test('Personal trend: cost of mistakes and place after each Stage; last place = official', async () => {
  const t = await open('uspsa-80-6', { tab: 'trend' });
  await t.choose('#divisionLevel', 1); await t.idle(100);
  const ids = await t.shadow((r) => [...r.querySelector('#who').options].map((o) => [o.value, parseInt(o.textContent, 10)]));
  for (const [id, rank] of ids.filter(([, r]) => r).slice(0, 12)) {
    await (await t.locator('#who')).selectOption(id);
    const places = await t.texts('.chart text.p');
    assert.equal(places[places.length - 1], String(rank), id);
    const say = await t.texts('.say');
    assert.ok(say.length && !/NaN|undefined/.test(say.join()), say.join());
  }
  await t.close();
});

test('names with HTML are shown as text', async () => {
  const t = await open('uspsa-80-6');
  await t.click('#more');
  assert.equal(await t.count('.row b b'), 0);
  assert.ok((await t.text('#body')).includes('<b>'));
  await t.close();
});

test('fallback: without page data the table features still work', async () => {
  const t = await h.open('/results/all/uspsa-40-5');
  await t.idle(500);
  await t.page.evaluate(() => { window.results = undefined; });
  await t.page.addScriptTag({ path: script });
  await t.panelReady();
  assert.equal(await t.count('.row'), 40);
  assert.match(await t.text('.row .pb b'), /^100\.00%$/);
  assert.match(await t.text('.row .hs'), /A\d+/);
  await (await t.locator('.th.hi')).focus(); await t.page.keyboard.press('PageDown'); await t.idle(200);
  assert.ok((await t.table()).every((r) => parseFloat(r.cells['%']) <= 90.006));
  await t.click('#tab-heat'); assert.match(await t.text('#body'), /not available/);
  assert.deepEqual(t.errors, []);
  await t.close();
});

test('phone width: nothing overflows the panel', async () => {
  const t = await open('uspsa-80-6', {}, { viewport: { width: 390, height: 800 } });
  for (const tab of ['rank', 'heat', 'trend', 'whatif']) {
    await t.click(`#tab-${tab}`);
    if (tab === 'trend') await t.click('#card-open');
    const over = await t.shadow((r) => { const p = r.querySelector('.panel'); return p.scrollWidth - p.clientWidth; });
    assert.ok(over <= 1, `${tab} overflows by ${over}px`);
  }
  await t.close();
});

test('Time or points: "Ahead by" equals the site, the five right above, hidden for Steel', async () => {
  const t = await open('uspsa-80-6', { tab: 'trend' });
  await t.choose('#divisionLevel', 1); await t.idle(100);
  const id = await t.shadow((r) => r.querySelector('#who').options[9].value);
  await (await t.locator('#who')).selectOption(id);
  const site = await t.table(); const me = site.find((r) => r.id === id);
  const rows = await t.shadow((r) => [...r.querySelectorAll('#gap tbody tr')].map((x) => [...x.cells].map((c) => c.textContent)));
  assert.equal(rows.length, 5);
  rows.forEach(([rank, name, gap, time, hits]) => {
    const n = (v) => parseFloat(v.replace('−', '-')); const s = site.find((r) => r.label === `${rank}-${name}`);
    assert.ok(Math.abs(n(gap) - (s.cells.Pts - me.cells.Pts)) < 0.06, `${gap} ${s.cells.Pts} ${me.cells.Pts}`);
    assert.ok(Math.abs(n(time) + n(hits) - n(gap)) < 0.26);
  });
  assert.match(await t.text('#gap .say'), /^Time or points\? The 5 above lead by [\d.]+ match pts on average: time [+−]?[\d.]+, hits [+−]?[\d.]+\. \d of 5 were faster, \d of 5 had better hits\.$/);
  await t.close();
  const v = await open('timeplus-40-5', { tab: 'trend' }); // the counts are the red cells
  for (const n of [6, 12, 20]) {
    await (await v.locator('#who')).selectOption({ index: n });
    const red = await v.shadow((r) => [3, 4].map((i) => [...r.querySelectorAll('#gap tbody tr')].filter((x) => x.cells[i].className === 'wi-down').length));
    assert.match(await v.text('#gap .say'), new RegExp(` ${red[0]} of 5 were faster, ${red[1]} of 5 had fewer penalties\\.$`));
  }
  await v.close();
  const u = await open('scsa-40-5', { tab: 'trend' }); assert.equal(await u.count('#gap'), 0); await u.close();
});

test('Time or points: a Stage without times keeps the table; a missed Stage gives a reason', async () => {
  const t = await h.open('/results/all/uspsa-80-6', { storage: { tab: 'trend' } });
  const missed = await t.page.evaluate(() => {
    results[3].forEach((r) => { r.details.Time = '0.00'; r.details.HF = '0.0000'; });
    return matchDef.match_shooters.find((s) => !s.sh_dq && !s.sh_del && !results[2].some((r) => r.shooterId === s.sh_uid)).sh_uid;
  });
  await t.page.addScriptTag({ path: script }); await t.panelReady();
  await (await t.locator('#who')).selectOption({ index: 20 });
  assert.equal(await t.count('#gap tbody tr'), 5);
  assert.match(await t.text('#gap .note'), /No times on S4: that gap counts as hits\.$/);
  await (await t.locator('#who')).selectOption(missed);
  assert.match(await t.text('#gap'), /^Time or points\? Not shown: no result with a time on S2\.$/);
  assert.deepEqual(t.errors, []);
  await t.close();
});

test('Result card: opens, downloads a PNG, follows the shooter, Reset closes it', async () => {
  for (const spec of ['uspsa-80-6', 'uspsa-300-24', 'idpa-40-5', 'scsa-40-5', 'timeplus-40-5']) {
    const t = await open(spec, { tab: 'trend' });
    await t.click('#card-open');
    const label = () => t.shadow((r) => r.querySelector('#card').getAttribute('aria-label'));
    const first = await label(); assert.doesNotMatch(first, /NaN|undefined|null/);
    assert.equal(await t.shadow((r) => r.querySelector('#card').width), 1280);
    const [file] = await Promise.all([t.page.waitForEvent('download'), t.click('#card-save')]);
    assert.match(file.suggestedFilename(), /^\d{4}-\d\d-\d\d Cedar Hollow .+\.png$/);
    const png = require('fs').readFileSync(await file.path());
    assert.equal(png.subarray(1, 4).toString(), 'PNG'); assert.equal(png.readUInt32BE(16), 1280);
    await t.ctx.grantPermissions(['clipboard-read', 'clipboard-write']); await t.click('#card-copy');
    await (await t.locator('#card-say')).filter({ hasText: 'Copied.' }).waitFor({ timeout: 15000 });
    assert.deepEqual(await t.page.evaluate(async () => (await navigator.clipboard.read())[0].types), ['image/png']);
    await (await t.locator('#who')).selectOption({ index: 5 }); assert.notEqual(await label(), first);
    await t.click('#reset'); await t.idle(100); assert.equal(await t.count('#card'), 0);
    assert.deepEqual(t.errors, []); assert.deepEqual(t.blocked, []);
    await t.close();
  }
});
