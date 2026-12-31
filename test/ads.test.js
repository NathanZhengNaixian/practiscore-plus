'use strict';
// Ads: hidden on every page, everything else stays. Run: node --test ads.test.js
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { launch } = require('./harness');
const script = path.resolve(process.env.SCRIPT || path.join(__dirname, '../practiscore-plus.user.js'));
let h;
before(async () => { h = await launch(); });
after(() => h.close());

// The ad places of the real site (December 2026)
const PAGE = `
  <div id="shell" class="ps-shell-content-row" style="min-height:10px;background-image:url(https://practiscore-sponsors.s3.amazonaws.com/a.jpg)">
    <div data-ad class="ps-sponsor-ad-slot"><div><div class="text-center"><a href="#"><img alt="ad" src="https://practiscore-sponsors.s3.amazonaws.com/b.jpg"></a></div></div></div>
    <div data-ad><div><div class="text-center"><a href="#"><img alt="ad" src="https://practiscore-sponsors.s3.amazonaws.com/c.jpg"></a></div></div></div>
    <div data-ad id="div-gpt-ad-1">ad</div>
    <main><div class="row">
      <div data-keep id="recent" class="col-12 col-lg-6" style="width:50%"><div class="card"><div class="card-body"><table id="matchesTable"></table>Recent Events</div></div></div>
      <div data-ad class="col-12"><div class="card"><div class="card-body"><iframe src="https://pewcentric.com/x"></iframe></div></div></div>
      <section data-ad id="trusted-gun-exchange-container" class="col-12">ad</section>
    </div><div data-keep class="text-center"><a href="#"><img alt="logo" src="/logo.png"></a></div></main>
  </div>`;

test('ads are hidden on every kind of page, the rest stays', async () => {
  for (const url of ['/dashboard', '/demo-match/squadding', '/results/all/uspsa-40-5', '/some-club']) {
    const t = await h.open(url, { script, init: "document.addEventListener('DOMContentLoaded', () => { window.__early = !!document.getElementById('psp-ads-css'); }, { once: true })" });
    assert.equal(await t.page.evaluate(() => window.__early), true, `${url}: before the page is shown`);
    const got = await t.page.evaluate((html) => {
      document.body.insertAdjacentHTML('beforeend', html);
      const shown = (q) => [...document.querySelectorAll(q)].map((e) => getComputedStyle(e).display !== 'none');
      return { ads: shown('[data-ad]'), rest: shown('[data-keep]'), back: getComputedStyle(document.getElementById('shell')).backgroundImage, shell: shown('#shell') };
    }, PAGE);
    assert.deepEqual(got, { ads: [false, false, false, false, false], rest: [true, true], back: 'none', shell: [true] }, url);
    await t.close();
  }
});

const add = (t) => t.page.evaluate((html) => document.body.insertAdjacentHTML('beforeend', html), PAGE);
const ads = (t) => t.page.evaluate(() => [...document.querySelectorAll('[data-ad]')].filter((e) => getComputedStyle(e).display !== 'none').length);

test('the switch in the gear menu: works at once and is remembered', async () => {
  let t = await h.open('/dashboard', { script });
  await t.idle(100); await add(t);
  assert.deepEqual([await t.page.isChecked('#psp-ads'), await ads(t)], [true, 0], 'on at first');
  await t.page.click('label[for=psp-ads]');
  assert.deepEqual([await t.page.isChecked('#psp-ads'), await ads(t)], [false, 5], 'off');
  assert.equal(await t.page.evaluate(() => getComputedStyle(document.getElementById('shell')).backgroundImage.includes('sponsors')), true);
  await t.page.reload(); await t.page.waitForSelector('.psp-ev-tag', { timeout: 5000 }); await add(t);
  assert.deepEqual([await t.page.isChecked('#psp-ads'), await ads(t)], [false, 5], 'still off after a reload');
  await t.page.click('label[for=psp-ads]');
  assert.deepEqual([await ads(t), await t.page.evaluate(() => localStorage.psplus_hideAds)], [0, 'true'], 'on again');
  assert.equal(await t.page.evaluate(() => document.querySelectorAll('#psp-ads').length), 1);
  assert.deepEqual(t.errors.filter((e) => !/Failed to load resource/.test(e)), []); // the invented ads cannot load
  await t.close();
});

test('in the Android app: no switch, the app hides the ads itself', async () => {
  const t = await h.open('/dashboard', { script, init: 'window.psPlusNative = { postMessage() {} }' });
  await t.idle(300);
  assert.deepEqual(await t.page.evaluate(() => [!!document.querySelector('#psp-ads'), !!document.querySelector('#psp-ads-css'), !!document.querySelector('.psp-ev-tag')]), [false, false, true]);
  await t.close();
});
