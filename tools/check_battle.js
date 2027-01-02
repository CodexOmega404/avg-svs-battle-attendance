#!/usr/bin/env node
/* The rules of the page Live Battle: node tools/check_battle.js */
const assert = require('assert');
const { rules: B } = require('../battle.js');

const day = '2027-01-02';
const t = (h, m = 0, s = 0) => Date.UTC(2027, 0, 2, h, m, s);
const rally = (id, tag, foe, start, march, more) => ({ id, k: 'rally', name: id, tag, foe, start, len: 300, march, ...more });
const hold = (id, tag, foe, at) => ({ id, k: 'hold', tag, foe, at });
const at = (items, now) => B.board(items, now, { battle: day, us: 'BLS', foe: 'VIP' });
let count = 0;
const same = (a, b, what) => { count += 1; assert.deepStrictEqual(a, b, what); };

/* Times as the game and the page write them */
same([B.secs('1:30:45'), B.secs('46:33'), B.secs('55')], [5445, 2793, 55]);
same(['', 'x', '1:60', '1:2:3:4', '-5', '1:', '4.5'].map(x => Number.isNaN(B.secs(x))), Array(7).fill(true));
same([B.dur(5445), B.dur(65), B.dur(-3), B.dur(0.2)], ['1:30:45', '1:05', '0:00', '0:01']);
same([B.clock(t(0, 5)), B.clock(t(12)), B.clock(t(16, 18, 9))], ['12:05:00 AM', '12:00:00 PM', '4:18:09 PM']);

/* The win counter, with the numbers of 2 January: 46:33 left, BLS 1:30:45, VIP 2:15:03 and holding */
const read = { id: 't', k: 'total', at: t(16, 13, 27), us: 5445, them: 8103 };
let b = at([read, hold('h', 'VIP', true, t(16, 9, 33))], t(16, 13, 27));
let r = B.race(b);
same([r.left, r.behind, r.B, r.allow], [2793, 2658, 135, 67]);
b = at([read, hold('h', 'VIP', true, t(16, 9, 33))], t(16, 14, 34));
same([B.race(b).lost, B.race(b).B], [false, 1], 'after 67 seconds one is left');
b = at([read, hold('h', 'VIP', true, t(16, 9, 33))], t(16, 14, 35));
same(B.race(b).lost, true, 'one second later it is over');
/* DAZ keeps them out, but counts for neither */
b = at([read, hold('h', 'VIP', true, t(16, 9, 33)), hold('i', 'DAZ', false, t(16, 13, 27))], t(16, 14, 27));
same([b.tot.us, b.tot.foe, B.race(b).B], [5445, 8103, 75]);
/* We hold: passes them at now + what is missing + 1 */
b = at([read, hold('h', 'BLS', false, t(16, 13, 27))], t(16, 13, 27));
same(B.race(b).passes, t(16, 13, 27) + 2659000);
/* Brute force: whoever may still hold `allow` seconds wins by holding the rest, and not with one second more */
for (let n = 0; n < 3000; n += 1) {
  const left = 1 + Math.floor(Math.random() * 9000);
  const us = Math.floor(Math.random() * 9000);
  const them = Math.floor(Math.random() * 9000);
  const q = B.race({ now: 0, endAt: left * 1000, tot: { us, foe: them }, holder: '', us: 'BLS' });
  const wins = x => us + left - x > them + x;
  if (q.lost) assert(!wins(0), `${left} ${us} ${them}`);
  else assert(wins(q.allow) && (q.allow === left || q.allow === B.HOLD - 1 || !wins(q.allow + 1)), `${left} ${us} ${them} ${q.allow}`);
  if (q.won) assert(us > them + left);
  count += 1;
}
/* 2.5 hours in a row */
same(B.race(at([hold('h', 'BLS', false, t(12, 10))], t(13))).row, t(14, 40));
same(B.race(at([hold('h', 'BLS', false, t(15))], t(15, 1))).row, 0, 'there is no time left for it');
/* Without typed totals the changes on the board are added up, and the same alliance twice is one turn */
b = at([hold('a', 'BLS', false, t(12)), hold('b', 'BLS', false, t(12, 5)), hold('c', 'VIP', true, t(12, 10)), hold('d', 'BLS', false, t(12, 11))], t(12, 20));
same([b.tot.us, b.tot.foe, b.holder, b.since, b.turns.length], [1140, 60, 'BLS', t(12, 11), 3]);

