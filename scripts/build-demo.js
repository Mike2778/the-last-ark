'use strict';
/* Builds single-file build/demo-1.0.1.html + build/index.html from src/.
   Never touches build/demo-0.7/0.8/0.9/1.0.html (frozen baselines). */
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let html = read('src/index.html');
html = html.replace('<link rel="stylesheet" href="style.css">',
  '<style>\n' + read('src/style.css') + '\n</style>');
html = html.replace('<script src="balance.js"></script><script src="game-core.js"></script><script src="main.js"></script>',
  '<script>\n' + read('src/balance.js') + '\n</script>\n<script>\n' + read('src/game-core.js') +
  '\n</script>\n<script>\n' + read('src/main.js') + '\n</script>');
if (html.includes('src="') || html.includes('href="style.css"')) throw new Error('external refs remain');
fs.writeFileSync(path.join(root, 'build', 'demo-1.0.1.html'), html);
fs.writeFileSync(path.join(root, 'build', 'index.html'), html);
console.log('build/demo-1.0.1.html + build/index.html written (' + html.length + ' bytes)');
