/* Reads Whiteout Survival poll screenshots in the officer's browser. Nothing is sent anywhere.
   "Voted Members": the player cards behind an option's ! button, each with a name, city power and Furnace level.
   Cards are found by their blue, numbers by the shapes of the game's digits. Names are left to a text reader (see app.js);
   this file gives it a clean picture of each name, and a fingerprint that finds the same name again in other screenshots.
   A number that is not clearly readable comes back as null. How it works and its limits: docs/READER.md.
   A picture is { data, width, height } with four bytes a pixel, as canvas getImageData gives it. */
(function (root) {
  'use strict';
  const GW = 14; const GH = 20; // digit shapes are compared on a grid this size
  const FW = 96; const FH = 12; // fingerprint of a name
  const FULL = 0.62; // height of a whole card as a share of its blue part's width
  const SURE = 0.86; // likeness a digit needs
  const LEAD = 0.04; // and by how much it has to beat every other character

  /* Connected groups of marked points, with their boxes */
  function groups(mask, w, h, min) {
    const label = new Int32Array(w * h);
    const stack = new Int32Array(w * h);
    const list = [];
    for (let s = 0; s < mask.length; s += 1) {
      if (!mask[s] || label[s]) continue;
      const g = { id: list.length + 1, x0: w, y0: h, x1: 0, y1: 0, n: 0 };
      let top = 0;
      stack[top++] = s;
      label[s] = g.id;
      while (top) {
        const p = stack[--top];
        const x = p % w;
        const y = (p - x) / w;
        g.n += 1;
        if (x < g.x0) g.x0 = x;
        if (x > g.x1) g.x1 = x;
        if (y < g.y0) g.y0 = y;
        if (y > g.y1) g.y1 = y;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy += 1) {
          for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx += 1) {
            const q = yy * w + xx;
            if (mask[q] && !label[q]) { label[q] = g.id; stack[top++] = q; }
          }
        }
      }
      list.push(g);
    }
    return { label, list: list.filter(g => g.n >= min) };
  }

  /* A part of the picture as ink from 0 to 1, resized by `scale` */
  function inkMap(img, box, scale, ink) {
    const w = Math.max(1, Math.round(box.w * scale));
    const h = Math.max(1, Math.round(box.h * scale));
    const map = new Float32Array(w * h);
    const at = (x, y) => ink((Math.min(img.height - 1, Math.max(0, y)) * img.width + Math.min(img.width - 1, Math.max(0, x))) * 4);
    for (let y = 0; y < h; y += 1) {
      const sy = box.y + (y + 0.5) / scale - 0.5;
      const y0 = Math.floor(sy);
      const fy = sy - y0;
      for (let x = 0; x < w; x += 1) {
        const sx = box.x + (x + 0.5) / scale - 0.5;
        const x0 = Math.floor(sx);
        const fx = sx - x0;
        map[y * w + x] = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
      }
    }
    return { map, w, h };
  }

  /* The average of a box of the map on a gw x gh grid */
  function grid(ink, box, gw, gh, keep) {
    const out = new Float32Array(gw * gh);
    const bw = box.x1 - box.x0 + 1;
    const bh = box.y1 - box.y0 + 1;
    const S = 3;
    for (let gy = 0; gy < gh; gy += 1) {
      for (let gx = 0; gx < gw; gx += 1) {
        let sum = 0;
        for (let k = 0; k < S * S; k += 1) {
          const x = box.x0 + Math.min(bw - 1, Math.floor((gx + (k % S + 0.5) / S) / gw * bw));
          const y = box.y0 + Math.min(bh - 1, Math.floor((gy + (Math.floor(k / S) + 0.5) / S) / gh * bh));
          const p = y * ink.w + x;
          if (!keep || !ink.label[p] || keep.has(ink.label[p])) sum += ink.map[p];
        }
        out[gy * gw + gx] = sum / (S * S);
      }
    }
    return out;
  }
  /* Ready to compare: mean 0, length 1 */
  function unit(v) {
    let mean = 0;
    v.forEach(x => { mean += x; });
    mean /= v.length;
    let len = 0;
    v.forEach((x, i) => { v[i] = x - mean; len += v[i] * v[i]; });
    len = Math.sqrt(len) || 1;
    v.forEach((x, i) => { v[i] = x / len; });
    return v;
  }
  const dot = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i]; return sum; };

  /* Groups of ink from left to right */
  function letters(ink, min, cut) {
    const mask = new Uint8Array(ink.map.length);
    ink.map.forEach((v, i) => { mask[i] = v > cut ? 1 : 0; });
    const { label, list } = groups(mask, ink.w, ink.h, min);
    ink.label = label;
    return list.sort((a, b) => a.x0 - b.x0).map(g => ({ x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1, ids: new Set([g.id]) }));
  }

  /* Which character a group is: { c, score, second } */
  function character(ink, g, set) {
    const mine = unit(grid(ink, g, GW, GH, g.ids));
    const ratio = (g.x1 - g.x0 + 1) / (g.y1 - g.y0 + 1);
    let best = { c: '', score: -1 };
    let second = -1;
    set.forEach(t => {
      const score = dot(mine, t.v) - 0.35 * Math.abs(Math.log(ratio / t.r));
      if (score > best.score) {
        if (t.c !== best.c) second = best.score;
        best = { c: t.c, score };
      } else if (t.c !== best.c && score > second) second = score;
    });
    return { ...best, second };
  }
  const sure = r => r.score >= SURE && r.score - r.second >= LEAD;

  /* One character, or up to three that touch. Null when it isn't clear. */
  function charactersOf(ink, g, set, depth) {
    const whole = character(ink, g, set);
    if (sure(whole)) return [whole];
    const w = g.x1 - g.x0 + 1;
    const h = g.y1 - g.y0 + 1;
    if (w < 0.8 * h || depth > 1) return null;
    let best = null;
    for (let x = g.x0 + Math.round(0.25 * h); x < g.x1 - 0.25 * h; x += 1) {
      const first = character(ink, { ...g, x1: x }, set);
      if (!sure(first)) continue;
      const rest = charactersOf(ink, { ...g, x0: x + 1 }, set, depth + 1);
      if (!rest) continue;
      const score = Math.min(first.score, ...rest.map(r => r.score));
      if (!best || score > best.score) best = { list: [first, ...rest], score };
    }
    return best && best.list;
  }

  /* The text of one number, or null when anything in it is in doubt */
  function number(ink, list, set) {
    if (!list.length) return null;
    const tall = Math.max(...list.map(g => g.y1 - g.y0 + 1));
    const line = list.find(g => g.y1 - g.y0 + 1 >= 0.9 * tall);
    let text = '';
    for (const g of list) {
      const h = g.y1 - g.y0 + 1;
      if (h < 0.4 * tall) {
        if (g.y0 < line.y0 + 0.6 * tall) return null; // a mark, but not at the foot of the line
        text += '.';
        continue;
      }
      const parts = h < 0.85 * tall ? null : charactersOf(ink, g, set, 0);
      if (!parts) return null;
      parts.forEach(r => { text += r.c; });
    }
    return text;
  }

  /* The game writes city power as 816.6M or 1.4B: always one decimal. In millions, or null. */
  function powerOf(text) {
    const m = String(text || '').trim().match(/^([1-9]\d{0,2}|0)\.(\d)([KMB])$/);
    return m ? Math.round(+`${m[1]}.${m[2]}` * { K: 0.001, M: 1, B: 1000 }[m[3]] * 10000) / 10000 : null;
  }

  const blue = (d, i) => d[i + 2] >= 200 && d[i + 2] - d[i] >= 145 && d[i + 1] - d[i] >= 75 && d[i + 1] <= 195 && d[i] <= 85;

  /* The blue part of every player card, right of the picture: { x, y, w, h, full } */
  function findCards(img) {
    const step = Math.max(1, Math.floor(img.width / 1000));
    const w = Math.floor(img.width / step);
    const h = Math.floor(img.height / step);
    const mask = new Uint8Array(w * h);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (blue(img.data, (y * step * img.width + x * step) * 4)) mask[y * w + x] = 1;
    const found = groups(mask, w, h, 300);
    let list = found.list.map(g => {
      /* Blue bits of an avatar can hang on to the card. Its own columns and rows are mostly blue. */
      const cols = new Uint16Array(w);
      const rows = new Uint16Array(h);
      for (let y = g.y0; y <= g.y1; y += 1) for (let x = g.x0; x <= g.x1; x += 1) if (found.label[y * w + x] === g.id) { cols[x] += 1; rows[y] += 1; }
      const wide = (g.x1 - g.x0 + 1) * 0.5;
      const tall = (g.y1 - g.y0 + 1) * 0.5;
      let { x0, x1, y0, y1 } = g;
      while (y0 < y1 && rows[y0] < wide) y0 += 1;
      while (y1 > y0 && rows[y1] < wide) y1 -= 1;
      while (x0 < x1 && cols[x0] < tall) x0 += 1;
      while (x1 > x0 && cols[x1] < tall) x1 -= 1;
      return { x: x0 * step, y: y0 * step, w: (x1 - x0 + 1) * step, h: (y1 - y0 + 1) * step, n: g.n * step * step };
    }).filter(c => c.w >= 90 && c.h >= 0.1 * c.w && c.h <= 0.72 * c.w && c.n > 0.45 * c.w * c.h);
    if (!list.length) return [];
    /* All cards are equally wide, and their right edge is the clean one */
    const widths = list.map(c => c.w).sort((a, b) => a - b);
    const mid = widths[Math.floor(widths.length / 2)];
    list = list.filter(c => Math.abs(c.w / mid - 1) < 0.15).map(c => ({ ...c, x: c.x + c.w - mid, w: mid }));
    const full = c => c.h > (FULL - 0.045) * c.w;
    const top = Math.min(...list.map(c => c.y));
    const several = list.some(c => c.y > top + 0.3 * mid);
    return list.sort((a, b) => (Math.abs(a.y - b.y) < 0.2 * mid ? a.x - b.x : a.y - b.y)).map(c => {
      /* A short card in the first row lost its top, where the name is; a short one in the last row lost its foot */
      const cutTop = !full(c) && several && c.y < top + 0.3 * mid;
      return { x: c.x, y: c.y, w: c.w, h: c.h, full: full(c), cutTop };
    });
  }

  const part = (c, x0, y0, x1, y1) => ({ x: Math.round(c.x + x0 * c.w), y: Math.round(c.y + y0 * c.w), w: Math.round((x1 - x0) * c.w), h: Math.round((y1 - y0) * c.w) });
  const clamp = v => Math.min(1, Math.max(0, v));

  /* The name's ink, without the card's round corner, and its box */
  function nameInk(img, c) {
    const d = img.data;
    const ink = inkMap(img, part(c, 0.035, 0.012, 0.972, 0.252), 740 / c.w, i => clamp((d[i] - 95) / 140));
    const mask = new Uint8Array(ink.map.length);
    ink.map.forEach((v, i) => { mask[i] = v > 0.3 ? 1 : 0; });
    const { label, list } = groups(mask, ink.w, ink.h, 1);
    /* Text never touches the edges of this box, the corner does */
    const text = list.filter(g => g.n >= 14 && g.y0 > 1 && g.x1 < ink.w - 2 && g.y1 < ink.h - 2);
    if (!text.length) return null;
    const drop = new Set(list.filter(g => !text.includes(g)).map(g => g.id));
    for (let i = 0; i < ink.map.length; i += 1) if (drop.has(label[i])) ink.map[i] = 0;
    /* Soft rims of dropped parts */
    const b = { x0: Math.min(...text.map(g => g.x0)), x1: Math.max(...text.map(g => g.x1)), y0: Math.min(...text.map(g => g.y0)), y1: Math.max(...text.map(g => g.y1)) };
    return { ...ink, b };
  }

  /* A name as 96 x 12 steps of grey, small enough to keep. The first character holds the width to height ratio. */
  function fingerprint(ink) {
    const v = grid(ink, ink.b, FW, FH);
    const ratio = Math.min(63, Math.round((ink.b.x1 - ink.b.x0 + 1) / (ink.b.y1 - ink.b.y0 + 1) * 3));
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let s = A[ratio];
    for (let i = 0; i < v.length; i += 2) s += A[Math.round(clamp(v[i]) * 7) * 8 + Math.round(clamp(v[i + 1]) * 7)];
    return s;
  }
  const cache = new Map();
  function opened(fp) {
    if (!cache.has(fp)) {
      const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
      const v = new Float32Array(FW * FH);
      for (let i = 0; i < v.length / 2; i += 1) { const n = A.indexOf(fp[i + 1]); v[2 * i] = n >> 3; v[2 * i + 1] = n & 7; }
      cache.set(fp, { v: unit(v), r: Math.max(1, A.indexOf(fp[0])) / 3 });
    }
    return cache.get(fp);
  }
  /* How alike two names look: 1 is the same picture */
  function alike(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    const p = opened(a);
    const q = opened(b);
    const off = Math.abs(Math.log(p.r / q.r));
    if (off > 0.35) return 0;
    return dot(p.v, q.v) - 0.5 * Math.max(0, off - 0.06);
  }

  function readPower(img, c, ref) {
    const d = img.data;
    const ink = inkMap(img, part(c, 0.182, 0.262, 0.86, 0.405), 740 / c.w, i => clamp((d[i] - 95) / 140));
    for (const cut of [0.5, 0.65, 0.8]) {
      const text = number(ink, letters(ink, 12, cut), ref.power);
      if (powerOf(text) !== null) return text;
    }
    return null;
  }

  /* The number on the orange Fire Crystal badge */
  function badgeInk(img, c) {
    const d = img.data;
    return inkMap(img, part(c, 0.205, 0.4, 0.37, 0.57), 740 / c.w, i => clamp((Math.min(d[i], d[i + 1], d[i + 2]) - 150) / 80));
  }
  function badgeDigits(ink, cut) {
    const all = letters(ink, 20, cut);
    return all.filter(g => { const h = (g.y1 - g.y0 + 1) / ink.h; return h > 0.33 && h < 0.62 && g.y0 > 0.12 * ink.h && g.y1 < 0.88 * ink.h; });
  }
  function readLevel(img, c, ref) {
    const d = img.data;
    /* Only an orange badge is a Fire Crystal level */
    let orange = 0;
    const box = part(c, 0.215, 0.41, 0.36, 0.56);
    for (let y = box.y; y < Math.min(img.height, box.y + box.h); y += 1) for (let x = box.x; x < box.x + box.w; x += 1) { const i = (y * img.width + x) * 4; if (d[i] > 120 && d[i] - d[i + 2] > 60) orange += 1; }
    if (orange < 0.2 * box.w * box.h) return null;
    const ink = badgeInk(img, c);
    for (const cut of [0.5, 0.65, 0.8]) {
      const text = number(ink, badgeDigits(ink, cut), ref.level);
      if (text && /^([1-9]|10)$/.test(text)) return +text;
    }
    return null;
  }

  /* Every readable card of one screenshot. `missed` counts cards too cut off to use. */
  function read(img, ref) {
    const cards = findCards(img);
    let missed = 0;
    const list = [];
    cards.forEach(c => {
      const name = c.cutTop || c.h < 0.3 * c.w ? null : nameInk(img, c);
      if (!name) { missed += 1; return; }
      list.push({
        box: c, full: c.full, fp: fingerprint(name), ink: name,
        power: c.h > 0.385 * c.w ? readPower(img, c, ref) : null, level: c.h > 0.575 * c.w ? readLevel(img, c, ref) : null,
        crop: { x: c.x, y: c.y, w: c.w, h: Math.round(0.255 * c.w) }
      });
    });
    return { cards: list, missed };
  }

  /* Bars of the poll's own screen: one per option, with where its title and its number of votes stand */
  function findBars(img) {
    const { width: W, height: H, data: d } = img;
    const bar = i => (d[i] < 110 && d[i + 2] - d[i] > 110 && d[i + 1] > 115) || (Math.abs(d[i] - 166) < 14 && Math.abs(d[i + 1] - 184) < 14 && Math.abs(d[i + 2] - 214) < 14);
    const rows = [];
    for (let y = 0; y < H; y += 1) {
      let best = 0; let end = 0; let run = 0; let gap = 0;
      for (let x = 0; x < W; x += 2) {
        if (bar((y * W + x) * 4)) { run += 2 + gap; gap = 0; if (run > best) { best = run; end = x; } } else if (run && gap < 4) gap += 2; else { run = 0; gap = 0; }
      }
      const last = rows[rows.length - 1];
      if (best > 0.12 * W && best < 0.95 * W) {
        if (last && y - last.y1 <= 2 && Math.abs(last.x1 - end) < 12) { last.y1 = y; last.x0 = Math.min(last.x0, end - best); }
        else rows.push({ x0: end - best, x1: end, y0: y, y1: y });
      }
    }
    const good = rows.filter(r => { const s = (r.y1 - r.y0 + 1) / (r.x1 - r.x0); return s > 0.015 && s < 0.05; });
    if (!good.length) return [];
    const w = good.map(r => r.x1 - r.x0).sort((a, b) => a - b)[Math.floor(good.length / 2)];
    return good.filter(r => Math.abs((r.x1 - r.x0) / w - 1) < 0.05).map(r => ({
      title: { x: Math.round(r.x0 + 0.07 * w), y: Math.round(r.y0 - 0.115 * w), w: Math.round(0.72 * w), h: Math.round(0.075 * w) },
      votes: { x: Math.round(r.x0 + 0.8 * w), y: Math.round(r.y0 - 0.068 * w), w: Math.round(0.135 * w), h: Math.round(0.058 * w) }
    }));
  }

  /* Black text on white for the text reader, as { data, width, height } */
  function page(ink, b) {
    const pad = 24;
    const w = b.x1 - b.x0 + 1 + 2 * pad;
    const h = b.y1 - b.y0 + 1 + 2 * pad;
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = b.y0; y <= b.y1; y += 1) for (let x = b.x0; x <= b.x1; x += 1) {
      const i = ((y - b.y0 + pad) * w + x - b.x0 + pad) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(255 * (1 - clamp(ink.map[y * ink.w + x])));
    }
    return { data, width: w, height: h };
  }
  const namePage = card => page(card.ink, card.ink.b);
  function powerPage(img, c) {
    const d = img.data;
    const ink = inkMap(img, part(c, 0.182, 0.262, 0.86, 0.405), 740 / c.w, i => clamp((d[i] - 95) / 140));
    return page(ink, { x0: 0, y0: 0, x1: ink.w - 1, y1: ink.h - 1 });
  }
  /* Dark text on a light window */
  function darkPage(img, box, scale) {
    const d = img.data;
    const ink = inkMap(img, box, scale, i => clamp((205 - d[i]) / 95));
    return page(ink, { x0: 0, y0: 0, x1: ink.w - 1, y1: ink.h - 1 });
  }

  /* Reference shapes from data/poll-digits.json */
  function prepare(json) {
    const bytes = s => (typeof atob === 'function' ? Uint8Array.from(atob(s), c => c.charCodeAt(0)) : Uint8Array.from(Buffer.from(s, 'base64')));
    const set = list => list.map(([c, r, s]) => ({ c, r, v: unit(Float32Array.from(bytes(s))) }));
    return { power: set(json.power), level: set(json.level) };
  }

  /* Square frames in one colour: { x, y, w, h } */
  function frames(img, colour, tol) {
    const { width: W, height: H, data: d } = img;
    const mask = new Uint8Array(W * H);
    for (let p = 0; p < mask.length; p += 1) { const i = p * 4; if (Math.abs(d[i] - colour[0]) <= tol && Math.abs(d[i + 1] - colour[1]) <= tol && Math.abs(d[i + 2] - colour[2]) <= tol) mask[p] = 1; }
    return groups(mask, W, H, 60).list.map(g => ({ x: g.x0, y: g.y0, w: g.x1 - g.x0 + 1, h: g.y1 - g.y0 + 1, n: g.n })).filter(c => c.w > 40 && c.n > 1.2 * c.w);
  }
  const api = { read, prepare, alike, powerOf, findCards, findBars, namePage, powerPage, darkPage, build: { frames, character, number, part, inkMap, letters, grid, badgeInk, badgeDigits, clamp, GW, GH } };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PollReader = api;
}(typeof self === 'undefined' ? this : self));
