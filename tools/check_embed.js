#!/usr/bin/env node
/* Uses the tracker inside a frame inside a frame on another origin, as the Google Site shows it, with room to spare below.
   The site around it must not scroll, because on a phone nobody could scroll it back. Then a site that is stuck scrolled
   down, with the tracker's top behind the site's bar, and browsers that forget the sign-in.
   Usage: node tools/check_embed.js   (after check_embed.js in the Event Guide)   Exit code 0 = passed */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp' };
const problems = [];
const watch = '<script>window.moved = 0; addEventListener("scroll", () => { window.moved += 1; }, true);</script>';
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  const { port } = server.address();
  const page = html => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`<!DOCTYPE html><meta name="viewport" content="width=device-width, initial-scale=1">${watch}${html}`); };
  if (url === '/site') return page(`<style>body{margin:0;height:100vh;overflow:hidden}header{height:56px}main{height:calc(100vh - 56px);overflow:hidden}div{height:calc(100vh + 144px)}iframe{width:100%;height:calc(100vh - 56px);border:0;display:block}</style><header>Site</header><main><div><iframe src="http://127.0.0.1:${port}/wrapper"></iframe></div></main>`);
  if (url === '/stuck') return page(`<style>body{margin:0}header{position:fixed;top:0;left:0;right:0;height:56px;background:#212121;z-index:1}main{padding-top:56px}iframe{width:100%;height:calc(100vh + 136px);border:0;display:block}</style><header></header><main><iframe src="http://127.0.0.1:${port}/wrapper"></iframe></main>`);
  if (url === '/wrapper') return page(`<style>body{margin:0;height:calc(100vh + 200px)}iframe{width:100%;height:100vh;border:0;display:block}</style><iframe src="http://localhost:${port}/?tracker"></iframe>`);
  const file = path.join(ROOT, path.normalize(decodeURIComponent(url)).replace(/\/$/, '/index.html'));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  return res.end(path.basename(file) === 'config.js' ? "window.SVS_BACKEND = '';" : fs.readFileSync(file));
});

async function open(browser, name, options, site, before) {
  const context = await browser.newContext({ locale: 'en-US', ...options });
  await context.route(url => !/^(localhost|127\.0\.0\.1)$/.test(url.hostname), route => route.abort());
  if (before) await context.addInitScript(before);
  const page = await context.newPage();
  page.on('pageerror', error => problems.push(`${name}: ${error.message}`));
  await page.goto(`http://localhost:${server.address().port}/${site}`);
  let tracker;
  for (let i = 0; i < 100 && !tracker; i += 1) {
    tracker = page.frames().find(f => f.url().includes('?tracker'));
    if (!tracker) await page.waitForTimeout(100);
  }
  await tracker.waitForSelector('#main .card');
  await tracker.waitForFunction(() => window.Guests);
  return { context, page, tracker };
}

async function visit(browser, name, options) {
  const { context, page, tracker } = await open(browser, name, options, 'site');
  const outer = page.frames().filter(f => f !== tracker);
  /* Clicks from inside the page, because Playwright's own click scrolls every frame to reach its target */
  const click = async selector => {
    await tracker.waitForSelector(selector, { state: 'attached' });
    await tracker.evaluate(s => document.querySelector(s).click(), selector);
    await page.waitForTimeout(120);
    for (const frame of outer) if (await frame.evaluate(() => { const n = window.moved; window.moved = 0; return n; })) problems.push(`${name}, ${selector}: the site around the tracker scrolled`);
  };
  const reach = async what => {
    const bad = await tracker.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const box = document.getElementById('foot').getBoundingClientRect();
      return box.bottom > window.innerHeight - parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--covered') || 0) + 1;
    });
    if (bad) problems.push(`${name}, ${what}: the end of the page stays behind the browser's bar`);
  };
  /* The language window: its last language and its button can be reached above the covered strip */
  if (!await tracker.evaluate(() => {
    const card = document.querySelector('#lang-modal .modal-card').getBoundingClientRect();
    const covered = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--covered') || 0);
    const list = document.querySelector('#lang-modal .modal-body-scroll');
    list.scrollTop = list.scrollHeight;
    return card.top >= 0 && card.bottom <= window.innerHeight - covered + 1 && document.querySelector('#lang-options-grid button:last-child').getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 1;
  })) problems.push(`${name}: the language window is not reachable`);
  await click('#lang-close-btn');
  await click('[data-act="door"][data-v="new"]');
  for (const how of ['own', 'long', 'random', 'password']) await click(`[data-act="how"][data-v="${how}"]`);
  await reach('register');
  for (const [k, v] of Object.entries({ id: '555555555', name: 'Pip', tag: 'BBB', rank: 'R1' })) await tracker.evaluate(([key, value]) => { const el = document.querySelector(`[data-bind="${key}"]`); el.focus({ preventScroll: true }); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]);
  await click('main form button.main');
  await click('[data-act="copyMade"]');
  await click('[data-act="savedMade"]');
  await click('[data-time-mode="local"]');
  await click('.slot[data-v="0"]');
  await click('[data-act="saveTime"]');
  for (const v of ['chief', 'troops', 'account']) {
    await tracker.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await click(`#nav [data-v="${v}"]`);
    if (await tracker.evaluate(() => window.scrollY)) problems.push(`${name}, ${v}: the page does not start at its top`);
    await reach(v);
  }
  await click('[data-act="leave"]');
  await click('[data-act="demo"][data-v="900000001"]');
  for (const v of ['roster', 'insights', 'history', 'sheet', 'plan', 'settings']) { await click(`#nav [data-v="${v}"]`); await tracker.waitForFunction(() => !/Loading/.test(document.getElementById('main').innerText)); await reach(v); }
  await click('#nav [data-v="roster"]');
  await click('#grid tr:last-child .person');
  await popup(tracker, name);
  await click('#popup [data-act="staffAct"][data-v="fix"]');
  await click('#popup .modal-close');
  await click('#grid tr:last-child .look');
  await click('#popup .modal-close');
  await click('#grid .asg');
  await click('#btn-guests');
  await context.close();
}

