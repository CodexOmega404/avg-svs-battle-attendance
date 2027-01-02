#!/usr/bin/env node
/* Registers, signs in, and changes and resets passwords, PINs and long codes in the real page, against backend/Code.gs (tools/fake_backend.js).
   It reads and presses the page without drawing it, so it needs no browser, only jsdom: how it looks is for tools/check_page.js.
   Usage: node tools/check_sign_in.js [folder that holds node_modules/jsdom] [an older Code.gs, such as the one before passwords]
   Exit code 0 = passed. All players are made up. */
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { createRequire } = require('module');
const { JSDOM, VirtualConsole } = createRequire(path.resolve(process.argv[2] || '.', 'x.js'))('jsdom');
const { create } = require('./fake_backend.js');

const ROOT = path.resolve(__dirname, '..');
const OLD = process.argv[3];
const WORDS = 'maple Kettle 7 river';
const NEXT = 'quiet Lantern 52 moss';
const wait = ms => new Promise(done => setTimeout(done, ms));
let backend = create();
const asked = []; // every request to the script, as [method, action]
const sent = [];
let offline = 0; // how many answers get lost on their way back

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/exec') {
    let text = '';
    req.on('data', d => { text += d; });
    req.on('end', () => {
      asked.push([req.method, text ? JSON.parse(text).action : '']);
      if (text) sent.push(text);
      const out = req.method === 'POST' ? backend.box.doPost({ postData: { contents: text } }).text : backend.box.doGet().text;
      if (req.method === 'POST' && offline) { offline -= 1; req.socket.destroy(); return; }
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(out);
    });
    return;
  }
  const file = path.join(ROOT, url === '/' ? 'index.html' : path.normalize(url));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': /\.js$/.test(file) ? 'text/javascript' : /\.json$/.test(file) ? 'application/json' : 'text/html' });
  res.end(path.basename(file) === 'config.js' ? `window.SVS_BACKEND = 'http://127.0.0.1:${server.address().port}/exec';` : fs.readFileSync(file));
});

