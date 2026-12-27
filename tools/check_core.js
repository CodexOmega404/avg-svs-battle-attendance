#!/usr/bin/env node
/* Checks the rules in core.js with made-up players. Usage: node tools/check_core.js */
const assert = require('assert');
const C = require('../core.js');

const yes = slots => ({ answer: 'yes', slots });
const shift = s => C.shift(yes(s));
assert.deepStrictEqual(['1111111111', '1111110000', '1000000000', '0000001111', '0000000001', '0000011000', '1111111110', '0000000000'].map(shift), ['full', 'first', 'first', 'second', 'second', 'flex', 'flex', 'none']);
assert.strictEqual(C.shift({ answer: 'no', slots: '' }), 'no');
assert.strictEqual(C.shift(null), 'none');
assert.strictEqual(C.slotName(0), '12:00-12:30');
assert.strictEqual(C.slotName(9), '16:30-17:00');
assert.strictEqual(C.spans('1110001111'), '12:00-13:30, 15:00-17:00');
assert.deepStrictEqual(['1111111100', '0011111111', '1100000011', '0001111100'].map(C.flexWord), ['First Half/Middle', 'Middle/Second Half', 'On and off', '']);

/* Gear: every level is found again from its own percentage, and only with the right quality */
C.GEAR.forEach(g => assert.strictEqual(C.gearByPercent(g.pct, g.q), g.id));
assert.strictEqual(new Set(C.GEAR.map(g => g.id)).size, C.GEAR.length);
C.GEAR.forEach((g, i) => assert(!i || g.pct > C.GEAR[i - 1].pct));
assert.strictEqual(C.gearByPercent(69.53, 'mythic'), 'mythic-1-1');
assert.strictEqual(C.gearByPercent(69.53, 'legendary'), null);
assert.strictEqual(C.gearByPercent(300, 'legendary'), null);
assert.strictEqual(C.CHARM.length, 19);
assert(C.charmsFit([4, 4, 4], 61.5) && !C.charmsFit([5, 5, 5], 61.5) && !C.charmsFit([4, null, 4], 61.5) && C.charmsFit([18, 18, 18], 354));
assert.strictEqual(C.pieceByName(["Pioneer's Helm"]), 'helm');
assert.strictEqual(C.pieceByName(['Something else']), null);

assert.deepStrictEqual([512.5, 999.94, 999.95, 1400, 12345, null].map(C.power), ['512.5M', '999.9M', '1.0B', '1.4B', '12B', '–']);
assert.deepStrictEqual(['512.5M', '1.4b', ' 612,4 m', '500', 'lots', '99999B', ''].map(C.powerFrom), [512.5, 1400, 612.4, 500, null, null, null]);
assert.deepStrictEqual(C.splitName('[AAA]Snowfox'), { tag: 'AAA', name: 'Snowfox' });

const person = (id, name, tag, power, fc, t) => ({ id, name, tag, rank: 'R1', chief: power ? { power, fc } : null, troops: t ? { inf: { fc: 10, t }, lan: { fc: 9, t: 10 }, mrk: null } : null });
const members = [person('1', '=Ember', 'aaa', 700, 10, 11), person('2', 'Rook', 'AAA', 500, 9, 10), person('3', 'Wren', 'BBB', null, null, null), person('4', '007', 'BBB', 900, 10, 11), person('5', 'Lark', 'BBB', 100, 8, null)];
const date = '2027-01-02';
const rows = [['1', '1111111111'], ['2', '1111110000'], ['4', '0000011111'], ['3', '0000001111']].map(([id, slots]) => ({ id, date, ...yes(slots) })).concat([{ id: '5', date, answer: 'unsure', slots: '0000000000' }, { id: '1', date: '2026-12-05', ...yes('1111111111') }]);
const x = C.insights(members, rows, date);
assert.deepStrictEqual(x.tags, ['AAA', 'BBB']);
assert.deepStrictEqual(x.slots.map(s => s.n), [2, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
assert.deepStrictEqual(x.slots.map(s => s.power), [1200, 1200, 1200, 1200, 1200, 2100, 1600, 1600, 1600, 1600]);
assert.strictEqual(x.slots[6].noPower, 1);
assert.strictEqual(x.slots[0].missing[0].name, '007');
assert.strictEqual(x.peak, 3);
assert.strictEqual(x.t11, 2 / 6);
assert.strictEqual(x.power, 550);
assert.strictEqual(C.lowest(x.slots, 'n').length, 5);
const h = C.history(members, rows);
assert.deepStrictEqual(h.battles.map(b => b.coming), [1, 4]);
assert.strictEqual(h.people[0].full, 2);

const out = C.stateRows(x.list, { full: 'Full Battle', 4: 'Middle/Second Half' });
assert.deepStrictEqual(out.AAA.map(r => r.cells), [['=Ember', 'Full Battle', 'FC10 T11', 'FC9 T10', ''], ['Rook', 'First Half', 'FC10 T10', 'FC9 T10', '']]);
assert.deepStrictEqual(out.BBB.map(r => r.cells[1]), ['Middle/Second Half', 'Second Half', 'Unsure']);
assert.strictEqual(C.paste([['=Ember', 700, '007', 'a\tb']]), "'=Ember\t700\t'007\ta b");
const roster = C.rosterRows(x.list);
assert(roster.every(r => r.length === 18));
assert.strictEqual(roster[1].filter(c => c === 'TRUE').length, 10);
console.log('Passed.');
