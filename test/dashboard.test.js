'use strict';
// Dashboard: Division and Class next to every upcoming event. Run: node --test dashboard.test.js
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { launch } = require('./harness');
const script = path.resolve(process.env.SCRIPT || path.join(__dirname, '../practiscore-plus.user.js'));
let h;
before(async () => { h = await launch(); });
after(() => h.close());

test('every upcoming event shows its Division, Class and squad', async () => {
  const t = await h.open('/dashboard', { script });
  await t.idle(600);
  const got = await t.page.evaluate(() => [...document.querySelectorAll('.card')].map((p) => [...p.querySelectorAll('td:first-child')].map((td) => { const g = td.querySelector('.psp-ev-tag'); const q = td.querySelector('.psp-ev-squad'); return g ? [g.textContent, q && q.firstChild.data, g.style.background] : null; })));
  assert.deepEqual(got[0].map((x) => x && x[0]), ['ProductionB', 'Limited OpticsU', 'Production', '<img src=x onerror=window.__xss=1>A', null, null]);
  assert.deepEqual(got[0].slice(0, 4).map((x) => x[1]), ['Sunday 11:30 · Squad 11', 'Sunday 1:00 · Squad 12', 'Squad 3 - Start Stage 5', 'No squad yet']);
  assert.equal(got[0][0][2], got[0][2][2]);
  assert.notEqual(got[0][0][2], got[0][1][2]);
  assert.deepEqual(got[1], [null, null, null], 'nothing saved yet');
  assert.equal(await t.page.evaluate(() => window.__xss === undefined && window.__ran === undefined), true, 'nothing from those pages runs');
  assert.equal(await t.page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }).includes('Production')), false, 'nothing is stored');
  const columns = () => t.page.evaluate(() => ['.psp-ev-tag', '.psp-ev-squad', '.psp-ev-cal'].map((q) => new Set([...document.querySelectorAll(q)].map((e) => Math.round(e.getBoundingClientRect().left))).size));
  assert.deepEqual(await columns(), [1, 1, 0], 'tags and squads line up');
  const widths = () => t.page.evaluate(() => [...document.querySelectorAll('.card tr')[1].cells].map((c) => Math.round(c.getBoundingClientRect().width)));
  const now = await widths();
  await t.page.evaluate(() => document.querySelectorAll('.psp-ev-tag, .psp-ev-squad').forEach((e) => { e.dataset.left = e.style.left; e.style.left = ''; }));
  assert.deepEqual(await widths(), now, 'the site columns keep their width');
  await t.page.evaluate(() => document.querySelectorAll('.psp-ev-tag, .psp-ev-squad').forEach((e) => { e.style.left = e.dataset.left; }));
  const gaps = await t.page.evaluate(() => {
    const x = (q, side) => Math.max(...[...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect()[side]));
    const names = Math.max(...[...document.querySelectorAll('.psp-ev-tag')].map((e) => e.previousElementSibling.getBoundingClientRect().right));
    return [x('.psp-ev-tag', 'left') - names, document.querySelector('.psp-ev-tag').closest('td').getBoundingClientRect().right - 8 - x('.psp-ev-squad', 'right')];
  });
  assert.ok(gaps[0] > 20 && Math.abs(gaps[0] - gaps[1]) < 8, `in the middle of the free space: ${gaps}`);
  await t.page.setViewportSize({ width: 390, height: 800 }); await t.idle(300);
  assert.equal(await t.page.evaluate(() => [...document.querySelectorAll('.psp-ev-tag')].every((e) => !e.style.left)), true, 'no gaps on a phone');
  await t.close();
});

