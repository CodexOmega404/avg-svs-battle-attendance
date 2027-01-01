#!/usr/bin/env node
/* Checks the rules in core.js with made-up players. Usage: node tools/check_core.js */
const assert = require('assert');
const C = require('../core.js');

const yes = slots => ({ answer: 'yes', slots });
const shift = s => C.shift(yes(s));
/* The halves meet at 14:30, five half hours each */
assert.strictEqual(C.clock(C.FIRST_HALF), '14:30');
assert.deepStrictEqual(C.HALVES, { first: '1111100000', second: '0000011111' });
assert.deepStrictEqual(['1111111111', '1111100000', '1000000000', '0000100000', '0000010000', '0000011111', '0000000001'].map(shift), ['full', 'first', 'first', 'first', 'second', 'second', 'second']);
assert.deepStrictEqual(['0000110000', '1111110000', '0000111111', '1111111110', '0000000000'].map(shift), ['flex', 'flex', 'flex', 'flex', 'none']);
assert.deepStrictEqual(['First Half', 'Second Half', 'Last Half'].map(t => C.timesFrom(t).slots), ['1111100000', '0000011111', '0000011111']);
assert.strictEqual(C.shift({ answer: 'no', slots: '' }), 'no');
assert.strictEqual(C.shift(null), 'none');
assert.strictEqual(C.slotName(0), '12:00-12:30');
assert.strictEqual(C.slotName(9), '16:30-17:00');
assert.strictEqual(C.spans('1110001111'), '12:00-13:30, 15:00-17:00');
assert.deepStrictEqual(['1111111111', '1000100000', '0000010001', '1111100000', '1111110000', '0000011111', '0000111111', '1000010000', '1111111100', '1111111000', '0011111111', '0001111100', '0111111110', '1100000011', '1111011111'].map(t => C.word(yes(t))), ['Full Battle', 'First Half', 'Second Half', 'First Half', 'First Half/Middle', 'Second Half', 'Middle/Second Half', 'On and off', 'First Half/Middle', 'First Half/Middle', 'Middle/Second Half', 'Middle/Second Half', 'First Half/Middle', 'On and off', 'On and off']);
assert.deepStrictEqual([C.word(yes('1111111111'), 'Full time'), C.word({ answer: 'unsure', slots: '0000000000' }), C.word(null)], ['Full time', 'Unsure', '']);
/* Every combination of half hours has a word from the sheet's own list */
for (let n = 1; n < 1024; n += 1) assert(C.WORDS.includes(C.word(yes(n.toString(2).padStart(10, '0')))));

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
/* A lost point or digit in a city power is asked about, a normal gain isn't, and a wrong saved one can be corrected */
assert.deepStrictEqual([[6124, 610], [61.4, 610], [640, 610], [640, 6100], [640, null], [6124, null], [null, 610]].map(a => C.powerOdd(...a)), [true, true, false, false, false, true, false]);
assert.deepStrictEqual(['512.5M', '1.4b', ' 612,4 m', '500', 'lots', '99999B', ''].map(C.powerFrom), [512.5, 1400, 612.4, 500, null, null, null]);
assert.deepStrictEqual(C.splitName('[AAA]Snowfox'), { tag: 'AAA', name: 'Snowfox' });

