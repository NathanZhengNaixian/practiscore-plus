// ---------- My results: your own results, saved in this browser ----------
// Results pages cannot be read in the background, so a match is saved when you open it.
// Only entries under the name of your PractiScore account are saved (the Dashboard tells us that name);
// "I am" is not used, because it may hold a friend's name. Nobody else's result is ever stored.
const personKey = (name) => String(name || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' '); // any word order
const ACCOUNT = 'account'; // name of the signed-in PractiScore account
const historyKey = () => 'history:' + personKey(store.get(ACCOUNT, '')); // one list per account
// { on, also: other names you register with, matches: { match id: { name, date, type, entries: [...] } } }
function loadHistory() {
  const h = store.get(historyKey(), null);
  const ok = h && typeof h === 'object' && h.matches && typeof h.matches === 'object' && !Array.isArray(h.matches);
  return ok ? { on: h.on !== false, also: String(h.also || ''), matches: h.matches } : { on: true, also: '', matches: {} };
}
const saveHistory = (h) => store.set(historyKey(), h);
const resultsId = (path) => ((String(path).match(/^\/results\/(?:[^/]+\/)?([0-9a-f]{8}-[0-9a-f-]{27})/i) || [])[1] || '').toLowerCase();

// Your entries in one match; several when you shot several Divisions
function myEntries(model, names, members) {
  const keys = new Set(names.map(personKey).filter((k) => k.includes(' '))); // first and last name, so no guessing
  const group = (list, s, div) => list.filter((x) => !x.dq && (!div || x.div === s.div)).length;
  const people = [...model.rows[0].keys()].map((id) => model.shooters.get(id));
  return people.filter((s) => keys.has(personKey(s.name)) || (s.mem && members.has(s.mem.toLowerCase())))
    .map((s) => {
      const r = model.rows[0].get(s.id);
      const sum = { A: 0, C: 0, D: 0, M: 0, NS: 0, Proc: 0 };
      const stages = [];
      model.stages.forEach((st) => {
        const x = model.rows[st.level].get(s.id);
        if (!x || !x.shot) return;
        Object.keys(sum).forEach((k) => { sum[k] += x.hits[k]; });
        stages.push({ n: st.n, name: st.name, code: st.code, pct: x.pctDiv, hf: x.hf, result: x.resAll });
      });
      return {
        div: s.div, cls: s.cls, mem: s.mem, dq: s.dq, rank: r.rankDiv, of: group(people, s, true), pct: r.pctDiv,
        rankAll: r.rankAll, ofAll: group(people, s, false), pctAll: r.pctAll, result: r.resAll, hits: sum, stages,
      };
    })
    .filter((e) => e.dq || e.stages.length);
}

function saveMyResults(model, def) {
  const name = String(store.get(ACCOUNT, '') || '');
  const h = loadHistory();
  const id = resultsId(location.pathname);
  if (!h.on || !name || !id || !model.stages.length) return;
  const members = new Set(Object.values(h.matches).flatMap((m) => (m.entries || []).map((e) => String(e.mem || '').toLowerCase())).filter((x) => /\d{3}/.test(x)));
  const entries = myEntries(model, [name, ...h.also.split(/[,，]/)], members);
  if (!entries.length) return;
  const match = { name: String(def.match_name || ''), date: String(def.match_date || '').slice(0, 10), type: model.type, entries };
  if (JSON.stringify(h.matches[id]) === JSON.stringify(match)) return;
  h.matches[id] = match;
  saveHistory(h);
}

function historyCsv(h) {
  const cell = (v) => {
    let s = v == null ? '' : String(v);
    if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = `'${s}`; // a match name must not become a formula
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ['Date', 'Match', 'Type', 'Division', 'Class', 'Division rank', 'Division shooters', 'Division %', 'Overall rank', 'Overall shooters', 'Overall %', 'Result', 'A', 'C', 'D', 'M', 'NS', 'Proc', 'DQ'];
  const rows = historyList(h).flatMap(([, m]) => m.entries.map((e) => [m.date, m.name, m.type, e.div, e.cls, e.rank, e.of, e.pct, e.rankAll, e.ofAll, e.pctAll, e.result,
    ...['A', 'C', 'D', 'M', 'NS', 'Proc'].map((k) => (e.hits || {})[k]), e.dq ? 'yes' : '']));
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
const historyList = (h) => Object.entries(h.matches).filter(([, m]) => m && Array.isArray(m.entries)).sort((a, b) => String(b[1].date).localeCompare(String(a[1].date)));

const downloadText = (name, type, text) => downloadBlob(name, new Blob([text], { type }));
function downloadBlob(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
