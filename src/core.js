// ---------- Core: storage, escaping, class order, colors, shared panel CSS ----------
function makeStore(area) {
  return {
    get(key, fallback = null) {
      try {
        const raw = area().getItem('psplus_' + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { area().setItem('psplus_' + key, JSON.stringify(value)); } catch (e) { /* private mode or full */ }
    },
  };
}
const store = makeStore(() => localStorage);
const session = makeStore(() => sessionStorage);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);

const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');

function debounce(fn, ms) {
  let timer = 0;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}

// Match name shared by the squadding page and the results page (carries the start Stage over)
const matchNameKey = (title) => String(title || '')
  .replace(/\s*\|\s*PractiScore.*$/i, '').replace(/\s+squadding\s*$/i, '').replace(/\s+/g, ' ').trim().toLowerCase();

// "I am": name fragments in any order ("zheng nathan"), several names with commas, or a member number
function meMatcher(query) {
  const names = String(query || '').toLowerCase().split(/[,，]/).map((q) => q.trim()).filter(Boolean);
  const test = (name, mem) => {
    const n = name.toLowerCase();
    return names.some((q) => q === String(mem || '').toLowerCase() || q.split(/\s+/).every((w) => n.includes(w)));
  };
  test.exact = (name) => names.includes(name.toLowerCase());
  return test;
}

// Built-in Class order, strongest first. Used when the match does not state its own order.
const CLASS_ORDER = ['GM', 'G', 'M', 'A', 'B', 'C', 'D', 'U', 'DM', 'MA', 'EX', 'SS', 'MM', 'NV', 'NOV', 'UN', 'X'];
const CLASS_TIPS = {
  GM: 'Grandmaster', G: 'Grandmaster', M: 'Master', U: 'Unclassified',
  DM: 'Distinguished Master', MA: 'Master', EX: 'Expert', SS: 'Sharpshooter', MM: 'Marksman', NV: 'Novice', NOV: 'Novice', UN: 'Unclassified',
};
const CLASS_LEVEL = { GM: 7, G: 7, DM: 7, M: 6, MA: 6, A: 5, EX: 5, B: 4, SS: 4, C: 3, MM: 3, D: 2, NV: 2, NOV: 2 };
const normClass = (c) => String(c || '').trim().toUpperCase();
function classRank(c) {
  const k = normClass(c);
  if (!k || k === '—') return 999;
  const i = CLASS_ORDER.indexOf(k);
  return i === -1 ? 500 : i;
}
const isClassToken = (s) => CLASS_ORDER.includes(normClass(s));
const classLevel = (c) => CLASS_LEVEL[normClass(c)];

const DIV_ABBR = {
  'limited optics': 'LO', 'carry optics': 'CO', production: 'PROD', limited: 'LIM', 'limited 10': 'L10',
  open: 'OPEN', pcc: 'PCC', 'pistol caliber carbine': 'PCC', 'single stack': 'SS', revolver: 'REV', 'production optics': 'PO',
  standard: 'STD', classic: 'CLS', modified: 'MOD', 'standard manual': 'SM', 'open semi-auto': 'OSA',
};
// Is it the same Division? Known names in any spelling (CO = Carry Optics); others only by the full name, never by initials
const divKey = (name) => { const d = String(name || '').trim(); return DIV_ABBR[d.toLowerCase()] || d.toUpperCase(); };
function divAbbr(name) {
  const d = String(name || '').trim();
  return DIV_ABBR[d.toLowerCase()] || (d.length <= 5 ? d.toUpperCase() : d.split(/\s+/).map((w) => w[0]).join('').toUpperCase());
}

// White text on any of these is at least 4.5:1
const DIV_COLORS = ['#2563eb', '#15803d', '#b45309', '#9333ea', '#dc2626', '#0e7490', '#be185d', '#4d7c0f', '#4b5563', '#6d28d9'];
const CLASS_COLORS = {
  GM: '#7c2d12', G: '#7c2d12', DM: '#7c2d12', M: '#c2410c', MA: '#c2410c', A: '#2563eb', EX: '#2563eb', B: '#0891b2', SS: '#0891b2',
  C: '#16a34a', MM: '#16a34a', D: '#84cc16', NV: '#84cc16', NOV: '#84cc16', U: '#9ca3af', UN: '#9ca3af', X: '#6b7280',
};
const classColor = (c) => CLASS_COLORS[normClass(c)] || '#cbd5e1';

// Both panels live in a Shadow DOM, so the site's CSS cannot reach them
const UI_BASE_CSS = `
:host{all:initial;display:block;margin:10px 0;clear:both;color-scheme:light;
  --ink:#1f2937;--muted:#4b5563;--line:#d6dbe3;--ctl:#858e9c;--brand:#1d4ed8;--tint:#e8effe;--bar:#93c5fd;--track:#eef2f7;
  --soft:#f8fafc;--hit:#fef9c3;--up:#15803d;--down:#b91c1c;
  --tap:26px}
*{box-sizing:border-box}
[hidden]{display:none !important}
.panel{container-type:inline-size;width:100%;font:13px/1.4 -apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:#fff;border:1px solid var(--line);border-radius:6px;padding:10px 12px;text-align:left}
:focus-visible{outline:2px solid var(--brand);outline-offset:2px}

/* controls */
.btn,.chip{font:inherit;min-height:var(--tap);border:1px solid var(--ctl);background:var(--soft);border-radius:999px;padding:1px 10px;cursor:pointer;color:var(--ink);white-space:nowrap}
input,select{font:inherit;color:var(--ink);background:#fff;min-height:var(--tap);border:1px solid var(--ctl);border-radius:4px;padding:2px 6px}
input[type=text]{width:150px}
input[type=checkbox]{min-height:0;width:15px;height:15px;margin:0;accent-color:var(--brand)}
input.bad{border-color:var(--down)}
label{display:inline-flex;gap:5px;align-items:center;min-height:var(--tap);cursor:pointer}
@media (hover:hover){.btn:not(.on):hover,.chip:not(.on):hover{border-color:var(--brand);color:var(--brand)}}
.bar{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center}
.brand{font-weight:700;color:var(--brand)}
.type{font-size:11px;color:var(--brand);background:var(--tint);border-radius:999px;padding:0 8px}
.type:empty{display:none}
.end{margin-left:auto;display:flex;gap:6px}
.chips{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
#picks{gap:8px 16px}
.chips>span:not(.chips){color:var(--muted);margin-right:2px}
.chip.on,.btn.on{background:var(--brand);border-color:var(--brand);color:#fff}

.note{color:var(--muted);margin:4px 0}
@media (pointer:coarse){
  :host{--tap:34px}
  input[type=text],input[type=number],select{font-size:16px}
  input[type=checkbox]{width:18px;height:18px}
}
`;
