/**
 * State 2931 SvS Battle Attendance Tracker: the private side.
 * Lives inside a Google Sheet (Extensions > Apps Script) and is reached by the public page as a web app.
 * Setup, step by step: docs/SETUP.md. Checks: node tools/check_backend.js
 *
 * Tabs it keeps:
 *   Members      one row per player, for reading
 *   Attendance   one row per player and battle, for reading and history
 *   Who came     one row per player and battle that an admin marked as seen or not seen in the game
 *   Rally Plan   who leads and joins which group, for reading
 *   Name corrections  chief names that an admin corrected for the Roster: when, from what, to what, and who did it
 *   Log          everything that staff changed: when, who, what, and for whom. The page Logs shows it to Super Admins, and to staff whom they allow.
 *   _versions    hidden: earlier Chief Profiles and troops of each player, for going back and for their own progress page
 *   _castle      hidden: who stands where around Sunfire Castle, one row per battle, and each player's Frost Sphere and march speed, and each alliance's march speed
 *   _data, _plan, _guests  hidden, the records the page uses. Please don't edit them by hand.
 * Members holds the name each player registered. Attendance, Who came and Rally Plan hold the name that the Roster shows when the row is written.
 * Changing a cell in Members, Attendance or Rally Plan does not change what the page shows. Marks in Who came are changed on the page.
 */
