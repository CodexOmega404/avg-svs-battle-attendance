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
  /* "12:00-13:30, 15:00-17:00", or in the words that say(from, to) gives */
  function spans(slots, say = (a, b) => `${clock(a)}-${clock(b)}`) {
    const out = [];
    SLOTS.forEach(i => {
      if (slots[i] !== '1') return;
      if (i && slots[i - 1] === '1') out[out.length - 1][1] = i + 1; else out.push([i, i + 1]);
    });
    return out.map(([a, b]) => say(a, b)).join(', ');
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
  /* As the game shows it: a level without stars has no more than its name */
  const stars = n => (n ? `, ${'★'.repeat(n)}` : '');
  const GEAR = LADDER.flatMap(([q, t, ...list]) => list.map((pct, star) => ({ id: `${q}-${t}-${star}`, q, t, star, pct, label: `${upper(q)}${t ? ` T${t}` : ''}${stars(star)}` })));
  const gearOf = id => GEAR.find(g => g.id === id) || null;
  /* The level behind a percentage, which has to fit the quality's name when that is known. Steps between two stars count as the star already reached. */
  function gearByPercent(pct, quality) {
    let hit = null;
    GEAR.forEach(g => { if (g.pct <= pct + 0.004) hit = g; });
    return hit && (!quality || hit.q === quality) && pct <= 255.004 ? hit.id : null;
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

  /* ---- Rally leads and joiners ----
     The game's own note (seen 27 December 2026): attackers fight with the bonuses of the chief who calls the rally; defenders with those of the chief
     with the highest total of Battle Tech, Hero, Hero Gear, Chief Gear, Chief Charm and Pet Power. Joiners add their troops, and player guides
     (wosunraveled.com, wosformations.com) say also the first skill of their first hero, of which the four with the highest level count. */
  const HEROES = { norah: 'Norah', jessie: 'Jessie', seoyoon: 'Seo-yoon', mia: 'Mia', renee: 'Renee', hendrik: 'Hendrik', patrick: 'Patrick', reina: 'Reina', edith: 'Edith', sonya: 'Sonya', gordon: 'Gordon', gatot: 'Gatot', bradley: 'Bradley', jeronimo: 'Jeronimo', jasser: 'Jasser', hervor: 'Hervor', blanchette: 'Blanchette' };
  const JOINER_HEROES = ['norah', 'jessie', 'seoyoon', 'mia', 'renee', 'hendrik', 'patrick', 'reina', 'jeronimo', 'jasser', 'bradley', 'hervor', 'blanchette'];
  const LEAD_HEROES = ['edith', 'mia', 'hendrik', 'sonya', 'gordon', 'gatot', 'bradley', 'norah', 'jeronimo', 'renee', 'hervor', 'blanchette'];
  const MAX_JOINERS = 14; // 15 chiefs with the lead, when the alliance has all Rally Expansion research (wosunraveled.com)
  const STATS = ['Atk', 'Def', 'Let', 'Hea'];
  const TYPES = ['inf', 'lan', 'mrk'];
  /* Average attack side (Attack and Lethality) and defense side (Defense and Health) over the three troop types. Null when a value is missing. */
  function sides(values, withAll) {
    const v = values || {};
    const get = (t, s) => (withAll ? (v[`all${s}`] === undefined || v[t + s] === undefined ? undefined : v[`all${s}`] + v[t + s]) : v[t + s]);
    const side = keys => { const list = TYPES.flatMap(t => keys.map(s => get(t, s))); return list.some(n => n === undefined || n === null) ? null : mean(list); };
    const attack = side(['Atk', 'Let']);
    const defense = side(['Def', 'Hea']);
    return attack === null || defense === null ? null : { attack, defense };
  }
  /* A battle report shows the final bonuses, so it counts before the Bonus Overview. The two are on different scales and never compared with each other. */
  function lead(m) {
    const r = m.rally || {};
    const report = sides(r.report, false);
    const overview = sides(r.stats, true);
    const p = r.powers || {};
    const all = ['hero', 'gear', 'pet', 'tech'].map(k => p[k]);
    const t = m.troops || {};
    return { m, source: report ? 'report' : overview ? 'overview' : 'none', ...(report || overview || { attack: null, defense: null }), garrison: all.some(n => n === undefined || n === null) ? null : sum(all), best: TYPES.every(k => t[k] && t[k].fc === 10 && t[k].t >= 11), offers: r.wants === 'lead' };
  }
  function leads(list, sort) {
    const order = ['report', 'overview', 'none'];
    return list.map(lead).sort((a, b) => (sort === 'garrison' ? 0 : order.indexOf(a.source) - order.indexOf(b.source)) || (b[sort] || 0) - (a[sort] || 0) || byPower(a.m, b.m));
  }
  /* What Chief Gear (Attack and Defense) and charms (Lethality and Health) give, as an average of the three troop types */
  function kit(m) {
    const { gear = {}, charms = {} } = m.chief || {};
    const have = PIECES.map(p => gearOf(gear[p])).filter(Boolean);
    const levels = PIECES.flatMap(p => charms[p] || []).filter(n => n !== null && n !== undefined);
    return { pieces: have.length, levels: levels.length, gear: sum(have.map(g => g.pct)) / 3, charms: sum(levels.map(n => CHARM[n])) / 3 };
  }
  const troopsKnown = m => TYPES.every(k => m.troops && m.troops[k]);
  /* Everybody, with a rank only where all that the order needs is known. The others follow, by city power. */
  function candidates(list, by) {
    const all = list.map(m => {
      const k = kit(m);
      const known = { kit: k.pieces === 6 && k.levels === 18, troops: troopsKnown(m), power: !!(m.chief && m.chief.power) }[by];
      return { m, kit: k, known, best: TYPES.every(t => m.troops && m.troops[t] && m.troops[t].fc === 10 && m.troops[t].t >= 11), score: { kit: k.gear + k.charms, troops: troopScore(m), power: (m.chief && m.chief.power) || 0 }[by] };
    }).sort((a, b) => b.known - a.known || (a.known ? b.score - a.score : 0) || byPower(a.m, b.m));
    return all.map((x, i) => ({ ...x, rank: x.known ? all.findIndex(o => o.score === x.score) + 1 : 0 }));
  }
  const finds = (m, text) => { const word = text.trim().toLowerCase(); return !word || m.name.toLowerCase().includes(word) || (plain(word) && plain(m.name).includes(plain(word))) || m.id.includes(word) || m.tag.toLowerCase() === word; };
  /* Joiners fight at their own troop tier and Fire Crystal level. The tier counts first. */
  function troopScore(m) { const t = m.troops || {}; return sum(TYPES.map(k => (t[k] ? t[k].t * 11 + t[k].fc : 0))); }
  const comes = (m, i) => !!(m && m.a && m.a.answer === 'yes' && m.a.slots[i] === '1');
  /* What a group looks like in each half hour, and what a person should look at again */
  function checkGroup(g, groups, byId, say = (a, b) => `${clock(a)}-${clock(b)}`) {
    const has = id => byId.get(id);
    const name = id => (has(id) ? has(id).name : 'A removed player');
    const slots = SLOTS.map(i => ({ i, leads: g.leads.filter(l => l.from <= i && i < l.to), joiners: g.joiners.filter(j => comes(has(j.id), i)).length }));
    const asSlots = test => SLOTS.map(i => (test(i) ? '1' : '0')).join('');
    const warn = [];
    const gap = asSlots(i => !slots[i].leads.length);
    if (g.leads.length && gap.includes('1')) warn.push(`No lead at ${spans(gap, say)}.`);
    const twice = asSlots(i => slots[i].leads.length > 1);
    if (twice.includes('1')) warn.push(`More than one lead at ${spans(twice, say)}.`);
    g.leads.forEach(l => { const off = asSlots(i => l.from <= i && i < l.to && !comes(has(l.id), i)); if (off.includes('1')) warn.push(`${name(l.id)} leads at ${spans(off, say)} but did not choose that time.`); });
    if (g.joiners.length) {
      const over = asSlots(i => slots[i].joiners > MAX_JOINERS);
      if (over.includes('1')) warn.push(`More than ${MAX_JOINERS} joiners at ${spans(over, say)}. A rally holds 15 chiefs at most.`);
      const heroes = g.joiners.filter(j => j.hero);
      if (heroes.length < 4) warn.push(`${heroes.length} of 4 priority joiners have a hero.`);
      g.joiners.filter(j => has(j.id) && !SLOTS.some(i => comes(has(j.id), i))).forEach(j => warn.push(`${name(j.id)} has no battle time.`));
    }
    [...new Set([...g.leads, ...g.joiners].map(x => x.id))].forEach(id => {
      const other = groups.filter(o => o !== g && o.joiners.some(j => j.id === id));
      if (other.length && g.joiners.some(j => j.id === id)) warn.push(`${name(id)} is also a joiner in ${other.map(o => o.name).join(' and ')}.`);
      if (g.leads.some(l => l.id === id) && g.joiners.some(j => j.id === id)) warn.push(`${name(id)} is lead and joiner in this group.`);
    });
    groups.filter(o => o !== g).forEach(o => g.leads.forEach(l => o.leads.filter(k => k.id === l.id && k.from < l.to && l.from < k.to).forEach(k => warn.push(`${name(l.id)} also leads ${o.name} at ${say(Math.max(k.from, l.from), Math.min(k.to, l.to))}.`))));
    /* Only when everybody's powers are known can the garrison's bonus source be foreseen */
    const team = [...new Set([...g.leads, ...g.joiners].map(x => x.id))].map(has).filter(Boolean).map(lead);
    const known = team.filter(x => x.garrison !== null);
    const first = known.slice().sort((a, b) => b.garrison - a.garrison)[0];
    const garrison = first ? { m: first.m, known: known.length, of: team.length, isLead: g.leads.some(l => l.id === first.m.id) } : null;
    return { slots, warn, garrison };
  }
  /* The strongest free joiners by troops, until every half hour has 14 or nobody is left. A suggestion, for a person to change. */
  function suggestJoiners(g, groups, list) {
    const taken = new Set(groups.flatMap(o => [...o.leads, ...o.joiners].map(x => x.id)));
    const count = checkGroup(g, groups, new Map(list.map(m => [m.id, m]))).slots.map(s => s.joiners);
    const out = [];
    list.filter(m => !taken.has(m.id) && troopScore(m)).sort((a, b) => troopScore(b) - troopScore(a) || byPower(a, b)).forEach(m => {
      const mine = SLOTS.filter(i => comes(m, i));
      if (!mine.length || mine.some(i => count[i] >= MAX_JOINERS)) return;
      mine.forEach(i => { count[i] += 1; });
      out.push(m.id);
    });
    return out;
  }
  function assignment(groups, id) {
    if ((groups || []).some(g => g.leads.some(l => l.id === id))) return 'RALLY LEAD';
    return (groups || []).filter(g => g.joiners.some(j => j.id === id)).map(g => g.name).join(', ');
  }
  function planText(groups, byId, date) {
    const name = id => (byId.get(id) ? byId.get(id).name : '?');
    return [`SvS rally plan, ${date} (UTC)`, ...groups.filter(g => g.leads.length || g.joiners.length).map(g => [
      '', `${g.name}${g.ratio ? ` [${g.ratio}]` : ''}`,
      g.leads.length ? `- Leads: ${g.leads.slice().sort((a, b) => a.from - b.from).map(l => `${name(l.id)} UTC ${clock(l.from)}-${clock(l.to)}`).join(' > ')}` : '',
      g.joiners.some(j => j.hero) ? `- Priority joiners: ${g.joiners.filter(j => j.hero).map(j => `${HEROES[j.hero] || j.hero} [${name(j.id)}]`).join(', ')}` : '',
      g.joiners.length ? `- Joiners: ${g.joiners.map(j => { const s = shift(byId.get(j.id) && byId.get(j.id).a); return `${name(j.id)}${s === 'full' || s === 'none' ? '' : ` (${s === 'flex' ? `UTC ${spans(byId.get(j.id).a.slots)}` : SHIFTS[s]})`}`; }).join(', ')}` : '',
      g.inspector ? `- Inspector: ${name(g.inspector)}` : '', g.note ? `- ${g.note}` : ''
    ].filter((l, i) => !i || l).join('\n'))].join('\n');
  }
  const GROUPS = ['DAZ primary', 'DAZ secondary', 'ASH GROUP 1', 'ASH GROUP 2', 'ASH GROUP 3', 'ASH GROUP 4'].map(name => ({ name, ratio: '', inspector: '', note: '', leads: [], joiners: [] }));

  /* ---- The state sheet: one row per player, by alliance ---- */
  function stateRows(list, words, groups) {
    const order = ['full', 'first', 'flex', 'second', 'unsure'];
    const out = {};
    list.filter(m => order.includes(m.shift)).forEach(m => {
      const word = m.shift === 'full' ? words.full : m.shift === 'flex' ? (words[m.id] || '') : SHIFTS[m.shift];
      const t = m.troops || {};
      (out[tagOf(m)] = out[tagOf(m)] || []).push({ m, cells: [m.name, word, troopText(t.inf), troopText(t.lan), troopText(t.mrk), ...(groups ? [assignment(groups, m.id)] : [])] });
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

  const api = { stars, SLOTS, FIRST_HALF, SHIFTS, PIECE, PIECES, GEAR, CHARM, clock, slotName, shift, flexWord, spans, gearOf, gearByPercent, charmsFit, pieceByName, power, powerFrom, plain, likeness, splitName, troopText, insights, lowest, history, HEROES, JOINER_HEROES, LEAD_HEROES, STATS, GROUPS, lead, leads, kit, troopsKnown, candidates, finds, troopScore, checkGroup, suggestJoiners, assignment, planText, stateRows, rosterRows, paste };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Core = api;
}(typeof self === 'undefined' ? this : self));
