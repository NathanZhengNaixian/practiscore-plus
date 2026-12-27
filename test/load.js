'use strict';
// Loads src/core.js, model.js and card.js the way the userscript does (plain declarations in ONE function scope)
// and returns the model functions. No DOM: only lazy localStorage / sessionStorage stubs.
const fs = require('node:fs');
const path = require('node:path');

const NAMES = ['buildModel', 'withoutDivisions', 'pctOf', 'resOf', 'rankOf', 'inScope', 'squadOrder', 'shotOrder', 'stagePct',
  'averages', 'whatIfMode', 'whatIf', 'mistakeCost', 'rankStory', 'timeOrPoints', 'cardData', 'cardFile'];

function storageStub() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
    setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: (k) => { m.delete(String(k)); },
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}

function load() {
  const src = ['core.js', 'model.js', 'card.js']
    .map((f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')).join('\n;\n');
  const ret = NAMES.map((n) => `${n}: typeof ${n} === 'function' ? ${n} : undefined`).join(', ');
  // new Function (not a vm context) keeps one realm, so deepStrictEqual can compare the returned objects
  const out = new Function('localStorage', 'sessionStorage', `${src}\n;return { ${ret} };`)(storageStub(), storageStub());
  const missing = NAMES.filter((n) => !out[n]);
  if (missing.length) throw new Error(`src/core.js, model.js and card.js do not define: ${missing.join(', ')}`);
  return out;
}

module.exports = load();