var DAY = 86400000;
var BATTLE_DAY = Date.UTC(2027, 0, 2); // one SvS battle day; the next ones follow every 28 days
var BATTLE_START_HOUR = 12; // UTC
var BATTLE_END_HOUR = 17; // UTC
var SLOTS = 10; // half hours from 12:00 to 17:00 UTC
var MAX_TRIES = 5; // wrong passwords or PINs in a row
var LOCK_MINUTES = 15;
var PASSWORD_MIN = 8; // characters
var PASSWORD_MAX = 64;
var PASSWORD_ROUNDS = 20000; // how slow a stored password is to check. Each one keeps its own number, so this can be raised later.
var MAX_MEMBERS = 3000;
var MAX_GUESTS = 500; // players an admin added who have not registered
var GROUPS = ['DAZ primary', 'DAZ secondary', 'ASH GROUP 1', 'ASH GROUP 2', 'ASH GROUP 3', 'ASH GROUP 4']; // the state sheet's own list
var SESSION_DAYS = 45;
var FIREBASE_PROJECT = 'gen-lang-client-0620717123'; // where the page keeps the live Rally Plan, as in firebase-applet-config.json
var PASS_HOURS = 2; // how long a pass for the live Rally Plan lasts. The page asks for a new one every hour. firestore.rules end every sign-in after 3 hours.
var TROOPS = ['inf', 'lan', 'mrk'];
var PIECES = ['coat', 'pants', 'helm', 'watch', 'ring', 'cane'];
var STATS = ['Atk', 'Def', 'Let', 'Hea'];
var GEAR = /^(uncommon-0-[01]|rare-0-[0-3]|epic-[01]-[0-3]|mythic-[0-2]-[0-3]|legendary-[0-6]-[0-3])$/;
var FOUNDER_ADMINS = ['xpro', 'ladylove'];
var ACCESS_PAGES = ['roster', 'insights', 'history', 'sheet', 'plan', 'castle', 'settings', 'logs'];
var ACCESS_FUNCS = ['verify', 'editProfile', 'manageMembers', 'fixNames', 'editPlan', 'editCastle', 'markAttendance', 'manageSettings', 'manageAdmins'];
var ROLE_PRESETS = {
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
var LEGACY_STATE_ADMIN = {
  role: 'admin', scope: 'all', viewAll: true,
  pages: { roster: true, insights: true, history: true, sheet: true, plan: true, castle: true, settings: false },
  verify: true, editProfile: true, manageMembers: true, fixNames: true, editPlan: true, editCastle: true, markAttendance: true, manageSettings: false, manageAdmins: false
};

/* ---------- The Sheet's own menu ---------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('SvS Tracker')
    .addItem('1. Set up', 'setUp')
    .addItem('2. Make someone an admin', 'makeAdmin').addItem('3. Reset a sign-in', 'resetFromSheet')
    .addItem('4. Add starting points from an older copy', 'addFromCopy')
    .addItem('5. Connect the live Rally Plan', 'connectFirebase')
    .addToUi();
}
function setUp() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty('sheet', SpreadsheetApp.getActiveSpreadsheet().getId());
  if (!props.getProperty('secret')) props.setProperty('secret', randomText_() + randomText_());
  book_();
  SpreadsheetApp.getUi().alert('Ready. Next: Deploy > New deployment > Web app, as docs/SETUP.md shows.');
}
function makeAdmin() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.prompt('Make someone a Super Admin', 'Their Account ID. They have to be registered in the tracker first.', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return;
  var id = answer.getResponseText().replace(/\D/g, '');
  var rec = find_(id);
  if (!rec) { ui.alert('No member with Account ID ' + id + ' yet. Register on the page first.'); return; }
  var sure = ui.alert('Make ' + rec.m.name + ' [' + rec.m.tag + '] a Super Admin?', 'A Super Admin has full access and can manage all admins, alliance roles, and settings.', ui.ButtonSet.YES_NO);
  if (sure !== ui.Button.YES) return;
  rec.m.role = 'admin';
  rec.m.roleTag = '';
  rec.m.access = sanitizeAccess_('admin', ROLE_PRESETS.site_admin, settings_());
  store_(rec);
  log_('Sheet owner', 'made Super Admin', rec.m);
  ui.alert('Done. They see the admin pages the next time they open the tracker.');
}

/* The way back in for an admin who lost their own password, PIN or long code, when nobody else can reset it */
function resetFromSheet() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.prompt('Reset a sign-in', 'The Account ID of the member who lost their password, PIN or long code.', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return;
  var id = answer.getResponseText().replace(/\D/g, '');
  var rec = find_(id);
  if (!rec) { ui.alert('No member with Account ID ' + id + '.'); return; }
  var pin = newPin_(rec);
  log_('Sheet owner', 'reset the PIN of', rec.m);
  ui.alert('New PIN for ' + rec.m.name + ' [' + rec.m.tag + ']: ' + pin, 'It is shown only now. They sign in with their Account ID and this PIN, then choose a password, a PIN or a long code.', ui.ButtonSet.OK);
}

/* Chief Profiles and troops that were saved over before this script kept earlier versions. Google still has them: File > Version history, the three dots beside a
   version, Make a copy. This only adds versions to the players' lists. What is saved now stays as it is, and a second time adds nothing. */
function addFromCopy() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.prompt('Add starting points', 'The link of the copy you made from an older version of this Sheet.', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return;
  var id = (answer.getResponseText().match(/[\w-]{25,}/) || [])[0];
  var tab = null;
  try { tab = id ? SpreadsheetApp.openById(id).getSheetByName('_data') : null; } catch (e) { console.error(e); }
  if (!tab) { ui.alert('That link does not open a copy of this Sheet. Nothing was changed.'); return; }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { ui.alert('Many people are saving right now. Please try again in a moment.'); return; }
  var changed = 0;
  try {
    var older = {};
    rows_(tab).forEach(function (r) { if (r[1]) older[String(r[0])] = JSON.parse(r[1]); });
    var sheet = sheet_('_versions');
    var kept = {};
    var rows = rows_(sheet).map(function (r) { return [String(r[0]), r[1], r[2]]; });
    rows.forEach(function (r) { kept[r[0]] = r; });
    all_().forEach(function (rec) {
      var m = rec.m;
      if (!older[m.id]) return;
      var row = kept[m.id];
      var added = false;
      var next = ['chief', 'troops'].map(function (part, i) {
        var now = row && row[i + 1] ? JSON.parse(row[i + 1]) : firstVersions_(m, part);
        var all = now.concat(firstVersions_(older[m.id], part).filter(function (x) { return !now.some(function (y) { return JSON.stringify(x.v) === JSON.stringify(y.v); }); }));
        if (all.length === now.length) return JSON.stringify(now);
        added = true;
        all.sort(function (a, b) { return Date.parse(a.a) - Date.parse(b.a); });
        return JSON.stringify(all.reduce(addVersion_, []));
      });
      if (!added || (row && row[1] === next[0] && row[2] === next[1])) return;
      if (!row) { row = [m.id, '', '']; rows.push(row); }
      row[1] = next[0];
      row[2] = next[1];
      changed += 1;
    });
    if (changed) writeRows_(sheet, 2, rows);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  ui.alert('Done. Members who got an earlier version: ' + changed + '. You can delete the copy now.');
}

/* The key that this script signs its passes with (firebasePass_ below). docs/SETUP.md, step 8, says where it comes from. */
function connectFirebase() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.prompt('Connect the live Rally Plan', 'Open the key file in a text editor, copy everything in it, and paste it here.', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return;
  var key = readKey_(answer.getResponseText());
  if (typeof key === 'string') { ui.alert(key + ' Nothing was changed.'); return; }
  PropertiesService.getScriptProperties().setProperty('firebase', JSON.stringify(key));
  ui.alert('Done. Now delete the key file from your computer and empty the trash. Then reload the tracker.');
}
/* The key from the file's text, or a sentence about what is wrong with it */
function readKey_(text) {
  var file = null;
  try { file = JSON.parse(String(text || '').trim()); } catch (e) { /* not the file */ }
  if (!file || typeof file !== 'object' || file.type !== 'service_account' || !file.client_email || !file.private_key) return 'This is not the whole text of the key file.';
  if (file.project_id !== FIREBASE_PROJECT) return 'This key belongs to another project (' + line_(file.project_id, 60) + ').';
  var key = { email: String(file.client_email), key: String(file.private_key) };
  try { passText_(key, '1', {}); } catch (e) { return 'Google could not sign anything with this key. Please make a new one.'; }
  return key;
}

/* ---------- Web app ---------- */
function doGet() {
  return reply_({ ok: true, service: 'svs-tracker', passwords: true }); // passwords: the page offers them only when the script knows them
}
function doPost(e) {
  var out;
  try {
    var text = e && e.postData ? e.postData.contents : '';
    if (!text || text.length > 60000) throw problem_('bad', 'The request could not be read.');
    var q = null;
    try { q = JSON.parse(text); } catch (e) { /* its message could hold what was typed, so it goes nowhere */ }
    if (!q) throw problem_('bad', 'The request could not be read.');
    var action = Object.prototype.hasOwnProperty.call(ACTIONS, q.action) ? ACTIONS[q.action] : null;
    if (!action) throw problem_('bad', 'Unknown request.');
    if (action.first) action.first(q); // before the lock, so that wrong guesses never keep others waiting
    if (action.write) {
      var lock = LockService.getScriptLock();
      if (!lock.tryLock(20000)) throw problem_('busy', 'Many people are saving right now. Please try again in a moment.');
      try { out = action.run(q); SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
    } else out = action.run(q);
    out.ok = true;
  } catch (err) {
    if (err && err.code) out = { ok: false, code: err.code, error: err.message };
    else {
      console.error(err && err.stack ? err.stack : err);
      out = { ok: false, code: 'error', error: 'Something went wrong on the server. Nothing was saved.' };
    }
  }
  return reply_(out);
}
function reply_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function problem_(code, message) {
  var e = new Error(message);
  e.code = code;
  return e;
}

var ACTIONS = {
  register: { write: true, first: checkCode_, run: register_ },
  login: { write: true, first: warm_, run: login_ },
  loginKey: { run: loginKey_ },
  me: { run: function (q) { return mine_(session_(q)); } },
  firebasePass: { run: firebasePass_ },
  saveAccount: { write: true, run: saveAccount_ },
  saveChief: { write: true, run: saveChief_ },
  saveTroops: { write: true, run: saveTroops_ },
  versions: { run: versions_ },
  saveBattle: { write: true, run: saveBattle_ },
  saveRally: { write: true, run: saveRally_ },
  ackAdminEdit: { write: true, run: ackAdminEdit_ },
  changePin: { write: true, run: changePin_ },
  deleteMe: { write: true, run: deleteMe_ },
  list: { run: list_ },
  logs: { run: logs_ },
  verify: { write: true, run: verify_ },
  adminSave: { write: true, run: adminSave_ },
  resetPin: { write: true, run: resetPin_ },
  savePlan: { write: true, run: savePlan_ },
  planPresence: { write: true, run: planPresence_ },
  assign: { write: true, run: assign_ },
  setWord: { write: true, run: setWord_ },
  castle: { run: readCastle_ },
  saveCastle: { write: true, run: saveCastle_ },
  openCastle: { write: true, run: openCastle_ },
  saveGuests: { write: true, run: saveGuests_ },
  joinGuest: { write: true, run: joinGuest_ },
  mark: { write: true, run: mark_ },
  fixName: { write: true, run: fixName_ },
  remove: { write: true, run: remove_ },
  setRole: { write: true, run: setRole_ },
  setSettings: { write: true, run: setSettings_ },
  setCode: { write: true, run: setCode_ }
};

/* ---------- Members ---------- */
/* New sign-ups need the code that the alliances share in their chats. It keeps out strangers and copies of the page.
   The tracker makes the code itself: 8 characters out of 31, about 850 billion codes, so guessing is hopeless without
   a limit on tries. A limit would let one stranger lock everyone out, because a script can't tell visitors apart. */
var CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // without those that look alike
function code_() { return PropertiesService.getScriptProperties().getProperty('code') || ''; }
function checkCode_(q) {
  if (settings_().closed) throw problem_('closed', 'Registration is closed right now. Please ask your alliance representative.');
  var code = code_();
  if (code && !same_(plainCode_(q.code), plainCode_(code))) throw problem_('code', 'The registration code is wrong. You find it in your alliance chat, or ask your alliance representative.');
}
function plainCode_(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20); }
function setCode_(q) {
  var staff = needPerm_(q, 'manageSettings', 'Only an admin with settings permission can do this.');
  var code = '';
  if (q.on) {
    while (code.length < 8) {
      var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, randomText_() + randomText_());
      for (var i = 0; i < bytes.length && code.length < 8; i += 1) { var b = bytes[i] & 255; if (b < 248) code += CODE_LETTERS.charAt(b % 31); }
    }
    code = code.slice(0, 4) + '-' + code.slice(4);
  }
  PropertiesService.getScriptProperties().setProperty('code', code);
  log_(staff.m.name, q.on ? 'made a new registration code' : 'turned the registration code off', { id: '', tag: '', name: '' });
  return { code: code };
}
function register_(q) {
  var who = account_(q);
  var id = accountId_(q.id);
  if (find_(id)) throw problem_('taken', 'This Account ID is already registered. Sign in, or ask your alliance representative to reset your sign-in.');
  if (sheet_('_data').getLastRow() > MAX_MEMBERS) throw problem_('full', 'The tracker is full. Please tell an admin.');
  var now = new Date().toISOString();
  var m = { id: id, tag: who.tag, rank: who.rank, name: who.name, role: '', roleTag: '', at: now, seen: {}, chief: null, troops: null, check: null };
  var rec = { row: 0, m: m, s: { v: 1, fails: 0, until: 0 } };
  choose_(rec, q);
  store_(rec);
  adopt_(m);
  return entered_(rec);
}
function login_(q) {
  var id = accountId_(q.id);
  var rec = find_(id);
  var wrong = 'The Account ID, password or PIN is wrong.';
  if (!rec) throw problem_('wrong', wrong);
  var now = Date.now();
  if (rec.s.key) throw problem_('wrong', wrong); // they sign in with a long code, so there is nothing to guess here
  if (rec.s.until > now) throw problem_('locked', 'Too many wrong tries. Try again in ' + Math.ceil((rec.s.until - now) / 60000) + ' minutes, or ask your alliance representative to reset your sign-in.');
  if (!right_(rec, q.pin)) { // what was typed, a password or a PIN
    rec.s.fails += 1;
    if (rec.s.fails >= MAX_TRIES) { rec.s.fails = 0; rec.s.until = now + LOCK_MINUTES * 60000; }
    storeData_(rec);
    throw problem_('wrong', wrong);
  }
  if (rec.s.fails || rec.s.until) { rec.s.fails = 0; rec.s.until = 0; storeData_(rec); }
  return entered_(rec);
}
/* A long code signs in alone. It is 16 random digits: with 1,000 members and 30 guesses a second, a whole year of guessing
   has about 1 chance in 10,000 of finding any of them. So wrong ones are not counted, which could only lock everyone out. */
function loginKey_(q) {
  var hash = keyHash_(key_(q.key));
  var rec = all_().filter(function (r) { return r.s.key && same_(r.s.key, hash); })[0];
  if (!rec) throw problem_('wrong', 'The long code is wrong.');
  return entered_(rec);
}
function entered_(rec) {
  var out = mine_(rec);
  out.token = token_(rec);
  return out;
}
function mine_(rec) {
  var id = rec.m.id;
  var battles = attendance_().filter(function (a) { return a.id === id; });
  var me = open_(rec, rec.m.role ? all_() : null);
  delete me.fixed; // the name that an admin corrected for the Roster. Their profile shows the one they registered.
  me.long = !!rec.s.key;
  me.way = rec.s.key ? 'long' : rounds_(rec) ? 'password' : 'pin'; // how they sign in
  var out = { me: me, battle: battleDate_(), battles: battles, settings: publicSettings_(), passwords: true, versions: true, castle: { open: castleOpen_() } }; // versions: this backend keeps earlier ones. castle: it has the castle map, and whether players see it
  if (rec.m.role && firebaseKey_()) out.firebase = true; // staff can get a pass for the live Rally Plan
  return out;
}
/* What may leave the server: never the PIN's hash. What was verified is needed only while something is new since. */
function open_(rec, allList) {
  var m = JSON.parse(JSON.stringify(rec.m));
  delete m.verifiedBefore;
  if (m.check && m.check.result === 'ok') delete m.verified;
  m.mustChange = !!rec.s.temp;
  if (m.role) m.access = accessOf_(m, allList);
  else delete m.access;
  return m;
}
function saveAccount_(q) {
  var rec = session_(q);
  var who = account_(q);
  if (who.name === name_(rec.m.name)) who.name = rec.m.name; // registered before invisible characters were taken out: nothing has changed
  var ended = rec.m.fixed;
  if (ended && ended.of === who.name) ended = null;
  update_(rec, function (m) { m.tag = who.tag; m.rank = who.rank; m.name = who.name; if (ended) delete m.fixed; clearAdminEdit_(m, 'account'); }, who.tag === rec.m.tag && who.rank === rec.m.rank && who.name === rec.m.name);
  if (ended) {
    noteName_('ended', rec.m, ended.name, who.name, 'The player');
    log_('The member', 'changed their own name, so the corrected name ' + ended.name + ' ended', rec.m);
  }
  return mine_(rec);
}

/* ---------- Chief names corrected by an admin ----------
   m.name stays what the player registered: their profile shows it, and a check is about it, so a correction never undoes a check.
   m.fixed = { name, of, by, at } is what the Roster and everything planned from it shows instead. It counts only for the registered name it was made for (`of`):
   when the player saves another name, that one counts and the correction ends. Every step stands in the tab Name corrections. */
function shownName_(m) { return m.fixed && m.fixed.of === m.name ? m.fixed.name : m.name; }
function fixName_(q) {
  var allList = all_();
  var staff = needPerm_(q, 'fixNames', 'You do not have permission to correct chief names.', allList);
  var rec = target_(staff, q.id, allList);
  if (isSiteAdmin_(rec.m, allList) && !isSiteAdmin_(staff.m, allList) && rec.m.id !== staff.m.id) throw problem_('denied', 'Only a Super Admin can edit a Super Admin.');
  var m = rec.m;
  var was = shownName_(m);
  /* The player or another admin may have changed it after this admin opened it */
  if (q.own !== m.name || q.was !== was) throw problem_('changed', 'This name has changed in the meantime. Please look again before you correct it.');
  var to = q.name ? name_(q.name) : m.name; // an empty name takes the correction back
  if (!to || to.length > 60) throw problem_('bad', 'Please enter the Chief Name.');
  if (to !== was) {
    var by = shownName_(staff.m);
    if (to === m.name) delete m.fixed; else m.fixed = { name: to, of: m.name, by: by, at: new Date().toISOString() };
    storeData_(rec);
    noteName_(m.fixed ? 'corrected' : 'taken back', m, was, to, by);
    log_(staff.m.name, m.fixed ? 'corrected the name for the Roster to ' + to : 'took back the corrected name ' + was, m);
    var plan = plan_(battleDate_());
    if (plan.groups) showPlan_(plan.date, plan.groups, plan.texts);
  }
  return { member: open_(rec), names: nameLog_() };
}
function noteName_(what, m, before, after, by) {
  var sheet = sheet_('Name corrections');
  writeRows_(sheet, sheet.getLastRow() + 1, [[new Date().toISOString(), what, m.id, cell_(m.tag), cell_(m.name), cell_(before), cell_(after), cell_(by)]]);
}
/* The newest 300 for the page. The tab keeps them all. */
function nameLog_() {
  return rows_(sheet_('Name corrections')).filter(function (r) { return r[0]; }).slice(-300).reverse().map(function (r) {
    return { at: String(r[0]), what: String(r[1]), id: String(r[2]), tag: String(r[3]), own: String(r[4]), before: String(r[5]), after: String(r[6]), by: String(r[7]) };
  });
}

/* ---------- What was verified, and what is new since ----------
   A check used to be forgotten with every change, so everything had to be looked at again. Now a record also keeps:
     verified        what the last person who verified it saw, with their name and the time
     verifiedBefore  the one before that, for "Take back"
     asked           the last request to fix something, until somebody verifies
   A record without them counts as before. snapshot_, facts_, remember_ and recheck_ are the same as in core.js. */
function snapshot_(m, check) {
  var c = m.chief;
  var t = m.troops;
  return JSON.parse(JSON.stringify({
    by: check.by, at: check.at, tag: m.tag, rank: m.rank, name: m.name, rally: m.rally ? { at: m.rally.at } : null,
    chief: c ? { power: c.power, fc: c.fc, level: c.level, gear: c.gear, charms: c.charms } : null,
    troops: t ? { inf: t.inf, lan: t.lan, mrk: t.mrk, more: t.more } : null
  }));
}
/* Everything a check is about, as one text to compare. Not the battle time, and not how the values were entered. */
function facts_(m) {
  var c = m.chief || {};
  var t = m.troops || {};
  var or = function (v) { return v === undefined || v === '' ? null : v; };
  var troop = function (v) { return v ? [v.fc, v.t, or(v.n)] : null; };
  return JSON.stringify([m.tag, m.rank, m.name, or(c.power), or(c.fc), or(c.level),
    PIECES.map(function (p) { return or((c.gear || {})[p]); }), PIECES.map(function (p) { return [0, 1, 2].map(function (i) { return or(((c.charms || {})[p] || [])[i]); }); }),
    TROOPS.map(function (k) { return troop(t[k]); }), (t.more || []).map(function (v) { return [v.k].concat(troop(v)).join(' '); }).sort(), m.rally ? m.rally.at : null]);
}
/* Before a record changes: what somebody verified or asked for with the script before this one is remembered too */
function remember_(m) {
  var c = m.check;
  if (c && c.result === 'ok' && (!m.verified || m.verified.at !== c.at)) { m.verified = snapshot_(m, c); delete m.asked; }
  if (c && c.result === 'fix' && (!m.asked || m.asked.at !== c.at)) m.asked = { note: c.note, by: c.by, at: c.at };
}
/* After it changed: a new check is due, except when all is as it was verified. When somebody asked for a fix since, a person has to look. */
function recheck_(m) {
  var v = m.verified;
  m.check = v && !m.asked && facts_(v) === facts_(m) ? { result: 'ok', note: '', by: v.by, at: v.at } : null;
}
function update_(rec, change, same) {
  var m = rec.m;
  var was = m.check && m.check.result;
  if (!same) remember_(m);
  change(m);
  if (!same) recheck_(m);
  store_(rec);
  if (was !== 'ok' && !same && m.check) log_('The tracker', 'verified again, the details are back to what ' + m.verified.by + ' verified', m);
}
function parseChief_(c, now) {
  c = c || {};
  var out = { power: null, fc: null, level: null, gear: {}, charms: {}, from: source_(c.from), at: now };
  if (filled_(c.power)) out.power = number_(c.power, 0.001, 20000, 'City power');
  if (filled_(c.fc)) out.fc = whole_(c.fc, 1, 10, 'Furnace level');
  else if (filled_(c.level)) out.level = whole_(c.level, 1, 30, 'Furnace level');
  PIECES.forEach(function (p) {
    var g = c.gear && c.gear[p];
    if (g) { if (!GEAR.test(g)) throw problem_('bad', 'A gear level is not valid.'); out.gear[p] = g; }
    var list = (c.charms && c.charms[p]) || [];
    out.charms[p] = [0, 1, 2].map(function (i) { return filled_(list[i]) ? whole_(list[i], 0, 18, 'Charm level') : null; });
  });
  return out;
}
function parseTroops_(t, now) {
  t = t || {};
  var out = { from: source_(t.from), at: now };
  TROOPS.forEach(function (k) {
    var v = t[k];
    out[k] = v ? { fc: whole_(v.fc, 0, 10, 'Fire Crystal level'), t: whole_(v.t, 1, 12, 'Troop tier') } : null;
    /* How many of this troop, when the player gives it */
    if (v && filled_(v.n)) out[k].n = whole_(v.n, 0, 99999999, 'A number of troops');
  });
  /* Troops of other tiers, with their numbers */
  if (Array.isArray(t.more) && t.more.length) {
    out.more = t.more.slice(0, 40).map(function (v) {
      if (TROOPS.indexOf(v.k) < 0) throw problem_('bad', 'The other troops could not be read.');
      return { k: v.k, fc: whole_(v.fc, 0, 10, 'Fire Crystal level'), t: whole_(v.t, 1, 12, 'Troop tier'), n: whole_(v.n, 0, 99999999, 'A number of troops') };
    });
  }
  return out;
}
function profileState_(m) {
  var c = m.chief;
  var t = m.troops;
  return JSON.parse(JSON.stringify({
    tag: m.tag || '', rank: m.rank || '',
    chief: c ? { power: c.power, fc: c.fc, level: c.level, gear: c.gear, charms: c.charms } : null,
    troops: t ? { inf: t.inf, lan: t.lan, mrk: t.mrk, more: t.more } : null
  }));
}
function profileFacts_(s) {
  return facts_({ tag: s ? s.tag || '' : '', rank: s ? s.rank || '' : '', name: '', chief: s ? s.chief : null, troops: s ? s.troops : null, rally: null });
}
function clearAdminEdit_(m, part) {
  if (!m.adminEdit) return;
  var state = profileState_(m);
  var keys = part === 'account' ? ['tag', 'rank'] : [part];
  keys.forEach(function (k) {
    if (m.adminEdit.before) m.adminEdit.before[k] = JSON.parse(JSON.stringify(state[k]));
    if (m.adminEdit.after) m.adminEdit.after[k] = JSON.parse(JSON.stringify(state[k]));
  });
  if (profileFacts_(m.adminEdit.before) === profileFacts_(m.adminEdit.after)) delete m.adminEdit;
}
/* With q.clear, everything of this part goes. Without it, a page that sends nothing can't empty a profile by mistake. */
function saveChief_(q) {
  var rec = session_(q);
  var out = q.clear === true ? null : parseChief_(q.chief, new Date().toISOString());
  var before = copy_(rec.m);
  update_(rec, function (m) { m.chief = out; clearAdminEdit_(m, 'chief'); keepVersions_(before, m, ''); });
  return mine_(rec);
}
function saveTroops_(q) {
  var rec = session_(q);
  var out = q.clear === true ? null : parseTroops_(q.troops, new Date().toISOString());
  var before = copy_(rec.m);
  update_(rec, function (m) { m.troops = out; clearAdminEdit_(m, 'troops'); keepVersions_(before, m, ''); });
  return mine_(rec);
}

/* ---------- Earlier versions of a Chief Profile and of troops ----------
   One row per player in the hidden tab _versions, with a short list for each part. It is read only when that player saves or asks for it, so the other
   requests are as fast as before. A version is { a: when, b: the next battle then, v: the values, w: the admin who saved it, f: how it was entered }, and v is null when
   the part was cleared. Saving the same values again adds nothing. Kept are: the newest 10, the start, and the last one before each battle. The start is the
   last one within an hour of the very first, because a first entry is often corrected right away.
   So a player can go back, and sees what changed from one SvS to the next, and the list grows by about one version per battle.
   packPart_, sameRound_ and addVersion_ are the same as in core.js. */
var KEEP_VERSIONS = 10;
var VERSION_CELL = 45000; // a cell of a Sheet holds 50,000 characters
function copy_(v) { return JSON.parse(JSON.stringify(v === undefined ? null : v)); }
function packPart_(part, v) {
  if (!v) return null;
  var or = function (x) { return x === undefined || x === '' ? null : x; };
  if (part === 'troops') {
    var list = [];
    TROOPS.forEach(function (k) { if (v[k]) list.push([k, v[k].fc, v[k].t, or(v[k].n)]); });
    (v.more || []).forEach(function (x) { list.push([x.k, x.fc, x.t, or(x.n)]); });
    return list.length ? list : null;
  }
  var gear = PIECES.map(function (p) { return or((v.gear || {})[p]); });
  var charms = PIECES.map(function (p) { return [0, 1, 2].map(function (i) { return or(((v.charms || {})[p] || [])[i]); }); });
  var out = [or(v.power), or(v.fc), or(v.level), gear, charms];
  return out.slice(0, 3).concat(gear).concat(Array.prototype.concat.apply([], charms)).some(function (x) { return x !== null; }) ? out : null;
}
/* Battles come every 28 days. One that was moved by some days is still the same round. */
function sameRound_(a, b) {
  var round = function (d) { return Math.round((Date.parse(d) - BATTLE_DAY) / (28 * DAY)); };
  return round(a) === round(b);
}
function addVersion_(list, x) {
  var last = list[list.length - 1];
  if (JSON.stringify(last ? last.v : null) === JSON.stringify(x.v)) return list;
  var prev = list[list.length - 2];
  if (last && !last.v && prev && JSON.stringify(prev.v) === JSON.stringify(x.v)) return list.slice(0, -1); // cleared and brought back
  var all = list.concat([x]);
  var real = all.filter(function (y) { return y.v; });
  var first = real.filter(function (y) { return Date.parse(y.a) <= Date.parse(real[0].a) + 3600000; }).pop();
  var out = all.filter(function (y, i) {
    return i >= all.length - KEEP_VERSIONS || y === first || (y.v && !all.slice(i + 1).some(function (z) { return z.v && sameRound_(y.b, z.b); }));
  });
  while (JSON.stringify(out).length > VERSION_CELL) out.splice(1, 1);
  return out;
}
/* The battle that was next at some moment in the past */
function battleAt_(at) {
  var d = BATTLE_DAY;
  while (Date.parse(at) >= d + BATTLE_END_HOUR * 3600000) d += 28 * DAY;
  var next = battleDate_();
  return sameRound_(iso_(d), next) ? next : iso_(d);
}
/* Where a player has no list yet: what the record still knows from before. That is what somebody verified, what an admin changed, and what is saved now. */
function firstVersions_(m, part) {
  var now = packPart_(part, m[part]);
  var known = [m.verifiedBefore, m.verified, m.adminEdit && m.adminEdit.before ? { at: m.adminEdit.at, chief: m.adminEdit.before.chief, troops: m.adminEdit.before.troops } : null]
    .filter(function (s) { return s && s.at && packPart_(part, s[part]) && JSON.stringify(packPart_(part, s[part])) !== JSON.stringify(now); })
    .map(function (s) { return { a: s.at, b: battleAt_(s.at), v: packPart_(part, s[part]) }; })
    .sort(function (a, b) { return a.a < b.a ? -1 : a.a > b.a ? 1 : 0; });
  var out = [];
  known.forEach(function (x) { out = addVersion_(out, x); });
  if (now) { var x = version_(m[part], now, ''); x.b = battleAt_(x.a); out = addVersion_(out, x); }
  return out;
}
function version_(part, packed, by) {
  var out = { a: (part && part.at) || new Date().toISOString(), b: battleDate_(), v: packed };
  if (by) out.w = by;
  if (part && part.from && part.from !== 'manual') out.f = part.from;
  return out;
}
function versionsOf_(m) {
  var sheet = sheet_('_versions');
  var at = rowOf_(sheet, m.id);
  var row = at ? sheet.getRange(at, 1, 1, 3).getValues()[0] : null;
  return { chief: row && row[1] ? JSON.parse(row[1]) : firstVersions_(m, 'chief'), troops: row && row[2] ? JSON.parse(row[2]) : firstVersions_(m, 'troops'), kept: !!row };
}
/* Before a change is saved: `before` is the record as it was, `m` as it will be */
function keepVersions_(before, m, by) {
  var old = versionsOf_(before);
  var next = {};
  ['chief', 'troops'].forEach(function (part) { next[part] = addVersion_(old[part], version_(m[part], packPart_(part, m[part]), by)); });
  if (old.kept && next.chief === old.chief && next.troops === old.troops) return;
  put_(sheet_('_versions'), [m.id, JSON.stringify(next.chief), JSON.stringify(next.troops)]);
}
/* Only for the player: nobody else can ask for it */
function versions_(q) {
  var own = versionsOf_(session_(q).m);
  return { chief: own.chief, troops: own.troops };
}
function ackAdminEdit_(q) {
  var rec = session_(q);
  if (rec.m.adminEdit) {
    delete rec.m.adminEdit;
    storeData_(rec);
    log_('The member', 'confirmed the admin update', rec.m);
  }
  return mine_(rec);
}
/* What helps to choose rally leads and joiners. Everything is optional. */
function saveRally_(q) {
  var rec = session_(q);
  var r = q.rally || {};
  var out = { wants: ['lead', 'join'].indexOf(r.wants) < 0 ? '' : r.wants, joiners: [], heroes: {}, stats: {}, powers: {}, report: {}, other: line_(r.other, 120), from: source_(r.from), at: new Date().toISOString() };
  out.joiners = (Array.isArray(r.joiners) ? r.joiners : []).slice(0, 40).map(hero_);
  Object.keys(r.heroes || {}).slice(0, 40).forEach(function (h) {
    var v = r.heroes[h] || {};
    out.heroes[hero_(h)] = { stars: filled_(v.stars) ? whole_(v.stars, 0, 5, 'Hero stars') : null, widget: filled_(v.widget) ? whole_(v.widget, 0, 10, 'Widget level') : null };
  });
  ['all', 'inf', 'lan', 'mrk'].forEach(function (t) {
    STATS.forEach(function (s) {
      var k = t + s;
      if (r.stats && filled_(r.stats[k])) out.stats[k] = number_(r.stats[k], 0, 20000, 'A bonus');
      if (t !== 'all' && r.report && filled_(r.report[k])) out.report[k] = number_(r.report[k], 0, 20000, 'A bonus');
    });
  });
  ['hero', 'gear', 'pet', 'tech'].forEach(function (k) { if (r.powers && filled_(r.powers[k])) out.powers[k] = number_(r.powers[k], 0, 20000, 'A power'); });
  if (r.stats && filled_(r.stats.deploy)) out.stats.deploy = whole_(r.stats.deploy, 1, 5000000, 'Deployment Capacity');
  update_(rec, function (m) { m.rally = out; });
  return mine_(rec);
}
function hero_(v) {
  if (!/^[a-z][a-z0-9-]{1,24}$/.test(String(v))) throw problem_('bad', 'A hero is not valid.');
  return String(v);
}
function heroSlots_(list, count) {
  var src = Array.isArray(list) ? list : [];
  var out = [];
  for (var i = 0; i < count; i += 1) out.push(src[i] ? hero_(src[i]) : '');
  return out;
}
function line_(v, max) { return String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, ''); } // never half an emoji
/* A chief's name with every letter and sign it has in the game. Only what nobody can see and what disturbs the text around it goes: line breaks, the marks that
   turn the writing direction (some chat apps copy them along), and halves of characters. */
