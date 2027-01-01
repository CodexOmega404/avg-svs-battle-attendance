/* The rules behind the tracker: time slots, halves, gear and charm levels, insights and the state sheet's rows.
   No page and no network in here, so tools/check_core.js can test it. */
(function (root) {
  'use strict';
  const two = n => String(n).padStart(2, '0');
  /* What checkGroup says to a person comes in the page's language (i18n.js), and in English where there is no page. Everything else in here is English:
     the words of the state's sheet, and what is saved, compared or copied. */
  const T = (strings, ...parts) => (root && root.I18N ? root.I18N.T(strings, ...parts) : String.raw({ raw: strings }, ...parts));
  const SLOTS = Array.from({ length: 10 }, (_, i) => i); // half hours, 12:00 to 17:00 UTC
  const START = 12;
  const clock = i => `${two(START + Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`;
  const slotName = i => `${clock(i)}-${clock(i + 1)}`;

  /* The battle's two halves are 2.5 hours each (decided 27 December 2026). First half: before 14:30 UTC, the first five slots.
     Second half: from 14:30. Players save half hours, not halves, so a change of this one number leaves every saved answer as it is. */
  const FIRST_HALF = 5;
  const HALVES = { first: SLOTS.map(i => (i < FIRST_HALF ? 1 : 0)).join(''), second: SLOTS.map(i => (i < FIRST_HALF ? 0 : 1)).join('') };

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
  /* Availability in the words of the state sheet's own list, from the half hours alone. The state has not confirmed what its words mean.
       all ten                            Full Battle (or Full time)
       only before 14:30                  First Half
       only from 14:30                    Second Half
       both, with a gap                   On and off
       both, without one                  Middle/Second Half when more is missing at the start than at the end, else First Half/Middle */
  const WORDS = ['Full Battle', 'Full time', 'First Half', 'First Half/Middle', 'Middle/Second Half', 'Second Half', 'Last Half', 'On and off', 'Unsure'];
  function word(a, full) {
    const s = shift(a);
    if (s === 'full') return full || WORDS[0];
    if (s !== 'flex') return s === 'none' ? '' : SHIFTS[s];
    const from = a.slots.indexOf('1');
    const to = a.slots.lastIndexOf('1');
    if (a.slots.slice(from, to).includes('0')) return 'On and off';
    return from > SLOTS.length - 1 - to ? 'Middle/Second Half' : 'First Half/Middle';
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
  const TROOP_TYPES = ['inf', 'lan', 'mrk'];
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

  /* A city power that deserves a second look: far from the one saved before, or higher than any we expect. Saved ones that were wrong themselves don't count. */
  function powerOdd(now, saved) {
    if (!now) return false;
    return now >= 3000 || (saved > 0 && saved < 3000 && (now > 1.5 * saved || now < saved / 1.5));
  }

  /* How many troops: "1,200,000", "1.200.000", "1 200 000", "1200000", "1.2M" or "850K" */
  function countFrom(text) {
    const t = String(text === undefined || text === null ? '' : text).trim();
    const short = t.match(/^(\d{1,4}(?:[.,]\d{1,3})?)\s*([km])$/i);
    const n = short ? Math.round(+short[1].replace(',', '.') * (/k/i.test(short[2]) ? 1e3 : 1e6)) : /^(\d+|\d{1,3}([.,\s])\d{3}(\2\d{3})*)$/.test(t) ? +t.replace(/\D/g, '') : NaN;
    return n >= 0 && n <= 99999999 ? n : null;
  }
  const countText = n => (n === undefined || n === null ? '' : n.toLocaleString('en-US'));
  /* "1.2M", "850K", for tables */
  const countShort = n => (n >= 1e6 ? `${(Math.floor(n / 1e4) / 100).toFixed(2)}M` : n >= 1e3 ? `${Math.floor(n / 1e3)}K` : String(n));

  /* ---- Names ---- */
  /* A chief's name has two sides. `name` is what the player registered, and only they change it. An admin can correct it for the Roster: the Sheet keeps that
     beside it, in `fixed` = { name, of, by, at }, where `of` is the registered name it was made for. So when the player saves another name themselves, that one
     counts again. `named` gives a player the corrected name as `name`, for every page and every copy, and keeps the registered one in `own`. */
  const named = m => (m.fixed && m.fixed.of === m.name ? { ...m, own: m.name, name: m.fixed.name } : m);
  const ownName = m => (m.own === undefined ? m.name : m.own);
  /* Never half of a character that takes two places, such as an emoji */
  const short = (text, n) => String(text).slice(0, n).replace(/[\uD800-\uDBFF]$/, '');
  /* A name inside a sentence of plain text, kept apart from the words around it: ༺ and ༻ would change places in Arabic, and so would the words after an Arabic name.
     Where there is HTML, <bdi> does the same. Never in what is copied or saved. */
  const apart = name => `\u2068${name}\u2069`;
  /* For finding and sorting: 『ᴅꫀꫀʀ』 becomes "deer". Letters that only look like Latin ones, as the makers of fancy names use them. Styles such as 𝓣 or Ⓣ are taken
     apart by NFKD in `plain`. Cyrillic and Greek letters are left alone, because there are real names in them. */
  const LOOKS = {};
  [['abcdefghijklmnoprstuvwyz', 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ'], ['abcdefghklmnoqrstuvy', 'ꪖ᥇ᥴᦔꫀᠻᧁꫝᛕꪶꪑꪀꪮꪇ᥅ᦓꪻꪊꪜꪗ'], ['abcdefghjlmnpqrsuvwx', 'ᗩᗷᑕᗪᗴᖴᘜᕼᒍᒪᗰᑎᑭᑫᖇᔕᑌᐯᗯ᙭'], ['abcdeghijklmprstvwyz', 'ᎪᏴᏟᎠᎬᏀᎻᎥᎫᏦᏞᎷᏢᏒᏚᎢᏙᎳᎩᏃ'], ['oldiq', 'øłđıǫ']]
    .forEach(([to, from]) => [...from].forEach((c, i) => { LOOKS[c] = to[i]; }));
  for (let i = 0; i < 26; i += 1) [0x1F150, 0x1F170, 0x1F1E6].forEach(at => { LOOKS[String.fromCodePoint(at + i)] = String.fromCharCode(97 + i); }); // 🅣, 🆃 and the letters of flags
  const simple = name => plain(Array.from(String(name || ''), c => LOOKS[c] || LOOKS[c.toLowerCase()] || c).join(''));
  const byName = (a, b) => (simple(a.name) || a.name).localeCompare(simple(b.name) || b.name) || a.name.localeCompare(b.name);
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

  /* ---- All troops of a player ----
     A record keeps one troop of each type in troops.inf, lan and mrk, and those of other tiers in troops.more. Which of them stands where says nothing:
     records from before 27 December 2026 have the highest tier in front, newer ones the tier that counts. */
  /* Every troop of one type, the highest tier first */
  function troopsOf(m, k) {
    const t = m.troops || {};
    return [t[k], ...(t.more || []).filter(v => v.k === k)].filter(Boolean).map(v => ({ fc: v.fc, t: v.t, ...(v.n === undefined || v.n === null ? {} : { n: v.n }) })).sort((a, b) => b.t - a.t || b.fc - a.fc);
  }
  /* The one that counts, for every page: the highest tier with at least 100,000 troops (JP, 27 December 2026: a joiner sends 140,000 to 200,000 into a rally,
     and that group carries most of it). So 5,000 Helios beside a million T10 make a T10 player, and 100,000 Helios a Helios player.
     Where no tier has that many, the largest group counts, and the higher one of two equal ones. T1 to T6 never count beside T7 or higher.
     The number 100,000 also stands in the texts of app.js. */
  const ENOUGH = 100000;
  const LOW = 6;
  const counted = list => list.length < 2 || list.every(v => v.n !== undefined);
  /* From a list as troopsOf gives it. Null where a missing number leaves it open. */
  function deciding(list) {
    const able = list.some(v => v.t > LOW) ? list.filter(v => v.t > LOW) : list;
    if (able.length === 1) return able[0];
    const first = able.find(v => v.n === undefined || v.n >= ENOUGH);
    if (first) return first.n === undefined ? null : first;
    return able.length ? able.reduce((a, b) => (b.n > a.n ? b : a)) : null;
  }
  function mainTroop(m, k) {
    const list = troopsOf(m, k);
    if (!list.length) return null;
    const hit = deciding(list);
    if (hit) return hit;
    const first = m.troops[k]; // entered as the main one, before there were numbers
    return first ? list.find(v => v.t === first.t && v.fc === first.fc) : list[0];
  }
  /* Troops above the tier that counts: somebody who is still promoting */
  function higherTroops(m, k) {
    const main = mainTroop(m, k);
    return main ? troopsOf(m, k).filter(v => v.t > main.t && v.n) : [];
  }
  /* A player's troops as they are saved, from { inf: [{ fc, t, n }], lan, mrk }. The tier that counts stands in front, so it is also what somebody sees who may
     not see the numbers. Troops that are the same as in one of `before` keep their places from there: otherwise a check would be lost without any change. */
  function packTroops(all, before) {
    const out = {};
    const more = [];
    const key = list => JSON.stringify(list.map(v => [v.t, v.fc, v.n]));
    TROOP_TYPES.forEach(k => {
      const list = troopsOf({ troops: { more: (all[k] || []).map(v => ({ ...v, k })) } }, k);
      const old = before.find(t => t && t[k] && key(troopsOf({ troops: t }, k)) === key(list));
      const first = !list.length ? null : old ? list.find(v => v.t === old[k].t && v.fc === old[k].fc) : deciding(list) || list[0];
      out[k] = first;
      more.push(...list.filter(v => v !== first).map(v => ({ k, ...v })));
    });
    return more.length ? { ...out, more } : out;
  }
  /* What several screenshots of one long list show together. `seen` is what the earlier ones gave, `list` comes from the new one: a troop that is in both
     counts once, with the newer number. Two rows of the same screenshot are always two troops. */
  function addSeen(seen, list) {
    const like = (a, b) => a === b || a === null || b === null;
    const out = seen.map(v => ({ ...v }));
    const free = new Set(out);
    const twin = [
      (a, b) => a.t !== null && a.t === b.t && a.fc === b.fc,
      (a, b) => a.t !== null && a.t === b.t && like(a.fc, b.fc),
      (a, b) => (a.t === null || b.t === null) && a.n !== null && a.n === b.n && like(a.fc, b.fc) // the tier wasn't read in one of them
    ];
    const rest = twin.reduce((left, same) => left.filter(v => {
      const old = [...free].find(o => o.k === v.k && same(o, v));
      if (!old) return true;
      free.delete(old);
      Object.assign(old, { fc: v.fc ?? old.fc, t: v.t ?? old.t, n: v.n ?? old.n });
      return false;
    }), list);
    return out.concat(rest.map(v => ({ ...v })));
  }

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
      const helpers = who.filter(m => m.a && m.a.autoHelp === 'yes');
      return {
        i, who, n: who.length, power: sum(powers), noPower: who.length - powers.length,
        tags: tags.map(t => who.filter(m => tagOf(m) === t).length),
        autoHelp: helpers.length,
        autoHelpTags: tags.map(t => helpers.filter(m => tagOf(m) === t).length),
        missing: list.filter(m => !there(i)(m) && m.chief && m.chief.power).slice(0, 5)
      };
    });
    const troops = TROOP_TYPES.map(k => {
      const known = list.map(m => mainTroop(m, k)).filter(Boolean);
      const helios = known.filter(v => v.t >= 11);
      return {
        k, known: known.length, t11: helios.length,
        h10: helios.filter(v => v.fc >= 10).length,
        h9: helios.filter(v => v.fc === 9).length,
        h8: helios.filter(v => v.fc === 8).length,
        fc10: known.filter(v => v.fc === 10).length, fc9: known.filter(v => v.fc === 9).length
      };
    });
    const furnaces = m => m.chief && m.chief.fc;
    const alliances = tags.map((t, k) => {
      const mine = list.filter(m => tagOf(m) === t);
      const shifts = {};
      Object.keys(SHIFTS).forEach(s => { shifts[s] = mine.filter(m => m.shift === s).length; });
      return {
        tag: t, n: mine.length, answered: mine.length - shifts.none,
        power: mean(mine.map(m => m.chief && m.chief.power).filter(Boolean)),
        fc: mean(mine.map(furnaces).filter(Boolean)),
        peak: Math.max(0, ...slots.map(s => s.tags[k])),
        autoHelp: mine.filter(m => m.a && m.a.answer !== 'no' && m.a.autoHelp === 'yes').length,
        autoHelpPeak: Math.max(0, ...slots.map(s => s.autoHelpTags[k])),
        shifts
      };
    });
    const known = sum(troops.map(t => t.known));
    return {
      list, tags, slots, troops, alliances, total: list.length, answered: list.filter(m => m.shift !== 'none').length,
      peak: Math.max(0, ...slots.map(s => s.n)), t11: known ? sum(troops.map(t => t.t11)) / known : null, troopsKnown: known,
      autoHelp: list.filter(m => m.a && m.a.answer !== 'no' && m.a.autoHelp === 'yes').length,
      autoHelpNo: list.filter(m => m.a && m.a.answer !== 'no' && m.a.autoHelp === 'no').length,
      autoHelpBlank: list.filter(m => helpOf(m) === '').length,
      autoHelpPeak: Math.max(0, ...slots.map(s => s.autoHelp)),
      power: mean(list.map(m => m.chief && m.chief.power).filter(Boolean)), fc: mean(list.map(furnaces).filter(Boolean)),
      full: list.filter(m => m.shift === 'full')
    };
  }
  /* The Auto-Help card as a player answered it: 'yes', 'no', 'away' for somebody who can't join, and '' without an answer.
     An empty answer is never a No: some answers were lost before they reached us. */
  const helpOf = m => (!m.a ? '' : m.a.answer === 'no' ? 'away' : m.a.autoHelp === 'yes' || m.a.autoHelp === 'no' ? m.a.autoHelp : '');
  /* The alliance that a group plays under in SvS. Players move there for the battle and go back afterwards, so it has nothing to do with their own tag.
     DAZ and ASH are the usual ones. Another group belongs to the alliance whose tag its name starts with, and to none ('') when it starts with no known tag. */
  function allianceOfGroup(name, tags) {
    const first = String(name || '').trim().split(/[\s\-_:/]+/)[0].toUpperCase();
    const usual = first.match(/^(DAZ|ASH)/);
    return usual ? usual[1] : (tags || []).includes(first) ? first : '';
  }
  /* Who has Auto-Help in each group of the plan, and in each SvS alliance. A player in two groups of one alliance counts once for that alliance.
     `slots`: how many with Auto-Help can come in each half hour. `outside`: assigned, but not in `list`, such as another alliance's players. */
  function helpByGroup(list, plan, tags) {
    const count = who => ({
      n: who.length, ...Object.fromEntries([['yes', 'yes'], ['no', 'no'], ['away', 'away'], ['blank', '']].map(([k, v]) => [k, who.filter(m => helpOf(m) === v).length])),
      slots: SLOTS.map(i => who.filter(m => helpOf(m) === 'yes' && comes(m, i)).length)
    });
    const texts = plan.texts || {};
    const inGroup = g => { const ids = new Set([...g.leads, ...g.joiners].map(y => y.id)); return list.filter(m => ids.has(m.id)); };
    const groups = plan.groups.map(g => ({ name: g.name, alliance: allianceOfGroup(g.name, tags), who: inGroup(g) }));
    const written = list.filter(m => texts[m.id]);
    [...new Set(written.map(m => allianceOfGroup(texts[m.id], tags)))].forEach(a => groups.push({ name: '', alliance: a, who: written.filter(m => allianceOfGroup(texts[m.id], tags) === a) }));
    const names = [...new Set(groups.map(g => g.alliance))].sort((a, b) => !a - !b);
    const alliances = names.map(a => {
      const mine = groups.filter(g => g.alliance === a);
      const ids = new Set(mine.flatMap(g => g.who.map(m => m.id)));
      return { name: a, ids, ...count(list.filter(m => ids.has(m.id))), groups: mine.map(g => ({ name: g.name, ...count(g.who) })) };
    });
    const known = new Set(list.map(m => m.id));
    const assigned = new Set([...plan.groups.flatMap(g => [...g.leads, ...g.joiners].map(y => y.id)), ...Object.keys(texts).filter(id => texts[id])]);
    return {
      alliances, none: count(list.filter(m => !assigned.has(m.id))), outside: [...assigned].filter(id => !known.has(id)).length,
      twice: list.filter(m => alliances.filter(a => a.name && a.ids.has(m.id)).length > 1).length
    };
  }
  /* Slots tied for the lowest value. Empty when all are the same. */
  function lowest(slots, field) {
    const min = Math.min(...slots.map(x => x[field]));
    const list = slots.filter(x => x[field] === min);
    return list.length === slots.length ? [] : list;
  }
  /* Over all battles so far. What players said and what admins saw stay two things: `attendance` are the answers, `seen` the marks "yes" or "no" that
     an admin gave by hand. Without a mark nobody looked, so it counts neither as there nor as away.
       kept    said they'd come, and seen          gone    said they'd come, but not seen
       extra   seen without having said so         open    said they'd come, and not marked */
  function history(members, attendance, seen = []) {
    const dates = [...new Set([...attendance, ...seen].map(a => a.date))].sort();
    const known = new Map(members.map(m => [m.id, m]));
    const rows = attendance.filter(a => known.has(a.id));
    const marks = seen.filter(s => known.has(s.id));
    const battles = dates.map(date => {
      const day = rows.filter(a => a.date === date);
      const yes = day.filter(a => a.answer === 'yes');
      const came = new Map(marks.filter(s => s.date === date).map(s => [s.id, s.seen]));
      const said = new Set(yes.map(a => a.id));
      const who = test => members.filter(m => test(said.has(m.id), came.get(m.id))).sort(byPower);
      return {
        date, answered: day.length, coming: yes.length, n: SLOTS.map(i => yes.filter(a => a.slots[i] === '1').length), marked: came.size,
        kept: who((y, s) => y && s === 'yes'), gone: who((y, s) => y && s === 'no'), extra: who((y, s) => !y && s === 'yes'), open: who((y, s) => y && !s)
      };
    });
    const people = members.map(m => {
      const mine = rows.filter(a => a.id === m.id);
      const yes = mine.filter(a => a.answer === 'yes');
      const own = marks.filter(s => s.id === m.id);
      return {
        m, answered: mine.length, coming: yes.length, full: yes.filter(a => shift(a) === 'full').length, n: SLOTS.map(i => yes.filter(a => a.slots[i] === '1').length),
        marked: own.length, seen: own.filter(s => s.seen === 'yes').length, gone: own.filter(s => s.seen === 'no' && yes.some(a => a.date === s.date)).length
      };
    }).filter(p => p.answered || p.marked);
    people.sort((a, b) => b.seen - a.seen || sum(b.n) - sum(a.n) || byPower(a.m, b.m));
    /* Always there: seen in every battle that has marks. That says something only from the second one on. */
    const counted = battles.filter(b => b.marked).length;
    return { battles, people, counted, always: counted > 1 ? people.filter(p => p.seen === counted) : [] };
  }

  /* ---- Rally leads and joiners ----
     The game's own note (seen 27 December 2026): attackers fight with the bonuses of the chief who calls the rally; defenders with those of the chief
     with the highest total of Battle Tech, Hero, Hero Gear, Chief Gear, Chief Charm and Pet Power. Joiners add their troops, and player guides
     (wosunraveled.com, wosformations.com) say also the first skill of their first hero, of which the four with the highest level count. */
  const HEROES = { norah: 'Norah', jessie: 'Jessie', seoyoon: 'Seo-yoon', mia: 'Mia', renee: 'Renee', hendrik: 'Hendrik', patrick: 'Patrick', reina: 'Reina', edith: 'Edith', sonya: 'Sonya', gordon: 'Gordon', gatot: 'Gatot', bradley: 'Bradley', jeronimo: 'Jeronimo', jasser: 'Jasser', hervor: 'Hervor', blanchette: 'Blanchette' };
  const JOINER_HEROES = ['norah', 'jessie', 'seoyoon', 'mia', 'renee', 'hendrik', 'patrick', 'reina', 'jeronimo', 'jasser', 'bradley', 'hervor', 'blanchette'];
  const LEAD_HEROES = ['edith', 'mia', 'hendrik', 'sonya', 'gordon', 'gatot', 'bradley', 'norah', 'jeronimo', 'renee', 'hervor', 'blanchette'];
  const MAX_JOINERS = 14; // "the leader and 14 joiners", when the alliance has all Rally Expansion research (wosunraveled.com, whose author looked it up in the game)
  const STATS = ['Atk', 'Def', 'Let', 'Hea'];
  const TYPES = TROOP_TYPES;
  /* Average attack side (Attack and Lethality) and defense side (Defense and Health) over the three troop types. Null when a value is missing. */
  function sides(values, withAll) {
    const v = values || {};
    const get = (t, s) => (withAll ? (v[`all${s}`] === undefined || v[t + s] === undefined ? undefined : v[`all${s}`] + v[t + s]) : v[t + s]);
    const side = keys => { const list = TYPES.flatMap(t => keys.map(s => get(t, s))); return list.some(n => n === undefined || n === null) ? null : mean(list); };
    const attack = side(['Atk', 'Let']);
    const defense = side(['Def', 'Hea']);
    return attack === null || defense === null ? null : { attack, defense };
  }
  const topTroops = m => TYPES.every(k => { const v = mainTroop(m, k); return !!v && v.fc === 10 && v.t >= 11; });
  /* A battle report shows the final bonuses, so it counts before the Bonus Overview. The two are on different scales and never compared with each other. */
  function lead(m) {
    const r = m.rally || {};
    const report = sides(r.report, false);
    const overview = sides(r.stats, true);
    const p = r.powers || {};
    const all = ['hero', 'gear', 'pet', 'tech'].map(k => p[k]);
    return { m, source: report ? 'report' : overview ? 'overview' : 'none', ...(report || overview || { attack: null, defense: null }), garrison: all.some(n => n === undefined || n === null) ? null : sum(all), best: topTroops(m), offers: r.wants === 'lead' };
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
  const troopsKnown = m => TYPES.every(k => mainTroop(m, k));
  /* Everybody, with a rank only where all that the order needs is known. The others follow, by city power. */
  function candidates(list, by) {
    const all = list.map(m => {
      const k = kit(m);
      const known = { kit: k.pieces === 6 && k.levels === 18, troops: troopsKnown(m), power: !!(m.chief && m.chief.power) }[by];
      return { m, kit: k, known, best: topTroops(m), score: { kit: k.gear + k.charms, troops: troopScore(m), power: (m.chief && m.chief.power) || 0 }[by] };
    }).sort((a, b) => b.known - a.known || (a.known ? b.score - a.score : 0) || byPower(a.m, b.m));
    return all.map((x, i) => ({ ...x, rank: x.known ? all.findIndex(o => o.score === x.score) + 1 : 0 }));
  }
  const finds = (m, text) => { const word = text.trim().toLowerCase(); const fits = n => n.toLowerCase().includes(word) || (!!simple(word) && simple(n).includes(simple(word))); return !word || fits(m.name) || fits(ownName(m)) || m.id.includes(word) || m.tag.toLowerCase() === word; };
  /* Joiners fight at their own troop tier and Fire Crystal level. The tier counts first. */
  function troopScore(m) { return sum(TYPES.map(k => { const v = mainTroop(m, k); return v ? v.t * 11 + v.fc : 0; })); }
  const comes = (m, i) => !!(m && m.a && m.a.answer === 'yes' && m.a.slots[i] === '1');
  /* What a group looks like in each half hour, and what a person should look at again */
  function checkGroup(g, groups, byId, say = (a, b) => `${clock(a)}-${clock(b)}`) {
    const has = id => byId.get(id);
    const name = id => (has(id) ? has(id).name : T`A removed player`);
    const slots = SLOTS.map(i => ({ i, leads: g.leads.filter(l => l.from <= i && i < l.to), joiners: g.joiners.filter(j => comes(has(j.id), i)).length }));
    const asSlots = test => SLOTS.map(i => (test(i) ? '1' : '0')).join('');
    const warn = [];
    const gap = asSlots(i => !slots[i].leads.length);
    if (g.leads.length && gap.includes('1')) warn.push(T`No lead at ${spans(gap, say)}.`);
    const twice = asSlots(i => slots[i].leads.length > 1);
    if (twice.includes('1')) warn.push(T`More than one lead at ${spans(twice, say)}.`);
    g.leads.forEach(l => { const off = asSlots(i => l.from <= i && i < l.to && !comes(has(l.id), i)); if (off.includes('1')) warn.push(T`${name(l.id)} leads at ${spans(off, say)} but did not choose that time.`); });
    if (g.joiners.length) {
      const over = asSlots(i => slots[i].joiners > MAX_JOINERS);
      if (over.includes('1')) warn.push(T`More than ${MAX_JOINERS} joiners at ${spans(over, say)}. A full rally is 15 players, the lead included.`);
      const heroes = g.joiners.filter(j => j.hero);
      if (heroes.length < 4) warn.push(T`${heroes.length} of 4 priority joiners have a hero.`);
      g.joiners.filter(j => has(j.id) && !SLOTS.some(i => comes(has(j.id), i))).forEach(j => warn.push(T`${name(j.id)} has no battle time.`));
    }
    [...new Set([...g.leads, ...g.joiners].map(x => x.id))].forEach(id => {
      const other = groups.filter(o => o !== g && o.joiners.some(j => j.id === id));
      if (other.length && g.joiners.some(j => j.id === id)) warn.push(T`${name(id)} is also a joiner in ${other.map(o => o.name).join(', ')}.`);
      if (g.leads.some(l => l.id === id) && g.joiners.some(j => j.id === id)) warn.push(T`${name(id)} is lead and joiner in this group.`);
    });
    groups.filter(o => o !== g).forEach(o => g.leads.forEach(l => o.leads.filter(k => k.id === l.id && k.from < l.to && l.from < k.to).forEach(k => warn.push(T`${name(l.id)} also leads ${o.name} at ${say(Math.max(k.from, l.from), Math.min(k.to, l.to))}.`))));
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
  /* ---- What a save would take out of the Rally Plan ----
     `gone`: players who were in a group and would be in none. `emptied`: groups that had something and would have nothing, or not be there. */
  const hasContent = v => (v && typeof v === 'object' ? Object.values(v).some(hasContent) : !!v);
  const inGroups = groups => new Set((groups || []).flatMap(g => [...g.leads, ...g.joiners].map(x => x.id)));
  function planLoss(before, after) {
    const still = inGroups(after);
    const had = before || [];
    const now = (g, i) => after.find(x => x.name === g.name) || (after[i] && !had.some(x => x.name === after[i].name) ? after[i] : null); // renamed
    return {
      gone: [...inGroups(before)].filter(id => !still.has(id)),
      emptied: had.filter((g, i) => hasContent({ ...g, name: '' }) && !hasContent({ ...now(g, i), name: '' })).map(g => g.name)
    };
  }
  /* ---- One player's Assignment, as the Roster shows and changes it ----
     The groups of the plan stay the only place where it is kept, so the Roster and the Rally Plan can't differ. Words that name no group go to plan.texts.
     backend/Code.gs has the same three functions. */
  function cellOf(plan, id) {
    const groups = plan.groups || [];
    return {
      leads: groups.flatMap(g => g.leads.filter(l => l.id === id).map(l => ({ g: g.name, from: l.from, to: l.to }))),
      joins: groups.flatMap(g => g.joiners.filter(j => j.id === id).map(j => ({ g: g.name, hero: j.hero || '' }))),
      text: (plan.texts || {})[id] || ''
    };
  }
  const cellKey = c => JSON.stringify([c.leads.map(l => [l.g, l.from, l.to]), c.joins.map(j => [j.g, j.hero]), c.text]);
  function setCell(plan, id, cell) {
    plan.texts = plan.texts || {};
    plan.groups.forEach(g => {
      const prev = g.leads.find(l => l.id === id);
      const timing = (prev && prev.timing) || '';
      g.leads = g.leads.filter(l => l.id !== id).concat(cell.leads.filter(l => l.g === g.name).map(l => (timing ? { id, from: l.from, to: l.to, timing } : { id, from: l.from, to: l.to })));
      g.joiners = g.joiners.filter(j => j.id !== id).concat(cell.joins.filter(j => j.g === g.name).map(j => ({ id, hero: j.hero })));
      if (g.inspector === id && !g.joiners.some(j => j.id === id)) g.inspector = '';
    });
    if (cell.text) plan.texts[id] = cell.text; else delete plan.texts[id];
  }
  const EMPTY = { leads: [], joins: [], text: '' };
  const isEmpty = c => !c.leads.length && !c.joins.length && !c.text;
  /* A lead starts where the group's leads so far end */
  function leadCell(plan, name) {
    const g = plan.groups.find(x => x.name === name);
    const used = g && g.leads.length ? Math.max(...g.leads.map(l => l.to)) : 0;
    return { ...EMPTY, leads: [{ g: name, from: used < 10 ? used : 0, to: 10 }] };
  }
  const joinCell = name => ({ ...EMPTY, joins: [{ g: name, hero: '' }] });
  /* The words of the state sheet's own list */
  const cellText = c => (c.leads.length ? 'RALLY LEAD' : c.joins.map(j => j.g).join(', ') || c.text);
  /* What a pasted or typed word means: a group, "Lead: group", or free text */
  function cellFrom(plan, text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!t) return EMPTY;
    const find = w => plan.groups.find(g => g.name.toLowerCase() === w.trim().toLowerCase());
    const lead = t.match(/^lead\s*[:·]\s*(.+)$/i);
    if (lead && find(lead[1])) return leadCell(plan, find(lead[1]).name);
    return find(t) ? joinCell(find(t).name) : { ...EMPTY, text: t };
  }

  /* A draft for every empty Assignment, with the reason for each. It fills nothing that a person chose, and guesses nothing:
     without a battle time, gear and charms (to lead) or troops (to join), a player stays empty.
     Leads: the highest Chief Gear and charms of those free when the group has no lead. DAZ comes first, then ASH, as the groups stand.
     Joiners: the highest troops first. The DAZ groups take their even share in their order, then the ASH groups fill up evenly. */
  function suggestRoster(list, plan) {
    const draft = JSON.parse(JSON.stringify({ groups: plan.groups, texts: plan.texts || {} }));
    const out = new Map();
    const free = m => isEmpty(cellOf(draft, m.id));
    const open = list.filter(m => free(m) && SLOTS.some(i => comes(m, i)));
    const kits = open.map(m => ({ m, k: kit(m) })).filter(x => x.k.pieces === 6 && x.k.levels === 18).map(x => ({ m: x.m, score: x.k.gear + x.k.charms })).sort((a, b) => b.score - a.score || byPower(a.m, b.m));
    const runFrom = (m, i) => { let n = i; while (n < 10 && comes(m, n)) n += 1; return n - i; };
    draft.groups.forEach(g => {
      let i = 0;
      while (i < 10) {
        if (g.leads.some(l => l.from <= i && i < l.to)) { i += 1; continue; }
        const next = Math.min(10, ...g.leads.filter(l => l.from > i).map(l => l.from));
        const able = kits.filter(x => free(x.m) && runFrom(x.m, i) > 0);
        /* Two hours at least, so that a group doesn't change its lead all the time */
        const long = able.filter(x => runFrom(x.m, i) >= Math.min(4, next - i));
        const best = (long.length ? long : able)[0];
        if (!best) { i += 1; continue; }
        const to = Math.min(next, i + runFrom(best.m, i));
        const cell = { ...EMPTY, leads: [{ g: g.name, from: i, to }] };
        setCell(draft, best.m.id, cell);
        out.set(best.m.id, { cell, lead: true, score: best.score, rank: kits.indexOf(best) + 1, at: [i, to] });
        i = to;
      }
    });
    const count = new Map(draft.groups.map(g => [g, checkGroup(g, draft.groups, new Map(list.map(m => [m.id, m]))).slots.map(s => s.joiners)]));
    const ranked = open.filter(troopsKnown).sort((a, b) => troopScore(b) - troopScore(a) || byPower(a, b));
    const joiners = ranked.filter(free);
    const old = draft.groups.flatMap(g => g.joiners.map(j => list.find(m => m.id === j.id)));
    const share = SLOTS.map(i => Math.min(MAX_JOINERS, Math.max(4, Math.ceil([...joiners, ...old].filter(m => comes(m, i)).length / Math.max(1, draft.groups.length)))));
    joiners.forEach(m => {
      const mine = SLOTS.filter(i => comes(m, i));
      const room = draft.groups.filter(g => mine.every(i => count.get(g)[i] < MAX_JOINERS));
      const main = room.find(g => /^DAZ/i.test(g.name) && mine.every(i => count.get(g)[i] < share[i]));
      const g = main || room.map(x => [x, sum(mine.map(i => count.get(x)[i]))]).sort((a, b) => a[1] - b[1]).map(x => x[0])[0];
      if (!g) return;
      const cell = joinCell(g.name);
      setCell(draft, m.id, cell);
      mine.forEach(i => { count.get(g)[i] += 1; });
      out.set(m.id, { cell, lead: false, rank: ranked.indexOf(m) + 1 });
    });
    const left = list.filter(m => isEmpty(cellOf(draft, m.id)));
    const why = m => (!SLOTS.some(i => comes(m, i)) ? 'time' : !troopsKnown(m) ? 'troops' : 'full');
    const empty = { time: 0, troops: 0, full: 0 };
    left.forEach(m => { empty[why(m)] += 1; });
    return { cells: out, empty, noLead: draft.groups.filter(g => SLOTS.some(i => !g.leads.some(l => l.from <= i && i < l.to))).map(g => g.name) };
  }

  function groupRules(g) {
    const pad = (list, n) => Array.from({ length: n }, (_, i) => (Array.isArray(list) && list[i] ? String(list[i]) : ''));
    return {
      leadRatio: (g && (g.leadRatio !== undefined ? g.leadRatio : g.ratio)) || '',
      joinerRatio: (g && g.joinerRatio) || '',
      leadHeroes: pad(g && g.leadHeroes, 3),
      joinerHeroes: pad(g && g.joinerHeroes, 4)
    };
  }
  function planText(groups, byId, date) {
    const name = id => (byId.get(id) ? byId.get(id).name : '?');
    const heroName = id => (root && root.Heroes ? root.Heroes.nameOf(id) : (HEROES[id] || id));
    return [`SvS rally plan, ${date} (UTC)`, ...groups.filter(g => {
      const r = groupRules(g);
      return g.leads.length || g.joiners.length || r.leadRatio || r.joinerRatio || r.leadHeroes.some(Boolean) || r.joinerHeroes.some(Boolean);
    }).map(g => {
      const r = groupRules(g);
      const lHeroes = r.leadHeroes.filter(Boolean).map(heroName);
      const jHeroes = r.joinerHeroes.filter(Boolean).map(heroName);
      return [
        '', g.name,
        lHeroes.length ? `- Lead heroes: ${lHeroes.join(', ')}` : '',
        r.leadRatio ? `- Lead ratio: ${r.leadRatio}` : '',
        jHeroes.length ? `- Joiner heroes: ${jHeroes.join(', ')}` : '',
        r.joinerRatio ? `- Joiner ratio: ${r.joinerRatio}` : '',
        g.leads.length ? `- Leads: ${g.leads.slice().sort((a, b) => a.from - b.from).map(l => `${name(l.id)} UTC ${clock(l.from)}-${clock(l.to)}`).join(' > ')}` : '',
        g.joiners.length ? `- Joiners: ${g.joiners.map(j => { const s = shift(byId.get(j.id) && byId.get(j.id).a); return `${name(j.id)}${s === 'full' || s === 'none' ? '' : ` (${s === 'flex' ? `UTC ${spans(byId.get(j.id).a.slots)}` : SHIFTS[s]})`}`; }).join(', ')}` : '',
        g.note ? `- ${g.note}` : ''
      ].filter((l, i) => !i || l).join('\n');
    })].join('\n');
  }
  const GROUPS = ['DAZ primary', 'DAZ secondary', 'ASH GROUP 1', 'ASH GROUP 2', 'ASH GROUP 3', 'ASH GROUP 4'].map(name => ({ name, ratio: '', leadRatio: '', joinerRatio: '', leadHeroes: ['', '', ''], joinerHeroes: ['', '', '', ''], inspector: '', note: '', leads: [], joiners: [] }));

  /* ---- The state sheet: one row per player, by alliance ---- */
  function stateRows(list, say, plan) {
    const order = ['full', 'first', 'flex', 'second', 'unsure', 'none'];
    const out = {};
    list.filter(m => m.shift !== 'no' && say(m)).forEach(m => {
      (out[tagOf(m)] = out[tagOf(m)] || []).push({ m, cells: [m.name, say(m), ...TYPES.map(k => troopText(mainTroop(m, k))), ...(plan ? [cellText(cellOf(plan, m.id))] : [])] });
    });
    Object.values(out).forEach(rows => rows.sort((a, b) => order.indexOf(a.m.shift) - order.indexOf(b.m.shift) || byPower(a.m, b.m)));
    return out;
  }
  /* ---- Rows copied from the state sheet, for players who have not registered ----
     A line with only an alliance starts that alliance. What can't be read stays empty and is counted, never guessed. */
  const words = t => String(t || '').replace(/\s+/g, ' ').trim();
  const NAMED = { helios: 11, exalted: 12 };
  function troopFrom(text) { // "FC9 T11", also with its name as the page shows it: "FC9 T11 (Helios)"
    const m = words(text).match(/^(?:FC\s*(\d{1,2}))?[\s,.-]*T\s*(\d{1,2})(?:\s*\(?(Helios|Exalted)\)?)?$/i);
    return m && (!m[3] || NAMED[m[3].toLowerCase()] === +m[2]) && +(m[1] || 0) <= 10 && +m[2] >= 1 && +m[2] <= 12 ? { fc: +(m[1] || 0), t: +m[2] } : null;
  }
  const TIMES = { 'full battle': ['yes', '1111111111'], 'full time': ['yes', '1111111111'], full: ['yes', '1111111111'], 'first half': ['yes', HALVES.first], 'second half': ['yes', HALVES.second], 'last half': ['yes', HALVES.second], unsure: ['unsure', '0000000000'], "can't fight": ['no', '0000000000'], 'not available': ['no', '0000000000'] };
  function timesFrom(text) { const t = TIMES[words(text).toLowerCase()]; return t ? { answer: t[0], slots: t[1], word: '' } : { answer: '', slots: '0000000000', word: words(text).slice(0, 40) }; }
  function rowsFrom(text, tag) {
    const out = { players: [], noTag: 0, unclear: 0 };
    let now = words(tag).toUpperCase();
    const isTag = t => /^[A-Za-z0-9]{3}$/.test(t);
    const known = t => !t || !!TIMES[t.toLowerCase()] || !!troopFrom(t) || /half|time|off/i.test(t);
    String(text).replace(/\r/g, '').split('\n').forEach(line => {
      let c = line.split('\t').map(words);
      if (!c.some(Boolean) || c.some(t => /^chief name$/i.test(t))) return;
      if (isTag(c[0]) && !c.slice(1).some(Boolean)) { now = c[0].toUpperCase(); return; }
      if (!c[0]) c = c.slice(1); else if (isTag(c[0]) && c[1] && !known(c[1])) { now = c[0].toUpperCase(); c = c.slice(1); }
      const name = String(c[0] || '').replace(/^'(?=[=+\-@'\d])/, '');
      if (!name) return;
      const troops = Object.fromEntries(['inf', 'lan', 'mrk'].map((k, i) => [k, troopFrom(c[2 + i])]));
      out.unclear += [2, 3, 4].filter(i => c[i] && !troopFrom(c[i])).length;
      if (!now) out.noTag += 1;
      out.players.push({ tag: now, name: short(name, 60), ...timesFrom(c[1]), troops, assignment: String(c[5] || '').slice(0, 60) });
    });
    return out;
  }
  /* The same alliance and name. Capitals, spaces, invisible characters and the two ways to write é make no difference. backend/Code.gs has the same. */
  const bare = t => words(String(t || '').normalize('NFC').replace(/[\u200b-\u200f\u2060\ufe0e\ufe0f]/g, '')).toLowerCase();
  const sameName = (a, b) => String(a.tag).toUpperCase() === String(b.tag).toUpperCase() && bare(a.name) === bare(b.name);

  /* The roster with every detail, in the order of the state's sample roster, with half hours instead of hours */
  function rosterRows(list) {
    const head = ['ALLIANCE', 'CHIEF NAME', 'ALLIANCE RANK', 'CHIEF POWER', 'CHIEF FURNACE', 'INFANTRY', 'LANCER', 'MARKSMAN', ...SLOTS.map(i => `UTC ${slotName(i)}`)];
    const sorted = list.slice().sort((a, b) => tagOf(a).localeCompare(tagOf(b)) || byPower(a, b));
    return [head, ...sorted.map(m => {
      const c = m.chief || {};
      return [tagOf(m), m.name, m.rank, c.power || '', c.fc || '', ...TYPES.map(k => troopText(mainTroop(m, k))), ...SLOTS.map(i => (m.a && m.a.answer === 'yes' && m.a.slots[i] === '1' ? 'TRUE' : 'FALSE'))];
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

  /* ---------- What was verified, and what is new since ----------
     snapshot, factsOf, remember, recheck and judge are the same as in backend/Code.gs. The demo uses these, and tools/check_backend.js compares both. */
  const nul = v => (v === undefined || v === '' ? null : v);
  function snapshot(m, check) {
    const { chief: c, troops: t } = m;
    return JSON.parse(JSON.stringify({
      by: check.by, at: check.at, tag: m.tag, rank: m.rank, name: ownName(m), rally: m.rally ? { at: m.rally.at } : null,
      chief: c ? { power: c.power, fc: c.fc, level: c.level, gear: c.gear, charms: c.charms } : null, troops: t ? { inf: t.inf, lan: t.lan, mrk: t.mrk, more: t.more } : null
    }));
  }
  /* Everything a check is about, one by one. Not the battle time, and not how the values were entered.
     The name is the registered one: an admin's correction changes nothing that the player entered, so it never undoes a check. */
  function facts(m) {
    const c = m.chief || {};
    const t = m.troops || {};
    const gear = c.gear || {};
    const charms = c.charms || {};
    const troop = v => (v ? [v.fc, v.t, nul(v.n)] : null);
    return [
      { k: 'tag', label: 'Alliance', v: m.tag }, { k: 'rank', label: 'Rank', v: m.rank }, { k: 'name', label: 'Chief name', v: ownName(m) },
      { k: 'power', label: 'City power', v: nul(c.power) }, { k: 'furnace', label: 'Furnace', v: nul(c.fc) || nul(c.level) ? [nul(c.fc), nul(c.level)] : null },
      ...['inf', 'lan', 'mrk'].map((k, i) => ({ k: 'troop', of: k, label: ['Infantry', 'Lancer', 'Marksman'][i], v: troop(t[k]) })),
      { k: 'more', label: 'Other troops', v: (t.more || []).length ? t.more.map(v => [v.k, ...troop(v)].join(' ')).sort() : null },
      ...PIECES.map(p => ({ k: 'gear', of: p, label: PIECE[p].name, v: nul(gear[p]) })),
      ...PIECES.map(p => { const v = [0, 1, 2].map(i => nul((charms[p] || [])[i])); return { k: 'charms', of: p, label: `${PIECE[p].name} charms`, v: v.some(n => n !== null) ? v : null }; }),
      { k: 'rally', label: 'Rally details', v: m.rally ? m.rally.at : null }
    ];
  }
  const factsOf = m => JSON.stringify(facts(m).map(f => f.v));
  /* The same for people to read: all troops of a type together, each as [FC level, tier, number, whether it is the one of several that counts] */
  function shown(m) {
    return facts(m).filter(f => f.k !== 'more').map(f => {
      if (f.k !== 'troop') return f;
      const list = troopsOf(m, f.of);
      const main = mainTroop(m, f.of);
      return { ...f, v: list.length ? list.map(v => [v.fc, v.t, nul(v.n), list.length > 1 && v.t === main.t && v.fc === main.fc]) : null };
    });
  }
  /* What is new since somebody verified, with the value before in `was`, and what is still the same */
  function sinceVerified(m) {
    const old = shown(m.verified);
    const all = shown(m).map((f, i) => ({ ...f, was: old[i].v }));
    const same = f => JSON.stringify(f.v) === JSON.stringify(f.was);
    return { fresh: all.filter(f => !same(f)), rest: all.filter(f => same(f) && f.v !== null && f.k !== 'rally') };
  }
  /* ok, fix, again (verified once, and something is new since) or none. A backend from before 27 December 2026 never leads to "again". */
  const checkOf = m => (m.check ? m.check.result : m.verified ? 'again' : 'none');
  function remember(m) {
    const c = m.check;
    if (c && c.result === 'ok' && (!m.verified || m.verified.at !== c.at)) { m.verified = snapshot(m, c); delete m.asked; }
    if (c && c.result === 'fix' && (!m.asked || m.asked.at !== c.at)) m.asked = { note: c.note, by: c.by, at: c.at };
  }
  function recheck(m) {
    const v = m.verified;
    m.check = v && !m.asked && factsOf(v) === factsOf(m) ? { result: 'ok', note: '', by: v.by, at: v.at } : null;
  }
  function judge(m, result, note, by, at) {
    remember(m);
    const was = m.check && m.check.result;
    m.check = result === 'clear' ? null : { result, note: result === 'fix' ? note : '', by, at };
    if (result === 'ok') {
      if (m.verified && factsOf(m.verified) !== factsOf(m)) m.verifiedBefore = m.verified;
      m.verified = snapshot(m, m.check);
    } else if (result === 'clear' && was === 'ok') {
      if (m.verifiedBefore) m.verified = m.verifiedBefore; else delete m.verified;
      delete m.verifiedBefore;
    }
    if (result === 'fix') m.asked = { note, by, at }; else delete m.asked;
  }
  /* What an admin changed in a player's Alliance/Rank, Chief Profile or Troops, in the same form as sinceVerified. */
  function adminDiff(edit) {
    if (!edit || !edit.before || !edit.after) return { fresh: [], hasAccount: false, hasChief: false, hasTroops: false };
    const keep = f => ['tag', 'rank', 'power', 'furnace', 'troop', 'gear', 'charms'].includes(f.k);
    const old = shown(edit.before).filter(keep);
    const now = shown(edit.after).filter(keep);
    const fresh = now.map((f, i) => ({ ...f, was: old[i].v })).filter(f => JSON.stringify(f.v) !== JSON.stringify(f.was));
    return {
      fresh,
      hasAccount: fresh.some(f => f.k === 'tag' || f.k === 'rank'),
      hasChief: fresh.some(f => !['tag', 'rank', 'troop'].includes(f.k)),
      hasTroops: fresh.some(f => f.k === 'troop')
    };
  }

  /* ---------- Role presets & granular access guardrails ---------- */
  const FOUNDER_ADMINS = ['xpro', 'ladylove'];
  const ACCESS_PAGES = ['roster', 'insights', 'history', 'sheet', 'plan', 'castle', 'settings', 'logs'];
  const ACCESS_FUNCS = ['verify', 'editProfile', 'manageMembers', 'fixNames', 'editPlan', 'editCastle', 'markAttendance', 'manageSettings', 'manageAdmins'];
  const ROLE_PRESETS = {
    site_admin: {
      role: 'admin', scope: 'all', viewAll: true,
      pages: { roster: true, insights: true, history: true, sheet: true, plan: true, castle: true, settings: true, logs: true },
      verify: true, editProfile: true, manageMembers: true, fixNames: true, editPlan: true, editCastle: true, markAttendance: true, manageSettings: true, manageAdmins: true
    },
    alliance_admin: {
      role: 'admin', scope: 'own', viewAll: false,
      pages: { roster: true, insights: true, history: true, sheet: true, plan: false, castle: false, settings: true },
      verify: true, editProfile: true, manageMembers: true, fixNames: true, editPlan: false, editCastle: false, markAttendance: true, manageSettings: false, manageAdmins: true
    },
    planner: {
      role: 'planner', scope: 'all', viewAll: true,
      pages: { roster: true, insights: true, history: true, sheet: true, plan: true, castle: true, settings: false },
      verify: false, editProfile: false, manageMembers: false, fixNames: false, editPlan: true, editCastle: true, markAttendance: false, manageSettings: false, manageAdmins: false
    },
    rep_editor: {
      role: 'rep', scope: 'own', viewAll: false,
      pages: { roster: true, insights: true, history: true, sheet: true, plan: false, castle: false, settings: false },
      verify: true, editProfile: true, manageMembers: true, fixNames: true, editPlan: false, editCastle: false, markAttendance: false, manageSettings: false, manageAdmins: false
    },
    rep_viewer: {
      role: 'rep', scope: 'own', viewAll: false,
      pages: { roster: true, insights: true, history: true, sheet: true, plan: false, castle: false, settings: false },
      verify: false, editProfile: false, manageMembers: false, fixNames: false, editPlan: false, editCastle: false, markAttendance: false, manageSettings: false, manageAdmins: false
    }
  };
  const LEGACY_STATE_ADMIN = {
    role: 'admin', scope: 'all', viewAll: true,
    pages: { roster: true, insights: true, history: true, sheet: true, plan: true, castle: true, settings: false },
    verify: true, editProfile: true, manageMembers: true, fixNames: true, editPlan: true, editCastle: true, markAttendance: true, manageSettings: false, manageAdmins: false
  };
  const SCRIPT_OWNER = ['xpro'];
  const normKey = t => bare(t).replace(/\s+/g, '');
  const isFounderName = m => !!(m && (FOUNDER_ADMINS.includes(normKey(ownName(m))) || FOUNDER_ADMINS.includes(normKey(m.name))));
  const isScriptOwner = m => !!(m && (SCRIPT_OWNER.includes(normKey(ownName(m))) || SCRIPT_OWNER.includes(normKey(m.name))));
  const clonePreset = id => JSON.parse(JSON.stringify(ROLE_PRESETS[id] || ROLE_PRESETS.rep_viewer));
  function sanitizeAccess(role, raw, settings) {
    if (!role) return null;
    const base = role === 'admin' ? clonePreset('site_admin') : role === 'planner' ? clonePreset('planner') : {
      ...clonePreset('rep_editor'),
      editProfile: false,
      fixNames: false,
      viewAll: !!(settings && settings.seeAll)
    };
    const a = raw && typeof raw === 'object' ? raw : {};
    const out = {
      scope: a.scope === 'all' || a.scope === 'own' ? a.scope : base.scope,
      viewAll: a.viewAll !== undefined ? !!a.viewAll : base.viewAll,
      pages: {}
    };
    ACCESS_PAGES.forEach(p => {
      out.pages[p] = a.pages && a.pages[p] !== undefined ? !!a.pages[p] : !!base.pages[p];
    });
    ACCESS_FUNCS.forEach(fn => {
      out[fn] = a[fn] !== undefined ? !!a[fn] : !!base[fn];
    });
    /* Saved before there was a castle map: the same rights as for the Rally Plan */
    if (a.editCastle === undefined) out.editCastle = out.editPlan;
    if (!a.pages || a.pages.castle === undefined) out.pages.castle = out.pages.plan || out.editPlan;
    if (role !== 'admin') out.manageAdmins = false;
    /* Site settings and the registration code belong to Super Admins. Others have them only when a Super Admin turned them on for that person since 34.12.0
       (`settingsGiven`). Before that, every State Admin had them by default, and what was saved can't tell the two apart. */
    const top = out.manageAdmins && out.scope === 'all';
    out.manageSettings = top || (out.manageSettings && a.settingsGiven === true);
    if (out.manageSettings && !top) out.settingsGiven = true;
    /* Super Admins always see the Logs, others only with their own switch. A role from before the Logs has none. */
    out.pages.logs = top || !!(a.pages && a.pages.logs);
    if (out.scope === 'all') out.viewAll = true;
    if (out.editPlan) { out.pages.plan = true; out.pages.roster = true; }
    if (out.editCastle) { out.pages.castle = true; out.pages.plan = true; } // whoever places the players has to see who leads and joins
    if (out.markAttendance) out.pages.history = true;
    out.pages.settings = out.manageAdmins || out.manageSettings; // nobody else has anything to do there
    if (!ACCESS_PAGES.some(p => out.pages[p])) out.pages.roster = true;
    return out;
  }
  function accessOf(m, settings, allMembers) {
    if (!m || !m.role) return null;
    if (m.access && typeof m.access === 'object') return sanitizeAccess(m.role, m.access, settings);
    if (m.role === 'admin') {
      const list = Array.isArray(allMembers) ? allMembers : [];
      const hasDesignated = list.some(x => x && x.role === 'admin' && ((x.access && x.access.manageAdmins && x.access.scope === 'all') || (!x.access && isFounderName(x))));
      if (hasDesignated && !isFounderName(m)) return sanitizeAccess('admin', LEGACY_STATE_ADMIN, settings);
      return sanitizeAccess('admin', ROLE_PRESETS.site_admin, settings);
    }
    return sanitizeAccess(m.role, null, settings);
  }
  function isMasterAdmin(m, settings, allMembers) {
    const a = accessOf(m, settings, allMembers);
    return !!(a && a.manageAdmins && a.scope === 'all');
  }
  function presetOf(m, settings, allMembers) {
    if (!m || !m.role) return '';
    const a = accessOf(m, settings, allMembers);
    if (!a) return '';
    for (const [id, p] of Object.entries(ROLE_PRESETS)) {
      const sameScope = a.scope === p.scope;
      const samePages = ACCESS_PAGES.every(k => !!a.pages[k] === !!p.pages[k]);
      const sameFuncs = ACCESS_FUNCS.every(k => !!a[k] === !!p[k]);
      if (sameScope && samePages && sameFuncs) return id;
    }
    return 'custom';
  }

  /* ---- Earlier versions, and what changed from one SvS to the next ----
     packPart, sameRound and addVersion are the same as in backend/Code.gs, which says what is kept. A version is { a: when, b: the next battle then, v, w, f }. */
  const KEEP_VERSIONS = 10;
  const FIRST_BATTLE = Date.UTC(2027, 0, 2);
  const START_TIME = 3600000;
  function packPart(part, v) {
    if (!v) return null;
    if (part === 'troops') {
      const list = [...TROOP_TYPES.filter(k => v[k]).map(k => ({ ...v[k], k })), ...(v.more || [])].map(x => [x.k, x.fc, x.t, nul(x.n)]);
      return list.length ? list : null;
    }
    const gear = PIECES.map(p => nul((v.gear || {})[p]));
    const charms = PIECES.map(p => [0, 1, 2].map(i => nul(((v.charms || {})[p] || [])[i])));
    const out = [nul(v.power), nul(v.fc), nul(v.level), gear, charms];
    return [...out.slice(0, 3), ...gear, ...charms.flat()].some(x => x !== null) ? out : null;
  }
  /* A version as the page sends it to be saved again */
  function unpackPart(part, x) {
    if (!x || !x.v) return null;
    const from = x.f || 'manual';
    if (part === 'troops') {
      const all = x.v.map(([k, fc, t, n]) => ({ k, fc, t, ...(n === null ? {} : { n }) }));
      const out = { from };
      const plainTroop = ({ k, ...v }) => v;
      TROOP_TYPES.forEach(k => { const first = all.find(v => v.k === k); out[k] = first ? plainTroop(first) : null; });
      const more = all.filter(v => all.find(o => o.k === v.k) !== v);
      return more.length ? { ...out, more } : out;
    }
    const [power_, fc, level, gear, charms] = x.v;
    return { power: power_, fc, level, gear: Object.fromEntries(PIECES.map((p, i) => [p, gear[i]]).filter(([, g]) => g)), charms: Object.fromEntries(PIECES.map((p, i) => [p, charms[i].slice()])), from };
  }
  const roundOf = d => Math.round((Date.parse(d) - FIRST_BATTLE) / (28 * 86400000));
  const sameRound = (a, b) => roundOf(a) === roundOf(b);
  const startOf = list => { const real = list.filter(x => x.v); return real.filter(x => Date.parse(x.a) <= Date.parse(real[0].a) + START_TIME).pop(); };
  function addVersion(list, x) {
    const last = list[list.length - 1];
    if (JSON.stringify(last ? last.v : null) === JSON.stringify(x.v)) return list;
    const prev = list[list.length - 2];
    if (last && !last.v && prev && JSON.stringify(prev.v) === JSON.stringify(x.v)) return list.slice(0, -1); // cleared and brought back
    const all = [...list, x];
    const first = startOf(all);
    return all.filter((y, i) => i >= all.length - KEEP_VERSIONS || y === first || (y.v && !all.slice(i + 1).some(z => z.v && sameRound(y.b, z.b))));
  }
  const stepOf = id => GEAR.findIndex(g => g.id === id);
  /* What went up between two states. Only what both have counts: a piece that was entered later is no upgrade. */
  function gains(before, after) {
    const a = before.chief;
    const b = after.chief;
    const out = { power: a && b && a.power && b.power ? b.power - a.power : null, gear: 0, charms: 0, gearPct: 0, charmPct: 0 };
    if (!a || !b) return out;
    PIECES.forEach(p => {
      if (a.gear[p] && b.gear[p]) { out.gear += stepOf(b.gear[p]) - stepOf(a.gear[p]); out.gearPct += (gearOf(b.gear[p]).pct - gearOf(a.gear[p]).pct) / 3; }
      [0, 1, 2].forEach(i => {
        const [x, y] = [nul((a.charms[p] || [])[i]), nul((b.charms[p] || [])[i])];
        if (x !== null && y !== null) { out.charms += y - x; out.charmPct += (CHARM[y] - CHARM[x]) / 3; }
      });
    });
    return out;
  }
  /* A player's way from SvS to SvS, out of their versions. A round is everything saved until one battle ends. It starts where the round before ended,
     and the first one where the player began. Null without any version. */
  function progress(versions) {
    const parts = ['chief', 'troops'];
    const real = Object.fromEntries(parts.map(p => [p, (versions[p] || []).filter(x => x.v)]));
    const all = parts.flatMap(p => real[p]);
    if (!all.length) return null;
    const state = pick => Object.fromEntries(parts.map(p => [p, unpackPart(p, pick(real[p]))]));
    const upTo = n => list => list.filter(x => roundOf(x.b) <= n).pop();
    const begin = list => (list.length ? startOf(list) : undefined);
    const rounds = [...new Set(all.map(x => roundOf(x.b)))].sort((a, b) => a - b).map(n => {
      const before = state(list => upTo(n - 1)(list) || (upTo(n)(list) && begin(list)));
      const after = state(upTo(n));
      const date = all.filter(x => roundOf(x.b) === n).sort((a, b) => (a.a < b.a ? -1 : 1)).pop().b;
      return { date, before, after, fresh: adminDiff({ before, after }).fresh, gains: gains(before, after) };
    });
    const start = state(begin);
    const now = state(list => list[list.length - 1]);
    return { since: all.map(x => x.a).sort()[0], last: all.map(x => x.a).sort().pop(), start, now, gains: gains(start, now), fresh: adminDiff({ before: start, after: now }).fresh, rounds };
  }
  /* Where a player's gear and charms stand against each other: the bonus for each troop type, and what is lowest. Only with all six pieces or all 18 charms. */
  function balance(m) {
    const c = m.chief;
    if (!c) return null;
    const pieces = PIECES.map(p => ({ p, step: c.gear[p] ? stepOf(c.gear[p]) : null, charms: [0, 1, 2].map(i => nul((c.charms[p] || [])[i])) }));
    const gearKnown = pieces.every(x => x.step !== null);
    const charmsKnown = pieces.every(x => x.charms.every(n => n !== null));
    if (!gearKnown && !charmsKnown) return null;
    const types = ['infantry', 'lancer', 'marksman'].map((troop, i) => {
      const mine = pieces.filter(x => PIECE[x.p].troop === troop);
      return { k: TROOP_TYPES[i], gear: gearKnown ? sum(mine.map(x => GEAR[x.step].pct)) : null, charms: charmsKnown ? sum(mine.flatMap(x => x.charms.map(n => CHARM[n]))) : null };
    });
    const steps = pieces.map(x => x.step);
    const levels = pieces.flatMap(x => x.charms);
    return {
      types,
      gear: gearKnown ? { low: pieces.filter(x => x.step === Math.min(...steps)).map(x => x.p), behind: Math.max(...steps) - Math.min(...steps), id: GEAR[Math.min(...steps)].id } : null,
      charms: charmsKnown ? { low: pieces.filter(x => x.charms.includes(Math.min(...levels))).map(x => x.p), level: Math.min(...levels), top: Math.max(...levels) } : null
    };
  }

  const api = { powerOdd, hasContent, planLoss, packPart, unpackPart, sameRound, addVersion, gains, progress, balance, KEEP_VERSIONS, named, ownName, apart, short, simple, byName, TROOP_TYPES, troopsOf, mainTroop, higherTroops, packTroops, addSeen, counted, deciding, ENOUGH, snapshot, sinceVerified, adminDiff, checkOf, remember, recheck, judge, countFrom, countText, countShort, troopFrom, timesFrom, rowsFrom, sameName, cellOf, cellKey, setCell, cellFrom, cellText, leadCell, joinCell, isEmpty, EMPTY, suggestRoster, stars, SLOTS, FIRST_HALF, HALVES, SHIFTS, PIECE, PIECES, GEAR, CHARM, clock, slotName, shift, word, WORDS, spans, gearOf, gearByPercent, charmsFit, pieceByName, power, powerFrom, plain, likeness, splitName, troopText, insights, helpOf, allianceOfGroup, helpByGroup, lowest, history, HEROES, JOINER_HEROES, LEAD_HEROES, STATS, GROUPS, groupRules, lead, leads, kit, troopsKnown, candidates, finds, troopScore, checkGroup, suggestJoiners, assignment, planText, stateRows, rosterRows, paste, FOUNDER_ADMINS, ACCESS_PAGES, ACCESS_FUNCS, ROLE_PRESETS, isFounderName, isScriptOwner, isMasterAdmin, sanitizeAccess, accessOf, presetOf };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Core = api;
}(typeof self === 'undefined' ? this : self));