const person = (id, name, tag, power, fc, t) => ({ id, name, tag, rank: 'R1', chief: power ? { power, fc } : null, troops: t ? { inf: { fc: 10, t }, lan: { fc: 9, t: 10 }, mrk: null } : null });
const members = [person('1', '=Ember', 'aaa', 700, 10, 11), person('2', 'Rook', 'AAA', 500, 9, 10), person('3', 'Wren', 'BBB', null, null, null), person('4', '007', 'BBB', 900, 10, 11), person('5', 'Lark', 'BBB', 100, 8, null)];
const date = '2027-01-02';
const rows = [['1', '1111111111'], ['2', '1111100000'], ['4', '0000011111'], ['3', '0000001111']].map(([id, slots]) => ({ id, date, ...yes(slots) })).concat([{ id: '5', date, answer: 'unsure', slots: '0000000000' }, { id: '1', date: '2026-12-05', ...yes('1111111111') }]);
const x = C.insights(members, rows, date);
assert.deepStrictEqual(x.tags, ['AAA', 'BBB']);
assert.deepStrictEqual(x.slots.map(s => s.n), [2, 2, 2, 2, 2, 2, 3, 3, 3, 3]);
assert.deepStrictEqual(x.slots.map(s => s.power), [1200, 1200, 1200, 1200, 1200, 1600, 1600, 1600, 1600, 1600]);
assert.strictEqual(x.slots[6].noPower, 1);
assert.strictEqual(x.slots[0].missing[0].name, '007');
assert.strictEqual(x.peak, 3);
assert.strictEqual(x.t11, 2 / 6);
assert.strictEqual(x.power, 550);
assert.strictEqual(C.lowest(x.slots, 'n').length, 6);
const h = C.history(members, rows);
assert.deepStrictEqual(h.battles.map(b => b.coming), [1, 4]);
assert.strictEqual(h.people[0].full, 2);
assert.deepStrictEqual([h.counted, h.always.length, h.battles.map(b => b.marked)], [0, 0, [0, 0]]); // no marks: nothing is said about who came
/* What admins saw is kept apart from what players said, and "not marked" is never counted as away */
{
  const mark = (id, seen, d = date) => ({ id, date: d, seen, by: 'Frost' });
  const ids = list => list.map(m => m.id).sort();
  const one = C.history(members, rows, [mark('1', 'yes'), mark('2', 'no'), mark('5', 'yes'), mark('999', 'yes')]); // 3 and 4 nobody looked for, 999 is no member any more
  const b = one.battles[1];
  assert.deepStrictEqual([ids(b.kept), ids(b.gone), ids(b.extra), ids(b.open), b.marked], [['1'], ['2'], ['5'], ['3', '4'], 3]);
  assert.deepStrictEqual([one.counted, one.always.length], [1, 0]); // one battle is not "always"
  const p = id => one.people.find(y => y.m.id === id);
  assert.deepStrictEqual(['1', '2', '4', '5'].map(id => [p(id).seen, p(id).marked, p(id).gone]), [[1, 1, 0], [0, 1, 1], [0, 0, 0], [1, 1, 0]]);
  const two = C.history(members, rows, [mark('1', 'yes'), mark('5', 'yes'), mark('1', 'yes', '2026-12-05'), mark('2', 'yes', '2026-12-05'), mark('3', 'no', '2026-12-05')]);
  assert.deepStrictEqual([two.counted, two.always.map(y => y.m.id)], [2, ['1']]);
  assert.deepStrictEqual(ids(two.battles[0].gone), []); // not seen, but had never said they'd come
  assert.deepStrictEqual(C.history(members, [], [mark('3', 'yes', '2026-11-07')]).battles.map(y => [y.date, y.coming, ids(y.extra)]), [['2026-11-07', 0, ['3']]]);
}

/* What a save would take out of the plan: who is in no group any more, and which groups have nothing left */
{
  const g = (name, leads, joiners, more) => ({ name, leadRatio: '', note: '', leads: leads.map(id => ({ id, from: 0, to: 10 })), joiners: joiners.map(id => ({ id, hero: '' })), ...more });
  const old = [g('A', ['1'], ['2', '3']), g('B', [], ['4']), g('C', [], [], { note: 'x' }), g('D', [], [])];
  const loss = after => C.planLoss(old, after);
  assert.deepStrictEqual(loss(old), { gone: [], emptied: [] });
  assert.deepStrictEqual(loss([g('A', [], []), ...old.slice(1)]), { gone: ['1', '2', '3'], emptied: ['A'] });
  assert.deepStrictEqual(loss([g('A', ['1'], ['2', '4']), g('B', [], ['3']), old[2], old[3]]), { gone: [], emptied: [] }, 'a player who changes the group is not lost');
  assert.deepStrictEqual(loss([g('New name', ['1'], ['2', '3']), ...old.slice(1)]), { gone: [], emptied: [] }, 'a new name is no loss');
  assert.deepStrictEqual(loss([old[0], old[1]]), { gone: [], emptied: ['C'] }, 'an empty group can go without a question');
  assert.deepStrictEqual(C.planLoss(null, old), { gone: [], emptied: [] });
}

