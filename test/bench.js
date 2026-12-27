'use strict';
/* node bench.js <userscript> <out.json> [--runs=3] [--sizes=uspsa-80-6,uspsa-300-12] [--heat=<css inside the shadow root>]
 * Every step runs with the script and without it. "extra" = with - without (site cost removed).
 *   ScriptDuration / LayoutDuration / RecalcStyleDuration / TaskDuration come from CDP Performance.getMetrics, in thread CPU time (threadTicks),
 *   so other jobs on the same machine disturb them less than wall time. The *Ms latencies are wall time.
 *   "own" = CPU time of samples that have a userscript frame on the stack (separate profiled run, 200 us sampling).
 */
const fs = require('fs');
const path = require('path');
const { launch } = require('./harness');

const args = process.argv.slice(2);
const flag = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const [script, out] = args.filter((x) => !x.startsWith('--'));
if (!script || !out) { console.error('usage: node bench.js <userscript> <out.json> [--runs=3] [--sizes=a,b]'); process.exit(2); }
const RUNS = +flag('runs', 3), SIZES = flag('sizes', 'uspsa-80-6,uspsa-300-12').split(','), HEAT = flag('heat', '');
const med = (a) => { const b = a.filter((x) => x !== null && x !== undefined).sort((x, y) => x - y); return b.length ? (b.length % 2 ? b[b.length >> 1] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2) : null; };
const rd = (x) => (x === null || x === undefined ? null : Math.round(x * 100) / 100);
const mapObj = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v, k)]));

// Runs in the page before anything else: time stamps for "panel inserted" and "panel last changed"
function probe() {
  if (window.top !== window.self) return;
  const P = window.__probe = { panelAt: null, lastChange: 0, longest: 0 };
  const watch = (h) => { P.panelAt = P.lastChange = performance.now(); new MutationObserver(() => { P.lastChange = performance.now(); }).observe(h.shadowRoot, { subtree: true, childList: true, attributes: true, characterData: true }); };
  let seen = null;
  new MutationObserver(() => { const h = document.getElementById('psplus'); if (h && h !== seen && h.shadowRoot && h.shadowRoot.childElementCount) { seen = h; const first = P.panelAt; watch(h); if (first !== null) P.panelAt = first; } }).observe(document, { childList: true, subtree: true });
}

const METRICS = ['ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration', 'TaskDuration'];
async function metrics(cdp) { const r = await cdp.send('Performance.getMetrics'); const m = Object.fromEntries(r.metrics.map((x) => [x.name, x.value])); return Object.fromEntries(METRICS.map((k) => [k, m[k] * 1000])); }
const diff = (a, b) => mapObj(a, (v, k) => b[k] - v);

// CPU time (ms) of samples with userscript.js on the stack
function ownTime(profile) {
  const node = new Map(profile.nodes.map((n) => [n.id, n]));
  const own = new Map();
  const mark = (id, inside) => { const n = node.get(id); const x = inside || /userscript\.js$/.test(n.callFrame.url); own.set(id, x); (n.children || []).forEach((c) => mark(c, x)); };
  mark(profile.nodes[0].id, false);
  let us = 0;
  profile.samples.forEach((id, i) => { if (own.get(id)) us += Math.max(0, profile.timeDeltas[i + 1] || 0); });
  return us / 1000;
}

async function quiet(page, ms) { await page.waitForTimeout(ms); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); }