test('several Divisions in one match: results once, last squad remembered', async () => {
  const id = '00000000-0000-4000-8000-000000000000';
  const entry = (div, rank) => ({ div, cls: 'B', mem: '', dq: false, rank, of: 9, pct: 80, rankAll: rank, ofAll: 20, pctAll: 70, result: 1, hits: {}, stages: [] });
  const matches = { [id]: { name: 'Recent Match 0', date: '2026-12-01', type: 'uspsa', entries: [entry('Production', 1), entry('Limited Optics', 2), entry('Carry Optics', 3)] } };
  const rows = `document.addEventListener('DOMContentLoaded', () => { const r = document.querySelector('#matchesTable tbody tr'); r.after(r.cloneNode(true), r.cloneNode(true)); });`;
  const t = await h.open('/dashboard', { script, init: rows, storage: { 'history:ann example': { on: true, matches }, lastSquads: [{ name: 'Old', date: '2020-01-01', last: '2020-01-01T09:00' }, { name: 'Other', date: '2099-01-01', last: '2099-01-01T09:00' }] } });
  await t.idle(600);
  assert.equal(await t.page.evaluate(() => document.querySelectorAll('#matchesTable tbody tr').length), 5);
  assert.deepEqual(await t.page.evaluate(() => [...document.querySelectorAll('.psp-ev-res')].map((b) => b.querySelectorAll('.psp-ev-tag').length)), [3]);
  const saved = await t.page.evaluate(() => JSON.parse(localStorage.psplus_lastSquads));
  assert.deepEqual(saved.map((x) => x.name), ['Other'], 'one entry of Demo Match could not be read: no guess, and the old one is gone');
  await t.close();
  const two = `document.addEventListener('DOMContentLoaded', () => [...document.querySelectorAll('td a[href*="/shooter/"]')].slice(2).forEach((a) => a.closest('tr').remove()));`;
  const u = await h.open('/dashboard', { script, init: two }); await u.idle(600);
  assert.deepEqual(await u.page.evaluate(() => JSON.parse(localStorage.psplus_lastSquads)), [{ name: 'Demo Match', date: '2027-01-02', last: '2027-01-03T13:00' }], 'Sunday 1:00 PM, the later of two');
  await u.close();
});

test('calendar: one file for all, right day and half of the day, nothing twice, changes update', async () => {
  const fs = require('fs');
  const t = await h.open('/dashboard', { script }); await t.idle(600);
  const label = () => t.page.textContent('.psp-ev-ics');
  const click = async (sel = '.psp-ev-ics') => { const [f] = await Promise.all([t.page.waitForEvent('download'), t.page.click(sel)]); return fs.readFileSync(await f.path(), 'utf8'); };
  const count = (ics) => (ics.match(/BEGIN:VEVENT/g) || []).length;
  const marks = () => t.page.evaluate(() => [...document.querySelectorAll('.psp-ev-cal')].map((e) => e.textContent));
  assert.equal(await label(), 'Add all to calendar (5)'); // the sixth page failed
  const ics = await click();
  assert.equal(count(ics), 5);
  assert.match(ics, /DTSTART:20270103T113000\r\n/); // Sunday, not the first day
  assert.match(ics, /DTSTART:20270103T130000\r\n/); // "1:00" is the afternoon
  assert.match(ics, /DTSTART;VALUE=DATE:20270102\r\n/); // no time in the squad name, two-day match
  assert.match(ics, /SUMMARY:Demo Match – Production\r\n/); assert.match(ics, /LOCATION:Demo Range/);
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.doesNotMatch(ics, /\/shooter\//, 'the private registration address stays out');
  assert.equal(new Set(ics.match(/UID:.*/g)).size, 5);
  assert.equal(await label(), '✓ All in calendar'); assert.equal((await marks()).filter((x) => x === '✓').length, 5);
  assert.equal(await t.page.evaluate(() => new Set([...document.querySelectorAll('.psp-ev-cal')].map((e) => Math.round(e.getBoundingClientRect().left))).size), 1);
  await t.page.reload(); await t.idle(600);
  assert.equal(await label(), '✓ All in calendar', 'remembered');
  // one squad moved, one entry is new, one was withdrawn
  await t.page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /calendar/.test(x)); const c = JSON.parse(localStorage[k]); const [a, b] = Object.keys(c); c[a].print = 'old'; delete c[b]; c.zzz = { print: 'x', seq: 0, title: 'Gone Match – PCC', start: '2099-01-01T00:00' }; localStorage[k] = JSON.stringify(c); });
  await t.page.reload(); await t.idle(600);
  assert.equal(await label(), 'Add 1 new + Update 1 changed in calendar'); assert.ok((await marks()).includes('changed'));
  assert.match(await t.page.textContent('.psp-ev-msg'), /delete by hand: Gone Match – PCC/);
  const next = await click(); assert.equal(count(next), 2); assert.equal((next.match(/SEQUENCE:1/g) || []).length, 1);
  assert.ok(next.match(/UID:.*/g).every((u) => ics.includes(u)), 'same event ids');
  await t.page.click('.psp-ev-msg button'); // Undo
  assert.equal(await label(), 'Add 1 new + Update 1 changed in calendar');
  assert.deepEqual(t.errors.filter((e) => !/500/.test(e)), []);
  await t.close();
});

