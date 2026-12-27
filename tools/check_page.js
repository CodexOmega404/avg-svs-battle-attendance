#!/usr/bin/env node
/* Opens the page in a sandboxed frame like the one Google Sites uses, on a phone and a computer, and goes through it.
   First the demo with its made-up players, then the real sign-in and saving against backend/Code.gs, run by tools/fake_backend.js.
   Usage: node tools/check_page.js [folder for screenshots]   (needs Playwright)
   Exit code 0 = passed, 1 = problems found. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const fake = require('./fake_backend.js');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = process.argv[2];
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.wasm': 'application/wasm' };
const SIZES = { phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, small: { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true }, computer: { viewport: { width: 1280, height: 900 } } };
const VIEWS = { time: 'Battle Time', chief: 'Chief Profile', troops: 'Troops', rally: 'Rally', account: 'Account', roster: 'Roster', insights: 'Insights', history: 'History', sheet: 'State Sheet', plan: 'Rally Plan', settings: 'Settings' };
const problems = [];
let checks = 0;
const expect = (ok, what) => { checks += 1; if (!ok) problems.push(what); };

let backendUrl = '';
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  const { port } = server.address();
  if (url === '/site' || url === '/site-live') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<!DOCTYPE html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}iframe{width:100%;height:100vh;border:0;display:block}</style>
      <iframe sandbox="allow-scripts allow-popups allow-forms allow-same-origin allow-popups-to-escape-sandbox allow-downloads allow-storage-access-by-user-activation" src="http://localhost:${port}/${url === '/site-live' ? 'live/' : ''}"></iframe>`);
    return;
  }
  const live = url.startsWith('/live/');
  const file = path.join(ROOT, path.normalize(decodeURIComponent(live ? url.slice(5) : url)).replace(/\/$/, '/index.html'));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  res.end(path.basename(file) === 'config.js' ? `window.SVS_BACKEND = '${live ? backendUrl : ''}';` : fs.readFileSync(file));
});

async function open(browser, size, live) {
  const context = await browser.newContext({ ...SIZES[size], timezoneId: 'Asia/Manila', locale: 'en-US' });
  await context.route(url => !['localhost', '127.0.0.1'].includes(url.hostname) && !/^fonts\./.test(url.hostname), route => { problems.push(`${size}: the page asked for ${route.request().url()}`); return route.abort(); });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => problems.push(`${size}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.|ERR_|Estimating resolution|Detected \d+ diacritics|Clipboard API has been blocked/.test(m.text() + m.location().url)) problems.push(`${size}: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`${size}: ${r.status()} for ${r.url()}`); });
  await page.goto(`http://127.0.0.1:${server.address().port}/${live ? 'site-live' : 'site'}`);
  const f = page.frames()[1];
  await f.waitForSelector('#main .card');
  return { context, page, f };
}
/* Nothing wider than the screen, no text cut off in a button, everything labelled */
async function sound(f, where) {
  const bad = await f.evaluate(() => {
    const out = [];
    const w = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > w) out.push(`the page is ${document.documentElement.scrollWidth - w}px too wide`);
    document.querySelectorAll('button, .pill, .tile b, .seg').forEach(b => { if (b.scrollWidth > b.clientWidth + 1 && !b.matches('.person')) out.push(`"${b.textContent.trim().slice(0, 40)}" is cut off`); });
    document.querySelectorAll('input:not([hidden]), select, textarea').forEach(i => { if (!i.labels.length && !i.getAttribute('aria-label')) out.push(`a box has no label: ${i.outerHTML.slice(0, 80)}`); });
    document.querySelectorAll('button').forEach(b => { if (b.offsetHeight < 40) out.push(`"${b.textContent.trim()}" is only ${b.offsetHeight}px high`); });
    document.querySelectorAll('img').forEach(i => { if (i.complete && !i.naturalWidth) out.push(`picture missing: ${i.src}`); });
    if (/undefined|NaN|\[object|null/.test(document.body.innerText)) out.push(`odd text: ${document.body.innerText.match(/.{0,30}(undefined|NaN|\[object|null).{0,30}/)[0]}`);
    return out;
  });
  checks += 1;
  bad.forEach(b => problems.push(`${where}: ${b}`));
}
async function picture(page, f, name) {
  if (!SHOTS) return;
  const { width, height } = page.viewportSize();
  const tall = await f.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width, height: Math.min(9000, Math.max(height, tall)) });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  await page.setViewportSize({ width, height });
}
const go = async (f, view) => { await f.click(`#nav [data-v="${view}"]`); await f.waitForFunction(() => !/Loading/.test(document.getElementById('main').innerText)); };