function name_(v) {
  return String(v || '').replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, function (c) { return c.length > 1 ? c : ''; }).trim();
}
function saveBattle_(q) {
  var rec = session_(q);
  var date = battleDate_();
  if (q.date !== date) throw problem_('date', 'The battle date has changed to ' + date + '. Please reload the page and choose again.');
  var answer = ['yes', 'no', 'unsure'].indexOf(q.answer) < 0 ? '' : q.answer;
  var slots = String(q.slots || '');
  if (!answer || !/^[01]{10}$/.test(slots)) throw problem_('bad', 'Please choose your times again.');
  if (answer === 'yes' && slots.indexOf('1') < 0) throw problem_('bad', 'Choose at least one time.');
  if (answer !== 'yes') slots = '0000000000';
  var autoHelp = answer !== 'no' && (q.autoHelp === 'yes' || q.autoHelp === 'no') ? q.autoHelp : '';
  var row = [date + '|' + rec.m.id, date, rec.m.id, cell_(rec.m.tag), cell_(shownName_(rec.m)), answer];
  for (var i = 0; i < SLOTS; i += 1) row.push(slots.charAt(i) === '1');
  row.push(new Date().toISOString(), autoHelp);
  put_(sheet_('Attendance'), row);
  return mine_(rec);
}
function changePin_(q) {
  var rec = session_(q);
  if (!right_(rec, q.old)) {
    rec.s.fails += 1;
    if (rec.s.fails >= MAX_TRIES) { rec.s.fails = 0; rec.s.until = Date.now() + LOCK_MINUTES * 60000; rec.s.v += 1; }
    storeData_(rec);
    throw problem_('wrong', 'Your current password, PIN or long code is wrong.');
  }
  choose_(rec, q);
  rec.s.v += 1; // signs out every other device
  storeData_(rec);
  return entered_(rec);
}
function deleteMe_(q) {
  var rec = session_(q);
  erase_(rec);
  log_('The member', 'deleted their record', { id: rec.m.id, tag: rec.m.tag, name: '' });
  return {};
}

/* ---------- Representatives, planners and admins (RBAC guardrails) ---------- */
function normFounderKey_(name) { return bare_(name).replace(/\s+/g, ''); }
function isFounderName_(m) {
  if (!m) return false;
  var own = normFounderKey_(m.name);
  var shown = normFounderKey_(shownName_(m));
  return FOUNDER_ADMINS.indexOf(own) >= 0 || FOUNDER_ADMINS.indexOf(shown) >= 0;
}
function sanitizeAccess_(role, raw, set) {
  if (!role) return null;
  var base = role === 'admin' ? ROLE_PRESETS.site_admin : role === 'planner' ? ROLE_PRESETS.planner : {
    role: 'rep', scope: 'own', viewAll: !!(set && set.seeAll),
    pages: { roster: true, insights: true, history: true, sheet: true, plan: false, castle: false, settings: false },
    verify: true, editProfile: false, manageMembers: true, fixNames: false, editPlan: false, editCastle: false, markAttendance: false, manageSettings: false, manageAdmins: false
  };
  var a = raw && typeof raw === 'object' ? raw : {};
  var out = {
    scope: a.scope === 'all' || a.scope === 'own' ? a.scope : base.scope,
    viewAll: a.viewAll !== undefined ? !!a.viewAll : !!base.viewAll,
    pages: {}
  };
  ACCESS_PAGES.forEach(function (p) {
    out.pages[p] = a.pages && a.pages[p] !== undefined ? !!a.pages[p] : !!base.pages[p];
  });
  ACCESS_FUNCS.forEach(function (fn) {
    out[fn] = a[fn] !== undefined ? !!a[fn] : !!base[fn];
  });
  /* Saved before there was a castle map: the same rights as for the Rally Plan */
  if (a.editCastle === undefined) out.editCastle = out.editPlan;
  if (!a.pages || a.pages.castle === undefined) out.pages.castle = out.pages.plan || out.editPlan;
  if (role !== 'admin') out.manageAdmins = false;
  /* Site settings and the registration code belong to Super Admins. Others have them only when a Super Admin turned them on for that person since 34.12.0
     (`settingsGiven`). Before that, every State Admin had them by default, and what was saved can't tell the two apart. */
  var top = out.manageAdmins && out.scope === 'all';
  out.manageSettings = top || (out.manageSettings && a.settingsGiven === true);
  if (out.manageSettings && !top) out.settingsGiven = true;
  /* Super Admins always see the Logs, others only with their own switch. A role from before the Logs has none. */
  out.pages.logs = top || !!(a.pages && a.pages.logs);
  if (out.scope === 'all') out.viewAll = true;
  if (out.editPlan) { out.pages.plan = true; out.pages.roster = true; }
  if (out.editCastle) { out.pages.castle = true; out.pages.plan = true; } // whoever places the players has to see who leads and joins
  if (out.markAttendance) out.pages.history = true;
  out.pages.settings = out.manageAdmins || out.manageSettings; // nobody else has anything to do there
  if (!ACCESS_PAGES.some(function (p) { return out.pages[p]; })) out.pages.roster = true;
  return out;
}
function accessOf_(m, allList) {
  if (!m || !m.role) return null;
  var set = settings_();
  if (m.access && typeof m.access === 'object') return sanitizeAccess_(m.role, m.access, set);
  if (m.role === 'admin') {
    var list = allList || all_();
    var hasDesignated = list.some(function (r) {
      var x = r.m || r;
      return x && x.role === 'admin' && ((x.access && x.access.manageAdmins && x.access.scope === 'all') || (!x.access && isFounderName_(x)));
    });
    if (hasDesignated && !isFounderName_(m)) return sanitizeAccess_('admin', LEGACY_STATE_ADMIN, set);
    return sanitizeAccess_('admin', ROLE_PRESETS.site_admin, set);
  }
  return sanitizeAccess_(m.role, null, set);
}
function isSiteAdmin_(m, allList) {
  var a = accessOf_(m, allList);
  return !!(a && a.manageAdmins && a.scope === 'all');
}
function staff_(q) {
  var rec = session_(q);
  if (['admin', 'planner', 'rep'].indexOf(rec.m.role) < 0) throw problem_('denied', 'Only alliance representatives and admins can do this.');
  return rec;
}
function needPerm_(q, perm, msg, allList) {
  var rec = staff_(q);
  var a = accessOf_(rec.m, allList);
  if (!a || !a[perm]) {
    if (msg) throw problem_('denied', msg);
    throw problem_('denied', 'You do not have permission to do this.');
  }
  rec.access = a;
  return rec;
}
function admin_(q) {
  return needPerm_(q, 'manageSettings', 'Only an admin can do this.');
}
/* Alliance-scoped staff reach their assigned alliance only (roleTag). State/Super Admins reach every alliance. */
function reaches_(staff, m, allList) {
  var a = staff.access || accessOf_(staff.m, allList);
  if (!a) return false;
  if (a.scope === 'all') return true;
  return !!(staff.m.roleTag && String(m.tag).toUpperCase() === staff.m.roleTag.toUpperCase());
}
function target_(staff, id, allList) {
  var rec = find_(accountId_(id));
  if (!rec || !reaches_(staff, rec.m, allList)) throw problem_('denied', 'This member is not in your alliance.');
  return rec;
}
/* How many troops somebody has is for themselves, their own representative, planners and admins */
function uncounted_(t) {
  var out = { from: t.from, at: t.at };
  TROOPS.forEach(function (k) { out[k] = t[k] ? { fc: t[k].fc, t: t[k].t } : null; });
  return out;
}
function list_(q) {
  var staff = staff_(q);
  var allList = all_();
  var a = accessOf_(staff.m, allList);
  staff.access = a;
  var canPlan = !!a.editPlan;
  var seePlan = !!(a.pages && a.pages.plan) || canPlan;
  var everyone = a.scope === 'all' || !!a.viewAll;
  var showCounts = a.scope === 'all' || canPlan;
  var members = allList.filter(function (r) { return everyone || reaches_(staff, r.m, allList); }).map(function (r) {
    var m = open_(r, allList);
    m.mine = !!reaches_(staff, r.m, allList);
    if (!showCounts && !m.mine && m.troops) m.troops = uncounted_(m.troops);
    if (!showCounts && !m.mine && m.verified && m.verified.troops) m.verified.troops = uncounted_(m.verified.troops);
    if (!showCounts && !m.mine && m.adminEdit) {
      if (m.adminEdit.before && m.adminEdit.before.troops) m.adminEdit.before.troops = uncounted_(m.adminEdit.before.troops);
      if (m.adminEdit.after && m.adminEdit.after.troops) m.adminEdit.after.troops = uncounted_(m.adminEdit.after.troops);
    }
    return m;
  });
  var ids = {};
  members.forEach(function (m) { ids[m.id] = true; });
  var rows = attendance_().filter(function (aRow) { return ids[aRow.id]; });
  var out = { members: members, attendance: rows, battle: battleDate_(), settings: publicSettings_() };
  out.assigns = true; // tells the page that this backend saves Assignments and players added by hand
  out.rechecks = true; // and that it remembers what was verified
  out.edits = true; // and that permitted staff can update a member's profile and troops
  out.planRules = true; // and that groups keep lead/joiner hero slots and ratios
  out.rbac = true; // and that this backend enforces role presets and granular guardrails
  out.logs = true; // and that it can show the log, and keeps who may see it
  out.seen = seen_().filter(function (s) { return everyone || ids[s.id]; }); // its presence tells the page that this backend can save marks
  var plan = plan_(out.battle);
  out.words = {};
  Object.keys(plan.words).forEach(function (id) { if (everyone || ids[id] || id === 'full') out.words[id] = plan.words[id]; });
  if (seePlan) {
    out.plan = plan;
    out.editors = activeEditors_();
  }
  if (seePlan || a.editProfile) {
    guests_().forEach(function (g) {
      if (everyone || (staff.m.roleTag && String(g.tag).toUpperCase() === staff.m.roleTag.toUpperCase())) {
        var gm = guest_(g);
        gm.mine = a.scope === 'all' || (staff.m.roleTag && String(g.tag).toUpperCase() === staff.m.roleTag.toUpperCase());
        members.push(gm);
        if (g.answer) rows.push({ date: g.date, id: g.id, answer: g.answer, slots: g.slots, at: g.at });
      }
    });
  }
  if (a.manageSettings) out.code = code_();
  if (a.fixNames || a.manageSettings || a.manageAdmins) out.names = nameLog_();
  return out;
}

