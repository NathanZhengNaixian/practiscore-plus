// ---------- Results pages ----------
function resultsModule() {
  const HIT_COLS = [ // tell apart with red-green color blindness too
    ['A', '#16a34a'], ['C', '#6ee7b7'], ['D', '#fbbf24'], ['M', '#b91c1c'],
    ['NS', '#c084fc'], ['NPM', '#6b7280'], ['Proc', '#1d4ed8'],
  ];
  const TABS = [['rank', 'Rank + hits'], ['heat', 'Stage heat map'], ['trend', 'Personal trend'], ['whatif', 'What if']];
  const TOP = 40;
  const ME_OUT = '__me__'; // "Me" while the current filter does not include you

  const state = {
    me: String(store.get('me', '') || ''),
    bars: store.get('bars', true),
    hideEmpty: store.get('hideEmpty', true),
    tab: store.get('tab', 'rank'),
    hideCharts: store.get('hideCharts', false),
    min: 0, max: 100, // % range
    showAll: false,
    trend: null, // shooter id picked in Personal trend
    card: false, // result card open
    start: null, // Stage level picked as the start; null = automatic
    everyDiv: false, // the hidden Divisions are back for now
    wi: { who: null, level: null, edits: {} }, // edits[shooter id][Stage level]
  };
  if (!TABS.some(([k]) => k === state.tab)) state.tab = 'rank';

  const $ = (q) => document.querySelector(q);
  const jq = () => window.jQuery;

  // ---------- Page data ----------
  let model = null;
  let fromTable = null; // the table a fallback model was read from
  let source = {}; // which page data the model was built from
  /* eslint-disable no-undef */
  function readGlobals() { // the page may declare these with var or let, so use the bare names
    try {
      if (typeof matchDef === 'undefined' || typeof results === 'undefined') return null;
      const size = results ? results.length : 0;
      if (model && !fromTable && source.results === results && source.size === size) return hideDivisions() || model; // same data
      // Read again from the same list: what was read before is the official data, the list itself may be without some Divisions
      const old = source.results === results ? source.levels : [];
      if (source.results !== results) gone = new Set();
      source = { results, size, levels: results.map((l, i) => old[i] || (Array.isArray(l) ? l.slice() : l)) };
      official = buildModel(matchDef, typeof scores === 'undefined' ? null : scores, source.levels);
      if (official) try { saveMyResults(official, matchDef); } catch (e) { /* saving is optional */ }
      return hideDivisions(true) || official;
    } catch (e) { return null; }
  }

  // Divisions the user never wants to see (hideDivs) do not count: the site's own table and
  // everything here are then made from the same new numbers. Saved results and the result card stay official.
  // A Division stays while it is selected, and when you shot it yourself in this match.
  let official = null; // the model with the site's own numbers
  let gone = new Set(); // Divisions left out now, by the match's own names
  let stale = false; // the site's table still shows the numbers from before
  const hideDivs = () => { const names = store.get('hideDivs', []); return Array.isArray(names) ? names : []; };
  function matchDivs() { // [{ div, off: the user wants it gone, mine: you shot it }] of this match; empty = nothing can be left out
    if (!official || official.type !== 'uspsa_p') return [];
    const keys = new Set(hideDivs().map(divKey));
    const people = [...official.rows[0].keys()].map((id) => official.shooters.get(id));
    const mine = new Set(myself(people).map((s) => s.div));
    return [...new Set(people.map((s) => s.div))].filter(Boolean).map((div) => ({ div, off: keys.has(divKey(div)), mine: mine.has(div) }));
  }
  // Your own entries. "I am" may hold friends after a comma, or a first name that fits several people: then nobody
  // is surely you, unless one of them has exactly that name. Some clubs number the entries of one person ("Kim3 Vale").
  function myself(people) {
    const first = state.me.split(/[,，]/)[0];
    const plain = (n) => n.toLowerCase().replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
    const test = meMatcher(first);
    const hits = people.filter((s) => test(s.name, s.mem));
    return new Set(hits.map((s) => plain(s.name))).size > 1 ? hits.filter((s) => plain(s.name) === plain(first)) : hits;
  }
  function unwanted() {
    const all = matchDivs();
    const list = all.filter((d) => d.off && !d.mine).map((d) => d.div);
    return list.length === all.length ? [] : list;
  }
  function pickDiv(div) { // a click in the chooser; the choice is kept for every match
    const names = hideDivs();
    const rest = names.filter((n) => divKey(n) !== divKey(div));
    const add = rest.length === names.length;
    store.set('hideDivs', add ? [...names, div] : rest);
    state.everyDiv = false;
    if (add && optionKey('#divisionLevel') === div) change('#divisionLevel', 0); // cannot be the only one shown and left out
    renderChips();
    requestSync();
  }
  function hideDivisions(again) { // the new model, or null when nothing changes
    const selected = optionKey('#divisionLevel');
    const next = new Set(state.everyDiv ? [] : unwanted().filter((d) => d !== selected));
    if ([...next].join('|') === [...gone].join('|') && !(again && next.size)) return null;
    const levels = withoutDivisions(matchDef, source.levels, next) || source.levels;
    const def = { ...matchDef, match_shooters: matchDef.match_shooters.filter((s) => s && !next.has(String(s.sh_dvp || ''))) };
    const fresh = next.size ? buildModel(def, null, levels) : official;
    if (!fresh) return null;
    if (fresh !== official) fresh.official = official;
    levels.forEach((l, i) => { if (Array.isArray(l) && Array.isArray(results[i])) results[i].splice(0, results[i].length, ...l); });
    gone = next;
    stale = true;
    return fresh;
  }
  const pageScores = () => { try { return typeof scores === 'undefined' ? null : scores; } catch (e) { return null; } };
  const pageDef = () => { try { return typeof matchDef === 'undefined' ? null : matchDef; } catch (e) { return null; } };
  /* eslint-enable no-undef */

  const optionKey = (sel) => {
    const s = $(sel);
    const o = s && s.selectedIndex > 0 ? s.options[s.selectedIndex] : null;
    return o ? o.getAttribute('key') || o.text.trim() : '';
  };
  const readScope = () => ({ div: optionKey('#divisionLevel'), cls: optionKey('#classLevel'), cat: optionKey('#categoryLevel') });
  const readLevelNo = () => { const s = $('#resultLevel'); return s ? Number(s.value) || 0 : 0; };

  const linkOf = (tr) => tr.querySelector('a.shooterLink[shooterid]');
  const idOf = (tr) => { const a = linkOf(tr); return a ? a.getAttribute('shooterid') : ''; };

  // Fallback when the page data is missing or has a new shape: use the visible table only.
  // Rank, chips, bars and the slider keep working; the Stage tabs explain why they cannot.
  function modelFromTable(t, level, scope) {
    const heads = [...t.tHead.rows[0].cells].map((c) => c.textContent.trim());
    const col = (h) => heads.indexOf(h);
    const shooters = new Map();
    const rows = new Map();
    const hasPct = col('%') !== -1;
    const lower = !hasPct;
    const resCol = hasPct ? Math.max(col('Pts'), col('Stg Pts')) : col('Final') !== -1 ? col('Final') : col('Time');
    api.rows().nodes().toArray().forEach((tr, i) => { // all rows, also those the slider hides
      if (tr.cells.length !== heads.length) return;
      const get = (h) => (col(h) === -1 ? '' : tr.cells[col(h)].textContent.trim());
      const m = tr.cells[0].textContent.trim().match(/^(\d+|DQ)-([\s\S]*)$/);
      const id = idOf(tr) || `row${i}`;
      tr.dataset.pspId = id;
      const res = resCol === -1 ? 0 : toNum(tr.cells[resCol].textContent);
      const pct = hasPct ? toNum(get('%')) : NaN;
      const rank = m && m[1] !== 'DQ' ? Number(m[1]) : null;
      shooters.set(id, {
        id, name: (m ? m[2] : tr.cells[0].textContent).trim(), mem: get('Mem #') || get('USPSA#'), div: get('Div') || scope.div, cls: get('Class'),
        cats: get('Cats').split(',').map((x) => x.trim()), pf: get('PF').toUpperCase(), squad: '', dq: !!m && m[1] === 'DQ',
      });
      rows.set(id, {
        id, pctDiv: pct, pctAll: pct, resDiv: res, resAll: res, rankDiv: rank, rankAll: rank, hf: toNum(get('HF')), time: toNum(get('Time')), pts: 0,
        hits: Object.fromEntries(HIT_COLS.map(([k]) => [k, toNum(get(k) || (k === 'Proc' ? get('P') : ''))])), extra: '', shot: true,
      });
    });
    fillPercents(rows, new Map([...shooters].map(([k, s]) => [k, { ...s, div: '' }])), lower);
    const all = [];
    all[level] = rows;
    return { type: '', sub: '', lower, stages: [], shooters, rows: all, additive: false, cache: new Map() };
  }

  // ---------- "I am" ----------
  let isMe = meMatcher(state.me);
  const meTest = (s) => isMe(s.name, s.mem);

  // ---------- Current view ----------
  let view = null; // { table, level, scope, ids, all, rows }
  let api = null; // DataTables API of the current table

  function readView() {
    const table = $('#mainResultsTable');
    const $j = jq();
    if (!table || !table.tHead || !table.tBodies[0] || !$j || !$j.fn.dataTable || !$j.fn.dataTable.isDataTable(table)) return null;
    api = $j(table).DataTable();
    const level = readLevelNo();
    const scope = readScope();
    const real = readGlobals();
    if (real) { model = real; fromTable = null; } else if (fromTable !== table) { model = modelFromTable(table, level, scope); fromTable = table; }
    if (!model.rows[level]) return null;
    const nodes = api.rows({ search: 'applied' }).nodes().toArray();
    const shown = nodes.map((tr) => ({ tr, id: tr.dataset.pspId || idOf(tr) })).filter((x) => model.rows[level].has(x.id));
    return { table, level, scope, shown, ids: shown.map((x) => x.id) };
  }

  const rowAt = (id) => model.rows[view.level].get(id);
  const nameOf = (id) => model.shooters.get(id).name;
  const pctNow = (id) => pctOf(rowAt(id), view.scope.div);
  const narrowed = () => state.min > 0 || state.max < 100 || !!(api && api.search());
  const classLabel = (c) => `Class ${c}`;
  const groupName = () => (narrowed() ? 'shooters shown'
    : [view.scope.div, view.scope.cls && classLabel(view.scope.cls), view.scope.cat].filter(Boolean).join(' · ') || 'all shooters');
  function scopeHtml() { // what 100% means, and who is listed
    const { div, cls, cat } = view.scope;
    const only = [cls && classLabel(cls), cat].filter(Boolean).join(' · ');
    const stage = (view.level > 0 && state.tab !== 'whatif') || state.tab === 'heat' || state.tab === 'trend' ? ' Stage' : '';
    const without = !div && gone.size ? ` <small>· without ${esc([...gone].join(', '))}</small>` : '';
    return `100% = ${esc(div || 'overall')}${stage} winner${without}${only ? ` <small>· showing ${esc(only)} only</small>` : ''}`;
  }

  // ---------- % range + exact filters, through the table's own search ----------
  // The site filters Class by substring ("M" also shows "GM"); this keeps exact matches only.
  const rowIds = new WeakMap(); // table -> [shooter id by row index]
  let hooked = false;
  function hookSearch() {
    const $j = jq();
    if (hooked || !$j || !$j.fn.dataTable) return;
    hooked = true;
    $j.fn.dataTable.ext.search.push((settings, data, index) => {
      if (!model || !settings.nTable || settings.nTable.id !== 'mainResultsTable') return true;
      let ids = rowIds.get(settings.nTable);
      if (!ids) rowIds.set(settings.nTable, ids = []);
      if (ids[index] === undefined) { const tr = settings.aoData[index].nTr; ids[index] = tr ? tr.dataset.pspId || idOf(tr) : ''; }
      const s = model.shooters.get(ids[index]);
      if (!s) return !(official && official.shooters.has(ids[index])); // left out with its Division; unknown rows are never hidden
      const cls = optionKey('#classLevel');
      const cat = optionKey('#categoryLevel');
      if ((cls && s.cls !== cls) || (cat && !s.cats.includes(cat))) return false;
      if (state.min <= 0 && state.max >= 100) return true;
      const row = model.rows[readLevelNo()] && model.rows[readLevelNo()].get(s.id);
      if (!row) return true;
      const p = pctOf(row, optionKey('#divisionLevel'));
      return p >= state.min - 0.005 && p <= state.max + 0.005;
    });
  }
  const redraw = () => { if (api) try { api.draw(); } catch (e) { /* table was replaced */ } };

  // Site bug: after switching Division with a Class picked, its table holds that Class only,
  // so another Class (or none) shows nobody else. Ask the site to build the table again.
  const absent = new Set(); // shooters the site leaves out for good
  let repairing = false;
  function repairTable() {
    if (fromTable) return false;
    const have = new Set(api.rows().nodes().toArray().map(idOf));
    const missing = [...model.rows[view.level].keys()].filter((id) => !have.has(id) && !absent.has(id) && inScope(model.shooters.get(id), view.scope));
    if (!missing.length || repairing) {
      missing.forEach((id) => absent.add(id)); // a new table did not help
      repairing = false;
      return false;
    }
    repairing = true;
    newTable();
    return true;
  }
  function newTable() {
    const typed = api ? api.search() : '';
    if (typeof window.updateTable === 'function') window.updateTable(); else change('#divisionLevel');
    const $j = jq();
    if (!typed || !$j.fn.dataTable.isDataTable('#mainResultsTable')) return;
    const now = $j('#mainResultsTable').DataTable();
    if (!now.search()) now.search(typed).draw(); // the new table starts with an empty search box
  }
  const change = (sel, index) => {
    const s = $(sel);
    if (!s) return;
    if (index !== undefined) s.selectedIndex = index;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  };

  // ---------- Table decoration ----------
  const PAGE_CSS = `
tr.psp-me>td{background-color:#fef9c3!important}
`;
  function pageStyle(id, css) {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      document.head.appendChild(el);
    }
    if (el.textContent === css) return false;
    el.textContent = css;
    return true;
  }

  function decorate() {
    const heads = [...view.table.tHead.rows[0].cells].map((c) => c.textContent.trim());
    const metric = ['%', 'Final', 'Time'].map((h) => heads.indexOf(h)).find((i) => i !== -1);
    const psbl = heads.indexOf('% psbl');
    // One custom property per row plus one rule per column: showing or hiding the bars touches no cell
    const bar = (i, prop, alpha) => (i === undefined || i < 0 ? '' :
      `.psp-bars #mainResultsTable>tbody>tr>td:nth-child(${i + 1}){background-image:linear-gradient(90deg,rgba(37,99,235,${alpha}) var(${prop},0%),transparent var(${prop},0%))}\n`);
    pageStyle('psplus-css', PAGE_CSS + bar(metric, '--psp', '.30') + bar(psbl, '--psq', '.14'));
    ($('#mainResultsDiv') || view.table.parentNode).classList.toggle('psp-bars', !!state.bars);

    view.shown.forEach(({ tr, id }) => {
      const mark = view.scope.div + '|' + view.level;
      if (tr.pspMark !== mark) { // the site reuses no rows between tables, so this runs once per row
        tr.pspMark = mark;
        tr.style.setProperty('--psp', `${Math.min(100, pctNow(id)).toFixed(2)}%`);
        if (psbl !== -1) tr.style.setProperty('--psq', `${Math.min(100, toNum(tr.cells[psbl].textContent)).toFixed(2)}%`);
      }
      const me = meTest(model.shooters.get(id));
      if (tr.classList.contains('psp-me') !== me) tr.classList.toggle('psp-me', me);
    });
    const wrap = view.table.closest('.dataTables_wrapper'); // the fixed first column is a copy of the rows
    if (wrap) {
      wrap.querySelectorAll('.DTFC_Cloned tbody tr').forEach((tr) => {
        const s = model.shooters.get(tr.dataset.pspId || idOf(tr));
        tr.classList.toggle('psp-me', !!s && meTest(s));
      });
    }

    let css = '';
    if (state.hideEmpty && view.shown.length) {
      const data = api.rows({ search: 'applied' }).data().toArray();
      heads.forEach((h, i) => {
        if (i === 0 || data.some((r) => String(r[i] == null ? '' : r[i]).trim() !== '')) return;
        css += ['#mainResultsTable', '#mainResultsDiv .dataTables_scrollHead table:not(.DTFC_Cloned)']
          .map((t) => `${t} tr>:nth-child(${i + 1})`).join(',') + '{display:none!important}\n';
      });
    }
    if (pageStyle('psplus-hide', css)) setTimeout(() => window.dispatchEvent(new Event('resize')), 60); // let DataTables re-measure
  }

  // ---------- Panel ----------
  let host = null;
  let ui = null;
  const el = (id) => ui.getElementById(id);

  function buildPanel() {
    if (!host) {
      host = document.createElement('div');
      host.id = 'psplus';
      host.className = 'notranslate';
      ui = host.attachShadow({ mode: 'open' });
      ui.innerHTML = `<style>${UI_BASE_CSS}${RESULTS_CSS}</style><section class="panel" aria-label="PractiScore Plus">
        <div class="bar">
          <span class="brand">PS+</span><span class="type" id="type"></span>
          <label class="iam">I am <input type="text" id="me" placeholder="Name or Mem #" autocomplete="off" spellcheck="false"></label>
          <label><input type="checkbox" id="bars"> Data bars</label>
          <label><input type="checkbox" id="hide"> Hide empty cols</label>
          <span class="range" id="range" role="group" aria-label="Show only this % range" title="Drag the handles to filter by %. Example: drag the right end to 85 to hide anyone above 85%.">% <span class="trk"><i class="fill"></i><b class="th lo" data-h="min" tabindex="0" role="slider" aria-label="Lowest % shown" aria-valuemin="0"></b><b class="th hi" data-h="max" tabindex="0" role="slider" aria-label="Highest % shown" aria-valuemax="100"></b></span><span class="val"></span></span>
          <span class="end"><button type="button" class="btn" id="reset" title="Reset the % range, Division, Class, Start Stage, trend pick and What if edits">Reset</button>
          <button type="button" class="btn" id="toggle" aria-controls="charts"></button></span>
          <i class="br"></i>
          <span class="chips" id="picks"><span class="chips" id="divs"><button type="button" class="chip dd" id="only" data-drawer="div" aria-controls="div" aria-expanded="false" title="Show only one Division"></button><button type="button" class="chip dd" id="leave" data-drawer="out" aria-controls="out" aria-expanded="false" title="Choose Divisions you do not want to see" hidden>Leave out</button></span><span class="chips" id="cls" role="group" aria-label="Class"></span></span>
          <span class="chips" id="gone" hidden><button type="button" class="chip" data-act="gone" title="These Divisions are hidden and do not count, so places and % of the whole field are not the official ones. Click to switch."></button></span>
          <span class="chips drawer" id="div" role="group" aria-label="Show only one Division" hidden></span>
          <span class="chips drawer" id="out" role="group" aria-label="Leave out Divisions" hidden></span>
        </div>
        <div id="charts">
          <div class="tabs"><div role="tablist" aria-label="Charts">${TABS.map(([k, t]) => `<button type="button" class="btn" role="tab" id="tab-${k}" data-tab="${k}" aria-controls="body">${t}</button>`).join('')}</div><span class="scope" id="scope"></span></div>
          <div id="body" role="tabpanel"></div>
        </div></section>`;
      el('me').value = state.me;
      el('bars').checked = !!state.bars;
      el('hide').checked = !!state.hideEmpty;
      wirePanel();
      wireSlider();
    }
    const div = $('#mainResultsDiv');
    const anchor = div || view.table.closest('.dataTables_wrapper') || view.table;
    if (host.nextSibling !== anchor) anchor.parentNode.insertBefore(host, anchor);
    // The site hides this block while it shows a single shooter
    host.style.display = div && div.style.display === 'none' ? 'none' : '';
  }

  function wirePanel() {
    el('me').addEventListener('input', debounce(() => {
      state.me = el('me').value;
      store.set('me', state.me);
      isMe = meMatcher(state.me);
      decorate();
      renderChips();
      renderTab();
      requestSync(); // your own Division is never left out
    }, 120));
    el('bars').addEventListener('change', (e) => { state.bars = e.target.checked; store.set('bars', state.bars); decorate(); });
    el('hide').addEventListener('change', (e) => { state.hideEmpty = e.target.checked; store.set('hideEmpty', state.hideEmpty); decorate(); });
    el('reset').addEventListener('click', resetAll);
    el('toggle').addEventListener('click', () => { state.hideCharts = !state.hideCharts; store.set('hideCharts', state.hideCharts); renderTab(); });
    ui.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab],[data-opt],[data-act],[data-id],[data-out],[data-drawer]');
      if (!b) return;
      if (b.dataset.tab) openTab(b.dataset.tab);
      else if (b.dataset.opt) {
        const s = $(b.dataset.sel);
        const i = Number(b.dataset.opt);
        change(b.dataset.sel, i !== 0 && s.selectedIndex === i ? 0 : i); // the active chip clears itself
        if (b.dataset.sel === '#divisionLevel') closeDrawer();
      } else if (b.dataset.act === 'more') { state.showAll = !state.showAll; renderTab(); }
      else if (b.dataset.out) pickDiv(b.dataset.out);
      else if (b.dataset.drawer) { drawer = drawer === b.dataset.drawer ? '' : b.dataset.drawer; renderChips(); requestSync(); }
      else if (b.dataset.act === 'gone') { state.everyDiv = !state.everyDiv; requestSync(); }
      else if (b.dataset.act === 'card') { state.card = !state.card; renderTab(); }
      else if (b.dataset.act === 'card-save') saveCard();
      else if (b.dataset.act === 'card-copy') copyCard();
      else if (b.dataset.act === 'clear') { delete state.wi.edits[state.wi.who]; renderTab(); }
      else if (b.dataset.id) { state.trend = b.dataset.id; openTab('trend'); if (el('who')) el('who').focus(); }
    });
    ui.querySelector('.bar').addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer) closeDrawer(); });
    ui.querySelector('.tabs').addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      const i = TABS.findIndex(([k]) => k === state.tab);
      openTab(TABS[(i + step + TABS.length) % TABS.length][0]);
      el(`tab-${state.tab}`).focus();
      e.preventDefault();
    });
    el('body').addEventListener('change', (e) => {
      const { id, value } = e.target;
      if (id === 'start') state.start = Number(value);
      else if (id === 'who') state.trend = value;
      else if (id === 'wi-who') state.wi.who = value;
      else if (id === 'wi-stage') state.wi.level = Number(value);
      else return;
      renderTab();
    });
    el('body').addEventListener('input', (e) => { if (/^wi-(pts|time|final)$/.test(e.target.id)) readEdit(); });
  }
  function openTab(tab) {
    state.tab = tab;
    store.set('tab', tab);
    renderTab();
  }

  // Resets the view only: "I am", the checkboxes and Hide charts stay
  function resetAll() {
    Object.assign(state, { min: 0, max: 100, start: null, trend: null, card: false, showAll: false, everyDiv: false });
    drawer = '';
    state.wi = { who: null, level: null, edits: {} };
    showRange();
    if (api && api.search()) api.search('');
    const picked = ['#classLevel', '#categoryLevel', '#divisionLevel'].filter((q) => $(q) && $(q).selectedIndex > 0);
    if (picked.length) picked.forEach((q) => change(q, 0)); else redraw();
    lastKey = '';
    requestSync();
  }

  // ---------- % range slider ----------
  let showRange = () => {};
  function wireSlider() {
    const box = el('range');
    const trk = box.querySelector('.trk');
    const [lo, hi] = box.querySelectorAll('.th');
    showRange = () => {
      const all = state.min <= 0 && state.max >= 100;
      lo.style.left = state.min + '%';
      hi.style.left = state.max + '%';
      box.querySelector('.fill').style.cssText = `left:${state.min}%;width:${state.max - state.min}%`;
      box.querySelector('.val').textContent = all ? 'All' : `${state.min}% – ${state.max}%`;
      box.classList.toggle('on', !all);
      box.classList.toggle('top', state.min > 50); // both handles at the right end: the left one stays reachable
      [[lo, state.min, 0, state.max], [hi, state.max, state.min, 100]].forEach(([th, v, a, b]) => {
        th.setAttribute('aria-valuenow', v);
        th.setAttribute('aria-valuemin', a);
        th.setAttribute('aria-valuemax', b);
        th.setAttribute('aria-valuetext', `${v}%`);
      });
    };
    const move = (h, v) => {
      const x = Math.max(0, Math.min(100, Math.round(v)));
      state[h] = h === 'min' ? Math.min(x, state.max) : Math.max(x, state.min);
      showRange();
    };
    const at = (e) => { const r = trk.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * 100; };
    let drag = null;
    trk.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      trk.setPointerCapture(e.pointerId);
      e.preventDefault();
      const v = at(e);
      if (state.min === state.max && Math.abs(v - state.min) < 8) { drag = 'either'; return; } // handles on one spot: the direction decides
      drag = Math.abs(v - state.min) < Math.abs(v - state.max) || (state.min === state.max && v < state.min) ? 'min' : 'max';
      move(drag, v);
      (drag === 'min' ? lo : hi).focus();
    });
    trk.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const v = Math.round(at(e));
      if (drag === 'either') {
        if (v === state.min || (v <= 0 && state.min === 0) || (v >= 100 && state.max === 100)) return;
        drag = v < state.min ? 'min' : 'max';
        (drag === 'min' ? lo : hi).focus();
      }
      move(drag, v);
    });
    const end = () => { if (drag) { drag = null; redraw(); } };
    trk.addEventListener('pointerup', end);
    trk.addEventListener('pointercancel', end);
    const redrawSoon = debounce(redraw, 80);
    trk.addEventListener('keydown', (e) => {
      const h = e.target.dataset.h;
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, Home: -100, End: 100 }[e.key];
      if (!h || !step) return;
      move(h, state[h] + step * (e.shiftKey ? 10 : 1));
      e.preventDefault();
      redrawSoon();
    });
    showRange();
  }

  // ---------- Match type + chips ----------
  let typeLabel = null;
  function matchType() { // small label next to the title, e.g. "USPSA 2026-10-04"
    if (typeLabel) return typeLabel;
    const texts = [...document.querySelectorAll('.panel-heading small')].map((e) => e.textContent);
    const t = texts.find((x) => /\d{4}-\d{2}-\d{2}/.test(x)) || '';
    typeLabel = t.replace(/\d{4}-\d{2}-\d{2}/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
    return typeLabel;
  }

  // The match's own Class order, weakest first; some clubs store it the other way round. The site sorts its copy by name, so read the page source, once.
  let matchClasses;
  function classOrder() {
    if (matchClasses !== undefined) return matchClasses;
    matchClasses = null;
    for (const sc of document.scripts) {
      const m = sc.textContent.length > 500 && sc.textContent.match(/match_cls\\?":\s*(\[[^\]]*\])/);
      if (m) {
        try {
          matchClasses = JSON.parse(m[1].replace(/\\"/g, '"')).map(normClass);
          const levels = matchClasses.map(classLevel).filter(Boolean); // U and X say nothing about the direction
          const sorted = (up) => levels.every((l, i) => !i || (up ? l >= levels[i - 1] : l <= levels[i - 1]));
          if (!sorted(true)) { if (sorted(false)) matchClasses.reverse(); else matchClasses = null; } // no order at all: use the built-in one
        } catch (e) { /* use the built-in order */ }
        break;
      }
    }
    return matchClasses;
  }
  function classSort(name) { // strongest first, then U, X last
    const k = normClass(name);
    if (k === 'X') return 3000;
    if (k === 'U' || k === 'UN') return 2000;
    const own = classOrder();
    const i = own ? own.lastIndexOf(k) : -1;
    return i !== -1 ? own.length - i : 500 + classRank(k);
  }

  // Chooser for the Divisions to leave out. The Android app has this choice on its own page and says so with psPlusDivs.
  // It shares one place with the Division filter: only one of the two drawers is open.
  let drawer = ''; // 'div', 'out' or '' = closed
  function closeDrawer() {
    const from = drawer;
    drawer = '';
    renderChips();
    const b = ui.querySelector(`[data-drawer="${from}"]`);
    if (b) b.focus();
  }
  function renderChooser() {
    const s = $('#divisionLevel');
    const site = s ? [...s.options].map((o) => o.getAttribute('key') || o.text.trim()) : [];
    const all = window.psPlusDivs ? [] : matchDivs().sort((a, b) => site.indexOf(a.div) - site.indexOf(b.div)); // site order
    el('leave').hidden = all.length < 2;
    el('leave').setAttribute('aria-expanded', drawer === 'out');
    const box = el('out');
    box.hidden = drawer !== 'out' || all.length < 2;
    if (box.hidden) { box.innerHTML = ''; return; }
    const left = all.filter((d) => !d.off || d.mine);
    const focus = ui.activeElement && ui.activeElement.dataset.out;
    const only = optionKey('#divisionLevel');
    const info = all.every((d) => d.off) && !unwanted().length ? 'All Divisions of this match are on your list, so nothing is left out here. Switch off the ones you want to see.'
      : only ? `Now only ${esc(only)} is shown, so this starts with All Div` : 'Hidden and not counted, in every match scored by hit factor';
    box.innerHTML = '<span>Leave out</span>' + all.map((d) => {
      const why = d.mine ? 'You shot this Division, so it stays' : left.length === 1 && left[0] === d ? 'One Division has to stay' : '';
      const on = d.off && !d.mine;
      return `<button type="button" class="chip${on ? ' on' : ''}" data-out="${esc(d.div)}" aria-pressed="${on}"${why ? ` disabled title="${why}"` : ''}>${esc(d.div)}</button>`;
    }).join('') + `<small class="note">${info}</small>`;
    if (focus) { const b = [...box.querySelectorAll('.chip')].find((c) => c.dataset.out === focus); if (b) b.focus(); }
  }

  function renderChips() {
    renderChooser();
    const badge = el('type');
    if (badge.textContent !== matchType()) badge.textContent = matchType();
    const off = unwanted();
    el('gone').hidden = !off.length || !!optionKey('#divisionLevel'); // nothing to switch inside one Division
    const b = el('gone').firstElementChild;
    b.textContent = `Without ${off.join(', ')}`;
    b.classList.toggle('on', !state.everyDiv);
    b.setAttribute('aria-pressed', !state.everyDiv);
    [['div', '#divisionLevel', 'Division', 'All Div'], ['cls', '#classLevel', 'Class', 'All Class']].forEach(([id, sel, label, all]) => {
      const box = el(id);
      const s = $(sel);
      const names = s ? [...s.options].map((o) => o.text.trim()) : [];
      const left = names.map((_, i) => i).filter((i) => id !== 'div' || !i || !gone.has(s.options[i].getAttribute('key') || names[i]));
      box.hidden = left.length < 2 || (id === 'div' && drawer !== 'div');
      if (id === 'div') {
        const at = s ? s.selectedIndex : 0;
        el('only').hidden = left.length < 2;
        el('only').textContent = `Division: ${at > 0 ? names[at] : 'All'}`;
        el('only').classList.toggle('on', at > 0);
        el('only').setAttribute('aria-expanded', drawer === 'div');
      }
      const sig = left.map((i) => names[i]).join('\n');
      if (box.pspSig !== sig) {
        box.pspSig = sig;
        const order = left;
        if (id === 'cls') order.sort((a, b) => (a === 0 ? -1 : b === 0 ? 1 : classSort(names[a]) - classSort(names[b])));
        box.innerHTML = `<span>${id === 'div' ? 'Show only' : label}</span>` + order.map((i) => {
          const tip = id === 'cls' && i ? CLASS_TIPS[normClass(names[i])] : '';
          return `<button type="button" class="chip" data-sel="${sel}" data-opt="${i}"${tip ? ` title="${tip}"` : ''}>${i ? esc(names[i]) : all}</button>`;
        }).join('');
      }
      box.querySelectorAll('.chip').forEach((c) => {
        const on = Number(c.dataset.opt) === s.selectedIndex;
        c.classList.toggle('on', on);
        c.setAttribute('aria-pressed', on);
      });
    });
  }

  // ---------- Tabs ----------
  const RENDER = { rank: renderRank, heat: renderHeat, trend: renderTrend, whatif: renderWhatIf };
  function renderTab() {
    if (!view) return;
    el('charts').hidden = !!state.hideCharts;
    el('toggle').textContent = state.hideCharts ? 'Show charts' : 'Hide charts';
    el('toggle').setAttribute('aria-expanded', !state.hideCharts);
    if (state.hideCharts) return;
    TABS.forEach(([k]) => {
      const b = el(`tab-${k}`);
      const on = k === state.tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on);
      b.tabIndex = on ? 0 : -1;
    });
    const body = el('body');
    body.setAttribute('aria-labelledby', `tab-${state.tab}`);
    const focus = ui.activeElement && body.contains(ui.activeElement) ? ui.activeElement.id : '';
    el('scope').innerHTML = scopeHtml();
    const old = body.querySelector('.hscroll');
    const at = old && old.dataset.for === state.tab ? [old.scrollLeft, old.scrollTop] : null;
    if (!view.ids.length) {
      body.innerHTML = `<p class="note">${state.min > 0 || state.max < 100 ? 'Nobody in this % range. Drag the slider to widen it.' : 'Nobody matches this filter.'}</p>`;
      return;
    }
    body.innerHTML = RENDER[state.tab]();
    const now = body.querySelector('.hscroll');
    if (now) { now.dataset.for = state.tab; if (at) now.scrollTo(at[0], at[1]); }
    if (focus && el(focus)) el(focus).focus();
    if (state.tab === 'whatif') renderWhatIfOutput();
    if (el('card')) drawCard(el('card'), card);
  }
  const note = (html) => `<p class="note">${html}</p>`;
  const fix = (v, n) => (v > 0 ? v.toFixed(n) : '—');

  // ---------- Tab 1: Rank + hits ----------
  function renderRank() {
    const div = view.scope.div;
    const cols = HIT_COLS.filter(([k]) => view.ids.some((id) => rowAt(id).hits[k] > 0));
    const line = (id) => {
      const r = rowAt(id);
      const s = model.shooters.get(id);
      const total = cols.reduce((n, [k]) => n + r.hits[k], 0);
      const hits = cols.filter(([k]) => r.hits[k] > 0);
      const p = pctNow(id);
      const text = hits.map(([k]) => k + r.hits[k]).join(' ') || r.extra;
      const label = s.dq ? 'DQ' : model.lower && resOf(r, div) > 0 ? `${resOf(r, div).toFixed(2)} s · ${p.toFixed(1)}%` : `${p.toFixed(2)}%`;
      const group = [s.div, s.cls].filter(Boolean).join(' · ');
      return `<div class="row${meTest(s) ? ' me' : ''}${cols.length ? '' : ' nohits'}" role="listitem">
        <span class="r">${s.dq ? 'DQ' : rankOf(r, div) || ''}</span>
        <span class="n" title="${esc(s.name)}"><span class="nn">${esc(s.name)}</span><small>${esc(group)}</small></span>
        <span class="pb"><u style="width:${Math.min(100, p).toFixed(2)}%"></u><b>${label}</b></span>
        <span class="h">${total ? `<span class="hb">${hits.map(([k, c]) => `<i style="flex:${r.hits[k]};background:${c}"></i>`).join('')}</span>` : ''}<span class="hs"><span class="slim">${esc(group)}${group && text ? ' · ' : ''}</span>${esc(text)}</span></span>
      </div>`;
    };
    const list = state.showAll ? view.ids : view.ids.slice(0, TOP);
    const mine = view.ids.slice(list.length).filter((id) => meTest(model.shooters.get(id))).slice(0, 3); // keep "me" in sight below the cut
    const legend = cols.length ? `<div class="legend">${cols.map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join('')}</div>` : '';
    const more = view.ids.length > TOP
      ? `<button type="button" class="btn" id="more" data-act="more">${state.showAll ? `Top ${TOP} only` : `Show all ${view.ids.length}`}</button>` : '';
    return `${legend}<div role="list">${list.map(line).join('')}${mine.length ? `<div class="gap">⋯</div>${mine.map(line).join('')}` : ''}</div>${more}`;
  }

  // ---------- Stage order ----------
  const stageLabel = (st) => `S${st.n}`;
  const stageTitle = (st) => `Stage ${st.n}: ${st.name}${st.code ? ` (${st.code})` : ''}`;
  function savedStart() { // your squad's start Stage, remembered from this match's squadding page
    const n = (store.get('squadStart', {}) || {})[matchNameKey(document.title)];
    const st = n && model.stages.find((x) => Number(x.n) === Number(n));
    return st ? st.level : null;
  }
  function meId() {
    const inView = view.ids.find((id) => meTest(model.shooters.get(id)));
    if (inView) return inView;
    let best = null;
    model.shooters.forEach((s) => {
      if (!meTest(s) || !model.rows[0] || !model.rows[0].has(s.id)) return;
      if (!best || (model.rows[0].get(s.id).rankAll || Infinity) < (model.rows[0].get(best).rankAll || Infinity)) best = s.id;
    });
    return best;
  }
  // Picked by hand > the squad's real order (score time stamps) > squadding page > Stage number
  function stagesFor(id) {
    const s = id && model.shooters.get(id);
    const order = s ? squadOrder(official || model, pageScores(), s.squad) : null;
    let start = state.start;
    let from = '';
    if (start === null && order) from = s && meTest(s) ? 'your squad’s real order' : `squad ${s.squad}’s real order`;
    if (start === null && !order && s && meTest(s)) { start = savedStart(); if (start !== null) from = 'from squadding'; }
    const list = shotOrder(model, order, start).filter((st) => !st.chrono);
    const opts = model.stages.filter((st) => !st.chrono)
      .map((st) => `<option value="${st.level}"${list[0] === st ? ' selected' : ''}>${esc(stageLabel(st))}</option>`).join('');
    return {
      list,
      picker: `<label title="Columns follow the shooting order from this Stage">Start Stage <select id="start">${opts}</select></label>${from ? ` <span class="from">(${esc(from)})</span>` : ''}`,
    };
  }
  const NO_STAGES = 'Stage data is not available on this page.';

  // ---------- Tab 2: Stage heat map ----------
  function heatColor(p) { // white at 30% and below, blue at 100%: only the lightness carries the value
    const t = Math.max(0, Math.min(1, (p - 30) / 70));
    return `rgb(${[96, 165, 250].map((c) => Math.round(255 + (c - 255) * t)).join(' ')})`;
  }
  function renderHeat() {
    if (!model.stages.length) return note(NO_STAGES);
    const div = view.scope.div;
    const { list, picker } = stagesFor(meId());
    const cells = view.ids.map((id) => {
      const s = model.shooters.get(id);
      const vals = list.map((st) => stagePct(model, id, st.level, div));
      const seen = vals.filter((v) => v !== null);
      const max = seen.length >= 3 ? Math.max(...seen) : null;
      const min = seen.length >= 3 ? Math.min(...seen) : null;
      const match = model.rows[0].get(id);
      const tds = vals.map((v, i) => {
        if (v === null) return '<td class="no">—</td>';
        const r = model.rows[list[i].level].get(id);
        const mark = v === max ? '▲' : v === min ? '▼' : '';
        const tip = r.hf > 0 ? `HF ${r.hf.toFixed(4)} · ${r.time.toFixed(2)} s` : `${(model.lower ? r.resAll : r.time).toFixed(2)} s`;
        return `<td style="background:${heatColor(v)}" title="${tip}">${v.toFixed(1)}<i class="mk">${mark}</i></td>`;
      }).join('');
      return `<tr${meTest(s) ? ' class="me"' : ''}><th scope="row" class="nm"><button type="button" class="nmb" data-id="${esc(id)}">${match && rankOf(match, div) ? `${rankOf(match, div)} ` : ''}${esc(s.name)}</button></th>${tds}<td><b>${s.dq ? 'DQ' : match ? pctOf(match, div).toFixed(1) : '—'}</b></td></tr>`;
    }).join('');
    const avg = averages(model, view.ids, div);
    const at = new Map(model.stages.map((st, i) => [st, avg[i]]));
    const foot = list.map((st) => `<td>${at.get(st) === null ? '—' : at.get(st).toFixed(1)}</td>`).join('');
    return `<div class="ctl">${picker}<span>Darker = better. ▲ best, ▼ worst Stage. <span class="hint">Click a name for the trend.</span></span></div>
      <div class="hscroll" tabindex="0" role="region" aria-label="Stage heat map"><table class="heat"><thead><tr><th scope="col" class="nm">Shooter</th>${list.map((st) => `<th scope="col" title="${esc(stageTitle(st))}">${esc(stageLabel(st))}</th>`).join('')}<th scope="col">Match</th></tr></thead>
      <tbody>${cells}</tbody><tfoot><tr><th scope="row" class="nm">Average</th>${foot}<td></td></tr></tfoot></table></div>`;
  }

  // ---------- Tab 3: Personal trend ----------
  // W = real pixel width of the container (300-760). mine / avg: (number|null)[]
  function lineChart(W, stages, name, mine, avg, places) {
    const told = places.some((p) => p !== null); // second line under the axis: place after each Stage
    const B = told ? 42 : 26;
    const H = 224 + B, L = 32, R = 6, T = 24, IN = 16; // T leaves room for a label above 100, IN keeps the first label off the axis
    const labels = stages.map(stageLabel);
    const n = labels.length;
    const step = n > 1 ? (W - L - R - 2 * IN) / (n - 1) : 0;
    const x = (i) => (n > 1 ? L + IN + i * step : (L + W - R) / 2);
    const top = Math.max(0, ...mine.concat(avg).filter((v) => v !== null));
    const hi = Math.max(100, Math.ceil(top / 10) * 10);
    const y = (v) => T + (1 - v / hi) * (H - T - B);
    let g = '';
    [0, 25, 50, 75, 100].concat(hi >= 110 ? [hi] : []).forEach((v) => {
      g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e5e7eb"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    });
    const every = Math.ceil(24 / Math.max(step, 1));
    labels.forEach((lb, i) => { if (i % every === 0) g += `<text x="${x(i)}" y="${H - B + 18}" text-anchor="middle">${esc(lb)}</text>${places[i] === null ? '' : `<text class="p" x="${x(i)}" y="${H - 8}" text-anchor="middle">${places[i]}</text>`}`; });
    if (told) g += `<text x="0" y="${H - 8}">Place</text>`;
    const path = (vals) => vals.map((v, i) => (v === null ? '' : `${i && vals[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)).join(''); // a Stage not shot = a gap
    g += `<path d="${path(avg)}" fill="none" stroke="#6b7280" stroke-width="2" stroke-dasharray="5 4"/>`;
    g += `<path d="${path(mine)}" fill="none" stroke="#1d4ed8" stroke-width="2"/>`;
    const dec = step && step < 36 ? 0 : 1;            // tight: whole numbers
    const all = !step || step >= 22;                  // very tight: only best, worst and last
    const seen = mine.filter((v) => v !== null);
    const last = mine.length - 1 - [...mine].reverse().findIndex((v) => v !== null);
    const pick = new Set([mine.indexOf(Math.max(...seen)), mine.indexOf(Math.min(...seen)), last]);
    mine.forEach((v, i) => {
      if (v === null) return;
      const px = x(i), py = y(v), a = avg[i] === null ? null : y(avg[i]);
      const near = [mine[i - 1], mine[i + 1]].filter((q) => q !== null && q !== undefined);
      let below = near.some((q) => q > v) && near.every((q) => q >= v);         // a dip: the free side is below
      if (a !== null && Math.abs(a - py) < 20) below = a < py;          // average line is close: go to the other side
      if (py + 18 > H - B) below = false;
      if (py - 18 < 4) below = true;
      g += `<circle cx="${px}" cy="${py}" r="4" fill="#1d4ed8" stroke="#fff" stroke-width="1.5"><title>${esc(stageTitle(stages[i]))}: ${v.toFixed(1)}%${avg[i] === null ? '' : `, average ${avg[i].toFixed(1)}%`}${places[i] === null ? '' : `. Place after this Stage: ${places[i]}, everybody on the same Stages`}</title></circle>`;
      if (all || pick.has(i)) g += `<text class="v" x="${px}" y="${py + (below ? 17 : -9)}" text-anchor="middle">${v.toFixed(dec)}</text>`;
    });
    const alt = `${name}, % per Stage: ` + labels.map((lb, i) => `${lb} ${mine[i] === null ? 'not shot' : mine[i].toFixed(1)}${places[i] === null ? '' : `, place ${places[i]}`}`).join(', ');
    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(alt)}">${g}</svg>`;
  }

  // Two short sentences above the chart: what the mistakes cost, and where the match turned
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function tellMatch(id, list, places) {
    const out = [];
    const c = mistakeCost(model, id, view.scope);
    if (c) {
      const place = c.after.rank === c.before.rank ? `still ${ordinal(c.before.rank)} without them` : `without them <b>${ordinal(c.after.rank)}</b>, not ${ordinal(c.before.rank)}`;
      if (c.mode === 'time') {
        const what = model.type === 'idpa' ? 'Points down and penalties' : 'Penalties';
        out.push(c.seconds > 0 ? `${what} cost <b>${c.seconds.toFixed(2)} s</b>: ${place}.` : 'No penalties.');
      } else {
        const parts = [[c.count.M, 'miss', 'misses'], [c.count.NS, 'no-shoot', 'no-shoots'], [c.count.Proc, 'procedural', 'procedurals']].filter(([n]) => n > 0).map((x) => plural(...x));
        out.push((parts.length ? `${parts.join(' + ')} cost <b>${c.points.toFixed(1)} match pts</b>: ${place}.` : 'No misses or penalties.') +
          (c.hits > 0.05 ? ` C and D hits cost ${c.hits.toFixed(1)}.` : ''));
      }
    }
    let up = null;
    let down = null;
    places.forEach((p, i) => {
      if (!i || p === null || places[i - 1] === null) return;
      const step = { st: list[i], from: places[i - 1], to: p, n: p - places[i - 1] };
      if (step.n >= 2 && (!down || step.n > down.n)) down = step;
      if (step.n <= -2 && (!up || step.n < up.n)) up = step;
    });
    const say = (x, text) => `${esc(stageLabel(x.st))} ${text}: ${ordinal(x.from)} → <b>${ordinal(x.to)}</b>.`;
    const turns = [down && say(down, 'cost the most places'), up && say(up, 'won the most places')].filter(Boolean);
    if (turns.length) out.push(turns.join(' '));
    return out.map((x) => `<p class="say">${x}</p>`).join('');
  }

  // Table under the chart: is it time or points that the shooters right above are better at?
  function tellGap(id) {
    const g = timeOrPoints(model, id, view.scope);
    if (!g) return '';
    const names = (list) => list.map((st) => esc(stageLabel(st))).join(', ');
    if (g.why) {
      const why = {
        missed: `no result with a time on ${names(g.stages)}`,
        scoring: g.stages.length ? `${names(g.stages)} cannot be split into time and hits` : 'no Stage results yet',
        above: 'the Stage results of the shooters above do not add up to their match result, or they missed a Stage',
      }[g.why];
      return `<div id="gap"><p class="say">Time or points? Not shown: ${why}.</p></div>`;
    }
    const digits = g.mode === 'time' ? 2 : 1;
    const unit = g.mode === 'time' ? 's' : 'match pts';
    const what = g.mode === 'hf' ? 'hits' : model.type === 'idpa' ? 'points down and penalties' : 'penalties';
    const tip = g.mode === 'hf' ? 'Points shot, with misses and penalties' : 'Seconds added to the time';
    const num = (v) => { const t = Math.abs(v).toFixed(digits); return `${Number(t) === 0 ? '' : v > 0 ? '+' : '−'}${t}`; };
    const cell = (v) => `<td class="${Number(v.toFixed(digits)) > 0 ? 'wi-down' : Number(v.toFixed(digits)) < 0 ? 'wi-up' : ''}">${num(v)}</td>`;
    const part = (label, v, main) => (main ? `<b>${label} ${num(v)}</b>` : `${label} ${num(v)}`);
    const n = g.list.length;
    // One shooter can turn the average around, so say for how many it holds (= the red cells)
    const better = (k) => `${g.list.filter((x) => Number(x[k].toFixed(digits)) > 0).length} of ${n}`;
    const count = n === 1 ? '' : ` ${better('time')} were faster, ${better('hits')} had ${g.mode === 'hf' ? 'better hits' : `fewer ${what}`}.`;
    const lead = n === 1 ? 'The shooter above leads by' : `The ${n} above lead by`;
    const rows = g.list.map((x) => `<tr><td>${x.rank}</td><td class="l">${esc(nameOf(x.id))}</td><td>${num(x.gap)}</td>${cell(x.time)}${cell(x.hits)}</tr>`).join('');
    return `<div id="gap"><p class="say">Time or points? ${lead} ${Math.abs(g.gap).toFixed(digits)} ${unit}${n === 1 ? '' : ' on average'}: ${part('time', g.time, g.time >= g.hits)}, ${part(what, g.hits, g.hits > g.time)}.${count}</p>
      <div class="scroll"><table class="wi-t"><thead><tr><th>#</th><th class="l">Shooter</th><th>Ahead by</th><th>Time</th><th title="${tip}">${what[0].toUpperCase() + what.slice(1)}</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${note(`Red: they are better there. Green: they are worse.${g.untimed.length ? ` No times on ${names(g.untimed)}: that gap counts as hits.` : ''}`)}</div>`;
  }

  // ---------- Result card ----------
  let card = null; // what the open card shows
  function cardHtml() {
    if (!state.card || !card) return '';
    const copy = window.ClipboardItem && navigator.clipboard && navigator.clipboard.write;
    return `<div class="card"><canvas id="card" role="img" aria-label="${esc(cardText(card))}"></canvas>
      <div class="ctl"><button type="button" class="btn" id="card-save" data-act="card-save">Download picture</button>${copy ? '<button type="button" class="btn" id="card-copy" data-act="card-copy">Copy picture</button>' : ''}<span id="card-say" aria-live="polite"></span></div></div>`;
  }
  const cardBlob = () => new Promise((ok, no) => { el('card').toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'); });
  const cardSay = (text) => { if (el('card-say')) el('card-say').textContent = text; };
  function saveCard() {
    const name = cardFile(card);
    cardBlob().then((b) => downloadBlob(name, b)).catch(() => cardSay('Could not make the picture.'));
  }
  function copyCard() { // the promise goes in unresolved: Safari wants the write inside the click
    navigator.clipboard.write([new window.ClipboardItem({ 'image/png': cardBlob() })])
      .then(() => cardSay('Copied.'), () => cardSay('Copy is blocked here. Use Download picture.'));
  }

  function renderTrend() {
    if (!model.stages.length) return note(NO_STAGES);
    const mine = meId();
    const outside = mine && !view.ids.includes(mine);
    let pick = state.trend;
    if (!(pick === ME_OUT && outside) && !view.ids.includes(pick)) pick = outside ? ME_OUT : mine || view.ids[0];
    const id = pick === ME_OUT ? mine : pick;
    const s = model.shooters.get(id);
    const { div } = view.scope;
    const { list, picker } = stagesFor(id);
    const avg = averages(model, view.ids, div);
    const at = new Map(model.stages.map((st, i) => [st, avg[i]]));
    const match = model.rows[0].get(id);
    const otherDiv = div && s.div !== div;
    const opts = (outside ? `<option value="${ME_OUT}"${pick === ME_OUT ? ' selected' : ''}>★ Me (not in current filter)</option>` : '') +
      view.ids.map((x) => `<option value="${esc(x)}"${x === pick ? ' selected' : ''}>${rankOf(rowAt(x), div) || ''} ${esc(nameOf(x))}</option>`).join('');
    const info = s.dq ? 'DQ' : otherDiv
      ? `You shot ${esc(s.div)}: this puts your ${model.lower ? 'times' : 'hit factors'} next to the ${esc(div)} Stage winners`
      : match ? `Match ${pctOf(match, div).toFixed(2)}%` : '';
    const key = (color, dash, text) => `<span><svg viewBox="0 0 24 8" aria-hidden="true"><path d="M0 4H24" stroke="${color}" stroke-width="2"${dash ? ' stroke-dasharray="5 4"' : ''}/></svg>${esc(text)}</span>`;
    const places = rankStory(model, id, view.scope, list);
    const width = Math.max(300, Math.min(760, el('body').clientWidth || 760));
    card = cardData(official || model, pageDef(), id);
    const cardButton = card ? `<button type="button" class="btn${state.card ? ' on' : ''}" id="card-open" data-act="card" aria-expanded="${state.card}" title="This result as a picture">Result card</button>` : '';
    return `<div class="ctl"><label>Shooter <select id="who">${opts}</select></label>${picker}<span>${info}</span>${cardButton}</div>${cardHtml()}
      <div class="legend">${key('#1d4ed8', false, s.name)}${key('#6b7280', true, `Average of ${groupName()}`)}</div>
      ${tellMatch(id, list, places)}
      <div class="chart scroll">${lineChart(width, list, s.name, list.map((st) => stagePct(model, id, st.level, div)), list.map((st) => at.get(st)), places)}</div>
      ${tellGap(id)}`;
  }

  // ---------- Tab 4: What if ----------
  function renderWhatIf() {
    if (!model.stages.length) return note(NO_STAGES);
    const mode = whatIfMode(model);
    if (!mode) return note('What if works for Hit Factor matches (USPSA, IPSC) and timed matches (Time Plus, IDPA, Steel Challenge). This match is scored another way.');
    const wi = state.wi;
    const { div } = view.scope;
    const people = view.ids.filter((id) => !model.shooters.get(id).dq && model.rows[0].has(id))
      .sort((a, b) => (rankOf(model.rows[0].get(a), div) || Infinity) - (rankOf(model.rows[0].get(b), div) || Infinity));
    if (!people.length) return note('Nobody with a match result here.');
    if (!people.includes(wi.who)) wi.who = people.includes(meId()) ? meId() : people[0];
    const { list: order, picker } = stagesFor(wi.who);
    const list = order.filter((st) => [...model.rows[st.level].values()].some((x) => x.shot)); // not the Stages nobody has shot yet
    if (!list.some((st) => st.level === wi.level)) wi.level = list[0].level;
    const edits = wi.edits[wi.who] || {};
    const r = model.rows[wi.level].get(wi.who);
    const e = edits[wi.level];
    const who = people.map((id) => `<option value="${esc(id)}"${id === wi.who ? ' selected' : ''}>${rankOf(model.rows[0].get(id), div) || ''} ${esc(nameOf(id))}</option>`).join('');
    const stage = list.map((st) => `<option value="${st.level}"${st.level === wi.level ? ' selected' : ''}>${esc(stageLabel(st))}${edits[st.level] ? ' *' : ''}</option>`).join('');
    let form;
    const shot = !!r && r.shot;
    if (mode === 'hf') {
      form = `<div class="wi-grid"><span class="lab">Actual</span><span>${shot ? `${r.pts} pts · ${fix(r.time, 2)} s · HF ${fix(r.hf, 4)}` : 'No result on this Stage'}</span>
        <span class="lab">What if</span><span><label><input type="number" id="wi-pts" min="0" step="1" inputmode="numeric" value="${e ? e.pts : shot ? r.pts : ''}"> pts</label>
        <label><input type="number" id="wi-time" min="0.01" step="0.01" inputmode="decimal" value="${e ? e.time : shot ? r.time : ''}"> s</label> → HF <b id="wi-hf"></b></span></div>`;
    } else {
      form = `<div class="wi-grid"><span class="lab">Actual</span><span>${shot ? `${fix(r.resAll, 2)} s` : 'No result on this Stage'}</span>
        <span class="lab">What if</span><span><label><input type="number" id="wi-final" min="0.01" step="0.01" inputmode="decimal" value="${e ? e.final : shot ? r.resAll : ''}"> s, penalties included</label></span></div>`;
    }
    return `<div class="ctl"><label>Shooter <select id="wi-who">${who}</select></label><label>Stage <select id="wi-stage">${stage}</select></label>${picker}
      <button type="button" class="btn" data-act="clear" id="wi-clear">Clear edits</button></div>${form}<div id="wi-out" aria-live="polite"></div>`;
  }

  function readEdit() {
    const wi = state.wi;
    const r = model.rows[wi.level].get(wi.who);
    const shot = !!r && r.shot;
    const edits = wi.edits[wi.who] || (wi.edits[wi.who] = {});
    const val = (id) => parseFloat(el(id).value);
    let next = null;
    let same;
    if (el('wi-final')) {
      const final = val('wi-final');
      if (final >= 0.01) next = { final };
      same = shot && Math.abs(final - r.resAll) < 0.005;
    } else {
      const pts = val('wi-pts');
      const time = val('wi-time');
      if (pts >= 0 && time >= 0.01) next = { pts, time };
      same = shot && pts === r.pts && Math.abs(time - r.time) < 0.005;
    }
    if (!next || same) delete edits[wi.level]; else edits[wi.level] = next;
    const o = el('wi-stage').selectedOptions[0];
    o.textContent = o.textContent.replace(/ \*$/, '') + (edits[wi.level] ? ' *' : '');
    renderWhatIfOutput(!next);
  }

  function renderWhatIfOutput(invalid) {
    const out = el('wi-out');
    if (!out) return;
    const wi = state.wi;
    const edits = wi.edits[wi.who] || {};
    if (el('wi-hf')) {
      const p = parseFloat(el('wi-pts').value);
      const t = parseFloat(el('wi-time').value);
      el('wi-hf').textContent = p >= 0 && t >= 0.01 ? (p / t).toFixed(4) : '—';
    }
    ['wi-pts', 'wi-time', 'wi-final'].forEach((id) => { if (el(id)) el(id).classList.toggle('bad', !(parseFloat(el(id).value) >= (id === 'wi-pts' ? 0 : 0.01))); });
    if (invalid) { out.innerHTML = note(el('wi-final') ? 'Enter a time above 0.' : 'Enter points and a time above 0.'); return; }
    const w = whatIf(model, wi.who, edits, view.scope);
    if (!w) { out.innerHTML = ''; return; }
    const { before: b, after: a } = w;
    const move = b.rank - a.rank;
    const arrow = move > 0 ? `<span class="wi-up">▲ ${move}</span>` : move < 0 ? `<span class="wi-down">▼ ${-move}</span>` : '±0';
    const sign = (v) => (v > -0.005 ? '+' : '−') + Math.abs(v).toFixed(2);
    const unit = model.lower ? ' s' : '';
    const st = w.stage[wi.level];
    const names = model.stages.filter((x) => edits[x.level]).map(stageLabel);
    const edited = names.length > 0;
    const to = (x, y) => (edited ? `${x} → <b>${y}</b>` : `<b>${x}</b>`);
    const lines = [`${model.lower ? 'Total' : 'Match pts'} ${to(b.total.toFixed(2), a.total.toFixed(2))}${edited ? ` (${sign(a.total - b.total)}${unit})` : unit}`];
    if (st) lines.push(`this Stage ${st.before ? `${st.before.pct.toFixed(1)}% → ` : ''}${st.after.pct.toFixed(1)}%, rank ${st.before ? `${st.before.rank} → ` : ''}${st.after.rank} of ${st.n}`);
    // The same edit seen from the other scopes, so nobody has to switch filters
    const me = model.shooters.get(wi.who);
    const scopes = [[`Overall${gone.size ? ` without ${[...gone].join(', ')}` : ''}`, {}], [me.div, { div: me.div }], [`${me.div} · ${classLabel(me.cls)}`, { div: me.div, cls: me.cls }]]
      .filter(([label, sc], i) => label.trim() && (i !== 2 || me.cls) && ['div', 'cls', 'cat'].some((k) => (sc[k] || '') !== view.scope[k]));
    const other = scopes.map(([label, sc]) => { const o = whatIf(model, wi.who, edits, sc); return o ? `${esc(label)}: ${to(o.before.rank, o.after.rank)} of ${o.n}` : ''; }).filter(Boolean);
    const twice = new Map();
    w.list.forEach((x) => twice.set(x.name, (twice.get(x.name) || 0) + 1));
    const i = w.list.findIndex((x) => x.id === wi.who);
    const rows = w.list.slice(Math.max(0, i - 3), i + 4).map((x) => {
      const cls = x.id === wi.who ? 'me' : x.was < b.rank && x.rank > a.rank ? 'passed' : '';
      return `<tr${cls ? ` class="${cls}"` : ''}><td>${x.rank}</td><td class="l">${esc(x.name)}${twice.get(x.name) > 1 ? ` · ${esc(x.div)}` : ''}</td><td>${x.total.toFixed(2)}${unit}</td><td>${x.pct.toFixed(2)}%</td><td>${x.was !== x.rank ? `was ${x.was}` : ''}</td></tr>`;
    }).join('');
    out.innerHTML = `<p class="wi-big">Rank ${to(b.rank, a.rank)} of ${w.n}${edited ? ` ${arrow}` : ''} · ${to(`${b.pct.toFixed(2)}%`, `${a.pct.toFixed(2)}%`)}</p>
      ${note(lines.join(' · '))}${other.length ? note(other.join(' · ')) : ''}
      ${note(edited ? `Edited: ${esc(names.join(', '))} (all edits count together)` : `Change the ${model.lower ? 'time' : 'points or time'} above to see where you would finish.`)}
      <div class="scroll"><table class="wi-t"><thead><tr><th>#</th><th class="l">Shooter</th><th>${model.lower ? 'Total' : 'Match pts'}</th><th>%</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      ${model.additive ? '' : note('Match totals here are not the plain sum of the Stages, so treat the rank as an estimate.')}`;
  }

  // ---------- Sync ----------
  // Every table change ends in a DataTables draw, so one listener replaces watching the whole page.
  let queued = false;
  let lastKey = '';
  function requestSync() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; sync(); }); // several draws in one task become one update
  }
  function sync() {
    const v = readView();
    if (!v) return;
    view = v;
    hookSearch();
    buildPanel();
    if (stale) { stale = false; newTable(); requestSync(); return; }
    if (repairTable()) { requestSync(); return; }
    decorate();
    const key = [v.level, v.scope.div, v.scope.cls, v.scope.cat, state.min, state.max, [...gone].join(), state.everyDiv, hideDivs().join(), v.ids.join()].join('|');
    if (key === lastKey) return;
    lastKey = key;
    renderChips();
    renderTab();
  }

  let tries = 0;
  (function start() {
    hookSearch();
    const ready = readView();
    if (!ready) { if (tries++ < 150) setTimeout(start, 200); return; } // results load after the page
    jq()(document).on('draw.dt.psplus', (e) => { if (e.target.id === 'mainResultsTable') requestSync(); });
    const div = $('#mainResultsDiv');
    if (div) new MutationObserver(requestSync).observe(div, { childList: true, attributes: true, attributeFilter: ['style'] });
    window.addEventListener('storage', (e) => { if (e.key === 'psplus_hideDivs') requestSync(); }); // chosen in another tab
    sync();
    let width = 0;
    const resized = debounce(() => { if (state.tab === 'trend' && !state.hideCharts) renderTab(); }, 150);
    new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w && w !== width) { width = w; resized(); } }).observe(host);
  }());
}
