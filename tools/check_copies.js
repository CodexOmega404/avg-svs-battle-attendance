#!/usr/bin/env node
/* The Rally Plan can't be lost unnoticed: two admins in two browsers, with the page as it is, our firestore.rules in Google's own Firestore emulator, and
   backend/Code.gs with stand-ins for Google's services. Only the Firebase sign-in is a stand-in. Nothing reaches the real Firebase or Sheet.
   Needs Playwright, and the folder that tools/check_rules.js describes. Usage: node tools/check_copies.js <folder> [folder for screenshots] */
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { spawn } = require('child_process');
const { chromium } = require('playwright');
const fake = require('./fake_backend.js');

const ROOT = path.resolve(__dirname, '..');
const folder = path.resolve(process.argv[2] || '.');
const shots = process.argv[3];
const PORT = 8124;
const PROJECT = 'demo-pages';
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp' };
const PEOPLE = [['100000001', 'Frostbite', 'AAA'], ['100000002', 'Glacier', 'BBB'], ['100000003', 'Ember', 'AAA'], ['100000004', 'Pebble', 'AAA'], ['100000005', 'Hazel', 'BBB']];
const auth = `let u = null; const on = [];
  export const getAuth = () => ({ get currentUser() { return u; } });
  export const onAuthStateChanged = (a, f) => { on.push(f); setTimeout(() => f(u)); };
  export const signInAnonymously = async () => { await new Promise(r => setTimeout(r, window.SLOW || 0)); u = { uid: window.UID, isAnonymous: true }; on.forEach(f => f(u)); return { user: u }; };`;
let backendUrl = '';
let down = false; // Firebase can't be reached
let late = 0; // how long Firebase's settings take to arrive
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, path.normalize(decodeURIComponent(req.url.split('?')[0])).replace(/\/$/, '/index.html'));
  const name = path.basename(file);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || (down && name === 'firebase-applet-config.json')) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  if (name === 'config.js') res.end(`window.SVS_BACKEND = '${backendUrl}';`);
  else if (name === 'firebase-applet-config.json') setTimeout(() => res.end(JSON.stringify({ apiKey: 'x', projectId: PROJECT, firestoreDatabaseId: '(default)' })), late);
  else if (name === 'firebase-plan.js') res.end(fs.readFileSync(file, 'utf8').replace('  getFirestore,', '  getFirestore,\n  connectFirestoreEmulator,').replace(/db = getFirestore\(.*\);/, all => `${all} connectFirestoreEmulator(db, '127.0.0.1', ${PORT}, { mockUserToken: { sub: window.UID } });`));
  else res.end(fs.readFileSync(file));
});

