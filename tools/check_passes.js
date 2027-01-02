#!/usr/bin/env node
/* The pass for the live Rally Plan, from the script's key to what Firebase then allows, in the order in which it goes live: the page first, then the key, then
   the rules. At every step nobody may lose the plan. Runs the page as it is against backend/Code.gs, with stand-ins for Google's services there, and
   Google's own emulators for Firebase's sign-in and database. They take any signature, so tools/check_backend.js checks that part.
   Needs Playwright, and the folder that tools/firebase_stage.js describes.
   Usage: node tools/check_passes.js <folder> <the rules from before> [folder with the whole page from before] [folder for screenshots] */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const fake = require('./fake_backend.js');
const { start, keyFile, ROOT } = require('./firebase_stage.js');

const folder = path.resolve(process.argv[2] || '.');
const before = fs.readFileSync(path.resolve(process.argv[3]), 'utf8');
const olderPage = process.argv[4] && path.resolve(process.argv[4]);
const shots = process.argv[5];
const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
const BATTLE = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
const [BOSS, EDITOR, VIEWER, REP, LOGS, MEMBER] = ['100000001', '100000002', '100000003', '100000004', '100000005', '100000006'];
const NAMES = { [BOSS]: 'XPRO', [EDITOR]: '༺Frost_Fox༻ 『ꜱɴᴏᴡʏ』 ❄️🦊', [VIEWER]: 'Glacier', [REP]: 'Ember', [LOGS]: 'Pebble', [MEMBER]: 'Hazel' };
const note = '[data-g="0"][data-f="note"]';