/* ---------- Rally plan: staff with editPlan permission ---------- */
function planner_(q) {
  return needPerm_(q, 'editPlan', 'Only admins and state planners can do this.');
}
function plan_(date) {
  var sheet = sheet_('_plan');
  var at = rowOf_(sheet, date);
  if (!at) return { date: date, rev: 0, groups: null, texts: {}, words: {}, log: [], by: '', at: '' };
  var r = sheet.getRange(at, 1, 1, 5).getValues()[0];
  var kept = JSON.parse(r[2]);
  /* Until version 8 there were only groups */
  return { date: date, rev: Number(r[1]), groups: Array.isArray(kept) ? kept : kept.groups, texts: kept.texts || {}, words: kept.words || {}, log: Array.isArray(kept.log) ? kept.log : [], by: String(r[3]), at: String(r[4]) };
}
function storePlan_(staff, plan, quiet) {
  var log = Array.isArray(plan.log) ? plan.log.slice(0, 40) : [];
  var text = JSON.stringify({ groups: plan.groups, texts: plan.texts, words: plan.words, log: log });
  if (text.length > 48000) {
    text = JSON.stringify({ groups: plan.groups, texts: plan.texts, words: plan.words, log: log.slice(0, 15) });
  }
  if (text.length > 48000) throw problem_('bad', 'The plan is too long for one cell of the Sheet.');
  put_(sheet_('_plan'), [plan.date, quiet ? plan.rev : plan.rev + 1, text, cell_(staff), quiet ? plan.at : new Date().toISOString()]);
  if (!quiet) showPlan_(plan.date, plan.groups, plan.texts);
}
function namesMap_() {
  var names = {};
  all_().forEach(function (r) { names[r.m.id] = (r.m.tag ? '[' + r.m.tag + '] ' : '') + shownName_(r.m); });
  guests_().forEach(function (g) { names[g.id] = (g.tag ? '[' + g.tag + '] ' : '') + g.name; });
  return names;
}
function planDiff_(before, after, names) {
  var out = [];
  var prev = Array.isArray(before) ? before : [];
  var next = Array.isArray(after) ? after : [];
  var byName = {};
  prev.forEach(function (g, i) { byName[g.name] = { g: g, i: i }; });
  var matched = {};
  var who = function (id) { return names[id] || id; };
  var slotStr = function (arr) { return (arr || []).filter(Boolean).join(', ') || 'none'; };
  var idList = function (arr) { return (arr || []).map(function (x) { return x.id; }); };
  next.forEach(function (g, idx) {
    var old = byName[g.name] ? byName[g.name].g : null;
    if (!old && prev[idx] && !next.some(function (x) { return x.name === prev[idx].name; })) {
      old = prev[idx];
      matched[old.name] = true;
      out.push('Renamed group "' + old.name + '" -> "' + g.name + '"');
    } else if (old) {
      matched[old.name] = true;
    } else {
      out.push('Added group "' + g.name + '"');
      return;
    }
    var oLR = old.leadRatio !== undefined ? old.leadRatio : (old.ratio || '');
    var nLR = g.leadRatio || '';
    if (oLR !== nLR) out.push(g.name + ': Lead ratio ' + (oLR || 'none') + ' -> ' + (nLR || 'none'));
    var oJR = old.joinerRatio || '';
    var nJR = g.joinerRatio || '';
    if (oJR !== nJR) out.push(g.name + ': Joiner ratio ' + (oJR || 'none') + ' -> ' + (nJR || 'none'));
    var oLH = slotStr(old.leadHeroes);
    var nLH = slotStr(g.leadHeroes);
    if (oLH !== nLH) out.push(g.name + ': Lead heroes ' + nLH);
    var oJH = slotStr(old.joinerHeroes);
    var nJH = slotStr(g.joinerHeroes);
    if (oJH !== nJH) out.push(g.name + ': Joiner heroes ' + nJH);
    var oL = idList(old.leads);
    var nL = idList(g.leads);
    var addL = nL.filter(function (id) { return oL.indexOf(id) < 0; });
    var remL = oL.filter(function (id) { return nL.indexOf(id) < 0; });
    if (addL.length) out.push(g.name + ': +Lead ' + addL.map(who).join(', '));
    if (remL.length) out.push(g.name + ': -Lead ' + remL.map(who).join(', '));
    var order = function (list) { return (list || []).map(function (l) { return l.id + ':' + (l.timing || ''); }).join('|'); };
    if (!addL.length && !remL.length && order(old.leads) !== order(g.leads)) out.push(g.name + ': Lead order / timing updated');
    var oJ = idList(old.joiners);
    var nJ = idList(g.joiners);
    var addJ = nJ.filter(function (id) { return oJ.indexOf(id) < 0; });
    var remJ = oJ.filter(function (id) { return nJ.indexOf(id) < 0; });
    if (addJ.length) out.push(g.name + ': +Joiner ' + addJ.map(who).join(', '));
    if (remJ.length) out.push(g.name + ': -Joiner ' + remJ.map(who).join(', '));
  });
  prev.forEach(function (g) {
    if (!matched[g.name]) out.push('Removed group "' + g.name + '"');
  });
  return out.slice(0, 20).map(function (s) { return line_(s, 180); });
}
function pushPlanLog_(plan, staff, changes) {
  if (!changes || !changes.length) return;
  if (!Array.isArray(plan.log)) plan.log = [];
  plan.log.unshift({
    at: new Date().toISOString(),
    by: shownName_(staff.m),
    tag: staff.m.tag || '',
    changes: changes.slice(0, 20)
  });
  if (plan.log.length > 40) plan.log = plan.log.slice(0, 40);
}
function savePlan_(q) {
  var staff = planner_(q);
  var old = plan_(rightDate_(q));
  /* Two planners at once: the second one must not wipe out the first one's work */
  if (Number(q.rev) !== old.rev) throw problem_('changed', (old.by || 'Someone') + ' saved the plan in the meantime. Copy your changes, then tap Refresh to see the newest plan.');
  if (!Array.isArray(q.groups) || q.groups.length > 20) throw problem_('bad', 'The plan could not be read.');
  var prevGroups = old.groups;
  old.groups = q.groups.map(function (g) {
    var leadRatio = line_(g.leadRatio !== undefined ? g.leadRatio : g.ratio, 40);
    var joinerRatio = line_(g.joinerRatio, 40);
    return {
      name: line_(g.name, 40) || 'Group', ratio: leadRatio || line_(g.ratio, 40),
      leadRatio: leadRatio, joinerRatio: joinerRatio,
      leadHeroes: heroSlots_(g.leadHeroes, 3), joinerHeroes: heroSlots_(g.joinerHeroes, 4),
      leadNote: line_(g.leadNote, 100), joinerPriority: lines_(g.joinerPriority, 4, 60),
      altLabel: line_(g.altLabel, 60), altRatio: line_(g.altRatio, 40), altHeroes: heroSlots_(g.altHeroes, 4), altPriority: lines_(g.altPriority, 4, 60),
      inspector: filled_(g.inspector) ? playerId_(g.inspector) : '', note: line_(g.note, 300),
      leads: (g.leads || []).slice(0, 10).map(function (l) { return timed_(lead_(l), l.timing); }), joiners: (g.joiners || []).slice(0, 60).map(joiner_)
    };
  });
  var changes = planDiff_(prevGroups, old.groups, namesMap_());
  if (!changes.length) changes = ['Saved rally plan for ' + old.date];
  pushPlanLog_(old, staff, changes);
  storePlan_(staff.m.name, old);
  touchEditor_(staff.m, false, false);
  log_(staff.m.name, line_('Rally plan (' + old.date + '): ' + changes.join('; '), 1000), { id: '', tag: staff.m.tag || '', name: '' });
  return { plan: plan_(old.date), editors: activeEditors_() };
}
var PLAN_EDITOR_TTL = 90000;
function readEditors_() {
  var raw = PropertiesService.getScriptProperties().getProperty('plan_editors');
  var map = {};
  if (raw) { try { map = JSON.parse(raw) || {}; } catch (e) { map = {}; } }
  var now = Date.now();
  var clean = {};
  Object.keys(map).forEach(function (id) {
    var e = map[id];
    if (e && now - Number(e.at || 0) <= PLAN_EDITOR_TTL) clean[id] = e;
  });
  return clean;
}
function activeEditors_() {
  var map = readEditors_();
  return Object.keys(map).map(function (id) {
    var e = map[id];
    return { id: id, name: String(e.name || ''), tag: String(e.tag || ''), editing: !!e.editing, at: Number(e.at || 0) };
  }).sort(function (a, b) { return (b.editing ? 1 : 0) - (a.editing ? 1 : 0) || a.name.localeCompare(b.name); });
}
function touchEditor_(member, editing, leave) {
  var map = readEditors_();
  if (leave) delete map[member.id];
  else map[member.id] = { name: shownName_(member), tag: member.tag || '', editing: !!editing, at: Date.now() };
  PropertiesService.getScriptProperties().setProperty('plan_editors', JSON.stringify(map));
  return Object.keys(map).map(function (id) {
    var e = map[id];
    return { id: id, name: String(e.name || ''), tag: String(e.tag || ''), editing: !!e.editing, at: Number(e.at || 0) };
  }).sort(function (a, b) { return (b.editing ? 1 : 0) - (a.editing ? 1 : 0) || a.name.localeCompare(b.name); });
}
function planPresence_(q) {
  var all = all_();
  var staff = q.editing ? needPerm_(q, 'editPlan', 'Your role does not allow editing the Rally Plan.', all) : session_(q);
  var acc = accessOf_(staff.m, all);
  if (!acc || (!acc.editPlan && !(acc.pages && acc.pages.plan))) throw problem_('denied', 'Your role does not have access to the Rally Plan.');
  var date = rightDate_(q);
  var editors = acc.editPlan ? touchEditor_(staff.m, !!q.editing, !!q.leave) : activeEditors_();
  var cur = plan_(date);
  var out = { editors: editors, rev: cur.rev, by: cur.by, at: cur.at };
  if (q.rev !== undefined && q.rev !== null && Number(q.rev) !== cur.rev) out.plan = cur;
  return out;
}
/* A word for the Availability column that an admin chose by hand. It counts only while the player's times stay the same. The id "full" is the word
   for everybody who comes the whole time. */
function setWord_(q) {
  var staff = planner_(q);
  var plan = plan_(rightDate_(q));
  var id = q.id === 'full' ? 'full' : playerId_(q.id);
  var word = line_(q.word, 40);
  if (word) plan.words[id] = { w: word, s: /^[01]{10}$/.test(q.slots) ? q.slots : '' }; else delete plan.words[id];
  storePlan_(plan.by, plan, true);
  if (id !== 'full') { var rec = /^g/.test(id) ? null : find_(id); if (rec) log_(staff.m.name, 'Availability: ' + (word || 'automatic'), rec.m); }
  return { words: plan.words };
}
function rightDate_(q) {
  var date = battleDate_();
  if (q.date !== date) throw problem_('date', 'The battle date has changed to ' + date + '. Please reload the page.');
  return date;
}
function lead_(l) {
  var slot = function (v, d) { return filled_(v) ? whole_(v, 0, SLOTS, 'A time') : d; };
  return { id: playerId_(l.id), from: slot(l.from, 0), to: slot(l.to, SLOTS) };
}
/* When a lead is on, in the words of the page's Timing menu. Without one the lead stays as it always was. */
function timed_(lead, timing) { var t = line_(timing, 40); if (t) lead.timing = t; return lead; }
function lines_(list, n, max) { var out = []; for (var i = 0; i < n; i += 1) out.push(line_(Array.isArray(list) ? list[i] : '', max)); return out; }
function joiner_(j) { return { id: playerId_(j.id), hero: j.hero ? hero_(j.hero) : '' }; }

/* ---------- Assignments from the Roster, player by player ----------
   Every change says what the page showed before. When the Sheet has something else by now, another admin was faster: that one change is left out
   and named in `missed`, and the others are saved. cellOf_, cellKey_ and setCell_ are the same as in core.js. */
function assign_(q) {
  var staff = planner_(q);
  var plan = plan_(rightDate_(q));
  if (!Array.isArray(q.changes) || !q.changes.length || q.changes.length > 100) throw problem_('bad', 'The changes could not be read.');
  if (!plan.groups) plan.groups = GROUPS.map(function (name) { return { name: name, ratio: '', leadRatio: '', joinerRatio: '', leadHeroes: ['', '', ''], joinerHeroes: ['', '', '', ''], inspector: '', note: '', leads: [], joiners: [] }; });
  var names = {};
  all_().forEach(function (r) { names[r.m.id] = shownName_(r.m); });
  guests_().forEach(function (g) { names[g.id] = g.name; });
  var missed = [];
  var did = [];
  q.changes.forEach(function (c) {
    var id = playerId_(c.id);
    var to = asCell_(id, c.to);
    var there = function (x) { return plan.groups.some(function (g) { return g.name === x.g; }); };
    if (!names[id] || cellKey_(cellOf_(plan, id)) !== cellKey_(asCell_(id, c.was)) || !to.leads.every(there) || !to.joins.every(there)) { missed.push(id); return; }
    setCell_(plan, id, to);
    did.push(names[id] + ' = ' + (to.leads.map(function (l) { return 'Lead ' + l.g; }).concat(to.joins.map(function (j) { return j.g; }), to.text || []).join(', ') || 'empty'));
  });
  if (did.length) {
    pushPlanLog_(plan, staff, did.map(function (d) { return 'Assigned ' + d; }));
    storePlan_(staff.m.name, plan);
    log_(staff.m.name, line_('assigned ' + did.join('; '), 1000), { id: '', tag: staff.m.tag || '', name: '' });
  }
  return { plan: plan_(plan.date), missed: missed };
}
function asCell_(id, c) {
  c = c || {};
  return {
    leads: (c.leads || []).slice(0, 10).map(function (l) { var x = lead_({ id: id, from: l.from, to: l.to }); return { g: line_(l.g, 40), from: x.from, to: x.to }; }),
    joins: (c.joins || []).slice(0, 10).map(function (j) { return { g: line_(j.g, 40), hero: j.hero ? hero_(j.hero) : '' }; }),
    text: line_(c.text, 60)
  };
}
function cellOf_(plan, id) {
  var out = { leads: [], joins: [], text: plan.texts[id] || '' };
  plan.groups.forEach(function (g) {
    g.leads.forEach(function (l) { if (l.id === id) out.leads.push({ g: g.name, from: l.from, to: l.to }); });
    g.joiners.forEach(function (j) { if (j.id === id) out.joins.push({ g: g.name, hero: j.hero || '' }); });
  });
  return out;
}
function cellKey_(c) {
  return JSON.stringify([c.leads.map(function (l) { return [l.g, l.from, l.to]; }), c.joins.map(function (j) { return [j.g, j.hero]; }), c.text]);
}
function setCell_(plan, id, cell) {
  plan.groups.forEach(function (g) {
    var timing = (g.leads.filter(function (l) { return l.id === id; })[0] || {}).timing;
    g.leads = g.leads.filter(function (l) { return l.id !== id; });
    g.joiners = g.joiners.filter(function (j) { return j.id !== id; });
    cell.leads.forEach(function (l) { if (l.g === g.name) g.leads.push(timed_({ id: id, from: l.from, to: l.to }, timing)); });
    cell.joins.forEach(function (j) { if (j.g === g.name) g.joiners.push({ id: id, hero: j.hero }); });
    if (g.inspector === id && !g.joiners.some(function (j) { return j.id === id; })) g.inspector = '';
  });
  if (cell.text) plan.texts[id] = cell.text; else delete plan.texts[id];
}

/* ---------- Castle map: who stands where around Sunfire Castle ----------
   Every change says what the page showed before (`was`), as in assign_. Changes that belong together, such as two players who swap, come as one set:
   it is saved whole or not at all. A set that no longer fits what the Sheet holds is left out and named in `missed`, with who was faster.
   Two rows of _castle: the battle's date with the map, and "players" with what stays from battle to battle: each player's Frost Sphere and march speed, and each alliance's march speed.
   Who leads and joins comes from the page (`who`), because the Rally Plan may live in Firebase, where this script can't look.
   Measures, and what `to` may be, are the same as in castle.js. */
