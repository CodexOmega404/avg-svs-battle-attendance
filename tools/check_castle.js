#!/usr/bin/env node
/* The rules of Castle Placement: node tools/check_castle.js */
const assert = require('assert');
const { rules: R } = require('../castle.js');
/* WOS Guru's times, a line through its own measurements: seconds = m x tiles + b. Ours must agree within two seconds all over the Alert Zone. */
const GURU = { 0: [5.293, 6.6677], 10: [4.9905, 4.8195], 25: [4.2813, 6.079], 55: [3.4322, 5.997] };
let worst = 0;
R.SLOTS.filter(([x, y]) => !R.place(x, y).out).forEach(([x, y]) => R.SPEEDS.forEach(s => { const d = Math.abs(R.march(x, y, s) - Math.round(GURU[s][0] * R.distance(x, y) + GURU[s][1])); worst = Math.max(worst, d); }));
console.log('largest difference to WOS Guru, in seconds:', worst);
assert(worst <= 2);
/* JP's screenshot: third row, a slot beside the middle: 65, 60, 53 and 44 seconds */
assert.deepStrictEqual(R.SPEEDS.map(s => R.march(588, 600, s)), [65, 60, 53, 44]);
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
/* The compass: every text within 10 of the game's pixels of its place, no line wider than the chat, and only signs that the game has */
const { gameWidth } = require('../chat-format.js');
const plan = R.layout({ NW: '🔴 2930', NE: '🔶 ASH', SW: '🔴 ENEMY', SE: '🔵 DAZ' }, ['👑 Leads & joiners: your set spot', '👥 Others: any free spot in your', 'alliance quadrant']);
assert(plan.text.length <= 500 && plan.text.split('\n').length <= 11);
const wide = s => [...s].reduce((n, c) => n + (c === '\u3000' ? 17.5 : gameWidth(c)), 0);
plan.rows.forEach(row => { const line = R.spread(row); assert(wide(line) < 316, line); row.forEach(([t, at]) => { const i = line.indexOf(t); assert(Math.abs(wide(line.slice(0, i)) + gameWidth(t) / 2 - at) <= 10, `${t} ${line}`); }); });
plan.tail.forEach(t => assert(wide(t) < 316, `${t} ${wide(t)}`));
console.log(plan.text);
console.log('Castle Placement: all rules hold.');
