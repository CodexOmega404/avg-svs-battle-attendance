#!/usr/bin/env node
/* Saves a Rally Plan through firebase-plan.js with stand-ins for Firebase, changing one field at a time, so that no change can make the
   save itself fail. Real Firebase and firestore.rules are not part of this. Usage: node tools/check_firebase.js */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'firebase-plan.js'), 'utf8').replace(/^import[\s\S]*?from '[^']+';\n/gm, '');
assert(!/^import /m.test(source), 'an import is left');

let written = [];
let refuse = false; // the published rules don't take the copies
const user = { uid: 'u1', isAnonymous: true };
const fake = {
  initializeApp: () => ({}),
  initializeAuth: () => ({ currentUser: user }),
  browserSessionPersistence: {},
  signInAnonymously: async () => ({ user }),
  onAuthStateChanged: (auth, fn) => fn(user),
  getFirestore: () => ({}),
  doc: (db, ...parts) => parts.join('/'),
  getDocFromServer: async () => ({ exists: () => false }),
  serverTimestamp: () => 'now',
  runTransaction: async (db, job) => {
    const list = [];
    const put = (ref, data) => { if (refuse && /^rally_plans\/[^/]{11,}$/.test(ref)) throw Object.assign(new Error('refused'), { code: 'permission-denied' }); list.push([ref, data]); };
    const out = await job({ get: async ref => ({ exists: () => ref === 'rally_plans/2027-01-02', data: () => ({ rev: 3, groups: [] }) }), set: put, update: put });
    written = list;
    return out;
  },
  fetch: async () => ({ ok: true, json: async () => ({ apiKey: 'x', projectId: 'x', firestoreDatabaseId: 'x' }) }),
  CustomEvent: class {},
  window: { dispatchEvent: () => {} },
};
new Function(...Object.keys(fake), source)(...Object.values(fake));
const plan = fake.window.FirebasePlan;

const group = () => ({
  name: 'Group A', leadNote: '', leadRatio: '', joinerRatio: '', leadHeroes: ['', '', ''], joinerHeroes: ['', '', '', ''], joinerPriority: ['', '', '', ''],
  altLabel: '', altRatio: '', altHeroes: ['', '', '', ''], altPriority: ['', '', '', ''], inspector: '', note: '', leads: [], joiners: [],
});
const names = new Map([['101', 'Made Up One'], ['102', 'Made Up Two']]);
async function save(before, after, prevBrief = {}, brief = {}) {
  written = [];
  await plan.savePlan('2027-01-02', { expectedRev: 3, prevGroups: before, groups: after, texts: {}, prevBrief, brief, by: 'Admin', byId: '1', tag: 'ABC', namesMap: names });
  const at = ref => (written.find(([r]) => r === ref || (ref.endsWith('/') && r.startsWith(ref))) || [])[1];
  return { saved: at('rally_plans/2027-01-02'), changes: at('rally_plans/2027-01-02/logs/').changes };
}

(async () => {
  const fields = {
    name: 'Group B', leadNote: 'first', leadRatio: '50/20/30', joinerRatio: '40/4/56', leadHeroes: ['x', '', ''], joinerHeroes: ['x', '', '', ''],
    joinerPriority: ['101', '', '', ''], altLabel: 'PLAN C', altRatio: '40/10/50', altHeroes: ['x', '', '', ''], altPriority: ['101', '', '', ''],
    inspector: '101', note: 'hello', leads: [{ id: '101', from: 0, to: 10 }], joiners: [{ id: '102' }],
  };
  for (const [key, value] of Object.entries(fields)) {
    for (const [a, b] of [[group(), { ...group(), [key]: value }], [{ ...group(), [key]: value }, group()]]) {
      const { saved, changes } = await save([a], [b]);
      assert.strictEqual(saved.rev, 4, key);
      assert.deepStrictEqual(JSON.parse(JSON.stringify(saved.groups[0][key])), JSON.parse(JSON.stringify((await save([], [b])).saved.groups[0][key])), key);
      assert(changes.length && changes[0] !== 'Saved rally plan', `${key}: the edit log does not say what changed`);
    }
  }
  /* Every save leaves a copy of all that was saved, under the id of its line in the edit log. Without it, the plan is saved all the same. */
  const everything = Object.assign(group(), fields, { name: 'Group A' });
  const { saved: whole } = await save([], [everything]);
  const line = written.find(([r]) => r.includes('/logs/'))[0].split('/').pop();
  const copy = written.find(([r]) => r === `rally_plans/${line}`)[1];
  assert.deepStrictEqual([copy.groups, copy.rev, copy.battleId, line.length <= 20], [whole.groups, 1, line, true]);
  refuse = true;
  assert.strictEqual((await save([], [everything])).saved.rev, 4);
  assert(!written.some(([r]) => /^rally_plans\/[^/]{11,}$/.test(r)));
  refuse = false;
  const pick = async (from, to) => (await save([{ ...group(), inspector: from }], [{ ...group(), inspector: to }])).changes;
  assert.deepStrictEqual(await pick('', '101'), ['Group A: Inspector Made Up One']);
  assert.deepStrictEqual(await pick('101', '102'), ['Group A: Inspector Made Up Two']);
  assert.deepStrictEqual(await pick('101', ''), ['Group A: Inspector cleared']);
  assert.deepStrictEqual(await pick('', '999'), ['Group A: Inspector 999']);
  /* A lead who takes over later is a timing, so it has to come back as it was */
  const timed = [{ id: '101', from: 0, to: 10, timing: '' }, { id: '102', from: 0, to: 10, timing: 'takes over when pet buffs end' }];
  const kept = await save([{ ...group(), leads: timed.map(l => ({ ...l, timing: '' })) }], [{ ...group(), leads: timed }]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(kept.saved.groups[0].leads)), timed);
  assert.deepStrictEqual(kept.changes, ['Group A: Lead order / timing updated']);
  for (const key of ['extraLeads', 'pets', 'plans']) assert.strictEqual((await save([group()], [group()], {}, { [key]: 'hello' })).changes.length, 1, key);
  console.log('Passed.');
})().catch(e => { console.error(e); process.exit(1); });