/* What a counter-rally has to do */
const ours = hold('h', 'BLS', false, t(15));
const foe = rally('Frost', 'VIP', true, t(15, 30), 40);
const daz = rally('Otter', 'DAZ', false, t(15, 30, 8), 36); // lands 4 seconds after theirs
const now = t(15, 35, 20);
b = at([ours, foe, daz], now);
same([b.rallies.map(x => x.id), B.coverOf(b.rallies[0], b).length], [['Frost', 'Otter'], 1]);
same([B.advise(b.rallies[1], b).k, B.calls(b).map(c => c.k)], ['wait', ['fill', 'wait']]);
b = at([ours, foe, daz], t(15, 35, 41));
same([B.advise(b.rallies[1], b).k, B.calls(b)[0].k], ['unknown', 'ask'], 'theirs has landed, and nobody said what happened');
b = at([ours, { ...foe, end: 'held', endAt: t(15, 35, 40) }, daz], t(15, 35, 41));
same([B.advise(b.open[0], b).k, B.advise(b.open[0], b).by, B.calls(b)[0].k], ['recall', t(15, 35, 42), 'recall']);
b = at([ours, { ...foe, end: 'fell', endAt: t(15, 35, 40) }, hold('x', 'VIP', true, t(15, 35, 40)), daz], t(15, 35, 41));
same([B.advise(b.open[0], b).k, B.calls(b)[0].t], ['go', 'land']);
/* Nobody covers it */
b = at([ours, foe, rally('Late', 'DAZ', false, t(15, 31), 40)], t(15, 32));
same([B.calls(b)[0].t, B.calls(b)[0].next.id], ['cover', 'Late']);
/* Our own alliance's rally is only a backup while we hold it, and DAZ hands the castle over */
b = at([ours, rally('Anvil', 'BLS', false, t(15, 31), 30)], t(15, 32));
same(B.advise(b.open[0], b).t, 'backup');
b = at([hold('h', 'DAZ', false, t(15)), rally('Anvil', 'BLS', false, t(15, 31), 30)], t(15, 36, 10));
same(B.calls(b).map(c => c.t), ['in', 'empty']);
/* Two who land together get one call */
b = at([hold('h', 'VIP', true, t(15)), daz, rally('Birch', 'DAZ', false, t(15, 30, 10), 34)], t(15, 35, 20));
same([B.calls(b).length, B.calls(b)[0].with], [1, undefined], 'only the first one is called');
b = at([ours, foe, daz, rally('Birch', 'DAZ', false, t(15, 30, 10), 34)], t(15, 35, 20));
same(B.calls(b).find(c => c.k === 'wait').with.length, 1);

/* Theirs holds the castle, BLS lands on it, a triple counter-rally hits 2 seconds later, and DAZ comes 2 seconds behind the last of the three (JP, 2 January 2027) */
const vip = hold('v', 'VIP', true, t(15));
const bls = rally('Anvil', 'BLS', false, t(15, 30), 35); // lands 15:35:35
const three = [rally('P1', 'VIP', true, t(15, 30), 36), rally('P2', 'VIP', true, t(15, 30), 37), rally('P3', 'VIP', true, t(15, 30), 38)];
const retake = rally('Otter', 'DAZ', false, t(15, 30, 10), 30); // lands 15:35:40
b = at([vip, bls, ...three, retake], t(15, 34));
same([B.blow(b.rallies.find(r => r.id === 'P1'), b).last.id, B.blow(b.rallies.find(r => r.id === 'P2'), b).n], ['P3', 3]);
same(B.coverOf(b.rallies.find(r => r.id === 'P1'), b).map(r => r.id), ['Otter'], 'BLS lands before them and covers nothing');
same([B.advise(b.rallies.find(r => r.id === 'Otter'), b).t, B.advise(b.rallies.find(r => r.id === 'Anvil'), b).t], ['keep', 'land']);
b = at([vip, bls, ...three, { ...retake, start: t(15, 30, 7) }], t(15, 34)); // lands between the second and the third
same([B.advise(b.rallies.find(r => r.id === 'Otter'), b).t, B.calls(b).some(c => c.t === 'early')], ['early', true]);
b = at([vip, bls, ...three], t(15, 34));
same([B.calls(b).filter(c => c.t === 'cover').length, B.calls(b).find(c => c.t === 'cover').last.id], [1, 'P3'], 'one call for the three, counted from the last');
b = at([vip, bls, retake], t(15, 34));
same(B.advise(b.rallies.find(r => r.id === 'Otter'), b).t, 'second', 'no answer of theirs is known yet');
const taken = [vip, { ...bls, end: 'took', endAt: t(15, 35, 35) }, hold('x1', 'BLS', false, t(15, 35, 35)), ...three, retake];
b = at(taken, t(15, 35, 36));
same(B.advise(b.open.find(r => r.id === 'Otter'), b).t, 'keep');
b = at(taken, t(15, 35, 39));
same(B.advise(b.open.find(r => r.id === 'Otter'), b).t, 'close', 'one second before landing nobody waits for an answer');
b = at([hold('d', 'DAZ', false, t(15, 36))], t(15, 36, 5));
same(B.calls(b).map(c => [c.k, c.t]), [['go', 'hand']]);
b = at([hold('d', 'DAZ', false, t(15, 36)), rally('P4', 'VIP', true, t(15, 30, 30), 45)], t(15, 36, 5));
same(B.calls(b).filter(c => c.t === 'hand').map(c => c.k), ['wait'], 'the hand-over waits for a blow that is close');
/* Planned ahead: BLS together, DAZ the expected delay and 2 seconds later */
for (let n = 0; n < 1000; n += 1) {
  const some = k => Array.from({ length: k }, (x, i) => ({ name: `L${i}`, off: 25 + Math.floor(Math.random() * 35), pet: 20 + Math.floor(Math.random() * 5), petEnd: t(16, Math.floor(Math.random() * 20)) }));
  const [us, daz, delay, apart] = [some(1 + n % 3), some(1 + n % 4), 1 + n % 6, [0, 2][n % 2]];
  const from = t(16, 2) + Math.floor(Math.random() * 6e5);
  const out = B.recapture(us, daz, { from, delay, gap: 2, apart });
  const zero = out[0].land;
  out.forEach(s => { assert.strictEqual(s.land, zero + (s.us ? 0 : delay + 2 + s.wave * apart) * 1000); assert.strictEqual(s.start + (300 + s.march) * 1000, s.land); assert(s.start >= from); });
  count += 1;
}
b = at([vip, bls, ...three, retake], t(15, 30, 2));
same([B.shiftFor(t(15, 35, 39), b, 2).by, B.shiftFor(t(15, 35, 39), b, 2).now, B.shiftFor(t(15, 35, 43), b, 2).by, B.shiftFor(t(15, 40), b, 2)], [1, 1, -3, null]);

