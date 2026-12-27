'use strict';
/* Local stand-in for the site. Listens on 127.0.0.1 only; no dependencies besides ./node_modules dist files.
 *   node server.js [port]
 *   const { start } = require('./server'); const s = await start(0); s.url; s.hits; await s.close();
 * Paths:
 *   /results/all/<sport>-<shooters>-<stages>[-<squads>][-let]    "-let" declares the page globals with let instead of var
 *   /demo-match/squadding[?sport=idpa][&tooltip=1][&reload=1]
 *   /demo-match/shooter/abc[?sport=idpa]
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { makeMatch, makeSquadding, SPORTS } = require('./fixtures');

const NM = path.join(__dirname, '..', 'node_modules');
const LIB = {
  'jquery.min.js': 'jquery/dist/jquery.min.js',
  'jquery.dataTables.min.js': 'datatables.net/js/jquery.dataTables.min.js',
  'dataTables.fixedColumns.min.js': 'datatables.net-fixedcolumns/js/dataTables.fixedColumns.min.js',
  'jquery.dataTables.min.css': 'datatables.net-dt/css/jquery.dataTables.min.css',
  'fixedColumns.dataTables.min.css': 'datatables.net-fixedcolumns-dt/css/fixedColumns.dataTables.min.css',
};
const SITE_CSS = `
*{box-sizing:border-box}html{font-size:10px}
body{margin:0;font:14px/1.42857143 "Helvetica Neue",Helvetica,Arial,sans-serif;color:#333;background:#fff}
a{color:#337ab7;text-decoration:none;cursor:pointer}h4{font-size:18px;margin:10px 0;font-weight:500;line-height:1.1}small{font-size:75%;color:#777}
.navbar{background:#222;color:#ddd;padding:12px 15px;margin-bottom:20px}.container-fluid{padding:0 15px}
.panel{border:1px solid #ddd;border-radius:4px;margin-bottom:20px}.panel-heading{padding:10px 15px;background:#f5f5f5;border-bottom:1px solid #ddd}.panel-body{padding:15px}
.form-control{height:34px;padding:6px 12px;font-size:14px;border:1px solid #ccc;border-radius:4px;background:#fff;max-width:320px}
table{border-spacing:0;border-collapse:collapse}
.table{width:100%;margin-bottom:20px}.table>thead>tr>th,.table>tbody>tr>td{padding:8px;line-height:1.42857143;border:1px solid #ddd;text-align:left;white-space:nowrap}
.table-striped>tbody>tr:nth-of-type(odd){background:#f9f9f9}
.badge{display:inline-block;padding:3px 7px;font-size:12px;font-weight:700;line-height:1;color:#fff;background:#777;border-radius:10px}
.squadBox{float:left;width:210px;min-height:330px;padding:8px;margin:0 8px 8px 0;border:1px solid #ddd;border-radius:4px}.squadBox .clearable{display:block}
.clearfix::after{content:"";display:table;clear:both}
.pull-left{float:left;margin-right:20px;width:340px}.alert{padding:12px;margin-bottom:12px;border:1px solid #ddd;border-radius:4px;background:#fcf8e3}.alert-success{background:#dff0d8;border-color:#d6e9c6}
.radio{display:block;padding-left:20px;position:relative}.radio input{position:absolute;left:0}.help-block{display:block;color:#737373;margin:5px 0}.squadList ul{margin:0;padding-left:18px}
`;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// The real page embeds the data as escaped JSON strings: JSON.parse("{\"match_cls\":[\"U\",...]}")
const jsStr = (v) => JSON.stringify(JSON.stringify(v)).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');

const cache = new Map();
const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };

function parseSpec(spec) { // "uspsa-80-6", "uspsa-80-6-8", "idpa-40-5-let"
  const m = spec.match(/^([a-z]+)-(\d+)-(\d+)(?:-(\d+))?(-let)?$/);
  if (!m || !SPORTS[m[1]] || +m[2] < 12 || +m[2] > 2000 || +m[3] < 1 || +m[3] > 40) return null;
  return { sport: m[1], shooters: +m[2], stages: +m[3], squads: m[4] ? +m[4] : undefined, decl: m[5] ? 'let' : 'var' };
}
const getMatch = (spec) => { const p = parseSpec(spec); return p && memo('m:' + spec, () => makeMatch(p)); };
function resultsPage(spec) {
  const p = parseSpec(spec);
  if (!p) return null;
  return memo('p:' + spec, () => {
    const m = getMatch(spec);
    const tpl = fs.readFileSync(path.join(__dirname, 'site', 'results.html'), 'utf8');
    const data = ['matchDef', 'scores', 'results'].map((k) => `${p.decl} ${k} = JSON.parse(${jsStr(m[k])});`).join('\n');
    const vals = { TITLE: esc(m.matchDef.match_name), LABEL: SPORTS[p.sport].label, DATA: data };
    return tpl.replace(/%%(TITLE|LABEL|DATA)%%/g, (_, k) => vals[k]);
  });
}

const page = (title, body) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><link rel="stylesheet" href="/lib/site.css"></head><body><nav class="navbar">Local test page</nav><div class="container-fluid">${body}</div></body></html>`;
const getSquads = (sport) => memo('s:' + sport, () => makeSquadding({ sport }));

function squaddingPage(sport, q) {
  const d = getSquads(sport);
  const at = q.get('tooltip') ? 'title="" data-original-title' : 'title'; // Bootstrap moves title there once tooltips are initialised
  const box = (s) => `<div class="squadBox"><strong>${esc(s.label)}</strong>` +
    s.people.map((p) => `<span class="clearable"><span ${at}="${esc(p.title)}">${esc(p.name)}</span></span>`).join('') +
    '<span class="clearable"><span>Empty</span></span>'.repeat(s.cap - s.people.length) + '</div>';
  const inner = d.squads.map(box).join('');
  return page(`${d.title} Squadding | PractiScore`, `<h4>${esc(d.title)}</h4><div class="squadding clearfix">${inner}</div>
<script>
/* test aids: what the site does after somebody (un)squads */
window.siteRerender = function () { var s = document.querySelector('.squadding'); s.innerHTML = window.__squadHtml; };
window.siteOpenSlot = function (i) { var t = document.createElement('div'); t.innerHTML = window.__squadHtml; var b = t.querySelectorAll('.squadBox')[i]; var c = b.querySelector('.clearable'); c.innerHTML = '<span>Empty</span>'; window.__squadHtml = t.innerHTML; window.siteRerender(); };
window.__squadHtml = document.querySelector('.squadding').innerHTML;
${q.get('reload') ? 'setTimeout(function () { location.reload(); }, 60000);' : ''}
</script>`);
}
function registerPage(sport) {
  const d = getSquads(sport);
  const groups = [...new Set(d.squads.map((s) => s.group))];
  const html = groups.map((g) => `<div class="pull-left"><h4>${esc(g)}</h4>${d.squads.filter((s) => s.group === g).map((s) => `<div class="alert${s.mine ? ' alert-success' : ''}">
  <label class="radio"><input type="radio" name="squad" value="${s.n}"${s.mine ? ' checked' : ''}> ${esc(s.label)}
    <span class="help-block">${s.cap - s.people.length} open spot(s)</span><span class="saved">${s.mine ? 'Saved' : ''}</span>
    <div class="squadList"><ul>${s.people.map((p) => `<li><span>${esc(p.text)}</span></li>`).join('')}</ul></div></label></div>`).join('')}</div>`).join('');
  return page('Registration | PractiScore', `<h4>Your registration</h4><form onsubmit="return false" class="clearfix">${html}</form>
