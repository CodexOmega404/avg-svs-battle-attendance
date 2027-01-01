#!/usr/bin/env node
/* Draws the game's ten Fire Crystal signs, FC1 to FC10, after an in-game screenshot, and saves them as
   images/fire-crystal.webp: ten cells in a row, 180 by 192 pixels each, so that they stay sharp on every screen.
   Usage: node tools/draw_fire_crystals.js   (needs Playwright) */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

/* Width and outline of each digit, 100 high, from Montserrat ExtraBold (SIL Open Font License) */
const DIGITS = {
  0: [88.1, 'M44.1 102Q31.3 102 21.4 95.9Q11.4 89.7 5.7 78.1Q0 66.6 0 50Q0 33.4 5.7 21.9Q11.4 10.3 21.4 4.1Q31.3 -2 44.1 -2Q56.9 -2 66.8 4.1Q76.7 10.3 82.4 21.9Q88.1 33.4 88.1 50Q88.1 66.6 82.4 78.1Q76.7 89.7 66.8 95.9Q56.9 102 44.1 102ZM44.1 78.9Q48.7 78.9 52.2 76Q55.7 73.1 57.7 66.8Q59.7 60.4 59.7 50Q59.7 39.4 57.7 33.1Q55.7 26.9 52.2 24Q48.7 21.1 44.1 21.1Q39.6 21.1 36.1 24Q32.6 26.9 30.5 33.1Q28.4 39.4 28.4 50Q28.4 60.4 30.5 66.8Q32.6 73.1 36.1 76Q39.6 78.9 44.1 78.9Z'],
  1: [46.9, 'M18.6 100V10.1L30.7 21.9H0V0H46.9V100Z'],
  2: [83.0, 'M5.1 100V82.3L42.6 47.3Q46.6 43.6 48.5 40.7Q50.4 37.9 51.1 35.5Q51.7 33.1 51.7 31.1Q51.7 26.3 48.5 23.6Q45.3 20.9 38.9 20.9Q33.4 20.9 28.7 23.3Q24 25.7 21 30.6L0 18.9Q5.6 9.4 16.1 3.7Q26.7 -2 41.4 -2Q53 -2 61.7 1.7Q70.4 5.4 75.4 12.3Q80.3 19.1 80.3 28.4Q80.3 33.3 79 38.1Q77.7 42.9 74.1 48.2Q70.4 53.6 63.3 60.1L33.6 87.6L28.9 77.6H83V100Z'],
  3: [82.4, 'M38.9 102Q28.4 102 18.1 99.4Q7.7 96.9 0 92.1L10.3 70.9Q16.3 74.9 23.6 77Q31 79.1 38 79.1Q45.3 79.1 49.6 76.4Q53.9 73.7 53.9 68.7Q53.9 64.3 50.3 61.6Q46.7 59 38.6 59H26.7V41.1L53.6 12.1L56.3 21.9H5.1V0H77.4V17.7L50.6 46.7L36.7 38.9H44.4Q63.1 38.9 72.8 47.2Q82.4 55.6 82.4 68.7Q82.4 77.3 77.8 84.9Q73.1 92.4 63.6 97.2Q54 102 38.9 102Z'],
  4: [95.3, 'M0 80.9V62.4L44.9 0H74.1L30.6 62.4L17.1 58.4H95.3V80.9ZM52.9 100V80.9L53.7 58.4V41.4H80.4V100Z'],
  5: [82.3, 'M38.7 102Q28.4 102 18 99.4Q7.6 96.9 0 92.1L10.1 70.9Q16.3 74.9 23.5 77Q30.7 79.1 37.9 79.1Q45 79.1 49.4 76.4Q53.9 73.6 53.9 68.6Q53.9 65.6 52.1 63.2Q50.4 60.9 46.3 59.6Q42.1 58.4 34.4 58.4H7.3L12.3 0H76V21.9H22.3L36.7 9.4L33.4 48.9L19 36.4H41.1Q56 36.4 65 40.6Q74 44.9 78.1 51.9Q82.3 59 82.3 67.9Q82.3 76.7 77.6 84.5Q73 92.3 63.4 97.1Q53.9 102 38.7 102Z'],
  6: [85.6, 'M46.3 102Q32.3 102 21.9 96.4Q11.6 90.9 5.8 79.9Q0 68.9 0 52.7Q0 35.3 6.8 23.1Q13.6 10.9 25.5 4.4Q37.4 -2 53.1 -2Q61.6 -2 69.4 -0.1Q77.1 1.9 82.6 5.3L72.3 25.6Q68 22.6 63.4 21.5Q58.7 20.4 53.9 20.4Q42.3 20.4 35.4 27.4Q28.4 34.4 28.4 47.9Q28.4 50.3 28.5 52.9Q28.6 55.6 29 58.3L21.9 52.4Q24.7 47.1 28.8 43.6Q32.9 40 38.5 38.1Q44.1 36.3 51.1 36.3Q60.6 36.3 68.4 40.2Q76.1 44.1 80.9 51.2Q85.6 58.3 85.6 67.9Q85.6 78.3 80.3 85.9Q75 93.6 66.1 97.8Q57.3 102 46.3 102ZM44.6 81.9Q48.6 81.9 51.6 80.3Q54.7 78.7 56.4 75.9Q58.1 73 58.1 69.1Q58.1 63.4 54.4 60Q50.6 56.6 44.4 56.6Q40.3 56.6 37.2 58.1Q34.1 59.7 32.4 62.6Q30.6 65.4 30.6 69.3Q30.6 73 32.3 75.8Q34 78.6 37.1 80.2Q40.3 81.9 44.6 81.9Z'],
  7: [82.9, 'M16.7 100 55.7 10.4 63.3 22.4H12.6L24.1 9.4V37.9H0V0H82.9V17.7L47.6 100Z'],
  8: [86.9, 'M43.4 102Q30.4 102 20.7 98.1Q11 94.3 5.5 87.2Q0 80.1 0 70.6Q0 61.1 5.5 54.5Q11 47.9 20.8 44.4Q30.6 40.9 43.4 40.9Q56.3 40.9 66.1 44.4Q75.9 47.9 81.4 54.5Q86.9 61.1 86.9 70.6Q86.9 80.1 81.4 87.2Q76 94.3 66.2 98.1Q56.4 102 43.4 102ZM43.4 82.1Q50.3 82.1 54.4 78.9Q58.4 75.6 58.4 69.7Q58.4 64 54.4 60.6Q50.3 57.3 43.4 57.3Q36.6 57.3 32.5 60.6Q28.4 64 28.4 69.7Q28.4 75.6 32.5 78.9Q36.6 82.1 43.4 82.1ZM43.4 38.9Q48.9 38.9 52.1 36.1Q55.4 33.3 55.4 28.4Q55.4 23.3 52.1 20.6Q48.7 17.9 43.4 17.9Q38.1 17.9 34.9 20.6Q31.6 23.3 31.6 28.4Q31.6 33.3 34.9 36.1Q38.1 38.9 43.4 38.9ZM43.4 54.9Q31.7 54.9 22.8 51.6Q13.9 48.3 8.7 42.1Q3.6 35.9 3.6 27.1Q3.6 18.1 8.6 11.7Q13.7 5.3 22.7 1.6Q31.7 -2 43.4 -2Q55.3 -2 64.2 1.6Q73.1 5.3 78.2 11.7Q83.3 18.1 83.3 27.1Q83.3 35.9 78.2 42.1Q73.1 48.3 64.1 51.6Q55.1 54.9 43.4 54.9Z'],
  9: [85.6, 'M32.3 102Q24 102 16.3 100.1Q8.6 98.1 3 94.7L13.3 74.4Q17.6 77.4 22.2 78.5Q26.9 79.6 31.7 79.6Q43.3 79.6 50.1 72.6Q57 65.6 57 52.1Q57 49.7 57 47.1Q57 44.4 56.6 41.7L63.6 47.6Q61 52.9 56.9 56.4Q52.7 60 47.1 61.9Q41.6 63.7 34.4 63.7Q25 63.7 17.2 59.8Q9.4 55.9 4.7 48.8Q0 41.7 0 32.1Q0 21.7 5.3 14.1Q10.6 6.4 19.4 2.2Q28.3 -2 39.1 -2Q53.3 -2 63.6 3.6Q74 9.1 79.8 20.1Q85.6 31 85.6 47.3Q85.6 64.7 78.8 76.9Q72 89.1 60.1 95.6Q48.1 102 32.3 102ZM41.1 43.4Q45.3 43.4 48.4 41.9Q51.6 40.3 53.3 37.4Q55 34.6 55 30.7Q55 27 53.3 24.2Q51.6 21.4 48.4 19.8Q45.3 18.1 41 18.1Q37 18.1 34 19.7Q31 21.3 29.2 24.1Q27.4 26.9 27.4 30.9Q27.4 36.6 31.2 40Q35 43.4 41.1 43.4Z']
};
const [W, H] = [360, 384];
const at = (r, deg) => [r * Math.cos(deg * Math.PI / 180), r * Math.sin(deg * Math.PI / 180)];
const n = v => +v.toFixed(1);
const poly = pts => `M${pts.map(p => p.map(n).join(' ')).join('L')}Z`;
/* A hexagon with its points at the top and the bottom */
const hex = (x, top, side) => [[0, -top], [x, -side], [x, side], [0, top], [-x, side], [-x, -side]];
/* Six petals. Each: from one valley over the rounded tip to the next. `out` is how far the tips reach, `valley` the place between two. */
function star(out, valley, belly, tip) {
  let d = '';
  for (let k = 0; k < 6; k += 1) {
    const a = -90 + 60 * k;
    const p = (along, across) => { const [x, y] = at(along, a); const [u, v] = at(across, a + 90); return `${n(x + u)} ${n(y + v)}`; };
    const [f, g] = [valley * Math.cos(Math.PI / 6), valley / 2];
    d += `${k ? 'L' : 'M'}${p(f, -g)}C${p(...[belly[0], -belly[1]])} ${p(out, -tip)} ${p(out, 0)}C${p(out, tip)} ${p(...belly)} ${p(f, g)}`;
  }
  return `${d}Z`;
}
const gem = (id, dark, main, bright) => `<radialGradient id="${id}" cx=".5" cy=".5" r=".62"><stop offset="0" stop-color="${bright}"/><stop offset=".45" stop-color="${main}"/><stop offset="1" stop-color="${dark}"/></radialGradient>`;
const down = (id, ...stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const FRAMES = {
  brown: { line: '#3B2420', outer: ['#C7AAA0', '#8D6C63', '#8A695F', '#A3857B', '#856259', '#A98D83'], inner: ['#A98A80', '#6A463D', '#85645B', '#8F6F66', '#63413A', '#94756B'] },
  blue: { line: '#1F4F8F', outer: ['#4FA3F2', '#3E8BDD', '#7CD0FF', '#A9F2FF', '#56B4FA', '#58AEF5'], inner: ['#C4FAFF', '#2E77C6', '#63BBFA', '#8FD6FF', '#2D72BF', '#A6EBFF'] },
  purple: { line: '#4A0A66', back: ['#F08CFF', '#A80BE0', '#C511E6', '#B90FE0', '#7D07B8', '#CF45FA'], star: [[0, '#F7B3FF'], [0.35, '#F08BFF'], [0.7, '#DE63F2'], [1, '#B92BCB']], edge: '#FFC4FF', rim: '#6C0F66' },
  gold: { line: '#5A2408', back: ['#FFA98A', '#E85C07', '#EF6A06', '#EB6206', '#B93F04', '#F58A62'], star: [[0, '#FFE9B8'], [0.35, '#FFD382'], [0.7, '#F9B544'], [1, '#DE8D0C']], edge: '#FFF0C6', rim: '#6A1E0A' }
};
const flames = (a, b) => `<path d="M-88 -8C-80 -36 -56 -44 -30 -48L-4 0L-32 56C-54 50 -74 28 -88 -8Z" fill="${a}"/><path d="M88 10C84 -24 62 -40 34 -50L4 0L44 56C66 52 82 36 88 10Z" fill="${b}"/>`;
function low(look, pale) {
  const f = FRAMES[look];
  const [o, m, i] = [hex(152, 170, 85), hex(137, 152, 77), hex(118, 130, 66)];
  const side = (a, b, colors) => colors.map((c, k) => `<path d="${poly([a[k], a[(k + 1) % 6], b[(k + 1) % 6], b[k]])}" fill="${c}" stroke="${c}" stroke-width="1"/>`).join('');
  return `<path d="${poly(o)}" fill="${f.line}" stroke="${f.line}" stroke-width="22" stroke-linejoin="round"/>
    ${f.outer.map((c, k) => `<path d="${poly([o[k], o[(k + 1) % 6], [0, 0]])}" fill="${c}" stroke="${c}" stroke-width="14" stroke-linejoin="round"/>`).join('')}${side(m, i, f.inner)}
    <path d="${poly(i)}" fill="url(#${pale ? 'gemPale' : 'gem'})" stroke="#6E0A0A" stroke-width="7" stroke-linejoin="round"/>
    <path d="${poly([[0, -126], [-112, -63], [-60, -40], [0, -66], [60, -40], [112, -63]])}" fill="${pale ? '#F0684A' : '#FF5A1E'}" opacity=".75"/>
    <path d="${poly([[-112, -60], [-60, -40], [-70, 40], [-112, 62]])}" fill="#8C0000" opacity=".22"/><path d="${poly([[112, -60], [60, -40], [70, 40], [112, 62]])}" fill="#FF6A3A" opacity=".18"/>
    <path d="${poly([[0, 126], [-112, 64], [-70, 40], [0, 76]])}" fill="#7A0006" opacity=".3"/><path d="${poly([[0, 126], [112, 64], [70, 40], [0, 76]])}" fill="#7A0006" opacity=".5"/>
    ${flames(pale ? 'url(#flamePale)' : 'url(#flame)', pale ? 'url(#flamePale)' : 'url(#flame)')}
    <path d="M14 -112L102 -62L92 -52L20 -92Z" fill="#FFD9D0" opacity="${pale ? 0.75 : 0.5}"/>`;
}
function high(look) {
  const f = FRAMES[look];
  const o = hex(164, 182, 92);
  const [outer, mid, inner] = [star(181, 117, [144, 37], 16), star(161, 103, [132, 33], 12), star(138, 86, [116, 31], 10)];
  const facets = f.back.map((c, k) => { const [a, b] = [o[k], o[(k + 1) % 6]]; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return `<path d="${poly([a, m, [0, 0]])}" fill="${c}"/><path d="${poly([m, b, [0, 0]])}" fill="${c}"/><path d="${poly([m, b, [0, 0]])}" fill="#3A0040" opacity=".1"/>`; }).join('');
  return `<path d="${poly(o)}" fill="${f.line}" stroke="${f.line}" stroke-width="10" stroke-linejoin="round"/><g clip-path="url(#hex)">${facets}
    <path d="${outer}" fill="url(#${look})" stroke="${f.rim}" stroke-opacity=".45" stroke-width="8" stroke-linejoin="round"/></g>
    <path d="${outer}" fill="url(#${look})"/><path d="${mid}" fill="none" stroke="${f.edge}" stroke-width="12" stroke-opacity=".6" stroke-linejoin="round"/>
    <path d="${inner}" fill="url(#gemHigh)" stroke="${f.rim}" stroke-width="8" stroke-linejoin="round"/>
    <g clip-path="url(#petals)"><path d="${poly([[0, 0], [-150, -40], [-150, -110], [-44, -76]])}" fill="#E8483A" opacity=".5"/><path d="${poly([[0, 0], [44, -76], [150, -110], [150, -50]])}" fill="#FF5A2A" opacity=".5"/>
    <path d="${poly([[0, 0], [-44, 76], [-150, 120], [-150, 40]])}" fill="#5A0A2A" opacity=".4"/><path d="${poly([[0, 0], [-40, 80], [0, 160], [0, 0]])}" fill="#B01020" opacity=".4"/><path d="${poly([[0, 0], [44, 76], [150, 120], [150, 50]])}" fill="#5A0000" opacity=".4"/>${flames('url(#flamePale)', 'url(#flame)')}
    <path d="M58 -66L124 -84L112 -68L66 -54Z" fill="#FFD0C4" opacity=".5"/></g>`;
}
function number(level) {
  const list = String(level).split('').map(c => DIGITS[c]);
  const [size, gap] = level > 9 ? [1.12, 3] : [1.18, 0];
  const width = list.reduce((a, g) => a + g[0], 0) * size + gap * (list.length - 1);
  let x = -width / 2 - (level > 9 ? 4 : 0);
  const shapes = list.map(([w, d]) => { const s = `<path transform="translate(${n(x)} ${n(-50 * size - 11)}) scale(${size})" d="${d}"/>`; x += w * size + gap; return s; }).join('');
  return `<g fill="#2E120C" stroke="#2E120C" stroke-width="11" stroke-linejoin="round" transform="translate(0 4)">${shapes}</g><g fill="#fff">${shapes}</g>`;
}
const cells = Array.from({ length: 10 }, (_, i) => i + 1).map(l => `<g transform="translate(${W * (l - 0.5)} ${H / 2})">${l < 4 ? low('brown') : l < 6 ? low('blue', true) : high(l < 9 ? 'purple' : 'gold')}${number(l)}</g>`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W * 10} ${H}"><defs>${gem('gem', '#B80000', '#EE0A00', '#FF4A0A')}${gem('gemPale', '#A51218', '#D3211C', '#EE4A1A')}${gem('gemHigh', '#8A0D14', '#CC2414', '#F0560F')}
  ${['flame:#FFC400:#FF6A00:1', 'flamePale:#FFA51E:#F0500F:.8'].map(t => { const [id, a, b, o] = t.split(':'); return `<radialGradient id="${id}"><stop offset="0" stop-color="${a}" stop-opacity="${o}"/><stop offset=".55" stop-color="${a}" stop-opacity="${o * 0.85}"/><stop offset="1" stop-color="${b}" stop-opacity="0"/></radialGradient>`; }).join('')}
  ${down('purple', ...FRAMES.purple.star)}${down('gold', ...FRAMES.gold.star)}<clipPath id="hex"><path d="${poly(hex(164, 182, 92))}"/></clipPath><clipPath id="petals"><path d="${star(138, 86, [116, 31], 10)}"/></clipPath></defs>
  ${cells.join('\n  ')}</svg>\n`;

(async () => {
  const to = name => path.resolve(__dirname, '..', 'images', name);
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const data = await page.evaluate(async text => {
    const img = new Image();
    img.src = `data:image/svg+xml,${encodeURIComponent(text.replace('<svg ', '<svg width="1800" height="192" '))}`;
    await img.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [1800, 192];
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/webp', 0.9);
  }, svg);
  await browser.close();
  fs.writeFileSync(to('fire-crystal.webp'), Buffer.from(data.split(',')[1], 'base64'));
  console.log(`Drawn: ${fs.statSync(to('fire-crystal.webp')).size} bytes.`);
})();