/* Start times: everybody lands in the same second, and nobody has to start before the message could be read */
const leads = [{ name: 'Otter', off: 42, pet: 36, petEnd: t(18) }, { name: 'Bramble', off: 35, pet: 30, petEnd: 0 }, { name: 'Juniper', off: 35, pet: 30, petEnd: t(16, 12), late: 2 }];
for (let n = 0; n < 1500; n += 1) {
  const list = leads.map(l => ({ ...l, off: 30 + Math.floor(Math.random() * 30), pet: 20 + Math.floor(Math.random() * 10), petEnd: t(16, Math.floor(Math.random() * 20)), late: Math.floor(Math.random() * 5) - 2 }));
  const step = n % 3;
  const from = t(16, 5) + Math.floor(Math.random() * 6e5);
  const out = B.together(list, { from, step });
  out.forEach((s, i) => {
    assert(s.start >= from && s.start % 1000 === 0);
    assert.strictEqual(s.land - out[0].land, i * step * 1000);
    assert.strictEqual(s.start + (300 + s.march + s.l.late) * 1000, s.land);
    assert.strictEqual(s.march === s.l.pet, s.l.petEnd > s.land - s.l.pet * 1000, 'the pet counts only when it still runs as they leave');
  });
  assert(Math.min(...out.map(s => s.start)) - from < 40000, 'nobody waits for nothing');
  count += 1;
}
/* JP's planner: two start at 16:12:39 and land at 16:18:09 */
same(B.post('DAZ Wave 2', [{ l: { name: 'Otter' }, start: t(16, 12, 39), land: t(16, 18, 9) }, { l: { name: 'Juniper' }, start: t(16, 12, 39), land: t(16, 18, 9) }]), ['DAZ Wave 2\n16 (UTC)\nOtter - 12:39\nJuniper - 12:39\n\nLands at 16:18:09']);
same(B.post('X', [{ l: { name: 'A' }, start: t(15, 59, 58), land: t(16, 5) }, { l: { name: 'B' }, start: t(16), land: t(16, 5) }]), ['X\n(UTC)\nA - 15:59:58\nB - 16:00:00\n\nLands at 16:05:00']);
const many = B.post('X', Array.from({ length: 9 }, (x, i) => ({ l: { name: `Chief number ${i}` }, start: t(16), land: t(16, 6) })));
same([many.length, many.every(m => m.split('\n').length <= 11 && m.length <= 500)], [2, true]);
/* Behind a rally of theirs: starts when their countdown shows 5:00 less the difference */
b = at([foe], t(15, 30, 5));
const back = B.behind([{ name: 'Otter', off: 36 }, { name: 'Slow', off: 55 }], b.rallies[0], 4, t(15, 30, 5));
same(back.map(s => [s.l.name, s.shows, s.late, s.land - b.rallies[0].land]), [['Otter', 292, false, 4000], ['Slow', 311, true, 4000]]);
same(back[1].lands, 20, 'started now, it lands 20 seconds after theirs');