/* One Assignment: into the plan and out again, in the sheet's words */
{
  const plan = { groups: JSON.parse(JSON.stringify(C.GROUPS)), texts: {} };
  const put = (id, text) => C.setCell(plan, id, C.cellFrom(plan, text));
  put('1', 'daz PRIMARY'); put('2', 'ASH GROUP 2'); put('3', 'garrison'); C.setCell(plan, '4', C.leadCell(plan, 'DAZ primary'));
  assert.deepStrictEqual([plan.groups[0].joiners.map(j => j.id), plan.groups[3].joiners.map(j => j.id), plan.texts, plan.groups[0].leads.map(l => l.id)], [['1'], ['2'], { 3: 'garrison' }, ['4']]);
  assert.strictEqual(C.cellText(C.cellOf(plan, '2')), 'ASH GROUP 2');
  ['1', '3', '4'].forEach(id => C.setCell(plan, id, C.EMPTY));
  assert(C.isEmpty(C.cellOf(plan, '1')) && C.isEmpty(C.cellOf(plan, '3')) && C.isEmpty(C.cellOf(plan, '4')) && !plan.groups[0].joiners.length);
}
/* Suggestions fill only empty cells, only at times the player gave, and leave out who doesn't follow or has data missing */
{
  const kit = { gear: Object.fromEntries(C.PIECES.map(p => [p, 'mythic-2-0'])), charms: Object.fromEntries(C.PIECES.map(p => [p, [5, 5, 5]])) };
  const made = (id, slots, more = {}) => ({ id, name: `S${id}`, tag: 'AAA', chief: { power: 500, fc: 9, ...kit }, troops: { inf: { fc: 9, t: 11 }, lan: { fc: 9, t: 11 }, mrk: { fc: 9, t: 10 } }, a: slots ? yes(slots) : null, shift: C.shift(slots ? yes(slots) : null), ...more });
  const all = Array.from({ length: 60 }, (_, i) => made(String(100 + i), i % 3 ? '1111111111' : '1111110000'));
  all.push(made('1', '0000000000'), made('2', null), made('3', '1111111111', { troops: null, chief: null }), made('4', '1111111111'));
  const plan = { groups: JSON.parse(JSON.stringify(C.GROUPS)), texts: {} };
  C.setCell(plan, '4', C.cellFrom(plan, 'garrison'));
  const out = C.suggestRoster(all, plan);
  assert(out.cells.size > 40 && !['1', '2', '3', '4'].some(id => out.cells.has(id)), 'who is suggested');
  assert.deepStrictEqual([out.empty.time, out.empty.troops], [2, 1]);
  assert.strictEqual(C.cellText(C.cellOf(plan, '4')), 'garrison');
  out.cells.forEach((h, id) => C.setCell(plan, id, h.cell));
  const by = new Map(all.map(p => [p.id, p]));
  plan.groups.forEach(gr => {
    gr.leads.forEach(l => { for (let i = l.from; i < l.to; i += 1) assert.strictEqual(by.get(l.id).a.slots[i], '1', 'a lead at a time they did not give'); });
    C.SLOTS.forEach(i => assert(gr.joiners.filter(j => by.get(j.id).a.slots[i] === '1').length <= 14, 'more than 14 joiners'));
  });
}
/* Rows pasted from the state sheet */
{
  const got = C.rowsFrom("\tChief Name\tAvailability\tInfantry troops\r\nAAA\r\n\t'007\tFull time\tFC10 T11\tfc9t10\tT10\tDAZ primary\r\n\tPebble\tFirst Half/Middle\tFC9\t\t\r\nBBB\tAcorn\tSecond Half\r\n\t\t\r\n", '');
  assert.deepStrictEqual(got.players.map(p => [p.tag, p.name, p.answer, p.slots, p.word, p.assignment]), [['AAA', '007', 'yes', '1111111111', '', 'DAZ primary'], ['AAA', 'Pebble', '', '0000000000', 'First Half/Middle', ''], ['BBB', 'Acorn', 'yes', '0000011111', '', '']]);
  assert.deepStrictEqual(got.players[0].troops, { inf: { fc: 10, t: 11 }, lan: { fc: 9, t: 10 }, mrk: { fc: 0, t: 10 } });
  assert.deepStrictEqual([got.unclear, got.noTag, C.rowsFrom('Pebble\tUnsure', '').noTag, C.rowsFrom('Pebble\tUnsure', 'ccc').players[0].tag], [1, 0, 1, 'CCC']);
  assert.deepStrictEqual(['FC11 T11', 'T13', 'T0', 'x'].map(C.troopFrom), [null, null, null, null]);
  assert.deepStrictEqual(['FC9 T11 (Helios)', 'fc10 t12 (EXALTED)', 'T11 Helios'].map(C.troopFrom), [{ fc: 9, t: 11 }, { fc: 10, t: 12 }, { fc: 0, t: 11 }]);
  assert.deepStrictEqual(['FC9 T12 (Helios)', 'T10 (Helios)', 'Helios'].map(C.troopFrom), [null, null, null]);
}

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
/* Numbers of troops, as people write them. What could mean two things is refused. */
[['1,200,000', 1200000], ['1.200.000', 1200000], ['1 200 000', 1200000], ['1200000', 1200000], ['1.2M', 1200000], ['1,25m', 1250000], ['850K', 850000], ['0', 0], ['1.5', null], ['12,34', null], ['1,200.000', null], ['-5', null], ['', null], ['lots', null], ['100000000', null]].forEach(([t, n]) => assert.strictEqual(C.countFrom(t), n, t));
assert.deepStrictEqual([C.countText(1200000), C.countText(undefined), C.countShort(1153682), C.countShort(52318), C.countShort(900)], ['1,200,000', '', '1.15M', '52K', '900']);