var CASTLE_MID = [594, 594, 12]; // no city fits between the castle and its turrets
var CASTLE_AREA = [582, 582, 36];
var CASTLE_ROCKS = [[616, 580, 5], [582, 615, 5]];
var CASTLE_QUADS = ['NW', 'NE', 'SW', 'SE'];
var CASTLE_HOLDS = { C: 'Sunfire Castle', N: 'North turret', E: 'East turret', S: 'South turret', W: 'West turret' }; // who takes which building
var CASTLE_LOG = 60;
function castleOpen_() { return settings_().castle === battleDate_(); } // for one battle only, so the next plan starts hidden
function castleRow_(key) {
  var sheet = sheet_('_castle');
  var at = rowOf_(sheet, key);
  if (!at) return { rev: 0, v: {}, by: '', at: '' };
  var r = sheet.getRange(at, 1, 1, 5).getValues()[0];
  return { rev: Number(r[1]), v: JSON.parse(r[2]), by: String(r[3]), at: String(r[4]) };
}
function castle_(date) {
  var map = castleRow_(date);
  var own = castleRow_('players');
  var v = map.v;
  return {
    date: date, mapRev: map.rev, ownRev: own.rev, rev: map.rev + '.' + own.rev, by: map.by, at: map.at, log: v.log || [], who: v.who || {},
    state: { spots: v.spots || {}, quads: v.quads || { NW: '', NE: '', SW: '', SE: '' }, holds: v.holds || { C: '', N: '', E: '', S: '', W: '' }, enemy: v.enemy || '', base: v.base || { bonus: 0, pet: 8 }, spheres: own.v.spheres || {}, speeds: own.v.speeds || {}, allySpeeds: own.v.allySpeeds || {} }
  };
}
function storeCastle_(c, staff, before) {
  var s = c.state;
  var own = function (x) { return JSON.stringify({ spheres: x.spheres, speeds: x.speeds, allySpeeds: x.allySpeeds }); };
  var write = function (key, rev, text) {
    if (text.length > 48000) throw problem_('bad', 'The castle map is too long for one cell of the Sheet.');
    put_(sheet_('_castle'), [key, rev, text, cell_(staff), new Date().toISOString()]);
  };
  Object.keys(c.who).forEach(function (id) { if (!s.spots[id]) delete c.who[id]; });
  if (own(s) !== own(before)) write('players', c.ownRev + 1, own(s));
  write(c.date, c.mapRev + 1, JSON.stringify({ spots: s.spots, quads: s.quads, holds: s.holds, enemy: s.enemy, base: s.base, who: c.who, log: c.log.slice(0, CASTLE_LOG) }));
}
/* One value of the map in the only form it is kept in, so that two can be compared */
function castleValue_(k, v) {
  if (k === 'spot') return filled_(v) ? [whole_(v[0], 1, 1199, 'A place'), whole_(v[1], 1, 1199, 'A place')] : null;
  if (k === 'sphere') return whole_(v || 0, 0, 6, 'A Frost Sphere level');
  if (k === 'quad' || k === 'hold') return line_(v, 12);
  if (k === 'enemy') return line_(v, 6);
  var out = {};
  v = v || {};
  if (k === 'base' || filled_(v.bonus)) out.bonus = number_(v.bonus || 0, 0, 500, 'A march speed');
  if (k === 'base' || (k === 'speed' && filled_(v.pet))) out.pet = whole_(v.pet || 0, 0, 8, 'A Snow Leopard level');
  return k === 'base' || Object.keys(out).length ? out : null;
}
function castlePart_(s, k) { return { spot: s.spots, sphere: s.spheres, speed: s.speeds, ally: s.allySpeeds, quad: s.quads, hold: s.holds }[k] || s; }
function castleGet_(s, c) { return castleValue_(c.k, castlePart_(s, c.k)[c.i]); }
function castleMeet_(a, b) { return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[2] && b[1] < a[1] + a[2]; }
/* Puts one set into `s`. Answers with what stood in the way, or ''. */
function castleSet_(s, set, names) {
  var same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
  for (var n = 0; n < set.length; n += 1) {
    var c = set[n];
    var cur = castleGet_(s, c);
    if (same(cur, c.to)) continue; // saved already, when the first answer got lost
    if (!same(cur, c.was)) return c.k + ':' + c.i;
    if (c.to && ['spot', 'sphere', 'speed'].indexOf(c.k) >= 0 && !names[c.i]) return 'gone:' + c.i;
    if (c.to === null || (c.k === 'sphere' && !c.to)) delete castlePart_(s, c.k)[c.i]; else castlePart_(s, c.k)[c.i] = c.to;
  }
  var clash = '';
  set.forEach(function (c) {
    if (c.k !== 'spot' || !c.to) return;
    var city = [c.to[0], c.to[1], 2];
    var a = CASTLE_AREA;
    if (city[0] < a[0] || city[1] < a[1] || city[0] + 2 > a[0] + a[2] || city[1] + 2 > a[1] + a[2] || castleMeet_(city, CASTLE_MID) || CASTLE_ROCKS.some(function (r) { return castleMeet_(city, r); })) throw problem_('bad', 'No city fits at this place.');
    Object.keys(s.spots).forEach(function (id) { if (!clash && id !== c.i && castleMeet_(city, [s.spots[id][0], s.spots[id][1], 2])) clash = 'spot:' + id; });
  });
  return clash;
}
function castleAnswer_(c, known) {
  if (known !== undefined && known === c.rev) return { rev: c.rev, open: castleOpen_() };
  var people = {};
  all_().forEach(function (r) { if (c.state.spots[r.m.id]) people[r.m.id] = { name: shownName_(r.m), tag: r.m.tag, fc: (r.m.chief && r.m.chief.fc) || 0 }; });
  guests_().forEach(function (g) { if (c.state.spots[g.id]) people[g.id] = { name: g.name, tag: g.tag, fc: 0 }; });
  Object.keys(people).forEach(function (id) { var w = c.who[id] || ['', 0]; people[id].group = w[0]; people[id].lead = !!w[1]; });
  return { rev: c.rev, open: castleOpen_(), map: c.state, people: people, by: c.by, at: c.at };
}
function readCastle_(q) {
  var rec = session_(q);
  var date = rightDate_(q);
  var a = rec.m.role ? accessOf_(rec.m) : null;
  if (!(a && a.pages.castle) && !castleOpen_()) throw problem_('closed', 'The castle map is not shown to players right now.');
  return castleAnswer_(castle_(date), q.rev);
}
function saveCastle_(q) {
  var staff = needPerm_(q, 'editCastle', 'Your role does not allow editing the castle map.');
  var c = castle_(rightDate_(q));
  var count = 0;
  if (!Array.isArray(q.sets) || q.sets.length > 60) throw problem_('bad', 'The changes could not be read.');
  var sets = q.sets.map(function (set) {
    if (!Array.isArray(set) || !set.length) throw problem_('bad', 'The changes could not be read.');
    count += set.length;
    return set.map(function (x) {
      var k = ['spot', 'sphere', 'speed', 'ally', 'quad', 'hold', 'enemy', 'base'].indexOf(x.k) < 0 ? '' : x.k;
      if (!k || (k === 'quad' && CASTLE_QUADS.indexOf(x.i) < 0) || (k === 'hold' && Object.keys(CASTLE_HOLDS).indexOf(x.i) < 0) || (k === 'ally' && !/^[A-Z0-9]{3}$/.test(x.i))) throw problem_('bad', 'The changes could not be read.');
      return { k: k, i: k === 'quad' || k === 'hold' || k === 'ally' ? x.i : k === 'enemy' || k === 'base' ? k : playerId_(x.i), was: castleValue_(k, x.was), to: castleValue_(k, x.to) };
    });
  });
  if (count > 1000) throw problem_('bad', 'The changes could not be read.');
  var names = {};
  all_().forEach(function (r) { names[r.m.id] = shownName_(r.m); });
  guests_().forEach(function (g) { names[g.id] = g.name; });
  var before = JSON.parse(JSON.stringify(c.state));
  var me = shownName_(staff.m);
  var missed = [];
  var did = [];
  sets.forEach(function (set, n) {
    var next = JSON.parse(JSON.stringify(c.state));
    var clash = castleSet_(next, set, names);
    if (clash) { missed.push({ n: n, by: (c.log.filter(function (l) { return l[0] === clash; })[0] || [])[1] || '' }); return; }
    if (JSON.stringify(next) === JSON.stringify(c.state)) return;
    c.state = next;
    set.forEach(function (x) {
      var key = x.k + ':' + x.i;
      c.log = [[key, me]].concat(c.log.filter(function (l) { return l[0] !== key; }));
      if (JSON.stringify(x.was) === JSON.stringify(x.to)) return;
      var at = function (v) { return 'X:' + v[0] + ' Y:' + v[1]; };
      if (x.k === 'ally') { did.push(x.i + ' alliance march speed = ' + (x.to ? x.to.bonus + '%' : 'default') + (x.was ? ', was ' + x.was.bonus + '%' : ', new')); return; }
      did.push((x.k === 'hold' ? CASTLE_HOLDS[x.i] : names[x.i] || x.i) + ' = ' + (x.k === 'spot' ? (x.to ? at(x.to) : 'off the map') + (x.was ? ', was ' + at(x.was) : ', new') : x.k === 'sphere' ? 'Frost Sphere ' + x.to + (x.was ? ', was ' + x.was : ', new') : x.k === 'quad' || x.k === 'hold' ? (x.to === '*' ? 'enemy' : x.to || 'open') : JSON.stringify(x.to)));
    });
  });
  var who = q.who && typeof q.who === 'object' ? q.who : {};
  var was = JSON.stringify(c.who);
  Object.keys(c.state.spots).forEach(function (id) { if (Array.isArray(who[id])) c.who[id] = [line_(who[id][0], 40), who[id][1] ? 1 : 0]; });
  if (did.length || JSON.stringify(c.who) !== was) {
    storeCastle_(c, me, before);
    if (did.length) log_(staff.m.name, line_('castle map: ' + did.join('; '), 1000), { id: '', tag: staff.m.tag || '', name: '' });
  }
  var out = castleAnswer_(castle_(c.date));
  out.missed = missed;
  return out;
}
function openCastle_(q) {
  var staff = needPerm_(q, 'manageAdmins', 'Only a Super Admin can show the castle map to players.');
  if (staff.access.scope !== 'all') throw problem_('denied', 'Only a Super Admin can show the castle map to players.');
  var s = settings_();
  s.castle = q.open ? rightDate_(q) : '';
  PropertiesService.getScriptProperties().setProperty('settings', JSON.stringify(s));
  log_(staff.m.name, q.open ? 'showed the castle map to players' : 'hid the castle map from players', { id: '', tag: '', name: '' });
  return { open: castleOpen_() };
}
/* When a row added by hand becomes a registered player, their place goes along. With the same ID twice, the player just leaves the map. */
function moveCastle_(from, to) {
  var c = castle_(battleDate_());
  var before = JSON.parse(JSON.stringify(c.state));
  var s = c.state;
  [s.spots, s.spheres, s.speeds, c.who].forEach(function (part) {
    if (part[from] === undefined) return;
    if (to !== from && part[to] === undefined) part[to] = part[from];
    delete part[from];
  });
  if (JSON.stringify(s) !== JSON.stringify(before)) storeCastle_(c, c.by, before);
}

/* ---------- Players an admin added, because they have not registered ----------
   Their own registration replaces this row: by itself when alliance and name are the same, or when an admin says who it is.
   What they enter themselves counts then, and only the Assignment moves over. */
