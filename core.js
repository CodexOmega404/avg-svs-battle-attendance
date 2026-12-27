/* The rules behind the tracker: time slots, halves, gear and charm levels, insights and the state sheet's rows.
   No page and no network in here, so tools/check_core.js can test it. */
(function (root) {
  'use strict';
  const two = n => String(n).padStart(2, '0');
  const SLOTS = Array.from({ length: 10 }, (_, i) => i); // half hours, 12:00 to 17:00 UTC
  const START = 12;
  const clock = i => `${two(START + Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`;
  const slotName = i => `${clock(i)}-${clock(i + 1)}`;

  /* THE HALVES ARE THE ALLIANCE'S ASSUMPTION (27 December 2026); the state has not confirmed them.
     First half: before 15:00 UTC, the first six slots. Second half: from 15:00. Change this one number if the state says otherwise. */
  const FIRST_HALF = 6;

  /* Shift of one answer: full, first, second, flex (times in both halves, but not all), unsure, no or none */
  function shift(a) {
    if (!a || !a.answer) return 'none';
    if (a.answer !== 'yes') return a.answer;
    const on = SLOTS.filter(i => a.slots[i] === '1');
    if (!on.length) return 'none';
    if (on.length === SLOTS.length) return 'full';
    if (on.every(i => i < FIRST_HALF)) return 'first';
    if (on.every(i => i >= FIRST_HALF)) return 'second';
    return 'flex';
  }
  const SHIFTS = { full: 'Full Battle', first: 'First Half', second: 'Second Half', flex: 'Flex', unsure: 'Unsure', no: "Can't join", none: 'No answer' };
  /* The state sheet's own words for times in both halves */
  function flexWord(slots) {
    const on = SLOTS.filter(i => slots[i] === '1');
    const inRow = on[on.length - 1] - on[0] === on.length - 1;
    return !inRow ? 'On and off' : on[0] === 0 ? 'First Half/Middle' : on[on.length - 1] === 9 ? 'Middle/Second Half' : '';
  }
  /* "12:00-13:30, 15:00-17:00" */
  function spans(slots) {
    const out = [];
    SLOTS.forEach(i => {
      if (slots[i] !== '1') return;
      if (i && slots[i - 1] === '1') out[out.length - 1][1] = i + 1; else out.push([i, i + 1]);
    });
    return out.map(([a, b]) => `${clock(a)}-${clock(b)}`).join(', ');
  }

  /* ---- Chief Gear and charms ---- */
  const PIECE = {
    coat: { name: 'Coat', troop: 'infantry', names: ['Crude Coat', 'Winter Coat', "Valor's Embrace", "Dawn's Pride", 'Dynastic Ward', 'Stellar Serenade', 'Snowy Dawn'] },
    pants: { name: 'Pants', troop: 'infantry', names: ['Crude Pants', 'Explorer Pants', 'Frost Pacer', "Triumph's Stride", "Conqueror's Cadence", 'Phantom Waltz', 'Meteor Trail'] },
    helm: { name: 'Helm', troop: 'lancer', names: ['Crude Cap', 'Winter Hat', "Gale's Helm", "Pioneer's Helm", 'Frost Coronet', 'Aurora Envoy', 'Polaris Crown'] },
    watch: { name: 'Watch', troop: 'lancer', names: ['Crude Watch', 'Durable Watch', 'Astral Pointer', 'Clock Of Fate', 'Finite Infinitus', 'Time Prism', 'Eternal Mark'] },
    ring: { name: 'Ring', troop: 'marksman', names: ['Crude Ring', 'Ring of Resilience', 'Ring of Eureka', 'Frosty Blessing', 'Solaris Incandescence', 'Nocturne Sigil', 'Light Oath'] },
    cane: { name: 'Cane', troop: 'marksman', names: ['Crude Shortstaff', 'Cudgel', "Starfire's Melody", 'Key of Wisdom', 'Golden Zeal', 'Winter Heart', 'Majestic Radiance'] }
  };
  const PIECES = Object.keys(PIECE);
  /* Attack and Defense of every whole level: quality, T, then the percentages at 0, 1, 2 and 3 stars.
     From outof.games; one level was compared with a real screen on 27 December 2026, and matched. */
  const LADDER = [
    ['uncommon', 0, 9.35, 12.75], ['rare', 0, 17, 21.25, 25.5, 29.75],
    ['epic', 0, 34, 36.89, 39.78, 42.67], ['epic', 1, 45.56, 48.45, 51.34, 54.23],
    ['mythic', 0, 56.78, 59.33, 61.88, 64.43], ['mythic', 1, 66.98, 69.53, 72.08, 74.63], ['mythic', 2, 77.18, 79.73, 82.28, 85],
    ['legendary', 0, 89.25, 93.5, 97.75, 102], ['legendary', 1, 106.25, 110.5, 114.75, 119], ['legendary', 2, 123.25, 127.5, 131.75, 136], ['legendary', 3, 140.25, 144.5, 148.75, 153],
    ['legendary', 4, 161.5, 170, 178.5, 187], ['legendary', 5, 195.5, 204, 212.5, 221], ['legendary', 6, 229.5, 238, 246.5, 255]
  ];
  const upper = t => t[0].toUpperCase() + t.slice(1);
  const GEAR = LADDER.flatMap(([q, t, ...list]) => list.map((pct, star) => ({ id: `${q}-${t}-${star}`, q, t, star, pct, label: `${upper(q)}${t ? ` T${t}` : ''}, ${star} ${star === 1 ? 'star' : 'stars'}` })));
  const gearOf = id => GEAR.find(g => g.id === id) || null;
  /* The level behind a percentage. Steps between two stars count as the star already reached. */
  function gearByPercent(pct, quality) {
    let hit = null;
    GEAR.forEach(g => { if (g.pct <= pct + 0.004) hit = g; });
    return hit && hit.q === quality && pct <= 255.004 ? hit.id : null;
  }
  /* Lethality and Health of a charm at each whole level, from wiki.wosforge.org */
  const CHARM = [0, 9, 12, 16, 19, 25, 30, 35, 40, 45, 50, 55, 64, 73, 82, 91, 100, 109, 118];
  /* Three charm levels have to fit the total the game shows. Steps between levels add up to one level each. */
  function charmsFit(list, total) {
    if (list.some(n => n === null)) return false;
    const min = list.reduce((a, n) => a + CHARM[n], 0);
    const max = list.reduce((a, n) => a + (n ? CHARM[Math.min(18, n + 1)] : 0), 0);
    return total >= min - 0.01 && (total < max || (max === min && Math.abs(total - min) < 0.01));
  }
  function pieceByName(texts) {
    let best = { s: 0.79 };
    texts.forEach(t => PIECES.forEach(p => PIECE[p].names.forEach(n => { const s = likeness(t, n); if (s > best.s) best = { s, p }; })));
    return best.p || null;
  }

  /* ---- Power ---- */
  const cut = (n, d) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d);
  /* 612.4 becomes "612.4M" and 1400 "1.4B", as the game writes it */
  function power(m) {
    if (m === null || m === undefined || m === '' || !m) return '–';
    return m >= 999.95 ? `${cut(m / 1000, m >= 9999.5 ? 0 : 1)}B` : `${cut(m, 1)}M`;
  }
  /* 612.4M, 1.4b or 612.4, in millions. Null when it isn't a power. */
  function powerFrom(text) {
    const m = String(text).trim().replace(',', '.').match(/^(\d{1,4}(?:\.\d{1,3})?)\s*([kmb]?)$/i);
    if (!m) return null;
    const v = +m[1] * { B: 1000, K: 0.001 }[m[2].toUpperCase()] || +m[1];
    return v >= 0.001 && v <= 20000 ? Math.round(v * 10000) / 10000 : null;
  }

  /* ---- Names ---- */
  function plain(name) { return String(name || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); }
  function likeness(a, b) {
    const s = plain(a);
    const t = plain(b);
    if (!s || !t) return 0;
    let row = Array.from({ length: t.length + 1 }, (_, i) => i);
    for (let i = 1; i <= s.length; i += 1) {
      const next = [i];
      for (let j = 1; j <= t.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
      row = next;
    }
    return 1 - row[t.length] / Math.max(s.length, t.length);
  }
  /* "[AVG]Name" as the text reader gives it, where the bracket after the tag is often read as I, l or | */
  function splitName(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    const clean = t.match(/^[[({|]\s?([A-Za-z0-9]{3})[\])}|]\s?(.*)$/) || t.match(/^\[\s?([A-Za-z0-9]{3})[Il1J]\s?(.+)$/);
    return clean ? { tag: clean[1], name: clean[2].trim() } : { tag: '', name: '' };
  }

  const troopText = v => (v ? `${v.fc ? `FC${v.fc} ` : ''}T${v.t}` : '');

  /* ---- Insights ---- */
  const sum = list => list.reduce((a, b) => a + b, 0);
  const mean = list => (list.length ? sum(list) / list.length : null);
  const byPower = (a, b) => ((b.chief && b.chief.power) || 0) - ((a.chief && a.chief.power) || 0) || a.name.localeCompare(b.name);
  const tagOf = m => String(m.tag).toUpperCase();

  function insights(members, attendance, date) {
    const answers = new Map(attendance.filter(a => a.date === date).map(a => [a.id, a]));
    const list = members.map(m => { const a = answers.get(m.id) || null; return { ...m, a, shift: shift(a) }; }).sort(byPower);
    const tags = [...new Set(list.map(tagOf))].sort();
    const there = i => m => m.shift !== 'none' && m.a.answer === 'yes' && m.a.slots[i] === '1';
    const slots = SLOTS.map(i => {
      const who = list.filter(there(i));
      const powers = who.map(m => m.chief && m.chief.power).filter(Boolean);
      return { i, who, n: who.length, power: sum(powers), noPower: who.length - powers.length, tags: tags.map(t => who.filter(m => tagOf(m) === t).length), missing: list.filter(m => !there(i)(m) && m.chief && m.chief.power).slice(0, 5) };
    });
    const troops = ['inf', 'lan', 'mrk'].map(k => {
      const known = list.map(m => m.troops && m.troops[k]).filter(Boolean);
      return { k, known: known.length, t11: known.filter(v => v.t >= 11).length, fc10: known.filter(v => v.fc === 10).length, fc9: known.filter(v => v.fc === 9).length };
    });
    const furnaces = m => m.chief && m.chief.fc;
    const alliances = tags.map((t, k) => {
      const mine = list.filter(m => tagOf(m) === t);
      const shifts = {};
      Object.keys(SHIFTS).forEach(s => { shifts[s] = mine.filter(m => m.shift === s).length; });
      return { tag: t, n: mine.length, answered: mine.length - shifts.none, power: mean(mine.map(m => m.chief && m.chief.power).filter(Boolean)), fc: mean(mine.map(furnaces).filter(Boolean)), peak: Math.max(0, ...slots.map(s => s.tags[k])), shifts };
    });
    const known = sum(troops.map(t => t.known));
    return {
      list, tags, slots, troops, alliances, total: list.length, answered: list.filter(m => m.shift !== 'none').length,
      peak: Math.max(0, ...slots.map(s => s.n)), t11: known ? sum(troops.map(t => t.t11)) / known : null, troopsKnown: known,
      power: mean(list.map(m => m.chief && m.chief.power).filter(Boolean)), fc: mean(list.map(furnaces).filter(Boolean)),
      full: list.filter(m => m.shift === 'full')
    };
  }
  /* Slots tied for the lowest value. Empty when all are the same. */
  function lowest(slots, field) {
    const min = Math.min(...slots.map(x => x[field]));
    const list = slots.filter(x => x[field] === min);
    return list.length === slots.length ? [] : list;
  }
  /* Over all battles so far: who is always there, and how full each half hour was */
  function history(members, attendance) {
    const dates = [...new Set(attendance.map(a => a.date))].sort();
    const known = new Map(members.map(m => [m.id, m]));
    const rows = attendance.filter(a => known.has(a.id));
    const battles = dates.map(date => {
      const day = rows.filter(a => a.date === date);
      const yes = day.filter(a => a.answer === 'yes');
      return { date, answered: day.length, coming: yes.length, n: SLOTS.map(i => yes.filter(a => a.slots[i] === '1').length) };
    });
    const people = members.map(m => {
      const mine = rows.filter(a => a.id === m.id);
      const yes = mine.filter(a => a.answer === 'yes');
      return { m, answered: mine.length, coming: yes.length, full: yes.filter(a => shift(a) === 'full').length, n: SLOTS.map(i => yes.filter(a => a.slots[i] === '1').length) };
    }).filter(p => p.answered);
    people.sort((a, b) => sum(b.n) - sum(a.n) || byPower(a.m, b.m));
    return { battles, people };
  }

  /* ---- The state sheet: one row per player, by alliance ---- */
  function stateRows(list, words) {
    const order = ['full', 'first', 'flex', 'second', 'unsure'];
    const out = {};
    list.filter(m => order.includes(m.shift)).forEach(m => {
      const word = m.shift === 'full' ? words.full : m.shift === 'flex' ? (words[m.id] || '') : SHIFTS[m.shift];
      const t = m.troops || {};
      (out[tagOf(m)] = out[tagOf(m)] || []).push({ m, cells: [m.name, word, troopText(t.inf), troopText(t.lan), troopText(t.mrk)] });
    });
    Object.values(out).forEach(rows => rows.sort((a, b) => order.indexOf(a.m.shift) - order.indexOf(b.m.shift) || byPower(a.m, b.m)));
    return out;
  }
  /* The roster with every detail, in the order of the state's sample roster, with half hours instead of hours */
  function rosterRows(list) {
    const head = ['ALLIANCE', 'CHIEF NAME', 'ALLIANCE RANK', 'CHIEF POWER', 'CHIEF FURNACE', 'INFANTRY', 'LANCER', 'MARKSMAN', ...SLOTS.map(i => `UTC ${slotName(i)}`)];
    const sorted = list.slice().sort((a, b) => tagOf(a).localeCompare(tagOf(b)) || byPower(a, b));
    return [head, ...sorted.map(m => {
      const c = m.chief || {};
      const t = m.troops || {};
      return [tagOf(m), m.name, m.rank, c.power || '', c.fc || '', troopText(t.inf), troopText(t.lan), troopText(t.mrk), ...SLOTS.map(i => (m.a && m.a.answer === 'yes' && m.a.slots[i] === '1' ? 'TRUE' : 'FALSE'))];
    })];
  }
  /* Cells as text a spreadsheet takes in one paste. A name that looks like a formula or a number gets the apostrophe that keeps it text. */
  function paste(rows) {
    return rows.map(r => r.map(c => {
      let t = String(c).replace(/[\t\r\n]+/g, ' ');
      if (typeof c === 'string' && (/^[=+\-@']/.test(t) || /^\d[\d.,/:\s-]*$/.test(t))) t = `'${t}`;
      return /^"/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    }).join('\t')).join('\n');
  }

  const api = { SLOTS, FIRST_HALF, SHIFTS, PIECE, PIECES, GEAR, CHARM, clock, slotName, shift, flexWord, spans, gearOf, gearByPercent, charmsFit, pieceByName, power, powerFrom, plain, likeness, splitName, troopText, insights, lowest, history, stateRows, rosterRows, paste };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Core = api;
}(typeof self === 'undefined' ? this : self));
