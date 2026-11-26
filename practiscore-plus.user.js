// ==UserScript==
// @name         PractiScore Plus
// @namespace    https://github.com/naixian/ps-plus
// @license      GPL-3.0-or-later
// @version      0.3.6
// @description  Makes PractiScore result and squadding pages easier to read. Results: data bars, hidden empty columns, highlight yourself, USPSA / IDPA / IPSC / SCSA / Time Plus detection, Division and Class chips, a % range slider, rank chart with hit distribution, Stage heat map and personal Stage trend. Squadding and your registration page: Division and Class of every shooter, counts, squad suggestions, friends, open-slot watch and highlighting. No third-party requests.
// @match        https://practiscore.com/results/*
// @match        https://www.practiscore.com/results/*
// @match        https://practiscore.com/*/squadding
// @match        https://www.practiscore.com/*/squadding
// @match        https://practiscore.com/*/shooter/*
// @match        https://www.practiscore.com/*/shooter/*
// @run-at       document-idle
// @noframes
// @grant        none
// @downloadURL https://update.greasyfork.org/scripts/598787/PractiScore%20Plus.user.js
// @updateURL https://update.greasyfork.org/scripts/598787/PractiScore%20Plus.meta.js
// ==/UserScript==

/* PractiScore Plus — squadding page module
 * Reads the Division / Class that the site puts in each name's tooltip
 * ("Name (Division / Class)"), shows it after every name, and adds a summary panel,
 * squad suggestions, friends, open-slot watching and highlighting.
 * Also runs on your registration page, where "Name - Division / Class" is shown with the same tag.
 */
