/* Reads the member's own game screens in their browser: Chief Profile, a piece of Chief Gear with its charms, a troop camp,
   the Bonus Overview, and the Stat Bonuses of a battle report.
   The words and where they stand come from the text reader (`ocr`); numbers get a clean, enlarged picture of their own.
   Whatever isn't clear comes back as null, for the member to fill in. How it works and its limits: docs/READER.md.
   A picture is { data, width, height } with four bytes a pixel. Sizes below are for a screen 920 wide. */
(function (root) {
  'use strict';
  const R = root.PollReader || require('./poll-reader.js');
  const Core = root.Core || require('./core.js');
  const { inkMap, letters, clamp } = R.build;

  /* Part of the picture as black text on white. `ink` says how much a point belongs to the text. */
  function clean(img, box, scale, ink) {
    const b = { x: Math.max(0, Math.round(box.x)), y: Math.max(0, Math.round(box.y)), w: Math.round(box.w), h: Math.round(box.h) };
    const m = inkMap(img, b, scale, ink);
    return page(m);
  }
  function page(m) {
    const pad = 20;
    const w = m.w + 2 * pad;
    const h = m.h + 2 * pad;
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 0; y < m.h; y += 1) for (let x = 0; x < m.w; x += 1) {
      const i = ((y + pad) * w + x + pad) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(255 * (1 - clamp(m.map[y * m.w + x])));
    }
    return { data, width: w, height: h };
  }
  const low = (d, i) => Math.min(d[i], d[i + 1], d[i + 2]);
  const white = d => i => clamp((low(d, i) - 170) / 70);
  const lilac = d => i => clamp((d[i] - 100) / 90);
  const yellow = d => i => (d[i + 1] > 190 ? clamp((Math.min(d[i], d[i + 1]) - d[i + 2] - 120) / 70) : 0);

  /* The number on a Fire Crystal badge, 1 to 10. The digit shapes and the text reader must not contradict each other. */
  async function badge(img, box, ocr, s, ref) {
    const m = inkMap(img, { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) }, 5 / s, white(img.data));
    const marks = letters(m, 60, 0.5).filter(g => g.y1 - g.y0 > 0.4 * m.h && g.x0 > 1 && g.x1 < m.w - 2);
    if (!marks.length || marks.length > 2) return null;
    /* Only the digits, without bright bits of the badge */
    const keep = new Set(marks.flatMap(g => [...g.ids]));
    const only = { ...m, map: m.map.map((v, i) => (keep.has(m.label[i]) || !m.label[i] ? v : 0)) };
    const ok = t => /^([1-9]|10)$/.test(t || '');
    const shape = R.build.number(m, marks, ref.level);
    const text = (await ocr(page(only), { mode: marks.length === 1 ? 'char' : 'line', chars: '0123456789' })).text.replace(/\s/g, '');
    if (ok(shape)) return ok(text) && text !== shape && text.length === shape.length ? null : +shape;
    return null;
  }
  const around = (x, y, w, h, s) => ({ x: x - w * s / 2, y: y - h * s / 2, w: w * s, h: h * s });

  /* ---- Chief Profile ---- */
  /* The ID and Kills lines stand at fixed distances, so either one gives the place of all others */
  function profileAt(img, lines, ocr, s) {
    const id = lines.find(l => /\bID\s?[:;.]?\s?\d{5}/.test(l.text)) || null;
    const kills = lines.find(l => /^\W*Kills/i.test(l.text));
    const y = id ? (id.y0 + id.y1) / 2 : kills ? (kills.y0 + kills.y1) / 2 - 102 * s : 0;
    if (!y) return null;
    const read = (box, ink, chars) => ocr(clean(img, { x: box[0] * s, y: y + box[1] * s, w: box[2] * s, h: box[3] * s }, 3 / s, ink), { mode: 'line', chars });
    return { id, y, read };
  }
  /* City power and Furnace */
  async function readNumbers(img, lines, ocr, s, ref) {
    const d = img.data;
    const place = profileAt(img, lines, ocr, s);
    if (!place) return null;
    const { y, read } = place;
    const out = { power: null, fc: null, level: null };
    const power = (await read([400, 32, 126, 44], white(d))).text.replace(/\s/g, '').match(/\d{1,3}\.\d[KMB]/);
    if (power) out.power = Core.powerFrom(power[0]);
    /* Furnace: the orange badge shows a Fire Crystal level, before that the game writes "Lv. 27" */
    let orange = 0;
    const bx = around(749 * s, y + 55 * s, 40, 40, s);
    for (let yy = Math.floor(bx.y); yy < bx.y + bx.h; yy += 1) for (let xx = Math.floor(bx.x); xx < bx.x + bx.w; xx += 1) { const i = (yy * img.width + xx) * 4; if (d[i] > 120 && d[i] - d[i + 2] > 60) orange += 1; }
    if (orange > 0.25 * bx.w * bx.h) out.fc = await badge(img, around(749 * s, y + 54 * s, 36, 34, s), ocr, s, ref);
    else {
      const lv = (await read([718, 32, 110, 44], white(d))).text.match(/(\d{1,2})\s*$/);
      if (lv && +lv[1] >= 1 && +lv[1] <= 30) out.level = +lv[1];
    }
    return out;
  }
  async function readProfile(img, lines, ocr, s, ref) {
    const d = img.data;
    const place = profileAt(img, lines, ocr, s);
    if (!place) return null;
    const { id, read } = place;
    const out = { kind: 'profile', id: null, name: '', tag: '', power: null, fc: null, level: null, gear: {} };
    const idText = (await read([357, -22, 260, 44], lilac(d))).text;
    const found = idText.match(/(\d{6,12})/);
    const other = id && id.text.match(/(\d{6,12})/);
    if (found && (!other || other[1] === found[1])) out.id = found[1];
    const who = Core.splitName((await read([362, -108, 410, 70], white(d))).text, []);
    out.tag = who.tag;
    out.name = who.name;
    Object.assign(out, await readNumbers(img, lines, ocr, s, ref));
    out.gear = await readGearRow(img, ocr, s);
    return out;
  }

  function yellowShare(img, cx, cy, r) {
    const d = img.data;
    let n = 0;
    let all = 0;
    for (let y = Math.ceil(cy - r); y <= cy + r; y += 1) for (let x = Math.ceil(cx - r); x <= cx + r; x += 1) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
      const i = (y * img.width + x) * 4;
      all += 1;
      if (d[i] > 200 && d[i + 1] > 140 && d[i] - d[i + 2] > 75 && d[i + 1] - d[i + 2] > 50) n += 1;
    }
    return n / all;
  }

  /* The six gear pictures around the chief. Only Mythic, with its orange frame, is known from real screens. */
  const PLACES = { helm: [152, 0], watch: [767, 0], coat: [92, 1], pants: [828, 1], ring: [152, 2], cane: [767, 2] };
  async function readGearRow(img, ocr, s) {
    const d = img.data;
    const frames = R.build.frames(img, [245, 156, 96], 34)
      /* The red dot and the T cut the frame's upper edge, so the lower edge gives the place */
      .filter(c => Math.abs(c.w / (132 * s) - 1) < 0.1 && c.h > 0.8 * c.w && c.h < 1.1 * c.w).map(c => ({ x: c.x, w: c.w, y: c.y + c.h - 131 * s }));
    const out = {};
    for (const [piece, [x]] of Object.entries(PLACES)) {
      const mine = frames.filter(c => Math.abs(c.x + c.w / 2 - x * s) < 12 * s).sort((a, b) => a.y - b.y);
      const twins = Object.values(PLACES).filter(p => p[0] === x).length;
      if (mine.length !== twins) continue; // one is hidden, so it isn't certain which one this is
      const c = mine[PLACES[piece][1] === 2 ? 1 : 0];
      const corner = { x: c.x + 5 * s, y: c.y + 9 * s, w: 40 * s, h: 29 * s };
      const m = inkMap(img, { x: Math.round(corner.x), y: Math.round(corner.y), w: Math.round(corner.w), h: Math.round(corner.h) }, 5 / s, yellow(d));
      const marks = letters(m, 120, 0.5);
      let tier = 0;
      if (marks.length) {
        const text = (await ocr(page(m), { mode: 'line', chars: 'T123456' })).text.replace(/\s/g, '');
        const wide = marks[marks.length - 1];
        const slim = (wide.x1 - wide.x0) / (wide.y1 - wide.y0) < 0.55;
        /* A slim 1 is easily read as a second T */
        tier = marks.length !== 2 ? null : text === 'T2' && !slim ? 2 : (text === 'T1' || text === 'TT') && slim ? 1 : null;
      }
      /* Up to three stars stand on fixed places at the lower left, the first one lowest */
      const lit = [110, 82, 54].map(off => yellowShare(img, c.x + 20 * s, c.y + off * s, 9 * s));
      const star = lit.findIndex(v => v < 0.25);
      const stars = star < 0 ? 3 : star;
      if (tier === null || lit.some((v, k) => (k < stars ? v < 0.5 : v > 0.25))) continue;
      out[piece] = `mythic-${tier}-${stars}`;
    }
    return out;
  }

  /* ---- One piece of gear with its charms ---- */
  async function readGear(img, lines, ocr, s, ref) {
    const d = img.data;
    const all = lines.map(l => l.text).join('\n');
    const out = { kind: 'gear', piece: null, choices: Core.PIECES.slice(), gear: null, charms: [null, null, null] };
    const type = (all.match(/\b(Infantry|Lancer|Marksman)\s+(?:Attack|Defense|Lethality|Health)/i) || [])[1];
    if (type) out.choices = Core.PIECES.filter(p => Core.PIECE[p].troop === type.toLowerCase());
    const named = Core.pieceByName(lines.map(l => l.text));
    if (named && out.choices.includes(named)) out.piece = named;
    /* The window stands at the left or the right, so everything in it is measured from its headings */
    const head = lines.find(l => /Charm\s?Stats/i.test(l.text));
    const word = (all.match(/(Uncommon|Rare|Epic|Mythic|Legendary)/i) || [])[1];
    if (!head) {
      const pct = lines.filter(l => PERCENT.test(l.text)).sort((a, b) => a.y0 - b.y0).map(percentOf);
      if (pct.length >= 2 && pct[0] === pct[1] && word) out.gear = Core.gearByPercent(pct[0], word.toLowerCase());
      return out;
    }
    const mid = (head.y0 + head.y1) / 2;
    /* Its two headings also give the size, for a picture cut to the window.
       A Legendary piece has a third row between them, Troops Deployment Capacity. */
    const other = lines.find(l => /Gear\s?Stats/i.test(l.text));
    const extra = /Deployment\s?Capacity/i.test(all) ? 35 : 0;
    const size = other ? (mid - (other.y0 + other.y1) / 2) / (182 + extra) : 0;
    const w = size > 0.6 * s && size < 2 * s && Math.abs(size / s - 1) > 0.04 ? size : s;
    const left = head.x1 - 251 * w;
    /* Two rows always show the same percentage. Both have to agree, or a second look at the picture has to. */
    const pair = async offs => {
      const rows = offs.map(off => ({ y: mid + off * w, line: lines.find(l => PERCENT.test(l.text) && Math.abs((l.y0 + l.y1) / 2 - mid - off * w) < 14 * w && l.x1 > left + 560 * w) }));
      if (rows.every(r => r.line) && percentOf(rows[0].line) === percentOf(rows[1].line)) return percentOf(rows[0].line);
      const ink = i => clamp((185 - (d[i] + d[i + 1] + d[i + 2]) / 3) / 60);
      const seen = [];
      for (const r of rows) seen.push(await sureNumber(img, null, { x: left + 515 * w, y: r.y - 17 * w, w: 155 * w, h: 34 * w }, ink, /^\+?\d{1,3}\.\d\d%+$/, ocr, w));
      return seen[0] !== null && seen[0] === seen[1] ? seen[0] : null;
    };
    const attack = await pair([-108 - extra, -73 - extra]);
    if (attack !== null) out.gear = Core.gearByPercent(attack, word && word.toLowerCase());
    const total = await pair([214, 249]);
    const seen = [];
    for (let k = 0; k < 3; k += 1) seen.push(await readCharm(img, { x: Math.round(left + (185 + 138 * k) * w), y: Math.round(mid + 126 * w), w: Math.round(82 * w), h: Math.round(42 * w) }, ocr, w, ref));
    /* Lethality and Health show what the three charms add together, and a misread level doesn't fit it. Where the readings differ,
       the total decides, but only if one choice fits. Without that proof, a level stays when the text reader and the digit shapes agree. */
    const fit = may => (total === null ? [] : may[0].flatMap(a => may[1].flatMap(b => may[2].map(c => [a, b, c]))).filter(list => Core.charmsFit(list, total)));
    let fits = fit(seen.map(c => c.may));
    /* The 1 of 10 to 18 is thin and can get lost, which leaves 2 for 12 */
    if (!fits.length) fits = fit(seen.map(c => [...new Set(c.may.flatMap(n => (n < 9 ? [n, n + 10] : [n])))]));
    if (fits.length === 1) [out.charms] = fits;
    else {
      out.unsure = true;
      const sure = seen.map(c => (c.sure ? c.may[0] : null));
      if (total === null || sure.includes(null)) out.charms = sure;
    }
    /* Below a window that stands high, the profile still shows the power and the Furnace */
    if (lines.some(l => /^\W*Kills/i.test(l.text))) {
      const below = await readNumbers(img, lines, ocr, s, ref);
      if (below) out.profile = below;
    }
    return out;
  }
  const PERCENT = /\d{1,3}\.\d\d\s?%/;
  const percentOf = l => +l.text.match(/(\d{1,3}\.\d\d)\s?%/)[1];
  /* "Lv. 4": white letters with a dark edge on pale blue. The letters are the light parts the edge closes in. */
  async function readCharm(img, box, ocr, s, ref) {
    const maybe = new Set();
    /* A compressed picture has gaps in the edge, and another limit may close them */
    for (const cutoff of [0.62, 0.72, 0.8, 0.52, 0.44]) {
      const c = await charmAt(img, box, ocr, s, cutoff, ref);
      if (c.text !== null && c.text === c.shape) return { may: [c.text], sure: true };
      [c.text, c.shape].filter(n => n !== null).forEach(n => maybe.add(n));
    }
    return { may: [...maybe], sure: false };
  }
  async function charmAt(img, box, ocr, s, cutoff, ref) {
    const none = { text: null, shape: null };
    const d = img.data;
    const k = 4 / s;
    const m = inkMap(img, box, k, i => clamp((low(d, i) - 60) / 190));
    const open = new Uint8Array(m.w * m.h);
    const stack = [];
    const light = p => m.map[p] > cutoff;
    const add = p => { if (!open[p] && light(p)) { open[p] = 1; stack.push(p); } };
    for (let x = 0; x < m.w; x += 1) { add(x); add((m.h - 1) * m.w + x); }
    for (let y = 0; y < m.h; y += 1) { add(y * m.w); add(y * m.w + m.w - 1); }
    while (stack.length) {
      const p = stack.pop();
      const x = p % m.w;
      if (x > 0) add(p - 1);
      if (x < m.w - 1) add(p + 1);
      if (p >= m.w) add(p - m.w);
      if (p < m.map.length - m.w) add(p + m.w);
    }
    for (let p = 0; p < m.map.length; p += 1) m.map[p] = open[p] ? 0 : clamp((m.map[p] - 0.55) / 0.35);
    const parts = letters(m, 30, 0.5);
    const tall = Math.max(0, ...parts.map(g => g.y1 - g.y0));
    /* L, v, the point, then one or two digits as tall as the L */
    const dotAt = parts.findIndex((g, i) => i > 0 && g.y1 - g.y0 < 0.35 * tall && g.x1 - g.x0 < 0.4 * tall);
    const digits = dotAt > 0 ? parts.slice(dotAt + 1).filter(g => g.y1 - g.y0 > 0.8 * tall) : [];
    if (digits.length < 1 || digits.length > 2) return none;
    const level = t => (/^(\d|1[0-8])$/.test(t || '') && t.length === digits.length ? +t : null);
    const shape = level(R.build.number(m, digits, ref.level));
    const from = Math.max(0, digits[0].x0 - 4);
    for (let y = 0; y < m.h; y += 1) for (let x = 0; x < from; x += 1) m.map[y * m.w + x] = 0;
    const look = async mode => (await ocr(page(m), { mode, chars: '0123456789' })).text.replace(/\s/g, '');
    const text = await look('line') || (digits.length === 1 ? await look('char') : '');
    return { text: level(text), shape };
  }

  /* ---- Troop camp ---- */
  async function readCamp(img, title, ocr, s, ref) {
    const m = title.text.match(/(\w+)\s+(Infantry|Lancer|Marksman)/i);
    const troop = { infantry: 'inf', lancer: 'lan', marksman: 'mrk' }[m[2].toLowerCase()];
    const tier = { apex: 10, helios: 11 }[m[1].toLowerCase()] || null;
    const y = (title.y0 + title.y1) / 2;
    const fc = await badge(img, around(55 * s, y + 109 * s, 54, 50, s), ocr, s, ref);
    return { kind: 'camp', troop, t: tier, fc };
  }

  /* ---- Troops Preview: every troop with its Fire Crystal level and number ---- */
  const TIERS = { rookie: 1, trained: 2, senior: 3, veteran: 4, hardy: 5, heroic: 6, brave: 7, elite: 8, supreme: 9, apex: 10, helios: 11, exalted: 12 };
  const TYPES = { infantry: 'inf', lancer: 'lan', marksman: 'mrk' };
  async function readPreview(img, lines, ocr, s, ref) {
    const d = img.data;
    const mid = l => (l.y0 + l.y1) / 2;
    /* The open tab is almost white, the other two are blue. City and Wilderness each show only a part. */
    const wild = lines.find(l => /Wilderness/i.test(l.text));
    const head = lines.find(l => /Total\s+Troops|March\s+Queue|Injured/i.test(l.text));
    const top = head ? mid(head) - 133 * s : wild ? mid(wild) - 38 * s : 0;
    const light = x => { let n = 0; for (let k = -40; k <= 40; k += 4) { const i = (Math.round(top) * img.width + Math.round((x + k) * s)) * 4; if (d[i] > 200) n += 1; } return n > 15; };
    const out = { kind: 'troops', tab: !top ? null : light(455) ? 'city' : light(750) ? 'wild' : light(170) ? 'all' : null, list: [], cut: false };
    /* The badge stands out over the edge of the portrait. Where only the list's pale blue shows, there is no Fire Crystal level. */
    const bare = (x, y) => { let n = 0; for (let k = -8; k <= 8; k += 1) { const i = (Math.round(y + k * s) * img.width + Math.round(x)) * 4; if (d[i] > 170 && d[i] < 225 && d[i + 2] > 235) n += 1; } return n > 15; };
    const level = async (x, y) => {
      if (bare(x + 14 * s, y)) return aligned ? 0 : null;
      for (const [n, by] of [[30, 0], [34, 0], [27, 0], [30, 2], [30, -2], [34, 2]]) { const v = await badge(img, around(x + by * s, y, n, n, s), ocr, s, ref); if (v) return v; }
      return null;
    };
    /* Two columns of cards, 161 apart. A dark name, and under it the number in blue. */
    const NAME = /([A-Za-z]+)\s+(Infantry|Lancer|Marksman)\b/i;
    const side = l => (l.x0 > 500 * s ? 1 : 0);
    /* The reader's boxes are sometimes a card too tall, so the name's own dark blue tells where it stands */
    const place = (y, c) => {
      const dark = yy => { let n = 0; for (let x = (c ? 606 : 198) * s; x < (c ? 780 : 370) * s; x += 1) { const i = (yy * img.width + Math.round(x)) * 4; if (d[i] < 85 && d[i + 2] < 140) n += 1; } return n > 6 * s; };
      const rows = [];
      for (let yy = Math.max(0, Math.round(y - 60 * s)); yy < Math.min(img.height, y + 60 * s); yy += 1) if (dark(yy)) { const b = rows[rows.length - 1]; if (b && yy - b[1] < 4) b[1] = yy; else rows.push([yy, yy]); }
      const fit = rows.filter(b => b[1] - b[0] > 14 * s && b[1] - b[0] < 40 * s).map(b => b[0] + 14 * s);
      return fit.sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0] || null;
    };
    const cells = new Map();
    const at = (y, c) => `${Math.round((y - first) / (161 * s))} ${c}`;
    const names = lines.filter(l => NAME.test(l.text) && mid(l) > top + 260 * s).map(l => ({ y: place(mid(l), side(l)) || mid(l), c: side(l), x: l.x0, text: l.text })).sort((a, b) => a.y - b.y);
    if (!names.length) return out;
    const first = names[0].y;
    /* Names that don't start where they should mean that the badges are elsewhere too, and an empty place proves nothing */
    const aligned = names.some(n => Math.abs(n.x - (n.c ? 604 : 196) * s) < 14 * s);
    names.forEach(({ y, c, text }) => { if (!cells.has(at(y, c))) cells.set(at(y, c), { y, c, name: text }); });
    const alone = async (y, c) => (await ocr(clean(img, { x: (c ? 596 : 188) * s, y: y - 20 * s, w: 280 * s, h: 40 * s }, 2 / s, i => clamp((150 - d[i]) / 70)), { mode: 'line' })).text;
    const tier = m => (m && TIERS[m[1].toLowerCase()]) || null;
    /* The text reader sometimes skips a card, so every other place in the grid is looked at once more, on its own */
    const last = Math.max(...names.map(n => n.y));
    for (let y = first - Math.floor((first - top - 280 * s) / (161 * s)) * 161 * s; y <= last + 170 * s && y + 60 * s < img.height; y += 161 * s) for (const c of [0, 1]) {
      if (cells.has(at(y, c)) || !place(y, c)) continue;
      const text = await alone(y, c);
      if (NAME.test(text)) cells.set(at(y, c), { y, c, name: text });
    }
    for (const { y, c, name } of [...cells.values()].sort((a, b) => Math.round((a.y - b.y) / (161 * s)) || a.c - b.c)) {
      /* Cut off at the edge of the picture */
      if (y + 60 * s > img.height) { out.cut = true; continue; }
      const m = name.match(NAME);
      const x = c ? 604 : 196;
      const line = lines.find(o => /\d/.test(o.text) && Math.abs(mid(o) - y - 38 * s) < 12 * s && side(o) === c);
      const n = await sureNumber(img, line, { x: (x - 4) * s, y: y + 20 * s, w: 270 * s, h: 38 * s }, i => clamp((190 - d[i]) / 90), /^\d{1,3}(,\d{3})*$/, ocr, s);
      const fc = await level((x - 24) * s, y - 18 * s);
      out.list.push({ k: TYPES[m[2].toLowerCase()], t: tier(m) || tier((await alone(y, c)).match(NAME)), fc, n });
    }
    return out;
  }

  /* ---- Rows of a label and a number: Bonus Overview, and Stat Bonuses in a battle report ---- */
  const TROOP = { troops: 'all', infantry: 'inf', lancer: 'lan', marksman: 'mrk' };
  const STAT = { attack: 'Atk', defense: 'Def', lethality: 'Let', health: 'Hea' };
  const POWER = { 'hero power': 'hero', 'chief gear power': 'gear', 'pet power': 'pet', 'tech power': 'tech' };
  /* A dropped digit still leaves a good-looking number. So the marks are counted, set apart from each other and read,
     and that has to agree with another reading and with the count. */
  async function sureNumber(img, line, box, ink, form, ocr, s) {
    const tidy = t => { const m = String(t || '').replace(/\s/g, '').match(form); return m ? m[0].replace(/[,%+]/g, '') : ''; };
    const seen = line ? [tidy(line.text)] : [];
    for (const k of [4, 3, 5]) {
      const m = inkMap(img, { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) }, k / s, ink);
      const marks = letters(m, 6, 0.5);
      const tall = Math.max(0, ...marks.map(g => g.y1 - g.y0));
      const digit = g => g.y1 - g.y0 > 0.8 * tall;
      const dot = form.source.includes('\\.') ? marks.findIndex(g => g.y1 - g.y0 < 0.4 * tall && g.y0 > m.h / 2 && g.x1 - g.x0 < 0.4 * tall) : marks.length;
      if (dot < 1) continue;
      const count = marks.slice(0, dot).filter(digit).length;
      const v = tidy((await ocr(page(apart(m, marks, Math.round(0.25 * tall))), { mode: 'line', chars: '0123456789.,%+' })).text);
      if (v.split('.')[0].length !== count) continue;
      if (seen.includes(v)) return +v;
      seen.push(v);
      const w = tidy((await ocr(page(m), { mode: 'line', chars: '0123456789.,%+' })).text);
      if (w === v) return +v;
    }
    return null;
  }
  function apart(m, marks, gap) {
    const w = m.w + gap * marks.length;
    const map = new Float32Array(w * m.h);
    marks.forEach((g, i) => { for (let y = 0; y < m.h; y += 1) for (let x = Math.max(0, g.x0 - 1); x <= Math.min(m.w - 1, g.x1 + 1); x += 1) if (!m.label[y * m.w + x] || g.ids.has(m.label[y * m.w + x])) map[y * w + x + i * gap] = Math.max(map[y * w + x + i * gap], m.map[y * m.w + x]); });
    return { map, w, h: m.h };
  }
  async function readRows(img, lines, ocr, s, report) {
    const d = img.data;
    const mid = l => (l.y0 + l.y1) / 2;
    const out = report ? { kind: 'report', report: {} } : { kind: 'bonus', stats: {}, powers: {} };
    const ink = report ? i => clamp((195 - low(d, i)) / 90) : i => clamp((185 - (d[i] + d[i + 1] + d[i + 2]) / 3) / 60);
    const box = report ? [128, 184] : [600, 240];
    const numbers = lines.filter(l => /\d/.test(l.text) && (report ? l.x1 < 330 * s : l.x0 > 560 * s));
    /* The reader often splits "Troops' Attack" in two */
    const words = lines.filter(l => (report ? l.x0 > 300 * s && l.x1 < 620 * s : l.x1 < 560 * s));
    const done = new Set();
    for (const w of words) {
      const text = words.filter(o => Math.abs(mid(o) - mid(w)) < 14 * s).sort((a, b) => a.x0 - b.x0).map(o => o.text).join(' ').replace(/[^A-Za-z ]/g, ' ').replace(/\s+/g, ' ').trim();
      const y = mid(w);
      const m = text.match(/^(Troops|Infantry|Lancer|Marksman) (Attack|Defense|Lethality|Health)$/i);
      const key = m ? TROOP[m[1].toLowerCase()] + STAT[m[2].toLowerCase()] : /^Deployment Capacity$/i.test(text) ? 'deploy' : POWER[text.toLowerCase()] || '';
      if (!key || done.has(key) || (report && (!m || key.startsWith('all')))) continue;
      done.add(key);
      /* A row cut by the window's edge isn't whole */
      if (y < (report ? 60 : 250) * s || y > img.height - 40 * s) continue;
      const near = numbers.filter(l => Math.abs(mid(l) - y) < 16 * s)[0];
      const form = report ? /^\+?\d{1,5}\.\d%$/ : m ? /^\d{1,4}\.\d\d%$/ : /^\d{1,3}(,\d{3})*$/;
      const v = await sureNumber(img, near, { x: box[0] * s, y: y - 23 * s, w: box[1] * s, h: 46 * s }, ink, form, ocr, s);
      if (v === null) { out.unclear = (out.unclear || 0) + 1; continue; }
      if (report) out.report[key] = v; else if (key in STATLESS) out.powers[key] = v / 1e6; else out.stats[key] = v;
    }
    return out;
  }
  const STATLESS = { hero: 1, gear: 1, pet: 1, tech: 1 };

  /* A tablet shows the game in the middle, between two blurred bars. All places are measured from the game's own edges, so the bars
     go. A bar is smooth, and ends in a straight line from top to bottom, equally far from both sides. Anything else stays as it is. */
  function withoutBars(img) {
    const { data: d, width: W, height: H } = img;
    if (W / H < 0.6) return img; // a phone's screen is narrower and has none
    const step = (x, y, n) => { const i = (y * W + x) * 4; const j = i + 4 * n; return Math.max(Math.abs(d[i] - d[j]), Math.abs(d[i + 1] - d[j + 1]), Math.abs(d[i + 2] - d[j + 2])); };
    const share = (x, n, limit) => { let k = 0; let all = 0; for (let y = 0; y < H; y += 2) { all += 1; if (step(x, y, n) > limit) k += 1; } return k / all; };
    const line = x => share(x, 3, 10) > 0.9;
    const most = Math.round(0.3 * W);
    let left = Math.round(0.02 * W);
    while (left < most && !line(left)) left += 1;
    let right = W - 4 - Math.round(0.02 * W);
    while (right > W - most && !line(right)) right -= 1;
    if (left >= most || right <= W - most) return img;
    while (line(left + 1)) left += 1;
    while (line(right - 1)) right -= 1;
    left += 1; // the game's first column, and the first one after it
    right += 3;
    if (Math.abs(left - (W - right)) > 3 + 0.005 * W) return img;
    const smooth = (from, to) => { let sum = 0; for (let x = from; x < to; x += 1) sum += share(x, 1, 14); return sum / (to - from) < 0.01; };
    if (!smooth(1, left - 5) || !smooth(right + 4, W - 2)) return img;
    const w = right - left;
    const data = new Uint8ClampedArray(w * H * 4);
    for (let y = 0; y < H; y += 1) data.set(d.subarray((y * W + left) * 4, (y * W + right) * 4), y * w * 4);
    return { data, width: w, height: H };
  }

  /* What one screenshot shows, or { kind: null } */
  async function read(picture, ocr, ref) {
    if (picture.width > picture.height) return { kind: null };
    const img = withoutBars(picture);
    const s = img.width / 920;
    const lines = (await ocr(img, {})).lines.filter(l => l.sure > 35);
    const all = lines.map(l => l.text).join('\n');
    const rows = (all.match(/(Infantry|Lancer|Marksman)\s+(Attack|Defense|Lethality|Health)/gi) || []).length;
    const types = new Set((all.match(/(Infantry|Lancer|Marksman)(?=\s+(Attack|Defense|Lethality|Health))/gi) || []).map(t => t.toLowerCase())).size;
    /* A report has a number on both sides of each label */
    if (rows >= 3 && lines.filter(l => /^\+\d+\.\d%/.test(l.text) && l.x0 > 560 * s).length >= 3) return readRows(img, lines, ocr, s, true);
    if (/Overpowered/i.test(all)) return { kind: 'power' };
    /* The window of a Legendary piece also has a Deployment Capacity, so its headings come first */
    const gear = /(Gear|Charm)\s?Stats/i.test(all);
    if ((!gear && /Bonus\W{0,3}Overview|Battle Victories|Deployment Capacity|Expert Power|Healing Speed|Defender Troops/i.test(all)) || (rows >= 3 && types > 1)) return readRows(img, lines, ocr, s, false);
    if (gear) return readGear(img, lines, ocr, s, ref);
    if (/\bID\s?[:;.]?\s?\d{5}/.test(all) || (/Kills\s?:/i.test(all) && /State\s?:/i.test(all))) return (await readProfile(img, lines, ocr, s, ref)) || { kind: null };
    if (/Troops\s+Preview/i.test(all) || (/March\s+Queue/i.test(all) && /Injured/i.test(all))) return readPreview(img, lines, ocr, s, ref);
    const titles = list => list.filter(l => l.y0 < 0.16 * img.height && /\w+\s+(Infantry|Lancer|Marksman)\b(?!\s+Camp)/i.test(l.text)).sort((a, b) => a.y0 - b.y0)[0];
    let title = titles(lines);
    if (!title && /\bCamp\b/i.test(all)) {
      /* The title is easily missed among the picture. Look for it alone, at the top. */
      const k = 2 / s;
      const top = clean(img, { x: 110 * s, y: 0, w: 700 * s, h: 0.13 * img.height }, k, white(img.data));
      title = titles((await ocr(top, {})).lines.map(l => ({ ...l, y0: (l.y0 - 20) / k, y1: (l.y1 - 20) / k })));
    }
    if (title) return readCamp(img, title, ocr, s, ref);
    return { kind: null };
  }

  const api = { read, withoutBars };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Screens = api;
}(typeof self === 'undefined' ? globalThis : self));
