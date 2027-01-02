#!/usr/bin/env node
/* The Logs page and the friendly battle date. Runs the page against backend/Code.gs with stand-ins for Google's services and for Firebase.
   Usage: node tools/check_logs.js [an older Code.gs] [folder for screenshots]   (an older one has no log to give, so only the Rally Plan's entries show) */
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
const BOSS = '100000001';
const PLANNER = '100000002';
const PLAYER = '100000003';
const standIn = `
  const state = { ready: true, available: true, connected: true, needsAnon: false, failed: false, uid: 'u1' };
  window.FirebasePlan = {
    onState: fn => fn(state), connect: async () => state, subscribe: (battle, on) => { on.onPlan(null); on.onPresence([]); on.onLogs([]); return () => {}; }, setPresence() {}, clearPresence() {},
    saveStaffAccess: async () => ({}), getStaffAccess: async () => null, loadAllStaffAccess: async () => ({}), getBattleExtra: async () => null, loadBattleExtras: async () => ({}), saveBattleExtra: async () => null,
    planLogs: async () => { if (window.noPlanLogs) throw new Error('down'); return [{ by: 'XPRO', tag: 'AAA', at: '2027-01-01T15:51:07.000Z', changes: ['DAZ primary: +Lead [CCC] Ember', 'Saved rally plan for 2027-01-02', '<img src=x onerror=window.hacked=1>', 'a', 'b', 'c', 'd', 'e'] }, { by: 'XPRO', tag: 'AAA', at: '2027-01-01T15:40:00.000Z', changes: ['Assigned Ember = DAZ primary'] }]; }
  };`;
