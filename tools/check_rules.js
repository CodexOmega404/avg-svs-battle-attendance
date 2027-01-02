#!/usr/bin/env node
/* Saves plans through firebase-plan.js with Google's own Firestore emulator and our firestore.rules: every save leaves a full copy, a plan that an older
   page saved gets its copy before it is replaced, and a save still works when the rules refuse the copies. Nothing reaches the real Firebase.
   Needs Java, and the emulator and the firebase package in a folder outside the repo:
     curl -o <folder>/firestore.jar https://storage.googleapis.com/firebase-preview-drop/emulator/cloud-firestore-emulator-v1.19.8.jar
     npm install --prefix <folder> firebase@11.4.0
   Then everything that the rules have to refuse: visitors without a pass, passes that are out of date, staff who may only look, other people's names.
   Usage: node tools/check_rules.js <folder> [older rules]   (with the rules from before there were passes: the page signs in without a name there, as it
   does while the script has no key, and only the saving is checked) */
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
const older = process.argv[3];
const rules = fs.readFileSync(older ? path.resolve(older) : path.join(ROOT, 'firestore.rules'), 'utf8');
const source = fs.readFileSync(path.join(ROOT, 'firebase-plan.js'), 'utf8').replace(/^import[\s\S]*?from '[^']+';\n/gm, '');
const Core = require(path.join(ROOT, 'core.js'));
const wait = ms => new Promise(r => setTimeout(r, ms));
const plain = x => JSON.parse(JSON.stringify(x));

const setRules = async text => {
  const res = await fetch(`http://127.0.0.1:${PORT}/emulator/v1/projects/${PROJECT}:securityRules`, { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: text }] } }) });
  assert(res.ok, `the rules were not taken: ${await res.text()}`);
};
/* What the script says in a pass (backend/Code.gs, firebasePass_) */
const says = (id, more) => ({ until: Date.now() + 2 * 3600000, plan: 'edit', logs: false, name: `Admin ${id}`, tag: 'ABC', ...more });
let apps = 0;
/* The Firestore library as somebody with this sign-in has it. Without a pass it is a visitor's. */
function reach(uid, svs, signedIn = Date.now()) {
  const db = store.getFirestore(initializeApp({ projectId: PROJECT, apiKey: 'x' }, `app${apps += 1}`));
  store.connectFirestoreEmulator(db, '127.0.0.1', PORT, uid ? { mockUserToken: { sub: uid, auth_time: Math.floor(signedIn / 1000), ...(svs ? { svs } : {}) } } : {});
  return db;
}
/* One admin's browser, with the real Firestore library */
function browser(id) {
  const svs = older ? null : says(id);
  const user = { uid: id, isAnonymous: !!older, getIdTokenResult: async () => ({ claims: { svs } }) };
  const db = reach(id, svs);
  const given = {
    ...store, initializeApp: () => ({}), deleteApp: async () => {}, getFirestore: () => db, initializeAuth: () => ({ currentUser: user }), browserSessionPersistence: {}, inMemoryPersistence: {},
    signInAnonymously: async () => ({ user }), signInWithCustomToken: async () => ({ user }), signOut: async () => {}, onAuthStateChanged: (a, fn) => fn(user),
    fetch: async () => ({ ok: true, json: async () => ({ apiKey: 'x', projectId: 'x', firestoreDatabaseId: 'x' }) }), CustomEvent: class {}, window: { dispatchEvent() {}, Core: Core.api || Core }, document: { addEventListener() {} },
  };
  const names = Object.keys(given).filter(k => /^[A-Za-z_$][\w$]*$/.test(k) && k !== 'default');
  new Function(...names, source)(...names.map(k => given[k]));
  given.window.setInterval = () => {};
  given.window.FirebasePlan.usePasses({ on: () => !older, who: () => id, get: async () => ({ pass: 'x', hours: 2 }) });
  return { db, plan: given.window.FirebasePlan };
}
const group = (name, more = {}) => ({
  name, ratio: '', leadRatio: '', joinerRatio: '', leadNote: '', leadHeroes: ['', '', ''], joinerHeroes: ['', '', '', ''], joinerPriority: ['', '', '', ''],
  altLabel: '', altRatio: '', altHeroes: ['', '', '', ''], altPriority: ['', '', '', ''], inspector: '', note: '', leads: [], joiners: [], ...more,
});
const full = group('Group A', { ratio: '40/30/30', leadRatio: '40/30/30', joinerPriority: ['102', '', '', ''], joinerHeroes: ['x', '', '', ''], inspector: '102', note: 'hello', leads: [{ id: '101', from: 0, to: 10, timing: 'first' }], joiners: [{ id: '102', hero: '' }] });
const by = (id, more) => ({ by: `Admin ${id}`, byId: id, tag: 'ABC', texts: {}, brief: {}, prevBrief: {}, prevGroups: [], ...more });

