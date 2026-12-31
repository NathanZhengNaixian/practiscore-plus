// ---------- Dashboard ----------
// Upcoming Events: your Division, Class and squad on every row, and the squad times as one calendar file.
// Several entries in one match look the same in the list, so read each registration page (your own, same
// site, read-only). Those pages hold personal data: only the Division, Class, squad and match time are
// used. What went into the calendar file is remembered in this browser, so nothing is added twice.
// Recent Events: your saved results on every row, and the list of all saved results.
function dashboardModule() {
  const account = document.title.match(/^\s*([^|]+?)\s*\|\s*Dashboard\s*\|\s*PractiScore\s*$/i); // "Ann Example | Dashboard | PractiScore"
  if (account && store.get(ACCOUNT, '') !== account[1]) store.set(ACCOUNT, account[1]);
  const panelOf = (title) => [...document.querySelectorAll('.card')]
    .find((p) => { const h = p.querySelector('.card-header h2'); return h && title.test(h.textContent) && p.querySelector('table'); });

  const style = document.createElement('style');
  style.textContent = '.psp-ev-tag,.psp-ev-squad,.psp-ev-cal{position:relative}.psp-ev-tag{display:inline-block;margin-left:8px;padding:0 6px;border-radius:3px;font:600 11px/18px -apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;vertical-align:1px;white-space:nowrap}' +
    '.psp-ev-tag .c{margin-left:5px;padding-left:5px;border-left:1px solid rgba(255,255,255,.5)}' +
    '.psp-ev-squad{margin-left:8px;font-size:12px;color:var(--bs-secondary-color,#4b5563);white-space:nowrap}' +
    '.psp-ev-cal{margin-left:8px;font-size:12px;font-weight:600;color:var(--bs-success-text-emphasis,#15803d)}.psp-ev-msg:not(:empty){margin:8px;font-size:12px;color:var(--bs-secondary-color,#4b5563)}' +
    '.psp-ev-res{position:relative;display:inline-grid;grid-template-columns:auto auto;gap:3px 8px;margin-left:8px;vertical-align:middle;align-items:center;font-size:12px;color:var(--bs-secondary-color,#4b5563);white-space:nowrap;font-variant-numeric:tabular-nums}' +
    '.psp-ev-res .psp-ev-tag{margin-left:0;justify-self:start}';
  document.head.appendChild(style);

  const upcoming = panelOf(/^\s*Upcoming Events/i);
  const recent = panelOf(/^\s*Recent Events/i);
  if (upcoming) upcomingEvents(upcoming);
  if (recent) recentEvents(recent);
}

const eventColors = new Map(); // same Division, same color everywhere on the Dashboard
function eventTag(div, cls) {
  if (!eventColors.has(div)) eventColors.set(div, DIV_COLORS[eventColors.size % DIV_COLORS.length]);
  const tag = document.createElement('span');
  tag.className = 'psp-ev-tag notranslate';
  tag.setAttribute('translate', 'no');
  tag.style.background = eventColors.get(div);
  tag.innerHTML = [div && esc(div), cls && (div ? `<span class="c">${esc(cls)}</span>` : esc(cls))].filter(Boolean).join('');
  return tag;
}