let backendUrl = '';
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, path.normalize(decodeURIComponent(req.url.split('?')[0])).replace(/\/$/, '/index.html'));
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
  for (const [id, name, tag] of [[BOSS, 'XPRO', 'AAA'], [PLANNER, 'Snow fox', 'BBB'], [PLAYER, 'Ember', 'CCC'], ['100000004', 'Cinder', 'CCC']]) assert(backend.call({ action: 'register', id, pin: '482913', tag, rank: 'R4', name }).ok);
  backend.admin(BOSS);
  const { token } = backend.call({ action: 'login', id: BOSS, pin: '482913' });
  const ask = (action, q) => { const out = backend.call({ action, token, ...q }); assert(out.ok, out.error); return out; };
  ask('fixName', { id: PLAYER, own: 'Ember', was: 'Ember', name: 'Embers' });
  ask('adminSave', { id: PLAYER, rank: 'R3', chief: { fc: 9, power: 512.5, gear: { coat: 'mythic-1-2' }, charms: { coat: [4, 4, 3] } } });
  ask('setRole', { id: PLANNER, preset: 'planner' });
  ask('setSettings', { date: '2027-02-03' });
  ask('setSettings', { date: '' });
  ask('resetPin', { id: '100000004' });
  /* How the log looked before 34.12.0, and a long one */
  const old = (at, did, id = '', tag = '', name = '') => backend.sheets.Log.rows.splice(1, 0, [at, 'XPRO', did, id, tag, name]);
  old('2026-12-27T08:00:00.000Z', 'set access (Master Admin) for', PLANNER, 'BBB', 'Snow fox');
  old('2026-12-27T07:00:00.000Z', 'changed the settings: {"closed":false,"seeAll":false,"date":"2027-01-02"}');
  old('2026-12-27T06:00:00.000Z', 'castle map: NW = *; base = {"bonus":5,"pet":8}; Ember = X:606 Y:590');
  for (let i = 0; i < 1100; i += 1) old(new Date(Date.parse('2026-12-27T05:00:00Z') - i * 60000).toISOString(), 'verified', PLAYER, 'CCC', 'Ember');

  backend.sheets.Log.max = 3000;

  const browser = await chromium.launch();
  const problems = [];
  const enter = async (id, width, touch = false) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: touch, isMobile: touch, deviceScaleFactor: shots ? 2 : 1, timezoneId: 'Asia/Manila' });
    await context.route(u => !['localhost', '127.0.0.1'].includes(u.hostname), r => r.abort());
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
  const shot = (page, name) => (shots ? page.screenshot({ fullPage: !name.startsWith('logs-castle'), path: path.join(shots, `${name}.png`) }) : null);
  const wide = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const logs = async page => { await page.click('#nav [data-v="logs"]'); await page.waitForSelector('.lg'); await page.waitForTimeout(400); };
  const text = page => page.locator('#loglist').innerText();

  const phone = await enter(BOSS, 390, true);
  await logs(phone);
  let all = await text(phone);
  assert(all.includes('Jan 1, 2027 - 3:51 PM [UTC]'), `the time reads otherwise: ${all.slice(0, 300)}`);
  assert((await phone.locator('.lg time').first().getAttribute('title')).match(/:\d\d:\d\d [AP]M \[UTC\]$/), 'no seconds');
  assert(all.includes('Saved the Rally Plan for Jan 2, 2027') && all.includes('2 more'), 'the plan entry is not as it should be');
  assert(!await phone.evaluate(() => window.hacked) && !await phone.locator('.lg img').count(), 'an entry became part of the page');
  assert(await wide(phone) <= 0, 'the phone page scrolls sideways');
  await shot(phone, 'logs-phone');
  if (script) {
    assert(await phone.locator('text=Most entries need the updated script.').count(), 'an older script is not named');
    assert.strictEqual(await phone.locator('.lg').count(), 2);
    console.log(`Passed with the older script.${problems.length ? ` But: ${problems}` : ''}`);
    await browser.close(); server.close(); api.close(); process.exit(problems.length ? 1 : 0);
  }
  for (const line of ['New\nCoat: Mythic T1', 'Edited\nRank: R4 → R3', 'New\nFurnace: FC9', 'New\nGave the role Rally Planner', 'Edited\nMoved the next battle from Jan 2, 2027 to Feb 3, 2027', 'Edited\nReset the PIN', 'New\nAdded CCC Ember as lead of DAZ primary']) assert(all.replace(/[\u2068\u2069]/g, '').includes(line), `missing: ${line} in ${all.slice(0, 1500)}`);
  assert(all.includes('Corrected the name for the Roster from \u2068Ember\u2069 to \u2068Embers\u2069'), 'the name correction is missing');
  assert(!/482913|mythic-\d|\{"/.test(all), 'a PIN or code words show');
  /* One category, the search, and what is older */
  await phone.click('[data-act="logCat"][data-v="names"]');
  assert.strictEqual(await phone.locator('.lg').count(), 1);
  await phone.click('[data-act="logCat"][data-v="plan"]');
  assert.strictEqual(await phone.locator('.lg').count(), 1);
  await phone.click('[data-act="logCat"][data-v=""]');
  await phone.fill('[data-logfind]', 'snow fox');
  all = await text(phone);
  assert(all.includes('Set the role to Super Admin') && !/Master/.test(all) && !all.includes('Embers'), 'the search finds other entries');
  await phone.fill('[data-logfind]', 'castle nothing');
  assert(await phone.locator('text=No entries match this.').count());
  await phone.fill('[data-logfind]', '');
  await phone.click('[data-act="logCat"][data-v="castle"]');
  await shot(phone, 'logs-castle-phone');
  assert((await text(phone)).includes('Set for everyone else: march speed 5%, Snow Leopard level 8'));
  await phone.click('[data-act="logCat"][data-v=""]');
  for (let i = 0; i < 20 && await phone.locator('[data-act="logMore"]').count(); i += 1) { await phone.locator('[data-act="logMore"]').click(); await phone.waitForTimeout(250); }
  assert.strictEqual(await phone.locator('.lg').count(), backend.sheets.Log.rows.length - 1 + 2, 'older entries are missing or twice');
  assert((await text(phone)).includes('The log starts on Dec 26, 2026'));

  /* What another admin does meanwhile shows without a tap, and the older entries stay */
  const many = await phone.locator('.lg').count();
  const castle = ask('castle', { date: backend.call({ action: 'me', token }).battle });
  ask('saveCastle', { date: backend.call({ action: 'me', token }).battle, rev: castle.rev, sets: [[{ k: 'spot', i: PLAYER, was: null, to: [612, 600] }]] });
  await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await phone.waitForSelector('text=/Placed CCC .Embers?. at X:612 Y:600/');
  const newest = await phone.locator('.lg').evaluateAll(all => { const e = all.find(a => /X:612/.test(a.textContent)); return [...e.querySelectorAll('.me-tag')].map(c => c.textContent); });
  assert.deepStrictEqual(newest, ['AAA', 'CCC'], 'the alliances are not beside the names');
  assert.strictEqual(await phone.locator('.lg').count(), many + 1, 'looking again lost or doubled entries');
  assert.match(await phone.locator('#logat').innerText(), /^As of .*:\d\d:\d\d [AP]M \[UTC\]\./);
  /* And without being told that the page is seen again */
  await phone.click('#nav [data-v="settings"]');
  await logs(phone);
  ask('saveCastle', { date: backend.call({ action: 'me', token }).battle, rev: castle.rev + 1, sets: [[{ k: 'spot', i: PLAYER, was: [612, 600], to: null }]] });
  await phone.waitForSelector('text=/Took CCC .Embers?. off the map/');
  /* Two players with one name: no alliance, because nobody can tell which one it was */
  assert(backend.call({ action: 'register', id: '100000005', pin: '482913', tag: 'DDD', rank: 'R1', name: 'Cinder' }).ok);
  ask('saveCastle', { date: backend.call({ action: 'me', token }).battle, rev: castle.rev + 2, sets: [[{ k: 'spot', i: '100000004', was: null, to: [612, 600] }]] });
  await phone.reload();
  await phone.waitForSelector('#nav [data-v="logs"]');
  await logs(phone);
  await phone.waitForSelector('text=/Placed .Cinder. at X:612 Y:600/');
  await shot(phone, 'logs-castle-chips');

  /* How every kind of line reads. Not with the page's own words: what a save in Firebase or an older script wrote has to read well too. */
  const reads = await phone.evaluate(list => list.map(([did, changes]) => window.Logs.read({ at: '', by: 'A', did, changes, id: '', tag: '', name: '' }).lines.map(l => `${l.act}|${l.text.replace(/[\u2068\u2069]/g, '')}`)), [
    ['', ['G: +Lead [AAA] Ember, Cinder', 'G: -Joiner Ember', 'G: Lead ratio none -> 40/30/30', 'G: Lead ratio 40/30/30 -> none', 'G: Joiner ratio 1/2/3 -> 3/2/1', 'G: Inspector cleared', 'G: Inspector Ember', 'G: Lead order / timing updated', 'G: Priority joiners updated', 'G: Note updated',
      'Added group "H"', 'Removed group "H"', 'Renamed "G" to "H"', 'Brought back the plan that Ember saved on Jan 1, 2027', 'Updated Pets schedule', 'Saved rally plan', 'And 3 more changes', 'Assigned Ember = Lead G, H', 'Assigned Ember = empty', 'G: Lead note "auto"']],
    ['castle map: Ember = X:606 Y:590; Ember = X:606 Y:590, new; Ember = X:606 Y:590, was X:600 Y:590; Ember = off the map, was X:600 Y:590; Ember = Frost Sphere 4, was 2; Ember = Frost Sphere 0; Ember = null; NW = enemy; enemy = 1234; NE = DAZ•AVG; Sunfire Castle = DAZ; North turret = enemy; West turret = open; DAZ alliance march speed = 20.5%, new; DAZ alliance march speed = 0%, was 20.5%; DAZ alliance march speed = default, was 0%'],
    ['set the access: Rally Planner → Super Admin; may now View Logs; may no longer Verify'], ['updated the profile: Rank: R4 → empty'], ['something that nobody thought of']]);
  assert.deepStrictEqual(reads, [
    ['add|Added [AAA] Ember and Cinder as leads of G', 'del|Removed Ember as joiner of G', 'add|Set the lead ratio of G to 40/30/30', 'del|Cleared the lead ratio of G, which was 40/30/30', 'edit|Changed the joiner ratio of G from 1/2/3 to 3/2/1', 'del|Removed the inspector of G', 'edit|Made Ember the inspector of G', 'edit|Changed the order or the timing of the leads of G', 'edit|Changed the priority joiners of G', 'edit|Changed the note of G',
      'add|Added the group H', 'del|Removed the group H', 'edit|Renamed the group G to H', 'back|Brought back the plan that Ember saved on Jan 1, 2027', 'edit|Changed the pets schedule of the SFC Battle Brief', '|Saved the Rally Plan', '|And 3 more changes', 'edit|Assigned Ember to lead G, H', 'del|Cleared the assignment of Ember', 'edit|Set the lead note of G back to automatic'],
    ['edit|Placed Ember at X:606 Y:590', 'add|Placed Ember at X:606 Y:590', 'edit|Moved Ember from X:600 Y:590 to X:606 Y:590', 'del|Took Ember off the map, from X:600 Y:590', 'edit|Frost Sphere of Ember: level 2 → 4', 'del|Removed the Frost Sphere of Ember', 'del|Cleared the march speed of Ember', 'edit|Quadrant NW is now enemy', 'edit|The enemy state is now 1234', 'edit|Quadrant NE is now for DAZ • AVG', 'edit|Sunfire Castle is now for DAZ', 'edit|North turret is now for the enemy', 'del|West turret is for nobody now', 'add|March speed of DAZ: 20.5%', 'edit|March speed of DAZ: 20.5% → 0%', 'del|Cleared the march speed of DAZ'],
    ['edit|Changed the role from Rally Planner to Super Admin', 'add|May now View Logs', 'del|May no longer Verify'], ['del|Rank, which was R4'], ['|Something that nobody thought of']]);

  /* The battle date */
  await phone.click('#nav [data-v="settings"]');
  await phone.waitForSelector('[data-dateshown]');
  const shown = () => phone.locator('[data-dateshown]').innerText();
  const next = backend.call({ action: 'me', token }).battle;
  assert.match(await shown(), /^[A-Z]{3} \d{1,2}, 20\d\d$/);
  await phone.locator('.datebox').scrollIntoViewIfNeeded();
  await shot(phone, 'date-phone');
  await phone.fill('[data-date]', '2027-03-06');
  assert.strictEqual(await shown(), 'MAR 6, 2027');
  await phone.click('[data-act="setDate"]:not([data-v])');
  await phone.waitForSelector('[data-act="setDate"][data-v="auto"]');
  assert.strictEqual(backend.call({ action: 'me', token }).battle, '2027-03-06');
  await phone.click('[data-act="setDate"][data-v="auto"]');
  await phone.waitForSelector('[data-act="setDate"][data-v="auto"]', { state: 'detached' });
  assert.strictEqual(backend.call({ action: 'me', token }).battle, next);
  assert(!await phone.locator('text=Corrected chief names').count());
  assert(!/Master Admin|Site Admin/.test(await phone.locator('#main').innerText()));

  /* Who may see it: nobody but Super Admins, until one of them turns it on */
  const planner = await enter(PLANNER, 1280);
  assert.strictEqual(await planner.locator('#nav [data-v="logs"]').count(), 0);
  assert.strictEqual(backend.call({ action: 'logs', token: backend.call({ action: 'login', id: PLANNER, pin: '482913' }).token }).code, 'denied');
  await phone.locator(`[data-act="openAccessEdit"][data-id="${PLANNER}"]`).click();
  await phone.click('[data-accpage="logs"]');
  await phone.locator('[data-accpage="logs"]').scrollIntoViewIfNeeded();
  await shot(phone, 'access-phone');
  await phone.click('[data-accsure]');
  await phone.click('[data-act="saveAccess"]');
  await phone.waitForSelector('text=Access permissions saved.');
  await planner.reload();
  await planner.waitForSelector('#nav [data-v="logs"]');
  await logs(planner);
  assert((await text(planner)).includes('May now see Logs'), 'the change of access is not in the log');
  assert(await wide(planner) <= 0);
  await shot(planner, 'logs-computer');
  /* Site settings: a State Admin has none until a Super Admin gives them */
  ask('setRole', { id: PLAYER, role: 'admin', access: { scope: 'all', viewAll: true, pages: { roster: true, settings: true }, verify: true, manageSettings: true, manageAdmins: false } });
  const state = await enter(PLAYER, 390, true);
  assert.strictEqual(await state.locator('#nav [data-v="settings"]').count(), 0, 'a State Admin still gets to the settings');
  await phone.reload();
  await phone.waitForSelector('#nav [data-v="settings"]');
  await phone.click('#nav [data-v="settings"]');
  await phone.locator(`[data-act="openAccessEdit"][data-id="${PLAYER}"]`).click();
  assert.strictEqual(await phone.locator('[data-accfunc="manageSettings"]').isChecked(), false);
  await phone.click('[data-accfunc="manageSettings"]');
  await phone.click('[data-accsure]');
  await phone.click('[data-act="saveAccess"]');
  await phone.waitForSelector('text=Access permissions saved.');
  await state.reload();
  await state.waitForSelector('#nav [data-v="settings"]');
  await state.click('#nav [data-v="settings"]');
  await state.waitForSelector('[data-dateshown]');
  assert.strictEqual(await state.locator('#access').count(), 0);

  await planner.evaluate(() => { window.noPlanLogs = true; });
  await planner.click('[data-act="logAgain"]');
  await planner.waitForSelector("text=The Rally Plan's entries could not be loaded.");

  await browser.close(); server.close(); api.close();
  console.log(problems.length ? problems.join('\n') : 'Passed: the log, its filters, who may see it, and the battle date.');
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