test('my results: saved when a match is opened, shown on the Dashboard, kept per account', async () => {
  const { getMatch } = require('./server');
  const m = getMatch('uspsa-80-6');
  const row = m.results[0].find((r) => r.rank === 3);
  const me = m.matchDef.match_shooters.find((s) => s.sh_uid === row.shooterId);
  const ctx = await h.browser.newContext({ viewport: { width: 1280, height: 900 } });
  const id = '00000000-0000-4000-8000-000000000000';
  const dash = '/dashboard?as=' + encodeURIComponent(`${me.sh_ln} ${me.sh_fn}`); // the other word order
  let t = await h.open('/results/new/' + id, { script, context: ctx, storage: { me: me.sh_fn } }); await t.panelReady();
  assert.equal(await t.page.evaluate(() => Object.keys(localStorage).some((k) => /history/.test(k))), false, 'no account known: nothing saved, even with I am');
  await t.page.goto(h.server.url + dash); await t.idle(500);
  await t.page.goto(h.server.url + '/results/new/' + id); await t.panelReady();
  const saved = await t.page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /history/.test(k)))));
  assert.equal(saved.matches[id].entries.length, 1); assert.equal(saved.matches[id].entries[0].rank, 3);
  await t.page.goto(h.server.url + dash); await t.idle(500);
  assert.deepEqual(await t.page.evaluate(() => [...document.querySelectorAll('.psp-ev-res')].map((b) => b.lastChild.textContent)), [`3 of ${m.results[0].filter((r) => r.division === row.division && !m.matchDef.match_shooters.find((s) => s.sh_uid === r.shooterId).sh_dq).length} · ${Number(row.percent).toFixed(1)}%`]);
  const hist = (fn, a) => t.page.evaluate(([f, x]) => (0, eval)('(' + f + ')')(document.querySelector('#psplus-history').shadowRoot, x), [fn.toString(), a]);
  assert.match(await hist((r) => r.querySelector('#sum').textContent), /1 saved/);
  await t.page.locator('#psplus-history summary').click();
  const [csv] = await Promise.all([t.page.waitForEvent('download'), t.page.locator('#psplus-history #csv').click()]);
  assert.match(require('fs').readFileSync(await csv.path(), 'utf8'), /^\ufeffDate,Match,.*\r\n.*,3,/);
  const [bak] = await Promise.all([t.page.waitForEvent('download'), t.page.locator('#psplus-history #backup').click()]);
  await t.page.locator('#psplus-history #wipe').click(); assert.match(await hist((r) => r.querySelector('#sum').textContent), /1 saved/, 'asks first');
  await t.page.locator('#psplus-history #wipe').click(); assert.doesNotMatch(await hist((r) => r.querySelector('#sum').textContent), /1 saved/);
  await t.page.locator('#psplus-history #file').setInputFiles(await bak.path()); await t.idle(200);
  assert.match(await hist((r) => r.querySelector('#sum').textContent), /1 saved/, 'restored');
  await t.page.goto(h.server.url + '/dashboard?as=Nick%20Name'); await t.idle(400);
  await t.page.locator('#psplus-history summary').click(); await t.page.locator('#psplus-history #also').fill(`${me.sh_fn} ${me.sh_ln}`); await t.page.locator('#psplus-history #also').blur();
  await t.page.goto(h.server.url + '/results/new/' + id); await t.panelReady();
  await t.page.goto(h.server.url + '/dashboard?as=Nick%20Name'); await t.idle(400);
  assert.match(await hist((r) => r.querySelector('#sum').textContent), /1 saved/, 'found under the other name');
  await t.page.goto(h.server.url + '/dashboard?as=Other%20Person'); await t.idle(400);
  assert.equal(await t.page.evaluate(() => document.querySelectorAll('.psp-ev-res').length), 0, 'another account sees its own list only');
  await ctx.close();
});