function guests_() { return rows_(sheet_('_guests')).filter(function (r) { return r[1]; }).map(function (r) { return JSON.parse(r[1]); }); }
function guest_(g) {
  return { id: g.id, tag: g.tag, name: g.name, rank: '', role: '', roleTag: '', at: g.at, by: g.by, word: g.word, chief: null, troops: g.troops, check: null, manual: true, mine: false };
}
function playerId_(v) { return /^g[1-9]\d{0,5}$/.test(String(v)) ? String(v) : accountId_(v); }
function guestEditor_(q, allList) {
  var rec = staff_(q);
  var a = accessOf_(rec.m, allList);
  if (!a || (!a.editPlan && !a.editProfile)) throw problem_('denied', 'You do not have permission to add or edit players.');
  rec.access = a;
  return rec;
}
function saveGuests_(q) {
  var allList = all_();
  var staff = guestEditor_(q, allList);
  var date = rightDate_(q);
  if (!Array.isArray(q.players) || !q.players.length || q.players.length > 250) throw problem_('bad', 'The players could not be read.');
  var ownTag = staff.access.scope === 'own' ? String(staff.m.roleTag || staff.m.tag || '').toUpperCase() : '';
  var old = {};
  var last = 0;
  var count = 0;
  guests_().forEach(function (g) { old[g.id] = g; count += 1; });
  var props = PropertiesService.getScriptProperties();
  last = Number(props.getProperty('guest') || 0); // a number is never used again, so an old Assignment can't fall to a new player
  var made = q.players.map(function (p) {
    if (p.id && !old[p.id]) throw problem_('gone', 'This player is not in the list any more. Please tap Refresh.');
    if (p.id && ownTag && String(old[p.id].tag || '').toUpperCase() !== ownTag) throw problem_('denied', 'You can only edit players in your own alliance.');
    var name = line_(name_(p.name), 60);
    if (!name) throw problem_('bad', 'Every player needs a chief name.');
    var pTag = tag_(p.tag).toUpperCase();
    if (ownTag && pTag !== ownTag) throw problem_('denied', 'You can only add or edit players in your own alliance.');
    var answer = ['yes', 'no', 'unsure'].indexOf(p.answer) < 0 ? '' : p.answer;
    var slots = answer === 'yes' && /^[01]{10}$/.test(p.slots) && p.slots.indexOf('1') >= 0 ? p.slots : '0000000000';
    if (answer === 'yes' && slots.indexOf('1') < 0) throw problem_('bad', 'Choose at least one time.');
    var t = p.troops || {};
    var troops = { from: 'manual' };
    var any = false;
    TROOPS.forEach(function (k) { troops[k] = t[k] ? { fc: whole_(t[k].fc, 0, 10, 'A Fire Crystal level'), t: whole_(t[k].t, 1, 12, 'A troop tier') } : null; any = any || !!t[k]; });
    if (!p.id) { last += 1; count += 1; }
    return { id: p.id || 'g' + last, tag: pTag, name: name, date: date, answer: answer, slots: slots, word: line_(p.word, 40), troops: any ? troops : null, at: new Date().toISOString(), by: staff.m.name };
  });
  if (count > MAX_GUESTS) throw problem_('full', 'There is room for ' + MAX_GUESTS + ' players who have not registered.');
  props.setProperty('guest', String(last));
  var sheet = sheet_('_guests');
  var fresh = made.filter(function (g) { return !old[g.id]; });
  made.filter(function (g) { return old[g.id]; }).forEach(function (g) { put_(sheet, [g.id, JSON.stringify(g)]); });
  if (fresh.length) { // all new rows at once: one by one, a whole alliance would take minutes
    var at = sheet.getLastRow() + 1;
    if (at + fresh.length > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), fresh.length + 50);
    var range = sheet.getRange(at, 1, fresh.length, 2);
    range.setNumberFormat('@');
    range.setValues(fresh.map(function (g) { return [g.id, JSON.stringify(g)]; }));
  }
  log_(staff.m.name, made.length === 1 ? (fresh.length ? 'added by hand' : 'changed by hand') : 'added ' + fresh.length + ' players by hand', made.length === 1 ? made[0] : { id: '', tag: '', name: '' });
  return { members: made.map(function (g) { var gm = guest_(g); gm.mine = true; return gm; }), attendance: made.filter(function (g) { return g.answer; }).map(function (g) { return { date: g.date, id: g.id, answer: g.answer, slots: g.slots, at: g.at }; }) };
}
/* Capitals, spaces, invisible characters and the two ways to write é make no difference. core.js has the same. */
function bare_(name) { return String(name || '').normalize('NFC').replace(/[\u200b-\u200f\u2060\ufe0e\ufe0f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); }
function sameName_(a, b) { return String(a.tag).toUpperCase() === String(b.tag).toUpperCase() && bare_(a.name) === bare_(b.name); }
function adopt_(m) {
  var same = guests_().filter(function (g) { return sameName_(g, m); });
  if (same.length !== 1) return; // two rows with one name: a person decides
  moveGuest_(same[0].id, m.id);
  log_('The tracker', 'joined the row added by hand with', m);
}
function moveGuest_(from, to) {
  var plan = plan_(battleDate_());
  if (plan.words[from]) { delete plan.words[from]; storePlan_(plan.by, plan, true); }
  if (plan.groups) {
    var cell = cellOf_(plan, from);
    var own = cellOf_(plan, to);
    var none = !own.leads.length && !own.joins.length && !own.text;
    var had = plan.groups.filter(function (g) { return g.inspector === from; });
    setCell_(plan, from, { leads: [], joins: [], text: '' });
    if (none) { setCell_(plan, to, cell); had.forEach(function (g) { g.inspector = to; }); }
    storePlan_(plan.by, plan);
  }
  moveSeen_(from, to);
  moveCastle_(from, to);
  var at = rowOf_(sheet_('_guests'), from);
  if (at) sheet_('_guests').deleteRow(at);
}
function joinGuest_(q) {
  var allList = all_();
  var staff = guestEditor_(q, allList);
  var from = playerId_(q.id);
  var guest = guests_().filter(function (g) { return g.id === from; })[0];
  var rec = find_(accountId_(q.to));
  if (!rec || !guest) throw problem_('gone', 'This player is not in the list any more. Please tap Refresh.');
  if (staff.access.scope === 'own') {
    var ownTag = String(staff.m.roleTag || staff.m.tag || '').toUpperCase();
    if (String(guest.tag || '').toUpperCase() !== ownTag || String(rec.m.tag || '').toUpperCase() !== ownTag) {
      throw problem_('denied', 'You can only join players in your own alliance.');
    }
  }
  moveGuest_(from, rec.m.id);
  log_(staff.m.name, 'joined the row added by hand with', rec.m);
  return { plan: plan_(battleDate_()) };
}

/* ---------- Who really came ----------
   The answers only say who meant to come. After the battle has started, an admin marks by hand whom they saw in the game: yes, no, or nothing at all.
   Nothing means that nobody looked, never that the player was away. Every mark says what the page showed before. When the Sheet has something else
   by now, another admin was faster: that one mark is left out and named in `missed`, and the others are saved. */
function mark_(q) {
  var all = all_();
  var staff = needPerm_(q, 'markAttendance', 'Your role does not allow marking battle attendance.', all);
  var acc = staff.access;
  var date = String(q.date || '');
  if (!battles_()[date]) throw problem_('bad', 'This battle is not in the tracker.');
  if (Date.now() < Date.parse(date + 'T00:00:00Z') + BATTLE_START_HOUR * 3600000) throw problem_('early', 'Marking opens when the battle starts, at UTC ' + BATTLE_START_HOUR + ':00.');
  if (!Array.isArray(q.marks) || !q.marks.length || q.marks.length > 200) throw problem_('bad', 'The marks could not be read.');
  var known = {};
  var visible = {};
  var myTag = String(staff.m.roleTag || staff.m.tag || '').toUpperCase();
  all.forEach(function (r) {
    r.m.name = shownName_(r.m);
    if (acc.scope === 'all' || acc.viewAll || String(r.m.tag || '').toUpperCase() === myTag) visible[r.m.id] = true;
    if (!reaches_(staff, r.m, all)) return;
    known[r.m.id] = r.m;
  });
  guests_().forEach(function (g) {
    if (acc.scope === 'all' || acc.viewAll || String(g.tag || '').toUpperCase() === myTag) visible[g.id] = true;
    if (acc.scope === 'own' && String(g.tag || '').toUpperCase() !== myTag) return;
    known[g.id] = g;
  });
  var sheet = sheet_('Who came');
  var rows = rows_(sheet);
  var old = rows.length;
  var at = {};
  rows.forEach(function (r, i) { at[String(r[0])] = i; });
  var now = new Date().toISOString();
  var over = {};
  var missed = [];
  var did = [];
  q.marks.forEach(function (c) {
    var id = playerId_(c.id);
    var to = markOf_(c.to);
    var m = known[id];
    if (!m) { missed.push(id); return; }
    var key = date + '|' + id;
    var i = at[key];
    var there = i === undefined ? '' : markOf_(rows[i][5]);
    if (there === to) return; // another admin saw the same, or this is a second try after a lost answer
    if (there !== markOf_(c.was)) { missed.push(id); return; }
    if (i === undefined) { i = rows.length; at[key] = i; }
    rows[i] = [key, date, id, cell_(m.tag), cell_(m.name), to, cell_(staff.m.name), now];
    if (i < old) over[i] = true;
    did.push(m);
  });
  Object.keys(over).forEach(function (i) { writeRows_(sheet, Number(i) + 2, [rows[i]]); });
  if (rows.length > old) writeRows_(sheet, old + 2, rows.slice(old)); // all new rows at once
  if (did.length) log_(staff.m.name, 'marked who came on ' + date + (did.length > 1 ? ', ' + did.length + ' players' : ''), did.length > 1 ? { id: '', tag: '', name: '' } : did[0]);
  return { seen: seen_().filter(function (s) { return s.date === date && visible[s.id]; }), missed: missed };
}
function markOf_(v) { return v === 'yes' || v === 'no' ? v : ''; }
function writeRows_(sheet, at, rows) {
  if (at + rows.length - 1 > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length + 200);
  var range = sheet.getRange(at, 1, rows.length, rows[0].length);
  range.setNumberFormat('@');
  range.setValues(rows);
}
function seen_() {
  return rows_(sheet_('Who came')).filter(function (r) { return r[0] && markOf_(r[5]); }).map(function (r) {
    var key = String(r[0]).split('|');
    return { date: key[0], id: key[1], seen: String(r[5]), by: String(r[6]), at: String(r[7]) };
  });
}
/* Every battle the tracker knows: those with an answer or a mark, and the one people register for */
function battles_() {
  var out = {};
  out[battleDate_()] = true;
  attendance_().concat(seen_(), guests_().filter(function (g) { return g.answer; })).forEach(function (a) { out[a.date] = true; });
  return out;
}
/* The marks of a row added by hand go to the player it turned out to be, who keeps any mark of their own. The same ID twice only takes them out. */
function moveSeen_(from, to) {
  var sheet = sheet_('Who came');
  var rows = rows_(sheet);
  var own = {};
  var day = function (r) { return String(r[0]).split('|')[0]; };
  rows.forEach(function (r) { if (String(r[2]) === to && markOf_(r[5])) own[day(r)] = true; });
  var rec = from === to ? null : find_(to);
  for (var i = rows.length - 1; i >= 0; i -= 1) {
    var r = rows[i];
    if (String(r[2]) !== from) continue;
    if (rec && markOf_(r[5]) && !own[day(r)]) put_(sheet, [day(r) + '|' + to, day(r), to, cell_(rec.m.tag), cell_(shownName_(rec.m)), r[5], cell_(r[6]), r[7]]);
    sheet.deleteRow(i + 2);
  }
}

/* The readable copy, only for the battle being planned */
function showPlan_(date, groups, texts) {
  var names = {};
  all_().forEach(function (r) { r.m.name = shownName_(r.m); names[r.m.id] = r.m; });
  guests_().forEach(function (g) { names[g.id] = g; });
  var rows = [];
  var add = function (g, what, id, from, to, hero, ratio) { var m = names[id] || { tag: '', name: 'removed' }; rows.push([date, cell_(g.name), what, id, cell_(m.tag), cell_(m.name), clock_(from), clock_(to), hero, cell_(ratio)]); };
  groups.forEach(function (g) {
    var lRatio = g.leadRatio || g.ratio || '';
    var jRatio = g.joinerRatio || g.ratio || '';
    g.leads.forEach(function (l) { add(g, 'Rally lead', l.id, l.from, l.to, '', lRatio); });
    g.joiners.forEach(function (j) { add(g, j.id === g.inspector ? 'Joiner, inspector' : 'Joiner', j.id, 0, SLOTS, j.hero, jRatio); });
  });
  Object.keys(texts || {}).forEach(function (id) { var m = names[id] || { tag: '', name: 'removed' }; rows.push([date, cell_(texts[id]), 'Own words', id, cell_(m.tag), cell_(m.name), '', '', '', '']); });
  var sheet = sheet_('Rally Plan');
  var width = HEADS['Rally Plan'].length;
  var n = sheet.getLastRow() - 1;
  if (n > 0) sheet.getRange(2, 1, n, width).clearContent();
  if (!rows.length) return;
  if (rows.length + 1 > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length);
  var range = sheet.getRange(2, 1, rows.length, width);
  range.setNumberFormat('@');
  range.setValues(rows);
}
function clock_(i) { var h = 12 + Math.floor(i / 2); return h + ':' + (i % 2 ? '30' : '00'); }
function verify_(q) {
  var allList = all_();
  var staff = needPerm_(q, 'verify', 'You do not have permission to verify members.', allList);
  var rec = target_(staff, q.id, allList);
  if (rec.m.id === staff.m.id && staff.m.role !== 'admin') throw problem_('denied', 'Ask an admin to verify your own record.');
  /* Someone may have changed the record after the representative opened it */
  if (q.stamp !== stamp_(rec.m)) throw problem_('changed', 'This member has just changed their details. Look again before you verify them.');
  var note = String(q.note || '').trim().slice(0, 200);
  if (q.result !== 'ok' && q.result !== 'fix' && q.result !== 'clear') throw problem_('bad', 'Unknown result.');
  if (q.result === 'fix' && !note) throw problem_('bad', 'Write what the member should fix.');
  judge_(rec.m, q.result, note, staff.m.name, new Date().toISOString());
  store_(rec);
  log_(staff.m.name, { ok: 'verified', fix: 'asked to fix: ' + note, clear: 'took back the check of' }[q.result], rec.m);
  return { member: open_(rec, allList) };
}
function adminSave_(q) {
  var allList = all_();
  var staff = needPerm_(q, 'editProfile', 'You do not have permission to edit member profiles.', allList);
  var rec = target_(staff, q.id, allList);
  var m = rec.m;
  if (isSiteAdmin_(m, allList) && !isSiteAdmin_(staff.m, allList) && m.id !== staff.m.id) throw problem_('denied', 'Only a Super Admin can edit a Super Admin.');
  if (q.stamp && q.stamp !== stamp_(m)) throw problem_('changed', 'This member has just changed their details. Look again before you update them.');
  var now = new Date().toISOString();
  var nextTag = q.tag !== undefined ? tag_(q.tag) : m.tag;
  if (staff.access.scope === 'own' && String(nextTag).toUpperCase() !== String(staff.m.roleTag || '').toUpperCase()) {
    throw problem_('denied', 'You cannot move a member to another alliance.');
  }
  var nextRank = q.rank !== undefined ? String(q.rank || '') : m.rank;
  if (q.rank !== undefined && !/^R[1-5]$/.test(nextRank)) throw problem_('bad', 'Please choose your alliance rank, R1 to R5.');
  var nextChief = q.chief !== undefined ? parseChief_(q.chief, now) : m.chief;
  var nextTroops = q.troops !== undefined ? parseTroops_(q.troops, now) : m.troops;
  var wasState = profileState_(m);
  var newState = profileState_({ tag: nextTag, rank: nextRank, chief: nextChief, troops: nextTroops });
  if (profileFacts_(wasState) === profileFacts_(newState)) return { member: open_(rec, allList) };
  var tagChanged = wasState.tag !== newState.tag;
  var rankChanged = wasState.rank !== newState.rank;
  var chiefChanged = profileFacts_({ chief: wasState.chief, troops: null }) !== profileFacts_({ chief: newState.chief, troops: null });
  var troopsChanged = profileFacts_({ chief: null, troops: wasState.troops }) !== profileFacts_({ chief: null, troops: newState.troops });
  var earlier = copy_(m);
  var before = m.adminEdit && m.adminEdit.before ? JSON.parse(JSON.stringify(m.adminEdit.before)) : wasState;
  if (!before.tag) before.tag = wasState.tag;
  if (!before.rank) before.rank = wasState.rank;
  if (tagChanged) m.tag = nextTag;
  if (rankChanged) m.rank = nextRank;
  if (chiefChanged) m.chief = nextChief;
  if (troopsChanged) m.troops = nextTroops;
  var after = profileState_(m);
  if (m.id === staff.m.id || profileFacts_(before) === profileFacts_(after)) delete m.adminEdit;
  else m.adminEdit = { by: shownName_(staff.m), at: now, before: before, after: after };
  judge_(m, 'ok', '', staff.m.name, now);
  if (chiefChanged || troopsChanged) keepVersions_(earlier, m, m.id === staff.m.id ? '' : shownName_(staff.m));
  store_(rec);
  if (tagChanged) {
    var plan = plan_(battleDate_());
    if (plan.groups) showPlan_(plan.date, plan.groups, plan.texts);
  }
  log_(staff.m.name, line_('updated the profile: ' + profileDiff_(wasState, newState).join('; '), 1000), m);
  return { member: open_(rec, allList) };
}
/* What an admin changed in a profile, for the log: "Furnace: FC8 → FC9". Gear stands with its id, which the page Logs puts into words. */
function profileDiff_(was, now) {
  var out = [];
  var add = function (what, a, b) { if (a !== b) out.push(what + ': ' + (a || 'empty') + ' → ' + (b || 'empty')); };
  var text = function (v) { return filled_(v) ? String(v) : ''; };
  var furnace = function (c) { return filled_(c.fc) ? 'FC' + c.fc : filled_(c.level) ? 'level ' + c.level : ''; };
  var charms = function (c, p) { var l = (c.charms || {})[p] || []; return l.some(filled_) ? [0, 1, 2].map(function (i) { return filled_(l[i]) ? l[i] : '-'; }).join('/') : ''; };
  var troop = function (v) { return v ? 'FC' + v.fc + ' T' + v.t + (filled_(v.n) ? ' (' + v.n + ')' : '') : ''; };
  add('Alliance', was.tag, now.tag);
  add('Rank', was.rank, now.rank);
  var c = was.chief || {};
  var d = now.chief || {};
  add('City power', text(c.power), text(d.power));
  add('Furnace', furnace(c), furnace(d));
  PIECES.forEach(function (p) {
    var name = p.charAt(0).toUpperCase() + p.slice(1);
    add(name, (c.gear || {})[p], (d.gear || {})[p]);
    add(name + ' charms', charms(c, p), charms(d, p));
  });
  var t = was.troops || {};
  var u = now.troops || {};
  add('Infantry', troop(t.inf), troop(u.inf));
  add('Lancer', troop(t.lan), troop(u.lan));
  add('Marksman', troop(t.mrk), troop(u.mrk));
  var more = function (x) { return (x.more || []).map(function (v) { return { inf: 'Infantry', lan: 'Lancer', mrk: 'Marksman' }[v.k] + ' ' + troop(v); }).sort().join(', '); };
  add('Other troops', more(t), more(u));
  return out.length ? out : ['the same values, entered again'];
}
function judge_(m, result, note, by, at) {
  remember_(m);
  var was = m.check && m.check.result;
  m.check = result === 'clear' ? null : { result: result, note: result === 'fix' ? note : '', by: by, at: at };
  if (result === 'ok') {
    if (m.verified && facts_(m.verified) !== facts_(m)) m.verifiedBefore = m.verified;
    m.verified = snapshot_(m, m.check);
  } else if (result === 'clear' && was === 'ok') {
    if (m.verifiedBefore) m.verified = m.verifiedBefore; else delete m.verified;
    delete m.verifiedBefore;
  }
  if (result === 'fix') m.asked = { note: note, by: by, at: at }; else delete m.asked;
}
function stamp_(m) {
  return [m.tag, m.rank, m.name, m.chief ? m.chief.at : '', m.troops ? m.troops.at : '', m.rally ? m.rally.at : ''].join('|');
}
/* A PIN for one sign-in, after which they choose for themselves */
function newPin_(rec) {
  var pin = '';
  while (!pin || weak_(pin)) pin = digits_(6);
  setPin_(rec, pin);
  rec.s.temp = true;
  rec.s.v += 1;
  storeData_(rec);
  return pin;
}
function resetPin_(q) {
  var allList = all_();
  var staff = needPerm_(q, 'manageMembers', 'You do not have permission to reset PINs.', allList);
  var rec = target_(staff, q.id, allList);
  var targetAcc = accessOf_(rec.m, allList);
  /* Only a Super Admin can reset a Super Admin or state-wide staff PIN; Alliance Admin can reset own-alliance reps */
  if (rec.m.role) {
    if (!staff.access.manageAdmins) throw problem_('denied', 'Only an admin with role management can reset the PIN of a staff member.');
    if (staff.access.scope === 'own' && targetAcc && targetAcc.scope === 'all') throw problem_('denied', 'Only a Super Admin can reset the PIN of a state-wide admin or planner.');
  }
  var pin = newPin_(rec);
  log_(staff.m.name, 'reset the PIN of', rec.m);
  return { pin: pin };
}
function remove_(q) {
  var allList = all_();
  var staff = staff_(q);
  if (/^g/.test(String(q.id))) {
    staff = guestEditor_(q, allList);
    var gone = guests_().filter(function (g) { return g.id === q.id; })[0];
    if (gone && staff.access.scope === 'own' && String(gone.tag || '').toUpperCase() !== String(staff.m.roleTag || staff.m.tag || '').toUpperCase()) {
      throw problem_('denied', 'You can only remove players in your own alliance.');
    }
    var row = gone ? rowOf_(sheet_('_guests'), gone.id) : 0;
    if (row) { moveGuest_(gone.id, gone.id); log_(staff.m.name, 'removed the row added by hand of', gone); }
    return {};
  }
  staff = needPerm_(q, 'manageMembers', 'You do not have permission to remove members.', allList);
  var rec = target_(staff, q.id, allList);
  if (rec.m.id === staff.m.id) throw problem_('denied', 'You cannot remove yourself here.');
  var targetAcc = accessOf_(rec.m, allList);
  if (rec.m.role) {
    if (!staff.access.manageAdmins) throw problem_('denied', 'Only an admin with role management can remove a staff member.');
    if (staff.access.scope === 'own' && targetAcc && targetAcc.scope === 'all') throw problem_('denied', 'Only a Super Admin can remove a state-wide admin or planner.');
  }
  if (isSiteAdmin_(rec.m, allList)) {
    var otherSiteAdmins = allList.filter(function (r) { return r.m.id !== rec.m.id && isSiteAdmin_(r.m, allList); });
    if (!otherSiteAdmins.length) throw problem_('denied', 'At least one Super Admin must remain.');
  }
  erase_(rec);
  log_(staff.m.name, 'removed', rec.m);
  return {};
}
function setRole_(q) {
  var allList = all_();
  var staff = needPerm_(q, 'manageAdmins', 'Only a Super Admin or Alliance Admin can manage roles.', allList);
  var rec = target_(staff, q.id, allList);
  if (rec.m.id === staff.m.id) throw problem_('denied', 'You cannot change your own role.');
  var isAllianceOnly = staff.access.scope === 'own';
  var targetAcc = accessOf_(rec.m, allList);
  if (isAllianceOnly && targetAcc && targetAcc.scope === 'all') {
    throw problem_('denied', 'Only a Super Admin can change a state-wide admin or planner.');
  }
  var preset = q.preset && Object.prototype.hasOwnProperty.call(ROLE_PRESETS, q.preset) ? ROLE_PRESETS[q.preset] : null;
  var role = q.role !== undefined ? String(q.role) : (preset ? preset.role : '');
  if (['', 'rep', 'planner', 'admin'].indexOf(role) < 0) throw problem_('bad', 'Unknown role.');
  if (isAllianceOnly && role === 'planner') throw problem_('denied', 'Only a Super Admin can assign Rally Planner or state-wide roles.');
  var set = settings_();
  var rawAccess = q.access && typeof q.access === 'object' ? JSON.parse(JSON.stringify(q.access)) : (preset ? JSON.parse(JSON.stringify(preset)) : null);
  if (isAllianceOnly && role) {
    rawAccess = rawAccess || {};
    rawAccess.scope = 'own';
    rawAccess.manageSettings = false;
    rawAccess.editPlan = !!(targetAcc && targetAcc.editPlan); // the Rally Plan stays as a Super Admin set it
    rawAccess.pages = rawAccess.pages || {};
    rawAccess.pages.plan = !!(targetAcc && targetAcc.pages.plan);
    rawAccess.editCastle = !!(targetAcc && targetAcc.editCastle); // and so does the castle map
    rawAccess.pages.castle = !!(targetAcc && targetAcc.pages.castle);
    rawAccess.pages.logs = !!(targetAcc && targetAcc.pages.logs); // and the Logs
    if (!rawAccess.manageAdmins) rawAccess.pages.settings = false;
  }
  /* A page from before the castle map says nothing about it. Then nobody gets more there than they had. */
  if (targetAcc && rawAccess && rawAccess.editCastle === undefined && rawAccess.editPlan !== undefined) {
    rawAccess.pages = rawAccess.pages || {};
    rawAccess.editCastle = !!(rawAccess.editPlan && targetAcc.editCastle);
    rawAccess.pages.castle = !!((rawAccess.pages.plan || rawAccess.editPlan) && targetAcc.pages.castle);
  }
  /* A page from before the Logs says nothing about them either */
  if (targetAcc && rawAccess && rawAccess.pages && rawAccess.pages.logs === undefined) rawAccess.pages.logs = targetAcc.pages.logs && !isSiteAdmin_(rec.m, allList);
  var nextAccess = role ? sanitizeAccess_(role, rawAccess, set) : null;
  if (nextAccess && nextAccess.manageAdmins) role = 'admin';
  else if (isAllianceOnly && role === 'admin') role = 'rep';
  if (isSiteAdmin_(rec.m, allList) && (!nextAccess || !nextAccess.manageAdmins || nextAccess.scope !== 'all')) {
    var otherSiteAdmins = allList.filter(function (r) { return r.m.id !== rec.m.id && isSiteAdmin_(r.m, allList); });
    if (!otherSiteAdmins.length) throw problem_('denied', 'At least one Super Admin must remain.');
  }
  var oldLabel = roleLabel_(rec.m, allList);
  rec.m.role = role;
  rec.m.roleTag = role && nextAccess && nextAccess.scope === 'own' ? tag_(isAllianceOnly ? (staff.m.roleTag || staff.m.tag) : (q.roleTag || rec.m.tag)) : '';
  if (role && (rawAccess || isAllianceOnly)) rec.m.access = nextAccess;
  else delete rec.m.access;
  store_(rec);
  log_(staff.m.name, line_(accessDiff_(oldLabel, targetAcc, role ? roleLabel_(rec.m, allList) : '', role ? accessOf_(rec.m, allList) : null), 1000), rec.m);
  return { member: open_(rec, allList) };
}
/* What changed in somebody's access, for the log */
var ACCESS_WORDS = {
  roster: 'see Roster', insights: 'see Insights', history: 'see History', sheet: 'see State Sheet', plan: 'see Rally Plan', castle: 'see Castle Map', settings: 'see Settings', logs: 'see Logs',
  viewAll: 'see every alliance', verify: 'verify members', editProfile: 'update profiles', manageMembers: 'reset PINs and remove members', fixNames: 'correct names', editPlan: 'edit Rally Plan', editCastle: 'edit Castle Map',
  markAttendance: 'mark who came', manageSettings: 'change settings', manageAdmins: 'manage roles'
};
function accessDiff_(oldLabel, was, label, now) {
  if (!now) return 'took the role away, which was ' + (oldLabel || 'none');
  var has = function (a, k) { return !!(a && (ACCESS_PAGES.indexOf(k) >= 0 ? a.pages[k] : a[k])); };
  var out = ['set the access: ' + (was ? oldLabel === label ? label : oldLabel + ' → ' + label : label + ', new')];
  if (was) {
    var on = [];
    var off = [];
    Object.keys(ACCESS_WORDS).forEach(function (k) { if (has(now, k) !== has(was, k)) (has(now, k) ? on : off).push(ACCESS_WORDS[k]); });
    if (on.length) out.push('may now ' + on.join(', '));
    if (off.length) out.push('may no longer ' + off.join(', '));
  }
  return out.join('; ');
}
function roleLabel_(m, allList) {
  if (!m || !m.role) return '';
  var a = accessOf_(m, allList);
  if (a && a.manageAdmins && a.scope === 'all') return 'Super Admin';
  if (a && a.manageAdmins && a.scope === 'own') return 'Alliance Admin (' + (m.roleTag || m.tag) + ')';
  if (m.role === 'admin') return 'State Admin';
  if (m.role === 'planner') return 'Rally Planner';
  var scope = m.roleTag ? m.roleTag : 'own';
  return 'Alliance Rep (' + scope + (a && a.editProfile ? ' · R4 Editor' : a && !a.verify && !a.manageMembers ? ' · View only' : '') + (a && a.viewAll ? ' · View all' : '') + ')';
}
function setSettings_(q) {
  var staff = needPerm_(q, 'manageSettings', 'Only an admin with settings permission can do this.');
  var s = settings_();
  var was = settings_();
  var wasDate = battleDate_();
  if (q.closed !== undefined) s.closed = !!q.closed;
  if (q.seeAll !== undefined) s.seeAll = !!q.seeAll; // default for legacy representatives without individual visibility settings
  if (q.date !== undefined) {
    if (q.date && (!/^20\d\d-\d\d-\d\d$/.test(q.date) || isNaN(Date.parse(q.date + 'T00:00:00Z')))) throw problem_('bad', 'The date is not valid.');
    s.date = q.date || '';
  }
  PropertiesService.getScriptProperties().setProperty('settings', JSON.stringify(s));
  var did = [];
  if (!!s.closed !== !!was.closed) did.push(s.closed ? 'registration closed' : 'registration open');
  if (!!s.seeAll !== !!was.seeAll) did.push('older representatives see ' + (s.seeAll ? 'every alliance' : 'their own alliance only'));
  if ((s.date || '') !== (was.date || '')) did.push('next battle moved from ' + wasDate + ' to ' + battleDate_() + (s.date ? '' : ', back to every 28 days'));
  if (did.length) log_(staff.m.name, 'changed the settings: ' + did.join('; '), { id: '', tag: '', name: '' });
  return { battle: battleDate_(), settings: publicSettings_() };
}

/* ---------- Settings and dates ---------- */
function settings_() {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty('settings') || '{}');
}
function publicSettings_() {
  var s = settings_();
  return { closed: !!s.closed, seeAll: !!s.seeAll, date: s.date || '' };
}
function iso_(ms) { return new Date(ms).toISOString().slice(0, 10); }
/* The battle people register for: the admin's date until that battle is over, otherwise the next one in the 28-day rhythm */
function battleDate_() {
  var now = Date.now();
  var over = function (day) { return now >= day + BATTLE_END_HOUR * 3600000; };
  var own = settings_().date;
  if (own && !over(Date.parse(own + 'T00:00:00Z'))) return own;
  var d = BATTLE_DAY;
  while (over(d)) d += 28 * DAY;
  /* Right after a moved battle, the rhythm may still point at the same week */
  if (own && d - Date.parse(own + 'T00:00:00Z') < 14 * DAY) d += 28 * DAY;
  return iso_(d);
}

