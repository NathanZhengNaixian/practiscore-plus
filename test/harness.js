'use strict';
/* Browser helper.
 *   const h = await require('./harness').launch();                       // chromium + local server
 *   const t = await h.open('/results/all/uspsa-80-6', { script: '../practiscore-plus.user.js' });
 *   await t.panelReady();  await t.text('#psp-body');  t.errors  ->  []
 *   await h.close();
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { start } = require('./server');

function loadPlaywright() {
  try { return require('playwright'); } catch (e) {
    return require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
  }
}
const CHROME = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
const chromePath = () => (fs.existsSync(CHROME) && fs.statSync(CHROME).isFile() ? CHROME : undefined);

// ---------- userscript header ----------
function readScript(file) {
  const code = fs.readFileSync(path.resolve(file), 'utf8');
  const head = (code.match(/\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==/) || [''])[0];
  const all = (k) => [...head.matchAll(new RegExp('^// @' + k + '\\b[ \\t]*(.*)$', 'gm'))].map((m) => m[1].trim());
  return { file, code, name: all('name')[0] || path.basename(file), version: all('version')[0] || '', matches: all('match'), noframes: all('noframes').length > 0, grant: all('grant'), runAt: all('run-at')[0] || 'document-idle' };
}
// Tampermonkey, @grant none: the code runs inside a function in the page's own global scope, at document-start or after DOMContentLoaded.
// Only the path part of @match is checked, because the test host is 127.0.0.1.
function wrap(s, force) {
  const globs = s.matches.map((m) => m.replace(/^[^:]+:\/\/[^/]+/, '')).map((g) => '^' + g.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
  const info = { script: { name: s.name, version: s.version }, scriptHandler: 'ps-plus test harness' };
  return `(function () {
  if (${s.noframes} && window.top !== window.self) return;
  var qs = new URLSearchParams(location.search); // the fixture switches below do not exist on the real site
  ['sport', 'old', 'reload', 'as'].forEach(function (k) { qs.delete(k); });
  var PATH = location.pathname + (String(qs) ? '?' + qs : '');
  if (!${!!force} && ${JSON.stringify(globs)}.length && !${JSON.stringify(globs)}.some(function (g) { return new RegExp(g).test(PATH); })) return;
  var go = function () { setTimeout(function () { window.__usStart = performance.now(); (function (unsafeWindow, GM_info) {
${s.code}
}).call(window, window, ${JSON.stringify(info)}); window.__usSyncMs = performance.now() - window.__usStart; }, 0); };
  if (${s.runAt === 'document-start'}) { window.__usStart = performance.now(); (function (unsafeWindow, GM_info) {
${s.code}
}).call(window, window, ${JSON.stringify(info)}); return; }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
//# sourceURL=userscript.js`;
}

async function launch(opt = {}) {
  const { chromium } = loadPlaywright();
  const server = opt.server || await start(opt.port || 0);
  const options = { headless: opt.headless !== false, executablePath: chromePath(),
    // dead proxy for everything except the local server: the browser itself must not call out either
    args: ['--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1', '--disable-sync', '--disable-component-update'].concat(opt.args || []) };
  let browser;
  try { browser = await chromium.launch(options); } catch (e) { // no Playwright browser installed: use Edge or Chrome of this computer
    browser = await chromium.launch({ ...options, channel: 'msedge' }).catch(() => chromium.launch({ ...options, channel: 'chrome' })).catch(() => { throw e; });
  }

  /* open(path, { script, force, storage:{me:'x'}, viewport, init, context, patch: (config) => {} })
   * patch changes the data inside a results page before anybody reads it.
   * storage: localStorage values, written as psplus_<key> = JSON before the page loads (only when not set yet). */
  async function open(p, o = {}) {
    const ctx = o.context || await browser.newContext({ viewport: o.viewport || { width: 1280, height: 900 } });
    // Nothing may leave this machine
    const blocked = [];
    await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => { blocked.push(r.request().url()); return r.abort(); });
    const page = await ctx.newPage();
    const errors = []; // uncaught exceptions + console.error
    const logs = [];
    const frames = []; // iframe page loads
    page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message)));
    page.on('console', (m) => { logs.push(`${m.type()}: ${m.text()}`); if (m.type() === 'error') errors.push('console: ' + m.text()); });
    page.on('request', (r) => { if (r.resourceType() === 'document' && r.frame() !== page.mainFrame()) frames.push(r.url()); });
    if (o.storage) await page.addInitScript((kv) => { try { Object.keys(kv).forEach((k) => { if (localStorage.getItem('psplus_' + k) === null) localStorage.setItem('psplus_' + k, JSON.stringify(kv[k])); }); } catch (e) { /* ignore */ } }, o.storage);
    if (o.init) await page.addInitScript(o.init);
    if (o.patch) {
      await page.route((u) => u.pathname.startsWith('/results/'), async (r) => {
        const response = await r.fetch();
        const body = (await response.text()).replace(/(<script id="results-runtime-config"[^>]*>)([\s\S]*?)(<\/script>)/, (_, a, text, z) => {
          const config = JSON.parse(text);
          o.patch(config);
          return a + JSON.stringify(config).replace(/</g, '\\u003c') + z;
        });
        return r.fulfill({ response, body });
      });
    }
    if (o.script) await page.addInitScript({ content: wrap(readScript(o.script), o.force) });
    await page.goto(server.url + p, { waitUntil: 'load' });
    return tab(page, ctx, { errors, logs, frames, blocked });
  }

  function tab(page, ctx, rec) {
    // host = '#psplus' (results) or '#psplus-squad' (squadding / registration)
    const host = () => page.evaluate(() => (document.querySelector('#psplus') ? '#psplus' : document.querySelector('#psplus-squad') ? '#psplus-squad' : null));
    const t = {
      page, ctx, ...rec, host,
      // Waits for a panel with a filled shadow root
      panelReady: (timeout = 15000) => page.waitForFunction(() => { const h = document.querySelector('#psplus, #psplus-squad'); return h && h.shadowRoot && h.shadowRoot.querySelector('div') && h.shadowRoot.querySelector('div').textContent.trim().length > 20; }, null, { timeout }),
      // Runs fn(shadowRoot, arg) in the page and returns the JSON result
      shadow: (fn, arg) => page.evaluate(([src, a]) => { const h = document.querySelector('#psplus, #psplus-squad'); if (!h || !h.shadowRoot) return null; return (0, eval)('(' + src + ')')(h.shadowRoot, a); }, [fn.toString(), arg]),
      text: (sel) => t.shadow((r, s) => { const e = r.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, sel || 'div'),
      texts: (sel) => t.shadow((r, s) => [...r.querySelectorAll(s)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), sel),
      html: (sel) => t.shadow((r, s) => { const e = r.querySelector(s); return e ? e.outerHTML : null; }, sel),
      count: (sel) => t.shadow((r, s) => r.querySelectorAll(s).length, sel),
      // Real mouse click inside the shadow root (Playwright CSS goes through open shadow roots)
      click: async (sel) => page.locator(`${await host()} ${sel}`).first().click(),
      clickText: async (txt, sel = 'button') => page.locator(`${await host()} ${sel}`).filter({ hasText: new RegExp('^\\s*' + String(txt).replace(/[.+?^${}()|[\]\\*]/g, '\\$&') + '\\s*$') }).first().click(),
      locator: async (sel) => page.locator(`${await host()} ${sel}`),
      // Uses the site's own select, by option index or by option text
      choose: (sel, v) => page.evaluate(([s, x]) => { const e = document.querySelector(s); const i = typeof x === 'number' ? x : [...e.options].findIndex((op) => op.text === x); if (i < 0) throw new Error('no option ' + x + ' in ' + s); e.selectedIndex = i; e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]),
      // Picks in the site's own list, in the new or the classic view: site('div', 'PCC'), site('level', 2); 0 = everything
      site: async (what, v) => {
        await page.evaluate(([k, x]) => {
          const e = document.querySelector({ level: '.rxa-board-stage-select, #resultLevel', div: '.rxa-division-select, #divisionLevel', cls: '.rxa-class-input, #classLevel', cat: '.rxa-category-input, #categoryLevel' }[k]);
          const i = typeof x === 'number' ? x : [...e.options].findIndex((op) => op.text === x);
          if (i < 0) throw new Error('no option ' + x);
          e.selectedIndex = i;
          e.dispatchEvent(new Event('change', { bubbles: true }));
        }, [what, v]);
        await page.waitForTimeout(60);
      },
      // The list of the site as the user sees it: [{ id, Rank, Name, '%', Pts, Div, Class, Cats }]
      table: () => page.evaluate(() => { const tb = document.querySelector('#mainResultsTable, #board'); if (!tb) return null; const H = [...tb.tHead.rows[0].cells].map((c) => c.textContent); return [...tb.tBodies[0].rows].map((r) => Object.assign({ id: r.dataset.shooter || r.dataset.rxRowShooter }, Object.fromEntries(H.map((h, i) => [h, r.cells[i].textContent])))); }),
      // Everybody in Rank + hits: [{ rank, name, pct, group }]
      panel: async () => {
        if (!await t.count('.row')) return [];
        if (/^Show all/.test(await t.text('#more') || '')) await t.click('#more');
        return t.shadow((r) => [...r.querySelectorAll('.row')].map((x) => ({ rank: x.querySelector('.r').textContent, name: x.querySelector('.nn').textContent, pct: x.querySelector('.pb b').textContent, group: x.querySelector('.n small').textContent })));
      },
      idle: (ms = 400) => page.waitForTimeout(ms), // longer than the 250 ms debounce in 0.3.6
      shot: (file) => page.screenshot({ path: file, fullPage: false }),
      close: () => (ctx ? ctx.close() : page.close()),
    };
    return t;
  }
  return { browser, server, open, close: async () => { await browser.close(); if (!opt.server) await server.close(); } };
}
module.exports = { launch, readScript, wrap, loadPlaywright };
