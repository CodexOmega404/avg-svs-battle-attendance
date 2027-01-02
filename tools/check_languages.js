#!/usr/bin/env node
/* Every text of the page, for members and for admins, has to be in every language, with the same changing parts and the same bold tags.
   So does every sentence that the Sheet can answer (backend/Code.gs), and no text of the admin pages may stand in the code outside T, K and P.
   Usage: node tools/check_languages.js [--list | --missing]   (--list prints the English texts, --missing those that no language has yet)
   Exit code 0 = passed, 1 = problems found. */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const CODES = ['ko', 'zh', 'ja', 'es', 'pt', 'tr', 'ar', 'id', 'de', 'fr', 'it', 'ru'];
const PAGES = ['app.js', 'roster.js', 'came.js', 'logs.js', 'popup.js', 'core.js', 'guests.js', 'castle.js', 'castle-page.js', 'battle.js', 'battle-page.js'];
const file = name => fs.readFileSync(path.join(ROOT, name), 'utf8');
const problems = [];

/* Reads T`...`, K`...` and P(...)`...`, also when one sits inside another. Gives the texts, and the code without them. */
function texts(code) {
  const found = new Set();
  const marked = [];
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
  const add = (from, at) => { const [key, end] = read(at); found.add(key); marked.push([from, end]); };
  for (const m of code.matchAll(/(?<![\w$.)}])(?:root\.I18N\.)?[TK]`/g)) add(m.index, m.index + m[0].length);
  for (const m of code.matchAll(/(?<![\w$.])P\(/g)) { // past the brackets with the number, to the text
    let i = m.index + 2;
    for (let depth = 1; depth; i += 1) { if (code[i] === '`') [, i] = read(i + 1); else if (code[i] === '(') depth += 1; else if (code[i] === ')') depth -= 1; }
    if (code[i] === '`') add(m.index, i + 1);
  }
  return { found: [...found], marked };
}
/* problem_('code', 'text ' + value + ' text'), with {0} for each value */
function answers(code) {
  const said = [...code.matchAll(/problem_\('\w+', (.+?)\);/g)].map(m => m[1]).concat([...code.matchAll(/(?:error: |var wrong = )('(?:[^'\\]|\\.)*')/g)].map(m => m[1]));
  return said.filter(t => t.includes("'")).map(t => {
    let n = 0;
    return (t.match(/'(?:[^'\\]|\\.)*'|\((?:[^()]|\([^()]*\))*\)[^'+]*|[^'+\s][^'+]*/g) || []).map(p => (p[0] === "'" ? p.slice(1, -1).replace(/\\(.)/g, '$1') : /\S/.test(p) ? `{${n++}}` : '')).join('');
  });
}
const from = PAGES.map(name => ({ name, ...texts(file(name)) }));
const keys = [...new Set([...from.flatMap(f => f.found), ...answers(file('backend/Code.gs'))])];

