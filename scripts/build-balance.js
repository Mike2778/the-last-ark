'use strict';
/* Generates src/balance.js (browser) from src/balance.json (source of truth). */
const fs = require('node:fs');
const path = require('node:path');
const json = fs.readFileSync(path.join(__dirname, '..', 'src', 'balance.json'), 'utf8');
JSON.parse(json); // fail fast on invalid JSON
const out = '/* GENERATED from balance.json by scripts/build-balance.js — do not edit by hand. */\n' +
  '(function (root) { root.ArkBalance = ' + json.trim() + '; })(typeof self !== "undefined" ? self : this);\n';
fs.writeFileSync(path.join(__dirname, '..', 'src', 'balance.js'), out);
console.log('src/balance.js generated from src/balance.json');