function upcomingEvents(panel) {
  const table = panel.querySelector('table');
  const isEntry = (a) => a.origin === location.origin && /^\/[^/]+\/shooter\/[^/]+\/?$/.test(a.pathname);
  const links = [...table.querySelectorAll('td a[href]')].filter(isEntry);
  if (!links.length) return;

  const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  // "Squad Sunday 11:30 11" reads better as "Sunday 11:30 · Squad 11"; other names stay as they are
  const squadText = (s) => s.replace(/^Squad\s+(.*\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?)\s+(\d+)$/i, '$1 · Squad $2');
  async function readEntry(url) {
    const res = await fetch(url, { credentials: 'same-origin', signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html'); // inert: runs no scripts, loads no images
    const field = (name) => {
      const dt = [...doc.querySelectorAll('dt')].find((x) => squash(x.textContent).replace(/:$/, '').toLowerCase() === name);
      const dd = dt && dt.nextElementSibling;
      return dd && dd.localName === 'dd' ? squash(dd.textContent) : '';
    };
    const choice = doc.querySelector('.alert > label input[name="squad"]');
    const radio = doc.querySelector('.alert-success > label input[name="squad"]'); // the squad you are in is green
    const own = radio && radio.closest('label').querySelector('.fw-semibold');
    return { div: field('division'), cls: field('class'), squad: own ? squadText(squash(own.textContent)) : choice ? 'No squad yet' : '',
      starts: matchTime(field('match starts')), ends: matchTime(field('match ends')), place: field('location') };
  }

  const dayOf = (link) => [...link.closest('tr').cells].map((c) => squash(c.textContent)).find((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)) || '';
  const timeOf = (link, e) => entryTime({ squad: e.squad || '', starts: e.starts, ends: e.ends, day: dayOf(link) });

  // When your last squad of each match starts. The Android app does not announce results before you are done.
  function rememberLastSquads(entries) {
    const stamp = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    const old = store.get('lastSquads', []);
    const read = new Map(); // match -> { name, date, last }, or null if one of its entries tells no time
    links.forEach((link, i) => {
      const [name, date] = [squash(link.textContent), dayOf(link)];
      const key = `${date} ${name}`;
      const time = entries[i] && timeOf(link, entries[i]);
      if (!time || time.allDay || read.get(key) === null) { read.set(key, null); return; }
      const last = stamp(time.start);
      if (!read.has(key) || last > read.get(key).last) read.set(key, { name, date, last });
    });
    const recent = stamp(new Date(Date.now() - 14 * 864e5));
    const kept = (Array.isArray(old) ? old : []).filter((x) => x && x.last > recent && !read.get(`${x.date} ${x.name}`));
    store.set('lastSquads', [...kept, ...[...read.values()].filter(Boolean)]);
  }

  const shown = []; // [link, tag, squad text, calendar mark]
  function show(link, { div, cls, squad }) {
    let tag = null;
    let text = null;
    if (div || cls) {
      tag = eventTag(div, cls);
    }
    if (squad) {
      text = document.createElement('span');
      text.className = 'psp-ev-squad';
      text.textContent = squad;
    }
    link.after(...[tag, text].filter(Boolean));
    shown.push([link, tag, text, null]);
  }

  // Tag, squad and calendar mark line up in columns, in the middle of the space after the names. They are
  // only shifted (position: relative), so the site's column widths stay as they are. Where the cell is
  // too narrow for that, they just follow the name.
  const GAP = 8; // also the padding of the site's cells
  function align() {
    shown.forEach((row) => row.slice(1).forEach((el) => { if (el) el.style.left = ''; }));
    const box = shown.map((row) => row.map((el) => el && el.getBoundingClientRect()));
    const widths = [1, 2, 3].map((i) => Math.max(0, ...box.map((x) => (x[i] ? x[i].width : 0))));
    const from = Math.max(...box.map((x) => x[0].right));
    const to = Math.min(...shown.map(([a]) => a.closest('td').getBoundingClientRect().right)) - GAP;
    const free = to - from - widths.reduce((n, w) => n + (w ? w + GAP : 0), -GAP);
    if (free < 2 * GAP) return;
    let at = from + free / 2;
    widths.forEach((w, i) => {
      if (!w) return;
      shown.forEach((row, n) => { if (row[i + 1]) row[i + 1].style.left = `${at - box[n][i + 1].left}px`; });
      at += w + GAP;
    });
  }

  Promise.all(links.map((a) => readEntry(a.href).catch(() => null))).then((entries) => { // one failed page does not stop the others
    entries.forEach((entry, i) => show(links[i], entry || {}));
    rememberLastSquads(entries);
    addCalendar(entries);
    align();
    window.addEventListener('resize', debounce(align, 100));
  });

  // ---------- One button for all entries ----------
  function addCalendar(entries) {
    const events = links.map((link, i) => {
      const e = entries[i];
      if (!e) return null; // its page could not be read: say nothing about it this time
      const time = timeOf(link, e);
      if (!time) return null;
      const name = squash(link.textContent);
      return { ...time, uid: shortHash(link.pathname), title: e.div ? `${name} – ${e.div}` : name, place: e.place,
        details: [[e.div, e.cls].filter(Boolean).join(' / '), e.squad, `${location.origin}/${link.pathname.split('/')[1]}/register`].filter(Boolean).join('\n'), link };
    }).filter(Boolean);
    if (!events.length) return;
    const listed = new Set(links.map((a) => shortHash(a.pathname)));

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-sm btn-light border float-end psp-ev-ics';
    panel.querySelector('.card-header').prepend(button);
    const line = document.createElement('div');
    line.className = 'psp-ev-msg notranslate';
    line.setAttribute('role', 'status');
    table.after(line);
    let undo = null; // what was remembered before the last click

    function draw() {
      const c = compareCalendar(events, loadCalendar(), listed);
      const todo = c.fresh.length + c.changed.length;
      button.textContent = !todo ? '✓ All in calendar'
        : c.fresh.length === events.length ? `Add all to calendar (${todo})`
          : [c.fresh.length && `Add ${c.fresh.length} new`, c.changed.length && `Update ${c.changed.length} changed`].filter(Boolean).join(' + ') + ' in calendar';
      button.title = todo ? 'One file with every entry that is not in your calendar yet. A squad time counts as two hours.' : 'Every entry was added. Click for more.';
      events.forEach((e) => {
        const row = shown.find(([l]) => l === e.link);
        if (row[3]) row[3].remove();
        row[3] = null;
        const state = c.known.includes(e) ? ['✓', 'In your calendar'] : c.changed.includes(e) ? ['changed', 'Different from what is in your calendar. Click the button to update it.'] : null;
        if (!state) return;
        const mark = document.createElement('span');
        mark.className = 'psp-ev-cal';
        [mark.textContent, mark.title] = state;
        (row[2] || row[1] || e.link).after(mark);
        row[3] = mark;
      });
      align();
      return c;
    }
    function say(text, ...actions) {
      line.replaceChildren(...(text ? [text] : []), ...actions.flatMap(([label, act]) => {
        const el = document.createElement(typeof act === 'string' ? 'a' : 'button');
        el.textContent = label;
        if (typeof act === 'string') Object.assign(el, { href: act, target: '_blank', rel: 'noopener noreferrer' });
        else { el.type = 'button'; el.className = 'btn btn-sm btn-light border py-0'; el.addEventListener('click', act); }
        return [' ', el];
      }));
    }
    const goneText = (gone) => (gone.length ? ` No longer in your list, delete by hand: ${gone.map((x) => `${x.title} (${String(x.start).slice(0, 10)})`).join(', ')}.` : '');
    const forgetGone = (gone) => (gone.length ? [['Done', () => { const all = loadCalendar(); gone.forEach((x) => delete all[x.uid]); store.set(calendarKey(), all); draw(); say(''); }]] : []);

    function download(list) {
      const all = loadCalendar();
      undo = JSON.parse(JSON.stringify(all));
      const file = list.map((e) => ({ ...e, seq: all[e.uid] ? (all[e.uid].seq || 0) + 1 : 0 }));
      downloadText('practiscore-matches.ics', 'text/calendar;charset=utf-8', icsFile(file));
      Object.keys(all).forEach((uid) => { if (!(Date.parse(all[uid].start) > Date.now() - 30 * 864e5)) delete all[uid]; }); // matches of long ago
      file.forEach((e) => { all[e.uid] = { print: eventPrint(e), seq: e.seq, title: e.title, start: `${calDay(e.start).replace(/(\d{4})(\d\d)/, '$1-$2-')}T00:00` }; });
      store.set(calendarKey(), all);
      draw();
      say(`${list.length} ${list.length === 1 ? 'event' : 'events'} in practiscore-matches.ics. Open the file to add ${list.length === 1 ? 'it' : 'them all'}. Google Calendar:`,
        ['choose the file on its import page', 'https://calendar.google.com/calendar/r/settings/export'], ['Not added? Undo', () => { store.set(calendarKey(), undo); draw(); say(''); }]);
    }
    button.addEventListener('click', () => {
      const c = compareCalendar(events, loadCalendar(), listed);
      const todo = [...c.fresh, ...c.changed];
      if (todo.length) { download(todo); return; }
      say(`All ${events.length} are in your calendar.${goneText(c.gone)}`, ...forgetGone(c.gone), ['Download again', () => download(events)]);
    });
    window.addEventListener('storage', (e) => { if (e.key === 'psplus_' + calendarKey()) draw(); }); // clicked in another tab
    const first = draw();
    if (first.gone.length) say(goneText(first.gone).trim(), ...forgetGone(first.gone));
  }
}

// ---------- Recent Events: saved results ----------
function recentEvents(panel) {
  // A match you shot in several Divisions can have a row for each: the first row gets all your results
  const id = (a) => a.origin === location.origin && resultsId(a.pathname);
  const links = [...panel.querySelectorAll('td a[href]')].filter((a, i, all) => id(a) && all.findIndex((b) => id(b) === id(a)) === i);
  const score = (e) => (e.dq ? 'DQ' : `${e.rank || '—'} of ${e.of} · ${Number(e.pct || 0).toFixed(1)}%`);

  // One line per Division, in the same place on every row
  function drawRows(h) {
    panel.querySelectorAll('.psp-ev-res').forEach((n) => n.remove());
    const blocks = links.map((link) => {
      const m = h.matches[resultsId(link.pathname)];
      if (!m || !Array.isArray(m.entries) || !m.entries.length) return null;
      const box = document.createElement('span');
      box.className = 'psp-ev-res notranslate';
      m.entries.forEach((e) => {
        const text = document.createElement('span');
        text.textContent = score(e);
        text.title = e.dq ? '' : `Overall ${e.rankAll || '—'} of ${e.ofAll}, ${Number(e.pctAll || 0).toFixed(1)}%`;
        box.append(eventTag(e.div, e.cls), text);
      });
      link.after(box);
      return [link, box];
    }).filter(Boolean);
    if (!blocks.length) return;
    const tags = blocks.flatMap(([, box]) => [...box.querySelectorAll('.psp-ev-tag')]);
    blocks.forEach(([, box]) => { box.style.left = ''; box.style.gridTemplateColumns = ''; });
    const wide = Math.ceil(Math.max(...tags.map((t) => t.getBoundingClientRect().width)));
    blocks.forEach(([, box]) => { box.style.gridTemplateColumns = `${wide}px auto`; });
    const rect = (el) => el.getBoundingClientRect();
    const from = Math.max(...blocks.map(([a]) => rect(a).right));
    const to = Math.min(...blocks.map(([a]) => rect(a.closest('td')).right)) - 8;
    const free = to - from - Math.max(...blocks.map(([, box]) => rect(box).width));
    if (free < 16) return; // narrow: right after the name
    const at = blocks.map(([, box]) => rect(box).left);
    blocks.forEach(([, box], i) => { box.style.left = `${from + free / 2 - at[i]}px`; });
  }

  // ---------- The list below the table ----------
  const host = document.createElement('div');
  host.id = 'psplus-history';
  host.className = 'notranslate';
  const ui = host.attachShadow({ mode: 'open' });
  ui.innerHTML = `<style>${UI_BASE_CSS}
    .panel{padding:0}summary{cursor:pointer;padding:8px 12px;font-weight:600}.in{padding:0 12px 10px}
    .scroll{overflow-x:auto;max-height:420px;overflow-y:auto}table{border-collapse:collapse;font-variant-numeric:tabular-nums}
    th,td{padding:3px 10px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap}th{color:var(--muted);font-weight:600;position:sticky;top:0;background:#fff}
    .l{text-align:left}td a{color:var(--brand);text-decoration:none}td a:hover{text-decoration:underline}
    .x{border:0;background:none;color:var(--muted);cursor:pointer;padding:0 6px;min-height:24px}.x:hover{color:var(--down)}
    .acts{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin-top:8px}.danger{color:var(--down)}
    .legend{display:flex;flex-wrap:wrap;gap:4px 14px;color:var(--muted);font-size:12px}.legend i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px}
    svg text{font-size:11px;fill:var(--muted)}</style>
    <details class="panel"><summary id="sum"></summary><div class="in"><div id="chart"></div><div id="list"></div>
      <div class="acts"><label><input type="checkbox" id="on"> Save my results</label>
        <label title="Other names you register with, comma separated. Then open those matches again.">Also me <input type="text" id="also" placeholder="e.g. Nate Example" autocomplete="off" spellcheck="false"></label>
        <button type="button" class="btn" id="csv">Export CSV</button><button type="button" class="btn" id="backup">Backup</button>
        <button type="button" class="btn" id="restore">Restore</button><button type="button" class="btn" id="wipe">Delete all</button><span id="msg" role="status"></span></div>
      <p class="note">Open a match once and your own result is saved here. It stays in this browser and is never sent anywhere. % is against the Division winner of that day.</p>
      <input type="file" id="file" accept=".json,application/json" hidden></div></details>`;
  const $ = (id) => ui.getElementById(id);
  (panel.querySelector('.card-body') || panel).append(host);

  function chart(list) { // Division % over time, one line per Division
    const lines = new Map();
    list.slice().reverse().forEach(([, m]) => m.entries.forEach((e) => {
      const t = Date.parse(m.date);
      if (e.dq || !(e.pct > 0) || Number.isNaN(t)) return;
      if (!lines.has(e.div)) lines.set(e.div, []);
      lines.get(e.div).push({ t, v: Number(e.pct), tip: `${m.date} ${m.name}: ${e.div} ${score(e)}` });
    }));
    const all = [...lines.values()].flat();
    if (new Set(all.map((p) => p.t)).size < 2) return '';
    const W = 640, H = 170, L = 30, R = 10, T = 10, B = 22;
    const [a, b] = [Math.min(...all.map((p) => p.t)), Math.max(...all.map((p) => p.t))];
    const x = (t) => L + 8 + ((t - a) / (b - a)) * (W - L - R - 16);
    const y = (v) => T + (1 - Math.min(100, v) / 100) * (H - T - B);
    const day = (t) => new Date(t).toISOString().slice(0, 10);
    const grid = [0, 50, 100].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e5e7eb"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
    const color = (div) => { eventTag(div, ''); return eventColors.get(div); };
    const draw = [...lines].map(([div, ps]) => `<polyline points="${ps.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}" fill="none" stroke="${color(div)}" stroke-width="2"/>` +
      ps.map((p) => `<circle cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4" fill="${color(div)}" stroke="#fff"><title>${esc(p.tip)}</title></circle>`).join('')).join('');
    return `<div class="legend">${[...lines.keys()].map((d) => `<span><i style="background:${color(d)}"></i>${esc(d || 'No division')}</span>`).join('')}</div>
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px" role="img" aria-label="Division % per match over time">${grid}<text x="${L}" y="${H - 6}">${day(a)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${day(b)}</text>${draw}</svg>`;
  }

  let sure = false;
  function draw() {
    const h = loadHistory();
    const list = historyList(h);
    drawRows(h);
    $('sum').textContent = list.length ? `My results · ${list.length} saved` : 'My results · open a match once and it is saved here';
    $('on').checked = h.on;
    if (ui.activeElement !== $('also')) $('also').value = h.also;
    ['csv', 'backup', 'wipe'].forEach((id) => { $(id).disabled = !list.length; });
    $('wipe').textContent = sure ? 'Really delete all?' : 'Delete all';
    $('wipe').classList.toggle('danger', sure);
    $('chart').innerHTML = chart(list);
    $('list').innerHTML = list.length ? `<div class="scroll"><table><thead><tr><th class="l">Date</th><th class="l">Match</th><th class="l">Division</th><th>Place</th><th>%</th><th>Overall</th><th></th></tr></thead><tbody>${
      list.map(([id, m]) => m.entries.map((e, i) => `<tr><td class="l">${i ? '' : esc(m.date)}</td><td class="l">${i ? '' : `<a href="/results/new/${esc(id)}">${esc(m.name)}</a>`}</td><td class="l">${esc([e.div, e.cls].filter(Boolean).join(' · '))}</td>` +
        `<td>${e.dq ? 'DQ' : `${esc(e.rank || '—')} of ${esc(e.of)}`}</td><td>${e.dq ? '' : Number(e.pct || 0).toFixed(1)}</td><td>${e.dq ? '' : `${esc(e.rankAll || '—')} of ${esc(e.ofAll)}`}</td>` +
        `<td>${i ? '' : `<button type="button" class="x" data-del="${esc(id)}" title="Remove this match from the list" aria-label="Remove ${esc(m.name)}">✕</button>`}</td></tr>`).join('')).join('')}</tbody></table></div>` : '';
  }
  const change = (edit) => { const h = loadHistory(); edit(h); saveHistory(h); draw(); };
  const say = (text) => { $('msg').textContent = text; };

  $('on').addEventListener('change', (e) => change((h) => { h.on = e.target.checked; }));
  $('also').addEventListener('change', (e) => change((h) => { h.also = e.target.value.trim(); }));
  $('csv').addEventListener('click', () => downloadText('my-practiscore-results.csv', 'text/csv;charset=utf-8', '\ufeff' + historyCsv(loadHistory())));
  $('backup').addEventListener('click', () => downloadText('practiscore-plus-backup.json', 'application/json', JSON.stringify({ app: 'practiscore-plus', matches: loadHistory().matches }, null, 1)));
  $('restore').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', async () => {
    const file = $('file').files[0];
    $('file').value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const good = Object.entries((data && data.app === 'practiscore-plus' && data.matches) || {}).filter(([id, m]) => /^[0-9a-f-]{36}$/.test(id) && m && Array.isArray(m.entries));
      if (!good.length) throw new Error('empty');
      change((h) => { good.forEach(([id, m]) => { if (!h.matches[id]) h.matches[id] = m; }); }); // what is saved here wins
      say(`${good.length} matches read.`);
    } catch (e) { say('This is not a PractiScore Plus backup.'); }
  });
  $('wipe').addEventListener('click', () => {
    if (!sure) { sure = true; draw(); setTimeout(() => { sure = false; draw(); }, 5000); return; }
    sure = false;
    change((h) => { h.matches = {}; });
    say('Deleted.');
  });
  $('list').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) change((h) => { delete h.matches[b.dataset.del]; }); });
  window.addEventListener('storage', (e) => { if (e.key === 'psplus_' + historyKey()) draw(); }); // a match opened in another tab
  window.addEventListener('pageshow', (e) => { if (e.persisted) draw(); });
  window.addEventListener('resize', debounce(() => drawRows(loadHistory()), 100));
  draw();
}