async function demo(browser, size) {
  const { context, page, f } = await open(browser, size);
  await sound(f, `${size}, sign-in`);
  await picture(page, f, `${size}-door`);
  await f.click('[data-act="door"][data-v="new"]');
  await sound(f, `${size}, register`);
  await picture(page, f, `${size}-register`);
  await f.click('[data-act="demo"][data-v="900000004"]');
  await f.waitForSelector('.slot');
  expect(await f.locator('#nav button').count() === 5, `${size}: a member sees more than the five member pages`);
  await f.click('#nav [data-v="account"]');
  await f.locator('[data-act="leave"]').first().click();
  await f.click('[data-act="demo"][data-v="900000001"]');
  await f.waitForSelector('.slot');
  for (const v of Object.keys(VIEWS)) {
    await go(f, v);
    await sound(f, `${size}, ${VIEWS[v]}`);
    await picture(page, f, `${size}-${v}`);
  }
  await go(f, 'chief');
  await f.click('[data-act="mode"][data-v="manual"]');
  await sound(f, `${size}, Chief Profile by hand`);
  await picture(page, f, `${size}-chief-manual`);
  await go(f, 'rally');
  await f.click('[data-act="wants"][data-v="lead"]');
  await f.click('[data-act="leadHero"][data-v="edith"]');
  await sound(f, `${size}, rally lead form`);
  await picture(page, f, `${size}-rally-lead`);
  await f.click('[data-act="mode"][data-v="manual"]');
  await sound(f, `${size}, rally lead form by hand`);
  await go(f, 'plan');
  await f.locator('[data-put="lead"]').first().selectOption('0');
  await f.locator('[data-put="lead"]').nth(1).selectOption('2');
  await f.locator('[data-trust]').first().selectOption('yes');
  await f.waitForSelector('text=Only admins and state planners see it.');
  await f.click('[data-act="planTab"][data-v="joiners"]');
  await sound(f, `${size}, plan joiners`);
  await picture(page, f, `${size}-plan-joiners`);
  await f.click('[data-act="planTab"][data-v="groups"]');
  await f.locator('[data-act="fill"]').first().click();
  await f.locator('[data-joiner="0"][data-f="hero"]').first().selectOption('norah');
  await sound(f, `${size}, plan groups`);
  await picture(page, f, `${size}-plan-groups`);
  await go(f, 'sheet');
  expect(await f.locator('th', { hasText: 'Assignment' }).count() > 0 && await f.locator('td', { hasText: 'RALLY LEAD' }).count() > 0, `${size}: the plan is missing in the state sheet`);
  await go(f, 'roster');
  await f.locator('.person').nth(4).click();
  for (const v of ['', 'fix', 'pin', 'role', 'remove']) {
    if (v) await f.click(`[data-act="staffAct"][data-v="${v}"]`);
    await sound(f, `${size}, player details ${v}`);
    if (!v || v === 'role') await picture(page, f, `${size}-person${v}`);
    if (v) await f.click('[data-act="staffAct"][data-v=""]');
  }
  await context.close();
}

/* Reads the page's own sample pictures. They are small, so a value may stay empty, but it must never be wrong. */
const only = (got, want, what) => expect(got === '' || got === want, `${what}: read "${got}" instead of "${want}"`);
const sample = n => path.join(ROOT, 'images', `sample-${n}.webp`);
const pastePicture = (f, where, file) => f.evaluate(([w, b64]) => {
  const data = new DataTransfer();
  if (b64) data.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'image.webp', { type: 'image/webp' }));
  else data.setData('text/plain', 'only text');
  document.querySelector(w).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, [where, file ? fs.readFileSync(file).toString('base64') : '']);
