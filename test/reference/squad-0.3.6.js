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