(async () => {
  const stage = await start(folder, { project: 'demo-passes', port: 8150 });
  const browser = await chromium.launch();
  try {
    await stage.rules(before);
    const backend = fake.create();
    const api = await fake.serve(backend, 0);
    stage.backendUrl = `http://127.0.0.1:${api.address().port}/`;
    for (const [id, name] of Object.entries(NAMES)) assert(backend.call({ action: 'register', id, pin: '482913', tag: id === REP ? 'BBB' : 'AAA', rank: 'R4', name }).ok);
    backend.admin(BOSS);
    const boss = backend.call({ action: 'login', id: BOSS, pin: '482913' }).token;
    const ask = (action, q) => { const out = backend.call({ action, token: boss, ...q }); assert(out.ok, out.error); return out; };
    const role = (id, r, access) => ask('setRole', { id, role: r, access });
    ask('setSettings', { date: BATTLE });
    role(EDITOR, 'planner', { scope: 'all', editPlan: true });
    role(VIEWER, 'planner', { scope: 'all', editPlan: false, editCastle: false, pages: { roster: true, plan: true } });
    role(REP, 'rep', { scope: 'own', pages: { roster: true } });
    role(LOGS, 'rep', { scope: 'own', pages: { roster: true, logs: true } });

    const problems = [];
    const pages = [];
    const open = async (id, { older = false, width = 1180 } = {}) => {
      stage.root = older ? olderPage : ROOT;
      const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: shots ? 2 : 1 });
      await stage.route(context);
      const page = await context.newPage();
      page.asked = [];
      page.on('request', r => page.asked.push(r.url()));
      page.setDefaultTimeout(9000);
      page.on('pageerror', e => problems.push(`${NAMES[id]}: ${e.message}`));
      await page.goto(stage.url());
      await page.waitForSelector('#main .card');
      if (await page.locator('#lang-modal:not(.hidden)').count()) await page.click('#lang-footer-close-btn');
      await enter(page, id);
      pages.push(page);
      stage.root = ROOT;
      return page;
    };
    const enter = async (page, id) => {
      await page.locator('[data-bind="id"]').fill(id);
      await page.locator('[data-bind="pin"]').fill('482913');
      await page.locator('main .btn.main').click();
      await page.waitForSelector('.slot');
    };
    const go = async (page, v) => {
      await page.click(`#nav [data-v="${v}"]`);
      await page.waitForSelector(v === 'plan' ? '.rp-card' : v === 'roster' ? '#grid tr[data-id]' : '#main .card');
    };
    const live = (page, want = true) => page.waitForFunction(w => !!window.FirebasePlan && window.FirebasePlan.state().connected === w, want);
    const passOf = page => page.evaluate(() => window.FirebasePlan.state().pass);
    const reads = (page, text) => page.waitForFunction(([s, t]) => (document.querySelector(s) || {}).value === t, [note, text]);
    const says = (page, text) => page.waitForFunction(t => document.querySelector('#main').innerText.includes(t), text);
    const save = async (page, text, others = []) => {
      await page.locator(note).fill(text);
      await page.locator('[data-act="savePlan"]').first().click();
      await page.waitForTimeout(150);
      if (await page.locator('text=Tap again to save anyway').count()) await page.locator('[data-act="savePlan"]').first().click();
      await page.waitForSelector('#plan-saved');
      for (const o of others) await reads(o, text);
      const kept = await stage.look(`rally_plans/${BATTLE}`);
      assert.strictEqual(kept.fields.groups.arrayValue.values[0].mapValue.fields.note.stringValue, text);
      return { by: kept.fields.updatedBy.stringValue, id: kept.fields.updatedById.stringValue, uid: kept.fields.updatedByUid.stringValue, rev: Number(kept.fields.rev.integerValue) };
    };
    const count = async what => ((await stage.look(`rally_plans/${BATTLE}/${what}?pageSize=300`)).documents || []).length;
    const photo = async (page, name, sel) => { if (shots) await page.locator(sel).first().screenshot({ path: path.join(shots, `${name}.png`) }); };
    const step = async (name, run) => { await run(); console.log(`ok  ${name}`); };
    const shut = async (...list) => { for (const p of list) await p.context().close(); };

    /* ---------- 1. The new page is live. The script has no key, and the rules are the old ones. ---------- */
    let a;
    let old;
    await step('1. without a key the plan works as before, and Settings says what is missing', async () => {
      a = await open(BOSS);
      await go(a, 'plan');
      await live(a);
      assert.strictEqual(await passOf(a), 'none');
      const got = await save(a, 'from the days before');
      assert.deepStrictEqual([got.by, got.id, got.rev], ['XPRO', BOSS, 1]);
      assert.notStrictEqual(got.uid, BOSS);
      await go(a, 'settings');
      await a.waitForSelector('#protection >> text=The script has no key yet.');
      await a.click('[data-act="checkLock"]');
      await a.waitForSelector('#protection >> text=Not protected yet.');
      assert.strictEqual(await a.locator('#protection >> text=can be published').count(), 0, 'the rules are offered before the sign-in works');
      await photo(a, '1-no-key', '#protection');
      assert(!a.asked.some(u => /staff_access/.test(u)));
    });
    if (olderPage) {
      await step('   somebody still has the page from before open', async () => {
        old = await open(EDITOR, { older: true });
        await go(old, 'plan');
        await live(old);
        await reads(old, 'from the days before');
      });
    }

    /* ---------- 2. The key is in the script. The rules are still the old ones. ---------- */
    const key = keyFile(backend.box.FIREBASE_PROJECT);
    await step('2. a page that was open when the key came goes on', async () => {
      backend.answers.push(key.text);
      backend.box.connectFirebase();
      assert.match(backend.said.pop(), /^Done\./);
      await go(a, 'plan');
      await save(a, 'the key is in', old ? [old] : []);
      assert.strictEqual(await passOf(a), 'none');
    });
    let b;
    await step('   after a reload the script signs the admin in, under their own Account ID', async () => {
      await a.reload();
      await a.waitForSelector('.rp-card');
      await live(a);
      assert.strictEqual(await passOf(a), 'ok');
      await reads(a, 'the key is in');
      b = await open(EDITOR, { width: 390 });
      await go(b, 'plan');
      await live(b);
      await reads(b, 'the key is in');
      const got = await save(b, 'with a pass', [a, ...(old ? [old] : [])]);
      assert.deepStrictEqual([got.by, got.id, got.uid], [NAMES[EDITOR], EDITOR, EDITOR]);
      await go(a, 'settings');
      await a.waitForSelector('#protection >> text=The script signed you in to the live plan.');
      await a.click('[data-act="checkLock"]');
      await a.waitForSelector('#protection >> text=Not protected yet. The new rules can be published in Firebase now.');
      await photo(a, '2-key', '#protection');
      await go(a, 'plan');
    });
    if (old) await step('   the page from before can still save too', async () => { await save(old, 'by the older page', [a, b]); });

    /* ---------- 3. The new rules are published, with pages open ---------- */
    const logs = await count('logs');
    await step('3. with the new rules, open pages go on, and nothing that was saved is gone', async () => {
      await stage.rules(rules);
      await save(a, 'behind the lock', [b]);
      await save(b, 'and by the other one', [a]);
      assert.strictEqual(await count('logs'), logs + 2);
      await a.locator('[data-planlog] summary').click();
      await a.waitForSelector('[data-act="seeCopy"]');
      const n = await a.locator('[data-act="seeCopy"]').count();
      assert.strictEqual(n, logs + 2);
      await a.locator('[data-act="seeCopy"]').last().click(); // the very first version, saved by a page without a pass
      await a.waitForSelector('[data-act="planBack"]');
      assert((await a.locator('#popup').innerText()).includes('from the days before'));
      await a.click('#popup .modal-close');
      await go(a, 'settings');
      await a.click('[data-act="checkLock"]');
      await a.waitForSelector('#protection >> text=Protected. Only staff with access can open the live plan.');
      await photo(a, '3-locked', '#protection');
      await go(a, 'plan');
    });
    await step('   an Assignment from the Roster goes the same way, and the other one sees it', async () => {
      await go(b, 'roster');
      await b.locator('#grid tr[data-id]', { hasText: 'Hazel' }).locator('.asg').click();
      await b.locator('#rlist >> text=DAZ primary').first().click();
      await a.waitForFunction(() => [...document.querySelectorAll('.rp-card .rp-pchip')].some(x => x.innerText.includes('Hazel')));
      const last = await stage.look(`rally_plans/${BATTLE}`);
      assert.strictEqual(last.fields.updatedById.stringValue, EDITOR);
      await go(b, 'plan');
    });
    if (old) {
      await step('   the page from before can\'t save any more, overwrites nothing, and works again after a reload', async () => {
        const was = await stage.look(`rally_plans/${BATTLE}`);
        await old.locator(note).fill('too late');
        await old.locator('[data-act="savePlan"]').first().click();
        await old.waitForTimeout(600);
        if (await old.locator('text=Tap again to save anyway').count()) await old.locator('[data-act="savePlan"]').first().click();
        await old.waitForSelector('#msg');
        assert.deepStrictEqual(await stage.look(`rally_plans/${BATTLE}`), was);
        await old.reload(); // the new page comes, and they are still signed in to the tracker
        await old.waitForFunction(() => !!document.querySelector('#nav [data-v="plan"]'));
        await go(old, 'plan');
        await live(old);
        assert.strictEqual(await passOf(old), 'ok');
        await reads(old, 'and by the other one');
        await save(old, 'back again', [a, b]);
        await shut(old);
      });
      await step('   members on the page from before save their times as always', async () => {
        const m = await open(MEMBER, { older: true });
        await m.locator('[data-act="quick"]').first().click();
        await m.locator('[data-act="autoHelp"][data-v="no"]').click();
        await m.locator('[data-act="saveTime"]').click();
        await m.waitForSelector('text=Saved. Thank you!');
        assert.strictEqual(backend.sheets.Attendance.rows.find(r => r[0] === `${BATTLE}|${MEMBER}`)[17], 'no');
        await shut(m);
      });
    }

    /* ---------- Who gets what ---------- */
    await step('a viewer sees the live plan and can\'t change it', async () => {
      const v = await open(VIEWER);
      await go(v, 'plan');
      await live(v);
      await save(a, 'for the viewer', [v]);
      assert.strictEqual(await v.locator(note).isDisabled(), true);
      const tried = await v.evaluate(([battle, rev]) => window.FirebasePlan.savePlan(battle, { expectedRev: rev, groups: [] }).then(() => 'saved', e => e.code), [BATTLE, (await stage.look(`rally_plans/${BATTLE}`)).fields.rev.integerValue * 1]);
      assert.strictEqual(tried, 'permission-denied');
      await shut(v);
    });
    await step('who sees the Logs alone gets the log of the plan, and not the plan', async () => {
      const l = await open(LOGS);
      await go(l, 'logs');
      await l.waitForFunction(() => document.querySelector('#main').innerText.includes('Hazel'));
      assert.strictEqual(await l.locator('#nav [data-v="plan"]').count(), 0);
      assert.strictEqual(await l.evaluate(battle => window.FirebasePlan.getCopy(battle).then(() => 'read', e => e.code), BATTLE), 'permission-denied');
      await shut(l);
    });
    await step('a representative gets the earlier Auto-Help answers, and asks Firebase for nothing else', async () => {
      const day = '2027-01-02';
      backend.sheets.Attendance.appendRow([`${day}|${REP}`, day, REP, 'BBB', 'Ember', 'yes', ...Array(10).fill(true), new Date().toISOString(), '']);
      await stage.put(`battle_extras/${day}/members/${REP}`, { battleId: { stringValue: day }, accountId: { stringValue: REP }, autoHelp: { stringValue: 'yes' } });
      const r = await open(REP);
      await go(r, 'roster');
      await r.waitForTimeout(400);
      assert(!r.asked.some(u => /gstatic\.com\/firebasejs/.test(u)), 'Firebase was loaded for the next battle');
      await r.selectOption('[data-set="date"]', day);
      await r.waitForFunction(id => [...document.querySelectorAll('#grid tr[data-id]')].some(x => x.dataset.id === id && /Active/.test(x.innerText)), REP);
      assert.strictEqual(await r.evaluate(battle => window.FirebasePlan.getCopy(battle).then(() => 'read', e => e.code), BATTLE), 'permission-denied');
      await shut(r);
    });
    await step('a member saves their times with Auto-Help in the Sheet, and never touches Firebase', async () => {
      const m = await open(MEMBER, { width: 390 });
      await m.locator('[data-act="quick"]').first().click();
      await m.locator('[data-act="autoHelp"][data-v="yes"]').click();
      await m.locator('[data-act="saveTime"]').click();
      await m.waitForSelector('text=Saved. Thank you!');
      const row = backend.sheets.Attendance.rows.find(r => r[0] === `${BATTLE}|${MEMBER}`);
      assert.strictEqual(row[17], 'yes');
      await m.reload();
      await m.waitForSelector('[data-act="autoHelp"][data-v="yes"][aria-pressed="true"]');
      assert(!m.asked.some(u => /firebase|gstatic\.com\/firebasejs/.test(u)), 'a member\'s page asked for Firebase');
      const login = backend.call({ action: 'login', id: MEMBER, pin: '482913' });
      assert.strictEqual(login.firebase, undefined);
      assert.strictEqual(backend.call({ action: 'firebasePass', token: login.token }).code, 'denied');
      await shut(m);
    });
    await step('changing a role writes nothing into Firebase any more', async () => {
      const was = JSON.stringify(await stage.look('staff_access'));
      await go(a, 'settings');
      await a.click(`[data-act="openAccessEdit"][data-id="${VIEWER}"]`);
      await a.click('[data-accfunc="verify"]');
      if (await a.locator('[data-accsure]').count()) await a.click('[data-accsure]');
      await a.click('[data-act="saveAccess"]');
      await a.waitForSelector('text=Access permissions saved.');
      assert.strictEqual(JSON.stringify(await stage.look('staff_access')), was);
      await go(a, 'plan');
    });

    /* ---------- Time ---------- */
    const hours = h => { backend.box.PASS_HOURS = h; };
    const asks = () => backend.passes;
    backend.passes = 0;
    const give = backend.box.passText_;
    backend.box.passText_ = (...x) => { backend.passes += 1; return give(...x); };
    /* A reload keeps the pass it has. Without it, as in a new tab, the page asks for one at once. */
    const afresh = async page => {
      await page.evaluate(() => Object.keys(sessionStorage).filter(k => /^firebase:/.test(k)).forEach(k => sessionStorage.removeItem(k)));
      await page.reload();
      await page.waitForSelector('.rp-card');
      await live(page);
    };
    await step('a pass that ended is replaced: when the connection comes back, and when something is saved', async () => {
      hours(3 / 3600); // three seconds
      await afresh(b);
      await b.waitForTimeout(3500);
      hours(2);
      const n = asks();
      await b.context().setOffline(true);
      await b.waitForTimeout(500);
      await b.context().setOffline(false);
      await save(a, 'while the pass was out', [b]);
      assert(asks() > n, 'no new pass was asked for');
      assert(asks() <= n + 2, `${asks() - n} passes for one page`);
      assert.strictEqual(await passOf(b), 'ok');
      hours(3 / 3600);
      await afresh(b);
      await b.waitForTimeout(3500);
      hours(2);
      await reads(b, 'while the pass was out');
      const got = await save(b, 'saved with a new pass', [a]);
      assert.strictEqual(got.uid, EDITOR);
      assert.strictEqual(await b.locator('text=without a copy').count(), 0);
    });
    await step('a page that stays open asks again after an hour, and not before', async () => {
      const t = await open(EDITOR);
      await t.clock.install();
      await t.reload();
      await t.waitForFunction(() => !!document.querySelector('#nav [data-v="plan"]'));
      await go(t, 'plan');
      for (let i = 0; i < 100 && !(await t.evaluate(() => !!window.FirebasePlan && window.FirebasePlan.state().pass === 'ok')); i += 1) await t.clock.runFor(200);
      await t.clock.fastForward(70000); // the one from before the reload is replaced first
      await t.waitForTimeout(500);
      const n = asks();
      await t.clock.fastForward(50 * 60000);
      await t.waitForTimeout(500);
      assert.strictEqual(asks(), n, 'asked too early');
      await t.clock.fastForward(12 * 60000);
      await t.waitForTimeout(500);
      assert.strictEqual(asks(), n + 1, 'not asked after an hour');
      await shut(t);
    });
    await step('somebody whose sign-in ended elsewhere isn\'t thrown out while they write', async () => {
      hours(3 / 3600);
      const t = await open(EDITOR);
      await go(t, 'plan');
      await live(t);
      const rec = backend.box.find_(EDITOR);
      const v = rec.s.v;
      const sign = on => { const r = backend.box.find_(EDITOR); r.s.v = on ? v : v + 1; backend.box.storeData_(r); };
      sign(false);
      await t.waitForTimeout(3500);
      await t.locator(note).fill('a long text');
      await t.locator('[data-act="savePlan"]').first().click();
      await t.waitForTimeout(400);
      if (await t.locator('text=Tap again to save anyway').count()) await t.locator('[data-act="savePlan"]').first().click();
      await says(t, 'The live plan did not accept this.');
      assert.strictEqual(await t.locator(note).inputValue(), 'a long text');
      await shut(t);
      sign(true);
      hours(2);
    });
    await step('the script is away for a while: the pass goes on', async () => {
      const script = u => u.href.startsWith(stage.backendUrl);
      await b.context().route(script, r => r.abort());
      await save(b, 'the script is away', [a]);
      await b.context().unroute(script);
      await b.reload();
      await b.waitForSelector('.rp-card');
      await live(b);
    });

    /* ---------- People come and go ---------- */
    await step('who signs out leaves nothing behind, and the next one on this device is themselves', async () => {
      const t = await open(EDITOR);
      await go(t, 'plan');
      await live(t);
      await go(t, 'account');
      await t.click('[data-act="leave"]');
      await t.waitForSelector('[data-bind="id"]');
      await t.waitForFunction(() => !Object.keys(sessionStorage).some(k => /^firebase:/.test(k)));
      await enter(t, VIEWER);
      await go(t, 'plan');
      await live(t);
      assert.strictEqual(await t.evaluate(() => window.FirebasePlan.state().uid), VIEWER);
      await shut(t);
    });
    await step('a role that was taken away: the page says so, and shows no plan after a reload', async () => {
      hours(3 / 3600);
      const t = await open(EDITOR);
      await go(t, 'plan');
      await live(t);
      role(EDITOR, '');
      await t.waitForTimeout(3500);
      await t.locator(note).fill('not mine any more');
      await t.locator('[data-act="savePlan"]').first().click();
      await t.waitForTimeout(400);
      if (await t.locator('text=Tap again to save anyway').count()) await t.locator('[data-act="savePlan"]').first().click();
      await says(t, 'The live plan did not accept this. Your access may have changed.');
      await reads(a, 'the script is away');
      assert.strictEqual(await t.locator(note).inputValue(), 'not mine any more', 'what they typed is gone');
      await t.reload();
      await t.waitForFunction(() => !!document.querySelector('#nav'));
      await t.waitForTimeout(500);
      assert.strictEqual(await t.locator('#nav [data-v="plan"]').count(), 0);
      await shut(t, b);
      hours(2);
      role(EDITOR, 'planner', { scope: 'all', editPlan: true });
    });

    /* ---------- When something is wrong, and the way back ---------- */
    await step('a key that Firebase doesn\'t take: the page says that the live plan is out of reach, and saves nowhere by mistake', async () => {
      const good = backend.box.passText_;
      backend.box.passText_ = () => 'nonsense';
      const t = await open(EDITOR);
      await go(t, 'plan');
      await says(t, "The live plan can't be reached right now.");
      const s = await open(BOSS);
      await go(s, 'settings');
      await s.waitForSelector('#protection >> text=its sign-in to the live plan did not work');
      await photo(s, 'bad-key', '#protection');
      await shut(s);
      /* The way back: the rules from before. Refresh is enough. */
      await stage.rules(before);
      await t.locator('[data-act="reload"]').first().click();
      await live(t);
      await reads(t, 'the script is away');
      await save(t, 'with the rules from before');
      /* And forward again */
      backend.box.passText_ = good;
      await t.reload();
      await t.waitForSelector('.rp-card');
      await live(t);
      assert.strictEqual(await passOf(t), 'ok');
      await stage.rules(rules);
      await save(t, 'locked again', [a]);
      await shut(t);
    });
    await step('an older script comes back: the page says that the live plan is out of reach, until the rules go back too', async () => {
      const kept = backend.props.firebase;
      delete backend.props.firebase;
      const t = await open(EDITOR);
      await go(t, 'plan');
      await says(t, "The live plan can't be reached right now.");
      backend.props.firebase = kept;
      await shut(t);
    });
    await step('the owner\'s preview of another role still works', async () => {
      await go(a, 'settings');
      await a.click(`[data-act="assumeMember"][data-id="${VIEWER}"]`);
      await a.waitForFunction(() => !!document.querySelector('#nav [data-v="plan"]'));
      await go(a, 'plan');
      await reads(a, 'locked again');
      assert.strictEqual(await a.locator(note).isDisabled(), true);
    });
    assert.deepStrictEqual(problems, []);
    assert.deepStrictEqual(backend.box.errors, []);
    console.log('Passed.');
  } finally { stage.stop(); await browser.close(); }
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
