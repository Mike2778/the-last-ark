'use strict';
/* Runs every tests/*.test.js plus the mobile adaptation check. */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const dir = __dirname;
const files = fs.readdirSync(dir)
  .filter((f) => f.endsWith('.test.js') || f === 'mobile-check.js')
  .sort();
let failed = 0;
for (const f of files) {
  console.log('\n=== ' + f + ' ===');
  const r = spawnSync(process.execPath, [path.join(dir, f)], { stdio: 'inherit' });
  if (r.status !== 0) { failed++; console.log('FAILED: ' + f); }
}
console.log('\n' + (files.length - failed) + '/' + files.length + ' test files passed');
process.exit(failed ? 1 : 0);
