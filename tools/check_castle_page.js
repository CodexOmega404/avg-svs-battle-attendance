#!/usr/bin/env node
/* The Castle Map page: placing and saving, two admins at once, a lost connection, and what players see.
   Runs the page against backend/Code.gs with stand-ins for Google's services. The real Sheet and real Firebase are not part of this; the Rally Plan comes from a small stand-in.
   Usage: node tools/check_castle_page.js [an older Code.gs] [folder for screenshots]   (with an older one, the map has to stay away and the rest has to work) */
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const fake = require('./fake_backend.js');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const script = args.find(a => a.endsWith('.gs'));
const shots = args.find(a => !a.endsWith('.gs'));
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp' };
const [BOSS, PLANNER, LEAD, JOINER, FREE] = ['100000001', '100000002', '100000003', '100000004', '100000005'];
const blank = { leadNote: '', leadRatio: '', joinerRatio: '', leadHeroes: ['', '', ''], joinerHeroes: ['', '', '', ''], joinerPriority: ['', '', '', ''], altLabel: '', altRatio: '', altHeroes: ['', '', '', ''], altPriority: ['', '', '', ''], inspector: '', note: '', leads: [], joiners: [] };
const plan = { rev: 3, groups: [{ ...blank, name: 'DAZ primary', leads: [{ id: LEAD }], joiners: [{ id: JOINER, hero: '' }] }, { ...blank, name: 'ASH GROUP 1', leads: [{ id: PLANNER }] }], texts: {}, brief: {}, by: 'XPRO', byId: BOSS, at: new Date().toISOString() };
const standIn = `
  const state = { ready: true, available: true, connected: true, needsAnon: false, failed: false, uid: 'u' + Math.random() };
  window.FirebasePlan = {
    onState: fn => fn(state), connect: async () => state,
    subscribe: (battle, on) => { new Promise(r => setTimeout(r, +localStorage.lag || 0)).then(() => fetch('/plan')).then(r => r.json()).then(p => { if (localStorage.empty) p = null; on.onPlan(p); on.onPresence([]); on.onLogs([]); window.newPlan = on.onPlan; }); return () => {}; },
    setPresence() {}, clearPresence() {}, savePlan: async () => null,
    saveStaffAccess: async () => null, getStaffAccess: async () => null, loadAllStaffAccess: async () => ({}),
    getBattleExtra: async () => null, loadBattleExtras: async () => ({}), saveBattleExtra: async () => null
  };`;
let backendUrl = '';
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/plan') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(plan)); return; }
  const file = path.join(ROOT, path.normalize(decodeURIComponent(url)).replace(/\/$/, '/index.html'));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  const name = path.basename(file);
  res.end(name === 'config.js' ? `window.SVS_BACKEND = '${backendUrl}';` : name === 'firebase-plan.js' ? standIn : fs.readFileSync(file));
});

