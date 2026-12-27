'use strict';
/* Squadding / registration module in Chromium.   node --test test/squad.test.js
 * Runs src/core.js + src/squad.js, and reference/squad-0.3.6.js next to it as the reference. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch } = require('./harness');

const ROOT = path.join(__dirname, '..');
const OLD = path.join(__dirname, 'reference', 'squad-0.3.6.js');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SQ = '/demo-match/squadding';
const REG = '/demo-match/shooter/abc';
let h; let dir; let NEW;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'psp-squad-'));
  NEW = path.join(dir, 'squad-new.js');
  fs.writeFileSync(NEW, `(() => {\n'use strict';\n${read('src/core.js')}\n${read('src/squad.js')}\nsquadModule();\n})();\n`);
  h = await launch();
});
after(async () => { await h.close(); fs.rmSync(dir, { recursive: true, force: true }); });

async function open(url, opt = {}) {
  const t = await h.open(url, { script: NEW, ...opt });
  if (opt.wait !== false) await t.panelReady();
  return t;
}

// A page of our own instead of the server's: html = body content
async function custom(url, html, opt = {}) {
  const ctx = opt.context || await h.browser.newContext({ viewport: { width: 1280, height: 900 }, ...opt.ctx });
  const body = typeof html === 'function' ? html : () => html;
  await ctx.route('**' + url, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8',
    body: `<!DOCTYPE html><html><head><title>${opt.title || 'Demo Match Squadding | PractiScore'}</title></head><body>${body()}</body></html>` }));
  // harness.open adds its own route for foreign hosts only, so ours stays in place
  return open(url, { ...opt, context: ctx });
}
const slot = (name, meta, attr = 'title') => `<span class="clearable"><span ${attr}="${name} (${meta})">${name}</span></span>`;
const EMPTY = '<span class="clearable"><span>Empty</span></span>';
const box = (label, ...slots) => `<div class="squadBox"><strong>${label}</strong>${slots.join('')}</div>`;
const squadding = (...boxes) => `<div class="squadding">${boxes.join('')}</div>`;
const radio = (label, open, ...people) => `<div class="alert"><label class="radio"><input type="radio" name="s"> ${label}
  <span class="help-block">${open} open spot(s)</span><div class="squadList"><ul>${people.map((p) => `<li><span>${p}</span></li>`).join('')}</ul></div></label></div>`;

// Everything the user sees, in a form that both versions share
const visible = (t) => t.page.evaluate(() => {
  const flat = (s) => String(s).replace(/\s+/g, ' ').trim();
  const r = document.querySelector('#psplus-squad').shadowRoot;
  const shown = (e) => e && e.getClientRects().length > 0;
  const all = (root, sel) => [...root.querySelectorAll(sel)];
  return {
    title: document.title,
    tags: all(document, '.psp-sq-tag').map((e) => `${flat(e.previousElementSibling.innerText)} | ${flat(e.innerText)} | ${e.title} | ${e.classList.contains('psp-sq-dim')}`),
    names: all(document, '.squadBox .clearable > span:first-child, .squadList li > span:first-child').map((e) => `${flat(e.innerText)} ${['friend', 'hit', 'dim'].filter((c) => e.classList.contains('psp-sq-' + c))}`),
    boxes: all(document, '.squadBox, form .alert').map((e) => ['fbox', 'pick', 'full'].filter((c) => e.classList.contains('psp-sq-' + c)).join()),
    lines: all(document, '.psp-sq-line').map((e) => `${e.previousElementSibling ? e.previousElementSibling.tagName : 'first'}: ${flat(e.innerText)}`),
    sum: flat(r.querySelector('#sum').innerText),
    alert: flat(r.querySelector('#alert').innerText),
    chips: all(r, '.chip').filter(shown).map((e) => `${e.classList.contains('on') ? '*' : ''}${flat(e.innerText)}`),
    focus: all(r, '.focus, .note').filter(shown).map((e) => flat(e.innerText)),
    mode: all(r, '.seg button').filter(shown).filter((e) => e.classList.contains('on')).map((e) => flat(e.innerText)),
    head: all(r, 'th').filter(shown).map((e) => flat(e.innerText)),
    rows: all(r, 'tr.sq').filter(shown).map((tr) => [tr.className.replace(/\s+/g, ' '), ...all(tr, 'td').filter(shown).map((td) => flat(td.innerText)
      || all(td, '.stack i').map((i) => `${i.title}@${Math.round(parseFloat(i.style.width))}`).join(', '))].join(' ; ')),
    watched: all(r, '.eye.on').length,
    toggle: r.querySelector('#toggle').textContent,
  };
});

// Records every DOM write in the page and in the panel from now on
const record = (t) => t.page.evaluate(() => {
  const all = { subtree: true, childList: true, characterData: true, attributes: true };
  window.__w = [];
  const mo = window.__mo = new MutationObserver((l) => window.__w.push(...l.map((m) => `${m.type} ${m.attributeName || ''} ${(m.target.className || m.target.nodeName)}`)));
  mo.observe(document, all);
  mo.observe(document.querySelector('#psplus-squad').shadowRoot, all);
});
const writes = (t) => t.page.evaluate(() => { const w = window.__w; window.__w = []; return w; });
const tagTexts = (t) => t.page.evaluate(() => [...document.querySelectorAll('.psp-sq-tag')].map((e) => e.innerText.replace(/\s+/g, ' ')));
const ls = (t, k) => t.page.evaluate((x) => JSON.parse(localStorage.getItem('psplus_' + x)), k);
const waitAlert = (t, on = true) => t.page.waitForFunction((x) => document.title.startsWith('● Open slot') === x, on);

// ---------- same result as 0.3.6 ----------
const SCENES = [
  ['nothing picked', {}, async () => {}],
  ['friends + only open', { sqFriends: ['a', 'mar'], sqOpenOnly: true }, async () => {}],
  ['Division', {}, async (t) => { await t.locator('.chip[data-k=div]').then((l) => l.nth(1).click()); }],
  ['Division + Class', { sqFriends: ['an'] }, async (t) => {
    await (await t.locator('.chip[data-k=div]')).nth(0).click(); await (await t.locator('.chip[data-k=cls]')).nth(2).click(); }],
  ['stronger', { sqMode: 'stronger' }, async (t) => { await (await t.locator('.chip[data-k=cls]')).nth(3).click(); }],
  ['last Class', {}, async (t) => { await (await t.locator('.chip[data-k=cls]')).last().click(); }],
  ['watch', {}, async (t) => { await (await t.locator('.eye')).nth(1).click(); await (await t.locator('.eye')).nth(0).click(); }],
  ['hidden', { sqHide: true }, async () => {}],
];
for (const url of [SQ, SQ + '?tooltip=1', REG]) {
  for (const [name, storage, act] of SCENES) {
    test(`same as 0.3.6: ${url} – ${name}`, async () => {
      const seen = [];
      for (const script of [OLD, NEW]) {
        const t = await open(url, { script, storage });
        await act(t);
        await t.idle(100);
        seen.push(await visible(t));
        assert.deepEqual(t.errors, []);
        if (url === REG) assert.equal(await t.page.evaluate(() => window.__radioClicks), 0);
        await t.close();
      }
      assert.ok(seen[0].tags.length > 100);
      assert.deepEqual(seen[1], seen[0]);
    });
  }
}

// ---------- updates ----------
test('a second render writes nothing; the page may touch other things', async () => {
  for (const url of [SQ, REG]) {
    const t = await open(url, { storage: { sqFriends: ['a'] } });
    await (await t.locator('.chip')).first().click();
    await t.idle(300);
    await record(t);
    // storage event = full render with the same data
    await t.page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: null, storageArea: localStorage })));
    await t.idle(300);
    assert.deepEqual(await writes(t), []);
    // a tooltip on a name, like Bootstrap shows it
    await t.page.evaluate(() => { const e = document.querySelector('.psp-sq-tag').previousElementSibling; e.insertAdjacentHTML('afterend', '<div class="tooltip">x</div>'); });
    await t.idle(300);
    assert.equal((await writes(t)).length, 1);
    assert.deepEqual(t.errors, []);
    await t.close();
  }
});

test('page re-render: tags are back before the next paint, no leftovers, panel untouched', async () => {
  const t = await open(SQ);
  await t.idle(300);
  const first = await visible(t);
  await record(t);
  const gap = await t.page.evaluate(async () => {
    const n = document.querySelectorAll('.psp-sq-tag').length;
    window.siteRerender();
    await Promise.resolve(); await Promise.resolve();
    return n - document.querySelectorAll('.psp-sq-tag').length;
  });
  assert.equal(gap, 0);
  await t.idle(300);
  assert.deepEqual(await visible(t), first);
  const panel = await t.page.evaluate(() => window.__w.filter((w) => /chip|stack|jump|sum/.test(w)));
  assert.deepEqual(panel, []);
  // The site keeps a copy of markup that already has our tags in it
  await t.page.evaluate(() => { const s = document.querySelector('.squadding'); s.innerHTML = String(s.innerHTML); });
  await t.idle(300);
  assert.deepEqual(await visible(t), first);
  await t.close();
});

test('one chip click changes only what it has to; focus stays on the chip', async () => {
  const t = await open(SQ);
  await t.idle(300);
  const chip = (await t.locator('.chip[data-k=div]')).nth(1);
  await chip.focus();
  await t.page.keyboard.press('Enter');
  const now = await t.shadow((r) => [r.activeElement.className, r.activeElement.getAttribute('aria-pressed')]);
  assert.deepEqual(now, ['chip on', 'true']);
  await t.page.keyboard.press('Enter');
  assert.equal(await t.shadow((r) => r.activeElement.getAttribute('aria-pressed')), 'false');
  await t.close();
});

test('sees text-only and attribute-only changes, a replaced container, squads that come late', async () => {
  let t = await open(REG);
  const spots = () => t.page.evaluate(() => document.querySelectorAll('.psp-sq-line b')[0].textContent);
  const n = +(await spots()).split('/')[0];
  await t.page.evaluate(() => { document.querySelector('.help-block').firstChild.data = '9 open spot(s)'; });
  await t.idle(300);
  assert.equal(await spots(), `${n}/${n + 9}`);
  await t.page.evaluate(() => { document.querySelector('.alert-success').classList.remove('alert-success'); document.querySelector('form .alert').classList.add('alert-success'); });
  await t.idle(300);
  assert.match((await t.texts('.jump'))[0], /★ you$/);
  assert.equal((await t.texts('.jump')).filter((x) => /★ you/.test(x)).length, 1);
  await t.close();

  t = await open(SQ);
  await t.page.evaluate(() => { document.querySelector('.squadBox .clearable > span').title = 'New Person (PCC / GM)'; });
  await t.idle(300);
  assert.equal((await tagTexts(t))[0], 'PCCGM');
  await t.page.evaluate(() => { const o = document.querySelector('.squadding'); const c = document.createElement('div'); c.className = 'squadding'; c.innerHTML = window.__squadHtml; o.parentNode.replaceChild(c, o); });
  await t.idle(300);
  assert.ok((await tagTexts(t)).length > 100);
  await t.page.evaluate(() => { document.querySelector('.squadBox .clearable').innerHTML = '<span>Empty</span>'; });
  await t.idle(300);
  assert.equal(await t.page.evaluate(() => document.querySelector('.squadBox .clearable').children.length), 1);
  await t.close();

  t = await custom('/late/squadding', '<main></main>', { wait: false });
  await t.idle(200);
  assert.equal(await t.host(), null);
  await t.page.evaluate((x) => { document.querySelector('main').innerHTML = x; }, squadding(box('Squad 1', slot('Ann Fixture', 'Open / A'), EMPTY)));
  await t.panelReady();
  assert.deepEqual(await tagTexts(t), ['OPENA']);
  await t.close();
});

// ---------- parsing ----------
test('names, Divisions and lone Classes', async () => {
  const t = await custom('/m/squadding', squadding(box('Squad 1',
    slot('Ann (AJ) Fixture', 'Open / A'), slot('Bob Fixture', 'MM'), slot('Cat Fixture', 'DM'), slot('Dan Fixture', 'PCC (Pistol Caliber) / B'),
    slot('Eve Fixture', 'Production'), slot('Fay Fixture', '/ C'), slot('Gus Fixture', 'Rifle 5.56/.223 / M'),
    '<span class="clearable"><span title="Hal (Buddy)">Hal (Buddy)</span></span>',
    '<span class="clearable"><span title="" data-original-title="Ian Fixture (Limited / D)">Ian Fixture</span></span>',
    '<span class="clearable"><span data-bs-original-title="Joy Fixture (Limited / U)">Joy Fixture</span></span>',
    slot('Kim &lt;b&gt;x&lt;/b&gt;', 'Open / X'), EMPTY)));
  const titles = await t.page.evaluate(() => [...document.querySelectorAll('.psp-sq-tag')].map((e) => e.title));
  assert.deepEqual(titles, ['Open / A', 'No division / MM', 'No division / DM', 'PCC (Pistol Caliber) / B', 'Production / no class', 'No division / C',
    'Rifle 5.56 / .223 / M', 'No division / no class', 'Limited / D', 'Limited / U', 'Open / X']);
  assert.equal(await t.text('#sum'), '11 shooters · 1 open · 1 squads');
  // A tooltip library takes the title away for a moment: not an open slot
  await t.page.evaluate(() => document.querySelector('.squadBox .clearable > span').removeAttribute('title'));
  await t.idle(300);
  assert.equal(await t.text('#sum'), '11 shooters · 1 open · 1 squads');
  assert.deepEqual(t.errors, []);
  await t.close();
});

test('registration page: brackets, extra markup, no element around the name', async () => {
  const t = await custom('/m/shooter/1', `<form><div class="pull-left"><h4>Day 1</h4>${radio('Squad 1', 1,
    'Ann (AJ) Fixture - PCC (Pistol) / A', 'Bob Fixture', 'Cat - Lee Fixture - Limited / MM', '<b>Dan</b> Fixture -\n Open / B')}
    <div class="alert"><label class="radio">Squad 2 <span class="help-block">Full</span><div class="squadList"><ul><li>Eve Fixture - Open / C</li></ul></div></label></div></div></form>`);
  const got = () => t.page.evaluate(() => [...document.querySelectorAll('.squadList li')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  const seen = await got(); // name + tag, the original "- Division / Class" text is hidden
  assert.match(seen[0], /^Ann \(AJ\) FixtureP/);
  assert.deepEqual(seen.slice(1), ['Bob FixtureND', 'Cat - Lee FixtureLIMMM', 'Dan FixtureOPENB', 'Eve FixtureOPENC']);
  await t.page.evaluate(() => { document.querySelectorAll('.squadList li')[4].textContent = 'Zoe Fixture - Limited / A'; });
  await t.idle(300);
  assert.match((await got())[4], /^Zoe Fixture ?LIM ?A$/);
  assert.equal(await t.page.evaluate(() => document.querySelectorAll('.psp-sq-tag').length), 5);
  assert.deepEqual(t.errors, []);
  await t.close();
});

test('IDPA: DM counts as strongest for "stronger shooters"', async () => {
  const t = await custom('/m/squadding', squadding(box('Squad 1', slot('Ann Fixture', 'SSP / DM'), EMPTY), box('Squad 2', slot('Bob Fixture', 'SSP / SS'), EMPTY)), { storage: { sqMode: 'stronger' } });
  await t.click('.chip[data-v=SS]');
  assert.deepEqual(await t.texts('.jump'), ['Squad 1 #1', 'Squad 2']);
  await t.close();
});

// ---------- watch ----------
test('watch: twins in two groups are separate; a 0.3.6 entry still covers both', async () => {
  const day = (g, open) => `<div class="pull-left"><h4>${g}</h4>${radio('Squad 1', open, 'Ann Fixture - Open / A')}</div>`;
  let sun = 0;
  const html = () => `<form>${day('Sat', 0)}${day('Sun', sun)}</form>`;
  let t = await custom('/m/shooter/1', html, { title: 'Registration' });
  const on = () => t.shadow((r) => [...r.querySelectorAll('.eye')].map((e) => e.getAttribute('aria-pressed') === 'true'));
  await (await t.locator('.eye')).nth(1).click();
  assert.deepEqual(await on(), [false, true]);
  await t.page.evaluate(() => { document.querySelector('.help-block').textContent = '2 open spots'; });
  await t.idle(300);
  assert.equal(await t.page.title(), 'Registration');
  await t.page.evaluate(() => { document.querySelectorAll('.help-block')[1].textContent = '1 open spot'; });
  await waitAlert(t);
  assert.equal(await t.page.title(), '● Open slot: Squad 1 (Sun) – Registration');
  await t.close();

  sun = 1;
  t = await custom('/m/shooter/1', html, { storage: { 'sqWatch:m': ['Squad 1'] } });
  assert.deepEqual(await on(), [true, true]);
  await (await t.locator('.eye')).nth(0).click();
  assert.deepEqual(await on(), [false, true]);
  await t.close();
});

test('watch survives a changed label, a reload, and shows on the other page', async () => {
  const labels = ['Squad 1', 'Squad 2 - Start Stage 2', 'Friday AM', 'Squad 12'];
  const html = () => squadding(...labels.map((l) => box(l, slot('Ann Fixture', 'Open / A'))));
  let t = await custom('/m/squadding', html, { title: 'Demo Match Squadding | PractiScore' });
  const on = async () => { const w = await t.shadow((r) => [...r.querySelectorAll('.eye')].map((e) => e.classList.contains('on'))); return labels.filter((_, i) => w[i]); };
  await (await t.locator('.eye')).nth(1).click();
  await (await t.locator('.eye')).nth(2).click();
  labels[1] = 'Squad 2 - Start Stage 6'; labels[2] = 'Friday morning';
  await t.page.reload(); await t.panelReady();
  assert.deepEqual(await on(), [labels[1], labels[2]]);
  await (await t.locator('.eye')).nth(1).click();
  assert.deepEqual(await on(), [labels[2]]);
  assert.deepEqual(await ls(t, 'sqWatch:m'), ['Friday morning']);
  // the alert follows the site's own title and goes away again
  await t.page.evaluate((e) => document.querySelectorAll('.squadBox')[2].insertAdjacentHTML('beforeend', e), EMPTY);
  await waitAlert(t);
  assert.equal(await t.text('#alert'), '● Open slot in watched squad: Friday morning (1)');
  await t.page.evaluate(() => { document.title = 'Changed | PractiScore'; document.querySelectorAll('.squadBox')[2].lastChild.remove(); });
  await waitAlert(t, false);
  assert.equal(await t.page.title(), 'Changed | PractiScore');
  // same list on the registration page
  const r = await custom('/m/shooter/1', `<form>${radio('Friday morning', 0, 'Ann Fixture - Open / A')}${radio('Squad 2', 1, 'Bob Fixture - Open / A')}</form>`, { context: t.ctx });
  assert.deepEqual(await r.shadow((x) => [...x.querySelectorAll('.eye')].map((e) => e.classList.contains('on'))), [true, false]);
  await t.ctx.close();
});

test('another tab: watch and friends are picked up, not overwritten', async () => {
  const a = await open(SQ);
  const b = await open(SQ, { context: a.ctx });
  await (await a.locator('.eye')).nth(0).click();
  await b.page.waitForFunction(() => document.querySelector('#psplus-squad').shadowRoot.querySelectorAll('.eye.on').length === 1);
  await (await b.locator('.eye')).nth(1).click();
  assert.equal((await ls(a, 'sqWatch:demo-match')).length, 2);
  await a.ctx.close();
});

// ---------- start Stage ----------
test('start Stage memory', async () => {
  const html = squadding(box('Squad 1 - Start Stage 4', slot('Ann Fixture', 'Open / A')), box('Squad 2 - Stage #2', slot('Joann Fixture', 'Open / A'), slot('Bob Sample', 'Open / A')));
  for (const [me, want] of [['bob', 2], ['nobody, sample', 2], ['Ann Fixture', 4], ['ann', undefined], ['', undefined]]) {
    const t = await custom('/m/squadding', html, { storage: { me } });
    assert.deepEqual(await ls(t, 'squadStart'), want ? { 'demo match': want } : null, me);
    await t.close();
  }
});

// ---------- Friends field ----------
test('Friends: debounced, keeps text and caret over a re-render, a replaced container and a reload', async () => {
  const t = await open(SQ);
  const f = await t.locator('#friends');
  await f.click();
  await t.page.keyboard.type('zz, a', { delay: 20 });
  await t.page.waitForFunction(() => document.querySelectorAll('.psp-sq-friend').length > 0);
  await t.page.keyboard.press('ArrowLeft');
  const field = () => t.shadow((r) => { const e = r.querySelector('#friends'); return [e.value, e.selectionStart, r.activeElement === e]; });
  await t.page.evaluate(() => window.siteRerender());
  await t.idle(300);
  assert.deepEqual(await field(), ['zz, a', 4, true]);
  await t.page.evaluate(() => { const c = document.querySelector('.container-fluid'); c.innerHTML = `<div class="squadding">${window.__squadHtml}</div>`; });
  await t.idle(300);
  assert.deepEqual(await field(), ['zz, a', 4, true]);
  await t.page.keyboard.type('b, ');
  await t.page.reload(); await t.panelReady();
  assert.deepEqual(await field(), ['zz, b, a', 7, true]);
  assert.deepEqual(await ls(t, 'sqFriends'), ['zz', 'b', 'a']);
  await t.close();
});

test('chips survive the reload; Reset clears them; a picked Class nobody has left stays visible', async () => {
  const t = await custom('/m/squadding', squadding(box('Squad 1', slot('Ann Fixture', 'Open / A'), slot('Bob Fixture', 'Open / B'), EMPTY)));
  await t.click('.chip[data-v=B]');
  await t.page.reload(); await t.panelReady();
  assert.equal(await t.text('.chip.on'), 'B 1');
  await t.page.evaluate(() => document.querySelectorAll('.clearable')[1].remove());
  await t.idle(300);
  assert.equal(await t.text('.chip.on'), 'B 0');
  await t.click('#reset');
  assert.deepEqual(await t.texts('.chip'), ['Open 1', 'A 1']);
  await t.close();
});

test('back / forward cache', async () => {
  const t = await open(SQ);
  await t.page.evaluate(() => { localStorage.setItem('psplus_sqFriends', '["a"]'); window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
  assert.match(await t.text('#sum'), /friend/);
  assert.equal(await t.shadow((r) => r.querySelector('#friends').value), 'a');
  await t.close();
});

// ---------- accessibility ----------
test('keyboard, names and contrast', async () => {
  const ctx = await h.browser.newContext({ viewport: { width: 700, height: 500 }, reducedMotion: 'reduce' });
  const t = await open(SQ, { context: ctx });
  const bad = await t.shadow((r) => [...r.querySelectorAll('button, input')].filter((e) => !(e.textContent.trim() || e.getAttribute('aria-label') || e.closest('label'))).length);
  assert.equal(bad, 0);
  assert.equal(await t.shadow((r) => [...r.querySelectorAll('.chip, .eye')].every((e) => /^(true|false)$/.test(e.getAttribute('aria-pressed')))), true);
  await (await t.locator('.jump')).last().focus();
  await t.page.keyboard.press('Enter');
  const seen = await t.page.evaluate(() => { const b = [...document.querySelectorAll('.squadBox')].pop().getBoundingClientRect(); return b.top >= 0 && b.top < innerHeight; });
  assert.equal(seen, true); // at once: reduced motion
  await (await t.locator('.eye')).first().focus();
  await t.page.keyboard.press('Space');
  assert.equal(await t.shadow((r) => r.activeElement.getAttribute('aria-pressed')), 'true');
  const low = await t.page.evaluate(() => {
    const lum = (c) => c.match(/\d+/g).slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    return [...document.querySelectorAll('.psp-sq-tag')].filter((e) => 1.05 / (lum(getComputedStyle(e).backgroundColor) + 0.05) < 4.5).length;
  });
  assert.equal(low, 0);
  await ctx.close();
});