/* Who gets in where. Each line: what, who, and whether it has to work. */
async function refusals(admin) {
  const { doc, collection, query, orderBy, limit, where, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp } = store;
  const at = () => serverTimestamp();
  /* What an outsider or an older page left behind before these rules: written past the rules, as Google's own console does */
  const field = v => (typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : { integerValue: String(v) });
  const plant = async (where_, data) => {
    const res = await fetch(`http://127.0.0.1:${PORT}/v1/projects/${PROJECT}/databases/(default)/documents/${where_}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, field(v)])) }) });
    assert(res.ok, await res.text());
  };
  await plant(`battle_extras/${BATTLE}/members/100000001`, { battleId: BATTLE, accountId: '100000001', autoHelp: 'yes' });
  await plant('staff_access/1', { accountId: '1', role: 'admin' });
  await plant(`rally_plans/${BATTLE}/presence/oldvisitor`, { uid: 'oldvisitor', name: 'Old page' });
  const now = Date.now();
  const people = {
    'nobody signed in': reach(''),
    'a visitor without a pass': reach('visitor'),
    'a pass that has ended': reach('1', says('1', { until: now - 1000 })),
    'a pass made to last for years, four hours later': reach('1', says('1', { until: now + 50 * 365 * 86400000 }), now - 4 * 3600000),
    'a pass without an end': reach('1', { plan: 'edit', logs: true, name: 'Admin 1', tag: 'ABC' }),
    'a pass whose end is a text': reach('1', says('1', { until: String(now + 9e6) })),
    'a pass that says nothing of the plan': reach('5', says('5', { plan: '' })),
    'a made-up right': reach('5', says('5', { plan: 'all' })),
    'somebody who sees the Logs alone': reach('6', says('6', { plan: '', logs: true })),
    'a viewer': reach('7', says('7', { plan: 'view' })),
    'an editor': reach('8', says('8')),
    'an editor with rare signs': reach('9', says('9', { name: '༺Frost_Fox༻ 『ꜱɴᴏᴡʏ』 ❄️🦊', tag: 'ÄÖ1' })),
  };
  const NONE = Object.keys(people).slice(0, 6);
  const planRef = db => doc(db, 'rally_plans', BATTLE);
  const revNow = async () => (await getDoc(planRef(admin))).data().rev;
  const mine = (who, more) => { const s = who === 'an editor with rare signs' ? ['9', '༺Frost_Fox༻ 『ꜱɴᴏᴡʏ』 ❄️🦊', 'ÄÖ1'] : who === 'a viewer' ? ['7', 'Admin 7', 'ABC'] : who === 'an editor' ? ['8', 'Admin 8', 'ABC'] : who === 'somebody who sees the Logs alone' ? ['6', 'Admin 6', 'ABC'] : who.startsWith('a pass that says') || who === 'a made-up right' ? ['5', 'Admin 5', 'ABC'] : who === 'a visitor without a pass' ? ['visitor', 'Admin 1', 'ABC'] : ['1', 'Admin 1', 'ABC']; return { uid: s[0], id: s[0], name: s[1], tag: s[2], ...more }; };
  const change = (m, rev, more) => ({ rev, groups: [], texts: {}, brief: {}, updatedBy: m.name, updatedById: m.id, updatedByUid: m.uid, updatedByTag: m.tag, updatedAt: at(), ...more });
  const fresh = (m, id, more) => ({ battleId: id, ...change(m, 1), createdAt: at(), ...more });
  const line = (m, rev, more) => ({ battleId: BATTLE, rev, byUid: m.uid, byId: m.id, by: m.name, tag: m.tag, changes: ['x'], createdAt: at(), ...more });
  const here = (m, more) => ({ uid: m.uid, accountId: m.id, battleId: BATTLE, name: m.name, tag: m.tag, view: 'plan', editing: false, heartbeatMs: Date.now(), updatedAt: at(), ...more });
  let id = 0;
  const copyId = () => `${1800000000000 + (id += 1)}_abc123`;
  let count = 0;
  const check = async (what, who, works, job) => {
    count += 1;
    let code = '';
    try { await job(people[who], mine(who)); } catch (e) { code = e.code || e.message; }
    assert.strictEqual(code, works ? '' : 'permission-denied', `${who}: ${what} ${works ? 'has to work' : 'has to be refused'}, and it says "${code || 'done'}"`);
  };
  const each = async (what, allowed, job) => { for (const who of Object.keys(people)) await check(what, who, allowed.includes(who), job); };
  const SEE = ['a viewer', 'an editor', 'an editor with rare signs'];
  const EDIT = SEE.slice(1);
  const LOGS = ['somebody who sees the Logs alone', ...SEE];
  const STAFF = Object.keys(people).filter(w => !NONE.includes(w));
  /* A line of the log that has its copy. The newest save was made without one. */
  let aCopy = '';
  for (const l of (await getDocs(query(collection(admin, 'rally_plans', BATTLE, 'logs'), orderBy('createdAt', 'desc'), limit(40)))).docs) if (!aCopy && (await getDoc(doc(admin, 'rally_plans', l.id))).exists()) aCopy = l.id;
  assert(aCopy, 'no save left a copy');

  await each('reading the plan', SEE, db => getDoc(planRef(db)));
  await each('reading a battle without a plan', SEE, db => getDoc(doc(db, 'rally_plans', '2027-01-30')));
  await each('reading a copy', SEE, db => getDoc(doc(db, 'rally_plans', aCopy)));
  await each('listing all plans', [], db => getDocs(collection(db, 'rally_plans')));
  await each('who is on the plan', SEE, db => getDocs(query(collection(db, 'rally_plans', BATTLE, 'presence'), limit(30))));
  await each('the edit log', LOGS, db => getDocs(query(collection(db, 'rally_plans', BATTLE, 'logs'), orderBy('createdAt', 'desc'), limit(300))));
  await each('one line of it', LOGS, db => getDoc(doc(db, 'rally_plans', BATTLE, 'logs', aCopy)));
  await each('changing the plan', EDIT, async (db, m) => updateDoc(planRef(db), change(m, await revNow() + 1)));
  await each('a first plan for a battle', EDIT, (db, m) => setDoc(doc(db, 'rally_plans', `2028-01-0${m.uid}`.slice(0, 10)), fresh(m, `2028-01-0${m.uid}`.slice(0, 10))));
  await each('adding a copy', EDIT, (db, m) => { const c = copyId(); return setDoc(doc(db, 'rally_plans', c), fresh(m, c)); });
  await each('changing a copy', [], (db, m) => updateDoc(doc(db, 'rally_plans', aCopy), change(m, 2)));
  await each('adding a line to the log', EDIT, async (db, m) => setDoc(doc(db, 'rally_plans', BATTLE, 'logs', copyId()), line(m, await revNow())));
  await each('changing a line of the log', [], db => updateDoc(doc(db, 'rally_plans', BATTLE, 'logs', aCopy), { changes: ['y'] }));
  await each('deleting a line of the log', [], db => deleteDoc(doc(db, 'rally_plans', BATTLE, 'logs', aCopy)));
  await each('deleting the plan', [], db => deleteDoc(planRef(db)));
  await each('deleting a copy', [], db => deleteDoc(doc(db, 'rally_plans', aCopy)));
  await each('saying that one is here', EDIT, (db, m) => setDoc(doc(db, 'rally_plans', BATTLE, 'presence', m.uid), here(m)));
  await each('saying it again', EDIT, (db, m) => setDoc(doc(db, 'rally_plans', BATTLE, 'presence', m.uid), here(m, { editing: true })));
  await each('taking back that one is here', STAFF, (db, m) => deleteDoc(doc(db, 'rally_plans', BATTLE, 'presence', m.uid)));
  await each('removing somebody else from the plan', [], db => deleteDoc(doc(db, 'rally_plans', BATTLE, 'presence', 'oldvisitor')));
  await each('the earlier Auto-Help answers', STAFF, db => getDocs(query(collection(db, 'battle_extras', BATTLE, 'members'), where('battleId', '==', BATTLE), limit(500))));
  await each('changing an Auto-Help answer', [], (db, m) => updateDoc(doc(db, 'battle_extras', BATTLE, 'members', '100000001'), { autoHelp: 'no', updatedByUid: m.uid, updatedAt: at() }));
  await each('reading the copy of the roles', [], db => getDoc(doc(db, 'staff_access', '1')));
  await each('listing it', [], db => getDocs(query(collection(db, 'staff_access'), where('role', 'in', ['rep', 'planner', 'admin']), limit(200))));
  await each('giving oneself a role there', [], (db, m) => setDoc(doc(db, 'staff_access', m.uid), { accountId: m.uid, role: 'admin', roleTag: '', updatedBy: m.name, updatedById: m.id, updatedByUid: m.uid, createdAt: at(), updatedAt: at() }));
  await each('anything else', [], db => getDoc(doc(db, 'test', 'connection')));
  await each('writing anything else', [], db => setDoc(doc(db, 'other', 'x'), { a: 1 }));

  /* The live battle board: whoever sees the plan may watch, whoever edits it may enter. Nothing is ever erased. */
  const spotOn = (db, id, b = BATTLE) => doc(db, 'battle_boards', b, 'items', id);
  const item = (m, more) => ({ k: 'rally', gone: false, by: m.name, byId: m.uid, byTag: m.tag, savedAt: at(), name: 'Otter', tag: 'DAZ', pid: '100000001', foe: false, start: now, len: 300, march: 36, ...more });
  const desk = (m, more) => ({ uid: m.uid, name: m.name, tag: m.tag, page: 'battle', on: 'add', sets: '', n: 0, beat: Date.now(), savedAt: at(), ...more });
  const deskOf = (db, who) => doc(db, 'battle_boards', BATTLE, 'desks', who);
  people['somebody for the castle map alone'] = reach('10', says('10', { plan: '', castle: 'edit' }));
  people['somebody who sees the castle map alone'] = reach('11', says('11', { plan: '', castle: 'view' }));
  const names = mine;
  const own = who => (who === 'somebody for the castle map alone' ? { uid: '10', id: '10', name: 'Admin 10', tag: 'ABC' } : who === 'somebody who sees the castle map alone' ? { uid: '11', id: '11', name: 'Admin 11', tag: 'ABC' } : names(who));
  const all = async (what, allowed, job) => { for (const who of Object.keys(people)) await check(what, who, allowed.includes(who), db => job(db, own(who))); };
  const MAP = ['somebody for the castle map alone', 'somebody who sees the castle map alone']; // passes that the script doesn't give: they open nothing
  await all('putting a rally on the board', EDIT, (db, m) => setDoc(spotOn(db, `r_${m.uid}`), item(m)));
  await all('changing a rally of somebody else', EDIT, (db, m) => setDoc(spotOn(db, 'r_8'), { march: 40, gone: false, by: m.name, byId: m.uid, byTag: m.tag, savedAt: at() }, { merge: true }));
  await all('watching the board', SEE, db => getDocs(collection(db, 'battle_boards', BATTLE, 'items')));
  await all('reading one rally', SEE, db => getDoc(spotOn(db, 'r_8')));
  await all('listing the boards', [], db => getDocs(collection(db, 'battle_boards')));
  await all('writing beside the board', [], (db, m) => setDoc(doc(db, 'battle_boards', BATTLE), item(m)));
  await all('a board for something that is no battle', [], (db, m) => setDoc(spotOn(db, 'r_1', 'test'), item(m)));
  await all('erasing a rally', [], db => deleteDoc(spotOn(db, 'r_8')));
  await all('saying what one does', EDIT, (db, m) => setDoc(deskOf(db, m.uid || 'x'), desk(m)));
  await all('news of the castle map', EDIT, (db, m) => setDoc(deskOf(db, m.uid || 'x'), desk(m, { page: 'castle', sets: '[]', n: 1 })));
  await all('seeing who is there', SEE, db => getDocs(query(collection(db, 'battle_boards', BATTLE, 'desks'), limit(40))));
  await all('news in the name of somebody else', [], (db, m) => setDoc(deskOf(db, '8x'), desk(m)));
  await all('taking away the desk of somebody else', [], db => deleteDoc(deskOf(db, 'another')));
  MAP.forEach(w => { delete people[w]; });
  const X = 'an editor';
  const field_ = async (what, works, more) => check(`a rally with ${what}`, X, works, (db, m) => setDoc(spotOn(db, `t_${(id += 1)}`), item(m, more)));
  for (const k of ['hold', 'total', 'lead', 'set', 'room']) await check(`an item of the kind ${k}`, X, true, (db, m) => setDoc(spotOn(db, `k_${k}`), item(m, { k })));
  await check('another kind afterwards', X, false, (db, m) => setDoc(spotOn(db, 'k_hold'), item(m, { k: 'rally' })));
  await field_('every field that fits', true, { solo: true, wave: 'DAZ Wave 2', end: 'held', endAt: now, at: now, us: 0, them: 18000, usTag: 'BLS', foeTag: 'VIP', off: 40, pet: 34, petEnd: now, late: -2, spot: '604,592', okAt: now, est: true, join: 9, main: true, need: 3, needUs: 2 });
  for (const [what, more] of [['an unknown kind', { k: 'other' }], ['an unknown field', { more: 1 }], ['the name of somebody else', { by: 'Admin 1' }], ['the ID of somebody else', { byId: '1' }], ['another alliance behind the name', { byTag: 'XYZ' }], ['an own time', { savedAt: new Date(0) }],
    ['a name that is too long', { name: 'x'.repeat(61) }], ['a number for a name', { name: 5 }], ['a march of no seconds', { march: 0 }], ['a march of hours', { march: 3601 }], ['half a second', { march: 30.5 }], ['a text for a number', { start: 'now' }], ['a list for a flag', { foe: [] }], ['too much time held', { us: 20001 }], ['a whole map inside', { wave: { a: 1 } }]]) await field_(what, false, more);
  for (const [what, more] of [['too many changes', { sets: 'x'.repeat(6001) }], ['another page', { page: 'plan' }], ['an unknown field', { more: 1 }], ['another name', { name: 'Admin 1' }], ['a list instead of a text', { sets: [] }]]) await check(`a desk with ${what}`, X, false, (db, m) => setDoc(deskOf(db, m.uid), desk(m, more)));

  /* An editor can't write under another name, skip a version, or put in what doesn't belong there */
  const E = 'an editor';
  const other = [['id', { id: '1' }], ['name', { name: 'Admin 1' }], ['alliance', { tag: 'XYZ' }], ['sign-in', { uid: '1' }]];
  for (const [what, m2] of other) {
    await check(`a plan with another ${what}`, E, false, async (db, m) => updateDoc(planRef(db), change({ ...m, ...m2 }, await revNow() + 1)));
    await check(`a first plan with another ${what}`, E, false, (db, m) => setDoc(doc(db, 'rally_plans', '2028-02-02'), fresh({ ...m, ...m2 }, '2028-02-02')));
    await check(`a line with another ${what}`, E, false, async (db, m) => setDoc(doc(db, 'rally_plans', BATTLE, 'logs', copyId()), line({ ...m, ...m2 }, await revNow())));
    await check(`being here with another ${what}`, E, false, (db, m) => setDoc(doc(db, 'rally_plans', BATTLE, 'presence', m.uid), here({ ...m, ...m2 })));
  }
  const rev = await revNow();
  const BAD = [['a version that is not the next', { rev: rev + 2 }], ['the same version again', { rev }], ['too many groups', { groups: Array(21).fill({}) }], ['an unknown field', { more: 1 }], ['an own time', { updatedAt: new Date(0) }], ['another battle', { battleId: '2027-01-30' }], ['another beginning', { createdAt: at() }], ['a brief that is too long', { brief: { plans: 'x'.repeat(801) } }]];
  for (const [what, more] of BAD) await check(`a plan with ${what}`, E, false, (db, m) => updateDoc(planRef(db), change(m, rev + 1, more)));
  await check('a copy that starts with a later version', E, false, (db, m) => { const c = copyId(); return setDoc(doc(db, 'rally_plans', c), fresh(m, c, { rev: 5 })); });
  await check('a copy under another name than its own', E, false, (db, m) => setDoc(doc(db, 'rally_plans', copyId()), fresh(m, 'else')));
  await check('a log for a battle without a plan', E, false, (db, m) => setDoc(doc(db, 'rally_plans', '2027-03-27', 'logs', copyId()), line(m, 1, { battleId: '2027-03-27' })));
  await check('a place on the plan for somebody else', E, false, (db, m) => setDoc(doc(db, 'rally_plans', BATTLE, 'presence', '7'), here(m)));
  await check('a whole save at once', E, true, async (db, m) => {
    const b = writeBatch(db);
    const c = copyId();
    b.update(planRef(db), change(m, rev + 1));
    b.set(doc(db, 'rally_plans', c), fresh(m, c));
    b.set(doc(db, 'rally_plans', BATTLE, 'logs', c), line(m, rev + 1));
    b.set(doc(db, 'rally_plans', BATTLE, 'presence', m.uid), here(m));
    return b.commit();
  });
  await check('a save whose log line is not their own', E, false, async (db, m) => {
    const b = writeBatch(db);
    b.update(planRef(db), change(m, rev + 2));
    b.set(doc(db, 'rally_plans', BATTLE, 'logs', copyId()), line({ ...m, id: '1' }, rev + 2));
    return b.commit();
  });
  assert.strictEqual(await revNow(), rev + 1, 'a refused save left something behind');
  return count;
}

(async () => {
  const java = spawn('java', ['-jar', path.join(folder, 'firestore.jar'), '--host', '127.0.0.1', '--port', String(PORT)], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i += 1) { try { await fetch(`http://127.0.0.1:${PORT}/`); break; } catch (e) { await wait(500); } }
    await setRules(rules);
    const a = browser('1');
    const b = browser('2');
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
    batch.update(store.doc(a.db, 'rally_plans', BATTLE), { rev: 5, groups: [group('By an older page', { note: 'keep me' })], texts: {}, brief: {}, updatedBy: 'Admin 1', updatedById: '1', updatedByUid: '1', updatedByTag: 'ABC', updatedAt: store.serverTimestamp() });
    batch.set(store.doc(a.db, 'rally_plans', BATTLE, 'logs', old), { battleId: BATTLE, rev: 5, byUid: '1', byId: '1', by: 'Admin 1', tag: 'ABC', changes: ['x'], createdAt: store.serverTimestamp() });
    await batch.commit();
    await until(() => logs.length === 5 && now.rev === 5, 'the older save is not in the log');
    assert.strictEqual(await a.plan.getCopy(old), null);
    await wait(300);
    out = await b.plan.savePlan(BATTLE, by('2', { expectedRev: 5, groups: [] })); // by the other admin: the copy still says who saved that version
    assert(out.kept);
    assert.strictEqual((await a.plan.getCopy(old)).groups[0].note, 'keep me');
    assert.strictEqual((await store.getDoc(store.doc(a.db, 'rally_plans', old))).data().updatedBy, 'Admin 1');

    /* A copy can't be changed. Where older rules allowed it, it is not brought back. */
    await until(() => logs.length === 6, 'six saves');
    const change = store.updateDoc(store.doc(b.db, 'rally_plans', old), { rev: 2, groups: [], updatedByUid: '2', updatedAt: store.serverTimestamp() });
    if (older) { await change; await assert.rejects(a.plan.getCopy(old), e => e.code === 'altered'); } else {
      await assert.rejects(change, e => e.code === 'permission-denied');
      assert.strictEqual((await a.plan.getCopy(old)).groups[0].note, 'keep me');
    }

    /* The live battle board: two admins change different fields of one rally at once, and both changes stay. null takes a field away. */
    if (!older) {
      const seen = { a: [], b: [] };
      a.plan.followBoard(BATTLE, { items: l => { seen.a = l; } });
      b.plan.followBoard(BATTLE, { items: l => { seen.b = l; } });
      await a.plan.saveBoard(BATTLE, [{ id: 'r1', k: 'rally', name: 'Frost', tag: 'VIP', foe: true, start: 1798904000000, len: 300, march: 40 }, { id: 'h1', k: 'hold', tag: 'BLS', foe: false, at: 1798900000000 }]);
      await until(() => seen.b.length === 2, 'the other admin does not see the rally');
      await Promise.all([a.plan.saveBoard(BATTLE, [{ id: 'r1', march: 44 }]), b.plan.saveBoard(BATTLE, [{ id: 'r1', wave: 'x', name: 'Frostbite' }])]);
      const one = l => l.find(x => x.id === 'r1') || {};
      await until(() => [seen.a, seen.b].every(l => one(l).march === 44 && one(l).name === 'Frostbite'), 'two changes at once: one got lost');
      assert(one(seen.a).savedAt > 1e12);
      await b.plan.saveBoard(BATTLE, [{ id: 'r1', wave: null }]);
      await until(() => one(seen.a).wave === undefined && one(seen.a).name === 'Frostbite', 'a field that was taken away');
      let desks = [];
      a.plan.followDesks(BATTLE, l => { desks = l; });
      await b.plan.saveDesk(BATTLE, { page: 'castle', on: '', sets: '[[]]', n: 3 });
      await until(() => desks.length === 1 && desks[0].name === 'Admin 2' && desks[0].n === 3, 'what the other admin does');
      await b.plan.clearDesk(BATTLE);
      await until(() => !desks.length, 'somebody who has left is still there');
    }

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
    const earlier = await a.plan.olderLogs(BATTLE, logs[39].id);
    assert.deepStrictEqual(earlier.map(l => l.rev), [5, 4, 3, 2, 1]);

    /* Published rules that refuse the copies must not stop the plan itself */
    const picky = rules.replace(/(allow create: if \w+\(\))(\n        && isValidId\(battleId\)\n        && isValidRallyPlan)/, '$1 && battleId.size() == 10$2');
    assert.notStrictEqual(picky, rules);
    await setRules(picky);
    out = await a.plan.savePlan(BATTLE, by('1', { expectedRev: 45, groups: [full] }));
    assert(out.kept === false && out.rev === 46, 'the plan is not saved when the rules refuse its copy');
    await until(() => now.rev === 46, 'the plan without a copy');
    out = await b.plan.assignCells(BATTLE, { changes: [{ id: '104', was: Core.EMPTY, to: cell }], by: 'Admin 2', byId: '2', tag: 'ABC' });
    assert(out.kept === false && out.plan.rev === 47 && !out.missed.length);
    stop();
    if (older) { console.log('Passed: saving with the older rules.'); return; }
    await setRules(rules);
    const tries = await refusals(a.db);
    console.log(`Passed: saving, and ${tries} tries that had to be let through or refused.`);
  } finally { java.kill(); }
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