(() => {
  'use strict';
  if (window.top !== window.self) return;
  // Two kinds of page: the public squadding page and your own registration page
  // (practiscore.com/<match>/shooter/<id>), where you can self-squad.
  const PAGE = /\/squadding\/?$/i.test(location.pathname) ? 'squadding'
    : /^\/[^/]+\/shooter\/[^/]+\/?$/i.test(location.pathname) ? 'register' : '';
  if (!PAGE) return;
  const SLUG = location.pathname.split('/')[1] || ''; // match slug, shared by both pages

  // ---------- Helpers ----------
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('psplus_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('psplus_' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Match name shared with the results pages (used to carry the start Stage over)
  const matchKey = (t) => String(t || '').replace(/\s*\|\s*PractiScore.*$/i, '').replace(/\s+squadding\s*$/i, '').replace(/\s+/g, ' ').trim().toLowerCase();

  const CLASS_ORDER = ['GM', 'G', 'M', 'A', 'B', 'C', 'D', 'U', 'X', 'MA', 'EX', 'SS', 'NV', 'UN', 'NOV'];
  const CLASS_SET = new Set(CLASS_ORDER);
  // Skill level for suggestions (higher = stronger). U / X / unknown are left out.
  const LEVEL = { GM: 7, G: 7, M: 6, A: 5, B: 4, C: 3, D: 2, MA: 6, EX: 5, SS: 4, MM: 3, NV: 2 };
  const NO_CLASS = '—';
  const NO_DIV = 'No division';
  const DIV_ABBR = {
    'limited optics': 'LO', 'carry optics': 'CO', 'production': 'PROD', 'limited': 'LIM', 'limited 10': 'L10',
    'open': 'OPEN', 'pcc': 'PCC', 'single stack': 'SS', 'revolver': 'REV', 'production optics': 'PO',
    'standard': 'STD', 'classic': 'CLS', 'modified': 'MOD', 'standard manual': 'SM', 'open semi-auto': 'OSA',
  };
  const abbr = (d) => DIV_ABBR[d.toLowerCase()] || (d.length <= 5 ? d.toUpperCase() : d.split(/\s+/).map((w) => w[0]).join('').toUpperCase());
  const PALETTE = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#dc2626', '#0891b2', '#db2777', '#65a30d', '#4b5563', '#7c3aed'];
  const CLASS_COLOR = { GM: '#7c2d12', G: '#b45309', M: '#c2410c', A: '#2563eb', B: '#0891b2', C: '#16a34a', D: '#65a30d', U: '#9ca3af', X: '#6b7280' };

  // The squadding page reloads itself every minute, so per-page view state lives in sessionStorage
  const SKEY = 'psplus_sq:' + SLUG;
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem(SKEY)) || {}; } catch (e) { return {}; } })();
  const WKEY = 'sqWatch:' + SLUG; // watched squads persist for this match (both pages)
  const state = {
    friends: LS.get('sqFriends', []),
    openOnly: LS.get('sqOpenOnly', false),
    mode: LS.get('sqMode', 'similar'), // 'similar' | 'stronger'
    watch: LS.get(WKEY, []),
    div: saved.div || null,
    cls: saved.cls || null,
  };
  const saveView = () => { try { sessionStorage.setItem(SKEY, JSON.stringify({ div: state.div, cls: state.cls })); } catch (e) { /* ignore */ } };

  // ---------- Parse ----------
  // Tooltip text: "Name (Division / Class)", "Name (Division)" or a stray single token.
  function parseTitle(t) {
    const m = String(t || '').match(/^(.*)\(([^()]*)\)\s*$/);
    if (!m) return { name: String(t || '').trim(), div: '', cls: '' };
    const parts = m[2].split('/').map((x) => x.trim()).filter(Boolean);
    let div = parts[0] || '';
    let cls = parts[1] || '';
    if (parts.length === 1 && CLASS_SET.has(div.toUpperCase())) { cls = div; div = ''; } // only a class letter
    return { name: m[1].trim(), div, cls: cls.toUpperCase() };
  }

  function parse() {
    return PAGE === 'register' ? parseRegister() : parseSquadding();
  }

  // Public squadding page: .squadBox, names carry "Name (Division / Class)" in the tooltip
  function parseSquadding() {
    const boxes = [...document.querySelectorAll('.squadBox')];
    if (!boxes.length) return null;
    const squads = boxes.map((box, i) => {
      const head = box.querySelector('strong');
      const label = (head ? head.textContent : `Squad ${i + 1}`).replace(/\s+/g, ' ').trim();
      const slots = [...box.querySelectorAll('.clearable')].map((c) => c.querySelector(':scope > span')).filter(Boolean);
      const people = [];
      let open = 0;
      slots.forEach((el) => {
        const t = el.getAttribute('data-original-title') || el.getAttribute('title');
        if (!t) { open += 1; return; }
        const p = parseTitle(t);
        people.push({ el, name: p.name || el.textContent.trim(), div: p.div || NO_DIV, cls: p.cls || NO_CLASS, squad: i });
      });
      const st = label.match(/stage\s*#?\s*(\d+)/i); // e.g. "Squad 3 - Start Stage 5"
      return { box, label, group: '', people, open, cap: slots.length, start: st ? +st[1] : null, mine: false, tags: true,
        putLine: (line) => head && head.insertAdjacentElement('afterend', line) };
    });
    return { squads, people: squads.flatMap((s) => s.people) };
  }

  // Registration page: each squad is a radio <label> with "N open spot(s)" and a list of
  // "Name - Division / Class". The green (alert-success) box is the squad you are in.
  function parseRegister() {
    const labels = [...document.querySelectorAll('label.radio')].filter((l) => l.querySelector('.squadList'));
    if (!labels.length) return null;
    const squads = labels.map((lab, i) => {
      const box = lab.parentElement;
      const own = lab.cloneNode(true);
      own.querySelectorAll('.squadList, .help-block, .saved').forEach((n) => n.remove());
      const label = own.textContent.replace(/\s+/g, ' ').trim() || `Squad ${i + 1}`;
      const help = lab.querySelector('.help-block');
      const om = help ? help.textContent.match(/(\d+)\s*open/i) : null;
      const open = om ? +om[1] : 0;
      const col = lab.closest('.pull-left') || box.parentElement;
      const h4 = col && col.querySelector('h4');
      const people = [...lab.querySelectorAll('.squadList li')].map((li) => {
        const el = li.querySelector('span') || li;
        const t = el.textContent.replace(/\s+/g, ' ').trim();
        const k = t.lastIndexOf(' - ');
        const p = k > 0 ? parseTitle(`${t.slice(0, k)} (${t.slice(k + 3)})`) : { name: t, div: '', cls: '' };
        return { el, name: p.name, div: p.div || NO_DIV, cls: p.cls || NO_CLASS, squad: i };
      });
      const st = label.match(/stage\s*#?\s*(\d+)/i);
      return { box, label, group: h4 ? h4.textContent.replace(/\s+/g, ' ').trim() : '', people, open, cap: people.length + open,
        start: st ? +st[1] : null, mine: box.classList.contains('alert-success'), tags: true, split: true, // text says "Name - Division / Class"
        putLine: (line) => box.insertBefore(line, box.firstChild) };
    });
    return { squads, people: squads.flatMap((s) => s.people) };
  }

  const countBy = (arr, f) => arr.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
  const classRank = (c) => { const i = CLASS_ORDER.indexOf(c); return i === -1 ? (c === NO_CLASS ? 999 : 500) : i; };
  const friendNames = () => state.friends.map((f) => f.trim().toLowerCase()).filter(Boolean);
  const isFriend = (p) => { const n = p.name.toLowerCase(); return friendNames().some((f) => n.includes(f)); };
  const matches = (p) => (!state.div || p.div === state.div) && (!state.cls || p.cls === state.cls);
  const filtering = () => !!(state.div || state.cls);

  // ---------- Squad suggestions ----------
  // Target = the Division / Class picked with the chips. Only squads with open slots qualify.
  // Score: same-Division shooters count most; then Class fit ("similar" = within one level,
  // "stronger" = above the target class). Friends add a small bonus.
  function suggest(d) {
    if (!filtering()) return { ranks: {} };
    const lv = state.cls ? LEVEL[state.cls] : null;
    const scores = {};
    d.squads.forEach((s, i) => {
      if (s.open <= 0) return;
      const pool = state.div ? s.people.filter((p) => p.div === state.div) : s.people;
      let fit = 0;
      if (lv) {
        pool.forEach((p) => {
          const l = LEVEL[p.cls];
          if (!l) return;
          if (state.mode === 'stronger' ? l > lv : Math.abs(l - lv) <= 1) fit += 1;
        });
      } else if (state.cls) {
        fit = pool.filter((p) => p.cls === state.cls).length;
      }
      scores[i] = (state.div ? pool.length * 2 : 0) + fit * 3 + s.people.filter(isFriend).length;
    });
    // Rank within each group (e.g. match day vs. set-up day are separate choices)
    const ranks = {};
    const groups = {};
    Object.keys(scores).filter((i) => scores[i] > 0).forEach((i) => { (groups[d.squads[i].group] = groups[d.squads[i].group] || []).push(i); });
    Object.values(groups).forEach((ids) => ids
      .sort((a, b) => scores[b] - scores[a] || d.squads[b].open - d.squads[a].open)
      .slice(0, 3).forEach((i, n) => { ranks[i] = n + 1; }));
    return { ranks };
  }

  // ---------- Watched squads: alert when a slot opens ----------
  // Read the page title lazily (it may not be set yet when the script starts) and strip our own prefix
  let baseTitle = '';
  const getBase = () => baseTitle || (baseTitle = document.title.replace(/^● Open slot: .*? – /, ''));
  function watchAlerts(d) {
    const base = getBase();
    const hits = d.squads.filter((s) => state.watch.includes(s.label) && s.open > 0);
    document.title = hits.length ? `● Open slot: ${hits.map((s) => s.label).join(', ')} – ${base}` : base;
    return hits;
  }

  // Remember the start Stage of your squad ("I am" from the results pages) for the results page
  function rememberStart(d) {
    if (PAGE !== 'squadding') return; // the registration page title is not the match name
    const me = String(LS.get('me', '') || '').trim().toLowerCase();
    const s = d.squads.find((q) => q.mine) || (me && d.squads.find((q) => q.people.some((p) => p.name.toLowerCase().includes(me))));
    if (!s || !s.start) return;
    const map = LS.get('squadStart', {});
    const k = matchKey(getBase());
    if (!k) return;
    if (map[k] !== s.start) { map[k] = s.start; LS.set('squadStart', map); }
  }

  // ---------- Page decoration (tags, highlight, per-squad line) ----------
  const PAGE_CSS = `
  .psp-sq-tag{display:inline-block;margin-left:4px;padding:0 4px;border-radius:3px;font:600 10px/15px -apple-system,Segoe UI,Roboto,sans-serif;color:#fff;vertical-align:1px;white-space:nowrap}
  .psp-sq-tag .c{margin-left:3px;padding-left:3px;border-left:1px solid rgba(255,255,255,.5)}
  .psp-sq-dim{opacity:.28}
  .psp-sq-hit{background:#fef08a;border-radius:3px}
  .psp-sq-friend{outline:2px solid #1d4ed8;outline-offset:1px;border-radius:3px;font-weight:700}
  .psp-sq-fbox{box-shadow:0 0 0 2px #1d4ed8 inset;border-radius:4px}
  .psp-sq-pick{box-shadow:0 0 0 2px #16a34a inset;border-radius:4px}
  .psp-sq-full{opacity:.35}
  .psp-sq-line{display:block;margin:2px 0 4px;font:11px/1.35 -apple-system,Segoe UI,Roboto,sans-serif;color:#6b7280}
  .psp-sq-line b{color:#1f2937}
  .psp-sq-line .pick{color:#16a34a;font-weight:700}
  `;
  function ensurePageCss() {
    if (document.getElementById('psp-sq-css')) return;
    const st = document.createElement('style');
    st.id = 'psp-sq-css';
    st.textContent = PAGE_CSS;
    document.head.appendChild(st);
  }

  // Division colors: same order as the panel chips (most shooters first)
  function divColors(ppl) {
    const dc = countBy(ppl, (p) => p.div);
    const out = {};
    Object.keys(dc).sort((a, b) => dc[b] - dc[a] || a.localeCompare(b)).forEach((k, i) => { out[k] = PALETTE[i % PALETTE.length]; });
    return out;
  }

  function decorate(d, sug) {
    ensurePageCss();
    document.querySelectorAll('.psp-sq-line, .psp-sq-tag').forEach((n) => n.remove());
    const colors = divColors(d.people);
    d.squads.forEach((s, i) => {
      const rank = sug.ranks[i];
      const hasFriend = s.mine || s.people.some(isFriend);
      s.box.classList.toggle('psp-sq-fbox', hasFriend);
      s.box.classList.toggle('psp-sq-pick', !!rank && !hasFriend);
      s.box.classList.toggle('psp-sq-full', state.openOnly && s.open <= 0);
      {
        const dc = Object.entries(countBy(s.people, (p) => p.div)).sort((a, b) => b[1] - a[1]);
        const line = document.createElement('span');
        line.className = 'psp-sq-line notranslate';
        line.setAttribute('translate', 'no');
        const hit = filtering() ? ` · <b>${s.people.filter(matches).length} match</b>` : '';
        const pick = rank ? ` · <span class="pick">Pick #${rank}</span>` : '';
        line.innerHTML = `<b>${s.people.length}/${s.cap}</b>${hit}${pick}<br>${dc.map(([k, n]) => `${esc(abbr(k))} ${n}`).join(' · ')}`;
        s.putLine(line);
      }
      s.people.forEach((p) => {
        p.el.classList.toggle('psp-sq-friend', isFriend(p));
        p.el.classList.toggle('psp-sq-hit', filtering() && matches(p));
        p.el.classList.toggle('psp-sq-dim', filtering() && !matches(p));
        if (!s.tags) return;
        // Registration page prints "Name - Division / Class": keep the text (hidden) and show the same tag as the squadding page
        if (s.split && !p.el.dataset.pspSplit) {
          const t = p.el.textContent.replace(/\s+/g, ' ').trim();
          const k = t.lastIndexOf(' - ');
          if (k > 0) {
            p.el.innerHTML = `${esc(t.slice(0, k))}<span class="psp-sq-orig" style="display:none">${esc(t.slice(k))}</span>`;
            p.el.dataset.pspSplit = '1';
          }
        }
        // Division | Class right after the name, so no hover is needed
        const tag = document.createElement('span');
        tag.className = 'psp-sq-tag notranslate';
        tag.setAttribute('translate', 'no');
        tag.style.background = colors[p.div] || '#6b7280';
        tag.title = `${p.div} / ${p.cls === NO_CLASS ? 'no class' : p.cls}`;
        tag.innerHTML = `${esc(abbr(p.div))}${p.cls !== NO_CLASS ? `<span class="c">${esc(p.cls)}</span>` : ''}`;
        if (filtering() && !matches(p)) tag.classList.add('psp-sq-dim');
        p.el.insertAdjacentElement('afterend', tag);
      });
    });
  }

  // ---------- Panel ----------
  const CSS = `
  :host{all:initial;display:block;margin:10px 0;clear:both}
  .wrap{font:13px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;color:#1f2937;background:#fff;border:1px solid #d6dbe3;border-radius:6px;padding:10px 12px;text-align:left}
  *{box-sizing:border-box}
  .bar{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center}
  .brand{font-weight:700;color:#1d4ed8}
  .sum{color:#4b5563}
  .sum b{color:#111827}
  input[type=text]{font:inherit;padding:2px 6px;border:1px solid #c5ccd6;border-radius:4px;width:240px}
  button{font:inherit;border:1px solid #c5ccd6;background:#f8fafc;border-radius:999px;padding:1px 10px;cursor:pointer;color:#1f2937}
  .reset{margin-left:auto}
  .alert{margin-top:8px;padding:6px 10px;border-radius:4px;background:#dcfce7;color:#14532d;font-weight:600}
  .row{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:8px}
  .row>span.lab{color:#6b7280;margin-right:2px;min-width:52px}
  .chip{display:inline-flex;align-items:center;gap:5px}
  .chip i{display:inline-block;width:9px;height:9px;border-radius:2px}
  .chip small{color:#6b7280}
  .chip.on{background:#1d4ed8;border-color:#1d4ed8;color:#fff}
  .chip.on small{color:#dbeafe}
  .seg button.on{background:#16a34a;border-color:#16a34a;color:#fff}
  .focus{margin-top:8px;color:#374151}
  .focus b{color:#111827}
  .scroll{overflow-x:auto;margin-top:10px}
  table{border-collapse:collapse;font-size:12px;width:100%}
  th,td{padding:3px 6px;border-bottom:1px solid #eef1f5;text-align:center;white-space:nowrap}
  th{color:#6b7280;font-weight:600}
  td.l,th.l{text-align:left}
  tr.sq td.l{cursor:pointer}
  tr.sq:hover td{background:#f8fafc}
  tr.sq.fr td{background:#eff6ff}
  tr.sq.pk td{background:#f0fdf4}
  .pk-badge{color:#16a34a;font-weight:700}
  .grp{color:#9ca3af;font-size:11px}
  .eye{border:0;background:none;padding:0 2px;cursor:pointer;opacity:.3;font-size:13px}
  .eye.on{opacity:1}
  .stack{display:flex;height:10px;border-radius:2px;overflow:hidden;min-width:110px;background:#f1f5f9}
  .stack i{display:block;height:100%}
  .note{color:#6b7280;font-size:12px;margin-top:6px}
  h4{margin:0 0 4px;font-size:12px;color:#374151}
  .hidden{display:none}
  `;

  let host = null;
  let ui = null;

  function buildPanel(d) {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.id = 'psplus-squad';
    host.className = 'notranslate';
    host.setAttribute('translate', 'no');
    ui = host.attachShadow({ mode: 'open' });
    ui.innerHTML = `<style>${CSS}</style><div class="wrap">
      <div class="bar">
        <span class="brand">PS+ ${PAGE === 'register' ? 'Squads' : 'Squadding'}</span>
        <span class="sum" id="sum"></span>
        <label title="Names or name fragments, comma separated. Include yourself.">Friends <input type="text" id="friends" placeholder="e.g. Zheng, Smith" value="${esc(state.friends.join(', '))}"></label>
        <label><input type="checkbox" id="openonly" ${state.openOnly ? 'checked' : ''}> Only squads with open slots</label>
        <button type="button" class="reset" id="reset" title="Clear the Division / Class highlight">Reset</button>
        <button type="button" class="toggle" id="toggle"></button>
      </div>
      <div id="alert"></div>
      <div id="body"></div></div>`;
    const first = PAGE === 'register'
      ? (d.squads[0].box.closest('form') || d.squads[0].box)
      : (d.squads[0].box.closest('.squadding') || d.squads[0].box);
    first.parentNode.insertBefore(host, first);
    ui.querySelector('#friends').addEventListener('input', (e) => {
      state.friends = e.target.value.split(',').map((x) => x.trim()).filter(Boolean);
      LS.set('sqFriends', state.friends);
      render();
    });
    ui.querySelector('#openonly').addEventListener('change', (e) => { state.openOnly = e.target.checked; LS.set('sqOpenOnly', state.openOnly); render(); });
    ui.querySelector('#reset').addEventListener('click', () => { state.div = null; state.cls = null; render(); });
    ui.querySelector('#toggle').addEventListener('click', () => { LS.set('sqHide', !LS.get('sqHide', false)); render(); });
  }

  function stack(counts, order, colorOf) {
    const total = order.reduce((s, k) => s + (counts[k] || 0), 0);
    if (!total) return '<div class="stack"></div>';
    return `<div class="stack">${order.filter((k) => counts[k]).map((k) =>
      `<i style="width:${(counts[k] / total) * 100}%;background:${colorOf(k)}" title="${esc(k)}: ${counts[k]}"></i>`).join('')}</div>`;
  }

  function renderPanel(d, sug, alerts) {
    const ppl = d.people;
    const open = d.squads.reduce((s, q) => s + q.open, 0);
    const dc = countBy(ppl, (p) => p.div);
    const cc = countBy(ppl, (p) => p.cls);
    const divs = Object.keys(dc).sort((a, b) => dc[b] - dc[a] || a.localeCompare(b));
    const clss = Object.keys(cc).sort((a, b) => classRank(a) - classRank(b));
    const divColor = divColors(ppl);
    const clsColor = (c) => CLASS_COLOR[c] || '#cbd5e1';
    const hit = ppl.filter(matches).length;
    const fr = ppl.filter(isFriend);

    ui.querySelector('#sum').innerHTML = `<b>${ppl.length}</b> shooters · <b>${open}</b> open · <b>${d.squads.length}</b> squads` +
      (fr.length ? ` · <b>${fr.length}</b> friend${fr.length > 1 ? 's' : ''}` : '');
    ui.querySelector('#alert').innerHTML = alerts.length
      ? `<div class="alert">● Open slot in watched squad: ${alerts.map((s) => `${esc(s.label)} (${s.open})`).join(', ')}</div>` : '';
    const hide = LS.get('sqHide', false);
    ui.querySelector('#toggle').textContent = hide ? 'Show details' : 'Hide details';
    const body = ui.querySelector('#body');
    body.classList.toggle('hidden', hide);
    if (hide) return;

    const chips = (list, counts, key, colorOf, label) => `<div class="row"><span class="lab">${label}</span>${list.map((k) =>
      `<button type="button" class="chip${state[key] === k ? ' on' : ''}" data-k="${key}" data-v="${esc(k)}"><i style="background:${colorOf(k)}"></i>${esc(k === NO_CLASS ? 'No class' : k)} <small>${counts[k]}</small></button>`).join('')}</div>`;

    // Focus line: competition for the picked Division / Class, and the suggestion mode
    const target = [state.div, state.cls === NO_CLASS ? 'No class' : state.cls].filter(Boolean).join(' / ');
    const focus = filtering()
      ? `<div class="focus"><b>${esc(target)}</b>: ${hit} shooters in this match. Suggest squads with
         <span class="seg"><button type="button" data-m="similar" class="${state.mode === 'similar' ? 'on' : ''}">similar class</button>
         <button type="button" data-m="stronger" class="${state.mode === 'stronger' ? 'on' : ''}">stronger shooters</button></span>
         ${Object.keys(sug.ranks).length ? '' : ' · no squad with open slots fits'}</div>`
      : '<div class="note">Pick a Division and / or Class below to see the competition and get squad suggestions.</div>';

    // Squads table
    const sqRows = d.squads.map((s, i) => {
      if (state.openOnly && s.open <= 0) return '';
      const sd = countBy(s.people, (p) => p.div);
      const sc = countBy(s.people, (p) => p.cls);
      const n = s.people.filter(matches).length;
      const f = s.people.filter(isFriend);
      const star = s.mine ? ' ★ you' : f.length ? ' ★' : '';
      const rank = sug.ranks[i];
      const watched = state.watch.includes(s.label);
      return `<tr class="sq${f.length || s.mine ? ' fr' : rank ? ' pk' : ''}" data-i="${i}">` +
        `<td><button type="button" class="eye${watched ? ' on' : ''}" data-w="${esc(s.label)}" title="${watched ? 'Stop watching' : 'Watch: alert when a slot opens (keep this tab open)'}">👁</button></td>` +
        `<td class="l" title="${esc(f.map((p) => p.name).join(', ') || 'Click to jump to this squad')}">${esc(s.label)}${s.group ? ` <small class="grp">${esc(s.group)}</small>` : ''}${star}${rank ? ` <span class="pk-badge">#${rank}</span>` : ''}</td>` +
        `<td>${s.people.length}/${s.cap}</td>` +
        `<td>${stack(sd, divs, (k) => divColor[k])}</td><td>${stack(sc, clss, clsColor)}</td>` +
        `${filtering() ? `<td><b>${n || ''}</b></td>` : ''}</tr>`;
    }).join('');
    const squads = `<table><thead><tr><th></th><th class="l">Squad</th><th>Filled</th><th>Division mix</th><th>Class mix</th>${filtering() ? '<th>Match</th>' : ''}</tr></thead><tbody>${sqRows}</tbody></table>`;

    body.innerHTML = chips(divs, dc, 'div', (k) => divColor[k], 'Division') + chips(clss, cc, 'cls', clsColor, 'Class') + focus +
      `<div class="scroll"><h4>Squads</h4>${squads}</div>
      <div class="note">Tags after names = Division | Class. ★ = you / a friend. #1–#3 = suggested squads (green, per group). 👁 = watch a full squad; the tab title and this panel tell you when a slot opens (keep this tab open). Data comes from this page.</div>`;

    body.querySelectorAll('button.chip').forEach((b) => {
      b.onclick = () => { const k = b.dataset.k; state[k] = state[k] === b.dataset.v ? null : b.dataset.v; render(); };
    });
    body.querySelectorAll('.seg button').forEach((b) => {
      b.onclick = () => { state.mode = b.dataset.m; LS.set('sqMode', state.mode); render(); };
    });
    body.querySelectorAll('button.eye').forEach((b) => {
      b.onclick = () => {
        const w = b.dataset.w;
        state.watch = state.watch.includes(w) ? state.watch.filter((x) => x !== w) : state.watch.concat(w);
        LS.set(WKEY, state.watch);
        render();
      };
    });
    body.querySelectorAll('tr.sq td.l').forEach((td) => {
      td.onclick = () => d.squads[+td.parentNode.dataset.i].box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  // ---------- Scheduling ----------
  let mo = null;
  function render() {
    saveView();
    const d = parse();
    if (!d) return;
    if (mo) mo.disconnect(); // our own DOM writes should not retrigger us
    const sug = suggest(d);
    const alerts = watchAlerts(d);
    rememberStart(d);
    buildPanel(d);
    renderPanel(d, sug, alerts);
    decorate(d, sug);
    if (mo) observe();
  }
  let timer = null;
  function observe() {
    const anchor = PAGE === 'register' ? document.querySelector('label.radio') : document.querySelector('.squadding');
    const root = (anchor && (anchor.closest('form') || anchor.parentNode)) || document.body;
    mo = mo || new MutationObserver((list) => {
      const ours = list.every((r) => [...r.addedNodes, ...r.removedNodes].every((n) => n.nodeType !== 1 || (n.className && /psp-sq-|psplus/.test(String(n.className) + n.id))));
      if (ours) return;
      clearTimeout(timer); timer = setTimeout(render, 300); // the site re-renders squads after (un)squadding
    });
    mo.observe(root, { childList: true, subtree: true });
  }

  const t0 = Date.now();
  (function poll() {
    if (parse()) { render(); observe(); return; }
    if (Date.now() - t0 < 30000) setTimeout(poll, 400);
  })();
})();

/* PractiScore Plus — content script
 * Reads the results table already on the page (#mainResultsTable). Makes no third-party requests.
 * Stage data is loaded through same-origin hidden iframes (?q_result=N).
 */
(() => {
  'use strict';
  if (window.top !== window.self) return;
  if (!/\/results\//i.test(location.pathname)) return; // results pages only; squadding has its own module
  if (window.__psPlus) return;
  window.__psPlus = true;

  // ---------- Helpers ----------
  const num = (s) => {
    const v = parseFloat(String(s).replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(v) ? v : 0;
  };
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = {
    get(k, d) {
      try {
        const v = localStorage.getItem('psplus_' + k);
        return v === null ? d : JSON.parse(v);
      } catch (e) { return d; }
    },
    set(k, v) {
      try { localStorage.setItem('psplus_' + k, JSON.stringify(v)); } catch (e) { /* ignore */ }
    },
  };
  const SS = {
    get(k) { try { return JSON.parse(sessionStorage.getItem('psplus_' + k)); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem('psplus_' + k, JSON.stringify(v)); } catch (e) { /* ignore */ }
  },
  };

  const HIT_COLS = [
    ['A', '#16a34a'], ['C', '#84cc16'], ['D', '#f59e0b'], ['M', '#dc2626'],
    ['NS', '#7c3aed'], ['NPM', '#6b7280'], ['Proc', '#0ea5e9'],
  ];

  const state = {
    me: LS.get('me', ''),
    bars: LS.get('bars', true),
    hideEmpty: LS.get('hideEmpty', true),
    tab: LS.get('tab', 'rank'),
    hideCharts: LS.get('hideCharts', false),
    pMin: 0, pMax: 100, // % range (memory only; resets to all on reload)
    showAll: false,
    trendName: null,
    startStage: null, // Stage value the squad started on (memory only); null = not picked yet
  };

  // ---------- Parse the results table ----------
  function parseRows(doc) {
    const t = doc.querySelector('#mainResultsTable');
    if (!t || !t.tHead || !t.tBodies[0] || !t.tHead.rows[0]) return null;
    const heads = [...t.tHead.rows[0].cells].map((c) => c.textContent.trim());
    const idx = {};
    heads.forEach((h, i) => { if (!(h in idx)) idx[h] = i; });
    const rows = [...t.tBodies[0].rows]
      .filter((r) => r.cells.length === heads.length)
      .map((tr) => {
        const cells = [...tr.cells];
        const nc = cells[0].cloneNode(true);
        nc.querySelectorAll('.badge,.label').forEach((n) => n.remove());
        const raw = nc.textContent.trim();
        const m = raw.match(/^(\d+)-([\s\S]*)$/);
        const get = (h) => (idx[h] === undefined ? '' : cells[idx[h]].textContent.trim());
        return {
          tr, cells, get,
          rank: m ? +m[1] : null,
          final: num(get('Final')),
          finalRaw: get('Final'),
          extra: [['Pen', 'Pen'], ['Hit To Non-threat', 'HNT'], ['Procedural', 'Proc'], ['Miss', 'Miss']]
            .filter(([h]) => num(get(h)) > 0).map(([h, n]) => n + ' ' + get(h)).join(' · '),
          name: (m ? m[2] : raw).trim(),
          mem: get('Mem #') || get('USPSA#'), // Steel Challenge calls it USPSA#
          pct: num(get('%')),
          psbl: num(get('% psbl')),
          hf: num(get('HF')),
          time: num(get('Time')),
          pts: num(get('Pts')),
          stgPts: num(get('Stg Pts')), // Stage view: match points earned on this Stage
          div: get('Div'),
          cls: get('Class'),
          hits: Object.fromEntries(HIT_COLS.map(([k]) => [k, num(get(k))])),
        };
      });
    // Metric: use the % column if present; otherwise (e.g. Time Plus) convert Final to % relative to the winner.
    // Time Plus Stage views have no Final, only Time (the first Time column = time incl. penalties): use that.
    let metric = null;
    if (idx['%'] !== undefined) {
      metric = { key: '%', col: idx['%'] };
    } else if (idx['Final'] !== undefined || (idx['Time'] !== undefined && idx['HF'] === undefined)) {
      const key = idx['Final'] !== undefined ? 'Final' : 'Time';
      const val = (r) => (key === 'Final' ? r.final : r.time);
      if (key === 'Time') rows.forEach((r) => { r.final = r.time; r.finalRaw = r.get('Time'); }); // treat Stage time as the Final
      const pos = rows.filter((r) => val(r) > 0);
      if (pos.length) {
        const lower = val(pos[0]) <= val(pos[pos.length - 1]); // winner has the smaller value -> lower is better
        const vals = pos.map(val);
        const best = lower ? Math.min(...vals) : Math.max(...vals);
        rows.forEach((r) => {
          r.pct = val(r) > 0 ? (lower ? best / val(r) : val(r) / best) * 100 : 0;
        });
        metric = { key, col: idx[key], lower };
      }
    }
    return { t, heads, idx, rows, metric };
  }

  const pctLabel = (r, d) =>
    d.metric && d.metric.key !== '%' ? `${r.finalRaw} · ${r.pct.toFixed(1)}%` : `${r.pct.toFixed(2)}%`;

  // Division is part of the key: in Steel Challenge one shooter can enter several Divisions
  const keyOf = (r) => r.name.toLowerCase() + '|' + String(r.mem).toLowerCase() + '|' + String(r.div || '').toLowerCase();
  const isMe = (r) => {
    const q = state.me.trim().toLowerCase();
    return !!q && (r.name.toLowerCase().includes(q) || String(r.mem).toLowerCase() === q);
  };

  // ---------- Styles ----------
  const CSS = `
  :host{all:initial;display:block;margin:10px 0;clear:both}
  .psp-wrap-all{display:block;width:100%;font:13px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;color:#1f2937;background:#fff;border:1px solid #d6dbe3;border-radius:6px;padding:10px 12px;text-align:left}
  *{box-sizing:border-box}
  .psp-bar{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center}
  .psp-brand{font-weight:700;color:#1d4ed8}
  .psp-type{font-size:11px;color:#1d4ed8;background:#e8effe;border-radius:999px;padding:0 8px}
  .psp-type:empty{display:none}
  .psp-reset{margin-left:auto}
  .psp-range{display:flex;align-items:center;gap:6px}
  .psp-range .trk{position:relative;width:180px;height:20px;touch-action:none;cursor:pointer}
  .psp-range .trk::before{content:"";position:absolute;left:0;right:0;top:8px;height:4px;border-radius:2px;background:#dbe1ea}
  .psp-range .fill{position:absolute;top:8px;height:4px;border-radius:2px;background:#1d4ed8}
  .psp-range .th{position:absolute;top:2px;width:16px;height:16px;margin-left:-8px;border-radius:50%;background:#fff;border:2px solid #1d4ed8;box-sizing:border-box;cursor:grab;outline:none}
  .psp-range .th:focus-visible{box-shadow:0 0 0 3px #bfdbfe}
  .psp-range .val{min-width:84px;color:#6b7280}
  .psp-range.on .val{color:#1d4ed8;font-weight:600}
  [hidden]{display:none !important}
  label{display:inline-flex;gap:5px;align-items:center;cursor:pointer}
  input[type=text]{width:150px;padding:2px 6px;border:1px solid #c5ccd6;border-radius:4px;font:inherit}
  .psp-chips{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
  .psp-chips>span{color:#6b7280;margin-right:2px}
  button,.psp-chip{font:inherit;border:1px solid #c5ccd6;background:#f8fafc;border-radius:999px;padding:1px 10px;cursor:pointer;color:#1f2937}
  .psp-chip.on,.psp-tabs button.on{background:#1d4ed8;border-color:#1d4ed8;color:#fff}
  .psp-tabs{display:flex;gap:6px;margin:10px 0 8px;border-top:1px solid #e5e7eb;padding-top:8px}
  .psp-tabs button{border-radius:4px}
  .psp-note{color:#6b7280;margin:4px 0}
  .psp-row{display:grid;grid-template-columns:28px 190px minmax(160px,1fr) minmax(200px,1fr);gap:8px;align-items:center;padding:2px 4px;border-radius:4px}
    .psp-row.me{background:#fef9c3}
  .psp-row.nh{grid-template-columns:28px 190px minmax(160px,1fr) 150px}
  .psp-row .r{color:#6b7280;text-align:right}
  .psp-row .n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .psp-row .n small{color:#6b7280;margin-left:6px}
  .psp-pb{position:relative;height:18px;background:#eef2f7;border-radius:3px;overflow:hidden}
  .psp-pb u{position:absolute;inset:0 auto 0 0;background:#3b82f6;border-radius:3px}
  .psp-pb b{position:relative;padding-left:6px;font-weight:600;color:#0b1b3a;mix-blend-mode:normal;text-shadow:0 0 3px #fff,0 0 3px #fff}
  .psp-hb{display:flex;height:10px;border-radius:3px;overflow:hidden;background:#eef2f7}
  .psp-hb i{display:block;height:100%}
  .psp-hs{color:#6b7280;font-size:11px}
  .psp-legend{display:flex;flex-wrap:wrap;gap:10px;margin:2px 0 6px;color:#4b5563;font-size:12px}
  .psp-legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}
  table.psp-heat{border-collapse:collapse;font-size:12px}
  .psp-heat th,.psp-heat td{padding:3px 8px;border:1px solid #e5e7eb;text-align:center;white-space:nowrap}
  .psp-heat th{background:#f3f4f6;font-weight:600}
  .psp-heat td.nm{text-align:left;cursor:pointer;background:#fff}
  .psp-heat tr.me td.nm{background:#fef9c3}
  .psp-heat tfoot td{background:#f3f4f6;font-weight:600}
  .psp-wrap{overflow-x:auto}
  svg{width:100%;max-width:760px;height:auto}
  select{font:inherit;padding:2px 4px}
  .wi-grid{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;align-items:center;margin:6px 0}
  .wi-grid input{width:84px;padding:2px 6px;border:1px solid #c5ccd6;border-radius:4px;font:inherit}
  .wi-grid .lab{color:#6b7280}
  .wi-big{font-size:15px;margin:8px 0 4px}
  .wi-big b{font-size:17px}
  .wi-up{color:#16a34a;font-weight:700}
  .wi-down{color:#dc2626;font-weight:700}
  table.wi-t{border-collapse:collapse;font-size:12px;margin-top:6px}
  .wi-t th,.wi-t td{padding:2px 10px;border-bottom:1px solid #eef1f5;text-align:right;white-space:nowrap}
  .wi-t td.l,.wi-t th.l{text-align:left}
  .wi-t tr.me td{background:#fef9c3;font-weight:600}
  .wi-t tr.passed td{color:#9ca3af}
  `;

  const PAGE_CSS = 'tr.psp-me td{background:#fef9c3 !important}';
  function injectCss() {
    if (document.getElementById('psplus-css')) return;
    const s = document.createElement('style');
    s.id = 'psplus-css';
    s.textContent = PAGE_CSS;
    document.head.appendChild(s);
  }

  // ---------- Table enhancements: data bars / highlight / hide empty columns ----------
  function applyDecor(d) {
    const pi = d.metric ? d.metric.col : undefined;
    const qi = d.idx['% psbl'];
    d.rows.forEach((r) => {
      r.tr.classList.toggle('psp-me', isMe(r));
      const bar = (i, color, val) => {
        if (i === undefined) return;
        const cell = r.cells[i];
        const v = Math.max(0, Math.min(100, val));
        cell.style.background = state.bars
          ? `linear-gradient(90deg, ${color} ${v}%, transparent ${v}%)`
          : '';
      };
      bar(pi, 'rgba(37,99,235,.30)', r.pct);
      bar(qi, 'rgba(37,99,235,.14)', r.psbl);
    });

    let st = document.getElementById('psplus-hide');
    if (!st) {
      st = document.createElement('style');
      st.id = 'psplus-hide';
      document.head.appendChild(st);
    }
    let css = '';
    if (state.hideEmpty && d.rows.length) {
      d.heads.forEach((h, i) => {
        if (i === 0) return;
        if (d.rows.every((r) => r.cells[i].textContent.trim() === '')) {
          const k = i + 1;
          css += `#mainResultsTable tr>:nth-child(${k}),` +
            `.dataTables_scrollHead table:not(.DTFC_Cloned) tr>:nth-child(${k}),` +
            `.dataTables_scrollBody table:not(.DTFC_Cloned) tr>:nth-child(${k}){display:none !important}\n`;
        }
      });
    }
    if (st.textContent !== css) {
      st.textContent = css;
      setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
    }
  }

  // ---------- Panel skeleton ----------
  let root, ui, tabBox, chipBox;
  function buildPanel(d) {
    if (root && root.isConnected) return;
    injectCss();
    root = document.createElement('div');
    root.id = 'psplus';
    ui = root.attachShadow({ mode: 'open' });
    ui.innerHTML = `<style>${CSS}</style><div class="psp-wrap-all">
      <div class="psp-bar">
        <span class="psp-brand">PS+</span>
        <span class="psp-type" id="psp-type"></span>
        <label>I am <input type="text" id="psp-me" placeholder="Name or Mem #" value="${esc(state.me)}"></label>
        <label><input type="checkbox" id="psp-bars" ${state.bars ? 'checked' : ''}> Data bars</label>
        <label><input type="checkbox" id="psp-hide" ${state.hideEmpty ? 'checked' : ''}> Hide empty cols</label>
        <span class="psp-range" id="psp-range" title="Drag the handles to filter by %. Example: drag the right end to 85 to hide anyone above 85%. % stays relative to the overall winner.">% <span class="trk"><i class="fill"></i><b class="th lo" tabindex="0"></b><b class="th hi" tabindex="0"></b></span><span class="val">All</span></span>
        <span class="psp-chips" id="psp-chips"></span>
        <button type="button" class="psp-reset" id="psp-reset" title="Reset everything: % range, Division, Class, Start Stage, trend pick, Top 40 / Show all">Reset</button>
        <button type="button" class="psp-toggle" id="psp-toggle"></button>
      </div>
      <div class="psp-tabs" id="psp-tabs">
        <button data-t="rank">Rank + hits</button>
        <button data-t="heat">Stage heat map</button>
        <button data-t="trend">Personal trend</button>
        <button data-t="whatif">What if</button>
      </div>
      <div id="psp-body"></div></div>`;
    const wrap = d.t.closest('.dataTables_wrapper') || d.t;
    wrap.parentNode.insertBefore(root, wrap);
    chipBox = ui.querySelector('#psp-chips');
    tabBox = ui.querySelector('#psp-body');

    ui.querySelector('#psp-me').addEventListener('input', (e) => {
      state.me = e.target.value;
      LS.set('me', state.me);
      refresh();
    });
    ui.querySelector('#psp-bars').addEventListener('change', (e) => {
      state.bars = e.target.checked; LS.set('bars', state.bars); refresh();
    });
    ui.querySelector('#psp-hide').addEventListener('change', (e) => {
      state.hideEmpty = e.target.checked; LS.set('hideEmpty', state.hideEmpty); refresh();
    });
    ui.querySelector('#psp-reset').addEventListener('click', resetAll);
    ui.querySelector('#psp-toggle').addEventListener('click', () => {
      state.hideCharts = !state.hideCharts;
      LS.set('hideCharts', state.hideCharts);
      renderTab();
    });
    ui.querySelector('#psp-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-t]');
      if (!b) return;
      state.tab = b.dataset.t;
      LS.set('tab', state.tab);
      renderTab();
    });
  }

  // ---------- Match type detection + per-type Division / Class order ----------
  const CLASS_LETTERS = ['G', 'M', 'A', 'B', 'C', 'D', 'U', 'X'];
  const TYPES = {
    USPSA: {
      class: CLASS_LETTERS,
      tip: { G: 'Grandmaster', M: 'Master', U: 'Unclassified' },
    },
    IPSC: {
      class: CLASS_LETTERS,
      tip: { G: 'Grandmaster', M: 'Master', U: 'Unclassified' },
    },
    SCSA: { class: CLASS_LETTERS, tip: { G: 'Grandmaster', M: 'Master', U: 'Unclassified' } },
    IDPA: {
      class: ['DM', 'MA', 'EX', 'SS', 'MM', 'NV', 'UN'],
      tip: { DM: 'Distinguished Master', MA: 'Master', EX: 'Expert', SS: 'Sharpshooter', MM: 'Marksman', NV: 'Novice', UN: 'Unclassified' },
    },
  };
  // Small label next to the title, e.g. "USPSA 2026-10-04", "IDPA 2026-10-04", "TIME PLUS 2026-10-03"
  function detectType() {
    const smalls = [...document.querySelectorAll('.panel-heading small')].map((e) => e.textContent);
    const sm = smalls.find((t) => /\d{4}-\d{2}-\d{2}/.test(t)) || smalls[0] || ''; // other <small> tags hold the club name
    const label = sm.replace(/\d{4}-\d{2}-\d{2}/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
    let kind = TYPES[label] ? label : null;
    if (!kind) { // label not recognised: infer from the Class options
      const cls = [...(document.querySelector('#classLevel')?.options || [])].slice(1).map((o) => o.text.trim().toUpperCase());
      if (cls.length && cls.every((c) => TYPES.IDPA.class.includes(c))) kind = 'IDPA';
      else if (cls.length && cls.every((c) => CLASS_LETTERS.includes(c))) kind = 'USPSA';
    }
    return { kind, label: label || kind || '' };
  }
  // ---------- % range slider ----------
  // Uses the page's own DataTables custom search, so the table and the fixed left column update together.
  // % stays relative to the overall winner; it is not recomputed after filtering.
  let pctCtx = null; // { col, key:'%'|'Final', best, lower }
  let rangeInstalled = false;
  const cellNum = (v) => {
    const n = parseFloat(String(v == null ? '' : v).replace(/<[^>]*>/g, '').replace(/[^\d.\-]/g, ''));
    return isNaN(n) ? null : n;
  };
  function installRangeFilter() {
    if (rangeInstalled) return true;
    const jq = window.jQuery;
    if (!jq || !jq.fn || !jq.fn.dataTable || !jq.fn.dataTable.ext || !jq.fn.dataTable.ext.search) return false;
    jq.fn.dataTable.ext.search.push((settings, row) => {
      if (state.pMin <= 0 && state.pMax >= 100) return true;
      if (!pctCtx || !settings.nTable || settings.nTable.id !== 'mainResultsTable') return true;
      const v = cellNum(row[pctCtx.col]);
      if (v === null) return true; // unreadable values are never hidden
      let p = v;
      if (pctCtx.key !== '%') {
        if (v <= 0 || !pctCtx.best) return true;
        p = (pctCtx.lower ? pctCtx.best / v : v / pctCtx.best) * 100;
      }
      return p >= state.pMin - 0.005 && p <= state.pMax + 0.005;
    });
    rangeInstalled = true;
    return true;
  }
  function redrawTable() {
    try { window.jQuery('#mainResultsTable').DataTable().draw(); } catch (e) { /* ignore */ }
  }
  function updatePctCtx(d) {
    pctCtx = null;
    if (!d.metric) return;
    pctCtx = { col: d.metric.col, key: d.metric.key, best: 0, lower: !!d.metric.lower };
    if (d.metric.key !== '%') {
      try { // use all rows (ignoring filters) to find the best result
        const vals = window.jQuery('#mainResultsTable').DataTable().column(d.metric.col).data().toArray()
          .map(cellNum).filter((x) => x !== null && x > 0);
        if (vals.length) pctCtx.best = pctCtx.lower ? Math.min(...vals) : Math.max(...vals);
      } catch (e) { pctCtx = null; }
    }
  }
  // Reset all view settings: % range, Division / Class / Category filters, start Stage, trend pick, row limit.
  // Keeps "I am", the checkboxes and the chart on/off state.
  function resetAll() {
    state.pMin = 0; state.pMax = 100; state.startStage = null; state.trendName = null; state.showAll = false;
    const changed = ['#divisionLevel', '#classLevel', '#categoryLevel']
      .map((q) => document.querySelector(q)).filter((el) => el && el.selectedIndex > 0);
    changed.forEach((el) => { el.selectedIndex = 0; });
    redrawTable();
    renderSlider();
    // the site reloads results through one change event; the panel is rebuilt after that
    if (changed.length) changed[0].dispatchEvent(new Event('change', { bubbles: true }));
    else { renderChips(); renderTab(); }
  }
  function renderSlider() {
    const box = ui.querySelector('#psp-range');
    if (!box) return;
    if (!pctCtx || !installRangeFilter()) { box.style.display = 'none'; return; }
    box.style.display = '';
    const trk = box.querySelector('.trk'), lo = box.querySelector('.lo'), hi = box.querySelector('.hi');
    const fill = box.querySelector('.fill'), txt = box.querySelector('.val');
    const full = () => state.pMin <= 0 && state.pMax >= 100;
    const show = () => {
      lo.style.left = state.pMin + '%'; hi.style.left = state.pMax + '%';
      fill.style.left = state.pMin + '%'; fill.style.width = (state.pMax - state.pMin) + '%';
      txt.textContent = full() ? 'All' : `${state.pMin}% – ${state.pMax}%`;
      box.classList.toggle('on', !full());
    };
    const val = (e) => {
      const r = trk.getBoundingClientRect();
      return Math.max(0, Math.min(100, Math.round(((e.clientX - r.left) / r.width) * 100)));
    };
    const move = (which, v) => {
      if (which === 'lo') state.pMin = Math.min(v, state.pMax); else state.pMax = Math.max(v, state.pMin);
      show();
    };
    let drag = null;
    trk.onpointerdown = (e) => {
      const v = val(e);
      drag = e.target === lo ? 'lo' : e.target === hi ? 'hi'
        : (Math.abs(v - state.pMin) <= Math.abs(v - state.pMax) ? 'lo' : 'hi'); // clicking the track moves the nearest handle
      trk.setPointerCapture(e.pointerId);
      move(drag, v);
      e.preventDefault();
    };
    trk.onpointermove = (e) => { if (drag) move(drag, val(e)); };
    const end = () => { if (drag) { drag = null; redrawTable(); } };
    trk.onpointerup = end; trk.onpointercancel = end;
    [lo, hi].forEach((th) => {
      const which = th === lo ? 'lo' : 'hi';
      th.onkeydown = (e) => {
        const dlt = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : 0;
        if (!dlt) return;
        move(which, (which === 'lo' ? state.pMin : state.pMax) + dlt * (e.shiftKey ? 10 : 1));
        e.preventDefault(); redrawTable();
      };
    });
    show();
  }

  // The match's own Division / Class lists: match_cats / match_cls embedded in the page
  // match_cls runs low to high (U ... G); reversed for display.
  let matchDef = null;
  function readMatchDef() {
    if (matchDef) return matchDef;
    for (const sc of document.scripts) {
      const t = sc.textContent;
      if (t.length < 500 || !t.includes('match_cls')) continue;
      const arr = (k) => {
        const m = t.match(new RegExp(k + '\\\\?":\\s*(\\[[^\\]]*\\])'));
        if (!m) return null;
        try {
          const v = JSON.parse(m[1].replace(/\\"/g, '"'));
          return Array.isArray(v) ? v.map(String) : null;
        } catch (e) { return null; }
      };
      const def = { cats: arr('match_cats'), cls: arr('match_cls') };
      if (def.cats || def.cls) { matchDef = def; return def; }
    }
    return { cats: null, cls: null };
  }
  const normDiv = (t) => {
    const x = t.trim().toLowerCase();
    return x.includes('pistol caliber carbine') ? 'pcc' : x;
  };

  // Division / Class quick switch: drives the page's own dropdowns
  function renderChips() {
    const type = detectType();
    const spec = type.kind ? TYPES[type.kind] : null;
    const badge = ui.querySelector('#psp-type');
    if (badge) {
      badge.textContent = type.label;
      const dd = readMatchDef();
      badge.title = dd.cls
        ? 'Auto-detected match type. Class order is read from this match\'s own configuration'
        : (spec ? 'Auto-detected match type. No match configuration found, using the built-in Class order' : 'Auto-detected match type. No dedicated order, using the site order');
    }
    const groups = [['Division', '#divisionLevel', 'All Div', 'div'], ['Class', '#classLevel', 'All Class', 'class']];
    chipBox.innerHTML = '';
    groups.forEach(([label, sel, all, key]) => {
      const s = document.querySelector(sel);
      if (!s || s.options.length < 2) return;
      const g = document.createElement('span');
      g.className = 'psp-chips';
      g.innerHTML = `<span>${label}</span>`;
      // Only Class is sorted: match config > built-in type order > site order; unknown ones last
      const def = readMatchDef();
      let wantRaw;
      if (key === 'div') {
        wantRaw = []; // Division is not sorted; keep the site order
      } else if (def.cls && def.cls.length) {
        const isX = (c) => c.trim().toUpperCase() === 'X';
        wantRaw = def.cls.filter((c) => !isX(c)).reverse().concat(def.cls.filter(isX));
      } else {
        wantRaw = spec ? spec.class : [];
      }
      const want = wantRaw.map(normDiv);
      const rank = (i) => {
        if (i === 0) return -1;
        const k = want.indexOf(normDiv(s.options[i].text));
        return k === -1 ? want.length + i : k;
      };
      const order = [...s.options].map((_, i) => i).sort((a, b) => rank(a) - rank(b));
      order.forEach((i) => {
        const o = s.options[i];
        const c = document.createElement('button');
        const tip = spec && key === 'class' ? spec.tip[o.text.trim().toUpperCase()] : '';
        if (tip) c.title = tip;
        c.type = 'button';
        c.className = 'psp-chip' + (s.selectedIndex === i ? ' on' : '');
        c.textContent = i === 0 ? all : o.text;
        c.addEventListener('click', () => {
          // clicking the active chip again clears it (back to "All")
          s.selectedIndex = i !== 0 && s.selectedIndex === i ? 0 : i;
          s.dispatchEvent(new Event('change', { bubbles: true }));
        });
        g.appendChild(c);
      });
      chipBox.appendChild(g);
    });
  }

  // ---------- Tab 1: Rank + hit distribution ----------
  function renderRank(d) {
    const hitCols = HIT_COLS.filter(([k]) => d.idx[k] !== undefined);
    const legend = hitCols.length
      ? `<div class="psp-legend">${hitCols.map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join('')}</div>`
      : '';
    const rows = state.showAll ? d.rows : d.rows.slice(0, 40);
    const html = rows.map((r) => {
      const total = hitCols.reduce((s, [k]) => s + r.hits[k], 0);
      const seg = total
        ? hitCols.filter(([k]) => r.hits[k]).map(([k, c]) =>
            `<i style="width:${(r.hits[k] / total) * 100}%;background:${c}" title="${k} ${r.hits[k]}"></i>`).join('')
        : '';
      const txt = hitCols.filter(([k]) => r.hits[k]).map(([k]) => k + r.hits[k]).join(' ') || r.extra;
      const sub = [r.div, r.cls].filter(Boolean).join(' · ');
      const noHits = !hitCols.length;
      return `<div class="psp-row${isMe(r) ? ' me' : ''}${noHits ? ' nh' : ''}">
        <span class="r">${r.rank ?? ''}</span>
        <span class="n" title="${esc(r.name)}">${esc(r.name)}<small>${esc(sub)}</small></span>
        <span class="psp-pb"><u style="width:${Math.min(100, r.pct)}%"></u><b>${pctLabel(r, d)}</b></span>
        ${noHits ? `<span class="psp-hs">${esc(txt)}</span>` : `<span><span class="psp-hb">${seg}</span><span class="psp-hs">${esc(txt)}</span></span>`}
      </div>`;
    }).join('');
    const more = d.rows.length > 40
      ? `<button type="button" id="psp-more">${state.showAll ? 'Top 40 only' : `Show all ${d.rows.length}`}</button>` : '';
    tabBox.innerHTML = legend + (html || '<div class="psp-note">No data</div>') + more;
    const mb = tabBox.querySelector('#psp-more');
    if (mb) mb.onclick = () => { state.showAll = !state.showAll; renderTab(); };
  }

  // ---------- Stage data (hidden iframes) ----------
  const stages = { vals: [], names: {}, rows: {}, done: 0, running: false, error: '', autostarted: false, gen: 0, search: location.search };
  // Filters changed (e.g. the official Division dropdown switched via AJAX): Stage data is stale
  function resetStages() {
    stages.gen += 1;
    stages.rows = {}; stages.done = 0; stages.running = false; stages.error = ''; stages.autostarted = false;
    stages.search = location.search;
  }

  function stageList() {
    const s = document.querySelector('#resultLevel');
    if (!s) return [];
    return [...s.options].map((o) => ({ val: o.value, text: o.text })).filter((o) => o.val !== '0');
  }

  // Stage views keep the page's current filters (q_division / q_class / q_category) and only swap q_result
  function filterParams() {
    const u = new URLSearchParams(location.search);
    u.delete('q_result');
    return u;
  }
  function stageUrl(val) {
    const u = filterParams();
    u.set('q_result', val);
    return location.pathname + '?' + u.toString();
  }
  const scopeName = () => (filterParams().toString() ? 'the current filter' : 'the whole field');

  function loadStage(val) {
    const cacheKey = 'stage4:' + stageUrl(val); // stage4: rows also carry Stg Pts and Div
    const hit = SS.get(cacheKey);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;left:-9999px;top:0;width:1200px;height:800px;border:0;visibility:hidden';
      f.setAttribute('aria-hidden', 'true');
      f.tabIndex = -1;
      const t0 = Date.now();
      const tick = () => {
        let doc;
        try { doc = f.contentDocument; } catch (e) { f.remove(); return reject(e); }
        const p = doc && parseRows(doc);
        const sel = doc && doc.querySelector('#resultLevel');
        if (p && p.rows.length && sel && sel.value === String(val)) {
          const out = p.rows.map((r) => ({ name: r.name, mem: r.mem, div: r.div, pct: r.pct, hf: r.hf, time: r.time, pts: r.pts, stgPts: r.stgPts, final: r.final }));
          f.remove();
          SS.set(cacheKey, out);
          return resolve(out);
        }
        if (Date.now() - t0 > 45000) { f.remove(); return reject(new Error('timeout')); }
        setTimeout(tick, 500);
      };
      f.src = stageUrl(val);
      document.body.appendChild(f);
      setTimeout(tick, 1000);
    });
  }

  async function loadAllStages(force) {
    if (stages.running) return;
    const gen = stages.gen;
    const list = stageList();
    if (!list.length) { stages.error = 'This match has no Stage view'; return; }
    if (force) {
      list.forEach((o) => { try { sessionStorage.removeItem('psplus_stage4:' + stageUrl(o.val)); } catch (e) { /* ignore */ } });
      stages.rows = {};
    }
    stages.running = true;
    stages.error = '';
    stages.vals = list.map((o) => o.val);
    list.forEach((o) => { stages.names[o.val] = o.text; });
    stages.done = Object.keys(stages.rows).length;
    renderTab();
    const queue = list.filter((o) => !stages.rows[o.val]);
    const worker = async () => {
      while (queue.length && gen === stages.gen) {
        const o = queue.shift();
        let got = null;
        let err = '';
        try { got = await loadStage(o.val); } catch (e) { err = `Failed to load ${o.text.slice(0, 30)} (${e.message})`; }
        if (gen !== stages.gen) return;
        if (got) stages.rows[o.val] = got;
        if (err) stages.error = err;
        stages.done = Object.keys(stages.rows).length;
        renderTab();
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (gen !== stages.gen) return;
    stages.running = false;
    renderTab();
  }

  const shortStage = (text) => {
    const m = text.match(/Stage\s+(\d+)\s*:?\s*(.*?)\s*(\(.*\))?$/i);
    return m ? { n: 'S' + m[1], full: text } : { n: text.slice(0, 8), full: text };
  };

  function stageGate(d, fn) {
    const list = stageList();
    if (!list.length) { tabBox.innerHTML = '<div class="psp-note">This match has no Stage view.</div>'; return; }
    if (stages.done < list.length) {
      const note = stages.running
        ? `Loading Stages ${stages.done}/${list.length} (about 5–10 s each)…`
        : `Need to load results for ${list.length} Stages first.`;
      tabBox.innerHTML = `<div class="psp-note">${note} ${esc(stages.error)}</div>` +
        (stages.running ? '' : '<button type="button" id="psp-load">Load Stage data</button>');
      const b = tabBox.querySelector('#psp-load');
      if (b) b.onclick = () => loadAllStages(false);
      if (!stages.running && !stages.error && !stages.autostarted) { stages.autostarted = true; loadAllStages(false); }
      return;
    }
    fn(list);
  }

  // ---------- "Me" outside the current filter ----------
  // When the filter (e.g. Carry Optics + C) does not include you, load your own row from the
  // unfiltered Stage pages so the trend can still show where you would sit in this group.
  const ME_OUT = '__me_outside__';
  const meRef = { q: '', rows: {}, done: 0, running: false, error: '', gen: 0 };
  function bareUrl(val) {
    const u = new URLSearchParams(location.search);
    ['q_division', 'q_class', 'q_category'].forEach((k) => u.delete(k));
    u.set('q_result', val);
    return location.pathname + '?' + u.toString();
  }
  function loadMeStage(val) {
    const url = bareUrl(val);
    const cacheKey = 'me2:' + state.me.trim().toLowerCase() + '|' + url;
    const hit = SS.get(cacheKey);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;left:-9999px;top:0;width:1200px;height:800px;border:0;visibility:hidden';
      f.setAttribute('aria-hidden', 'true');
      f.tabIndex = -1;
      const t0 = Date.now();
      const tick = () => {
        let doc;
        try { doc = f.contentDocument; } catch (e) { f.remove(); return reject(e); }
        const p = doc && parseRows(doc);
        const sel = doc && doc.querySelector('#resultLevel');
        if (p && p.rows.length && sel && sel.value === String(val)) {
          const r = p.rows.find(isMe);
          const out = r ? { name: r.name, mem: r.mem, pct: r.pct, hf: r.hf, time: r.time, pts: r.pts, final: r.final } : { none: true };
          f.remove();
          SS.set(cacheKey, out);
          return resolve(out);
        }
        if (Date.now() - t0 > 45000) { f.remove(); return reject(new Error('timeout')); }
        setTimeout(tick, 500);
      };
      f.src = url;
      document.body.appendChild(f);
      setTimeout(tick, 1000);
    });
  }
  async function loadMeStages() {
    const q = state.me.trim().toLowerCase();
    if (meRef.q !== q) { meRef.gen += 1; meRef.q = q; meRef.rows = {}; meRef.done = 0; meRef.running = false; meRef.error = ''; }
    if (meRef.running) return;
    const gen = meRef.gen;
    const list = stageList();
    meRef.running = true; meRef.error = '';
    const queue = list.filter((o) => !meRef.rows[o.val]);
    const worker = async () => {
      while (queue.length && gen === meRef.gen) {
        const o = queue.shift();
        try { meRef.rows[o.val] = await loadMeStage(o.val); } catch (e) { meRef.error = `Failed to load ${o.text.slice(0, 30)} (${e.message})`; }
        if (gen !== meRef.gen) return;
        meRef.done = Object.keys(meRef.rows).length;
        if (state.tab === 'trend') renderTab();
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (gen !== meRef.gen) return;
    meRef.running = false;
    if (state.tab === 'trend') renderTab();
  }
  // Your Stage % as if you were in this group: your HF against the group's best HF (Final for Time Plus)
  function meOutsidePct(val) {
    const m = meRef.rows[val];
    const a = stages.rows[val] || [];
    if (!m || m.none || !a.length) return null;
    const bestHF = Math.max(...a.map((r) => r.hf || 0));
    if (m.hf > 0 && bestHF > 0) return (m.hf / bestHF) * 100;
    const top = a.reduce((x, y) => (y.pct > x.pct ? y : x));
    const bot = a.reduce((x, y) => (y.pct < x.pct ? y : x));
    if (top.final > 0 && m.final > 0) {
      const lower = top.final <= bot.final;
      return (lower ? top.final / m.final : m.final / top.final) * 100;
    }
    return null;
  }

  // Squad starting stage: rotate the stage list so it begins where the shooters started
  // Start Stage remembered from this match's squadding page (your squad name said "Stage N")
  function autoStart(list) {
    try {
      const key = document.title.replace(/\s*\|\s*PractiScore.*$/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
      const n = (JSON.parse(localStorage.getItem('psplus_squadStart')) || {})[key];
      const o = n && list.find((x) => shortStage(x.text).n === 'S' + n);
      return o ? o.val : null;
    } catch (e) { return null; }
  }
  const curStart = (list) => (state.startStage !== null ? state.startStage : autoStart(list) || list[0].val);
  function orderStages(list) {
    const cur = curStart(list);
    const i = list.findIndex((o) => o.val === cur);
    return i > 0 ? list.slice(i).concat(list.slice(0, i)) : list;
  }
  function startPicker(list) {
    const cur = curStart(list);
    const auto = state.startStage === null && autoStart(list);
    const opts = list.map((o) => `<option value="${esc(o.val)}"${o.val === cur ? ' selected' : ''}>${esc(shortStage(o.text).n)}</option>`).join('');
    return ` Start Stage${auto ? ' (from squadding)' : ''} <select id="psp-start" title="The Stage your squad started on. Columns follow the real shooting order.">${opts}</select>`;
  }
  function wireStart(list) {
    const sel = tabBox.querySelector('#psp-start');
    if (sel) sel.onchange = (e) => { state.startStage = e.target.value; renderTab(); };
  }

  const heatColor = (p) => `hsl(${Math.max(0, Math.min(100, p)) * 1.2} 65% 82%)`;

  // ---------- Tab 2: Stage heat map ----------
  function renderHeat(d) {
    stageGate(d, (raw) => {
      const list = orderStages(raw);
      const byStage = list.map((o) => {
        const m = new Map();
        (stages.rows[o.val] || []).forEach((r) => m.set(keyOf(r), r));
        return m;
      });
      const head = list.map((o) => { const s = shortStage(o.text); return `<th title="${esc(s.full)}">${esc(s.n)}</th>`; }).join('');
      const colSum = list.map(() => ({ s: 0, n: 0 }));
      const body = d.rows.map((r) => {
        const vals = list.map((_, i) => { const x = byStage[i].get(keyOf(r)); return x ? x.pct : null; });
        const present = vals.filter((v) => v !== null);
        const best = present.length >= 3 ? Math.max(...present) : null;
        const worst = present.length >= 3 ? Math.min(...present) : null;
        const tds = vals.map((v, i) => {
          if (v === null) return '<td>—</td>';
          colSum[i].s += v; colSum[i].n += 1;
          const x = byStage[i].get(keyOf(r));
          const mark = v === best ? ' ▲' : v === worst ? ' ▼' : '';
          return `<td style="background:${heatColor(v)}" title="HF ${x.hf} · Time ${x.time}">${v.toFixed(1)}${mark}</td>`;
        }).join('');
        return `<tr class="${isMe(r) ? 'me' : ''}"><td class="nm" data-name="${esc(r.name)}">${r.rank ?? ''} ${esc(r.name)}</td>${tds}<td><b>${r.pct.toFixed(1)}</b></td></tr>`;
      }).join('');
      const foot = `<tr><td class="nm">Average (${scopeName()})</td>` +
        colSum.map((c) => `<td>${c.n ? (c.s / c.n).toFixed(1) : '—'}</td>`).join('') + '<td></td></tr>';
      tabBox.innerHTML = `<div class="psp-note">Numbers are Stage % (relative to the Stage winner in ${scopeName()}). ▲ best ▼ worst. Click a name for the trend.
        ${startPicker(raw)} <button type="button" id="psp-reload">Reload</button></div>
        <div class="psp-wrap"><table class="psp-heat"><thead><tr><th>Shooter</th>${head}<th>Match</th></tr></thead>
        <tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>`;
      wireStart(raw);
      tabBox.querySelector('#psp-reload').onclick = () => { stages.autostarted = true; loadAllStages(true); };
      tabBox.querySelectorAll('td.nm[data-name]').forEach((td) => {
        td.onclick = () => { state.trendName = td.dataset.name; state.tab = 'trend'; LS.set('tab', 'trend'); renderTab(); };
      });
    });
  }

  // ---------- Tab 3: Personal trend ----------
  function lineChart(labels, series) {
    const W = 720, H = 270, L = 36, R = 18, T = 14, B = 40;
    const x = (i) => L + (labels.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (labels.length - 1));
    const all = series.flatMap((s) => s.vals).filter((v) => v !== null);
    const hi = Math.max(100, Math.ceil(Math.max(0, ...all) / 10) * 10); // axis grows if you beat the group's best
    const y = (v) => T + (1 - v / hi) * (H - T - B);
    let g = '';
    [0, 25, 50, 75, 100].concat(hi > 100 ? [hi] : []).forEach((v) => {
      g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e5e7eb"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#6b7280">${v}</text>`;
    });
    labels.forEach((lb, i) => { g += `<text x="${x(i)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="#6b7280">${esc(lb)}</text>`; });
    series.forEach((s) => {
      const pts = s.vals.map((v, i) => (v === null ? null : [x(i), y(v), v]));
      const path = pts.filter(Boolean).map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
      g += `<path d="${path}" fill="none" stroke="${s.color}" stroke-width="2" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
      pts.forEach((p) => {
        if (!p) return;
        g += `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="${s.color}"/>`;
        if (!s.dash) g += `<text x="${p[0]}" y="${p[1] - 8}" text-anchor="middle" font-size="11" fill="${s.color}">${p[2].toFixed(1)}</text>`;
      });
    });
    const lg = series.map((s, i) =>
      `<g transform="translate(${L + i * 190},${H - 8})"><line x1="0" x2="22" y1="-4" y2="-4" stroke="${s.color}" stroke-width="2" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/><text x="28" y="0" font-size="12" fill="#374151">${esc(s.name)}</text></g>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Stage trend line chart">${g}${lg}</svg>`;
  }

  function renderTrend(d) {
    stageGate(d, (raw) => {
      const list = orderStages(raw);
      const meIn = d.rows.find(isMe);
      const canOut = !meIn && !!state.me.trim() && !!filterParams().toString();
      if (!state.trendName || (state.trendName === ME_OUT && !canOut)) {
        state.trendName = meIn ? meIn.name : canOut ? ME_OUT : (d.rows[0] || {}).name || '';
      }
      const out = canOut && state.trendName === ME_OUT;
      const row = out ? null : d.rows.find((r) => r.name === state.trendName) || d.rows[0];
      if (!out && !row) { tabBox.innerHTML = '<div class="psp-note">No data</div>'; return; }
      let mine;
      let status = '';
      if (out) {
        const total = stageList().length;
        if (meRef.q !== state.me.trim().toLowerCase() || (!meRef.running && meRef.done < total && !meRef.error)) loadMeStages();
        mine = list.map((o) => meOutsidePct(o.val));
        const found = Object.values(meRef.rows).some((m) => m && !m.none);
        if (meRef.running || meRef.done < total) status = `Loading your results ${meRef.done}/${total}…`;
        else if (!found) status = `Could not find "${esc(state.me)}".`;
        if (meRef.error) status += ' ' + esc(meRef.error);
      } else {
        mine = list.map((o) => {
          const x = (stages.rows[o.val] || []).find((r) => keyOf(r) === keyOf(row));
          return x ? x.pct : null;
        });
      }
      const avg = list.map((o) => {
        const a = stages.rows[o.val] || [];
        return a.length ? a.reduce((s, r) => s + r.pct, 0) / a.length : null;
      });
      const label = out ? `${state.me.trim()} (outside filter)` : row.name;
      const first = canOut ? `<option value="${ME_OUT}"${out ? ' selected' : ''}>★ Me (not in current filter)</option>` : '';
      const opts = first + d.rows.map((r) => `<option value="${esc(r.name)}"${!out && r.name === row.name ? ' selected' : ''}>${r.rank ?? ''} ${esc(r.name)}</option>`).join('');
      const info = out
        ? `You are not in the current filter. Solid line: your HF scaled to the winner in ${scopeName()}. Dashed line: average of ${scopeName()}. ${status}`
        : `Match ${row.pct.toFixed(2)}% · Solid line: this shooter. Dashed line: average of ${scopeName()}`;
      tabBox.innerHTML = `<div class="psp-note">Shooter <select id="psp-who">${opts}</select>${startPicker(raw)}
        ${info}</div>
        <div class="psp-wrap">${lineChart(list.map((o) => shortStage(o.text).n), [
          { name: label, color: '#2563eb', vals: mine },
          { name: 'Average (' + scopeName() + ')', color: '#6b7280', vals: avg, dash: true },
        ])}</div>`;
      wireStart(raw);
      tabBox.querySelector('#psp-who').onchange = (e) => { state.trendName = e.target.value; renderTab(); };
    });
  }

  // ---------- Tab 4: What if ----------
  // Change one or more of a shooter's Stage results and re-score the match.
  //  HF mode (USPSA / IPSC): Stg Pts = HF / best HF on the Stage x Stage max points; total = sum of Stg Pts, higher wins.
  //    If the new HF beats the Stage winner, everyone's points on that Stage shrink, exactly like the real scoring.
  //  Time mode (Time Plus / IDPA / Steel Challenge, no HF): total = sum of Stage Final (or Stage Time), lower wins.
  // Everything is relative to the current filter, same as the other Stage tabs.
  const wi = { who: null, stage: null, edits: {} }; // edits[who][stageVal] = { pts, time } | { final }

  function wiMode(list) {
    const all = (f) => list.every((o) => (stages.rows[o.val] || []).some(f));
    if (all((r) => r.hf > 0 && r.stgPts > 0)) return 'hf';
    if (all((r) => r.final > 0 || r.time > 0)) return 'time'; // Final, or Stage Time (Time Plus / Steel Challenge)
    return null;
  }

  // Returns everyone's total and rank, plus per-Stage detail for one shooter
  function wiScore(list, mode, who, edits) {
    const tot = {};
    const name = {};
    const div = {};
    const done = {};
    const stage = {};
    list.forEach((o) => {
      // A re-entry can list the same name twice on one Stage: keep them apart (name|mem, name|mem#2, ...)
      const seen = {};
      const keyed = (stages.rows[o.val] || []).map((r) => {
        const k0 = keyOf(r);
        seen[k0] = (seen[k0] || 0) + 1;
        return seen[k0] > 1 ? Object.assign({}, r, { mem: `${r.mem}#${seen[k0]}` }) : r;
      });
      const rows = keyed;
      const e = edits && edits[o.val];
      if (mode === 'hf') {
        const max = Math.max(0, ...rows.map((r) => r.stgPts || 0)); // Stage max = the Stage winner's points
        const hfOf = (r) => (e && keyOf(r) === who ? (e.time > 0 ? e.pts / e.time : 0) : r.hf || 0);
        const best = Math.max(0, ...rows.map(hfOf));
        const order = rows.map(hfOf).sort((a, b) => b - a);
        rows.forEach((r) => {
          const k = keyOf(r);
          const p = best > 0 ? (hfOf(r) / best) * max : 0;
          name[k] = r.name; div[k] = r.div; tot[k] = (tot[k] || 0) + p; done[k] = (done[k] || 0) + 1;
          if (k === who) stage[o.val] = { hf: hfOf(r), pct: best > 0 ? (hfOf(r) / best) * 100 : 0, pts: p, rank: order.indexOf(hfOf(r)) + 1, n: rows.length };
        });
      } else {
        const fOf = (r) => (e && keyOf(r) === who ? e.final : (r.final > 0 ? r.final : r.time) || 0);
        const pos = rows.map(fOf).filter((v) => v > 0).sort((a, b) => a - b);
        rows.forEach((r) => {
          const k = keyOf(r);
          const f = fOf(r);
          name[k] = r.name; div[k] = r.div; done[k] = (done[k] || 0) + (f > 0 ? 1 : 0); tot[k] = (tot[k] || 0) + (f > 0 ? f : 0);
          if (k === who) stage[o.val] = { final: f, pct: f > 0 && pos.length ? (pos[0] / f) * 100 : 0, rank: f > 0 ? pos.indexOf(f) + 1 : null, n: pos.length };
        });
      }
    });
    const most = Math.max(0, ...Object.values(done));
    const arr = Object.keys(tot).map((k) => ({ k, name: name[k], total: tot[k], full: done[k] === most }));
    // Same name in several Divisions (Steel Challenge): add the Division so the rows can be told apart
    const cnt = {};
    arr.forEach((x) => { cnt[x.name] = (cnt[x.name] || 0) + 1; });
    arr.forEach((x) => { if (cnt[x.name] > 1 && div[x.k]) x.name = `${x.name} · ${div[x.k]}`; });
    // Time mode: shooters missing a Stage go to the bottom
    arr.sort(mode === 'hf' ? (a, b) => b.total - a.total : (a, b) => (b.full - a.full) || (a.total - b.total));
    const top = arr.length ? arr[0].total : 0;
    arr.forEach((x, i) => {
      x.rank = i + 1;
      x.pct = mode === 'hf' ? (top > 0 ? (x.total / top) * 100 : 0) : (x.total > 0 && x.full ? (top / x.total) * 100 : 0);
    });
    const byKey = Object.fromEntries(arr.map((x) => [x.k, x]));
    return { arr, byKey, stage };
  }

  function renderWhatIf(d) {
    stageGate(d, (raw) => {
      const list = orderStages(raw);
      const mode = wiMode(raw);
      if (!mode) {
        tabBox.innerHTML = '<div class="psp-note">What if needs Hit Factor (USPSA / IPSC) or a time (Time Plus / IDPA / Steel Challenge) on every Stage. This match does not have them.</div>';
        return;
      }
      const base0 = wiScore(raw, mode, null, null);
      if (!base0.arr.length) { tabBox.innerHTML = '<div class="psp-note">No data</div>'; return; }
      if (!wi.who || !base0.byKey[wi.who]) {
        const me = d.rows.find(isMe);
        wi.who = me && base0.byKey[keyOf(me)] ? keyOf(me) : base0.arr[0].k;
      }
      const base = wiScore(raw, mode, wi.who, null); // baseline with this shooter's per-Stage detail
      if (!wi.stage || !raw.some((o) => o.val === wi.stage)) wi.stage = list[0].val;
      const edits = wi.edits[wi.who] || (wi.edits[wi.who] = {});
      const actual = (stages.rows[wi.stage] || []).find((r) => keyOf(r) === wi.who);
      const e = edits[wi.stage];
      if (actual && mode === 'time' && !(actual.final > 0)) actual.final = actual.time; // Stage Time stands in for Final
      const stageOpts = list.map((o) => `<option value="${esc(o.val)}"${o.val === wi.stage ? ' selected' : ''}>${esc(shortStage(o.text).n)}${edits[o.val] ? ' *' : ''}</option>`).join('');
      const whoOpts = base.arr.map((x) => `<option value="${esc(x.k)}"${x.k === wi.who ? ' selected' : ''}>${x.rank}. ${esc(x.name)}</option>`).join('');
      const nf = (v, n) => (v > 0 ? (+v).toFixed(n) : '—');
      let inputs = '';
      if (!actual) {
        inputs = '<div class="psp-note">This shooter has no result on this Stage.</div>';
      } else if (mode === 'hf') {
        inputs = `<div class="wi-grid">
          <span class="lab">Actual</span><span>${nf(actual.pts, 0)} pts · ${nf(actual.time, 2)} s · HF ${nf(actual.hf, 4)} · ${actual.pct.toFixed(2)}% of the Stage</span>
          <span class="lab">What if</span><span><input type="number" id="wi-pts" min="0" step="1" value="${e ? e.pts : actual.pts}"> pts
            <input type="number" id="wi-time" min="0.01" step="0.01" value="${e ? e.time : actual.time}"> s → HF <b id="wi-hf"></b></span></div>`;
      } else {
        inputs = `<div class="wi-grid">
          <span class="lab">Actual</span><span>${nf(actual.final, 2)} s</span>
          <span class="lab">What if</span><span><input type="number" id="wi-final" min="0.01" step="0.01" value="${e ? e.final : actual.final}"> s (Stage time incl. penalties)</span></div>`;
      }
      tabBox.innerHTML = `<div class="psp-note">Shooter <select id="wi-who">${whoOpts}</select> Stage <select id="wi-stage">${stageOpts}</select>${startPicker(raw)}
        <button type="button" id="wi-clear">Clear edits</button></div>${inputs}<div id="wi-out"></div>`;
      wireStart(raw);
      tabBox.querySelector('#wi-who').onchange = (ev) => { wi.who = ev.target.value; renderTab(); };
      tabBox.querySelector('#wi-stage').onchange = (ev) => { wi.stage = ev.target.value; renderTab(); };
      tabBox.querySelector('#wi-clear').onclick = () => { wi.edits[wi.who] = {}; renderTab(); };
      const read = () => {
        if (!actual) return;
        if (mode === 'hf') {
          const p = parseFloat(tabBox.querySelector('#wi-pts').value);
          const t = parseFloat(tabBox.querySelector('#wi-time').value);
          const hfEl = tabBox.querySelector('#wi-hf');
          if (!(p >= 0) || !(t > 0)) { hfEl.textContent = '—'; return; }
          hfEl.textContent = (p / t).toFixed(4);
          if (p === actual.pts && Math.abs(t - actual.time) < 0.005) delete edits[wi.stage];
          else edits[wi.stage] = { pts: p, time: t };
        } else {
          const f = parseFloat(tabBox.querySelector('#wi-final').value);
          if (!(f > 0)) return;
          if (Math.abs(f - actual.final) < 0.005) delete edits[wi.stage];
          else edits[wi.stage] = { final: f };
        }
        const opt = [...tabBox.querySelector('#wi-stage').options].find((x) => x.value === wi.stage); // (CSS is our style string here)
        if (opt) opt.textContent = shortStage(stages.names[wi.stage] || opt.textContent).n + (edits[wi.stage] ? ' *' : '');
        wiOutput(d, raw, mode, base, edits);
      };
      tabBox.querySelectorAll('.wi-grid input').forEach((inp) => { inp.oninput = read; });
      read();
      wiOutput(d, raw, mode, base, edits);
    });
  }

  function wiOutput(d, raw, mode, base, edits) {
    const out = tabBox.querySelector('#wi-out');
    if (!out) return;
    const now = wiScore(raw, mode, wi.who, edits);
    const b = base.byKey[wi.who];
    const n = now.byKey[wi.who];
    if (!b || !n) { out.innerHTML = ''; return; }
    const diff = b.rank - n.rank;
    const arrow = diff > 0 ? `<span class="wi-up">▲ ${diff}</span>` : diff < 0 ? `<span class="wi-down">▼ ${-diff}</span>` : '<span>±0</span>';
    const totalTxt = mode === 'hf'
      ? `Match pts ${b.total.toFixed(2)} → <b>${n.total.toFixed(2)}</b> (${n.total >= b.total ? '+' : ''}${(n.total - b.total).toFixed(2)})`
      : `Total ${b.total.toFixed(2)} → <b>${n.total.toFixed(2)}</b> (${n.total >= b.total ? '+' : ''}${(n.total - b.total).toFixed(2)} s)`;
    const bs = base.stage[wi.stage];
    const ns = now.stage[wi.stage];
    const stageTxt = bs && ns
      ? `This Stage: ${bs.pct.toFixed(2)}% → ${ns.pct.toFixed(2)}% · Stage rank ${bs.rank || '—'} → ${ns.rank || '—'} of ${ns.n}`
      : '';
    const edited = Object.keys(edits);
    // Neighbours in the new order: a few above and below, and the shooters you would pass
    const passed = new Set(base.arr.filter((x) => x.rank < b.rank && now.byKey[x.k].rank > n.rank).map((x) => x.k));
    const lo = Math.max(0, n.rank - 4);
    const hi = Math.min(now.arr.length, n.rank + 3);
    const rows = now.arr.slice(lo, hi).map((x) => {
      const was = base.byKey[x.k].rank;
      return `<tr class="${x.k === wi.who ? 'me' : passed.has(x.k) ? 'passed' : ''}"><td>${x.rank}</td><td class="l">${esc(x.name)}</td>` +
        `<td>${mode === 'hf' ? x.total.toFixed(2) : x.total.toFixed(2) + ' s'}</td><td>${x.pct.toFixed(2)}%</td><td>${was !== x.rank ? `was ${was}` : ''}</td></tr>`;
    }).join('');
    // Sanity check: our recomputed totals vs the official match points on the page
    let check = '';
    if (mode === 'hf') {
      let worst = 0;
      d.rows.forEach((r) => { const x = base.byKey[keyOf(r)]; if (x && r.pts > 0) worst = Math.max(worst, Math.abs(x.total - r.pts)); });
      if (worst > 0.5) check = `<div class="psp-note">Note: recomputed points differ from the official ones by up to ${worst.toFixed(2)} (e.g. DQ or match-level penalties), so treat the rank as an estimate.</div>`;
    }
    out.innerHTML = `<div class="wi-big">Rank ${b.rank} → <b>${n.rank}</b> of ${now.arr.length} ${arrow} · ${b.pct.toFixed(2)}% → <b>${n.pct.toFixed(2)}%</b></div>
      <div class="psp-note">${totalTxt}${stageTxt ? ' · ' + stageTxt : ''}</div>
      ${edited.length ? `<div class="psp-note">Edited: ${edited.map((v) => esc(shortStage(stages.names[v] || v).n)).join(', ')} (all edits count together)</div>` : '<div class="psp-note">Change points or time above to see where you would finish.</div>'}
      <table class="wi-t"><thead><tr><th>#</th><th class="l">Shooter</th><th>${mode === 'hf' ? 'Match pts' : 'Total'}</th><th>%</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      ${check}
      <div class="psp-note">Ranks are within ${scopeName()}. Pick your Division first to see your Division rank.</div>`;
  }

  // ---------- Scheduling ----------
  let data = null;
  function renderTab() {
    if (!root || !data) return;
    // Hide charts: collapse the tabs and everything below (Stage loading for the heat map is not triggered either)
    ui.querySelector('#psp-tabs').hidden = state.hideCharts;
    tabBox.hidden = state.hideCharts;
    ui.querySelector('#psp-toggle').textContent = state.hideCharts ? 'Show charts' : 'Hide charts';
    if (state.hideCharts) return;
    ui.querySelectorAll('#psp-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === state.tab));
    if (state.tab === 'heat') renderHeat(data);
    else if (state.tab === 'trend') renderTrend(data);
    else if (state.tab === 'whatif') renderWhatIf(data);
    else renderRank(data);
  }

  // When the site switches Division / Class via AJAX it replaces the whole results area:
  // the panel is removed, the table is new, and the URL changes via pushState. So observe the whole body, not the old tbody.
  let lastTable = null;
  let lastSig = '';
  function tick() {
    const d = parseRows(document);
    if (d && !d.rows.length && root && root.isConnected && (state.pMin > 0 || state.pMax < 100)) {
      // Nobody in range: clear the panel but keep the slider so it can be dragged back
      lastSig = '';
      if (tabBox) tabBox.innerHTML = '<div class="psp-note">Nobody in this range. Drag the slider.</div>';
      return;
    }
    if (!d || !d.rows.length) return;
    data = d;
    updatePctCtx(d);
    if (location.search !== stages.search) resetStages();
    const first = d.rows[0];
    const last = d.rows[d.rows.length - 1];
    const sig = [location.search, d.rows.length, first.name, last.name, first.pct, last.pct].join('|');
    if (!root || !root.isConnected || d.t !== lastTable || sig !== lastSig) {
      lastTable = d.t;
      lastSig = sig;
      buildPanel(d);
      applyDecor(d);
      renderChips();
      renderSlider();
      renderTab();
    } else {
      applyDecor(d); // only re-apply styles (they can be lost after a DataTables redraw)
    }
  }
  function refresh() { lastSig = ''; tick(); } // checkbox / input changed: force a full refresh

  let timer = null;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(tick, 250); };

  function start() {
    const t0 = Date.now();
    const poll = () => {
      const d = parseRows(document);
      if (d && d.rows.length) {
        tick();
        new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
        return;
      }
      if (Date.now() - t0 < 30000) setTimeout(poll, 400);
    };
    poll();
  }
  start();
})();