async function run(h, spec, withScript, profiled) {
  const [, , stages] = spec.split('-').map(Number);
  const R = { steps: {} };
  const t = await h.open('/results/all/' + spec, { script: withScript ? script : null, init: probe, storage: { tab: 'rank', me: '' } });
  const cdp = await t.ctx.newCDPSession(t.page);
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  if (profiled) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); }
  const step = async (name, act, wait) => {
    if (profiled) await cdp.send('Profiler.start');
    const a = await metrics(cdp);
    const r = await act();
    await quiet(t.page, wait);
    const b = await metrics(cdp);
    const s = { cpu: diff(a, b), info: r };
    if (profiled) s.own = ownTime((await cdp.send('Profiler.stop')).profile);
    R.steps[name] = s;
    return s;
  };
  if (withScript) {
    await t.panelReady();
    await quiet(t.page, 500);
    const x = await t.page.evaluate(() => ({ ready: __site.readyAt, panel: __probe.panelAt, last: __probe.lastChange, start: __usStart }));
    R.panelMs = x.panel - x.ready; R.panelFromStartMs = x.panel - x.start;
  } else await quiet(t.page, 700);
  R.siteDrawMs = await t.page.evaluate(() => __site.lastMs);
  R.loadCpu = await metrics(cdp);
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576; };
  R.heapLoadMB = await heap();

  // "Panel updated": last panel change after the switch (latency the user sees, includes the script's own debounce)
  const switchTo = (sel, i) => t.page.evaluate(([s, k]) => { const e = document.querySelector(s); window.__t0 = performance.now(); e.selectedIndex = k; e.dispatchEvent(new Event('change', { bubbles: true })); return performance.now() - window.__t0; }, [sel, i]);
  const latency = () => t.page.evaluate(() => (__probe.lastChange > window.__t0 ? __probe.lastChange - window.__t0 : null));
  const group = async (name, sel, list) => {
    const got = [];
    for (let k = 0; k < list.length; k++) {
      const s = await step(name + k, () => switchTo(sel, list[k]), 650);
      if (withScript) s.latency = await latency();
      got.push(s); delete R.steps[name + k];
    }
    R.steps[name] = { cpu: mapObj(got[0].cpu, (_, m) => got.reduce((a, s) => a + s.cpu[m], 0) / got.length), own: profiled ? got.reduce((a, s) => a + s.own, 0) / got.length : undefined, latency: withScript ? med(got.map((s) => s.latency)) : null };
  };
  await group('division', '#divisionLevel', [1, 2, 0]);
  await group('class', '#classLevel', [1, 3, 0]); // A, C, all

  if (withScript) {
    // "I am": one key at a time, 120 ms apart, name fragment that many rows match at first
    const keys = [...'wickder'];
    const s = await step('typing', () => t.page.evaluate(async (ks) => {
      const r = document.querySelector('#psplus').shadowRoot;
      const inp = r.querySelector('#psp-me') || [...r.querySelectorAll('label')].filter((l) => /I am/i.test(l.textContent)).map((l) => l.querySelector('input'))[0] || r.querySelector('input[type=text]');
      const sync = [];
      inp.focus();
      for (const k of ks) { const a = performance.now(); inp.value += k; inp.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: k })); sync.push(performance.now() - a); await new Promise((q) => setTimeout(q, 120)); }
      return sync;
    }, keys), 600);
    s.syncMs = med(s.info); s.maxMs = Math.max(...s.info); s.perKey = mapObj(s.cpu, (v) => v / keys.length); if (profiled) s.ownPerKey = s.own / keys.length;

    // Stage heat map: click the tab, wait for a table with one column per Stage and numbers in it
    t.frames.length = 0;
    const s2 = await step('heat', () => t.page.evaluate(([n, css]) => new Promise((ok, bad) => {
      const root = () => document.querySelector('#psplus').shadowRoot;
      const btn = root().querySelector('[data-t="heat"]') || [...root().querySelectorAll('button,[role=tab]')].find((b) => /heat map/i.test(b.textContent));
      if (!btn) return bad(new Error('heat map tab not found'));
      const shown = () => {
        if (css) return !!root().querySelector(css);
        return [...root().querySelectorAll('table')].some((tb) => tb.offsetParent !== null && tb.rows.length > 2 && tb.rows[0].cells.length >= n + 1 && [...tb.rows[1].cells].slice(1).filter((c) => /\d+\.\d/.test(c.textContent)).length >= n);
      };
      const a = performance.now();
      const done = () => { if (shown()) { ok(performance.now() - a); return true; } return false; };
      btn.click();
      if (done()) return undefined;
      const iv = setInterval(() => { if (done()) clearInterval(iv); else if (performance.now() - a > 60000) { clearInterval(iv); bad(new Error('heat map not shown in 60 s')); } }, 5);
      return undefined;
    }), [stages, HEAT]), 500);
    R.heatMs = s2.info; R.extraPageLoads = t.frames.length;
    R.heapHeatMB = await heap();
  }
  R.errors = t.errors.slice();
  await t.close();
  return R;
}