/* Left in English on purpose: what is copied or saved, the state sheet's and the game's own words, the demo's words, and the switched-off part of the Rally page */
const ENGLISH = [/^(Full Battle|Full time)$/, /^Troops Preview/, /^Garrison:/, /^If this group defends/, /^(Demo\.|BETA\.|This page is for testing|Choose a view to test|Your real account doesn't work here|No sign-in is needed|To change to another view|Try the registration form|Practice only|Nothing you enter here|Back$|You are in the|view\. All players|Log out of the beta|The real tracker|Test the tracker|Your beta login|wos-svs-2931\.pages\.dev|All players here|Look around|Pick whose|Member$|Admin$|Alliance representative$)/, /^(Alliance|Chief Name|Availability|Infantry troops|Lancer Troops|Marks Troops|Assignment)$/, /^(RALLY LEAD|Helios|Exalted|Lv\.|Group |FC9 T11 \(Helios\)$|(Atk|Def|Let|Hea)$)/, /^(Apple Computer)/, /^(This is what players would see|See what players would see|When their rally starts, start yours|How many seconds does your march to the castle take|Write here: without pet)/, /^(This uses Tech Power|who is not a lead|a lead of this group)/];
/* A sentence or a label between tags, or a whole string that starts like one, outside T, K and P. The entries of the log are stored and shown in English (logs.js). */
from.filter(f => !['core.js', 'guests.js', 'logs.js'].includes(f.name)).forEach(({ name, marked }) => {
  let code = file(name);
  marked.sort((a, b) => b[1] - a[1]).forEach(([a, b]) => { code = code.slice(0, a) + ' '.repeat(Math.max(0, b + 1 - a)) + code.slice(b + 1); });
  code = code.replace(/\/\*[\s\S]*?\*\/|(?<=\s)\/\/ .*/g, c => c.replace(/[^\n]/g, ' '));
  const plain = [...code.matchAll(/(?<=[\w"/]>)[^<>`${}=;]*[a-z]{3}[^<>`${}=;]*(?=<|\$\{|`)/g), ...code.matchAll(/(?<=')[A-Z][a-z]+(?: [^'\\]*)?(?=')/g), ...code.matchAll(/(?<=(?:aria-label|title|placeholder)=")[A-Za-z][^"$]*[a-z]{3}[^"$]*(?=["$])/g)];
  plain.map(m => [m[0].trim(), code.slice(0, m.index).split('\n').length]).filter(([t]) => t && /[a-z]{3}/i.test(t) && !/^(Arrow|Page(Up|Down)|Escape|Enter|Tab|Home|Delete|Backspace|Files|Intl)/.test(t) && !ENGLISH.some(e => e.test(t)))
    .forEach(([t, line]) => problems.push(`${name}, line ${line}: not in T, K or P: "${t.slice(0, 80)}"`));
});
if (process.argv.includes('--list')) { console.log(JSON.stringify(keys, null, 1)); process.exit(0); }
if (process.argv.includes('--missing')) { const have = JSON.parse(file('lang/de.json')); console.log(JSON.stringify(keys.filter(k => !have[k]), null, 1)); if (problems.length) console.error(problems.join('\n')); process.exit(0); }

const marks = t => (t.match(/\{\d\}|<\/?b>/g) || []).sort().join(' ');
const NAMES = /FC10 T11 \(Helios\)|FC9 T11 \(Helios\)|512\.5M|1\.4B|Ctrl\+V|PNG|JPEG|Google Sheets?|"ID:"|T11 \(Helios\)|Helios|Exalted|Code\.gs|docs\/SETUP\.md|Rally Expansion|wosunraveled\.com|SvS|UTC|TRUE|FALSE|Marks Troops|⚑|✓/g; // these stay as they are everywhere
/* How many forms a text with a number can have: one for all numbers, one for 1 and one for the rest, or Arabic's six */
const formsOf = { ko: [1], zh: [1], ja: [1], id: [1], tr: [1, 2], ar: [1, 6], ru: [1, 3] };
CODES.forEach(code => {
  const words = JSON.parse(file(`lang/${code}.json`));
  keys.forEach(k => {
    const w = words[k];
    if (!w || !w.trim()) { problems.push(`${code}: missing "${k}"`); return; }
    const english = k.split('|');
    const forms = w.split('|');
    if (english.length === 2) {
      if (!(formsOf[code] || [2]).includes(forms.length)) problems.push(`${code}: ${forms.length} forms in "${w}"`);
      /* Arabic has words for none, one and two, so the number itself can be missing there */
      forms.forEach((f, i) => { const loose = forms.length === 6 && i < 3; const clean = t => (loose ? t.replace(/\{0\}/g, '') : t); if (marks(clean(f)) !== marks(clean(english[1]))) problems.push(`${code}: other parts or tags in "${f}"`); });
    } else if (forms.length !== english.length || marks(w) !== marks(k)) problems.push(`${code}: other parts or tags in "${w}"`);
    (k === "Marks Troops" ? [] : [...new Set(k.match(NAMES) || [])]).forEach(n => { if (!w.includes(n.replace(/"/g, '')) && !w.includes(n)) problems.push(`${code}: "${n}" is missing in "${w}"`); });
    if (/—/.test(w)) problems.push(`${code}: long dash in "${w}"`);
  });
  Object.keys(words).filter(k => !keys.includes(k)).forEach(k => problems.push(`${code}: not used any more: "${k}"`));
});
console.log(problems.length ? `${problems.length} problems:\n- ${problems.join('\n- ')}` : `Passed: ${keys.length} texts in ${CODES.length + 1} languages.`);
process.exit(problems.length ? 1 : 0);
