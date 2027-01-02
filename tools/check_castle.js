#!/usr/bin/env node
/* The rules of Castle Placement: node tools/check_castle.js */
const assert = require('assert');
const { rules: R } = require('../castle.js');
/* WOS Guru's times, a line through its own measurements: seconds = m x tiles + b. Ours must agree within two seconds all over the Alert Zone. */
const GURU = { 0: [5.293, 6.6677], 10: [4.9905, 4.8195], 25: [4.2813, 6.079], 55: [3.4322, 5.997] };
const SPEEDS = [0, 10, 25, 55];
let worst = 0;
R.SLOTS.filter(([x, y]) => !R.place(x, y).out).forEach(([x, y]) => SPEEDS.forEach(s => { const d = Math.abs(R.march(x, y, s) - Math.round(GURU[s][0] * R.distance(x, y) + GURU[s][1])); worst = Math.max(worst, d); }));
console.log('largest difference to WOS Guru, in seconds:', worst);
assert(worst <= 2);
/* JP's screenshot: third row, a slot beside the middle: 65, 60, 53 and 44 seconds */
assert.deepStrictEqual(SPEEDS.map(s => R.march(588, 600, s)), [65, 60, 53, 44]);
/* What WOSTools' Rally Timer itself answered on 1 January 2027: x, y, march speed bonus, seconds */
[[588, 600, 0, 65], [588, 600, 10, 60], [588, 600, 30, 51], [588, 600, 40, 48], [606, 606, 0, 59], [606, 606, 30, 47], [606, 606, 45, 42], [612, 612, 15, 91]].forEach(([x, y, s, want]) => assert.strictEqual(R.march(x, y, s), want, `${x}:${y} +${s}%`));
/* Snow Leopard: no pet, then the eight skill levels of WOSTools' wiki */
assert.deepStrictEqual(R.LEOPARD, [0, 15, 17, 19, 21, 23, 25, 27, 30]);
{
  const two = [{ id: 'near', at: [606, 606], bonus: 15, pet: 8 }, { id: 'far', at: [612, 612], bonus: 15, pet: 0 }];
  const land = R.rallies(two, true, 'land');
  assert.deepStrictEqual(land.map(r => [r.id, r.off, r.on, r.start, r.land]), [['far', 91, 91, 0, 91], ['near', R.march(606, 606, 15), 42, 49, 91]]);
  assert.deepStrictEqual(R.rallies(two, true, 'start').map(r => [r.id, r.start, r.land]), [['near', 0, 42], ['far', 0, 91]]);
  assert.strictEqual(R.rallies(two, false, 'start')[0].sec, R.march(606, 606, 15));
  assert.deepStrictEqual(R.rallies([], true, 'land'), []);
}
/* Whose march speed counts: a player's own, then their alliance's, then everybody's. 0 is a number too. */
{
  const s = R.fresh({ base: { bonus: 5, pet: 7 }, allySpeeds: { DAZ: { bonus: 20 }, ASH: { bonus: 0 } }, speeds: { own: { bonus: 12.5 }, pet: { pet: 3 } } });
  assert.deepStrictEqual([['x', 'DAZ'], ['x', 'ASH'], ['x', 'AVG'], ['x', ''], ['own', 'DAZ'], ['pet', 'DAZ']].map(([id, a]) => R.speedOf(s, id, a)),
    [{ bonus: 20, pet: 7 }, { bonus: 0, pet: 7 }, { bonus: 5, pet: 7 }, { bonus: 5, pet: 7 }, { bonus: 12.5, pet: 7 }, { bonus: 20, pet: 3 }]);
  const set = R.diff(s, { ...R.fresh(s), allySpeeds: { DAZ: { bonus: 0 } } });
  assert.deepStrictEqual(set, [{ k: 'ally', i: 'DAZ', was: { bonus: 20 }, to: { bonus: 0 } }, { k: 'ally', i: 'ASH', was: { bonus: 0 }, to: null }]);
  const next = R.apply(s, set).state;
  assert.deepStrictEqual(next.allySpeeds, { DAZ: { bonus: 0 } });
  assert.deepStrictEqual(R.apply(next, R.inverse(set)).state, s);
  assert.deepStrictEqual(R.apply(next, set.map(c => ({ ...c, was: { bonus: 1 }, to: { bonus: 2 } }))), { clash: 'ally:DAZ' });
  assert.deepStrictEqual(R.fresh({ speeds: { a: { bonus: 1 } } }).allySpeeds, {}); // a map from before 34.25.0
}
assert.strictEqual(R.SLOTS.filter(([x, y]) => !R.place(x, y).out).length, 160); // 14 x 14 cities, without the 6 x 6 of the castle
assert.strictEqual(R.blocked(604, 606, {}), null);
assert.strictEqual(R.blocked(604, 604, {}).why, 'castle');
assert.strictEqual(R.blocked(616, 582, {}).why, 'rock');
assert.strictEqual(R.blocked(581, 600, {}).why, 'edge');
assert.deepStrictEqual(R.blocked(607, 601, { a: [606, 600] }), { why: 'taken', id: 'a' });
assert.strictEqual(R.blocked(607, 601, { a: [606, 600] }, 'a'), null);
assert.deepStrictEqual(R.place(606, 604), { side: 'NE', row: 1, slot: 1, out: false });
assert.deepStrictEqual(R.place(604, 592), { side: 'SE', row: 1, slot: 6, out: false });
assert.deepStrictEqual(R.place(612, 612), { side: 'N', row: 4, slot: 0, out: false });
assert.strictEqual(R.place(614, 600).out, true);
/* 8, 24 and 48 cities around a sphere (heaven-guardian.com) */
const around = n => { let c = 0; for (let x = -20; x <= 20; x += 2) for (let y = -20; y <= 20; y += 2) if ((x || y) && R.covers([0, 0], n, [x, y])) c += 1; return c; };
assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 6].map(around), [0, 8, 8, 24, 24, 24, 48]);
/* Quadrants: as on the map, north is up */
assert.deepStrictEqual([[606, 598], [598, 592], [592, 600], [600, 606], [612, 612], [586, 612]].map(a => R.quads(...a).join()), ['NE', 'SE', 'SW', 'NW', 'NW,NE', 'NW,SW']);
const m = R.messages('DAZ PRIMARY', Array.from({ length: 31 }, (_, i) => `👥 Player ${i} X:600 Y:606`)).map(x => x.text);
assert(m.every(t => t.length <= 500 && t.split('\n').length <= 11) && m.join('\n').match(/Player/g).length === 31);
/* The compass, with many owners: in JP's screenshot pixels (39.8 is one emoji) the middle column and the right one stay straight within 5 pixels, and every row fits into the chat's line */
const { gameWidth } = require('../chat-format.js');
const tail = ['👑 Leads & joiners: your set spot', '✅ Others: any free spot in your', 'alliance quadrant'];
const names = ['🔴 2930', '🔶 ASH', '🔵 DAZ', '🔴 ENEMY', 'OPEN', 'MWW', 'III', '🔴 999', '🔴 12345'];
let bent = 0;
let side = 0;
names.forEach(NW => names.forEach(SW => [['🔶 ASH', '🔵 DAZ'], ['🔵 DAZ', '🔴 2930'], ['OPEN', '🔶 ASH']].forEach(([NE, SE]) => {
  const plan = R.layout({ NW, NE, SW, SE }, tail);
  bent = Math.max(bent, Math.max(...plan.middle) - Math.min(...plan.middle));
  side = Math.max(side, Math.abs(plan.right[0] - plan.right[1]));
  assert(plan.width < 576 && plan.text.length <= 500 && plan.text.split('\n').length <= 11 && !/ {2}|\u3000{6}/.test(plan.text), plan.text);
})));
console.log('compass: middle column within', bent.toFixed(1), 'pixels, right column within', side.toFixed(1));
assert(bent <= 8 && side <= 5);
tail.forEach(t => assert(gameWidth(t) < 316, t));
const plan = R.layout({ NW: '🔴 2930', NE: '🔶 ASH', SW: '🔴 2930', SE: '🔵 DAZ' }, tail);
console.log(plan.text, plan.middle.map(x => +x.toFixed(1)), plan.right);
/* Several alliances in one quadrant: kept as one short text that the deployed Code.gs takes (12 characters), and the drawing still fits the chat */
assert.deepStrictEqual(['DAZ', 'DAZ•AVG•BLS', '*', ''].map(R.sidesOf), [['DAZ'], ['DAZ', 'AVG', 'BLS'], [], []]);
assert.deepStrictEqual([R.toggle('', 'DAZ'), R.toggle('DAZ', 'AVG'), R.toggle('DAZ•AVG', 'BLS'), R.toggle('DAZ•AVG•BLS', 'HOT'), R.toggle('DAZ•AVG•BLS', 'AVG'), R.toggle('DAZ', 'DAZ'), R.toggle('DAZ•AVG', '*'), R.toggle('*', 'DAZ'), R.toggle('*', '*')],
  ['DAZ', 'DAZ•AVG', 'DAZ•AVG•BLS', null, 'DAZ•BLS', '', '*', 'DAZ', '']);
const many = ['🔴 2930', 'OPEN', ...['DAZ•AVG', 'ASH•HOT•RTS'].map(R.inRows)];
bent = side = 0;
let wide = 0;
many.forEach(NW => many.forEach(SW => many.forEach(NE => ['🔵 DAZ', R.inRows('DAZ•AVG•BLS')].forEach(SE => {
  const p = R.layout({ NW, NE, SW, SE }, tail);
  bent = Math.max(bent, Math.max(...p.middle) - Math.min(...p.middle));
  side = Math.max(side, Math.max(...p.right) - Math.min(...p.right));
  wide = Math.max(wide, p.width);
  assert(p.text.length <= 500 && p.text.split('\n').length <= 11 && !/ {2}|\u3000{6}/.test(p.text), p.text);
}))));
console.log('several alliances: middle column within', bent.toFixed(1), 'pixels, right column within', side.toFixed(1), ', widest', wide.toFixed(0));
console.log(R.layout({ NW: '🔴 2930', NE: R.inRows('ASH•HOT•RTS'), SW: '🔴 2930', SE: R.inRows('DAZ•AVG•BLS') }, tail).text);
assert(bent <= 8 && side <= 8 && wide < 576);
console.log('Castle Placement: all rules hold.');
