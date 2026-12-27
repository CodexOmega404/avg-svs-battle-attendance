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
assert.deepStrictEqual(['mythic-2-0', 'mythic-2-3'].map(id => C.gearOf(id).label), ['Mythic T2', 'Mythic T2, ★★★']);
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

/* Rally leads: each kind of source has its own order, and a report comes first */
const same = (types, v) => Object.fromEntries(types.flatMap(t => C.STATS.map(s => [t + s, v])));
const T3 = ['inf', 'lan', 'mrk'];
const with_ = (id, rally) => ({ ...person(id, `P${id}`, 'AAA', 500, 10, 11), rally: { wants: 'lead', joiners: [], ...rally }, a: { ...yes('1111111111') } });
const cand = [with_('11', { stats: same(['all', ...T3], 9000) }), with_('12', { report: same(T3, 2000), powers: { hero: 60, gear: 20, pet: 20, tech: 30 } }), with_('13', { report: { ...same(T3, 2500), infAtk: undefined } }), with_('14', { report: same(T3, 2100) })];
assert.deepStrictEqual(C.leads(cand, 'attack').map(l => [l.m.id, l.source, l.attack]), [['14', 'report', 2100], ['12', 'report', 2000], ['11', 'overview', 18000], ['13', 'none', null]]);
assert.deepStrictEqual(C.leads(cand, 'garrison').map(l => l.garrison), [130, null, null, null]);
const byId = new Map([...cand, ...x.list].map(m => [m.id, m]));
const g = { name: 'G1', ratio: '60/40/0', inspector: '1', note: '', leads: [{ id: '12', from: 0, to: 4 }, { id: '4', from: 4, to: 9 }], joiners: [{ id: '1', hero: 'norah' }] };
const g2 = { name: 'G2', leads: [{ id: '12', from: 3, to: 6 }], joiners: [{ id: '1', hero: '' }] };
const c = C.checkGroup(g, [g, g2], byId);
assert.deepStrictEqual(c.slots.map(s => s.joiners), Array(10).fill(1));
['No lead at 16:30-17:00.', '007 leads at 14:00-14:30 but did not choose that time.', '=Ember is also a joiner in G2.', 'P12 also leads G2 at 13:30-14:00.', '1 of 4 priority joiners have a hero.'].forEach(w => assert(c.warn.includes(w), `${w} is missing in ${c.warn}`));
assert.strictEqual(c.garrison.m.id, '12');
assert.deepStrictEqual([C.assignment([g], '12'), C.assignment([g], '1'), C.assignment([g], '2')], ['RALLY LEAD', 'G1', '']);
assert(C.planText([g], byId, 'x').includes('- Leads: P12 UTC 12:00-14:00 > 007 UTC 14:00-16:30'));
/* Everybody is listed. Only players with all gear and charms get a rank by them, and what is missing isn't counted against anyone. */
const geared = (id, gear, charm, n = 3) => ({ ...person(id, `K${id}`, 'AAA', 100, 10, 11), chief: { power: 100, gear: Object.fromEntries(C.PIECES.map(p => [p, gear])), charms: Object.fromEntries(C.PIECES.map(p => [p, Array.from({ length: 3 }, (_, i) => (i < n ? charm : null))])) } });
const order = C.candidates([geared('1', 'epic-1-2', 3), geared('2', 'legendary-0-0', 18, 2), geared('3', 'epic-1-2', 8), { ...person('4', 'None', 'AAA', 900, 10, 11), chief: null, troops: null }], 'kit');
assert.deepStrictEqual(order.map(o => [o.m.id, o.rank]), [['3', 1], ['1', 2], ['2', 0], ['4', 0]]);
assert(Math.abs(order[1].kit.gear - 102.68) < 0.01 && order[1].kit.charms === 96);
assert(C.finds(order[0].m, 'k3') && C.finds(order[0].m, 'aaa') && !C.finds(order[0].m, 'zz'));
assert.strictEqual(C.gearByPercent(51.34), 'epic-1-2');
assert.strictEqual(C.gearByPercent(51.34, 'mythic'), null);
/* Suggestions stop at 14 per half hour, take the best troops first, and leave out anyone in another group */
const many = Array.from({ length: 30 }, (_, i) => ({ ...person(`5${i}`, `N${i}`, 'AAA', 500 + i, 9, i < 20 ? 11 : 10), a: yes(i % 2 ? '1111110000' : '1111111111') }));
const empty = { name: 'E', leads: [], joiners: [] };
const ids = C.suggestJoiners(empty, [empty, { leads: [], joiners: [{ id: '519' }] }], many);
assert.strictEqual(ids.length, 14);
assert(!ids.includes('519') && ids[0] === '518');

const out = C.stateRows(x.list, { full: 'Full Battle', 4: 'Middle/Second Half' });
assert.deepStrictEqual(out.AAA.map(r => r.cells), [['=Ember', 'Full Battle', 'FC10 T11', 'FC9 T10', ''], ['Rook', 'First Half', 'FC10 T10', 'FC9 T10', '']]);
assert.deepStrictEqual(out.BBB.map(r => r.cells[1]), ['Middle/Second Half', 'Second Half', 'Unsure']);
assert.strictEqual(C.paste([['=Ember', 700, '007', 'a\tb']]), "'=Ember\t700\t'007\ta b");
const roster = C.rosterRows(x.list);
assert(roster.every(r => r.length === 18));
assert.strictEqual(roster[1].filter(c => c === 'TRUE').length, 10);
console.log('Passed.');