(async () => {
  const res = { script: path.basename(script), version: (fs.readFileSync(script, 'utf8').match(/@version\s+(\S+)/) || [])[1] || '', date: new Date().toISOString(), runs: RUNS, loadAvgStart: require('os').loadavg()[0], node: process.version, cpus: require('os').cpus().length, sizes: {} };
  const h = await launch();
  res.chromium = h.browser.version();
  try {
    await (await h.open('/results/all/' + SIZES[0], { script })).close(); // warm up
    for (const spec of SIZES) {
      const on = [], off = [], prof = [];
      for (let i = 0; i < RUNS; i++) { on.push(await run(h, spec, true, false)); off.push(await run(h, spec, false, false)); prof.push(await run(h, spec, true, true)); }
      const m = (list, f) => rd(med(list.map(f)));
      const sw = (n) => ({
        withScript: mapObj(on[0].steps[n].cpu, (_, k) => m(on, (r) => r.steps[n].cpu[k])),
        withoutScript: mapObj(off[0].steps[n].cpu, (_, k) => m(off, (r) => r.steps[n].cpu[k])),
        extra: mapObj(on[0].steps[n].cpu, (_, k) => rd(med(on.map((r) => r.steps[n].cpu[k])) - med(off.map((r) => r.steps[n].cpu[k])))),
        ownMs: m(prof, (r) => r.steps[n].own), panelUpdatedAfterMs: m(on, (r) => r.steps[n].latency),
      });
      res.sizes[spec] = {
        panelReadyAfterTableMs: m(on, (r) => r.panelMs), panelReadyAfterScriptStartMs: m(on, (r) => r.panelFromStartMs),
        loadCpuExtraMs: mapObj(on[0].loadCpu, (_, k) => rd(med(on.map((r) => r.loadCpu[k])) - med(off.map((r) => r.loadCpu[k])))),
        divisionSwitch: sw('division'), classSwitch: sw('class'),
        heatMapShownMs: m(on, (r) => r.heatMs), extraPageLoads: med(on.map((r) => r.extraPageLoads)),
        typingPerKey: { syncMedianMs: m(on, (r) => r.steps.typing.syncMs), syncMaxMs: m(on, (r) => r.steps.typing.maxMs), cpu: mapObj(on[0].steps.typing.perKey, (_, k) => m(on, (r) => r.steps.typing.perKey[k])), ownMs: m(prof, (r) => r.steps.typing.ownPerKey) },
        heapMB: { withoutScript: m(off, (r) => r.heapLoadMB), afterLoad: m(on, (r) => r.heapLoadMB), afterHeatMap: m(on, (r) => r.heapHeatMB) },
        errors: [...new Set([].concat(...on.map((r) => r.errors), ...prof.map((r) => r.errors)))],
        raw: { panelMs: on.map((r) => rd(r.panelMs)), heatMs: on.map((r) => rd(r.heatMs)), divisionTask: { on: on.map((r) => rd(r.steps.division.cpu.TaskDuration)), off: off.map((r) => rd(r.steps.division.cpu.TaskDuration)) }, classTask: { on: on.map((r) => rd(r.steps.class.cpu.TaskDuration)), off: off.map((r) => rd(r.steps.class.cpu.TaskDuration)) }, divisionOwn: prof.map((r) => rd(r.steps.division.own)), classOwn: prof.map((r) => rd(r.steps.class.own)) },
      };
    }
  } finally { await h.close(); }
  res.loadAvgEnd = require('os').loadavg()[0];
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(res, null, 2) + '\n');
  const row = (n, f) => console.log(n.padEnd(46) + SIZES.map((s) => String(f(res.sizes[s])).padStart(16)).join(''));
  console.log(`${res.script} ${res.version}`.padEnd(46) + SIZES.map((s) => s.padStart(16)).join(''));
  row('table ready -> panel ready (ms)', (x) => x.panelReadyAfterTableMs);
  for (const [n, k] of [['Division', 'divisionSwitch'], ['Class', 'classSwitch']]) {
    row(`${n} switch: own CPU (ms)`, (x) => x[k].ownMs);
    row(`${n} switch: extra script/layout/style (ms)`, (x) => [x[k].extra.ScriptDuration, x[k].extra.LayoutDuration, x[k].extra.RecalcStyleDuration].map((v) => v.toFixed(1)).join('/'));
    row(`${n} switch: extra main-thread task time (ms)`, (x) => x[k].extra.TaskDuration);
    row(`${n} switch: panel updated after (ms)`, (x) => x[k].panelUpdatedAfterMs);
  }
  row('heat map shown after click (ms)', (x) => x.heatMapShownMs);
  row('extra page loads (iframes)', (x) => x.extraPageLoads);
  row('"I am" per key: sync median / max (ms)', (x) => x.typingPerKey.syncMedianMs + ' / ' + x.typingPerKey.syncMaxMs);
  row('"I am" per key: total task time (ms)', (x) => x.typingPerKey.cpu.TaskDuration);
  row('JS heap MB: none / loaded / after heat map', (x) => [x.heapMB.withoutScript, x.heapMB.afterLoad, x.heapMB.afterHeatMap].map((v) => v.toFixed(1)).join('/'));
  row('errors', (x) => x.errors.length);
})().catch((e) => { console.error(e); process.exit(1); });
