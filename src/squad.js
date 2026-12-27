// ---------- Squadding page and registration page ----------
// Reads the Division / Class the site already puts next to (or in the tooltip of) every name, shows it
// as a tag, and adds a summary panel, squad suggestions, friends and open-slot watching.
// Flow: parse() -> plain state -> writes for what changed only. Radios and forms are never touched
// and nothing leaves the page.
function squadModule() {
  // Public squadding page, or your own registration page (/<match>/shooter/<id>), where you can self-squad
  const REGISTER = !/\/squadding\/?$/i.test(location.pathname);
  const SLUG = location.pathname.split('/')[1] || ''; // match slug, shared by both pages
  const HOST_ID = 'psplus-squad';
  if (document.getElementById(HOST_ID)) return;

  const NO_CLASS = '—';
  const NO_DIV = 'No division';
  const className = (c) => (c === NO_CLASS ? 'No class' : c);
  const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  // ---------- State ----------
  const WATCH_KEY = 'sqWatch:' + SLUG; // per match, shared by both pages
  const VIEW_KEY = 'sq:' + SLUG; // per tab: the squadding page reloads itself every minute
  const ORDER_KEY = `sqKeys:${SLUG}:${REGISTER ? 'r' : 's'}`;
  const DRAFT_KEY = `sqDraft:${SLUG}:${REGISTER ? 'r' : 's'}`;
  const state = { friends: [], openOnly: false, mode: 'similar', hide: false, watch: [], div: null, cls: null };
  const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

  function loadPrefs() {
    state.friends = strings(store.get('sqFriends', []));
    state.openOnly = !!store.get('sqOpenOnly', false);
    state.mode = store.get('sqMode', 'similar') === 'stronger' ? 'stronger' : 'similar';
    state.hide = !!store.get('sqHide', false);
    state.watch = strings(store.get(WATCH_KEY, []));
  }
  loadPrefs();
  const view = session.get(VIEW_KEY) || {};
  state.div = view.div || null;
  state.cls = view.cls || null;
  const saveView = () => session.set(VIEW_KEY, { div: state.div, cls: state.cls });

  // ---------- Parse ----------
  const SQUAD = REGISTER ? 'label.radio' : '.squadBox';
  const TITLE_ATTRS = ['title', 'data-original-title', 'data-bs-original-title']; // Bootstrap empties title and keeps the text in the others

  // "Division / Class", "Division", or a lone Class
  function parseMeta(text) {
    const parts = text.split('/').map(squash).filter(Boolean);
    let cls = '';
    if (parts.length === 1) {
      if (isClassToken(parts[0])) cls = parts.pop();
    } else if (parts.length === 2 || isClassToken(parts[1])) {
      cls = parts[1];
      parts.length = 1;
    } else if (parts.length > 2 && isClassToken(parts[parts.length - 1])) {
      cls = parts.pop(); // the Division itself contains a slash
    }
    return { div: parts.join(' / ') || NO_DIV, cls: cls.toUpperCase() || NO_CLASS };
  }

  // "Name (Division / Class)". Both the name and the Division may contain parentheses,
  // so take the last balanced pair. `shown` is the text on the page: when it is the whole
  // title, a last "(Bob)" belongs to the name.
  function parseTitle(title, shown) {
    const t = squash(title);
    let i = t.length - 1;
    if (t[i] === ')') {
      for (let depth = 0; i >= 0; i -= 1) {
        if (t[i] === ')') depth += 1;
        else if (t[i] === '(' && (depth -= 1) === 0) break;
      }
      const meta = t.slice(i + 1, -1);
      if (i >= 0 && !(t === shown && !meta.includes('/') && !isClassToken(meta))) return { name: t.slice(0, i).trim(), ...parseMeta(meta) };
    }
    return { name: t, div: NO_DIV, cls: NO_CLASS };
  }

  const seenTitles = new WeakMap(); // name element -> its last title, in case a tooltip library takes the title away
  function titleOf(el, shown) {
    const title = TITLE_ATTRS.map((a) => el.getAttribute(a)).find(Boolean);
    if (title) { seenTitles.set(el, { title, shown }); return title; }
    const old = seenTitles.get(el);
    return old && shown && old.shown === shown ? old.title : '';
  }

  // .squadBox: a <strong> heading, then one .clearable per slot. A slot without a tooltip is open.
  function parseSquadBox(box, i) {
    const head = box.querySelector('strong');
    const slots = [...box.querySelectorAll('.clearable')].map((c) => c.querySelector(':scope > span:not(.psp-sq-tag)')).filter(Boolean);
    const people = [];
    for (const el of slots) {
      const shown = squash(el.textContent);
      const title = titleOf(el, shown);
      if (!title) continue;
      const p = parseTitle(title, shown);
      people.push({ el, name: p.name || shown, div: p.div, cls: p.cls });
    }
    return { box, label: squash(head && head.textContent) || `Squad ${i + 1}`, group: '', people, cap: slots.length, open: slots.length - people.length,
      mine: false, putLine: (line) => (head ? head.after(line) : box.prepend(line)) };
  }

  const textWithout = (node, skip) => (node.nodeType === 3 ? node.data
    : node.nodeType === 1 && !node.matches(skip) ? Array.from(node.childNodes, (n) => textWithout(n, skip)).join('') : '');

  // Registration page: a radio <label> with "N open spot(s)" and a list of "Name - Division / Class".
  // The green (alert-success) box is the squad you are in.
  function parseRadio(lab, i) {
    const box = lab.parentElement;
    const help = lab.querySelector('.help-block');
    const om = help && help.textContent.match(/(\d+)\s*open/i);
    const open = om ? +om[1] : 0;
    const col = lab.closest('.pull-left') || box.parentElement;
    const h4 = col && col.querySelector('h4');
    const people = [...lab.querySelectorAll('.squadList li')].map((li) => {
      const el = [...li.querySelectorAll('span:not(.psp-sq-tag, .psp-sq-tag *, .psp-sq-orig)')].find((s) => squash(s.textContent)) || li;
      const text = squash(textWithout(el, '.psp-sq-tag'));
      const k = text.lastIndexOf(' - ');
      return k > 0 ? { el, inline: true, name: text.slice(0, k), ...parseMeta(text.slice(k + 3)) } : { el, name: text, div: NO_DIV, cls: NO_CLASS };
    });
    return { box, label: squash(textWithout(lab, '.squadList, .help-block, .saved, .psp-sq-line')) || `Squad ${i + 1}`,
      group: squash(h4 && h4.textContent), people, cap: people.length + open, open,
      mine: box.classList.contains('alert-success'), putLine: (line) => box.prepend(line) };
  }

  const KEY_SEP = '\u001f';
  function parse() {
    const boxes = [...document.querySelectorAll(SQUAD)].filter((b) => !REGISTER || b.querySelector('.squadList'));
    if (!boxes.length) return null;
    const squads = boxes.map(REGISTER ? parseRadio : parseSquadBox);
    const friends = state.friends.map((f) => squash(f).toLowerCase()).filter(Boolean);
    const twins = new Map();
    for (const s of squads) {
      const st = s.label.match(/stage\s*[#:]?\s*(\d+)/i); // e.g. "Squad 3 - Start Stage 5"
      s.start = st ? +st[1] : null;
      twins.set(s.label, (twins.get(s.label) || []).concat(s));
      for (const p of s.people) {
        const n = p.name.toLowerCase();
        p.friend = friends.some((f) => n.includes(f));
        p.hit = (!state.div || p.div === state.div) && (!state.cls || p.cls === state.cls);
      }
    }
    // Watch / row key: the label; with its group (or position) when the page uses the same label twice
    for (const list of twins.values()) {
      const byGroup = new Set(list.map((s) => s.group).filter(Boolean)).size === list.length;
      list.forEach((s, n) => { s.key = list.length === 1 ? s.label : s.label + KEY_SEP + (byGroup ? s.group : n + 1); });
    }
    return { squads, people: squads.flatMap((s) => s.people) };
  }

  function countBy(list, prop) {
    const m = new Map();
    for (const x of list) m.set(x[prop], (m.get(x[prop]) || 0) + 1);
    return m;
  }
  const filtering = () => !!(state.div || state.cls);

  // ---------- Squad suggestions ----------
  // Target = the Division / Class picked with the chips. Only squads with open slots qualify.
  // Score: same-Division shooters count most; then Class fit ("similar" = within one level,
  // "stronger" = above the target Class). Friends add a small bonus. Top 3 per group
  // (e.g. match day and set-up day are separate choices).
  function suggest(squads) {
    const ranks = new Map();
    if (!filtering()) return ranks;
    const target = state.cls ? classLevel(state.cls) : undefined;
    const groups = new Map();
    for (const s of squads) {
      if (s.open <= 0) continue;
      const pool = state.div ? s.people.filter((p) => p.div === state.div) : s.people;
      let fit = 0;
      if (target) {
        fit = pool.filter((p) => {
          const level = classLevel(p.cls);
          return level && (state.mode === 'stronger' ? level > target : Math.abs(level - target) <= 1);
        }).length;
      } else if (state.cls) { // U, X, unknown: no level, so only the same Class fits
        fit = pool.filter((p) => p.cls === state.cls).length;
      }
      const score = (state.div ? pool.length * 2 : 0) + fit * 3 + s.people.filter((p) => p.friend).length;
      if (score > 0) groups.set(s.group, (groups.get(s.group) || []).concat({ s, score }));
    }
    for (const list of groups.values()) {
      list.sort((a, b) => b.score - a.score || b.s.open - a.s.open).slice(0, 3).forEach((x, n) => ranks.set(x.s, n + 1));
    }
    return ranks;
  }

  // ---------- Watched squads ----------
  const labelId = (label) => (label.match(/^.*?squad\s*#?\s*\d+[a-z]?\b/i) || [''])[0].toLowerCase();

  // Squads a stored entry stands for: same key; else same label (0.3.6 entries, other page);
  // else same "… Squad N" start, when only the rest of the label changed.
  function watchTargets(entry, squads) {
    const exact = squads.filter((s) => s.key === entry);
    if (exact.length) return exact;
    const [label, group] = entry.split(KEY_SEP);
    let hits = squads.filter((s) => s.label === label);
    const id = labelId(label);
    if (!hits.length && id) hits = squads.filter((s) => labelId(s.label) === id);
    const inGroup = hits.filter((s) => group && s.group === group);
    return inGroup.length ? inGroup : hits;
  }

  // A squad with a free-form name was renamed: same number of squads, a new name at the same place
  let lastKeys = strings(session.get(ORDER_KEY));
  function followRenames(squads) {
    const keys = squads.map((s) => s.key);
    if (keys.length === lastKeys.length) {
      const watch = state.watch.map((w) => {
        const at = lastKeys.indexOf(w);
        return at >= 0 && !lastKeys.includes(keys[at]) && !watchTargets(w, squads).length ? keys[at] : w;
      });
      if (watch.some((w, i) => w !== state.watch[i])) { state.watch = watch; store.set(WATCH_KEY, watch); }
    }
    if (keys.join('\n') !== lastKeys.join('\n')) { lastKeys = keys; session.set(ORDER_KEY, keys); }
  }

  function toggleWatch(key) {
    const squads = current.squads;
    const watched = new Set();
    for (const w of strings(store.get(WATCH_KEY, []))) { // read again: another tab may have changed it
      const targets = watchTargets(w, squads);
      if (targets.some((s) => s.key === key)) targets.forEach((s) => watched.add(s.key)); // may stand for several squads
      else watched.add(w);
    }
    if (!watched.delete(key)) watched.add(key);
    state.watch = [...watched];
    store.set(WATCH_KEY, state.watch);
  }

  const alertName = (s) => s.label + (s.key !== s.label && s.group ? ` (${s.group})` : '');

  // The site's own title comes back when nothing is open; it may also change under us
  let baseTitle = '';
  let ourTitle = null;
  function updateTitle(alerts) {
    if (document.title !== ourTitle) baseTitle = document.title;
    const want = alerts.length ? `● Open slot: ${alerts.map(alertName).join(', ')} – ${baseTitle}` : baseTitle;
    if (document.title !== want) document.title = want;
    ourTitle = document.title;
  }

  // Remember the start Stage of your squad ("I am" from the results pages) for the results page
  function rememberStart(d) {
    if (REGISTER) return; // that page's title is not the match name
    const isMe = meMatcher(store.get('me', ''));
    const mine = d.squads.filter((s) => s.start && s.people.some((p) => isMe(p.name)));
    const exact = mine.filter((s) => s.people.some((p) => isMe.exact(p.name)));
    const starts = new Set((exact.length ? exact : mine).map((s) => s.start));
    const key = matchNameKey(baseTitle);
    if (starts.size !== 1 || !key) return; // nobody, or namesakes on different Stages: don't guess
    const [start] = starts;
    const map = store.get('squadStart', {}) || {};
    if (map[key] !== start) store.set('squadStart', { ...map, [key]: start });
  }

  // ---------- DOM writes that do nothing when nothing changed ----------
  const lastHtml = new WeakMap();
  function setHtml(el, html) {
    if (lastHtml.get(el) === html) return;
    el.innerHTML = html;
    lastHtml.set(el, html);
  }
  function setText(el, text) { if (el.textContent !== text) el.textContent = text; }
  function setAttr(el, name, value) { if (el.getAttribute(name) !== value) el.setAttribute(name, value); }
  function setHidden(el, on) { if (el.hidden !== on) el.hidden = on; }
  // classList.toggle(name, force) only writes when the class really changes

  // Keeps one node per key, in order, so focus and scroll position survive an update
  function keyedList(parent, create, update) {
    let nodes = new Map();
    return (items) => {
      const next = new Map(items.map((it) => [it.key, nodes.get(it.key) || create(it)]));
      nodes.forEach((n, k) => { if (!next.has(k)) n.remove(); });
      nodes = next;
      let at = parent.firstChild;
      for (const it of items) {
        const n = nodes.get(it.key);
        update(n, it);
        if (n === at) at = at.nextSibling;
        else parent.insertBefore(n, at);
      }
    };
  }

  // ---------- Page decoration: tags, highlights, line per squad ----------
  const PAGE_CSS = `
  .psp-sq-tag{display:inline-block;margin-left:4px;padding:0 4px;border-radius:3px;font:600 10px/15px -apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;vertical-align:1px;white-space:nowrap}
  .psp-sq-tag .c{margin-left:3px;padding-left:3px;border-left:1px solid rgba(255,255,255,.5)}
  .psp-sq-orig{display:none}
  .psp-sq-dim{opacity:.28}
  .psp-sq-hit{background:#fef08a;border-radius:3px}
  .psp-sq-friend{outline:2px solid #1d4ed8;outline-offset:1px;border-radius:3px;font-weight:700}
  .psp-sq-fbox{box-shadow:0 0 0 2px #1d4ed8 inset;border-radius:4px}
  .psp-sq-pick{box-shadow:0 0 0 2px #15803d inset;border-radius:4px}
  .psp-sq-full{opacity:.35}
  .psp-sq-line{display:block;margin:2px 0 4px;font:11px/1.35 -apple-system,"Segoe UI",Roboto,sans-serif;color:#4b5563}
  .psp-sq-line b{color:#1f2937}
  .psp-sq-line .pick{color:#166534;font-weight:700}
  `;
  const MARKS = ['psp-sq-friend', 'psp-sq-hit', 'psp-sq-dim'];
  const BOX_MARKS = ['psp-sq-fbox', 'psp-sq-pick', 'psp-sq-full'];
  const MARKED = ['psp-sq-tag', 'psp-sq-line', ...MARKS, ...BOX_MARKS].map((c) => '.' + c).join();
  const tags = new WeakMap(); // name element -> our tag
  const lines = new WeakMap(); // squad box -> our line

  function pageSpan(cls) {
    const el = document.createElement('span');
    el.className = `${cls} notranslate`;
    el.setAttribute('translate', 'no');
    return el;
  }

  // The registration page prints "Name - Division / Class": keep that text, hidden, and show the tag instead
  function hideInlineMeta(el) {
    if (el.querySelector('.psp-sq-orig')) return;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let from = null;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.parentElement.closest('.psp-sq-tag')) continue;
      const m = n.data.match(/^[^]*(?=\s-\s)/);
      if (m) from = [n, m[0].length];
    }
    if (!from) return;
    const range = document.createRange();
    range.setStart(...from);
    const tag = el.querySelector(':scope > .psp-sq-tag');
    if (tag) range.setEndBefore(tag); else range.setEnd(el, el.childNodes.length);
    const orig = document.createElement('span');
    orig.className = 'psp-sq-orig';
    try { range.surroundContents(orig); } catch (e) { /* text is split across elements: leave it visible */ }
  }

  function decorate(d, ranks, colors) {
    if (!document.getElementById('psp-sq-css')) {
      const st = document.createElement('style');
      st.id = 'psp-sq-css';
      st.textContent = PAGE_CSS;
      document.head.appendChild(st);
    }
    const live = new Set();
    for (const s of d.squads) {
      const rank = ranks.get(s);
      const friend = s.mine || s.people.some((p) => p.friend);
      live.add(s.box);
      s.box.classList.toggle('psp-sq-fbox', friend);
      s.box.classList.toggle('psp-sq-pick', !!rank && !friend);
      s.box.classList.toggle('psp-sq-full', state.openOnly && s.open <= 0);

      let line = lines.get(s.box);
      if (!line) lines.set(s.box, line = pageSpan('psp-sq-line'));
      const mix = [...countBy(s.people, 'div')].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(divAbbr(k))} ${n}`).join(' · ');
      setHtml(line, `<b>${s.people.length}/${s.cap}</b>${filtering() ? ` · <b>${s.people.filter((p) => p.hit).length} match</b>` : ''}` +
        `${rank ? ` · <span class="pick">Pick #${rank}</span>` : ''}<br>${mix}`);
      if (!s.box.contains(line)) s.putLine(line);
      live.add(line);

      for (const p of s.people) {
        const dim = filtering() && !p.hit;
        live.add(p.el);
        p.el.classList.toggle('psp-sq-friend', p.friend);
        p.el.classList.toggle('psp-sq-hit', filtering() && p.hit);
        p.el.classList.toggle('psp-sq-dim', dim);
        if (p.inline) hideInlineMeta(p.el);
        let tag = tags.get(p.el);
        if (!tag) tags.set(p.el, tag = pageSpan('psp-sq-tag'));
        const color = colors.get(p.div);
        if (tag.dataset.color !== color) { tag.dataset.color = color; tag.style.background = color; }
        setAttr(tag, 'title', `${p.div} / ${p.cls === NO_CLASS ? 'no class' : p.cls}`);
        setHtml(tag, esc(divAbbr(p.div)) + (p.cls === NO_CLASS ? '' : `<span class="c">${esc(p.cls)}</span>`));
        const inside = p.el.localName === 'li'; // no element around the name: the tag goes into the list item
        tag.classList.toggle('psp-sq-dim', dim && !inside);
        if (inside ? tag.parentNode !== p.el : !p.el.parentNode.contains(tag)) (inside ? p.el.append(tag) : p.el.after(tag));
        live.add(tag);
      }
    }
    // Leftovers: people who left, squads that went away, markup the site saved and put back
    for (const el of document.querySelectorAll(MARKED)) {
      if (live.has(el)) continue;
      if (el.matches('.psp-sq-tag, .psp-sq-line')) el.remove();
      else el.classList.remove(...MARKS, ...BOX_MARKS);
    }
  }

  // ---------- Panel ----------
  const PANEL_CSS = `
  .sum{color:#4b5563}
  .sum b,.focus b{color:#111827}
  #friends{width:240px;max-width:100%}
  .reset{margin-left:auto}
  .alert{margin-top:8px;padding:6px 10px;border-radius:4px;background:#dcfce7;color:#14532d;font-weight:600}
  .row{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:8px}
  .lab{color:var(--muted);margin-right:2px;min-width:52px}
  .row>div{display:contents}
  .chip{display:inline-flex;align-items:center;gap:5px}
  .chip i{display:inline-block;width:9px;height:9px;border-radius:2px}
  .chip.on i{box-shadow:0 0 0 1px #fff}
  .chip small{color:var(--muted)}
  .chip.on small{color:#dbeafe}
  .seg .btn.on{background:#15803d;border-color:#15803d;color:#fff}
  .focus{margin-top:8px;color:#374151}
  .scroll{overflow-x:auto;margin-top:10px}
  h4{margin:0 0 4px;font-size:12px;color:#374151}
  table{border-collapse:collapse;font-size:12px;width:100%}
  th{padding:3px 6px}
  td{padding:1px 6px}
  th,td{border-bottom:1px solid #eef1f5;text-align:center;white-space:nowrap}
  th{color:var(--muted);font-weight:600}
  .l{text-align:left}
  td.l{cursor:pointer}
  .jump,.eye{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer;text-align:left}
  .jump:hover{text-decoration:underline}
  tr.sq:hover td{background:var(--soft)}
  tr.sq.fr td{background:#eff6ff}
  tr.sq.pk td{background:#f0fdf4}
  .pk-badge{color:#15803d;font-weight:700}
  .grp{color:var(--muted);font-size:11px}
  .eye{padding:0 4px;font-size:13px;line-height:24px;opacity:.55;filter:grayscale(1)}
  .eye.on{opacity:1;filter:none}
  table:not(.flt) .m{display:none}
  .stack{display:flex;height:10px;border-radius:2px;overflow:hidden;min-width:110px;background:#f1f5f9}
  .stack i{display:block;height:100%}
  @media (pointer:coarse){.eye,.jump{min-width:32px;min-height:32px}}
  `;

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.className = 'notranslate';
  host.setAttribute('translate', 'no');
  const ui = host.attachShadow({ mode: 'open' });
  ui.innerHTML = `<style>${UI_BASE_CSS}${PANEL_CSS}</style><div class="panel wrap">
    <div class="bar">
      <span class="brand">PS+ ${REGISTER ? 'Squads' : 'Squadding'}</span>
      <span class="sum" id="sum"></span>
      <label title="Names or name fragments, comma separated. Include yourself.">Friends <input type="text" id="friends" placeholder="e.g. Zheng, Smith" autocomplete="off" spellcheck="false"></label>
      <label><input type="checkbox" id="openonly"> Only squads with open slots</label>
      <button type="button" class="btn reset" id="reset" title="Clear the Division / Class highlight">Reset</button>
      <button type="button" class="btn toggle" id="toggle" aria-controls="body"></button>
    </div>
    <div id="alert" role="status"></div>
    <div id="body">
      <div class="row" role="group" aria-label="Division"><span class="lab">Division</span><div id="divs"></div></div>
      <div class="row" role="group" aria-label="Class"><span class="lab">Class</span><div id="clss"></div></div>
      <div class="focus" id="focus"><b id="target"></b>: <span id="hits"></span> shooters in this match. Suggest squads with
        <span class="seg" role="group" aria-label="Suggest squads with"><button type="button" class="btn" data-mode="similar">similar class</button>
        <button type="button" class="btn" data-mode="stronger">stronger shooters</button></span>
        <span id="nofit"> · no squad with open slots fits</span></div>
      <div class="note" id="hint">Pick a Division and / or Class below to see the competition and get squad suggestions.</div>
      <div class="scroll"><h4 id="cap">Squads</h4>
        <table id="table" aria-labelledby="cap"><thead><tr><th aria-label="Watch"></th><th class="l">Squad</th><th>Filled</th><th>Division mix</th><th>Class mix</th><th class="m">Match</th></tr></thead><tbody id="rows"></tbody></table></div>
      <div class="note">Tags after names = Division | Class. ★ = you / a friend. #1–#3 = suggested squads (green, per group). 👁 = watch a full squad; the tab title and this panel tell you when a slot opens (keep this tab open). Data comes from this page.</div>
    </div></div>`;
  const $ = (id) => ui.getElementById(id);
  const [sumEl, friendsEl, openEl, toggleEl, alertEl, bodyEl, focusEl, hintEl, targetEl, hitsEl, noFitEl, tableEl] =
    ['sum', 'friends', 'openonly', 'toggle', 'alert', 'body', 'focus', 'hint', 'target', 'hits', 'nofit', 'table'].map($);
  const modeEls = [...ui.querySelectorAll('[data-mode]')];

  const press = (el, on) => { el.classList.toggle('on', on); setAttr(el, 'aria-pressed', String(on)); };

  const chipList = (id, kind) => keyedList($(id), (c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.k = kind;
    b.dataset.v = c.key;
    return b;
  }, (b, c) => {
    setHtml(b, `<i style="background:${c.color}"></i>${esc(c.text)} <small>${c.n}</small>`);
    press(b, state[kind] === c.key);
  });
  const updateDivs = chipList('divs', 'div');
  const updateClasses = chipList('clss', 'cls');

  const updateRows = keyedList($('rows'), (r) => {
    const tr = document.createElement('tr');
    tr.className = 'sq';
    tr.dataset.key = r.key;
    tr.innerHTML = '<td><button type="button" class="eye">👁</button></td><td class="l"><button type="button" class="jump"></button></td>' +
      '<td></td><td><div class="stack" role="img"></div></td><td><div class="stack" role="img"></div></td><td class="m"><b></b></td>';
    return tr;
  }, (tr, { s, rank, watched, divs, classes }) => {
    const [eyeTd, nameTd, fillTd, divTd, clsTd, hitTd] = tr.cells;
    const eye = eyeTd.firstChild;
    const jump = nameTd.firstChild;
    const friends = s.people.filter((p) => p.friend).map((p) => p.name);
    tr.classList.toggle('fr', s.mine || !!friends.length);
    tr.classList.toggle('pk', !!rank && !s.mine && !friends.length);
    press(eye, watched);
    setAttr(eye, 'aria-label', `Watch ${alertName(s)}`);
    setAttr(eye, 'title', watched ? 'Stop watching' : 'Watch: alert when a slot opens (keep this tab open)');
    setAttr(jump, 'title', friends.join(', ') || 'Click to jump to this squad');
    setHtml(jump, `${esc(s.label)}${s.group ? ` <small class="grp">${esc(s.group)}</small>` : ''}${s.mine ? ' ★ you' : friends.length ? ' ★' : ''}` +
      `${rank ? ` <span class="pk-badge">#${rank}</span>` : ''}`);
    setText(fillTd, `${s.people.length}/${s.cap}`);
    stack(divTd.firstChild, countBy(s.people, 'div'), divs);
    stack(clsTd.firstChild, countBy(s.people, 'cls'), classes);
    setText(hitTd.firstChild, String((filtering() && s.people.filter((p) => p.hit).length) || ''));
  });

  function stack(el, counts, chips) {
    const parts = chips.filter((c) => counts.get(c.key));
    const total = parts.reduce((n, c) => n + counts.get(c.key), 0);
    setAttr(el, 'aria-label', parts.map((c) => `${c.text} ${counts.get(c.key)}`).join(', ') || 'Empty');
    setHtml(el, parts.map((c) => `<i style="width:${(counts.get(c.key) / total) * 100}%;background:${c.color}" title="${esc(c.key)}: ${counts.get(c.key)}"></i>`).join(''));
  }

  // Division: most shooters first; Class: strongest first. A picked value stays visible when nobody is left in it.
  function chipData(people) {
    const count = (prop) => {
      const m = countBy(people, prop);
      if (state[prop] && !m.has(state[prop])) m.set(state[prop], 0);
      return [...m];
    };
    return {
      divs: count('div').sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([key, n], i) => ({ key, n, text: key, color: DIV_COLORS[i % DIV_COLORS.length] })),
      classes: count('cls').sort((a, b) => classRank(a[0]) - classRank(b[0]) || a[0].localeCompare(b[0]))
        .map(([key, n]) => ({ key, n, text: className(key), color: classColor(key) })),
    };
  }

  function renderPanel(d, ranks, alerts, watched, { divs, classes }) {
    const friends = d.people.filter((p) => p.friend).length;
    const open = d.squads.reduce((n, s) => n + s.open, 0);
    setHtml(sumEl, `<b>${d.people.length}</b> shooters · <b>${open}</b> open · <b>${d.squads.length}</b> squads` +
      (friends ? ` · <b>${friends}</b> friend${friends > 1 ? 's' : ''}` : ''));
    setHtml(alertEl, alerts.length
      ? `<div class="alert">● Open slot in watched squad: ${alerts.map((s) => `${esc(alertName(s))} (${s.open})`).join(', ')}</div>` : '');
    if (openEl.checked !== state.openOnly) openEl.checked = state.openOnly;
    setText(toggleEl, state.hide ? 'Show details' : 'Hide details');
    setAttr(toggleEl, 'aria-expanded', String(!state.hide));
    setHidden(bodyEl, state.hide);
    if (state.hide) return;

    updateDivs(divs);
    updateClasses(classes);
    setHidden(focusEl, !filtering());
    setHidden(hintEl, filtering());
    if (filtering()) {
      setText(targetEl, [state.div, state.cls && className(state.cls)].filter(Boolean).join(' / '));
      setText(hitsEl, String(d.people.filter((p) => p.hit).length));
      setHidden(noFitEl, ranks.size > 0);
      modeEls.forEach((b) => press(b, b.dataset.mode === state.mode));
    }
    tableEl.classList.toggle('flt', filtering());
    updateRows(d.squads.filter((s) => !state.openOnly || s.open > 0)
      .map((s) => ({ key: s.key, s, rank: ranks.get(s), watched: watched.has(s), divs, classes })));
  }

  // ---------- Input ----------
  const caret = () => (ui.activeElement === friendsEl ? [friendsEl.selectionStart, friendsEl.selectionEnd] : null);
  function restoreCaret(sel) {
    friendsEl.focus({ preventScroll: true });
    friendsEl.setSelectionRange(...sel);
  }

  function applyFriends() {
    const friends = friendsEl.value.split(/[,，]/).map(squash).filter(Boolean);
    if (friends.join() === state.friends.join()) return;
    state.friends = friends;
    store.set('sqFriends', friends);
    render();
  }
  const showFriends = () => { friendsEl.value = state.friends.join(', '); };
  showFriends();

  const setPref = (prop, key, value) => { state[prop] = value; store.set(key, value); };

  let typing = false;
  friendsEl.addEventListener('focus', () => { typing = true; });
  friendsEl.addEventListener('blur', () => setTimeout(() => { typing = ui.activeElement === friendsEl || (typing && !host.isConnected); })); // not when the site removed us
  friendsEl.addEventListener('input', debounce(applyFriends, 150));
  ui.addEventListener('change', (e) => {
    if (e.target === friendsEl) applyFriends();
    if (e.target === openEl) { setPref('openOnly', 'sqOpenOnly', openEl.checked); render(); }
  });
  ui.addEventListener('click', (e) => {
    const row = e.target.closest('tr.sq');
    const b = e.target.closest('button');
    if (row && e.target.closest('td.l')) {
      const s = current.squads.find((q) => q.key === row.dataset.key);
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (s) s.box.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
      return;
    }
    if (!b) return;
    if (row) toggleWatch(row.dataset.key);
    else if (b.dataset.k) { state[b.dataset.k] = state[b.dataset.k] === b.dataset.v ? null : b.dataset.v; saveView(); }
    else if (b.dataset.mode) setPref('mode', 'sqMode', b.dataset.mode);
    else if (b === toggleEl) setPref('hide', 'sqHide', !state.hide);
    else { state.div = null; state.cls = null; saveView(); } // Reset
    render();
  });

  // ---------- Render ----------
  let current = null; // last parsed page
  let observer = null;

  function render() {
    const d = parse();
    if (!d) return; // squads not there (yet): keep what is shown
    current = d;
    followRenames(d.squads);
    const watched = new Set(state.watch.flatMap((w) => watchTargets(w, d.squads)));
    const alerts = d.squads.filter((s) => watched.has(s) && s.open > 0);
    const ranks = suggest(d.squads);
    const chips = chipData(d.people);
    updateTitle(alerts);
    rememberStart(d);
    if (!host.isConnected) {
      const first = d.squads[0].box;
      (first.closest(REGISTER ? 'form' : '.squadding') || first).before(host);
      if (typing && document.activeElement === document.body) restoreCaret([friendsEl.selectionStart, friendsEl.selectionEnd]); // the site replaced the part we sit in
    }
    const focused = ui.activeElement;
    renderPanel(d, ranks, alerts, watched, chips);
    if (focused && focused !== ui.activeElement && focused.isConnected) focused.focus({ preventScroll: true }); // moved in its list
    decorate(d, ranks, new Map(chips.divs.map((c) => [c.key, c.color])));
    observer.takeRecords(); // our own writes
  }

  // ---------- Follow the page ----------
  const FLOATING = '.tooltip, .popover, .ui-tooltip'; // come and go on hover
  const nearSquad = (el) => !!(el.closest(SQUAD) || el.querySelector(`:scope > ${SQUAD}`));
  function relevant(rec) {
    const at = rec.target.nodeType === 1 ? rec.target : rec.target.parentElement;
    if (!at || at.closest(FLOATING)) return false;
    if (rec.type === 'childList') {
      const nodes = [...rec.addedNodes, ...rec.removedNodes];
      const els = nodes.filter((n) => n.nodeType === 1);
      if (els.length === nodes.length && els.every((n) => n.matches(FLOATING))) return false;
      if (els.some((n) => n === host || n.contains(host) || n.matches(SQUAD) || n.querySelector(SQUAD))) return true;
    }
    return nearSquad(at);
  }

  // Render at once (before the browser paints, and also in a background tab), then at most every 150 ms
  let pause = 0;
  let again = false;
  function refresh() {
    if (pause) { again = true; return; }
    pause = setTimeout(() => { pause = 0; if (again) { again = false; refresh(); } }, 150);
    render();
  }
  observer = new MutationObserver((list) => { if (list.some(relevant)) refresh(); });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...TITLE_ATTRS, 'class'] });

  function reloadPrefs() {
    loadPrefs();
    if (ui.activeElement !== friendsEl) showFriends();
    render();
  }
  window.addEventListener('storage', (e) => { // the match open in another tab
    if (e.storageArea === localStorage && (e.key === null || /^psplus_(sq(?!uad)|me$)/.test(e.key))) reloadPrefs();
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) reloadPrefs(); });

  // The page reloads itself every minute: keep the text and caret of the field being typed in
  window.addEventListener('pagehide', () => {
    applyFriends();
    const sel = caret();
    session.set(DRAFT_KEY, sel && { text: friendsEl.value, sel });
  });

  render();
  const draft = session.get(DRAFT_KEY);
  const nav = performance.getEntriesByType('navigation')[0];
  if (draft && host.isConnected && nav && nav.type === 'reload' && document.activeElement === document.body) {
    friendsEl.value = draft.text;
    restoreCaret(draft.sel);
  }
}
