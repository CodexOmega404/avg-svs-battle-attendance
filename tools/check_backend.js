#!/usr/bin/env node
/* Checks backend/Code.gs with stand-ins for Google's services. All players are made up. */
const assert = require('assert');
const crypto = require('crypto');
const C = require('../core.js');
const { create } = require('./fake_backend.js');

let n = 0;
const test = (name, run) => { run(create()); n += 1; console.log(`ok  ${name}`); };
const PIN = '481516';
const join = (b, id, tag = 'AVG', more = {}) => b.call({ action: 'register', id, tag, rank: 'R3', name: `Player ${id}`, pin: PIN, ...more });
const code = (r, c) => assert.strictEqual(r.code, c, JSON.stringify(r).slice(0, 200));
const stamp = m => [m.tag, m.rank, m.name, m.chief ? m.chief.at : '', m.troops ? m.troops.at : '', m.rally ? m.rally.at : ''].join('|');

test('a long code signs in alone, replaces the PIN, and a reset replaces it', b => {
  const KEY = '4071 9925 3308 1764';
  const r = join(b, '100001', 'AVG', { pin: undefined, key: KEY });
  assert.equal(r.ok, true);
  assert.equal(r.me.long, true);
  assert.equal(b.call({ action: 'loginKey', key: '4071992533081764' }).me.id, '100001');
  code(b.call({ action: 'loginKey', key: '4071992533081765' }), 'wrong');
  code(b.call({ action: 'loginKey', key: '' }), 'bad');
  code(b.call({ action: 'loginKey' }), 'bad');
  ['', undefined, '4071992533081764', PIN].forEach(pin => code(b.call({ action: 'login', id: '100001', pin }), 'wrong'));
  for (let i = 0; i < 9; i += 1) b.call({ action: 'login', id: '100001', pin: '111112' });
  assert.equal(b.call({ action: 'loginKey', key: KEY }).ok, true); // wrong PINs can't lock them out
  code(join(b, '100002', 'AVG', { key: KEY }), 'bad'); // taken
  code(join(b, '100002', 'AVG', { key: '1111111111111111' }), 'bad');
  code(join(b, '100002', 'AVG', { key: '12345' }), 'bad');
  assert.equal(join(b, '100002').me.long, false);
  const all = JSON.stringify(Object.values(b.sheets).map(s => s.rows));
  assert.ok(!all.includes('4071992533081764') && !all.includes(KEY));
  /* PIN to code and back */
  const two = b.call({ action: 'login', id: '100002', pin: PIN });
  const to = b.call({ action: 'changePin', token: two.token, old: PIN, key: '8260413397152048' });
  assert.equal(to.me.long, true);
  code(b.call({ action: 'login', id: '100002', pin: PIN }), 'wrong');
  code(b.call({ action: 'changePin', token: to.token, old: PIN, pin: '730164' }), 'wrong');
  assert.equal(b.call({ action: 'changePin', token: to.token, old: '8260 4133 9715 2048', pin: '730164' }).me.long, false);
  code(b.call({ action: 'loginKey', key: '8260413397152048' }), 'wrong');
  assert.equal(b.call({ action: 'login', id: '100002', pin: '730164' }).ok, true);
  /* The Sheet's owner can let an admin with a lost long code back in */
  b.answers.push('100001');
  b.box.resetFromSheet();
  const given = b.said[b.said.length - 1].match(/: (\d{6})/)[1];
  code(b.call({ action: 'loginKey', key: KEY }), 'wrong');
  const back = b.call({ action: 'login', id: '100001', pin: given });
  assert.equal(back.me.mustChange, true);
  assert.equal(b.call({ action: 'changePin', token: back.token, old: given, key: KEY }).me.long, true);
  assert.equal(b.call({ action: 'loginKey', key: KEY }).me.mustChange, false);
  /* A representative's reset */
  b.admin('100002');
  const boss = b.call({ action: 'login', id: '100002', pin: '730164' }).token;
  const { pin } = b.call({ action: 'resetPin', token: boss, id: '100001' });
  code(b.call({ action: 'loginKey', key: KEY }), 'wrong');
  assert.equal(b.call({ action: 'login', id: '100001', pin }).me.mustChange, true);
});
test('the registration code: only for new players, made by the tracker, shown to admins only', b => {
  join(b, '100001'); b.admin('100001');
  const admin = b.call({ action: 'login', id: '100001', pin: PIN }).token;
  assert.equal(join(b, '100002').ok, true); // off at first
  const { code } = b.call({ action: 'setCode', token: admin, on: true });
  assert.match(code, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  assert.equal(join(b, '100003').code, 'code');
  assert.equal(join(b, '100003', 'AVG', { code: 'WRONG-ONE' }).code, 'code');
  assert.equal(join(b, '100001', 'AVG', { code: 'WRONG-ONE' }).code, 'code'); // doesn't tell which IDs exist
  assert.equal(join(b, '100003', 'AVG', { code: ` ${code.toLowerCase().replace('-', ' ')} ` }).ok, true);
  assert.equal(b.call({ action: 'login', id: '100002', pin: PIN }).ok, true); // no code to sign in
  assert.equal(b.call({ action: 'list', token: admin }).code, code);
  b.call({ action: 'setRole', token: admin, id: '100002', role: 'planner' });
  b.call({ action: 'setRole', token: admin, id: '100003', role: 'rep', roleTag: 'AVG' });
  ['100002', '100003'].forEach(id => {
    const me = b.call({ action: 'login', id, pin: PIN });
    assert.ok(!JSON.stringify([me, b.call({ action: 'list', token: me.token }), join(b, '100009')]).includes(code));
    assert.equal(b.call({ action: 'setCode', token: me.token, on: false }).code, 'denied');
  });
  assert.ok(!JSON.stringify(Object.values(b.sheets).map(s => s.rows)).includes(code)); // not in any tab
  const next = b.call({ action: 'setCode', token: admin, on: true }).code;
  assert.notEqual(next, code);
  assert.equal(join(b, '100004', 'AVG', { code }).code, 'code');
  b.call({ action: 'setCode', token: admin, on: false });
  assert.equal(join(b, '100004').ok, true);
});
test('register, sign in, and only the right PIN works', b => {
  const r = join(b, '100000001');
  assert(r.ok && r.token);
  code(join(b, '100000001'), 'taken');
  assert(b.call({ action: 'login', id: '100000001', pin: PIN }).ok);
  code(b.call({ action: 'login', id: '100000001', pin: '000001' }), 'wrong');
  code(b.call({ action: 'login', id: '100000009', pin: PIN }), 'wrong');
  assert(!JSON.stringify(r).includes('hash') && !JSON.stringify(r).includes('salt'));
});
test('five wrong PINs lock the account for 15 minutes', b => {
  join(b, '100000001');
  for (let i = 0; i < 5; i += 1) code(b.call({ action: 'login', id: '100000001', pin: '111112' }), 'wrong');
  code(b.call({ action: 'login', id: '100000001', pin: PIN }), 'locked');
  b.clock.now = Date.now() + 16 * 60000;
  assert(b.call({ action: 'login', id: '100000001', pin: PIN }).ok);
});
test('weak PINs and wrong entries are refused', b => {
  for (const pin of ['111111', '123456', '654321', '12345', 'abcdef', '']) code(join(b, '100000001', 'AVG', { pin }), 'bad');
  for (const more of [{ tag: 'TOOLONG' }, { rank: 'R6' }, { name: ' ' }, { id: '12' }, { id: '12345678x' }]) code(join(b, '100000001', 'AVG', more), 'bad');
});
test('tokens cannot be changed or reused after a new PIN', b => {
  const a = join(b, '100000001');
  join(b, '100000002');
  code(b.call({ action: 'me', token: a.token.replace('100000001', '100000002') }), 'signin');
  code(b.call({ action: 'me' }), 'signin');
  const c = b.call({ action: 'changePin', token: a.token, old: PIN, pin: '915263' });
  assert(c.ok);
  code(b.call({ action: 'me', token: a.token }), 'signin');
  assert(b.call({ action: 'me', token: c.token }).ok);
  b.clock.now = Date.now() + 46 * 864e5;
  code(b.call({ action: 'me', token: c.token }), 'signin');
});
test('battle times are kept per battle, and the date moves on after 17:00 UTC', b => {
  b.clock.now = Date.parse('2026-12-28T10:00:00Z');
  const { token, battle } = join(b, '100000001');
  assert.strictEqual(battle, '2027-01-02');
  code(b.call({ action: 'saveBattle', token, date: battle, answer: 'yes', slots: '0000000000' }), 'bad');
  code(b.call({ action: 'saveBattle', token, date: '2027-02-02', answer: 'yes', slots: '1111111111' }), 'date');
  b.call({ action: 'saveBattle', token, date: battle, answer: 'yes', slots: '1111110000' });
  let r = b.call({ action: 'saveBattle', token, date: battle, answer: 'yes', slots: '1111111111' });
  assert.deepStrictEqual(r.battles.map(x => [x.date, x.answer, x.slots]), [['2027-01-02', 'yes', '1111111111']]);
  b.clock.now = Date.parse('2027-01-02T16:59:00Z');
  assert.strictEqual(b.call({ action: 'me', token }).battle, '2027-01-02');
  b.clock.now = Date.parse('2027-01-02T17:00:00Z');
  assert.strictEqual(b.call({ action: 'me', token }).battle, '2027-01-30');
  r = b.call({ action: 'saveBattle', token, date: '2027-01-30', answer: 'no', slots: '1111111111' });
  assert.deepStrictEqual(r.battles.map(x => [x.date, x.slots]), [['2027-01-02', '1111111111'], ['2027-01-30', '0000000000']]);
});
test('chief and troop details are checked and kept', b => {
  const { token } = join(b, '100000001');
  const chief = { power: 512.5, fc: 9, gear: { helm: 'mythic-1-1', coat: 'legendary-6-3' }, charms: { helm: [4, 4, 4], coat: [18, null, 0] }, from: 'auto' };
  const r = b.call({ action: 'saveChief', token, chief });
  assert.deepStrictEqual(r.me.chief.charms.coat, [18, null, 0]);
  code(b.call({ action: 'saveChief', token, chief: { gear: { helm: 'mythic-9-1' } } }), 'bad');
  code(b.call({ action: 'saveChief', token, chief: { charms: { helm: [19] } } }), 'bad');
  code(b.call({ action: 'saveChief', token, chief: { fc: 11 } }), 'bad');
  assert(b.call({ action: 'saveTroops', token, troops: { inf: { fc: 9, t: 11 }, lan: { fc: 8, t: 10 }, mrk: null } }).ok);
  code(b.call({ action: 'saveTroops', token, troops: { inf: { fc: 9, t: 13 } } }), 'bad');
  const row = b.sheets.Members.rows[1];
  assert.deepStrictEqual(row.slice(4, 9), [512.5, 'FC9', 'FC9 T11', 'FC8 T10', '']);
  assert(row.includes('Mythic T1, ★') && row.includes('4 / 4 / 4'));
});
test('numbers of troops: optional, checked, and not for other alliances', b => {
  const boss = join(b, '100000001');
  const rep = join(b, '100000002', 'BLS');
  const { token } = join(b, '100000003');
  b.admin('100000001');
  b.call({ action: 'setRole', token: boss.token, id: '100000002', role: 'rep', roleTag: 'BLS' });
  b.call({ action: 'setSettings', token: boss.token, seeAll: true });
  const save = troops => b.call({ action: 'saveTroops', token, troops });
  const more = [{ k: 'inf', fc: 9, t: 10, n: 1200 }];
  const r = save({ inf: { fc: 9, t: 11, n: 345678 }, lan: { fc: 8, t: 10, n: '' }, more });
  assert.deepStrictEqual([r.me.troops.inf, r.me.troops.lan, r.me.troops.more], [{ fc: 9, t: 11, n: 345678 }, { fc: 8, t: 10 }, more]);
  code(save({ inf: { fc: 9, t: 11, n: -1 } }), 'bad');
  code(save({ more: [{ k: 'cav', fc: 9, t: 10, n: 1 }] }), 'bad');
  const seen = who => JSON.stringify(b.call({ action: 'list', token: who.token }).members.find(m => m.id === '100000003').troops);
  assert(seen(boss).includes('345678') && !/345678|more|"n"/.test(seen(rep)) && seen(rep).includes('"t":11'));
});
test('members see no staff pages; a representative sees one alliance only', b => {
  const chief = join(b, '100000001');
  const rep = join(b, '100000002');
  const other = join(b, '100000003', 'BLS');
  code(b.call({ action: 'list', token: chief.token }), 'denied');
  b.admin('100000001');
  code(b.call({ action: 'setRole', token: rep.token, id: '100000002', role: 'admin' }), 'denied');
  assert(b.call({ action: 'setRole', token: chief.token, id: '100000002', role: 'rep', roleTag: 'AVG' }).ok);
  assert.strictEqual(b.call({ action: 'list', token: chief.token }).members.length, 3);
  assert.deepStrictEqual(b.call({ action: 'list', token: rep.token }).members.map(m => m.tag), ['AVG', 'AVG']);
  /* Typing another tag gives no access to that alliance */
  b.call({ action: 'saveAccount', token: rep.token, tag: 'BLS', rank: 'R4', name: 'Rep' });
  assert(!b.call({ action: 'list', token: rep.token }).members.some(m => m.name === 'Player 100000003'));
  code(b.call({ action: 'verify', token: rep.token, id: '100000003', result: 'ok', stamp: stamp(other.me) }), 'denied');
  code(b.call({ action: 'resetPin', token: rep.token, id: '100000003' }), 'denied');
  code(b.call({ action: 'resetPin', token: rep.token, id: '100000001' }), 'denied');
  code(b.call({ action: 'remove', token: rep.token, id: '100000001' }), 'denied');
  code(b.call({ action: 'setSettings', token: rep.token, closed: true }), 'denied');
  b.call({ action: 'setSettings', token: chief.token, seeAll: true });
  const all = b.call({ action: 'list', token: rep.token }).members;
  assert.strictEqual(all.length, 3);
  assert.strictEqual(all.find(m => m.id === '100000003').mine, false);
  code(b.call({ action: 'verify', token: rep.token, id: '100000003', result: 'ok', stamp: stamp(other.me) }), 'denied');
});
test('verifying, sending back, and a change that needs a new check', b => {
  const boss = join(b, '100000001');
  const m = join(b, '100000002');
  b.admin('100000001');
  code(b.call({ action: 'verify', token: boss.token, id: '100000002', result: 'ok', stamp: 'old' }), 'changed');
  assert.strictEqual(b.call({ action: 'verify', token: boss.token, id: '100000002', result: 'ok', stamp: stamp(m.me) }).member.check.result, 'ok');
  code(b.call({ action: 'verify', token: boss.token, id: '100000002', result: 'fix', stamp: stamp(m.me) }), 'bad');
  b.call({ action: 'verify', token: boss.token, id: '100000002', result: 'fix', note: '=Lancers are T10', stamp: stamp(m.me) });
  assert.strictEqual(b.call({ action: 'me', token: m.token }).me.check.note, '=Lancers are T10');
  assert.strictEqual(b.call({ action: 'saveTroops', token: m.token, troops: { inf: { fc: 9, t: 10 } } }).me.check, null);
});
test('a reset PIN works once and has to be changed', b => {
  const boss = join(b, '100000001');
  join(b, '100000002');
  b.admin('100000001');
  const { pin } = b.call({ action: 'resetPin', token: boss.token, id: '100000002' });
  code(b.call({ action: 'login', id: '100000002', pin: PIN }), 'wrong');
  const r = b.call({ action: 'login', id: '100000002', pin });
  assert(r.me.mustChange);
  code(b.call({ action: 'saveBattle', token: r.token, date: r.battle, answer: 'no', slots: '0000000000' }), 'newpin');
  assert(b.call({ action: 'changePin', token: r.token, old: pin, pin: '915263' }).ok);
});
test('removing a member removes their times too', b => {
  const m = join(b, '100000001');
  const other = join(b, '100000002');
  [m, other].forEach(x => b.call({ action: 'saveBattle', token: x.token, date: x.battle, answer: 'yes', slots: '1000000001' }));
  assert(b.call({ action: 'deleteMe', token: m.token }).ok);
  code(b.call({ action: 'me', token: m.token }), 'signin');
  assert(!JSON.stringify(Object.entries(b.sheets).filter(([k]) => k !== 'Log')).includes('100000001'));
  assert.strictEqual(b.call({ action: 'me', token: other.token }).battles[0].slots, '1000000001');
  assert(join(b, '100000001').ok);
});
const EMPTY = { leads: [], joins: [], text: '' };
const joins = (g, hero = '') => ({ leads: [], joins: [{ g, hero }], text: '' });
const team = b => {
  const boss = join(b, '100000001');
  ['100000002', '100000003'].forEach(id => join(b, id));
  b.admin('100000001');
  return { boss, assign: (changes, token = boss.token) => b.call({ action: 'assign', token, date: boss.battle, changes }) };
};
test('assignments are saved player by player, and a faster admin wins', b => {
  const { boss, assign } = team(b);
  let r = assign([{ id: '100000002', was: EMPTY, to: joins('DAZ primary') }, { id: '100000003', was: EMPTY, to: { ...EMPTY, text: '=garrison' } }]);
  assert.deepStrictEqual([r.ok, r.missed, r.plan.groups.length, r.plan.groups[0].joiners, r.plan.texts], [true, [], 6, [{ id: '100000002', hero: '' }], { 100000003: '=garrison' }]);
  /* The second admin still sees the old state: only that player is refused */
  r = assign([{ id: '100000002', was: EMPTY, to: joins('ASH GROUP 1') }, { id: '100000001', was: EMPTY, to: { leads: [{ g: 'ASH GROUP 1', from: 2, to: 6 }], joins: [], text: '' } }]);
  assert.deepStrictEqual([r.missed, r.plan.groups[0].joiners.length, r.plan.groups[2].leads], [['100000002'], 1, [{ id: '100000001', from: 2, to: 6 }]]);
  r = assign([{ id: '100000002', was: joins('DAZ primary'), to: joins('No such group') }, { id: '999999999', was: EMPTY, to: joins('DAZ primary') }]);
  assert.deepStrictEqual(r.missed, ['100000002', '999999999']);
  assert(b.sheets['Rally Plan'].rows.some(x => String(x[1]).includes('garrison')));
  /* Saving the whole plan keeps the words, and an older plan without them still opens */
  const plan = b.call({ action: 'list', token: boss.token }).plan;
  r = b.call({ action: 'savePlan', token: boss.token, date: boss.battle, rev: plan.rev, groups: plan.groups });
  assert.deepStrictEqual(r.plan.texts, { 100000003: '=garrison' });
  b.sheets._plan.rows.find(x => x[0] === boss.battle)[2] = JSON.stringify(plan.groups);
  r = b.call({ action: 'list', token: boss.token });
  assert.deepStrictEqual([r.assigns, r.plan.groups[0].joiners.length, r.plan.texts], [true, 1, {}]);
  code(assign([{ id: '100000002', was: joins('DAZ primary'), to: { leads: [{ g: 'DAZ primary', from: 0, to: 99 }] } }]), 'bad');
  code(assign([]), 'bad');
  code(b.call({ action: 'assign', token: boss.token, date: '2020-01-01', changes: [{ id: '100000002' }] }), 'date');
});
test('a word for Availability chosen by hand: saved for everyone, seen by the own representative only', b => {
  const { boss, assign } = team(b);
  const word = (id, w, slots, token = boss.token) => b.call({ action: 'setWord', token, date: boss.battle, id, word: w, slots });
  assert.deepStrictEqual(word('100000002', 'On and off', '1111111100').words, { 100000002: { w: 'On and off', s: '1111111100' } });
  let l = b.call({ action: 'list', token: boss.token });
  assert.deepStrictEqual([l.words, l.plan.groups, l.plan.rev], [{ 100000002: { w: 'On and off', s: '1111111100' } }, null, 0]);
  word('full', 'Full time');
  /* Assignments and the plan keep the words, and a word doesn't disturb who is changing the plan */
  assert.strictEqual(assign([{ id: '100000002', was: EMPTY, to: joins('DAZ primary') }]).missed.length, 0);
  word('100000003', 'Last Half', '0000001111');
  l = b.call({ action: 'list', token: boss.token });
  assert.strictEqual(l.plan.rev, 1);
  assert(b.call({ action: 'savePlan', token: boss.token, date: boss.battle, rev: 1, groups: l.plan.groups }).ok);
  assert.deepStrictEqual(Object.keys(b.call({ action: 'list', token: boss.token }).words).sort(), ['100000002', '100000003', 'full']);
  join(b, '100000004', 'BLS');
  b.call({ action: 'setRole', token: boss.token, id: '100000004', role: 'rep', roleTag: 'BLS' });
  const rep = b.call({ action: 'login', id: '100000004', pin: PIN });
  assert.deepStrictEqual(Object.keys(b.call({ action: 'list', token: rep.token }).words), ['full']);
  code(word('100000002', 'Unsure', '', rep.token), 'denied');
  assert.deepStrictEqual(Object.keys(word('100000002', '').words).sort(), ['100000003', 'full']);
  b.call({ action: 'remove', token: boss.token, id: '100000003' });
  assert.deepStrictEqual(Object.keys(b.call({ action: 'list', token: boss.token }).words), ['full']);
});
test('only planners and admins assign or add players', b => {
  const { boss, assign } = team(b);
  const rep = b.call({ action: 'login', id: '100000002', pin: PIN });
  const save = (token, players) => b.call({ action: 'saveGuests', token, date: boss.battle, players });
  const p = { name: 'Pebble', tag: 'BLS', answer: 'yes', slots: '1111110000', troops: { inf: { fc: 9, t: 11 } } };
  const all = () => { code(assign([{ id: '100000003', was: EMPTY, to: joins('DAZ primary') }], rep.token), 'denied'); code(save(rep.token, [p]), 'denied'); code(b.call({ action: 'joinGuest', token: rep.token, id: 'g1', to: '100000003' }), 'denied'); };
  all();
  b.call({ action: 'setRole', token: boss.token, id: '100000002', role: 'rep', roleTag: 'BLS' });
  all();
  assert(save(boss.token, [p]).ok);
  code(b.call({ action: 'remove', token: rep.token, id: 'g1' }), 'denied');
  const seen = b.call({ action: 'list', token: rep.token });
  assert(!JSON.stringify(seen).includes('Pebble') && !seen.plan);
});
test('players added by hand: assigned, changed, joined with their registration, removed', b => {
  const { boss, assign } = team(b);
  const save = players => b.call({ action: 'saveGuests', token: boss.token, date: boss.battle, players });
  const list = () => b.call({ action: 'list', token: boss.token });
  const p = (name, more) => ({ name, tag: 'BLS', answer: 'yes', slots: '1111110000', troops: { inf: { fc: 9, t: 11 }, lan: null, mrk: null }, ...more });
  let r = save([p('=Pebble'), p('Thistle', { answer: '', slots: '', word: 'First Half/Middle' }), p('Acorn')]);
  assert.deepStrictEqual(r.members.map(m => [m.id, m.name, m.manual, m.word]), [['g1', '=Pebble', true, ''], ['g2', 'Thistle', true, 'First Half/Middle'], ['g3', 'Acorn', true, '']]);
  assert.deepStrictEqual([r.attendance.length, list().members.length, list().attendance.length], [2, 6, 2]);
  assert.deepStrictEqual(assign(['g1', 'g2', 'g3'].map(id => ({ id, was: EMPTY, to: joins('DAZ primary', 'norah') }))).missed, []);
  assert.strictEqual(save([p('Acorn', { id: 'g3', troops: {} })]).members[0].troops, null);
  /* The same alliance and name registers: the row goes, the Assignment stays, and their own answer counts */
  const own = join(b, '200000001', 'bls', { name: '=pebble ' });
  assert.strictEqual(own.battles.length, 0);
  r = list();
  assert(!r.members.some(m => m.id === 'g1') && !r.attendance.some(a => a.id === 'g1'));
  assert(r.plan.groups[0].joiners.some(j => j.id === '200000001' && j.hero === 'norah') && !r.plan.groups[0].joiners.some(j => j.id === 'g1'));
  /* Under another name an admin says who it is. An Assignment they have already is kept. */
  join(b, '200000002', 'BLS', { name: 'Thistle II' });
  assert(b.call({ action: 'joinGuest', token: boss.token, id: 'g2', to: '200000002' }).plan.groups[0].joiners.some(j => j.id === '200000002'));
  assign([{ id: '100000002', was: EMPTY, to: joins('ASH GROUP 1') }]);
  r = b.call({ action: 'joinGuest', token: boss.token, id: 'g3', to: '100000002' });
  assert(!r.plan.groups[0].joiners.some(j => ['g3', '100000002'].includes(j.id)) && r.plan.groups[2].joiners.length === 1);
  code(b.call({ action: 'joinGuest', token: boss.token, id: 'g3', to: '100000002' }), 'gone');
  /* A number is never used again */
  assert.strictEqual(save([p('Fern')]).members[0].id, 'g4');
  assert(b.call({ action: 'remove', token: boss.token, id: '200000001' }).ok);
  assert(!JSON.stringify(list().plan).includes('200000001'));
  assign([{ id: 'g4', was: EMPTY, to: { ...EMPTY, text: 'garrison' } }]);
  assert(b.call({ action: 'remove', token: boss.token, id: 'g4' }).ok);
  assert(!JSON.stringify(list()).includes('g4') && !JSON.stringify(list().plan.texts).includes('garrison'));
  [[p('')], [p('A', { tag: 'TOOLONG' })], [p('A', { slots: '0000000000' })], [p('A', { troops: { inf: { fc: 11, t: 11 } } })], []].forEach(x => code(save(x), 'bad'));
  code(save([p('A', { id: 'g99' })]), 'gone');
  /* Two rows with one name: nobody is guessed */
  save([p('Twin'), p('Twin')]);
  join(b, '200000003', 'BLS', { name: 'Twin' });
  assert.strictEqual(list().members.filter(m => m.manual).length, 2);
});
test('names that look like formulas, dates or scripts stay text', b => {
  ['=1+1', '+Rose', '-x-', '@home', "'quoted", '1-2', '<b>x</b>', '雪Snowfox雪', '╰ᎾᏁ╮'].forEach((name, i) => {
    const r = join(b, String(200000001 + i), 'AVG', { name });
    assert.strictEqual(r.me.name, name);
    b.call({ action: 'saveBattle', token: r.token, date: r.battle, answer: 'unsure', slots: '0000000000' });
    assert.strictEqual(b.sheets.Members.rows[i + 1][3], name);
  });
});
test('closed registration, a moved battle, and broken requests', b => {
  b.clock.now = Date.parse('2026-12-28T10:00:00Z');
  const boss = join(b, '100000001');
  b.admin('100000001');
  b.call({ action: 'setSettings', token: boss.token, closed: true, date: '2027-01-03' });
  code(join(b, '100000002'), 'closed');
  assert.strictEqual(b.call({ action: 'me', token: boss.token }).battle, '2027-01-03');
  b.clock.now = Date.parse('2027-01-03T17:00:00Z');
  assert.strictEqual(b.call({ action: 'me', token: boss.token }).battle, '2027-01-30');
  code(b.call({ action: 'constructor' }), 'bad');
  assert.strictEqual(JSON.parse(b.box.doPost({}).text).ok, false);
  assert.strictEqual(JSON.parse(b.box.doPost({ postData: { contents: '{' } }).text).code, 'bad');
  assert.ok(!b.box.errors.join().includes('JSON')); // a broken request isn't written to the script's own log: it could hold a password
});
test('rally details are checked, and the plan stays with the planners', b => {
  const boss = join(b, '100000001');
  const m = join(b, '100000002');
  const rep = join(b, '100000003');
  const planner = join(b, '100000004', 'BLS');
  b.admin('100000001');
  b.call({ action: 'setRole', token: boss.token, id: '100000003', role: 'rep', roleTag: 'AVG' });
  assert(b.call({ action: 'setRole', token: boss.token, id: '100000004', role: 'planner' }).ok);
  const rally = { wants: 'lead', joiners: ['norah'], heroes: { edith: { stars: 5, widget: 10 } }, stats: { allAtk: 411.52, deploy: 138600 }, report: { infAtk: 2449.5, allAtk: 5 }, powers: { hero: 60.9 }, other: '=x', from: 'auto' };
  const r = b.call({ action: 'saveRally', token: m.token, rally }).me.rally;
  assert.deepStrictEqual([r.stats, r.report, r.powers, r.heroes.edith.stars], [{ allAtk: 411.52, deploy: 138600 }, { infAtk: 2449.5 }, { hero: 60.9 }, 5]);
  code(b.call({ action: 'saveRally', token: m.token, rally: { joiners: ['<b>'] } }), 'bad');
  code(b.call({ action: 'saveRally', token: m.token, rally: { stats: { allAtk: 'x' } } }), 'bad');
  /* Trust and private notes are gone since version 9. What an older version kept is never sent. */
  code(b.call({ action: 'setTrust', token: planner.token, id: '100000002', level: 'no', note: 'n' }), 'bad');
  b.sheets._data.rows.find(x => String(x[0]) === '100000002')[2] = JSON.stringify({ ...JSON.parse(b.sheets._data.rows.find(x => String(x[0]) === '100000002')[2]), trust: { level: 'no', note: 'private words' } });
  assert(!JSON.stringify(b.call({ action: 'list', token: planner.token })).includes('private words'));
  /* A planner sees everyone and changes nobody */
  assert.strictEqual(b.call({ action: 'list', token: planner.token }).members.length, 4);
  for (const q of [{ action: 'resetPin' }, { action: 'remove' }, { action: 'verify', result: 'clear', stamp: '' }]) code(b.call({ ...q, token: planner.token, id: '100000002' }), 'denied');
  for (const q of [{ action: 'setRole', id: '100000004', role: 'admin' }, { action: 'setSettings', closed: true }]) code(b.call({ ...q, token: planner.token }), 'denied');
  /* The plan */
  const groups = [{ name: '=DAZ', ratio: '60/40/0', leadRatio: '50/20/30', joinerRatio: '60/40/0', leadHeroes: ['gatot', 'wu-ming', 'hendrik'], joinerHeroes: ['jessie', 'jasser', 'seo-yoon', ''], inspector: '100000002', leads: [{ id: '100000001', from: 0, to: 4 }], joiners: [{ id: '100000002', hero: 'norah' }] }];
  const q = { action: 'savePlan', date: boss.battle, groups };
  code(b.call({ ...q, token: rep.token, rev: 0 }), 'denied');
  assert.strictEqual(b.call({ ...q, token: planner.token, rev: 0 }).plan.rev, 1);
  code(b.call({ ...q, token: boss.token, rev: 0 }), 'changed');
  assert.strictEqual(b.call({ ...q, token: boss.token, rev: 1 }).plan.rev, 2);
  const loadedPlan = b.call({ action: 'list', token: planner.token });
  assert.strictEqual(loadedPlan.planRules, true);
  assert.deepStrictEqual(loadedPlan.plan.groups[0].leads, [{ id: '100000001', from: 0, to: 4 }]);
  assert.deepStrictEqual(loadedPlan.plan.groups[0].leadHeroes, ['gatot', 'wu-ming', 'hendrik']);
  assert.deepStrictEqual(loadedPlan.plan.groups[0].joinerHeroes, ['jessie', 'jasser', 'seo-yoon', '']);
  assert.deepStrictEqual([loadedPlan.plan.groups[0].leadRatio, loadedPlan.plan.groups[0].joinerRatio], ['50/20/30', '60/40/0']);
  assert.strictEqual(b.call({ action: 'list', token: rep.token }).plan, undefined);
  assert.deepStrictEqual(b.sheets['Rally Plan'].rows[1].slice(1, 9), ['=DAZ', 'Rally lead', '100000001', 'AVG', 'Player 100000001', '12:00', '14:00', '']);
  assert.strictEqual(b.sheets['Rally Plan'].rows.length, 3);
  b.call({ ...q, groups: [], token: boss.token, rev: 2 });
  assert.strictEqual(b.sheets['Rally Plan'].rows.length, 1);
  /* What the page keeps in Firebase stays in the Sheet too, and an Assignment from the Roster leaves a lead's timing alone */
  const more = { leadNote: 'first', joinerPriority: ['100000002', '', '', ''], altLabel: 'PLAN C', altRatio: '40/10/50', altHeroes: ['norah', '', '', ''], altPriority: ['100000002', '', '', ''] };
  const late = { id: '100000001', from: 0, to: 10, timing: 'takes over when pet buffs end' };
  const full = [{ ...groups[0], ...more, name: 'DAZ', leads: [late] }, { ...groups[0], name: 'ASH', leads: [], joiners: [], inspector: '' }];
  const put = b.call({ ...q, groups: full, token: boss.token, rev: 3 }).plan;
  assert.deepStrictEqual(Object.fromEntries(Object.keys(more).map(k => [k, put.groups[0][k]])), more);
  assert.deepStrictEqual(put.groups[0].leads, [late]);
  const was = { leads: [{ g: 'DAZ', from: 0, to: 10 }], joins: [], text: '' };
  const both = { ...was, leads: [...was.leads, { g: 'ASH', from: 0, to: 10 }] };
  const assigned = b.call({ action: 'assign', token: boss.token, date: boss.battle, changes: [{ id: '100000001', was, to: both }] });
  assert.deepStrictEqual(assigned.plan.groups.map(g => g.leads), [[late], [{ id: '100000001', from: 0, to: 10 }]]);
});
/* ---------- What is new since a check ---------- */
const Core = require('../core.js');
const record = (b, id) => { const row = b.sheets._data.rows.find(r => String(r[0]) === id); return { row, get: () => JSON.parse(row[1]), set: m => { row[1] = JSON.stringify(m); } }; };
const word = (b, id) => b.sheets.Members.rows.find(r => String(r[0]) === id)[21];
const CHIEF = { power: 512.5, fc: 9, gear: { coat: 'mythic-1-2', ring: 'legendary-1-3' }, charms: { coat: [16, 16, 15] }, from: 'auto' };
const TROOP = { inf: { fc: 9, t: 11, n: 500000 }, lan: { fc: 8, t: 10 }, mrk: null, more: [{ k: 'inf', fc: 9, t: 10, n: 40000 }], from: 'auto' };
function pair(b) {
  const boss = join(b, '100000001');
  const m = join(b, '100000002');
  b.admin('100000001');
  const call = (action, more) => { const r = b.call({ action, token: m.token, ...more }); assert(r.ok, JSON.stringify(r)); return r.me; };
  const list = () => b.call({ action: 'list', token: boss.token }).members.find(x => x.id === '100000002');
  let tick = Date.UTC(2026, 11, 27);
  b.clock.now = tick;
  const later = () => { tick += 60000; b.clock.now = tick; };
  return {
    boss, m, list, later,
    chief: more => { later(); return call('saveChief', { chief: { ...CHIEF, ...more } }); },
    troops: more => { later(); return call('saveTroops', { troops: { ...TROOP, ...more } }); },
    account: more => { later(); return call('saveAccount', { tag: 'AVG', rank: 'R3', name: 'Player 100000002', ...more }); },
    judge: (result, note) => { later(); const r = b.call({ action: 'verify', token: boss.token, id: '100000002', result, note, stamp: stamp(list()) }); assert(r.ok, JSON.stringify(r)); return r.member; }
  };
}
const fresh = m => Core.sinceVerified(m).fresh.map(f => `${f.label}: ${JSON.stringify(f.was)} > ${JSON.stringify(f.v)}`);
test('a second check needs only what is new, and the same details again need none', b => {
  const t = pair(b);
  t.chief(); t.troops();
  assert.strictEqual(Core.checkOf(t.list()), 'none');
  assert.strictEqual(word(b, '100000002'), 'Waiting');
  assert.strictEqual(b.call({ action: 'list', token: t.boss.token }).rechecks, true);
  t.judge('ok');
  const { at } = t.list().check;
  assert.strictEqual(t.list().verified, undefined); // sent only while something is new
  /* Saved again without a change, or read from a screenshot instead of typed: nothing to check */
  t.chief({ from: 'manual' }); t.troops(); t.account();
  assert.deepStrictEqual([Core.checkOf(t.list()), t.list().check.at], ['ok', at]);
  t.chief({ power: 530, gear: { ...CHIEF.gear, coat: 'mythic-2-0' }, charms: { coat: [16, 16, 16] } });
  const me = t.troops({ lan: { fc: 8, t: 11 } });
  assert.strictEqual(Core.checkOf(me), 'again');
  assert.deepStrictEqual(fresh(t.list()), ['City power: 512.5 > 530', 'Lancer: [[8,10,null,false]] > [[8,11,null,false]]', 'Coat: "mythic-1-2" > "mythic-2-0"', 'Coat charms: [16,16,15] > [16,16,16]']);
  assert.strictEqual(word(b, '100000002'), 'Changed, check again');
  /* A name, an alliance or a rank counts too */
  t.account({ rank: 'R4' });
  assert(fresh(t.list()).includes('Rank: "R3" > "R4"'));
  /* All back to what was verified: verified again, by the same person and with the same date, and the Log says so */
  t.account(); t.chief(); t.troops();
  assert.deepStrictEqual([Core.checkOf(t.list()), t.list().check.at, t.list().check.by], ['ok', at, 'Player 100000001']);
  assert(b.sheets.Log.rows.some(r => /^verified again, the details are back/.test(r[2])));
  assert.strictEqual(word(b, '100000002'), 'Verified');
});
test('after a request to fix something a person has to look, and the request stays until then', b => {
  const t = pair(b);
  t.chief(); t.troops(); t.judge('ok');
  t.judge('fix', 'Your lancers are T11');
  assert.strictEqual(Core.checkOf(t.list()), 'fix');
  t.troops(); // the same as before
  assert.deepStrictEqual([Core.checkOf(t.list()), fresh(t.list()).length, t.list().asked.note], ['again', 0, 'Your lancers are T11']);
  t.troops({ lan: { fc: 8, t: 11 } });
  assert.deepStrictEqual([Core.checkOf(t.list()), fresh(t.list()).length], ['again', 1]);
  t.judge('ok');
  assert.deepStrictEqual([Core.checkOf(t.list()), t.list().asked], ['ok', undefined]);
  /* Never verified: a request, an update, and still a first check */
  const u = pair(require('./fake_backend.js').create());
  u.chief(); u.judge('fix', 'x'); u.chief({ power: 1 });
  assert.deepStrictEqual([Core.checkOf(u.list()), u.list().asked.note], ['none', 'x']);
});
test('taking a check back brings back the state before it', b => {
  const t = pair(b);
  t.chief(); t.judge('ok'); t.judge('clear');
  assert.deepStrictEqual([Core.checkOf(t.list()), record(b, '100000002').get().verified], ['none', undefined]);
  t.judge('ok'); t.chief({ power: 600 }); t.judge('ok'); t.judge('clear');
  assert.deepStrictEqual([Core.checkOf(t.list()), fresh(t.list())], ['again', ['City power: 512.5 > 600']]);
  assert(!JSON.stringify(b.call({ action: 'list', token: t.boss.token })).includes('verifiedBefore'));
});
test('records from the script before: a current check is remembered at the next change, a cleared one is not', b => {
  const t = pair(b);
  const r = record(b, '100000002');
  const strip = () => { const m = r.get(); ['verified', 'verifiedBefore', 'asked'].forEach(k => delete m[k]); r.set(m); };
  t.chief(); t.judge('ok'); strip();
  assert.strictEqual(Core.checkOf(t.list()), 'ok');
  t.chief({ power: 600 });
  assert.deepStrictEqual([Core.checkOf(t.list()), fresh(t.list()), t.list().verified.by], ['again', ['City power: 512.5 > 600'], 'Player 100000001']);
  strip(); // as the old script left it
  assert.strictEqual(Core.checkOf(t.list()), 'none');
  t.chief({ power: 700 });
  assert.strictEqual(Core.checkOf(t.list()), 'none');
  /* The old script ran again for a while and somebody verified with it: that check counts, not the one remembered before */
  t.judge('ok'); t.chief({ power: 800 });
  const m = r.get();
  m.check = { result: 'ok', note: '', by: 'Someone', at: '2026-12-28T00:00:00.000Z' };
  r.set(m);
  t.chief({ power: 900 });
  assert.deepStrictEqual(fresh(t.list()), ['City power: 800 > 900']);
});
test('a representative of another alliance does not see numbers of troops in what was verified', b => {
  const t = pair(b);
  const rep = join(b, '100000003', 'XYZ');
  b.call({ action: 'setRole', token: t.boss.token, id: '100000003', role: 'rep', roleTag: 'XYZ' });
  b.call({ action: 'setSettings', token: t.boss.token, seeAll: true });
  t.troops(); t.judge('ok'); t.troops({ inf: { fc: 9, t: 11, n: 600000 } });
  const text = JSON.stringify(b.call({ action: 'list', token: rep.token }).members.find(m => m.id === '100000002'));
  assert(text.includes('"verified"') && !/500000|600000|40000/.test(text), text);
});
test('every tier of every type is kept, a promoted troop shows old and new, and no check is lost by the other order', b => {
  const t = pair(b);
  const tiers = n => Array.from({ length: 12 }, (_, i) => ({ fc: 10, t: 12 - i, n: n + i }));
  const all = { inf: tiers(100), lan: tiers(2000), mrk: tiers(30000) };
  const whole = Core.packTroops(all, []);
  t.troops(whole);
  Core.TROOP_TYPES.forEach(k => assert.deepStrictEqual(Core.troopsOf(t.list(), k), all[k])); // 36 rows, all there
  /* A record from before, with the highest tier in front: verified, looked at, and saved again without a change */
  const old = { inf: { fc: 10, t: 11, n: 5000 }, more: [{ k: 'inf', fc: 10, t: 10, n: 1000000 }] };
  t.troops(old); t.judge('ok');
  const kept = record(b, '100000002').row[1];
  assert.deepStrictEqual([Core.checkOf(t.list()), Core.troopText(Core.mainTroop(t.list(), 'inf')), record(b, '100000002').row[1] === kept], ['ok', 'FC10 T10', true]);
  const again = rows => t.troops({ more: undefined, ...Core.packTroops({ inf: rows, lan: [{ fc: 8, t: 10 }] }, [(t.list().verified || {}).troops, t.list().troops]) });
  assert.strictEqual(again([{ fc: 10, t: 10, n: 1000000 }, { fc: 10, t: 11, n: 5000 }]).check.result, 'ok');
  /* Promoted: the check shows all infantry before and after, and nothing else */
  again([{ fc: 10, t: 11, n: 1005000 }]);
  assert.deepStrictEqual([Core.checkOf(t.list()), fresh(t.list())], ['again', ['Infantry: [[10,11,5000,false],[10,10,1000000,true]] > [[10,11,1005000,false]]']]);
  /* Back to what was verified, typed in another order: verified again by itself */
  assert.strictEqual(again([{ fc: 10, t: 10, n: 1000000 }, { fc: 10, t: 11, n: 5000 }]).check.result, 'ok');
});
test('the page and the Sheet always agree on what a check means', b => {
  const t = pair(b);
  let seed = 11;
  const pick = l => { seed = (seed * 16807) % 2147483647; return l[seed % l.length]; };
  const model = t.list();
  for (let i = 0; i < 400; i += 1) {
    const what = pick(['chief', 'chief', 'troops', 'account', 'ok', 'ok', 'fix', 'clear']);
    if (['ok', 'fix', 'clear'].includes(what)) { t.judge(what, 'n'); const r = record(b, '100000002').get(); Core.judge(model, what, 'n', 'Player 100000001', r.check ? r.check.at : 'x'); } else {
      const to = what === 'account' ? { rank: pick(['R3', 'R4']) } : what === 'chief' ? { power: pick([1, 2]), gear: { coat: pick(['mythic-1-2', 'mythic-2-0']) } } : { lan: pick([null, { fc: 8, t: 10 }]) };
      t[what](to);
      const now = record(b, '100000002').get();
      if (what !== 'account' || model.rank !== to.rank) { Core.remember(model); Object.assign(model, what === 'account' ? to : { [what]: now[what] }); Core.recheck(model); }
    }
    const real = record(b, '100000002').get();
    ['check', 'verified', 'verifiedBefore', 'asked'].forEach(k => assert.deepStrictEqual(model[k], real[k], `step ${i}, ${what}, ${k}`));
  }
});

/* ---------- Who really came ---------- */
const DAY = '2027-01-02';
const AT = t => Date.parse(`${DAY}T${t}:00Z`);
/* An admin, a second admin, a planner, two representatives and two members, the last two with an answer */
function state(b) {
  b.clock.now = AT('10:00');
  const t = {};
  const id = { boss: '100001', boss2: '100002', planner: '100003', rep: '100004', other: '100005', ann: '100006', bo: '100007' };
  Object.keys(id).forEach(k => { t[k] = join(b, id[k], k === 'other' || k === 'bo' ? 'BBB' : 'AVG').token; });
  b.admin(id.boss);
  b.call({ action: 'setRole', token: t.boss, id: id.boss2, role: 'admin' });
  b.call({ action: 'setRole', token: t.boss, id: id.planner, role: 'planner' });
  b.call({ action: 'setRole', token: t.boss, id: id.rep, role: 'rep', roleTag: 'AVG' });
  b.call({ action: 'setRole', token: t.boss, id: id.other, role: 'rep', roleTag: 'BBB' });
  b.call({ action: 'saveBattle', token: t.ann, date: DAY, answer: 'yes', slots: '1111111111' });
  b.call({ action: 'saveBattle', token: t.bo, date: DAY, answer: 'no', slots: '0000000000' });
  const mark = (who, list, date = DAY) => b.call({ action: 'mark', token: t[who], date, marks: list.map(([k, was, to]) => ({ id: id[k] || k, was, to })) });
  const seen = who => Object.fromEntries((b.call({ action: 'list', token: t[who] }).seen || []).map(s => [s.id, s.seen]));
  return { t, id, mark, seen };
}
test('only admins mark who came, from the start of the battle, and members never see it', b => {
  const { t, id, mark, seen } = state(b);
  code(mark('boss', [['ann', '', 'yes']]), 'early');
  b.clock.now = AT('11:59');
  code(mark('boss', [['ann', '', 'yes']]), 'early');
  b.clock.now = AT('12:00');
  for (const who of ['planner', 'rep', 'other', 'ann']) code(mark(who, [['ann', '', 'yes']]), 'denied');
  code(b.call({ action: 'mark', date: DAY, marks: [{ id: id.ann, was: '', to: 'yes' }] }), 'signin');
  assert.strictEqual(b.sheets['Who came'].rows.length, 1);
  const r = mark('boss', [['ann', '', 'yes'], ['bo', '', 'no'], ['boss', '', 'yes']]);
  assert.deepStrictEqual([r.missed, r.seen.map(s => [s.id, s.seen, s.by, s.date])], [[], [[id.ann, 'yes', 'Player 100001', DAY], [id.bo, 'no', 'Player 100001', DAY], [id.boss, 'yes', 'Player 100001', DAY]]]);
  assert.deepStrictEqual(seen('boss2'), { [id.ann]: 'yes', [id.bo]: 'no', [id.boss]: 'yes' });
  assert.deepStrictEqual(seen('planner'), seen('boss'));
  assert.deepStrictEqual([seen('rep'), seen('other')], [{ [id.ann]: 'yes', [id.boss]: 'yes' }, { [id.bo]: 'no' }]); // their own alliance only
  const mine = JSON.stringify(b.call({ action: 'me', token: t.ann }));
  assert.ok(!/seen":"|"by"/.test(mine), mine);
  code(b.call({ action: 'list', token: t.ann }), 'denied');
  /* Wrong entries */
  code(mark('boss', [['ann', 'yes', 'no']], '2027-01-03'), 'bad');
  code(mark('boss', [['ann', 'yes', 'no']], 'x'), 'bad');
  code(mark('boss', []), 'bad');
  code(mark('boss', [['=1+1', '', 'yes']]), 'bad');
  assert.deepStrictEqual(mark('boss', [['999999', '', 'yes']]).missed, ['999999']);
  /* After the battle the tracker moves on, and the marks can still change, also for the battles before */
  b.clock.now = AT('17:00') + 40 * 864e5;
  assert.notStrictEqual(b.call({ action: 'me', token: join(b, '100009').token }).battle, DAY);
});
test('marks can change after the battle, but not for the next one', b => {
  const { mark, seen, id } = state(b);
  b.clock.now = AT('17:00') + 9 * 864e5;
  assert.deepStrictEqual(mark('boss', [['ann', '', 'yes']]).missed, []);
  code(mark('boss', [['ann', '', 'yes']], '2027-01-30'), 'early');
  assert.deepStrictEqual(mark('boss', [['ann', 'yes', '']]).seen, []);
  assert.deepStrictEqual(seen('boss'), {});
  assert.deepStrictEqual(mark('boss', [['ann', '', 'no']]).seen.map(s => s.seen), ['no']);
  assert.strictEqual(b.sheets['Who came'].rows.length, 2); // one row for a player and battle, however often it changes
  assert.strictEqual(b.sheets['Who came'].rows[1][2], id.ann);
});
test('two admins marking at the same time keep each other\'s marks', b => {
  const { mark, seen, id } = state(b);
  b.clock.now = AT('13:00');
  mark('boss', [['ann', '', 'yes']]);
  /* The second page doesn't know that yet */
  const r = mark('boss2', [['ann', '', 'no'], ['bo', '', 'yes'], ['rep', '', 'yes']]);
  assert.deepStrictEqual([r.missed, r.seen.map(s => [s.id, s.seen, s.by])], [[id.ann], [[id.ann, 'yes', 'Player 100001'], [id.bo, 'yes', 'Player 100002'], [id.rep, 'yes', 'Player 100002']]]);
  /* The same mark by both is no clash and stays with the first, also when a lost answer makes the page send it again */
  assert.deepStrictEqual(mark('boss2', [['ann', '', 'yes']]).missed, []);
  assert.strictEqual(mark('boss2', [['ann', '', 'yes']]).seen[0].by, 'Player 100001');
  assert.deepStrictEqual(mark('boss2', [['ann', 'yes', 'no']]).missed, []); // on purpose, after seeing it
  assert.deepStrictEqual(seen('boss'), { [id.ann]: 'no', [id.bo]: 'yes', [id.rep]: 'yes' });
  /* The same player twice in one request */
  assert.deepStrictEqual(mark('boss', [['other', '', 'yes'], ['other', 'yes', 'no']]).seen.find(s => s.id === id.other).seen, 'no');
});
test('a removed player takes their marks along, and the others keep theirs', b => {
  const { t, id, mark, seen } = state(b);
  b.clock.now = AT('13:00');
  mark('boss', [['ann', '', 'yes'], ['bo', '', 'no'], ['rep', '', 'yes']]);
  assert.ok(b.call({ action: 'remove', token: t.boss, id: id.ann }).ok);
  assert.ok(b.call({ action: 'deleteMe', token: t.bo }).ok);
  assert.deepStrictEqual(seen('boss'), { [id.rep]: 'yes' });
  assert.deepStrictEqual(b.sheets['Who came'].rows.slice(1).map(r => r[2]), [id.rep]);
  assert.deepStrictEqual(mark('boss', [['ann', '', 'yes']]).missed, [id.ann]);
  join(b, id.ann);
  assert.strictEqual(seen('boss')[id.ann], undefined);
});
test('players added by hand can be marked, and the mark goes to them when they register', b => {
  const { t, id, mark, seen } = state(b);
  const add = names => b.call({ action: 'saveGuests', token: t.boss, date: DAY, players: names.map(name => ({ tag: 'AVG', name, answer: '', slots: '', troops: {} })) }).members.map(m => m.id);
  const [g1, g2, g3] = add(['=Player 100008', 'Ghost', 'Ann by hand']);
  b.clock.now = AT('13:00');
  mark('boss', [[g1, '', 'yes'], [g2, '', 'yes'], [g3, '', 'no'], ['ann', '', 'yes']]);
  assert.strictEqual(seen('planner')[g1], 'yes');
  assert.strictEqual(seen('rep')[g1], undefined); // they don't see these rows in the Roster either
  assert.ok(join(b, '100008', 'AVG', { name: '=Player 100008' }).ok);
  assert.ok(b.call({ action: 'remove', token: t.boss, id: g2 }).ok);
  assert.ok(b.call({ action: 'joinGuest', token: t.boss, id: g3, to: id.ann }).ok); // Ann's own mark counts
  assert.deepStrictEqual(seen('boss'), { 100008: 'yes', [id.ann]: 'yes' });
  assert.deepStrictEqual(b.sheets['Who came'].rows.slice(1).map(r => r.slice(0, 6)).sort(), [[`${DAY}|${id.ann}`, DAY, id.ann, 'AVG', 'Player 100006', 'yes'], [`${DAY}|100008`, DAY, '100008', 'AVG', '=Player 100008', 'yes']].sort());
});
test('a Sheet from the version before gets the new tab and loses nothing', b => {
  const { t, id, mark, seen } = state(b);
  b.call({ action: 'setSettings', token: t.boss, seeAll: true });
  delete b.sheets['Who came']; // as that version leaves it
  const keep = () => JSON.stringify([Object.entries(b.sheets).filter(([k]) => !['Who came', 'Log'].includes(k)).map(([k, s]) => [k, s.rows]), b.props]);
  const before = keep();
  b.box.book = null; // every request starts anew
  assert.deepStrictEqual(seen('boss'), {});
  assert.strictEqual(b.sheets['Who came'].rows.length, 1);
  b.clock.now = AT('12:30');
  mark('boss', [['ann', '', 'yes'], ['bo', '', 'no']]);
  assert.strictEqual(keep(), before); // no answer, player, plan or setting changed
  assert.strictEqual(b.call({ action: 'list', token: t.boss }).attendance.find(a => a.id === id.ann).slots, '1111111111');
});
test('a whole state marked in pieces, with room for more rows than a new tab has', b => {
  const { t, mark } = state(b);
  const ids = [];
  for (let k = 0; k < 2; k += 1) ids.push(...b.call({ action: 'saveGuests', token: t.boss, date: DAY, players: Array.from({ length: 200 }, (_, i) => ({ tag: 'CCC', name: `G${k}-${i}`, answer: '', slots: '', troops: {} })) }).members.map(m => m.id));
  b.clock.now = AT('13:00');
  b.sheets['Who came'].max = 150;
  for (let i = 0; i < 400; i += 100) assert.deepStrictEqual(mark('boss', ids.slice(i, i + 100).map(g => [g, '', 'yes'])).missed, []);
  assert.strictEqual(b.sheets['Who came'].rows.length, 401);
  code(mark('boss', ids.slice(0, 201).map(g => [g, 'yes', ''])), 'bad');
});
/* Chief names as players have them in the game: rare letters, letters of two places, right to left, pictures, signs that a Sheet could take for something else */
const FANCY = ['༺Frost_Fox༻', '『ꜱɴᴏᴡʏ ᴅꫀꫀʀ』', 'Frost Fox®', '꧁F O X꧂', 'ملك الثلج', 'שלום 7', '눈사람', '冰雪女王', 'さくら', '𝓣𝓮𝓭𝓭𝔂🐻', '👨‍👩‍👧‍👦 ❤️', '🇵🇭 Fox', 'çılgın_ayı', 'ĐẶNG', 'S  p  a  c  e', '=SUM(1)', '+Ann', "'quote'", '-1', '@me', '12:30', '007', '<b>"&\\', '{0}|{1}', '$& $1', '🐻'.repeat(30)];
test('every kind of chief name is kept letter by letter, in the record and in every tab', b => {
  join(b, '900000'); b.admin('900000');
  const boss = b.call({ action: 'login', id: '900000', pin: PIN }).token;
  const list = () => b.call({ action: 'list', token: boss });
  const { battle: date } = list();
  FANCY.forEach((name, i) => {
    const id = String(100000 + i);
    const r = join(b, id, 'AVG', { name });
    assert.strictEqual(r.me.name, name);
    assert.ok(b.call({ action: 'saveBattle', token: r.token, date, answer: 'yes', slots: '1111111111' }).ok);
    b.call({ action: 'assign', token: boss, date, changes: [{ id, was: { leads: [], joins: [], text: '' }, to: { leads: [], joins: [], text: 'x' } }] });
  });
  assert.deepStrictEqual(list().members.slice(1).map(m => m.name), FANCY);
  [['Members', 3], ['Attendance', 4], ['Rally Plan', 5]].forEach(([tab, at]) => assert.deepStrictEqual(b.sheets[tab].rows.slice(1).map(r => r[at]).filter(n => n !== 'Player 900000'), FANCY, tab));
  assert.deepStrictEqual(b.box.errors, []);
  /* Players added by hand, and the same name typed in another way still finds them */
  const add = name => b.call({ action: 'saveGuests', token: boss, date, players: [{ tag: 'BBB', name, answer: '', slots: '', troops: {} }] }).members[0];
  FANCY.forEach(name => assert.strictEqual(add(name).name, name));
  assert.strictEqual(add(`${'x'.repeat(59)}🐻`).name, 'x'.repeat(59)); // never half an emoji
  const left = () => list().members.filter(m => m.manual).length;
  const before = left();
  assert.ok(join(b, '200001', 'bbb', { name: ' ༺frost_fox༻\u200e ' }).ok);
  assert.ok(join(b, '200002', 'BBB', { name: 'c\u0327ılgın_ayı' }).ok);
  assert.strictEqual(left(), before - 2);
});
test('a name loses only what nobody can see: line breaks, marks that turn the writing, halves of letters', b => {
  assert.strictEqual(join(b, '100001', 'AVG', { name: '\u2068\u202e༺Fox༻\u2069\u202c\n\u0085\ufeff' }).me.name, '༺Fox༻');
  assert.strictEqual(join(b, '100002', 'AVG', { name: 'A\ud83d B\u200dC\udc3b' }).me.name, 'A B\u200dC');
  ['\u202e\u2069', ' \n ', ''].forEach((name, i) => code(join(b, `10001${i}`, 'AVG', { name }), 'bad'));
  /* One registered with the script before keeps the name and the check when they save again without a change */
  const { t, id } = { t: join(b, '100005').token, id: '100005' };
  const row = b.sheets._data.rows.find(r => r[0] === id);
  row[1] = JSON.stringify({ ...JSON.parse(row[1]), name: 'Old\u2069 name', check: { result: 'ok', note: '', by: 'x', at: '2026-12-01T00:00:00Z' } });
  const { me } = b.call({ action: 'saveAccount', token: t, tag: 'AVG', rank: 'R3', name: 'Old\u2069 name' });
  assert.deepStrictEqual([me.name, me.check.result], ['Old\u2069 name', 'ok']);
});
/* An admin, a representative, a planner and Fox, who registered in a hurry */
function named(b) {
  ['100001', '100002', '100003'].forEach(id => join(b, id));
  b.admin('100001');
  const t = { boss: b.call({ action: 'login', id: '100001', pin: PIN }).token };
  b.call({ action: 'setRole', token: t.boss, id: '100002', role: 'rep', roleTag: 'AVG' });
  b.call({ action: 'setRole', token: t.boss, id: '100003', role: 'planner' });
  t.rep = b.call({ action: 'login', id: '100002', pin: PIN }).token;
  t.planner = b.call({ action: 'login', id: '100003', pin: PIN }).token;
  t.fox = join(b, '100009', 'AVG', { name: 'Frost Fox®' }).token;
  const list = who => b.call({ action: 'list', token: t[who] });
  const fox = (who = 'boss') => C.named(list(who).members.find(m => m.id === '100009'));
  const fix = (name, more = {}) => { const m = fox(); return b.call({ action: 'fixName', token: t.boss, id: '100009', own: C.ownName(m), was: m.name, name, ...more }); };
  const save = (name, tag = 'AVG') => b.call({ action: 'saveAccount', token: t.fox, tag, rank: 'R3', name });
  return { t, list, fox, fix, save, date: list('boss').battle, log: () => list('boss').names.map(n => [n.what, n.before, n.after, n.own, n.by]) };
}
const FOX = '༺Frost_Fox༻';
test('an admin corrects a name for the Roster, and the profile and the check stay', b => {
  const { t, list, fox, fix, date, log } = named(b);
  b.call({ action: 'saveTroops', token: t.fox, troops: { inf: { fc: 9, t: 11 } } });
  assert.ok(b.call({ action: 'verify', token: t.rep, id: '100009', result: 'ok', stamp: stamp(fox()) }).ok);
  const r = fix(`\u2068${FOX}\u2069 `);
  assert.ok(r.ok);
  assert.deepStrictEqual([r.member.name, r.member.fixed.name, r.member.fixed.of, r.member.fixed.by, r.names.length], ['Frost Fox®', FOX, 'Frost Fox®', 'Player 100001', 1]);
  ['boss', 'rep', 'planner'].forEach(who => assert.deepStrictEqual([fox(who).name, fox(who).own, fox(who).check.result], [FOX, 'Frost Fox®', 'ok'], who));
  const { me } = b.call({ action: 'me', token: t.fox });
  assert.deepStrictEqual([me.name, me.fixed, me.check.result], ['Frost Fox®', undefined, 'ok']);
  assert.deepStrictEqual(log(), [['corrected', 'Frost Fox®', FOX, 'Frost Fox®', 'Player 100001']]);
  assert.ok(['rep', 'planner'].every(who => list(who).names === undefined));
  assert.deepStrictEqual(b.sheets['Name corrections'].rows[1].slice(1), ['corrected', '100009', 'AVG', 'Frost Fox®', 'Frost Fox®', FOX, 'Player 100001']);
  assert.ok(b.sheets.Log.rows.some(l => l[2] === `corrected the name for the Roster to ${FOX}`));
  /* The tabs for reading: Members as registered, the others as the Roster */
  b.call({ action: 'saveBattle', token: t.fox, date, answer: 'yes', slots: '1111111111' });
  const rows = tab => JSON.stringify(b.sheets[tab].rows);
  assert.ok(rows('Members').includes('Frost Fox®') && !rows('Members').includes(FOX) && rows('Attendance').includes(FOX));
  b.call({ action: 'assign', token: t.planner, date, changes: [{ id: '100009', was: { leads: [], joins: [], text: '' }, to: { leads: [], joins: [], text: 'x' } }] });
  assert.ok(rows('Rally Plan').includes(FOX));
  assert.ok(fix('Fox 2').ok && rows('Rally Plan').includes('Fox 2'));
  b.clock.now = Date.parse(`${date}T13:00:00Z`);
  b.call({ action: 'mark', token: t.boss, date, marks: [{ id: '100009', was: '', to: 'yes' }] });
  assert.ok(rows('Who came').includes('Fox 2'));
  /* Verified again, asked to fix and taken back while the name is corrected: the check is about the registered one */
  assert.ok(b.call({ action: 'verify', token: t.rep, id: '100009', result: 'fix', note: 'x', stamp: stamp({ ...fox(), name: 'Frost Fox®' }) }).ok);
  assert.ok(b.call({ action: 'verify', token: t.rep, id: '100009', result: 'ok', stamp: stamp({ ...fox(), name: 'Frost Fox®' }) }).ok);
  b.call({ action: 'saveTroops', token: t.fox, troops: { inf: { fc: 9, t: 10 } } });
  assert.deepStrictEqual(C.sinceVerified(fox()).fresh.map(f => f.k), ['troop']);
});
test('a correction ends when the player saves another name, and can be taken back', b => {
  const { t, fox, fix, save, log } = named(b);
  fix(FOX);
  save('Frost Fox®', 'BBB'); // another alliance, the same name
  assert.strictEqual(fox().name, FOX);
  assert.strictEqual(save('Fox').me.name, 'Fox');
  assert.deepStrictEqual([fox().name, fox().own, fox().fixed], ['Fox', undefined, undefined]);
  save('Frost Fox®');
  assert.strictEqual(fox().name, 'Frost Fox®'); // it does not come back
  assert.deepStrictEqual(log()[0], ['ended', FOX, 'Fox', 'Fox', 'The player']);
  fix(FOX);
  save(FOX); // they did it themselves
  assert.deepStrictEqual([fox().name, fox().own], [FOX, undefined]);
  fix('Foxy'); fix('Foxglove');
  assert.ok(fix('').ok);
  assert.deepStrictEqual([fox().name, fox().fixed], [FOX, undefined]);
  fix('Foxy');
  assert.ok(fix(FOX).ok); // typing the registered name is the same
  assert.strictEqual(fox().fixed, undefined);
  assert.deepStrictEqual(log().slice(0, 6).map(l => l.slice(0, 3)), [['taken back', 'Foxy', FOX], ['corrected', FOX, 'Foxy'], ['taken back', 'Foxglove', FOX], ['corrected', 'Foxy', 'Foxglove'], ['corrected', FOX, 'Foxy'], ['ended', FOX, FOX]]);
  const n = log().length;
  assert.ok(fix('').ok && log().length === n); // nothing to take back
  assert.ok(b.call({ action: 'deleteMe', token: t.fox }).ok);
  assert.deepStrictEqual([log(), b.sheets['Name corrections'].rows.length], [[], 1]);
});
test('only admins correct names, never over what somebody else has just changed', b => {
  const { t, fox, fix, save } = named(b);
  const q = { action: 'fixName', id: '100009', own: 'Frost Fox®', was: 'Frost Fox®', name: FOX };
  ['rep', 'planner', 'fox'].forEach(who => code(b.call({ ...q, token: t[who] }), 'denied'));
  code(b.call(q), 'signin');
  code(b.call({ ...q, token: t.boss, id: '100777' }), 'denied');
  code(b.call({ ...q, token: t.boss, id: 'g1' }), 'bad');
  fix('Foxy');
  code(b.call({ ...q, token: t.boss }), 'changed'); // another admin was faster
  save('Fox');
  code(b.call({ ...q, token: t.boss, was: 'Foxy' }), 'changed'); // the player was faster
  [' ', '\u202e', 'x'.repeat(61)].forEach(name => code(fix(name), 'bad'));
  assert.strictEqual(fox().name, 'Fox');
  FANCY.forEach(name => { assert.ok(fix(name).ok, name); assert.strictEqual(fox().name, name); });
});
test('a Sheet from the version before gets the tab for names and loses nothing, and that version keeps the corrections', b => {
  const { t, fox, fix } = named(b);
  delete b.sheets['Name corrections'];
  const keep = () => JSON.stringify([Object.entries(b.sheets).filter(([k]) => !['Name corrections', 'Log', '_data'].includes(k)).map(([k, s]) => [k, s.rows]), b.props]);
  const before = keep();
  b.box.book = null;
  assert.strictEqual(fox().name, 'Frost Fox®');
  fix(FOX);
  assert.strictEqual(keep(), before);
  /* A script that knows no corrections: the player changes their name, and the correction made for the old one does not count for the new one */
  const row = b.sheets._data.rows.find(r => r[0] === '100009');
  row[1] = JSON.stringify({ ...JSON.parse(row[1]), name: 'Fox' });
  assert.deepStrictEqual([fox().name, fox().own], ['Fox', undefined]);
  assert.strictEqual(b.call({ action: 'saveAccount', token: t.fox, tag: 'AVG', rank: 'R3', name: 'Fox B' }).me.name, 'Fox B');
  assert.strictEqual(fox().name, 'Fox B');
});
test('the page and the Sheet agree on which names are the same', b => {
  const all = [...FANCY, ' ༺FROST_FOX༻\u200e', 'c\u0327ılgın_ayı', 'S p a c e', 'Fox', 'ısa'];
  all.forEach(x => all.forEach(y => assert.strictEqual(C.sameName({ tag: 'AVG', name: x }, { tag: 'avg', name: y }), b.box.sameName_({ tag: 'AVG', name: x }, { tag: 'avg', name: y }), `${x} ${y}`)));
});
test('admin updates a player profile and troops, player is notified and can confirm or self-correct', b => {
  const t = pair(b);
  t.chief(); t.troops();
  const rep = join(b, '100000003', 'BLS');
  const planner = join(b, '100000004', 'AVG');
  b.call({ action: 'setRole', token: t.boss.token, id: '100000003', role: 'rep', roleTag: 'BLS' });
  b.call({ action: 'setRole', token: t.boss.token, id: '100000004', role: 'planner' });
  b.call({ action: 'setSettings', token: t.boss.token, seeAll: true });
  const updatedChief = { ...CHIEF, power: 600, gear: { ...CHIEF.gear, helm: 'mythic-1-1' }, charms: { ...CHIEF.charms, helm: [4, 4, 4] } };
  const updatedTroops = { ...TROOP, inf: { fc: 10, t: 11, n: 650000 } };
  /* Only admins can update another player; stamp mismatch is rejected */
  for (const tok of [t.m.token, rep.token, planner.token]) {
    code(b.call({ action: 'adminSave', token: tok, id: '100000002', stamp: stamp(t.list()), chief: updatedChief, troops: updatedTroops }), 'denied');
  }
  code(b.call({ action: 'adminSave', token: t.boss.token, id: '100000002', stamp: 'stale', chief: updatedChief, troops: updatedTroops }), 'changed');
  /* Admin saves update: player is verified, notified with before/after, and edits flag is exposed */
  t.later();
  const res = b.call({ action: 'adminSave', token: t.boss.token, id: '100000002', stamp: stamp(t.list()), chief: updatedChief, troops: updatedTroops });
  assert.ok(res.ok && res.member.check.result === 'ok');
  assert.strictEqual(b.call({ action: 'list', token: t.boss.token }).edits, true);
  const me1 = b.call({ action: 'me', token: t.m.token }).me;
  assert.strictEqual(me1.adminEdit.by, 'Player 100000001');
  const diff1 = C.adminDiff(me1.adminEdit);
  assert.deepStrictEqual([diff1.hasChief, diff1.hasTroops], [true, true]);
  assert.ok(diff1.fresh.some(f => f.label === 'City power' && f.was === 512.5 && f.v === 600));
  assert.ok(diff1.fresh.some(f => f.label === 'Helm' && f.v === 'mythic-1-1'));
  assert.ok(diff1.fresh.some(f => f.label === 'Infantry'));
  /* Representative of another alliance never sees troop counts inside adminEdit */
  const repView = JSON.stringify(b.call({ action: 'list', token: rep.token }).members.find(x => x.id === '100000002').adminEdit);
  assert.ok(!/650000|500000|40000/.test(repView), repView);
  /* Repeated admin edit before player confirms preserves the original before snapshot */
  t.later();
  const res2 = b.call({ action: 'adminSave', token: t.boss.token, id: '100000002', stamp: stamp(t.list()), chief: { ...updatedChief, power: 625 }, troops: updatedTroops });
  assert.ok(res2.ok);
  const diff2 = C.adminDiff(b.call({ action: 'me', token: t.m.token }).me.adminEdit);
  assert.ok(diff2.fresh.some(f => f.label === 'City power' && f.was === 512.5 && f.v === 625));
  /* Player updating chief clears the chief portion of adminEdit while keeping troops notice */
  t.chief({ power: 630 });
  const afterChief = C.adminDiff(b.call({ action: 'me', token: t.m.token }).me.adminEdit);
  assert.deepStrictEqual([afterChief.hasChief, afterChief.hasTroops], [false, true]);
  /* Player updating troops clears the remaining adminEdit notice completely */
  t.troops({ inf: { fc: 10, t: 11, n: 660000 } });
  assert.strictEqual(b.call({ action: 'me', token: t.m.token }).me.adminEdit, undefined);
  /* Admin updates tag and rank, invalid tag/rank rejected, player saving account clears account notice */
  t.later();
  code(b.call({ action: 'adminSave', token: t.boss.token, id: '100000002', stamp: stamp(t.list()), tag: 'TOOLONG', rank: 'R4' }), 'bad');
  code(b.call({ action: 'adminSave', token: t.boss.token, id: '100000002', stamp: stamp(t.list()), tag: 'DAZ', rank: 'R9' }), 'bad');
  assert.ok(b.call({ action: 'adminSave', token: t.boss.token, id: '100000002', stamp: stamp(t.list()), tag: 'DAZ', rank: 'R4', chief: { ...CHIEF, power: 640 } }).ok);
  const meTag = b.call({ action: 'me', token: t.m.token }).me;
  assert.deepStrictEqual([meTag.tag, meTag.rank], ['DAZ', 'R4']);
  const diffTag = C.adminDiff(meTag.adminEdit);
  assert.deepStrictEqual([diffTag.hasAccount, diffTag.hasChief, diffTag.hasTroops], [true, true, false]);
  t.account({ tag: 'DAZ', rank: 'R4' });
  const afterAcct = C.adminDiff(b.call({ action: 'me', token: t.m.token }).me.adminEdit);
  assert.deepStrictEqual([afterAcct.hasAccount, afterAcct.hasChief], [false, true]);
  const ack = b.call({ action: 'ackAdminEdit', token: t.m.token });
  assert.ok(ack.ok && !ack.me.adminEdit);
  assert.strictEqual(b.call({ action: 'me', token: t.m.token }).me.adminEdit, undefined);
});
test('rally plan tracks active editors, blocks stale overwrites, and logs exact edit changes', b => {
  const a1 = join(b, '100000001', 'AVG', { name: 'AdminOne' });
  const a2 = join(b, '100000002', 'DAZ', { name: 'AdminTwo' });
  const p3 = join(b, '100000003', 'AVG', { name: 'FighterThree' });
  b.admin('100000001');
  b.call({ action: 'setRole', token: a1.token, id: '100000002', role: 'planner' });
  const date = a1.battle;
  const baseNow = Date.now();
  b.clock.now = baseNow;
  /* Both admins enter Rally Plan; AdminOne is actively editing */
  const pr1 = b.call({ action: 'planPresence', token: a1.token, date, rev: 0, editing: true });
  assert.strictEqual(pr1.editors.length, 1);
  assert.strictEqual(pr1.editors[0].editing, true);
  const pr2 = b.call({ action: 'planPresence', token: a2.token, date, rev: 0, editing: false });
  assert.strictEqual(pr2.editors.length, 2);
  assert.ok(pr2.editors.some(e => e.name === 'AdminOne' && e.editing));
  assert.ok(pr2.editors.some(e => e.name === 'AdminTwo' && !e.editing));
  /* Regular member cannot call planPresence */
  code(b.call({ action: 'planPresence', token: p3.token, date, rev: 0 }), 'denied');
  /* AdminOne saves heroes, ratios, and players -> logged in plan.log and Sheet Log */
  const g0 = { name: 'DAZ primary', leadRatio: '50/20/30', joinerRatio: '60/40/0', leadHeroes: ['gatot', 'sonya', 'hendrik'], joinerHeroes: ['jessie', 'jasser', 'seo-yoon', ''], leads: [{ id: '100000001', from: 0, to: 10 }], joiners: [{ id: '100000003', hero: '' }] };
  const s1 = b.call({ action: 'savePlan', token: a1.token, date, rev: 0, groups: [g0] });
  assert.strictEqual(s1.ok, true);
  assert.strictEqual(s1.plan.rev, 1);
  assert.strictEqual(s1.plan.log.length, 1);
  assert.strictEqual(s1.plan.log[0].by, 'AdminOne');
  assert.strictEqual(s1.plan.log[0].tag, 'AVG');
  assert.ok(s1.plan.log[0].changes.some(c => c.includes('Added group "DAZ primary"')));
  const logRow = b.sheets.Log.rows[b.sheets.Log.rows.length - 1];
  assert.strictEqual(logRow[1], 'AdminOne');
  assert.ok(logRow[2].includes('Added group "DAZ primary"'));
  /* AdminTwo heartbeat with old rev=0 detects newer rev=1 and receives the newest plan */
  const pr2After = b.call({ action: 'planPresence', token: a2.token, date, rev: 0, editing: true });
  assert.strictEqual(pr2After.rev, 1);
  assert.strictEqual(pr2After.by, 'AdminOne');
  assert.ok(pr2After.plan && pr2After.plan.rev === 1);
  /* AdminTwo trying to save with stale rev=0 is blocked */
  code(b.call({ action: 'savePlan', token: a2.token, date, rev: 0, groups: [{ ...g0, leadRatio: '10/10/80' }] }), 'changed');
  /* AdminTwo saves with current rev=1, editing ratio + adding a joiner -> exact diff logged */
  const s2 = b.call({ action: 'savePlan', token: a2.token, date, rev: 1, groups: [{ ...g0, leadRatio: '50/50/0', joiners: [{ id: '100000003', hero: '' }, { id: '100000002', hero: '' }] }] });
  assert.strictEqual(s2.ok, true);
  assert.strictEqual(s2.plan.rev, 2);
  assert.strictEqual(s2.plan.log[0].by, 'AdminTwo');
  assert.ok(s2.plan.log[0].changes.some(c => c.includes('Lead ratio 50/20/30 -> 50/50/0')));
  assert.ok(s2.plan.log[0].changes.some(c => c.includes('+Joiner [DAZ] AdminTwo')));
  /* Leaving removes editor; advancing clock >90s expires stale editor */
  const left = b.call({ action: 'planPresence', token: a2.token, date, rev: 2, leave: true });
  assert.strictEqual(left.editors.some(e => e.id === '100000002'), false);
  b.clock.now = baseNow + 95000;
  const expired = b.call({ action: 'list', token: a1.token });
  assert.strictEqual(expired.editors.length, 0);
});
test('RBAC: XPRO & LadyLove founder Super Admins, Alliance Admin, Planner, and Alliance Rep guardrails', b => {
  const xpro = join(b, '200000001', 'AVG', { name: 'XPRO' });
  const lady = join(b, '200000002', 'AVG', { name: 'Lady Love' });
  const legacy = join(b, '200000003', 'AVG', { name: 'OldAdmin' });
  const aadmin = join(b, '200000004', 'AVG', { name: 'AvgBoss' });
  const r4 = join(b, '200000005', 'AVG', { name: 'AvgR4' });
  const viewer = join(b, '200000006', 'AVG', { name: 'AvgViewer' });
  const planner = join(b, '200000007', 'DAZ', { name: 'StatePlanner' });
  const avgMem = join(b, '200000008', 'AVG', { name: 'AvgFighter' });
  const dazMem = join(b, '200000009', 'DAZ', { name: 'DazFighter' });
  /* Simulate pre-RBAC Sheet records: role='admin' with no saved access object */
  ['200000001', '200000002', '200000003'].forEach(id => {
    const rec = record(b, id);
    const m = rec.get();
    m.role = 'admin';
    delete m.access;
    rec.set(m);
  });
  /* Founders XPRO & Lady Love automatically get Super Admin; legacy non-founder admin cannot manage roles */
  assert.strictEqual(b.call({ action: 'me', token: xpro.token }).me.access.manageAdmins, true);
  assert.strictEqual(b.call({ action: 'me', token: lady.token }).me.access.manageAdmins, true);
  assert.strictEqual(b.call({ action: 'me', token: legacy.token }).me.access.manageAdmins, false);
  code(b.call({ action: 'setRole', token: legacy.token, id: '200000004', preset: 'rep_viewer', roleTag: 'AVG' }), 'denied');
  /* LadyLove promotes AvgBoss to Alliance Admin (AVG) and StatePlanner to Rally Planner */
  const setAA = b.call({ action: 'setRole', token: lady.token, id: '200000004', preset: 'alliance_admin', roleTag: 'AVG' });
  assert.strictEqual(setAA.ok, true);
  assert.strictEqual(setAA.member.access.manageAdmins, true);
  assert.strictEqual(setAA.member.access.scope, 'own');
  assert.strictEqual(setAA.member.access.manageSettings, false);
  const setPl = b.call({ action: 'setRole', token: lady.token, id: '200000007', preset: 'planner' });
  assert.strictEqual(setPl.ok, true);
  assert.strictEqual(setPl.member.access.editPlan, true);
  assert.strictEqual(setPl.member.access.editProfile, false);
  /* Alliance Admin can create R4 Editor & View-only roles ONLY inside AVG */
  const setR4 = b.call({ action: 'setRole', token: aadmin.token, id: '200000005', preset: 'rep_editor', roleTag: 'DAZ' });
  assert.strictEqual(setR4.ok, true);
  assert.strictEqual(setR4.member.roleTag, 'AVG'); // Forced to own alliance even if DAZ was sent
  assert.strictEqual(setR4.member.access.editProfile, true);
  assert.strictEqual(setR4.member.access.viewAll, false);
  const setVw = b.call({ action: 'setRole', token: aadmin.token, id: '200000006', preset: 'rep_viewer', roleTag: 'AVG' });
  assert.strictEqual(setVw.ok, true);
  assert.strictEqual(setVw.member.access.verify, false);
  assert.strictEqual(setVw.member.access.editProfile, false);
  /* Alliance Admin is blocked from touching DAZ players, state-wide staff, Planner preset, or escalating to state-wide */
  code(b.call({ action: 'setRole', token: aadmin.token, id: '200000009', preset: 'rep_viewer', roleTag: 'DAZ' }), 'denied');
  code(b.call({ action: 'setRole', token: aadmin.token, id: '200000001', role: '' }), 'denied');
  code(b.call({ action: 'setRole', token: aadmin.token, id: '200000007', role: '' }), 'denied');
  code(b.call({ action: 'setRole', token: aadmin.token, id: '200000008', preset: 'planner' }), 'denied');
  const escalated = b.call({ action: 'setRole', token: aadmin.token, id: '200000005', role: 'admin', access: { scope: 'all', manageAdmins: true, manageSettings: true, editPlan: true, editProfile: true, verify: true, pages: { roster: true, plan: true, settings: true } } });
  assert.strictEqual(escalated.ok, true);
  assert.strictEqual(escalated.member.access.scope, 'own');
  assert.strictEqual(escalated.member.access.manageSettings, false);
  assert.strictEqual(escalated.member.access.editPlan, false);
  assert.strictEqual(escalated.member.access.pages.plan, false);
  /* What a Super Admin gave for the Rally Plan stays when the Alliance Admin changes something else */
  const given = b.call({ action: 'setRole', token: lady.token, id: '200000005', role: 'rep', roleTag: 'AVG', access: { ...setR4.member.access, pages: { ...setR4.member.access.pages, plan: true } } });
  assert.strictEqual(given.member.access.pages.plan, true);
  assert.strictEqual(given.member.access.editPlan, false);
  assert.ok(b.call({ action: 'list', token: r4.token }).plan);
  code(b.call({ action: 'savePlan', token: r4.token, date: xpro.battle, rev: 0, groups: [] }), 'denied');
  const other = b.call({ action: 'setRole', token: aadmin.token, id: '200000005', role: 'rep', access: { ...setR4.member.access, verify: false, editPlan: true } });
  assert.strictEqual(other.member.access.verify, false);
  assert.strictEqual(other.member.access.pages.plan, true);
  assert.strictEqual(other.member.access.editPlan, false);
  b.call({ action: 'setRole', token: lady.token, id: '200000005', preset: 'rep_editor', roleTag: 'AVG' });
  /* Re-set AvgR4 back to standard rep_editor for R4 tests */
  b.call({ action: 'setRole', token: aadmin.token, id: '200000005', preset: 'rep_editor', roleTag: 'AVG' });
  /* Alliance Rep (R4) can edit & add AVG players, but cannot move them to DAZ or touch DAZ players or staff */
  b.call({ action: 'saveTroops', token: dazMem.token, troops: { inf: { fc: 9, t: 11, n: 222222 } } });
  assert.strictEqual(b.call({ action: 'list', token: r4.token }).members.some(m => m.id === '200000009'), false);
  assert.strictEqual(b.call({ action: 'adminSave', token: r4.token, id: '200000008', power: 420.5 }).ok, true);
  code(b.call({ action: 'adminSave', token: r4.token, id: '200000008', tag: 'DAZ' }), 'denied');
  code(b.call({ action: 'adminSave', token: r4.token, id: '200000009', power: 500 }), 'denied');
  code(b.call({ action: 'saveGuests', token: r4.token, date: xpro.battle, players: [{ tag: 'DAZ', name: 'BadGuest' }] }), 'denied');
  assert.strictEqual(b.call({ action: 'saveGuests', token: r4.token, date: xpro.battle, players: [{ tag: 'AVG', name: 'AvgGuest' }] }).ok, true);
  code(b.call({ action: 'resetPin', token: r4.token, id: '200000006' }), 'denied'); // Cannot reset PIN of another staff member
  assert.strictEqual(b.call({ action: 'resetPin', token: r4.token, id: '200000008' }).ok, true); // Can reset PIN of regular AVG member
  code(b.call({ action: 'setSettings', token: r4.token, closed: true }), 'denied');
  /* Toggling viewAll: true lets R4 see DAZ players read-only without troop counts */
  b.call({ action: 'setRole', token: aadmin.token, id: '200000005', preset: 'rep_editor', roleTag: 'AVG', access: { ...b.call({ action: 'me', token: r4.token }).me.access, viewAll: true } });
  const r4List = b.call({ action: 'list', token: r4.token });
  const seenDaz = r4List.members.find(m => m.id === '200000009');
  assert.ok(seenDaz && seenDaz.mine === false);
  assert.ok(!JSON.stringify(seenDaz.troops).includes('222222'));
  code(b.call({ action: 'adminSave', token: r4.token, id: '200000009', power: 600 }), 'denied');
  /* Alliance Rep (View only) cannot verify, edit profiles, add guests, reset PINs, or remove */
  code(b.call({ action: 'verify', token: viewer.token, id: '200000008', result: 'ok', stamp: stamp(avgMem.me) }), 'denied');
  code(b.call({ action: 'adminSave', token: viewer.token, id: '200000008', power: 400 }), 'denied');
  code(b.call({ action: 'saveGuests', token: viewer.token, date: xpro.battle, players: [{ tag: 'AVG', name: 'Nope' }] }), 'denied');
  code(b.call({ action: 'resetPin', token: viewer.token, id: '200000008' }), 'denied');
  code(b.call({ action: 'remove', token: viewer.token, id: '200000008' }), 'denied');
  /* Rally Planner sees all alliances & edits Rally Plan, but cannot edit profiles, verify, manage roles, or change settings */
  assert.ok(b.call({ action: 'list', token: planner.token }).members.some(m => m.id === '200000008'));
  code(b.call({ action: 'adminSave', token: planner.token, id: '200000008', power: 410 }), 'denied');
  code(b.call({ action: 'verify', token: planner.token, id: '200000008', result: 'ok', stamp: stamp(avgMem.me) }), 'denied');
  code(b.call({ action: 'setRole', token: planner.token, id: '200000008', preset: 'rep_viewer', roleTag: 'AVG' }), 'denied');
  code(b.call({ action: 'setSettings', token: planner.token, closed: true }), 'denied');
  /* Anti-lockout: Super Admin cannot self-demote or remove the last remaining Super Admin */
  code(b.call({ action: 'setRole', token: xpro.token, id: '200000001', role: '' }), 'denied');
  assert.strictEqual(b.call({ action: 'setRole', token: xpro.token, id: '200000002', role: '' }).ok, true);
  // Now XPRO is the only Super Admin; make LadyLove Super Admin again? Wait: test trying to remove XPRO isn't allowed by self or others
  assert.strictEqual(b.call({ action: 'setRole', token: xpro.token, id: '200000002', preset: 'site_admin' }).ok, true);
  assert.strictEqual(b.call({ action: 'setRole', token: lady.token, id: '200000001', role: '' }).ok, true);
  code(b.call({ action: 'setRole', token: lady.token, id: '200000002', role: '' }), 'denied');
  code(b.call({ action: 'remove', token: lady.token, id: '200000002' }), 'denied');
});
test('saveBattle persists Ultra Value Monthly Card (Auto-Help) and clears it when unable to join', b => {
  const boss = join(b, '100000001');
  const p1 = join(b, '100000002');
  b.admin('100000001');
  const r1 = b.call({ action: 'saveBattle', token: p1.token, date: p1.battle, answer: 'yes', slots: '1111100000', autoHelp: 'yes' });
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(r1.battles[0].autoHelp, 'yes');
  const listed = b.call({ action: 'list', token: boss.token });
  assert.strictEqual(listed.attendance.find(a => a.id === '100000002').autoHelp, 'yes');
  /* Invalid autoHelp value is ignored (stored as empty), and answer: 'no' clears autoHelp */
  const r2 = b.call({ action: 'saveBattle', token: p1.token, date: p1.battle, answer: 'yes', slots: '1111111111', autoHelp: 'bogus' });
  assert.strictEqual(r2.battles[0].autoHelp, '');
  const r3 = b.call({ action: 'saveBattle', token: p1.token, date: p1.battle, answer: 'no', slots: '0000000000', autoHelp: 'yes' });
  assert.strictEqual(r3.battles[0].autoHelp, '');
});
/* Earlier versions */
const HOUR = 3600000;
const gearAt = (t, n) => ({ power: 500 + n, fc: 8, gear: { coat: `mythic-${t}-${n % 4}`, ring: 'mythic-1-0' }, charms: { coat: [5, 5, n % 19] } });
const ARMY = (t, n) => ({ inf: { fc: 8, t, n }, lan: { fc: 8, t: 10 }, mrk: null, more: [{ k: 'inf', fc: 8, t: 9, n: 50 }] });
const versRow = (b, id) => b.sheets._versions.rows.find(r => r[0] === id);
test('earlier versions: clearing, going back, and a check that comes back with the values', b => {
  b.clock.now = Date.UTC(2026, 11, 28, 8);
  const boss = join(b, '100000001');
  b.admin('100000001');
  const { token, versions } = join(b, '100000002');
  assert.strictEqual(versions, true);
  const ask = (action, more) => b.call({ action, token, ...more });
  assert.deepStrictEqual([ask('versions').chief, ask('versions').troops], [[], []]);
  let me = ask('saveChief', { chief: { ...gearAt(1, 1), from: 'auto' } }).me;
  me = ask('saveTroops', { troops: ARMY(10, 5) }).me;
  assert.strictEqual(b.call({ action: 'verify', token: boss.token, id: me.id, result: 'ok', stamp: stamp(me) }).ok, true);
  b.clock.now += HOUR;
  const empty = ask('saveChief', { clear: true });
  assert.deepStrictEqual([empty.me.chief, empty.me.check, !!empty.me.troops], [null, null, true]);
  const { chief, troops } = ask('versions');
  assert.deepStrictEqual(chief.map(x => !!x.v), [true, false]);
  assert.strictEqual(troops.length, 1);
  const back = ask('saveChief', { chief: C.unpackPart('chief', chief[0]) }).me;
  const plain = ({ at, ...c }) => c;
  assert.deepStrictEqual(plain(back.chief), plain(me.chief)); // also that it was read from screenshots
  assert.strictEqual(back.check.result, 'ok');
  ask('saveTroops', { clear: true });
  assert.deepStrictEqual(plain(ask('saveTroops', { troops: C.unpackPart('troops', troops[0]) }).me.troops), plain(me.troops));
  /* Only "clear" itself empties a part, and the same values again add nothing */
  const n = ask('versions').chief.length;
  ask('saveChief', { chief: C.unpackPart('chief', chief[0]) });
  assert.strictEqual(ask('versions').chief.length, n);
  /* Never in what others get, and gone with the player */
  assert.ok(!JSON.stringify(b.call({ action: 'list', token: boss.token })).includes('"versions"'));
  assert.deepStrictEqual(b.call({ action: 'versions', token: boss.token, id: me.id }).chief, []);
  code(b.call({ action: 'versions' }), 'signin');
  /* An admin's change stands with the admin's name */
  const was = b.call({ action: 'list', token: boss.token }).members.find(m => m.id === me.id);
  b.call({ action: 'adminSave', token: boss.token, id: me.id, stamp: stamp(was), chief: gearAt(2, 2) });
  assert.strictEqual(ask('versions').chief.pop().w, 'Player 100000001');
  assert.ok(versRow(b, me.id) && b.sheets._versions.hidden);
  ask('deleteMe');
  assert.ok(!versRow(b, me.id));
});
test('earlier versions: what is kept over a year, the same in core.js', b => {
  b.clock.now = Date.UTC(2026, 11, 28, 8);
  let { token } = join(b, '100000002');
  let mine = [];
  let all = 0;
  for (let round = 0; round < 13; round += 1) {
    for (let i = 0; i < 12; i += 1) {
      const out = b.call({ action: 'saveChief', token, chief: gearAt(round % 3, all) });
      mine = C.addVersion(mine, { a: out.me.chief.at, b: out.battle, v: C.packPart('chief', out.me.chief) });
      all += 1;
      b.clock.now += i < 2 ? HOUR / 4 : 10 * HOUR;
    }
    b.clock.now += 28 * 24 * HOUR - 2 * HOUR / 4 - 10 * 10 * HOUR;
    ({ token } = b.call({ action: 'login', id: '100000002', pin: PIN }));
  }
  const { chief } = b.call({ action: 'versions', token });
  assert.deepStrictEqual(chief.length, mine.length);
  assert.deepStrictEqual(chief, JSON.parse(JSON.stringify(mine)));
  assert.strictEqual(chief.length, 10 + 1 + 12); // the newest 10, the start, and one before each of the 12 earlier battles
  assert.strictEqual(chief[0].v[0], 502); // the start: corrected twice within the first hour
  assert.ok(versRow(b, '100000002')[1].length < 6000);
  const p = C.progress({ chief, troops: [] });
  assert.strictEqual(p.rounds.length, 13);
  p.rounds.slice(1).forEach((r, i) => assert.deepStrictEqual(r.before, p.rounds[i].after));
});
test('earlier versions: the longest troop lists still fit in a cell', b => {
  join(b, '100000002');
  for (let i = 0; i < 60; i += 1) {
    const more = Array.from({ length: 40 }, (_, k) => ({ k: 'lan', fc: 10, t: 12, n: 99999000 - i - k }));
    b.clock.now = Date.UTC(2027, 0, 3) + i * 28 * 24 * HOUR;
    const t = b.call({ action: 'login', id: '100000002', pin: PIN }).token;
    assert.strictEqual(b.call({ action: 'saveTroops', token: t, troops: { ...ARMY(10, i), more } }).ok, true, `${i}`);
  }
  assert.ok(versRow(b, '100000002')[2].length <= 45000);
});
test('earlier versions: a record from before starts with what it still knows, and an older copy of the Sheet adds more', b => {
  b.clock.now = Date.UTC(2026, 11, 28, 8);
  const boss = join(b, '100000001');
  b.admin('100000001');
  const { token } = join(b, '100000002');
  const ask = (action, more) => b.call({ action, token, ...more });
  ask('saveChief', { chief: gearAt(0, 1) });
  const copy = { getSheetByName: n => b.sheets[n] && { getLastRow: () => rows.length, getLastColumn: () => 3, getRange: () => ({ getValues: () => rows.slice(1) }) } };
  const rows = JSON.parse(JSON.stringify(b.sheets._data.rows));
  b.clock.now += 5 * HOUR;
  const me = ask('saveChief', { chief: gearAt(1, 2) }).me;
  b.call({ action: 'verify', token: boss.token, id: me.id, result: 'ok', stamp: stamp(me) });
  b.clock.now += 5 * HOUR;
  ask('saveChief', { chief: gearAt(2, 3) });
  b.sheets._versions.rows.length = 1; // as the script before this one left it
  assert.deepStrictEqual(ask('versions').chief.map(x => x.v[0]), [502, 503]); // the verified one, and the one now
  const add = id => { b.answers.push(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`); b.box.addFromCopy(); return b.said[b.said.length - 1]; };
  const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd';
  b.copies[id] = copy;
  const now = JSON.stringify(b.sheets._data.rows);
  assert.match(add(id), /earlier version: 1\./);
  assert.deepStrictEqual(ask('versions').chief.map(x => x.v[0]), [501, 502, 503]);
  assert.match(add(id), /earlier version: 0\./);
  assert.strictEqual(JSON.stringify(b.sheets._data.rows), now);
  b.copies[id] = { getSheetByName: () => null };
  assert.match(add(id), /Nothing was changed/);
  ask('saveChief', { chief: gearAt(2, 7) });
  assert.deepStrictEqual(ask('versions').chief.map(x => x.v[0]), [501, 502, 503, 507]);
});
/* ---- The castle map ---- */
const castleCast = b => {
  const out = { boss: join(b, '100000001', 'AVG') };
  b.admin('100000001');
  ['100000002', '100000003', '100000004', '100000005'].forEach(id => { out[id] = join(b, id, id === '100000005' ? 'ZZZ' : 'AVG'); });
  out.planner = b.call({ action: 'setRole', token: out.boss.token, id: '100000002', preset: 'planner' });
  out.ask = (who, action, more) => b.call({ action, token: (who === 'boss' ? out.boss : out[who]).token, date: out.boss.battle, ...more });
  out.save = (who, sets, more) => out.ask(who, 'saveCastle', { sets, ...more });
  return out;
};
const spot = (i, was, to) => ({ k: 'spot', i, was, to });
test('castle map: saved one by one, kept for the battle, spheres and speeds kept for good', b => {
  const t = castleCast(b);
  const first = t.ask('boss', 'castle');
  assert.deepStrictEqual([first.ok, first.open, first.map.spots, first.map.base], [true, false, {}, { bonus: 0, pet: 8 }]);
  const one = t.save('boss', [[spot('100000003', null, [606, 596])], [{ k: 'sphere', i: '100000003', was: 0, to: 4 }], [{ k: 'speed', i: '100000003', was: null, to: { bonus: 12.5, pet: 6 } }], [{ k: 'quad', i: 'NW', was: '', to: '*' }, { k: 'enemy', i: 'enemy', was: '', to: '2930' }], [{ k: 'base', i: 'base', was: { bonus: 0, pet: 8 }, to: { bonus: 5, pet: 7 } }]], { who: { 100000003: ['DAZ primary', 1], 100000004: ['not placed', 1] } });
  assert.ok(one.ok, one.error);
  assert.deepStrictEqual(one.missed, []);
  assert.deepStrictEqual(one.people, { 100000003: { name: 'Player 100000003', tag: 'AVG', fc: 0, group: 'DAZ primary', lead: true } });
  assert.deepStrictEqual(one.map, { spots: { 100000003: [606, 596] }, quads: { NW: '*', NE: '', SW: '', SE: '' }, holds: { C: '', N: '', E: '', S: '', W: '' }, enemy: '2930', base: { bonus: 5, pet: 7 }, spheres: { 100000003: 4 }, speeds: { 100000003: { bonus: 12.5, pet: 6 } }, allySpeeds: {} });
  assert.deepStrictEqual(t.ask('100000002', 'castle', { rev: one.rev }), { ok: true, rev: one.rev, open: false }); // nothing new: a short answer
  assert.strictEqual(b.sheets._castle.hidden, true);
  const logged = b.sheets.Log.rows.length;
  assert.strictEqual(t.save('boss', []).rev, one.rev); // nothing to save changes nothing
  assert.strictEqual(b.sheets.Log.rows.length, logged);
  /* The next battle starts empty, but everybody keeps their sphere and speed */
  b.call({ action: 'openCastle', token: t.boss.token, date: t.boss.battle, open: true });
  assert.strictEqual(b.call({ action: 'me', token: t['100000003'].token }).castle.open, true);
  b.clock.now = Date.parse(`${t.boss.battle}T18:00:00Z`);
  const me = b.call({ action: 'me', token: t.boss.token });
  assert.notStrictEqual(me.battle, t.boss.battle);
  assert.strictEqual(me.castle.open, false);
  code(t.ask('boss', 'castle'), 'date');
  const next = b.call({ action: 'castle', token: t.boss.token, date: me.battle });
  assert.deepStrictEqual([next.map.spots, next.map.spheres, next.map.quads.NW], [{}, { 100000003: 4 }, '']);
});
test('castle map: one march speed for each alliance, kept for good, and a Sheet from before it keeps what it has', b => {
  const t = castleCast(b);
  const ally = (i, was, to) => ({ k: 'ally', i, was: was === null ? null : { bonus: was }, to: to === null ? null : { bonus: to } });
  t.save('boss', [[{ k: 'speed', i: '100000003', was: null, to: { bonus: 12.5, pet: 6 } }], [{ k: 'sphere', i: '100000003', was: 0, to: 4 }]]);
  const row = b.sheets._castle.rows.find(r => r[0] === 'players'); // as the script before 34.25.0 left it
  row[2] = JSON.stringify({ spheres: { 100000003: 4 }, speeds: { 100000003: { bonus: 12.5, pet: 6 } } });
  assert.deepStrictEqual(t.ask('boss', 'castle').map.allySpeeds, {});
  let r = t.save('boss', [[ally('DAZ', null, 20.5)], [ally('ASH', null, 0)], [ally('BLS', null, 5)]]);
  assert.deepStrictEqual([r.missed, r.map.allySpeeds], [[], { DAZ: { bonus: 20.5 }, ASH: { bonus: 0 }, BLS: { bonus: 5 } }]);
  r = t.save('100000002', [[ally('DAZ', null, 30)], [ally('BLS', 5, null)], [ally('ASH', 0, 10)]]);
  assert.deepStrictEqual([r.missed, r.map.allySpeeds], [[{ n: 0, by: 'Player 100000001' }], { DAZ: { bonus: 20.5 }, ASH: { bonus: 10 } }]);
  assert.deepStrictEqual([r.map.speeds, r.map.spheres], [{ 100000003: { bonus: 12.5, pet: 6 } }, { 100000003: 4 }]);
  const said = b.sheets.Log.rows.map(x => x.join(' ')).filter(x => x.includes('alliance march speed'));
  assert.match(said[0], /castle map: DAZ alliance march speed = 20\.5%, new; ASH alliance march speed = 0%, new; BLS alliance march speed = 5%, new/);
  assert.match(said[1], /castle map: BLS alliance march speed = default, was 5%; ASH alliance march speed = 10%, was 0%/);
  [ally('daz', null, 5), ally('__proto__', null, 5), ally('DAZ•AVG', null, 5), ally('', null, 5), ally('AVG', null, 501), ally('AVG', null, -1)].forEach(x => code(t.save('boss', [[x]]), 'bad'));
  code(t.save('100000004', [[ally('AVG', null, 5)]]), 'denied');
  b.clock.now = Date.parse(`${t.boss.battle}T18:00:00Z`);
  const next = b.call({ action: 'castle', token: t.boss.token, date: b.call({ action: 'me', token: t.boss.token }).battle });
  assert.deepStrictEqual([next.map.allySpeeds, next.map.speeds], [{ DAZ: { bonus: 20.5 }, ASH: { bonus: 10 } }, { 100000003: { bonus: 12.5, pet: 6 } }]);
});
test('castle map: two admins at once. The first one counts, and the second one hears who it was', b => {
  const t = castleCast(b);
  const A = '100000003';
  const B = '100000004';
  assert.deepStrictEqual(t.save('boss', [[spot(A, null, [606, 596])]]).missed, []);
  /* the same player, another spot */
  let r = t.save('100000002', [[spot(A, null, [608, 594])]]);
  assert.deepStrictEqual([r.missed, r.map.spots], [[{ n: 0, by: 'Player 100000001' }], { [A]: [606, 596] }]);
  /* another player, the same spot or half of it. The other sets of the same save still count. */
  r = t.save('100000002', [[spot(B, null, [607, 597])], [{ k: 'sphere', i: B, was: 0, to: 2 }]]);
  assert.deepStrictEqual([r.missed, r.map.spots, r.map.spheres], [[{ n: 0, by: 'Player 100000001' }], { [A]: [606, 596] }, { [B]: 2 }]);
  /* sent twice, because the first answer got lost */
  const set = [[spot(B, null, [610, 594])]];
  const once = t.save('100000002', set);
  const again = t.save('100000002', set);
  assert.deepStrictEqual([again.missed, again.rev], [[], once.rev]);
  /* two change places, whole or not at all */
  r = t.save('100000002', [[spot(A, [606, 596], [610, 594]), spot(B, [610, 594], [606, 596])]]);
  assert.deepStrictEqual([r.missed, r.map.spots], [[], { [A]: [610, 594], [B]: [606, 596] }]);
  r = t.save('boss', [[spot(A, [606, 596], null), spot(B, [606, 596], [612, 594])]]);
  assert.deepStrictEqual([r.missed, r.map.spots], [[{ n: 0, by: 'Player 100000002' }], { [A]: [610, 594], [B]: [606, 596] }]);
  /* a player who is gone */
  assert.deepStrictEqual(t.save('boss', [[spot('100000099', null, [612, 594])]]).missed, [{ n: 0, by: '' }]);
});
test('castle map: no city where none fits, and nothing that is not a change', b => {
  const t = castleCast(b);
  const A = '100000003';
  [[604, 604], [594, 594], [616, 582], [580, 600], [617, 600]].forEach(to => code(t.save('boss', [[spot(A, null, to)]]), 'bad'));
  [[[spot('x', null, [606, 596])]], [[{ k: 'spot', i: A, was: null, to: [606.5, 596] }]], [[{ k: 'sphere', i: A, was: 0, to: 7 }]], [[{ k: 'speed', i: A, was: null, to: { bonus: -1 } }]], [[{ k: 'quad', i: '__proto__', was: '', to: 'DAZ' }]], [[{ k: 'role', i: A, was: '', to: 'admin' }]], [[]], 'x', null].forEach(sets => code(t.save('boss', sets), 'bad'));
  assert.deepStrictEqual(t.ask('boss', 'castle').map.spots, {});
});
test('castle map: who may see it and who may change it', b => {
  const t = castleCast(b);
  t.save('boss', [[spot('100000003', null, [606, 596])]], { who: { 100000003: ['DAZ primary', 1] } });
  /* A player: nothing at all while it is hidden */
  const no = t.ask('100000004', 'castle');
  code(no, 'closed');
  assert.deepStrictEqual(Object.keys(no).sort(), ['code', 'error', 'ok']);
  code(t.save('100000004', [[spot('100000004', null, [608, 594])]]), 'denied');
  code(t.ask('100000004', 'openCastle', { open: true }), 'denied');
  code(t.ask('100000002', 'openCastle', { open: true }), 'denied'); // a Rally Planner
  code(b.call({ action: 'castle', date: t.boss.battle }), 'signin');
  /* shown: the whole map, to look at */
  assert.strictEqual(t.ask('boss', 'openCastle', { open: true }).open, true);
  const see = t.ask('100000005', 'castle');
  assert.deepStrictEqual([see.ok, see.open, see.map.spots, see.people['100000003'].group], [true, true, { 100000003: [606, 596] }, 'DAZ primary']);
  code(t.save('100000005', [[spot('100000005', null, [608, 594])]]), 'denied');
  t.ask('boss', 'openCastle', { open: false });
  code(t.ask('100000005', 'castle'), 'closed');
  /* the two switches. Without them, a role has what it has for the Rally Plan. */
  const give = access => b.call({ action: 'setRole', token: t.boss.token, id: '100000004', role: 'rep', roleTag: 'AVG', access }).member.access;
  const pages = { roster: true, insights: true, history: true, sheet: true, plan: false, settings: false };
  let a = give({ scope: 'own', editPlan: false, pages });
  assert.deepStrictEqual([a.pages.castle, a.editCastle], [false, false]);
  code(t.ask('100000004', 'castle'), 'closed');
  a = give({ scope: 'own', editPlan: false, editCastle: false, pages: { ...pages, castle: true } });
  assert.deepStrictEqual([a.pages.castle, a.pages.plan, a.editCastle], [true, false, false]);
  assert.strictEqual(t.ask('100000004', 'castle').ok, true);
  code(t.save('100000004', [[spot('100000004', null, [608, 594])]]), 'denied');
  a = give({ scope: 'own', editPlan: false, editCastle: true, pages });
  assert.deepStrictEqual([a.pages.castle, a.pages.plan, a.editPlan, a.editCastle], [true, true, false, true]);
  assert.strictEqual(t.save('100000004', [[spot('100000004', null, [608, 594])]]).ok, true);
  /* A page from before the map: nobody gets more there than they had */
  give({ scope: 'own', editPlan: true, editCastle: false, pages: { ...pages, plan: true, castle: false } });
  a = give({ scope: 'own', editPlan: true, pages: { ...pages, plan: true } });
  assert.deepStrictEqual([a.pages.castle, a.editCastle, a.editPlan], [false, false, true]);
  /* An Alliance Admin can't give it */
  b.call({ action: 'setRole', token: t.boss.token, id: '100000003', preset: 'alliance_admin', roleTag: 'AVG' });
  const by = b.call({ action: 'setRole', token: t['100000003'].token, id: '100000004', role: 'rep', access: { scope: 'own', editPlan: true, editCastle: true, pages: { ...pages, castle: true } } });
  assert.deepStrictEqual([by.member.access.pages.castle, by.member.access.editCastle], [false, false]);
  /* Roles that were saved before the map */
  const row = b.sheets._data.rows.find(r => r[0] === '100000002');
  const m = JSON.parse(row[1]);
  delete m.access.editCastle; delete m.access.pages.castle;
  row[1] = JSON.stringify(m);
  const old = b.call({ action: 'me', token: t['100000002'].token }).me.access;
  assert.deepStrictEqual([old.pages.castle, old.editCastle], [true, true]);
});
test('castle map: players who leave, and rows added by hand', b => {
  const t = castleCast(b);
  const g = b.call({ action: 'saveGuests', token: t.boss.token, date: t.boss.battle, players: [{ tag: 'AVG', name: 'By hand', troops: {} }, { tag: 'AVG', name: 'Another', troops: {} }] }).members.map(m => m.id);
  const r = t.save('boss', [[spot(g[0], null, [606, 596])], [spot(g[1], null, [608, 594])], [{ k: 'sphere', i: g[0], was: 0, to: 3 }], [spot('100000003', null, [610, 592])], [{ k: 'sphere', i: '100000003', was: 0, to: 5 }]], { who: { [g[0]]: ['ASH GROUP 1', 0] } });
  assert.deepStrictEqual([r.missed, r.people[g[0]].name], [[], 'By hand']);
  join(b, '100000007', 'AVG', { name: 'by HAND' }); // the same name: their row becomes theirs
  let now = t.ask('boss', 'castle');
  assert.deepStrictEqual([now.map.spots['100000007'], now.map.spheres, now.people['100000007'].group, now.map.spots[g[0]]], [[606, 596], { 100000007: 3, 100000003: 5 }, 'ASH GROUP 1', undefined]);
  b.call({ action: 'remove', token: t.boss.token, id: g[1] });
  b.call({ action: 'deleteMe', token: t['100000003'].token });
  now = t.ask('boss', 'castle');
  assert.deepStrictEqual([Object.keys(now.map.spots), now.map.spheres], [['100000007'], { 100000007: 3 }]);
});
test('castle map: castle.js and Code.gs judge a thousand random changes alike, and a full map fits', b => {
  const t = castleCast(b);
  const { rules: R } = require('../castle.js');
  let seed = 5;
  const rnd = n => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const ids = ['100000001', '100000002', '100000003', '100000004', '100000005'];
  const names = Object.fromEntries(ids.map(id => [id, id]));
  let state = R.fresh();
  let missed = 0;
  for (let i = 0; i < 1000; i += 1) {
    const id = ids[rnd(5)];
    const to = rnd(6) ? R.SLOTS[rnd(12)].map(v => v + (rnd(4) ? 0 : 1)) : null;
    const was = rnd(4) ? state.spots[id] || null : null;
    const set = [[spot(id, was, to)], [{ k: 'sphere', i: id, was: state.spheres[id] || 0, to: rnd(7) }], [{ k: 'speed', i: id, was: state.speeds[id] || null, to: rnd(3) ? { pet: rnd(9) } : null }], [{ k: 'quad', i: R.QUADS[rnd(4)], was: '', to: ['', '*', 'DAZ•AVG•BLS'][rnd(3)] }], [{ k: 'hold', i: 'CNESW'[rnd(5)], was: '', to: ['', '*', 'DAZ'][rnd(3)] }], [{ k: 'ally', i: ['DAZ', 'ASH'][rnd(2)], was: [null, { bonus: 0 }, { bonus: 5 }][rnd(3)], to: [null, { bonus: 0 }, { bonus: 5 }][rnd(3)] }]][rnd(6)];
    const mine = R.apply(state, set);
    if (['edge', 'rock', 'castle'].includes(mine.clash)) continue;
    const theirs = JSON.parse(JSON.stringify(state));
    const clash = b.box.castleSet_(theirs, JSON.parse(JSON.stringify(set)), names);
    assert.strictEqual(clash, mine.clash || '', JSON.stringify(set));
    if (clash) missed += 1; else { assert.deepStrictEqual(theirs, mine.state); state = mine.state; }
  }
  assert.ok(missed > 50 && missed < 800, String(missed));
  /* every spot taken, with the longest group names: fits into one cell */
  const c = b.box.castle_(t.boss.battle);
  const before = JSON.parse(JSON.stringify(c.state));
  R.SLOTS.forEach(([x, y], i) => { const id = String(100000000000 + i); c.state.spots[id] = [x, y]; c.who[id] = ['G'.repeat(40), 1]; });
  b.box.storeCastle_(c, 'Somebody', before);
  assert.strictEqual(Object.keys(t.ask('boss', 'castle').map.spots).length, R.SLOTS.length);
});
test('site settings: Super Admins only, unless one of them gives it to a person', b => {
  const boss = join(b, '100000001', 'AVG', { name: 'XPRO' });
  const state = join(b, '100000002');
  const given = join(b, '100000003');
  const own = join(b, '100000004');
  join(b, '100000005');
  b.admin('100000001');
  /* One State Admin without saved access, and one whose access was saved when everybody still had the right by default */
  const before = { scope: 'all', viewAll: true, pages: { roster: true, settings: true }, verify: true, manageSettings: true, manageAdmins: false };
  [['100000002'], ['100000003', before]].forEach(([id, access]) => { const rec = record(b, id); const m = rec.get(); m.role = 'admin'; if (access) m.access = access; rec.set(m); });
  const tries = [{ action: 'setSettings', closed: true }, { action: 'setCode', on: true }];
  [state, given].forEach(who => {
    tries.forEach(q => code(b.call({ ...q, token: who.token }), 'denied'));
    const { access } = b.call({ action: 'me', token: who.token }).me;
    assert.deepStrictEqual([access.manageSettings, access.pages.settings, access.pages.logs], [false, false, false]);
    assert.strictEqual('code' in b.call({ action: 'list', token: who.token }), false);
    code(b.call({ action: 'setRole', token: who.token, id: '100000004', role: 'admin', access: { ...before, settingsGiven: true } }), 'denied');
  });
  assert.strictEqual(b.call({ action: 'setSettings', token: boss.token, closed: false }).ok, true);
  /* Given on purpose, and taken back */
  const set = access => b.call({ action: 'setRole', token: boss.token, id: '100000003', role: 'admin', access });
  assert.strictEqual(set({ ...before, settingsGiven: true }).member.access.manageSettings, true);
  assert.strictEqual(b.call({ action: 'setCode', token: given.token, on: true }).ok, true);
  assert.strictEqual(set({ ...before, manageSettings: false }).member.access.manageSettings, false);
  code(b.call({ action: 'setCode', token: given.token, on: false }), 'denied');
  /* An Alliance Admin has neither this nor the Logs to give */
  assert.ok(b.call({ action: 'setRole', token: boss.token, id: '100000004', preset: 'alliance_admin', roleTag: 'AVG' }).ok);
  const made = b.call({ action: 'setRole', token: own.token, id: '100000005', role: 'rep', access: { scope: 'own', manageSettings: true, settingsGiven: true, pages: { logs: true } } });
  assert.ok(made.ok, made.error);
  assert.deepStrictEqual([made.member.access.manageSettings, made.member.access.pages.logs], [false, false]);
});
test('logs: newest first, a thousand at a time, and only for those who may', b => {
  const boss = join(b, '100000001', 'AVG', { name: 'XPRO' });
  const rep = join(b, '100000002');
  b.admin('100000001');
  code(b.call({ action: 'logs', token: rep.token }), 'denied');
  const log = b.sheets.Log;
  log.max = 3000;
  log.rows = [log.rows[0]];
  for (let i = 1; i <= 2100; i += 1) log.appendRow([new Date(1e12 + i * 1000).toISOString(), 'XPRO', `n${i}`, '', '', '']);
  const first = b.call({ action: 'logs', token: boss.token });
  assert.deepStrictEqual([first.log.length, first.log[0].did, first.log[999].did], [1000, 'n2100', 'n1101']);
  log.appendRow([new Date().toISOString(), 'XPRO', 'newer', '', '', '']); // what comes in between moves nothing
  const second = b.call({ action: 'logs', token: boss.token, before: first.before });
  assert.strictEqual(second.log[0].did, 'n1100');
  const third = b.call({ action: 'logs', token: boss.token, before: second.before });
  assert.deepStrictEqual([third.log.length, third.log[99].did, third.before], [100, 'n1', 0]);
  b.call({ action: 'setRole', token: boss.token, id: '100000002', role: 'rep', access: { scope: 'own', pages: { roster: true, logs: true } } });
  assert.strictEqual(b.call({ action: 'logs', token: rep.token }).ok, true);
  /* A page from before the Logs changes something else, and the switch stays */
  const kept = b.call({ action: 'setRole', token: boss.token, id: '100000002', role: 'rep', access: { scope: 'own', verify: true, pages: { roster: true } } });
  assert.strictEqual(kept.member.access.pages.logs, true);
});
test('the pass for the live Rally Plan: signed with the key, for staff alone, and it says what each may do', b => {
  const project = b.box.FIREBASE_PROJECT;
  assert.strictEqual(project, JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../firebase-applet-config.json'), 'utf8')).projectId);
  const pair = () => crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const { privateKey, publicKey } = pair();
  const file = more => JSON.stringify({ type: 'service_account', project_id: project, private_key: privateKey, client_email: `sign-in@${project}.iam.gserviceaccount.com`, token_uri: 'x', ...more }, null, 2);
  const NAME = '༺Frost_Fox༻ 『ꜱɴᴏᴡʏ』 ❄️🦊';
  const [BOSS, PLANNER, VIEWER, REP, READER, MEMBER] = ['100001', '100002', '100003', '100004', '100005', '100006'].map((id, i) => ({ id, ...join(b, id, 'AVG', i === 1 ? { name: NAME } : {}) }));
  b.admin(BOSS.id);
  const role = (who, r, access) => assert.equal(b.call({ action: 'setRole', token: BOSS.token, id: who.id, role: r, access }).ok, true);
  role(PLANNER, 'planner', { scope: 'all', editPlan: true });
  role(VIEWER, 'planner', { scope: 'all', editPlan: false, editCastle: false, pages: { roster: true, plan: true } });
  role(REP, 'rep', { scope: 'own', pages: { roster: true } });
  role(READER, 'rep', { scope: 'own', pages: { roster: true, logs: true } });
  const me = who => b.call({ action: 'me', token: who.token });
  const pass = who => b.call({ action: 'firebasePass', token: who.token });

  /* No key yet: everything else works, and there is no pass */
  assert.deepStrictEqual([me(BOSS).firebase, pass(BOSS).ok, pass(BOSS).pass], [undefined, true, '']);
  /* What is not the key file changes nothing, and the answer says why */
  [['', /whole text/], ['hello', /whole text/], ['null', /whole text/], ['{}', /whole text/], [file().slice(0, 300), /whole text/], [file({ type: 'authorized_user' }), /whole text/], [file({ project_id: 'another' }), /another project \(another\)/], [file({ private_key: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n' }), /could not sign/]].forEach(([text, says]) => {
    b.answers.push(text);
    b.box.connectFirebase();
    assert.match(b.said.pop(), says);
    assert.strictEqual(b.props.firebase, undefined);
  });
  /* Pasted into a box with one line, the file loses its line breaks */
  b.answers.push(file().replace(/\n/g, ''));
  b.box.connectFirebase();
  assert.match(b.said.pop(), /^Done\./);
  assert.deepStrictEqual(Object.keys(JSON.parse(b.props.firebase)), ['email', 'key']);

  const read = who => {
    const out = pass(who);
    assert.equal(out.ok, true, out.error);
    const parts = out.pass.split('.');
    assert.strictEqual(parts.length, 3);
    parts.forEach(p => assert.match(p, /^[\w-]+$/));
    assert(crypto.verify('sha256', Buffer.from(parts.slice(0, 2).join('.')), publicKey, Buffer.from(parts[2], 'base64url')), 'the signature is wrong');
    assert(!crypto.verify('sha256', Buffer.from(parts.slice(0, 2).join('.')), pair().publicKey, Buffer.from(parts[2], 'base64url')));
    const [head, body] = parts.slice(0, 2).map(p => JSON.parse(Buffer.from(p, 'base64url').toString('utf8')));
    /* Google's own list for a token made without its library: firebase.google.com/docs/auth/admin/create-custom-tokens */
    assert.deepStrictEqual(head, { alg: 'RS256', typ: 'JWT' });
    const now = Date.now() / 1000;
    assert.deepStrictEqual([body.iss, body.sub, body.aud, body.uid], [`sign-in@${project}.iam.gserviceaccount.com`, body.iss, 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit', who.id]);
    assert(Number.isInteger(body.iat) && body.iat <= now && body.iat > now - 5 && body.exp - body.iat === 3600);
    assert(JSON.stringify(body.claims).length < 1000, 'Firebase takes 1,000 characters at most');
    const { until, ...says } = body.claims.svs;
    assert(Number.isInteger(until) && Math.abs(until - Date.now() - out.hours * 3600000) < 5000);
    assert.strictEqual(out.hours, 2);
    return says;
  };
  assert.deepStrictEqual(read(BOSS), { plan: 'edit', logs: true, name: 'Player 100001', tag: 'AVG' });
  assert.deepStrictEqual(read(PLANNER), { plan: 'edit', logs: false, name: NAME, tag: 'AVG' });
  assert.deepStrictEqual(read(VIEWER), { plan: 'view', logs: false, name: 'Player 100003', tag: 'AVG' });
  assert.deepStrictEqual(read(REP), { plan: '', logs: false, name: 'Player 100004', tag: 'AVG' });
  assert.deepStrictEqual(read(READER), { plan: '', logs: true, name: 'Player 100005', tag: 'AVG' });
  /* Nobody else */
  code(pass(MEMBER), 'denied');
  code(b.call({ action: 'firebasePass' }), 'signin');
  code(b.call({ action: 'firebasePass', token: BOSS.token.replace('100001.', '100002.') }), 'signin');
  assert.deepStrictEqual([me(BOSS).firebase, me(REP).firebase, me(MEMBER).firebase], [true, true, undefined]);
  /* What was taken away is not in the next pass */
  role(PLANNER, 'planner', { scope: 'all', editPlan: false, editCastle: false, pages: { roster: true, plan: true } });
  assert.strictEqual(read(PLANNER).plan, 'view');
  role(PLANNER, '');
  code(pass(PLANNER), 'denied');
  b.call({ action: 'resetPin', token: BOSS.token, id: REP.id });
  code(pass(REP), 'signin');
  /* The key stays with the script: no answer, no tab and no log has any of it */
  const secret = privateKey.split('\n')[3];
  const seen = JSON.stringify([me(BOSS), pass(BOSS), b.call({ action: 'list', token: BOSS.token }), b.call({ action: 'logs', token: BOSS.token }), Object.values(b.sheets).map(x => x.rows), b.said, b.box.errors]);
  assert(!seen.includes(secret) && !seen.includes('PRIVATE KEY'));
  /* A name from long ago, longer and dirtier than today's: still one that Firebase and the rules take */
  const rec = b.box.find_(BOSS.id);
  rec.m.name = ` \u202e${'🦊'.repeat(40)}\ud83e `;
  b.box.storeData_(rec);
  const long = read(BOSS).name;
  assert(long.length <= 60 && long === long.trim() && !/[\ud800-\udbff]$/.test(long) && !long.includes('\u202e'));
});
/* ---------- Passwords ---------- */
const WORDS = 'maple Kettle 7 river';
const withPassword = (b, id, password = WORDS, more = {}) => join(b, id, 'AVG', { pin: undefined, password, ...more });
const signIn = (b, id, pin) => b.call({ action: 'login', id, pin });
test('a password is stretched as PBKDF2 does it', b => {
  for (const [text, salt, rounds] of [['k'.repeat(44), '0123456789abcdef0123456789abcdef', 1], ['abc', 'f'.repeat(32), 777], ['k'.repeat(44), 's'.repeat(51), 2], ['k'.repeat(44), 's'.repeat(52), 2], ['k'.repeat(44), 's'.repeat(70), 2]]) {
    assert.strictEqual(Buffer.from(b.box.stretch_(text, salt, rounds).map(v => v & 255)).toString('hex'), crypto.pbkdf2Sync(text, salt, rounds, 32, 'sha256').toString('hex'));
  }
});
test('register and sign in with a password, which is nowhere to be read', b => {
  assert.strictEqual(JSON.parse(b.box.doGet().text).passwords, true);
  const r = withPassword(b, '100000001');
  assert(r.ok && r.token && r.passwords);
  assert.deepStrictEqual([r.me.way, r.me.long, r.me.mustChange], ['password', false, false]);
  assert(signIn(b, '100000001', WORDS).ok);
  assert(signIn(b, '100000001', `  ${WORDS} `).ok); // a phone's keyboard adds a space
  ['maple kettle 7 river', 'maple Kettle 7 rive', `${WORDS}.`, '', undefined, PIN, 'x'.repeat(50000)].slice(0, 4).forEach(w => code(signIn(b, '100000001', w), 'wrong'));
  code(signIn(b, '100000001', 'x'.repeat(50000)), 'wrong');
  code(signIn(b, '100000001', WORDS), 'locked'); // five wrong ones, as with a PIN
  b.clock.now = Date.now() + 16 * 60000;
  assert(signIn(b, '100000001', WORDS).ok);
  const all = JSON.stringify([Object.values(b.sheets).map(s => s.rows), b.props, b.box.errors, r, b.said]);
  assert(!all.includes(WORDS) && !all.includes('Kettle') && !JSON.stringify(r).includes('p1.'));
  assert.match(JSON.parse(b.sheets._data.rows[1][2]).hash, /^p1\.20000\.[\w+/=]{44}$/);
  code(withPassword(b, '100000001'), 'taken');
  /* Two players with one password don't have the same hash */
  withPassword(b, '100000002');
  assert.notStrictEqual(JSON.parse(b.sheets._data.rows[1][2]).hash, JSON.parse(b.sheets._data.rows[2][2]).hash);
});
test('passwords that are too short, too long or easy to guess are refused, and ordinary ones are not', b => {
  const say = (p, more) => withPassword(b, '100000001', p, more);
  const bad = ['', '1234567', 'maple 7', 'x'.repeat(30), 'ab'.repeat(6), 'abcabcabcabc', '12345678', '87654321', '0123456789', 'abcdefgh', 'QWERTYUIOP', 'password', 'Password1', 'P@ssw0rd2027!', '123password', 'iloveyou99', 'whiteout2931', 'Whiteout Survival', '100000001', 'my100000001', 'avg-2931', 'maple river '.repeat(6), '❄❄❄❄❄❄❄❄❄', 'Player 100000001', null, 12345678, {}];
  bad.forEach(p => { const r = say(p); assert(r.code === 'bad' && /password/.test(r.error), `${JSON.stringify(p)}: ${JSON.stringify(r).slice(0, 90)}`); });
  code(say('༺Frost_Fox༻', { name: '༺Frost_Fox༻' }), 'bad');
  code(say('frostfox77', { name: 'Frost Fox' }), 'bad');
  assert.strictEqual(b.sheets._data.rows.length, 1); // nobody was registered on the way
  ['maple river kettle', 'k7#Tz!q9', '19840611', 'AVG rocks hard', 'x'.repeat(3) + 'abcd1234'.repeat(7) + 'end', 'mi gato duerme mucho', 'пароль лиса снег', '눈여우와 겨울 나무', 'ثعلب الثلج الأبيض', '雪狐在冬天里奔跑吧', '🦊❄🏔🌲🔥⭐🌙🎲'].forEach((p, i) => {
    const id = String(200000001 + i);
    const r = withPassword(b, id, p);
    assert(r.ok, `${p}: ${JSON.stringify(r).slice(0, 120)}`);
    assert(signIn(b, id, p).ok, p);
  });
});
test('passwords in other writing keep every sign: no two are taken for the same', b => {
  const mine = '눈여우와겨울나무';
  withPassword(b, '100000001', mine);
  ['눈여우와겨울나비', '????????', 'ثعلبالثلجا', '%b208;%c5ec;'].forEach(p => code(signIn(b, '100000001', p), 'wrong'));
  assert(signIn(b, '100000001', mine.normalize('NFD')).ok); // an iPhone and a computer may write the same word differently
});
test('from each way to sign in to each other one, and other devices are signed out', b => {
  const KEY = '4071992533081764';
  const ways = { password: [WORDS, { password: WORDS }], other: ['quiet Lantern 52 moss', { password: 'quiet Lantern 52 moss' }], pin: ['730164', { pin: '730164' }], long: [KEY, { key: KEY }] };
  const enter = (way, id) => (way === 'long' ? b.call({ action: 'loginKey', key: KEY }) : signIn(b, id, ways[way][0]));
  let n = 300000000;
  Object.keys(ways).forEach(from => Object.keys(ways).filter(to => to !== from).forEach(to => {
    n += 1;
    const id = String(n);
    const first = join(b, id, 'AVG', { pin: undefined, ...ways[from][1] });
    assert(first.ok, JSON.stringify(first).slice(0, 200));
    const phone = enter(from, id);
    code(b.call({ action: 'changePin', token: phone.token, old: 'not this one', ...ways[to][1] }), 'wrong');
    code(b.call({ action: 'changePin', token: phone.token, ...ways[to][1] }), 'wrong');
    const now = b.call({ action: 'changePin', token: phone.token, old: ways[from][0], ...ways[to][1] });
    assert(now.ok, `${from} to ${to}: ${JSON.stringify(now).slice(0, 150)}`);
    assert.strictEqual(now.me.way, to === 'other' ? 'password' : to);
    [first.token, phone.token].forEach(token => code(b.call({ action: 'me', token }), 'signin'));
    assert(b.call({ action: 'me', token: now.token }).ok);
    code(enter(from, id), 'wrong');
    assert.strictEqual(enter(to, id).me.id, id);
    b.call({ action: 'deleteMe', token: now.token });
  }));
});
test('five wrong current passwords end the sign-in, and a refused new one changes nothing', b => {
  const { token } = withPassword(b, '100000001');
  code(b.call({ action: 'changePin', token, old: WORDS, password: 'short' }), 'bad');
  code(b.call({ action: 'changePin', token, old: WORDS }), 'bad');
  assert(b.call({ action: 'me', token }).ok && signIn(b, '100000001', WORDS).ok);
  for (let i = 0; i < 5; i += 1) code(b.call({ action: 'changePin', token, old: 'guess number', password: 'another Good 1' }), 'wrong');
  code(b.call({ action: 'me', token }), 'signin');
  code(signIn(b, '100000001', WORDS), 'locked');
});
test('a representative resets a password: a PIN for once, and then a password again', b => {
  const boss = withPassword(b, '100000001');
  withPassword(b, '100000002', 'quiet Lantern 52 moss');
  b.admin('100000001');
  const { pin } = b.call({ action: 'resetPin', token: boss.token, id: '100000002' });
  assert.match(pin, /^\d{6}$/);
  code(signIn(b, '100000002', 'quiet Lantern 52 moss'), 'wrong');
  const r = signIn(b, '100000002', pin);
  assert.deepStrictEqual([r.me.mustChange, r.me.way], [true, 'pin']);
  code(b.call({ action: 'saveBattle', token: r.token, date: r.battle, answer: 'no', slots: '0000000000' }), 'newpin');
  const now = b.call({ action: 'changePin', token: r.token, old: pin, password: WORDS });
  assert.deepStrictEqual([now.me.mustChange, now.me.way], [false, 'password']);
  code(signIn(b, '100000002', pin), 'wrong');
  assert(signIn(b, '100000002', WORDS).ok);
  /* The staff list and the log say nothing about it */
  const seen = JSON.stringify([b.call({ action: 'list', token: boss.token }), b.call({ action: 'logs', token: boss.token })]);
  assert(!/"way"|p1\.|hash|salt/.test(seen));
  /* The owner of the Sheet can let an admin with a lost password back in */
  b.answers.push('100000001');
  b.box.resetFromSheet();
  assert.strictEqual(signIn(b, '100000001', b.said[b.said.length - 1].match(/: (\d{6})/)[1]).me.mustChange, true);
});
/* The script of 34.20.1, the one before passwords, writes the Sheet. Then this one takes over, and after it the old one again. Usage: OLD_SCRIPT=<file> node tools/check_backend.js */
if (process.env.OLD_SCRIPT) {
  const KEY = '4071992533081764';
  const old = create(process.env.OLD_SCRIPT);
  const swap = (from, to) => { Object.assign(to.sheets, from.sheets); Object.keys(to.props).forEach(k => delete to.props[k]); Object.assign(to.props, from.props); to.box.book = null; };
  const tokens = { pin: join(old, '100000001').token, long: join(old, '100000002', 'AVG', { pin: undefined, key: KEY }).token, temp: '' };
  join(old, '100000003');
  old.admin('100000001');
  const temp = old.call({ action: 'resetPin', token: tokens.pin, id: '100000003' }).pin;
  tokens.temp = signIn(old, '100000003', temp).token;
  old.call({ action: 'saveChief', token: tokens.pin, chief: { power: 512.5, fc: 9, gear: { helm: 'mythic-1-1' } } });
  const kept = JSON.stringify(old.sheets._data.rows);
  assert.strictEqual(JSON.parse(old.box.doGet().text).passwords, undefined);
  code(join(old, '100000009', 'AVG', { pin: undefined, password: WORDS }), 'bad'); // an old script never takes a password for something else
  const now = create();
  swap(old, now);
  Object.values(tokens).forEach(token => assert(now.call({ action: 'me', token }).ok)); // nobody is signed out
  assert(signIn(now, '100000001', PIN).ok && now.call({ action: 'loginKey', key: KEY }).ok && signIn(now, '100000003', temp).me.mustChange);
  assert.strictEqual(JSON.stringify(now.sheets._data.rows), kept); // and signing in rewrites nothing
  assert.deepStrictEqual([now.call({ action: 'me', token: tokens.pin }).me.role, now.call({ action: 'me', token: tokens.pin }).me.chief.power], ['admin', 512.5]);
  assert(now.call({ action: 'changePin', token: tokens.temp, old: temp, password: WORDS }).ok);
  const back = create(process.env.OLD_SCRIPT);
  swap(now, back);
  assert(signIn(back, '100000001', PIN).ok && back.call({ action: 'loginKey', key: KEY }).ok);
  code(signIn(back, '100000003', WORDS), 'wrong'); // needs a reset with the old script
  const pin = back.call({ action: 'resetPin', token: tokens.pin, id: '100000003' }).pin;
  swap(back, now);
  assert.strictEqual(signIn(now, '100000003', pin).me.way, 'pin');
  n += 1;
  console.log('ok  records from the script before passwords: same PINs, long codes, sign-ins and roles, in both directions');
}
console.log(`${n} checks passed`);


