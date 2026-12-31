'use strict';
// Builds practiscore-plus.user.js: header + src modules inside one function. The version comes from package.json.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const MODULES = ['core', 'model', 'history', 'calendar', 'card', 'results-css', 'results', 'squad', 'dashboard', 'ads', 'main'];
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\r\n/g, '\n');
const { version } = JSON.parse(read('package.json'));
const out = path.join(__dirname, 'practiscore-plus.user.js');

const code = read('src/header.txt').replace('@VERSION@', version) +
  "\n(() => {\n\n'use strict';\n\n\n" + MODULES.map((m) => read(`src/${m}.js`) + '\n').join('') + '})();\n';
fs.writeFileSync(out, code);
execFileSync(process.execPath, ['--check', out], { stdio: 'inherit' });
console.log(`built ${version}: ${path.basename(out)}, ${Buffer.byteLength(code)} bytes`);