/* A player's details: the button to close is on screen, and so is the last button once scrolled to, above the covered strip */
async function popup(tracker, name, top = 0) {
  await tracker.waitForTimeout(500);
  const bad = await tracker.evaluate(t => {
    const covered = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--covered') || 0);
    const body = document.querySelector('#popup .modal-body-scroll');
    const y = window.scrollY;
    body.scrollTop = body.scrollHeight;
    const x = document.querySelector('#popup .modal-close').getBoundingClientRect();
    const last = [...document.querySelectorAll('#popup .detail button')].pop().getBoundingClientRect();
    const out = [x.top < t && 'its close button is out of reach', last.bottom > window.innerHeight - covered + 1 && 'its last button stays behind the bar', last.top < x.bottom && 'its last button is behind the heading', body.scrollWidth > body.clientWidth && 'it is too wide', window.scrollY !== y && 'the page moved'].filter(Boolean);
    body.scrollTop = 0;
    return out;
  }, top);
  bad.forEach(b => problems.push(`${name}, the pop-up: ${b}`));
}

async function stuck(browser) {
  const name = 'phone, site stuck scrolled down';
  const { context, page, tracker } = await open(browser, name, { viewport: { width: 390, height: 700 }, screen: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'stuck');
  const top = async selector => Math.round(56 - await page.evaluate(() => window.scrollY) + await tracker.evaluate(s => document.querySelector(s).getBoundingClientRect().top, selector));
  const move = async y => { await page.evaluate(n => window.scrollTo(0, n), y); await page.waitForTimeout(700); };
  await page.waitForTimeout(700);
  const title = await top('h1');
  await move(192);
  if (Math.abs(await top('h1') - title) > 2) problems.push(`${name}: the title is at ${await top('h1')}px instead of ${title}px`);
  if (await top('#lang-modal .modal-card') < 56) problems.push(`${name}: the language window is behind the bar`);
  await tracker.evaluate(() => document.querySelector('#lang-close-btn').click());
  /* The pop-up with a player's details keeps clear of the bar too, and moves when the site does */
  await tracker.evaluate(() => document.querySelector('[data-act="demo"][data-v="900000001"]').click());
  await tracker.waitForSelector('#nav [data-v="roster"]', { state: 'attached' });
  await tracker.evaluate(() => document.querySelector('#nav [data-v="roster"]').click());
  await tracker.waitForSelector('#grid .person', { state: 'attached' });
  await tracker.evaluate(() => document.querySelector('#grid .person').click());
  await page.waitForTimeout(700);
  if (await top('#popup .modal-close') < 56) problems.push(`${name}: the pop-up is behind the bar`);
  await popup(tracker, name);
  await move(0);
  const down = await top('#popup .modal-card');
  if (down < 56 || down > 76) problems.push(`${name}: the pop-up is at ${down}px after the site moved back`);
  await tracker.evaluate(() => document.querySelector('#popup .modal-close').click());
  if (Math.abs(await top('h1') - title) > 2) problems.push(`${name}: the title does not come back`);
  await context.close();
}

/* The page says when a sign-in won't last: blocked storage, and Apple's browsers inside another site */
async function forgetful(browser) {
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const note = 'text=your browser signs you out when it closes';
  for (const [name, before, wanted] of [
    ['a browser that keeps it', null, 0],
    ['blocked storage', () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }); }, 1],
    ['an iPhone', () => { Object.defineProperty(navigator, 'vendor', { get: () => 'Apple Computer, Inc.' }); }, 1]
  ]) {
    const { context, tracker } = await open(browser, name, phone, 'site', before);
    if (await tracker.locator(note).count() !== wanted) problems.push(`${name}: the note about signing in again is ${wanted ? 'missing' : 'there'}`);
    if (name === 'blocked storage' && await tracker.locator('#lang-modal:not(.hidden)').count()) problems.push(`${name}: the language window would open every time`);
    await context.close();
  }
}

(async () => {
  await new Promise(done => server.listen(0, done));
  const browser = await chromium.launch();
  await Promise.all([
    visit(browser, 'computer', { viewport: { width: 1867, height: 956 } }),
    visit(browser, 'phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
    visit(browser, 'small phone', { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true }),
    stuck(browser), forgetful(browser)
  ].map(p => p.catch(e => problems.push(`stopped: ${e.message.split('\n')[0]} ${(e.stack.match(/check_embed\.js:\d+/g) || []).join(' ')}`))));
  await browser.close();
  server.close();
  problems.forEach(p => console.log('PROBLEM:', p));
  console.log(problems.length ? `${problems.length} problems` : 'Passed: the tracker inside another site.');
  process.exit(problems.length ? 1 : 0);
})();