/* What the text reader says */
same(B.whoIs('#2931 [DAZ|Tim BLs BN'), { tag: 'DAZ', name: 'Tim' });
same(B.whoIs('#2931 [DAZ]Otter'), { tag: 'DAZ', name: 'Otter' });
same(B.whoIs('#20931 [DAZ]Crystal 0'), { tag: 'DAZ', name: 'Crystal' });
same(B.whoIs('nothing'), null);
same([B.closest('Jorun', [{ name: 'Jorum' }, { name: 'Otter' }]).name, B.closest('Xy', [{ name: 'Jorum' }]), B.closest('', [{ name: 'a' }])], ['Jorum', null, null]);
const line = (text, x0, y0, x1, y1) => ({ text, x0, y0, x1, y1 });
const war = B.warRows([line('War', 14, 14, 208, 82), line('Def. Lineup.', 57, 261, 218, 298), line('llying: 00:00:48', 651, 264, 881, 297), line('Rally', 57, 945, 124, 976), line('Rallying: 00:02:13', 615, 946, 866, 977), line('17km away', 58, 675, 243, 704)], 920);
same(war.map(w => [w.guard, Math.round(w.who)]), [[true, 584], [false, 1036]]);
const page = [line('00:46:33', 338, 535, 583, 599), line('Occupied by', 377, 779, 544, 811), line('[VIP]SpecialVIP', 233, 844, 457, 879), line('Total Occupation:', 233, 903, 476, 932), line('My Alliance', 380, 1032, 542, 1064), line('[BLS]BlackSnow', 376, 1106, 629, 1140),
  line('Total Occupation: 01:30:45', 232, 1165, 612, 1196), line('Occupation Ranking', 320, 1253, 600, 1285), line('[VIP]SpecialVIP', 302, 1332, 528, 1369), line('Total Occupation: 02:15:03', 302, 1392, 640, 1420)];
const occ = B.occupation(page);
same([occ.heldAt.y0, occ.rowAt, occ.held], [903, null, NaN]);
same({ left: occ.left, holder: occ.holder, us: occ.us, them: occ.them }, { left: 2793, holder: 'VIP', us: { tag: 'BLS', total: 5445 }, them: { tag: 'VIP', total: 8103 } });
same(B.occupation([line('War', 1, 1, 2, 2)]), null);
/* The same rally twice */
b = at([foe, rally('f2', 'VIP', true, t(15, 30, 2), 40, { name: '' })], t(15, 31));
same(B.twins(b).length, 1);
same(B.sameRally(b.rallies, { foe: true, tag: 'VIP', name: 'Frost', launch: t(15, 35, 1) }).id, 'Frost');
same(B.sameRally(b.rallies, { foe: true, tag: 'VIP', name: 'Frosd', launch: t(15, 35, 40) }).id, 'Frost', 'a letter and the age of the picture may be off');
same(B.sameRally(b.rallies, { foe: true, tag: 'VIP', name: 'Frost', launch: t(15, 37) }), null, 'the next rally of the same leader');
same(B.sameRally(b.rallies, { foe: true, tag: 'VIP', name: 'Polar', launch: t(15, 35) }).id, 'f2', 'the one without a name gets one');
/* How old a picture is */
const local = (h, m, s) => new Date(2027, 0, 2, h, m, s).getTime();
same([B.takenAt({ name: 'Screenshot_20270102-155848.png', lastModified: local(16, 1, 0) }, local(16, 1, 0)), B.takenAt({ name: 'Screenshot 2027-01-02 155848.png', lastModified: 0 }, local(16, 1, 0)), B.takenAt({ name: 'Screenshot_2027-01-02-15-58-48-12_ab.jpg', lastModified: 0 }, local(16, 1, 0))], Array(3).fill(local(15, 58, 48)));
same([B.takenAt({ name: 'IMG_1234.PNG', lastModified: local(16, 0, 0) }, local(16, 1, 0)), B.takenAt({ name: 'IMG_1234.PNG', lastModified: local(16, 1, 0) }, local(16, 1, 0)), B.takenAt({ name: 'Screenshot_20260102-155848.png', lastModified: local(9, 0, 0) }, local(16, 1, 0))], [local(16, 0, 0), null, null]);
same(B.datedBy([{ left: 20, foe: true, tag: 'VIP', name: 'frost' }, { left: 99, foe: true, tag: 'VIP', name: '' }], b.rallies, t(15, 35)), t(15, 34, 40));
console.log(`Passed: ${count} checks of the Live Battle rules.`);
