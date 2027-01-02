/* Castle Placement: which player stands where around Sunfire Castle.
   The first half holds the rules (Castle.rules, also used by tools/check_castle.js), the second half draws the page part.

   Where the numbers come from: README.md, "Castle Placement". In short:
   - Positions: WOSTools' territory planner. WOS Guru's castle planner has the same sizes. Both are player tools, not the game's maker.
   - March time: WOSTools' formula. Within 2 seconds of WOS Guru's own measured times.
   - Snow Leopard: WOSTools' wiki.
   - Frost Sphere: JP's in-game screenshots, 1 January 2027. */
(function (root) {
  'use strict';
  /* ---------- Rules ---------- */
  const CITY = 2;
  const MID = 600; // the castle's centre, on both axes
  const BLOCK = { x: 594, y: 594, s: 12 }; // the castle with its four turrets: no city fits in between
  const CASTLE = { x: 597, y: 597, s: 6 };
  const TURRETS = [['N', 604, 604], ['E', 604, 594], ['S', 594, 594], ['W', 594, 604]];
  const ALERT = { x: 586, y: 586, s: 28 };
  const AREA = { x: 582, y: 582, s: 36 }; // what the map shows: the Alert Zone and two more rows of cities
  const ROCKS = [[616, 580, 5], [582, 615, 5]]; // wreckage sites that reach into AREA. JP saw both in the game; their size, and that no city fits, is WOSTools' word alone
  const SPHERE = [null,
    { troops: 5, range: 2, guard: 5, train: 2, gather: 5 },
    { troops: 10, range: 2, guard: 10, train: 4, gather: 10 },
    { troops: 20, range: 4, guard: 15, train: 6, gather: 15 },
    { troops: 30, range: 4, guard: 20, train: 9, gather: 20 },
    { troops: 40, range: 4, guard: 25, train: 12, gather: 25 },
    { troops: 50, range: 6, guard: 30, train: 15, gather: 30 }];
  const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];
  /* The pet Snow Leopard, skill Lightning Raid, levels 1 to 8: more march speed for 2 hours, in percent (WOSTools' wiki, the same on heaven-guardian.com) */
  const LEOPARD = [0, 15, 17, 19, 21, 23, 25, 27, 30];

  const meet = (ax, ay, as, bx, by, bs) => ax < bx + bs && bx < ax + as && ay < by + bs && by < ay + as;
  const shared = (ax, ay, as, bx, by, bs) => Math.max(0, Math.min(ax + as, bx + bs) - Math.max(ax, bx)) * Math.max(0, Math.min(ay + as, by + bs) - Math.max(ay, by));
  /* Why a city can't stand at x, y: 'castle', 'rock', 'edge', or the id of the player who is there. Empty when it can. */
  function blocked(x, y, spots, self) {
    if (x < AREA.x || y < AREA.y || x + CITY > AREA.x + AREA.s || y + CITY > AREA.y + AREA.s) return { why: 'edge' };
    if (meet(x, y, CITY, BLOCK.x, BLOCK.y, BLOCK.s)) return { why: 'castle' };
    if (ROCKS.some(r => meet(x, y, CITY, ...r))) return { why: 'rock' };
    const id = Object.keys(spots).find(k => k !== self && meet(x, y, CITY, spots[k][0], spots[k][1], CITY));
    return id ? { why: 'taken', id } : null;
  }
  /* The usual places: cities side by side, in rows around the castle */
  const SLOTS = [];
  for (let x = AREA.x; x < AREA.x + AREA.s; x += CITY) for (let y = AREA.y; y < AREA.y + AREA.s; y += CITY) if (!blocked(x, y, {})) SLOTS.push([x, y]);
  const distance = (x, y) => Math.hypot(x + 1 - MID, y + 1 - MID);
  /* Seconds from the city to the castle. Everything on this map lies in the ruins, where troops march at half speed. */
  const march = (x, y, bonus) => { const d = distance(x, y); return Math.ceil(5 + d * (1300 / (1300 + d)) * 30 / (11 * 0.5 * (1 + (bonus || 0) / 100))); };
  /* Rallies, each { id, at, bonus, pet }, where bonus is the march speed without the pet. Adds the seconds without and with the pet, and when each one starts and lands.
     That the pet's percent are added to the other ones is our reading: WOSTools' formula takes one total. */
  function rallies(list, on, mode) {
    const all = list.map(r => { const off = march(...r.at, r.bonus); const pet = march(...r.at, r.bonus + LEOPARD[r.pet]); return { ...r, off, on: pet, sec: on ? pet : off }; });
    const longest = Math.max(0, ...all.map(r => r.sec));
    return all.map(r => { const start = mode === 'land' ? longest - r.sec : 0; return { ...r, start, land: start + r.sec }; }).sort((a, b) => a.start - b.start || a.land - b.land);
  }
  /* Side, row (1 is beside the castle) and slot. Slots count from left to right as seen on the map. */
  function place(x, y) {
    const cx = x + 1 - MID;
    const cy = y + 1 - MID;
    const row = Math.ceil((Math.max(Math.abs(cx), Math.abs(cy)) - 6) / 2);
    const out = !meet(x, y, CITY, ALERT.x, ALERT.y, ALERT.s);
    if (Math.abs(cx) > 6 && Math.abs(cy) > 6) return { side: cx > 0 ? (cy > 0 ? 'N' : 'E') : (cy > 0 ? 'W' : 'S'), row, slot: 0, out };
    const side = cx > 6 ? 'NE' : cx < -6 ? 'SW' : cy > 6 ? 'NW' : 'SE';
    const along = { NE: 604 - y, SW: 604 - y, NW: x - 594, SE: x - 594 }[side];
    return { side, row, slot: Math.round(along / 2) + 1, out };
  }
  /* Front-row Core Priority by march distance: middle 2 slots = green (closest), next 2 = yellow (2nd), outer 2 = red (outer) */
  function priority(x, y) {
    const p = place(x, y);
    if (p.row !== 1 || !p.slot) return '';
    if (p.slot === 3 || p.slot === 4) return 'green';
    if (p.slot === 2 || p.slot === 5) return 'yellow';
    return 'red';
  }
  /* Whether the sphere of a city at a covers a city at b: half of it inside is enough (heaven-guardian.com) */
  const covers = (a, level, b) => { const r = SPHERE[level] ? SPHERE[level].range : 0; return !!r && shared(a[0] - r, a[1] - r, CITY + 2 * r, b[0], b[1], CITY) >= CITY * CITY / 2; };
  /* The quarters of the map, cut by the lines from north to south and from west to east through the castle, as the state plans them (JP, 1 January 2027).
     A city whose middle is on such a line belongs to both sides of it. */
  const QUADS = ['NW', 'NE', 'SW', 'SE'];
  function quads(x, y) {
    const east = x - y;
    const north = x + y + 2 - 2 * MID;
    return QUADS.filter(q => (q[0] === 'N' ? north >= 0 : north <= 0) && (q[1] === 'E' ? east >= 0 : east <= 0));
  }
  /* What the map keeps, as single values, so that each change can say what was there before. backend/Code.gs does the same (castleSet_).
     A change is { k: kind, i: whose, was, to }. A set of changes counts whole or not at all, such as two players who swap. */
  const PARTS = { spot: ['spots', null], sphere: ['spheres', 0], speed: ['speeds', null], ally: ['allySpeeds', null], quad: ['quads', ''], hold: ['holds', ''] };
  const tidy = (k, v) => (['speed', 'ally', 'base'].includes(k) ? (v && Object.keys(v).length ? Object.fromEntries(['bonus', 'pet'].filter(x => v[x] !== undefined).map(x => [x, v[x]])) : null) : v);
  const valueOf = (s, k, i) => (PARTS[k] ? tidy(k, s[PARTS[k][0]][i] === undefined ? PARTS[k][1] : s[PARTS[k][0]][i]) : tidy(k, s[k]));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const fresh = s => ({ spots: {}, spheres: {}, speeds: {}, allySpeeds: {}, enemy: '', ...JSON.parse(JSON.stringify(s || {})), quads: { NW: '', NE: '', SW: '', SE: '', ...(s && s.quads) }, holds: { C: '', N: '', E: '', S: '', W: '', ...(s && s.holds) }, base: { bonus: 0, pet: 8, ...(s && s.base) } });
  function diff(a, b) {
    const out = [];
    const add = (k, i) => { const was = valueOf(a, k, i); const to = valueOf(b, k, i); if (!same(was, to)) out.push({ k, i, was, to }); };
    Object.entries(PARTS).forEach(([k, [part]]) => new Set([...Object.keys(a[part]), ...Object.keys(b[part])]).forEach(i => add(k, i)));
    add('enemy', 'enemy'); add('base', 'base');
    return out;
  }
  const inverse = set => set.map(c => ({ ...c, was: c.to, to: c.was }));
  /* { state } with the set in it, or { clash: what stood in the way } */
  function apply(state, set) {
    const s = fresh(state);
    for (const c of set) {
      const cur = valueOf(s, c.k, c.i);
      if (same(cur, c.to)) continue;
      if (!same(cur, c.was)) return { clash: `${c.k}:${c.i}` };
      if (!PARTS[c.k]) s[c.k] = c.to;
      else if (!['quad', 'hold'].includes(c.k) && !c.to) delete s[PARTS[c.k][0]][c.i];
      else s[PARTS[c.k][0]][c.i] = c.to;
    }
    for (const c of set) if (c.k === 'spot' && c.to) { const b = blocked(c.to[0], c.to[1], s.spots, c.i); if (b) return { clash: b.id ? `spot:${b.id}` : b.why }; }
    return { state: s };
  }
  /* The march speed bonus and the pet that count for a player: their own numbers first, then the bonus of the alliance they play for, then the ones for everybody */
  const speedOf = (s, id, alliance) => ({ ...s.base, ...((s.allySpeeds || {})[alliance] || {}), ...(s.speeds[id] || {}) });
  /* In-game chat takes 500 characters and 10 line breaks. ChatFormat (chat-format.js) has the Event Guide's measured widths and its way to wrap more rows than that. */
  const Chat = () => root.ChatFormat || (typeof require === 'function' ? require('./chat-format.js') : null);
  function messages(title, lines) {
    const join = list => Chat().joinGameLines([title, ...list]);
    const out = [];
    let now = [];
    lines.forEach(l => { if (now.length && !join([...now, l])) { out.push(join(now)); now = []; } now.push(l); });
    if (now.length) out.push(join(now));
    return out;
  }
  /* The castle and who has which quarter, as the alliances post it.
     Widths are in pixels of JP's iPhone screenshot of the first version (1206 wide, 1 January 2027): wide space, emoji, ｜ and — are 39.8, a normal space 8.
     Columns can only be moved by these two spaces, so `layout` tries the places for the middle and the right column, and takes the one where the rows agree best.
     The • between two alliances is not measured yet; 16 is a guess from the iPhone's font.
     Never two normal spaces or more than five wide ones in a row: nobody has seen what the game does with those. */
  const WIDE = 39.8;
  const SPACE = 8;
  const CAPS = Object.fromEntries(Object.entries({ 13: 'I', 16: '•', 18: 'J', 20: 'L', 23: 'CF', 23.5: 'S', 24: 'EPVYZ', 25: 'TR0123456789B', 26: 'KUX', 27: 'ADGO', 28: 'HNQ', 33: 'M', 45: 'W' }).flatMap(([w, l]) => [...l].map(c => [c, +w])));
  const wideOf = text => [...text].reduce((n, c) => n + (c === ' ' ? SPACE : CAPS[c] || (c.codePointAt(0) > 0x2000 ? WIDE : 25)), 0);
  const PADS = [];
  for (let n = 0; n <= 5; n += 1) for (let m = 0; m <= n + 1; m += 1) PADS.push({ w: n * WIDE + m * SPACE, t: Array.from({ length: n + 1 }, (_, i) => (i ? '\u3000' : '') + (i < m ? ' ' : '')).join('') });
  const LONG = [...PADS]; // for a gap of more than five wide spaces: normal ones in between keep the runs short
  for (let n = 6; n <= 9; n += 1) for (let m = n - 4; m <= n + 1; m += 1) LONG.push({ w: n * WIDE + m * SPACE, t: Array.from({ length: n + 1 }, (_, i) => (i ? '\u3000' : '') + (i < m ? ' ' : '')).join('') });
  const padTo = gap => (gap > 240 ? LONG : PADS).reduce((a, b) => (Math.abs(b.w - gap) < Math.abs(a.w - gap) ? b : a));
  /* cells: [text, where its left edge should be]. Says where each one really starts. */
  function line(cells) {
    let at = 0;
    let text = '';
    const starts = cells.map(([t, left]) => { const pad = padTo(left - at); text += pad.t + t; const x = at + pad.w; at = x + wideOf(t); return x; });
    return { text, starts, end: at };
  }
  /* `owner`: { NW, NE, SW, SE } with the words to show: a text, or a list of texts that go under each other. */
  let kept = { key: '' };
  function layout(owner, tail) {
    const key = JSON.stringify([owner, tail]);
    if (kept.key !== key) kept = { key, plan: arrange(owner, tail) };
    return kept.plan;
  }
  function arrange(owner, tail) {
    const words = Object.fromEntries(QUADS.map(z => [z, [].concat(owner[z])]));
    const mid = (t, c) => ({ t, x: c - wideOf(t) / 2, k: 'mid' });
    const half = (l, r, c, x) => Array.from({ length: Math.max(l.length, r.length) }, (_, i) => [l[i] && { t: l[i], x: WIDE, k: 'left' }, mid('｜', c), r[i] && { t: r[i], x, k: 'right' }].filter(Boolean));
    const left = Math.max(...[...words.NW, ...words.SW].map(wideOf)) + WIDE;
    const two = z => words[z].some(t => t.includes('•'));
    const near = ((two('NW') || two('SW')) + (two('NE') || two('SE'))) * 10; // two alliances side by side need the room
    let best = null;
    for (let c = left + 50 - near; c < left + 130 - near; c += 1) {
      for (let r = c + 60 - near; r < c + 120 - near; r += 1) {
        const gap = r - c - 20; // from the middle to the dashes, the same on both sides
        const rows = [[mid('NORTH', c)], ...half(words.NW, words.NE, c, r), [{ t: 'WEST —', x: c - gap - wideOf('WEST —'), k: 'side' }, mid('🏰', c), { t: '— EAST', x: c + gap, k: 'side' }], ...half(words.SW, words.SE, c, r), [mid('SOUTH', c)]];
        const made = rows.map(row => line(row.map(({ t, x }) => [t, x])));
        const cells = rows.flatMap((row, i) => row.map((cell, k) => ({ ...cell, i, at: made[i].starts[k] })));
        const off = kind => cells.filter(x => x.k === kind).map(x => Math.abs(x.at - x.x));
        /* the middle column counts most, then the alliances on the right under each other, then the rest */
        const middle = off('mid');
        const right = cells.filter(x => x.k === 'right').map(x => x.at);
        const score = Math.max(...middle) * 4 + middle.reduce((a, b) => a + b, 0) + (Math.max(...right) - Math.min(...right)) * 4 + off('side').reduce((a, b) => a + b, 0) + (c - left) / 20 + (r - c) / 20;
        if (!best || score < best.score) best = { score, made, right, cells: rows.map((row, i) => row.map(({ t, k: kind }, k) => [t, made[i].starts[k], wideOf(t), kind])), middle: cells.filter(x => x.k === 'mid').map(x => x.at + wideOf(x.t) / 2) };
      }
    }
    /* 11 lines are all the chat takes. More rows in the drawing: the last sentence wraps by itself, then the empty line below the title goes. */
    const head = '📍 SVS CASTLE MAP';
    const over = () => 1 + best.made.length + 1 + tail.length + 1 - 11;
    let end = tail;
    if (over() > 0) end = [...tail.slice(0, -2), tail.slice(-2).join(' ')];
    const tight = over() > 1;
    return { text: [head, ...(tight ? [] : ['']), ...best.made.map(m => m.text), '', ...end].join('\n'), head, tight, rows: best.cells, middle: best.middle, right: best.right, width: Math.max(...best.made.map(m => m.end)), tail: end };
  }
  /* Who holds a quarter is one short text: '' for nobody, '*' for the other state, or up to three alliances, the first one first: 'DAZ•AVG•BLS'.
     Code.gs keeps 12 characters of it. */
  const SIDE = '•';
  const MOST = 3;
  const sidesOf = v => (!v || v === '*' ? [] : String(v).split(SIDE).filter(Boolean));
  /* The text after a tap on `a`, or null when it has no room */
  function toggle(v, a) {
    if (a === '*') return v === '*' ? '' : '*';
    const now = sidesOf(v);
    const next = now.includes(a) ? now.filter(x => x !== a) : [...now, a];
    const text = next.join(SIDE);
    return next.length > MOST || text.length > 12 ? null : text;
  }
  const inRows = v => { const a = sidesOf(v); return a.length ? [a.slice(0, 2).join(' • '), a.slice(2).join(' • ')].filter(Boolean) : []; }; // three don't fit beside each other
  const rules = { CITY, MID, BLOCK, CASTLE, TURRETS, ALERT, AREA, ROCKS, SPHERE, ROMAN, LEOPARD, SLOTS, blocked, distance, march, rallies, place, priority, covers, QUADS, quads, messages, layout, sidesOf, toggle, inRows, speedOf, fresh, diff, inverse, apply };
  if (typeof module === 'object' && module.exports) { module.exports = { rules }; return; }

  /* ---------- The page part ---------- */
  const T = root.I18N ? root.I18N.T : ((s, ...v) => s.reduce((a, t, i) => a + t + (i < v.length ? v[i] : ''), ''));
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const K = 10; // drawing units for one tile. The map stands on its corner as in the game: higher X goes up and right, higher Y up and left
  const sx = (x, y) => (x - y) * K;
  const sy = (x, y) => (2 * MID - x - y) * K;
  const box = (x, y, s) => `${sx(x + s, y + s)},${sy(x + s, y + s)} ${sx(x + s, y)},${sy(x + s, y)} ${sx(x, y)},${sy(x, y)} ${sx(x, y + s)},${sy(x, y + s)}`;
  const HALF = AREA.s * K + 34; // room for the two wreckage sites, which reach over the corners
  const ENEMY = '*'; // a quarter that the other state holds
  const ZOOM = [1, 1.5, 2.2, 3.2, 4.5];
  const SIDES = () => ({ NE: T`N–E side`, SE: T`E–S side`, SW: T`S–W side`, NW: T`W–N side`, N: T`North corner`, E: T`East corner`, S: T`South corner`, W: T`West corner` });
  const placeText = (x, y) => { const p = place(x, y); return [SIDES()[p.side], T`row ${p.row}`, p.slot && T`slot ${p.slot}`, p.out && T`outside the Alert Zone`].filter(Boolean).join(' · '); };

  /* A plain city, for players below FC5: there is no picture of those */
  const TOWN = `<symbol id="cp-town" viewBox="0 0 40 34"><ellipse cx="20" cy="27" rx="17" ry="6" fill="#8fa5b8" opacity=".55"/>
    <path d="M5 26V16l7-5 7 5v10z" fill="#7d5a45"/><path d="M3.5 17 12 9.500 20.500 17l-2 1.500L12 13l-6.500 5.500z" fill="#fff"/><rect x="9.500" y="18" width="5" height="5" fill="#ffc64a"/>
    <path d="M22 27V17l6-4.500 6 4.500v10z" fill="#8d6650"/><path d="M20.500 18 28 11.500 35.500 18l-1.800 1.400L28 15l-5.700 4.400z" fill="#f4f8fb"/><rect x="26" y="19.500" width="4.200" height="4.200" fill="#ffc64a"/>
    <path d="M16 28V9l4-6 4 6v19z" fill="#4c5866"/><path d="M14.500 10.500 20 2l5.500 8.500-2 .8L20 6l-3.500 5.300z" fill="#fff"/><path d="M17.800 28v-7.500a2.200 2.200 0 0 1 4.400 0V28z" fill="#ff8a2b"/><rect x="18.700" y="12.500" width="2.600" height="3.600" rx="1.300" fill="#ffd873"/></symbol>`;
  /* No level saved at all: a grey outline, so that nobody takes it for a picture of the city */
  const BLANK = `<symbol id="cp-blank" viewBox="0 0 40 34"><path d="M20 3 37 17 20 31 3 17z" fill="#d9dde2" stroke="#7b8794" stroke-width="1.600" stroke-dasharray="3 2"/><text x="20" y="23" text-anchor="middle" font-size="17" font-weight="700" fill="#4b5563">?</text></symbol>`;
  const WRECK = `<symbol id="cp-wreck" viewBox="0 0 66 62"><path d="M33 3 64 31 33 59 2 31z" fill="#5d6f86" opacity=".5"/>
    <g fill="none" stroke="#3a4655" stroke-width="1.600"><ellipse cx="17" cy="27" rx="7" ry="4" stroke-dasharray="3 1.500"/><ellipse cx="42" cy="44" rx="7" ry="4" stroke-dasharray="3 1.500"/></g>
    <path d="M22 33l3-7 15-5 8 5-1 8-14 5z" fill="#2b333e"/><path d="M25 26l15-5 8 5-14 5z" fill="#4a5665"/><path d="M30 24v-9h5v8zM38 21v-7h4v8z" fill="#39434f"/><ellipse cx="32.500" cy="15" rx="2.500" ry="1.200" fill="#7d8b9a"/><ellipse cx="40" cy="14" rx="2" ry="1" fill="#7d8b9a"/>
    <path d="M46 37l11-8M50 39l3-13M44 29l10 3" stroke="#2b333e" stroke-width="2.200" stroke-linecap="round"/><path d="M13 40l5-4 6 3-4 5zM24 48l7-3 3 3-6 4zM50 20l4-2 3 3-4 2zM8 32l3-2 2 2-3 2zM26 9l4-2 3 2-4 2z" fill="#39434f"/>
    <path d="M17 44l12 5M35 51l8-4" stroke="#7a5b46" stroke-width="2" stroke-linecap="round"/></symbol>`;

  const measure = (() => { let c; return (text, px) => { c = c || document.createElement('canvas').getContext('2d'); c.font = `700 100px ${getComputedStyle(document.body).fontFamily}`; return c.measureText(text).width * px / 100; }; })(); // measured large: some browsers round small letters to whole pixels
  const fit = (name, px, room) => { if (measure(name, px) <= room) return name; const s = [...name]; while (s.length > 1 && measure(`${s.join('')}…`, px) > room) s.pop(); return `${s.join('')}…`; };

  const TAC_TONES = {
    '#7C3AED': ['#533780', '#9D7CE8'],
    '#1D4ED8': ['#23447A', '#60A5FA'],
    '#0E7490': ['#1D526B', '#38BDF8'],
    '#B45309': ['#6E3F18', '#F59E0B'],
    '#BE185D': ['#752046', '#F472B6'],
    '#4D7C0F': ['#31561A', '#84CC16'],
    '#9F1239': ['#721B32', '#FB7185'],
    '#166534': ['#195031', '#4ADE80'],
    '#6B21A8': ['#4E2676', '#C084FC'],
    '#1E3A8A': ['#223874', '#818CF8'],
    '#991B1B': ['#5C1D24', '#F87171']
  };
  const PRIO_TONE = {
    green: { fill: '#174A3A', stroke: '#22C55E', rim: '#4ADE80', soft: 'rgba(34,197,94,.22)' },
    yellow: { fill: '#4E4117', stroke: '#EAB308', rim: '#FACC15', soft: 'rgba(234,179,8,.22)' },
    red: { fill: '#572028', stroke: '#EF4444', rim: '#F87171', soft: 'rgba(239,68,68,.20)' }
  };
  const imgCache = new Map();
  function inlineArt(url) {
    if (!imgCache.has(url)) {
      imgCache.set(url, fetch(url).then(r => (r.ok ? r.blob() : null)).then(blob => (!blob ? '' : new Promise(done => {
        const fr = new FileReader();
        fr.onload = () => done(String(fr.result || ''));
        fr.onerror = () => done('');
        fr.readAsDataURL(blob);
      }))).catch(() => ''));
    }
    return imgCache.get(url);
  }
  /* A picture made from an SVG knows none of the page's fonts, so the ones of its text go into it (the font-set block in index.html) */
  async function inlineFonts(family) {
    const block = document.getElementById('font-set');
    const faces = ((block && block.textContent.match(/@font-face\s*\{[^}]*\}/g)) || []).filter(f => { const n = f.match(/font-family:\s*'([^']+)'/); return n && family.includes(n[1]); });
    return (await Promise.all(faces.map(async f => {
      const url = (f.match(/url\('([^']+)'\)/) || [])[1];
      const data = url && await inlineArt(url);
      return data ? f.replace(url, data) : '';
    }))).join('');
  }
  function shortGroup(name) {
    if (!name) return '';
    return String(name).replace(/\bprimary\b/gi, 'R1').replace(/\bsecondary\b/gi, 'R2').replace(/\s+/g, ' ').trim();
  }

  const Y_TILT = 0.62;
  const STYLE_KEY = 'svs_castle_style';
  const savedStyle = () => { try { const v = localStorage.getItem(STYLE_KEY); return v === 'tactical' || v === 'planner' ? v : ''; } catch (e) { return ''; } };

  function mount(el, o) {
    const initStyle = savedStyle() || 'tactical';
    const S = { ...fresh({ spots: o.spots, spheres: o.spheres, quads: o.quads, holds: o.holds, enemy: o.enemy || '', speeds: o.speeds, allySpeeds: o.allySpeeds, base: o.base }), pet: true, mode: 'land', run: null, sel: '', spot: null, who: '', moving: false, show: o.whole ? 'open' : 'all', find: '', range: 'sel', zoom: 1, cx: 0, cy: 0, undo: null, say: '', copy: '', done: '', style: initStyle, prio: initStyle === 'tactical', frame: initStyle === 'tactical' ? 'ours' : 'whole', coords: false, exporting: '', manualZoom: false };
    const kept = () => ({ spots: S.spots, spheres: S.spheres, speeds: S.speeds, allySpeeds: S.allySpeeds, quads: S.quads, holds: S.holds, enemy: S.enemy, base: S.base });
    let by;
    let order;
    let sides;
    const groupOf = p => o.groups.find(g => g.name === p.group) || { name: '', alliance: '', color: '#57534E' };
    const level = id => S.spheres[id] || 0;
    const name = id => (by.get(id) || { name: id }).name;
    const placed = id => !!S.spots[id];
    const arrangePlayers = () => {
      by = new Map(o.players.map(p => [p.id, p]));
      order = o.players.slice().sort((a, b) => (o.groups.indexOf(groupOf(a)) + 99) % 99 - (o.groups.indexOf(groupOf(b)) + 99) % 99 || !!b.lead - !!a.lead || level(b.id) - level(a.id) || a.name.localeCompare(b.name));
      sides = [...new Set([...o.groups.map(g => g.alliance), ...(o.sides || []), ...[...Object.values(S.quads), ...Object.values(S.holds)].flatMap(sidesOf), ...Object.keys(S.allySpeeds)].filter(Boolean))].sort();
    };
    arrangePlayers();
    const QNAME = { NW: T`Northwest`, NE: T`Northeast`, SW: T`Southwest`, SE: T`Southeast` };
    const TNAME = { N: T`North turret`, E: T`East turret`, S: T`South turret`, W: T`West turret` };
    const ours = (x, y) => quads(x, y).find(q => sidesOf(S.quads[q]).length); // the quarter of our alliances, if it is one
    const home = id => { const a = groupOf(by.get(id) || {}).alliance; return a ? QUADS.filter(q => sidesOf(S.quads[q]).includes(a)) : []; };
    const athome = (id, x, y) => { const h = home(id); return !h.length || quads(x, y).some(q => h.includes(q)); };
    const inGroup = p => S.show === 'all' || (S.show === 'leads' && p.lead) || (S.show === 'joiners' && !p.lead && !!groupOf(p).name) || (S.show === 'open' && !!groupOf(p).name) || (S.show === 'none' ? !groupOf(p).name : p.group === S.show);
    const listed = () => order.filter(p => (S.find ? `${p.name} ${p.tag}`.toLowerCase().includes(S.find.toLowerCase()) : inGroup(p) && (S.show !== 'open' || !placed(p.id) || p.id === S.sel)));
    const allies = (a, b) => { const x = groupOf(by.get(a) || {}).alliance; return !!x && x === groupOf(by.get(b) || {}).alliance; };
    const coveredBy = id => Object.keys(S.spots).filter(k => k !== id && level(k) && allies(k, id) && covers(S.spots[k], level(k), S.spots[id])).sort((a, b) => level(b) - level(a));
    const inRange = id => Object.keys(S.spots).filter(k => k !== id && allies(k, id) && covers(S.spots[id], level(id), S.spots[k]));
    /* The alliance somebody plays for in this battle is the one of their group. Without a group it is their own. */
    const playsFor = id => { const p = by.get(id) || {}; return groupOf(p).alliance || String(p.tag || '').toUpperCase(); };
    const speed = id => speedOf(S, id, playsFor(id));
    const seconds = (id, x, y) => { const v = speed(id); return march(x, y, v.bonus + (S.pet ? LEOPARD[v.pet] : 0)); };
    const leads = () => order.filter(p => p.lead && placed(p.id));
    const plan = () => rallies(leads().map(p => ({ id: p.id, at: S.spots[p.id], ...speed(p.id) })), S.pet, S.mode);
    const armed = () => !!o.edit && !!S.sel && (S.moving || !placed(S.sel)); // the next tap on the map puts this player there
    const role = p => (p.lead ? `<i class="cp-role lead">★ ${T`Rally lead`}</i>` : groupOf(p).name ? `<i class="cp-role">${T`Joiner`}</i>` : '');
    const fc = id => (by.get(id) || {}).fc || 0;
    /* nofc: the record has no level. Left out when that isn't known, as for players who only see the map */
    const noFc = id => !fc(id) && !!(by.get(id) || {}).nofc;
    const fcText = p => (p.fc ? `FC${p.fc}` : p.lv ? T`Level ${p.lv}` : p.nofc ? T`No Fire Crystal level yet` : '');
    const empty = () => (o.waits ? T`Loading the Rally Plan…` : T`No leads or joiners in the Rally Plan yet`);
    const PICTURED = 5; // the lowest Fire Crystal level with a picture
    /* What a city looks like: the sphere is a skin, so it stands in front of the Fire Crystal city */
    const look = (n, f) => (n ? `spheres/${n}` : f >= PICTURED ? `castle/city-${f}` : '');
    const globe = (n, f, cls = '', none = false) => (look(n, f) ? `<img class="cp-globe ${cls}" src="${o.art(look(n, f))}" alt="" draggable="false">` : `<svg class="cp-globe ${cls}" viewBox="0 0 40 34" aria-hidden="true"><use href="#cp-${none ? 'blank' : 'town'}"/></svg>`);

    const sign_ = d => `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    el.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${TOWN}${BLANK}${WRECK}</svg>
      <div class="cp"><section class="card cp-map"><h3 class="cp-count"></h3><div class="cp-bar"><div class="cp-tools"></div><div class="cp-zoom">
        <button type="button" data-cp="out" aria-label="${T`Zoom out`}">${sign_('M4 10h12')}</button><button type="button" data-cp="in" aria-label="${T`Zoom in`}">${sign_('M4 10h12M10 4v12')}</button><button type="button" data-cp="fit" aria-label="${T`Show the whole map`}">${sign_('M4 7.500V4h3.500M12.500 4H16v3.500M16 12.500V16h-3.500M7.500 16H4v-3.500')}</button></div></div>
        <div class="cp-viewbar"></div>
        <div class="cp-say" aria-live="polite"></div><div class="cp-stage"><svg class="cp-svg" role="group" aria-label="${T`Map around Sunfire Castle`}"></svg><section class="cp-now" role="dialog" hidden></section></div><div class="cp-warns"></div><ul class="cp-key"></ul><div class="cp-rng"></div></section><section class="card cp-pick"></section><section class="card cp-march"></section><section class="card cp-quads"></section>
        <section class="card cp-copy"></section></div>`;
    const q = s => el.querySelector(s);
    const svg = q('.cp-svg');
    const yScale = () => (S.style === 'tactical' ? Y_TILT : 1);
    const py = (x, y, ys = yScale()) => sy(x, y) * ys;
    const tbox = (x, y, s, ys = Y_TILT) => `${sx(x + s, y + s)},${py(x + s, y + s, ys)} ${sx(x + s, y)},${py(x + s, y, ys)} ${sx(x, y)},${py(x, y, ys)} ${sx(x, y + s)},${py(x, y + s, ys)}`;
    /* The map fills the width of its card and stays low enough to be seen whole. Half the width and height that it shows, in drawing units: */
    const baseK = () => {
      const W = svg.clientWidth || 600;
      const H = svg.clientHeight || W;
      const ys = yScale();
      return ys < 1 ? Math.min(W / (2 * HALF), H / (2 * HALF * ys)) : Math.min(W, H) / (2 * HALF);
    };
    const size = () => {
      const W = svg.clientWidth || 600;
      const H = svg.clientHeight || W;
      const k = baseK() * S.zoom;
      return { m: Math.min(W, H), k, w: W / (2 * k), h: H / (2 * k) };
    };
    const scale = () => size().k; // screen pixels for one drawing unit

    function oursBounds(ys = yScale()) {
      const halfY = HALF * ys;
      const pts = [[-54, -46 * ys], [54, ys < 1 ? 38 : 54]];
      const friendly = QUADS.filter(z => sidesOf(S.quads[z]).length);
      const use = friendly.length ? friendly : QUADS;
      SLOTS.forEach(([x, y]) => {
        if (place(x, y).row !== 1) return;
        if (!quads(x, y).some(z => use.includes(z))) return;
        const X = sx(x + 1, y + 1);
        const Y = py(x + 1, y + 1, ys);
        pts.push([X - 48, Y - 48 * ys]);
        pts.push([X + 48, Y + 48 * ys]);
      });
      Object.keys(S.spots).filter(id => by.has(id)).forEach(id => {
        const [x, y] = S.spots[id];
        const X = sx(x + 1, y + 1);
        const Y = py(x + 1, y + 1, ys);
        pts.push([X - 32, Y - 24]);
        pts.push([X + 32, Y + 24]);
      });
      TURRETS.forEach(([d, tx, ty]) => {
        if (use.some(z => z.includes(d))) {
          const X = sx(tx + 1, ty + 1);
          const Y = py(tx + 1, ty + 1, ys);
          pts.push([X - 28, Y - (S.holds[d] ? 32 : 24)]);
          pts.push([X + 28, Y + (d === 'S' && S.holds[d] ? 28 : 20)]);
        }
      });
      if (ys < 1) territories().filter(t => !t.foe).forEach(({ box: [x0, y0, x1, y1] }) => pts.push([x0 - 4, y0 - 4], [x1 + 4, y1 + 4]));
      const xs = pts.map(p => p[0]);
      const ysArr = pts.map(p => p[1]);
      const minX = Math.max(-HALF, Math.min(...xs));
      const maxX = Math.min(HALF, Math.max(...xs));
      const minY = Math.max(-halfY, Math.min(...ysArr));
      const maxY = Math.min(halfY, Math.max(...ysArr));
      return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: (maxX - minX) / 2, h: (maxY - minY) / 2 };
    }
    function syncStageClass() {
      const st = q('.cp-stage');
      if (!st) return;
      st.classList.toggle('cp-tactical', S.style === 'tactical');
      st.classList.toggle('cp-wide', S.style === 'tactical' && S.frame === 'ours');
    }
    function applyFrame(f) {
      S.frame = f;
      S.manualZoom = false;
      syncStageClass();
      if (f === 'whole') { S.cx = 0; S.cy = 0; S.zoom = 1; view(); map(); return; }
      const b = oursBounds();
      const W = svg.clientWidth || 600;
      const H = svg.clientHeight || W;
      const bk = baseK();
      const zx = W / (2 * bk * Math.max(90, b.w));
      const zy = H / (2 * bk * Math.max(60, b.h));
      S.zoom = Math.max(1, Math.min(ZOOM[ZOOM.length - 1], Math.min(zx, zy)));
      S.cx = aside(b, size().w);
      S.cy = b.cy;
      view();
      map();
    }

    function view() {
      const { w, h } = size();
      const halfY = HALF * yScale();
      const keep = (c, half, limit) => (half >= limit ? 0 : Math.max(half - limit, Math.min(limit - half, c)));
      S.cx = keep(S.cx, w, HALF);
      S.cy = keep(S.cy, h, halfY);
      svg.setAttribute('viewBox', `${S.cx - w} ${S.cy - h} ${2 * w} ${2 * h}`);
      svg.style.touchAction = S.zoom > 1 ? 'none' : 'pan-y';
      trim();
      beside();
    }
    /* A quadrant's name that the edge of the view would cut is left out: half a name reads like another one */
    const whole = ({ box: [x0, y0, x1, y1] }, [left, top, right, bottom]) => x0 >= left && y0 >= top && x1 <= right && y1 <= bottom;
    function trim() {
      if (S.style !== 'tactical') return;
      const { w, h } = size();
      territories().forEach(t => { const g = svg.querySelector(`.cp-tac-banner[data-quad="${t.z}"]`); if (g) g.style.display = whole(t, [S.cx - w, S.cy - h, S.cx + w, S.cy + h]) ? '' : 'none'; });
    }
    /* The middle of a view of our side that is 2 * half wide. With room to spare it moves over as far as it takes to show the enemy's names too. */
    function aside(b, half) {
      const foes = territories().filter(t => t.foe).map(t => t.box);
      if (S.style !== 'tactical' || !foes.length) return b.cx;
      const left = Math.min(...foes.map(a => a[0])) - 4 + half;
      const right = Math.max(...foes.map(a => a[2])) + 4 - half;
      const ok = [left, right].filter((c, i) => (i ? c > b.cx : c < b.cx) && b.minX >= c - half && b.maxX <= c + half);
      return ok.length === 1 ? ok[0] : b.cx;
    }
    function zoomTo(z, px = S.cx, py_ = S.cy) { // keeps the point px, py_ where it is on the screen
      S.manualZoom = true;
      const n = Math.max(1, Math.min(ZOOM[ZOOM.length - 1], z));
      S.cx = px + (S.cx - px) * S.zoom / n; S.cy = py_ + (S.cy - py_) * S.zoom / n; S.zoom = n; view(); map();
    }
    const colorOf = a => (o.tints || {})[a] || '#78716C';
    const tint = z => (S.quads[z] === ENEMY ? '#991B1B' : colorOf(sidesOf(S.quads[z])[0]));
    const tacTone = c => TAC_TONES[c] || ['#334155', '#94A3B8'];
    const foe = () => (S.enemy ? T`Enemy ${S.enemy}` : T`Enemy`);
    function availLabel(p) {
      if (!p || !p.avail) return '';
      return T(p.avail);
    }
    function tacticalSub(p, id, at) {
      const g = groupOf(p);
      const grp = shortGroup(g.name);
      const av = availLabel(p);
      if (p.shift === 'unsure' || p.shift === 'no') return { text: av, tone: p.shift === 'no' ? 'bad' : 'warn' };
      const parts = [grp, av].filter(Boolean);
      const text = parts.join(' - ');
      const tone = (p.shift === 'first' || p.shift === 'second' || p.shift === 'flex') ? 'warn' : 'ok';
      return { text, tone };
    }
    function coreWarnings() {
      const out = [];
      Object.keys(S.spots).filter(id => by.has(id)).forEach(id => {
        const at = S.spots[id];
        if (priority(...at) !== 'green') return;
        const p = by.get(id);
        if (p && (p.shift === 'unsure' || p.shift === 'no')) out.push({ p, av: availLabel(p) });
      });
      return out;
    }
    function city(id, over) {
      const [x, y] = S.spots[id];
      const p = by.get(id) || { name: id };
      const k = scale();
      const X = sx(x + 1, y + 1);
      const Y = sy(x + 1, y + 1);
      const n = level(id);
      const on = S.sel === id;
      const small = 11 / k; // text that stays 11 pixels high at every zoom
      const wide = 40 * k;
      const label = on || (p.lead && wide > 31) || wide > 47;
      let plate = '';
      if (label) {
        const text = (p.lead ? '★ ' : '') + (on ? p.name : fit(p.name, 11, wide + (p.lead ? 2 : -6)));
        const w = (measure(text, 11) + 8) / k;
        plate = `<g class="cp-plate"><rect x="${X - w / 2}" y="${Y + 17 - 7.5 / k}" width="${w}" height="${15 / k}" rx="${4 / k}"/><text x="${X}" y="${Y + 17 + 4 / k}" font-size="${small}">${esc(text)}</text></g>`;
      } else if (p.lead) plate = `<text class="cp-star" x="${X}" y="${Y + 19}" font-size="15">★</text>`;
      const mark = n ? ROMAN[n] : fc(id) || '';
      const level_ = mark && wide > 26 ? `<g class="cp-lv${n ? '' : ' fc'}"><circle cx="${X + 13}" cy="${Y - 11}" r="${Math.min(7, 8 / k)}"/><text x="${X + 13}" y="${Y - 11 + 3.1 / k * Math.min(1, 7 * k / 8)}" font-size="${Math.min(7.6, 8.700 / k)}">${mark}</text></g>` : '';
      over.unshift(level_); // the names come after all levels
      over.push(`<g class="cp-over${on ? ' on' : ''}" style="--g:${groupOf(p).color}">${plate}</g>`);
      return `<g class="cp-city${on ? ' on' : ''}" data-city="${esc(id)}" style="--g:${groupOf(p).color}"><title>${esc(p.name)}</title><polygon points="${box(x, y, 2)}"/>${look(n, fc(id)) ? `<image href="${o.art(look(n, fc(id)))}" x="${X - 20}" y="${Y - 19}" width="40" height="36" preserveAspectRatio="xMidYMax meet"/>` : `<use href="#cp-${noFc(id) ? 'blank' : 'town'}" x="${X - 16}" y="${Y - 16}" width="32" height="27.200"/>`}</g>`;
    }
    /* Front-facing rim edge of an isometric diamond tile for 3D Core Priority depth */
    function frontRim(x, y, s = 2, ys = Y_TILT) {
      const p1 = `${sx(x + s, y)},${py(x + s, y, ys)}`;
      const p2 = `${sx(x, y)},${py(x, y, ys)}`;
      const p3 = `${sx(x, y + s)},${py(x, y + s, ys)}`;
      return `M${p1} L${p2} L${p3}`;
    }
    /* The names of the quadrants on the tactical map: one crest for each alliance, and the title below them in one or two lines.
       Each stands behind the middle of the front row. When a city, its name or a turret is there, it moves to the nearest place in its quadrant that is free,
       so that nothing covers it. Outside the two extra rows no city can stand, so there always is one. Places depend on the plan alone, not on zoom or size. */
    const HOME = [130, 54]; // from the castle, in drawing units
    const TRIES = [];
    for (let x = 28; x <= 370; x += 6) for (let y = 18; y <= 226; y += 4) TRIES.push([x, y, Math.hypot(x - HOME[0], (y - HOME[1]) * 1.6)]);
    TRIES.push([...HOME, 0]);
    TRIES.sort((a, b) => a[2] - b[2]);
    let titled = { key: '', list: [] };
    function territories() {
      const ids = Object.keys(S.spots).filter(id => by.has(id));
      const key = JSON.stringify([S.quads, S.enemy, S.holds, ids.map(id => S.spots[id]), o.tints, getComputedStyle(document.body).fontFamily, document.fonts ? document.fonts.status : '']);
      if (titled.key === key) return titled.list;
      const wide = (text, px) => measure(text, px) * 1.06 + text.length * (px > 8 ? .35 : 0); // measured in 700, drawn in 800
      const middle = (x, y) => [sx(x + 1, y + 1), py(x + 1, y + 1, Y_TILT)];
      /* A rectangle [left, top, right, bottom] against another one, and against a diamond around x, y that is 2 * w wide */
      const hits = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
      const gap = (at, from, to) => Math.max(0, from - at, at - to);
      const inside = (a, x, y, w) => gap(x, a[0], a[2]) / w + gap(y, a[1], a[3]) / (w * Y_TILT) < 1;
      const cities = ids.map(id => middle(...S.spots[id]));
      const solid = [
        ...cities.map(([x, y]) => [x - 25, y - 9, x + 25, y + 9]), // the name, which is wider than the city
        ...TURRETS.map(([d, x, y]) => { const [X, Y] = middle(x, y); const w = Math.max(11, wide(TNAME[d].toUpperCase(), 5.5) / 2 + 2, S.holds[d] ? wide(S.holds[d] === ENEMY ? S.enemy || T`Enemy` : S.holds[d], 6.6) / 2 + 5 : 0); return [X - w, Y - (S.holds[d] && d !== 'S' ? 28 : 20), X + w, Y + (S.holds[d] && d === 'S' ? 24 : 12)]; }),
        ...ROCKS.map(([x, y, s]) => { const X = sx(x + s / 2, y + s / 2); const Y = py(x + s / 2, y + s / 2, Y_TILT); return [X - 28, Y - 22, X + 28, Y + 22]; })
      ];
      const list = QUADS.filter(z => S.quads[z]).map(z => {
        const val = S.quads[z];
        const isFoe = val === ENEMY;
        const names = isFoe ? [S.enemy || T`Enemy`] : sidesOf(val);
        const crests = names.map(n => { const size_ = Math.max(4, Math.min(6.8, 6.8 * 17 / wide(n, 6.8))); return { text: fit(n, size_, 18.500), size: size_, tone: tacTone(isFoe ? tint(z) : colorOf(n)) }; });
        const together = names.join('\u00a0·\u00a0'); // the alliances stay in one line
        const title = (isFoe ? foe() : T`${together} Territory`).toLocaleUpperCase(document.documentElement.lang || 'en');
        const words = title.split(' ');
        const forms = [[title]];
        for (let i = 1; i < words.length; i += 1) forms.push([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
        const [east, south] = [z[1] === 'E' ? 1 : -1, z[0] === 'S' ? 1 : -1];
        const row = names.length * 26 - 4;
        let best = null;
        forms.forEach(lines => {
          const parts = [[-row / 2 - 1, -24, row / 2 + 1, 0], ...lines.map((t, i) => { const w = wide(t, 8.400) / 2 + 1.5; const y = 9.5 + 9.800 * i; return [-w, y - 8, w, y + 3]; })];
          const more = (lines.length - 1) * 14;
          const sides_ = Math.max(...parts.map(a => a[2]));
          const low = parts[parts.length - 1][3];
          for (const [dx, dy, far] of TRIES) {
            if (best && far + more >= best.cost) break;
            const X = dx * east;
            const Y = dy * south;
            if (dx - sides_ < 3 || dx + sides_ > HALF - 3 || (south > 0 ? Y - 24 < 3 || Y + low > HALF * Y_TILT - 3 : Y + low > -3 || Y - 24 < 3 - HALF * Y_TILT)) continue;
            const at = parts.map(a => [a[0] + X, a[1] + Y, a[2] + X, a[3] + Y]);
            const cost = far + more + (at.some(a => inside(a, 0, 0, 158)) ? 40 : 0); // the front row with its colors is better left free
            if (best && cost >= best.cost) continue;
            if (at.some(a => inside(a, 0, 0, 121) || solid.some(b => hits(a, b)) || cities.some(([x, y]) => inside(a, x, y, 22)))) continue;
            best = { cost, X, Y, lines, box: [Math.min(...at.map(a => a[0])), Math.min(...at.map(a => a[1])), Math.max(...at.map(a => a[2])), Math.max(...at.map(a => a[3]))] };
          }
        });
        if (!best) return null;
        const { X, Y, lines, box: box_ } = best;
        return { z, foe: isFoe, box: box_, crests: crests.map((c, i) => ({ ...c, x: X - row / 2 + 11 + 26 * i, y: Y - 23 })), lines: lines.map((text, i) => ({ text, x: X, y: Y + 9.5 + 9.800 * i })) };
      }).filter(Boolean);
      titled = { key, list };
      return list;
    }
    function buildTacticalMarkup(k, artOf, opts = {}) {
      const ys = Y_TILT;
      const ty = (x, y) => py(x, y, ys);
      const ids = Object.keys(S.spots).filter(id => by.has(id));
      const free = !opts.exporting && armed() ? SLOTS.filter(([x, y]) => athome(S.sel, x, y) && !blocked(x, y, S.spots, S.sel)) : [];
      const friendly = QUADS.filter(z => sidesOf(S.quads[z]).length);
      const prioQuads = friendly.length ? friendly : QUADS;
      const farX = AREA.s * K;
      const farY = farX * ys;
      const grid = [];
      for (let i = 0; i <= AREA.s; i += 2) {
        grid.push(`<path d="M${sx(AREA.x + i, AREA.y)} ${ty(AREA.x + i, AREA.y)}L${sx(AREA.x + i, AREA.y + AREA.s)} ${ty(AREA.x + i, AREA.y + AREA.s)}"/>`);
        grid.push(`<path d="M${sx(AREA.x, AREA.y + i)} ${ty(AREA.x, AREA.y + i)}L${sx(AREA.x + AREA.s, AREA.y + i)} ${ty(AREA.x + AREA.s, AREA.y + i)}"/>`);
      }
      /* Beveled territory tiles in the Alert Zone */
      const tiles = [];
      const prioTiles = [];
      SLOTS.forEach(([x, y]) => {
        if (place(x, y).out) return;
        const qs = quads(x, y);
        const ownerQ = qs.find(z => S.quads[z]) || '';
        const pr = S.prio && qs.some(z => prioQuads.includes(z)) ? priority(x, y) : '';
        if (pr) {
          const pt = PRIO_TONE[pr];
          prioTiles.push(`<polygon class="cp-tac-prio" points="${tbox(x + .09, y + .09, 1.82, ys)}" fill="${pt.fill}" stroke="${pt.stroke}" stroke-width="${1.5 / Math.max(1, Math.min(2.2, k * .65))}"/>` +
            `<path d="${frontRim(x + .09, y + .09, 1.82, ys)}" fill="none" stroke="${pt.rim}" stroke-width="${2.6 / Math.max(1, Math.min(2.2, k * .65))}" stroke-linecap="round" stroke-linejoin="round"/>`);
          return;
        }
        if (ownerQ) {
          const [fill, stroke] = tacTone(tint(ownerQ));
          tiles.push(`<polygon points="${tbox(x + .10, y + .10, 1.80, ys)}" fill="${fill}" fill-opacity=".86" stroke="${stroke}" stroke-opacity=".55" stroke-width="${1.0 / Math.max(1, Math.min(2.2, k * .65))}"/>`);
        } else {
          tiles.push(`<polygon points="${tbox(x + .10, y + .10, 1.80, ys)}" fill="#1E2D3D" fill-opacity=".55" stroke="#475E75" stroke-opacity=".28" stroke-width="${.8 / Math.max(1, Math.min(2.2, k * .65))}"/>`);
        }
      });
      const banners = territories().filter(t => !opts.view || whole(t, opts.view)).map(({ z, crests, lines }) => `<g class="cp-tac-banner" data-quad="${z}" pointer-events="none">
          ${crests.map(({ x, y, text, size: fs, tone: [bg, stroke] }) => `<path d="M${x - 11} ${y} H${x + 11} V${y + 12} C${x + 11} ${y + 19} ${x} ${y + 22} ${x} ${y + 22} C${x} ${y + 22} ${x - 11} ${y + 19} ${x - 11} ${y + 12} Z" fill="${bg}" stroke="${stroke}" stroke-width="1.4"/>
          <text x="${x}" y="${y + 10 + fs * .37}" font-size="${fs}" font-weight="800" fill="#F8FAFC" text-anchor="middle">${esc(text)}</text>`).join('')}
          ${lines.map(({ x, y, text }) => `<text x="${x}" y="${y}" font-size="8.4" font-weight="800" fill="#F8FAFC" stroke="#0C1520" stroke-width="2.6" paint-order="stroke" text-anchor="middle" letter-spacing="0.35">${esc(text)}</text>`).join('')}
        </g>`).join('');
      /* Wreckage sites */
      const rocks = ROCKS.map(([x, y, s]) => `<use href="#cp-wreck" x="${sx(x + s / 2, y + s / 2) - 28}" y="${ty(x + s / 2, y + s / 2) - 22}" width="56" height="44" opacity=".7"><title>${T`Wreckage site: spots on it are blocked, to be confirmed in the game`}</title></use>`).join('');
      /* Sphere coverage overlays */
      const areas = (S.range === 'all' ? ids : S.range === 'sel' && S.sel ? [S.sel] : []).filter(id => placed(id) && level(id)).map(id => {
        const r = SPHERE[level(id)].range;
        return `<polygon class="cp-range${id === S.sel ? ' on' : ''}" points="${tbox(S.spots[id][0] - r, S.spots[id][1] - r, 2 + 2 * r, ys)}"/>`;
      }).join('');
      /* Exclusion zone grid */
      const exGrid = [];
      for (let i = 2; i < BLOCK.s; i += 2) {
        exGrid.push(`<path d="M${sx(BLOCK.x + i, BLOCK.y)} ${ty(BLOCK.x + i, BLOCK.y)}L${sx(BLOCK.x + i, BLOCK.y + BLOCK.s)} ${ty(BLOCK.x + i, BLOCK.y + BLOCK.s)}"/>`);
        exGrid.push(`<path d="M${sx(BLOCK.x, BLOCK.y + i)} ${ty(BLOCK.x, BLOCK.y + i)}L${sx(BLOCK.x + BLOCK.s, BLOCK.y + i)} ${ty(BLOCK.x + BLOCK.s, BLOCK.y + i)}"/>`);
      }
      /* Turrets */
      const turret = ([d, tx, tty]) => {
        const X = sx(tx + 1, tty + 1);
        const Y = ty(tx + 1, tty + 1);
        return `<g class="cp-tac-turret">
          <polygon points="${tbox(tx + .08, tty + .08, 1.84, ys)}" fill="#4A252B" stroke="#C85A5A" stroke-width="1.2"/>
          <image href="${artOf(`castle/turret-${d.toLowerCase()}`)}" x="${X - 11}" y="${Y - 19}" width="22" height="26" preserveAspectRatio="xMidYMax meet"/>
          <text x="${X}" y="${Y + 9.2}" font-size="5.5" font-weight="800" fill="#E2E8F0" stroke="#0C1520" stroke-width="2" paint-order="stroke" text-anchor="middle" letter-spacing="0.25">${esc(TNAME[d].toUpperCase())}</text>
        </g>`;
      };
      /* Hold flags on Castle & Turrets (Castle flag sits right above the SUNFIRE CASTLE text) */
      const flag = i => {
        const v = S.holds[i];
        if (!v) return '';
        const t_ = v === ENEMY ? S.enemy || T`Enemy` : sidesOf(v).join(' · ');
        const sz = i === 'C' ? 7.2 : 6.6;
        const at = TURRETS.find(a => a[0] === i);
        const X = at ? sx(at[1] + 1, at[2] + 1) : 0;
        const Y = at ? ty(at[1] + 1, at[2] + 1) + (i === 'S' ? 17 : -21) : 13.5;
        const w = measure(t_, sz) + sz * 1.1;
        return `<g class="cp-flag" data-flag="${i}" style="--g:${v === ENEMY ? '#991B1B' : colorOf(sidesOf(v)[0])}"><rect x="${X - w / 2}" y="${Y - sz * .72}" width="${w}" height="${sz * 1.45}" rx="${sz * .38}"/><text x="${X}" y="${Y + sz * .36}" font-size="${sz}">${esc(t_)}</text></g>`;
      };
      /* Placed cities in Tactical Mode */
      const sorted = ids.slice().sort((a, b) => (a === S.sel) - (b === S.sel) || ty(...S.spots[a]) - ty(...S.spots[b]));
      const tacCities = [];
      const tacLabels = [];
      sorted.forEach(id => {
        const [x, y] = S.spots[id];
        const p = by.get(id) || { name: id };
        const X = sx(x + 1, y + 1);
        const Y = ty(x + 1, y + 1);
        const on = !opts.exporting && S.sel === id;
        const isMe = !opts.exporting && o.meId && id === o.meId;
        const pr = S.prio ? priority(x, y) : '';
        const pt = pr ? PRIO_TONE[pr] : null;
        const g = groupOf(p);
        const [gFill, gStroke] = tacTone(g.color);
        const fill = pt ? pt.fill : gFill;
        const stroke = on ? '#FFFFFF' : isMe ? '#FACC15' : pt ? pt.stroke : gStroke;
        const sw = on || isMe ? 2.4 : 1.6;
        const rim = pt ? `<path d="${frontRim(x + .08, y + .08, 1.84, ys)}" fill="none" stroke="${pt.rim}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : '';
        tacCities.push(`<g class="cp-city cp-tac-city${on ? ' on' : ''}${isMe ? ' me' : ''}" data-city="${esc(id)}" style="--g:${g.color}"><title>${esc(p.name)}</title><polygon points="${tbox(x + .08, y + .08, 1.84, ys)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>${rim}</g>`);
        /* Crisp readable on-tile text scaled cleanly to the 40x25 isometric diamond */
        const sub = tacticalSub(p, id, [x, y]);
        const warnCore = pr === 'green' && (p.shift === 'unsure' || p.shift === 'no');
        const nameFs = 5.4;
        const subFs = 3.5;
        const coordFs = 3.1;
        const rawName = (warnCore ? '⚠ ' : p.lead ? '★ ' : '') + p.name;
        const shownName = fit(rawName, nameFs, 38);
        const shownSub = sub.text ? fit(`(${sub.text})`, subFs, 42) : '';
        const extra = S.coords ? `X:${x} Y:${y} · ${seconds(id, x, y)}s` : '';
        const subFill = sub.tone === 'bad' ? '#FCA5A5' : sub.tone === 'warn' ? '#FDE047' : '#E2E8F0';
        const baseY = shownSub && extra ? Y - 3.2 : shownSub || extra ? Y - 0.8 : Y + 1.8;
        tacLabels.push(`<g class="cp-over cp-tac-lbl" pointer-events="none">
          <text x="${X}" y="${baseY}" font-size="${nameFs}" font-weight="800" fill="#FFFFFF" stroke="#09111A" stroke-width="1.9" paint-order="stroke" text-anchor="middle">${esc(shownName)}</text>
          ${shownSub ? `<text x="${X}" y="${baseY + 4.9}" font-size="${subFs}" font-weight="600" fill="${subFill}" stroke="#09111A" stroke-width="1.5" paint-order="stroke" text-anchor="middle">${esc(shownSub)}</text>` : ''}
          ${extra ? `<text x="${X}" y="${baseY + (shownSub ? 9.0 : 4.7)}" font-size="${coordFs}" font-weight="700" fill="#93C5FD" stroke="#09111A" stroke-width="1.3" paint-order="stroke" text-anchor="middle">${esc(extra)}</text>` : ''}
        </g>`);
      });
      return `<defs>
          <radialGradient id="cp-tac-bg" cx="50%" cy="46%" r="65%"><stop offset="0%" stop-color="#1E3142"/><stop offset="100%" stop-color="#111C27"/></radialGradient>
          <radialGradient id="cp-tac-excl" cx="50%" cy="55%" r="65%"><stop offset="0%" stop-color="#991B1B" stop-opacity=".46"/><stop offset="100%" stop-color="#450A0A" stop-opacity=".30"/></radialGradient>
          <radialGradient id="cp-tac-halo" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#FDE047" stop-opacity=".82"/><stop offset="68%" stop-color="#F59E0B" stop-opacity=".38"/><stop offset="100%" stop-color="#F59E0B" stop-opacity="0"/></radialGradient>
        </defs>
        <rect x="${-HALF * 2}" y="${-HALF * 2}" width="${HALF * 4}" height="${HALF * 4}" fill="url(#cp-tac-bg)"/>
        <g stroke="#94B3CE" stroke-opacity=".11" stroke-width="${.8 / Math.max(1, k * .5)}">${grid.join('')}</g>
        <g stroke="#64748B" stroke-opacity=".28" stroke-width="${1.0 / Math.max(1, k * .5)}"><path d="M0 ${-farY}V${farY}M${-farX} 0H${farX}"/></g>
        ${tiles.join('')}${prioTiles.join('')}${rocks}
        <polygon points="${tbox(BLOCK.x, BLOCK.y, BLOCK.s, ys)}" fill="url(#cp-tac-excl)" stroke="#EF4444" stroke-opacity=".72" stroke-width="1.8"/>
        <g stroke="#FCA5A5" stroke-opacity=".11" stroke-width=".7">${exGrid.join('')}</g>
        <text x="0" y="-42" font-size="6.6" font-weight="800" fill="#FCA5A5" stroke="#220A0E" stroke-width="2" paint-order="stroke" text-anchor="middle" letter-spacing="0.45">${esc(T`Sunfire Castle`.toUpperCase())}</text>
        <text x="0" y="-34" font-size="6.1" font-weight="800" fill="#F87171" stroke="#220A0E" stroke-width="2" paint-order="stroke" text-anchor="middle" letter-spacing="0.45">${esc(T`Exclusion Zone`.toUpperCase())}</text>
        <ellipse cx="0" cy="0" rx="52" ry="31" fill="url(#cp-tac-halo)"/>
        <ellipse cx="0" cy="0" rx="45" ry="27" fill="none" stroke="#FDE047" stroke-opacity=".78" stroke-width="1.5"/>
        ${S.spot && !opts.exporting ? `<polygon class="cp-here" points="${tbox(...S.spot, 2, ys)}"/>` : ''}
        ${free.map(([x, y]) => `<polygon class="cp-free" data-slot="${x},${y}" points="${tbox(x + .12, y + .12, 1.76, ys)}"/>`).join('')}
        ${k > .6 ? free.map(([x, y]) => `<text class="cp-sec cp-tac-sec" x="${sx(x + 1, y + 1)}" y="${ty(x + 1, y + 1) + 2.5}" font-size="6.2">${seconds(S.sel, x, y)}</text>`).join('') : ''}
        ${areas}
        ${turret(TURRETS[0])}
        <image href="${artOf('castle/castle')}" x="-30" y="-26" width="60" height="48" preserveAspectRatio="xMidYMid meet"/>
        <text x="0" y="25.5" font-size="6.8" font-weight="800" fill="#FEF9C3" stroke="#1C1408" stroke-width="2.2" paint-order="stroke" text-anchor="middle" letter-spacing="0.45">${esc(T`Sunfire Castle`.toUpperCase())}</text>
        ${TURRETS.slice(1).map(turret).join('')}
        ${banners}
        ${Object.keys(S.holds).map(flag).join('')}
        ${tacCities.join('')}${tacLabels.join('')}
        <g class="cp-run"></g><polygon class="cp-ghost" hidden=""/>`;
    }
    function map() {
      syncStageClass();
      const k = scale();
      if (S.style === 'tactical') {
        svg.innerHTML = buildTacticalMarkup(k, n => o.art(n));
        trim(); paths();
        return;
      }
      const line = (a, b) => `<path d="M${sx(...a)} ${sy(...a)}L${sx(...b)} ${sy(...b)}"/>`;
      const grid = [];
      for (let i = 0; i <= AREA.s; i += 2) { grid.push(line([AREA.x + i, AREA.y], [AREA.x + i, AREA.y + AREA.s]), line([AREA.x, AREA.y + i], [AREA.x + AREA.s, AREA.y + i])); }
      const ids = Object.keys(S.spots).filter(id => by.has(id));
      const free = armed() ? SLOTS.filter(([x, y]) => athome(S.sel, x, y) && !blocked(x, y, S.spots, S.sel)) : [];
      const far = AREA.s * K;
      const TIP = { N: [0, -far], E: [far, 0], S: [0, far], W: [-far, 0] };
      const wedge = z => `<polygon class="cp-wedge${S.quads[z] === ENEMY ? ' foe' : ''}" style="--g:${tint(z)}" points="0,0 ${TIP[z[0]]} ${TIP[z[1]]}"/>`;
      const sign = z => { const X = (z[1] === 'E' ? 1 : -1) * far * .74, Y = (z[0] === 'N' ? -1 : 1) * far * .74; const big = Math.min(30, 17 / k); const rows = inRows(S.quads[z]).map(r => r.split(' • ').map(a => `<tspan style="fill:${colorOf(a)}">${esc(a)}</tspan>`).join(' • ')); if (!rows.length) rows.push(esc(S.quads[z] === ENEMY ? foe() : T`Open`)); return `<g class="cp-sign" style="--g:${tint(z)}">${rows.map((r, i) => `<text x="${X}" y="${Y - (rows.length - 1 - i) * big * 1.050}" font-size="${big}">${r}</text>`).join('')}<text x="${X}" y="${Y + big * .8}" font-size="${big * .62}" class="sub">${QNAME[z]}</text></g>`; };
      const open = SLOTS.filter(([x, y]) => ours(x, y) && !blocked(x, y, S.spots)).map(([x, y]) => `<circle cx="${sx(x + 1, y + 1)}" cy="${sy(x + 1, y + 1)}" r="3.4"/>`).join('');
      const friendly = QUADS.filter(z => sidesOf(S.quads[z]).length);
      const prioQuads = friendly.length ? friendly : QUADS;
      const prioRing = S.prio ? SLOTS.filter(([x, y]) => priority(x, y) && quads(x, y).some(z => prioQuads.includes(z))).map(([x, y]) => {
        const pt = PRIO_TONE[priority(x, y)];
        return `<polygon points="${box(x + .08, y + .08, 1.84)}" fill="${pt.soft}" stroke="${pt.stroke}" stroke-width="${1.8 / Math.max(.7, k)}"/>`;
      }).join('') : '';
      const areas = (S.range === 'all' ? ids : S.range === 'sel' && S.sel ? [S.sel] : []).filter(id => placed(id) && level(id)).map(id => { const r = SPHERE[level(id)].range; return `<polygon class="cp-range${id === S.sel ? ' on' : ''}" points="${box(S.spots[id][0] - r, S.spots[id][1] - r, 2 + 2 * r)}"/>`; }).join('');
      const sorted = ids.sort((a, b) => (a === S.sel) - (b === S.sel) || sy(...S.spots[a]) - sy(...S.spots[b]));
      const t = 12 / k;
      const over = []; // names and levels, above all cities
      /* Whose the castle or a turret is: above it, and for the southern turret below, where the castle's name is not in the way */
      const flag = i => {
        const v = S.holds[i];
        if (!v) return '';
        const t_ = v === ENEMY ? S.enemy || T`Enemy` : sidesOf(v).join(' • ');
        const size = Math.min(i === 'C' ? 20 : 17, 12 / k);
        const at = TURRETS.find(a => a[0] === i);
        const X = at ? sx(at[1] + 1, at[2] + 1) : 0;
        const Y = at ? sy(at[1] + 1, at[2] + 1) + (i === 'S' ? 24 + size * .7 : -30 - size * .4) : -58;
        const w = measure(t_, size) + size * .9;
        return `<g class="cp-flag" data-flag="${i}" style="--g:${v === ENEMY ? '#991B1B' : colorOf(sidesOf(v)[0])}"><rect x="${X - w / 2}" y="${Y - size * .7}" width="${w}" height="${size * 1.400}" rx="${size * .35}"/><text x="${X}" y="${Y + size * .36}" font-size="${size}">${esc(t_)}</text></g>`;
      };
      const turret = ([d, x, y]) => `<image href="${o.art(`castle/turret-${d.toLowerCase()}`)}" x="${sx(x + 1, y + 1) - 16}" y="${sy(x + 1, y + 1) - 30}" width="32" height="44" preserveAspectRatio="xMidYMax meet"/><g class="cp-dir"><circle cx="${sx(x + 1, y + 1)}" cy="${sy(x + 1, y + 1) + 12}" r="${Math.min(8, 8 / k)}"/><text x="${sx(x + 1, y + 1)}" y="${sy(x + 1, y + 1) + 12 + Math.min(4, 4 / k)}" font-size="${Math.min(11, 11 / k)}">${d}</text></g>`;
      const rock = ([x, y, s]) => `<use href="#cp-wreck" x="${sx(x + s / 2, y + s / 2) - 33}" y="${sy(x + s / 2, y + s / 2) - 31}" width="66" height="62"><title>${T`Wreckage site: spots on it are blocked, to be confirmed in the game`}</title></use>`;
      svg.innerHTML = `<polygon class="cp-snow" points="${box(AREA.x, AREA.y, AREA.s)}"/><polygon class="cp-alert" points="${box(ALERT.x, ALERT.y, ALERT.s)}"/><g class="cp-grid" stroke-width="${1 / k}">${grid.join('')}</g>
        <polygon class="cp-edge" points="${box(ALERT.x, ALERT.y, ALERT.s)}" stroke-width="${2 / k}" stroke-dasharray="${7 / k} ${5 / k}"/>${QUADS.map(wedge).join('')}<g class="cp-axis" stroke-width="${1.6 / k}"><path d="M0 ${-far}V${far}M${-far} 0H${far}"/></g><g class="cp-open">${open}</g>${prioRing}${QUADS.map(sign).join('')}${ROCKS.map(rock).join('')}
        <polygon class="cp-block" points="${box(BLOCK.x, BLOCK.y, BLOCK.s)}"/>
        ${S.spot ? `<polygon class="cp-here" points="${box(...S.spot, 2)}"/>` : ''}${free.map(([x, y]) => `<polygon class="cp-free" data-slot="${x},${y}" points="${box(x + .12, y + .12, 1.76)}"/>`).join('')}${k > .6 ? free.map(([x, y]) => `<text class="cp-sec" x="${sx(x + 1, y + 1)}" y="${sy(x + 1, y + 1) + Math.min(5, 3.5 / k)}" font-size="${Math.min(14, 10 / k)}">${seconds(S.sel, x, y)}</text>`).join('') : ''}${areas}
        ${turret(TURRETS[0])}<image href="${o.art('castle/castle')}" x="-56" y="-64" width="112" height="106"/>${TURRETS.slice(1).map(turret).join('')}
        ${Object.keys(S.holds).map(flag).join('')}
        ${k > .5 ? `<text class="cp-name" y="${48 + t * .2}" font-size="${t}">${T`Sunfire Castle`}</text>` : ''}
        ${sorted.map(id => city(id, over)).join('')}${over.join('')}<g class="cp-run"></g><polygon class="cp-ghost" hidden/>`;
      paths();
    }
    async function exportPng(mode) {
      if (S.exporting === 'busy') return;
      S.exporting = 'busy';
      tools();
      try {
        const names = ['castle/castle', 'castle/turret-n', 'castle/turret-e', 'castle/turret-s', 'castle/turret-w'];
        const dataUrls = await Promise.all(names.map(n => inlineArt(o.art(n))));
        const artMap = Object.fromEntries(names.map((n, i) => [n, dataUrls[i] || o.art(n)]));
        const useOurs = S.frame === 'ours' || !S.manualZoom;
        let vx; let vy; let vw; let vh; let W; let H;
        if (S.manualZoom && S.zoom > 1.05 && S.style === 'tactical') {
          const sz = size();
          vx = S.cx - sz.w; vy = S.cy - sz.h; vw = sz.w * 2; vh = sz.h * 2;
          const ar = vw / vh;
          W = ar >= 1 ? 1920 : Math.round(1600 * ar);
          H = ar >= 1 ? Math.round(1920 / ar) : 1600;
        } else if (useOurs) {
          const b = oursBounds(Y_TILT);
          const padX = Math.max(b.w + 8, (b.h + 12) * 1.6);
          const padY = padX / 1.6;
          vx = aside(b, padX) - padX; vy = b.cy - padY - 12; vw = padX * 2; vh = padY * 2;
          W = 1920; H = 1200;
        } else {
          vx = -310; vy = -310 * Y_TILT - 12; vw = 620; vh = 620 * Y_TILT + 20;
          W = 1920; H = 1200;
        }
        const prevPrio = S.prio;
        S.prio = true;
        const inner = buildTacticalMarkup(W / vw, n => artMap[n] || o.art(n), { exporting: true, view: [vx, vy, vx + vw, vy + vh] });
        S.prio = prevPrio;
        const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
        const faces = await inlineFonts(font);
        const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${vx} ${vy} ${vw} ${vh}">
          <style>${faces}text{font-family:${font.replace(/"/g, "'")};}.cp-flag rect{fill:var(--g);stroke:#fff;stroke-width:1.2}.cp-flag text{fill:#fff;font-weight:800;text-anchor:middle}.cp-range{fill:#2563EB;fill-opacity:.14;stroke:#60A5FA;stroke-opacity:.6;stroke-width:1.5}</style>
          ${TOWN}${BLANK}${WRECK}${inner}</svg>`;
        const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
        const svgUrl = URL.createObjectURL(svgBlob);
        const img = await new Promise((done, bad) => {
          const elImg = new Image();
          elImg.onload = () => done(elImg);
          elImg.onerror = () => bad(new Error('img'));
          elImg.src = svgUrl;
        });
        if (img.decode) await img.decode().catch(() => {}); // some browsers draw before the pictures and fonts inside are ready
        URL.revokeObjectURL(svgUrl);
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#111C27';
        ctx.fillRect(0, 0, W, H);
        ctx.drawImage(img, 0, 0, W, H);
        /* Crisp Core Priority legend pill & battle date overlay in the exported Discord graphic */
        const pad = 28;
        ctx.save();
        ctx.font = `700 22px ${font}`;
        const items = [
          { c: '#22C55E', t: T`Closest` },
          { c: '#EAB308', t: T`2nd` },
          { c: '#EF4444', t: T`Outer` }
        ];
        const leadTxt = `${T`Core priority`}:`;
        let legW = 24 + ctx.measureText(leadTxt).width + 18;
        items.forEach(it => { legW += 30 + ctx.measureText(it.t).width + 24; });
        const legH = 54;
        const rRect = (rx, ry, rw, rh, rad) => {
          ctx.beginPath();
          ctx.moveTo(rx + rad, ry); ctx.lineTo(rx + rw - rad, ry); ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rad);
          ctx.lineTo(rx + rw, ry + rh - rad); ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rad, ry + rh);
          ctx.lineTo(rx + rad, ry + rh); ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rad);
          ctx.lineTo(rx, ry + rad); ctx.quadraticCurveTo(rx, ry, rx + rad, ry); ctx.closePath();
        };
        rRect(pad, pad, legW, legH, 14);
        ctx.fillStyle = 'rgba(15, 25, 36, 0.86)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 179, 206, 0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
        let cx = pad + 22;
        const cy = pad + legH / 2 + 8;
        ctx.fillStyle = '#E2E8F0';
        ctx.fillText(leadTxt, cx, cy);
        cx += ctx.measureText(leadTxt).width + 18;
        items.forEach(it => {
          rRect(cx, pad + 18, 22, 18, 6);
          ctx.fillStyle = it.c;
          ctx.fill();
          cx += 30;
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText(it.t, cx, cy);
          cx += ctx.measureText(it.t).width + 22;
        });
        if (o.battle) {
          const titleTxt = `${T`Sunfire Castle`} · ${o.battle}`;
          ctx.font = `700 22px ${font}`;
          const tw = ctx.measureText(titleTxt).width + 40;
          rRect(W - pad - tw, pad, tw, legH, 14);
          ctx.fillStyle = 'rgba(15, 25, 36, 0.86)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(148, 179, 206, 0.35)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText(titleTxt, W - pad - tw + 20, cy);
        }
        ctx.restore();
        const pngBlob = await new Promise(done => canvas.toBlob(done, 'image/png'));
        if (!pngBlob) throw new Error('blob');
        const saveFile = () => {
          const dl = document.createElement('a');
          dl.href = URL.createObjectURL(pngBlob);
          dl.download = `svs-castle-map${o.battle ? `-${String(o.battle).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}` : ''}.png`;
          document.body.appendChild(dl);
          dl.click();
          dl.remove();
          setTimeout(() => URL.revokeObjectURL(dl.href), 2000);
        };
        if (mode === 'copy' && navigator.clipboard && window.ClipboardItem) {
          try {
            await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': pngBlob })]);
            S.exporting = 'copied';
            S.say = '';
            tools(); now();
            setTimeout(() => { if (S.exporting === 'copied') { S.exporting = ''; tools(); } }, 2600);
            return;
          } catch (e) {
            saveFile();
            S.exporting = '';
            S.say = { text: T`Your browser saved the PNG instead of copying it.` };
            tools(); now();
            return;
          }
        }
        saveFile();
        S.exporting = '';
        tools();
      } catch (e) {
        S.exporting = '';
        S.say = { bad: true, text: T`Could not create the map image.` };
        tools(); now();
      }
    }
    /* ---------- March times ---------- */
    const ANIM = 10; // the simulation runs ten times as fast as the game
    /* The ways of the rallies, and where each one is while the simulation runs */
    function paths() {
      const g = svg.querySelector('.cp-run');
      const k = scale();
      const t = S.run ? S.run.t : -1;
      const show = S.run ? S.run.plan : plan().filter(r => r.id === S.sel);
      g.innerHTML = show.map(r => {
        const X = sx(r.at[0] + 1, r.at[1] + 1);
        const Y = py(r.at[0] + 1, r.at[1] + 1);
        const done = (t - r.start) / r.sec;
        const left = 1 - Math.min(1, done);
        return `<g style="--g:${groupOf(by.get(r.id)).color}"><path d="M${X} ${Y}L0 0" stroke-width="${2.5 / k}" stroke-dasharray="${6 / k} ${4 / k}"/>${done > 0 && left ? `<circle cx="${X * left}" cy="${Y * left}" r="${8 / k}" stroke-width="${2 / k}"/>` : ''}</g>`;
      }).join('');
    }
    function stop() { if (!S.run) return; cancelAnimationFrame(S.run.frame); S.run = null; paths(); marches(); }
    function play() {
      const list = plan();
      const end = Math.max(...list.map(r => r.land));
      S.run = { plan: list, t: 0, frame: 0 };
      marches();
      const t0 = performance.now();
      const step = at => {
        if (!S.run) return;
        if (!el.isConnected) { S.run = null; return; }
        S.run.t = Math.max(0, (at - t0) / 1000 * ANIM);
        if (S.run.t > end + ANIM) { stop(); return; }
        paths(); clock();
        S.run.frame = requestAnimationFrame(step);
      };
      S.run.frame = requestAnimationFrame(step);
      if (q('.cp-stage').getBoundingClientRect().bottom < 200) q('.cp-map').scrollIntoView({ block: 'start' });
    }
    function clock() {
      const { t, plan: list } = S.run;
      q('.cp-clock').textContent = T`${Math.floor(Math.min(t, Math.max(...list.map(r => r.land))))} s`;
      list.forEach(r => { const li = q(`[data-rally="${CSS.escape(r.id)}"]`); if (li) li.classList.toggle('in', t >= r.land); });
    }
    const petText = n => (n ? T`Lv.${n} · +${LEOPARD[n]}%` : T`No pet buff`);
    /* The two numbers that a march time needs. Left alone, the march speed follows the alliance's, and both follow the ones for everybody. */
    function speedFields(id) {
      const own = S.speeds[id] || {};
      const off = o.edit ? '' : 'disabled';
      return `<label class="f">${T`March speed, %`}<input data-speed="${esc(id)}" inputmode="decimal" maxlength="5" placeholder="${speedOf({ ...S, speeds: {} }, id, playsFor(id)).bonus}" value="${own.bonus === undefined ? '' : own.bonus}" ${off}></label>
        <label class="f">${T`Snow Leopard skill`}<select data-pet="${esc(id)}" ${off}><option value="">${T`Default ${LEOPARD[S.base.pet]}%`}</option>${LEOPARD.map((_, n) => n).reverse().map(n => `<option value="${n}" ${own.pet === n ? 'selected' : ''}>${petText(n)}</option>`).join('')}</select></label>`;
    }
    /* One march speed for each alliance. Nothing typed in: the one for everybody counts. */
    function allySpeeds() {
      if (o.oldSpeeds) return o.edit ? `<fieldset class="cp-base cp-ally"><legend>${T`March speed of each alliance, %`}</legend><p class="note">${o.oldSpeeds}</p></fieldset>` : '';
      const tags = sides.filter(a => /^[A-Z0-9]{3}$/.test(a) && (o.edit || S.allySpeeds[a])); // Code.gs takes no other ones
      if (!tags.length) return '';
      const value = a => (S.allySpeeds[a] ? S.allySpeeds[a].bonus : '');
      const own = order.filter(p => (S.speeds[p.id] || {}).bonus !== undefined && S.speeds[p.id].bonus !== (S.allySpeeds[playsFor(p.id)] || S.base).bonus && (p.lead || placed(p.id)));
      return `<fieldset class="cp-base cp-ally"><legend>${T`March speed of each alliance, %`}</legend>${tags.map(a => `<label class="f" style="--g:${colorOf(a)}"><span><bdi>${esc(a)}</bdi></span><input data-ally="${esc(a)}" aria-label="${T`March speed of ${esc(a)}, %`}" inputmode="decimal" maxlength="5" placeholder="${S.base.bonus}" value="${value(a)}" ${o.edit ? '' : 'disabled'}></label>`).join('')}
        <p class="muted">${T`Counts for everyone who plays for that alliance in this battle. An empty field takes the default for everybody, and a player's own number comes first.`}${own.length ? ` <b>${T`With another number of their own: ${own.map(p => `<bdi>${esc(p.name)}</bdi>`).join(', ')}.`}</b>` : ''}</p></fieldset>`;
    }
    const two = r => `<div class="cp-two"><span class="${S.pet ? '' : 'on'}"><small>${T`Buff off`}</small><b>${T`${r.off} s`}</b></span><span class="${S.pet ? 'on' : ''}"><small>${T`Buff on`}</small><b>${T`${r.on} s`}</b></span></div>`;
    const seg = (act, now_, label, list) => `<div class="seg" role="group" aria-label="${label}">${list.map(([v, t]) => `<button type="button" data-cp="${act}" data-v="${v}" aria-pressed="${now_ === v}">${t}</button>`).join('')}</div>`;
    function marches() {
      const list = plan();
      const missing = o.players.filter(p => p.lead && !placed(p.id)).length;
      const off = o.edit ? '' : 'disabled';
      const when = (r, i) => { const gap = S.mode === 'land' ? r.start : r.land - list[0].land; return gap ? (S.mode === 'land' ? T`Starts ${gap} s later` : T`Lands ${gap} s later`) : S.mode === 'land' ? T`Starts first` : i ? T`Same time` : T`Lands first`; };
      q('.cp-march').innerHTML = `<h3>${T`March times of the rallies`}</h3>
        <div class="cp-opts"><div><span class="cp-lab">${T`Snow Leopard buff`}</span>${seg('pet', S.pet ? '1' : '', T`Snow Leopard buff`, [['', T`Off`], ['1', T`On`]])}</div><div><span class="cp-lab">${T`Rallies`}</span>${seg('mode', S.mode, T`Rallies`, [['land', T`Land together`], ['start', T`Leave together`]])}</div>
        ${list.length ? `<div class="cp-play">${S.run ? btn('halt', T`Stop`) + '<b class="cp-clock" aria-hidden="true">0 s</b>' : btn('play', T`Play on the map`)}<small class="muted">${T`${ANIM} times as fast`}</small></div>` : ''}</div>
        ${allySpeeds()}<fieldset class="cp-base"><legend>${T`Default for everybody`}</legend><label class="f">${T`March speed, %`}<input data-base="bonus" inputmode="decimal" maxlength="5" value="${S.base.bonus}" ${off}></label><label class="f">${T`Snow Leopard skill`}<select data-base="pet" ${off}>${LEOPARD.map((_, n) => n).reverse().map(n => `<option value="${n}" ${S.base.pet === n ? 'selected' : ''}>${petText(n)}</option>`).join('')}</select></label></fieldset>
        ${list.length ? `<ol class="cp-rallies">${list.map((r, i) => { const p = by.get(r.id); const g = groupOf(p); return `<li data-rally="${esc(r.id)}" class="${r.id === S.sel ? 'on' : ''}" style="--g:${g.color}"><button type="button" class="cp-lead" data-cp="see" data-id="${esc(r.id)}"><b dir="auto">${esc(p.name)}</b><small>${esc(g.name)} · X:${r.at[0]} Y:${r.at[1]}</small></button><b class="cp-when">${when(r, i)}</b><div class="cp-nums">${speedFields(r.id)}${two(r)}</div></li>`; }).join('')}</ol>` : `<p class="muted">${T`Put a rally lead on the map to see the march time.`}</p>`}
        ${missing ? `<p class="muted">${T`Rally leads without a spot: ${missing}`}</p>` : ''}
        <p class="muted">${T`Estimates to Sunfire Castle, not to the turrets. "March speed" is the lead's Troops March Speed bonus without the pet. The pet buff lasts 2 hours, then needs 20 hours. When the game shows another time, go by the game.`}</p>`;
    }
    const btn = (act, text, more = '', cls = '') => `<button type="button" class="btn ${cls}" data-cp="${act}" ${more}>${text}</button>`;
    function tools() {
      const n = Object.keys(S.spots).length;
      const key = o.players.filter(p => groupOf(p).name);
      const tac = S.style === 'tactical';
      const busy = S.exporting === 'busy';
      q('.cp-count').textContent = !o.whole ? T`Players on the map: ${n}` : !key.length ? empty() : T`${key.filter(p => placed(p.id)).length} of ${key.length} leads and joiners on the map`;
      q('.cp-tools').innerHTML = `${seg('style', S.style, T`Map style`, [['planner', T`Planner`], ['tactical', T`Tactical`]])}${o.edit ? btn('undo', T`Undo`, S.undo ? '' : 'disabled') + btn('clear', T`Clear`, `${n ? '' : 'disabled'} title="${T`Take everyone off the map`}"`) : ''}`;
      q('.cp-viewbar').innerHTML = `<div class="cp-vgrp">
          ${seg('frame', S.frame, T`Map view`, [['whole', T`Whole map`], ['ours', T`Our side`]])}
          <button type="button" class="cp-tog" data-cp="prio" aria-pressed="${S.prio}">${T`Core priority`}</button>
          ${tac ? `<button type="button" class="cp-tog" data-cp="coords" aria-pressed="${S.coords}">${T`Show coordinates`}</button>` : ''}
        </div>
        <div class="cp-vgrp">
          ${btn('pngCopy', busy ? T`Preparing image…` : S.exporting === 'copied' ? T`Image copied ✓` : T`Copy map image`, busy ? 'disabled' : '', 'main')}
          ${btn('pngSave', T`Download PNG`, busy ? 'disabled' : '')}
        </div>`;
      const warns = coreWarnings();
      q('.cp-warns').innerHTML = warns.length
        ? `<div class="cp-warnlist" role="status">${warns.map(w => `<div class="cp-warnitem">${T`Availability warning: ${esc(w.p.name)} is marked ${esc(w.av)} on a closest core spot.`}</div>`).join('')}</div>`
        : '';
      const prioKey = `<li class="cp-pkey"><span>${T`Core priority`}:</span><span class="cp-pitem"><span class="cp-pdot g" aria-hidden="true"></span><b>${T`Closest`}</b></span><span class="cp-pitem"><span class="cp-pdot y" aria-hidden="true"></span><b>${T`2nd`}</b></span><span class="cp-pitem"><span class="cp-pdot r" aria-hidden="true"></span><b>${T`Outer`}</b></span></li>`;
      q('.cp-key').innerHTML = tac
        ? prioKey
        : `<li><svg viewBox="0 0 24 24"><path d="M1 12h22" stroke="#B3261E" stroke-width="2.500" stroke-dasharray="6 4"/></svg>${T`Edge of the red Alert Zone. Spots outside it are two extra rows.`}</li><li><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="#fff" stroke="#0F766E" stroke-width="2"/></svg>${T`Free spot`}</li><li><svg viewBox="0 0 24 24"><text x="12" y="18" text-anchor="middle" font-size="18">★</text></svg>${T`Rally lead`}</li><li><svg viewBox="0 0 24 24" class="cp-lv fc"><circle cx="12" cy="12" r="10"/><text x="12" y="16.500" text-anchor="middle" font-size="13" font-weight="700">7</text></svg>${T`Fire Crystal level`}</li><li><svg viewBox="0 0 24 24" class="cp-lv"><circle cx="12" cy="12" r="10"/><text x="12" y="16.500" text-anchor="middle" font-size="12" font-weight="700">IV</text></svg>${T`Frost Sphere, which hides the city`}</li><li><svg viewBox="0 0 66 62"><use href="#cp-wreck"/></svg>${T`Wreckage site: spots on it are blocked, to be confirmed in the game`}</li>${S.prio ? prioKey : ''}`;
      q('.cp-rng').innerHTML = `<div class="row"><span class="cp-lab">${T`Show sphere range`}</span><div class="seg" role="group" aria-label="${T`Show sphere range`}">${[['sel', T`Selected`], ['all', T`All`], ['', T`Off`]].map(([v, t]) => `<button type="button" data-cp="range" data-v="${v}" aria-pressed="${S.range === v}">${t}</button>`).join('')}</div></div>`;
    }
    let full = ''; // the quarter that was just refused one more alliance
    function quarters() {
      const no = full;
      full = '';
      const spots = q => SLOTS.filter(([x, y]) => ours(x, y) === q && !place(x, y).out);
      const count = z => { const all = spots(z); const free = all.filter(([x, y]) => !blocked(x, y, S.spots)).length; const here = Object.values(S.spots).filter(s => ours(...s) === z).length; return T`${here} reserved, ${free} free in the Alert Zone`; };
      const text = z => (S.quads[z] === ENEMY ? T`Held by the other state` : sidesOf(S.quads[z]).length ? count(z) : T`No side chosen`);
      const chip = (z, v, t, act = 'side') => { const has = act === 'side' ? S.quads[z] : S.holds[z]; const on = v === ENEMY ? has === ENEMY : sidesOf(has).includes(v); return `<button type="button" class="cp-side" style="--g:${v === ENEMY ? '#991B1B' : colorOf(v)}" data-cp="${act}" data-id="${z}" data-v="${esc(v)}" aria-pressed="${on}">${t}</button>`; };
      const who = z => `<b>${S.quads[z] === ENEMY ? esc(foe()) : esc(sidesOf(S.quads[z]).join(' • ')) || T`Open`}</b>`;
      const foeText = S.enemy ? T`Enemy (${esc(S.enemy)})` : T`Enemy state`;
      const BUILDING = { C: T`Sunfire Castle`, N: T`North turret`, E: T`East turret`, S: T`South turret`, W: T`West turret` };
      const held = i => `<div class="cp-hold" role="group" aria-label="${BUILDING[i]}"><span class="cp-lab">${BUILDING[i]}</span>${o.edit ? `<div class="cp-sides">${sides.map(a => chip(i, a, esc(a), 'hold')).join('')}${chip(i, ENEMY, foeText, 'hold')}</div>` : `<b>${S.holds[i] === ENEMY ? esc(foe()) : esc(sidesOf(S.holds[i]).join(' • ')) || '–'}</b>`}</div>`;
      const holds = o.old ? (o.edit ? `<h3>${T`Who takes the castle and the turrets`}</h3><p class="note">${o.old}</p>` : '')
        : o.edit || Object.values(S.holds).some(Boolean) ? `<h3>${T`Who takes the castle and the turrets`}</h3>${o.edit ? `<p class="muted">${T`Tap an alliance, and its tag appears on the map. Tap it again to take it off.`}</p>` : ''}<div class="cp-holds">${Object.keys(BUILDING).map(held).join('')}</div>` : '';
      const pick = z => `<div class="cp-q" style="--g:${tint(z)}" role="group" aria-label="${QNAME[z]}"><span class="cp-lab">${QNAME[z]}</span>${who(z)}${o.edit ? `<div class="cp-sides">${sides.map(a => chip(z, a, esc(a))).join('')}${chip(z, ENEMY, foeText)}</div>` : ''}<small>${no === z ? `<b class="cp-warn" role="alert">${T`Tap up to 3 alliances for each quadrant.`}</b>` : text(z)}</small></div>`;
      q('.cp-quads').innerHTML = `<h3>${T`Who takes which quadrant`}</h3>${o.edit ? `<p class="muted">${T`Tap up to 3 alliances for each quadrant.`}</p>` : ''}<div class="cp-four">${QUADS.map(pick).join('')}</div><label class="f">${T`Enemy state number`}<input data-enemy inputmode="numeric" maxlength="6" value="${esc(S.enemy)}" ${o.edit ? '' : 'disabled'}></label>
        ${o.edit ? `<p class="muted">${T`Place the rally leads and joiners. Everybody else takes any free spot in their alliance's quadrant, so they don't need a place here.`}</p>` : ''}${holds}`;
    }
    /* The line above the map: what just happened, or what a tap does next */
    function say() {
      const p = by.get(S.sel);
      const text = S.say ? `<span class="${S.say.bad ? 'bad' : 'good'}">${S.say.text}</span>` : armed() ? `<span>${T`Tap a spot for ${esc(p.name)}.`} ${T`The numbers are the seconds to the castle, with the Snow Leopard buff ${S.pet ? T`on` : T`off`}.`}</span>` : `<span class="muted">${o.edit ? T`Tap a free spot to put a player there. Tap a city to change it, or drag it to another spot.` : T`Tap a city to see its details.`}</span>`;
      q('.cp-say').innerHTML = text + (armed() ? btn('close', T`Cancel`) : '');
    }
    /* The pop-up at a spot: the details of the player who is there, or the choice of a player for it */
    function now() {
      say();
      const pop = q('.cp-now');
      const top = pop.scrollTop;
      const p = by.get(S.sel);
      const show = S.spot || (p && placed(p.id) && !S.moving);
      pop.hidden = !show;
      if (!show) { pop.innerHTML = ''; return; }
      if (S.spot) chooser(pop); else details(pop, p);
      pop.scrollTop = top;
      beside();
    }
    /* On a wide map the pop-up stands beside its spot. On a phone it comes up from below (castle.css). */
    function beside() {
      const pop = q('.cp-now');
      const spot = S.spot || S.spots[S.sel];
      if (pop.hidden || !spot) return;
      const { w, h } = size();
      const W = svg.clientWidth;
      if (getComputedStyle(pop).position === 'fixed') { pop.style.left = pop.style.top = ''; return; }
      const k = scale();
      const X = (sx(spot[0] + 1, spot[1] + 1) - S.cx + w) * k;
      const Y = (py(spot[0] + 1, spot[1] + 1) - S.cy + h) * k;
      const gap = 26 * k + 8;
      const left = X + gap + pop.offsetWidth <= W ? X + gap : X - gap - pop.offsetWidth;
      pop.style.left = `${Math.max(8, Math.min(W - pop.offsetWidth - 8, left))}px`;
      pop.style.top = `${Math.max(8, Math.min(svg.clientHeight - pop.offsetHeight - 8, Y - 90))}px`;
    }
    /* Brings the spot into sight, above the pop-up of a phone */
    function reveal() {
      const pop = q('.cp-now');
      const mark = svg.querySelector('.cp-here, .cp-city.on');
      if (pop.hidden || !mark) return;
      const r = mark.getBoundingClientRect();
      const end = getComputedStyle(pop).position === 'fixed' ? innerHeight - pop.offsetHeight : innerHeight;
      if (r.top < 0 || r.bottom > end - 8) scrollBy({ top: r.top + r.height / 2 - end / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      const find = pop.querySelector('[data-who]');
      if (find && getComputedStyle(pop).position !== 'fixed' && matchMedia('(pointer: fine)').matches) find.focus({ preventScroll: true });
    }
    const there = () => Object.keys(S.spots).find(id => S.spot && S.spots[id][0] === S.spot[0] && S.spots[id][1] === S.spot[1]) || '';
    const sideText = (x, y) => [...new Set(quads(x, y).map(z => (S.quads[z] === ENEMY ? foe() : sidesOf(S.quads[z]).join(' • ') || T`Open`)))].join(' / ');
    function chooser(pop) {
      const [x, y] = S.spot;
      const old = there();
      pop.setAttribute('aria-label', T`Choose a player for this spot`);
      pop.innerHTML = `<div class="cp-top"><div><b class="cp-nm">X:${x} Y:${y}</b><span>${esc(sideText(x, y))} · ${placeText(x, y)}</span>${old ? `<span>${T`Now here: ${esc(name(old))}`}</span>` : ''}</div><button type="button" class="cp-x" data-cp="close" aria-label="${T`Close`}">✕</button></div>
        <input type="search" data-who value="${esc(S.who)}" placeholder="${T`Find a name or a tag`}" aria-label="${T`Find a name or a tag`}"><div class="cp-choice">${choice()}</div>`;
    }
    /* Who can go to the spot: first the ones without a spot whose alliance has this quadrant */
    function choice() {
      const [x, y] = S.spot;
      const old = there();
      const all = order.filter(p => p.id !== old && (!S.who || `${p.name} ${p.tag} ${p.group}`.toLowerCase().includes(S.who.toLowerCase())));
      const key = all.filter(p => groupOf(p).name && !placed(p.id));
      const mine = key.filter(p => home(p.id).length && athome(p.id, x, y));
      const parts = [[T`Not placed yet`, mine], [mine.length ? T`Not placed yet, other quadrants` : T`Not placed yet`, key.filter(p => !mine.includes(p))], [T`Already placed`, all.filter(p => placed(p.id))], [T`Not in a rally`, all.filter(p => !groupOf(p).name && !placed(p.id))]];
      const row = p => `<li style="--g:${groupOf(p).color}"><button type="button" class="cp-row" data-cp="give" data-id="${esc(p.id)}">${globe(level(p.id), fc(p.id), '', noFc(p.id))}<span><b dir="auto">${esc(p.name)}</b><small>${role(p)} ${esc(p.tag)}${fcText(p) ? ` · ${fcText(p)}` : ''}${groupOf(p).name ? ` · ${esc(groupOf(p).name)}` : ''}</small></span><em>${placed(p.id) ? `X:${S.spots[p.id][0]}<br>Y:${S.spots[p.id][1]}` : p.lead ? T`${seconds(p.id, x, y)} s` : ''}</em></button></li>`;
      return parts.filter(([, l]) => l.length).map(([t, l]) => `<h4>${t} (${l.length})</h4><ul>${l.map(row).join('')}</ul>`).join('') || `<p class="muted">${T`No player with this name.`}</p>`;
    }
    function details(pop, p) {
      const g = groupOf(p);
      const n = level(p.id);
      const at = S.spots[p.id];
      pop.setAttribute('aria-label', p.name);
      const head = `<div class="cp-who">${globe(n, fc(p.id), 'big', noFc(p.id))}<div><b class="cp-nm" dir="auto">${esc(p.name)}</b><span class="cp-meta">${role(p)}<i class="me-tag">${esc(p.tag)}</i>${fcText(p) ? `<i class="cp-fc${fc(p.id) ? '' : ' none'}">${fcText(p)}</i>` : ''}${g.name ? `<i class="cp-g" style="--g:${g.color}">${esc(g.name)}</i>` : `<i class="muted">${T`Not in a rally`}</i>`}</span>
        <span><b>X:${at[0]} Y:${at[1]}</b> · ${placeText(...at)}</span>${!athome(p.id, ...at) ? `<span class="cp-warn">${T`This spot is outside the quadrant of ${esc(g.alliance)}.`}</span>` : ''}</div><button type="button" class="cp-x" data-cp="close" aria-label="${T`Close`}">✕</button></div>`;
      const times = `<div><h4>${T`March to the castle`}</h4>${two(rallies([{ id: p.id, at, ...speed(p.id) }], S.pet)[0])}</div>`;
      const fields = `<div class="cp-nums">${speedFields(p.id)}</div>`;
      const sp = SPHERE[n];
      const from = coveredBy(p.id);
      const own = sp ? `<p>${T`Own troops' Attack +${sp.troops}%. Range ${sp.range} tiles, defenders' Attack and Defense +${sp.guard}% in the own city.`} <b>${T`Covers ${inRange(p.id).length} allies here.`}</b></p>` : '';
      const got = from.length ? `<p>${T`Covered by ${esc(name(from[0]))} (Frost Sphere ${ROMAN[level(from[0])]}): +${SPHERE[level(from[0])].guard}%.`}</p>` : '';
      const pick = `<div><h4>${T`Frost Sphere`}</h4><div class="cp-levels" role="group" aria-label="${T`Frost Sphere level`}">${ROMAN.map((r, i) => `<button type="button" data-cp="level" data-v="${i}" aria-pressed="${n === i}" ${o.edit ? '' : 'disabled'}>${globe(i, fc(p.id), '', noFc(p.id))}<span>${r || T`None`}</span></button>`).join('')}</div>${own}${got}</div>`;
      const arrows = [['1,0', '↗', T`One tile to the upper right (X +1)`], ['-1,0', '↙', T`One tile to the lower left (X −1)`], ['0,1', '↖', T`One tile to the upper left (Y +1)`], ['0,-1', '↘', T`One tile to the lower right (Y −1)`]];
      const move = !o.edit ? '' : `<div class="row">${btn('move', T`Move`)}${btn('swap', T`Change player`)}${btn('off', T`Take off the map`, '', 'danger')}</div>`;
      const steps = !o.edit ? '' : `<div class="row"><span class="cp-lab">${T`Move by one tile`}</span><span class="cp-step" role="group" aria-label="${T`Move by one tile`}">${arrows.map(([v, a, t]) => `<button type="button" class="btn" data-cp="step" data-v="${v}" aria-label="${t}" title="${t}">${a}</button>`).join('')}</span></div>`;
      pop.innerHTML = `${head}${move}${times}${fields}${pick}${steps}`;
    }
    function rows() {
      const list = listed();
      return list.length ? list.map(p => `<li class="${S.sel === p.id ? 'on' : ''}" style="--g:${groupOf(p).color}"><button type="button" class="cp-row" data-cp="pick" data-id="${esc(p.id)}" aria-pressed="${S.sel === p.id}">${globe(level(p.id), fc(p.id), '', noFc(p.id))}<span><b dir="auto">${esc(p.name)}</b><small>${role(p)} ${esc(p.tag)}${fcText(p) ? ` · ${fcText(p)}` : ''} · ${esc(groupOf(p).name || T`Not in a rally`)}</small></span><em>${placed(p.id) ? `X:${S.spots[p.id][0]}<br>Y:${S.spots[p.id][1]}` : groupOf(p).name ? T`Place` : T`Any free spot`}</em></button>${o.edit ? `<select data-level="${esc(p.id)}" aria-label="${T`Frost Sphere level`}: ${esc(p.name)}">${ROMAN.map((r, i) => `<option value="${i}" ${level(p.id) === i ? 'selected' : ''}>${r || '–'}</option>`).join('')}</select>` : ''}</li>`).join('') : `<li class="cp-empty">${S.find ? T`No player with this name.` : o.players.some(p => groupOf(p).name) ? T`Every lead and joiner has a spot.` : empty()}</li>`;
    }
    function list() {
      const keep = q('.cp-list') ? q('.cp-list').scrollTop : 0;
      const count = f => o.players.filter(f).length;
      const open = count(p => groupOf(p).name && !placed(p.id));
      const choices = [...(o.whole ? [['open', T`Leads and joiners without a spot (${open})`]] : []), ['leads', T`Rally leads (${count(p => p.lead)})`], ['joiners', T`Joiners (${count(p => !p.lead && groupOf(p).name)})`], ['all', T`All players (${o.players.length})`], ...o.groups.map(g => [g.name, T`${esc(g.name)} (${count(p => p.group === g.name && placed(p.id))} of ${count(p => p.group === g.name)} placed)`]), ...(o.whole ? [['none', T`Everyone else, free spots (${count(p => !groupOf(p).name)})`]] : [])];
      q('.cp-pick').innerHTML = `<h3>${T`Players`}</h3><label class="f">${T`Show`}<select data-show>${choices.map(([v, t]) => `<option value="${esc(v)}" ${S.show === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <input type="search" data-find value="${esc(S.find)}" placeholder="${T`Find a name or a tag`}" aria-label="${T`Find a name or a tag`}"><div class="cp-cap"><span>${T`Player`}</span>${o.edit ? `<span>${T`Sphere`}</span>` : ''}</div><ul class="cp-list">${rows()}</ul>`;
      q('.cp-list').scrollTop = keep;
    }
    const words = z => { const v = S.quads[z]; const rows = inRows(v); return v === ENEMY ? `🔴 ${S.enemy || 'ENEMY'}` : sidesOf(v).length > 1 ? rows : `${markOf(v)} ${v || 'OPEN'}`.trim(); }; // one alliance has its emoji, several have no room for it
    const markOf = a => (a === ENEMY ? '🔴' : (o.signs || {})[a] || '');
    function copies() {
      const g = o.groups.filter(x => o.players.some(p => p.group === x.name && placed(p.id)));
      if (!g.some(x => x.name === S.copy)) S.copy = g[0] ? g[0].name : '';
      const x = g.find(y => y.name === S.copy);
      const mine = order.filter(p => p.group === S.copy && placed(p.id));
      const where = x ? QUADS.filter(z => x.alliance && sidesOf(S.quads[z]).includes(x.alliance)).map(z => QNAME[z].toUpperCase()).join(', ') : '';
      const out = x ? messages(`${markOf(x.alliance) || '📍'} ${x.name.toUpperCase()}${where ? ` - ${where}` : ''}`, mine.map(p => `${p.lead ? '👑' : '🔸'} ${p.name} X:${S.spots[p.id][0]} Y:${S.spots[p.id][1]}`)) : [];
      const plan = layout(Object.fromEntries(QUADS.map(z => [z, words(z)])), ['👑 Leads & joiners: your set spot', '✅ Others: any free spot in your', 'alliance quadrant']);
      const size = t => `<small class="muted">${T`${t.length} of 500 characters, ${t.split('\n').length - 1} of 10 line breaks`}</small>`;
      S.out = [plan.text, ...out.map(m => m.text)];
      const btnCopy = i => btn('copy', S.done === String(i) ? T`Copied ✓` : T`Copy`, `data-v="${i}"`, i ? '' : 'main');
      q('.cp-copy').innerHTML = `<h3>${T`Messages for the in-game chat`}</h3><div class="cp-msgs"><div><h4>${T`The quadrants`}</h4><div class="cp-bubble"><b>${esc(plan.head)}</b><div class="cp-compass${plan.tight ? ' tight' : ''}">${plan.rows.map(row => `<div>${row.map(([t, at, w, kind]) => `<span${kind === 'left' || kind === 'right' ? ' class="side"' : ''} style="left:${at / 576 * 100}%;width:${w / 576 * 100}%">${esc(t)}</span>`).join('')}</div>`).join('')}</div>${plan.tail.map(t => `<div>${esc(t)}</div>`).join('')}</div>${size(plan.text)}${btnCopy(0)}</div>
        <div class="cp-groups"><h4>${T`Spots of one group`}</h4>${g.length ? `<label class="f">${T`Group`}<select data-copy>${g.map(y => `<option ${y.name === S.copy ? 'selected' : ''}>${esc(y.name)}</option>`).join('')}</select></label>${out.map((m, i) => `<div class="cp-bubble" dir="auto">${esc(m.preview).replace(/\n/g, '<br>')}</div>${size(m.text)}${btnCopy(i + 1)}`).join('')}` : `<p class="muted">${T`Appears once players of a group are on the map.`}</p>`}</div></div>`;
    }
    function draw() { tools(); quarters(); map(); now(); marches(); list(); copies(); }

    /* ---------- Changes ---------- */
    function change(fn, text, sel) {
      stop();
      const before = fresh(kept());
      fn();
      const set = diff(before, kept());
      if (set.length) S.undo = { set: inverse(set), sel: S.sel };
      S.say = text ? { text } : ''; S.done = '';
      if (sel !== undefined) S.sel = sel;
      S.moving = false; S.spot = null;
      draw();
      if (o.changed && set.length) o.changed(set);
    }
    const refuse = b => { S.say = { bad: true, text: { castle: T`No city fits there: the castle and its turrets need this ground.`, rock: T`A wreckage site is in the way there.`, edge: T`That is outside this map.`, taken: T`${esc(name(b.id))} is already there.` }[b.why] }; map(); now(); };
    function put(id, x, y) {
      const b = blocked(x, y, S.spots, id);
      const was = S.spots[id];
      if (b && b.why === 'taken' && was && S.spots[b.id][0] === x && S.spots[b.id][1] === y) {
        const rest = { ...S.spots }; delete rest[b.id];
        if (!blocked(was[0], was[1], rest, id)) { change(() => { S.spots[b.id] = was; S.spots[id] = [x, y]; }, T`${esc(name(id))} and ${esc(name(b.id))} changed places.`); return; }
      }
      if (b) { refuse(b); return; }
      change(() => { S.spots[id] = [x, y]; }, landed(id, x, y), '');
    }
    const landed = (id, x, y) => T`${esc(name(id))} is at X:${x} Y:${y}.` + (athome(id, x, y) ? '' : ` <b class="bad">${T`That is outside the quadrant of ${esc(groupOf(by.get(id)).alliance)}.`}</b>`);
    /* A player from the pop-up goes to its spot. Whoever is there takes the other spot in return, or comes off the map. */
    function give(id) {
      const [x, y] = S.spot;
      const old = there();
      const was = S.spots[id];
      const next = { ...S.spots };
      delete next[id]; delete next[old];
      const b = blocked(x, y, next);
      if (b) { S.spot = null; refuse(b); return; }
      next[id] = [x, y];
      const back = old && was && !blocked(was[0], was[1], next);
      if (back) next[old] = was;
      change(() => { S.spots = next; }, back ? T`${esc(name(id))} and ${esc(name(old))} changed places.` : landed(id, x, y) + (old ? ` ${T`${esc(name(old))} is off the map.`}` : ''), '');
    }
    const show = () => { tools(); map(); now(); list(); if (!S.run) marches(); };
    const choose = id => { S.sel = id; S.spot = null; S.moving = false; S.say = ''; show(); if (id) reveal(); };
    /* A tap on the map where no city is */
    function open(x, y) {
      const b = blocked(x, y, S.spots);
      if (!o.edit || (b && b.why === 'edge')) { choose(''); return; }
      S.sel = ''; S.spot = null; S.moving = false; S.say = '';
      if (b) { refuse(b); return; }
      S.spot = [x, y]; S.who = '';
      q('.cp-now').scrollTop = 0;
      show(); reveal();
    }
    const fromList = id => { const on = S.sel === id; choose(on ? '' : id); if (!on && !placed(id)) q('.cp-map').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
    const acts = {
      in: () => zoomTo(ZOOM.find(z => z > S.zoom + .01) || S.zoom), out: () => zoomTo([...ZOOM].reverse().find(z => z < S.zoom - .01) || 1), fit: () => { applyFrame('whole'); tools(); },
      style: d => {
        const next = d.v === 'tactical' ? 'tactical' : 'planner';
        if (S.style === next) return;
        S.style = next;
        try { localStorage.setItem(STYLE_KEY, next); } catch (e) { /* private browsing */ }
        if (next === 'tactical') {
          S.prio = true;
          applyFrame('ours');
        } else {
          applyFrame('whole');
        }
        tools();
      },
      frame: d => { applyFrame(d.v === 'ours' ? 'ours' : 'whole'); tools(); },
      prio: () => { S.prio = !S.prio; tools(); map(); },
      coords: () => { S.coords = !S.coords; tools(); map(); },
      pngCopy: () => exportPng('copy'),
      pngSave: () => exportPng('download'),
      range: d => { S.range = d.v; tools(); map(); },
      pet: d => { stop(); S.pet = !!d.v; map(); now(); marches(); }, mode: d => { stop(); S.mode = d.v; marches(); }, play, halt: stop,
      see: d => fromList(d.id),
      pick: d => fromList(d.id),
      give: d => give(d.id),
      swap: () => { const at = S.spots[S.sel]; S.sel = ''; S.spot = at; S.who = ''; q('.cp-now').scrollTop = 0; show(); reveal(); },
      close: () => choose(''),
      move: () => { S.moving = true; S.say = ''; map(); now(); },
      off: () => change(() => { delete S.spots[S.sel]; }, T`${esc(name(S.sel))} is off the map.`, ''),
      step: d => { const [x, y] = d.v.split(',').map(Number); const at = S.spots[S.sel]; const b = blocked(at[0] + x, at[1] + y, S.spots, S.sel); if (b) refuse(b); else change(() => { S.spots[S.sel] = [at[0] + x, at[1] + y]; }, ''); },
      hold: d => change(() => { S.holds[d.id] = S.holds[d.id] === d.v ? '' : d.v; }, ''),
      side: d => { const v = toggle(S.quads[d.id], d.v); if (v === null) { full = d.id; quarters(); return; } change(() => { S.quads[d.id] = v; }, ''); if (S.frame === 'ours' && !S.manualZoom) applyFrame('ours'); },
      level: d => change(() => { if (+d.v) S.spheres[S.sel] = +d.v; else delete S.spheres[S.sel]; }, ''),
      undo: () => {
        const u = S.undo;
        if (!u) return;
        stop();
        const next = apply(kept(), u.set);
        S.undo = null; S.moving = false; S.spot = null;
        if (next.clash) { S.say = { bad: true, text: T`Somebody has changed this since, so it can't be undone here.` }; draw(); return; }
        Object.assign(S, next.state);
        S.sel = u.sel; S.say = { text: T`The last change is undone.` };
        draw();
        if (o.changed) o.changed(u.set);
      },
      clear: () => change(() => { S.spots = {}; }, T`The map is empty. Undo brings everyone back.`, ''),
      copy: d => navigator.clipboard.writeText(S.out[+d.v]).then(() => { S.done = d.v; copies(); }, () => { S.say = { bad: true, text: T`Your browser did not allow copying.` }; now(); })
    };
    el.addEventListener('click', e => { const b = e.target.closest('[data-cp]'); if (!b || b.disabled) return; const { cp, v, id } = b.dataset; acts[cp](b.dataset); const again = el.querySelector(`[data-cp="${cp}"]${v !== undefined ? `[data-v="${CSS.escape(v)}"]` : ''}${id !== undefined ? `[data-id="${CSS.escape(id)}"]` : ''}`); if (again && !el.contains(document.activeElement)) again.focus({ preventScroll: true }); });
    el.addEventListener('change', e => {
      const d = e.target.dataset;
      const again = s => { const f = q(s); if (f) f.focus({ preventScroll: true }); };
      const percent = t => { const n = parseFloat(String(t).replace(',', '.')); return n >= 0 && n <= 500 ? Math.round(n * 10) / 10 : undefined; }; // anything else counts as left empty
      const own = (id, key, v) => change(() => { const now_ = { ...S.speeds[id], [key]: v }; if (v === undefined) delete now_[key]; if (Object.keys(now_).length) S.speeds[id] = now_; else delete S.speeds[id]; }, '');
      const part = e.target.closest('.cp-now') ? '.cp-now' : '.cp-march';
      if ('speed' in d) { own(d.speed, 'bonus', percent(e.target.value)); again(`${part} [data-speed="${CSS.escape(d.speed)}"]`); return; }
      if ('pet' in d) { own(d.pet, 'pet', e.target.value === '' ? undefined : +e.target.value); again(`${part} [data-pet="${CSS.escape(d.pet)}"]`); return; }
      if ('ally' in d) { const v = percent(e.target.value); change(() => { if (v === undefined) delete S.allySpeeds[d.ally]; else S.allySpeeds[d.ally] = { bonus: v }; }, ''); again(`[data-ally="${CSS.escape(d.ally)}"]`); return; }
      if ('base' in d) { change(() => { S.base[d.base] = (d.base === 'pet' ? +e.target.value : percent(e.target.value)) || 0; }, ''); again(`[data-base="${d.base}"]`); return; }
      if ('enemy' in d) change(() => { S.enemy = e.target.value.trim(); }, ''); else if ('show' in d) { S.show = e.target.value; S.find = ''; list(); } else if ('copy' in d) { S.copy = e.target.value; S.done = ''; copies(); } else if ('level' in d) { const v = +e.target.value; change(() => { if (v) S.spheres[d.level] = v; else delete S.spheres[d.level]; }, ''); const again = el.querySelector(`[data-level="${CSS.escape(d.level)}"]`); if (again) again.focus({ preventScroll: true }); }
    });
    el.addEventListener('keydown', e => {
      if (e.key === 'Escape' && (S.spot || S.sel)) { choose(''); return; }
      if (e.key === 'Enter' && 'who' in e.target.dataset) { const first = q('.cp-choice [data-cp=give]'); if (first && S.who) give(first.dataset.id); }
    });
    el.addEventListener('input', e => { if ('who' in e.target.dataset) { S.who = e.target.value; q('.cp-choice').innerHTML = choice(); } });
    el.addEventListener('input', e => { if ('find' in e.target.dataset) { S.find = e.target.value; q('.cp-list').innerHTML = rows(); } });

    /* ---------- Fingers and the mouse on the map ---------- */
    const at = e => { const r = svg.getBoundingClientRect(); const { w, h } = size(); return [S.cx - w + (e.clientX - r.left) / r.width * 2 * w, S.cy - h + (e.clientY - r.top) / r.height * 2 * h]; };
    const tile = (X, Y) => { const y0 = Y / yScale(); return [(X - y0) / (2 * K) + MID, (-X - y0) / (2 * K) + MID]; };
    const near = (X, Y) => { const [x, y] = tile(X, Y); return [Math.floor(x / 2) * 2, Math.floor(y / 2) * 2]; }; // the usual spot under the finger
    const fingers = new Map();
    let drag = null;
    const ghost = (x, y, id) => { const g = q('.cp-ghost'); g.removeAttribute('hidden'); g.setAttribute('points', S.style === 'tactical' ? tbox(x, y, 2) : box(x, y, 2)); const b = blocked(x, y, S.spots, id); g.classList.toggle('bad', !!b && b.why !== 'taken'); };
    svg.addEventListener('pointerdown', e => {
      fingers.set(e.pointerId, e);
      if (fingers.size === 2) { const [a, b] = [...fingers.values()]; drag = { pinch: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), zoom: S.zoom }; return; }
      if (fingers.size > 2) return;
      const c = e.target.closest('[data-city]');
      const id = c && c.dataset.city;
      /* A mouse moves any city. A finger moves only the one that is selected, so that scrolling never moves somebody. */
      drag = { x: e.clientX, y: e.clientY, cx: S.cx, cy: S.cy, id, city: o.edit && id && (e.pointerType === 'mouse' || S.sel === id) ? id : '', far: false };
      if (drag.city && e.pointerType !== 'mouse') svg.style.touchAction = 'none';
    });
    svg.addEventListener('touchstart', e => { if (drag && drag.city && e.cancelable) e.preventDefault(); }, { passive: false });
    svg.addEventListener('pointermove', e => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, e);
      if (!drag) return;
      if (drag.pinch) {
        if (fingers.size < 2) return;
        const [a, b] = [...fingers.values()];
        zoomTo(drag.zoom * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / drag.pinch, ...at({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }));
        return;
      }
      if (!drag.far && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
      if (!drag.far) { drag.far = true; try { svg.setPointerCapture(e.pointerId); } catch (x) { /* the finger is gone */ } }
      if (drag.city) { drag.to = near(...at(e)); ghost(...drag.to, drag.city); return; }
      S.manualZoom = true;
      const k = scale();
      S.cx = drag.cx - (e.clientX - drag.x) / k; S.cy = drag.cy - (e.clientY - drag.y) / k; view();
    });
    const end = ok => e => {
      const had = fingers.delete(e.pointerId);
      const d = drag;
      if (!had || !d) return;
      if (d.pinch) { if (!fingers.size) drag = null; return; }
      drag = null; view();
      if (!ok) { map(); return; }
      if (d.far) { if (d.city && d.to) { S.sel = d.city; put(d.city, ...d.to); } return; }
      const aim = near(...at(e));
      if (armed() && d.id !== S.sel && (S.moving || !d.id)) { put(S.sel, ...aim); return; }
      if (d.id) choose(d.id === S.sel ? '' : d.id); else open(...aim);
    };
    svg.addEventListener('pointerup', end(true));
    svg.addEventListener('pointercancel', end(false));
    svg.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomTo(S.zoom * Math.exp(-e.deltaY / 200), ...at(e)); }, { passive: false });
    let seen = '';
    const ro = new ResizeObserver(() => {
      if (!svg.isConnected) return;
      const now_ = `${svg.clientWidth} ${svg.clientHeight}`;
      if (seen !== now_) {
        seen = now_;
        if (S.frame === 'ours' && !S.manualZoom) applyFrame('ours');
        else { view(); map(); }
      }
    });
    ro.observe(svg);
    syncStageClass();
    if (S.frame === 'ours') applyFrame('ours'); else view();
    draw();

    /* ---------- What others changed ----------
       Waits while a city is being dragged, a number typed or a list open. */
    let wait = null;
    let later = 0;
    let touched = 0;
    el.addEventListener('pointerdown', () => { touched = Date.now(); });
    const inHand = () => {
      const a = document.activeElement;
      return !!drag || fingers.size > 0 || (!!a && el.contains(a) && ((a.tagName === 'INPUT' && !('who' in a.dataset) && !('find' in a.dataset) && a.value !== a.defaultValue) || (a.tagName === 'SELECT' && Date.now() - touched < 8000)));
    };
    function settle() {
      clearTimeout(later);
      if (!wait) return;
      if (inHand()) { later = setTimeout(settle, 1000); return; }
      const n = wait;
      wait = null;
      const quiet = !n.note && !diff(kept(), n.state).length && same([o.players, o.groups, !!o.waits, o.battle], [n.players, n.groups, !!n.waits, n.battle]);
      if (quiet) return;
      const was = placed(S.sel);
      Object.assign(o, { players: n.players, groups: n.groups, tints: n.tints, waits: n.waits, battle: n.battle || o.battle, meId: n.meId || o.meId });
      Object.assign(S, fresh(n.state));
      arrangePlayers();
      if (!by.has(S.sel) || (was && !placed(S.sel))) { S.sel = ''; S.moving = false; }
      if (n.note) { S.say = { bad: true, text: n.note }; S.undo = null; }
      const a = document.activeElement;
      const mark = a && el.contains(a) && a.matches('[data-who], [data-find]') ? [('who' in a.dataset) ? '[data-who]' : '[data-find]', a.selectionStart, a.selectionEnd] : null;
      if (S.frame === 'ours' && !S.manualZoom) applyFrame('ours');
      draw();
      const again = mark && q(mark[0]);
      if (again) { again.focus({ preventScroll: true }); try { again.setSelectionRange(mark[1], mark[2]); } catch (e) { /* not for this kind of field */ } }
    }
    return { state: S, redraw: draw, update(n) { wait = { ...n, note: n.note || (wait && wait.note) }; settle(); } };
  }
  root.Castle = { rules, mount };
})(typeof window === 'undefined' ? globalThis : window);
