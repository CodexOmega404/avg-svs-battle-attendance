#!/usr/bin/env node
/* The two Rally Plan switches of the access editor: a Super Admin sets them, and the other person signs in and sees what they allow.
   Runs the page against backend/Code.gs with stand-ins for Google's services and for Firebase. Real Firebase and firestore.rules are not part of this.
   Usage: node tools/check_access.js [an older Code.gs] [folder for screenshots]   (an older one keeps only the role, so the switches come from Firebase) */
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
const PERSON = '100000002';

/* What Firebase keeps, and a stand-in for firebase-plan.js that asks for it */
const kept = { access: {}, plan: null, presence: [], saves: 0, broken: false };
const standIn = `
  const ask = (what, body) => fetch('/fb/' + what, { method: 'POST', body: JSON.stringify(body || null) }).then(r => r.json());
  const state = { ready: true, available: true, connected: true, needsAnon: false, failed: false, uid: 'u' + Math.random() };
  window.FirebasePlan = {
    onState: fn => fn(state), connect: async () => state,
    subscribe: (battle, on) => { ask('plan').then(p => { on.onPlan(p); on.onPresence([]); on.onLogs([]); }); return () => {}; },
    setPresence: (battle, who) => { ask('presence', who); }, clearPresence() {},
    savePlan: async (battle, q) => ask('save', q),
    saveStaffAccess: (id, a) => ask('setAccess', { id, ...a }), getStaffAccess: id => ask('access', { id }), loadAllStaffAccess: () => ask('all'),
    getBattleExtra: async () => null, loadBattleExtras: async () => ({}), saveBattleExtra: async () => null
  };`;
