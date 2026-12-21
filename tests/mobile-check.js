'use strict';
/* Static mobile-adaptation checks (no browser needed). */
const fs = require('node:fs'), assert = require('node:assert');
const html = fs.readFileSync(__dirname + '/../src/index.html', 'utf8');
const css = fs.readFileSync(__dirname + '/../src/style.css', 'utf8');
const checks = [
  ['viewport meta', /name="viewport"[^>]*width=device-width/.test(html)],
  ['safe-area inset', css.includes('safe-area-inset-bottom')],
  ['touch target >=48px', /min-height:\s*48px/.test(css)],
  ['max-width phone column', /max-width:\s*480px/.test(css)],
  ['small-screen breakpoint', css.includes('@media (max-width:360px)')],
  ['pixelated rendering', css.includes('image-rendering:pixelated')],
];
let fail = 0;
for (const [name, pass] of checks) { console.log((pass ? 'ok   - ' : 'FAIL - ') + name); if (!pass) fail++; }
assert.equal(fail, 0, fail + ' mobile checks failed');
console.log('\n' + checks.length + ' mobile checks passed');