async function live(browser, backend) {
  const size = 'phone';
  const { context, page, f } = await open(browser, size, true);
  const box = k => f.locator(`[data-bind="${k}"]`);
  const value = k => box(k).inputValue();
  const press = text => f.locator('.btn', { hasText: text }).first().click();
  const done = text => f.waitForFunction(t => document.body.innerText.includes(t), text);
  expect(!await f.locator('text=Look around').count(), 'the demo shows in the real tracker');
  await f.click('[data-act="door"][data-v="new"]');
  await f.setInputFiles('[data-files="door"]', sample('profile'));
  await done('Please check every green box');
  only(await value('id'), '123456789', 'sample profile, Account ID');
  only(await value('name'), 'Snowfox', 'sample profile, name');
  only(await value('tag'), 'AAA', 'sample profile, tag');
  /* The same picture pasted: Ctrl+V first, then through the button, which this frame doesn't let look at the clipboard */
  await box('name').fill('');
  await pastePicture(f, '#main .card', sample('profile'));
  await f.waitForFunction(() => document.querySelector('[data-bind="name"]').value === 'Snowfox');
  await box('name').fill('');
  await f.click('[data-act="paste"]');
  await f.waitForSelector('#pastespot');
  expect(await f.evaluate(() => document.activeElement.id) === 'pastespot', 'the box to paste into is not ready for Ctrl+V');
  await sound(f, 'live, the box to paste into');
  await picture(page, f, 'live-paste');
  await pastePicture(f, '#pastespot', '');
  await done('No copied screenshot was found');
  await pastePicture(f, '#pastespot', sample('profile'));
  await f.waitForFunction(() => document.querySelector('[data-bind="name"]').value === 'Snowfox');
  expect(!await f.locator('#pastespot').count(), 'the box to paste into stays open');
  await box('id').fill(' ID: 123456789 ');
  await box('name').fill('Snow <b>fox</b> ❄');
  await box('tag').fill('AAA');
  await box('rank').selectOption('R4');
  await sound(f, 'live, register');
  await f.click('[data-act="how"][data-v="own"]');
  await box('pin').fill('482913');
  await box('pin2').fill('482914');
  await press('Register');
  await done('The two PINs are not the same.');
  expect(await value('name') === 'Snow <b>fox</b> ❄', 'the form lost its text after an error');
  await box('pin2').fill('482913');
  await press('Register');
  await f.waitForSelector('.slot');
  expect((await f.locator('#headRight').innerText()).includes('Snow <b>fox</b> ❄'), 'the name is not shown as typed');
  await press('Full battle');
  await f.click('.slot[data-v="9"]');
  await press('Save my times');
  await done('Saved: 12:00-16:30 UTC');
  await picture(page, f, 'live-time');
  await press('Add my Chief Profile');
  await f.setInputFiles('[data-files="chief"]', [sample('profile'), sample('gear')]);
  await done('2 screenshots read');
  await sound(f, 'live, Chief Profile read');
  await picture(page, f, 'live-chief');
  only(await value('power'), '500.0M', 'sample profile, power');
  only(await value('furnace'), 'fc8', 'sample profile, Furnace');
  for (const [p, g] of Object.entries({ helm: 'mythic-2-2', watch: 'mythic-2-3', coat: 'mythic-2-1', pants: 'mythic-2-2', ring: 'mythic-1-3', cane: 'mythic-2-3' })) only(await value(`gear.${p}`), g, `sample profile, ${p}`);
  for (const i of [0, 1, 2]) only(await value(`charms.helm.${i}`), '5', 'sample gear, charm');
  await box('power').fill('lots');
  await press('Save my Chief Profile');
  await done('The city power is not clear');
  await box('power').fill('1.4b');
  await box('gear.coat').selectOption('legendary-6-3');
  await press('Save my Chief Profile');
  await done('Saved. Thank you!');
  await go(f, 'troops');
  await f.setInputFiles('[data-files="troops"]', sample('camp'));
  await done('1 screenshot read');
  only(await value('troops.inf.fc'), '8', 'sample camp, FC');
  only(await value('troops.inf.t'), '11', 'sample camp, tier');
  await box('troops.inf.fc').selectOption('10');
  await box('troops.inf.t').selectOption('11');
  await box('troops.lan.fc').selectOption('9');
  await press('Save my troops');
  await done('both the FC level and the tier for Lancer');
  await box('troops.lan.t').selectOption('10');
  await press('Save my troops');
  await done('Saved. Thank you!');
  await go(f, 'rally');
  await f.click('[data-act="joiner"][data-v="norah"]');
  await f.click('[data-act="wants"][data-v="lead"]');
  await f.click('[data-act="mode"][data-v="manual"]');
  await box('rally.report.infAtk').fill('2449,5%');
  await box('rally.report.infDef').fill('many');
  await press('Save');
  await done('The value for Infantry Defense is not clear');
  await box('rally.report.infDef').fill('1,900.5');
  await f.click('[data-act="leadHero"][data-v="edith"]');
  await box('rally.heroes.edith.stars').selectOption('5');
  await press('Save');
  await done('Saved. Thank you!');
  const kept = backend.box.all_()[0].m.rally;
  expect(kept.report.infAtk === 2449.5 && kept.report.infDef === 1900.5 && kept.heroes.edith.stars === 5 && kept.joiners[0] === 'norah', `the rally details were saved as ${JSON.stringify(kept)}`);
  /* Coming back on the same phone keeps the player signed in, with everything there */
  await page.reload();
  const g = page.frames()[1];
  await g.waitForSelector('.slot');
  expect(await g.locator('.slot[aria-pressed="true"]').count() === 9, 'the saved times are not there after coming back');
  await go(g, 'chief');
  expect(await g.locator('[data-bind="power"]').inputValue() === '1.4B' && await g.locator('[data-bind="gear.coat"]').inputValue() === 'legendary-6-3', 'the Chief Profile is not there after coming back');
  await context.close();

  /* The player becomes the admin, and another one registers */
  backend.admin('123456789');
  backend.call({ action: 'register', id: '987654321', name: 'Ember', tag: 'BBB', rank: 'R2', pin: '739164' });
  const b = await open(browser, 'computer', true);
  const h = b.f;
  await h.locator('[data-bind="id"]').fill('123456789');
  await h.locator('[data-bind="pin"]').fill('111112');
  await h.locator('.btn.main').click();
  await h.waitForFunction(() => /wrong/.test(document.body.innerText));
  await h.locator('[data-bind="pin"]').fill('482913');
  await h.locator('.btn.main').click();
  await h.waitForSelector('.slot');
  await go(h, 'roster');
  expect(await h.locator('.person').count() === 2, 'the admin does not see both players');
  await h.locator('.person', { hasText: 'Snow' }).click();
  expect((await h.locator('.detail').innerText()).includes('Legendary T6, 3 stars'), 'the gear is missing in the details');
  await h.locator('.detail [data-act="check"]').click();
  await h.waitForSelector('.pill.ok');
  await h.locator('.person', { hasText: 'Ember' }).click();
  await h.click('[data-v="role"]');
  await h.locator('[data-role]').selectOption('rep');
  await h.locator('.btn', { hasText: 'Save the role' }).click();
  expect(await h.locator('[data-sure]').count() === 1, 'a role was given without the confirmation');
  await h.locator('[data-sure]').check();
  await h.locator('.btn', { hasText: 'Save the role' }).click();
  await h.waitForFunction(() => /Represents BBB/.test(document.body.innerText));
  await h.click('[data-v="pin"]');
  await h.locator('.btn', { hasText: 'Reset the PIN' }).click();
  const pin = (await h.locator('.pin').innerText()).trim();
  await go(h, 'plan');
  await h.locator('[data-put="lead"]').first().selectOption('0');
  await h.locator('[data-act="savePlan"]').click();
  await h.waitForSelector('text=The plan is saved.');
  expect(backend.sheets['Rally Plan'].rows[1][2] === 'Rally lead', 'the plan is not in the Sheet');
  await go(h, 'insights');
  await sound(h, 'live, insights');
  await go(h, 'sheet');
  await h.locator('[data-act="copy"]').last().click();
  await h.waitForFunction(() => /Copied/.test(document.body.innerText));

  /* The admin turns the registration code on: without it nobody new gets in */
  await go(h, 'settings');
  await h.click('[data-act="setCode"][data-v="on"]');
  await h.waitForSelector('text=The new code works now.');
  const code = (await h.locator('.pin').innerText()).trim();
  await sound(h, 'live, settings with a code');
  await picture(b.page, h, 'live-settings');
  const d = await open(browser, 'phone', true);
  await d.f.click('[data-act="door"][data-v="new"]');
  for (const [k, v] of Object.entries({ id: '555555555', name: 'Pip', tag: 'BBB', code: 'nope' })) await d.f.locator(`[data-bind="${k}"]`).fill(v);
  await d.f.locator('[data-bind="rank"]').selectOption('R1');
  await d.f.locator('.btn.main', { hasText: 'Register' }).click();
  await d.f.waitForSelector('text=The registration code is wrong.');
  await d.f.locator('[data-bind="code"]').fill(code.toLowerCase());
  await d.f.locator('.btn.main', { hasText: 'Register' }).click();
  /* The random PIN is shown once, and works */
  const signIn = async (fields, long) => {
    await d.f.click('#nav [data-v="account"]');
    await d.f.locator('[data-act="leave"]').first().click();
    if (long) await d.f.click('[data-act="long"][data-v="1"]');
    for (const [k, v] of Object.entries(fields)) await d.f.locator(`[data-bind="${k}"]`).fill(v);
    if (long) await picture(d.page, d.f, 'live-signin-long');
    await d.f.locator('.btn.main').click();
    await d.f.waitForSelector('.slot');
    if (long) { await d.f.click('#nav [data-v="account"]'); await d.f.locator('[data-act="leave"]').first().click(); await d.f.click('[data-act="long"][data-v=""]'); for (const [k, v] of Object.entries(long)) await d.f.locator(`[data-bind="${k}"]`).fill(v); }
  };
  await d.f.waitForSelector('text=Save your PIN');
  const random = (await d.f.locator('.pin').innerText()).trim();
  expect(/^\d{6}$/.test(random) && !await d.f.locator('#nav button').count(), `the random PIN is "${random}"`);
  await sound(d.f, 'live, the PIN to save');
  await picture(d.page, d.f, 'live-save-pin');
  await d.f.click('[data-act="copyMade"]');
  await d.f.waitForSelector('text=Copied');
  await d.f.click('[data-act="savedMade"]');
  await d.f.waitForSelector('.slot');
  await signIn({ id: '555555555', pin: random });
  /* From the PIN to a long code */
  await d.f.click('#nav [data-v="account"]');
  await d.f.click('[data-act="how"][data-v="long"]');
  await d.f.locator('[data-bind="old"]').fill(random);
  await d.f.locator('[data-form="pin"] button:not([type="button"])').click();
  await d.f.waitForSelector('text=Save your long code');
  const long = (await d.f.locator('.pin').innerText()).trim();
  expect(/^\d{4} \d{4} \d{4} \d{4}$/.test(long), `the long code is "${long}"`);
  await sound(d.f, 'live, the long code to save');
  await picture(d.page, d.f, 'live-save-long');
  await d.f.click('[data-act="savedMade"]');
  await signIn({ key: long }, { id: '555555555', pin: random });
  await d.f.locator('.btn.main').click();
  await d.f.waitForSelector('text=The Account ID or the PIN is wrong.');
  await d.f.click('[data-act="long"][data-v="1"]');
  await d.f.locator('[data-bind="key"]').fill(long);
  await d.f.locator('.btn.main').click();
  await d.f.waitForSelector('.slot');
  expect(backend.box.all_().some(x => x.m.id === '555555555'), 'the right code does not let a new player in');
  await d.f.click('#nav [data-v="account"]');
  await d.f.click('[data-act="setup"][data-v="delete"]');
  await d.f.click('[data-act="deleteMe"]');
  await d.f.waitForSelector('text=Your record is deleted.');
  await d.context.close();
  await h.click('[data-act="setup"][data-v="code"]');
  await h.click('[data-act="setCode"][data-v="on"]');
  await h.waitForFunction(old => document.querySelector('.pin') && document.querySelector('.pin').textContent.trim() !== old, code);
  await h.click('[data-act="setCode"][data-v=""]');
  await h.waitForSelector('text=The code is off.');
  await b.context.close();

  /* The representative signs in with the new PIN, has to choose their own, and sees only BBB */
  const c = await open(browser, 'phone', true);
  const r = c.f;
  await r.locator('[data-bind="id"]').fill('987654321');
  await r.locator('[data-bind="pin"]').fill(pin);
  await r.locator('.btn.main').click();
  await r.waitForSelector('text=Choose how you sign in');
  await r.click('[data-act="how"][data-v="own"]');
  await r.locator('[data-bind="old"]').fill(pin);
  await r.locator('[data-bind="pin"]').fill('550917');
  await r.locator('[data-bind="pin2"]').fill('550917');
  await r.locator('.btn.main').click();
  await r.waitForSelector('.slot');
  await go(r, 'roster');
  expect(await r.locator('.person').count() === 1 && !(await r.locator('body').innerText()).includes('Snow'), 'a representative sees another alliance');
  expect(!await r.locator('#nav [data-v="settings"], #nav [data-v="plan"]').count(), 'a representative sees the settings or the plan');
  await go(r, 'account');
  await r.click('[data-act="setup"][data-v="delete"]');
  await r.click('[data-act="deleteMe"]');
  await r.waitForSelector('text=Your record is deleted.');
  await c.context.close();
}

(async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  await new Promise(done => server.listen(0, done));
  const backend = fake.create();
  const service = await fake.serve(backend, 0);
  backendUrl = `http://localhost:${service.address().port}/`;
  const browser = await chromium.launch();
  await Promise.all([...Object.keys(SIZES).map(s => demo(browser, s).catch(e => problems.push(`${s}: stopped, ${e.message}`))), live(browser, backend).catch(e => problems.push(`live: stopped, ${e.message} ${(e.stack.match(/check_page\.js:\d+/g) || []).join(' ')}`))]);
  await browser.close();
  server.close();
  service.close();
  console.log(problems.length ? `${problems.length} problems:\n- ${[...new Set(problems)].join('\n- ')}` : `Passed: ${checks} checks.`);
  process.exit(problems.length ? 1 : 0);
})();