async function open(lang = 'en') {
  const quiet = new VirtualConsole();
  const errors = [];
  quiet.on('jsdomError', e => { if (!/Not implemented|Could not load (link|script|img)/.test(e.message)) errors.push(e.detail ? e.detail.stack || e.message : e.message); });
  const own = [];
  ['log', 'info', 'warn', 'error'].forEach(k => quiet.on(k, (...a) => own.push(a.map(x => (x && x.stack) || String(x)).join(' '))));
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/<link[^>]*fonts\.googleapis[^>]*>/g, '').replace(/<link rel="stylesheet"[^>]*>/g, '').replace(/<script defer src="(shared|guests)\.js[^>]*><\/script>/g, '');
  const dom = new JSDOM(html, {
    url: `http://127.0.0.1:${server.address().port}/`, runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: quiet,
    beforeParse(w) {
      w.fetch = (url, opt) => fetch(new URL(url, w.location.href), opt && { method: opt.method, body: opt.body });
      w.AbortController = AbortController;
      w.scrollTo = () => {};
      w.placeOnScreen = () => {}; // from shared.js, which stays out because it draws
      w.CSS = { escape: v => String(v).replace(/["\\]/g, '\\$&') };
      w.IntersectionObserver = class { observe() {} disconnect() {} };
      w.ResizeObserver = class { observe() {} disconnect() {} };
      w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
      Object.defineProperty(w, 'crypto', { value: require('crypto').webcrypto });
    }
  });
  const w = dom.window;
  const d = w.document;
  const until = async (test, what) => { for (let i = 0; i < 400; i += 1) { if (test()) return; await wait(15); } throw new Error(`waited for ${what}; the page says: ${d.getElementById('main').textContent.replace(/\s+/g, ' ').slice(0, 700)} ${errors.join(' ')}`); };
  await until(() => d.querySelector('#main .card'), 'the page');
  if (lang !== 'en') { d.documentElement.lang = lang; await w.I18N.use(lang); w.Tracker.redraw(); }
  const $ = q => d.querySelector(q);
  const page = {
    w, d, $, errors, own, until,
    text: () => $('#main').textContent.replace(/\s+/g, ' '),
    says: t => until(() => page.text().includes(t), `"${t}"`),
    click: q => { const el = typeof q === 'string' ? $(q) : q; assert(el, `nothing to press: ${q}`); assert(!el.disabled, `${q} is off`); el.click(); },
    fill: (k, v) => { const el = $(`[data-bind="${k}"]`); assert(el, `no box ${k}`); assert(!(el.maxLength > 0 && v.length > el.maxLength), `${k} takes ${el.maxLength} signs`); el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); },
    send: form => { const f = $(`[data-form="${form}"]`); const b = [...f.querySelectorAll('button')].filter(x => x.type === 'submit'); assert.strictEqual(b.length, 1, 'one button sends the form'); b[0].click(); },
    ways: () => [...d.querySelectorAll('[data-act="how"]')].map(b => `${b.dataset.v}${b.getAttribute('aria-pressed') === 'true' ? '*' : ''}`).join(' '),
    account: async () => { page.click('#nav [data-v="account"]'); await until(() => $('#sign-in'), 'the account page'); },
    out: async () => { await page.account(); page.click('[data-form="account"] [data-act="leave"]'); await until(() => $('[data-form="login"]'), 'the sign-in form'); },
    in: async (id, pin, hope = true) => { page.fill('id', id); page.fill('pin', pin); page.send('login'); if (hope) await until(() => $('#nav button'), `${id} to be signed in`); },
    fresh: async (id, more = {}) => { page.click('[data-act="door"][data-v="new"]'); await until(() => page.ways(), 'the ways to sign in'); for (const [k, v] of Object.entries({ id, name: `Player ${id}`, tag: 'AAA', rank: 'R3', ...more })) page.fill(k, v); },
    end: () => { assert.deepStrictEqual(errors, []); const kept = JSON.stringify([{ ...w.localStorage }, { ...w.sessionStorage }, own, w.location.href]); [WORDS, NEXT].forEach(p => assert(!kept.includes(p), 'the browser kept a password')); w.close(); }
  };
  return page;
}
let n = 0;
const test = async (name, run) => { asked.length = 0; await run(); n += 1; console.log(`ok  ${name}`); };
const me = id => backend.box.find_(id);

(async () => {
  await new Promise(done => server.listen(0, '127.0.0.1', done));

  await test('a new player registers with a password: first choice, typed twice, and it can be shown', async () => {
    const p = await open();
    assert.strictEqual(asked.length, 0); // nothing is asked before somebody wants to register
    const box = p.$('[data-bind="pin"]');
    assert.deepStrictEqual([box.type, box.autocomplete, box.maxLength, box.getAttribute('spellcheck'), box.getAttribute('autocapitalize')], ['password', 'current-password', -1, 'false', 'none']);
    assert.strictEqual(p.$('[data-bind="id"]').autocomplete, 'username');
    assert(p.text().includes('Password or PIN'));
    await p.fresh('100001');
    assert.deepStrictEqual(asked, [['GET', '']]);
    assert.strictEqual(p.ways(), 'password* random own long');
    ['pass', 'pass2'].forEach(k => assert.deepStrictEqual([p.$(`[data-bind="${k}"]`).type, p.$(`[data-bind="${k}"]`).autocomplete], ['password', 'new-password']));
    p.fill('pass', 'short');
    p.send('register');
    await p.says('The password needs at least 8 characters.');
    p.fill('pass', WORDS);
    p.fill('pass2', 'maple Kettle 7 rive');
    p.send('register');
    await p.says('The two passwords are not the same.');
    assert.strictEqual(asked.length, 1); // the script wasn't troubled with either
    p.click('[data-act="show"][data-v="pass"]');
    assert.deepStrictEqual(['pass', 'pass2'].map(k => p.$(`[data-bind="${k}"]`).type), ['text', 'text']);
    assert.strictEqual(p.$('[data-bind="pass"]').value, WORDS);
    assert.strictEqual(p.$('[data-act="show"]').getAttribute('aria-pressed'), 'true');
    p.fill('pass', 'password1');
    p.fill('pass2', 'password1');
    p.send('register');
    assert.strictEqual(p.$('[data-bind="pass"]').type, 'password'); // hidden again when it is sent
    await p.says('This password is too easy to guess.');
    assert.strictEqual(p.$('[data-bind="name"]').value, 'Player 100001'); // and the rest is still there
    p.fill('pass', WORDS);
    p.fill('pass2', `${WORDS} `);
    p.send('register');
    await p.says('You are registered.');
    assert(!p.$('.pin'));
    await p.out();
    assert.strictEqual(p.$('[data-bind="pin"]').value, '');
    await p.in('100001', 'maple kettle 7 river', false);
    await p.says('The Account ID, password or PIN is wrong.');
    await p.in('100001', WORDS);
    await p.account();
    assert(p.text().includes('You sign in with your Account ID and a password.'));
    assert(!p.d.querySelector('input[type="password"]')); // no box before somebody asks for it
    p.end();
  });

  await test('the password is changed in My Account; the other device is signed out', async () => {
    const other = await open();
    await other.in('100001', WORDS);
    const p = await open();
    await p.in('100001', WORDS);
    await p.account();
    p.click('#sign-in [data-v="word"]');
    assert.strictEqual(p.ways(), '');
    assert(p.$('#sign-in').textContent.includes('Current password') && p.$('#sign-in input[autocomplete="username"]').value === '100001' && p.$('#sign-in input[autocomplete="username"]').hidden);
    assert.strictEqual(p.d.activeElement.dataset.bind, 'old');
    p.fill('old', 'not this one');
    p.fill('pass', NEXT);
    p.fill('pass2', NEXT);
    p.send('pin');
    await p.says('Your current password, PIN or long code is wrong.');
    assert(p.$('#sign-in #msg') && p.d.querySelectorAll('#msg').length === 1); // the answer stands where they are
    p.fill('old', WORDS);
    p.send('pin');
    await p.says('Changed. Other devices are signed out.');
    assert(p.$('#sign-in #msg') && !p.$('#sign-in input'));
    other.click('#nav [data-v="time"]');
    other.click('.slot');
    other.click('[data-act="saveTime"]');
    await other.until(() => other.$('[data-form="login"]'), 'the other device to be signed out');
    await other.in('100001', WORDS, false);
    await other.says('is wrong');
    await other.in('100001', NEXT);
    /* Cancel leaves nothing behind */
    await p.account();
    p.click('#sign-in [data-v="word"]');
    p.fill('old', NEXT);
    assert.strictEqual(p.w.Tracker.unsaved(), true);
    p.click('#sign-in [data-act="setup"][data-v=""]');
    assert(!p.$('#sign-in input') && !p.w.Tracker.unsaved());
    p.click('#sign-in [data-v="word"]');
    assert.strictEqual(p.$('[data-bind="old"]').value, '');
    p.end();
    other.end();
  });

  await test('PIN to password, password to long code, long code to password, and back to an own PIN', async () => {
    const p = await open();
    await p.fresh('100002');
    p.click('[data-act="how"][data-v="random"]');
    p.send('register');
    await p.says('Save your PIN');
    const pin = p.$('.pin').textContent.trim();
    assert.match(pin, /^\d{6}$/);
    p.click('[data-act="savedMade"]');
    await p.out();
    await p.in('100002', pin);
    await p.account();
    assert(p.text().includes('You sign in with your Account ID and a PIN.') && p.$('#sign-in [data-v="word"]').textContent === 'Use a password instead');
    p.click('#sign-in [data-v="word"]');
    assert.deepStrictEqual(['inputmode', 'maxlength'].map(k => p.$('[data-bind="old"]').getAttribute(k)), ['numeric', '6']);
    p.fill('old', pin); p.fill('pass', WORDS); p.fill('pass2', WORDS);
    p.send('pin');
    await p.says('Changed. Other devices are signed out.');
    await p.out();
    await p.in('100002', WORDS);
    await p.account();
    p.click('#sign-in [data-v="pin"]');
    assert.strictEqual(p.ways(), 'password random* own long');
    p.click('[data-act="how"][data-v="long"]');
    p.fill('old', WORDS);
    p.send('pin');
    await p.says('Save your long code');
    const key = p.$('.pin').textContent.trim();
    p.click('[data-act="savedMade"]');
    await p.says('You sign in with a long code alone.');
    await p.out();
    p.click('[data-act="long"]');
    p.fill('key', key);
    p.send('login');
    await p.until(() => p.$('#nav button'), 'the long code to work');
    await p.account();
    p.click('#sign-in [data-v="word"]');
    assert(p.$('#sign-in').textContent.includes('Current long code'));
    p.fill('old', key); p.fill('pass', NEXT); p.fill('pass2', NEXT);
    p.send('pin');
    await p.says('You sign in with your Account ID and a password.');
    p.click('#sign-in [data-v="pin"]');
    p.click('[data-act="how"][data-v="own"]');
    p.fill('old', NEXT); p.fill('pin', '482913'); p.fill('pin2', '482914');
    p.send('pin');
    await p.says('The two PINs are not the same.');
    p.fill('pin2', '482913');
    p.send('pin');
    await p.says('You sign in with your Account ID and a PIN.');
    await p.out();
    p.click('[data-act="long"][data-v=""]');
    await p.in('100002', '482913');
    p.end();
  });

  await test('five wrong tries lock it, and the page says so', async () => {
    const p = await open();
    for (let i = 0; i < 5; i += 1) { await p.in('100001', `wrong number ${i}`, false); await p.until(() => p.$('#msg') && !p.$('[data-form="login"] .btn.main').disabled, 'an answer'); }
    await p.in('100001', NEXT, false);
    await p.says('Too many wrong tries. Try again in 15 minutes');
    const rec = me('100001'); rec.s.until = 0; backend.box.storeData_(rec);
    await p.in('100001', NEXT);
    p.end();
  });

  await test('an admin resets a password in the Roster; the player gets in with the PIN and chooses a password', async () => {
    backend.admin('100001');
    const p = await open();
    await p.in('100001', NEXT);
    await p.until(() => p.$('#nav [data-v="roster"]'), 'the Roster tab');
    p.click('#nav [data-v="roster"]');
    await p.until(() => p.$('.person[data-id="100002"], [data-act="open"][data-id="100002"]'), 'the Roster');
    p.click('.person[data-id="100002"], [data-act="open"][data-id="100002"]');
    await p.until(() => p.$('#popup [data-act="staffAct"][data-v="pin"]'), 'the player');
    assert.strictEqual(p.$('#popup [data-act="staffAct"][data-v="pin"]').textContent, 'Reset password or PIN');
    p.click('#popup [data-act="staffAct"][data-v="pin"]');
    p.click('#popup [data-act="resetPin"]');
    await p.until(() => p.$('#popup .pin'), 'the new PIN');
    const pin = p.$('#popup .pin').textContent.trim();
    p.end();
    const q = await open();
    await q.in('100002', pin, false);
    await q.says('Choose how you sign in');
    assert.strictEqual(q.ways(), 'password* random own long');
    assert(!q.$('#nav button'));
    q.fill('old', pin); q.fill('pass', WORDS); q.fill('pass2', WORDS);
    q.send('pin');
    await q.until(() => q.$('#nav button'), 'the player to be in');
    assert(q.text().includes('Changed.'));
    await q.out();
    await q.in('100002', WORDS);
    q.end();
    assert.strictEqual(me('100002').s.temp, false);
  });

  await test('an answer that gets lost: the player is registered once and is in', async () => {
    const p = await open();
    await p.fresh('100003');
    p.fill('pass', WORDS); p.fill('pass2', WORDS);
    offline = 1;
    p.send('register');
    await p.until(() => p.$('#nav button'), 'the player to be in');
    assert.deepStrictEqual(asked.map(a => a[1]), ['', 'register', 'register', 'login']);
    await p.account();
    p.click('#sign-in [data-v="word"]');
    p.fill('old', WORDS); p.fill('pass', NEXT); p.fill('pass2', NEXT);
    offline = 1;
    p.send('pin');
    await p.says('You sign in with your Account ID and a password.');
    assert(p.$('#nav button'));
    await p.out();
    await p.in('100003', NEXT);
    p.end();
  });

  await test('signing in, registering and My Account in every language', async () => {
    for (const lang of ['ko', 'zh', 'ja', 'es', 'pt', 'tr', 'ar', 'id', 'de', 'fr', 'it', 'ru']) {
      const words = JSON.parse(fs.readFileSync(path.join(ROOT, 'lang', `${lang}.json`), 'utf8'));
      const p = await open(lang);
      const has = (...keys) => keys.forEach(k => assert(p.d.body.textContent.includes(words[k]), `${lang}: "${k}" isn't there as "${words[k]}"`));
      has('Password or PIN');
      await p.in('100003', 'wrong number', false);
      await p.says(words['The Account ID, password or PIN is wrong.']);
      await p.in('100003', NEXT);
      await p.account();
      has('Password and sign-in', 'You sign in with your Account ID and a password.', 'Change my password', 'Other ways to sign in');
      p.click('#sign-in [data-v="word"]');
      has('Current password', 'New password', 'New password again', 'Your other devices are signed out then.');
      p.fill('old', NEXT); p.fill('pass', '12345678'); p.fill('pass2', '12345678');
      p.send('pin');
      await p.says(words["This password is too easy to guess. Don't use your Account ID, your chief name, or something like 12345678."]);
      p.end();
    }
  });

  if (OLD) {
    await test('with the script from before passwords everything works as it did, and no password is offered', async () => {
      const now = backend;
      backend = create(OLD);
      const p = await open();
      await p.fresh('200001');
      assert.strictEqual(p.ways(), 'random* own long');
      assert(!p.$('[data-bind="pass"]'));
      p.click('[data-act="how"][data-v="own"]');
      p.fill('pin', '482913'); p.fill('pin2', '482913');
      p.send('register');
      await p.says('You are registered.');
      await p.out();
      await p.in('200001', 'maple Kettle 7 river', false);
      await p.says('The Account ID or the PIN is wrong.');
      await p.in('200001', '482913');
      await p.account();
      assert(!p.$('#sign-in [data-v="word"]') && !/password/i.test(p.$('#sign-in').textContent));
      p.click('#sign-in [data-v="pin"]');
      assert.strictEqual(p.ways(), 'random* own long');
      p.click('[data-act="how"][data-v="own"]');
      p.fill('old', '482913'); p.fill('pin', '730164'); p.fill('pin2', '730164');
      p.send('pin');
      await p.says('Changed. Other devices are signed out.');
      /* The new script comes in while the page is open: after the next answer, a password is there to choose */
      const old = backend;
      backend = now;
      Object.assign(backend.sheets, old.sheets);
      Object.assign(backend.props, old.props);
      backend.box.book = null;
      p.click('[data-form="account"] .btn.main');
      await p.until(() => p.$('#sign-in [data-v="word"]'), 'the password to be offered');
      p.click('#sign-in [data-v="word"]');
      p.fill('old', '730164'); p.fill('pass', WORDS); p.fill('pass2', WORDS);
      p.send('pin');
      await p.says('You sign in with your Account ID and a password.');
      p.end();
    });
    await test('when the script can\'t be reached, registering goes on without a password to choose', async () => {
      const real = backend.box.doGet;
      backend.box.doGet = () => ({ text: '<html>Google says no</html>' });
      const p = await open();
      await p.fresh('200002');
      assert.strictEqual(p.ways(), 'random* own long');
      backend.box.doGet = real;
      p.click('[data-act="door"][data-v="in"]');
      p.click('[data-act="door"][data-v="new"]');
      await p.until(() => p.ways() === 'password* random own long', 'the password after a second look');
      p.end();
    });
  }
  /* Nothing of a password is in the Sheet, the settings or the script's own log */
  const kept = JSON.stringify([Object.values(backend.sheets).map(s => s.rows), backend.props, backend.box.errors, backend.said]);
  [WORDS, NEXT].forEach(w => assert(!kept.includes(w)));
  assert(sent.some(t => t.includes(WORDS)));
  console.log(`${n} checks passed`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
