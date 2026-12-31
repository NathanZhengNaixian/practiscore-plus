'use strict';
/* node smoke.js [userscript] : loads every fixture page with the script: right number of rows, no errors. */
const path = require('path');
const { launch } = require('./harness');
const script = path.resolve(process.argv[2] || path.join(__dirname, '../practiscore-plus.user.js'));
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const h = await launch();
  try {
    for (const spec of ['uspsa-80-6', 'hf-40-4', 'idpa-40-5', 'timeplus-40-5', 'scsa-40-5']) {
      for (const view of ['', '?resultsExperience=1']) {
        const t = await h.open('/results/all/' + spec + view, { script });
        await t.panelReady();
        const rows = await t.table();
        ok(rows.length > 30 && !t.errors.length, `${spec}${view}: ${rows.length} rows, ${await t.text('#type')}, errors ${JSON.stringify(t.errors)}`);
        await t.close();
      }
    }
    for (const p of ['/demo-match/squadding', '/demo-match/squadding?sport=idpa', '/demo-match/shooter/abc', '/demo-match/shooter/abc?sport=idpa']) {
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
