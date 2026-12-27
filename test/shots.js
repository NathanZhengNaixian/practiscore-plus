'use strict';
// node shots.js <script> <prefix>
const path = require('path'); const { launch } = require('./harness');
(async () => { const h = await launch(); const script = path.resolve(process.argv[2]);
  for (const [w, hgt] of [[1280, 1000], [390, 900]]) for (const [spec, tab, div] of [['uspsa-80-6', 'rank', 0], ['uspsa-80-6', 'heat', 2], ['uspsa-80-6', 'trend', 2], ['uspsa-80-6', 'whatif', 2], ['timeplus-40-5', 'rank', 0]]) {
    const name = await (async () => 'x')();
    const t = await h.open('/results/all/' + spec, { script, storage: { tab, me: 'an' }, viewport: { width: w, height: hgt } }); await t.panelReady();
    if (div) { await t.choose('#divisionLevel', div); await t.idle(500); }
    await t.page.evaluate(() => document.querySelector('#psplus').scrollIntoView()); await t.idle(100);
    await t.shot(`${process.argv[3]}-${spec.split('-')[0]}-${tab}-${w}.png`); await t.close(); }
  await h.close(); })();