const firebase = (what, q) => {
  if (what === 'plan') return kept.plan;
  if (what === 'presence') { kept.presence.push(q.accountId); return null; }
  if (what === 'save') { kept.saves += 1; kept.plan = { rev: q.expectedRev + 1, groups: q.groups, texts: {}, brief: q.brief, by: q.by, byId: q.byId, at: new Date().toISOString() }; return kept.plan; }
  if (what === 'setAccess') { if (kept.broken) return null; kept.access[q.id] = { role: q.role, roleTag: q.roleTag, access: q.access }; return kept.access[q.id]; }
  if (what === 'access') return kept.access[q.id] || null;
  return kept.access;
};
let backendUrl = '';
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url.startsWith('/fb/')) {
    let text = '';
    req.on('data', d => { text += d; });
    req.on('end', () => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(firebase(url.slice(4), JSON.parse(text)))); });
    return;
  }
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
  for (const [id, name, tag] of [[BOSS, 'XPRO', 'AAA'], [PERSON, 'Snow fox', 'BBB'], ['100000003', 'Ember', 'CCC']]) {
    const out = backend.call({ action: 'register', id, pin: '482913', tag, rank: 'R4', name });
    assert(out.ok, out.error);
  }
  backend.admin(BOSS);
  const blank = { name: 'Live group', leadNote: '', leadRatio: '', joinerRatio: '', leadHeroes: ['', '', ''], joinerHeroes: ['', '', '', ''], joinerPriority: ['', '', '', ''], altLabel: '', altRatio: '', altHeroes: ['', '', '', ''], altPriority: ['', '', '', ''], inspector: '', note: '', leads: [{ id: '100000003' }], joiners: [] };
  kept.plan = { rev: 3, groups: [blank], texts: {}, brief: {}, by: 'XPRO', byId: BOSS, at: new Date().toISOString() };

  const browser = await chromium.launch();
  const problems = [];
  const enter = async (id, width = 390, touch = false) => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: touch, isMobile: touch, deviceScaleFactor: shots ? 2 : 1 });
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
  const view = '[data-accpage="plan"]';
  const edit = '[data-accfunc="editPlan"]';
  const boss = await enter(BOSS);
  await boss.click('#nav [data-v="settings"]');
  /* Sets the switches as asked, and saves. Anything else stays as it is. */
  const give = async (wantView, wantEdit, says = 'Access permissions saved.', shot = '') => {
    await boss.waitForSelector('#access');
    const open = boss.locator(`[data-act="openAccessEdit"][data-id="${PERSON}"]`);
    if (await open.count()) await open.click();
    else { await boss.click('[data-act="openAccessAdd"]'); await boss.selectOption('[data-accwho]', PERSON); }
    if (await boss.locator(edit).isChecked() !== wantEdit) await boss.click(edit);
    if (!wantEdit && await boss.locator(view).isChecked() !== wantView) await boss.click(view);
    assert.strictEqual(await boss.locator(view).isChecked(), wantView);
    assert.strictEqual(await boss.locator(view).isDisabled(), wantEdit, 'viewing can be taken from somebody who edits');
    await boss.click('[data-accsure]');
    if (shots && shot) await boss.locator('.acc-editor').screenshot({ path: path.join(shots, `${shot}.png`) });
    await boss.click('[data-act="saveAccess"]');
    await boss.waitForSelector(`text=${says}`);
    if (says !== 'Access permissions saved.') await boss.click('.acc-editor [data-act="closeAccessEdit"]');
  };
  const planTab = '#nav [data-v="plan"]';
  /* Signs in as the person: nothing, view or edit */
  const sees = async (what, shot = '', touch = false) => {
    kept.presence = [];
    const page = await enter(PERSON, 390, touch);
    await page.waitForSelector('#nav [data-v="roster"]');
    await page.click('#nav [data-v="roster"]');
    await page.waitForSelector('#grid tr[data-id]');
    if (!what) { await page.waitForTimeout(500); assert.strictEqual(await page.locator(planTab).count(), 0, 'the plan shows without permission'); } else {
      await page.click(planTab);
      await page.waitForSelector('.rp-card');
      await page.waitForFunction(() => document.querySelector('.rp-card [data-f="name"]').value === 'Live group');
      assert.strictEqual(await page.locator('.rp-card [data-f="note"]').isDisabled(), what === 'view');
      assert.strictEqual(await page.locator('[data-act="addGroup"]').count(), what === 'edit' ? 1 : 0);
      await page.waitForTimeout(300);
      assert.strictEqual(kept.presence.includes(PERSON), what === 'edit', 'presence as an editor');
      if (shots && shot) await page.screenshot({ path: path.join(shots, `${shot}.png`) });
      if (what === 'edit') {
        const before = kept.saves;
        /* From one field straight to the next, and from there straight to the button: one tap each */
        await page.locator('.rp-card [data-f="note"]').fill('');
        await page.locator('.rp-card [data-f="leadNote"]').fill('First');
        await page.locator('.rp-card [data-f="note"]').click();
        await page.waitForTimeout(100);
        await page.keyboard.type('Typed on');
        assert.strictEqual(await page.locator('.rp-card [data-f="note"]').inputValue(), 'Typed on', 'the next field loses the keyboard');
        await page.locator('.rp-card [data-f="note"]').fill('Written by the person');
        await page.locator('[data-act="savePlan"]').first()[touch ? 'tap' : 'click']();
        await page.waitForSelector('text=The plan is saved.');
        assert.strictEqual(kept.saves, before + 1);
        assert.deepStrictEqual([kept.plan.groups[0].leadNote, kept.plan.groups[0].note], ['First', 'Written by the person']);
        await page.waitForTimeout(200);
        assert.strictEqual(await page.locator('text=Not saved yet').count(), 0, 'a saved plan is called unsaved');
      }
    }
    await page.context().close();
  };
  const role = () => backend.box.all_().find(x => x.m.id === PERSON).m.role;
  const step = async (name, run) => { await run(); console.log(`ok  ${name}`); };

  await step('a representative without the switches has no Rally Plan', async () => { await give(false, false); await sees(''); });
  await step('View: the live plan, and nothing in it can be changed', async () => { await give(true, false, undefined, 'editor-view'); await sees('view', 'plan-view-only'); });
  await step('Edit: the plan can be changed and saved', async () => { await give(true, true, undefined, 'editor-edit'); await sees('edit'); });
  await step('the same by touch', () => sees('edit', '', true));
  await step('Edit off again leaves View on', async () => { await give(true, false); await sees('view'); });
  await step('both off hide the plan', async () => { await give(false, false); await sees(''); });
  await step('a Rally Planner who may only view stays a planner, not an admin', async () => {
    await boss.click(`[data-act="openAccessEdit"][data-id="${PERSON}"]`);
    await boss.click('[data-act="pickPreset"][data-v="planner"]');
    await boss.click(edit);
    if (!script) {
      assert.strictEqual(await boss.locator(view).isDisabled(), true, 'whoever edits the castle map needs the plan');
      await boss.click('[data-accfunc="editCastle"]');
      assert.strictEqual(await boss.locator(view).isDisabled(), false);
    }
    await boss.click('[data-accsure]');
    await boss.click('[data-act="saveAccess"]');
    await boss.waitForSelector('text=Access permissions saved.');
    assert.strictEqual(role(), 'planner');
    await sees('view');
  });
  await step('the staff list goes by role, highest first', async () => {
    const heads = await boss.locator('.acc-group h3').allInnerTexts();
    const order = ['Super Admin', 'State Admin', 'Alliance Admin', 'Rally Planner', 'Alliance Rep (R4)', 'Alliance Rep', 'Alliance Rep (View only)'];
    const names = heads.map(h => h.replace(/\s*\d+$/, ''));
    assert(heads.length > 1 && names[0] === 'Super Admin', heads.join());
    assert.deepStrictEqual(names, order.filter(n => names.includes(n)));
    const rows = await boss.locator('.acc-group').evaluateAll(all => all.map(g => [g.querySelector('.acc-count').textContent, String(g.querySelectorAll('.acc-item').length)]));
    rows.forEach(([said, is]) => assert.strictEqual(said, is));
  });
  await step('Add staff is a pop-up, and what was chosen is not lost by accident', async () => {
    const pop = boss.locator('#popup .acc-editor');
    await boss.click('[data-act="openAccessAdd"]');
    await pop.waitFor();
    assert.strictEqual(await boss.locator('#main .acc-editor').count(), 0);
    await boss.mouse.click(3, 3); // nothing chosen yet: a tap beside it closes it
    await pop.waitFor({ state: 'detached' });
    await boss.click('[data-act="openAccessAdd"]');
    await boss.click('#popup [data-accfunc="verify"]');
    assert(await boss.locator('#popup [data-accfunc="verify"]').evaluate(x => x === document.activeElement), 'the keyboard lost its place');
    if (shots) await boss.screenshot({ path: path.join(shots, 'add-staff.png') });
    await boss.mouse.click(3, 3);
    assert(await pop.isVisible());
    await boss.keyboard.press('Escape');
    await boss.waitForSelector('#popup >> text=These choices are not saved.');
    assert(await pop.isVisible());
    await boss.click('#popup .modal-close');
    await pop.waitFor({ state: 'detached' });
    assert.strictEqual(await boss.locator('#msg').count(), 0);
    if (shots) await boss.locator('#access').screenshot({ path: path.join(shots, 'staff-list.png') });
  });
  await step('an Alliance Admin does not get the switches', async () => {
    await boss.selectOption('[data-assumepreset]', 'alliance_admin');
    await boss.selectOption('[data-assumetags]', 'CCC');
    await boss.click('[data-act="startAssume"]');
    await boss.click('[data-act="openAccessAdd"]');
    await boss.waitForSelector('.acc-editor');
    assert.strictEqual(await boss.locator(`${view}, ${edit}`).count(), 0);
    await boss.reload();
    await boss.click('#nav [data-v="settings"]');
  });
  await step(script ? 'switches that Firebase refuses are not called saved' : 'with this Code.gs the Sheet keeps the switches, also without Firebase', async () => {
    kept.broken = true;
    await give(true, false, script ? 'The role is saved, but its switches are not. Please try again.' : undefined);
  });
  assert.deepStrictEqual(problems, []);
  await browser.close();
  server.close();
  api.close();
  console.log('Passed.');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
