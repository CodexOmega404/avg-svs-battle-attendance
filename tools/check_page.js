#!/usr/bin/env node
/* Opens the page in a sandboxed frame like the one Google Sites uses, on a phone and a computer, and goes through it.
   First the demo with its made-up players, then the real sign-in and saving against backend/Code.gs, run by tools/fake_backend.js.
   Usage: node tools/check_page.js [folder for screenshots] [live | came | own | demo | guests | troops | languages | admin [phone | small | computer [languages, such as ar,tr]]]
   (without a part: all of them; the size is for the demo and the admin pages, which on a slow computer need one at a time; needs Playwright)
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
const VIEWS = { time: 'Battle Time', chief: 'Chief Profile', troops: 'Troops', progress: 'My Progress', account: 'Account', roster: 'Roster', insights: 'Insights', history: 'History', sheet: 'State Sheet', plan: 'Rally Plan', settings: 'Settings' };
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

const CALENDAR = 'https://wos-events-2931.pages.dev/data/calendar.json'; // the turtle's dates
async function open(browser, size, live, lang = 'en', first = false, at = 0, own = '') {
  const context = await browser.newContext({ ...SIZES[size], timezoneId: 'Asia/Manila', locale: first ? lang : 'en-US' });
  await context.route(url => !['localhost', '127.0.0.1'].includes(url.hostname) && !/^fonts\./.test(url.hostname), route => { problems.push(`${size}: the page asked for ${route.request().url()}`); return route.abort(); });
  /* Without Firebase the page keeps the Rally Plan in the Sheet, as here. Saving to Firebase: tools/check_firebase.js */
  await context.route(url => url.href.startsWith('https://www.gstatic.com/firebasejs/'), route => route.abort());
  await context.route(url => url.href.startsWith(CALENDAR), route => route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { runs: [{ id: 'svsprep', start: '2026-12-28', end: '2027-01-01' }, { id: 'svsbattle', start: '2027-01-02', end: '2027-01-02' }] } }));
  if (!first) await context.addInitScript(code => { try { if (window.top !== window && !localStorage.getItem('wos_resource_event_stacker_lang_v1')) localStorage.setItem('wos_resource_event_stacker_lang_v1', code); } catch (e) { /* the outer page */ } }, lang);
  if (own) await context.route(url => url.pathname === '/live/config.js', route => route.fulfill({ contentType: 'text/javascript', body: `window.SVS_BACKEND = '${own}';` }));
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  if (at) await page.clock.install({ time: at });
  page.on('pageerror', e => problems.push(`${size}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.|ERR_|Estimating resolution|Detected \d+ diacritics|Clipboard API has been blocked/.test(m.text() + m.location().url)) problems.push(`${size}: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`${size}: ${r.status()} for ${r.url()}`); });
  await page.goto(`http://127.0.0.1:${server.address().port}/${live ? 'site-live' : 'site'}`);
  const f = page.frames()[1];
  await f.waitForSelector('#main .card');
  await f.waitForFunction(code => document.documentElement.lang === code && document.getElementById('main').lang === code, lang);
  return { context, page, f };
}
/* A time without its clock could be taken for the reader's own. Only the labels under the charts are bare: the line above them says it. */
async function clocks(f, where) {
  const bare = await f.evaluate(() => [...document.querySelectorAll('main *')].filter(el => !el.closest('svg') && !el.matches('.x') && [...el.childNodes].some(n => n.nodeType === 3 && /\d:\d\d/.test(n.data))
    && !/UTC|GMT|your time/i.test((el.closest('label, .when li, .slot > *') || el).textContent)).map(el => el.outerHTML.slice(0, 160)));
  expect(!bare.length, `${where}: a time without its clock: ${bare.slice(0, 3).join(' | ')}`);
  /* The game's time and the player's own, together, are two points of a list, each on its own line */
  const odd = await f.evaluate(() => {
    const lists = [...document.querySelectorAll('.when')].map(u => [...u.children].map(li => li.textContent.replace(/\s+/g, ' '))).filter(l => l.length !== 2 || !l.some(t => /^Game Time: UTC \d\d:\d\d/.test(t)) || !l.some(t => /^Your Time: \S.*\d/.test(t)));
    const loose = [...document.querySelectorAll('main p, main div, main small, main td, main option, #popup div, #header-date-pill')].filter(el => !el.querySelector('.when, .slot') && /UTC.*(·|;).*your time|your time.*(·|;).*UTC/i.test(el.textContent)).map(el => el.textContent.trim().slice(0, 90));
    return [...lists.map(l => l.join(' / ')), ...loose];
  });
  expect(!odd.length, `${where}: the two times don't have their own lines: ${odd.slice(0, 3).join(' | ')}`);
}
/* Nothing wider than the screen, no text cut off in a button, everything labelled, and no T11 or T12 without its name */
async function sound(f, where) {
  const bad = await f.evaluate(() => {
    const out = [];
    const w = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > w) out.push(`the page is ${document.documentElement.scrollWidth - w}px too wide`);
    document.querySelectorAll('button, .pill, .tile b, .seg').forEach(b => { if (b.scrollWidth > b.clientWidth + 1 && !b.matches('.person')) out.push(`"${b.textContent.trim().slice(0, 40)}" is cut off`); });
    document.querySelectorAll('input:not([hidden]), select, textarea').forEach(i => { if (!i.labels.length && !i.getAttribute('aria-label')) out.push(`a box has no label: ${i.outerHTML.slice(0, 80)}`); });
    document.querySelectorAll('button').forEach(b => { if (b.offsetHeight && b.offsetHeight < (b.closest('.rp-fieldset') ? 26 : 40) && b.id !== 'turtle-bye' && !b.closest('.grid, .sums, .rtools .seg')) out.push(`"${b.textContent.trim()}" is only ${b.offsetHeight}px high`); });
    document.querySelectorAll('img').forEach(i => { if (i.complete && !i.naturalWidth) out.push(`picture missing: ${i.src}`); });
    const said = [document.body.innerText, ...[...document.querySelectorAll('option')].map(o => o.textContent), ...[...document.querySelectorAll('[aria-label], [placeholder], [title], [alt]')].flatMap(e => ['aria-label', 'placeholder', 'title', 'alt'].map(a => e.getAttribute(a) || ''))];
    const bare = said.flatMap(t => t.match(/.{0,30}\bT1[12]\b(?!\s*\(?(Helios|Exalted)\b).{0,20}/g) || []).filter(x => !/(Helios|Exalted).*\(T1[12]\+\)/.test(x));
    if (bare.length) out.push(`a tier without its name: ${bare.slice(0, 3).join(' | ')}`);
    /* The open list of a dropdown has its own light ground, also where the box lies unseen over a dark picture: its words need dark letters there */
    const rgb = c => { const n = (c.match(/[\d.]+/g) || []).map(Number); return n.length > 3 && !n[3] ? null : n.slice(0, 3); };
    const light = c => c.map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
    const pale = new Set();
    document.querySelectorAll('select').forEach(el => [el, ...el.querySelectorAll('option:not(:disabled), optgroup')].forEach(o => {
      const ground = rgb(getComputedStyle(o).backgroundColor) || rgb(getComputedStyle(el).backgroundColor) || [255, 255, 255];
      const [a, b] = [light(ground), light(rgb(getComputedStyle(o).color) || ground)].sort((x, y) => y - x);
      if ((a + 0.05) / (b + 0.05) < 4.5) pale.add(el.getAttribute('aria-label') || el.outerHTML.slice(0, 80));
    }));
    if (pale.size) out.push(`the choices of ${pale.size} dropdowns can't be read: ${[...pale].slice(0, 4).join(', ')}`);
    if (/undefined|NaN|\[object|\bnull\b|=>/.test(document.body.innerText)) out.push(`odd text: ${document.body.innerText.match(/.{0,30}(undefined|NaN|\[object|\bnull\b|=>).{0,30}/)[0]}`);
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

/* The Rally Plan: chooses the first free players of the pop-up */
async function choosePlayers(f, kind, group = 0, count = 1) {
  await f.click(`[data-act="openPlayerPick"][data-g="${group}"][data-kind="${kind}"]`);
  const before = await f.locator('#pplist .pp-row.on').count();
  for (let i = 0; i < count; i += 1) await f.locator('#pplist .pp-row:not(.on)').first().click();
  expect(await f.locator('#pplist .pp-row.on').count() === before + count, `the pop-up does not show ${count} more chosen as ${kind}`);
  await f.click('[data-act="closePlayerPick"]');
}

/* Clearing one group asks first, leaves its name and every other group alone, and can be undone */
async function clearing(page, f, size) {
  const plan = () => f.evaluate(() => JSON.stringify([...document.querySelectorAll('.rp-card')].map(c => [[...c.querySelectorAll('input, select')].map(i => i.value), c.innerText, c.querySelectorAll('[data-act="openHeroPick"].empty').length])));
  const before = JSON.parse(await plan());
  await f.click('[data-act="askClear"][data-v="0"]');
  await sound(f, `${size}, clear a group`);
  await picture(page, f, `${size}-plan-clear`);
  await f.click('[data-act="keepGroup"]');
  expect(await plan() === JSON.stringify(before), `${size}: Cancel changes the plan`);
  await f.click('[data-act="askClear"][data-v="0"]');
  await f.click('[data-act="clearGroup"][data-v="0"]');
  const after = JSON.parse(await plan());
  const [[name, ...rest], text, empty] = after[0];
  expect(name === before[0][0][0] && !rest.some(Boolean) && empty === 11 && /ASSIGN LEAD PLAYERS \(0\)/i.test(text) && /\(0\/14\)/.test(text), `${size}: after clearing, the group holds ${JSON.stringify(after[0])}`);
  expect(JSON.stringify(after.slice(1)) === JSON.stringify(before.slice(1)), `${size}: clearing one group changes another`);
  expect(!await f.locator('[data-act="askClear"][data-v="0"]').count(), `${size}: an empty group can be cleared`);
  await picture(page, f, `${size}-plan-cleared`);
  await f.click('[data-act="undoClear"]');
  expect(await plan() === JSON.stringify(before), `${size}: Undo does not bring everything back`);
}

/* A lead takes over during the battle: chosen in Timing, said in words, and one tap sends the lead who is replaced to the other rally */
async function switching(page, f, size) {
  const names = g => f.locator(`.rp-lead-row:has([data-g="${g}"][data-lt]) .rp-lead-who bdi`).allInnerTexts();
  const box = g => f.locator(`[data-lswitch="${g}"]`);
  const PETS = 'takes over when pet buffs end';
  const [first, second] = await names(0);
  await f.click('[data-act="openPlayerPick"][data-g="1"][data-kind="lead"]');
  await f.fill('#popup [data-pfind]', second);
  await f.locator('#pplist .pp-row').first().click();
  await f.click('[data-act="closePlayerPick"]');
  const pick = (g, what, v) => box(g).locator(`[data-sw="${what}"]`).selectOption(v);
  const idOf = async name => f.locator('[data-g="0"][data-act="dropPlanPlayer"][data-kind="lead"]').evaluateAll((l, n) => l.find(b => b.closest('.rp-lead-row').innerText.includes(n)).dataset.id, name);
  const [one, two] = [await idOf(first), await idOf(second)];
  await f.click(`[data-act="dropPlanPlayer"][data-g="0"][data-id="${two}"]`);
  await f.click('[data-act="addSwitch"][data-g="0"]');
  await sound(f, `${size}, an empty lead switch`);
  await pick(0, 'when', '14:30');
  await pick(0, 'why', 'leave');
  await pick(0, 'who', two);
  expect((await box(0).innerText()).includes(`From 14:30 UTC, ${second} takes over from ${first}. Reason: Lead has to leave.`), `${size}: who, when and why read ${await box(0).innerText()}`);
  await pick(0, 'when', '');
  await pick(0, 'why', 'pets');
  expect((await box(0).innerText()).includes(`When pet buffs end, ${second} takes over from ${first}.`) && !(await names(0)).includes(second), `${size}: the switch reads ${await box(0).innerText()}`);
  await pick(0, 'when', 'mid');
  await pick(0, 'why', '');
  expect((await box(0).innerText()).includes(`At midpoint, ${second} takes over from ${first}.`), `${size}: the midpoint reads ${await box(0).innerText()}`);
  await pick(0, 'when', '15:00');
  expect((await box(0).innerText()).includes(`From 15:00 UTC, ${second} takes over from ${first}.`), `${size}: a time reads ${await box(0).innerText()}`);
  await pick(0, 'when', '');
  await pick(0, 'why', 'pets');
  await sound(f, `${size}, lead switch`);
  await picture(page, f, `${size}-plan-switch`);
  await f.click('[data-act="swapLeads"][data-g="0"]');
  expect(JSON.stringify(await names(1)) === JSON.stringify([second]) && await box(1).locator('[data-sw="who"]').inputValue() === one && await box(1).locator('[data-sw="why"]').inputValue() === 'pets', `${size}: the other rally has ${await names(1)}`);
  expect((await box(1).innerText()).includes(`When pet buffs end, ${first} takes over from ${second}.`), `${size}: the other rally reads ${await box(1).innerText()}`);
  expect(!await f.locator('[data-act="swapLeads"]').count() && /At the same time/.test(await box(0).innerText()), `${size}: a finished swap is still offered`);
  await sound(f, `${size}, leads swapped`);
  await picture(page, f, `${size}-plan-swapped`);
  /* In the messages, also when a note replaces the lead order */
  const message = async () => { await f.locator('[data-act="openChatExport"]').first().click(); const t = await f.locator('#chat-cards').innerText(); await f.click('#popup .modal-close'); return t; };
  const said = await message();
  expect(said.includes(`› ${second} (${PETS})`), `${size}: the message does not say who takes over: ${said.slice(0, 300)}`);
  await f.fill('[data-g="0"][data-f="leadNote"]', 'Ask in chat');
  const noted = await message();
  expect(noted.includes('Leads: Ask in chat') && noted.includes(`When pet buffs end: ${second} takes over from ${first}`), `${size}: a lead note hides the switch: ${noted.slice(0, 200)}`);
  await f.fill('[data-g="0"][data-f="leadNote"]', '');
  for (let i = 0; i < 2; i += 1) await f.locator('[data-act="dropPlanPlayer"][data-g="1"][data-kind="lead"]').first().click();
}

/* The hero cards of a row stay level, with the badge on one line and every name in full, also beside long names and in German */
async function heroCards(f, size) {
  await f.locator('[data-act="togglePlanDemo"]').first().click();
  await f.locator('.rp-alt .rp-slot .h-tag').first().waitFor();
  for (const lang of ['en', 'de']) {
    const bad = await f.evaluate(lang => {
      document.querySelectorAll('.rp-slots').forEach(g => { g.lang = lang; });
      const old = [...document.querySelectorAll('.rp-slot .h-tag, .rp-slot-num bdi, .rp-jwho bdi')].map(e => [e, e.textContent]);
      old.forEach(([e], i) => { e.textContent = e.matches('.h-tag') ? (lang === 'de' ? 'Gen 19 · Scharfschützen' : 'Gen 19 · Marksman') : ['Barry De Brook', 'Ivy', '꧁༺Frost༻꧂', 'Wwwwwwwwwwwwwww', 'Серебряный Лис'][i % 5]; });
      const out = [];
      document.querySelectorAll('.rp-alt').forEach(d => { d.open = true; });
      document.querySelectorAll('.rp-slot .h-tag, .rp-slot-num, .rp-jwho').forEach(e => { if (e.scrollWidth > e.clientWidth + 1) out.push(`cut off: ${e.textContent}`); });
      document.querySelectorAll('.rp-slots').forEach(g => {
        const rows = {};
        [...g.children].forEach(c => {
          const list = c.querySelector('select');
          const top = Math.round(c.getBoundingClientRect().top);
          (rows[top] = rows[top] || new Set()).add([(c.matches('.rp-slot') ? c : c.querySelector('.rp-slot')).getBoundingClientRect().height, list ? list.getBoundingClientRect().top : 0].map(Math.round).join());
        });
        if (Object.values(rows).some(r => r.size > 1)) out.push('hero cards of one row are not level');
      });
      old.forEach(([e, text]) => { e.textContent = text; });
      return [...new Set(out)];
    }, lang);
    expect(!bad.length, `${size}, ${lang}: ${bad.join('; ')}`);
  }
  await f.locator('[data-act="togglePlanDemo"]').first().click();
}

async function demo(browser, size) {
  const { context, page, f } = await open(browser, size);
  await sound(f, `${size}, sign-in`);
  await picture(page, f, `${size}-door`);
  await f.click('[data-act="door"][data-v="new"]');
  await sound(f, `${size}, register`);
  await picture(page, f, `${size}-register`);
  await f.click('[data-act="demo"][data-v="900000004"]');
  await f.waitForSelector('.slot');
  expect(await f.locator('#nav button').count() === 5, `${size}: a member sees other pages than the five member pages`);
  await f.click('#nav [data-v="account"]');
  await f.locator('[data-act="leave"]').first().click();
  await f.click('[data-act="demo"][data-v="900000001"]');
  await f.waitForSelector('.slot');
  /* The admin menu in JP's order of Jan 2, 2027; Logs isn't in the demo */
  const menu = await f.evaluate(() => { const b = [...document.querySelectorAll('#nav > *')]; return b.slice(b.findIndex(e => e.tagName === 'HR') + 1).map(e => e.dataset.v); });
  expect(menu.filter(v => v !== 'logs').join() === ['roster', 'plan', 'castle', 'insights', 'history', 'sheet', 'settings'].filter(v => menu.includes(v)).join() && menu.length >= 6 && (!menu.includes('logs') || menu.at(-1) === 'logs'), `${size}: the admin menu has another order: ${menu}`);
  for (const v of Object.keys(VIEWS)) {
    await go(f, v);
    await sound(f, `${size}, ${VIEWS[v]}`);
    await picture(page, f, `${size}-${v}`);
  }
  await go(f, 'chief');
  await byHand(f);
  await sound(f, `${size}, Chief Profile by hand`);
  await picture(page, f, `${size}-chief-manual`);
  expect(await f.locator('[data-v="rally"]').count() === 0, `${size}: the Rally page is back`);
  await go(f, 'plan');
  await choosePlayers(f, 'lead', 0, 2);
  expect(!/trust|private note/i.test(await f.locator('main').innerText()), `${size}: trust or private notes are still in the Rally Plan`);
  await f.click('[data-act="openPlayerPick"][data-g="0"][data-kind="joiner"]');
  await f.locator('#pplist .pp-row:not(.on):not(:has(.warn))').first().click();
  await sound(f, `${size}, plan joiners`);
  await picture(page, f, `${size}-plan-joiners`);
  await f.click('[data-act="closePlayerPick"]');
  await f.click('[data-act="openHeroPick"][data-g="0"][data-kind="joiner"]');
  await f.click('[data-act="heroChoose"][data-v="norah"]');
  const inspector = f.locator('[data-g="0"][data-f="inspector"]');
  await inspector.selectOption({ index: 1 });
  expect(!!await inspector.inputValue(), `${size}: the inspector is not kept`);
  await switching(page, f, size);
  await heroCards(f, size);
  await clearing(page, f, size);
  await sound(f, `${size}, plan groups`);
  await picture(page, f, `${size}-plan-groups`);
  await go(f, 'sheet');
  expect(await f.locator('th', { hasText: 'Assignment' }).count() > 0 && await f.locator('td', { hasText: 'RALLY LEAD' }).count() > 0, `${size}: the plan is missing in the state sheet`);
  /* Availability fills itself in, and a word chosen by hand is kept for everyone */
  const words = f.locator('main select[data-word]');
  expect(!(await f.locator('main').innerText()).includes('Please decide') && await words.evaluateAll(l => l.length > 20 && l.every(s => s.options[s.selectedIndex].text !== 'empty')), `${size}: an Availability is empty in the State Sheet`);
  const one = await words.first().getAttribute('data-word');
  await f.selectOption(`[data-word="${one}"]`, 'On and off');
  await f.waitForSelector('text=Saved for everyone.');
  await f.click('[data-act="reload"]').catch(() => {});
  await f.waitForFunction(id => { const s = document.querySelector(`[data-word="${id}"]`); return s && s.value === 'On and off' && !document.querySelector('[data-act="reload"][disabled]'); }, one);
  await sound(f, `${size}, state sheet, a word by hand`);
  await picture(page, f, `${size}-sheet-word`);
  await f.selectOption(`[data-word="${one}"]`, '');
  await f.waitForSelector('text=Back to automatic');
  expect(await f.locator(`[data-word="${one}"]:not(.hand)`).count() === 1, `${size}: the word does not go back to automatic`);
  await go(f, 'roster');
  await table(page, f, size);
  await sizes(page, f, size);
  await f.locator('.person').nth(4).click();
  for (const v of ['', 'fix', 'pin', 'role', 'remove']) {
    if (v) await f.click(`[data-act="staffAct"][data-v="${v}"]`);
    await sound(f, `${size}, player details ${v}`);
    if (!v || v === 'role') await picture(page, f, `${size}-person${v}`);
    if (v) await f.click('[data-act="staffAct"][data-v=""]');
  }
  await f.click('#popup .modal-close');
  await promoting(f, size);
  await popup(page, f, size);
  if (SIZES[size].hasTouch) await touched(page, f, size);
  await context.close();
}

/* The tier that counts, on every page: 5,000 Helios beside a million T10 make a T10 player, with the Helios small under it, and 100,000 Helios a Helios player */
async function promoting(f, size) {
  await go(f, 'roster');
  const line = f.locator('#grid tr[data-id]:has(.up)', { hasText: '+5K T11 (Helios)' }).first();
  const id = await line.getAttribute('data-id');
  const cells = await line.locator('td.tr').allInnerTexts();
  expect(/^FC10\s+T10\s+\+5K T11 \(Helios\)$/.test(cells[0].trim()) && /^FC10\s+T10$/.test(cells[1].trim()) && /^FC10\s+T11\s+Helios$/.test(cells[2].trim()), `${size}: somebody who is promoting reads ${JSON.stringify(cells)}`);
  expect(!await line.locator('td.tr').first().evaluate(td => /\bf\d/.test(td.className)), `${size}: a T10 player has the color of Helios`);
  const has = () => f.locator(`#grid tr[data-id="${id}"]`).count();
  await f.selectOption('[data-rf="inf"]', 'FC10 T11');
  expect(!await has(), `${size}: the filter for T11 shows a T10 player`);
  await f.selectOption('[data-rf="inf"]', 'FC10 T10');
  expect(await has() === 1, `${size}: the filter for T10 leaves out a T10 player with some Helios`);
  await f.click('[data-act="rAll"]');
  await f.locator(`#grid tr[data-id="${id}"] .person`).click();
  const army = await f.locator('#popup table.army tr').evaluateAll(l => l.map(r => `${r.className}|${r.innerText.replace(/\s+/g, ' ').trim()}`));
  expect(army.length === 8 && army[1] === '|Infantry FC10 T11 (Helios) 5,000' && army[2] === 'on|FC10 T10 Counts 1,000,000' && army[3] === '|FC10 T9 38,400', `${size}: the pop-up shows the troops as ${JSON.stringify(army)}`);
  await sound(f, `${size}, all troops in the pop-up`);
  await f.click('#popup .modal-close');
}

/* The pop-up with a player's details: from the name and from the check, whole on the screen, and closed in every way without losing a note */
async function popup(page, f, size) {
  const row = who => f.locator('#grid tr[data-id]', { hasText: who });
  const gone = how => f.waitForSelector('#popup', { state: 'detached', timeout: 3000 }).catch(() => problems.push(`${size}: the pop-up stays open after ${how}`));
  const focus = () => f.evaluate(() => { const e = document.activeElement; return `${e.className} ${e.closest('tr') ? e.closest('tr').dataset.id : ''}`; });
  const inside = () => f.evaluate(() => {
    const [card, x, body] = ['.modal-card', '.modal-close', '.modal-body-scroll'].map(q => document.querySelector(`#popup ${q}`));
    const fits = r => r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight;
    body.scrollTop = body.scrollHeight;
    const all = body.querySelectorAll('button');
    const ok = fits(card.getBoundingClientRect()) && fits(x.getBoundingClientRect()) && fits(all[all.length - 1].getBoundingClientRect()) && body.scrollWidth <= body.clientWidth;
    body.scrollTop = 0;
    return ok;
  });
  const checks = { 'Not checked': '.look .pill:not(.ok):not(.fix):not(.again)', Verified: '.look .pill.ok' };
  for (const [what, q] of Object.entries(checks)) {
    const b = f.locator(`#grid tr[data-id] ${q}`).first();
    const id = await b.evaluate(e => e.closest('tr').dataset.id);
    const name = await b.evaluate(e => e.closest('tr').querySelector('.person b').innerText);
    await b.click();
    expect(await f.locator('#popup-title').innerText() === name, `${size}: "${what}" does not open ${name}`);
    expect(await inside(), `${size}: the pop-up from "${what}" does not fit`);
    await page.keyboard.press('Escape');
    await gone('Escape');
    expect(await focus() === `look ${id}`, `${size}: after Escape the keyboard is at "${await focus()}"`);
  }
  /* Changed after a check: only what is new, the button right below it, the rest folded away, and all of it verified again with one tap */
  const again = f.locator('#grid tr[data-id]:has(.pill.again)').first();
  const chief = await again.getAttribute('data-id');
  await again.locator('.look').click();
  const n = await f.locator('#popup .detail > .diff tbody tr').count();
  expect(n > 0 && n < 5 && (await f.locator('#popup .detail').innerText()).includes(`Check again: ${n} change`), `${size}: a second check shows ${n} rows`);
  expect(/Battle time:\s+(Game Time: UTC\s\d\d:\d\d - \d\d:\d\d|Unsure|Can't fight|no answer yet)/.test(await f.locator('#popup .detail').innerText()), `${size}: a second check does not show the battle time: ${(await f.locator('#popup .detail').innerText()).slice(-300)}`);
  await f.click('#popup .kept summary');
  expect(await f.locator('#popup .kept tr').count() > 12 && await f.evaluate(() => { const b = document.querySelector('#popup .modal-body-scroll'); return b.scrollWidth <= b.clientWidth; }), `${size}: what is verified already does not open or does not fit`);
  await sound(f, `${size}, a second check`);
  await picture(page, f, `${size}-recheck`);
  await f.click('#popup [data-act="check"][data-v="ok"]');
  await f.waitForSelector('#popup .pill.ok');
  await f.click('#popup [data-act="check"][data-v="clear"]');
  await f.waitForSelector('#popup .pill.again');
  await f.click('#popup [data-act="check"][data-v="ok"]');
  await f.waitForSelector('#popup .pill.ok');
  await f.click('#popup .modal-close');
  expect(/Verified/.test(await f.locator(`#grid tr[data-id="${chief}"] .look`).innerText()), `${size}: the row does not become verified`);
  /* Nothing behind it can be reached or scrolled */
  await f.locator('.person').nth(4).click();
  const y = await f.evaluate(() => window.scrollY);
  await page.mouse.move(150, 300);
  for (let i = 0; i < 6; i += 1) if (!SIZES[size].isMobile) await page.mouse.wheel(0, 900);
  expect(await f.evaluate(() => window.scrollY) === y, `${size}: the page behind the pop-up scrolls`);
  let out = false;
  for (let i = 0; i < 14; i += 1) { await page.keyboard.press(i < 9 ? 'Tab' : 'Shift+Tab'); out = out || !await f.evaluate(() => document.getElementById('popup').contains(document.activeElement)); }
  expect(!out, `${size}: Tab leaves the pop-up`);
  /* A note that was begun is still there after a tap beside the pop-up, and the row says so */
  const id = await f.locator('#popup [data-act="staffAct"][data-v="fix"]').getAttribute('data-id');
  const own = f.locator(`#grid tr[data-id="${id}"]`);
  await f.click('#popup [data-act="staffAct"][data-v="fix"]');
  await f.fill('[data-note]', 'Your lancers are T10');
  const beside = await f.evaluate(() => { const c = document.querySelector('#popup .modal-card').getBoundingClientRect(); return [Math.round(c.left / 2), Math.round(c.top + 40)]; });
  await f.locator('#popup').click({ position: { x: beside[0], y: beside[1] } });
  await gone('a tap beside it');
  expect(/not sent yet/.test(await own.innerText()) && await f.evaluate(() => window.Tracker.unsaved()), `${size}: the row does not say that a note is waiting`);
  await own.locator('.look').click();
  expect(await f.inputValue('[data-note]') === 'Your lancers are T10', `${size}: the note is lost`);
  await picture(page, f, `${size}-popup-note`);
  await f.click('#popup [data-act="check"][data-v="fix"]');
  await f.waitForSelector('#popup .pill.fix');
  await f.click('#popup .modal-close');
  await gone('its button');
  expect(/To fix/.test(await own.innerText()) && !/not sent/.test(await own.innerText()) && !await f.evaluate(() => window.Tracker.unsaved()), `${size}: after sending, the row reads ${await own.innerText()}`);
  /* A new PIN shows once: a tap beside it does not take it away */
  await own.locator('.look').click();
  await f.click('#popup [data-act="staffAct"][data-v="pin"]');
  await f.click('#popup [data-act="resetPin"]');
  await f.waitForSelector('#popup .pin');
  await f.locator('#popup').click({ position: { x: beside[0], y: beside[1] } });
  expect(await f.locator('#popup .pin').count() === 1, `${size}: a tap beside the pop-up loses the new PIN`);
  await f.click('#popup .modal-close');
  /* Verified while the filter shows only those not checked: the row goes, and the keyboard is at the next one */
  await f.selectOption('[data-rf="check"]', 'todo');
  const first = f.locator('#grid tr[data-id]').first();
  const was = await first.getAttribute('data-id');
  await first.locator('.look').click();
  await f.click('#popup [data-act="check"][data-v="ok"]');
  await f.waitForSelector('#popup .pill.ok');
  await f.click('#popup .modal-close');
  expect(await first.getAttribute('data-id') !== was && await focus() === `look ${await first.getAttribute('data-id')}`, `${size}: after verifying, the keyboard is at "${await focus()}"`);
  await f.click('[data-act="rAll"]');
  /* With the keys alone */
  await f.locator('#grid tr[data-id] [data-c="power"]').first().click();
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await f.waitForSelector('#popup');
  await page.keyboard.press('Escape');
  await gone('Escape');
  expect(await f.evaluate(() => document.activeElement.matches('td[data-c="check"]')), `${size}: the keyboard does not come back to the cell`);
}

/* A tap on an Assignment opens a pop-up, with no keyboard until somebody wants to write own words. Then the box is in the upper half: the keyboard covers the lower one. */
async function touched(page, f, size) {
  const cell = who => f.locator('#grid tr[data-id]', { hasText: who }).locator('.asg');
  const gone = () => f.waitForSelector('#popup', { state: 'detached', timeout: 3000 }).catch(() => problems.push(`${size}: the choices stay open`));
  const typing = () => f.evaluate(() => document.activeElement.matches('input, textarea'));
  const last = await f.locator('#grid tr[data-id]').last().locator('.person b').innerText();
  for (const who of ['Hazel', last]) {
    await cell(who).tap();
    await f.waitForSelector('#popup .picks');
    expect(!await typing() && !await f.locator('#rpick').count(), `${size}: a tap on an Assignment opens the keyboard`);
    expect(await f.evaluate(() => [...document.querySelectorAll('#popup .picks button')].every(b => b.offsetHeight >= 44 && b.scrollWidth <= b.clientWidth + 1) && document.querySelector('#popup .modal-card').getBoundingClientRect().bottom <= window.innerHeight), `${size}: the choices do not fit`);
    await picture(page, f, `${size}-assign-${who === last ? 'last' : 'first'}`);
    await f.locator('#popup [data-act="rLead"]', { hasText: 'ASH GROUP 2' }).tap();
    await gone();
    await f.waitForFunction(w => /LEAD ASH GROUP 2/.test([...document.querySelectorAll('#grid tr[data-id]')].find(r => r.innerText.includes(w)).innerText), who);
  }
  const before = await cell('Hazel').innerText();
  await cell('Hazel').tap();
  const on = f.locator('#popup [aria-pressed="true"]');
  expect(await on.count() === 1 && /ASH GROUP 2/.test(await on.innerText()), `${size}: the choice now is not marked`);
  await on.tap();
  await gone();
  expect(await cell('Hazel').innerText() === before, `${size}: choosing the same again changes "${before}" to "${await cell('Hazel').innerText()}"`);
  await cell('Hazel').tap();
  await f.locator('#popup [data-act="rOwn"]').tap();
  expect(await typing() && await f.evaluate(() => document.querySelector('#popup form').getBoundingClientRect().bottom < window.innerHeight * 0.45), `${size}: the box for own words would be behind the keyboard`);
  await picture(page, f, `${size}-assign-own`);
  await page.keyboard.type('garrison');
  await f.locator('#popup form button').tap();
  await gone();
  expect(/garrison/.test(await cell('Hazel').innerText()), `${size}: own words are not taken`);
  await cell('Hazel').tap();
  await f.locator('#popup [data-act="rEmpty"]').tap();
  await gone();
  expect(/Choose/.test(await cell('Hazel').innerText()), `${size}: Empty does not empty`);
  /* Several at once */
  for (const who of ['Hazel', last]) await f.locator('#grid tr[data-id]', { hasText: who }).locator('[data-pick]').check();
  await f.locator('[data-act="rMany"]').tap();
  expect(await f.locator('#popup-title').innerText() === '2 players', `${size}: "Assign…" does not open for 2 players`);
  await f.locator('#popup [data-act="rJoiner"]', { hasText: 'DAZ secondary' }).tap();
  await gone();
  expect(/DAZ secondary/.test(await cell('Hazel').innerText()) && /DAZ secondary/.test(await cell(last).innerText()), `${size}: several players are not assigned at once`);
  await f.click('[data-act="rNone"]');
  /* A note in a player's details, the same way */
  await f.locator('#grid tr[data-id]', { hasText: 'Hazel' }).locator('.person').tap();
  await f.locator('#popup [data-act="staffAct"][data-v="fix"]').tap();
  expect(await typing() && await f.evaluate(() => document.querySelector('#popup [data-note]').getBoundingClientRect().bottom < window.innerHeight * 0.45), `${size}: the note would be behind the keyboard`);
  await f.locator('#popup [data-act="staffAct"][data-v=""]').tap();
  await f.click('#popup .modal-close');
  await f.waitForSelector('#rsay:text("Saved ✓")');
}

/* The Roster as a table: keys, choices, undo, sheet copies, players added by hand, and a whole state in it */
async function table(page, f, size) {
  const cell = who => f.locator('#grid tr[data-id]', { hasText: who }).locator('.asg');
  const says = async (who, text) => { try { await f.waitForFunction(([w, t]) => { const row = [...document.querySelectorAll('#grid tr[data-id]')].find(r => r.innerText.includes(w)); return row && row.querySelector('.asg').innerText.replace(/\s+/g, ' ').includes(t); }, [who, text], { timeout: 3000 }); } catch (e) { problems.push(`${size}, roster: ${who} has "${await cell(who).innerText()}" instead of "${text}"`); } };
  const saved = () => f.waitForSelector('#rsay:text("Saved ✓")');
  /* The Rally Plan was changed just before and not saved, so nothing can be assigned until it is */
  await f.click('.rhead [data-act="savePlan"]');
  await f.waitForFunction(() => !document.querySelector('.rhead [data-act="savePlan"]'));
  await sound(f, `${size}, roster`);
  /* On a phone, Chief Gear is wider than what shows beside the names: while 100 pixels of it show, its heading and its filter do too */
  if (size !== 'computer') {
    const hidden = await f.evaluate(() => {
      const grid = document.querySelector('#grid');
      const names = grid.querySelector('thead .nm').getBoundingClientRect().right;
      const cells = [...grid.querySelectorAll('thead tr')].map(tr => tr.children[[...grid.querySelector('thead tr').children].findIndex(th => /Chief Gear/.test(th.innerText))]);
      const was = grid.scrollLeft;
      const bad = [];
      for (let left = 0; left <= grid.scrollWidth - grid.clientWidth; left += 10) {
        grid.scrollLeft = left;
        for (const c of cells) {
          const words = document.createRange();
          words.selectNodeContents(c.firstElementChild);
          const from = (c.querySelector('select') || words).getBoundingClientRect().left;
          if (c.getBoundingClientRect().right - names >= 100 && from < names - 1) bad.push(`${c.tagName} at ${left}`);
        }
      }
      grid.scrollLeft = was;
      return bad;
    });
    expect(!hidden.length, `${size}, roster: the names cover the heading or the filter of Chief Gear: ${hidden.slice(0, 3).join(', ')}`);
  }
  /* Tier and stars are on every gear picture, whole and apart from each other */
  const levels = await f.evaluate(() => [...document.querySelectorAll('#grid .gears .gi')].map(g => {
    const box = g.getBoundingClientRect();
    const parts = [...g.querySelectorAll('b, i')].map(el => el.getBoundingClientRect());
    const said = (g.getAttribute('aria-label').match(/T\d|★/g) || []).join('');
    return { shown: g.innerText.replace(/\s/g, ''), said, fits: parts.every(r => r.height > 7 && r.left >= box.left && r.right <= box.right && r.top >= box.top - 1 && r.bottom <= box.bottom + 1) && !(parts[1] && parts[0].bottom > parts[1].top + 4) };
  }));
  expect(levels.some(l => /T\d★★★/.test(l.shown)) && levels.some(l => !l.shown), `${size}: the roster shows no gear levels`);
  levels.filter(l => l.shown !== l.said || !l.fits).slice(0, 3).forEach(l => problems.push(`${size}, roster: a gear picture shows "${l.shown}" for "${l.said}"${l.fits ? '' : ', and it does not fit'}`));
  /* The three charm levels beside each piece are the ones that are said with it */
  const charms = await f.evaluate(() => [...document.querySelectorAll('#grid .kit')].map(k => [[...k.querySelectorAll('.charms > *')].map(el => el.textContent).join(', ').replace(/–/g, 'empty'), (k.querySelector('.gi').getAttribute('aria-label').match(/Charms (.*)$/) || ['', ''])[1]]));
  expect(charms.some(c => /^\d+, \d+, \d+$/.test(c[0])) && charms.every(([seen, said]) => seen === said || (said === 'empty' && seen === 'empty, empty, empty')), `${size}: the roster shows other charm levels than it says`);
  await f.evaluate(() => document.querySelectorAll('[data-pick]').forEach((b, i, all) => { if (!i || i === all.length - 1) document.querySelector(`[data-pick="${b.dataset.pick}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: i > 0 })); }));
  await f.click('[data-act="rClear"]');
  expect(await f.locator('.asg .tag').count() > 0 && /^Tap again to empty: \d+ assigned$/.test(await f.locator('[data-act="rClear"]').innerText()), `${size}: emptying all Assignments does not ask first`);
  await f.click('[data-act="rClear"]');
  await saved();
  expect(await f.locator('.asg .tag').count() === 0, `${size}: emptying all Assignments leaves ${await f.locator('.asg .tag').count()}`);
  await f.click('[data-act="rNone"]');
  await cell('Hazel').click();
  await f.waitForSelector('#rpick');
  await sound(f, `${size}, roster, the choices`);
  expect(await f.evaluate(() => { const b = document.getElementById('rpick').getBoundingClientRect(); return b.left >= 0 && b.right <= window.innerWidth; }), `${size}: the choices leave the screen`);
  await picture(page, f, `${size}-roster-choices`);
  await f.locator('[data-ro]', { hasText: 'ASH GROUP 3' }).first().click();
  await says('Hazel', 'ASH GROUP 3');
  await saved();
  /* Typing, Enter, the arrow keys, Delete and Ctrl+Z */
  await page.keyboard.type('garr');
  await page.keyboard.type('ison');
  await page.keyboard.press('Enter');
  await says('Hazel', 'garrison');
  await page.keyboard.press('ArrowUp');
  const at = () => f.evaluate(() => document.activeElement.closest('tr').innerText.split('\n')[0].trim());
  const first = await at();
  await page.keyboard.press('ArrowDown');
  expect(first === 'Hazel', `${size}: Enter and the up arrow end at ${first}`);
  const second = await at();
  await page.keyboard.press('ArrowUp');
  expect(first !== second && await at() === first, `${size}: the arrow keys go from ${first} to ${second} to ${await at()}`);
  await page.keyboard.press('Delete');
  await says('Hazel', 'Choose…');
  await page.keyboard.press('Control+z');
  await says('Hazel', 'garrison');
  /* Copied from the state's sheet into the cells, and the whole table back out */
  await f.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', 'DAZ primary\r\nASH GROUP 1\r\n'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  await says('Hazel', 'DAZ primary');
  await says(second, 'ASH GROUP 1');
  await saved();
  const out = await f.evaluate(() => { let text = ''; const old = document.execCommand; document.execCommand = () => { text = document.activeElement.value; return true; }; document.querySelector('[data-act="rCopy"]').click(); document.execCommand = old; return text; });
  const lines = out.split('\n').map(l => l.split('\t'));
  expect(lines[0].join('|') === 'Alliance|Chief Name|Availability|Infantry troops|Lancer Troops|Marks Troops|Assignment' && lines[1].join('') === 'AAA' && lines.some(l => l[1] === 'Hazel' && /^(FC\d+ )?T\d+$/.test(l[3]) && l[6] === 'DAZ primary'), `${size}: the copy for Google Sheets starts with ${out.slice(0, 200)}`);
  /* Several at once, then undone in one step */
  for (const who of ['Rook', 'Cinder']) await f.locator('#grid tr[data-id]', { hasText: who }).locator('[data-pick]').check();
  await f.click('[data-act="rMany"]');
  await f.locator('[data-ro]', { hasText: 'ASH GROUP 2' }).first().click();
  await says('Rook', 'ASH GROUP 2');
  await says('Cinder', 'ASH GROUP 2');
  await f.click('[data-act="rUndo"]');
  await says('Rook', 'Choose…');
  await says('Cinder', 'Choose…');
  await f.click('[data-act="rNone"]');
  /* Sorting and filters */
  await f.click('[data-act="rSort"][data-v="name"]');
  const names = await f.locator('#grid .person b').allInnerTexts();
  expect(names.slice(0, 12).join() === names.slice(0, 12).sort((a, b) => a.localeCompare(b)).join(), `${size}: sorted by name it starts ${names.slice(0, 5)}`);
  /* Availability: the bar, the word below it, and all of it beside the names. The Furnace sign stands beside the power, whole, and its filter is no wider than the column. */
  const av = await f.evaluate(() => {
    const cells = [...document.querySelectorAll('#grid td.av')];
    const below = cells.filter(c => c.querySelector('.strip')).every(c => c.querySelector('.strip').getBoundingClientRect().bottom <= c.querySelector('.word').getBoundingClientRect().top + 1);
    const grid = document.getElementById('grid');
    const at = grid.scrollLeft;
    grid.scrollLeft = 0;
    const right = Math.max(...cells.flatMap(c => [...c.querySelectorAll('.strip, .word')]).map(x => { const r = document.createRange(); r.selectNodeContents(x); return r.getBoundingClientRect().right; }));
    const out = right - grid.getBoundingClientRect().right;
    const pick = document.querySelector('#grid [data-rf="av"]').getBoundingClientRect().width - cells[0].getBoundingClientRect().width;
    grid.scrollLeft = at;
    const power = [...document.querySelectorAll('#grid td.pw')];
    const apart = power.filter(c => c.querySelector('.fc')).every(c => c.querySelector('.fc').getBoundingClientRect().right <= c.querySelector('b').getBoundingClientRect().left && c.querySelector('b').getBoundingClientRect().right <= c.getBoundingClientRect().right);
    const filter = document.querySelector('#grid [data-rf="fc"]').getBoundingClientRect().width - power[0].getBoundingClientRect().width;
    return { below, out, pick, apart, filter, both: power.some(c => /^FC\d+\s+[\d.]+[MB]$/.test(c.innerText.trim())), columns: document.querySelectorAll('#grid thead tr:first-child th').length };
  });
  expect(av.below && av.out <= 0 && av.pick <= 0, `${size}: the Availability cell: ${JSON.stringify(av)}`);
  expect(av.apart && av.filter <= 0 && av.both && av.columns === 10, `${size}: power and Furnace in one cell: ${JSON.stringify(av)}`);
  await f.selectOption('[data-rf="fc"]', '9');
  expect(await f.evaluate(() => { const c = [...document.querySelectorAll('#grid td.pw')]; return c.length > 2 && c.every(x => /^FC9\b/.test(x.innerText.trim())); }), `${size}: the filter for FC9 shows others`);
  await f.click('[data-act="rAll"]');
  await f.selectOption('[data-rf="av"]', 'Full Battle');
  expect(await f.locator('#grid td.av:not(.full)').count() === 0 && await f.locator('#grid td.av').count() > 3, `${size}: the filter for Full Battle shows others`);
  await f.click('[data-act="rAll"]');
  /* Nothing in the table's bar fills in Assignments by itself. Groups are changed in the card above, and the editor opens right below its button. */
  expect(!await f.locator('[data-act="rSuggest"], #rtools [data-act="rGroups"]').count(), `${size}: the bar still has the buttons that were taken out`);
  await f.click('#rsums [data-act="rGroups"]');
  await f.waitForSelector('#rgroups .card');
  expect(await f.evaluate(() => { const gap = document.querySelector('#rgroups .card').getBoundingClientRect().top - document.querySelector('#rsums .card').getBoundingClientRect().bottom; return gap >= 0 && gap < 40; }), `${size}: the groups do not open below their button`);
  await sound(f, `${size}, roster, groups`);
  await f.click('#rsums [data-act="rGroups"]');
  /* A player added by hand, one with a mistake first */
  await f.click('[data-act="rAdd"]');
  await f.fill('[data-rg="name"]', 'Pebble');
  await f.fill('[data-rg="tag"]', 'aaa');
  await f.fill('[data-rg="inf"]', 'FC99');
  await f.selectOption('[data-rg="av"]', 'first');
  await f.click('[data-act="rAddOne"]');
  await f.waitForSelector('text=please write it like FC9 T11');
  await f.fill('[data-rg="inf"]', 'fc9 t12');
  await sound(f, `${size}, roster, add a player`);
  await f.click('[data-act="rAddOne"]');
  await f.locator('#grid tr[data-id]', { hasText: 'Pebble' }).waitFor();
  expect(/Not registered[\s\S]*First Half[\s\S]*T12\s+Exalted[\s\S]*Added by hand/.test(await f.locator('#grid tr[data-id]', { hasText: 'Pebble' }).innerText()), `${size}: the added player reads ${await f.locator('#grid tr[data-id]', { hasText: 'Pebble' }).innerText()}`);
  /* A whole state from the sheet */
  await f.click('[data-act="rAddMode"][data-v="rows"]');
  await f.fill('[data-radd="text"]', ['EEE', ...Array.from({ length: 150 }, (_, i) => `\tSheet ${i}\t${['Full Battle', 'First Half/Middle', 'Second Half'][i % 3]}\tFC9 T11\tFC8 T10\tT10\t${i % 2 ? 'ASH GROUP 4' : ''}`), 'AAA', '\tPebble\tFull Battle'].join('\n'));
  await f.waitForSelector('text=150 new players');
  await sound(f, `${size}, roster, rows from the sheet`);
  await picture(page, f, `${size}-roster-add`);
  await f.click('[data-act="rAddRows"]');
  await f.locator('#grid tr[data-id]', { hasText: 'Sheet 149' }).waitFor({ state: 'attached', timeout: 45000 });
  await saved();
  await f.click('[data-act="rTag"][data-v="EEE"]');
  await says('Sheet 149', 'ASH GROUP 4');
  await f.click('[data-act="rTag"][data-v=""]');
  const ms = await f.evaluate(() => { const td = [...document.querySelectorAll('#grid .asg')][30]; const from = performance.now(); td.focus({ preventScroll: true }); td.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })); document.body.offsetHeight; return performance.now() - from; });
  expect(ms < 700, `${size}: with ${await f.locator('#grid .person').count()} players one change takes ${Math.round(ms)} ms`);
  await sound(f, `${size}, roster, 199 players`);
  await picture(page, f, `${size}-roster`);
  /* An added player's details are changed while "Add players" is open and half filled in: they save and close, and the other form stays */
  await f.click('[data-act="rAdd"]');
  await f.fill('#radd [data-rg="name"]', 'Half typed');
  await f.locator('.person', { hasText: 'Pebble' }).click();
  await f.fill('#popup [data-rg="lan"]', 'fc99');
  await f.click('#popup [data-act="rSave"]');
  await f.waitForSelector('#popup .note.bad');
  expect(!await f.locator('#radd .note.bad').count(), `${size}: a mistake in the pop-up shows under "Add players" too`);
  await f.fill('#popup [data-rg="lan"]', 'fc8 t10');
  await f.click('#popup [data-act="rSave"]');
  await f.waitForSelector('#popup', { state: 'detached', timeout: 3000 }).catch(() => problems.push(`${size}: the pop-up stays open after an added player is saved`));
  expect(await f.inputValue('#radd [data-rg="name"]') === 'Half typed' && /T10/.test(await f.locator('#grid tr[data-id]', { hasText: 'Pebble' }).innerText()), `${size}: saving an added player loses what stands under "Add players", or itself`);
  await f.click('#radd [data-act="rAdd"]');
  /* The added row opens, is joined with a registered player, and goes */
  await f.locator('.person', { hasText: 'Pebble' }).click();
  await sound(f, `${size}, roster, an added player`);
  await f.selectOption('[data-rjoin]', { label: '[AAA] \u2068Snowfox\u2069' });
  await f.click('[data-act="rJoin"]');
  await f.waitForSelector('#rsay:text("Joined.")');
  expect(!await f.locator('.person', { hasText: 'Pebble' }).count(), `${size}: the joined row is still there`);
}

/* The size of the Roster table: only the table changes, its heading and names stay in place, and an Assignment is chosen and saved at every size */
async function sizes(page, f, size) {
  const press = v => f.click(`#rzoom [data-v="${v}"]`);
  const look = () => f.evaluate(() => {
    const grid = document.getElementById('grid');
    const g = grid.getBoundingClientRect();
    const at = s => grid.querySelector(s).getBoundingClientRect();
    return { z: +grid.style.getPropertyValue('--z'), says: document.querySelector('#rzoom [data-v="1"]').innerText.trim(), over: grid.scrollWidth - grid.clientWidth, row: at('tbody tr[data-id]').height,
      pinned: Math.abs(at('thead .nm').top - g.top) < 3 && Math.abs(at('thead .nm').left - g.left) < 3 && Math.abs(at('tbody th.nm').left - g.left) < 3, page: document.documentElement.scrollWidth - window.innerWidth, can: !document.querySelector('#rzoom [data-v="fit"]').hidden };
  });
  await press('1');
  const full = await look();
  expect(full.z === 1 && full.says === '100%', `${size}: the table starts at ${JSON.stringify(full)}`);
  for (let i = 0; i < 5; i += 1) await press('-');
  await f.evaluate(() => { const g = document.getElementById('grid'); g.scrollTop = 200; g.scrollLeft = 120; });
  const small = await look();
  expect(small.z === 0.5 && small.says === '50%' && small.row < full.row * 0.7 && small.pinned && small.page <= 0, `${size}: the table at its smallest: ${JSON.stringify(small)}, before ${JSON.stringify(full)}`);
  expect(await f.locator('#rzoom [data-v="-"]').isDisabled(), `${size}: the table can be made smaller than its smallest size`);
  await picture(page, f, `${size}-roster-small`);
  /* The choices open at the cell, and the choice is saved */
  const cell = f.locator('#grid tr[data-id]', { hasText: 'Hazel' }).locator('.asg');
  await cell.click();
  await f.waitForSelector('#rpick');
  const off = await f.evaluate(() => { const a = document.getElementById('rpick').getBoundingClientRect(); const b = [...document.querySelectorAll('#grid tr[data-id]')].find(r => r.innerText.includes('Hazel')).querySelector('.asg').getBoundingClientRect(); return Math.min(Math.abs(a.top - b.bottom), Math.abs(a.bottom - b.top)); });
  expect(off < 6, `${size}: the choices open ${Math.round(off)} pixels away from a small cell`);
  await f.locator('[data-ro]', { hasText: 'ASH GROUP 3' }).first().click();
  await f.waitForSelector('#rsay:text("Saved ✓")');
  expect(/ASH GROUP 3/.test(await cell.innerText()) && (await look()).z === 0.5, `${size}: an Assignment at the smallest size: ${await cell.innerText()}, ${JSON.stringify(await look())}`);
  /* The arrow keys keep the cell beside the names and below the heading */
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowUp', 'ArrowUp', 'ArrowUp']) await page.keyboard.press(k);
  expect(await f.evaluate(() => { const a = document.activeElement.getBoundingClientRect(); const g = document.getElementById('grid'); return a.left >= g.querySelector('thead .nm').getBoundingClientRect().right - 2 && a.top >= g.querySelector('thead').getBoundingClientRect().bottom - 2; }), `${size}: in a small table the arrow keys leave the cell behind the heading or the names`);
  if (size === 'computer') {
    await press('fit');
    const fit = await look();
    expect(fit.over <= 0 && fit.z < 1 && fit.z > 0.5 && fit.pinned, `${size}: Fit width: ${JSON.stringify(fit)}`);
    await picture(page, f, `${size}-roster-fit`);
    expect(await f.evaluate(() => localStorage.getItem('svs_roster_zoom')) === 'fit', `${size}: the size is not kept`);
  } else expect(!small.can, `${size}: Fit width is offered where not all columns can fit`);
  await sound(f, `${size}, roster, another size`);
  await press('1');
  expect((await look()).z === 1, `${size}: the table does not go back to 100%`);
  await cell.click();
  await f.locator('[data-ro]', { hasText: /^Empty$/ }).first().click();
  await f.waitForSelector('#rsay:text("Saved ✓")');
}

/* A player changes details after a check: the admin sees only what is new. Then the same with a backend that doesn't remember checks. */
async function rechecks(o, backend) {
  const { page, context, f } = o;
  const id = '987654321';
  const me = () => backend.box.token_(backend.box.find_(id));
  const temp = on => { const rec = backend.box.find_(id); rec.s.temp = on; backend.box.storeData_(rec); }; // their PIN was reset before and is changed only later
  temp(false);
  const save = (action, more) => { const r = backend.call({ action, token: me(), ...more }); expect(r.ok, `${action}: ${r.error}`); return r; };
  const coat = (gear, power) => ({ chief: { power, fc: 9, gear: { coat: gear }, charms: { coat: [16, 16, 15] } } });
  const look = f.locator('#grid tr[data-id]', { hasText: 'Ember' }).locator('.look');
  const refresh = async word => { await f.click('.rhead [data-act="reload"]'); await f.waitForFunction(([w, n]) => { const r = [...document.querySelectorAll('#grid tr[data-id]')].find(x => x.dataset.id === n); return r && r.querySelector('.pill').textContent === w && !document.querySelector('.rhead [data-act="reload"][disabled]'); }, [word, id]).catch(() => problems.push(`live: the check does not become "${word}"`)); };
  const text = () => f.locator('#popup .detail').innerText();
  save('saveChief', coat('mythic-1-2', 512.5));
  await refresh('Not checked');
  await look.click();
  expect(/First check/.test(await text()), 'live: the pop-up does not say that this is the first check');
  await f.click('#popup [data-act="check"][data-v="ok"]');
  await f.waitForSelector('#popup .pill.ok');
  await f.click('#popup .modal-close');
  save('saveChief', coat('mythic-2-0', 512.5));
  await refresh('Changed, check again');
  await look.click();
  const rows = await f.locator('#popup .detail > .diff tbody tr').allInnerTexts();
  expect(rows.length === 1 && /Coat\s+T1[\s\S]*Mythic T1, ★★\s+T2\s+Mythic T2$/.test(rows[0]) && /1 change\./.test(await text()), `live: the second check shows ${JSON.stringify(rows)}`);
  expect(!await f.locator('#popup .kept[open]').count() && /Already verified: 6 details/.test(await text()), `live: what is verified already is not folded away: ${await text()}`);
  /* The player saves once more while the admin looks: not verified, and the newest is there with the reason */
  save('saveChief', coat('mythic-2-0', 600));
  await f.click('#popup [data-act="check"][data-v="ok"]');
  await f.waitForSelector('#popup .note.bad');
  expect(/has just changed/.test(await text()) && await f.locator('#popup .detail > .diff tbody tr').count() === 2, `live: a change meanwhile is not shown: ${await text()}`);
  await sound(f, 'live, a second check');
  await picture(page, f, 'live-recheck');
  await f.click('#popup [data-act="check"][data-v="ok"]');
  await f.waitForSelector('#popup .pill.ok');
  await f.click('#popup .modal-close');
  await f.selectOption('[data-rf="check"]', 'again');
  expect(!await f.locator('#grid tr[data-id]').count(), 'live: the filter for changed players shows others');
  await f.click('[data-act="rAll"]');
  /* Promoted since: all tiers of that type, old beside new, with the one that counts */
  const T10 = n => ({ fc: 10, t: 10, n });
  save('saveTroops', { troops: { inf: T10(1000000), lan: T10(5), more: [{ k: 'inf', fc: 10, t: 11, n: 5000 }] } });
  await refresh('Changed, check again');
  await look.click();
  await f.click('#popup [data-act="check"][data-v="ok"]');
  await f.waitForSelector('#popup .pill.ok');
  await f.click('#popup .modal-close');
  save('saveTroops', { troops: { inf: { fc: 10, t: 11, n: 805000 }, lan: T10(5), more: [{ k: 'inf', ...T10(200000) }] } });
  await refresh('Changed, check again');
  await look.click();
  const promoted = (await f.locator('#popup .detail > .diff tbody tr').allInnerTexts()).map(t => t.replace(/\s+/g, ' '));
  expect(promoted.length === 1 && promoted[0] === 'Infantry FC10 T11 (Helios) · 5,000 FC10 T10 · 1,000,000 Counts FC10 T11 (Helios) · 805,000 Counts FC10 T10 · 200,000', `live: promoted troops show as ${JSON.stringify(promoted)}`);
  await sound(f, 'live, promoted troops');
  await picture(page, f, 'live-promoted');
  await f.click('#popup .modal-close');
  /* An older backend: the words of before, and nothing about first or second checks */
  save('saveChief', coat('mythic-2-1', 600));
  const where = url => url.href.startsWith(backendUrl);
  const route = async r => {
    const res = await r.fetch();
    const out = JSON.parse(await res.text());
    delete out.rechecks;
    (out.members || []).forEach(m => { delete m.verified; delete m.asked; });
    return r.fulfill({ response: res, body: JSON.stringify(out) });
  };
  await context.route(where, route);
  await refresh('Not checked');
  await look.click();
  expect(!/First check|Check again|Already verified/.test(await text()) && await f.locator('#popup [data-act="check"][data-v="ok"]').innerText() === '✓ Verify', `live: with an older backend the pop-up says ${await text()}`);
  await f.click('#popup .modal-close');
  await context.unroute(where, route);
  await refresh('Changed, check again');
  temp(true);
}

/* Another admin is faster, the connection fails for a moment, and a backend from before the Roster table */
async function twoAdmins(o, backend) {
  const { page, context, f } = o;
  const cell = () => f.locator('#grid tr[data-id]', { hasText: 'Ember' }).locator('.asg');
  const pick = async text => { await cell().click(); await f.locator('[data-ro]', { hasText: text }).first().click(); };
  const other = backend.call({ action: 'login', id: '123456789', pin: '482913' });
  const to = g => ({ leads: [], joins: [{ g, hero: '' }], text: '' });
  const now = () => backend.call({ action: 'list', token: other.token }).plan.groups.filter(g => g.joiners.some(j => j.id === '987654321')).map(g => g.name).join();
  await pick('ASH GROUP 1');
  await f.waitForSelector('#rsay:text("Saved ✓")');
  expect(now() === 'ASH GROUP 1', `the Sheet has ${now()} after the first choice`);
  backend.call({ action: 'assign', token: other.token, date: other.battle, changes: [{ id: '987654321', was: to('ASH GROUP 1'), to: to('DAZ secondary') }] });
  await pick('ASH GROUP 4');
  await f.waitForSelector('text=Someone else changed this first');
  expect(now() === 'DAZ secondary' && /DAZ secondary/.test(await cell().innerText()), `two admins: the Sheet has ${now()}, the page ${await cell().innerText()}`);
  await picture(page, f, 'live-roster-conflict');
  let old = false;
  let down = true;
  const route = async r => {
    if (down && /"assign"/.test(r.request().postData() || '')) return r.abort();
    if (!old) return r.continue();
    const res = await r.fetch();
    return r.fulfill({ response: res, body: (await res.text()).replace('"assigns":true,', '') });
  };
  const where = url => url.href.startsWith(backendUrl);
  await context.route(where, route);
  await pick('DAZ primary');
  await f.waitForSelector('text=Not saved yet', { timeout: 25000 });
  expect(/DAZ primary/.test(await cell().innerText()) && await f.evaluate(() => window.Tracker.unsaved()), 'a change that is not saved got lost');
  down = false;
  await f.click('[data-act="rAgain"]');
  await f.waitForSelector('#rsay:text("Saved ✓")');
  expect(now() === 'DAZ primary', `the Sheet has ${now()} after trying again`);
  old = true;
  await f.click('[data-act="reload"]');
  await f.waitForSelector('.asg', { state: 'detached' });
  await f.waitForSelector('#grid tr[data-id]');
  expect(!await f.locator('.asg, [data-act="rAdd"]').count(), 'an older backend is offered what it cannot save');
  await sound(f, 'live, roster with an older backend');
  await context.unroute(where, route);
  await f.click('[data-act="reload"]');
  await f.waitForSelector('.asg');
}

/* Every member page in every language */
const LANGS = ['en', ...fs.readdirSync(path.join(ROOT, 'lang')).map(n => n.slice(0, 2))];
async function language(browser, size, lang) {
  const { context, page, f } = await open(browser, size, false, lang);
  const where = `${size}, ${lang}`;
  const looks = async name => { await sound(f, `${where}, ${name}`); await picture(page, f, `lang-${size}-${lang}-${name}`); };
  await looks('door');
  await f.click('[data-act="door"][data-v="new"]');
  await f.click('.find summary');
  await looks('register');
  await f.click('[data-act="demo"][data-v="900000004"]');
  await f.waitForSelector('.slot');
  for (const v of ['time', 'chief', 'troops', 'account']) {
    await go(f, v);
    await looks(v);
    if (v !== 'chief') continue;
    await byHand(f);
    await looks(`${v}-manual`);
  }
  await context.close();
}
/* Chief Profile with its boxes: somebody new chooses them, a returning player has them at once */
async function byHand(f) {
  const choice = f.locator('#main [data-act="mode"][data-v="manual"]');
  if (await choice.count()) await choice.click();
  await f.waitForSelector('#main .stage.edit');
}
/* Every admin page in every language, and everything copied there still the same as in English */
let copiedInEnglish = null;
async function admin(browser, size, lang) {
  const { context, page, f } = await open(browser, size, false, lang);
  const where = `${size}, ${lang}`;
  const looks = async name => { await sound(f, `${where}, ${name}`); await picture(page, f, `admin-${size}-${lang}-${name}`); };
  const copies = {};
  await f.evaluate(() => { document.execCommand = () => { window.copiedText = document.activeElement.value; return true; }; });
  const copy = async (name, target) => { await f.evaluate(() => { window.copiedText = null; }); await target.click(); await f.waitForFunction(() => window.copiedText !== null); copies[name] = await f.evaluate(() => window.copiedText); };
  await f.click('[data-act="door"][data-v="new"]');
  await f.click('[data-act="demo"][data-v="900000001"]');
  await f.waitForSelector('.slot');
  for (const v of ['roster', 'insights', 'history', 'sheet', 'plan', 'settings']) {
    await go(f, v);
    await looks(v);
    if (v === 'sheet') { await copy('state sheet', f.locator('[data-act="copy"]').first()); await copy('whole roster', f.locator('[data-act="copy"][data-v="*"]')); }
    if (v === 'plan') {
      await choosePlayers(f, 'lead');
      await looks('plan-groups');
      await f.locator('[data-act="openChatExport"]').first().click();
      await f.waitForSelector('#chat-cards .chat-card');
      await looks('plan-chat');
      await copy('plan', f.locator('[data-act="copyPlan"]'));
      await page.keyboard.press('Escape');
    }
    if (v === 'history' && await f.locator('[data-act="cTab"]').count()) { await f.locator('[data-act="cTab"]').last().click(); await looks('mark'); }
  }
  await go(f, 'roster');
  await copy('roster', f.locator('[data-act="rCopy"]'));
  await f.locator('#grid tr[data-id] .asg').first().click();
  await f.waitForSelector('#rpick');
  await looks('roster-choices');
  await page.keyboard.press('Escape');
  await f.locator('[data-act="rAdd"]').first().click();
  await looks('roster-add');
  await f.locator('.person').nth(4).click();
  for (const v of ['', 'fix', 'pin', 'role', 'remove']) {
    if (v) await f.click(`[data-act="staffAct"][data-v="${v}"]`);
    await looks(`player${v}`);
    if (v) await f.click('[data-act="staffAct"][data-v=""]');
  }
  if (lang === 'en') copiedInEnglish = copies;
  else Object.keys(copies).forEach(k => expect(copies[k] && copies[k] === copiedInEnglish[k], `${where}: what is copied for ${k} differs from the English one`));
  await context.close();
}
/* The language window on a first visit, a change halfway through a form, and mascots that stay off the form */
async function guests(browser) {
  const { context, page, f } = await open(browser, 'phone', false, 'de', true);
  await f.waitForSelector('#lang-modal:not(.hidden)');
  await sound(f, 'the language window');
  await picture(page, f, 'language-window');
  await f.click('#lang-footer-close-btn');
  await f.click('[data-act="door"][data-v="new"]');
  await f.locator('[data-bind="name"]').fill('Snow fox');
  const pick = async code => {
    await f.click('#btn-lang-picker');
    await f.locator('#lang-options-grid button', { hasText: await f.evaluate(c => LANGUAGES.find(l => l.code === c).native, code) }).first().click();
    await f.waitForFunction(c => document.getElementById('main').lang === c, code);
    if (await f.locator('#lang-modal:not(.hidden)').count()) await f.click('#lang-footer-close-btn');
  };
  await pick('ar');
  expect(await f.evaluate(() => document.documentElement.dir) === 'rtl', 'Arabic does not run from right to left');
  expect(await f.locator('[data-bind="name"]').inputValue() === 'Snow fox', 'a change of language empties the form');
  await pick('en');
  await page.reload();
  const g = page.frames()[1];
  await g.waitForSelector('#main .card');
  expect(!await g.locator('#lang-modal:not(.hidden)').count(), 'the language window opens again');
  await context.close();
  /* The short link: a tap copies it and says so, and a browser that refuses never gets the sign for "copied". On a phone it moves to the end of the page after signing in. */
  for (const size of ['phone', 'computer']) {
    const o = await open(browser, size);
    const state = () => o.f.evaluate(() => ({ said: document.getElementById('toast').textContent, done: document.getElementById('btn-short-link').classList.contains('copied'), focus: document.activeElement.id, place: document.querySelector('.short-link').parentElement.className || document.querySelector('.short-link').parentElement.tagName }));
    expect((await o.f.locator('#btn-short-link').innerText()).trim() === 'x.gd/2931_svs', `${size}: the short link is written differently`);
    await o.f.evaluate(() => { document.addEventListener('copy', () => { window.copied = document.activeElement.value; }, true); });
    await o.f.focus('#btn-short-link');
    await o.page.keyboard.press('Enter');
    await o.f.waitForFunction(() => document.querySelector('#toast.show'));
    let now = await state();
    expect(now.done && /^Copied short link: x\.gd\/2931_svs$/.test(now.said) && now.focus === 'btn-short-link' && now.place === 'time-start', `${size}: the short link was not copied as it should: ${JSON.stringify(now)}`);
    expect(await o.f.evaluate(() => window.copied) === 'https://x.gd/2931_svs', `${size}: something else than the short link was copied`);
    await o.f.evaluate(() => { document.execCommand = () => false; Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); });
    await o.f.click('#btn-short-link');
    await o.f.waitForFunction(() => /did not allow/.test(document.getElementById('toast').textContent));
    now = await state();
    expect(!now.done, `${size}: the short link says "copied" though the browser refused`);
    await o.f.evaluate(() => { document.getElementById('toast').textContent = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => new Promise(() => {}) } }); });
    await o.f.click('#btn-short-link');
    await o.f.waitForFunction(() => /did not allow/.test(document.getElementById('toast').textContent));
    await o.f.click('[data-act="door"][data-v="new"]');
    await o.f.click('[data-act="demo"][data-v="900000004"]');
    await o.f.waitForSelector('.slot');
    now = await state();
    expect(now.place === (size === 'phone' ? 'FOOTER' : 'time-start'), `${size}: the short link is in the wrong place after signing in: ${now.place}`);
    await sound(o.f, `${size}, the short link`);
    await picture(o.page, o.f, `short-link-${size}`);
    await o.context.close();
  }
  /* A newer live page is offered, but not while something is unsaved */
  {
    const o = await open(browser, 'phone');
    await o.f.waitForTimeout(300);
    expect(!await o.f.locator('#update-notice:not(.hidden)').count(), 'a new version is offered without one');
    let next = true;
    await o.context.route(/\?check=/, async route => { const res = await route.fetch(); return route.fulfill({ response: res, body: (await res.text()).replace(/app\.js\?v=\w+/, next ? 'app.js?v=0000beef' : '$&') }); });
    const look = () => o.f.evaluate(() => { lastCheck = 0; return checkForUpdate(); });
    await o.f.click('[data-act="door"][data-v="new"]');
    await o.f.locator('[data-bind="name"]').fill('Snow fox');
    await look();
    expect(!await o.f.locator('#update-notice:not(.hidden)').count(), 'a refresh is offered while something is typed');
    await o.f.locator('[data-bind="name"]').fill('');
    await o.f.click('[data-act="demo"][data-v="900000004"]');
    await o.f.waitForSelector('#update-notice:not(.hidden)');
    await picture(o.page, o.f, 'new-version');
    await o.f.click('.slot[data-v="3"]');
    expect(!await o.f.locator('#update-notice:not(.hidden)').count(), 'a refresh is offered while times are unsaved');
    await o.f.click('[data-act="saveTime"]');
    await o.f.waitForSelector('#update-notice:not(.hidden)');
    next = false;
    await o.f.click('#update-notice');
    await o.f.waitForURL(/\?v=\w+&at=\d+/);
    /* An old kept copy moves on by itself when it opens, stays signed in, and never goes round in circles */
    let loads = 0;
    let old = true;
    await o.context.route(/\/(\?v=.*)?$/, async route => {
      if (!/:\d+\/(\?v=.*)?$/.test(route.request().url())) return route.fallback();
      loads += 1;
      const res = await route.fetch();
      return route.fulfill({ response: res, body: (await res.text()).replace(/data-version="[\d.]+"/, old && !/\?v=/.test(route.request().url()) ? 'data-version="1"' : '$&') });
    });
    await o.page.reload();
    const n = () => o.page.frames()[1];
    await n().waitForURL(/\?v=\w+&at=\d+/);
    await n().waitForSelector('#main .card');
    expect(await n().locator('#version').innerText() === `v${fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/data-version="([\d.]+)"/)[1]}`, 'the old copy did not move on to the new version');
    expect(loads === 2, `the page loaded ${loads} times instead of twice`);
    /* Servers that still send the old page */
    await o.context.route(/\/\?v=/, async route => { loads += 1; const res = await route.fetch(); return route.fulfill({ response: res, body: (await res.text()).replace(/data-version="[\d.]+"/, 'data-version="1"') }); });
    loads = 0;
    await o.page.reload();
    await o.page.waitForTimeout(1500);
    expect(loads <= 2 && await n().locator('#main .card').count(), `with an old server the page loaded ${loads} times`);
    old = false;
    await o.context.close();
  }
  /* My Time, here Manila: the battle runs from Saturday 8 PM to Sunday 1 AM */
  for (const size of ['phone', 'small', 'computer']) {
    const o = await open(browser, size);
    await o.f.click('[data-act="demo"][data-v="900000001"]');
    await o.f.waitForSelector('.slot');
    expect(/\d\d:\d\d UTC$/.test(await o.f.locator('#header-date-pill').innerText()), 'the clock does not show UTC');
    expect(await o.f.locator('.daybreak').count() === 0 && (await o.f.locator('.slot').first().innerText()).replace(/\s+/g, ' ').trim() === 'Game Time: UTC 12:00 - 12:30 Your Time: Sat 8:00 PM - 8:30 PM', `a half hour reads ${await o.f.locator('.slot').first().innerText()}`);
    await clocks(o.f, `${size}, UTC, time`);
    await o.f.click('[data-time-mode="local"]');
    expect((await o.f.locator('.slot').first().innerText()).replace(/\s+/g, ' ').trim() === 'Your Time: Sat 8:00 PM - 8:30 PM Game Time: UTC 12:00 - 12:30', `My Time shows ${await o.f.locator('.slot').first().innerText()}`);
    expect((await o.f.locator('.daybreak').allInnerTexts()).join('|') === 'Saturday, January 2, 2027|Sunday, January 3, 2027', `the days are ${await o.f.locator('.daybreak').allInnerTexts()}`);
    expect(await o.f.evaluate(() => document.querySelectorAll('.daybreak')[1].nextElementSibling.dataset.v) === '8', 'the new day does not start at midnight');
    expect(/^Your Time: .*\(GMT\+8\)\s+Game Time: UTC \d\d:\d\d$/.test((await o.f.locator('#header-date-pill').innerText()).trim()), 'the clock lost UTC');
    expect((await o.f.locator('.battle').innerText()).replace(/\s+/g, ' ').trim() === 'Castle battle: Your Time: Sat 8:00 PM - Sun 1:00 AM Game Time: UTC 12:00 - 17:00', `the battle reads ${await o.f.locator('.battle').innerText()}`);
    for (const v of ['time', 'roster', 'insights', 'history', 'plan']) {
      await go(o.f, v);
      if (v === 'plan') {
        await clocks(o.f, `${size}, My Time, leads`);
        await choosePlayers(o.f, 'lead');
        await clocks(o.f, `${size}, My Time, groups`);
      }
      await sound(o.f, `${size}, My Time, ${v}`);
      await clocks(o.f, `${size}, My Time, ${v}`);
      await picture(o.page, o.f, `mytime-${size}-${v}`);
    }
    await go(o.f, 'sheet');
    await o.page.reload();
    const again = o.page.frames()[1];
    await again.waitForSelector('[data-time-mode="local"].active');
    expect(await again.evaluate(() => typeof startShow) === 'undefined', "the guide's team show is in the page");
    await o.context.close();
  }
  for (const size of ['phone', 'computer']) {
    const o = await open(browser, size);
    let seen = 0;
    await o.f.click('[data-act="demo"][data-v="900000001"]');
    for (const v of ['time', 'chief', 'account', 'roster']) {
      await go(o.f, v);
      for (let i = 0; i < 12; i += 1) {
        await o.page.waitForTimeout(250);
        const hit = await o.f.evaluate(() => {
          const out = { seen: 0, bad: [] };
          pets.filter(petShown).filter(p => !p.next && !(p.go && p.go.to)).forEach(p => {
            out.seen += 1;
            const box = p.el.getBoundingClientRect();
            const foot = p.spot.y - window.scrollY;
            document.querySelectorAll('#main button, #main input, #main select, #main textarea, #main p, #main h2, #main h3, #main label, #main img, #nav button').forEach(e => {
              const r = e.getBoundingClientRect();
              if (r.width && r.left < box.right - 6 && r.right > box.left + 6 && r.top < foot - 3 && r.bottom > foot - p.spot.rise + 3 && e.children.length < 3) {
                const range = document.createRange(); range.selectNodeContents(e);
                const parts = e.matches('p, h2, h3, label') ? [...range.getClientRects()] : [r];
                if (parts.some(q => q.width && q.left < box.right - 6 && q.right > box.left + 6 && q.top < foot - 3 && q.bottom > foot - p.spot.rise + 3)) out.bad.push(e.textContent.trim().slice(0, 40) || e.outerHTML.slice(0, 60));
              }
            });
          });
          return out;
        });
        seen += hit.seen;
        hit.bad.forEach(b => problems.push(`${size}, ${v}: a mascot covers "${b}"`));
      }
      if (v === 'time') await picture(o.page, o.f, `mascot-${size}`);
    }
    expect(seen > 0, `${size}: no mascot was seen`);
    await o.context.close();
  }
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
/* Troops Preview with a long list, painted onto the sample: name, number and a portrait for each troop. `from` is the first row of cards that shows, as after scrolling. */
const longList = (f, rows, from, total) => f.evaluate(async ([list, first, sum]) => {
  const img = new Image();
  img.src = 'images/sample-troops.webp';
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  const faces = { Infantry: [76, 436], Marksman: [484, 436], Lancer: [76, 597] };
  x.fillStyle = '#C5E8FF';
  x.fillRect(50, 392, 820, 1050);
  x.textBaseline = 'middle';
  list.slice(first * 2, first * 2 + 12).forEach(([name, n], i) => {
    const [left, y] = [i % 2 ? 604 : 196, 484 + Math.floor(i / 2) * 161];
    x.drawImage(img, ...faces[name.split(' ')[1]], 119, 135, left - 120, y - 48, 119, 135);
    x.font = 'bold 27px sans-serif';
    x.fillStyle = '#1C486E';
    x.fillText(name, left, y);
    x.fillStyle = '#3074AA';
    x.fillText(n, left, y + 38);
  });
  x.fillStyle = '#315B9B';
  x.fillRect(88, 292, 200, 34);
  x.fillStyle = '#FFFFFF';
  x.font = 'bold 24px sans-serif';
  x.fillText(sum, 93, 309);
  const data = new DataTransfer();
  data.items.add(new File([await new Promise(done => c.toBlob(done))], 'list.png', { type: 'image/png' }));
  const input = document.querySelector('[data-files="troops"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}, [rows, from, total]);
/* Several tiers of each type, from two overlapping screenshots and by hand. Then the same player as the admin sees them. */
async function tiers(page, f, backend, { cell, press, done }) {
  const list = [['Helios Infantry', '5,000'], ['Helios Marksman', '640,000'], ['Apex Infantry', '1,000,000'], ['Apex Marksman', '640,000'], ['Apex Lancer', '431,275'], ['Supreme Infantry', '69,279'], ['Supreme Lancer', '317,528'], ['Elite Infantry', '62,350'],
    ['Elite Marksman', '7,803'], ['Elite Lancer', '35,255'], ['Brave Infantry', '246,912'], ['Brave Lancer', '136,876'], ['Heroic Infantry', '3,669'], ['Heroic Marksman', '123,756'], ['Trained Lancer', '101,429'], ['Rookie Lancer', '45,200']];
  const shots = n => f.waitForFunction(k => document.querySelectorAll('.shot').length === k && !/Reading screenshot/.test(document.getElementById('reading').textContent), n);
  const rows = k => f.locator(`[data-army="${k}"] .trow`).evaluateAll(l => l.map(r => ['fc', 't', 'n'].map(x => r.querySelector(`[data-bind$=".${x}"]`).value).join(' ')));
  const same = (a, b, what) => expect(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`);
  const had = await f.locator('.shot').count();
  await longList(f, list, 0, '2.0M/3.8M');
  await shots(had + 1);
  expect(/The game counts 3\.80M troops in total/.test(await f.locator('[data-sum]').innerText()), 'the page does not say that a part of the list is missing');
  /* What the player corrects stays, also when the next screenshot shows that troop again */
  await cell('lan', 'n', 3).fill('136,900');
  await longList(f, list, 2, '2.0M/3.8M');
  await shots(had + 2);
  same(await rows('inf'), ['8 11 5,000', '8 10 1,000,000', '8 9 69,279', '8 8 62,350', '8 7 246,912', '8 6 3,669'], 'Infantry from two screenshots');
  same(await rows('lan'), ['9 10 431,275', '9 9 317,528', '9 8 35,255', '9 7 136,900', '9 2 101,429', '9 1 45,200'], 'Lancers from two screenshots');
  same(await rows('mrk'), ['8 11 640,000', '8 10 640,000', '8 8 7,803', '8 6 123,756'], 'Marksmen from two screenshots');
  expect(await f.locator('[data-sum]').isHidden(), 'the whole list is there, and the page says a part is missing');
  same(await f.locator('[data-counts]').allInnerTexts(), ['FC8 T10 counts: your highest tier with at least 100,000 troops.', 'FC9 T10 counts: your highest tier with at least 100,000 troops.', 'FC8 T11 (Helios) counts: your highest tier with at least 100,000 troops.'], 'which tier counts');
  const line = async (n, want) => { for (const [i, v] of n.entries()) if (v) await cell('mrk', 'n', i).fill(v); same(await f.locator('[data-counts="mrk"]').innerText(), want, 'the line while typing'); };
  await line(['60,000', '80,000'], "FC8 T10 counts: T1 to T6 don't count beside T7 or higher.");
  await line(['', '', '', '9'], 'FC8 T10 counts: no tier has 100,000 troops yet, so your largest group does.');
  await line(['640,000', '640,000', '', '123,756'], 'FC8 T11 (Helios) counts: your highest tier with at least 100,000 troops.');
  /* By hand: one more tier, its gaps, twice the same, and taking one out */
  await f.click('[data-act="addTroop"][data-v="mrk"]');
  await cell('mrk', 't', 4).selectOption('5');
  await press('Save my troops');
  await done('Please choose both the FC level and the tier: Marksman.');
  await cell('mrk', 'fc', 4).selectOption('8');
  await press('Save my troops');
  await done("Please add how many you have of each tier, or remove the tier you don't need: Marksman.");
  expect(await f.locator('[data-army="mrk"] .trow').nth(4).evaluate(r => r.classList.contains('open')), 'the row to complete is not marked');
  await cell('mrk', 't', 4).selectOption('6');
  await cell('mrk', 'n', 4).fill('9');
  await press('Save my troops');
  await done('The same tier is there twice. Please correct or remove one: Marksman.');
  await cell('mrk', 't', 4).selectOption('5');
  await cell('mrk', 'n', 4).fill('9,999');
  await f.locator('[data-army="inf"] [data-act="dropTroop"]').last().click();
  await sound(f, 'live, many tiers');
  await picture(page, f, 'live-tiers');
  await press('Save my troops');
  await done('Saved. Thank you!');
  const saved = () => backend.box.all_().find(x => x.m.id === '123456789').m.troops;
  same(['inf', 'lan', 'mrk'].map(k => [saved()[k].t, saved().more.filter(v => v.k === k).length]), [[10, 4], [10, 5], [11, 4]], 'the saved troops');
  same(await rows('mrk'), ['8 11 640,000', '8 10 640,000', '8 8 7,803', '8 6 123,756', '8 5 9,999'], 'the troops after saving');
  /* The game's list is shorter now: what was promoted goes, and the page says so */
  await longList(f, list.slice(0, 5), 0, '2.0M/2.7M');
  await shots(had + 3);
  same(await rows('inf'), ['8 11 5,000', '8 10 1,000,000'], 'Infantry after promoting');
  expect(/Taken out of the form, because the game doesn't show them any more: Infantry FC8 T9, Infantry FC8 T8/.test(await f.locator('.shots').innerText()), `the page does not say what it took out: ${await f.locator('.shots').innerText()}`);
  await cell('inf', 'n', 1).fill('1,000,001');
  await press('Save my troops');
  await done('Saved. Thank you!');
}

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
  await f.waitForSelector('.drop img[src^="blob:"]');
  await done('Filled in: Account ID');
  await sound(f, 'live, register filled in');
  await picture(page, f, 'live-filled');
  /* The same picture dropped on the page */
  await box('name').fill('');
  await f.evaluate(b64 => { const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'a.webp', { type: 'image/webp' })); document.querySelector('h2').dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true })); }, fs.readFileSync(sample('profile')).toString('base64'));
  await f.waitForFunction(() => document.querySelector('[data-bind="name"]').value === 'Snowfox');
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
  await box('tag').fill('');
  await box('tag').pressSequentially('aaa');
  expect(await value('tag') === 'AAA', 'the tag is not typed in capitals');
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
  expect((await f.locator('#who').innerText()).includes('Snow <b>fox</b> ❄'), 'the name is not shown as typed');
  /* The player's badge stands with the title, says whose account it is, and opens it. It never takes the keyboard's place from the tabs. */
  const chip = f.locator('.masthead-top #who button');
  expect(await chip.getAttribute('aria-label') === 'My Account: [AAA] Snow <b>fox</b> ❄', 'the badge does not say whose account it is');
  await chip.click();
  await f.waitForSelector('[data-form="account"]');
  const own = () => f.locator('#profile').innerText();
  expect((await own()).split('Not entered yet.').length === 3 && await f.locator('#profile .btn').count() === 2 && !await f.locator('#profile .gi, #profile table').count(), `a new player's profile reads ${await own()}`);
  await f.locator('#nav [data-v="account"]').press('Enter');
  expect(await f.evaluate(() => !!document.activeElement.closest('#nav')), 'the badge took the keyboard away from the tabs');
  await f.click('#nav [data-v="time"]');
  /* The halves are five half hours each */
  const lit = () => f.locator('.slot').evaluateAll(l => l.map(b => (b.getAttribute('aria-pressed') === 'true' ? 1 : 0)).join(''));
  await press('First half');
  expect(await lit() === '1111100000', `First half marks ${await lit()}`);
  await press('Second half');
  expect(await lit() === '0000011111', `Second half marks ${await lit()}`);
  await press('Full battle');
  await f.click('[data-time-mode="local"]');
  await f.click('.slot[data-v="9"]');
  await f.click('[data-time-mode="utc"]');
  await press('Save my times');
  await f.waitForFunction(() => /Saved:\s+Game Time: UTC\s12:00 - 16:30\s+Your Time: Sat\s8:00\sPM - Sun\s12:30\sAM/.test(document.body.innerText));
  await picture(page, f, 'live-time');
  await press('Add my Chief Profile');
  await f.setInputFiles('[data-files="chief"]', [sample('profile'), sample('gear')]);
  await done('Screenshots read: 2');
  await sound(f, 'live, Chief Profile read');
  await picture(page, f, 'live-chief');
  only(await value('power'), '500.0M', 'sample profile, power');
  only(await value('furnace'), 'fc8', 'sample profile, Furnace');
  for (const [p, g] of Object.entries({ helm: 'mythic-2-2', watch: 'mythic-2-3', coat: 'mythic-2-1', pants: 'mythic-2-2', ring: 'mythic-1-3', cane: 'mythic-2-3' })) only(await value(`gear.${p}`), g, `sample profile, ${p}`);
  for (const i of [0, 1, 2]) only(await value(`charms.helm.${i}`), '5', 'sample gear, charm');
  /* Legendary pieces have a red frame. Here all but the Watch and the Pants get one, and the Ring is covered: it is named, and keeps its level. */
  await f.evaluate(async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const [w, h] = [img.naturalWidth, img.naturalHeight];
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    const s = w / 920;
    for (const [mid, top] of [[152, 222], [92, 449], [767, 664]]) {
      const [left, up, size] = [Math.round((mid - 74) * s), Math.round((top - 16) * s), Math.round(148 * s)];
      const part = x.getImageData(left, up, size, size);
      const d = part.data;
      for (let i = 0; i < d.length; i += 4) {
        const px = i / 4;
        const near = Math.min(px % size, size - 1 - px % size, Math.floor(px / size), size - 1 - Math.floor(px / size)) < 26 * s;
        if (near && Math.abs(d[i] - 245) < 40 && Math.abs(d[i + 1] - 156) < 40 && Math.abs(d[i + 2] - 96) < 40) { d[i] -= 3; d[i + 1] -= 47; d[i + 2] += 13; }
      }
      x.putImageData(part, left, up);
    }
    x.fillStyle = '#6A5FB0';
    x.fillRect(78 * s, 648 * s, 148 * s, 150 * s);
    const data = new DataTransfer();
    data.items.add(new File([await new Promise(done => c.toBlob(done))], 'red.png', { type: 'image/png' }));
    const input = document.querySelector('[data-files="chief"]');
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, 'images/sample-profile.webp');
  await f.waitForFunction(() => /Reading screenshot|Getting the reader/.test(document.body.innerText));
  await done('Screenshots read: 1');
  for (const [p, g] of Object.entries({ helm: 'legendary-2-2', watch: 'mythic-2-3', coat: 'legendary-2-1', pants: 'mythic-2-2', ring: 'mythic-1-3', cane: 'legendary-2-3' })) expect(await value(`gear.${p}`) === g, `a profile with Legendary gear gave ${p} as ${await value(`gear.${p}`)}`);
  expect(await f.evaluate(() => /Please check: Ring\./.test(document.body.innerText)), 'the piece that was not read is not named');
  await box('gear.cane').selectOption('mythic-2-3'); // as the sample has it, for the checks below
  /* Watch, Pants and Cane open their window at the right. The sample's window, moved there, has to give the same. */
  expect(await value('charms.helm.0') === '5', 'the sample gear window gave no charms');
  for (const i of [0, 1, 2]) await box(`charms.helm.${i}`).selectOption('0');
  await f.locator('[data-fill-charms]').selectOption('0');
  await f.evaluate(async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    /* As on a whole screen, where the window is 668 of 920 wide */
    const c = document.createElement('canvas');
    c.width = 920;
    c.height = 1636;
    c.getContext('2d').drawImage(img, 221, 370, 668, 668 * img.naturalHeight / img.naturalWidth);
    const data = new DataTransfer();
    data.items.add(new File([await new Promise(done => c.toBlob(done))], 'right.png', { type: 'image/png' }));
    const input = document.querySelector('[data-files="chief"]');
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, 'images/sample-gear.webp');
  await done('Screenshots read: 1');
  for (const i of [0, 1, 2]) expect(await value(`charms.helm.${i}`) === '5', `a window at the right gave charm ${i + 1} as ${await value(`charms.helm.${i}`)}`);
  /* A Legendary piece has a third row, Troops Deployment Capacity, and a tablet adds bars at both sides. The values are made up. */
  for (const i of [0, 1, 2]) await box(`charms.helm.${i}`).selectOption('0');
  await f.evaluate(async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const [w, h, row, cut] = [img.naturalWidth, img.naturalHeight, 27, 300];
    const card = document.createElement('canvas');
    card.width = w;
    card.height = h + row;
    const x = card.getContext('2d');
    x.drawImage(img, 0, 0, w, cut, 0, 0, w, cut);
    x.drawImage(img, 0, cut, w, h - cut, 0, cut + row, w, h - cut);
    const write = (text, left, y, size, colour, ground, width) => {
      x.fillStyle = ground;
      x.fillRect(left - 4, y - 15, width, 29);
      x.fillStyle = colour;
      x.font = `bold ${size}px sans-serif`;
      x.textBaseline = 'middle';
      x.fillText(text, left, y);
    };
    write('Frost Coronet', 149, 62, 21, '#44506B', '#F4FDFF', 230);
    write('Legendary T2 (1-Star)', 149, 98, 19, '#C1272D', '#F4FDFF', 230);
    [257, 284].forEach(y => write('+127.50%', 396, y, 17, '#66708F', '#D9EEFB', 96));
    write('Troops Deployment Capacity', 45, 311, 17, '#66708F', '#D9EEFB', 330);
    write('+300', 440, 311, 17, '#66708F', '#D9EEFB', 52);
    const c = document.createElement('canvas');
    c.width = 1125;
    c.height = 1636;
    c.getContext('2d').drawImage(card, 133, 500, 668, 668 * card.height / w);
    const data = new DataTransfer();
    data.items.add(new File([await new Promise(done => c.toBlob(done))], 'legendary.png', { type: 'image/png' }));
    const input = document.querySelector('[data-files="chief"]');
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, 'images/sample-gear.webp');
  await f.waitForFunction(() => /Reading screenshot|Getting the reader/.test(document.body.innerText));
  await done('Screenshots read: 1');
  expect(await value('gear.helm') === 'legendary-2-1', `a Legendary window gave the level ${await value('gear.helm')}`);
  for (const i of [0, 1, 2]) expect(await value(`charms.helm.${i}`) === '5', `a Legendary window gave charm ${i + 1} as ${await value(`charms.helm.${i}`)}`);
  /* Gaps are marked and counted, but don't stop saving */
  await box('charms.cane.2').selectOption('');
  await box('gear.ring').selectOption('');
  expect((await f.locator('#gaps').innerText()).startsWith('Still empty: Gear levels: 1 of 6, Charms: 1 of 18.'), `the gaps read ${await f.locator('#gaps').innerText()}`);
  const ring = p => f.locator(`[data-face="gear.${p}"] .gi`).evaluate(el => getComputedStyle(el).outlineStyle);
  expect(await ring('ring') === 'dashed' && await ring('coat') !== 'dashed', 'the empty boxes are not marked');
  /* The sample was the Helm once more, and the page says which piece it is and what is left */
  const text = await f.locator('main').innerText();
  expect(text.includes("This is the Helm (Pioneer's Helm, top left) window.") || text.includes("This is the Helm (Pioneer's Helm) window."), 'the page does not name the piece in the picture');
  expect(text.includes('You added this piece before.'), 'the page does not say that a piece came twice');
  expect(text.includes('Still to add: Ring (bottom left), Cane (Key of Wisdom, bottom right).'), `the pieces left read ${(text.match(/Still to add.*/) || [])[0]}`);
  /* The gem follows the level, and one level for all goes only to the empty charms */
  const gem = k => f.locator(`[data-face="${k}"] .gem`).evaluate(el => `${el.style.getPropertyValue('--t')}|${el.style.getPropertyValue('--l')}|${el.textContent}|${getComputedStyle(el, '::before').backgroundImage.includes('charms.webp')}`);
  const before = { ring: await value('charms.ring.0'), coat: await value('charms.coat.1') };
  for (const [k, id, want] of [['charms.helm.0', '1', '1|0|1|true'], ['charms.coat.1', '18', '0|17|18|true'], ['charms.ring.0', '9', '2|8|9|true'], ['charms.ring.0', '0', '||0|false'], ['charms.ring.0', '', '||–|false']]) {
    await box(k).selectOption(id);
    expect(await gem(k) === want, `the gem for ${k} at ${id || 'no level'} is ${await gem(k)}`);
  }
  const fill = f.locator('[data-fill-charms]');
  expect(await fill.isVisible(), 'two empty charms, and nothing to fill them');
  await fill.selectOption('7');
  expect(await value('charms.cane.2') === '7' && await value('charms.ring.0') === '7', 'the empty charms were not filled');
  expect(await value('charms.helm.0') === '1' && await value('charms.coat.1') === '18', 'filling the empty charms changed others');
  expect(!await fill.isVisible(), 'the box for empty charms stays without any');
  await box('charms.helm.0').selectOption('5');
  await box('charms.ring.0').selectOption(before.ring);
  await box('charms.cane.2').selectOption('');
  await box('charms.coat.1').selectOption(before.coat);
  /* The picture follows the level */
  const icon = async () => f.locator('[data-icon="coat"]').evaluate(el => `${getComputedStyle(el).getPropertyValue('--r')}|${el.textContent}`);
  const kept = await value('gear.coat');
  for (const [id, want] of [['', '7|'], ['uncommon-0-1', '0|★'], ['epic-1-2', '2|T1★★'], ['mythic-2-0', '3|T2'], ['legendary-0-0', '4|'], ['legendary-3-3', '4|T3★★★'], ['legendary-4-0', '5|T4'], ['legendary-5-1', '6|T5★'], ['legendary-6-3', '6|T6★★★']]) {
    await box('gear.coat').selectOption(id);
    expect(await icon() === want, `the picture for ${id || 'no level'} is ${await icon()}`);
  }
  await box('gear.coat').selectOption(kept);
  const crystal = async () => f.locator('#furnaceIcon').evaluate(el => (el.firstChild ? `${el.firstChild.style.getPropertyValue('--n')}|${el.textContent}` : ''));
  const furnace = await value('furnace');
  for (const [id, want] of [['fc1', '0|FC1'], ['fc10', '9|FC10'], ['lv30', ''], ['', ''], [furnace, '7|FC8']]) {
    await box('furnace').selectOption(id);
    expect(await crystal() === want, `the Fire Crystal sign for ${id || 'no level'} is ${await crystal()}`);
  }
  await picture(page, f, 'live-gaps');
  await box('power').fill('lots');
  await press('Save my Chief Profile');
  await done('The city power is not clear');
  await box('power').fill('5000M');
  await press('Save my Chief Profile');
  await done('The city power 5.0B looks unusual');
  await box('power').fill('1.4b');
  await box('gear.coat').selectOption('legendary-6-3');
  await press('Save my Chief Profile');
  await done('Saved. Thank you!');
  await go(f, 'troops');
  const cell = (k, x, i = 0) => f.locator(`[data-army="${k}"] .trow`).nth(i).locator(`[data-bind$=".${x}"]`);
  await f.setInputFiles('[data-files="troops"]', sample('camp'));
  await done('Screenshots read: 1');
  only(await cell('inf', 'fc').inputValue(), '8', 'sample camp, FC');
  only(await cell('inf', 't').inputValue(), '11', 'sample camp, tier');
  expect(await cell('inf', 'n').inputValue() === '1,000,000', `the number under the chosen troop is ${await cell('inf', 'n').inputValue()}`);
  /* One screenshot of Troops Preview gives all three types, with their numbers */
  await f.setInputFiles('[data-files="troops"]', sample('troops'));
  await f.waitForFunction(() => document.querySelectorAll('.shot').length === 2 && !document.querySelector('.shots').textContent.includes('…'));
  await f.waitForFunction(() => document.querySelector('[data-army="lan"] [data-bind$=".n"]').value);
  const troop = async k => [await cell(k, 'fc').inputValue(), await cell(k, 't').inputValue(), await cell(k, 'n').inputValue()].join(' ');
  only(await troop('inf'), '8 11 1,264,853', 'sample list, Infantry');
  only(await troop('lan'), '9 10 431,275', 'sample list, Lancer');
  only(await troop('mrk'), '8 11 1,153,682', 'sample list, Marksman');
  /* The camp's number doesn't take the place of the one in the list */
  await f.setInputFiles('[data-files="troops"]', sample('camp'));
  await f.waitForFunction(() => document.querySelectorAll('.shot').length === 3 && !document.querySelector('.shots').textContent.includes('…'));
  only(await troop('inf'), '8 11 1,264,853', 'the list, then the camp');
  /* The same list on a tablet, between two blurred bars, has to give the same */
  const whole = [await troop('inf'), await troop('lan'), await troop('mrk')];
  for (const k of ['inf', 'lan', 'mrk']) { await cell(k, 'fc').selectOption(''); await cell(k, 'n').fill(''); }
  await f.evaluate(async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const [w, h] = [img.naturalWidth, img.naturalHeight];
    const c = document.createElement('canvas');
    c.width = Math.round(h * 0.69);
    c.height = h;
    const x = c.getContext('2d');
    const sky = x.createLinearGradient(0, 0, 0, h);
    [[0, '#2E6CA8'], [0.5, '#3F83C4'], [0.6, '#1F4C7D'], [1, '#6FA3D4']].forEach(([at, colour]) => sky.addColorStop(at, colour));
    x.fillStyle = sky;
    x.fillRect(0, 0, c.width, h);
    x.drawImage(img, Math.round((c.width - w) / 2), 0);
    const data = new DataTransfer();
    data.items.add(new File([await new Promise(done => c.toBlob(done))], 'tablet.png', { type: 'image/png' }));
    const input = document.querySelector('[data-files="troops"]');
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, 'images/sample-troops.webp');
  await f.waitForFunction(() => document.querySelector('[data-army="lan"] [data-bind$=".n"]').value);
  for (const [i, k] of ['inf', 'lan', 'mrk'].entries()) expect(await troop(k) === whole[i], `a list between bars gave ${k} as ${await troop(k)} instead of ${whole[i]}`);
  /* A whole desktop with the game in a window. Fire Crystal levels are small there, so they may stay empty. Then a desktop without the game. */
  const desktop = game => f.evaluate(async src => {
    const c = document.createElement('canvas');
    c.width = 1920;
    c.height = 1080;
    const x = c.getContext('2d');
    x.fillStyle = '#28507A';
    x.fillRect(0, 0, 1920, 1080);
    x.fillStyle = '#FFFFFF';
    x.font = '18px sans-serif';
    ['Settings', 'Total', 'Troops', 'Profile', 'Files'].forEach((t, i) => x.fillText(t, 20, 60 + i * 90));
    if (src) {
      const img = new Image();
      img.src = src;
      await img.decode();
      x.fillStyle = '#23262F';
      x.fillRect(600, 20, 640, 1020);
      x.drawImage(img, 610, 54, 551, 980);
    }
    const data = new DataTransfer();
    data.items.add(new File([await new Promise(done => c.toBlob(done))], 'desktop.png', { type: 'image/png' }));
    const input = document.querySelector('[data-files="troops"]');
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, game);
  for (const k of ['inf', 'lan', 'mrk']) { await cell(k, 'fc').selectOption(''); await cell(k, 'n').fill(''); }
  await desktop('images/sample-troops.webp');
  await f.waitForFunction(() => document.querySelector('[data-army="lan"] [data-bind$=".n"]').value);
  for (const [i, k] of ['inf', 'lan', 'mrk'].entries()) {
    const [got, want] = [(await troop(k)).split(' '), whole[i].split(' ')];
    expect(got.slice(1).join(' ') === want.slice(1).join(' ') && ['', want[0]].includes(got[0]), `a list on a desktop gave ${k} as ${await troop(k)} instead of ${whole[i]}`);
    await cell(k, 'fc').selectOption(want[0]);
  }
  await done('Screenshots read: 1');
  await desktop('');
  await done('The game was not found in this picture.');
  await picture(page, f, 'live-troops');
  await cell('mrk', 'n').fill('many');
  await press('Save my troops');
  await done('Please write the number like 1,200,000 or 1.2M: Marksman.');
  await cell('mrk', 'n').fill('1.4m');
  await cell('lan', 'fc').selectOption('');
  await cell('lan', 't').selectOption('');
  await cell('inf', 'fc').selectOption('10');
  await cell('inf', 't').selectOption('11');
  await cell('lan', 'fc').selectOption('9');
  await press('Save my troops');
  await done('Please choose both the FC level and the tier: Lancer.');
  await cell('lan', 't').selectOption('10');
  await press('Save my troops');
  await done('Saved. Thank you!');
  only(await troop('mrk'), '8 11 1,400,000', 'the number after saving');
  await tiers(page, f, backend, { cell, press, done });
  /* My profile on the Account page: what is saved, not what stands unsaved in the forms, with what is still missing */
  await cell('inf', 'n').fill('7');
  await f.click('#who button');
  await f.waitForSelector('#profile .kits');
  const mine = (await own()).replace(/\s+/g, ' ');
  expect(/City power: 1\.4B Furnace level: FC8/.test(mine) && /Coat Legendary T6 (★★★ )*Legendary T6, ★★★ 0 0 0/.test(mine) && mine.includes('Ring – 0 0 0') && /Mythic T2, ★★★ 0 0 –/.test(mine) && mine.includes('Still missing: Gear levels: 1 of 6, Charms: 1 of 18.'), `my profile reads ${mine}`);
  expect(mine.includes('Infantry FC8 T11 (Helios) 5,000 FC8 T10 Counts 1,000,001') && mine.includes('Marksman FC8 T11 (Helios) Counts 640,000 FC8 T10 640,000'), `my troops read ${mine}`);
  expect(await f.locator('#profile .ch i.gap').count() === 1 && await f.locator('#profile .kits li').count() === 6, 'a missing charm is not marked in my profile');
  expect(await f.locator('[data-form="account"], [data-act="setup"][data-v="pin"], [data-act="setup"][data-v="delete"], [data-act="leave"]').count() === 4, 'something of the Account page is gone');
  await sound(f, 'live, my profile');
  await picture(page, f, 'live-profile');
  await f.click('#profile [data-act="view"][data-v="troops"]');
  await f.waitForSelector('[data-army="inf"] .trow');
  await cell('inf', 'n').fill('5,000');
  /* Coming back on the same phone keeps the player signed in, with everything there */
  await page.reload();
  const g = page.frames()[1];
  await g.waitForSelector('[data-army="inf"] .trow'); // on the page they were on
  await go(g, 'time');
  expect(await g.locator('.slot[aria-pressed="true"]').count() === 9, 'the saved times are not there after coming back');
  await go(g, 'chief');
  expect(await g.locator('[data-bind="power"]').inputValue() === '1.4B' && await g.locator('[data-bind="gear.coat"]').inputValue() === 'legendary-6-3', 'the Chief Profile is not there after coming back');
  /* A returning player has the boxes at once. Changes are counted and marked, and can be taken back. */
  const save = g.locator('[data-act="saveChief"]');
  const told = async want => expect((await g.locator('#savetext').innerText()).trim() === want, `beside Save stands ${await g.locator('#savetext').innerText()}`);
  expect(!await g.locator('#main [data-act="mode"]').count(), 'a returning player is asked again how to enter everything');
  await told('Everything is saved.');
  expect(await save.isDisabled(), 'Save can be pressed without a change');
  await g.locator('[data-bind="gear.coat"]').selectOption('legendary-5-0');
  await told('Not saved yet: 1 change');
  await g.locator('[data-bind="power"]').fill('1.5B');
  await told('Not saved yet: 2 changes');
  expect(!await save.isDisabled() && await g.locator('#main .stage .chg').count() > 0, 'a change is not marked, or cannot be saved');
  await g.locator('[data-act="undoChief"]').click();
  await told('Everything is saved.');
  expect(await g.locator('[data-bind="gear.coat"]').inputValue() === 'legendary-6-3' && await g.locator('[data-bind="power"]').inputValue() === '1.4B' && !await g.locator('#main .stage .chg').count(), 'the changes were not taken back');
  /* Where the values come from is told for each page by its own boxes: a gear picture says nothing about troops typed by hand */
  const from = part => backend.box.all_().find(x => x.m.id === '123456789').m[part].from;
  expect(from('chief') === 'mixed' && from('troops') === 'mixed', `the sources are ${from('chief')} and ${from('troops')}`);
  await g.setInputFiles('[data-files="chief"]', sample('gear'));
  await g.waitForFunction(() => /Screenshots read: 1/.test(document.body.innerText));
  expect(await g.locator('[data-bind="gear.ring"] option').allInnerTexts().then(l => l.some(t => /^mythic t2$/i.test(t)) && l.some(t => /^mythic t2, ★★★$/i.test(t)) && !l.some(t => /\d ★|, $/.test(t))), 'the stars are not shown as in the game');
  await go(g, 'troops');
  for (const k of ['inf', 'lan', 'mrk']) while (await g.locator(`[data-army="${k}"] .trow`).count() > 1) await g.locator(`[data-army="${k}"] [data-act="dropTroop"]`).last().click();
  for (const [k, x, v] of [['inf', 'fc', '9'], ['inf', 't', '10'], ['lan', 'fc', '8'], ['lan', 't', '9']]) await g.locator(`[data-army="${k}"] .trow [data-bind$=".${x}"]`).selectOption(v);
  await g.locator('[data-army="mrk"] [data-act="dropTroop"]').click();
  await g.locator('[data-army="inf"] [data-bind$=".n"]').fill('');
  await g.locator('[data-act="saveTroops"]').click();
  await g.waitForFunction(() => /Saved\. Thank you/.test(document.body.innerText));
  expect(from('troops') === 'manual', `troops typed by hand are saved as ${from('troops')}`);
  await context.close();

  /* The player becomes the admin, and another one registers */
  backend.admin('123456789');
  backend.call({ action: 'register', id: '987654321', name: 'Ember', tag: 'BBB', rank: 'R2', pin: '739164' });
  const b = await open(browser, 'computer', true);
  const h = b.f;
  await h.locator('[data-bind="id"]').fill('123456789');
  await h.locator('[data-bind="pin"]').fill('111112');
  await h.locator('main .btn.main').click();
  await h.waitForFunction(() => /wrong/.test(document.body.innerText));
  await h.locator('[data-bind="pin"]').fill('482913');
  await h.locator('main .btn.main').click();
  await h.waitForSelector('.slot');
  await go(h, 'roster');
  expect(await h.locator('.person').count() === 2, 'the admin does not see both players');
  await h.locator('.person', { hasText: 'Snow' }).click();
  expect((await h.locator('.detail').innerText()).includes('Legendary T6, ★★★'), 'the gear is missing in the details');
  expect(await h.locator('.detail [data-icon]').count() === 6 && await h.evaluate(async () => { const i = new Image(); i.src = 'images/gear-looks.webp'; await i.decode(); return i.naturalWidth === 576 && i.naturalHeight === 768; }), 'the gear pictures are missing in the roster');
  const row = who => h.locator('#grid tr[data-id]', { hasText: who });
  const line = await row('Snow').innerText();
  expect(/FC8/.test(line) && /1\.4B/.test(line) && /Missing: 1 gear level, 1 charm$/.test(line.trim()), `the roster line reads ${line}`);
  expect(/Infantry\s+FC9\s+T10\s+–\s+Lancer\s+FC8\s+T9\s+–\s+Marksman\s+Not entered yet/.test(await h.locator('.detail').innerText()), `the troops read ${await h.locator('.detail').innerText()}`);
  expect(/Missing: Chief Profile, Troops$/.test((await row('Ember').innerText()).trim()), 'the roster does not say that nothing was entered');
  await picture(b.page, h, 'live-roster');
  await h.locator('.detail [data-act="check"]').click();
  await h.waitForSelector('#popup .pill.ok');
  await h.click('#popup .modal-close');
  await h.locator('.person', { hasText: 'Ember' }).click();
  await h.click('[data-v="role"]');
  await h.click('#popup [data-act="pickPreset"][data-v="rep_editor"]');
  expect(await h.locator('#popup [data-act="setRole"]').isDisabled(), 'a role can be given without the confirmation');
  await h.locator('#popup [data-accsure]').check();
  await h.click('#popup [data-act="setRole"]');
  await h.waitForFunction(() => /Alliance Rep \(R4\)/.test(document.querySelector('#grid').innerText));
  await h.click('[data-v="pin"]');
  await h.locator('.btn', { hasText: 'Reset the sign-in' }).click();
  const pin = (await h.locator('.pin').innerText()).trim();
  await h.click('#popup .modal-close');
  await go(h, 'plan');
  await choosePlayers(h, 'lead');
  await h.locator('[data-act="savePlan"]').first().click();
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
  for (const [k, v] of Object.entries({ id: '555555555', name: 'Pip', tag: 'BBB' })) await d.f.locator(`[data-bind="${k}"]`).fill(v);
  await d.f.locator('[data-bind="rank"]').selectOption('R1');
  await d.f.waitForSelector('[data-act="how"][data-v="password"][aria-pressed="true"]');
  await sound(d.f, 'live, register with a password');
  await picture(d.page, d.f, 'live-register-password');
  await d.f.click('[data-act="how"][data-v="random"]');
  await d.f.locator('main .btn.main', { hasText: 'Register' }).click();
  await d.f.waitForSelector('text=New players need a registration code.');
  await d.f.locator('[data-bind="code"]').fill('nope');
  await d.f.locator('main .btn.main', { hasText: 'Register' }).click();
  await d.f.waitForSelector('text=The registration code is wrong.');
  await d.f.locator('[data-bind="code"]').fill(code.toLowerCase());
  await d.f.locator('main .btn.main', { hasText: 'Register' }).click();
  /* The random PIN is shown once, and works */
  const signIn = async (fields, long) => {
    await d.f.click('#nav [data-v="account"]');
    await d.f.locator('[data-act="leave"]').first().click();
    if (long) await d.f.click('[data-act="long"][data-v="1"]');
    for (const [k, v] of Object.entries(fields)) await d.f.locator(`[data-bind="${k}"]`).fill(v);
    if (long) await picture(d.page, d.f, 'live-signin-long');
    await d.f.locator('main .btn.main').click();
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
  await d.f.click('[data-act="setup"][data-v="pin"]');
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
  await d.f.locator('main .btn.main').click();
  await d.f.waitForSelector('text=The Account ID, password or PIN is wrong.');
  await d.f.click('[data-act="long"][data-v="1"]');
  await d.f.locator('[data-bind="key"]').fill(long);
  await d.f.locator('main .btn.main').click();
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
  await go(h, 'account');
  expect(!await h.locator('input[type="password"]').count(), 'a PIN box is on the Account page before anybody asked for it');
  await go(h, 'roster');
  await rechecks(b, backend);
  await twoAdmins(b, backend);
  await reloads(b);
  await b.context.close();

  /* The representative signs in with the new PIN, has to choose their own, and sees only BBB */
  const c = await open(browser, 'phone', true);
  const r = c.f;
  await r.locator('[data-bind="id"]').fill('987654321');
  await r.locator('[data-bind="pin"]').fill(pin);
  await r.locator('main .btn.main').click();
  await r.waitForSelector('text=Choose how you sign in');
  await r.click('[data-act="how"][data-v="own"]');
  await r.locator('[data-bind="old"]').fill(pin);
  await r.locator('[data-bind="pin"]').fill('550917');
  await r.locator('[data-bind="pin2"]').fill('550917');
  await r.locator('main .btn.main').click();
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

/* Reloading while signed in: no sign-in form and no PIN box for even a moment, the same page again, and patience when the Sheet can't be reached */
async function reloads(o) {
  const { page, context } = o;
  await context.addInitScript(() => {
    window.boxes = 0;
    const look = () => { if (document.querySelector('[data-form="login"], [data-bind="id"], input[type="password"]')) window.boxes += 1; };
    new MutationObserver(look).observe(document, { childList: true, subtree: true });
  });
  let mode = 'slow';
  await context.route(url => url.href.startsWith(backendUrl), async route => {
    if (mode === 'down') return route.abort();
    if (mode === 'slow') await new Promise(r => setTimeout(r, 1500));
    return route.continue();
  });
  const again = async () => { await page.reload(); const f = page.frames()[1]; await f.waitForSelector('#main .card'); return f; };
  let f = await again();
  await f.waitForSelector('.waking');
  expect(await f.locator('#nav [data-v="roster"][aria-current]').count() === 1 && /Snow/.test(await f.locator('#who').innerText()), 'the tabs and the name are not there right after a reload');
  await sound(f, 'live, right after a reload');
  await picture(page, f, 'live-reload');
  await f.waitForSelector('.person');
  expect(await f.evaluate(() => window.boxes) === 0, 'a sign-in box showed during a reload');
  /* The page moves on to a new version in the same way */
  await f.evaluate(() => window.location.replace(`${window.location.pathname}?v=0000beef&at=1`));
  await f.waitForURL(/beef/);
  await f.waitForSelector('.person');
  expect(await f.evaluate(() => window.boxes) === 0, 'a sign-in box showed while moving on to a new version');
  /* Another tab, tapped before the answer is there */
  f = await again();
  await f.click('#nav [data-v="insights"]');
  await f.waitForSelector('[data-tip]');
  /* No connection: it says so, tries again, and stays away from the form */
  mode = 'down';
  f = await again();
  await f.waitForSelector('text=Trying again', { timeout: 25000 });
  await sound(f, 'live, reload without a connection');
  await picture(page, f, 'live-reload-offline');
  expect(await f.evaluate(() => window.boxes) === 0, 'a sign-in box showed without a connection');
  mode = '';
  await f.click('[data-act="wake"]');
  await f.waitForSelector('[data-tip]');
  expect(await f.locator('#nav [data-v="insights"][aria-current]').count() === 1, 'the page before the reload is not open again');
  /* A sign-in that has ended: now the form is right */
  await f.evaluate(() => localStorage.setItem('svs-tracker-session', 'x'.repeat(40)));
  f = await again();
  await f.waitForSelector('[data-form="login"]');
  expect(/Please sign in again/.test(await f.locator('#main').innerText()) && !await f.locator('#nav button').count() && !await f.locator('#who').innerText(), 'an ended sign-in is not explained');
  expect(await f.evaluate(() => !localStorage.getItem('svs-tracker-session') && !localStorage.getItem('svs-tracker-seen')), 'an ended sign-in leaves something behind');
}

/* Who came: the battle starts, two admins mark, the connection fails, the Sheet's script is an old one, and who may see it */
async function came(browser) {
  const DAY = '2027-01-02';
  const T = t => Date.parse(`${DAY}T${t}Z`);
  const backend = fake.create();
  const service = await fake.serve(backend, 0);
  const before = backendUrl;
  backendUrl = `http://localhost:${service.address().port}/`;
  backend.clock.now = T('11:50:00');
  const PIN = '481516';
  const token = {};
  const add = (id, name, tag, slots, answer = 'yes') => {
    token[name] = backend.call({ action: 'register', id, name, tag, rank: 'R3', pin: PIN }).token;
    if (slots !== undefined) backend.call({ action: 'saveBattle', token: token[name], date: DAY, answer, slots });
  };
  add('100001', 'Boss', 'AAA', '1111111111'); add('100002', 'Second', 'AAA'); add('100003', 'Rep', 'BBB', '1111100000'); add('100004', 'Planner', 'BBB', '0000000000', 'no');
  ['Ember', 'Rook', 'Wren'].forEach((n, i) => add(`10001${i}`, n, 'AAA', '1111111111')); add('100020', '<i>Lark</i>', 'BBB', '0000011111'); add('100021', 'Flint', 'BBB', '0000000000', 'unsure'); add('100022', 'Onyx', 'BBB');
  backend.admin('100001');
  [['100002', 'admin'], ['100003', 'rep'], ['100004', 'planner']].forEach(([id, role]) => backend.call({ action: 'setRole', token: token.Boss, id, role, roleTag: 'BBB' }));
  const sheet = () => Object.fromEntries(backend.call({ action: 'list', token: token.Boss }).seen.map(s => [backend.box.find_(s.id).m.name, s.seen]));
  const second = (id, was, to) => backend.call({ action: 'mark', token: token.Second, date: DAY, marks: [{ id, was, to }] });
  const enter = async (size, id) => {
    const o = await open(browser, size, true, 'en', false, T('11:59:50'));
    await o.f.locator('[data-bind="id"]').fill(id);
    await o.f.locator('[data-bind="pin"]').fill(PIN);
    await o.f.locator('main .btn.main').click();
    await o.f.waitForSelector('.slot');
    await go(o.f, 'history');
    return o;
  };
  const flat = v => JSON.stringify(Array.isArray(v) || typeof v !== 'object' ? v : Object.entries(v).sort());
  const same = (got, want, what) => expect(flat(got) === flat(want), `came: ${what}: ${JSON.stringify(got)} instead of ${JSON.stringify(want)}`);
  const o = await enter('phone', '100001');
  const { f, page, context } = o;
  const box = name => f.locator('.cm', { hasText: name });
  const text = sel => f.locator(sel).innerText().then(t => t.replace(/\s+/g, ' ').trim());
  const says = (sel, t) => f.waitForFunction(([s, w]) => [...document.querySelectorAll(s)].some(e => e.innerText.replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').includes(w)), [sel, t]); // without the marks around names
  const saved = async () => { await f.waitForFunction(() => !window.Tracker.unsaved()); await says('#csay', 'Saved ✓'); };
  /* Before the battle */
  await says('.bt', 'The battle has not started.');
  expect(!await f.locator('.bts, [data-act="cGo"]').count(), 'came: numbers or marking before the battle');
  await f.click('[data-act="cTab"][data-v="mark"]');
  await says('.note', 'Marking opens when the battle of Jan 2, 2027 starts:');
  await says('.note', 'Game Time: UTC 12:00');
  await says('.note', 'Your Time: Sat 8:00 PM');
  expect(await f.locator('.cm button:not([disabled])').count() === 0, 'came: a player can be marked before the battle');
  await sound(f, 'came, before the battle'); await clocks(f, 'came, before the battle');
  await picture(page, f, 'came-before');
  /* It opens by itself */
  backend.clock.now = T('12:00:10');
  await page.clock.fastForward(20000);
  await f.waitForSelector('.cm-yes:not([disabled])');
  same(await f.locator('.cm b').allInnerTexts(), ['Boss', 'Ember', 'Rook', 'Wren', 'Second', '<i>Lark</i>', 'Rep', 'Flint', 'Onyx', 'Planner'], 'the order');
  await box('Ember').locator('.cm-yes').click();
  await saved();
  same(sheet(), { Ember: 'yes' }, 'one mark');
  /* The second admin's marks come with the next save, and theirs count when they were faster */
  second('100011', '', 'no'); second('100012', '', 'yes');
  await box('Lark').locator('.cm-yes').click();
  await saved();
  await says('.cm.no', 'not seen, says Second');
  await box('Wren').locator('.cm-yes').click(); // meant to mark, in the moment Second's mark came up: does nothing
  expect(await box('Wren').evaluate(e => e.classList.contains('yes')), 'came: a tap took back what another admin had just marked');
  await page.clock.runFor(1500);
  await box('Wren').locator('.cm-yes').click(); // now on purpose
  await saved();
  same(sheet(), { Ember: 'yes', Rook: 'no', '<i>Lark</i>': 'yes' }, 'marks of two admins');
  second('100021', '', 'no');
  await box('Flint').locator('.cm-yes').click();
  await says('#csay', 'Another admin was faster, so yours was not saved: Flint is not seen, says Second.');
  expect(await box('Flint').evaluate(e => e.classList.contains('no')) && sheet().Flint === 'no', 'came: the faster admin lost their mark');
  await sound(f, 'came, a clash');
  /* No connection */
  let down = true;
  let old = false;
  const where = url => url.href.startsWith(backendUrl);
  await context.route(where, async r => {
    if (down && /"mark"/.test(r.request().postData() || '')) return r.abort();
    if (!old) return r.continue();
    const res = await r.fetch();
    return r.fulfill({ response: res, body: (await res.text()).replace(/"seen":\[[^\]]*\],/, '') });
  });
  await box('Onyx').locator('.cm-yes').click();
  await page.clock.runFor(30000);
  await says('#csay', 'Not saved yet');
  expect(await box('Onyx').evaluate(e => e.classList.contains('late')) && await f.evaluate(() => window.Tracker.unsaved()), 'came: a mark that is not saved got lost');
  await sound(f, 'came, no connection');
  await picture(page, f, 'came-offline');
  down = false;
  await f.click('[data-act="cAgain"]');
  await saved();
  expect(sheet().Onyx === 'yes', 'came: trying again did not save');
  /* All that are left, and back. Rows stay where they are while somebody marks. */
  await f.click('[data-act="cShow"][data-v="todo"]');
  same(await f.locator('.cm b').allInnerTexts(), ['Boss', 'Wren', 'Second', 'Rep', 'Planner'], 'not marked');
  await box('Boss').locator('.cm-yes').click();
  await saved();
  expect(await f.locator('.cm').count() === 5, 'came: a marked row jumped away');
  await f.click('[data-act="cMany"][data-v="no"]');
  await saved();
  same(sheet(), { Ember: 'yes', Rook: 'no', '<i>Lark</i>': 'yes', Flint: 'no', Onyx: 'yes', Boss: 'yes', Wren: 'no', Second: 'no', Rep: 'no', Planner: 'no' }, 'all that were left');
  second('100012', 'no', 'yes');
  await box('Rep').locator('.cm-yes').click(); // brings Second's change along
  await saved();
  await f.click('[data-act="cUndo"]'); await saved();
  await f.click('[data-act="cUndo"]');
  await f.waitForFunction(() => !window.Tracker.unsaved());
  same(sheet(), { Ember: 'yes', Rook: 'no', '<i>Lark</i>': 'yes', Flint: 'no', Onyx: 'yes', Boss: 'yes', Wren: 'yes' }, 'undone, but not what another admin chose since');
  await f.fill('[data-cfind]', 'rook');
  expect(await f.locator('.cm').count() === 0, 'came: search and filter do not work together');
  await f.click('[data-act="cAll"]');
  await f.fill('[data-cfind]', 'rook');
  same(await f.locator('.cm b').allInnerTexts(), ['Rook'], 'search');
  expect(await f.evaluate(() => document.activeElement.matches('[data-cfind]')), 'came: the search box loses the keyboard');
  await f.fill('[data-cfind]', '');
  await picture(page, f, 'came-marking');
  /* History keeps what players said and what admins saw apart */
  await f.click('[data-act="cTab"][data-v="past"]');
  same(await f.locator('.btn-n').allInnerTexts().then(l => l.map(t => +t.match(/\d+/)[0])), [4, 1, 1, 1], 'the four numbers');
  await f.click('.btn-n.gone');
  same(await text('.who'), 'AAA Rook', 'said yes, not seen');
  await f.click('.btn-n.extra');
  same(await text('.who'), 'BBB Onyx', 'came without saying so');
  await says('.card', 'This needs at least two battles with marks. So far there is one.');
  await sound(f, 'came, history'); await clocks(f, 'came, history');
  await picture(page, f, 'came-history');
  /* A removed player */
  backend.call({ action: 'remove', token: token.Second, id: '100011' });
  await f.click('[data-act="reload"]');
  await f.waitForFunction(() => document.querySelector('.btn-n.gone b').textContent === '0');
  /* The script from before the marks: said plainly, and only what players said is shown */
  old = true;
  await f.click('[data-act="reload"]');
  await f.click('[data-act="cTab"][data-v="mark"]');
  await says('.note', 'Marking doesn\'t work yet.'); // only the owner of the script also reads why
  await f.click('[data-act="cTab"][data-v="past"]');
  await says('.bt', 'Nobody has marked who came, so this is only what players said.');
  await f.click('[data-act="cTab"][data-v="mark"]');
  expect(await f.locator('.cm').count() > 0 && await f.locator('.cm button:not([disabled])').count() === 0, 'came: an older script is offered marks it cannot save');
  await sound(f, 'came, an older script');
  await context.close();
  /* Representatives and planners see the numbers, nobody else marks, and members have no History at all */
  for (const [id, want] of [['100003', [1, 0, 1, 1]], ['100004', [4, 0, 1, 1]]]) {
    const p = await enter('small', id);
    await p.f.waitForSelector('.btn-n');
    same(await p.f.locator('.btn-n').allInnerTexts().then(l => l.map(t => +t.match(/\d+/)[0])), want, `the numbers of ${id}`);
    expect(!await p.f.locator('[data-act="cTab"], [data-act="cGo"], .cm').count(), `came: ${id} can mark`);
    await sound(p.f, `came, ${id}`);
    await p.context.close();
  }
  backendUrl = before;
  service.close();
}

/* The Troops page, laid out as Chief Profile: with nothing saved, with one tier of each type and with many. What is changed, what counts, undoing, saving,
   and the same picture in the admins' editor. */
async function troopPage(browser, size) {
  const backend = fake.create();
  const service = await fake.serve(backend, 0);
  const PIN = '481516';
  const mine = id => backend.box.find_(id).m.troops;
  const who = { nothing: '100001', one: '100002', many: '100003' };
  Object.values(who).forEach((id, i) => backend.call({ action: 'register', id, name: ['Newcomer', 'Snowfox', 'Juniper'][i], tag: 'AAA', rank: 'R3', pin: PIN }));
  const keep = (id, troops) => expect(backend.call({ action: 'saveTroops', token: backend.call({ action: 'login', id, pin: PIN }).token, troops: { ...troops, from: 'manual' } }).ok, `troops: ${id} can't be saved`);
  keep(who.one, { inf: { fc: 9, t: 11, n: 1264853 }, lan: { fc: 9, t: 10, n: 431275 }, mrk: { fc: 8, t: 12, n: 12153682 } });
  keep(who.many, { inf: { fc: 10, t: 10, n: 1000000 }, lan: { fc: 9, t: 10, n: 431275 }, mrk: { fc: 10, t: 12, n: 150000 }, more: [{ k: 'inf', fc: 10, t: 11, n: 5000 }, { k: 'inf', fc: 0, t: 6, n: 246912 }, { k: 'lan', fc: 9, t: 8, n: 35255 }, { k: 'mrk', fc: 10, t: 11, n: 640000 }] });
  const { context, page, f } = await open(browser, size, true, 'en', false, 0, `http://localhost:${service.address().port}/`);
  const is = (got, want, what) => expect(JSON.stringify(got) === JSON.stringify(want), `troops, ${size}: ${what}: ${JSON.stringify(got)} instead of ${JSON.stringify(want)}`);
  const cell = (k, x, i = 0) => f.locator(`[data-army="${k}"] .trow`).nth(i).locator(`[data-bind$=".${x}"]`);
  const bar = async () => (await f.locator('#savetext').innerText()).trim();
  const main = () => f.locator('.camp').evaluateAll(l => l.map(c => [...c.querySelectorAll('.trow')].findIndex(r => r.classList.contains('main'))));
  const dots = () => f.locator('.camps .pick.chg').count();
  /* Nothing may be cut off or lie over something else */
  const fits = async what => {
    await sound(f, `troops, ${size}, ${what}`);
    const bad = await f.evaluate(() => [...document.querySelectorAll('.camps input')].filter(i => i.scrollWidth > i.clientWidth + 1).map(i => `"${i.value}" is cut off`)
      .concat([...document.querySelectorAll('.camps .trow')].flatMap(r => { const l = [...r.children].filter(e => e.offsetWidth && !e.matches('.pill')).map(e => e.getBoundingClientRect()); return l.flatMap((a, i) => l.slice(i + 1).filter(b => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1).map(() => 'two parts of a row lie on each other')); })));
    expect(!bad.length, `troops, ${size}, ${what}: ${bad.join(', ')}`);
    await picture(page, f, `troops-${size}-${what}`);
  };
  const as = async id => {
    if (await f.locator('#who button').count()) { await f.click('#who button'); await f.click('[data-act="leave"]'); await f.waitForSelector('[data-bind="pin"]'); }
    await f.fill('[data-bind="id"]', id);
    await f.fill('[data-bind="pin"]', PIN);
    await f.locator('main .btn.main').click();
    await f.waitForSelector('.slot');
    await go(f, 'troops');
  };
  const save = async () => { await f.click('[data-act="saveTroops"]'); await f.waitForFunction(() => /Saved\. Thank you/.test(document.getElementById('main').innerText)); };
  const places = () => f.evaluate(() => { const at = s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }; return [at('.camps'), at('.drop')]; });

  await as(who.nothing);
  is([await bar(), await f.locator('.trow').count(), await f.locator('.camps .unit.none').count(), await f.locator('#main > .card').count()], ['Not saved yet.', 3, 3, 1], 'the page with nothing saved');
  let [[x1, y1], [x2, y2]] = await places();
  expect(size === 'computer' ? x2 > x1 + 300 : y2 < y1, `troops, ${size}: with nothing saved, the screenshots stand at ${x2}, ${y2} and the picture at ${x1}, ${y1}`);
  expect(!await f.locator('.find[open], [data-act="mode"]').count(), `troops, ${size}: the guide pictures are open`);
  await fits('nothing');
  await f.click('[data-act="saveTroops"]');
  await f.waitForFunction(() => /There is nothing to save yet/.test(document.getElementById('main').innerText));
  await cell('inf', 't').selectOption('11');
  await cell('inf', 'fc').selectOption('9');
  await cell('inf', 'n').fill('1.2M');
  is(await f.locator('[data-army="inf"] .tname').innerText(), 'T11 Helios', 'the name of T11');
  is(await cell('inf', 't').evaluate(el => [getComputedStyle(el.options[2]).textTransform, el.options[2].text]), ['none', 'T11 (Helios)'], 'the list of tiers');
  await save();
  is([await bar(), mine(who.nothing).inf, mine(who.nothing).lan], ['Everything is saved.', { fc: 9, t: 11, n: 1200000 }, null], 'the first save');

  await as(who.one);
  is([await bar(), await f.locator('[data-act="saveTroops"]').isDisabled(), await f.locator('[data-act="undoTroops"]').isVisible(), await dots(), await main()], ['Everything is saved.', true, false, 0, [-1, -1, -1]], 'one tier of each type');
  [[x1, y1], [x2, y2]] = await places();
  expect(size === 'computer' ? x2 > x1 + 300 : y2 > y1, `troops, ${size}: the saved picture doesn't come first`);
  await fits('one');
  await f.locator('.find summary').click();
  expect(await f.locator('.find figure').count() === 3, `troops, ${size}: a guide picture is missing`);
  await fits('one-guide');
  await cell('lan', 'n').fill('431275');
  is([await bar(), await dots()], ['Everything is saved.', 0], 'the same number without its comma');
  await cell('lan', 'n').fill('500,000');
  await cell('mrk', 'fc').selectOption('9');
  is([await bar(), await dots(), await f.locator('[data-act="saveTroops"]').isDisabled()], ['Not saved yet: 2 changes', 2, false], 'two changes');
  await f.click('[data-act="dropTroop"][data-v^="inf."]');
  is(await bar(), 'Not saved yet: 3 changes', 'a tier taken out');
  await f.click('[data-act="undoTroops"]');
  is([await bar(), await dots(), await cell('inf', 'n').inputValue(), await cell('lan', 'n').inputValue(), await cell('mrk', 'fc').inputValue()], ['Everything is saved.', 0, '1,264,853', '431,275', '8'], 'after Undo');

  await as(who.many);
  is([await bar(), await main()], ['Everything is saved.', [1, 0, 0]], 'the tiers that count');
  await fits('many');
  await cell('inf', 'n').fill('100,000');
  is([await main(), await bar()], [[0, 0, 0], 'Not saved yet: 1 change'], 'the tier that counts while typing');
  await cell('lan', 't', 1).selectOption('9');
  is([await cell('lan', 'n', 1).inputValue(), await main(), await f.locator('[data-army="lan"] .trow').nth(1).evaluate(r => r.classList.contains('open'))], ['', [0, -1, 0], true], 'another tier, whose number is still missing');
  await fits('many-changed');
  await cell('lan', 'n', 1).fill('35,255');
  await f.click('[data-act="addTroop"][data-v="mrk"]');
  expect(await f.evaluate(() => document.activeElement.matches('[data-army="mrk"] .trow:last-of-type select')), `troops, ${size}: a new tier doesn't get the focus`);
  await cell('mrk', 't', 2).selectOption('10');
  await cell('mrk', 'fc', 2).selectOption('10');
  await cell('mrk', 'n', 2).fill('77');
  await save();
  is([await bar(), mine(who.many).inf.t, mine(who.many).more.filter(v => v.k === 'mrk').length, mine(who.many).more.find(v => v.k === 'lan').t], ['Everything is saved.', 11, 2, 9], 'what is saved');

  /* The admins' editor has the same picture, and the player's Chief Profile above it keeps its own */
  backend.admin(who.nothing);
  await as(who.nothing);
  await go(f, 'roster');
  await f.locator('#grid .person', { hasText: 'Juniper' }).click();
  await f.click('#popup [data-act="staffAct"][data-v="edit"]');
  const edit = (k, x, i) => f.locator(`#popup [data-army="${k}"] .trow`).nth(i).locator(`[data-ebind$=".${x}"]`);
  await edit('inf', 'n', 0).fill('99,999');
  is(await f.locator('#popup [data-army="inf"] .trow').evaluateAll(l => l.map(r => r.classList.contains('main'))), [false, true, false], 'the tier that counts in the editor');
  await f.locator('#popup [data-ebind="furnace"]').selectOption('fc7');
  expect(await f.locator('#popup [data-face="furnace"] .fc').count() === 1, `troops, ${size}: the gear's picture doesn't follow in the editor`);
  await f.click('#popup [data-act="eAddTroop"][data-v="lan"]');
  await edit('lan', 't', 2).selectOption('1');
  await f.click('#popup [data-act="eDropTroop"][data-v^="lan."] >> nth=2');
  await fits('editor');
  expect(await f.locator('#popup .pick > select').evaluateAll(l => l.length > 30 && l.every(el => getComputedStyle(el.options[1]).textTransform === 'none')), `troops, ${size}: the lists in the editor are in capitals`);
  await f.click('#popup [data-act="adminSave"]');
  await f.waitForFunction(() => /The player will be notified of your update/.test(document.body.innerText));
  is([mine(who.many).inf.t, mine(who.many).more.find(v => v.k === 'inf' && v.t === 11).n, mine(who.many).more.filter(v => v.k === 'lan').length], [10, 99999, 1], 'what the admin saved');
  await context.close();
  service.close();
}
/* A member clears their Chief Profile and troops, goes back, and sees their way over three SvS */
async function own(browser, size, lang) {
  const HOUR = 3600000;
  const C = require('../core.js');
  const backend = fake.create();
  const service = await fake.serve(backend, 0);
  const before = backendUrl;
  backendUrl = `http://localhost:${service.address().port}/`;
  const PIN = '481516';
  const kit = (power, fc, gear, charm) => ({ power, fc, gear: Object.fromEntries(C.PIECES.map((p, i) => [p, gear[i % gear.length]])), charms: Object.fromEntries(C.PIECES.map((p, i) => [p, [charm, charm, charm - (i === 4 ? 1 : 0)]])), from: 'auto' });
  const army = (fc, t, n) => ({ inf: { fc, t, n }, lan: { fc, t: 10, n: 800000 }, mrk: { fc, t: 10, n: 650000 }, more: t > 10 ? [{ k: 'inf', fc, t: 10, n: 400000 }] : undefined });
  const say = (id, at, chief, troops) => {
    backend.clock.now = at;
    const { token } = backend.call({ action: 'login', id, pin: PIN });
    if (chief) backend.call({ action: 'saveChief', token, chief });
    if (troops) backend.call({ action: 'saveTroops', token, troops });
  };
  backend.clock.now = Date.UTC(2026, 11, 28, 8);
  ['100001', '100002'].forEach((id, i) => backend.call({ action: 'register', id, name: ['Snowfox', 'Newcomer'][i], tag: 'AAA', rank: 'R3', pin: PIN }));
  const D = 24 * HOUR;
  const T0 = Date.UTC(2026, 11, 28, 8);
  say('100001', T0, kit(480.2, 8, ['mythic-1-0', 'mythic-1-1'], 6), army(8, 10, 1000000));
  say('100001', T0 + 4 * D, kit(512.6, 8, ['mythic-1-2', 'mythic-1-1'], 7));
  say('100001', T0 + 31 * D, kit(560, 9, ['mythic-2-0', 'mythic-1-3'], 8), army(9, 11, 150000));
  say('100001', T0 + 50 * D, kit(601.3, 9, ['mythic-2-2', 'mythic-2-0', 'mythic-2-1'], 9));
  const at = T0 + 51 * D;
  backend.clock.now = at;
  const enter = async id => {
    const o = await open(browser, size, true, lang, false, at);
    await o.f.locator('[data-bind="id"]').fill(id);
    await o.f.locator('[data-bind="pin"]').fill(PIN);
    await o.f.locator('main .btn.main').click();
    await o.f.waitForSelector('.slot');
    return o;
  };
  const where = `own, ${size}, ${lang}`;
  const saved = () => backend.box.find_('100001').m;
  const { context, page, f } = await enter('100001');
  const settle = () => f.waitForFunction(() => !document.querySelector('#main button[disabled]:not([data-act="saveChief"], [data-act="saveTroops"])'));
  const act = async (name, v) => { await f.locator(`#main [data-act="${name}"]${v ? `[data-v="${v}"]` : ''}`).first().click(); await page.waitForTimeout(60); await settle(); };
  const plain = v => JSON.stringify(v, (k, x) => (k === 'at' ? undefined : x));
  for (const part of ['chief', 'troops']) {
    await go(f, part);
    if (part === 'chief') await byHand(f);
    const was = plain(saved()[part]);
    await act('askWipe', part);
    expect(saved()[part] !== null, `${where}: ${part} was cleared without asking`);
    await sound(f, `${where}, ${part}, the question`);
    await picture(page, f, `own-${size}-${lang}-${part}-1-ask`);
    await act('keepGroup');
    expect(!await f.locator('#main [data-act="wipe"]').count(), `${where}: Cancel does not close the question`);
    await act('askWipe', part);
    await act('wipe', part);
    expect(saved()[part] === null, `${where}: ${part} is not cleared`);
    expect(saved()[part === 'chief' ? 'troops' : 'chief'] !== null, `${where}: clearing ${part} took the other part too`);
    if (part === 'chief') expect(await f.locator('[data-bind="power"]').inputValue() === '', `${where}: the boxes still show the cleared values`);
    await sound(f, `${where}, ${part}, cleared`);
    await picture(page, f, `own-${size}-${lang}-${part}-2-cleared`);
    await act('unwipe', part);
    expect(plain(saved()[part]) === was, `${where}: Undo does not bring ${part} back`);
    /* Also long after: from the list */
    await act('askWipe', part); await act('wipe', part);
    await go(f, 'time'); await go(f, part);
    expect(!await f.locator('#main [data-act="unwipe"]').count(), `${where}: Undo is still there after leaving`);
    await act('versions', part);
    await f.waitForSelector('.version');
    await f.locator('.version details').first().evaluate(d => { d.open = true; });
    await sound(f, `${where}, ${part}, the list`);
    if (lang === 'en') await clocks(f, `${where}, ${part}, the list`); // it knows the English words
    await picture(page, f, `own-${size}-${lang}-${part}-3-versions`);
    await f.locator('.version [data-act="bringBack"]').first().click();
    await page.waitForTimeout(60); await settle();
    expect(plain(saved()[part]) === was, `${where}: the newest version of ${part} did not come back`);
  }
  await go(f, 'progress');
  await f.waitForSelector('#standing');
  const rounds = await f.locator('[data-round]').evaluateAll(l => l.map(e => e.dataset.round));
  expect(JSON.stringify(rounds) === JSON.stringify(['2027-02-27', '2027-01-30', '2027-01-02']), `${where}: the rounds are ${rounds}`);
  expect(/121\.1M/.test(await f.locator('.tiles').innerText()), `${where}: the power gained is wrong: ${await f.locator('.tiles').innerText()}`);
  await sound(f, `${where}, progress`);
  await picture(page, f, `own-${size}-${lang}-progress`);
  /* After a reload the tab stays */
  await page.reload();
  const g = page.frames()[1];
  await g.waitForSelector('#standing');
  await context.close();
  if (lang === 'en') {
    const n = await enter('100002');
    await go(n.f, 'progress');
    await n.f.waitForFunction(() => document.querySelectorAll('#main [data-act="view"]').length === 2);
    await sound(n.f, `${where}, progress without anything`);
    await go(n.f, 'troops');
    expect(!await n.f.locator('[data-act="askWipe"]').count(), `${where}: Clear shows with nothing to clear`);
    await n.context.close();
  }
  backendUrl = before;
  service.close();
}

(async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  await new Promise(done => server.listen(0, done));
  const backend = fake.create();
  const service = await fake.serve(backend, 0);
  backendUrl = `http://localhost:${service.address().port}/`;
  const browser = await chromium.launch();
  const part = name => !process.argv[3] || process.argv[3] === name;
  await Promise.all([...(part('demo') ? Object.keys(SIZES).filter(s => !process.argv[4] || process.argv[4] === s) : []).map(s => demo(browser, s).catch(e => problems.push(`${s}: stopped, ${e.message.split('\n').slice(0, 3).join(' ')} ${(e.stack.match(/check_page\.js:\d+/g) || []).join(' ')}`))), part('live') && live(browser, backend).catch(e => problems.push(`live: stopped, ${e.message} ${(e.stack.match(/check_page\.js:\d+/g) || []).join(' ')}`))]);
  if (part('came')) await came(browser).catch(e => problems.push(`came: stopped, ${e.message} ${(e.stack.match(/check_page\.js:\d+/g) || []).join(' ')}`));
  if (part('own')) for (const [size, lang] of [['phone', 'en'], ['computer', 'en'], ['small', 'de'], ['small', 'ar'], ['small', 'ru']]) await own(browser, size, lang).catch(e => problems.push(`own, ${size}, ${lang}: stopped, ${e.message} ${(e.stack.match(/check_page\.js:\d+/g) || []).join(' ')}`));
  if (part('troops')) await Promise.all(Object.keys(SIZES).map(size => troopPage(browser, size).catch(e => problems.push(`troops, ${size}: stopped, ${e.message.split('\n').slice(0, 3).join(' ')} ${(e.stack.match(/check_page\.js:\d+/g) || []).join(' ')}`))));
  if (part('guests')) await guests(browser).catch(e => problems.push(`guests: stopped, ${e.message}`));
  if (part('languages')) for (const size of ['phone', 'small', 'computer']) for (let i = 0; i < LANGS.length; i += 4) await Promise.all(LANGS.slice(i, i + 4).map(l => language(browser, size, l).catch(e => problems.push(`${size}, ${l}: stopped, ${e.message}`))));
  if (part('admin')) for (const size of ['phone', 'small', 'computer'].filter(z => !process.argv[4] || process.argv[4] === z)) {
    await admin(browser, size, 'en').catch(e => problems.push(`${size}, en: stopped, ${e.message}`));
    const rest = LANGS.filter(l => l !== 'en' && (!process.argv[5] || process.argv[5].split(',').includes(l)));
    for (let i = 0; i < rest.length; i += 4) await Promise.all(rest.slice(i, i + 4).map(l => admin(browser, size, l).catch(e => problems.push(`${size}, ${l}: stopped, ${e.message}`))));
  }
  await browser.close();
  server.close();
  service.close();
  console.log(problems.length ? `${problems.length} problems:\n- ${[...new Set(problems)].join('\n- ')}` : `Passed: ${checks} checks.`);
  process.exit(problems.length ? 1 : 0);
})();
