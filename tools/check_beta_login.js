#!/usr/bin/env node
/* The login in front of the beta page (functions/_middleware.js): runs it here as Cloudflare does, with passwords made up on the spot, and then
   opens the page through it in a browser. Usage: node tools/check_beta_login.js [folder for screenshots]      needs Playwright
   Exit code 0 = passed, 1 = problems found. */
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = process.argv[2];
const BETA = 'https://beta.wos-svs-2931.pages.dev';
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' };
const made = () => crypto.randomBytes(12).toString('hex');
const env = { BETA_MEMBER_PASSWORD: made(), BETA_REP_PASSWORD: made(), BETA_ADMIN_PASSWORD: made() };
const file = url => {
  const f = path.join(ROOT, path.normalize(decodeURIComponent(new URL(url).pathname)).replace(/\/$/, '/index.html'));
  return fs.existsSync(f) ? new Response(fs.readFileSync(f), { headers: { 'Content-Type': TYPES[path.extname(f)] || 'text/plain', 'Cache-Control': 'public, max-age=0' } }) : new Response('', { status: 404 });
};

(async () => {
  const code = fs.readFileSync(path.join(ROOT, 'functions/_middleware.js'), 'utf8');
  const fresh = async () => (await import(`data:text/javascript;base64,${Buffer.from(`${code}\n//${made()}`).toString('base64')}`)).onRequest;
  let run = await fresh();
  let served = 0;
  const call = (where, { set = env, cookie, form, method, origin = BETA, ip = '1.1.1.1' } = {}) => {
    const url = where.startsWith('https:') ? where : BETA + where;
    const headers = { 'CF-Connecting-IP': ip, ...(cookie && { Cookie: cookie }), ...(form && { Origin: origin }) };
    const request = new Request(url, { method: method || (form ? 'POST' : 'GET'), headers, body: form && new URLSearchParams(form) });
    const get = () => { served += 1; return file(url); };
    return run({ request, env: { ...set, ASSETS: { fetch: async u => { served += 1; return file(String(u)); } } }, next: async () => get() });
  };
  const logIn = async (name, password, more) => { const r = await call('/beta-login', { form: { name, password }, ...more }); return { r, cookie: (r.headers.get('Set-Cookie') || '').split(';')[0] }; };
  const FILES = ['/', '/index.html', '/app.js', '/config.js', '/demo.js', '/chat-format.js', '/images/icon-512.png', '/backend/Code.gs', '/README.md', '//app.js', '/%61pp.js', '/functions/_middleware.js', '/nothing'];
  const locked = async (what, options) => {
    served = 0;
    for (const f of FILES) for (const method of ['GET', 'HEAD']) {
      const r = await call(f, { ...options, method });
      assert([401, 503].includes(r.status), `${what}: ${method} ${f} answers ${r.status}`);
      assert(!/SvS Battle Attendance|SVS_BACKEND|Frostbite/.test(await r.text()), `${what}: ${f} shows the page`);
    }
    assert.strictEqual(served, 0, `${what}: a file was read`);
  };

  /* Locked without a login, and while the passwords are missing, short or the same */
  await locked('no login');
  await locked('no passwords', { set: {} });
  await locked('short passwords', { set: { BETA_MEMBER_PASSWORD: 'short', BETA_REP_PASSWORD: ' ', BETA_ADMIN_PASSWORD: '12345678901' } });
  const twice = made();
  const why = async set => (await call('/', { set })).text();
  assert(/MEMBER_PASSWORD: not set/.test(await why({})), "doesn't say that a password is missing");
  const short = await why({ BETA_MEMBER_PASSWORD: 'tiny-secret', BETA_REP_PASSWORD: twice, BETA_ADMIN_PASSWORD: twice });
  assert(/MEMBER_PASSWORD: too short/.test(short) && /ADMIN_PASSWORD: the same as another/.test(short) && !short.includes('tiny-secret') && !short.includes(twice), 'the reasons are wrong, or show a password');
  await locked('the same password everywhere', { set: { BETA_MEMBER_PASSWORD: twice, BETA_REP_PASSWORD: twice, BETA_ADMIN_PASSWORD: twice } });
  assert.strictEqual((await logIn('admin', twice, { set: { ...env, BETA_MEMBER_PASSWORD: twice, BETA_ADMIN_PASSWORD: twice } })).r.status, 401, 'a password that two logins share opens the admin view');
  assert.strictEqual((await logIn('admin', '', { set: { ...env, BETA_ADMIN_PASSWORD: '' } })).r.status, 401, 'an empty password opens a login that is not set');

  /* Each login opens its own view */
  const passes = {};
  for (const [name, role, password] of [['member', 'member', env.BETA_MEMBER_PASSWORD], ['Alliance Rep', 'rep', env.BETA_REP_PASSWORD], [' ADMIN ', 'admin', ` ${env.BETA_ADMIN_PASSWORD} `]]) {
    const { r, cookie } = await logIn(name, password);
    assert(r.status === 303 && r.headers.get('Location') === '/' && /HttpOnly/.test(r.headers.get('Set-Cookie')) && /Secure/.test(r.headers.get('Set-Cookie')), `${name}: ${r.status}`);
    passes[role] = cookie;
    const config = await call('/config.js', { cookie });
    assert(new RegExp(`SVS_BETA_ROLE = '${role}'`).test(await config.text()) && config.headers.get('Cache-Control') === 'no-store', `${name}: config.js`);
    const app = await call('/app.js', { cookie });
    assert(app.status === 200 && /^private/.test(app.headers.get('Cache-Control')) && /The page\. Rules/.test(await app.text()), `${name}: app.js`);
  }
  /* Nobody gets in with another login's password, or a pass that was changed, has ended or was made with an old password */
  assert.strictEqual((await logIn('admin', env.BETA_MEMBER_PASSWORD)).r.status, 401, "the member's password opens the admin view");
  assert.strictEqual((await logIn('constructor', 'x')).r.status, 401);
  await locked("a member's pass changed to admin", { cookie: passes.member.replace('=member.', '=admin.') });
  await locked('a longer pass', { cookie: passes.admin.replace(/\.\d{13}\./, '.9999999999999.') });
  await locked('no signature', { cookie: passes.admin.replace(/\.\w+$/, '.') });
  await locked('odd cookies', { cookie: '__Host-beta=admin; x=1; __Host-beta' });
  await locked('a new password', { cookie: passes.admin, set: { ...env, BETA_ADMIN_PASSWORD: made() } });
  const now = Date.now;
  Date.now = () => now() + 8 * 864e5;
  await locked('a pass from 8 days ago', { cookie: passes.admin });
  Date.now = now;
  const out = await call('/beta-logout', { cookie: passes.admin });
  assert(out.status === 303 && /Max-Age=0/.test(out.headers.get('Set-Cookie')), 'logging out');
  assert.strictEqual((await logIn('admin', env.BETA_ADMIN_PASSWORD, { origin: 'https://example.com' })).r.status, 403, 'a login sent from another site');
  /* Trying passwords */
  run = await fresh();
  for (let n = 0; n < 10; n += 1) assert.strictEqual((await logIn('admin', made(), { ip: '2.2.2.2' })).r.status, 401);
  assert.strictEqual((await logIn('admin', env.BETA_ADMIN_PASSWORD, { ip: '2.2.2.2' })).r.status, 429, 'passwords can be tried without end');
  assert.strictEqual((await logIn('admin', env.BETA_ADMIN_PASSWORD, { ip: '3.3.3.3' })).r.status, 303, 'another visitor is stopped too');
  /* The live page never gets a login */
  for (const host of ['https://wos-svs-2931.pages.dev', 'https://svs.oxpro.stream', 'https://beta-wos-svs-2931.pages.dev']) {
    for (const set of [env, {}]) {
      const r = await call(`${host}/config.js`, { set });
      assert(r.status === 200 && !/SVS_BETA_ROLE/.test(await r.text()) && r.headers.get('Cache-Control') === 'public, max-age=0', `${host} is changed`);
    }
  }

  /* In a browser */
  const browser = await chromium.launch();
  for (const [role, sees, not] of [['admin', ['roster', 'plan', 'settings'], []], ['rep', ['roster'], ['settings']], ['member', ['time', 'troops'], ['roster', 'plan', 'settings']]]) {
    const phone = role !== 'rep';
    const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } });
    await context.addInitScript(() => localStorage.setItem('wos_resource_event_stacker_lang_v1', 'en'));
    const outside = [];
    await context.route('**/*', async route => {
      const q = route.request();
      if (/^(data|blob):/.test(q.url())) return route.continue();
      if (!q.url().startsWith(BETA)) { if (/google\.com|gstatic\.com\/firebase|firestore/.test(q.url())) outside.push(q.url()); return route.abort(); }
      const r = await call(q.url(), { cookie: (await context.cookies(BETA)).map(c => `${c.name}=${c.value}`).join('; ') });
      return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
    });
    const p = await context.newPage();
    p.setDefaultTimeout(15000);
    p.on('pageerror', e => assert.fail(`${role}: ${e.message}`));
    await p.goto(`${BETA}/`);
    assert(await p.locator('input').count() === 2 && !/Battle Attendance/.test(await p.content()), 'the login page');
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'the login page is too wide');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `login-${phone ? 'phone' : 'computer'}.png`) });
    await context.addCookies([{ name: '__Host-beta', value: passes[role].split('=')[1], url: `${BETA}/`, secure: true, httpOnly: true }]);
    await p.goto(`${BETA}/`);
    await p.waitForSelector('#nav [data-act="view"]');
    const views = await p.locator('#nav [data-act="view"]').evaluateAll(list => list.map(b => b.dataset.v));
    assert(sees.every(v => views.includes(v)) && !not.some(v => views.includes(v)), `${role} sees ${views}`);
    assert(/You are in the .* view/.test(await p.locator('#main .note').first().innerText()), `${role}: the note`);
    assert(await p.locator('a[href="/beta-logout"]').count() === 1, `${role}: no way to log out`);
    await p.waitForTimeout(700);
    assert(await p.locator('#update-notice').isHidden(), `${role}: offers a new version that doesn't exist`);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `in-${role}.png`) });
    assert.deepStrictEqual(outside, [], role);
    await context.close();
  }
  await browser.close();
  console.log('Passed: the beta login.');
})().catch(e => { console.error(e.message); process.exit(1); });
