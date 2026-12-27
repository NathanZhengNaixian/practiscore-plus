// ---------- Result card: one match of one shooter as a picture ----------
// Everything on it is from the page. The picture is drawn here and goes only where the user puts it.
function cardData(model, def, id) {
  const s = model.shooters.get(id);
  const m = model.rows[0] && model.rows[0].get(id);
  if (!s || s.dq || !m || !model.stages.length || !rankOf(m, s.div) || !(pctOf(m, s.div) > 0)) return null;
  const field = [...model.rows[0].values()].filter((r) => !model.shooters.get(r.id).dq);
  const own = field.filter((r) => inScope(model.shooters.get(r.id), { div: s.div }));
  const peers = own.filter((r) => model.shooters.get(r.id).cls === s.cls);
  const rank = rankOf(m, s.div);
  const places = [{ rank, of: own.length, label: s.div || 'overall' }];
  if (s.cls && peers.length < own.length) places.push({ rank: 1 + peers.filter((r) => rankOf(r, s.div) && rankOf(r, s.div) < rank).length, of: peers.length, label: `Class ${s.cls}` });
  if (own.length < field.length && m.rankAll) places.push({ rank: m.rankAll, of: field.length, label: 'overall' });
  const hits = { A: 0, B: 0, C: 0, D: 0, M: 0, NS: 0, NPM: 0, Proc: 0 };
  const stages = model.stages.filter((st) => !st.chrono && [...model.rows[st.level].values()].some((r) => r.shot)).map((st) => {
    const r = model.rows[st.level].get(id);
    if (r) Object.keys(hits).forEach((k) => { hits[k] += r.hits[k]; });
    return { label: `S${st.n}`, pct: stagePct(model, id, st.level, s.div) };
  });
  const facts = Object.keys(hits).filter((k) => hits[k] > 0).map((k) => `${k} ${hits[k]}`);
  if (model.lower) facts.push(`${resOf(m, s.div).toFixed(2)} s`, ...(m.extra ? [m.extra] : []));
  else if (m.time > 0) facts.push(`${m.time.toFixed(2)} s`);
  return {
    match: String((def && def.match_name) || '').replace(/\s+/g, ' ').trim(), date: String((def && def.match_date) || '').slice(0, 10),
    name: s.name, group: [s.div, s.cls && `Class ${s.cls}`].filter(Boolean).join(' · '), pct: pctOf(m, s.div), places, stages, facts: facts.join('  ·  '),
  };
}

const cardText = (c) => `${c.name}, ${c.match}: ${c.pct.toFixed(2)}%, ${c.places.map((p) => `${ordinal(p.rank)} of ${p.of} ${p.label}`).join(', ')}`;
const cardFile = (c) => `${[c.date, c.match, c.name].filter(Boolean).join(' ').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)}.png`;

function drawCard(canvas, c) {
  const W = 640;
  const PAD = 28;
  const IN = W - 2 * PAD;
  const ctx = canvas.getContext('2d');
  const font = (size, weight = 400) => { ctx.font = `${weight} ${size}px -apple-system,"Segoe UI",Roboto,sans-serif`; };
  const cut = (text, width) => { // too long: end with …
    if (ctx.measureText(text).width <= width) return text;
    let t = [...text];
    while (t.length && ctx.measureText(`${t.join('')}…`).width > width) t = t.slice(0, -1);
    return `${t.join('').trimEnd()}…`;
  };
  font(18, 600);
  const lines = []; // match name on at most two lines
  c.match.split(' ').forEach((w) => {
    const last = lines[lines.length - 1];
    if (last !== undefined && (lines.length === 2 || ctx.measureText(`${last} ${w}`).width <= IN)) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  });

  const top = 40 + lines.length * 24;
  const H = top + 390;
  canvas.width = W * 2; // sharp on every screen
  canvas.height = H * 2;
  ctx.scale(2, 2);
  const put = (text, x, y, color, align = 'left') => { ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(text, x, y); };
  const [INK, MUTED, BRAND] = ['#1f2937', '#4b5563', '#1d4ed8'];
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = BRAND;
  ctx.fillRect(0, 0, W, 6);

  font(18, 600);
  lines.forEach((t, i) => put(cut(t, IN), PAD, 44 + i * 24, INK));
  font(13);
  put(c.date, PAD, top + 6, MUTED);
  font(26, 700);
  put(cut(c.name, IN), PAD, top + 50, INK);
  font(14);
  put(cut(c.group, IN), PAD, top + 72, MUTED);

  const stats = [[`${c.pct.toFixed(2)}%`, `of ${c.places[0].label} winner`]].concat(c.places.map((p) => [ordinal(p.rank), `of ${p.of} ${p.label}`]));
  const col = IN / stats.length;
  stats.forEach(([big, small], i) => {
    font(30, 700);
    put(big, PAD + i * col, top + 124, i ? INK : BRAND);
    font(12);
    put(cut(small, col - 10), PAD + i * col, top + 143, MUTED);
  });

  // Stage %: one bar per Stage. Tight: whole numbers, then no numbers and fewer labels
  const base = top + 300;
  const tall = 110;
  const step = Math.min(100, IN / c.stages.length);
  const bar = Math.max(3, step - Math.min(10, step * 0.25));
  const every = Math.ceil(26 / step);
  c.stages.forEach((st, i) => {
    const x = PAD + i * step;
    const mid = x + bar / 2;
    ctx.fillStyle = '#eef2f7';
    ctx.fillRect(x, base - tall, bar, tall);
    const h = (tall * Math.min(100, st.pct || 0)) / 100;
    ctx.fillStyle = '#93c5fd';
    ctx.fillRect(x, base - h, bar, h);
    ctx.fillStyle = BRAND;
    if (h > 2) ctx.fillRect(x, base - h, bar, 2);
    font(step >= 36 ? 12 : 11, 600);
    if (step >= 22) put(st.pct === null ? '—' : st.pct.toFixed(step >= 36 ? 1 : 0), mid, base - tall - 6, INK, 'center');
    font(11);
    if (i % every === 0) put(st.label, mid, base + 16, MUTED, 'center');
  });

  font(13, 600);
  put(cut(c.facts, IN), PAD, base + 48, INK);
  font(11);
  put('Stage bars: % of the Stage winner', PAD, H - 18, MUTED);
  put('PractiScore Plus', W - PAD, H - 18, MUTED, 'right');
}