(async () => {
  const backend = fake.create(script && path.resolve(script));
  const api = await fake.serve(backend, 0);
  backendUrl = `http://127.0.0.1:${api.address().port}/`;
  await new Promise(done => server.listen(0, done));
  const token = {};
  let battle = '';
  for (const [id, name, tag] of [[BOSS, 'XPRO', 'AAA'], [PLANNER, 'Snow <b>fox', 'BBB'], [LEAD, 'Ember', 'CCC'], [JOINER, 'Birch', 'CCC'], [FREE, 'Tundra', 'AAA']]) {
    const out = backend.call({ action: 'register', id, pin: '482913', tag, rank: 'R4', name });
    assert(out.ok, out.error);
    token[id] = out.token;
    battle = out.battle;
  }
  backend.admin(BOSS);
  assert(backend.call({ action: 'setRole', token: token[BOSS], id: PLANNER, role: 'planner', preset: 'planner' }).ok);
  const sheet = (who = BOSS) => backend.call({ action: 'castle', token: token[who], date: battle });

  const browser = await chromium.launch();
  const problems = [];
  let cut = false;
  const enter = async (id, width = 1180, height = 900) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: shots ? 2 : 1 });
    await context.route(u => !['localhost', '127.0.0.1'].includes(u.hostname), r => r.abort());
    await context.route(u => String(u) === backendUrl, r => (cut ? r.abort() : r.continue()));
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => problems.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForSelector('#main .card');
    if (await page.locator('#lang-modal:not(.hidden)').count()) await page.click('#lang-footer-close-btn');
    await page.locator('[data-bind="id"]').fill(id);
    await page.locator('[data-bind="pin"]').fill('482913');
    await page.locator('main .btn.main').click();
    await page.waitForSelector('.slot');
    return page;
  };
  const tab = '#nav [data-v="castle"]';
  const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true }); };
  const step = async (name, run) => { await run(); console.log(`ok  ${name}`); };
  /* A tap on the map at a spot, by its game coordinates */
  const tap = async (page, x, y) => {
    const out = await page.evaluate(([gx, gy]) => {
      const s = document.querySelector('.cp-svg');
      const ys = document.querySelector('.cp-stage.cp-tactical') ? 0.62 : 1;
      const p = new DOMPoint((gx - gy) * 10, (1200 - gx - gy - 2) * 10 * ys).matrixTransform(s.getScreenCTM());
      const r = s.getBoundingClientRect();
      return p.x < r.left + 8 || p.x > r.right - 8 || p.y < r.top + 8 || p.y > r.bottom - 8;
    }, [x, y]);
    if (out) await page.locator('[data-cp="frame"][data-v="whole"]').click();
    const at = await page.evaluate(([gx, gy]) => {
      const s = document.querySelector('.cp-svg');
      const ys = document.querySelector('.cp-stage.cp-tactical') ? 0.62 : 1;
      s.scrollIntoView({ block: 'center', behavior: 'instant' });
      const p = new DOMPoint((gx - gy) * 10, (1200 - gx - gy - 2) * 10 * ys).matrixTransform(s.getScreenCTM());
      return [p.x, p.y];
    }, [x, y]);
    await page.mouse.click(...at);
  };
  const give = async (page, x, y, name) => { await tap(page, x, y); await page.locator('.cp-choice [data-cp="give"]', { hasText: name }).click(); };
  const saved = page => page.waitForSelector('text=All changes are saved.');
  const open = async page => { await page.click(tab); await page.waitForSelector('.cp-svg image'); await page.waitForTimeout(300); };
  const other = async (page, run) => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await run(); };

  if (script) {
    await step('an older Code.gs: no castle map anywhere, and the other pages work', async () => {
      const page = await enter(BOSS);
      await page.click('#nav [data-v="plan"]');
      await page.waitForSelector('.rp-card');
      assert.strictEqual(await page.locator(tab).count(), 0);
      await page.click('#nav [data-v="settings"]');
      await page.click(`[data-act="openAccessEdit"][data-id="${PLANNER}"]`);
      assert.strictEqual(await page.locator('[data-accpage="castle"], [data-accfunc="editCastle"]').count(), 0);
      assert.strictEqual(await page.locator('.acc-preset.on[data-v="planner"]').count(), 1, 'a planner of an older Sheet is still a planner');
      await page.click('[data-accsure]');
      await page.click('[data-act="saveAccess"]');
      await page.waitForSelector('text=Access permissions saved.');
      const player = await enter(FREE);
      assert.strictEqual(await player.locator(tab).count(), 0);
    });
  } else {
    await step('while the Rally Plan loads the map says so, and an empty plan is told apart from it', async () => {
      const page = await enter(BOSS);
      await page.evaluate(() => { localStorage.lag = '2500'; });
      await page.reload();
      await page.waitForSelector(tab);
      await open(page);
      assert.strictEqual(await page.textContent('.cp-count'), 'Loading the Rally Plan…');
      await page.waitForSelector('text=0 of 3 leads and joiners on the map');
      await page.evaluate(() => { localStorage.lag = '1500'; localStorage.empty = '1'; });
      await page.reload();
      await page.waitForSelector(tab);
      await open(page);
      assert.strictEqual(await page.textContent('.cp-count'), 'Loading the Rally Plan…');
      await page.waitForSelector('.cp-count:has-text("No leads or joiners in the Rally Plan yet")');
      await page.context().close();
    });
    await step('the list tells a city below FC5 from a level that nobody has entered', async () => {
      const save = (id, v) => { const out = backend.call({ action: 'saveChief', token: token[id], chief: v }); assert(out.ok, out.error); };
      save(FREE, { fc: 3 });
      save(JOINER, { level: 28 });
      save(LEAD, { fc: 8 });
      const page = await enter(BOSS);
      await open(page);
      await tap(page, 606, 594);
      const row = name => page.locator('.cp-choice .cp-row', { hasText: name });
      assert.match(await row('Tundra').textContent(), /FC3/);
      assert.match(await row('Birch').textContent(), /Level 28/);
      assert.match(await row('Ember').textContent(), /FC8/);
      assert.match(await row('fox').textContent(), /No Fire Crystal level yet/);
      assert.deepStrictEqual(await Promise.all(['Tundra', 'Birch', 'fox'].map(n => row(n).locator('use').getAttribute('href'))), ['#cp-town', '#cp-town', '#cp-blank']);
      assert.strictEqual(await row('Ember').locator('img').count(), 1);
      await shot(page, 'levels');
      await page.context().close();
    });
    const boss = await enter(BOSS);
    const fox = await enter(PLANNER);
    await open(boss);
    await open(fox);
    await step('a placement saves by itself, with the group from the Rally Plan', async () => {
      assert.strictEqual(await boss.textContent('.cp-count'), '0 of 3 leads and joiners on the map');
      await give(boss, 606, 594, 'Ember');
      await saved(boss);
      assert.deepStrictEqual(sheet().map.spots, { [LEAD]: [606, 594] });
      assert.deepStrictEqual([sheet().people[LEAD].group, sheet().people[LEAD].lead], ['DAZ primary', true]);
      await shot(boss, 'admin');
    });
    await step('the other admin is told who was faster, and sees the map as it is now', async () => {
      await give(fox, 606, 594, 'Birch');
      await fox.waitForSelector('.cp-say .bad');
      assert.match(await fox.textContent('.cp-say'), /Not saved: XPRO was faster/);
      assert.deepStrictEqual(await fox.evaluate(() => [...document.querySelectorAll('[data-city]')].map(c => c.dataset.city)), [LEAD]);
      assert.deepStrictEqual(sheet().map.spots, { [LEAD]: [606, 594] });
      await shot(fox, 'too-late');
      await give(fox, 608, 594, 'Birch');
      await saved(fox);
      assert.deepStrictEqual(sheet().map.spots[JOINER], [608, 594]);
    });
    const side = (page, kind, where, who) => page.locator(`[data-cp="${kind}"][data-id="${where}"][data-v="${who}"]`);
    await step('a quadrant takes up to three alliances, and the castle and the turrets one each', async () => {
      for (const a of ['DAZ', 'AVG', 'BLS']) await side(boss, 'side', 'NE', a).click();
      await saved(boss);
      assert.strictEqual(sheet().map.quads.NE, 'DAZ•AVG•BLS');
      await side(boss, 'side', 'NE', 'HOT').click();
      await boss.waitForSelector('.cp-q [role="alert"]');
      assert.strictEqual(sheet().map.quads.NE, 'DAZ•AVG•BLS');
      await side(boss, 'side', 'NW', '*').click();
      await side(boss, 'hold', 'C', 'DAZ').click();
      await side(boss, 'hold', 'S', 'RTS').click();
      await side(boss, 'hold', 'W', '*').click();
      await side(boss, 'hold', 'N', 'HOT').click();
      await side(boss, 'hold', 'N', 'HOT').click();
      await saved(boss);
      assert.deepStrictEqual([sheet().map.quads.NW, sheet().map.holds], ['*', { C: 'DAZ', N: '', E: '', S: 'RTS', W: '*' }]);
      assert.deepStrictEqual(await boss.evaluate(() => [...document.querySelectorAll('.cp-flag')].map(f => [f.dataset.flag, f.textContent])), [['C', 'DAZ'], ['S', 'RTS'], ['W', 'Enemy']]);
      assert.match(await boss.textContent('.cp-compass'), /DAZ • AVG.*BLS/);
      await other(fox, () => fox.waitForSelector('.cp-flag[data-flag="C"]'));
      await shot(boss, 'sides');
      await side(boss, 'side', 'NE', 'DAZ').click();
      await side(boss, 'side', 'NW', '*').click();
      await saved(boss);
      assert.deepStrictEqual(sheet().map.quads, { NW: '', NE: 'AVG•BLS', SW: '', SE: '' });
      await side(boss, 'side', 'NE', 'AVG').click();
      await side(boss, 'side', 'NE', 'BLS').click();
      await saved(boss);
      await other(fox, () => fox.waitForTimeout(500));
    });
    await step('changes of the other admin appear, but not while something is being typed', async () => {
      await other(boss, () => boss.waitForSelector(`[data-city="${JOINER}"]`));
      const field = boss.locator('[data-base="bonus"]');
      await field.focus();
      await boss.keyboard.type('1');
      await give(fox, 610, 592, 'Snow <b>fox');
      await saved(fox);
      await other(boss, () => boss.waitForTimeout(700));
      assert.strictEqual(await boss.locator(`[data-city="${PLANNER}"]`).count(), 0);
      await boss.keyboard.press('Control+A');
      await boss.keyboard.type('12,5');
      await boss.keyboard.press('Tab');
      await saved(boss);
      await boss.waitForSelector(`[data-city="${PLANNER}"]`);
      assert.deepStrictEqual(sheet().map.base, { bonus: 12.5, pet: 8 });
      assert.strictEqual(Object.keys(sheet().map.spots).length, 3);
    });
    await step('Undo takes back only the own change, and not once somebody else has changed it', async () => {
      await boss.click('[data-cp="undo"]');
      await saved(boss);
      assert.deepStrictEqual([sheet().map.base.bonus, Object.keys(sheet().map.spots).length], [0, 3]);
      await tap(boss, 606, 594);
      await boss.click('.cp-now [data-cp="level"][data-v="4"]');
      await saved(boss);
      await other(fox, () => fox.waitForTimeout(700));
      await tap(fox, 606, 594);
      await fox.click('.cp-now [data-cp="level"][data-v="2"]');
      await saved(fox);
      await other(boss, () => boss.waitForTimeout(700));
      await boss.click('[data-cp="undo"]');
      await boss.waitForSelector('text=Somebody has changed this since');
      assert.strictEqual(sheet().map.spheres[LEAD], 2);
      await boss.click('.cp-now [data-cp="close"]').catch(() => {});
    });
    await step('without a connection nothing is lost: it is saved later, in order', async () => {
      cut = true;
      await give(boss, 612, 590, 'Tundra');
      await tap(boss, 612, 590);
      await boss.click('.cp-now [data-cp="step"][data-v="1,0"]');
      await boss.click('.cp-now [data-cp="step"][data-v="1,0"]');
      assert.match(await boss.textContent('.cm-state'), /Saving/);
      assert.strictEqual(await boss.evaluate(() => window.Tracker.unsaved()), true);
      await boss.waitForSelector('text=Not saved yet.', { timeout: 30000 });
      await shot(boss, 'offline');
      cut = false;
      await boss.click('[data-cm="again"]');
      await saved(boss);
      assert.deepStrictEqual(sheet().map.spots[FREE], [614, 590]);
      assert.strictEqual(await boss.evaluate(() => window.Tracker.unsaved()), false);
    });
    await step('one march speed for an alliance counts for everyone in its groups, and a number of their own still comes first', async () => {
      const own = id => boss.locator(`.cp-march [data-speed="${id}"]`);
      const off = async id => parseInt(await boss.locator(`[data-rally="${id}"] .cp-two b`).first().textContent(), 10);
      const was = [await off(LEAD), await off(PLANNER)];
      const type = async (field, v) => { await field.fill(v); await field.press('Tab'); await saved(boss); };
      assert.deepStrictEqual(await boss.evaluate(() => [...document.querySelectorAll('[data-ally]')].map(x => x.dataset.ally)), ['ASH', 'AVG', 'BLS', 'DAZ', 'HOT', 'RTS']);
      await type(boss.locator('[data-ally="DAZ"]'), '25');
      assert.deepStrictEqual(sheet().map.allySpeeds, { DAZ: { bonus: 25 } });
      const R = require('../castle.js').rules;
      assert.deepStrictEqual([await off(LEAD), await off(PLANNER)], [R.march(...sheet().map.spots[LEAD], 25), was[1]]);
      assert(await off(LEAD) < was[0]);
      assert.strictEqual(await own(LEAD).getAttribute('placeholder'), '25');
      await type(own(LEAD), '40');
      assert.strictEqual(await off(LEAD), R.march(...sheet().map.spots[LEAD], 40));
      assert.match(await boss.textContent('.cp-ally'), /With another number of their own: Ember\./);
      await type(boss.locator('[data-ally="DAZ"]'), '0');
      assert.deepStrictEqual([sheet().map.allySpeeds, sheet().map.speeds[LEAD]], [{ DAZ: { bonus: 0 } }, { bonus: 40 }]);
      await type(own(LEAD), '');
      assert.strictEqual(await off(LEAD), was[0]);
      await type(boss.locator('[data-ally="DAZ"]'), '25');
      await other(fox, () => fox.waitForFunction(() => document.querySelector('[data-ally="DAZ"]').value === '25'));
      await shot(boss, 'alliance-speed');
      await boss.click('[data-cp="undo"]');
      await saved(boss);
      assert.deepStrictEqual(sheet().map.allySpeeds, { DAZ: { bonus: 0 } });
      await type(boss.locator('[data-ally="DAZ"]'), '');
      assert.deepStrictEqual(sheet().map.allySpeeds, {});
    });
    await step('a script from before the alliances\' march speed: the page says so, and everything else still saves', async () => {
      const page = await enter(BOSS);
      let older = true;
      await page.route(u => String(u) === backendUrl, async r => { const res = await r.fetch(); const out = await res.json(); if (older && out.map) delete out.map.allySpeeds; await r.fulfill({ response: res, json: out }); });
      await open(page);
      assert.match(await page.textContent('.cp-ally'), /Paste the new Code\.gs/);
      assert.strictEqual(await page.locator('[data-ally]').count(), 0);
      await page.fill('[data-base="bonus"]', '7');
      await page.press('[data-base="bonus"]', 'Tab');
      await saved(page);
      assert.strictEqual(sheet().map.base.bonus, 7);
      await page.fill('[data-base="bonus"]', '0');
      await page.press('[data-base="bonus"]', 'Tab');
      await saved(page);
      older = false; // the new script is deployed while the page is open
      await other(page, () => page.waitForSelector('[data-ally="DAZ"]'));
      assert.strictEqual(await page.locator('.cp-ally .note').count(), 0);
      await page.context().close();
    });
    await step('the name of a quadrant stays clear of every city, also with three alliances, and the map can be saved as a picture', async () => {
      const page = await enter(BOSS);
      await open(page);
      for (const a of ['DAZ', 'RTS', 'HOT']) await side(page, 'side', 'SE', a).click();
      await saved(page);
      const touch = () => page.evaluate(() => {
        const box = (x, top = 0) => { const b = x.getBBox(); return [b.x, b.y + b.height * top, b.x + b.width, b.y + b.height * (1 - top)]; };
        const names = [...document.querySelectorAll('.cp-tac-banner')].flatMap(g => [...g.querySelectorAll('path')].map(x => box(x)).concat([...g.querySelectorAll('text[stroke]')].map(x => box(x, .1))));
        const cities = [...document.querySelectorAll('.cp-tac-city polygon')].map(x => box(x));
        return [names.length, names.filter(a => cities.some(c => { const gap = (at, from, to) => Math.max(0, from - at, at - to); return gap((c[0] + c[2]) / 2, a[0], a[2]) / (c[2] - c[0]) * 2 + gap((c[1] + c[3]) / 2, a[1], a[3]) / (c[3] - c[1]) * 2 < 1; })).length];
      });
      assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('.cp-tac-banner path + text')].map(t => t.textContent)), ['DAZ', 'RTS', 'HOT']);
      for (const at of [[606, 594], [608, 592], [610, 590], [612, 588]]) {
        const now = sheet().map.spots[FREE];
        const out = backend.call({ action: 'saveCastle', token: token[BOSS], date: battle, sets: [[{ k: 'spot', i: FREE, was: now, to: at }]] });
        if (out.missed.length) continue;
        await other(page, () => page.waitForTimeout(600));
        const [n, bad] = await touch();
        assert(n >= 4, String(n));
        assert.strictEqual(bad, 0, `a city at ${at} touches the name`);
      }
      const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-cp="pngSave"]')]);
      assert.match(file.suggestedFilename(), /^svs-castle-map.*\.png$/);
      const png = fs.readFileSync(await file.path());
      assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1920, 1200]);
      assert(png.length > 100000, `the picture has only ${png.length} bytes`);
      if (shots) fs.writeFileSync(path.join(shots, 'picture.png'), png);
      for (const a of ['DAZ', 'RTS', 'HOT']) await side(page, 'side', 'SE', a).click();
      await saved(page);
      await page.context().close();
      await other(boss, () => boss.waitForTimeout(600));
    });
    await step('a change in the Rally Plan reaches the map, and the groups that players will see', async () => {
      for (const page of [fox, boss]) await page.evaluate(p => window.newPlan(p), { ...plan, rev: 4, groups: [plan.groups[0], { ...plan.groups[1], name: 'ASH GROUP 2' }] });
      for (let i = 0; i < 20 && sheet().people[PLANNER].group !== 'ASH GROUP 2'; i += 1) await boss.waitForTimeout(100);
      assert.strictEqual(sheet().people[PLANNER].group, 'ASH GROUP 2');
    });
    const player = await enter(LEAD, 390, 844);
    await step('players see nothing until a Super Admin shows the map, and then can only look', async () => {
      assert.strictEqual(await player.locator(tab).count(), 0);
      assert.strictEqual(await fox.locator('[data-cm="open"]').count(), 0, 'a planner can show the map to players');
      await boss.click('[data-cm="open"]');
      await boss.waitForSelector('text=Every signed-in player can see the whole map now');
      await player.reload();
      await player.waitForSelector(tab);
      await open(player);
      assert.match(await player.textContent('#castle .card'), /Your spot: X:606 Y:594/);
      assert.strictEqual(await player.locator('[data-city]').count(), 4);
      assert.deepStrictEqual([await player.locator('.cp-flag').count(), await player.locator('.cp-side').count()], [3, 0]);
      assert.match(await player.textContent('.cp-holds'), /Sunfire Castle.*DAZ/);
      assert.strictEqual(await player.textContent('.cp-count'), 'Players on the map: 4');
      await player.locator(`[data-city="${PLANNER}"]`).click({ force: true });
      assert.match(await player.textContent('.cp-now'), /Snow <b>fox/);
      assert.match(await player.textContent('.cp-now'), /ASH GROUP 2/);
      assert.strictEqual(await player.locator('[data-cp="move"], [data-cp="off"], [data-cp="undo"], [data-cp="clear"], [data-cm="open"]').count(), 0);
      assert.strictEqual(await player.locator('.cp input:not([disabled]):not([type="search"]), .cp [data-level]').count(), 0);
      await shot(player, 'player');
      assert.strictEqual(await player.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'the page is too wide');
      const free = await enter(FREE, 390, 844);
      await open(free);
      await free.context().close();
    });
    await step('hidden again: an open page loses the map too', async () => {
      await boss.click('[data-cm="open"]');
      await boss.waitForSelector('text=Players can\'t see it.');
      await other(player, () => player.waitForSelector('text=The castle map is not shown to players right now.'));
      assert.strictEqual(await player.locator('[data-city]').count(), 0);
      await player.reload();
      await player.waitForSelector('.slot, .card');
      await player.waitForTimeout(500);
      assert.strictEqual(await player.locator(tab).count(), 0);
    });
    await step('the switches in the access editor: View without Edit', async () => {
      await boss.click('#nav [data-v="settings"]');
      await boss.click(`[data-act="openAccessEdit"][data-id="${PLANNER}"]`);
      assert.strictEqual(await boss.locator('[data-accpage="castle"]').isDisabled(), true);
      await boss.click('[data-accfunc="editCastle"]');
      assert.strictEqual(await boss.locator('[data-accpage="castle"]').isChecked(), true);
      if (shots) await boss.locator('.acc-editor').screenshot({ path: path.join(shots, 'access.png') });
      await boss.click('[data-accsure]');
      await boss.click('[data-act="saveAccess"]');
      await boss.waitForSelector('text=Access permissions saved.');
      /* The planner's page is still open with the old rights: the Sheet refuses, and says so */
      await tap(fox, 608, 590);
      await fox.locator('.cp-choice [data-cp="give"]').first().click();
      await fox.waitForSelector('text=Your role does not allow editing the castle map.');
      await fox.reload();
      await fox.waitForSelector(tab);
      await open(fox);
      assert.match(await fox.textContent('#castle .card'), /You can look at the map/);
      assert.strictEqual(await fox.locator('[data-cp="undo"]').count(), 0);
      assert.match(await fox.textContent('.cp-count'), /of 3 leads and joiners/);
    });
    await step('the role preview shows the map without changing anything', async () => {
      const before = JSON.stringify(sheet().map);
      await boss.selectOption('[data-assumepreset]', 'planner');
      await boss.click('[data-act="startAssume"]');
      await open(boss);
      assert.strictEqual(await boss.locator('[data-cp="undo"], [data-cm="open"]').count(), 0);
      await boss.click('[data-act="exitAssume"]');
      await boss.click(tab);
      await boss.waitForSelector('[data-cp="undo"]');
      assert.strictEqual(JSON.stringify(sheet().map), before);
    });
  }
  assert.deepStrictEqual(problems, []);
  await browser.close();
  server.close();
  api.close();
  console.log('Passed.');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
