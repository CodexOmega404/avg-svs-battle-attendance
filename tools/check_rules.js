#!/usr/bin/env node
/* Saves plans through firebase-plan.js with Google's own Firestore emulator and our firestore.rules: every save leaves a full copy, a plan that an older
   page saved gets its copy before it is replaced, and a save still works when the rules refuse the copies. Nothing reaches the real Firebase.
   Needs Java, and the emulator and the firebase package in a folder outside the repo:
     curl -o <folder>/firestore.jar https://storage.googleapis.com/firebase-preview-drop/emulator/cloud-firestore-emulator-v1.19.8.jar
     npm install --prefix <folder> firebase@11.4.0
   Usage: node tools/check_rules.js <folder> */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { spawn } = require('child_process');
const { createRequire } = require('module');

const ROOT = path.resolve(__dirname, '..');
const folder = path.resolve(process.argv[2] || '.');
const need = createRequire(path.join(folder, 'x.js'));
const { initializeApp } = need('firebase/app');
const store = need('firebase/firestore');
const PORT = 8123;
const PROJECT = 'demo-check';
const BATTLE = '2027-01-02';
const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
const source = fs.readFileSync(path.join(ROOT, 'firebase-plan.js'), 'utf8').replace(/^import[\s\S]*?from '[^']+';\n/gm, '');
const Core = require(path.join(ROOT, 'core.js'));
const wait = ms => new Promise(r => setTimeout(r, ms));
const plain = x => JSON.parse(JSON.stringify(x));

const setRules = async text => {
  const res = await fetch(`http://127.0.0.1:${PORT}/emulator/v1/projects/${PROJECT}:securityRules`, { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: text }] } }) });
  assert(res.ok, `the rules were not taken: ${await res.text()}`);
};
/* One admin's browser, with the real Firestore library */
function browser(uid) {
  const user = { uid, isAnonymous: true };
  const db = store.getFirestore(initializeApp({ projectId: PROJECT, apiKey: 'x' }, uid));
  store.connectFirestoreEmulator(db, '127.0.0.1', PORT, { mockUserToken: { sub: uid } });
  const given = {
    ...store, initializeApp: () => ({}), getFirestore: () => db, getAuth: () => ({ currentUser: user }), signInAnonymously: async () => ({ user }), onAuthStateChanged: (a, fn) => fn(user),
    fetch: async () => ({ ok: true, json: async () => ({ apiKey: 'x', projectId: 'x', firestoreDatabaseId: 'x' }) }), CustomEvent: class {}, window: { dispatchEvent() {}, Core: Core.api || Core },
  };
  const names = Object.keys(given).filter(k => /^[A-Za-z_$][\w$]*$/.test(k) && k !== 'default');
  new Function(...names, source)(...names.map(k => given[k]));
  return { db, plan: given.window.FirebasePlan };
}
const group = (name, more = {}) => ({
  name, ratio: '', leadRatio: '', joinerRatio: '', leadNote: '', leadHeroes: ['', '', ''], joinerHeroes: ['', '', '', ''], joinerPriority: ['', '', '', ''],
  altLabel: '', altRatio: '', altHeroes: ['', '', '', ''], altPriority: ['', '', '', ''], inspector: '', note: '', leads: [], joiners: [], ...more,
});
const full = group('Group A', { ratio: '40/30/30', leadRatio: '40/30/30', joinerPriority: ['102', '', '', ''], joinerHeroes: ['x', '', '', ''], inspector: '102', note: 'hello', leads: [{ id: '101', from: 0, to: 10, timing: 'first' }], joiners: [{ id: '102', hero: '' }] });
const by = (id, more) => ({ by: `Admin ${id}`, byId: id, tag: 'ABC', texts: {}, brief: {}, prevBrief: {}, prevGroups: [], ...more });

