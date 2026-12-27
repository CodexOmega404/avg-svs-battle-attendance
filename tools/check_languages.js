#!/usr/bin/env node
/* Every text of the page has to be in every language, with the same changing parts and the same bold tags.
   Usage: node tools/check_languages.js [--list]   (--list prints the English texts)   Exit code 0 = passed, 1 = problems found. */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const CODES = ['ko', 'zh', 'ja', 'es', 'pt', 'tr', 'ar', 'id', 'de', 'fr', 'it'];

/* Reads T`...` and K`...`, also when one sits inside another */
function texts(code) {
  const found = new Set();
  const read = at => { // "at" is just after the opening backtick; gives the key and where it ends
    let key = '';
    let n = 0;
    for (let i = at; i < code.length; i += 1) {
      if (code[i] === '\\') { key += code[i + 1]; i += 1; } else if (code[i] === '`') return [key, i]; else if (code.startsWith('${', i)) {
        let depth = 1;
        i += 2;
        while (depth) {
          if (code[i] === '`') [, i] = read(i + 1); else if (code[i] === '{') depth += 1; else if (code[i] === '}') depth -= 1;
          i += 1;
        }
        i -= 1;
        key += `{${n}}`;
        n += 1;
      } else key += code[i];
    }
    throw new Error('A text has no end');
  };
  for (const m of code.matchAll(/(?<![\w$])[TK]`/g)) found.add(read(m.index + 2)[0]);
  return [...found];
}
const keys = texts(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'));
if (process.argv.includes('--list')) { console.log(JSON.stringify(keys, null, 1)); process.exit(0); }

const problems = [];
const marks = t => (t.match(/\{\d\}|<\/?b>/g) || []).sort().join(' ');
const NAMES = /FC10 T11 \(Helios\)|512\.5M|1\.4B|Ctrl\+V|PNG|JPEG|Google Sheet|"ID:"|T11 \(Helios\)/g; // these stay as they are everywhere
CODES.forEach(code => {
  const words = JSON.parse(fs.readFileSync(path.join(ROOT, 'lang', `${code}.json`), 'utf8'));
  keys.forEach(k => {
    const w = words[k];
    if (!w || !w.trim()) { problems.push(`${code}: missing "${k}"`); return; }
    if (marks(w) !== marks(k)) problems.push(`${code}: other parts or tags in "${w}"`);
    [...new Set(k.match(NAMES) || [])].forEach(n => { if (!w.includes(n.replace(/"/g, '')) && !w.includes(n)) problems.push(`${code}: "${n}" is missing in "${w}"`); });
    if (/—/.test(w)) problems.push(`${code}: long dash in "${w}"`);
  });
  Object.keys(words).filter(k => !keys.includes(k)).forEach(k => problems.push(`${code}: not used any more: "${k}"`));
});
console.log(problems.length ? `${problems.length} problems:\n- ${problems.join('\n- ')}` : `Passed: ${keys.length} texts in ${CODES.length + 1} languages.`);
process.exit(problems.length ? 1 : 0);
