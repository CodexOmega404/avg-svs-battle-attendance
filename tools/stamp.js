#!/usr/bin/env node
/* Puts a version behind every script, style and language file that index.html loads, so that browsers never mix old and new files.
   Usage: node tools/stamp.js   (after any change to them)      node tools/stamp.js --check   (exit code 1 when one is out of date)
   With a number, node tools/stamp.js 5, it also sets the version that the page shows at its end: the number of the pull request.
   config.js has none, so its address can be changed on GitHub alone. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const LAZY_FILES = ['demo.js', 'heroes.js', 'chat-format.js', 'firebase-plan.js'];
const page = path.join(ROOT, 'index.html');
const before = fs.readFileSync(page, 'utf8');
const hash = files => files.reduce((sum, f) => sum.update(fs.readFileSync(f)), crypto.createHash('sha256')).digest('hex').slice(0, 8);
const words = hash(fs.readdirSync(path.join(ROOT, 'lang')).sort().map(n => path.join(ROOT, 'lang', n)));
const lazy = LAZY_FILES.filter(f => fs.existsSync(path.join(ROOT, f))).map(f => `${f}:${hash([path.join(ROOT, f)])}`).join(',');
const number = process.argv.slice(2).find(a => /^\d+$/.test(a));
const after = before
  .replace(/data-version="\d+"/, all => (number ? `data-version="${number}"` : all))
  .replace(/data-words="\w*"/, `data-words="${words}"`)
  .replace(/data-lazy="[^"]*"/, `data-lazy="${lazy}"`)
  .replace(/(href|src)="([\w-]+\.(?:css|js))(?:\?v=\w*)?"/g, (all, attr, name) => (name === 'config.js' ? all
    : `${attr}="${name}?v=${hash([path.join(ROOT, name)])}"`));
if (process.argv.includes('--check')) {
  if (before !== after) { console.error('index.html has old versions: run node tools/stamp.js'); process.exit(1); }
} else fs.writeFileSync(page, after);
console.log('The versions in index.html are up to date.');
