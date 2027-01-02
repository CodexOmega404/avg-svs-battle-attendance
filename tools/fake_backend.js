/* Runs backend/Code.gs outside Google, with stand-ins for the few Google services it uses.
   Good for checks. It is not Google: only the real setup shows that the real services behave the same. */
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');

/* What a Sheet does to a written value: an apostrophe marks text, and = starts a formula */
function kept(v) {
  if (typeof v === 'string' && v[0] === "'") return v.slice(1);
  if (typeof v === 'string' && /^[=+]/.test(v)) throw new Error(`Would become a formula: ${v}`);
  if (typeof v === 'string' && v.length > 50000) throw new Error('A cell holds 50,000 characters at most');
  return v === null || v === undefined ? '' : typeof v === 'boolean' ? String(v).toUpperCase() : v;
}
class Sheet {
  constructor(name) { this.name = name; this.rows = []; this.max = 1000; this.cols = 26; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return Math.max(0, ...this.rows.map(r => r.length)); }
  getMaxRows() { return this.max; }
  insertRowsAfter(at, n) { this.max += n; }
  setFrozenRows() {}
  hideSheet() { this.hidden = true; }
  deleteRow(n) { this.rows.splice(n - 1, 1); }
  appendRow(r) { this.rows.push(r.map(kept)); }
  getRange(row, col, h, w) {
    if (row < 1 || h < 1 || row + h - 1 > this.max) throw new Error('Outside the sheet');
    const range = {
      setNumberFormat: () => range, setFontWeight: () => range,
      clearContent: () => { for (let y = 0; y < h; y += 1) if (this.rows[row - 1 + y]) for (let x = 0; x < w; x += 1) this.rows[row - 1 + y][col - 1 + x] = ''; while (this.rows.length && this.rows[this.rows.length - 1].every(v => v === '')) this.rows.pop(); return range; },
      getValues: () => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_2, x) => { const v = (this.rows[row - 1 + y] || [])[col - 1 + x]; return v === undefined ? '' : v; })),
      setValues: values => {
        if (values.length !== h || values.some(r => r.length !== w)) throw new Error('The values do not fit the range');
        values.forEach((r, y) => { while (this.rows.length < row + y) this.rows.push([]); r.forEach((v, x) => { this.rows[row - 1 + y][col - 1 + x] = kept(v); }); });
        return range;
      }
    };
    return range;
  }
}
/* With another file, an older version of the script can be tried too */
function create(script = path.join(__dirname, '../backend/Code.gs')) {
  const props = {};
  const sheets = {};
  const file = { getId: () => 'sheet', getSheetByName: n => sheets[n] || null, insertSheet: n => { sheets[n] = new Sheet(n); return sheets[n]; } };
  const answers = [];
  const copies = {}; // other Sheets, by their ID
  const said = [];
  const ui = { alert: (...a) => { said.push(a.join(' ')); return 'YES'; }, prompt: () => ({ getSelectedButton: () => 'OK', getResponseText: () => answers.shift() }), ButtonSet: {}, Button: { OK: 'OK', YES: 'YES' }, createMenu: () => ({ addItem() { return this; }, addToUi() {} }) };
  const signed = buf => [...buf].map(b => (b > 127 ? b - 256 : b));
  /* Without a charset Google takes text as plain English signs, and turns any other sign into a question mark */
  const bytes = (v, charset) => (typeof v === 'string' ? Buffer.from(charset ? v : v.replace(/[^\x00-\x7f]/g, '?')) : Buffer.from(v.map(b => b & 255)));
  const clock = { now: null };
  class Clock extends Date {
    constructor(...a) { if (a.length) super(...a); else super(Clock.now()); }
    static now() { return clock.now === null ? Date.now() : clock.now; }
  }
  const box = {
    Date: Clock, console: { error: (...a) => box.errors.push(a.join(' ')) }, errors: [],
    SpreadsheetApp: { openById: id => copies[id] || file, getActiveSpreadsheet: () => file, getUi: () => ui, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, getUuid: () => crypto.randomUUID(),
      computeDigest: (a, v) => signed(crypto.createHash('sha256').update(bytes(v)).digest()),
      computeHmacSha256Signature: (v, k) => signed(crypto.createHmac('sha256', bytes(k)).update(bytes(v)).digest()),
      base64Encode: v => bytes(v).toString('base64'),
      Charset: { UTF_8: 'utf8' },
      computeRsaSha256Signature: (v, k) => signed(crypto.sign('sha256', Buffer.from(v), k)),
      base64EncodeWebSafe: (v, charset) => bytes(v, charset).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
    }
  };
  vm.createContext(box);
  vm.runInContext(fs.readFileSync(script, 'utf8'), box);
  box.setUp();
  const call = q => JSON.parse(box.doPost({ postData: { contents: JSON.stringify(q) } }).text);
  return { call, box, copies, sheets, props, said, answers, clock, admin: id => { answers.push(id); box.makeAdmin(); } };
}
/* The same over http, answering any site as Google does */
function serve(backend, port) {
  const server = http.createServer((req, res) => {
    let text = '';
    req.on('data', d => { text += d; });
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(req.method === 'POST' ? backend.box.doPost({ postData: { contents: text } }).text : backend.box.doGet().text);
    });
  });
  return new Promise(done => server.listen(port, () => done(server)));
}
module.exports = { create, serve };
