// ---------- Results panel CSS ----------
const RESULTS_CSS = `
/* % range: margin keeps the handles off "%" and the value */
.range{display:flex;align-items:center;gap:4px}
.range .trk{position:relative;width:180px;height:26px;margin:0 10px;touch-action:pan-y;cursor:pointer}
.range .trk::before,.range .fill{content:"";position:absolute;top:11px;height:4px;border-radius:2px}
.range .trk::before{left:0;right:0;background:var(--ctl)}
.range .fill{background:var(--brand)}
.range .th{position:absolute;top:4px;width:18px;height:18px;margin-left:-9px;border-radius:50%;background:#fff;border:2px solid var(--brand);cursor:grab}
.range .th::after{content:"";position:absolute;inset:-6px}
.range .th:focus-visible{outline-offset:1px;z-index:3}
.range.top .lo{z-index:2}
.range .val{min-width:78px;color:var(--muted);font-variant-numeric:tabular-nums}
.range.on .val{color:var(--brand);font-weight:600}

/* tabs + scope */
.tabs{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:10px 0 8px;border-top:1px solid var(--line);padding-top:8px}
.tabs [role=tablist]{display:flex;gap:6px}
.tabs .btn{border-radius:4px}
.scope{margin-left:auto;color:var(--ink);font-size:12px;font-weight:600}
.scope small{font-size:12px;font-weight:400;color:var(--muted)}
.ctl{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;margin:4px 0;color:var(--muted)}
.ctl select{max-width:240px}
.legend{display:flex;flex-wrap:wrap;gap:4px 12px;margin:2px 0 6px;color:var(--muted);font-size:12px}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}
.legend svg{width:24px;height:8px;margin-right:5px;vertical-align:1px}

/* Rank + hits */
.row{display:grid;grid-template-columns:28px 210px minmax(140px,1fr) minmax(180px,1fr);gap:2px 8px;align-items:center;padding:2px 4px;border-radius:4px}
.row.nohits{grid-template-columns:28px 210px minmax(140px,1fr) 150px}
.row.me{background:var(--hit);box-shadow:inset 3px 0 var(--brand)}
.row .r{color:var(--muted);text-align:right;font-variant-numeric:tabular-nums}
.row .n{display:flex;align-items:baseline;gap:6px;min-width:0}
.row .nn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row .n small{flex:none;font-size:11px;color:var(--muted)}
.pb{position:relative;display:block;height:18px;background:var(--track);border-radius:3px;overflow:hidden}
.pb u{position:absolute;inset:0 auto 0 0;background:var(--bar);box-shadow:inset 0 -2px var(--brand)}
.pb b{position:relative;display:block;line-height:16px;white-space:nowrap;padding-left:6px;font-weight:600;color:var(--ink);font-variant-numeric:tabular-nums}
.hb{display:flex;gap:1px;height:10px;border-radius:3px;overflow:hidden}
.hb i{display:block;height:100%;min-width:2px}
.hs{color:var(--muted);font-size:11px}
#more{margin-top:6px}
.slim{display:none}

/* Stage heat map: the box scrolls both ways, header / names / average stay put */
.scroll{overflow-x:auto}
.hscroll{overflow:auto;max-height:min(70vh,620px);width:fit-content;max-width:100%;border:1px solid var(--line);border-radius:4px}
table.heat{border-collapse:separate;border-spacing:0;font-size:12px;font-variant-numeric:tabular-nums}
.heat th,.heat td{padding:3px 6px;border:0 solid #e5e7eb;border-width:0 1px 1px 0;text-align:right;white-space:nowrap}
.heat thead th{position:sticky;top:0;z-index:2;background:#f3f4f6;font-weight:600;text-align:center}
.heat .nm{position:sticky;left:0;z-index:1;padding-block:0;background:#fff;text-align:left;font-weight:400;border-right-color:var(--ctl)}
.heat thead .nm,.heat tfoot .nm{z-index:3;background:#f3f4f6;font-weight:600}
.heat tfoot th,.heat tfoot td{position:sticky;bottom:0;z-index:2;background:#f3f4f6;font-weight:600;border-top-width:1px}
.heat tr.me .nm{background:var(--hit);font-weight:600;box-shadow:inset 3px 0 var(--brand)}
.heat .mk{display:inline-block;width:11px;font-style:normal;font-size:9px;text-align:right}
.nmb{display:block;width:100%;min-height:24px;padding:0;border:0;border-radius:2px;font:inherit;color:inherit;cursor:pointer;background:none;text-align:left;overflow:hidden;text-overflow:ellipsis}
@media (hover:hover){.nmb:hover{text-decoration:underline}}
.nmb:focus-visible{outline-offset:-2px}

/* Personal trend: the svg is drawn at its real width, never scaled */
.chart svg{display:block;max-width:100%}
.chart text{font-size:11px;fill:var(--muted)}
.chart text.v{font-weight:600;fill:var(--ink);paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round}

.chart text.p{font-weight:600;fill:var(--ink)}
.say{margin:3px 0;color:var(--ink)}

/* Result card: shown at half its real size */
.card{margin:8px 0}
.card canvas{display:block;width:100%;max-width:480px;border:1px solid var(--line);border-radius:4px}

/* What if */
.wi-grid{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;align-items:center;margin:6px 0}
.wi-grid input{width:84px}
.wi-grid .lab{color:var(--muted)}
.wi-big{font-size:15px;margin:8px 0 4px}
.wi-big b{font-size:17px}
.wi-up{color:var(--up);font-weight:700}
.wi-down{color:var(--down);font-weight:700}
table.wi-t{border-collapse:collapse;font-size:12px;margin-top:6px;font-variant-numeric:tabular-nums}
.wi-t th,.wi-t td{padding:3px 10px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap}
.wi-t .l{text-align:left}
.wi-t td.l{max-width:220px;overflow:hidden;text-overflow:ellipsis}
.wi-t tr.me td{background:var(--hit);font-weight:600}
.wi-t tr.passed td{color:var(--muted)}

#out .chip:disabled{opacity:.5;cursor:not-allowed}
/* the filters start a row of their own, also on very wide screens */
.br{flex:0 0 100%;height:0;margin-top:-8px}
#gone{flex:0 0 auto;max-width:100%}
.dd::after{content:"\\25BE";margin-left:5px}
.dd[aria-expanded=true]::after{content:"\\25B4"}
.dd[aria-expanded=true]:not(.on){border-color:var(--brand);color:var(--brand)}
#gone .chip,.drawer .chip{white-space:normal;max-width:100%;overflow-wrap:anywhere;text-align:left}
.drawer{min-width:0;flex:1 1 100%;background:var(--tint);border-radius:6px;padding:6px 8px}

/* touch: bigger targets; 16px in fields stops iOS zooming in on focus */
@media (pointer:coarse){
  .chips{gap:6px}
  .range .trk{height:36px}
  .range .trk::before,.range .fill{top:16px}
  .range .th{top:7px;width:22px;height:22px;margin-left:-11px}
  .range .th::after{inset:-11px}
  .nmb{min-height:32px}
}

/* narrow panel (phones, small windows) */
@container (max-width:640px){
  .bar{gap:6px 14px}
  .bar>.iam{flex:1 1 150px;min-width:0}
  .bar>.iam input{flex:1;width:auto;min-width:0}
  .range,#picks{flex:1 1 100%;min-width:0}
  .range .trk{flex:1;width:auto}
  .range .val{min-width:74px}
  #picks{order:1;flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:6px}
  .end{order:2}
  .br{display:none}
  #gone,.drawer{order:1}
  .row .n small{display:none}
  .wi-grid input{width:76px}
  .row .slim{display:inline}
  #picks .chips{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;min-width:0;margin:0 -12px 0 -3px;padding:3px 12px 3px 3px}
  #picks .chips>*{flex:none}
  .tabs [role=tablist]{width:100%;gap:4px}
  .tabs [role=tab]{flex:1 1 auto;padding:2px 6px;white-space:normal;line-height:1.2}
  .scope{margin-left:0}
  .row,.row.nohits{grid-template-columns:22px minmax(0,1fr) minmax(0,1fr);gap:3px 8px;padding:4px 4px 5px}
  .row>:nth-child(4){grid-column:2/-1}
  .heat .nm{max-width:128px}
  .ctl select{max-width:200px}
  .wi-t{width:100%}
  .wi-t th,.wi-t td{padding:3px 5px}
  .wi-t td.l{max-width:108px}
}
@media (forced-colors:active){.pb u,.hb i,.legend i,.heat td,.chip.on,.btn.on{forced-color-adjust:none}}
`;