<script>
window.__radioClicks = 0; // a userscript must never change this
document.querySelectorAll('input[name=squad]').forEach(function (r) { ['click', 'change'].forEach(function (t) { r.addEventListener(t, function () { window.__radioClicks++; }); }); });
</script>`);
}

function start(port = 0) {
  const hits = []; // every page request: { path, search, dest }
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (code, type, body, extra) => { res.writeHead(code, Object.assign({ 'content-type': type, 'cache-control': 'no-store' }, extra)); res.end(body); };
    const html = (b) => (b ? send(200, 'text/html; charset=utf-8', b) : send(404, 'text/plain', 'not found'));
    try {
      const p = u.pathname;
      if (p.startsWith('/lib/')) {
        const f = p.slice(5);
        if (f === 'site.css') return send(200, 'text/css', SITE_CSS);
        if (!Object.prototype.hasOwnProperty.call(LIB, f)) return send(404, 'text/plain', 'not found');
        return send(200, f.endsWith('.css') ? 'text/css' : 'text/javascript', memo('l:' + f, () => fs.readFileSync(path.join(NM, LIB[f]))), { 'cache-control': 'max-age=3600' });
      }
      if (p === '/favicon.ico') return send(204, 'image/x-icon', '');
      hits.push({ path: p, search: u.search, dest: req.headers['sec-fetch-dest'] || '' });
      const sport = SPORTS[u.searchParams.get('sport')] ? u.searchParams.get('sport') : 'uspsa';
      let m;
      if ((m = p.match(/^\/results\/all\/([^/]+)\/?$/))) return html(resultsPage(m[1]));
      const real = p.match(/^\/results\/(?:new|all)\/00000000-0000-4000-8000-00000000000(\d)$/); // real-looking match ids
      if (real) return html(resultsPage(['uspsa-80-6', 'timeplus-40-5', 'scsa-40-5'][real[1]]));
      const entry = p.match(/^\/dash-match\/shooter\/(\w+)$/); // registration pages behind the dashboard
      if (entry) {
        const e = { a: ['Production', 'B', 'Squad Sunday 11:30 11'], b: ['Limited Optics', 'U', 'Squad Sunday 1:00 12'], c: ['Production', '', 'Squad 3 - Start Stage 5'], x: ['<img src=x onerror=window.__xss=1>', 'A', ''], none: ['', '', ''] }[entry[1]];
        if (!e) { res.writeHead(500); return res.end('error'); }
        return setTimeout(() => html(`<script>window.__ran=1</script><dl class="dl-horizontal"><dt>Name:</dt><dd>Ann Example</dd><dt>Email:</dt><dd>ann@example.test</dd><dt>Division</dt><dd>${esc(e[0])}</dd><dt>Class</dt><dd>${e[1]}</dd></dl>
          <p>Type: USPSA Location: Demo Range Match starts: Saturday, January 02, 2027 @ 8:30 AM Match ends: Sunday, January 03, 2027 @ 4:00 PM</p><form>${e[2] ? `<div class="alert alert-success"><label class="radio"><input type="radio" name="squad"> ${e[2]} <span class="help-block"> 1 open spot </span><div class="squadList"><ul><li><span>Bob Example - Open / A</span></li></ul></div></label></div>` : entry[1] === 'x' ? '<div class="alert"><label class="radio"><input type="radio" name="squad"> Squad 1</label></div>' : ''}</form>`), entry[1] === 'a' ? 200 : 0);
      }
      if (/^\/dashboard(\/home)?$/.test(p)) {
        const row = (k) => `<tr><td><a href="/dash-match/shooter/${k} "> ${k === 'c' ? 'A Much Longer Demo Match Name' : 'Demo Match'}</a></td><td>Match</td><td>2027-01-02</td></tr>`;
        const panel = (h, ks) => `<div class="panel panel-default"><div class="panel-heading">${h}</div><div class="panel-body"><div class="table-responsive"><table class="table table-striped"><tbody><tr><th>Event Name</th><th>Type</th><th>Date</th></tr>${ks.map(row).join('')}</tbody></table></div></div></div>`;
        return html(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(u.searchParams.get('as') || 'Ann Example')} | Dashboard | PractiScore</title><style>${SITE_CSS}@media(max-width:767px){.table-responsive{overflow-x:auto}.table-responsive td,.table-responsive th{white-space:nowrap}}</style>` + panel('Upcoming Events', ['a', 'b', 'c', 'x', 'none', 'broken']) + `<div class="panel panel-default"><div class="panel-heading"><h4>Recent Events</h4></div><div class="panel-body"><table class="table table-striped"><tbody><tr><th>Name</th><th>Date</th></tr>${[0, 1, 2].map((n) => `<tr><td><a href="/results/new/00000000-0000-4000-8000-00000000000${n}">Recent Match ${n}</a></td><td>2026-12-0${n + 1}</td></tr>`).join('')}</tbody></table></div></div>`);
      }
      if (/^\/demo-match\/squadding\/?$/.test(p)) return html(squaddingPage(sport, u.searchParams));
      if (/^\/demo-match\/shooter\/[^/]+\/?$/.test(p)) return html(registerPage(sport));
      if (p === '/') return html(page('Test index', '<ul>' + Object.keys(SPORTS).map((s) => `<li><a href="/results/all/${s}-80-6">${s} 80x6</a></li>`).join('') +
        ['/results/all/uspsa-300-12', '/demo-match/squadding', '/demo-match/squadding?sport=idpa', '/demo-match/shooter/abc', '/demo-match/shooter/abc?sport=idpa'].map((x) => `<li><a href="${x}">${x}</a></li>`).join('') + '</ul>'));
      return html(null);
    } catch (e) { send(500, 'text/plain', String(e && e.stack)); }
  });
  return new Promise((ok, bad) => {
    srv.on('error', bad);
    srv.listen(port, '127.0.0.1', () => ok({ port: srv.address().port, url: `http://127.0.0.1:${srv.address().port}`, hits,
      close: () => new Promise((r) => { srv.closeAllConnections(); srv.close(r); }) }));
  });
}
module.exports = { start, getMatch, getSquads, parseSpec };
if (require.main === module) start(+(process.argv[2] || 8099)).then((s) => console.log('listening on ' + s.url), (e) => { console.error(e.message); process.exit(1); });