(async () => {
  const java = spawn('java', ['-jar', path.join(folder, 'firestore.jar'), '--host', '127.0.0.1', '--port', String(PORT)], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i += 1) { try { await fetch(`http://127.0.0.1:${PORT}/`); break; } catch (e) { await wait(500); } }
    await setRules(rules);
    const a = browser('uidA');
    const b = browser('uidB');
    await Promise.all([a, b].map(x => x.plan.connect()));
    let logs = [];
    let now = null;
    const stop = a.plan.subscribe(BATTLE, { onPlan: p => { now = p; }, onLogs: l => { logs = l; } });
    b.plan.subscribe(BATTLE, {});
    const until = async (test, what) => { for (let i = 0; i < 50; i += 1) { if (test()) return; await wait(100); } assert.fail(what); };

    /* The first save, then one that empties the group: the first plan comes back whole */
    const brief = { extraLeads: 'one', pets: 'two', plans: 'three' };
    let out = await a.plan.savePlan(BATTLE, by('1', { expectedRev: 0, groups: [full], texts: { 103: 'own words' }, brief }));
    assert(out.kept && out.rev === 1);
    out = await b.plan.savePlan(BATTLE, by('2', { expectedRev: 1, prevGroups: [full], groups: [group('Group A')] }));
    assert(out.kept && out.rev === 2);
    await until(() => logs.length === 2 && now.rev === 2, 'the edit log does not show both saves');
    const first = await a.plan.getCopy(logs[1].id);
    assert.deepStrictEqual(plain(first), { groups: [full], texts: { 103: 'own words' }, brief });
    assert.deepStrictEqual(plain((await a.plan.getCopy(logs[0].id)).groups), [group('Group A')]);

    /* Bringing it back is a save of its own, with its own line */
    out = await a.plan.savePlan(BATTLE, by('1', { expectedRev: 2, prevGroups: now.groups, groups: first.groups, texts: first.texts, brief: first.brief, note: 'Brought back' }));
    await until(() => logs.length === 3 && now.rev === 3, 'the plan did not come back');
    assert.deepStrictEqual([plain(now.groups), now.texts, logs[0].changes[0]], [[full], { 103: 'own words' }, 'Brought back']);

    /* Somebody was faster */
    await assert.rejects(b.plan.savePlan(BATTLE, by('2', { expectedRev: 2, groups: [] })), e => e.code === 'changed' && e.remote.rev === 3 && e.remote.by === 'Admin 1');

    /* One player at a time from the Roster */
    const cell = { leads: [], joins: [{ g: 'Group A', hero: '' }], text: '' };
    out = await b.plan.assignCells(BATTLE, { changes: [{ id: '104', was: Core.EMPTY, to: cell }], by: 'Admin 2', byId: '2', tag: 'ABC' });
    assert(out.kept && !out.missed.length && out.plan.rev === 4);
    await until(() => logs.length === 4, 'the Roster change is not in the log');
    assert.deepStrictEqual((await a.plan.getCopy(logs[0].id)).groups[0].joiners.map(j => j.id), ['102', '104']);

    /* An older page saves without a copy. The next save keeps what it is about to replace. */
    const old = `${Date.now()}_older1`;
    const batch = store.writeBatch(a.db);
    batch.update(store.doc(a.db, 'rally_plans', BATTLE), { rev: 5, groups: [group('By an older page', { note: 'keep me' })], texts: {}, brief: {}, updatedBy: 'Admin 9', updatedById: '9', updatedByUid: 'uidA', updatedByTag: '', updatedAt: store.serverTimestamp() });
    batch.set(store.doc(a.db, 'rally_plans', BATTLE, 'logs', old), { battleId: BATTLE, rev: 5, byUid: 'uidA', byId: '9', by: 'Admin 9', tag: '', changes: ['x'], createdAt: store.serverTimestamp() });
    await batch.commit();
    await until(() => logs.length === 5 && now.rev === 5, 'the older save is not in the log');
    assert.strictEqual(await a.plan.getCopy(old), null);
    await wait(300);
    out = await a.plan.savePlan(BATTLE, by('1', { expectedRev: 5, groups: [] }));
    assert(out.kept);
    assert.strictEqual((await a.plan.getCopy(old)).groups[0].note, 'keep me');

    /* A copy that somebody changed is not brought back */
    await until(() => logs.length === 6, 'six saves');
    await store.updateDoc(store.doc(b.db, 'rally_plans', old), { rev: 2, groups: [], updatedByUid: 'uidB', updatedAt: store.serverTimestamp() });
    await assert.rejects(a.plan.getCopy(old), e => e.code === 'altered');

    /* The largest plan that fits still saves */
    const ids = n => Array.from({ length: n }, (x, i) => String(100000000 + i));
    const big = Array.from({ length: 20 }, (x, i) => group(`Group ${i}`, { note: 'n'.repeat(200), leads: ids(10).map(id => ({ id, from: 0, to: 10, timing: 't'.repeat(40) })), joiners: ids(60).map(id => ({ id, hero: 'h'.repeat(40) })) }));
    out = await a.plan.savePlan(BATTLE, by('1', { expectedRev: 6, groups: big, texts: Object.fromEntries(ids(500).map(id => [id, 'w'.repeat(60)])) }));
    assert(out.kept);
    await until(() => logs.length === 7, 'the largest plan');
    assert.strictEqual(logs[0].changes.length, 20);
    assert(/^And \d+ more changes$/.test(logs[0].changes[19]));
    assert.strictEqual((await a.plan.getCopy(logs[0].id)).groups.length, 20);

    /* More than 40 lines: the rest can be asked for */
    for (let i = 0; i < 38; i += 1) await a.plan.savePlan(BATTLE, by('1', { expectedRev: 7 + i, groups: [group(`Save ${i}`)] }));
    await until(() => logs.length === 40 && now.rev === 45, 'forty lines');
    const older = await a.plan.olderLogs(BATTLE, logs[39].id);
    assert.deepStrictEqual(older.map(l => l.rev), [5, 4, 3, 2, 1]);

    /* Published rules that refuse the copies must not stop the plan itself */
    await setRules(rules.replace('allow create: if isSignedIn()\n        && isValidId(battleId)\n        && isValidRallyPlan', 'allow create: if isSignedIn() && battleId.size() == 10\n        && isValidId(battleId)\n        && isValidRallyPlan'));
    out = await a.plan.savePlan(BATTLE, by('1', { expectedRev: 45, groups: [full] }));
    assert(out.kept === false && out.rev === 46, 'the plan is not saved when the rules refuse its copy');
    await until(() => now.rev === 46, 'the plan without a copy');
    out = await b.plan.assignCells(BATTLE, { changes: [{ id: '104', was: Core.EMPTY, to: cell }], by: 'Admin 2', byId: '2', tag: 'ABC' });
    assert(out.kept === false && out.plan.rev === 47 && !out.missed.length);
    stop();
    console.log('Passed.');
  } finally { java.kill(); }
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
