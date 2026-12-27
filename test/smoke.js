'use strict';
/* node smoke.js [userscript] : loads every fixture page with the script and checks site emulation basics. */
const path = require('path');
const { launch } = require('./harness');
const script = path.resolve(process.argv[2] || path.join(__dirname, '../practiscore-plus.user.js'));
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const h = await launch();
  const { getMatch } = require('./server');
  try {
    for (const spec of ['uspsa-80-6', 'hf-40-4', 'idpa-40-5', 'timeplus-40-5', 'scsa-40-5', 'uspsa-40-5-let']) {
      const t = await h.open('/results/all/' + spec, { script });
      await t.panelReady();
      const rows = await t.table(), m = getMatch(spec);
      ok(rows.length === +spec.split('-')[1], `${spec}: ${rows.length} rows, badge "${await t.text('#psp-type')}", errors ${JSON.stringify(t.errors)}`);
      ok(rows.filter((r) => /^DQ-/.test(r.label)).length === 2, `${spec}: 2 DQ rows at the end`);
      const S = await t.page.evaluate(() => ({ sorted: matchDef.match_cls.join(), wrap: !!document.querySelector('.dataTables_wrapper'), cloned: !!document.querySelector('.DTFC_Cloned'), raw: [...document.scripts].some((s) => s.textContent.includes('\\"match_cls\\":[')) }));
      ok(S.wrap && S.cloned && S.raw && S.sorted === m.truth.clsLowHigh.slice().sort().join(), `${spec}: DataTables + FixedColumns, raw data in inline script, match_cls sorted in place`);
      ok(!t.errors.length, `${spec}: no errors`);
      if (spec === 'uspsa-80-6') {
        await t.choose('#classLevel', 'M'); await t.idle();
        const c1 = new Set((await t.table()).map((r) => r.cells.Class));
        ok(c1.has('GM') && c1.has('M') && c1.size === 2, 'Class M also keeps GM (substring search): ' + [...c1]);
        await t.choose('#classLevel', 'C'); await t.choose('#divisionLevel', 'Carry Optics'); await t.choose('#classLevel', 0); await t.idle();
        const c2 = new Set((await t.table()).map((r) => r.cells.Class));
        ok(c2.size === 1 && c2.has('C'), 'site bug reproduced: cleared Class still shows only ' + [...c2]);
        ok(/q_division=1/.test(t.page.url()) && !/q_class/.test(t.page.url()), 'URL ' + t.page.url());
        await t.page.goto(h.server.url + '/results/all/uspsa-80-6?q_result=3&q_division=2');
        ok((await t.page.evaluate(() => resultLevel.value + '/' + divisionLevel.value)) === '3/2', 'q_* read on load');
        ok((await t.table())[0].cells.HF > 0, 'Stage view has HF');
      }
      await t.close();
    }
    for (const p of ['/demo-match/squadding', '/demo-match/squadding?sport=idpa&tooltip=1', '/demo-match/shooter/abc', '/demo-match/shooter/abc?sport=idpa']) {
      const t = await h.open(p, { script });
      await t.panelReady();
      ok(!t.errors.length, `${p}: ${await t.text('#sum')} errors ${JSON.stringify(t.errors)}`);
      if (/shooter/.test(p)) ok((await t.page.evaluate(() => window.__radioClicks)) === 0, p + ': no radio clicked');
      await t.close();
    }
  } finally { await h.close(); }
  console.log(bad ? bad + ' FAILED' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