/* Suggestions stop at 14 per half hour, take the best troops first, and leave out anyone in another group */
const many = Array.from({ length: 30 }, (_, i) => ({ ...person(`5${i}`, `N${i}`, 'AAA', 500 + i, 9, i < 20 ? 11 : 10), a: yes(i % 2 ? '1111110000' : '1111111111') }));
const empty = { name: 'E', leads: [], joiners: [] };
const ids = C.suggestJoiners(empty, [empty, { leads: [], joiners: [{ id: '519' }] }], many);
assert.strictEqual(ids.length, 14);
assert(!ids.includes('519') && ids[0] === '518');

const out = C.stateRows(x.list, m => C.word(m.a));
assert.deepStrictEqual(out.AAA.map(r => r.cells), [['=Ember', 'Full Battle', 'FC10 T11', 'FC9 T10', ''], ['Rook', 'First Half', 'FC10 T10', 'FC9 T10', '']]);
assert.deepStrictEqual(out.BBB.map(r => r.cells[1]), ['Second Half', 'Second Half', 'Unsure']);
assert.strictEqual(C.paste([['=Ember', 700, '007', 'a\tb']]), "'=Ember\t700\t'007\ta b");
const roster = C.rosterRows(x.list);
assert(roster.every(r => r.length === 18));
assert.strictEqual(roster[1].filter(c => c === 'TRUE').length, 10);