/* ---------- What people type ---------- */
function filled_(v) { return v !== null && v !== undefined && v !== ''; }
function whole_(v, min, max, what) {
  var n = Number(v);
  if (!filled_(v) || Math.floor(n) !== n || n < min || n > max) throw problem_('bad', what + ' has to be from ' + min + ' to ' + max + '.');
  return n;
}
function number_(v, min, max, what) {
  var n = Number(v);
  if (!(n >= min && n <= max)) throw problem_('bad', what + ' is not valid.');
  return Math.round(n * 10000) / 10000;
}
function source_(v) { return v === 'auto' || v === 'mixed' ? v : 'manual'; }
function tag_(v) {
  var t = String(v || '').trim();
  if (!/^[A-Za-z0-9]{3}$/.test(t)) throw problem_('bad', 'The alliance tag has 3 letters or numbers, such as ABC.');
  return t;
}
function account_(q) {
  var name = name_(q.name);
  if (!name || name.length > 60) throw problem_('bad', 'Please enter your in-game chief name.');
  if (!/^R[1-5]$/.test(q.rank)) throw problem_('bad', 'Please choose your alliance rank, R1 to R5.');
  return { tag: tag_(q.tag), rank: q.rank, name: name };
}
function accountId_(v) {
  var id = String(v || '').trim();
  if (!/^[1-9]\d{5,11}$/.test(id)) throw problem_('bad', 'The Account ID is the number after "ID:" on your Chief Profile.');
  return id;
}
function weak_(p) {
  return /^(\d)\1+$/.test(p) || '01234567890123456789'.indexOf(p) >= 0 || '98765432109876543210'.indexOf(p) >= 0;
}
function pin_(v) {
  var p = String(v || '');
  if (!/^\d{6}$/.test(p)) throw problem_('bad', 'The PIN has 6 digits.');
  if (weak_(p)) throw problem_('bad', 'This PIN is too easy to guess. Please choose another one.');
  return p;
}

/* ---------- Passwords, PINs and sign-in ---------- */
function randomText_() { return Utilities.getUuid().replace(/-/g, ''); }
function digits_(n) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, randomText_() + randomText_());
  var out = '';
  for (var i = 0; out.length < n && i < bytes.length; i += 1) { var b = bytes[i] & 255; if (b < 250) out += b % 10; }
  return out;
}
function secret_() {
  var s = PropertiesService.getScriptProperties().getProperty('secret');
  if (!s) throw problem_('setup', 'The tracker is not set up yet.');
  return s;
}
/* Slow on purpose, and useless without the script's secret, so a leaked Sheet doesn't give PINs away */
function hash_(pin, salt) {
  var h = Utilities.base64Encode(Utilities.computeHmacSha256Signature(pin + '|' + salt, secret_()));
  for (var i = 0; i < 100; i += 1) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt));
  return h;
}
/* ---------- Passwords ----------
   A password signs in with the Account ID, like a PIN, in the same box (q.pin). A new one comes as q.password.
   It is kept as "p1.<rounds>.<hash>", and a PIN's hash has no such start. So nothing that was saved before changes, and a script from before this one just finds
   it wrong. The password goes through the script's secret first, as a PIN does, and then through PBKDF2, because people use passwords in more than one place.
   Google's own functions are too slow for that many rounds, so the rounds are worked out here. Before a password becomes a hash, every sign outside
   plain English is written as %.., because those functions turn all such signs into question marks, and then two Korean passwords of one length would be the same. */
