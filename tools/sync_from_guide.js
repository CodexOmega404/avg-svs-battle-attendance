#!/usr/bin/env node
/* Copies the mascots, the turtle, the language window and the shared look from the Event Guide, so they are drawn and
   animated in one place only.
   Usage: node tools/sync_from_guide.js [path to the guide's folder]
   Without a path it reads the live guide. Writes shared.css and shared.js, and stamps index.html with their versions so
   browsers don't mix old and new files. Never edit those two files by hand. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const GUIDE = 'https://wos-events-2931.pages.dev/';
const ROOT = path.resolve(__dirname, '..');

/* Left out: the mascots' "Avengers assemble" show. It is AVG's own, and this tracker is for the whole state (JP, 27 December 2026).
   The guide's own cards and buttons stay out: style.css has this page's.
   Each part runs from its first marker up to, but not including, the second */
const CSS_PARTS = [
  ['  /* Design Tokens & Theme Palette */', '  /* Desktop Tabs */'],
  ['  .card-title {', '  /* Mode Switcher'],
  ['  /* Detail Modal', '  .swipe-hint {'],
  ['  .toast {', '  /* Pinned to the top, because'],
  ['  .update-notice {', '\n\n'],
  ['  .toast.show {', '  /* RTL Support for Arabic */'],
  ['  .chip-btn {', '\n\n'],
  ['  /* UTC / local time switch */', '  /* Event details popup */'],
  ['  /* Save-for-SvS turtle:', '  /* A rare surprise:']
];
const JS_PARTS = [
  ["  const LANG_STORAGE_KEY = '", '  /* UI Localization Dictionary'],
  ['  function renderLangModalOptions() {', '  function applyLanguage('],
  ['  /* The Google Site\'s own bar.', "  /* A resource's picture from the game"],
  ['  /* The turtle counts the days', '  /* ---------- The team assembles']
];
const TEXTS = ['newVersion', 'timeUtc', 'timeLocal', 'timeSwitch', 'closeBtn', 'continueBtn', 'langTitle', 'recommended', 'langChangedToast', 'turtleAsk', 'turtlePrep', 'turtleBattle', 'turtleLeave',
  'turtleSend', 'turtleBack', 'mascotHi', 'mascotBye', 'mascotGone', 'guests', 'guestTurtle', 'guestMascot'];

function cut(source, [from, to]) {
  const start = source.indexOf(from);
  if (start < 0 || source.indexOf(from, start + 1) >= 0) throw new Error(`The guide changed: "${from}" is not there exactly once`);
  const end = source.indexOf(to, start);
  if (end < 0) throw new Error(`The guide changed: "${to}" is not after "${from}"`);
  return source.slice(start, end).trimEnd();
}
function swap(source, from, to) {
  if (source.split(from).length !== 2) throw new Error(`The guide changed: "${from}" is not there exactly once`);
  return source.replace(from, () => to);
}
/* An object literal in the guide's script, from "const NAME = {" to its closing line */
const object = (source, name) => new Function(`return ${cut(source, [`  const ${name} = {`, '\n  };']).replace(/^.*?=/, '')}}`)();

/* The guide's look is in index.html, its code and texts in app.js, and its mascots and turtle in mascots.js */
async function guideFile(name) {
  const folder = process.argv[2];
  if (folder) return fs.readFileSync(path.join(folder, name), 'utf8');
  const r = await fetch(`${GUIDE}${name === 'index.html' ? '' : name}?sync=${Date.now()}`);
  if (!r.ok) throw new Error(`The guide answered ${r.status} for ${name}`);
  return r.text();
}

async function main() {
  const html = await guideFile('index.html');
  const script = `${await guideFile('app.js')}\n${await guideFile('mascots.js')}`;
  const css = CSS_PARTS.map(p => cut(html, p)).join('\n\n');
  let js = JS_PARTS.map(p => cut(script, p)).join('\n\n');
  js = swap(js, '    setupShow();\n', ''); // the show's own start
  js = swap(js, ' && !show && ', ' && ');
  /* The guide hands these to mascots.js through "api". Here they are plain names in the same script. */
  js = js.replace(/\bapi\.(runs|siteTop|data)\(\)/g, (all, name) => ({ runs: 'RUNS', siteTop: 'siteTop', data: 'DATA' })[name]);
  if (/\bapi\./.test(js)) throw new Error('The guide changed: mascots.js asks for something new through "api"');
  js = swap(js, "['detail-modal', 'lang-modal']", "['lang-modal']"); // this page has one popup only

  const ui = object(script, 'UI_I18N');
  const extra = object(script, 'UI_EXTRA');
  const texts = Object.fromEntries(Object.entries(ui).map(([code, all]) => {
    const own = Object.fromEntries(TEXTS.map(key => {
      if (!all[key]) throw new Error(`The guide has no "${key}" in "${code}"`);
      return [key, all[key]];
    }));
    return [code, { ...own, langPick: extra[code].aria[0], langClose: extra[code].aria[5] }];
  }));

  const note = 'Copied from the Event Guide by tools/sync_from_guide.js. Do not edit: change the guide, then run the tool again.';
  const files = {
    'shared.css': `/* ${note} */\n${css}\n`,
    'shared.js': `/* ${note} */\n  const SHARED_TEXT = ${JSON.stringify(texts, null, 1)};\n\n${js}\n`
  };
  let page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  Object.entries(files).forEach(([name, text]) => {
    fs.writeFileSync(path.join(ROOT, name), text);
    const version = crypto.createHash('sha256').update(text).digest('hex').slice(0, 8);
    const link = new RegExp(`(["'])${name.replace('.', '\\.')}(\\?v=\\w*)?\\1`);
    if (!link.test(page)) throw new Error(`index.html does not load ${name}`);
    page = page.replace(link, `$1${name}?v=${version}$1`);
    console.log(`${name}: ${Math.round(text.length / 1024)} KB, version ${version}`);
  });
  fs.writeFileSync(path.join(ROOT, 'index.html'), page);
}

main().catch(error => { console.error(error.message); process.exit(1); });