/* ---- All troops, and the tier that counts ---- */
const army = (troops, id = '1') => ({ ...person(id, `P${id}`, 'AAA', 600, 10), troops, a: yes('1111111111'), shift: 'full' });
const inf = (first, ...more) => army({ inf: first, lan: { fc: 10, t: 10 }, mrk: { fc: 10, t: 10 }, ...(more.length ? { more: more.map(v => ({ k: 'inf', ...v })) } : {}) });
const main = m => C.troopText(C.mainTroop(m, 'inf'));
const T11 = { fc: 10, t: 11 };
const T10 = { fc: 10, t: 10 };
/* JP's example: 5,000 Helios beside a million T10 make a T10 player, whichever of them stands in front */
const promoting = inf({ ...T11, n: 5000 }, { ...T10, n: 1000000 });
assert.deepStrictEqual([main(promoting), main(inf({ ...T10, n: 1000000 }, { ...T11, n: 5000 }))], ['FC10 T10', 'FC10 T10']);
assert.deepStrictEqual(C.higherTroops(promoting, 'inf'), [{ fc: 10, t: 11, n: 5000 }]);
/* From 100,000 on the higher tier counts, however many there are below it */
assert.deepStrictEqual([100000, 99999].map(n => main(inf({ ...T11, n }, { ...T10, n: 1000000 }))), ['FC10 T11', 'FC10 T10']);
assert.strictEqual(main(inf({ ...T11, n: 99999 }, { ...T10, n: 100000 }, { fc: 10, t: 9, n: 900000 })), 'FC10 T10');
/* No tier has as many: the largest group. T1 to T6 don't count beside T7 or higher, and count by themselves */
assert.strictEqual(main(inf({ ...T11, n: 60000 }, { ...T10, n: 80000 })), 'FC10 T10');
assert.deepStrictEqual([main(inf({ ...T10, n: 50000 }, { fc: 10, t: 6, n: 1000000 })), main(inf({ fc: 1, t: 7, n: 1 }, { fc: 1, t: 6, n: 200000 }))], ['FC10 T10', 'FC1 T7']);
assert.deepStrictEqual([main(inf({ fc: 1, t: 6, n: 100000 }, { fc: 1, t: 5, n: 300000 })), main(inf({ fc: 1, t: 6, n: 5 }, { fc: 1, t: 5, n: 9 }))], ['FC1 T6', 'FC1 T5']);
/* Equal numbers: the higher tier. More of the higher one: that one, with nothing above it */
assert.deepStrictEqual([main(inf({ ...T10, n: 700 }, { ...T11, n: 700 })), main(inf({ ...T11, n: 701 }, { ...T10, n: 700 }))], ['FC10 T11', 'FC10 T11']);
assert.deepStrictEqual(C.higherTroops(inf({ ...T11, n: 701 }, { ...T10, n: 700 }), 'inf'), []);
/* Many tiers, in any order, are listed from the highest down */
const tall = inf({ fc: 9, t: 8, n: 10 }, { ...T11, n: 20 }, { fc: 7, t: 3, n: 900 }, { ...T10, n: 899 }, { fc: 7, t: 12, n: 1 });
assert.deepStrictEqual([C.troopsOf(tall, 'inf').map(v => v.t), main(tall), C.higherTroops(tall, 'inf').map(v => v.t)], [[12, 11, 10, 8, 3], 'FC10 T10', [12, 11]]);
/* A missing number matters only where it could change the answer */
assert.deepStrictEqual([main(inf({ ...T11, n: 100000 }, T10)), main(inf({ ...T11, n: 5000 }, T10))], ['FC10 T11', 'FC10 T11']);
assert.deepStrictEqual([C.deciding([{ ...T11, n: 100000 }, T10]), C.deciding([{ ...T11, n: 5000 }, T10])], [{ ...T11, n: 100000 }, null]);
/* One tier, or no numbers: what was entered, as before. A tier without its number can't be compared either */
assert.deepStrictEqual([main(inf(T11)), main(inf({ ...T11, n: 0 })), main(inf(T11, { ...T10, n: 1000000 })), main(inf(null)), main(army(null))], ['FC10 T11', 'FC10 T11', 'FC10 T11', '', '']);
assert.strictEqual(main(inf(null, { ...T10, n: 5 })), 'FC10 T10');
/* Every page goes by the same tier */
const seenBy = C.insights([promoting], [], '2027-01-02');
assert.deepStrictEqual([seenBy.troops[0].t11, seenBy.troops[0].fc10, seenBy.t11], [0, 1, 0]);
assert.strictEqual(C.stateRows([promoting], () => 'x').AAA[0].cells[2], 'FC10 T10');
assert.strictEqual(C.rosterRows([promoting])[1][5], 'FC10 T10');
assert.strictEqual(C.troopScore(promoting), 3 * 120);
const allTop = n => army({ inf: { ...T11, n }, lan: T11, mrk: T11, more: [{ k: 'inf', ...T10, n: 1000 }] });
assert.deepStrictEqual([999, 1000].map(n => [C.lead(allTop(n)).best, C.candidates([allTop(n)], 'troops')[0].best]), [[false, false], [true, true]]);
const [few, lots] = [army({ inf: { ...T11, n: 5 }, lan: T11, mrk: T11, more: [{ k: 'inf', ...T10, n: 9 }] }, '1'), army({ inf: { ...T11, n: 9 }, lan: T11, mrk: T11, more: [{ k: 'inf', ...T10, n: 5 }] }, '2')];
assert.deepStrictEqual(C.suggestJoiners(empty, [empty], [few, lots]), ['2', '1']);
/* Saved: every tier, the one that counts in front. The same troops as before keep their places, so that no check is lost */
const packed = C.packTroops({ inf: [{ ...T11, n: 5000 }, { fc: 9, t: 9, n: 7 }, { ...T10, n: 1000000 }], lan: [T10], mrk: [] }, []);
assert.deepStrictEqual(packed, { inf: { ...T10, n: 1000000 }, lan: T10, mrk: null, more: [{ k: 'inf', ...T11, n: 5000 }, { k: 'inf', fc: 9, t: 9, n: 7 }] });
const before = { inf: { ...T11, n: 5000 }, lan: null, mrk: null, more: [{ k: 'inf', ...T10, n: 1000000 }] };
assert.deepStrictEqual(C.packTroops({ inf: [{ ...T10, n: 1000000 }, { ...T11, n: 5000 }] }, [null, before]), before);
assert.deepStrictEqual(C.packTroops({ inf: [{ ...T10, n: 1000001 }, { ...T11, n: 5000 }] }, [null, before]).inf, { ...T10, n: 1000001 });
/* Two overlapping screenshots of one list: a troop in both counts once, with the newer number, and what one of them didn't show is filled in */
const see = (k, t, fc, n) => ({ k, t, fc, n });
const page1 = [see('inf', 11, 10, 5000), see('inf', 10, 10, 900), see('lan', null, 9, 77), see('mrk', 9, 9, null)];
const page2 = [see('inf', 10, null, 950), see('lan', 8, 9, 77), see('mrk', 9, 9, 33), see('mrk', 8, 9, 12), see('mrk', 7, 9, null)];
assert.deepStrictEqual(C.addSeen(C.addSeen([], page1), page2), [see('inf', 11, 10, 5000), see('inf', 10, 10, 950), see('lan', 8, 9, 77), see('mrk', 9, 9, 33), see('mrk', 8, 9, 12), see('mrk', 7, 9, null)]);
assert.strictEqual(C.addSeen(C.addSeen([], page1), page1).length, 4);
/* Two rows of one screenshot are two troops, even when neither tier was read */
assert.strictEqual(C.addSeen([], [see('inf', null, 9, 5), see('inf', null, 9, 5)]).length, 2);
/* A name that an admin corrected for the Roster: every page and copy shows it, a check is still about the registered one, and it counts only for the name it was made for */
const fox = C.named({ id: '900000009', tag: 'AAA', rank: 'R3', name: 'Frost Fox®', fixed: { name: '༺Frost_Fox༻', of: 'Frost Fox®', by: 'x', at: 'y' }, chief: null, troops: { inf: T10 }, shift: 'full' });
assert.deepStrictEqual([fox.name, fox.own, C.ownName(fox), C.snapshot(fox, { by: 'x', at: 'y' }).name], ['༺Frost_Fox༻', 'Frost Fox®', 'Frost Fox®', 'Frost Fox®']);
assert.strictEqual(C.named({ name: 'Fox', fixed: { name: 'X', of: 'Frost Fox®' } }).name, 'Fox');
assert.deepStrictEqual([C.stateRows([fox], () => 'x').AAA[0].cells[0], C.rosterRows([fox])[1][1], C.paste([[fox.name]])], ['༺Frost_Fox༻', '༺Frost_Fox༻', '༺Frost_Fox༻']);
/* Found by plain letters, by the name itself and by the registered one */
const found = (name, ...words) => words.every(w => C.finds({ id: '1', tag: 'AAA', name }, w));
assert.ok(['frost', 'FROST FOX', '༺Frost', '®'].every(w => C.finds(fox, w)));
assert.ok(found('『ꜱɴᴏᴡʏ ᴅꫀꫀʀ』', 'snowy', 'Snowy Deer', 'ᴅꫀ') && found('𝓣𝓮𝓭𝓭𝔂', 'teddy') && found('🅣🅔🅓🅓🅨', 'teddy') && found('ᗷᗴᗩᖇ', 'bear') && found('ĐẶNG', 'dang') && found('çılgın_ayı', 'cilgin') && found('ملك الثلج', 'ملك') && found('눈사람', '사람') && found('🐻', '🐻'));
assert.ok(!found('눈사람', 'teddy') && !found('🐻', 'x'));
assert.deepStrictEqual(['꧁Zed꧂', 'Bob', '༺Frost_Fox༻', '『ᴀɴɴ』'].map(name => ({ name })).sort(C.byName).map(m => m.name), ['『ᴀɴɴ』', 'Bob', '༺Frost_Fox༻', '꧁Zed꧂']);
/* Pasted from the state's sheet: letter by letter, and never half an emoji */
assert.deepStrictEqual(C.rowsFrom(`AAA\n\t༺Frost_Fox༻\tFull Battle\n\t${'x'.repeat(59)}🐻\n\tملك الثلج\tUnsure`, '').players.map(p => p.name), ['༺Frost_Fox༻', 'x'.repeat(59), 'ملك الثلج']);
/* Admin updates on behalf of a player: diff facts and section flags */
{
  assert.deepStrictEqual(C.adminDiff(null), { fresh: [], hasAccount: false, hasChief: false, hasTroops: false });
  const diff = C.adminDiff({
    by: 'Frost', at: '2026-12-27T12:00:00.000Z',
    before: { tag: 'AVG', rank: 'R2', chief: { power: 500, fc: 9, gear: { helm: 'mythic-1-0' }, charms: { helm: [3, 3, 3] } }, troops: { inf: { fc: 9, t: 10, n: 50000 } } },
    after: { tag: 'DAZ', rank: 'R4', chief: { power: 520, fc: 10, gear: { helm: 'mythic-1-1' }, charms: { helm: [4, 4, 4] } }, troops: { inf: { fc: 10, t: 11, n: 120000 } } }
  });
  assert.deepStrictEqual([diff.hasAccount, diff.hasChief, diff.hasTroops, diff.fresh.map(f => f.label)], [true, true, true, ['Alliance', 'Rank', 'City power', 'Furnace', 'Infantry', 'Helm', 'Helm charms']]);
  const accountOnly = C.adminDiff({
    by: 'Frost', at: '2026-12-27T12:00:00.000Z',
    before: { tag: 'AVG', rank: 'R2', chief: { power: 500 }, troops: null },
    after: { tag: 'DAZ', rank: 'R2', chief: { power: 500 }, troops: null }
  });
  assert.deepStrictEqual([accountOnly.hasAccount, accountOnly.hasChief, accountOnly.hasTroops, accountOnly.fresh.length], [true, false, false, 1]);
  const same = C.adminDiff({
    by: 'Frost', at: '2026-12-27T12:00:00.000Z',
    before: { tag: 'AVG', rank: 'R3', chief: { power: 500 }, troops: null },
    after: { tag: 'AVG', rank: 'R3', chief: { power: 500 }, troops: null }
  });
  assert.deepStrictEqual([same.hasAccount, same.hasChief, same.hasTroops, same.fresh.length], [false, false, false, 0]);
}
/* Helios FC10/FC9/FC8 breakdown and Ultra Value Monthly Card (Auto-Help) insights */
{
  const hMembers = [
    { ...person('1', 'H10', 'AAA', 700, 10, 11), troops: { inf: { fc: 10, t: 11 }, lan: { fc: 10, t: 10 }, mrk: { fc: 10, t: 12 } } },
    { ...person('2', 'H9', 'AAA', 600, 9, 11), troops: { inf: { fc: 9, t: 11 }, lan: { fc: 9, t: 11 }, mrk: { fc: 8, t: 11 } } },
    { ...person('3', 'H8', 'BBB', 500, 8, 11), troops: { inf: { fc: 8, t: 11 }, lan: { fc: 7, t: 11 }, mrk: { fc: 8, t: 10 } } }
  ];
  const hAtt = [
    { id: '1', date: '2027-01-02', answer: 'yes', slots: '1111100000', autoHelp: 'yes' },
    { id: '2', date: '2027-01-02', answer: 'yes', slots: '1111111111', autoHelp: 'no' },
    { id: '3', date: '2027-01-02', answer: 'yes', slots: '1111111111', autoHelp: 'yes' }
  ];
  const hx = C.insights(hMembers, hAtt, '2027-01-02');
  assert.deepStrictEqual([hx.troops[0].h10, hx.troops[0].h9, hx.troops[0].h8], [1, 1, 1]); // Inf: FC10 T11, FC9 T11, FC8 T11
  assert.deepStrictEqual([hx.troops[1].h10, hx.troops[1].h9, hx.troops[1].h8], [0, 1, 0]); // Lan: FC10 T10 (not Helios), FC9 T11, FC7 T11 (not FC8)
  assert.deepStrictEqual([hx.troops[2].h10, hx.troops[2].h9, hx.troops[2].h8], [1, 0, 1]); // Mrk: FC10 T12 (Helios+), FC8 T11, FC8 T10
  assert.deepStrictEqual([hx.autoHelp, hx.autoHelpNo, hx.autoHelpPeak], [2, 1, 2]);
  assert.deepStrictEqual([hx.slots[0].autoHelp, hx.slots[0].autoHelpTags, hx.slots[6].autoHelp, hx.slots[6].autoHelpTags], [2, [1, 1], 1, [0, 1]]);
  assert.deepStrictEqual(hx.alliances.map(a => [a.tag, a.autoHelp, a.autoHelpPeak]), [['AAA', 1, 1], ['BBB', 1, 1]]);
  assert.deepStrictEqual([C.isScriptOwner({ name: 'XPRO' }), C.isScriptOwner({ name: 'xpro' }), C.isScriptOwner({ name: 'LadyLove' }), C.isScriptOwner({ name: 'OtherAdmin' })], [true, true, false, false]);
  /* By the alliance that players move to for SvS, whatever their own tag is */
  const gPeople = C.insights([...hMembers, person('4', 'Away', 'BBB', 400, 8, 11), person('5', 'Quiet', 'BBB', 300, 8, 11), person('6', 'Free', 'AAA', 200, 8, 11)], [...hAtt, { id: '4', date: '2027-01-02', answer: 'no', slots: '0000000000', autoHelp: '' }, { id: '6', date: '2027-01-02', answer: 'yes', slots: '1111111111', autoHelp: '' }], '2027-01-02');
  assert.deepStrictEqual([gPeople.autoHelp, gPeople.autoHelpNo, gPeople.autoHelpBlank], [2, 1, 2]);
  const group = (name, leads, joiners) => ({ name, leads: leads.map(id => ({ id, from: 0, to: 10 })), joiners: joiners.map(id => ({ id, hero: '' })) });
  const by = C.helpByGroup(gPeople.list, { groups: [group('DAZ primary', ['1'], ['2']), group('Garrison', [], ['4']), group('DAZ secondary', ['1'], ['3', '77']), group('ASH GROUP 1', [], ['3'])], texts: { 5: 'bbb reserve' } }, ['AAA', 'BBB']);
  const row = r => [r.name, r.n, r.yes, r.no, r.away, r.blank, r.slots[0], r.slots[9]];
  assert.deepStrictEqual(by.alliances.map(row), [['DAZ', 3, 2, 1, 0, 0, 2, 1], ['ASH', 1, 1, 0, 0, 0, 1, 1], ['BBB', 1, 0, 0, 0, 1, 0, 0], ['', 1, 0, 0, 1, 0, 0, 0]]);
  assert.deepStrictEqual(by.alliances[0].groups.map(row), [['DAZ primary', 2, 1, 1, 0, 0, 1, 0], ['DAZ secondary', 2, 2, 0, 0, 0, 2, 1]]);
  assert.deepStrictEqual([by.none.n, by.none.blank, by.outside, by.twice], [1, 1, 1, 1]);
  assert.deepStrictEqual(gPeople.list.map(m => m.tag).sort(), ['AAA', 'AAA', 'AAA', 'BBB', 'BBB', 'BBB']);
}
/* ---- From one SvS to the next ---- */
{
  const PIECES = C.PIECES;
  const chief = (power, gear, charm, fc = 8) => ({ power, fc, level: null, gear: Object.fromEntries(PIECES.map(p => [p, gear])), charms: Object.fromEntries(PIECES.map(p => [p, [charm, charm, charm]])) });
  const v = (part, at, battle, x) => ({ a: at, b: battle, v: C.packPart(part, x) });
  const list = [
    v('chief', '2026-12-28T08:00:00Z', '2027-01-02', { ...chief(500, 'mythic-1-0', 5), gear: { coat: 'mythic-1-0' } }),
    v('chief', '2027-01-01T08:00:00Z', '2027-01-02', { ...chief(510, 'mythic-1-2', 6), gear: { coat: 'mythic-1-2', ring: 'mythic-1-0' } }),
    v('chief', '2027-01-29T08:00:00Z', '2027-01-30', chief(600, 'mythic-2-0', 7, 9)),
    { a: '2027-01-29T09:00:00Z', b: '2027-01-30', v: null }
  ];
  const p = C.progress({ chief: list, troops: [v('troops', '2027-01-29T08:00:00Z', '2027-01-30', { inf: { fc: 9, t: 11 } })] });
  assert.deepStrictEqual(p.rounds.map(r => [r.date, r.gains.power, r.gains.gear, r.gains.charms]), [['2027-01-02', 10, 2, 18], ['2027-01-30', 90, 2 + 4, 18]]); // a ring that came later is no gain
  assert.deepStrictEqual([p.gains.gear, p.gains.charms, p.now.chief.power], [4, 36, 600]); // cleared at the end: the last real values count
  assert.ok(!p.rounds[1].fresh.some(f => f.k === 'troop')); // troops first saved in this round have nothing to compare with
  assert.ok(C.sameRound('2027-01-30', '2027-01-25') && !C.sameRound('2027-01-02', '2027-01-30')); // a battle that was moved
  assert.strictEqual(C.progress({ chief: [], troops: [] }), null);
  const b = C.balance({ chief: { ...chief(600, 'mythic-2-0', 7), gear: { ...chief(1, 'mythic-2-0', 1).gear, ring: 'mythic-1-2' } } });
  assert.deepStrictEqual([b.gear.low, b.gear.behind, b.charms.level, b.charms.top, b.types.map(t => Math.round(t.gear * 100) / 100)], [['ring'], 2, 7, 7, [154.36, 154.36, 149.26]]);
  assert.strictEqual(C.balance({ chief: { gear: {}, charms: {} } }), null);
}
console.log('Passed.');