function passwordText_(v) { return (typeof v === 'string' ? v : '').slice(0, 400).normalize('NFKC').trim(); }
function password_(v, m) {
  var p = passwordText_(v);
  var signs = p.replace(/[\ud800-\udbff][\udc00-\udfff]/g, 'x').length; // an emoji counts once
  if (signs < PASSWORD_MIN) throw problem_('bad', 'The password needs at least ' + PASSWORD_MIN + ' characters.');
  if (signs > PASSWORD_MAX) throw problem_('bad', 'The password can have ' + PASSWORD_MAX + ' characters at most.');
  if (easy_(p, m)) throw problem_('bad', 'This password is too easy to guess. Don\'t use your Account ID, your chief name, or something like 12345678.');
  return p;
}
var COMMON = 'password passwort passwords passw0rd p@ssw0rd p@ssword contrasena senha parola admin administrator welcome letmein iloveyou princess sunshine football baseball basketball superman batman starwars pokemon naruto minecraft monkey dragon master shadow michael jennifer jessica michelle computer internet samsung android iphone google facebook whatever trustno liverpool chelsea barcelona qwerty qwertz azerty qwert qwer asdf asdfgh asdfghjkl zxcv zxcvbn zxcvbnm q1w2e3r4 1q2w3e4r 1q2w3e4r5t 1qaz2wsx qazwsx qazwsxedc abc abcd abcdef test tester testing changeme secret login signin whiteout survival whiteoutsurvival wos svs svsbattle battle castle state alliance avengers frost furnace'.split(' ');
var ROWS = ['01234567890123456789', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'qwertzuiop', 'azertyuiop', 'asdfghjkl'];
function easy_(p, m) {
  var low = p.toLowerCase();
  var bare = low.replace(/\s+/g, '');
  var word = bare.replace(/^[\d!-\/:-@[-`{-~]+|[\d!-\/:-@[-`{-~]+$/g, ''); // password2027! is the word password
  var own = [m.name, m.tag].map(function (v) { return bare_(passwordText_(v)).replace(/\s+/g, ''); }).filter(Boolean);
  var kinds = {};
  bare.split('').forEach(function (c) { kinds[c] = true; });
  return Object.keys(kinds).length < 4 || /^(.{1,5})\1+$/.test(bare) || bare.indexOf(m.id) >= 0
    || COMMON.concat(own).some(function (w) { return w === bare || w === word; })
    || ROWS.some(function (row) { return row.indexOf(bare) >= 0 || row.split('').reverse().join('').indexOf(bare) >= 0; });
}
/* How many rounds a stored password has. 0 for a PIN or a long code. */
function rounds_(rec) { var at = /^p1\.(\d+)\./.exec(rec.s.hash); return at && !rec.s.key ? Number(at[1]) : 0; }
/* One request needs the same hash twice, before the lock and under it (warm_), so it is kept until the request ends */
var worked = {};
function passwordHash_(v, salt, rounds) {
  var plain = passwordText_(v).replace(/[^\x21-\x24\x26-\x7e]/g, function (c) { return '%' + c.charCodeAt(0).toString(16) + ';'; });
  var start = Utilities.base64Encode(Utilities.computeHmacSha256Signature(plain + '|' + salt, secret_()));
  var key = [start, salt, rounds].join('|');
  if (!worked[key]) worked[key] = 'p1.' + rounds + '.' + Utilities.base64Encode(stretch_(start, salt, rounds));
  return worked[key];
}
function setPassword_(rec, password) {
  setPin_(rec, randomText_()); // no PIN or long code works any more
  rec.s.hash = passwordHash_(password, rec.s.salt, PASSWORD_ROUNDS);
}
/* Whatever somebody chose: a password, a PIN or a long code */
function choose_(rec, q) {
  if (q.key) setKey_(rec, q.key);
  else if (q.password !== undefined) setPassword_(rec, password_(q.password, rec.m));
  else setPin_(rec, pin_(q.pin));
}
/* Is this what they sign in with? */
function right_(rec, typed) {
  var v = String(typed || '');
  if (rec.s.key) return same_(keyHash_(v.replace(/\D/g, '')), rec.s.key);
  var rounds = rounds_(rec);
  return same_(rounds ? passwordHash_(v, rec.s.salt, rounds) : hash_(v.trim(), rec.s.salt), rec.s.hash);
}
/* Works a password out before the lock, so that nobody waits for it. login_ then does all the checking. */
function warm_(q) {
  var v = String(q.pin || '');
  if (v.length < PASSWORD_MIN) return;
  var rec = find_(accountId_(q.id));
  if (rec && rounds_(rec) && rec.s.until <= Date.now()) passwordHash_(v, rec.s.salt, rounds_(rec));
}
/* PBKDF2 with HMAC-SHA-256 (RFC 8018), the first 32 bytes. Text has to be plain English signs. tools/check_backend.js compares it with Node's own. */
var SHA_START = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
/* One step of SHA-256: 16 words into the 8 of h. Its tables stay inside, because that is ten times as fast. */
function shaSteps_() {
  var k = new Int32Array(64);
  var w = new Int32Array(64);
  for (var n = 2, count = 0; count < 64; n += 1) {
    var prime = true;
    for (var d = 2; d * d <= n; d += 1) if (n % d === 0) { prime = false; break; }
    if (prime) { k[count] = (Math.pow(n, 1 / 3) % 1) * 4294967296 | 0; count += 1; }
  }
  return function (h, words) {
    var a = h[0] | 0, b = h[1] | 0, c = h[2] | 0, d = h[3] | 0, e = h[4] | 0, f = h[5] | 0, g = h[6] | 0, z = h[7] | 0;
    for (var i = 0; i < 64; i += 1) {
      if (i < 16) w[i] = words[i];
      else {
        var x = w[i - 15];
        var y = w[i - 2];
        w[i] = w[i - 16] + w[i - 7] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10);
      }
      var t = z + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + k[i] + w[i] | 0;
      var u = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
      z = g; g = f; f = e; e = d + t | 0; d = c; c = b; b = a; a = t + u | 0;
    }
    return [h[0] + a | 0, h[1] + b | 0, h[2] + c | 0, h[3] + d | 0, h[4] + e | 0, h[5] + f | 0, h[6] + g | 0, h[7] + z | 0];
  };
}
function stretch_(text, salt, rounds) {
  var step = shaSteps_();
  /* The bytes of a text as words, closed as SHA-256 wants it. `before` is how many bytes went in already. */
  var words = function (bytes, before, close) {
    var out = [];
    var all = close ? bytes.concat([128]) : bytes;
    var size = Math.ceil((all.length + (close ? 8 : 0)) / 64) * 16;
    for (var i = 0; i < size; i += 1) out.push((all[i * 4] || 0) << 24 | (all[i * 4 + 1] || 0) << 16 | (all[i * 4 + 2] || 0) << 8 | (all[i * 4 + 3] || 0));
    if (close) out[size - 1] = (before + bytes.length) * 8;
    return out;
  };
  var bytesOf = function (t) { return t.split('').map(function (c) { return c.charCodeAt(0) & 255; }); };
  var key = bytesOf(text); // 44 signs, so always shorter than one step of 64 bytes
  var pad = function (x) { var k = []; for (var i = 0; i < 64; i += 1) k.push((key[i] || 0) ^ x); return step(SHA_START, words(k, 0, false)); };
  var inner = pad(0x36);
  var outer = pad(0x5c);
  var end = [0x80000000, 0, 0, 0, 0, 0, 0, 768]; // closes 64 + 32 bytes
  var mac = function (h) { return step(outer, h.concat(end)); };
  var first = words(bytesOf(salt).concat([0, 0, 0, 1]), 64, true);
  var h = inner;
  for (var at = 0; at < first.length; at += 16) h = step(h, first.slice(at, at + 16));
  var u = mac(h);
  var sum = u.slice();
  for (var n = 1; n < rounds; n += 1) {
    u = mac(step(inner, u.concat(end)));
    for (var j = 0; j < 8; j += 1) sum[j] ^= u[j];
  }
  var out = [];
  sum.forEach(function (x) { out.push(x >> 24, x << 8 >> 24, x << 16 >> 24, x << 24 >> 24); }); // signed, as Google's functions take bytes
  return out;
}
function same_(a, b) {
  a = String(a); b = String(b);
  var off = a.length ^ b.length;
  for (var i = 0; i < a.length; i += 1) off |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return off === 0;
}
function key_(v) {
  var k = String(v || '').replace(/[\s-]/g, '');
  if (!/^\d{16}$/.test(k)) throw problem_('bad', 'The long code has 16 digits.');
  return k;
}
/* The same for everyone, without a salt, because the member is found by it */
function keyHash_(key) { return hash_(key, 'long code'); }
function setKey_(rec, value) {
  var key = key_(value);
  var kinds = {};
  key.split('').forEach(function (d) { kinds[d] = true; });
  var hash = keyHash_(key);
  /* The page makes it at random, so these only stop someone who sends their own */
  if (Object.keys(kinds).length < 4 || all_().some(function (r) { return r.m.id !== rec.m.id && r.s.key === hash; })) throw problem_('bad', 'This long code can\'t be used. Please try again.');
  setPin_(rec, randomText_()); // no PIN works any more
  rec.s.key = hash;
}
function setPin_(rec, pin) {
  delete rec.s.key;
  rec.s.salt = randomText_();
  rec.s.hash = hash_(pin, rec.s.salt);
  rec.s.fails = 0;
  rec.s.until = 0;
  rec.s.temp = false;
}
function sign_(text) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, secret_())).replace(/=+$/, ''); }
function token_(rec) {
  var body = [rec.m.id, rec.s.v, rec.s.salt.slice(0, 8), Date.now() + SESSION_DAYS * DAY].join('.');
  return body + '.' + sign_(body);
}
function session_(q) {
  var out = problem_('signin', 'Please sign in again.');
  var parts = String(q.token || '').split('.');
  if (parts.length !== 5 || !same_(sign_(parts.slice(0, 4).join('.')), parts[4]) || Number(parts[3]) < Date.now()) throw out;
  var rec = find_(parts[0]);
  if (!rec || String(rec.s.v) !== parts[1] || rec.s.salt.slice(0, 8) !== parts[2]) throw out;
  if (rec.s.temp && ['me', 'changePin'].indexOf(q.action) < 0) throw problem_('newpin', 'Please choose how you want to sign in first.');
  return rec;
}

/* ---------- The pass for the live Rally Plan ----------
   The page keeps the Rally Plan in Firebase, where every open page sees a change at once. Firebase doesn't know our members, so this script, which does, gives
   staff a pass: who they are, and whether they may see or edit the plan. Firebase takes the pass as their sign-in, and firestore.rules go by it alone.
   A pass is signed with a key that only this script has (menu: 5. Connect the live Rally Plan). It can't be made or changed by anyone else. Members get none,
   because nothing of theirs is in Firebase. Without a key everything else works as before. */
function firebaseKey_() {
  var kept = PropertiesService.getScriptProperties().getProperty('firebase');
  return kept ? JSON.parse(kept) : null;
}
function firebasePass_(q) {
  var rec = staff_(q);
  var key = firebaseKey_();
  if (!key) return { pass: '' };
  var a = accessOf_(rec.m);
  return {
    hours: PASS_HOURS,
    pass: passText_(key, rec.m.id, {
      until: Date.now() + PASS_HOURS * 3600000,
      plan: a.editPlan ? 'edit' : a.pages.plan ? 'view' : '',
      logs: !!a.pages.logs,
      name: line_(name_(rec.m.name), 60) || 'Admin', tag: line_(rec.m.tag, 10)
    })
  };
}
/* What Firebase calls a custom token: firebase.google.com/docs/auth/admin/create-custom-tokens. It has to be used within the hour. */
function passText_(key, id, says) {
  var part = function (o) { return Utilities.base64EncodeWebSafe(JSON.stringify(o), Utilities.Charset.UTF_8).replace(/=+$/, ''); };
  var at = Math.floor(Date.now() / 1000);
  var text = part({ alg: 'RS256', typ: 'JWT' }) + '.' + part({
    iss: key.email, sub: key.email, aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: at, exp: at + 3600, uid: id, claims: { svs: says }
  });
  return text + '.' + Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(text, key.key)).replace(/=+$/, '');
}

/* ---------- The Sheet ---------- */
var HEADS = {
  _data: ['Account ID', 'Member', 'Sign-in'],
  Members: ['Account ID', 'Alliance', 'Rank', 'Chief name', 'City power (M)', 'Furnace', 'Infantry', 'Lancer', 'Marksman', 'Coat', 'Pants', 'Helm', 'Watch', 'Ring', 'Cane', 'Coat charms', 'Pants charms', 'Helm charms', 'Watch charms', 'Ring charms', 'Cane charms', 'Check', 'Checked by', 'Role', 'Registered'],
  Attendance: ['Key', 'Battle', 'Account ID', 'Alliance', 'Chief name', 'Answer', '12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', 'Saved', 'Auto-Help'],
  'Who came': ['Key', 'Battle', 'Account ID', 'Alliance', 'Chief name', 'Seen in the game', 'Marked by', 'Marked'],
  'Rally Plan': ['Battle', 'Group', 'Role', 'Account ID', 'Alliance', 'Chief name', 'From (UTC)', 'To (UTC)', 'First hero', 'Troop ratio'],
  'Name corrections': ['When', 'What', 'Account ID', 'Alliance', 'Registered name', 'Roster before', 'Roster after', 'Who'],
  _guests: ['Row', 'Player'],
  _versions: ['Account ID', 'Chief Profile', 'Troops'],
  _plan: ['Battle', 'Version', 'Plan', 'Saved by', 'Saved'],
  _castle: ['Battle', 'Version', 'Map', 'Saved by', 'Saved'],
  Log: ['When', 'Who', 'Did', 'Account ID', 'Alliance', 'Chief name']
};
var book = null;
function book_() {
  if (!book) {
    var id = PropertiesService.getScriptProperties().getProperty('sheet');
    if (!id) throw problem_('setup', 'The tracker is not set up yet.');
    book = SpreadsheetApp.openById(id);
    Object.keys(HEADS).forEach(function (name) {
      var existingSheet = book.getSheetByName(name);
      if (existingSheet) {
        if (name === 'Attendance' && existingSheet.getLastColumn() < HEADS[name].length) {
          existingSheet.getRange(1, HEADS[name].length, 1, 1).setValues([[HEADS[name][HEADS[name].length - 1]]]).setFontWeight('bold');
        }
        return;
      }
      var s = book.insertSheet(name);
      /* Plain text keeps IDs, dates and names such as 1-2 the way they were typed */
      s.getRange(1, 1, s.getMaxRows(), HEADS[name].length).setNumberFormat('@');
      s.getRange(1, 1, 1, HEADS[name].length).setValues([HEADS[name]]).setFontWeight('bold');
      s.setFrozenRows(1);
      if (name.charAt(0) === '_') s.hideSheet();
    });
  }
  return book;
}
function sheet_(name) { return book_().getSheetByName(name); }
/* A name that starts like a formula stays text */
function cell_(v) { return typeof v === 'string' && /^[=+\-@']/.test(v) ? "'" + v : v; }
function rows_(sheet) {
  var n = sheet.getLastRow() - 1;
  return n > 0 ? sheet.getRange(2, 1, n, sheet.getLastColumn()).getValues() : [];
}
/* Row number of a key in column A, 0 when it isn't there */
function rowOf_(sheet, key) {
  var n = sheet.getLastRow() - 1;
  if (n < 1) return 0;
  var list = sheet.getRange(2, 1, n, 1).getValues();
  for (var i = 0; i < n; i += 1) if (String(list[i][0]) === key) return i + 2;
  return 0;
}
/* Writes a row over the one with the same key, or adds it */
function put_(sheet, row) {
  var at = rowOf_(sheet, String(row[0])) || sheet.getLastRow() + 1;
  if (at > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 200);
  var range = sheet.getRange(at, 1, 1, row.length);
  range.setNumberFormat('@');
  range.setValues([row]);
}
function record_(r) { return { m: JSON.parse(r[1]), s: JSON.parse(r[2]) }; }
function find_(id) {
  if (!/^\d+$/.test(String(id))) return null;
  var sheet = sheet_('_data');
  var at = rowOf_(sheet, String(id));
  return at ? record_(sheet.getRange(at, 1, 1, 3).getValues()[0]) : null;
}
function all_() { return rows_(sheet_('_data')).filter(function (r) { return r[1]; }).map(record_); }
function storeData_(rec) { put_(sheet_('_data'), [rec.m.id, JSON.stringify(rec.m), JSON.stringify(rec.s)]); }
function store_(rec) {
  storeData_(rec);
  var m = rec.m;
  var c = m.chief || { gear: {}, charms: {} };
  var t = m.troops || {};
  var row = [m.id, m.tag, m.rank, cell_(m.name), c.power || '', c.fc ? 'FC' + c.fc : c.level ? 'Lv. ' + c.level : ''];
  TROOPS.forEach(function (k) { row.push(t[k] ? (t[k].fc ? 'FC' + t[k].fc + ' ' : '') + 'T' + t[k].t : ''); });
  PIECES.forEach(function (p) { row.push(gearText_(c.gear[p])); });
  PIECES.forEach(function (p) { row.push((c.charms[p] || []).map(function (n) { return n === null ? '?' : n; }).join(' / ')); });
  row.push(m.check ? (m.check.result === 'ok' ? 'Verified' : cell_('To fix: ' + m.check.note)) : m.verified ? 'Changed, check again' : 'Waiting', m.check ? cell_(m.check.by) : '', roleLabel_(m), m.at);
  put_(sheet_('Members'), row);
}
function gearText_(g) {
  if (!g) return '';
  var p = g.split('-');
  return p[0].charAt(0).toUpperCase() + p[0].slice(1) + (p[1] !== '0' ? ' T' + p[1] : '') + (p[2] === '0' ? '' : ', ' + '★★★'.slice(0, Number(p[2])));
}
function erase_(rec) {
  moveCastle_(rec.m.id, rec.m.id);
  var plan = plan_(battleDate_());
  if (plan.words[rec.m.id]) { delete plan.words[rec.m.id]; storePlan_(plan.by, plan, true); }
  if (plan.groups && cellKey_(cellOf_(plan, rec.m.id)) !== cellKey_({ leads: [], joins: [], text: '' })) {
    setCell_(plan, rec.m.id, { leads: [], joins: [], text: '' });
    storePlan_(plan.by, plan);
  }
  ['_data', 'Members', '_versions'].forEach(function (name) {
    var at = rowOf_(sheet_(name), rec.m.id);
    if (at) sheet_(name).deleteRow(at);
  });
  ['Attendance', 'Who came', 'Name corrections'].forEach(function (name) {
    var sheet = sheet_(name);
    var rows = rows_(sheet);
    for (var i = rows.length - 1; i >= 0; i -= 1) if (String(rows[i][2]) === rec.m.id) sheet.deleteRow(i + 2);
  });
}
function attendance_() {
  return rows_(sheet_('Attendance')).filter(function (r) { return r[0]; }).map(function (r) {
    var slots = '';
    /* A text cell gives TRUE back as text */
    for (var i = 0; i < SLOTS; i += 1) slots += String(r[6 + i]).toUpperCase() === 'TRUE' ? '1' : '0';
    var key = String(r[0]).split('|');
    var ah = r.length > 17 && (String(r[17]) === 'yes' || String(r[17]) === 'no') ? String(r[17]) : '';
    return { date: key[0], id: key[1], answer: String(r[5]), slots: slots, at: String(r[16]), autoHelp: ah };
  });
}
/* The log for the page Logs, newest first, 1,000 rows at a time. `before` is the row where the last answer stopped. Rows are only ever added, so it stays right. */
var LOG_ROWS = 1000;
function logs_(q) {
  if (!accessOf_(staff_(q).m).pages.logs) throw problem_('denied', 'Your role does not allow seeing the Logs.');
  var sheet = sheet_('Log');
  var to = sheet.getLastRow();
  if (filled_(q.before)) to = Math.min(to, whole_(q.before, 2, 10000000, 'A row') - 1);
  var from = Math.max(2, to - LOG_ROWS + 1);
  var rows = to < from ? [] : sheet.getRange(from, 1, to - from + 1, 6).getValues();
  return {
    before: from > 2 ? from : 0,
    log: rows.reverse().filter(function (r) { return r[0]; }).map(function (r) {
      return { at: r[0].toISOString ? r[0].toISOString() : String(r[0]), by: String(r[1]), did: String(r[2]), id: String(r[3]), tag: String(r[4]), name: String(r[5]) };
    })
  };
}
function log_(who, did, m) {
  sheet_('Log').appendRow([new Date().toISOString(), cell_(String(who)), cell_(String(did)), m.id, cell_(m.tag), cell_(m.name)]);
}