(async () => {
  const java = spawn('java', ['-jar', path.join(folder, 'firestore.jar'), '--host', '127.0.0.1', '--port', String(PORT)], { stdio: 'ignore' });
  const browser = await chromium.launch();
  try {
    for (let i = 0; i < 60; i += 1) { try { await fetch(`http://127.0.0.1:${PORT}/`); break; } catch (e) { await new Promise(r => setTimeout(r, 500)); } }
    const put = await fetch(`http://127.0.0.1:${PORT}/emulator/v1/projects/${PROJECT}:securityRules`, { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8') }] } }) });
    assert(put.ok);
    const backend = fake.create();
    const api = await fake.serve(backend, 0);
    backendUrl = `http://127.0.0.1:${api.address().port}/`;
    await new Promise(done => server.listen(0, done));
    PEOPLE.forEach(([id, name, tag]) => assert(backend.call({ action: 'register', id, pin: '482913', tag, rank: 'R4', name }).ok));
    backend.admin(PEOPLE[0][0]);
    backend.admin(PEOPLE[1][0]);
    const problems = [];
    const enter = async (id, width, change, slow = 0) => {
      const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: shots ? 2 : 1 });
      await context.route(u => !['localhost', '127.0.0.1'].includes(u.hostname), r => {
        const m = r.request().url().match(/^https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/(firebase-(app|auth|firestore)\.js)$/);
        if (!m) return r.abort();
        return r.fulfill({ contentType: 'text/javascript', body: m[2] === 'auth' ? auth : fs.readFileSync(path.join(folder, 'node_modules/firebase', m[1])) });
      });
      if (change) await context.route('**/firebase-plan.js*', async r => { const res = await r.fetch(); await r.fulfill({ response: res, body: change(await res.text()) }); });
      const page = await context.newPage();
      await page.addInitScript(([uid, ms]) => { window.UID = uid; window.SLOW = ms; }, [`uid${id}`, slow]);
      page.setDefaultTimeout(10000);
      page.on('pageerror', e => problems.push(e.message));
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForSelector('#main .card');
      if (await page.locator('#lang-modal:not(.hidden)').count()) await page.click('#lang-footer-close-btn');
      await page.locator('[data-bind="id"]').fill(id);
      await page.locator('[data-bind="pin"]').fill('482913');
      await page.locator('main .btn.main').click();
      await page.waitForSelector('.slot');
      await page.click('#nav [data-v="roster"]');
      await page.waitForSelector('#grid tr[data-id]');
      await page.click('#nav [data-v="plan"]');
      await page.waitForSelector('.rp-card');
      return page;
    };
    const step = async (name, run) => { await run(); console.log(`ok  ${name}`); };
    const says = (page, text) => page.waitForFunction(t => document.querySelector('#main').innerText.includes(t), text);
    const text = (page, sel) => page.locator(sel).innerText();
    const pick = async (page, kind, names) => {
      await page.locator(`[data-act="openPlayerPick"][data-kind="${kind}"][data-g="0"]`).click();
      for (const n of names) await page.locator('#pplist [data-act="togglePlanPlayer"]', { hasText: n }).first().click();
      await page.locator('#popup [data-act="closePlayerPick"]').click();
    };
    const save = page => page.locator('[data-act="savePlan"]').first().click();
    const photo = async (page, name, sel) => { if (shots) await (sel ? page.locator(sel).first().screenshot({ path: path.join(shots, `${name}.png`) }) : page.screenshot({ path: path.join(shots, `${name}.png`) })); };
    const a = await enter(PEOPLE[0][0], 1180);
    const b = await enter(PEOPLE[1][0], 390);
    const note = '[data-g="0"][data-f="note"]';
    const count = page => page.locator('.rp-card').first().locator('.rp-pchip').count();

    await step('an empty battle says that nothing is saved', async () => { await says(a, 'Nothing is saved yet for this battle.'); });
    await step('a change says it is not saved, and a save says who and how many', async () => {
      await pick(a, 'lead', ['Ember']);
      await pick(a, 'joiner', ['Pebble', 'Hazel']);
      await a.locator(note).fill('Hold the castle');
      await a.locator('.rp-card').first().locator('[data-act="setRatio"], .chip-btn').first().click();
      await says(a, "Other admins can't see your changes.");
      await save(a);
      await says(a, 'It has 1 lead and 2 joiners.');
      assert.match(await text(a, '#plan-saved'), /The plan is saved\.[\s\S]*Last saved by Frostbite[\s\S]*UTC/);
      await says(b, 'It has 1 lead and 2 joiners.');
      await photo(a, 'saved-computer');
    });
    await step('clearing a group and saving asks, with the names; Cancel saves nothing', async () => {
      await b.locator('[data-act="askClear"]').first().click();
      await b.locator('[data-act="clearGroup"]').click();
      await save(b);
      const asked = await text(b, '#plan-dirty');
      ['Ember', 'Pebble', 'Hazel', 'DAZ primary'].forEach(n => assert(asked.toLowerCase().includes(n.toLowerCase()), `${n} is not named: ${asked}`));
      await photo(b, 'warning-phone', '#plan-dirty');
      await photo(b, 'warning-phone-page');
      await b.locator('[data-act="keepPlan"]').click();
      assert.match(await text(a, '#plan-saved'), /1 lead and 2 joiners/);
      assert.match(await text(b, '#plan-dirty'), /Not saved yet/);
    });
    await step('a change after the question closes it, and only a new yes saves', async () => {
      await save(b);
      await b.locator('[data-g="1"][data-f="note"]').fill('Later');
      await b.locator('[data-g="1"][data-f="note"]').press('Tab');
      assert.strictEqual(await count(a), 2);
      const sure = b.locator('[data-act="savePlan"][data-v="sure"]');
      if (!await sure.count()) await save(b);
      await sure.click();
      await says(b, 'It has 0 leads and 0 joiners.');
      await says(a, 'It has 0 leads and 0 joiners.');
    });
    const openLog = async page => { if (!await page.locator('[data-planlog][open]').count()) await page.locator('[data-planlog] summary').click(); await page.waitForSelector('[data-act="seeCopy"]'); };
    await step('the earlier plan can be looked at and brought back whole, by the other admin', async () => {
      await openLog(a);
      assert.strictEqual(await a.locator('[data-act="seeCopy"]').count(), 2);
      const first = (await text(a, '[data-planlog]')).replace(/[\u2068\u2069]/g, '');
      assert.match(first, /New\s+Added AAA\s*Pebble and BBB\s*Hazel as joiners of DAZ primary/);
      assert.match(first, /Deleted\s+Removed AAA\s*Ember as lead of DAZ primary/);
      await photo(a, 'log-computer', '[data-planlog]');
      await a.locator('[data-act="seeCopy"]').first().click();
      await a.waitForSelector('#popup >> text=This is the plan that is saved now.');
      assert.strictEqual(await a.locator('[data-act="planBack"]').count(), 0);
      await a.click('#popup .modal-close');
      await a.locator('[data-act="seeCopy"]').last().click();
      await a.waitForSelector('[data-act="planBack"]');
      const shown = await text(a, '#popup');
      ['Ember', 'Pebble', 'Hazel', 'Hold the castle'].forEach(n => assert(shown.includes(n), `${n} is missing in the earlier plan`));
      await photo(a, 'version-computer');
      await a.click('[data-act="planBack"]');
      assert.match(await text(a, '#plan-dirty'), /Groups that are empty or removed: DAZ secondary/); // it got its note only later
      await a.click('[data-act="savePlan"][data-v="sure"]');
      await says(a, 'It has 1 lead and 2 joiners.');
      await says(b, 'It has 1 lead and 2 joiners.');
      assert.strictEqual(await b.locator(note).inputValue(), 'Hold the castle');
      assert.match(await text(a, '[data-planlog]'), /Brought back the plan that Frostbite saved on [A-Z][a-z]{2} \d+, \d{4} - \d+:\d\d [AP]M \[UTC\]/);
    });
    await step('bringing back can be undone the same way, and asks when it removes players; Cancel leaves the plan', async () => {
      await openLog(b);
      await b.locator('[data-act="seeCopy"]').nth(1).click();
      await b.click('[data-act="planBack"]');
      await b.waitForSelector('[data-act="keepPlan"]');
      await b.locator('[data-act="keepPlan"]').click();
      assert.match(await text(b, '#plan-saved'), /1 lead and 2 joiners/);
      assert.strictEqual(await count(b), 2);
      await photo(b, 'saved-phone');
    });
    await step('the newer save wins: the other admin is told, and nothing is overwritten', async () => {
      await b.locator(note).fill('From Glacier');
      await a.locator(note).fill('From Frostbite');
      await save(a);
      await a.waitForTimeout(300);
      if (await a.locator('text=Tap again to save anyway').count()) await save(a);
      await a.waitForSelector('#plan-saved');
      await says(b, 'saved a newer plan while you were editing');
      await b.locator('[data-act="reloadPlan"]').click();
      await b.waitForFunction(s => document.querySelector(s).value === 'From Frostbite', note);
    });
    await step('Refresh drops changes for real, instead of showing them as saved', async () => {
      await b.locator(note).fill('Dropped');
      await b.locator('[data-act="reload"]').first().click();
      await b.locator('[data-act="reload"]').first().click();
      await b.waitForFunction(s => document.querySelector(s).value === 'From Frostbite', note);
      await b.waitForSelector('#plan-saved');
    });
    await step('an Assignment from the Roster keeps a copy too', async () => {
      await a.click('#nav [data-v="roster"]');
      await a.waitForSelector('#grid tr[data-id]');
      await a.locator('#grid tr[data-id]', { hasText: 'Hazel' }).locator('.asg').click();
      await a.locator('#rlist >> text=Empty').click();
      await says(b, 'It has 1 lead and 1 joiner.');
      await openLog(b);
      await b.locator('[data-act="seeCopy"]').first().click();
      await b.waitForSelector('#popup >> text=This is the plan that is saved now.');
      assert.strictEqual(await b.locator('#popup .pc-row', { hasText: 'Rally Joiner' }).locator('dd').first().innerText(), 'Pebble', (await text(b, '#popup')));
      await b.click('#popup .modal-close');
      await b.locator('[data-act="seeCopy"]').nth(1).click();
      await b.click('[data-act="planBack"]');
      await says(b, 'It has 1 lead and 2 joiners.');
    });
    await step('saves from before copies were kept say so, except the last one, which the next save copied', async () => {
      const e = await enter(PEOPLE[0][0], 1180, text => text.replace('at: tsToIso(d.createdAt)', "at: (n => (n > 1 ? tsToIso(d.createdAt) : ['2027-01-01T06:31:00.000Z', '2026-12-30T10:58:00.000Z'][1 - n]))(Number(d.rev) - 1)"));
      await openLog(e);
      const last = e.locator('.rp-log-row');
      const n = await last.count();
      assert.strictEqual(await last.nth(n - 2).locator('[data-act="seeCopy"]').count(), 1);
      assert.match(await last.nth(n - 1).innerText(), /No copy: this was saved before copies were kept/);
      assert.strictEqual(await last.nth(n - 1).locator('[data-act="seeCopy"]').count(), 0);
      await photo(e, 'no-copy-computer', '[data-planlog]');
    });
    await step('without Firebase the page says that the plan goes to the Sheet', async () => {
      down = true;
      const c = await enter(PEOPLE[0][0], 390);
      await says(c, "The live plan can't be reached right now.");
      await photo(c, 'no-live-plan-phone');
      await pick(c, 'lead', ['Ember']);
      await save(c);
      await says(c, 'It has 1 lead and 0 joiners.');
      assert.strictEqual(await c.locator('[data-act="seeCopy"]').count(), 0);
      await c.locator('[data-act="askClear"]').first().click();
      await c.locator('[data-act="clearGroup"]').click();
      await save(c);
      assert.match(await text(c, '#plan-dirty'), /No longer in any group: Ember/);
    });
    /* Until Firebase answers, the page shows the Sheet's plan. Its version number counts the Sheet's saves, so the same number in Firebase means nothing. */
    const stored = async (battle = backendBattle) => {
      const d = await (await fetch(`http://127.0.0.1:${PORT}/v1/projects/${PROJECT}/databases/(default)/documents/rally_plans/${battle}`, { headers: { Authorization: 'Bearer owner' } })).json();
      return d.fields ? { rev: +d.fields.rev.integerValue, text: JSON.stringify(d.fields.groups), note: d.fields.groups.arrayValue.values[0].mapValue.fields.note.stringValue } : { rev: 0 };
    };
    const token = backend.call({ action: 'login', id: PEOPLE[1][0], pin: '482913' }).token;
    const backendBattle = backend.call({ action: 'list', token }).battle;
    const sheet = () => backend.call({ action: 'list', token }).plan;
    const sameNumber = async () => { // the Sheet's old plan gets the version number of the live one
      const { rev } = await stored();
      for (let plan = sheet(); plan.rev < rev; plan = sheet()) assert(backend.call({ action: 'savePlan', token, date: backendBattle, rev: plan.rev, groups: [{ ...plan.groups[0], note: 'Old plan in the Sheet', leads: [], joiners: [] }, ...plan.groups.slice(1)] }).ok);
      assert.strictEqual(sheet().rev, rev);
      return stored();
    };
    const live = page => page.waitForFunction(() => window.FirebasePlan && window.FirebasePlan.state().connected);
    const SLOW = 5000;
    const early = async () => {
      const page = await enter(PEOPLE[0][0], 1180, null, SLOW);
      assert.strictEqual(await page.locator(note).inputValue(), 'Old plan in the Sheet');
      return page;
    };
    const kept = async (page, was) => {
      await says(page, 'saved a newer plan while you were editing');
      assert.deepStrictEqual(await stored(), was);
      await page.locator('[data-act="reloadPlan"]').click();
      await page.waitForFunction(([s, v]) => document.querySelector(s).value === v, [note, was.note]);
      await page.context().close();
    };
    await b.context().close();
    await step('typed before the live plan arrived, and saved right away: the live plan stays', async () => {
      down = false;
      const was = await sameNumber();
      const p = await early();
      await p.locator(note).fill('Typed early');
      await save(p);
      await kept(p, was);
    });
    await step('typed before the live plan arrived, and saved later: the live plan stays', async () => {
      const was = await sameNumber();
      const p = await early();
      await p.locator(note).fill('Typed early');
      await live(p);
      await p.waitForTimeout(1500);
      if (await p.locator('[data-act="savePlan"]').count()) await save(p);
      await kept(p, was);
    });
    await step("saved before Firebase's settings arrived: not put into the Sheet instead", async () => {
      const was = await sameNumber();
      late = SLOW;
      const p = await early();
      await p.locator(note).fill('Typed early');
      await save(p);
      await kept(p, was);
      late = 0;
      assert.strictEqual(sheet().rev, was.rev);
    });
    await step('an Assignment before the live plan arrived lands in the live plan, and only it', async () => {
      const was = await sameNumber();
      const p = await early();
      await p.click('#nav [data-v="roster"]');
      await p.locator('#grid tr[data-id]', { hasText: 'Frostbite' }).locator('.asg').click();
      await p.locator('#rlist >> text=DAZ primary').first().click();
      await p.waitForFunction(() => /Saved ✓/.test(document.body.innerText));
      const now = await stored();
      assert.deepStrictEqual([now.rev, now.note, now.text.includes(PEOPLE[0][0]), sheet().rev], [was.rev + 1, was.note, true, was.rev]);
      await p.context().close();
    });
    await step('a group added in the Roster before the live plan arrived does not replace the live plan', async () => {
      const was = await sameNumber();
      const p = await early();
      await p.click('#nav [data-v="roster"]');
      await p.locator('[data-act="rGroups"]').first().click();
      await p.locator('[data-rgrp="add"]').fill('Too early');
      await p.locator('[data-form="rGroupAdd"] button').click();
      await live(p);
      await p.waitForTimeout(2500);
      assert.deepStrictEqual([await stored(), sheet().rev], [was, was.rev]);
      await p.locator('[data-rgrp="add"]').fill('In time');
      await p.locator('[data-form="rGroupAdd"] button').click();
      await p.waitForFunction(() => /Group added/.test(document.body.innerText) || [...document.querySelectorAll('.rgrp-name')].some(x => /In time/i.test(x.textContent)));
      assert.strictEqual((await stored()).note, was.note);
      await p.context().close();
    });
    await step('nothing live yet: what was typed early is saved as the first live plan', async () => {
      await sameNumber();
      await fetch(`http://127.0.0.1:${PORT}/v1/projects/${PROJECT}/databases/(default)/documents/rally_plans/${backendBattle}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
      const p = await early();
      await p.locator(note).fill('The first one');
      await save(p);
      await p.waitForSelector('#plan-saved');
      assert.deepStrictEqual([(await stored()).rev, (await stored()).note], [1, 'The first one']);
      await p.locator(note).fill('The second one');
      await save(p);
      await p.waitForFunction(() => document.querySelector('#plan-saved'));
      assert.deepStrictEqual([(await stored()).rev, (await stored()).note], [2, 'The second one']);
      await p.context().close();
    });
    assert.deepStrictEqual(problems, []);
    console.log('Passed.');
  } finally { java.kill(); await browser.close(); }
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
