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
    const marks = letters(m, 50, 0.5).filter(g => g.y1 - g.y0 > 0.36 * m.h && g.x0 > 1 && g.x1 < m.w - 2);
    if (!marks.length || marks.length > 2) return null;
    /* Only the digits, without bright bits of the badge */
    const keep = new Set(marks.flatMap(g => [...g.ids]));
    const only = { ...m, map: m.map.map((v, i) => (keep.has(m.label[i]) || !m.label[i] ? v : 0)) };
    const ok = t => /^([1-9]|10)$/.test(t || '');
    const shape = R.build.number(m, marks, ref.level);
    const text = (await ocr(page(only), { mode: marks.length === 1 ? 'char' : 'line', chars: '0123456789' })).text.replace(/\s/g, '');
    if (ok(shape)) return ok(text) && text !== shape && text.length === shape.length ? null : +shape;
    if (ok(text) && text.length === marks.length) {
      /* On compressed or smaller screenshots, confirm with a second scale when the pixel template misses */
      const m2 = inkMap(img, { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) }, 4 / s, white(img.data));
      const marks2 = letters(m2, 40, 0.5).filter(g => g.y1 - g.y0 > 0.35 * m2.h && g.x0 > 1 && g.x1 < m2.w - 2);
      if (marks2.length === marks.length) {
        const keep2 = new Set(marks2.flatMap(g => [...g.ids]));
        const only2 = { ...m2, map: m2.map.map((v, i) => (keep2.has(m2.label[i]) || !m2.label[i] ? v : 0)) };
        const text2 = (await ocr(page(only2), { mode: marks2.length === 1 ? 'char' : 'line', chars: '0123456789' })).text.replace(/\s/g, '');
        if (text2 === text) return +text;
      }
    }
    return null;
  }
  const around = (x, y, w, h, s) => ({ x: x - w * s / 2, y: y - h * s / 2, w: w * s, h: h * s });

  /* ---- Chief Profile ---- */
  /* The ID, Kills, Alliance and State lines stand at fixed distances and share the same left edge,
     so they give both position and scale even on cropped or differently sized screenshots. */
  function profileAt(img, lines, ocr, s) {
    const id = lines.find(l => /\bID\s?[:;.]?\s?\d{5}/.test(l.text)) || null;
    const kills = lines.find(l => /^\W*Kills/i.test(l.text)) || null;
    const alliance = lines.find(l => /^\W*Alliance\s?:/i.test(l.text)) || null;
    const state = lines.find(l => /^\W*State\s?:/i.test(l.text)) || null;
    const middle = l => (l.y0 + l.y1) / 2;
    const anchors = [[id, 0], [kills, 101], [alliance, 153], [state, 204]].filter(([l]) => l);
    if (!anchors.length) return null;
    let ps = s;
    if (anchors.length >= 2) {
      const [first, last] = [anchors[0], anchors[anchors.length - 1]];
      const sy = (middle(last[0]) - middle(first[0])) / (last[1] - first[1]);
      if (sy > 0.2 && sy < 4 && Math.abs(sy / s - 1) > 0.06) ps = sy;
    }
    const xs = anchors.map(([l]) => l.x0).sort((a, b) => a - b);
    const ax = xs[Math.floor(xs.length / 2)];
    const ox = Math.abs(ax - 359 * ps) > 18 * ps ? ax - 359 * ps : 0;
    const y = anchors.reduce((sum, [l, off]) => sum + middle(l) - off * ps, 0) / anchors.length;
    const read = (box, ink, chars, scale = 3) => ocr(clean(img, { x: ox + box[0] * ps, y: y + box[1] * ps, w: box[2] * ps, h: box[3] * ps }, scale / ps, ink), { mode: 'line', chars });
    return { id, alliance, y, ox, ps, read };
  }
  /* City power and Furnace */
  async function readNumbers(img, lines, ocr, s, ref) {
    const d = img.data;
    const place = profileAt(img, lines, ocr, s);
    if (!place) return null;
    const { y, ox, ps, read } = place;
    const out = { power: null, fc: null, level: null };
    /* Own profile shows white power next to a magnifying glass; another player's profile shows ice-blue (lilac) power with no icon.
       lilac() captures both colors cleanly on the dark navy card. */
    const bright = i => clamp((Math.max(d[i], d[i + 1], d[i + 2]) - 140) / 90);
    /* The game always writes one decimal. Without it a point was lost, and 612.4M would become 6.1B. */
    const pickPower = text => {
      const m = String(text || '').replace(/\s/g, '').match(/^\D*(\d{1,3}[.,]\d[KMB])\D*$/i);
      return m ? Core.powerFrom(m[1]) : null;
    };
    /* The shapes of the game's digits come first, because the text reader likes to skip a thin 1: 62.4M for 612.4M */
    const shapes = [];
    let tall = 0;
    for (const ink of [lilac(d), bright]) for (const cut of [0.35, 0.5, 0.65]) {
      const m = inkMap(img, { x: Math.round(ox + 396 * ps), y: Math.round(y + 26 * ps), w: Math.round(134 * ps), h: Math.round(52 * ps) }, 4 / ps, ink);
      /* What touches the edge belongs to a window above or to the icons */
      const marks = letters(m, 12, cut).filter(g => g.x0 > 1 && g.y0 > 1 && g.x1 < m.w - 2 && g.y1 < m.h - 2);
      const most = Math.max(0, ...marks.map(g => g.y1 - g.y0));
      tall = Math.max(tall, marks.filter(g => g.y1 - g.y0 > 0.8 * most).length);
      const p = pickPower(R.build.number(m, marks, ref.power));
      if (p !== null) shapes.push(p);
    }
    if (shapes.length > 1 && shapes.every(p => p === shapes[0])) [out.power] = shapes;
    else {
      /* Two looks have to agree, no other may contradict them, and no character may be missing */
      const seen = [];
      for (const [ink, scale] of [[lilac(d), 3], [lilac(d), 4], [bright, 4], [white(d), 4]]) {
        const { text } = await read([396, 26, 134, 52], ink, '0123456789.KMB', scale);
        const p = pickPower(text);
        if (p !== null && text.replace(/[^\dKMB]/gi, '').length >= tall) seen.push(p);
      }
      if (seen.length > 1 && [...seen, ...shapes].every(p => p === seen[0])) [out.power] = seen;
    }
    /* Furnace: find the orange Fire Crystal badge centroid in the right half of the power row; before FC, the game writes "Lv. 27" */
    let [orange, sumX, sumY] = [0, 0, 0];
    const search = { x: Math.max(0, Math.floor(ox + 712 * ps)), y: Math.max(0, Math.floor(y + 26 * ps)), x1: Math.min(img.width, Math.ceil(ox + 792 * ps)), y1: Math.min(img.height, Math.ceil(y + 82 * ps)) };
    for (let yy = search.y; yy < search.y1; yy += 1) for (let xx = search.x; xx < search.x1; xx += 1) {
      const i = (yy * img.width + xx) * 4;
      if (d[i] > 120 && d[i] - d[i + 2] > 60) { orange += 1; sumX += xx; sumY += yy; }
    }
    if (orange > 0.22 * (40 * ps) * (40 * ps)) {
      const [cx, cy] = [sumX / orange, sumY / orange];
      for (const [bw, bh] of [[36, 34], [40, 38], [32, 30], [38, 36]]) {
        out.fc = await badge(img, around(cx, cy, bw, bh, ps), ocr, ps, ref);
        if (out.fc) break;
      }
    } else {
      for (const ink of [lilac(d), white(d)]) {
        const lv = (await read([714, 28, 120, 48], ink)).text.match(/(\d{1,2})\s*$/);
        if (lv && +lv[1] >= 1 && +lv[1] <= 30) { out.level = +lv[1]; break; }
      }
    }
    return out;
  }
  async function readProfile(img, lines, ocr, s, ref) {
    const d = img.data;
    const place = profileAt(img, lines, ocr, s);
    if (!place) return null;
    const { id, alliance, read } = place;
    const out = { kind: 'profile', id: null, name: '', tag: '', power: null, fc: null, level: null, gear: {} };
    const idText = (await read([355, -24, 265, 48], lilac(d), 'ID:0123456789', 4)).text;
    const found = idText.match(/(\d{6,12})/);
    const other = id && id.text.match(/(\d{6,12})/);
    if (found && (!other || other[1] === found[1])) out.id = found[1];
    else if (other) out.id = other[1];
    const who = Core.splitName((await read([360, -110, 415, 74], white(d))).text, []);
    out.tag = who.tag;
    out.name = who.name;
    /* Fallback to the dedicated "Alliance: TAG" row when decorated names obscure [TAG] */
    if (!out.tag) {
      const tagFrom = text => (String(text || '').match(/Alliance\s*[:;.]?\s*([A-Za-z0-9]{3})\b/i) || [])[1] || '';
      out.tag = (alliance && tagFrom(alliance.text)) || tagFrom((await read([355, 130, 260, 46], lilac(d))).text);
    }
    Object.assign(out, await readNumbers(img, lines, ocr, s, ref));
    out.gear = await readGearRow(img, ocr, place.ps, place.ox, ref);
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

  /* The six gear pictures around the chief: the middle of each, and its row. The rows stand 227 and 442 below the first.
     Mythic has an orange frame and Legendary a red one. Lower gear is left to the window of the piece. */
  const PLACES = { helm: [152, 0], watch: [767, 0], coat: [92, 1], pants: [828, 1], ring: [152, 2], cane: [767, 2] };
  const ROWS = [0, 227, 442];
  const QUALITY = { mythic: [[245, 156, 96], 34], legendary: [[242, 109, 109], 26] };
  function gearFrames(img, s, ox) {
    const all = Object.entries(QUALITY).flatMap(([q, [colour, tol]]) => R.build.frames(img, colour, tol)
      /* The red dot and the T cut the frame's upper edge, so the lower edge gives the place */
      .filter(c => Math.abs(c.w / (132 * s) - 1) < 0.1 && c.h > 0.8 * c.w && c.h < 1.1 * c.w).map(c => ({ q, x: c.x, y: c.y + c.h - 131 * s, mid: (c.x + c.w / 2 - ox) / s })));
    const options = all.map(c => Object.entries(PLACES).filter(([, [x]]) => Math.abs(c.mid - x) < 14));
    /* Where the first row is. Hidden or lower pieces don't matter, as long as the others leave only one answer. */
    const fits = top => options.filter((list, k) => list.some(([, [, row]]) => Math.abs(all[k].y - top - ROWS[row] * s) < 12 * s)).length;
    const tops = all.flatMap((c, k) => options[k].map(([, [, row]]) => c.y - ROWS[row] * s)).map(top => ({ top, n: fits(top) })).sort((a, b) => b.n - a.n);
    if (!tops.length || tops.some(o => o.n === tops[0].n && Math.abs(o.top - tops[0].top) > 24 * s)) return {};
    const out = {};
    all.forEach((c, k) => options[k].forEach(([piece, [, row]]) => { if (Math.abs(c.y - tops[0].top - ROWS[row] * s) < 12 * s) out[piece] = c; }));
    return out;
  }
  async function readGearRow(img, ocr, s, ox, ref) {
    const out = {};
    for (const [piece, c] of Object.entries(gearFrames(img, s, ox))) {
      const tier = await readTier(img, { x: c.x + 5 * s, y: c.y + 9 * s, w: 40 * s, h: 29 * s }, 5 / s, 120, ocr, ref);
      /* Up to three stars stand on fixed places at the lower left, the first one lowest */
      const lit = [110, 82, 54].map(off => yellowShare(img, c.x + 20 * s, c.y + off * s, 9 * s));
      const star = lit.findIndex(v => v < 0.25);
      const stars = star < 0 ? 3 : star;
      if (tier === null || lit.some((v, k) => (k < stars ? v < 0.5 : v > 0.25))) continue;
      const id = `${c.q}-${tier}-${stars}`;
      if (Core.gearOf(id)) out[piece] = id;
    }
    return out;
  }
  /* The yellow T and its number in the corner of a gear picture: 0 when there is none, null when it isn't clear.
     The gem of a Legendary Ring or Cane is yellow too. It begins further right than a T, and is no part of the line. */
  async function readTier(img, corner, scale, min, ocr, ref) {
    const m = inkMap(img, { x: Math.round(corner.x), y: Math.round(corner.y), w: Math.round(corner.w), h: Math.round(corner.h) }, scale, yellow(img.data));
    const marks = letters(m, min, 0.5);
    const tall = g => g.y1 - g.y0 + 1;
    const [t, ...rest] = marks;
    if (!t || t.x0 > 0.4 * m.w) {
      /* In a small or blurred picture a T can be too pale to be a mark. Then it isn't certain that there is none. */
      const pale = inkMap(img, { x: Math.round(corner.x), y: Math.round(corner.y), w: Math.round(corner.w * 0.4), h: Math.round(corner.h) }, scale, i => (img.data[i + 1] > 130 && Math.min(img.data[i], img.data[i + 1]) - img.data[i + 2] > 60 ? 1 : 0));
      return pale.map.reduce((sum, v) => sum + v, 0) > 0.075 * pale.map.length ? null : 0;
    }
    if (t.x0 > 0.25 * m.w || tall(t) < 0.5 * m.h) return null;
    const row = rest.filter(g => tall(g) > 0.85 * tall(t) && tall(g) < 1.15 * tall(t) && Math.abs(g.y1 - t.y1) < 0.2 * tall(t));
    if (row.length !== 1) return null;
    const [digit] = row;
    /* A slim 1 is easily read as a second T, so its width decides */
    if ((digit.x1 - digit.x0) / (digit.y1 - digit.y0) < 0.55) return 1;
    const only = list => { const ids = new Set(list.flatMap(g => [...g.ids])); return page({ ...m, map: m.map.map((v, i) => (ids.has(m.label[i]) || !m.label[i] ? v : 0)) }); };
    const look = async (list, mode, chars) => (await ocr(only(list), { mode, chars })).text.replace(/\s/g, '').replace(/^T/, '');
    /* The shapes of the game's digits decide. The text reader, which takes some 5 for a 3, has to agree once,
       and may not disagree when the shape is a little blurred. */
    const shape = R.build.character(m, digit, ref.power);
    if (!/^[2-6]$/.test(shape.c) || shape.score < 0.7 || shape.score - shape.second < 0.1) return null;
    const seen = [await look([t, digit], 'line', 'T23456'), await look([digit], 'char', '23456')].filter(Boolean);
    return seen.includes(shape.c) && (shape.score > 0.85 || seen.every(v => v === shape.c)) ? +shape.c : null;
  }

  /* ---- Battle Report: Chief Gear Comparison ----
     Two 3x2 grids side by side (Our Bonus Source on the left, Enemy Bonus Source on the right), each with 105x105 gear frames
     in the order Helm, Watch, Coat (row 1) and Pants, Ring, Cane (row 2). */
  const COMP_PIECES = ['helm', 'watch', 'coat', 'pants', 'ring', 'cane'];
  const COMP_COLS = { left: [49.2, 175.5, 301.7], right: [516.6, 642.9, 769.1] };
  const COMP_ALL_COLS = [...COMP_COLS.left, ...COMP_COLS.right];
  const FRAME_COLORS = [[[245, 156, 96], 38], [[242, 109, 109], 34], [[168, 92, 215], 42], [[86, 158, 238], 42], [[88, 188, 102], 40]];
  function frameRarity(img, x, y, s) {
    const { data: d, width: W, height: H } = img;
    let [r, g, b, n] = [0, 0, 0, 0];
    const sample = (xx, yy) => {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) return;
      const i = (yy * W + xx) * 4;
      r += d[i]; g += d[i + 1]; b += d[i + 2]; n += 1;
    };
    const by = Math.round(y + 102.5 * s);
    for (let xx = Math.round(x + 40 * s); xx <= Math.round(x + 85 * s); xx += 1) sample(xx, by);
    const rx = Math.round(x + 102.5 * s);
    for (let yy = Math.round(y + 30 * s); yy <= Math.round(y + 75 * s); yy += 1) sample(rx, yy);
    if (!n) return null;
    r /= n; g /= n; b /= n;
    if (r > 195 && g > 115 && g < 195 && b < 135 && r - b > 75 && g - b > 28) return 'mythic';
    if (r > 180 && g < 135 && b < 135 && Math.abs(g - b) < 25 && r - g > 65) return 'legendary';
    if (r > 120 && b > 165 && b - g > 30 && r - g > 15) return 'epic';
    if (b > 165 && r < 145 && b - r > 40) return 'rare';
    if (g > 150 && g - r > 25 && g - b > 25) return 'uncommon';
    return null;
  }
  /* Locate the two 3x2 gear rows directly from the frames themselves, giving exact scale and origin on any crop or size. */
  function findComparisonGrid(img, head, hero, s) {
    const mid = l => (l.y0 + l.y1) / 2;
    const median = list => { const a = list.slice().sort((u, v) => u - v); return a[Math.floor(a.length / 2)]; };
    const collect = (rgb, tol) => R.build.frames(img, rgb, tol).filter(c => c.h > 0.8 * c.w && c.h < 1.15 * c.w && c.w >= 24 && c.w < 0.28 * img.width);
    let raw = collect(FRAME_COLORS[0][0], FRAME_COLORS[0][1]);
    if (raw.length < 4) {
      for (const [rgb, tol] of FRAME_COLORS.slice(1)) raw = raw.concat(collect(rgb, tol));
    }
    if (!raw.length) return null;
    const est0 = head ? mid(head) + 75 * s : hero ? hero.y0 - 380 * s : 0;
    const band = est0 ? raw.filter(c => c.y > est0 - 70 * s && c.y < est0 + 310 * s) : raw;
    const pool = band.length >= 2 ? band : raw;
    /* Group frames into horizontal rows of similar square size */
    const rows = [];
    for (const c of pool.slice().sort((a, b) => a.y - b.y)) {
      const hit = rows.find(r => Math.abs(c.y + c.h - (r.y + r.w)) < 0.25 * r.w && Math.abs(c.w / r.w - 1) < 0.16);
      if (hit) { hit.items.push(c); hit.w = median(hit.items.map(o => o.w)); hit.y = median(hit.items.map(o => o.y + o.h - hit.w)); }
      else rows.push({ y: c.y + c.h - c.w, w: c.w, items: [c] });
    }
    /* Look for a pair of rows matching the exact 170.5 / 105 = 1.624 vertical spacing */
    let bestPair = null;
    for (let i = 0; i < rows.length; i += 1) {
      for (let j = i + 1; j < rows.length; j += 1) {
        const w = median([...rows[i].items, ...rows[j].items].map(o => o.w));
        if (Math.abs(rows[i].w / w - 1) > 0.14 || Math.abs(rows[j].w / w - 1) > 0.14) continue;
        const ratio = (rows[j].y - rows[i].y) / w;
        if (ratio < 1.45 || ratio > 1.82) continue;
        const count = rows[i].items.length + rows[j].items.length;
        const score = count * 10 - Math.abs(ratio - 170.5 / 105) * 20;
        if (!bestPair || score > bestPair.score) bestPair = { r1: rows[i], r2: rows[j], w, score };
      }
    }
    let r1Items = [];
    let r2Items = [];
    let cs0 = 0;
    let row1Y = 0;
    let row2Y = 0;
    if (bestPair) {
      r1Items = bestPair.r1.items;
      r2Items = bestPair.r2.items;
      cs0 = bestPair.w / 105;
      row1Y = median(r1Items.map(c => c.y + c.h - 105 * cs0));
      row2Y = median(r2Items.map(c => c.y + c.h - 105 * cs0));
    } else if (head || hero) {
      const topRow = rows.slice().sort((a, b) => b.items.length - a.items.length)[0];
      if (!topRow) return null;
      cs0 = topRow.w / 105;
      const estY = head ? mid(head) + 75 * cs0 : hero.y0 - 380 * cs0;
      if (Math.abs(topRow.y - estY) < 60 * cs0) { r1Items = topRow.items; row1Y = topRow.y; row2Y = row1Y + 170.5 * cs0; }
      else { r2Items = topRow.items; row2Y = topRow.y; row1Y = row2Y - 170.5 * cs0; }
    } else {
      return null;
    }
    const items = [...r1Items, ...r2Items];
    /* Match frames to the 6 known columns (even if cropped horizontally) and fit exact (cs, ox) */
    let bestFit = null;
    for (const anchor of items) {
      for (let k = 0; k < COMP_ALL_COLS.length; k += 1) {
        const ox0 = anchor.x - COMP_ALL_COLS[k] * cs0;
        const pairs = [];
        let err = 0;
        for (const c of items) {
          let bestCol = -1;
          let bestD = Infinity;
          for (let j = 0; j < COMP_ALL_COLS.length; j += 1) {
            const dist = Math.abs(c.x - (ox0 + COMP_ALL_COLS[j] * cs0));
            if (dist < bestD) { bestD = dist; bestCol = j; }
          }
          if (bestD < 18 * cs0) { pairs.push([COMP_ALL_COLS[bestCol], c.x]); err += bestD; }
        }
        const colsHit = new Set(pairs.map(p => p[0])).size;
        /* Prefer assignments that cover more items, more distinct columns, smaller residual, and plausible origin */
        const originPenalty = Math.abs(ox0) < 12 * cs0 ? 0 : 0.25;
        const score = pairs.length * 10 + colsHit * 2 - err / (10 * cs0) - originPenalty;
        if (!bestFit || score > bestFit.score) bestFit = { pairs, colsHit, ox0, score };
      }
    }
    if (!bestFit || bestFit.pairs.length < 2) return null;
    let cs = cs0;
    let ox = bestFit.ox0;
    if (bestFit.colsHit >= 2) {
      const f = straight(bestFit.pairs);
      if (f.s > 0.2 && f.s < 4 && Math.abs(f.s / cs0 - 1) < 0.14) { cs = f.s; ox = f.x; }
    }
    if (r1Items.length) row1Y = median(r1Items.map(c => c.y + c.h - 105 * cs));
    if (r2Items.length) row2Y = median(r2Items.map(c => c.y + c.h - 105 * cs));
    if (!r2Items.length) row2Y = row1Y + 170.5 * cs;
    if (!r1Items.length) row1Y = row2Y - 170.5 * cs;
    return { cs, ox, row1Y, row2Y };
  }
  async function readComparison(img, lines, ocr, s, ref) {
    const d = img.data;
    const head = lines.find(l => /Chief.{0,3}Gear.{0,3}Comparison/i.test(l.text));
    const hero = lines.find(l => /Hero.{0,3}Comparison/i.test(l.text));
    const grid = findComparisonGrid(img, head, hero, s);
    if (!grid) return { kind: null };
    const { cs, ox, row1Y, row2Y } = grid;
    const darkInk = i => clamp((160 - (d[i] + d[i + 1] + d[i + 2]) / 3) / 70);
    const sides = [];
    for (const side of ['left', 'right']) {
      const gear = {};
      const cols = COMP_COLS[side];
      for (let idx = 0; idx < COMP_PIECES.length; idx += 1) {
        const piece = COMP_PIECES[idx];
        const x = ox + cols[idx % 3] * cs;
        const y = idx < 3 ? row1Y : row2Y;
        if (x < -2 * cs || y < -2 * cs || x + 105 * cs > img.width + 2 * cs || y + 105 * cs > img.height + 2 * cs) continue;
        const rarity = frameRarity(img, x, y, cs);
        if (!rarity) continue;
        const tier = await readTier(img, { x: Math.max(0, x - 2 * cs), y: Math.max(0, y + 1 * cs), w: 42 * cs, h: 28 * cs }, 5 / cs, 90, ocr, ref);
        const lit = [89, 66, 43].map(off => yellowShare(img, x + 15.5 * cs, y + off * cs, 7.5 * cs));
        const star = lit.findIndex(v => v < 0.25);
        const stars = star < 0 ? 3 : star;
        if (tier === null || lit.some((v, k) => (k < stars ? v < 0.45 : v > 0.25))) continue;
        const id = `${rarity}-${tier}-${stars}`;
        if (Core.gearOf(id)) gear[piece] = id;
      }
      /* Player name sits cleanly between row1Y - 186*cs and row1Y - 144*cs, below the avatar and above the header bar */
      let raw = '';
      if (row1Y > 190 * cs) {
        const bx = ox + (side === 'left' ? 40 : 490) * cs;
        const x0 = Math.max(0, bx);
        const w = Math.min(img.width - x0, 390 * cs);
        const box = { x: x0, y: Math.max(0, row1Y - 186 * cs), w, h: 42 * cs };
        if (box.w > 80 * cs) raw = (await ocr(clean(img, box, 3 / cs, darkInk), { mode: 'line' })).text.trim();
      }
      if (!raw && row1Y > 150 * cs) {
        const midX = ox + 460 * cs;
        const half = side === 'left' ? l => (l.x0 + l.x1) / 2 < midX : l => (l.x0 + l.x1) / 2 >= midX;
        const cand = lines.filter(l => half(l) && l.y1 < row1Y - 135 * cs && l.y0 > row1Y - 210 * cs && !/Bonus.{0,4}Source/i.test(l.text)).sort((a, b) => b.y1 - a.y1);
        raw = cand[0] ? cand[0].text.trim() : '';
      }
      const who = Core.splitName(raw);
      sides.push({ side, tag: who.tag, name: who.name || raw, raw, gear });
    }
    if (!sides.some(o => Object.keys(o.gear).length)) return { kind: null };
    return { kind: 'comparison', sides };
  }

  /* ---- One piece of gear with its charms ---- */
  async function readGear(img, lines, ocr, s, ref, words) {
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
    /* The reader's box for a line is sometimes too tall. The flattest of its words tells where it stands. */
    const flat = (words || []).filter(o => /^(Charm|Stats)$/i.test(o.text) && o.x0 >= head.x0 - 2 && o.x1 <= head.x1 + 2 && o.y0 >= head.y0 - 2 && o.y1 <= head.y1 + 2).concat(head).sort((a, b) => a.y1 - a.y0 - b.y1 + b.y0)[0];
    const mid = (flat.y0 + flat.y1) / 2;
    /* The two headings are always as wide, however many rows stand between them. So they give the size, for a picture cut to the window. */
    const other = lines.find(l => /Gear\s?Stats/i.test(l.text) && l.y1 < head.y0);
    const wide = [[head, /^Charm\s?Stats$/i, 189], [other, /^Gear\s?Stats$/i, 157.5]].filter(([l, form]) => l && form.test(l.text));
    const size = wide.length ? wide.reduce((n, [l]) => n + l.x1 - l.x0, 0) / wide.reduce((n, [, , units]) => n + units, 0) : 0;
    const w = size > 0.5 * s && size < 2 * s && Math.abs(size / s - 1) > 0.04 ? size : s;
    const left = head.x1 - 251 * w;
    /* Two rows always show the same percentage: Attack and Defense above, Lethality and Health below. They are found by their names, because
       higher gear has more rows, such as Troops Deployment Capacity. Both have to agree, or a second look at the picture has to. */
    const row = (name, from, to) => { const l = lines.find(o => new RegExp(`(Infantry|Lancer|Marksman)\\s+${name}`, 'i').test(o.text) && (o.y0 + o.y1) / 2 > from && (o.y0 + o.y1) / 2 < to && o.x0 > left && o.x0 < left + 300 * w); return l ? (l.y0 + l.y1) / 2 : null; };
    const pair = async (one, two, from, to, usual) => {
      const [a, b] = [row(one, from, to), row(two, from, to)];
      const ys = a === null && b === null ? usual.map(off => mid + off * w) : [a === null ? b - 35 * w : a, b === null ? a + 35 * w : b];
      const rows = ys.map(y => ({ y, line: lines.find(l => PERCENT.test(l.text) && Math.abs((l.y0 + l.y1) / 2 - y) < 14 * w && l.x1 > left + 560 * w) }));
      if (rows.every(r => r.line) && percentOf(rows[0].line) === percentOf(rows[1].line)) return percentOf(rows[0].line);
      const ink = i => clamp((185 - (d[i] + d[i + 1] + d[i + 2]) / 3) / 60);
      const seen = [];
      for (const r of rows) seen.push(await sureNumber(img, null, { x: left + 515 * w, y: r.y - 17 * w, w: 155 * w, h: 34 * w }, ink, /^\+?\d{1,3}\.\d\d%+$/, ocr, w));
      return seen[0] !== null && seen[0] === seen[1] ? seen[0] : null;
    };
    const attack = await pair('Attack', 'Defense', other ? other.y1 : 0, head.y0, [-108, -73]);
    if (attack !== null) out.gear = Core.gearByPercent(attack, word && word.toLowerCase());
    const total = await pair('Lethality', 'Health', mid + 150 * w, img.height, [214, 249]);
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
    /* A compressed picture has gaps in the edge, and another limit may close them. So may a box a little higher or lower. */
    for (const [cutoff, dy] of [[0.62, 0], [0.72, 0], [0.8, 0], [0.52, 0], [0.44, 0], [0.62, -3], [0.62, 3], [0.72, -3], [0.72, 3]]) {
      const c = await charmAt(img, { ...box, y: Math.round(box.y + dy * s) }, ocr, s, cutoff, ref);
      if (c.text !== null && c.text === c.shape && !c.odd) return { may: [c.text], sure: true };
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
    /* The first digit stands half a letter's height behind the point. Another distance means that a thin 1 was missed. */
    const gap = (digits[0].x0 - parts[dotAt].x1) / tall;
    return { text: level(text), shape, odd: gap < 0.3 || gap > 0.8 };
  }

  /* ---- Troop camp ----
     Five portraits stand in a row, 169.5 apart, each between two pale lines 131 apart. Nothing else in the game looks like that, so the row
     tells that this is a camp, where the game lies in the picture and how large it is. That is surer than the title, which the text reader
     often misses among the picture. */
  const SLOTS = [0, 1, 2, 3, 4];
  const slot = i => 99 + 169.5 * i;
  /* The size and place that fit pairs of [place in the game, place in the picture] best */
  function fitted(all) {
    let ends = all;
    for (;;) {
      const f = straight(ends);
      const off = ends.map(e => Math.abs(e[1] - f.x - e[0] * f.s) / f.s);
      const worst = off.indexOf(Math.max(...off));
      if (off[worst] < 1.5 || ends.length < 6) return { ...f, left: ends.length };
      ends = ends.filter((e, k) => k !== worst);
    }
  }
  function straight(ends) {
    const mean = k => ends.reduce((sum, e) => sum + e[k], 0) / ends.length;
    const [mx, my] = [mean(0), mean(1)];
    const s = ends.reduce((sum, e) => sum + (e[0] - mx) * (e[1] - my), 0) / ends.reduce((sum, e) => sum + (e[0] - mx) ** 2, 0);
    return { s, x: my - mx * s };
  }
  function campRow(img) {
    const { data: d, width: W, height: H } = img;
    const at = (x, y) => (x < 0 || y < 0 || x > W - 1 || y > H - 1 ? 0 : low(d, (Math.round(y) * W + Math.round(x)) * 4));
    /* A tier that isn't unlocked has gray lines */
    const framed = (x, y, s) => SLOTS.every(i => { const [a, b] = [at(x + (slot(i) - 65) * s, y), at(x + (slot(i) + 65) * s, y)]; return Math.min(a, b) > 130 && Math.abs(a - b) < 45; });
    const step = Math.max(2, Math.round(W / 460));
    let best = null;
    let open = [];
    for (let y = 0; y < H; y += step) {
      const runs = [];
      for (let x = 0; x < W; x += 1) if (at(x, y) > 195) { const from = x; while (x < W && at(x, y) > 195) x += 1; if (x - from < 0.05 * W) runs.push((from + x - 1) / 2); }
      const next = [];
      const add = (x, s) => {
        if (next.some(o => Math.abs(o.x - x) < 4 * s && Math.abs(o.s / s - 1) < 0.02)) return;
        const old = open.find(o => Math.abs(o.x - x) < 6 * s && Math.abs(o.s / s - 1) < 0.02);
        next.push(old ? { ...old, to: y } : { x, s, from: y, to: y });
      };
      open.forEach(o => { if (framed(o.x, y, o.s)) add(o.x, o.s); });
      runs.forEach((a, i) => runs.slice(i + 1, i + 5).forEach(b => {
        const s = (b - a) / 131;
        if (s < 0.25 || s > W / 850) return;
        /* Two lines alone are not exact enough, so all lines near their places count */
        SLOTS.forEach(k => {
          const x = a - (slot(k) - 65.5) * s;
          const near = SLOTS.flatMap(i => [-65.5, 65.5].map(side => slot(i) + side)).flatMap(p => { const q = runs.find(v => Math.abs(v - x - p * s) < 12 * s); return q === undefined ? [] : [[p, q]]; });
          if (near.length < 6) return;
          const f = fitted(near);
          if (f.left > 5 && framed(f.x, y, f.s)) add(f.x, f.s);
        });
      }));
      open = next;
      open.forEach(o => { const size = (o.to - o.from) / o.s; if (size > 60 && size < 130 && (!best || size > (best.to - best.from) / best.s)) best = o; });
    }
    if (!best) return null;
    /* The middle of each pale line gives the exact place. The glow makes the lines of the chosen one wider, so those don't count. */
    const middle = (best.from + best.to) / 2;
    const ends = [];
    for (const up of [-30, -15, 0, 15, 30]) for (const i of SLOTS) for (const side of [-65.5, 65.5]) {
      const y = middle + up * best.s;
      const x = best.x + (slot(i) + side) * best.s;
      let [n, sum] = [0, 0];
      for (let xx = Math.round(x - 8 * best.s); xx <= x + 8 * best.s; xx += 1) { const v = clamp((at(xx, y) - 150) / 60); n += v; sum += v * xx; }
      if (n > 3.5 * best.s && n < 11 * best.s) ends.push([slot(i) + side, sum / n]);
    }
    if (ends.length < 20) return null;
    const { s, x } = fitted(ends);
    /* How bright a line is from top to bottom */
    const line = xx => { const v = [-30, -20, -10, 0, 10, 20, 30].map(up => at(xx, middle + up * s)).sort((a, b) => a - b); return v[1]; };
    const glow = SLOTS.filter(i => line(x + (slot(i) - 76.5) * s) > 195 && line(x + (slot(i) + 76.5) * s) > 195);
    return { s, x, y: middle + 111 * s, chosen: glow.length === 1 ? glow[0] : null };
  }
  async function readCamp(img, camp, ocr, ref) {
    const { s } = camp;
    const d = img.data;
    /* The title stands in the middle above the row, higher on a longer screen */
    let title = null;
    for (const [from, to] of [[1450, 650], [1250, 1050], [1100, 900], [1000, 800], [900, 700], [1450, 1200]]) {
      const top = Math.max(0, camp.y - from * s);
      const h = camp.y - to * s - top;
      if (h < 50 * s) continue;
      const k = 2 / s;
      const box = { x: Math.max(0, camp.x + 130 * s), y: top, w: 660 * s, h };
      const seen = (await ocr(clean(img, box, k, white(d)), {})).lines;
      title = seen.map(l => ({ m: l.text.match(/([A-Za-z]+)\s+(Infantry|Lancer|Marksman)\b/i), x: box.x + ((l.x0 + l.x1) / 2 - 20) / k, y: top + ((l.y0 + l.y1) / 2 - 20) / k, h: (l.y1 - l.y0) / k })).filter(l => l.m && TIERS[l.m[1].toLowerCase()] && Math.abs(l.x - camp.x - 460 * s) < 40 * s).sort((a, b) => a.y - b.y)[0];
      if (title) break;
    }
    if (!title) return null;
    return campFrom(img, title.m[0], camp, title.y, ocr, ref);
  }
  async function campFrom(img, title, camp, y, ocr, ref) {
    const [, name, type] = title.match(/(\w+)\s+(Infantry|Lancer|Marksman)/i);
    const tier = { apex: 10, helios: 11 }[name.toLowerCase()] || null;
    const fc = await badge(img, around(camp.x + 55 * camp.s, y + 109 * camp.s, 54, 50, camp.s), ocr, camp.s, ref);
    return { kind: 'camp', troop: TYPES[type.toLowerCase()], t: tier, fc, n: tier && camp.y ? await campCount(img, camp, tier, ocr) : null };
  }
  /* The troop named in the title has a pale glow around its portrait, and its number is white, while the others are pale blue.
     Both have to point to the same one, and the color behind it has to fit the tier. */
  async function campCount(img, { s, x, y, chosen }, tier, ocr) {
    if (chosen === null) return null;
    const { data: d, width: W } = img;
    if (y + 15 * s > img.height) return null;
    const point = (xx, yy) => (Math.round(yy) * W + Math.min(W - 1, Math.max(0, Math.round(xx)))) * 4;
    const bright = i => { const v = []; for (let yy = y - 14 * s; yy < y + 14 * s; yy += 1) for (let xx = x + (slot(i) - 70) * s; xx < x + (slot(i) + 70) * s; xx += 1) v.push(low(d, point(xx, yy))); return v.sort((a, b) => b - a)[Math.round(12 * s * s)]; };
    if (bright(chosen) < 225 || SLOTS.some(i => i !== chosen && bright(i) > 215)) return null;
    /* T10 stands before orange, T11 before red */
    let [red, orange] = [0, 0];
    for (let yy = y - 145 * s; yy < y - 90 * s; yy += 1) for (let xx = x + (slot(chosen) - 56) * s; xx < x + (slot(chosen) + 56) * s; xx += 1) {
      const i = point(xx, yy);
      if (d[i] > 170 && d[i + 1] < 105 && d[i + 2] < 115) red += 1;
      else if (d[i] > 190 && d[i + 1] > 120 && d[i + 1] < 165 && d[i + 2] < 90) orange += 1;
    }
    if (tier === 11 ? red < 2 * orange : orange < 2 * red) return null;
    /* The number's own white tells exactly where it stands */
    const bands = [];
    for (let yy = Math.round(y - 24 * s); yy < y + 24 * s && yy < img.height; yy += 1) {
      let n = 0;
      for (let xx = x + (slot(chosen) - 70) * s; xx < x + (slot(chosen) + 70) * s; xx += 1) if (low(d, point(xx, yy)) > 215) n += 1;
      if (n < 4 * s) continue;
      const last = bands[bands.length - 1];
      if (last && yy - last.to < 2) { last.to = yy; last.n += n; } else bands.push({ from: yy, to: yy, n });
    }
    const band = bands.sort((a, b) => b.n - a.n)[0];
    if (!band || band.to - band.from > 32 * s || band.to - band.from < 10 * s) return null;
    return sureNumber(img, null, { x: x + (slot(chosen) - 80) * s, y: band.from - 3 * s, w: 160 * s, h: band.to - band.from + 9 * s }, white(d), /^\d{1,3}(,\d{3})*$/, ocr, s);
  }

  /* ---- Troops Preview: every troop with its Fire Crystal level and number ---- */
  const TIERS = { rookie: 1, trained: 2, senior: 3, veteran: 4, hardy: 5, heroic: 6, brave: 7, elite: 8, supreme: 9, apex: 10, helios: 11, exalted: 12 };
  const TYPES = { infantry: 'inf', lancer: 'lan', marksman: 'mrk' };
  /* "3.6M/3.8M" under Total Troops: the second number is the sum of the All tab's list, rounded (so on both accounts seen so far). It tells when a part of a
     long list is still missing. { n, step } with the step of its last digit, or null when two readings differ. */
  async function inAll(img, y, ocr, s) {
    const seen = [];
    for (const k of [3, 4.5, 6]) {
      const text = (await ocr(clean(img, { x: 80 * s, y: y + 24 * s, w: 215 * s, h: 32 * s }, k / s, white(img.data)), { mode: 'line', chars: '0123456789.KM/' })).text.replace(/\s/g, '');
      const m = text.match(/^(\d{1,3}(?:\.\d)?)([KM]?)\/(\d{1,3})(\.\d)?([KM]?)$/);
      if (!m) continue;
      const unit = { K: 1e3, M: 1e6 };
      const n = Math.round(+(m[3] + (m[4] || '')) * (unit[m[5]] || 1));
      /* Those at home are never more than all */
      if (+m[1] * (unit[m[2]] || 1) > n) continue;
      if (seen.includes(n)) return { n, step: (unit[m[5]] || 1) / (m[4] ? 10 : 1) };
      seen.push(n);
    }
    return null;
  }
  async function readPreview(img, lines, ocr, s, ref) {
    const d = img.data;
    const mid = l => (l.y0 + l.y1) / 2;
    /* The open tab is almost white, the other two are blue. City and Wilderness each show only a part. */
    const wild = lines.find(l => /Wilderness/i.test(l.text));
    const head = lines.find(l => /Total\s+Troops|March\s+Queue|Injured/i.test(l.text));
    const top = head ? mid(head) - 133 * s : wild ? mid(wild) - 38 * s : 0;
    const light = x => { let n = 0; for (let k = -40; k <= 40; k += 4) { const i = (Math.round(top) * img.width + Math.round((x + k) * s)) * 4; if (d[i] > 200) n += 1; } return n > 15; };
    const out = { kind: 'troops', tab: !top ? null : light(455) ? 'city' : light(750) ? 'wild' : light(170) ? 'all' : null, list: [], cut: false, lost: 0, total: null };
    if (head) out.total = await inAll(img, mid(head), ocr, s);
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
    const names = lines.filter(l => NAME.test(l.text) && mid(l) > top + 230 * s).map(l => ({ y: place(mid(l), side(l)) || mid(l), c: side(l), x: l.x0, text: l.text })).sort((a, b) => a.y - b.y);
    if (!names.length) return out;
    const first = names[0].y;
    /* Names that don't start where they should mean that the badges and numbers are elsewhere too */
    const aligned = names.some(n => Math.abs(n.x - (n.c ? 604 : 196) * s) < 14 * s);
    names.forEach(({ y, c, text }) => { if (!cells.has(at(y, c))) cells.set(at(y, c), { y, c, name: text }); });
    const alone = async (y, c) => (await ocr(clean(img, { x: (c ? 596 : 188) * s, y: y - 20 * s, w: 280 * s, h: 40 * s }, 2 / s, i => clamp((150 - d[i]) / 70)), { mode: 'line' })).text;
    const tier = m => (m && TIERS[m[1].toLowerCase()]) || null;
    /* The text reader sometimes skips a card, so every other place in the grid is looked at once more, on its own */
    const last = Math.max(...names.map(n => n.y));
    for (let y = first - Math.floor((first - top - 230 * s) / (161 * s)) * 161 * s; y <= last + 170 * s && y + 60 * s < img.height; y += 161 * s) for (const c of [0, 1]) {
      if (cells.has(at(y, c)) || !place(y, c)) continue;
      const text = await alone(y, c);
      if (NAME.test(text)) cells.set(at(y, c), { y, c, name: text });
      /* There is a card, but its name can't be read. The type alone is enough for a row that the player completes. Below the last name it is a card at the list's edge. */
      else if (/Infantry|Lancer|Marksman/i.test(text)) cells.set(at(y, c), { y, c, name: text });
      else if (y > last + 80 * s) out.cut = true; else out.lost += 1;
    }
    for (const { y, c, name } of [...cells.values()].sort((a, b) => Math.round((a.y - b.y) / (161 * s)) || a.c - b.c)) {
      /* Cut off at the edge of the picture */
      if (y + 60 * s > img.height) { out.cut = true; continue; }
      const m = name.match(NAME) || [null, '', name.match(/Infantry|Lancer|Marksman/i)[0]];
      const x = c ? 604 : 196;
      const line = lines.find(o => /\d/.test(o.text) && Math.abs(mid(o) - y - 38 * s) < 12 * s && side(o) === c);
      const n = !aligned ? null : await sureNumber(img, line, { x: (x - 4) * s, y: y + 20 * s, w: 270 * s, h: 38 * s }, i => clamp((190 - d[i]) / 90), /^\d{1,3}(,\d{3})*$/, ocr, s);
      const fc = await level((x - 24) * s, y - 18 * s);
      out.list.push({ k: TYPES[m[2].toLowerCase()], t: tier(m) || tier((await alone(y, c)).match(NAME)), fc, n });
    }
    return out;
  }

  /* ---- Scout Report: troop rows in the middle of Mail at any scroll height or crop ----
     Two columns of troops on a warm cream card (left name at x=165.9, right at x=589.8, rows 133 apart,
     count 39 below name as 2.0M / 450.2K / 12,345, FC badge at (-24, -18) relative to name). */
  const SCOUT_TIER = Object.keys(TIERS).join('|');
  const SCOUT_TROOP = new RegExp(`\\b(${SCOUT_TIER})\\s+(Infantry|Lancer|Marksman)\\b`, 'i');
  function parseScoutCount(text) {
    const t = String(text || '').replace(/\s/g, '').replace(/,/g, '');
    const km = t.match(/^(\d{1,4}(?:\.\d{1,2})?)([KM])$/i);
    if (km) {
      const unit = km[2].toUpperCase() === 'M' ? 1e6 : 1e3;
      const n = Math.round(+km[1] * unit);
      return n > 0 && n <= 1e9 ? { n, dot: km[1].includes('.') } : null;
    }
    const raw = String(text || '').replace(/\s/g, '').match(/^(\d{1,3}(?:,\d{3})+|\d{1,6})$/);
    if (raw) {
      const n = +raw[1].replace(/,/g, '');
      return n > 0 && n <= 1e9 ? { n, dot: false } : null;
    }
    return null;
  }
  async function readScoutTroops(img, lines, words, ocr, s, ref) {
    const { data: d, width: W, height: H } = img;
    const mid = o => (o.y0 + o.y1) / 2;
    const isCream = (xx, yy) => {
      const x = Math.round(xx);
      const y = Math.round(yy);
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      const i = (y * W + x) * 4;
      return d[i] > 218 && d[i + 1] > 198 && d[i + 2] > 184 && d[i] - d[i + 2] > 10 && d[i] - d[i + 2] < 48;
    };
    const creamShare = (x0, y0, x1, y1) => {
      let ok = 0;
      let all = 0;
      const step = Math.max(1, Math.round(3 * s));
      for (let yy = Math.max(0, Math.round(y0)); yy < Math.min(H, Math.round(y1)); yy += step) {
        for (let xx = Math.max(0, Math.round(x0)); xx < Math.min(W, Math.round(x1)); xx += step) {
          all += 1;
          if (isCream(xx, yy)) ok += 1;
        }
      }
      return all ? ok / all : 0;
    };
    /* Pair tier word + troop type word directly so badge artifacts merged into a line don't shift x0 or y */
    const ws = (words || []).filter(w => w.sure > 20).map(w => ({ ...w, low: plain(w.text), cy: mid(w) }));
    const hits = [];
    for (const tw of ws) {
      const t = TIERS[tw.low];
      if (!t) continue;
      const kw = ws.find(o => TYPES[o.low] && o.x0 >= tw.x1 - 4 * s && o.x0 - tw.x1 < 34 * s && Math.abs(o.cy - tw.cy) < 16 * s);
      if (!kw) continue;
      hits.push({ x: tw.x0, y: (tw.cy + kw.cy) / 2, t, k: TYPES[kw.low] });
    }
    /* Line fallback if words were split unusually */
    for (const l of lines) {
      const m = l.text.match(SCOUT_TROOP);
      if (!m) continue;
      const ly = mid(l);
      if (hits.some(h => Math.abs(h.y - ly) < 28 * s && Math.abs(h.x - l.x0) < 120 * s)) continue;
      hits.push({ x: l.x0, y: ly, t: TIERS[m[1].toLowerCase()], k: TYPES[m[2].toLowerCase()] });
    }
    /* Confirm warm Scout Report cream background right behind the detected troop cards */
    const warm = hits.filter(h => creamShare(h.x, h.y + 10 * s, h.x + 190 * s, h.y + 52 * s) > 0.35 || creamShare(h.x + 140 * s, h.y - 24 * s, h.x + 240 * s, h.y + 20 * s) > 0.4);
    if (!warm.length) return null;
    /* Infer exact scale (ss) and horizontal origin (ox) from left/right column gap (423.9) or row gap (133) */
    const xs = warm.map(h => h.x).sort((a, b) => a - b);
    let ss = s;
    const xSpan = xs[xs.length - 1] - xs[0];
    const hasTwoCols = xSpan > 260 * s && xSpan < 580 * s;
    if (hasTwoCols) {
      const split = (xs[0] + xs[xs.length - 1]) / 2;
      const lx = warm.filter(h => h.x < split).map(h => h.x).sort((a, b) => a - b);
      const rx = warm.filter(h => h.x >= split).map(h => h.x).sort((a, b) => a - b);
      const med = a => a[Math.floor(a.length / 2)];
      const sx = (med(rx) - med(lx)) / 423.9;
      if (sx > 0.2 && sx < 4 && Math.abs(sx / s - 1) > 0.04) ss = sx;
    } else {
      const ys = warm.map(h => h.y).sort((a, b) => a - b);
      const dy = ys[ys.length - 1] - ys[0];
      if (dy > 90 * s) {
        const steps = Math.max(1, Math.round(dy / (133 * s)));
        const sy = dy / (steps * 133);
        if (sy > 0.2 && sy < 4 && Math.abs(sy / s - 1) > 0.05) ss = sy;
      }
    }
    const splitX = hasTwoCols ? (xs[0] + xs[xs.length - 1]) / 2 : 400 * ss;
    const colOf = x => (hasTwoCols ? (x >= splitX ? 1 : 0) : Math.abs(x - 589.8 * ss) < Math.abs(x - 165.9 * ss) ? 1 : 0);
    const oxs = warm.map(h => h.x - (colOf(h.x) ? 589.8 : 165.9) * ss).sort((a, b) => a - b);
    const ox = oxs[Math.floor(oxs.length / 2)];
    const colX = c => ox + (c ? 589.8 : 165.9) * ss;
    const darkInk = i => clamp((180 - (d[i] + d[i + 1] + d[i + 2]) / 3) / 75);
    const darkerInk = i => clamp((155 - (d[i] + d[i + 1] + d[i + 2]) / 3) / 65);
    /* Refine vertical text center of a troop name from its dark brown ink rows */
    const textCenter = (y, c) => {
      const x0 = Math.max(0, Math.round(colX(c)));
      const x1 = Math.min(W, Math.round(colX(c) + 195 * ss));
      const rows = [];
      for (let yy = Math.max(0, Math.round(y - 26 * ss)); yy < Math.min(H, Math.round(y + 26 * ss)); yy += 1) {
        let n = 0;
        for (let xx = x0; xx < x1; xx += 1) {
          const i = (yy * W + xx) * 4;
          if ((d[i] + d[i + 1] + d[i + 2]) / 3 < 135) n += 1;
        }
        if (n < 5 * ss) continue;
        const b = rows[rows.length - 1];
        if (b && yy - b[1] < 3) b[1] = yy;
        else rows.push([yy, yy]);
      }
      const fit = rows.filter(b => b[1] - b[0] > 7 * ss && b[1] - b[0] < 32 * ss).map(b => b[0] + 11 * ss);
      return fit.sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0] || null;
    };
    const cells = new Map();
    const firstY = Math.min(...warm.map(h => textCenter(h.y, colOf(h.x)) || h.y));
    const slotKey = (r, c) => `${r} ${c}`;
    for (const h of warm) {
      const c = colOf(h.x);
      const y = textCenter(h.y, c) || h.y;
      const r = Math.round((y - firstY) / (133 * ss));
      if (!cells.has(slotKey(r, c))) cells.set(slotKey(r, c), { r, c, y, t: h.t, k: h.k });
    }
    /* Probe empty grid slots on the same rows (and 1 row above/below) so a card skipped by full-page OCR isn't lost */
    const rs = [...cells.values()].map(o => o.r);
    const minR = Math.min(...rs) - 1;
    const maxR = Math.max(...rs) + 1;
    for (let r = minR; r <= maxR; r += 1) {
      for (const c of [0, 1]) {
        if (cells.has(slotKey(r, c))) continue;
        const ry = firstY + r * 133 * ss;
        const cx = colX(c);
        if (cx < -10 * ss || cx + 190 * ss > W + 10 * ss || ry - 20 * ss < 0 || ry + 45 * ss > H) continue;
        if (creamShare(cx, ry + 12 * ss, cx + 180 * ss, ry + 50 * ss) < 0.45) continue;
        const y = textCenter(ry, c);
        if (!y) continue;
        const text = (await ocr(clean(img, { x: Math.max(0, cx - 6 * ss), y: Math.max(0, y - 22 * ss), w: 255 * ss, h: 42 * ss }, 3 / ss, darkInk), { mode: 'line' })).text;
        const m = text.match(SCOUT_TROOP);
        if (m) cells.set(slotKey(r, c), { r, c, y, t: TIERS[m[1].toLowerCase()], k: TYPES[m[2].toLowerCase()] });
      }
    }
    const bare = (x, y) => {
      let n = 0;
      for (let k = -8; k <= 8; k += 1) if (isCream(x, y + k * ss)) n += 1;
      return n > 14;
    };
    const readCount = async (cx, cy) => {
      const box = { x: Math.max(0, cx - 6 * ss), y: Math.max(0, cy + 18 * ss), w: Math.min(W - Math.max(0, cx - 6 * ss), 210 * ss), h: 44 * ss };
      const seen = [];
      for (const [ink, sc] of [[darkInk, 3], [darkInk, 4], [darkerInk, 4], [darkInk, 5]]) {
        const parsed = parseScoutCount((await ocr(clean(img, box, sc / ss, ink), { mode: 'line', chars: '0123456789.,KM' })).text);
        if (!parsed) continue;
        if (seen.some(o => o.n === parsed.n)) return parsed.n;
        seen.push(parsed);
      }
      const withDot = seen.find(o => o.dot);
      return withDot ? withDot.n : seen.length ? seen[0].n : null;
    };
    const readBadge = async (cx, cy) => {
      const bx = cx - 24 * ss;
      const by = cy - 18 * ss;
      if (by - 18 * ss < 0 || bx - 18 * ss < 0) return null;
      if (bare(bx + 14 * ss, by)) return 0;
      for (const [n, dx, dy] of [[30, 0, 0], [30, 0, 3], [30, 0, -3], [32, 0, 0], [34, 0, 0], [30, 2, 2], [28, 0, 0]]) {
        const v = await badge(img, around(bx + dx * ss, by + dy * ss, n, n, ss), ocr, ss, ref);
        if (v) return v;
      }
      return null;
    };
    const out = { kind: 'troops', source: 'scout', tab: null, list: [], cut: false, lost: 0, total: null };
    const ordered = [...cells.values()].sort((a, b) => a.r - b.r || a.c - b.c);
    for (const cell of ordered) {
      const cx = colX(cell.c);
      if (cell.y + 56 * ss > H || cell.y - 32 * ss < 0) { out.cut = true; continue; }
      const n = await readCount(cx, cell.y);
      const fc = await readBadge(cx, cell.y);
      out.list.push({ k: cell.k, t: cell.t, fc, n });
    }
    return out.list.length ? out : null;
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
    if (img.width / img.height < 0.57) return img; // a phone's screen is narrower and has none
    return blurredBars(plainSides(img));
  }
  /* One colour from top to bottom */
  function plainSides(img) {
    const { data: d, width: W, height: H } = img;
    const flat = x => { for (let y = 0; y < H; y += 1) for (let c = 0; c < 3; c += 1) if (Math.abs(d[(y * W + x) * 4 + c] - d[x * 4 + c]) > 8) return false; return true; };
    let left = 0;
    let right = W;
    while (left < W / 2 && flat(left)) left += 1;
    while (right > W / 2 && flat(right - 1)) right -= 1;
    return right - left > W / 4 && right - left < W ? cut(img, left, 0, right - left, H) : img;
  }
  function blurredBars(img) {
    const { data: d, width: W, height: H } = img;
    const step = (x, y, n) => { const i = (y * W + x) * 4; const j = i + 4 * n; return Math.max(Math.abs(d[i] - d[j]), Math.abs(d[i + 1] - d[j + 1]), Math.abs(d[i + 2] - d[j + 2])); };
    const share = (x, n, limit) => { let k = 0; let all = 0; for (let y = 0; y < H; y += 2) { all += 1; if (step(x, y, n) > limit) k += 1; } return k / all; };
    const line = x => share(x, 3, 10) > 0.9;
    const most = Math.round((W > H ? 0.42 : 0.3) * W);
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
    return cut(img, left, 0, right - left, H);
  }
  /* A part of the picture. What lies outside of it is black. */
  function cut(img, x, y, w, h) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
    const from = Math.max(0, x);
    const to = Math.min(img.width, x + w);
    for (let row = Math.max(0, -y); row < h && row + y < img.height; row += 1) if (to > from) data.set(img.data.subarray(((row + y) * img.width + from) * 4, ((row + y) * img.width + to) * 4), (row * w + from - x) * 4);
    return { data, width: w, height: h };
  }

  /* A small game window is drawn larger for the text reader, because small letters are hard to read. Digits and badges are
     read from the picture itself: drawing it larger blurs their edges. */
  function grown(img) {
    const k = 920 / img.width;
    if (k < 1.15) return img;
    const { data: d, width: W, height: H } = img;
    const h = Math.round(H * k);
    const data = new Uint8ClampedArray(920 * h * 4);
    for (let y = 0; y < h; y += 1) {
      const v = clampTo((y + 0.5) / k - 0.5, H - 1);
      const y0 = Math.floor(v);
      const down = y0 < H - 1 ? W * 4 : 0;
      for (let x = 0; x < 920; x += 1) {
        const u = clampTo((x + 0.5) / k - 0.5, W - 1);
        const x0 = Math.floor(u);
        const i = (y0 * W + x0) * 4;
        const next = x0 < W - 1 ? 4 : 0;
        for (let c = 0; c < 4; c += 1) data[(y * 920 + x) * 4 + c] = (d[i + c] * (1 - u + x0) + d[i + next + c] * (u - x0)) * (1 - v + y0) + (d[i + down + c] * (1 - u + x0) + d[i + down + next + c] * (u - x0)) * (v - y0);
      }
    }
    return { data, width: 920, height: h };
  }
  const clampTo = (v, max) => Math.min(Math.max(v, 0), max);

  /* ---- Where the game is ----
     The game always draws itself as if the screen were 920 wide: these words stood at the same places, within 2, on an iPhone, an iPad and in
     BlueStacks. So they tell where the game lies in a picture and how large it is, whatever is around it: a desktop, the frame of a window,
     bars. Each has its left and right end, and in Troops Preview how far below the title it stands (other screens stretch with the height). */
  const WORDS = {
    profile: [['Chief', 122, 223, 0], ['Profile', 235, 360, 0], ['Kills', 360, 422], ['Alliance', 358, 470], ['State', 359, 426], ['Gift', 350, 407], ['Showcase', 416, 570], ['Skins', 83, 155], ['Troops', 299, 394], ['Leaderboard', 487, 660], ['Settings', 746, 855]],
    troops: [['Troops', 122, 253, 0], ['Preview', 267, 422, 0], ['All', 151, 190, 117], ['City', 431, 490, 128], ['Wilderness', 670, 828, 125], ['Total', 94, 164, 218], ['Troops', 173, 270, 221], ['March', 374, 461, 218], ['Queue', 471, 555, 220], ['Injured', 652, 749, 221]]
  };
  /* The gear window stands at the left or the right */
  const WINDOWS = [[['Gear', 62, 135], ['Charm', 62, 165]], [['Gear', 255, 328], ['Charm', 255, 357]]];
  const plain = t => t.replace(/[^A-Za-z]/g, '').toLowerCase();
  function locate(words, width) {
    let best = null;
    const lists = [...WINDOWS.map(w => WORDS.profile.concat(w)), WORDS.troops];
    for (const list of lists) {
      const hits = words.flatMap(w => list.filter(a => a[0].toLowerCase() === w.t).map(a => ({ w, a })));
      for (const p of hits) for (const q of hits) {
        /* Any two words give a place and a size, and the others have to fit */
        const far = q.a[2] - p.a[1];
        if (far < 60) continue;
        const s = (q.w.x1 - p.w.x0) / (q.a[2] - p.a[1]);
        const x = p.w.x0 - p.a[1] * s;
        if (s < 0.25 || s > 4) continue;
        const near = hits.filter(({ w, a }) => Math.abs(w.x0 - x - a[1] * s) < 7 * s && Math.abs(w.x1 - x - a[2] * s) < 7 * s);
        const top = near.find(h => h.a[3] === 0);
        const fit = near.filter(({ w, a }) => !top || (a[3] === undefined ? w.y > top.w.y + 200 * s : Math.abs(w.y - top.w.y - a[3] * s) < 12 * s));
        const kinds = new Set(fit.map(h => h.a)).size;
        if (kinds >= 3 && (!best || kinds > best.kinds)) best = { kinds, fit, top };
      }
    }
    if (!best) return locateCamp(words, width);
    /* The game fills most pictures. When its words stand where they would then, nothing is measured, because that is less exact. */
    const u = width / 920;
    if (best.fit.every(({ w, a }) => Math.abs(w.x0 - a[1] * u) < 7 * u && Math.abs(w.x1 - a[2] * u) < 7 * u)) return { s: u, x: 0, whole: true };
    /* The line that fits all ends of these words best. An end that the text reader put a little off is left out. */
    let ends = best.fit.flatMap(({ w, a }) => [[a[1], w.x0], [a[2], w.x1]]);
    for (;;) {
      const mean = k => ends.reduce((sum, e) => sum + e[k], 0) / ends.length;
      const [mx, my] = [mean(0), mean(1)];
      const s = ends.reduce((sum, e) => sum + (e[0] - mx) * (e[1] - my), 0) / ends.reduce((sum, e) => sum + (e[0] - mx) ** 2, 0);
      const off = ends.map(e => Math.abs(e[1] - my - (e[0] - mx) * s) / s);
      const worst = off.indexOf(Math.max(...off));
      if (off[worst] < 2 || ends.length < 5) return { s, x: my - mx * s, y: best.top ? best.top.w.y - 49 * s : null };
      ends = ends.filter((e, k) => k !== worst);
    }
  }

  /* A picture cut above the row of portraits still has the troop's name, in the middle at the top */
  const TITLE = { infantry: 184, lancer: 159, marksman: 218 };
  function locateCamp(words, width) {
    if (words.some(w => /^(preview|queue|injured)$/.test(w.t))) return null;
    const titles = words.filter(w => TITLE[w.t]).map(w => ({ w, tier: words.find(o => TIERS[o.t] && o.x1 < w.x0 && w.x0 - o.x1 < (w.x1 - w.x0) / 3 && Math.abs(o.y - w.y) < (w.x1 - w.x0) / 8) })).filter(o => o.tier)
      /* "Training 1491 Helios Infantry" further down is no title */
      .filter(({ w, tier }) => !words.some(o => o.x1 < tier.x0 && tier.x0 - o.x1 < (w.x1 - w.x0) / 3 && Math.abs(o.y - w.y) < (w.x1 - w.x0) / 8));
    if (titles.length !== 1) return null;
    const [{ w, tier }] = titles;
    const s = (w.x1 - w.x0) / TITLE[w.t];
    const x = (tier.x0 + w.x1) / 2 - 460 * s;
    const u = width / 920;
    return Math.abs(s / u - 1) < 0.06 && Math.abs(x) < 0.04 * width ? { s: u, x: 0, whole: true } : { s, x, y: w.y - 54 * s };
  }

  /* What one screenshot shows, or { kind: null }. { kind: 'lost' } is a wide picture in which the game isn't found. */
  async function read(picture, ocr, ref) {
    const camp = campRow(picture);
    const found = camp && await readCamp(picture, camp, ocr, ref);
    if (found) return found;
    let img = withoutBars(picture);
    let seen = await ocr(img, {});
    const place = locate((seen.words || []).filter(w => w.sure > 35).map(w => ({ t: plain(w.text), x0: w.x0, x1: w.x1, y: (w.y0 + w.y1) / 2 })), img.width);
    if (place && !place.whole) {
      const { s } = place;
      const top = place.y === null ? 0 : Math.round(place.y);
      img = cut(img, Math.round(place.x), top, Math.round(920 * s), Math.min(img.height - top, Math.round(2080 * s)));
      const large = grown(img);
      const k = large.width / img.width;
      seen = await ocr(large, {});
      const back = list => (list || []).map(l => ({ ...l, x0: l.x0 / k, x1: l.x1 / k, y0: l.y0 / k, y1: l.y1 / k }));
      seen = { lines: back(seen.lines), words: back(seen.words) };
    }
    const allLines = seen.lines || [];
    const allRaw = allLines.map(l => l.text).join('\n');
    const compHint = /Chief.{0,3}Gear.{0,3}Comparison/i.test(allRaw) || /Hero.{0,3}Comparison/i.test(allRaw) || (/(Losses|Injured|Survivors)/i.test(allRaw) && /Source/i.test(allRaw));
    const knownWide = /(Gear|Charm)\s?Stats|\bID\s?[:;.]?\s?\d{5}|(Kills|Alliance)\s?:/i.test(allRaw) || compHint || SCOUT_TROOP.test(allRaw);
    if (!place && picture.width > picture.height && !knownWide) {
      const compWide = await readComparison(img, allLines, ocr, img.width / 920, ref);
      if (compWide.kind) return compWide;
      return { kind: 'lost' };
    }
    const s = img.width / 920;
    const lines = allLines.filter(l => l.sure > 35);
    const all = lines.map(l => l.text).join('\n');
    const gear = /(Gear|Charm)\s?Stats/i.test(all);
    const preview = /Troops\s+Preview/i.test(all) || (/March\s+Queue/i.test(all) && /Injured/i.test(all));
    /* Scout Report troop rows can appear above Stat Bonuses at any scroll height, so check them before Stat Bonuses */
    if (!gear && !preview && SCOUT_TROOP.test(allRaw)) {
      const scout = await readScoutTroops(img, allLines, seen.words, ocr, s, ref);
      if (scout) return scout;
    }
    const rows = (all.match(/(Infantry|Lancer|Marksman)\s+(Attack|Defense|Lethality|Health)/gi) || []).length;
    const types = new Set((all.match(/(Infantry|Lancer|Marksman)(?=\s+(Attack|Defense|Lethality|Health))/gi) || []).map(t => t.toLowerCase())).size;
    /* A report has a number on both sides of each label */
    if (rows >= 3 && lines.filter(l => /^\+\d+\.\d%/.test(l.text) && l.x0 > 560 * s).length >= 3) return readRows(img, lines, ocr, s, true);
    if (/Overpowered/i.test(all)) return { kind: 'power' };
    /* The window of a Legendary piece also has a Deployment Capacity, so its headings come first */
    if ((!gear && /Bonus\W{0,3}Overview|Battle Victories|Deployment Capacity|Expert Power|Healing Speed|Defender Troops/i.test(all)) || (rows >= 3 && types > 1)) return readRows(img, lines, ocr, s, false);
    if (gear) return readGear(img, lines, ocr, s, ref, seen.words);
    if (compHint) {
      const comp = await readComparison(img, allLines, ocr, s, ref);
      if (comp.kind) return comp;
    }
    if (/\bID\s?[:;.]?\s?\d{5}/.test(all) || (/(Kills|Alliance)\s?:/i.test(all) && /State\s?:/i.test(all))) return (await readProfile(img, lines, ocr, s, ref)) || { kind: null };
    if (preview) return readPreview(img, lines, ocr, s, ref);
    const titles = list => list.filter(l => l.y0 < 0.16 * img.height && /\w+\s+(Infantry|Lancer|Marksman)\b(?!\s+Camp)/i.test(l.text)).sort((a, b) => a.y0 - b.y0)[0];
    let title = titles(lines);
    if (!title && /\bCamp\b/i.test(all)) {
      /* The title is easily missed among the picture. Look for it alone, at the top. */
      const k = 2 / s;
      const top = clean(img, { x: 110 * s, y: 0, w: 700 * s, h: 0.13 * img.height }, k, white(img.data));
      title = titles((await ocr(top, {})).lines.map(l => ({ ...l, y0: (l.y0 - 20) / k, y1: (l.y1 - 20) / k })));
    }
    if (title) return campFrom(img, title.text, { s, x: 0 }, (title.y0 + title.y1) / 2, ocr, ref);
    /* Fallback: tightly cropped Chief Gear Comparison with no text headers at all */
    const compFallback = await readComparison(img, allLines, ocr, s, ref);
    if (compFallback.kind) return compFallback;
    return { kind: null };
  }

  const api = { read, withoutBars, locate };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Screens = api;
}(typeof self === 'undefined' ? globalThis : self));
