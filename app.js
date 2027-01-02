/* The page. Rules live in core.js, screenshots are read by screens.js, and records are kept by backend/Code.gs. */
(function () {
  'use strict';
  const C = window.Core;
  const { T, K, P, say: serverSays, english, locale } = window.I18N;
  const LIVE = !!window.SVS_BACKEND;
  const KEY = 'svs-tracker-session';
  const SEEN = 'svs-tracker-seen';
  const $ = id => document.getElementById(id);
  const esc = v => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TROOPS = [['inf', K`Infantry`], ['lan', K`Lancer`], ['mrk', K`Marksman`]];
  const RANKS = ['R5', 'R4', 'R3', 'R2', 'R1'];

  /* Members give nothing for rallies: the State Admins choose leads and joiners (27 December 2026). The old Rally page, its form and what was
     saved with it stay, out of sight, for a possible form for lead candidates. */
  const RALLY_PAGE = false;
  const S = { token: '', data: null, view: 'time', door: 'in', busy: false, msg: null, staff: null, open: '', find: '', tag: '', show: 'all', date: '', okOnly: false, shots: [], mode: { chief: 'auto', troops: 'auto', rally: 'auto' }, plan: null, planDemo: null, heroPick: null, playerPick: null, chatExport: null, editors: [], planConflict: null, planLogOpen: false, briefOpen: false, fb: { ready: false, available: false, connected: false, needsAnon: false, failed: false, uid: '', pass: '' }, lock: '', fbRemote: null, fbKnown: '', fbBaseGroups: null, fbBaseBrief: null, fbLogs: [], fbOlder: [], fbOldest: false, planCopy: null, lossShown: '', form: {}, read: new Map(), setup: '', wake: null, notes: {}, edit: null, accessEdit: null, assume: null, assumePick: { preset: 'rep_editor', tag: '', viewAll: false } };
  /* The groups as they were last loaded or saved, for everyone's S.plan: what is missing later was taken out here, on this page */
  let savedGroups = [];
  let planNow = null;
  Object.defineProperty(S, 'plan', { enumerable: true, get: () => planNow, set: p => { planNow = p; if (!p || !p.dirty) savedGroups = JSON.parse(JSON.stringify((p && p.groups) || [])); } });

  /* ---------- Lazy-loaded scripts (admin Rally Plan, Firebase sync, local Demo) ---------- */
  const LAZY_VER = Object.fromEntries(
    String(document.documentElement.dataset.lazy || '')
      .split(',')
      .map(s => s.split(':'))
      .filter(p => p.length === 2 && p[0] && p[1])
  );
  const lazyUrl = name => (LAZY_VER[name] ? `${name}?v=${LAZY_VER[name]}` : name);
  const lazyLoaded = new Map();
  function loadLazyScript(name, isModule) {
    if (!lazyLoaded.has(name)) {
      lazyLoaded.set(name, new Promise((done, bad) => {
        const s = document.createElement('script');
        if (isModule) s.type = 'module';
        s.src = lazyUrl(name);
        s.onload = done;
        s.onerror = () => { lazyLoaded.delete(name); bad(new Error('load')); };
        document.head.appendChild(s);
      }));
    }
    return lazyLoaded.get(name);
  }
  /* On the beta page (config.js) and wherever else there is no backend */
  const BETA_VIEWS = { member: ['900000004', 'Member'], rep: ['900000002', 'Alliance representative'], admin: ['900000001', 'Admin'] };
  const betaView = window.SVS_BETA && BETA_VIEWS[window.SVS_BETA_ROLE]; // set by functions/_middleware.js after the login
  const testNote = betaView ? `<div class="note"><b>BETA.</b> This page is for testing. You are in the ${betaView[1]} view. All players here are made up and nothing is saved. <a href="/beta-logout">Log out of the beta</a> · <a href="https://wos-svs-2931.pages.dev/">The real tracker</a></div>`
    : window.SVS_BETA ? '<div class="note"><b>BETA.</b> This page is for testing. All players here are made up and nothing is saved. The real tracker is at <a href="https://wos-svs-2931.pages.dev/">wos-svs-2931.pages.dev</a>.</div>'
    : LIVE ? '' : '<div class="note"><b>Demo.</b> All players here are made up and nothing is saved.</div>';
  let demoClient = null;
  async function getDemo() {
    if (LIVE) return null;
    if (!demoClient) {
      if (!window.Demo) await loadLazyScript('demo.js');
      demoClient = window.Demo.create();
    }
    return demoClient;
  }
  let planAssetsJob = null;
  function ensurePlanAssets() {
    if (window.Heroes && window.ChatFormat) return Promise.resolve();
    if (!planAssetsJob) {
      planAssetsJob = Promise.all([
        window.Heroes ? Promise.resolve() : loadLazyScript('heroes.js'),
        window.ChatFormat ? Promise.resolve() : loadLazyScript('chat-format.js')
      ]).then(() => {
        if (S.view === 'plan') {
          draw();
          if (S.heroPick) drawHeroPopup();
          if (S.chatExport) drawChatPopup();
        }
      }).catch(() => {
        planAssetsJob = null;
      });
    }
    return planAssetsJob;
  }
  /* The castle map, when somebody opens it: castle.js draws it, castle-page.js loads and saves it */
  let castle = null;
  let castleJob = null;
  let castleFail = false;
  function ensureCastle() {
    if (castle || castleJob) return;
    castleFail = false;
    castleJob = Promise.all([window.Castle ? null : loadLazyScript('castle.js'), window.ChatFormat ? null : loadLazyScript('chat-format.js')])
      .then(() => window.CastlePage || loadLazyScript('castle-page.js'))
      .then(() => {
        castle = window.CastlePage.create({
          S, C, ask, esc, serverSays, shortDate, members: visibleMembers, sees: canPage, edits: () => can('editCastle'), master: isMasterAdmin, live: () => (canPage('plan') ? boardStore() : null),
          /* Who leads and joins may be told to players only from the plan that counts: Firebase's, or the Sheet's when Firebase is not to be had */
          planKnown: () => !LIVE || (fbLive() ? S.fbKnown === S.data.battle : !!S.fb.failed)
        });
      })
      .catch(e => { console.error(e); castleFail = true; })
      .then(() => { castleJob = null; if (S.view === 'castle') draw(); });
  }
  /* Live Battle: battle.js has the rules, battle-page.js the page. Its map is the Castle Map's, so castle.js comes along. */
  let battle = null;
  let battleJob = null;
  let battleFail = false;
  let boardDemo = null;
  let board = null;
  /* Where the board is saved: Firebase, or the made-up one of the demo. Null while there is no live connection. */
  function boardStore() {
    if (!LIVE) {
      if (!boardDemo && window.Demo && window.Demo.board && (S.staff || !canPage('plan'))) boardDemo = window.Demo.board({ battle: S.data.battle, me: S.data.me, members: S.staff ? S.staff.members : [], client: async q => (await getDemo())({ ...q, token: S.token, date: S.data.battle }) });
      return boardDemo;
    }
    const F = window.FirebasePlan;
    if (!fbLive() || !F || !F.followBoard) return null;
    if (!board) board = { follow: (b, on) => F.followBoard(b, on), save: (b, list) => F.saveBoard(b, list), desks: (b, fn) => F.followDesks(b, fn), desk: (b, d) => F.saveDesk(b, d), leave: b => F.clearDesk(b) };
    return board;
  }
  function ensureBattle() {
    if (battle || battleJob) return;
    battleFail = false;
    battleJob = Promise.all([window.Castle ? null : loadLazyScript('castle.js'), window.ChatFormat ? null : loadLazyScript('chat-format.js'), window.Battle ? null : loadLazyScript('battle.js')])
      .then(() => window.BattlePage || loadLazyScript('battle-page.js'))
      .then(() => {
        battle = window.BattlePage.create({
          S, C, esc, ask, copy, shortDate, pixels, members: visibleMembers, sees: canPage, edits: () => can('editPlan'), trial: () => !LIVE, art: n => `images/${n}.webp`, store: boardStore,
          why: () => (LIVE && (S.fb.failed || (S.fb.ready && !S.fb.available)) ? T`The live board can't be reached. Check your connection.` : T`Connecting…`),
          reader: async () => { await loadReader(); return plainReader; }
        });
      })
      .catch(e => { console.error(e); battleFail = true; })
      .then(() => { battleJob = null; if (S.view === 'battle') draw(); });
  }
  let fbModuleJob = null;
  function ensureFirebasePlan() {
    if (!LIVE) return Promise.resolve(null);
    if (window.FirebasePlan) { bootFirebase(); return Promise.resolve(window.FirebasePlan); }
    if (!fbModuleJob) {
      fbModuleJob = loadLazyScript('firebase-plan.js', true).then(() => {
        if (window.FirebasePlan) { bootFirebase(); return window.FirebasePlan; }
        lazyLoaded.delete('firebase-plan.js');
        fbModuleJob = null;
        return null;
      }).catch(() => {
        fbModuleJob = null;
        return null;
      });
    }
    return fbModuleJob;
  }

  /* ---------- Talking to the Sheet ---------- */
  const wait = ms => new Promise(done => setTimeout(done, ms));
  async function ask(action, body) {
    if (S.assume && !['list', 'me', 'castle', 'logs', 'firebasePass'].includes(action)) {
      throw Object.assign(new Error(T`Preview mode is active. Exit preview to save real changes.`), { code: 'preview' });
    }
    const q = { ...body, action, token: S.token };
    if (!LIVE) {
      const demo = await getDemo();
      return check(await demo(q));
    }
    let last = null;
    for (let n = 0; n < 4; n += 1) {
      /* When many save at once, everyone waits a different time before trying again */
      if (n) await wait(1000 * 2 ** (n - 1) + Math.random() * 1500);
      try {
        /* Sent as plain text, because Google's web apps don't answer the browser's extra question for JSON */
        const res = await fetch(window.SVS_BACKEND, { method: 'POST', body: JSON.stringify(q), redirect: 'follow' });
        const out = JSON.parse(await res.text());
        if (out.code !== 'busy') {
          /* A first try may have been saved although its answer got lost */
          if ((n || body.again) && ((action === 'register' && out.code === 'taken') || (action === 'changePin' && out.code === 'signin'))) return await (body.key ? ask('loginKey', { key: body.key }) : ask('login', { id: body.id, pin: body.password || body.pin }));
          return check(out, q.token, action);
        }
        last = out;
      } catch (e) {
        if (e.code) throw e;
        last = { code: 'offline', error: K`The tracker could not be reached. Check your connection and try again. Nothing on this page is lost.` };
      }
    }
    return check(last, q.token, action);
  }
  function check(out, token, action) {
    if (out.ok) return out;
    /* A late answer about an older sign-in must not end this one. Nor does a pass, which the page asks for by itself: somebody may be writing. */
    if (out.code === 'signin' && S.token && (!LIVE || token === S.token) && action !== 'firebasePass') leave();
    throw Object.assign(new Error((out.error || K`Something went wrong.`).replace('such as AVG', 'such as ABC')), { code: out.code });
  }
  function keep(token) {
    S.token = token || '';
    try { if (LIVE && token) localStorage.setItem(KEY, token); else localStorage.removeItem(KEY); } catch (e) { /* private browsing */ }
  }
  /* For the moment after a reload, before the Sheet has answered: whose tabs to show, and the page this browser tab was on. Signs nobody in. */
  function remember() {
    if (!LIVE || !S.token) return;
    const { tag, name, role, roleTag, access, mustChange, chief } = S.data.me;
    const { versions, castle: map } = S.data;
    try { localStorage.setItem(SEEN, JSON.stringify({ tag, name, role, roleTag, access, mustChange, versions, castle: map, fc: chief ? chief.fc : null })); sessionStorage.setItem(SEEN, S.view); } catch (e) { /* private browsing */ }
  }
  /* An older Code.gs keeps a person's role alone, and their switches are in Firebase */
  let fbMySyncKey = '';
  async function syncMyFirebaseAccess() {
    if (!LIVE || !S.data || !S.data.me || !S.data.me.role || S.data.me.access) return;
    const { me } = S.data;
    if (fbMySyncKey === me.id) return;
    fbMySyncKey = me.id;
    const fp = await ensureFirebasePlan();
    const kept = fp && await fp.getStaffAccess(me.id);
    if (!kept || !kept.access || !S.data || !S.data.me || S.data.me.id !== me.id || S.data.me.access) return;
    S.data.me.access = kept.access;
    if (kept.roleTag) S.data.me.roleTag = kept.roleTag;
    remember();
    if (S.staff && canPage('plan')) { ensurePlanAssets(); syncFirebasePlan(); }
    draw();
  }
  /* The Sheet keeps the Auto-Help answers. Those from the days before it did are in Firebase, for battles until this one. */
  const LAST_EXTRAS = '2027-01-02';
  async function syncStaffFirebaseExtras(date) {
    if (!LIVE || !S.staff || !S.data) return;
    const targetDate = date || S.date || S.data.battle;
    const open = targetDate <= LAST_EXTRAS && S.staff.attendance.some(a => a.date === targetDate && a.answer !== 'no' && !a.autoHelp);
    if (!open && S.staff.rbac) return;
    const fp = await ensureFirebasePlan();
    if (!fp || !S.staff || !S.data) return;
    const [extras, staffMap] = await Promise.all([
      open ? fp.loadBattleExtras(targetDate) : Promise.resolve(null),
      !S.staff.rbac ? fp.loadAllStaffAccess() : Promise.resolve(null)
    ]);
    if (!S.staff || !S.data) return;
    let dirty = false;
    if (extras && Object.keys(extras).length) {
      S.staff.attendance.forEach(a => {
        if (a.date === targetDate && !a.autoHelp && extras[a.id] && extras[a.id].autoHelp) {
          a.autoHelp = extras[a.id].autoHelp;
          dirty = true;
        }
      });
    }
    if (staffMap && Object.keys(staffMap).length) {
      S.staff.members.forEach(m => {
        const ov = staffMap[m.id];
        if (!ov || !ov.access) return;
        if (!m.access) {
          m.access = ov.access;
          if (ov.roleTag) m.roleTag = ov.roleTag;
          if (ov.role && !m.role) m.role = ov.role;
          dirty = true;
        }
      });
      const mine = staffMap[S.data.me.id];
      if (mine && mine.access && !S.data.me.access) {
        S.data.me.access = mine.access;
        if (mine.roleTag) S.data.me.roleTag = mine.roleTag;
        remember();
        dirty = true;
        if (canPage('plan')) { ensurePlanAssets(); syncFirebasePlan(); }
      }
      S.staff.fbRbac = true;
      dirty = true;
    }
    if (dirty) draw();
  }
  function leave() {
    if (S.view === 'plan' || S.view === 'roster') pingPlan({ leave: true });
    clearPlanTimer();
    stopFirebasePlan();
    fbMySyncKey = '';
    keep('');
    table.forget();
    came.forget();
    logs.forget();
    if (castle) castle.forget();
    try { localStorage.removeItem(SEEN); sessionStorage.removeItem(SEEN); } catch (e) { /* private browsing */ }
    Object.assign(S, { vers: null, versFail: '', versOpen: '', wiped: null, wake: null, data: null, staff: null, plan: null, planDemo: null, heroPick: null, playerPick: null, chatExport: null, customRatio: null, editors: [], planConflict: null, planLogOpen: false, briefOpen: false, lock: '', fbRemote: null, fbKnown: '', fbBaseGroups: null, fbBaseBrief: null, fbLogs: [], fbOlder: [], fbOldest: false, planCopy: null, view: 'time', door: 'in', form: {}, shots: [], open: '', act: null, fix: null, edit: null, accessEdit: null, assume: null, notes: {}, read: new Map() });
    if (LIVE && window.FirebasePlan && window.FirebasePlan.forget) window.FirebasePlan.forget();
  }
  function enter(out) {
    if (out.token) keep(out.token);
    S.passwords = !!out.passwords;
    S.data = { me: out.me, battle: out.battle, battles: out.battles, settings: out.settings, versions: !!out.versions, castle: out.castle || null, firebase: !!out.firebase };
    S.vers = null; // what was just saved is a new version
    S.date = S.date || out.battle;
    syncMyFirebaseAccess();
  }
  /* Runs something that talks to the Sheet, with the buttons off meanwhile and the outcome as a message */
  async function work(job, good, about = '') {
    if (S.busy) return false;
    S.busy = true;
    S.about = about; // the part of the page that the message belongs to
    S.msg = null;
    draw();
    let ok = true;
    try { const text = await job(); S.msg = good || text ? { good: true, text: good || text } : null; } catch (e) {
      if (!e.code) console.error(e);
      S.msg = { text: serverSays(e.message) };
      ok = false;
    }
    S.busy = false;
    draw();
    const m = $('msg');
    if (m) show(m);
    return ok;
  }

  /* Scrolls our own window only. scrollIntoView would also move the Google Site around us. */
  function show(el) {
    if (window.Popup.holds(el)) { window.Popup.reveal(el); return; }
    const box = el.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight) window.scrollTo({ top: window.scrollY + box.top - window.innerHeight / 3 });
  }

  /* ---------- Dates ---------- */
  const longDate = d => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const shortDate = d => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const capsDate = d => shortDate(d).toLocaleUpperCase(locale()); // JAN 2, 2027, for a data field
  /* A moment in the past, such as when somebody saved something, by both clocks: Game Time: UTC 13:05, Dec 27, 2026 */
  const past = iso => {
    const at = new Date(iso);
    const opt = { year: 'numeric', month: 'short', day: 'numeric' };
    const one = (clock, day) => `<bdi>${esc(clock)}</bdi>, <bdi>${esc(day)}</bdi>`;
    return listed(lines(one(`UTC ${iso.slice(11, 16)}`, shortDate(iso.slice(0, 10))), one(at.toLocaleString(locale(), { hour: 'numeric', minute: '2-digit' }), at.toLocaleDateString(locale(), opt))));
  };
  const moment = (d, i) => new Date(Date.parse(`${d}T12:00:00Z`) + i * 18e5);
  /* The header's switch: UTC, the game's time, or the visitor's own. What is saved, exported or copied stays in UTC. */
  const ZONE_KEY = 'svs_tracker_time';
  try { S.local = localStorage.getItem(ZONE_KEY) === 'local'; } catch (e) { /* the browser blocks it */ }
  function offset() {
    try { return new Intl.DateTimeFormat('en-US', { timeZoneName: 'shortOffset' }).formatToParts(Date.now()).find(p => p.type === 'timeZoneName').value; } catch (e) { return new Intl.DateTimeFormat().resolvedOptions().timeZone || ''; }
  }
  const localeHere = () => (document.documentElement.lang === 'en' ? [] : locale());
  const dayHere = (i, d = S.data.battle) => moment(d, i).toDateString();
  const twoDays = d => dayHere(0, d) !== dayHere(10, d);
  /* Every time says which clock it uses. Where the game's time and the visitor's own stand together, each has its own line:
     • Game Time: UTC 12:00 - 17:00
     • Your Time: Sat 8:00 PM - Sun 1:00 AM
     Both always show. The header's switch only decides which one comes first. */
  const stretches = slots => { const out = []; C.spans(typeof slots === 'number' ? C.SLOTS.map(i => (i === slots ? '1' : '0')).join('') : slots, (a, b) => out.push([a, b])); return out; };
  const utcSpan = (a, b) => `${C.clock(a)} - ${C.clock(b)}`;
  const ownSpan = (a, b, d = S.data.battle) => `${local(d, a, true)} - ${local(d, b, dayHere(a, d) !== dayHere(b, d))}`;
  const lines = (utc, own) => { const two = [T`Game Time: ${utc}`, T`Your Time: ${own}`]; return S.local ? two.reverse() : two; };
  const spell = (slots, say) => stretches(slots).map(([a, b]) => say(a, b)).join(', ');
  /* As plain text, for what is read aloud */
  const times = slots => lines(`UTC ${spell(slots, utcSpan)}`, spell(slots, ownSpan)).join('; ');
  /* For the page. A line breaks between two stretches of time, or at a hyphen where there is no room, and never inside a time.
     <bdi> keeps each value in one piece in languages from right to left. */
  const runs = (slots, say, first = '') => stretches(slots).map(([a, b], i, all) => `<span class="stretch">${i ? '' : first}${esc(say(a, b).split(' - ').map(t => t.replace(/\s/g, '\u00a0')).join(' - '))}${i < all.length - 1 ? ',' : ''}</span>`).join(' ');
  const both = slots => lines(`<bdi>${runs(slots, utcSpan, 'UTC\u00a0')}</bdi>`, `<bdi>${runs(slots, ownSpan)}</bdi>`);
  const listed = two => `<ul class="when">${two.map(t => `<li><bdi>${t}</bdi></li>`).join('')}</ul>`;
  const when = slots => listed(both(slots));
  const whenAt = (i, d = S.data.battle) => listed(lines(`<bdi>UTC ${C.clock(i)}</bdi>`, `<bdi>${esc(local(d, i, true))}</bdi>`));
  /* Only the clock of the switch, where there is room for one: choices, tables */
  const inOne = slots => (S.local ? T`Your Time: ${spell(slots, ownSpan)}` : T`UTC ${spell(slots, utcSpan)}`);
  const ALL = '1111111111';
  const at = i => (S.local ? local(S.data.battle, i, true) : `UTC ${C.clock(i)}`);
  /* Short, for charts and the tops of tables: 24 hours */
  const hourHere = i => (S.local ? moment(S.data.battle, i).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : C.clock(i));
  const dayMark = i => (!i || dayHere(i) !== dayHere(i - 1) ? moment(S.data.battle, i).toLocaleDateString(localeHere(), { weekday: 'short' }) : '');
  const hourHead = i => `<th class="n"><small>${S.local ? esc(offset()) : 'UTC'}</small><br>${S.local && twoDays(S.data.battle) ? `<small>${dayMark(i) || '&nbsp;'}</small><br>` : ''}${hourHere(i)}</th>`;
  const clockNote = () => `<div class="muted">${S.local ? T`These hours are <b>your time</b> (${esc(offset())}).` : T`These hours are <b>UTC</b>, the game's time.`} ${T`The battle:`}${when(ALL)}</div>`;
  const dateHere = i => moment(S.data.battle, i).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  function local(d, i, day) {
    const opt = { hour: 'numeric', minute: '2-digit' };
    if (day) opt.weekday = 'short';
    return moment(d, i).toLocaleString(localeHere(), opt);
  }
  function countdown(d) {
    const left = moment(d, 0) - Date.now();
    if (left <= 0) return T`The battle has started.`;
    const h = Math.floor(left / 36e5);
    return h >= 48 ? T`Days to go: ${Math.floor(h / 24)}.` : T`Starts in ${h} h ${Math.floor(left / 6e4) % 60} min.`;
  }

  /* ---------- Small pieces ---------- */
  /* Words that come from core.js or the header, listed here so that the language files hold them. What the Sheet answers, tools/check_languages.js reads from backend/Code.gs. */
  const MORE_WORDS = [K`Coat`, K`Pants`, K`Helm`, K`Watch`, K`Ring`, K`Cane`, K`Uncommon`, K`Rare`, K`Epic`, K`Mythic`, K`Legendary`,
    K`SvS Battle Attendance`, K`State 2931`, K`Made for State 2931 in Whiteout Survival. Times are saved in UTC, the game's time.`];
  /* The words of the state's Google Sheet for a player's Availability (C.WORDS, C.SHIFTS), how somebody filled in their details, and what was checked (C.sinceVerified) */
  const SHEET_WORDS = [K`Full Battle`, K`Full time`, K`First Half`, K`First Half/Middle`, K`Middle/Second Half`, K`Second Half`, K`Last Half`, K`On and off`, K`Unsure`, K`Flex`, K`Can't join`, K`No answer`,
    K`Alliance`, K`Rank`, K`Chief name`, K`City power`, K`Furnace`, K`Other troops`, K`Rally details`];
  /* A word of the state's sheet: translated, with the sheet's own word beside it, because admins compare the page with the sheet.
     What is saved, copied and compared is always the sheet's own word. */
  const sheetWordText = w => (T(w) === w ? w : `${T(w)} · ${w}`);
  const sheetWord = (w, more = '') => `${esc(T(w))}${more}${T(w) === w ? '' : `<small class="own" lang="en" dir="ltr">${esc(w)}</small>`}`;
  const gearLabel = level => { const g = typeof level === 'string' ? C.gearOf(level) : level; return `${T(MORE_WORDS.find(w => w.toLowerCase() === g.q))}${g.t ? ` T${g.t}` : ''}${C.stars(g.star)}`; };
  /* The game's picture of a piece at a level, from images/gear-looks.webp: one row per look, then the empty shape. Legendary has three looks: to T3, T4, and T5 with T6.
     The T and the stars are drawn on top, as in the game. The level always stands beside it in words. */
  const LOOKS = ['uncommon', 'rare', 'epic', 'mythic', 'legendary'];
  const lookOf = g => (!g ? 7 : LOOKS.indexOf(g.q) + (g.q !== 'legendary' || g.t < 4 ? 0 : g.t === 4 ? 1 : 2));
  const gearIcon = (p, id, name) => {
    const g = C.gearOf(id);
    return `<span class="gi" data-icon="${p}" ${name ? `role="img" aria-label="${esc(name)}" title="${esc(name)}"` : 'aria-hidden="true"'} style="--c:${['helm', 'watch', 'coat', 'pants', 'ring', 'cane'].indexOf(p)};--r:${lookOf(g)}">${g && g.t ? `<b>T${g.t}</b>` : ''}${g && g.star ? `<i>${'<s>★</s>'.repeat(g.star)}</i>` : ''}</span>`;
  };
  /* ---- The six pieces, placed as on the game's Chief Profile: Lancer at the top, Infantry in the middle, Marksman at the bottom ---- */
  const PLACES = ['helm', 'watch', 'coat', 'pants', 'ring', 'cane'];
  /* A charm: the game's gem for its level and troop type, from images/charms.webp (a row for each level from 1 to 18), with the level as a number on it.
     Without a charm, or while nobody entered it, an empty place in the shape of the troop type. */
  const GEM = { infantry: 'M20 2C26 5 32 6 37 6V20C37 29 30 35 20 38C10 35 3 29 3 20V6C8 6 14 5 20 2Z', lancer: 'M6 3H34Q37 3 37 6V34Q37 37 34 37H6Q3 37 3 34V6Q3 3 6 3Z', marksman: 'M7 3H33L38 15L20 38L2 15Z' };
  const gem = (p, n) => {
    const { troop } = C.PIECE[p];
    return +n > 0 ? `<i class="gem" style="--t:${['infantry', 'lancer', 'marksman'].indexOf(troop)};--l:${n - 1}"><b>${n}</b></i>`
      : `<i class="gem none ${troop}${n === '' ? ' gap' : ''}"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="${GEM[troop]}"/></svg><b>${n === '' ? '–' : n}</b></i>`;
  };
  const pieceFace = (p, id) => {
    const g = C.gearOf(id);
    return `${gearIcon(p, id)}<span class="cap"><b>${T(C.PIECE[p].name)}</b><span class="${g ? '' : 'gap'}">${g ? gearLabel({ ...g, star: 0 }) : '–'}</span></span>`;
  };
  /* In the middle, in front of the game's lit gate: the Furnace's sign and the city power. */
  const hub = (fc, level, power) => `${fc ? fcIcon(fc) : level ? `<b>Lv. ${level}</b>` : ''}${power ? `<b class="pow">${esc(power)}</b>` : ''}`;
  /* The same place in a form: the sign opens the list of Furnace levels, and the power is typed in below it */
  const furnaceFace = (f, admin) => {
    const level = (f.furnace.match(/^lv(\d+)$/) || [])[1];
    return `<span ${admin ? '' : 'id="furnaceIcon"'}>${fcIcon(crystalIn(f))}</span>${level ? `<span><b>Lv. ${level}</b></span>` : f.furnace ? '' : '<span><svg class="none" viewBox="0 0 60 64" aria-hidden="true"><path d="M30 3L56 18V46L30 61L4 46V18Z"/></svg></span>'}<small>${T`Furnace`}</small>`;
  };
  /* piece(p) gives what stands at a place */
  const stage = (middle, piece, cls = '') => `<div class="stage ${cls}">${middle}<ul class="kits">${PLACES.map(p => `<li class="at-${p}">${piece(p)}</li>`).join('')}</ul></div>`;
  /* After a change in the form: the pictures, words and numbers follow the boxes that lie over them */
  function paintStage(root, f) {
    const at = root && root.querySelector('.stage.edit:not(.camps)');
    if (!at) return;
    C.PIECES.forEach(p => {
      at.querySelector(`[data-face="gear.${p}"]`).innerHTML = pieceFace(p, f.gear[p]);
      [0, 1, 2].forEach(i => { at.querySelector(`[data-face="charms.${p}.${i}"]`).innerHTML = gem(p, f.charms[p][i]); });
    });
    at.querySelector('[data-face="furnace"]').innerHTML = furnaceFace(f, at.closest('#popup'));
    const fresh = at.closest('#popup') ? null : chiefChanges();
    if (fresh) at.querySelectorAll('.pick').forEach(el => { el.classList.toggle('chg', fresh.has(el.firstElementChild.dataset.bind)); });
  }
  /* The game's sign for a building's Fire Crystal level. "FC9" stays inside as text, for screen readers and for copying. */
  const fcIcon = n => (n >= 1 && n <= 10 ? `<span class="fc" style="--n:${n - 1}"><span>FC${n}</span></span>` : '');
  /* A troop: the game's Fire Crystal sign, the tier and, for T11 and T12, its name. The names stay English: the game's own words in the other
     languages are not confirmed. What is copied or saved to the Sheet stays "FC9 T11", as in the state's sheet: withName is for showing only. */
  const TIER = { 11: 'Helios', 12: 'Exalted' };
  const tier = t => `T${t}${TIER[t] ? ` (${TIER[t]})` : ''}`;
  const withName = text => text.replace(/\bT(1[12])$/, (all, t) => tier(t));
  const troopTag = v => (v ? `<span class="troop">${fcIcon(v.fc)} ${tier(v.t)}</span>` : '–');
  /* "FC10 T10" where only text fits */
  const troopName = v => `${v.fc ? `FC${v.fc} ` : ''}${tier(v.t)}`;
  /* The three troops that count, one of each type, in one line */
  const mainTroops = m => TROOPS.map(([k]) => troopTag(C.mainTroop(m, k)));
  /* "Watch (Clock Of Fate)". The names of the Legendary looks are not checked in the game, so those stay out. */
  const pieceName = (p, id, place) => {
    const g = C.gearOf(id);
    const more = [g && g.q !== 'legendary' && C.PIECE[p].names[LOOKS.indexOf(g.q)], place && T(PLACE[p])].filter(Boolean).join(', ');
    return `${T(C.PIECE[p].name)}${more ? ` (${more})` : ''}`;
  };
  const PLACE = { helm: K`top left`, watch: K`top right`, coat: K`middle left`, pants: K`middle right`, ring: K`bottom left`, cane: K`bottom right` };
  const btn = (act, text, more = '', cls = '') => `<button type="button" class="btn ${cls}" data-act="${act}" ${S.busy ? 'disabled' : ''} ${more}>${text}</button>`;
  const seg = (act, now, list, label) => `<div class="seg" role="group" aria-label="${esc(label)}">${list.map(([v, t]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${v === now}">${t}</button>`).join('')}</div>`;
  const options = (list, now, none) => (none === undefined ? '' : `<option value="">${none}</option>`) + list.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(now) ? 'selected' : ''}>${esc(t)}</option>`; }).join('');
  const ctx = admin => (admin ? S.edit : S);
  const getAt = (o, path) => path.split('.').reduce((x, k) => (x ? x[k] : undefined), o);
  const get = (path, admin) => getAt(ctx(admin).form, path);
  /* Still what the screenshot said, not changed since */
  const isRead = (path, admin) => ctx(admin).read.has(path) && ctx(admin).read.get(path) === get(path, admin);
  const input = (path, label, more = '', small = '', admin = false) => `<label class="f">${label}<input ${admin ? 'data-ebind' : 'data-bind'}="${path}" value="${esc(get(path, admin))}" class="${isRead(path, admin) ? 'read' : ''}" ${more}>${small ? `<small>${small}</small>` : ''}</label>`;
  /* A box for a password or PIN, with a button that shows what is typed. Spell-checkers, which may send a text elsewhere, stay out of it. */
  const secret = (path, label, more = '', small = '') => {
    const on = !!S.form.show;
    return `<div class="f"><label for="box-${path}">${label}</label><span class="secret"><input id="box-${path}" type="${on ? 'text' : 'password'}" data-bind="${path}" value="${esc(get(path))}" autocapitalize="none" autocorrect="off" spellcheck="false" dir="auto" required ${more}><button type="button" data-act="show" data-v="${path}" aria-pressed="${on}" aria-label="${T`Show what I typed`}" title="${T`Show what I typed`}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>${on ? '' : '<path d="M4 4l16 16"/>'}</svg></button></span>${small ? `<small>${small}</small>` : ''}</div>`;
  };
  const select = (path, list, none, aria, cls = '', admin = false) => `<select ${admin ? 'data-ebind' : 'data-bind'}="${path}" aria-label="${esc(aria)}" class="${cls} ${isRead(path, admin) ? 'read' : ''}">${options(list, get(path, admin), none)}</select>`;
  /* An open pop-up covers the page, so what there is to say stands in the pop-up then */
  const message = inside => (S.msg && !!S.open === !!inside ? `<div id="msg" class="note ${S.msg.good ? 'good' : 'bad'}" role="${S.msg.good ? 'status' : 'alert'}">${esc(S.msg.text)}</div>` : '');
  const strip = slots => `<span class="strip" role="img" aria-label="${esc((slots.includes('1') ? times(slots) : '') || T`no times`)}">${C.SLOTS.map(i => `<i class="${slots[i] === '1' ? 'on' : ''}"></i>`).join('')}</span>`;
  const CHECKS = { none: ['', K`Not checked`], again: ['again', K`Changed, check again`], fix: ['fix', K`To fix`], ok: ['ok', K`✓ Verified`] };
  const checkPill = m => { const [cls, text] = m.manual ? ['', K`Added by hand`] : CHECKS[C.checkOf(m)]; return `<span class="pill ${cls}">${T(text)}</span>`; };
  const answerFor = date => S.data.battles.find(b => b.date === date);

  const realAccess = () => (S.data ? C.accessOf(S.data.me, S.data.settings, S.staff && S.staff.members) : null);
  const realIsMasterAdmin = () => !!(realAccess() && realAccess().manageAdmins && realAccess().scope === 'all');
  const canAssume = () => !!(S.data && S.data.me && (C.isScriptOwner(S.data.me) || (!LIVE && realIsMasterAdmin())));
  const meAccess = () => (S.assume ? S.assume.access : realAccess());
  const can = perm => !!(meAccess() && meAccess()[perm]);
  const canPage = page => !!(meAccess() && meAccess().pages && meAccess().pages[page]);
  /* A staff page, or the castle map while it is shown to players. An older Code.gs has no castle map, and then it stays away. */
  /* Live Battle has a view for players too, to look at on the beta page. The live tracker shows the board only to who sees the Rally Plan. */
  const mayOpen = page => (page === 'battle' ? canPage('plan') || !LIVE : page === 'castle' ? !!(S.data && S.data.castle) && (canPage('castle') || S.data.castle.open) : canPage(page));
  const isMasterAdmin = () => !!(meAccess() && meAccess().manageAdmins && meAccess().scope === 'all');
  const isScriptOwner = () => !S.assume && !!(S.data && S.data.me && C.isScriptOwner(S.data.me));
  const isAllianceAdmin = () => !!(meAccess() && meAccess().manageAdmins && meAccess().scope === 'own');
  const ownScopeTag = () => {
    const a = meAccess();
    if (!a || a.scope !== 'own') return '';
    if (S.assume) return String(S.assume.roleTag || (S.data && S.data.me.tag) || '').toUpperCase();
    return String((S.data && (S.data.me.roleTag || S.data.me.tag)) || '').toUpperCase();
  };
  const reachesGuest = m => {
    const tag = ownScopeTag();
    return !tag || (m && String(m.tag || '').toUpperCase() === tag);
  };
  const planner = () => can('editPlan');
  const accessOfMember = m => C.accessOf(m, S.data && S.data.settings, S.staff && S.staff.members);
  const canManageTargetRole = m => {
    const selfId = S.assume && S.assume.memberId ? S.assume.memberId : (S.data && S.data.me.id);
    if (!m || !S.data || m.id === selfId || m.manual) return false;
    if (!can('manageAdmins')) return false;
    if (isMasterAdmin()) return true;
    const tag = ownScopeTag();
    if (!tag || String(m.tag || '').toUpperCase() !== tag) return false;
    const ta = accessOfMember(m);
    return !(ta && ta.scope === 'all');
  };
  function visibleMembers() {
    if (!S.staff) return [];
    if (!S.assume) return S.staff.members;
    const a = S.assume.access;
    if (!a) return [];
    if (a.scope === 'all') return S.staff.members.map(m => ({ ...m, mine: true }));
    const own = String(S.assume.roleTag || (S.data && S.data.me.tag) || '').toUpperCase();
    if (a.viewAll) return S.staff.members.map(m => ({ ...m, mine: String(m.tag || '').toUpperCase() === own }));
    return S.staff.members.filter(m => String(m.tag || '').toUpperCase() === own).map(m => ({ ...m, mine: true }));
  }
  function applyAssume(next) {
    S.assume = next;
    S.tag = '';
    S.open = '';
    S.act = null;
    S.edit = null;
    S.accessEdit = null;
    S.msg = null;
    if (next) {
      if (!next.access) S.view = 'time';
      else if ([...C.ACCESS_PAGES, 'battle'].includes(S.view) && !mayOpen(S.view)) {
        S.view = C.ACCESS_PAGES.find(p => next.access.pages[p]) || 'time';
      }
    }
    draw();
  }
  function buildPresetAssume(preset, tag, viewAll) {
    if (preset === 'member') return { preset: 'member', role: '', roleTag: '', access: null, label: T`Regular Player` };
    const p = C.ROLE_PRESETS[preset] || C.ROLE_PRESETS.rep_viewer;
    const a = JSON.parse(JSON.stringify(p));
    const isOwn = a.scope === 'own';
    if (isOwn) a.viewAll = !!viewAll;
    const ownTag = isOwn ? String(tag || (S.data && S.data.me.tag) || '').toUpperCase() : '';
    const titles = {
      site_admin: T`Super Admin`,
      alliance_admin: T`Alliance Admin`,
      planner: T`Rally Planner`,
      rep_editor: T`Alliance Rep (R4)`,
      rep_viewer: T`Alliance Rep (View only)`
    };
    const scopeTxt = isOwn ? (a.viewAll ? T`${ownTag} only · Views all alliances` : T`${ownTag} only`) : T`All alliances`;
    return { preset, role: p.role, roleTag: ownTag, access: C.sanitizeAccess(p.role, a, S.data && S.data.settings), label: `${titles[preset] || preset} · ${scopeTxt}` };
  }
  function assumeBanner() {
    if (!S.assume || !S.data) return '';
    const all = S.staff ? [...new Set(S.staff.members.map(m => m.tag.toUpperCase()))].sort() : [String(S.data.me.tag || '').toUpperCase()];
    const isOwn = !!(S.assume.access && S.assume.access.scope === 'own');
    const presets = [
      ['site_admin', T`Super Admin`],
      ['alliance_admin', T`Alliance Admin`],
      ['planner', T`Rally Planner`],
      ['rep_editor', T`Alliance Rep (R4)`],
      ['rep_viewer', T`Alliance Rep (View only)`],
      ['member', T`Regular Player`]
    ];
    return `<div class="assume-bar" role="region" aria-label="${T`Role preview`}">
      <div class="assume-info">
        <span class="assume-kicker">${T`Role preview`}</span>
        <b><bdi>${esc(S.assume.label)}</bdi></b>
        <span class="muted">${T`Read-only preview. Exit to save changes.`}</span>
      </div>
      <div class="assume-ctrl">
        <select data-assumeswitch aria-label="${T`Preview as role`}">${options(S.assume.memberId ? [['@member', S.assume.label], ...presets] : presets, S.assume.memberId ? '@member' : S.assume.preset)}</select>
        ${isOwn && !S.assume.memberId && all.length ? `<select data-assumeswitchtag aria-label="${T`Alliance`}">${options(all, S.assume.roleTag || all[0])}</select>
          <label class="check assume-chk"><input type="checkbox" data-assumeswitchall ${S.assume.access.viewAll ? 'checked' : ''}> ${T`View other alliances`}</label>` : ''}
        ${btn('exitAssume', T`Exit preview`, '', 'x main')}
      </div>
    </div>`;
  }

  /* ---------- The whole page ---------- */
  /* Everybody's tabs, and those of representatives, planners and admins, in the order that JP chose. Each role sees the ones it may open. */
  function tabs(me) {
    const isSelf = !!(S.data && me === S.data.me);
    const a = isSelf ? (!me.mustChange ? meAccess() : null) : (me.role && !me.mustChange ? C.accessOf(me, S.data && S.data.settings, S.staff && S.staff.members) : null);
    const pages = (a && a.pages) || {};
    const map = (isSelf ? S.data : me).castle;
    const adminLabel = a && a.manageAdmins ? T`Admin` : T`Settings`;
    const staffTabs = a ? [
      ...(pages.roster ? [['roster', T`Roster`]] : []),
      ...(pages.plan ? [['plan', T`Rally Plan`]] : []),
      ...(pages.castle && map ? [['castle', T`Castle Map`]] : []),
      ...(pages.plan ? [['battle', T`Live Battle`]] : []),
      ...(pages.insights ? [['insights', T`Insights`]] : []),
      ...(pages.history ? [['history', T`History`]] : []),
      ...(pages.sheet ? [['sheet', T`State Sheet`]] : []),
      ...(pages.settings ? [['settings', adminLabel]] : []),
      ...(pages.logs ? [['logs', T`Logs`]] : [])
    ] : [];
    return [[['time', T`Battle Time`], ['chief', T`Chief Profile`], ['troops', T`Troops`], ...(RALLY_PAGE ? [['rally', T`Rally`]] : []), ...((isSelf ? S.data : me).versions ? [['progress', T`My Progress`]] : []), ...(map && map.open && !pages.castle && !me.mustChange ? [['castle', T`Castle Map`]] : []), ...(!LIVE && !pages.plan && !me.mustChange ? [['battle', T`Live Battle`]] : []), ['account', T`Account`]], staffTabs];
  }
  /* The signed-in player in the header: Furnace sign (or a figure), alliance and name. It opens My Account, but not while a new PIN has to be
     chosen or saved first. Its own act, "me", keeps the keyboard's place apart from the Account tab's. */
  const FIGURE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8" r="4.4"/><path d="M3.6 20.6c.5-4.6 4-7 8.4-7s7.9 2.4 8.4 7z"/></svg>';
  function meChip(me) {
    const inside = `<i class="me-icon" aria-hidden="true">${fcIcon(me.chief ? me.chief.fc : me.fc) || FIGURE}</i><span class="me-tag">${esc(me.tag)}</span><b dir="auto">${esc(me.name)}</b>`;
    const says = `${T`My Account`}: [${me.tag}] ${me.name}`;
    return me.mustChange || S.made ? `<div class="me">${inside}</div>` : `<button type="button" class="me" data-act="me" aria-label="${esc(says)}" title="${esc(says)}">${inside}<i class="me-go" aria-hidden="true"></i></button>`;
  }
  function draw() {
    const d = S.data;
    const me = d ? d.me : S.wake && S.wake.me;
    if (d && !d.me.mustChange && !S.made && [...C.ACCESS_PAGES, 'battle'].includes(S.view) && !mayOpen(S.view)) {
      S.view = 'time';
    }
    const spot = document.activeElement && document.activeElement.dataset ? { ...document.activeElement.dataset } : {};
    $('who').innerHTML = me ? meChip(me) : '';
    const tab = ([v, t]) => `<button type="button" data-act="view" data-v="${v}" ${S.view === v ? 'aria-current="page"' : ''}>${t}</button>`;
    $('nav').innerHTML = me && !me.mustChange && !S.made ? tabs(me).map(list => list.map(tab).join('')).filter(Boolean).join('<hr>') : '';
    const page = S.wake ? waking : !d ? door : S.made ? saveIt : d.me.mustChange ? newPin : { time, chief, troops, rally, progress, account, roster, insights, history, sheet, plan, castle: castleMap, battle: liveBattle, settings, logs: logsPage }[S.view];
    if (d) remember();
    $('main').lang = document.documentElement.lang;
    $('main').dir = document.documentElement.dir || 'ltr';
    document.body.classList.toggle('roomy', (S.view === 'roster' && !!S.staff || S.view === 'castle' || S.view === 'battle') && !!d);
    const old = $('grid');
    const place = old && [old.scrollTop, old.scrollLeft];
    const cards = [...$('main').querySelectorAll('.card')];
    $('main').innerHTML = testNote + assumeBanner() + page();
    if (place && $('grid')) { [$('grid').scrollTop, $('grid').scrollLeft] = place; }
    if ($('grid')) table.drawn();
    if (castle && S.view === 'castle') castle.placed();
    if (battle && S.view === 'battle') battle.placed();
    if (window.Guests) window.Guests.redrawn(cards, [...$('main').querySelectorAll('.card')]);
    /* Redrawing must not take the keyboard's place on the page */
    const same = spot.bind ? `[data-bind="${CSS.escape(spot.bind)}"]` : spot.ebind ? `[data-ebind="${CSS.escape(spot.ebind)}"]` : spot.act ? `[data-act="${CSS.escape(spot.act)}"]${spot.v !== undefined ? `[data-v="${CSS.escape(spot.v)}"]` : ''}${spot.id !== undefined ? `[data-id="${CSS.escape(spot.id)}"]` : ''}` : '';
    const field = spot.g !== undefined && spot.f ? `[data-g="${CSS.escape(spot.g)}"][data-f="${CSS.escape(spot.f)}"]` : '';
    const again = (same || field) && document.querySelector(same || field);
    if (again) again.focus({ preventScroll: true });
    $('tip').hidden = true;
    drawChief();
    drawHeroPopup();
    drawPlayerPopup();
    drawCopyPopup();
    drawAccessPopup();
    drawChatPopup();
    syncPresenceTimer();
    if (window.Guests) window.Guests.offerUpdate();
  }
  function roleShort(m) {
    if (!m || !m.role) return '';
    const a = accessOfMember(m);
    if (a && a.manageAdmins && a.scope === 'all') return T`Super Admin`;
    if (a && a.manageAdmins && a.scope === 'own') return T`Alliance Admin`;
    if (m.role === 'admin') return T`State Admin`;
    if (m.role === 'planner') return T`Rally Planner`;
    if (a && a.editProfile) return T`Alliance Rep (R4)`;
    if (a && !a.verify && !a.manageMembers) return T`Alliance Rep (View only)`;
    return T`Alliance Rep`;
  }
  function roleText(m) {
    if (!m || !m.role) return '';
    const a = accessOfMember(m);
    const base = roleShort(m);
    if (a && a.scope === 'own') {
      const tag = esc(m.roleTag || m.tag);
      return `${base} · ${tag}`;
    }
    return base;
  }
  /* The player who is open in the Roster, in a pop-up */
  function drawChief() {
    if ((S.heroPick || S.playerPick || S.chatExport) && S.view === 'plan') return;
    if (S.accessEdit && S.view === 'settings') return;
    const m = S.open && S.data && S.staff && S.view === 'roster' ? table.person(S.open) : null;
    if (!m) { S.open = ''; S.edit = null; if ($('popup')) $('popup').classList.remove('wide-edit'); if (window.Popup.shows('assign')) return; if (window.Popup.hide() && S.view === 'roster' && S.staff) table.back(); return; }
    const role = roleText(m);
    const editing = !!(S.act && S.act.kind === 'edit' && S.edit && S.edit.id === m.id);
    if ($('popup')) $('popup').classList.toggle('wide-edit', editing);
    window.Popup.show({
      id: m.id, close: () => acts.shut(),
      /* A new PIN or an open profile edit must not be lost by a tap beside the pop-up */
      outside: () => !(S.act && (S.act.pin || S.act.kind === 'edit')),
      head: `<h2 id="popup-title"><bdi>${esc(m.name)}</bdi></h2><div class="row"><span class="muted">${[esc(m.tag), esc(m.rank), role].filter(Boolean).join(' · ')}</span>${checkPill(m)}</div>${m.own === undefined ? '' : `<div class="muted">✎ ${registered(m)}</div>`}`,
      body: detail(m)
    });
  }
  /* Hero picker & Hero detail modal for the Rally Plan */
  const CLASS_LABEL = { Infantry: K`Infantry`, Lancer: K`Lancer`, Marksman: K`Marksman` };
  function heroBadge(h) {
    const cls = T(CLASS_LABEL[h.cls] || h.cls);
    const gen = h.gen ? T`Gen ${h.gen}` : T`Epic`;
    return `<span class="h-tag ${h.cls.toLowerCase()}">${esc(gen)} · ${esc(cls)}</span>`;
  }
  function heroDetailBody(h, fromPick) {
    const H = window.Heroes;
    const statLabels = { power: T`Power`, heroAttack: T`Hero Attack`, heroDefense: T`Hero Defense`, heroHealth: T`Hero Health`, troopLethality: T`Troop Lethality`, troopHealth: T`Troop Health`, troopAttack: T`Troop Attack`, troopDefense: T`Troop Defense` };
    const statGrid = obj => Object.entries(obj || {}).map(([k, v]) => `<span><small>${esc(statLabels[k] || k)}</small><b>${esc(v)}</b></span>`).join('');
    const stats = statGrid(h.weaponStats);
    const baseStats = statGrid(h.stats);
    const statsSec = baseStats ? `<div class="hd-sec"><h4>${T`Hero Stats`}</h4><div class="hd-stats">${baseStats}</div></div>` : '';
    const weaponSec = h.weaponName ? `<div class="hd-sec"><h4>${T`Exclusive Weapon`}</h4>
      <div class="hd-weap">${H.weaponHtml(h, 52)}<div><b>${esc(h.weaponName)}</b>${h.weaponStat ? `<p class="muted">${esc(h.weaponStat)}</p>` : ''}</div></div>
      ${stats ? `<div class="hd-stats">${stats}</div>` : ''}
      ${(h.weaponSkills || []).length ? `<div class="hd-skills">${h.weaponSkills.map(sk => `<div class="hd-sk">${H.skillHtml(h, sk.idx, sk.name, 36)}<div><b>${esc(sk.name)}</b><p>${esc(sk.summary)}</p></div></div>`).join('')}</div>` : ''}
    </div>` : '';
    const expSec = (h.expedition || []).length ? `<div class="hd-sec"><h4>${T`Expedition Skills`}</h4>
      <div class="hd-skills">${h.expedition.map((sk, idx) => `<div class="hd-sk${idx === 0 ? ' first' : ''}">${H.skillHtml(h, sk.idx, sk.name, 36)}<div><b>${esc(sk.name)}${idx === 0 ? ` <span class="h-join-tag">${T`Joiner skill`}</span>` : ''}</b><p>${esc(sk.summary)}</p></div></div>`).join('')}</div>
    </div>` : '';
    const actions = fromPick ? `<div class="row" style="margin-top:12px">${btn('heroChoose', T`Choose ${h.name}`, `data-v="${esc(h.id)}"`, 'main')}${btn('heroBack', T`Back`)}</div>` : '';
    return `<div class="hd-wrap"><div class="hd-top">${H.portraitHtml(h, 68)}<div><h3>${esc(h.name)}</h3>${heroBadge(h)}${h.roleTags && h.roleTags.length ? `<div class="hd-roles">${h.roleTags.map(r => `<span>${esc(r)}</span>`).join('')}</div>` : ''}</div></div>${statsSec}${weaponSec}${expSec}${actions}</div>`;
  }
  function heroPickerList(p) {
    const H = window.Heroes;
    const ap = activePlan();
    const g = ap && ap.groups[p.g];
    if (!g) return '';
    const rules = C.groupRules(g);
    const list = p.kind === 'lead' ? rules.leadHeroes : p.kind === 'alt' ? (Array.isArray(g.altHeroes) ? g.altHeroes : ['', '', '', '']) : rules.joinerHeroes;
    const current = list[p.slot] || '';
    const q = (p.q || '').trim().toLowerCase();
    const heroes = H.available(p.kind === 'alt' ? 'joiner' : p.kind).filter(h => {
      if (p.cls === 'epic') { if (h.rarity !== 'epic') return false; } else if (p.cls && h.cls.toLowerCase() !== p.cls) return false;
      if (!q) return true;
      return h.name.toLowerCase().includes(q) || h.cls.toLowerCase().includes(q) || (h.weaponName && h.weaponName.toLowerCase().includes(q)) || (h.expedition[0] && h.expedition[0].name.toLowerCase().includes(q));
    });
    if (!heroes.length) return `<p class="muted" style="padding:12px 0">${T`No heroes match this search.`}</p>`;
    return `<div class="hp-grid">${heroes.map(h => {
      const selected = current === h.id;
      const usedElsewhere = !selected && list.includes(h.id);
      const sub = p.kind === 'lead'
        ? (h.weaponName ? `<span class="hp-sub">${H.weaponHtml(h, 20)}<span>${esc(h.weaponName)}</span></span>` : '')
        : (h.expedition[0] ? `<span class="hp-sub">${H.skillHtml(h, h.expedition[0].idx, h.expedition[0].name, 18)}<span>${esc(h.expedition[0].name)}</span></span>` : '');
      return `<div class="hp-card${selected ? ' on' : ''}${usedElsewhere ? ' used' : ''}">
        <button type="button" class="hp-pick" data-act="heroChoose" data-v="${esc(h.id)}" aria-pressed="${selected}">
          ${H.portraitHtml(h, 46)}
          <span class="hp-meta"><b>${esc(h.name)}</b>${heroBadge(h)}${sub}</span>
        </button>
        <button type="button" class="hp-info" data-act="heroInfo" data-v="${esc(h.id)}" aria-label="${T`Details for ${esc(h.name)}`}" title="${T`Details for ${esc(h.name)}`}">i</button>
      </div>`;
    }).join('')}</div>`;
  }
  function drawHeroPopup() {
    const p = S.heroPick;
    const ap = activePlan();
    if (!p || S.view !== 'plan' || !ap || !window.Heroes) {
      if (S.heroPick) S.heroPick = null;
      if (window.Popup.shows('hero-pick')) {
        if ($('popup')) $('popup').classList.remove('wide-edit');
        window.Popup.hide();
      }
      return;
    }
    const H = window.Heroes;
    if (p.detail) {
      const h = H.byId(p.detail);
      if (!h) { p.detail = ''; drawHeroPopup(); return; }
      window.Popup.show({
        id: 'hero-pick', close: () => { S.heroPick = null; drawHeroPopup(); }, outside: () => true,
        head: `<h2 id="popup-title">${esc(h.name)}</h2>${heroBadge(h)}`,
        body: heroDetailBody(h, p.g !== undefined)
      });
      if ($('popup')) $('popup').classList.add('wide-edit');
      return;
    }
    const g = ap.groups[p.g];
    if (!g) { S.heroPick = null; drawHeroPopup(); return; }
    const rules = C.groupRules(g);
    const list = p.kind === 'lead' ? rules.leadHeroes : p.kind === 'alt' ? (Array.isArray(g.altHeroes) ? g.altHeroes : ['', '', '', '']) : rules.joinerHeroes;
    const current = list[p.slot] || '';
    const slotTitle = p.kind === 'lead' ? T`Lead Hero ${p.slot + 1}` : T`Joiner Hero ${p.slot + 1}`;
    const filters = [['', T`All`], ['infantry', T`Infantry`], ['lancer', T`Lancer`], ['marksman', T`Marksman`], ...(p.kind !== 'lead' ? [['epic', T`Epic`]] : [])];
    window.Popup.show({
      id: 'hero-pick', close: () => { S.heroPick = null; drawHeroPopup(); }, outside: () => true,
      head: `<h2 id="popup-title"><bdi>${esc(g.name)}</bdi> · ${esc(slotTitle)}</h2><span class="muted">${T`Gen 1–${H.MAX_GEN}`}</span>`,
      body: `<div class="hp-wrap">
        <div class="hp-bar">
          <input data-hfind value="${esc(p.q || '')}" placeholder="${T`Find a hero or weapon`}" aria-label="${T`Find a hero or weapon`}" autocomplete="off">
          ${current ? btn('heroChoose', T`Clear slot`, 'data-v=""', 'danger') : ''}
        </div>
        <div class="seg" role="group" aria-label="${T`Class`}">${filters.map(([v, label]) => `<button type="button" data-act="heroCls" data-v="${esc(v)}" aria-pressed="${(p.cls || '') === v}">${esc(label)}</button>`).join('')}</div>
        <div id="hplist">${heroPickerList(p)}</div>
      </div>`
    });
    if ($('popup')) $('popup').classList.add('wide-edit');
  }
  /* Player picker modal for selecting leads and joiners directly inside each Rally Plan group */
  function playerPickerList(p) {
    const ap = activePlan();
    const g = ap && ap.groups[p.g];
    if (!g) return '';
    const gLeads = Array.isArray(g.leads) ? g.leads : [];
    const gJoiners = Array.isArray(g.joiners) ? g.joiners : [];
    const { list } = planPeople();
    const sel = new Set((p.kind === 'lead' ? gLeads : gJoiners).map(x => x.id));
    const otherGroup = new Map();
    ap.groups.forEach((og, idx) => {
      if (idx === p.g) return;
      [...(Array.isArray(og.leads) ? og.leads : []), ...(Array.isArray(og.joiners) ? og.joiners : [])].forEach(x => {
        if (!otherGroup.has(x.id)) otherGroup.set(x.id, og.name);
      });
    });
    const fullWord = (S.staff && S.staff.words && S.staff.words.full && S.staff.words.full.w) || '';
    const q = (p.q || '').trim().toLowerCase();
    const rows = list.filter(m => {
      const mTag = String(m.tag || '');
      const mName = String(m.name || '');
      if (p.tag && mTag.toUpperCase() !== p.tag) return false;
      if (p.only === 'free' && !sel.has(m.id) && (otherGroup.has(m.id) || gLeads.some(x => x.id === m.id) || gJoiners.some(x => x.id === m.id))) return false;
      if (p.only === 'avail' && !sel.has(m.id) && !(m.a && m.a.answer === 'yes')) return false;
      if (!q) return true;
      return mName.toLowerCase().includes(q) || mTag.toLowerCase().includes(q);
    }).sort((a, b) => {
      const sa = sel.has(a.id) ? 1 : 0;
      const sb = sel.has(b.id) ? 1 : 0;
      if (sa !== sb) return sb - sa;
      const aa = a.a && a.a.answer === 'yes' ? 1 : 0;
      const ab = b.a && b.a.answer === 'yes' ? 1 : 0;
      if (aa !== ab) return ab - aa;
      const pa = (a.chief && a.chief.power) || 0;
      const pb = (b.chief && b.chief.power) || 0;
      return pb - pa || C.byName(a, b);
    });
    if (!rows.length) return `<p class="muted" style="padding:12px 0">${T`No players match this search.`}</p>`;
    return `<div class="pp-list">${rows.map(m => {
      const on = sel.has(m.id);
      const elsewhere = otherGroup.get(m.id);
      const sameOtherRole = !on && (p.kind === 'lead' ? gJoiners.some(x => x.id === m.id) : gLeads.some(x => x.id === m.id));
      const w = m.a && m.a.answer === 'yes' ? C.word(m.a, fullWord) : '';
      const availText = w ? T(w) : m.a && m.a.answer === 'no' ? T`Can't join` : T`No answer`;
      const metaParts = [m.chief && m.chief.fc ? fcIcon(m.chief.fc) : '', m.chief && m.chief.power ? esc(C.power(m.chief.power)) : '', esc(availText)].filter(Boolean).join(' · ');
      const badge = on
        ? `<span class="pp-badge on">${T`In this group`}</span>`
        : sameOtherRole ? `<span class="pp-badge warn">${p.kind === 'lead' ? T`Joiner here` : T`Lead here`}</span>`
        : elsewhere ? `<span class="pp-badge warn">${T`In ${elsewhere}`}</span>` : '';
      const full = p.kind === 'joiner' && !on && gJoiners.length >= MAX_JOINERS;
      return `<button type="button" class="pp-row${on ? ' on' : ''}${full ? ' full' : ''}" data-act="togglePlanPlayer" data-v="${esc(m.id)}" aria-pressed="${on}"${full ? ' disabled' : ''}>
        <span class="pp-info">
          <span class="pp-name"><small class="pp-tag">${esc(m.tag || '')}</small> <b><bdi>${esc(m.name || '')}</bdi></b> ${badge}</span>
          <small class="muted pp-meta">${metaParts}</small>
        </span>
        <span class="pp-btn">${on ? T`Added ✓` : full ? T`Max 14` : T`Add`}</span>
      </button>`;
    }).join('')}</div>`;
  }
  /* One saved version of the plan, from the edit log. Bringing it back is a save like any other, so that can be undone the same way. */
  function drawCopyPopup() {
    const c = S.planCopy;
    if (!c || S.view !== 'plan' || !S.staff || !S.plan) {
      S.planCopy = null;
      if (window.Popup.shows('plan-copy')) window.Popup.hide();
      return;
    }
    const names = people().byId;
    const who = id => `<bdi>${esc(names.has(id) ? names.get(id).name : id)}</bdi>`;
    const hero = id => { const h = id && window.Heroes && window.Heroes.byId(id); return esc(h ? h.name : id); };
    const row = (label, html) => (html ? `<div class="pc-row"><dt>${label}</dt><dd>${html}</dd></div>` : '');
    const heroes = list => (list || []).filter(Boolean).map(hero).join(', ');
    /* The four skill heroes, each with the player who brings it */
    const slots = (list, whose) => (list || []).map((h, i) => [hero(h), (whose || [])[i] ? who(whose[i]) : ''].filter(Boolean).join(': ')).filter(Boolean).join(', ');
    const groupHtml = g => `<section class="pc-group"><h3><bdi>${esc(g.name)}</bdi></h3>${isCleared(g) ? `<p class="muted">${T`Empty`}</p>` : `<dl>
      ${row(T`Rally Lead`, g.leads.map(l => who(l.id) + (l.timing ? ` (<bdi>${esc(l.timing)}</bdi>)` : '')).join(', '))}
      ${row(T`Lead heroes`, heroes(g.leadHeroes))}
      ${row(T`Rally lead ratio`, esc(g.leadRatio))}
      ${row(T`Notes`, esc(g.leadNote))}
      ${row(T`Rally Joiner`, g.joiners.map(j => who(j.id)).join(', '))}
      ${row(T`Top 1–4 joiner heroes`, slots(g.joinerHeroes, g.joinerPriority))}
      ${row(T`Rally joiner ratio`, esc(g.joinerRatio))}
      ${row(T`Inspector`, g.inspector ? who(g.inspector) : '')}
      ${row(T`Group note`, esc(g.note))}
      ${row(esc(g.altLabel || 'PLAN C'), [esc(g.altRatio), slots(g.altHeroes, g.altPriority)].filter(Boolean).join(' · '))}
    </dl>`}</section>`;
    const p = c.plan;
    const words = p ? Object.entries(p.texts || {}) : [];
    const brief = (p && p.brief) || {};
    const body = c.fail ? `<div class="note bad" role="alert">${esc(c.fail)}</div>` : !p ? `<p class="muted">${T`Loading…`}</p>` : `
      <div class="note">${c.now ? T`This is the plan that is saved now.` : S.plan.dirty ? T`You have changes that are not saved. Save them first, or tap Refresh to drop them.` : `${T`Bringing it back saves it for everyone right away. The current plan stays in the Edit log.`}<div class="row" style="margin-top:8px">${btn('planBack', S.busy ? T`Saving…` : T`Bring this version back`, '', 'main')}</div>`}</div>
      ${p.groups.map(groupHtml).join('') || `<p class="muted">${T`Empty`}</p>`}
      ${words.length ? `<section class="pc-group"><h3>${T`Own words`}</h3><p>${words.map(([id, w]) => `${who(id)}: <bdi>${esc(w)}</bdi>`).join(', ')}</p></section>` : ''}
      ${brief.extraLeads || brief.pets || brief.plans ? `<section class="pc-group"><h3>${T`SFC Battle Brief (Extra leads, Pets, Plans)`}</h3><dl>${row(T`Extra leads`, esc(brief.extraLeads || ''))}${row(T`Pets schedule`, esc(brief.pets || ''))}${row(T`Battle plans (Plan A / B / C)`, esc(brief.plans || ''))}</dl></section>` : ''}`;
    window.Popup.show({
      id: 'plan-copy', close: () => { S.planCopy = null; drawCopyPopup(); }, outside: () => true,
      head: `<h2 id="popup-title">${T`Plan saved by ${`<bdi>${esc(c.by)}</bdi>`}`}</h2><span class="muted">${past(c.at)}</span>`,
      body: `<div class="pc">${body}</div>`
    });
  }
  /* Add staff and Edit access, over the Admin page */
  function drawAccessPopup() {
    const ed = S.accessEdit;
    if (!ed || S.view !== 'settings' || !S.staff || !can('manageAdmins')) {
      if (window.Popup.shows('access')) {
        $('popup').classList.remove('wide-edit');
        window.Popup.hide();
      }
      return;
    }
    /* Drawing it anew must not take the keyboard's place */
    const at = document.activeElement;
    const spot = window.Popup.shows('access') && window.Popup.holds(at) ? Object.entries(at.dataset) : [];
    window.Popup.show({
      id: 'access',
      /* What was chosen must not be lost by accident: the cross and Escape ask once, and a tap beside the pop-up does nothing */
      close: () => {
        if (S.busy) return;
        if (!accessChanged(ed) || ed.leave) { acts.closeAccessEdit(); return; }
        ed.leave = true;
        S.about = 'access';
        S.msg = { text: T`These choices are not saved. Close again to drop them.` };
        draw();
        show($('msg'));
      },
      outside: () => !S.busy && !accessChanged(ed),
      head: `<h2 id="popup-title">${ed.isNew ? T`Add staff` : T`Edit access`}</h2>`,
      body: `<div class="acc-pop stack">${S.about === 'access' ? message() : ''}${accessFormHtml(ed, false)}</div>`
    });
    $('popup').classList.add('wide-edit');
    const again = spot.length && $('popup').querySelector(spot.map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join(''));
    if (again) again.focus({ preventScroll: true });
  }
  function drawPlayerPopup() {
    const p = S.playerPick;
    const ap = activePlan();
    if (!p || S.view !== 'plan' || !ap || !S.staff) {
      if (S.playerPick) S.playerPick = null;
      if (window.Popup.shows('player-pick')) {
        if ($('popup')) $('popup').classList.remove('wide-edit');
        window.Popup.hide();
      }
      return;
    }
    const g = ap.groups[p.g];
    if (!g) { S.playerPick = null; drawPlayerPopup(); return; }
    const count = (p.kind === 'lead' ? (g.leads || []) : (g.joiners || [])).length;
    const title = p.kind === 'lead' ? T`Select lead players` : T`Select joiner players`;
    const countText = p.kind === 'joiner' ? T`${count} / 14 selected` : P(count)`{0} selected|{0} selected`;
    const tags = S.planDemo ? [...new Set(planPeople().list.map(m => m.tag))].sort() : allTags();
    const modes = [['', T`All`], ['free', T`Unassigned`], ['avail', T`Available`]];
    window.Popup.show({
      id: 'player-pick', close: () => { S.playerPick = null; drawPlayerPopup(); draw(); }, outside: () => true,
      head: `<h2 id="popup-title"><bdi>${esc(g.name)}</bdi> · ${esc(title)}</h2><span class="muted" id="pp-count">${countText}</span>`,
      body: `<div class="hp-wrap">
        <div class="hp-bar">
          <input data-pfind value="${esc(p.q || '')}" placeholder="${T`Find a player or alliance`}" aria-label="${T`Find a player or alliance`}" autocomplete="off">
          ${tags.length > 1 ? `<select data-ptag aria-label="${T`Alliance`}" style="max-width:150px">${options(tags, p.tag || '', T`All alliances`)}</select>` : ''}
        </div>
        <div class="seg" role="group" aria-label="${T`Show`}">${modes.map(([v, label]) => `<button type="button" data-act="playerFilter" data-v="${esc(v)}" aria-pressed="${(p.only || '') === v}">${esc(label)}</button>`).join('')}</div>
        <div id="pplist">${playerPickerList(p)}</div>
        <div class="row">${btn('closePlayerPick', T`Close`, '', 'main')}</div>
      </div>`
    });
    if ($('popup')) $('popup').classList.add('wide-edit');
  }
  function chatCardsHtml() {
    const CF = window.ChatFormat;
    const ap = activePlan();
    if (!CF || !ap || !S.chatExport) return '';
    const msgs = CF.buildChatMessages(ap, planPeople().byId, { mode: S.chatExport.mode });
    if (!msgs.length) return `<p class="muted">${T`No groups or notes filled in yet.`}</p>`;
    const isDiscord = S.chatExport.target === 'discord';
    return msgs.map((m, idx) => {
      const st = (S.chatExport.copied && S.chatExport.copied[idx]) || {};
      const doneGame = !!st.game;
      const doneDiscord = !!st.discord;
      const done = doneGame || doneDiscord;
      return `<div class="chat-card${done ? ' done' : ''}">
        <div class="chat-head">
          <b><bdi>${esc(m.title)}</bdi></b>
          <div class="chat-meta">
            ${isDiscord
              ? `<span class="chat-pill discord">${T`Discord Markdown`}</span>`
              : `<span class="chat-pill">${m.chars} / 500 · ${m.breaks} / 10</span>${m.wrapped ? `<span class="chat-pill wrap">${T`wide-space wrap`}</span>` : ''}`}
          </div>
        </div>
        <pre class="chat-pre${isDiscord ? ' discord' : ''}">${esc(isDiscord ? (m.discord || m.preview) : m.preview)}</pre>
        <div class="row chat-actions">
          ${btn('copyChatCard', doneGame ? T`Copied for In-Game ✓` : T`Copy for In-Game Message`, `data-v="${idx}"`, doneGame ? 'x' : 'x main')}
          ${btn('copyChatDiscord', doneDiscord ? T`Copied for Discord ✓` : T`Copy for Discord Message`, `data-v="${idx}"`, doneDiscord ? 'x' : 'x chat-discord')}
        </div>
      </div>`;
    }).join('');
  }
  function drawChatPopup() {
    const c = S.chatExport;
    const ap = activePlan();
    if (!c || S.view !== 'plan' || !ap || !S.staff) {
      if (S.chatExport) S.chatExport = null;
      if (window.Popup.shows('chat-export')) {
        if ($('popup')) $('popup').classList.remove('wide-edit');
        window.Popup.hide();
      }
      return;
    }
    window.Popup.show({
      id: 'chat-export', close: () => { S.chatExport = null; drawChatPopup(); }, outside: () => true,
      head: `<h2 id="popup-title">${T`Alliance Chat Messages`}${S.planDemo ? ` · ${T`Demo Mode`}` : ''}</h2><span class="muted">${T`In-game messages fit Whiteout Survival limits (max 500 chars, 10 line breaks). Discord uses Markdown formatting.`}</span>`,
      body: `<div class="chat-wrap">
        <div class="chat-bar">
          <div class="chat-controls">
            <div class="seg" role="group" aria-label="${T`Preview`}">
              <button type="button" data-act="chatTarget" data-v="game" aria-pressed="${c.target !== 'discord'}">${T`In-Game preview`}</button>
              <button type="button" data-act="chatTarget" data-v="discord" aria-pressed="${c.target === 'discord'}">${T`Discord preview`}</button>
            </div>
            <div class="seg" role="group" aria-label="${T`Show`}">
              <button type="button" data-act="chatMode" data-v="group" aria-pressed="${c.mode !== 'pack'}">${T`One message per group`}</button>
              <button type="button" data-act="chatMode" data-v="pack" aria-pressed="${c.mode === 'pack'}">${T`Combine short groups`}</button>
            </div>
          </div>
          ${btn('copyPlan', S.copied === 'plan' ? T`Copied ✓` : T`Copy full plan (Discord)`, '', 'x chat-discord')}
        </div>
        <div class="chat-cards" id="chat-cards">${chatCardsHtml()}</div>
      </div>`
    });
    if ($('popup')) $('popup').classList.add('wide-edit');
  }

  /* ---------- After a reload ----------
     Somebody with a kept sign-in never sees the sign-in form meanwhile: it looked like being signed out, and password managers opened on it.
     The form comes only when the Sheet says that the sign-in has ended. */
  function waking() {
    const { text, resting } = S.wake;
    return `<div class="card waking" aria-busy="${!resting}"><h2>${text && !resting ? T`Trying again…` : T`One moment…`}</h2>
      ${text ? `<div class="note" role="status">${esc(serverSays(text))}</div><div class="row">${btn('wake', T`Try again`, '', 'main')}${btn('leave', T`Sign out`)}</div>` : '<i></i><i></i><i></i><i></i>'}</div>`;
  }
  async function wake() {
    const first = !S.wake;
    const now = { me: S.wake && S.wake.me, text: '', resting: false };
    S.wake = now;
    try {
      now.me = now.me || JSON.parse(localStorage.getItem(SEEN));
      const v = sessionStorage.getItem(SEEN);
      if (v && now.me && first) S.view = v;
    } catch (e) { /* the browser blocks it */ }
    if (now.me && !tabs(now.me).flat().some(([v]) => v === S.view)) S.view = 'time';
    draw();
    for (const pause of [5, 10, 20, 40, 60, 0]) {
      try {
        const out = await ask('me', {});
        if (S.wake !== now) return; // signed out meanwhile, or a newer try
        S.wake = null;
        enter(out);
        const [own, more] = tabs(out.me).map(list => list.some(([v]) => v === S.view));
        start(own || more ? S.view : 'time');
        if (more) {
          if (canPage('plan')) { ensurePlanAssets(); ensureFirebasePlan(); }
          loadStaff();
        } else draw();
        return;
      } catch (e) {
        if (e.code === 'signin' && !S.token) { S.msg = { text: serverSays(e.message) }; draw(); return; }
        if (S.wake !== now) return;
        if (!e.code) console.error(e);
        now.text = e.message;
        now.resting = !pause;
        draw();
        if (pause) await wait(pause * 1000);
        if (S.wake !== now) return;
      }
    }
  }

  /* ---------- Sign in and register ---------- */
  function door() {
    const f = S.form;
    const demoRow = LIVE ? '' : `<div class="card"><h2>Look around</h2><p class="muted">Pick whose view to see.</p><div class="row">${btn('demo', 'Member', 'data-v="900000004"')}${btn('demo', 'Alliance representative', 'data-v="900000002"')}${btn('demo', 'Admin', 'data-v="900000001"', 'main')}</div></div>`;
    const fresh = S.door === 'new';
    /* Real accounts aren't known on the beta page, so it never asks for an Account ID and a password or PIN to sign in. Registering can be tried. */
    if (betaView && !fresh) {
      return `<div class="card"><h2>Test the tracker</h2><p>Your beta login is for this view:</p><div class="row">${btn('demo', betaView[1], `data-v="${betaView[0]}"`, 'main')}</div>
        ${message()}<div class="row">${btn('door', 'Try the registration form', 'data-v="new"', 'link')}</div></div>`;
    }
    if (window.SVS_BETA && !fresh) {
      return `<div class="card"><h2>Choose a view to test</h2><p><b>Your real account doesn't work here.</b> No sign-in is needed. Tap a made-up player:</p>
        <div class="row">${btn('demo', 'Member', 'data-v="900000004"')}${btn('demo', 'Alliance representative', 'data-v="900000002"')}${btn('demo', 'Admin', 'data-v="900000001"', 'main')}</div>
        ${message()}<p class="muted">To change to another view, reload the page.</p>
        <div class="row">${btn('door', 'Try the registration form', 'data-v="new"', 'link')}</div></div>`;
    }
    const long = !fresh && S.long;
    return `${window.SVS_BETA ? '' : demoRow}<div class="card">
      <h2>${fresh ? T`Register for the SvS battle` : T`Sign in`}</h2>
      ${window.SVS_BETA ? `<div class="note"><b>Practice only.</b> Nothing you enter here leaves your device. Don't use your real password or PIN.</div><div class="row">${btn('door', 'Back', 'data-v="in"', 'link')}</div>`
    : seg('door', S.door, [['in', T`I am registered`], ['new', T`First time here`]], T`Sign in or register`)}
      <form data-form="${fresh ? 'register' : 'login'}" class="stack" novalidate>
        ${fresh ? `<p class="muted">${T`Takes about a minute.`}</p>
        ${dropBox('door', f.got ? `<img src="${f.got.url}" alt="">` : `<img src="images/sample-profile.webp" alt="${T`1. Your Chief Profile`}" loading="lazy" decoding="async">`, T`Fill this in for me`, f.got ? `${f.got.filled.length ? `<b>✓ ${T`Filled in: ${f.got.filled.map(k => T(FOUND[k])).join(', ')}.`}</b> ` : ''}${f.got.missing.length ? T`Not found, please type: ${f.got.missing.map(k => T(FOUND[k])).join(', ')}.` : ''}` : T`Take a screenshot of your Chief Profile. Your Account ID, name and tag are filled in below.`, f.reading, f.got ? T`Choose another screenshot` : T`Choose a screenshot`)}
        <div class="or"><span>${T`Or type it in yourself`}</span></div>` : ''}
        <div class="fields">
          ${long ? input('key', T`Your long code`, 'inputmode="numeric" autocomplete="off" maxlength="24" required', T`16 digits`)
    : input('id', T`Account ID`, 'inputmode="numeric" autocomplete="username" maxlength="14" required')}
          ${long ? '' : findId()}
          ${fresh ? `${input('name', T`In-game chief name`, 'dir="auto" maxlength="60" autocomplete="off" required', T`Exactly as in the game. You can copy and paste it.`)}
          ${input('tag', T`Alliance tag`, 'data-caps maxlength="3" autocomplete="off" autocapitalize="characters" required', T`The 3 letters before your name, such as ABC.`)}
          <label class="f">${T`Alliance rank`}${select('rank', RANKS, T`Choose`, T`Alliance rank`)}</label>` : ''}
          ${fresh && S.needCode ? input('code', T`Registration code`, 'data-caps maxlength="12" autocomplete="off" autocapitalize="characters"', T`You find it in your alliance chat.`) : ''}
          ${fresh || long ? '' : secret('pin', T`Password or PIN`, 'autocomplete="current-password"')}
        </div>
        ${fresh ? `<div id="how">${how()}</div>` : ''}
        ${message()}${forgetsNote()}
        <div class="row"><button class="btn main" ${S.busy ? 'disabled' : ''}>${S.busy ? T`One moment…` : fresh ? T`Register` : T`Sign in`}</button>
        ${fresh ? '' : `${btn('long', long ? T`Use my Account ID` : T`Use a long code`, `data-v="${long ? '' : '1'}"`, 'link')}<span class="muted">${T`Lost it? Your alliance representative can reset it.`}</span>`}</div>
        ${fresh ? `<p class="muted">${T`What you enter is kept in a private Google Sheet for planning the SvS battle. Your alliance's representatives and the state admins can see it. You can delete it at any time under Account.`}</p>` : ''}
      </form></div>`;
  }
  const forms = {
    fixName: () => { const f = S.act; if (f) saveName(member(f.id), f.name || ' '); },
    rOwn: () => table.own(),
    rGroupAdd: () => table.groupAdd(),
    rGroupRename: () => table.groupRename(),
    rAddGroupPick: () => table.groupPick(),
    login: () => { S.form.show = false; work(async () => { enter(await (S.long ? ask('loginKey', { key: S.form.key }) : ask('login', { id: clean(S.form.id), pin: S.form.pin }))); start(); }); },
    register: () => {
      const f = S.form;
      withSecret('register', { id: clean(f.id), name: f.name, tag: String(f.tag || '').trim(), rank: f.rank, code: f.code }, () => T`You are registered. Now choose when you can fight.`);
    },
    account: () => work(async () => { const f = S.form; enter(await ask('saveAccount', { name: f.name, tag: String(f.tag).trim(), rank: f.rank })); }, T`Saved.`),
    pin: () => {
      const f = S.form;
      withSecret('changePin', { id: S.data.me.id, old: f.old }, () => T`Changed. Other devices are signed out.`);
    }
  };
  /* What a script from before passwords answers, so that it stays translated until the new one is in the Sheet */
  [K`The Account ID or the PIN is wrong.`, K`Too many wrong PINs. Try again in ${0} minutes, or ask your alliance representative to reset your PIN.`, K`Your current PIN or long code is wrong.`, K`Please choose your own PIN first.`,
    K`This Account ID is already registered. Sign in with your PIN, or ask your alliance representative to reset it.`].forEach(text => text);
  const clean = v => String(v || '').replace(/^\s*ID\s*:?/i, '').replace(/\s/g, '');
  /* Inside another site, such as the Google Site, every browser on an iPhone, Safari and Brave drop what we keep when they
     close (webkit.org/tracking-prevention). Others keep the sign-in, unless they are set to block it. */
  const forgets = (() => {
    try { localStorage.setItem(`${KEY}_test`, '1'); localStorage.removeItem(`${KEY}_test`); } catch (e) { return true; }
    return window.parent !== window && (navigator.vendor === 'Apple Computer, Inc.' || !!navigator.brave);
  })();
  const forgetsNote = () => (!forgets ? '' : `<p class="note">${T`Here, your browser signs you out when it closes, so keep your password, PIN or long code at hand.`}${window.parent === window ? '' : ` <a href="${esc(window.location.origin + window.location.pathname)}" target="_blank" rel="noopener">${T`Open the tracker in its own tab to stay signed in longer.`}</a>`}</p>`);
  /* Four ways to sign in: a password, a random PIN, a PIN of their own, or a long code that works alone. A script from before passwords doesn't know the
     first one. Somebody who isn't signed in yet hears from its plain answer whether it does (knowWays), and who is signed in from every answer. */
  const kindNow = () => { const v = S.form.how || 'password'; return v === 'password' && !S.passwords ? 'random' : v; };
  let waysJob = null;
  function knowWays() {
    if (S.passwords || waysJob) return;
    if (!LIVE) { S.passwords = true; return; }
    const stop = new AbortController();
    const late = setTimeout(() => stop.abort(), 9000);
    waysJob = fetch(window.SVS_BACKEND, { signal: stop.signal }).then(res => res.json()).then(out => { S.passwords = S.passwords || !!out.passwords; }).catch(() => { /* then without */ })
      .then(() => {
        clearTimeout(late);
        waysJob = null;
        /* Only this part is drawn again: somebody may be typing in the boxes above it */
        if (!S.data && $('how')) $('how').innerHTML = how();
      });
  }
  /* For password managers: whose password it is */
  const whose = () => `<input type="text" autocomplete="username" value="${esc(S.data.me.id)}" readonly hidden>`;
  const newPassword = () => `<div class="fields">${secret('pass', T`New password`, 'autocomplete="new-password"', T`At least 8 characters. Three or four words in a row are easy to remember. Don't use the password of your game or email.`)}${secret('pass2', T`New password again`, 'autocomplete="new-password"')}</div>`;
  function how() {
    if (waysJob) return `<div class="stack"><div class="f">${T`How do you want to sign in?`}</div><p class="muted">${T`One moment…`}</p></div>`;
    const v = kindNow();
    return `<div class="stack"><div class="f">${T`How do you want to sign in?`}</div>${seg('how', v, [...(S.passwords ? [['password', T`Password`]] : []), ['random', T`Random PIN`], ['own', T`My own PIN`], ['long', T`Long code`]], T`How do you want to sign in?`)}
      ${v === 'password' ? newPassword()
    : v === 'own' ? `<div class="fields">${secret('pin', T`Choose a PIN`, `${pinFields} autocomplete="new-password"`, T`6 digits that only you know. Don't use a PIN from your bank or phone.`)}${secret('pin2', T`The PIN again`, `${pinFields} autocomplete="new-password"`)}</div>`
    : `<p class="muted">${v === 'long' ? T`A 16-digit code that signs you in alone, without your Account ID. It is the hardest to guess, but too long to remember. You see it in the next step.` : T`We make a 6-digit PIN for you. You see it in the next step, so that you can save it.`}</p>`}</div>`;
  }
  function randomDigits(n) {
    let out = '';
    while (out.length < n) crypto.getRandomValues(new Uint8Array(32)).forEach(b => { if (b < 250 && out.length < n) out += b % 10; });
    return out;
  }
  const easy = p => new Set(p).size < 3 || '01234567890123456789'.includes(p) || '98765432109876543210'.includes(p);
  function withSecret(action, body, said) {
    const f = S.form;
    if (waysJob && !S.data) { waysJob.then(() => withSecret(action, body, said)); return; }
    const kind = kindNow();
    const typed = kind === 'own' || kind === 'password';
    const about = S.data ? 'pin' : '';
    const wrong = kind === 'own' ? f.pin !== f.pin2 && T`The two PINs are not the same.`
      : kind === 'password' && ([...String(f.pass || '').trim()].length < 8 ? T`The password needs at least ${8} characters.` : String(f.pass).trim() !== String(f.pass2 || '').trim() && T`The two passwords are not the same.`);
    f.show = false;
    if (wrong) { S.msg = { text: wrong }; S.about = about; draw(); show($('msg')); return; }
    /* Made here and kept until it is saved, so that a lost answer from the server never loses the PIN or code with it */
    if (!typed && (!f.made || f.made.kind !== kind)) {
      let text = '';
      do text = randomDigits(kind === 'long' ? 16 : 6); while (easy(text));
      f.made = { kind, text };
    }
    const secret = kind === 'long' ? { key: f.made.text } : kind === 'password' ? { password: f.pass } : { pin: kind === 'own' ? f.pin : f.made.text };
    work(async () => {
      let out;
      try { out = await ask(action, { ...body, ...secret, again: f.tried }); } catch (e) {
        f.tried = e.code === 'offline';
        /* The box for the code shows only once the tracker has asked for one */
        if (e.code === 'code' && !S.needCode) { S.needCode = true; throw Object.assign(new Error(K`New players need a registration code. You find it in your alliance chat, or ask your alliance representative.`), { code: 'code' }); }
        throw e;
      }
      const made = typed ? null : { ...f.made, said };
      enter(out);
      S.made = made;
      start(action === 'register' ? undefined : S.view);
      return made ? '' : said();
    }, '', about);
  }
  /* Shown once, after registering or a change */
  function saveIt() {
    const { kind, text } = S.made;
    const long = kind === 'long';
    return `<div class="card"><h2>${long ? T`Save your long code` : T`Save your PIN`}</h2>
      <div class="pin" dir="ltr">${long ? text.match(/\d{4}/g).join(' ') : text}</div>
      <p>${long ? T`You sign in with this code alone.` : T`You sign in with your Account ID and this PIN.`} <b>${T`It is shown only now.`}</b> ${T`Copy it into your notes or take a screenshot, and don't share it.`}</p>
      ${message()}<div class="row">${btn('copyMade', S.copied === 'made' ? T`Copied ✓` : T`Copy`)}${btn('savedMade', T`I have saved it`, '', 'main')}</div>
      ${forgetsNote()}<p class="muted">${T`If you lose it, your alliance representative can reset it.`}</p></div>`;
  }
  const pinFields = 'inputmode="numeric" maxlength="6"';
  function newPin() {
    return `<form data-form="pin" class="card" novalidate><h2>${T`Choose how you sign in`}</h2><p class="muted">${T`You signed in with a PIN from your representative. It works only until you choose your own way to sign in.`}</p>
      ${whose()}<div class="fields">${secret('old', T`The PIN you were given`, pinFields)}</div>${how()}${message()}<div class="row"><button class="btn main">${T`Save`}</button>${btn('leave', T`Sign out`)}</div></form>`;
  }
  /* Fresh forms from what is saved */
  function start(view) {
    S.form = savedForm();
    S.view = view || 'time';
    S.shots = [];
    S.read = new Map();
    S.seen = [];
    S.total = null;
    S.open = '';
    S.setup = '';
  }
  /* The troops in the form: for each type its rows, one for each tier, under a name that stays the same while the row changes */
  const BLANK = () => ({ fc: '', t: '', n: '' });
  const rowId = v => `s${v.t}f${v.fc}`;
  function profileFormOf(m) {
    const c = m.chief || { gear: {}, charms: {} };
    return {
      power: c.power ? C.power(c.power) : '', furnace: c.fc ? `fc${c.fc}` : c.level ? `lv${c.level}` : '',
      gear: Object.fromEntries(C.PIECES.map(p => [p, c.gear[p] || ''])),
      charms: Object.fromEntries(C.PIECES.map(p => [p, [0, 1, 2].map(i => { const n = (c.charms[p] || [])[i]; return n === null || n === undefined ? '' : String(n); })])),
      troops: Object.fromEntries(TROOPS.map(([k]) => { const list = C.troopsOf(m, k).map(v => ({ fc: String(v.fc), t: String(v.t), n: C.countText(v.n) })); return [k, Object.fromEntries((list.length ? list : [BLANK()]).map(v => [rowId(v), v]))]; }))
    };
  }
  function savedForm() {
    const { me, battle } = S.data;
    const a = answerFor(battle);
    return {
      name: me.name, tag: me.tag, rank: me.rank,
      answer: a ? a.answer : '', slots: a ? a.slots.split('') : Array(10).fill('0'), autoHelp: a && a.autoHelp ? a.autoHelp : '',
      ...profileFormOf(me),
      rally: rallyForm(me.rally)
    };
  }
  const editFormOf = m => ({ tag: m.tag, rank: m.rank, ...profileFormOf(m) });
  function startEdit(m) {
    S.edit = { id: m.id, mode: 'auto', form: editFormOf(m), read: new Map(), shots: [], seen: [], total: null, reading: '' };
  }

  /* Is there anything a refresh would lose? When unsure, yes. */
  function unsaved() {
    const f = S.form;
    if (S.wake) return false;
    if (S.busy || table.busy() || came.busy() || (castle && castle.busy()) || S.made || S.shots.length || (S.plan && S.plan.dirty) || (S.act && S.act.pin) || (S.accessEdit && accessChanged(S.accessEdit)) || (S.edit && S.act && S.act.kind === 'edit' && (S.edit.shots.length || JSON.stringify(S.edit.form) !== JSON.stringify(editFormOf(member(S.edit.id))))) || [S.act].some(x => x && x.name !== undefined && S.staff && member(x.id) && x.name !== member(x.id).name) || Object.values(S.notes).some(Boolean)) return true;
    if (!S.data) return Object.entries(f).some(([k, v]) => v && k !== 'how' && k !== 'show');
    const plain = o => JSON.stringify(o).toUpperCase();
    return !!(f.old || f.pin || f.pin2 || f.pass || f.pass2) || Object.entries(savedForm()).some(([k, v]) => plain(v) !== plain(f[k]));
  }

  /* Player-side notification when an admin updated their profile, troops, alliance or rank */
  function adminEditNotice(view) {
    const edit = S.data && S.data.me && S.data.me.adminEdit;
    const diff = edit ? C.adminDiff(edit) : null;
    if (!diff || !diff.fresh.length) return '';
    const onForm = view === 'chief' || view === 'troops' || (view === 'account' && diff.hasAccount);
    return `<section class="card admin-notice" role="region" aria-label="${T`An admin updated your profile`}">
      <div><h3>${T`An admin updated your profile`}</h3>
      <div class="muted">${T`Updated by ${`<b><bdi>${esc(edit.by)}</bdi></b>`}`}${past(edit.at)}</div></div>
      <div class="scroll"><table class="diff"><thead><tr><th>${T`What`}</th><th>${T`Before`}</th><th>${T`Updated to`}</th></tr></thead>
      <tbody>${diff.fresh.map(f => `<tr><th scope="row">${esc(factName(f))}</th><td>${factHtml(f, f.was)}</td><td class="new">${factHtml(f, f.v, f.was)}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted">${onForm ? T`Check whether this looks right. Confirm it below, or correct it on this page.` : T`Check whether this looks right. You can confirm it, or correct it yourself using Auto Mode or Manual Mode.`}</p>
      <div class="row">${btn('ackAdminEdit', T`✓ Looks correct`, '', 'main')}${diff.hasAccount && view !== 'account' ? btn('view', T`My Account`, 'data-v="account"') : ''}${diff.hasChief && view !== 'chief' ? btn('view', T`Update Chief Profile`, 'data-v="chief"') : ''}${diff.hasTroops && view !== 'troops' ? btn('view', T`Update Troops`, 'data-v="troops"') : ''}</div>
    </section>`;
  }

  /* ---------- Battle Time ---------- */
  function time() {
    const f = S.form;
    const { battle, me } = S.data;
    const saved = answerFor(battle);
    const last = S.data.battles.filter(b => b.date < battle && b.answer === 'yes').sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    const on = f.slots.join('');
    /* The date stands above the first half hour of each day, when the battle passes midnight here */
    const newDay = i => (S.local && twoDays(battle) && (!i || dayHere(i) !== dayHere(i - 1)) ? `<div class="daybreak">${esc(dateHere(i))}</div>` : '');
    const half = (title, list) => `<div class="half"><h3>${title}</h3><div class="slots">${list.map(i => `${newDay(i)}<button type="button" class="slot" data-act="slot" data-v="${i}" aria-pressed="${f.answer === 'yes' && f.slots[i] === '1'}"><span>${both(i)[0]}</span><span class="tick"></span><small>${both(i)[1]}</small></button>`).join('')}</div></div>`;
    const savedAh = saved && saved.autoHelp ? saved.autoHelp : '';
    const lastAh = !!(last && last.autoHelp === 'yes');
    const ahText = saved && saved.answer !== 'no' && savedAh ? ` · ${savedAh === 'yes' ? T`Auto-Help: Active` : T`Auto-Help: Not active`}` : '';
    const now = saved ? `${saved.answer === 'yes' ? when(saved.slots) : saved.answer === 'no' ? T`I can't join` : T`I'm not sure yet`}${ahText}` : '';
    const changed = f.answer !== (saved ? saved.answer : '') || (f.answer === 'yes' && on !== saved.slots) || (f.answer !== 'no' && (f.autoHelp || '') !== savedAh);
    const todo = [!me.chief && 'chief', !me.troops && 'troops', RALLY_PAGE && !me.rally && 'rally'].filter(Boolean);
    return `${adminEditNotice('time')}<div class="card"><div><div class="eyebrow">${esc(S.local ? dateHere(0) : longDate(battle))}</div><h2>${T`When can you fight?`}</h2></div>
      <div class="battle">${T`Castle battle: ${when(ALL)}`}</div>
      <p class="muted">${esc(countdown(battle))} ${T`Tap every half hour you can be online.`}</p>
      ${me.check && me.check.result === 'fix' ? `<div class="note bad"><b>${T`${`<bdi>${esc(me.check.by)}</bdi>`} asks you to fix something:`}</b> ${esc(me.check.note)}</div>` : ''}
      <div class="row">${btn('quick', T`Full battle`, 'data-v="1111111111"')}${btn('quick', T`First half`, `data-v="${C.HALVES.first}"`)}${btn('quick', T`Second half`, `data-v="${C.HALVES.second}"`)}${last && last.slots !== on ? btn('quick', T`Same as last battle`, `data-v="${last.slots}"`) : ''}${on.includes('1') && f.answer === 'yes' ? btn('quick', T`Clear`, 'data-v="0000000000"', 'link') : ''}</div>
      ${half(T`First half`, C.SLOTS.filter(i => i < C.FIRST_HALF))}${half(T`Second half`, C.SLOTS.filter(i => i >= C.FIRST_HALF))}
      <div class="row"><span class="muted">${T`Or:`}</span>${btn('answer', T`I can't join`, `data-v="no" aria-pressed="${f.answer === 'no'}"`)}${btn('answer', T`I'm not sure yet`, `data-v="unsure" aria-pressed="${f.answer === 'unsure'}"`)}</div>
      ${f.answer !== 'no' ? `<div class="ah-box"><div class="ah-head"><b>♥ ${T`Ultra Value Monthly Card (Auto-Help)`}</b><span class="pill">${T`Optional`}</span></div>
        <p class="muted">${T`Will your Ultra Value Monthly Card be active on SvS day? Keeps auto-help running for faster alliance healing while you are online.`}</p>
        ${!savedAh && !f.autoHelp && lastAh ? `<p class="ah-hint">${T`Active in your last SvS. Confirm if renewed for this battle.`}</p>` : ''}
        <div class="row">${btn('autoHelp', T`✓ Yes, active on SvS day`, `data-v="yes" aria-pressed="${f.autoHelp === 'yes'}"`)}${btn('autoHelp', T`No, not active`, `data-v="no" aria-pressed="${f.autoHelp === 'no'}"`)}</div></div>` : ''}
      ${message()}
      <div class="row">${btn('saveTime', S.busy ? T`Saving…` : saved ? T`Save my changes` : T`Save my times`, changed && f.answer && (f.answer !== 'yes' || on.includes('1')) ? '' : 'disabled', 'main')}<div class="muted">${now ? T`Saved: ${now}` : T`Not saved yet.`}</div></div></div>
      ${saved && todo.length ? `<div class="card"><h3>${T`You are done. Want to help the planners more?`}</h3><p class="muted">${T`Optional: your gear, charms and troops help them build stronger rallies. You can add them later.`}</p><div class="row">${todo.includes('chief') ? btn('view', T`Add my Chief Profile`, 'data-v="chief"') : ''}${todo.includes('troops') ? btn('view', T`Add my troops`, 'data-v="troops"') : ''}${todo.includes('rally') ? btn('view', T`Rally: heroes and leading`, 'data-v="rally"') : ''}</div></div>` : ''}`;
  }

  /* ---------- Chief Profile and Troops ---------- */
  const modes = kind => seg('mode', S.mode[kind], [['auto', T`Auto Mode`], ['manual', T`Manual Mode`]], T`How to fill this in`);
  /* For browsers and frames that don't let a button look at what was copied */
  const englishOnly = () => (document.documentElement.lang === 'en' ? '' : `<p class="note">${T`Auto Mode reads screenshots of the game in English only. If your game is in another language, use Manual Mode.`}</p>`);
  const typeInstead = () => (document.documentElement.lang === 'en' ? '' : `<p class="note">${T`Screenshots are read in English only. If your game is in another language, fill in the picture by hand.`}</p>`);
  const pasteSpot = () => (S.pasting ? `<div class="pastebox"><div id="pastespot" contenteditable="true" role="textbox" aria-label="${T`Paste your screenshot here`}"></div><p class="muted">${window.matchMedia('(pointer: coarse)').matches ? T`Tap and hold in the box, then choose <b>Paste</b>.` : T`Press <b>Ctrl+V</b>, or <b>⌘V</b> on a Mac.`} ${T`If that doesn't work here, choose the screenshot file instead.`}</p></div>` : '');
  const HOW = {
    chief: [['sample-profile.webp', K`1. Your Chief Profile`, K`Tap your avatar at the top left. Gives your power, Furnace level and Mythic gear.`], ['sample-gear.webp', K`2. Each piece of gear`, K`On your Chief Profile, tap a piece. Take one screenshot for each of the 6 pieces to add its charms.`]],
    troops: [['guide-troops.webp', K`1. Tap your avatar, then Troops`, K`Your avatar is at the top left. The Troops button is at the bottom of your Chief Profile.`], ['sample-troops.webp', K`2. Take one screenshot of the list`, K`Keep the All tab open, not City or Wilderness. If the list is longer than your screen, scroll and take another one.`], ['sample-camp.webp', K`Or: your three troop camps`, K`Open the Infantry, Lancer and Marksman Camp and tap Train. Take one screenshot of each, with your highest troop selected of which you have at least 100,000. A camp shows one tier only.`]],
    rally: [['sample-report.webp', K`Best: a rally you called`, K`Open its battle report and scroll to Stat Bonuses, so that all 12 rows show. Your side is on the left.`], ['sample-overview.webp', K`Or: your Bonus Overview`, K`On your Chief Profile, tap the magnifying glass beside your power. Take one screenshot at the top, then scroll to Troops' Attack and take two or three until Marksman Lethality.`]]
  };
  /* One box for every screenshot: choose it, drop it, or paste it */
  const FOUND = { id: K`Account ID`, name: K`In-game chief name`, tag: K`Alliance tag` };
  function dropBox(kind, picture, title, text, status, choose) {
    const mouse = !window.matchMedia('(pointer: coarse)').matches;
    return `<div class="drop" data-drop="${kind}">${picture}<div class="stack"><h3>${title}</h3><p>${text}</p>
      <div class="row"><label class="btn main">${choose}<input type="file" accept="image/*" ${kind === 'door' ? '' : 'multiple'} data-files="${kind}" hidden></label>${btn('paste', T`Paste`, `data-v="${kind}"`, 'link')}${mouse ? `<span class="muted">${T`Or drag it here, or press Ctrl+V.`}</span>` : ''}</div>${pasteSpot()}
      <p id="reading" role="status">${esc(status || '')}</p><p class="muted">🔒 ${T`Your screenshot stays on your device. We only save the details you confirm.`}</p></div></div>`;
  }
  /* Pictures of the way to the Account ID, with a made-up player */
  const findId = () => `<details class="find"><summary>${T`Where do I find my Account ID?`}</summary><div class="samples">
      <figure><img src="images/guide-avatar.webp" alt="" loading="lazy" decoding="async"><span>${T`1. In the game, tap your avatar at the top left.`}</span></figure>
      <figure><img src="images/guide-id.webp" alt="" loading="lazy" decoding="async"><span>${T`2. Your Account ID is the number after "ID:". The icon beside it copies it.`}</span></figure></div></details>`;
  /* The charms show only in the window of each piece, so six screenshots are needed */
  function pieces(admin) {
    const f = ctx(admin).form;
    const done = p => f.gear[p] !== '' && !f.charms[p].includes('');
    const left = C.PIECES.filter(p => !done(p));
    return `<div class="stack" ${admin ? 'data-epieces' : 'id="pieces"'}><b>${T`Gear windows done: ${C.PIECES.filter(done).length} of 6`}</b><div class="row">${C.PIECES.map(p => `<span class="pill ${done(p) ? 'ok' : 'fix'}">${done(p) ? '✓' : '✗'} ${T(C.PIECE[p].name)}</span>`).join('')}</div>${left.length && left.length < 6 ? `<span>${T`Still to add: ${esc(left.map(p => pieceName(p, f.gear[p], true)).join(', '))}.`}</span>` : ''}</div>`;
  }
  const sideLabel = s => `${s.side === 'left' ? T`Our Bonus Source` : T`Enemy Bonus Source`}${s.raw ? ` (${s.raw})` : ''}`;
  function shotsHtml(list, admin) {
    const pAttr = admin ? 'data-epiece' : 'data-piece';
    const sAttr = admin ? 'data-eside' : 'data-side';
    return list.length ? `<div class="shots">${list.map((s, i) => `<div class="shot"><img src="${s.url}" alt=""><div>${s.html}${s.choices ? `<select ${pAttr}="${i}" aria-label="${T`Which piece is this?`}">${options(s.choices.map(p => [p, T(C.PIECE[p].name)]), '', T`Which piece is this?`)}</select>` : ''}${s.sides && s.sides.length > 1 ? `<select ${sAttr}="${i}" aria-label="${T`Which side is this player?`}">${options(s.sides.map((o, k) => [String(k), sideLabel(o)]), String(s.side))}</select>` : ''}</div></div>`).join('')}</div>` : '';
  }
  const howTo = kind => `<div class="samples">${HOW[kind].map(([src, t, text]) => `<figure><img src="images/${src}" alt="${esc(T(t))}" loading="lazy" decoding="async"><b>${T(t)}</b><span class="muted">${T(text)}</span></figure>`).join('')}</div>`;
  function uploads(kind) {
    return `<div class="card">${englishOnly()}
      ${howTo(kind)}
      ${kind === 'chief' ? pieces() : ''}
      ${dropBox(kind, '', T`Upload your screenshots`, T`Choose one or several. Then check the values below and save.`, S.reading, T`Choose screenshots`)}
      ${shotsHtml(S.shots, false)}</div>`;
  }
  /* What is still empty in the Chief Profile of a form */
  function emptyIn(f) {
    const none = list => list.filter(v => v === '').length;
    const gear = none(C.PIECES.map(p => f.gear[p]));
    const charms = none(C.PIECES.flatMap(p => f.charms[p]));
    return [!f.power && T`City power`, !f.furnace && T`Furnace level`, gear && T`Gear levels: ${gear} of 6`, charms && T`Charms: ${charms} of 18`].filter(Boolean);
  }
  /* Once anything is filled in, the page says what is left. It never blocks saving. */
  function chiefGaps() {
    const f = S.form;
    if (!f.power && !f.furnace && C.PIECES.every(p => f.gear[p] === '' && f.charms[p].every(v => v === ''))) return '';
    const list = emptyIn(f);
    return list.length ? T`Still empty: ${list.join(', ')}. You can save now and add the rest later.` : '';
  }
  function showGaps() {
    const el = $('gaps');
    if (!el) return;
    el.textContent = chiefGaps();
    el.hidden = !el.textContent;
    el.closest('.card').classList.toggle('gaps', !el.hidden);
    if ($('pieces')) $('pieces').outerHTML = pieces();
    paintStage($('main'), S.form);
    showFill($('main'), S.form);
    showSave('chief');
  }
  function showEditGaps() {
    if (!S.edit) return;
    const pBox = document.querySelector('#popup [data-epieces]');
    if (pBox) pBox.outerHTML = pieces(true);
    paintStage($('popup'), S.edit.form);
    showFill($('popup'), S.edit.form);
  }
  const crystalIn = f => +(f.furnace.match(/^fc(\d+)$/) || [])[1];
  /* One level for all charms that are still empty. It never touches one that has a level, and goes away once fewer than two are empty. */
  const canFill = f => C.PIECES.flatMap(p => f.charms[p]).filter(v => v === '').length > 1;
  const showFill = (root, f) => { const el = root && root.querySelector('[data-fill]'); if (el) el.hidden = !canFill(f); };
  function fillCharms(level, admin) {
    const f = ctx(admin).form;
    C.PIECES.forEach(p => { f.charms[p] = f.charms[p].map(v => (v === '' ? level : v)); });
    draw();
  }
  const furnaces = [...Array.from({ length: 10 }, (_, i) => [`fc${10 - i}`, `FC${10 - i}`]), ...Array.from({ length: 30 }, (_, i) => [`lv${30 - i}`, `Lv. ${30 - i}`])];
  function chiefFields(admin) {
    const levels = C.GEAR.slice().reverse().map(g => [g.id, gearLabel(g.id)]);
    const charm = Array.from({ length: 19 }, (_, i) => [String(18 - i), i === 18 ? T`None` : `Lv. ${18 - i}`]);
    const fresh = admin ? new Set() : chiefChanges();
    const pick = (path, box, face) => `<div class="pick${fresh.has(path) ? ' chg' : ''}">${box}<div class="face" data-face="${path}" aria-hidden="true">${face}</div></div>`;
    const middle = `<div class="hub">${pick('furnace', select('furnace', furnaces, T`Choose`, T`Furnace level`, '', admin), furnaceFace(ctx(admin).form, admin))}
        <div class="pick pow">${`<input ${admin ? 'data-ebind' : 'data-bind'}="power" value="${esc(get('power', admin))}" class="${isRead('power', admin) ? 'read' : ''}" data-caps placeholder="512.5M" autocomplete="off" aria-label="${T`City power`}">`}<small aria-hidden="true">${T`City power`}</small></div></div>`;
    return `<p class="muted">${T`Tap a piece or a charm to change its level.`}</p>
      ${stage(middle, p => `${pick(`gear.${p}`, select(`gear.${p}`, levels, T`Gear level`, `${T(C.PIECE[p].name)}: ${T`Gear level`}`, 'lv', admin), pieceFace(p, get(`gear.${p}`, admin)))}
        <div class="ch">${[0, 1, 2].map(i => pick(`charms.${p}.${i}`, select(`charms.${p}.${i}`, charm, T`Charm`, `${T(C.PIECE[p].name)}: ${T`Charm ${i + 1}`}`, '', admin), gem(p, get(`charms.${p}.${i}`, admin)))).join('')}</div>`, 'edit')}
      <label class="f fill" data-fill${canFill(ctx(admin).form) ? '' : ' hidden'}>${T`Set every empty charm to`}<select ${admin ? 'data-efill-charms' : 'data-fill-charms'}>${options(charm, '', T`Choose a level`)}</select></label>`;
  }
  /* What stands in the form and isn't saved, as the names of its boxes. Without a saved profile nothing counts as a change. */
  function chiefChanges() {
    const out = new Set();
    if (!S.data.me.chief) return out;
    const [now, was] = [S.form, savedForm()];
    const power = t => (t.trim() ? C.powerFrom(t) || t.trim() : '');
    if (power(now.power) !== power(was.power)) out.add('power');
    if (now.furnace !== was.furnace) out.add('furnace');
    C.PIECES.forEach(p => {
      if (now.gear[p] !== was.gear[p]) out.add(`gear.${p}`);
      now.charms[p].forEach((v, i) => { if (v !== was.charms[p][i]) out.add(`charms.${p}.${i}`); });
    });
    return out;
  }
  /* The same for the troops. A tier that was taken out is one change, and a row with the saved values again is none. */
  function troopChanges() {
    const out = new Set();
    if (!S.data.me.troops) return out;
    const was = savedForm().troops;
    const count = v => { const n = C.countFrom(v.n); return n === null ? v.n.trim() : n; };
    const key = v => [v.fc, v.t, count(v)].join(' ');
    TROOPS.forEach(([k]) => {
      const left = new Map(Object.entries(was[k]).filter(([, v]) => filled(v)));
      const rows = rowsOf(k).filter(([, v]) => filled(v)).filter(([, v]) => {
        const hit = [...left].find(([, old]) => key(old) === key(v));
        return !hit || !left.delete(hit[0]);
      });
      rows.forEach(([id, v]) => {
        const old = left.get(id) || BLANK();
        left.delete(id);
        ['fc', 't', 'n'].forEach(f => { if (f === 'n' ? count(v) !== count(old) : v[f] !== old[f]) out.add(`troops.${k}.${id}.${f}`); });
      });
      left.forEach((v, id) => out.add(`troops.${k}.${id}`));
    });
    return out;
  }
  const changesIn = part => (part === 'chief' ? chiefChanges() : troopChanges());
  const changeText = (n, part) => (n ? P(n)`Not saved yet: {0} change|Not saved yet: {0} changes` : S.data.me[part] ? T`Everything is saved.` : T`Not saved yet.`);
  /* Only its words and states change while somebody fills in the form: a new button under a finger would lose the tap */
  function showSave(part) {
    const bar = $('savebar');
    if (!bar) return;
    const n = changesIn(part).size;
    bar.classList.toggle('on', n > 0);
    $('savetext').textContent = changeText(n, part);
    bar.querySelector(`[data-act="${PART[part].action}"]`).disabled = S.busy || (!!S.data.me[part] && !n);
    bar.querySelector(`[data-act="${PART[part].undo}"]`).hidden = !n;
  }
  function saveBar(part) {
    const n = changesIn(part).size;
    return `<div id="savebar" class="savebar${n ? ' on' : ''}">${message()}<div class="row">${btn(PART[part].action, S.busy ? T`Saving…` : T(PART[part].save), S.data.me[part] && !n && !S.busy ? 'disabled' : '', 'main')}${btn(PART[part].undo, T`Undo changes`, n ? '' : 'hidden', 'link')}<span id="savetext" class="muted" role="status">${changeText(n, part)}</span></div></div>`;
  }
  /* The top of both pages once something is saved */
  function savedHead(part, title) {
    const { [part]: saved, check } = S.data.me;
    return `<div><h2>${title}</h2><p class="muted">${T`Saved on ${esc(shortDate(saved.at.slice(0, 10)))}.`} ${checkText()}</p></div>
      ${check && check.result === 'fix' ? `<div class="note bad"><b>${T`${`<bdi>${esc(check.by)}</bdi>`} asks you to fix something:`}</b> ${esc(check.note)}</div>` : ''}`;
  }
  /* Somebody new is led through it: how to fill it in, the screenshots, then the picture to check.
     Who comes back finds the saved profile first, ready to be tapped, with the screenshots beside it. */
  function chief() {
    const saved = S.data.me.chief;
    const gaps = chiefGaps();
    const green = S.read.size ? `<p class="muted">${T`Green boxes were read from your screenshots. Please compare them with the game.`}</p>` : '';
    const body = side => `<div class="chief"><div class="stack">${green}${chiefFields(false)}<p id="gaps" class="note" role="status"${gaps ? '' : ' hidden'}>${esc(gaps)}</p></div>${saveBar('chief')}<div class="stack">${side}${ownVersions('chief')}</div></div>`;
    if (!saved) {
      return `${adminEditNotice('chief')}<div class="card"><h2>${T`Chief Profile`}</h2><p class="muted">${T`Optional. Your power, Furnace, Chief Gear and charms. Leave anything empty that you don't know.`}</p>${modes('chief')}</div>
      ${S.mode.chief === 'auto' ? uploads('chief') : ''}
      <div class="card${gaps ? ' gaps' : ''}"><h3>${S.mode.chief === 'auto' ? T`Check and correct` : T`Enter your details`}</h3>${body('')}</div>`;
    }
    return `${adminEditNotice('chief')}<div class="card${gaps ? ' gaps' : ''}">${savedHead('chief', T`Chief Profile`)}
      ${body(`${dropBox('chief', '', T`Upgraded something?`, T`Add new screenshots, or tap what changed in the picture.`, S.reading, T`Choose screenshots`)}
        ${shotsHtml(S.shots, false)}${gaps ? pieces() : ''}
        <details class="find"><summary>${T`How to take the screenshots`}</summary>${englishOnly()}${howTo('chief')}</details>`)}</div>`;
  }
  const checkText = () => { const { check } = S.data.me; return check ? (check.result === 'ok' ? T`Verified by your representative.` : T`Your representative asked for a fix.`) : S.data.me.verified ? T`You changed something after it was verified. Your representative only has to check what is new.` : T`Not checked by your representative yet.`; };
  const typeName = k => TROOPS.find(([t]) => t === k)[1];
  /* ---- The rows of one troop type ---- */
  const filled = v => v.fc !== '' || v.t !== '' || v.n.trim() !== '';
  const rowsOf = (k, admin) => Object.entries(ctx(admin).form.troops[k]);
  let rowsMade = 0;
  /* An empty row is used first, so that none is left between the others */
  function newRow(k, admin) {
    const spare = rowsOf(k, admin).find(([, v]) => !filled(v));
    if (spare) return spare[0];
    rowsMade += 1;
    ctx(admin).form.troops[k][`n${rowsMade}`] = BLANK();
    return `n${rowsMade}`;
  }
  /* The highest tier first. Rows without a tier stand at the end, where they are to be completed. */
  function sortRows(k, admin) {
    ctx(admin).form.troops[k] = Object.fromEntries(rowsOf(k, admin).sort(([, a], [, b]) => (+b.t || 0) - (+a.t || 0) || (+b.fc || 0) - (+a.fc || 0)));
  }
  function dropRow(k, id, admin) {
    const c = ctx(admin);
    delete c.form.troops[k][id];
    c.seen = c.seen.filter(o => o.k !== k || o.id !== id);
    if (!rowsOf(k, admin).length) newRow(k, admin);
  }
  /* Puts every troop that the Troops Preview screenshots showed into the form. What isn't clear stays empty in its row, for the player to fill in, and
     what the player has corrected since stays. Takes out, and gives back, the saved troops that the game doesn't show any more:
     the list has to be complete for that. */
  function useTroops(r, admin, target) {
    const c = ctx(admin);
    c.seen = C.addSeen(c.seen, r.list);
    c.seen.forEach(o => {
      const rows = c.form.troops[o.k];
      const taken = new Set(c.seen.filter(x => x !== o && x.k === o.k).map(x => x.id));
      if (!rows[o.id]) {
        const near = rowsOf(o.k, admin).filter(([id, v]) => !taken.has(id) && o.t !== null && v.t === String(o.t));
        const hit = near.find(([, v]) => v.fc === String(o.fc)) || near[0];
        o.id = hit ? hit[0] : newRow(o.k, admin);
        o.done = {};
      }
      ['fc', 't', 'n'].forEach(f => {
        if (f in o.done && o.done[f] === o[f] && rows[o.id][f] !== '') return;
        const path = `troops.${o.k}.${o.id}.${f}`;
        if (o[f] !== null) put(path, f === 'n' ? C.countText(o[f]) : String(o[f]), admin);
        else if (!isRead(path, admin)) rows[o.id][f] = ''; // a training camp may have shown it
        o.done[f] = o[f];
      });
    });
    const gone = [];
    if (r.total) c.total = r.total;
    const sum = c.seen.reduce((n, o) => n + (o.n || 0), 0);
    const whole = r.total && Math.abs(sum - r.total.n) <= r.total.step && !r.lost && !r.cut && r.list.length < 12 && c.seen.every(o => o.t !== null && o.n !== null);
    const before = profileFormOf(target || S.data.me).troops;
    TROOPS.forEach(([k]) => {
      const seen = new Set(c.seen.filter(o => o.k === k).map(o => o.id));
      /* An entry from before the numbers gives way to the list in any case */
      if (seen.size) rowsOf(k, admin).filter(([id, v]) => filled(v) && !seen.has(id) && (whole || !v.n) && JSON.stringify(v) === JSON.stringify(before[k][id])).forEach(([id, v]) => { gone.push(`${T(typeName(k))} ${troopName(v)}`); dropRow(k, id, admin); });
    });
    TROOPS.forEach(([k]) => sortRows(k, admin));
    return gone;
  }
  /* The game's own sum of all troops, from the last screenshot, beside the sum of the form: a part of a long list may still be missing */
  function sumText(admin) {
    const c = ctx(admin);
    const rows = TROOPS.flatMap(([k]) => rowsOf(k, admin).map(([, v]) => v).filter(filled));
    const list = rows.map(v => C.countFrom(v.n));
    if (!c.total || list.includes(null)) return '';
    const sum = list.reduce((a, b) => a + b, 0);
    return Math.abs(sum - c.total.n) <= c.total.step ? '' : T`The game counts ${C.countShort(c.total.n)} troops in total, your list ${C.countShort(sum)}. Please look whether a tier is missing or there twice.`;
  }
  /* What the form says about one type, as it would be saved. Null in `list` when a row isn't complete. */
  function rowsNow(k, admin) {
    const rows = rowsOf(k, admin).map(([, v]) => v).filter(filled);
    const whole = rows.every(v => v.fc !== '' && v.t !== '' && (!v.n.trim() || C.countFrom(v.n) !== null));
    return { rows, list: whole ? rows.map(v => { const n = C.countFrom(v.n); return { fc: +v.fc, t: +v.t, ...(n === null ? {} : { n }) }; }) : null };
  }
  /* One line under a type with several tiers: which of them counts, and why */
  function countsText(k, admin) {
    const { rows, list } = rowsNow(k, admin);
    if (rows.length < 2 || !list) return '';
    if (!C.counted(list)) return T`Add how many you have of each tier, so that the right one counts.`;
    const main = C.mainTroop({ troops: C.packTroops({ [k]: list }, []) }, k);
    if (main.n >= C.ENOUGH) return T`${troopName(main)} counts: your highest tier with at least 100,000 troops.`;
    return list.some(v => v.n > main.n) ? T`${troopName(main)} counts: T1 to T6 don't count beside T7 or higher.` : T`${troopName(main)} counts: no tier has 100,000 troops yet, so your largest group does.`;
  }
  /* A row that still needs something before it can be saved */
  const rowOpen = (k, v, admin) => filled(v) && (v.fc === '' || v.t === '' || (!v.n.trim() && rowsNow(k, admin).rows.length > 1));
  /* ---- The troops in one picture, as the gear on Chief Profile: the game's portrait of the troop, its sign for the FC level, and the number ----
     images/troops.webp holds the portraits of the camps: T1 to T12 from left to right, infantry, lancer and marksman downward. A place that is still
     empty there shows the drawn portrait that lies under it, in the same frame, so a new portrait needs only the picture. */
  const ARMS = {
    inf: 'M20 4C26 8 31 9 35 9V20C35 28 28 34 20 37C12 34 5 28 5 20V9C9 9 14 8 20 4ZM20 11V30M12 18H28',
    lan: 'M6 34L26 14M35 5L31 18L22 9ZM12 22L18 28M9 25L15 31',
    mrk: 'M10 5C32 7 33 30 35 30M10 5C12 25 33 28 35 30M6 34L30 10M30 10H22M30 10V18M6 34V28M6 34H12'
  };
  const tierBand = t => (t > 10 ? '#C94A48' : t > 8 ? '#E08A2E' : t > 6 ? '#8556C2' : '#6C92C6');
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const troopFace = (k, t) => {
    const arms = `<path class="arms" transform="translate(54 64) scale(2.1)" d="${ARMS[k]}"/>`;
    if (!t) return `<span class="unit none"><svg viewBox="0 0 192 240" aria-hidden="true"><path class="edge" d="M96 16L184 58V182L96 224L8 182V58Z"/>${arms}</svg></span>`;
    return `<span class="unit" style="--t:${t - 1};--k:${TROOPS.findIndex(([x]) => x === k)}"><svg viewBox="0 0 192 240" aria-hidden="true"><path fill="#9DB0DA" d="M96 24L186 66V194L96 232L6 194V66Z"/><path fill="#EAF0FD" d="M96 15L187 56V182L96 222L5 182V56Z"/><path fill="${tierBand(+t)}" d="M96 30L173 66V174L96 208L19 174V66Z"/>${arms}<path fill="#6F84AE" stroke="#EAF0FD" stroke-width="5" d="M96 173L126 204L96 233L66 204Z"/><text x="96" y="215" text-anchor="middle">${ROMAN[t - 1]}</text></svg></span>`;
  };
  const troopLabel = t => (t ? `T${t}${TIER[t] ? ` ${TIER[t]}` : ''}` : '');
  const levelFace = fc => `<span class="lvl">${fcIcon(+fc) || `<svg class="none${fc === '' ? ' gap' : ''}" viewBox="0 0 60 64" aria-hidden="true"><path d="M30 3L56 18V46L30 61L4 46V18Z"/></svg><small>${fc === '' ? 'FC' : T`No FC`}</small>`}</span>`;
  /* The row of the tier that counts, where a type has several */
  function countingRow(k, admin) {
    const { rows, list } = rowsNow(k, admin);
    if (rows.length < 2 || !list || !C.counted(list)) return '';
    const main = C.mainTroop({ troops: C.packTroops({ [k]: list }, []) }, k);
    return (rowsOf(k, admin).find(([, v]) => v.t === String(main.t) && v.fc === String(main.fc)) || [''])[0];
  }
  function troopRows(k, admin) {
    const fcs = Array.from({ length: 11 }, (_, i) => [String(10 - i), i === 10 ? T`No FC` : `FC${10 - i}`]);
    const tiers = Array.from({ length: 12 }, (_, i) => [String(12 - i), tier(12 - i)]);
    const name = T(typeName(k));
    const rows = rowsOf(k, admin);
    const main = countingRow(k, admin);
    const fresh = admin ? new Set() : troopChanges();
    const pick = (path, box, face, cls = '') => `<div class="pick ${cls}${fresh.has(path) ? ' chg' : ''}" data-pick="${path}">${box}${face === undefined ? '' : `<div class="face" data-face="${path}" aria-hidden="true">${face}</div>`}</div>`;
    return `<div class="camp-top"><h3>${name}</h3>${btn(admin ? 'eAddTroop' : 'addTroop', `+ ${T`Add another tier`}`, `data-v="${k}"`, 'link')}</div>${rows.map(([id, v], i) => {
      const at = `troops.${k}.${id}`;
      const label = `${name}${rows.length > 1 ? ` ${i + 1}` : ''}`;
      return `<div class="trow${rowOpen(k, v, admin) ? ' open' : ''}${id === main ? ' main' : ''}" data-row="${k}.${id}">${countsPill()}
        ${pick(`${at}.t`, select(`${at}.t`, tiers, T`Tier`, `${label}: ${T`Tier`}`, '', admin), troopFace(k, v.t))}
        ${pick(`${at}.fc`, select(`${at}.fc`, fcs, T`FC level`, `${label}: ${T`FC level`}`, '', admin), levelFace(v.fc))}
        <div class="num"><b class="tname" aria-hidden="true">${troopLabel(v.t)}</b>${pick(`${at}.n`, `<input ${admin ? 'data-ebind' : 'data-bind'}="${at}.n" value="${esc(v.n)}" class="${isRead(`${at}.n`, admin) ? 'read' : ''}" data-caps inputmode="text" autocomplete="off" placeholder="${T`How many`}" aria-label="${label}: ${T`How many`}">`)}</div>
        ${rows.length > 1 || filled(v) ? `<button type="button" class="btn x" data-act="${admin ? 'eDropTroop' : 'dropTroop'}" data-v="${k}.${id}" aria-label="${T`Remove`}: ${label}">✕</button>` : ''}</div>`;
    }).join('')}<span class="counts" data-counts="${k}" role="status">${countsText(k, admin)}</span>`;
  }
  const troopStage = admin => `<div class="stage edit camps">${TROOPS.map(([k]) => `<section class="camp" data-army="${k}">${troopRows(k, admin)}</section>`).join('')}</div>
      <p class="note" data-sum role="status"${sumText(admin) ? '' : ' hidden'}>${sumText(admin)}</p>`;
  /* After a change in the form, without drawing its boxes anew: the pictures, the tier that counts, and what is not saved yet */
  function troopNotes(k, admin) {
    const root = admin ? $('popup') : $('main');
    if (!root) return;
    const main = countingRow(k, admin);
    rowsOf(k, admin).forEach(([id, v]) => {
      const el = root.querySelector(`[data-row="${k}.${id}"]`);
      if (!el) return;
      el.classList.toggle('open', rowOpen(k, v, admin));
      el.classList.toggle('main', id === main);
      el.querySelector(`[data-face="troops.${k}.${id}.t"]`).innerHTML = troopFace(k, v.t);
      el.querySelector('.tname').textContent = troopLabel(v.t);
      el.querySelector(`[data-face="troops.${k}.${id}.fc"]`).innerHTML = levelFace(v.fc);
    });
    const cEl = root.querySelector(`[data-counts="${k}"]`);
    if (cEl) cEl.textContent = countsText(k, admin);
    const el = root.querySelector('[data-sum]');
    if (el) { el.textContent = sumText(admin); el.hidden = !el.textContent; }
    if (admin || S.view !== 'troops') return;
    const fresh = troopChanges();
    root.querySelectorAll('[data-pick]').forEach(p => p.classList.toggle('chg', fresh.has(p.dataset.pick)));
    showSave('troops');
  }
  /* Laid out as Chief Profile (asked by JP, 2 January 2027): the picture, saving, then the screenshots, with the way to them folded away.
     Somebody new gets the same card. On a phone the screenshots come first then, because the picture is still empty. */
  function troops() {
    const saved = S.data.me.troops;
    const screenshots = `<details class="find"><summary>${T`How to take the screenshots`}</summary>${saved ? typeInstead() : ''}${howTo('troops')}</details>`;
    return `${adminEditNotice('troops')}<div class="card">${saved ? savedHead('troops', T`Troops`) : `<div><h2>${T`Troops`}</h2><p class="muted">${T`Optional. All your troops with their numbers, such as FC10 T11 (Helios). For each type, your highest tier with at least 100,000 troops counts.`}</p></div>`}
      <div class="chief four${saved ? '' : ' new'}"><div class="stack">${S.read.size ? `<p class="muted">${T`Green boxes were read from your screenshots. Please compare them with the game.`}</p>` : ''}
        <p class="muted">${T`Tap a picture to change it, and type how many you have beside it.`}</p>${troopStage(false)}
        <p class="muted">🔒 ${T`How many you have is optional. Only you, your representative and the State Admins can see it.`}</p></div>${saveBar('troops')}<div class="stack">
        ${saved ? dropBox('troops', '', T`Did your troops change?`, T`Add new screenshots, or tap what changed in the picture.`, S.reading, T`Choose screenshots`)
    : `${typeInstead()}${dropBox('troops', '', T`Upload your screenshots`, T`In the game, tap your avatar, then Troops, and take one screenshot of the list. It fills in the picture for you to check.`, S.reading, T`Choose screenshots`)}`}
        ${shotsHtml(S.shots, false)}${screenshots}</div><div class="stack">${ownVersions('troops')}</div></div></div>`;
  }

  /* ---------- Clear, earlier versions and My Progress ----------
     Only with a backend that keeps earlier versions (`versions` in its answer), so that nobody can clear what can't come back. */
  const PART = {
    chief: { action: 'saveChief', undo: 'undoChief', save: K`Save my Chief Profile`, fields: ['power', 'furnace', 'gear', 'charms'], clear: K`Clear my Chief Profile`, sure: K`Clear your saved Chief Profile?`, done: K`Your Chief Profile is cleared.` },
    troops: { action: 'saveTroops', undo: 'undoTroops', save: K`Save my troops`, fields: ['troops'], clear: K`Clear my troops`, sure: K`Clear your saved troops?`, done: K`Your troops are cleared.` }
  };
  /* The boxes of one part as they are saved. Those of the other pages keep what stands in them. */
  function resetPart(part) {
    const fresh = savedForm();
    PART[part].fields.forEach(k => { S.form[k] = fresh[k]; });
    S.read = new Map([...S.read].filter(([path]) => !PART[part].fields.includes(path.split('.')[0])));
    S.shots = [];
    S.seen = [];
    S.total = null;
    S.reading = '';
  }
  async function savePart(part, body) {
    enter(await ask(PART[part].action, body));
    S.staff = null;
    resetPart(part);
  }
  async function loadVersions() {
    const mine = S.data;
    S.vers = 'loading';
    S.versFail = '';
    let vers = null;
    try { const out = await ask('versions', {}); vers = { chief: out.chief, troops: out.troops }; } catch (e) { if (!e.code) console.error(e); if (S.data === mine) S.versFail = serverSays(e.message); }
    if (S.data !== mine) return; // saved or signed out meanwhile
    S.vers = vers;
    draw();
  }
  /* The list, or what to show until it is there */
  function versionsReady() {
    if (S.vers && S.vers !== 'loading') return '';
    if (S.versFail) return `<div class="note bad" role="alert">${esc(S.versFail)}</div><div class="row">${btn('retryVersions', T`Try again`)}</div>`;
    if (!S.vers) loadVersions();
    return `<p class="muted" role="status">${T`Loading…`}</p>`;
  }
  const dirtyPart = part => { const fresh = savedForm(); return PART[part].fields.some(k => JSON.stringify(fresh[k]) !== JSON.stringify(S.form[k])); };
  function ownVersions(part) {
    if (!S.data.versions) return '';
    const p = PART[part];
    const saved = S.data.me[part];
    const open = S.versOpen === part;
    return `${S.setup === `wipe-${part}` ? `<div class="note bad" role="alert"><b>${T(p.sure)}</b> ${T`The planners won't see it any more. You can bring it back under Earlier versions.`}<div class="row" style="margin-top:8px">${btn('wipe', T`Yes, clear it`, `data-v="${part}"`, 'danger')}${btn('keepGroup', T`Cancel`)}</div></div>` : ''}
      ${S.wiped && S.wiped.part === part && !saved ? `<div class="note" role="status"><b>${T(p.done)}</b><div class="row" style="margin-top:8px">${btn('unwipe', T`Undo`, `data-v="${part}"`)}</div></div>` : ''}
      <div class="row spread">${btn('versions', T`Earlier versions`, `data-v="${part}" aria-expanded="${open}"`, 'link')}${saved || dirtyPart(part) ? btn('askWipe', T(p.clear), `data-v="${part}"`, 'link danger') : ''}</div>
      ${open ? versionList(part) : ''}`;
  }
  function versionList(part) {
    const wait = versionsReady();
    if (wait) return wait;
    const all = S.vers[part];
    const now = JSON.stringify(C.packPart(part, S.data.me[part]));
    const list = all.map((x, i) => ({ x, i })).filter(({ x }) => x.v && JSON.stringify(x.v) !== now).reverse()
      .filter(({ x }, k, l) => l.findIndex(o => JSON.stringify(o.x.v) === JSON.stringify(x.v)) === k); // the same values once, with their newest date
    if (!list.length) return `<p class="muted">${T`There is no earlier version yet. One is kept each time you save something new.`}</p>`;
    const row = ({ x, i }) => {
      const m = { [part]: C.unpackPart(part, x) };
      const diff = C.adminDiff({ before: { [part]: S.data.me[part] }, after: m }).fresh;
      const c = m.chief;
      const inside = c ? [c.power && C.power(c.power), c.fc ? fcIcon(c.fc) : c.level && T`Level ${c.level}`, T`Gear levels: ${Object.keys(c.gear).length} of 6`, T`Charms: ${Object.values(c.charms).flat().filter(n => n !== null).length} of 18`].filter(Boolean).map(t => `<span>${t}</span>`).join('') : TROOPS.map(([k, name]) => `<span>${T(name)}: ${troopTag(C.mainTroop(m, k))}</span>`).join('');
      return `<li class="version"><div>${past(x.a)}</div><div class="facts">${inside}</div>${x.w ? `<p class="muted">${T`Updated by ${`<b><bdi>${esc(x.w)}</bdi></b>`}`}</p>` : ''}
        <details><summary>${T`What is different from now`}</summary>${diffTable(diff, T`Now`, T`This version`)}</details>
        <div class="row">${btn('bringBack', T`Bring this back`, `data-v="${part}" data-id="${i}"`)}</div></li>`;
    };
    return `<ul class="versions">${list.map(row).join('')}</ul><p class="muted">${T`Kept are your newest 10, where you started, and the last one before each SvS.`}</p>`;
  }
  const diffTable = (fresh, before, after) => `<div class="scroll"><table class="diff"><thead><tr><th>${T`What`}</th><th>${before}</th><th>${after}</th></tr></thead>
    <tbody>${fresh.map(f => `<tr><th scope="row">${esc(factName(f))}</th><td>${factHtml(f, f.was)}</td><td class="new">${factHtml(f, f.v, f.was)}</td></tr>`).join('')}</tbody></table></div>`;
  const signed = (n, text = String(Math.abs(n))) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${text}`;
  const percent = n => `${(Math.round(Math.abs(n) * 100) / 100).toLocaleString(locale(), { maximumFractionDigits: 2 })}%`;
  function progress() {
    const head = `<h2>${T`My Progress`}</h2><p class="muted">${T`What you upgrade from one SvS to the next, from what you save under Chief Profile and Troops. Other players can't see this page.`}</p>`;
    const wait = versionsReady();
    if (wait) return `<div class="card">${head}${wait}</div>`;
    const p = C.progress(S.vers);
    const links = `<div class="row">${btn('view', T`Update Chief Profile`, 'data-v="chief"')}${btn('view', T`Update Troops`, 'data-v="troops"')}</div>`;
    if (!p) return `<div class="card">${head}<p>${T`Nothing is saved yet. Your first save is your starting point.`}</p>${links}</div>`;
    const { now, gains } = p;
    const c = now.chief;
    const day = iso => esc(shortDate(iso.slice(0, 10)));
    const tile = (value, label, more) => `<div class="tile"><b>${value}</b><span>${label}</span>${more ? `<div class="muted">${more}</div>` : ''}</div>`;
    const tiles = c ? `<div class="tiles">${c.power ? tile(`<bdi>${C.power(c.power)}</bdi>`, T`City power`, gains.power ? `<bdi>${signed(gains.power, C.power(Math.abs(gains.power)))}</bdi>` : '') : ''}
      ${tile(`<bdi>${signed(gains.gear)}</bdi>`, T`Gear levels gained`, gains.gear ? `${T`Attack and Defense`}: <bdi>${signed(gains.gearPct, percent(gains.gearPct))}</bdi>` : '')}
      ${tile(`<bdi>${signed(gains.charms)}</bdi>`, T`Charm levels gained`, gains.charms ? `${T`Lethality and Health`}: <bdi>${signed(gains.charmPct, percent(gains.charmPct))}</bdi>` : '')}</div>${gains.gear || gains.charms ? `<p class="muted">${T`Each star and each T counts as one gear level. The percentages are the average of your three troop types.`}</p>` : ''}` : '';
    /* The latest one is open. The older ones show their sums, and the rest on a tap. */
    const round = (x, open) => {
      const sums = [x.gains.power && `${T`City power`}: <bdi>${signed(x.gains.power, C.power(Math.abs(x.gains.power)))}</bdi>`, x.gains.gear && `${T`Gear levels gained`}: <bdi>${signed(x.gains.gear)}</bdi>`, x.gains.charms && `${T`Charm levels gained`}: <bdi>${signed(x.gains.charms)}</bdi>`].filter(Boolean);
      const head_ = `<h3>${T`SvS on ${esc(shortDate(x.date))}`}</h3>${sums.length ? `<div class="facts">${sums.map(t => `<span>${t}</span>`).join('')}</div>` : ''}`;
      return `<section class="card round" data-round="${x.date}">${!x.fresh.length ? `${head_}<p class="muted">${T`No change was saved for this SvS.`}</p>` : `<details ${open ? 'open' : ''}><summary>${head_}</summary>${diffTable(x.fresh, T`Before`, T`After`)}</details>`}</section>`;
    };
    const moved = p.rounds.filter(x => x.fresh.length);
    const best = moved.length > 1 ? moved.map(x => [x, x.gains.gear + x.gains.charms]).sort((a, b) => b[1] - a[1])[0] : null;
    return `<div class="card">${head}<h3>${T`Since ${day(p.since)}`}</h3>${tiles}
      ${p.fresh.length ? '' : `<p class="note">${T`Your starting point is saved. After you upgrade, save your Chief Profile and Troops again, and the difference shows here.`}</p>`}
      ${best && best[1] > 0 ? `<p>${T`Your biggest step in gear and charms: the SvS on ${esc(shortDate(best[0].date))}.`}</p>` : ''}${links}</div>
${standing(now)}
      ${moved.length ? p.rounds.slice().reverse().map((x, i) => round(x, i === 0)).join('') : ''}`;
  }
  /* How gear and charms stand against each other, to see what is behind */
  function standing(now) {
    const b = C.balance(now);
    const all = b && b.gear && b.charms;
    const names = list => esc(list.map(p => T(C.PIECE[p].name)).join(', '));
    const low = k => { const v = b.types.map(t => t[k]); const min = Math.min(...v); return n => n === min && Math.max(...v) > min; };
    const cell = (t, k) => (t[k] === null ? '–' : `<bdi>${percent(t[k])}</bdi>${low(k)(t[k]) ? ` <span class="pill again">${T`Lowest`}</span>` : ''}`);
    return `<section class="card" id="standing"><h3>${T`Where your gear and charms stand`}</h3>${b ? `<div class="scroll"><table class="stand"><thead><tr><th>${T`Troops`}</th><th>${T`Attack and Defense`}</th><th>${T`Lethality and Health`}</th></tr></thead><tbody>${b.types.map(t => `<tr><th scope="row">${T(typeName(t.k))}</th><td>${cell(t, 'gear')}</td><td>${cell(t, 'charms')}</td></tr>`).join('')}</tbody></table></div>
      <ul>${b.gear ? `<li>${b.gear.behind ? P(b.gear.behind, names(b.gear.low))`Lowest gear: {1}. {0} level behind your best piece.|Lowest gear: {1}. {0} levels behind your best piece.` : T`All six pieces are at the same level.`}</li>` : ''}${b.charms ? `<li>${b.charms.top > b.charms.level ? T`Lowest charms: level ${b.charms.level}, on ${names(b.charms.low)}.` : T`All 18 charms are at level ${b.charms.level}.`}</li>` : ''}</ul>
      <p class="muted">${T`From your Chief Gear and charms alone, without heroes, research and pets.`}</p>` : ''}${all ? '' : `<p class="muted">${T`Add all six gear levels and all 18 charms to compare everything.`}</p>`}</section>`;
  }
  /* ---------- Rally: joiner heroes for everyone, more for those who can lead ---------- */
  const STAT_NAMES = [['Atk', K`Attack`], ['Def', K`Defense`], ['Let', K`Lethality`], ['Hea', K`Health`]];
  const TYPE_NAMES = [['all', K`Troops`], ...TROOPS];
  const POWER_NAMES = [['hero', K`Hero Power`], ['gear', K`Chief Gear Power`], ['pet', K`Pet Power`], ['tech', K`Tech Power`]];
  const chips = (act, list, on) => `<div class="chips">${list.map(h => `<button type="button" class="chip" data-act="${act}" data-v="${h}" aria-pressed="${on(h)}">${C.HEROES[h]}</button>`).join('')}</div>`;
  const statTable = (part, types) => `<div class="stats" style="--n:${types.length}"><span></span>${types.map(([, t]) => `<b>${T(t)}</b>`).join('')}${STAT_NAMES.map(([s, name]) => `<b>${T(name)}</b>${types.map(([k, t]) => `<input data-bind="rally.${part}.${k}${s}" value="${esc(get(`rally.${part}.${k}${s}`))}" class="${isRead(`rally.${part}.${k}${s}`) ? 'read' : ''}" inputmode="decimal" autocomplete="off" placeholder="%" aria-label="${T(t)}, ${T(name)}, %">`).join('')}`).join('')}</div>`;
  function rally() {
    const r = S.form.rally;
    const saved = S.data.me.rally;
    const leads = r.wants === 'lead';
    const filled = o => Object.values(o).filter(v => v !== '').length;
    return `<div class="card"><h2>${T`Rally`}</h2><p class="muted">${T`Optional. It helps the planners put strong rallies together.`}</p>
      <h3>${T`Heroes for joining a rally`}</h3><p class="muted">${T`Tap the heroes whose first skill you have at level 5. When you join, only the first skill of your first hero can count.`}</p>${chips('joiner', C.JOINER_HEROES, h => r.joiners.includes(h))}
      <h3>${T`Can you lead rallies?`}</h3>${seg('wants', r.wants, [['lead', T`Yes, I can lead`], ['join', T`I prefer to join`]], T`Can you lead rallies?`)}
      ${leads ? `<p class="muted">${T`Then please add what you can below. The more there is, the fairer the comparison. The state planners make the choice.`}</p>` : ''}
      ${leads ? '' : `${message()}${saveRow()}`}</div>
      ${leads ? `<div class="card"><h3>${T`Your bonuses`}</h3>${modes('rally')}</div>${S.mode.rally === 'auto' ? uploads('rally') : ''}
      <div class="card">${S.read.size ? `<p class="muted">${T`Green boxes were read from your screenshots. Please compare them with the game.`}</p>` : ''}
        <details ${filled(r.report) || S.mode.rally === 'manual' ? 'open' : ''}><summary>${T`From a battle report: Stat Bonuses`} (${filled(r.report)}/12)</summary><p class="muted">${T`Best: a recent rally <b>you called</b>. Use the numbers on your side, on the left. Temporary buffs may be included.`}</p>${statTable('report', TROOPS)}</details>
        <details ${filled(r.stats) || S.mode.rally === 'manual' ? 'open' : ''}><summary>${T`From your Bonus Overview`} (${filled(r.stats)}/16)</summary><p class="muted">${T`Used when you have no report.`}</p>${statTable('stats', TYPE_NAMES)}
        <h3 style="margin-top:12px">${T`Powers`}</h3><p class="muted">${T`In a garrison, the game uses the bonuses of the chief with the highest total. These help to foresee who that is.`}</p><div class="fields">${POWER_NAMES.map(([k, t]) => input(`rally.powers.${k}`, T(t), 'data-caps autocomplete="off" placeholder="60.9M"')).join('')}</div></details></div>
      <div class="card"><h3>${T`Your heroes for leading`}</h3><p class="muted">${T`Tap the ones you can use, then add their stars and Widget level.`}</p>${chips('leadHero', C.LEAD_HEROES, h => h in r.heroes)}
        ${Object.keys(r.heroes).map(h => `<div class="trow"><span>${C.HEROES[h]}</span>${select(`rally.heroes.${h}.stars`, [5, 4, 3, 2, 1, 0].map(n => [String(n), `${n} ★`]), T`Stars`, `${C.HEROES[h]}: ${T`Stars`}`)}${select(`rally.heroes.${h}.widget`, Array.from({ length: 11 }, (_, i) => [String(10 - i), i === 10 ? T`No Widget` : T`Widget ${10 - i}`]), T`Widget`, `${C.HEROES[h]}: ${T`Widget`}`)}</div>`).join('')}
        ${input('rally.other', T`Other heroes, or anything the planners should know`, 'data-caps maxlength="120" autocomplete="off"')}
        ${message()}${saveRow()}</div>` : ''}`;
    function saveRow() { return `<div class="row">${btn('saveRally', S.busy ? T`Saving…` : T`Save`, '', 'main')}<span class="muted">${saved ? T`Saved on ${esc(shortDate(saved.at.slice(0, 10)))}.` : T`Not saved yet.`}</span></div>`; }
  }
  function rallyForm(r) {
    const o = r || {};
    const text = v => (v === undefined || v === null ? '' : String(v));
    const both = (types, from) => Object.fromEntries(types.flatMap(([t]) => STAT_NAMES.map(([s]) => [t + s, text((from || {})[t + s])])));
    return {
      wants: o.wants || '', joiners: (o.joiners || []).slice(), other: o.other || '', deploy: text((o.stats || {}).deploy),
      heroes: Object.fromEntries(Object.entries(o.heroes || {}).filter(([h]) => C.HEROES[h]).map(([h, v]) => [h, { stars: text(v.stars), widget: text(v.widget) }])),
      stats: both(TYPE_NAMES, o.stats), report: both(TROOPS, o.report),
      powers: Object.fromEntries(POWER_NAMES.map(([k]) => [k, (o.powers || {})[k] ? C.power(o.powers[k]) : '']))
    };
  }
  /* The form as the Sheet keeps it, or the name of the first box that isn't clear */
  function rallyBody() {
    const f = S.form.rally;
    const out = { wants: f.wants, joiners: f.joiners, other: f.other, heroes: {}, stats: {}, report: {}, powers: {}, from: from(['rally'], S.data.me.rally) };
    let bad = '';
    ['stats', 'report'].forEach(part => Object.entries(f[part]).forEach(([k, v]) => {
      if (v === '') return;
      const t = v.replace(/[%+\s]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.');
      if (/^\d{1,5}(\.\d{1,2})?$/.test(t)) out[part][k] = +t; else bad = bad || `${T(TYPE_NAMES.find(([x]) => x === k.slice(0, 3))[1])}, ${T(STAT_NAMES.find(([x]) => x === k.slice(3))[1])}`;
    }));
    POWER_NAMES.forEach(([k, t]) => { if (f.powers[k] === '') return; const v = C.powerFrom(f.powers[k]); if (v === null) bad = bad || T(t); else out.powers[k] = v; });
    if (f.deploy) out.stats.deploy = +f.deploy;
    Object.entries(f.heroes).forEach(([h, v]) => { out.heroes[h] = { stars: v.stars === '' ? null : +v.stars, widget: v.widget === '' ? null : +v.widget }; });
    return { out, bad };
  }

  /* An unusual city power is saved only at the second try, so that a lost point (612.4M as 6.1B) is noticed */
  let sure = '';
  function askPower(power, saved, id) {
    const key = `${id} ${power}`;
    if (sure === key || power === saved || !C.powerOdd(power, saved)) return '';
    sure = key;
    return T`The city power ${C.power(power)} looks unusual. If it is right, save again. If not, please correct it first.`;
  }

  /* Where the filled boxes of one page come from. A box left as it was saved counts as it did then. */
  const leaves = (v, path) => (v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => leaves(x, `${path}.${k}`)) : [path]);
  function from(parts, saved, admin, target) {
    const before = profileFormOf(target || S.data.me);
    const ways = new Set(parts.flatMap(p => leaves(get(p, admin), p)).filter(path => get(path, admin)).map(path => (isRead(path, admin) ? 'auto' : saved && get(path, admin) === getAt(before, path) ? saved.from : 'manual')));
    return ways.size === 1 ? [...ways][0] : ways.size ? 'mixed' : 'manual';
  }

  /* ---------- Reading screenshots ---------- */
  let reader = null;
  let plainReader = null; // the text reader alone, for the pictures of Live Battle
  const script = src => new Promise((done, bad) => { const s = document.createElement('script'); s.src = src; s.onload = done; s.onerror = () => bad(new Error('load')); document.head.appendChild(s); });
  function loadReader() {
    if (!reader) {
      reader = (async () => {
        await Promise.all([script(lazyUrl('poll-reader.js')), script('vendor/tesseract/tesseract.min.js')]);
        await script(lazyUrl('screens.js'));
        const ref = window.PollReader.prepare(await (await fetch('data/poll-digits.json')).json());
        const base = new URL('vendor/tesseract/', document.baseURI).href;
        const worker = await window.Tesseract.createWorker('eng', 1, { workerPath: `${base}worker.min.js`, corePath: base, langPath: base, workerBlobURL: false, cacheMethod: 'none' });
        const ocr = async (img, o) => {
          await worker.setParameters({ tessedit_pageseg_mode: { line: '7', char: '10' }[o.mode] || '11', tessedit_char_whitelist: o.chars || '' });
          const c = document.createElement('canvas');
          c.width = img.width;
          c.height = img.height;
          c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
          const r = await worker.recognize(c, {}, { text: true, blocks: !o.mode });
          const lines = (r.data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines));
          const part = o => ({ text: o.text.trim(), sure: o.confidence, ...o.bbox });
          return { text: r.data.text.trim(), lines: lines.map(part), words: lines.flatMap(l => l.words.map(part)) };
        };
        plainReader = ocr;
        return img => window.Screens.read(img, ocr, ref);
      })();
      reader.catch(() => { reader = null; });
    }
    return reader;
  }
  async function pixels(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    /* A wide picture is a whole desktop, with the game in a part of it */
    const k = Math.min(1, (img.naturalWidth > img.naturalHeight ? 2600 : 1290) / img.naturalWidth);
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, c.width, c.height);
    return { url, img: x.getImageData(0, 0, c.width, c.height) };
  }
  const say = (text, admin) => {
    if (admin && S.edit) S.edit.reading = text; else S.reading = text;
    const el = document.querySelector('#popup:not([hidden]) #reading, #reading');
    if (el) el.textContent = text;
  };
  async function readFiles(files, kind) {
    if (S.readingNow || !files.length) return;
    const admin = kind === 'admin';
    if (admin && !S.edit) return;
    S.readingNow = true;
    let done = 0;
    try {
      say(T`Getting the reader ready. The first time takes a few seconds…`, admin);
      const read = await loadReader();
      for (const file of files) {
        if (admin && !S.edit) break;
        say(T`Reading screenshot ${done + 1} of ${files.length}…`, admin);
        await wait(20);
        let shot = { url: '', html: '' };
        try {
          const p = await pixels(file);
          shot.url = p.url;
          const r = await read(p.img);
          if (kind === 'door') fillDoor(r, p.url);
          else shot = { ...shot, ...take(r, admin, admin ? member(S.edit.id) : S.data.me) };
        } catch (e) { console.error(e); shot.html = T`<b>This file could not be opened.</b> Please choose a screenshot (PNG or JPEG).`; if (kind === 'door') S.form.reading = T`This file could not be opened. Please type your details.`; }
        done += 1;
        if (kind !== 'door') {
          if (admin && S.edit) { S.edit.shots.push(shot); draw(); }
          else if (!admin) { S.shots.push(shot); if (S.data) draw(); }
        }
      }
      say(kind === 'door' ? S.form.reading : T`Screenshots read: ${done}. Please check the values below, then save.`, admin);
    } catch (e) {
      console.error(e);
      say(T`The reader could not be loaded. Check your connection, or use Manual Mode.`, admin);
    }
    S.readingNow = false;
    draw();
  }
  const NO_PICTURE = K`No copied screenshot was found. Copy the picture itself first, then paste again.`;
  async function pasteFrom(kind) {
    if (S.readingNow) return;
    const admin = kind === 'admin';
    let items = null;
    try { items = await navigator.clipboard.read(); } catch (e) { items = null; }
    if (!items) {
      S.pasting = true;
      draw();
      $('pastespot').focus({ preventScroll: true });
      show($('pastespot'));
      return;
    }
    const files = [];
    for (const item of items) {
      const type = item.types.find(t => t.startsWith('image/'));
      if (type) files.push(await item.getType(type));
    }
    if (files.length) { S.pasting = false; readFiles(files, kind); } else say(T(NO_PICTURE), admin);
  }
  /* Ctrl+V anywhere on a page that takes screenshots. Pasting text into a box stays as it is. */
  function pasted(e) {
    const upload = document.querySelector('#popup:not([hidden]) [data-files], [data-files]');
    const spot = e.target.closest && e.target.closest('#pastespot');
    if (!upload || !e.clipboardData) return;
    const files = [...e.clipboardData.files].filter(f => f.type.startsWith('image/'));
    const typing = !spot && e.target.closest && e.target.closest('input, textarea');
    if (typing && (!files.length || e.clipboardData.types.includes('text/plain'))) return;
    if (!files.length && !spot) return;
    e.preventDefault();
    if (S.readingNow) return;
    if (files.length) { S.pasting = false; if (spot) spot.closest('.pastebox').remove(); readFiles(files, upload.dataset.files); } else say(T(NO_PICTURE), upload.dataset.files === 'admin');
  }
  const put = (path, value, admin) => {
    const c = ctx(admin);
    const keys = path.split('.');
    const last = keys.pop();
    keys.reduce((o, k) => o[k], c.form)[last] = value;
    c.read.set(path, value);
  };
  function fillDoor(r, url) {
    if (S.form.got) URL.revokeObjectURL(S.form.got.url);
    S.form.got = null;
    if (r.kind !== 'profile') { S.form.reading = T`This does not look like your Chief Profile. Please type your details.`; return; }
    ['id', 'name', 'tag'].forEach(k => { if (r[k]) put(k, r[k]); });
    S.form.got = { url, filled: ['id', 'name', 'tag'].filter(k => r[k]), missing: ['id', 'name', 'tag'].filter(k => !r[k]) };
    S.form.reading = T`Please check every green box. Decorated letters in names are often misread.`;
  }
  const sentences = (...list) => list.filter(Boolean).join(' ');
  function pickSide(sides, target) {
    if (!sides || !sides.length) return 0;
    const score = s => {
      const names = [target.name, C.ownName(target)].filter(Boolean);
      const best = Math.max(0, ...names.map(n => Math.max(C.likeness(s.name, n), C.likeness(s.raw, n))));
      const tag = s.tag && target.tag && s.tag.toUpperCase() === target.tag.toUpperCase() ? 0.2 : 0;
      return best + tag + (Object.keys(s.gear).length ? 0.01 : 0);
    };
    const scores = sides.map(score);
    return scores[1] > scores[0] && scores[1] >= 0.5 ? 1 : Object.keys(sides[0].gear).length ? 0 : 1;
  }
  function useComparison(r, idx, admin) {
    const chosen = r.sides[idx] || r.sides[0];
    const f = ctx(admin).form;
    if (admin && chosen.tag && /^[A-Za-z0-9]{3}$/.test(chosen.tag)) put('tag', chosen.tag, true);
    Object.entries(chosen.gear).forEach(([p, g]) => put(`gear.${p}`, g, admin));
    const n = Object.keys(chosen.gear).length;
    return sentences(`<b>${T`Chief Gear Comparison`}.</b>`, T`Using ${esc(sideLabel(chosen))}.`, n ? T`Read: ${esc(`${T`Gear level`} ${n}/6`)}.` : T`Nothing could be read clearly.`, C.PIECES.some(p => f.charms[p].includes('')) && T`Charm levels are not on this screen. In the game, tap each of the 6 pieces and add a screenshot of each.`, !admin && S.view !== 'chief' && T`You find it under ${T`Chief Profile`}, where you can save it.`);
  }
  /* Puts what one screenshot shows into the form, and says so */
  function take(r, admin = false, target = S.data.me) {
    const c = ctx(admin);
    if (['power', 'bonus', 'report'].includes(r.kind) && (!RALLY_PAGE || admin)) return { html: T`<b>Not needed.</b> Please use the screens shown above.` };
    if (r.kind === 'power') return { html: T`<b>The Power list.</b> Not needed. Please use the Bonus Overview behind it, which shows the same powers and more.` };
    if (r.kind === 'bonus' || r.kind === 'report') {
      const report = r.kind === 'report';
      Object.entries(report ? r.report : r.stats).forEach(([k, v]) => { if (k === 'deploy') S.form.rally.deploy = String(v); else put(`rally.${report ? 'report' : 'stats'}.${k}`, v.toFixed(report ? 1 : 2)); });
      Object.entries(r.powers || {}).forEach(([k, v]) => put(`rally.powers.${k}`, C.power(v)));
      const n = Object.keys(report ? r.report : r.stats).length + Object.keys(r.powers || {}).length;
      return { html: sentences(`<b>${report ? T`Battle report` : T`Bonus Overview`}.</b>`, T`Values read: ${n}.`, r.unclear && T`Not clear, please type: ${r.unclear}.`, report && `<b>${T`Only use this if you called this rally.`}</b>`, S.view !== 'rally' && T`You find it under ${T`Rally`}, where you can save it.`) };
    }
    if (r.kind === 'comparison') {
      const idx = pickSide(r.sides, target);
      return { html: useComparison(r, idx, admin), sides: r.sides, side: idx, wait: r };
    }
    if (r.kind === 'profile') {
      if (r.id && r.id !== target.id) return { html: admin ? T`<b>Not used.</b> This Chief Profile has Account ID ${esc(r.id)}, not ${esc(target.id)}.` : T`<b>Not used.</b> This Chief Profile has Account ID ${esc(r.id)}, but you are signed in as ${esc(target.id)}.` };
      const got = [];
      if (admin && r.tag && /^[A-Za-z0-9]{3}$/.test(r.tag)) { put('tag', r.tag, true); got.push(`${T`Alliance`} ${esc(r.tag)}`); }
      if (r.power) { put('power', C.power(r.power), admin); got.push(`${T`City power`} ${esc(C.power(r.power))}`); }
      if (r.fc || r.level) { put('furnace', r.fc ? `fc${r.fc}` : `lv${r.level}`, admin); got.push(`${T`Furnace level`} ${r.fc ? fcIcon(r.fc) : esc(r.level)}`); }
      Object.entries(r.gear).forEach(([p, g]) => put(`gear.${p}`, g, admin));
      const n = Object.keys(r.gear).length;
      if (n) got.push(`${T`Gear level`} ${n}/6`);
      /* A piece that wasn't read keeps the level from before in the form, so it is named */
      const dim = C.PIECES.filter(p => !r.gear[p]).map(p => pieceName(p));
      if (!r.power || C.powerOdd(r.power, target.chief && target.chief.power)) dim.unshift(T`City power`);
      return { html: sentences(`<b>${T`Chief Profile`}.</b>`, got.length ? T`Read: ${got.join(', ')}.` : T`Nothing could be read clearly.`, dim.length && T`Not everything is clear. Please check: ${dim.join(', ')}.`, C.PIECES.some(p => c.form.charms[p].includes('')) ? T`Charm levels are not on this screen. In the game, tap each of the 6 pieces and add a screenshot of each.` : n < 6 && T`For the other pieces, tap each one in the game and add a screenshot.`) };
    }
    if (r.kind === 'gear') {
      if (!r.piece) return { html: `<b>${T`A piece of gear`}.</b> `, choices: r.choices, wait: r };
      return { html: useGear(r, r.piece, admin), piece: r.piece };
    }
    if (r.kind === 'troops') {
      const title = r.source === 'scout' ? `<b>${T`Scout Report`}.</b>` : `<b>Troops Preview.</b>`;
      if (r.tab === 'city' || r.tab === 'wild') return { html: `${title} ${T`Not used: this is the ${r.tab === 'city' ? 'City' : 'Wilderness'} tab, which shows only a part of your troops. Please open the All tab.`}` };
      const lost = r.lost ? T`Troops that could not be read: ${r.lost}. Please add them by hand.` : '';
      if (!r.list.length) return { html: sentences(title, T`Nothing could be read clearly.`, lost) };
      const gone = useTroops(r, admin, target);
      const sayRow = v => `${T(typeName(v.k))} ${v.fc ? fcIcon(v.fc) : ''} ${v.t ? tier(v.t) : ''}${v.n === null ? '' : ` · ${C.countText(v.n)}`}`;
      const dim = r.list.filter(v => !v.t || v.fc === null || v.n === null).map(v => T(typeName(v.k)));
      return { html: sentences(title, r.list.map(sayRow).join(', ') + '.', dim.length && T`Not everything is clear. Please check: ${[...new Set(dim)].join(', ')}.`, lost, (r.cut || r.list.length > 11) && T`If the list goes on, scroll down in the game and add another screenshot.`, gone.length && T`Taken out of the form, because the game doesn't show them any more: ${gone.join(', ')}.`, !admin && S.view !== 'troops' && T`You find it under ${T`Troops`}, where you can save it.`) };
    }
    if (r.kind === 'camp') {
      const name = T(TROOPS.find(([k]) => k === r.troop)[1]);
      /* The camp shows one troop. It gets the row of its tier. A lone row without a number gives way, as an entry from before the numbers. */
      const k = r.troop;
      const now = rowsOf(k, admin).filter(([, v]) => filled(v));
      const hit = now.find(([, v]) => v.t === String(r.t)) || (now.length === 1 && (!r.t || !now[0][1].n.trim()) && now[0]);
      const at = `troops.${k}.${hit ? hit[0] : newRow(k, admin)}`;
      /* The All tab of Troops Preview counts every troop, so its number stays */
      if (r.n && !c.seen.some(v => v.k === k && v.t === r.t && v.n !== null)) put(`${at}.n`, C.countText(r.n), admin);
      if (r.fc) put(`${at}.fc`, String(r.fc), admin);
      if (r.t) put(`${at}.t`, String(r.t), admin);
      sortRows(k, admin);
      const got = [r.fc && fcIcon(r.fc), r.t && tier(r.t)].filter(Boolean).join(' ') + (r.n ? ` · ${C.countText(r.n)}` : '');
      return { html: sentences(`<b>${name}.</b>`, got ? T`Read: ${got}.` : T`Nothing could be read clearly.`, !r.t && T`Please choose the tier yourself.`, T`A camp shows one tier only. If you have others, add them too, or use the list of all troops.`, !admin && S.view !== 'troops' && T`You find it under ${T`Troops`}, where you can save it.`) };
    }
    if (r.kind === 'lost') return { html: T`<b>The game was not found in this picture.</b> Please take a screenshot of the game alone, or cut the picture to the game.` };
    if (!admin && S.view === 'troops') return { html: T`<b>Not recognized.</b> Please compare it with the samples, or fill in the picture by hand. The reader knows the game in English only.` };
    return { html: T`<b>Not recognized.</b> Please compare it with the samples, or use Manual Mode. The reader knows the game in English only.` };
  }
  function useGear(r, p, admin = false) {
    const c = ctx(admin);
    const again = c.shots.some(s => s.piece === p);
    if (r.gear) put(`gear.${p}`, r.gear, admin);
    const got = r.charms.filter(n => n !== null).length;
    r.charms.forEach((n, i) => { if (n !== null) put(`charms.${p}.${i}`, String(n), admin); });
    /* The part of the profile that shows below the window. It never replaces what is there already. */
    const below = r.profile || {};
    if (below.power && !c.form.power) put('power', C.power(below.power), admin);
    if ((below.fc || below.level) && !c.form.furnace) put('furnace', below.fc ? `fc${below.fc}` : `lv${below.level}`, admin);
    return sentences(`<b>${T`This is the ${esc(pieceName(p, r.gear))} window.`}</b>`, again && T`You added this piece before. Is another one missing?`, r.gear ? T`Read: ${esc(gearLabel(r.gear))}.` : T`The gear level is not clear.`, got ? T`Charm levels: ${r.charms.map(n => (n === null ? '–' : n)).join(', ')}.` : T`The charm levels are not clear, please choose them.`, got > 0 && got < 3 && T`Please choose the missing ones.`, !admin && S.view !== 'chief' && T`You find it under ${T`Chief Profile`}, where you can save it.`);
  }

  /* ---------- My Account ---------- */
  /* Shared Chief Profile visual block used on both My Account and the Roster player pop-up */
  function chiefView(c) {
    const piece = p => {
      const level = c.gear[p];
      const charms = [0, 1, 2].map(i => (c.charms[p] || [])[i] ?? null);
      return `<div class="face">${pieceFace(p, level)}${level ? `<span class="sr">${gearLabel(level)}</span>` : ''}</div><div class="ch" role="img" aria-label="${T`Charm levels: ${charms.map(n => n ?? '–').join(', ')}.`}">${charms.map(n => gem(p, n ?? '')).join('')}</div>`;
    };
    return `<div class="facts"><span>${T`City power`}: <b>${c.power ? C.power(c.power) : '–'}</b></span><span>${T`Furnace level`}: <b>${c.fc ? fcIcon(c.fc) : c.level ? `Lv. ${c.level}` : '–'}</b></span></div>
      ${stage(`<div class="hub" aria-hidden="true">${hub(c.fc, c.level, c.power && C.power(c.power))}</div>`, piece)}<p class="muted">${T`The three numbers are the charm levels of the piece.`}</p>`;
  }
  /* What is saved about the player, to look at: changes are made on their own pages. Never what stands unsaved in the forms there. */
  function profile() {
    const { me } = S.data;
    const c = me.chief;
    const head = (view, name, at) => `<div class="row spread"><h4>${name}</h4>${at ? btn('view', T`Change`, `data-v="${view}" aria-label="${T`Change`}: ${name}"`) : ''}</div>`;
    const none = (view, text) => `<p class="muted">${T`Not entered yet.`}</p><div class="row">${btn('view', text, `data-v="${view}"`)}</div>`;
    const left = c ? emptyIn(savedForm()) : [];
    return `<section class="card" id="profile"><h3>${T`My profile`}</h3>
      ${head('chief', T`Chief Profile`, c)}${c ? `${chiefView(c)}${left.length ? `<p class="note">${T`Still missing: ${left.join(', ')}.`}</p>` : ''}` : none('chief', T`Add my Chief Profile`)}
      <hr>${head('troops', T`Troops`, me.troops)}${me.troops ? army(me) : none('troops', T`Add my troops`)}</section>`;
  }
  /* How they sign in, and where they change it. The boxes come only when asked for: password managers open on any page that has one. */
  function signInCard() {
    const { me } = S.data;
    const way = me.way || (me.long ? 'long' : 'pin');
    const word = S.setup === 'word'; // only the password, without the other ways
    const said = S.about === 'pin' ? message() : '';
    const change = way === 'password' ? T`Change my password` : T`Use a password instead`;
    if (!word && S.setup !== 'pin') {
      return `<div class="card" id="sign-in"><h3>${S.passwords ? T`Password and sign-in` : T`Change how I sign in`}</h3>${S.passwords ? `<p class="muted">${{ password: T`You sign in with your Account ID and a password.`, pin: T`You sign in with your Account ID and a PIN.`, long: T`You sign in with a long code alone.` }[way]}</p>` : ''}${said}
        <div class="row">${S.passwords ? btn('setup', change, 'data-v="word"', 'main') : ''}${btn('setup', S.passwords ? T`Other ways to sign in` : T`Change how I sign in`, 'data-v="pin"', S.passwords ? 'link' : '')}</div></div>`;
    }
    const old = way === 'long' ? input('old', T`Current long code`, 'inputmode="numeric" autocomplete="off" maxlength="24" required')
      : secret('old', way === 'password' ? T`Current password` : T`Current PIN`, `${way === 'pin' ? pinFields : ''} autocomplete="current-password"`);
    return `<form data-form="pin" class="card" id="sign-in" novalidate><h3>${word ? change : T`Change how I sign in`}</h3>${whose()}<div class="fields">${old}</div>${word ? newPassword() : how()}
      <p class="muted">${T`Your other devices are signed out then.`}</p>${said}<div class="row"><button class="btn main" ${S.busy ? 'disabled' : ''}>${T`Save`}</button>${btn('setup', T`Cancel`, 'data-v=""')}</div></form>`;
  }
  function account() {
    const { me } = S.data;
    const role = me.role ? T`Your role: ${roleText(me)}.` : '';
    return `${adminEditNotice('account')}<form data-form="account" class="card" novalidate><h2>${T`My Account`}</h2><p class="muted">${T`Account ID`} ${esc(me.id)}. ${role}</p>
      <div class="fields">${input('name', T`In-game chief name`, 'dir="auto" maxlength="60" required')}${input('tag', T`Alliance tag`, 'data-caps maxlength="3" required')}<label class="f">${T`Alliance rank`}${select('rank', RANKS, undefined, T`Alliance rank`)}</label></div>
      ${S.about === 'pin' ? '' : message()}<div class="row"><button class="btn main" ${S.busy ? 'disabled' : ''}>${T`Save`}</button>${btn('leave', T`Sign out`)}</div></form>
      ${profile()}
      ${signInCard()}
      <div class="card"><h3>${T`Delete my record`}</h3><p class="muted">${T`Removes your details and all your battle times from the tracker for good.`}</p><div class="row">${S.setup === 'delete' ? btn('deleteMe', T`Yes, delete everything`, '', 'danger') + btn('setup', T`Keep it`, 'data-v=""') : btn('setup', T`Delete my record`, 'data-v="delete"', 'danger')}</div></div>`;
  }

  /* ---------- Representatives ---------- */
  const loadStaff = () => work(getStaff);
  async function getStaff() {
    await came.idle();
    const out = await ask('list', {});
    S.staff = { members: out.members.map(C.named), names: out.names || null, attendance: out.attendance, code: out.code || '', assigns: !!out.assigns, rechecks: !!out.rechecks, edits: !!out.edits, planRules: !!out.planRules, rbac: !!out.rbac, logs: !!out.logs, words: out.words || {}, seen: out.seen || null };
    if (!fbLive() && Array.isArray(out.editors)) S.editors = out.editors;
    if (out.plan && !(S.plan && S.plan.dirty) && !(fbLive() && S.fbRemote)) {
      S.plan = { ...out.plan, rev: fbLive() ? 0 : (out.plan.rev || 0), groups: out.plan.groups || JSON.parse(JSON.stringify(C.GROUPS)), log: fbLive() ? (S.fbLogs || []) : (out.plan.log || []), dirty: false };
      S.planConflict = null;
    }
    if (S.plan) { S.plan.texts = S.plan.texts || {}; table.again(); }
    S.data.battle = out.battle;
    S.data.settings = out.settings;
    if (!dates().includes(S.date)) S.date = out.battle;
    if (isScriptOwner()) prefetchScript();
    if (canPage('plan')) ensurePlanAssets();
    if (canPage('plan')) ensureFirebasePlan().then(() => syncFirebasePlan());
    if (LIVE) syncStaffFirebaseExtras(S.date);
  }
  const dates = () => [...new Set([S.data.battle, ...S.staff.attendance.map(a => a.date)])].sort().reverse();
  const allTags = () => [...new Set(visibleMembers().map(m => m.tag.toUpperCase()))].sort();
  const scope = () => visibleMembers().filter(m => !S.tag || m.tag.toUpperCase() === S.tag);
  function needStaff(page) {
    return () => (S.staff ? page() : `<div class="card"><h2>${T`One moment…`}</h2><p class="muted">${T`Loading the roster.`}</p>${message()}${S.busy ? '' : btn('reload', T`Try again`)}</div>`);
  }
  function bar(title, text, noDate) {
    const tags = allTags();
    return `<div class="card"><div class="row spread"><h2>${title}</h2>${btn('reload', S.busy ? T`Loading…` : T`Refresh`)}</div>${text ? `<p class="muted">${text}</p>` : ''}
      <div class="fields">${noDate ? '' : `<label class="f">${T`Battle`}<select data-set="date">${options(dates().map(d => [d, d === S.data.battle ? T`${shortDate(d)} (next)` : shortDate(d)]), S.date)}</select></label>`}${tags.length > 1 ? `<label class="f">${T`Alliance`}<select data-set="tag">${options(tags, S.tag, T`All alliances`)}</select></label>` : ''}</div>${message()}</div>`;
  }
  const stamp = m => [m.tag, m.rank, C.ownName(m), m.chief ? m.chief.at : '', m.troops ? m.troops.at : '', m.rally ? m.rally.at : ''].join('|');
  function missing(m) {
    if (m.manual) return '';
    const c = m.chief;
    const known = c ? C.PIECES.flatMap(p => c.charms[p] || []).filter(n => n !== null).length : 0;
    return (c ? [!c.power && T`City power`, !c.fc && !c.level && T`Furnace level`, noGear(C.PIECES.filter(p => !c.gear[p]).length), noCharms(18 - known)] : [T`Chief Profile`]).concat(!m.troops && T`Troops`).filter(Boolean).join(', ');
  }
  const noGear = n => n && P(n)`{0} gear level|{0} gear levels`;
  const noCharms = n => n && P(n)`{0} charm|{0} charms`;
  const SOURCE = { auto: K`read from screenshots`, mixed: K`partly read from screenshots, partly by hand`, manual: K`typed by hand` };
  const source = v => ` <span class="muted">(${T(SOURCE[v])})</span>`;
  /* All troops of a player, one row for each tier, to compare with a screenshot */
  const countsPill = () => `<span class="pill ok">${T`Counts`}</span>`;
  function army(m) {
    const lists = TROOPS.map(([k, name]) => [T(name), C.troopsOf(m, k), C.mainTroop(m, k)]);
    const several = lists.filter(([, list]) => list.length > 1);
    const open = several.filter(([, list]) => !C.deciding(list)).map(([name]) => name);
    return `<table class="army"><thead><tr><th>${T`Troops`}</th><th>${T`FC level and tier`}</th><th class="n">${T`How many`}</th></tr></thead>${lists.map(([name, list, main]) => `<tbody>${(list.length ? list : [null]).map((v, i) => { const on = v && list.length > 1 && v.t === main.t && v.fc === main.fc; return `<tr class="${on ? 'on' : ''}">${i ? '' : `<th scope="rowgroup" rowspan="${list.length || 1}">${name}</th>`}<td>${v ? `${troopTag(v)}${on ? ` ${countsPill()}` : ''}` : `<span class="muted">${T`Not entered yet.`}</span>`}</td><td class="n">${v && v.n !== undefined ? C.countText(v.n) : '–'}</td></tr>`; }).join('')}</tbody>`).join('')}</table>
      ${several.length > open.length ? `<p class="muted">${T`The highest tier with at least 100,000 troops counts. If none has that many, the largest group does. T1 to T6 don't count beside T7 or higher.`}</p>` : ''}${open.length ? `<p class="muted">${open.join(', ')}: ${T`a tier has no number, so the tiers can't be compared. The marked one counts, as before.`}</p>` : ''}`;
  }
  /* One detail of a player, as in C.sinceVerified. `other` is the value beside it: what differs in the charms stands out. */
  function factHtml(f, v, other) {
    if (v === null || v === undefined || v === '') return '–';
    const troop = ([fc, t, n]) => `${troopTag({ fc, t })}${n === null ? '' : ` · ${C.countText(n)}`}`;
    if (f.k === 'power') return C.power(v);
    if (f.k === 'furnace') return v[0] ? fcIcon(v[0]) : T`Level ${v[1]}`;
    if (f.k === 'troop') return v.map(x => `<span class="tier">${troop(x)}${x[3] ? ` ${countsPill()}` : ''}</span>`).join('');
    if (f.k === 'gear') return `<span class="glv">${gearIcon(f.of, v)}<span>${esc(gearLabel(v))}</span></span>`;
    if (f.k === 'charms') return v.map((n, i) => { const t = n === null ? '–' : n; return other && other[i] !== n ? `<b>${t}</b>` : t; }).join(' / ');
    if (f.k === 'rally') return T`Changed`;
    return `<bdi>${esc(v)}</bdi>`;
  }
  const factName = f => (f.k === 'charms' ? T`${T(C.PIECE[f.of].name)}: charms` : T(f.label));
  const by = c => `<bdi>${esc(c.by)}</bdi>, ${esc(shortDate(c.at.slice(0, 10)))}`;
  const askedNote = m => (m.asked && !m.check ? `<div class="note bad"><b>${T`${`<bdi>${esc(m.asked.by)}</bdi>`} had asked them to fix:`}</b> <bdi>${esc(m.asked.note)}</bdi><br>${T`They saved again since. Look at this too.`}</div>` : '');
  /* Verified once, and something is new since: the new beside the old, and the rest folded away */
  function changes(m) {
    const { fresh, rest } = C.sinceVerified(m);
    const n = fresh.length;
    return {
      top: `<div class="note"><b>${m.check ? T`New since the last check` : T`Check again`}${n ? `: ${P(n)`{0} change|{0} changes`}` : ''}.</b> ${n ? T`Everything else is already verified (${by(m.verified)}).` : T`Nothing here differs from what was verified (${by(m.verified)}).`}</div>
        ${n ? `<table class="diff"><thead><tr><th>${T`What`}</th><th>${T`Verified`}</th><th>${T`New value`}</th></tr></thead><tbody>${fresh.map(f => `<tr><th scope="row">${esc(factName(f))}</th><td>${factHtml(f, f.k === 'rally' ? null : f.was)}</td><td class="new">${factHtml(f, f.v, f.was)}</td></tr>`).join('')}</tbody></table>` : ''}`,
      rest: rest.length ? `<details class="kept"><summary><span>${P(rest.length)`Already verified: {0} detail|Already verified: {0} details`}</span></summary><table class="diff"><tbody>${rest.map(f => `<tr><th scope="row">${esc(factName(f))}</th><td>${factHtml(f, f.v)}</td></tr>`).join('')}</tbody></table></details>` : ''
    };
  }
  const noEdits = () => `<div class="note"><b>${T`Profiles can't be updated here yet.`}</b>${isScriptOwner() ? ` ${T`The Google Sheet still runs an older version of the tracker's script. Paste the new <b>Code.gs</b> and deploy a new version. The steps are in docs/SETUP.md, under "Later".`}` : ''}</div>`;
  function adminEditor(m) {
    const ed = S.edit;
    if (!ed || ed.id !== m.id) return '';
    const lockedTag = ownScopeTag();
    return `<div class="stack admin-edit">
      <div class="row spread"><h3>${T`Update profile & troops`}</h3>${seg('editMode', ed.mode, [['auto', T`Auto Mode`], ['manual', T`Manual Mode`]], T`How to fill this in`)}</div>
      ${S.staff.edits ? '' : noEdits()}
      ${ed.mode === 'auto' ? `${englishOnly()}${pieces(true)}
        ${dropBox('admin', '', T`Upload screenshots`, T`Battle report Chief Gear Comparison, a tapped gear window for charms, Chief Profile, Troops Preview or troop camps. Confirm the values below before saving.`, ed.reading, T`Choose screenshots`)}
        ${shotsHtml(ed.shots, true)}` : ''}
      <h4>${T`Alliance`}</h4>
      <div class="fields">${input('tag', T`Alliance tag`, lockedTag ? 'data-caps maxlength="3" readonly disabled' : 'data-caps maxlength="3" autocomplete="off" autocapitalize="characters" required', lockedTag ? T`Locked to your alliance` : '', true)}<label class="f">${T`Alliance rank`}${select('rank', RANKS, undefined, T`Alliance rank`, '', true)}</label></div>
      <hr>
      <h4>${ed.mode === 'auto' ? T`Confirm Chief Profile` : T`Chief Profile`}</h4>
      ${ed.read.size ? `<p class="muted">${T`Green boxes were read from your screenshots. Please compare them with the game.`}</p>` : ''}
      ${chiefFields(true)}
      <hr>
      <h4>${T`Troops`}</h4>
      ${troopStage(true)}
      <p class="muted">${T`The player will be notified what you updated and can confirm it or update their stats themselves.`}</p>
      ${message(true)}
      <div class="row">${btn('adminSave', S.busy ? T`Saving…` : T`Save update`, `data-id="${m.id}"`, 'main')}${btn('staffAct', T`Cancel`, `data-id="${m.id}" data-v=""`)}</div>
    </div>`;
  }
  function detail(m) {
    if (m.manual) return table.card(m);
    const c = m.chief;
    const t = m.troops;
    const mine = m.mine !== false;
    const self = m.id === (S.assume && S.assume.memberId ? S.assume.memberId : S.data.me.id);
    const ta = accessOfMember(m);
    const targetMaster = !!(ta && ta.manageAdmins && ta.scope === 'all');
    const targetStateWide = !!(ta && ta.scope === 'all');
    const canVerify = mine && can('verify');
    const canEdit = mine && can('editProfile') && (!targetMaster || isMasterAdmin() || self);
    const canManage = mine && can('manageMembers') && !self && (!m.role || isMasterAdmin() || (isAllianceAdmin() && !targetStateWide));
    const canFix = mine && can('fixNames') && (!targetMaster || isMasterAdmin() || self);
    const canRole = canManageTargetRole(m);
    const f = S.act && S.act.id === m.id ? S.act : {};
    if (canEdit && f.kind === 'edit' && S.edit && S.edit.id === m.id) return `<div class="detail">${adminEditor(m)}</div>`;
    const state = C.checkOf(m);
    const again = m.verified && state !== 'ok' ? changes(m) : null;
    const hours = `<div><b>${T`Battle time:`}</b> ${m.a ? (m.a.answer === 'yes' ? when(m.a.slots) : esc(T(C.SHIFTS[m.a.answer]))) : T`no answer yet`}</div>
      ${!m.a || m.a.answer !== 'no' ? `<div><b>${T`Ultra Value Monthly Card (Auto-Help):`}</b> ${m.a && m.a.autoHelp === 'yes' ? `<span class="pill ok">♥ ${T`Active`}</span>` : m.a && m.a.autoHelp === 'no' ? `<span class="muted">${T`Not active`}</span>` : `<span class="muted">${T`not answered`}</span>`}</div>` : ''}
      ${m.shift === 'no' ? '' : `<div class="wordrow"><b>${T`Availability in the sheet:`}</b> <span>${wordBox(m) || '–'}</span></div>`}`;
    const pendingEdit = m.adminEdit && C.adminDiff(m.adminEdit).fresh.length ? `<div class="note">${T`Updated by ${`<b><bdi>${esc(m.adminEdit.by)}</bdi></b>`}`}${past(m.adminEdit.at)} ${T`Waiting for the player to confirm.`}</div>` : '';
    const what = `<section class="stack"><div><b>${T`Chief Profile`}:</b> ${c ? source(c.from) : T`not entered`}</div>${c ? chiefView(c) : ''}</section>
      <hr>${t ? `<section class="stack"><div><b>${T`Troops`}:</b></div>${army(m)}<p class="muted">${T`Troops ${T(SOURCE[t.from])}, saved on ${esc(shortDate(t.at.slice(0, 10)))}.`}</p></section>` : `<div><b>${T`Troops`}:</b> ${T`not entered`}</div>`}
      ${RALLY_PAGE && m.rally ? `<div><b>${T`Rally`}:</b> ${m.rally.wants === 'lead' ? T`offers to lead` : m.rally.wants === 'join' ? T`prefers to join` : T`no preference`}${m.rally.joiners.length ? ` · ${T`joiner heroes: ${m.rally.joiners.map(h => C.HEROES[h] || h).join(', ')}`}` : ''}${heroText(m.rally) ? ` · ${T`lead heroes: ${esc(heroText(m.rally))}`}` : ''}${source(m.rally.from)}</div>${rallyNumbers(m.rally)}` : ''}`;
    const verdict = m.check ? `<div class="note ${m.check.result === 'ok' ? 'good' : 'bad'}">${m.check.result === 'ok' ? T`Verified` : T`To fix: ${`<bdi>${esc(m.check.note)}</bdi>`}`} · ${by(m.check)}</div>` : askedNote(m);
    const id = `<div class="muted">${T`Account ID`} ${esc(m.id)} · ${T`registered ${esc(shortDate(m.at.slice(0, 10)))}`}</div>`;
    /* A script from before this can't tell a first check from a later one, so then nothing is said */
    const first = state === 'none' && S.staff.rechecks ? `<div class="note"><b>${T`First check.`}</b> ${c || t ? T`The tracker has no earlier check of this player, so please look at everything.` : T`There is nothing to verify yet: no Chief Profile and no troops.`}</div>` : '';
    const hasActions = canVerify || canEdit || canManage || canFix || canRole;
    return `<div class="detail">${again ? `${id}${again.top}${verdict}${pendingEdit}` : `${id}${first}${hours}<hr>${what}${verdict}${pendingEdit}`}
      ${message(true)}${!mine ? `<p class="muted">${T`View-only: this player belongs to another alliance.`}</p>` : !hasActions ? `<p class="muted">${T`Your role has view-only access to member details.`}</p>` : `
      ${f.kind === 'fix' && canVerify ? `<label class="f">${T`What should they fix?`}<textarea data-note maxlength="200" rows="2">${esc(f.note || '')}</textarea></label><div class="row">${btn('check', T`Send`, `data-id="${m.id}" data-v="fix"`, 'main')}${btn('staffAct', T`Cancel`, `data-id="${m.id}" data-v=""`)}</div>`
        : f.kind === 'pin' && canManage ? (f.pin ? `<div class="note good">${T`New PIN for ${`<bdi>${esc(m.name)}</bdi>`}:`} <div class="pin">${esc(f.pin)}</div>${T`Send it to them privately in the game. When they sign in with it, they choose their own password or PIN. It is shown only once.`}</div>` : `<div class="note"><b>${T`Check first that you are talking to the real player.`}</b> ${T`Ask them in the game, not outside it. Their old password, PIN or long code stops working, and you get a new PIN for them.`}</div><div class="row">${btn('resetPin', T`Reset the sign-in`, `data-id="${m.id}"`, 'main')}${btn('staffAct', T`Cancel`, `data-id="${m.id}" data-v=""`)}</div>`)
        : f.kind === 'name' && canFix ? (S.staff.names ? `<form data-form="fixName" class="stack" novalidate>${newName(f.name)}<p class="muted">${registered(m)} ${T`Their own profile keeps it, and they can change it there.`}</p>
          <div class="row"><button class="btn main" ${S.busy ? 'disabled' : ''}>${T`Save`}</button>${m.own === undefined ? '' : btn('nameBack', T`Use the registered name again`, `data-id="${m.id}"`)}${btn('staffAct', T`Cancel`, `data-id="${m.id}" data-v=""`)}</div></form>` : `${noNames()}<div class="row">${btn('staffAct', T`Cancel`, `data-id="${m.id}" data-v=""`)}</div>`)
        : f.kind === 'remove' && canManage ? `<div class="note bad">${T`This deletes the details of ${`<b><bdi>${esc(m.name)}</bdi></b>`} and all their battle times for good.`}</div><div class="row">${btn('remove', T`Remove this player`, `data-id="${m.id}"`, 'danger')}${btn('staffAct', T`Cancel`, `data-id="${m.id}" data-v=""`)}</div>`
        : f.kind === 'role' && canRole && f.accessEdit ? accessFormHtml(f.accessEdit, true)
        : `<div class="row">${canVerify && (m.chief || m.troops) ? (m.check && m.check.result === 'ok' ? btn('check', T`Take back`, `data-id="${m.id}" data-v="clear"`) : !self || isMasterAdmin() ? btn('check', state === 'again' ? T`✓ Verify the changes` : T`✓ Verify`, `data-id="${m.id}" data-v="ok"`, 'main') : '') : ''}${canEdit ? btn('staffAct', T`Update profile & troops`, `data-id="${m.id}" data-v="edit"`) : ''}${canVerify && !self ? btn('staffAct', T`Ask to fix`, `data-id="${m.id}" data-v="fix"`) : ''}${canManage ? btn('staffAct', T`Reset password or PIN`, `data-id="${m.id}" data-v="pin"`) + btn('staffAct', T`Remove`, `data-id="${m.id}" data-v="remove"`, 'danger') : ''}${canRole ? btn('staffAct', T`Change role`, `data-id="${m.id}" data-v="role"`) : ''}${canFix ? btn('staffAct', T`Correct the name`, `data-id="${m.id}" data-v="name"`) : ''}</div>`}`}${again ? `${again.rest}<hr>${hours}` : ''}</div>`;
  }

  /* The Roster itself is in roster.js */
  /* The word for the Availability column: from the battle time, unless an admin chose another one for these same times */
  const slotsOf = m => (m.a ? m.a.slots : '0000000000');
  const byHand = m => { const o = S.date === S.data.battle && S.staff.words[m.id]; return o && o.s === slotsOf(m) ? o.w : ''; };
  const auto = m => C.word(m.a, S.date === S.data.battle && S.staff.words.full && S.staff.words.full.w) || (m.a ? '' : m.word) || '';
  const word = m => byHand(m) || auto(m);
  /* Admins and planners change it, with a backend that can save it */
  const wordBox = m => (planner() && S.staff.assigns && S.date === S.data.battle ? `<select data-word="${m.id}" class="${byHand(m) ? 'hand' : ''}" aria-label="${T`Availability of ${esc(m.name)}`}">${options([['', byHand(m) ? T`${sheetWordText(auto(m)) || T`empty`} (automatic)` : sheetWordText(auto(m)) || T`empty`], ...C.WORDS.filter(w => w !== auto(m)).map(w => [w, sheetWordText(w)])], byHand(m))}</select>${byHand(m) ? `<small class="muted">✎ ${T`by hand`}</small>` : ''}` : sheetWord(word(m)));
  const table = window.Roster.create({
    S, esc, btn, options, planner, can, canPage, isScriptOwner, roleShort, ownScopeTag, reachesGuest, message, strip, checkPill, gearIcon, fcIcon, TIER, withName, missing, detail, copy, ask, draw, shortDate, inOne, utcSpan, gearLabel, sheetWord, sheetWordText,
    members: () => visibleMembers(),
    loadStaff: () => loadStaff(), hourHead, dates: () => dates(), pct: v => `${Math.round(v).toLocaleString('en-US')}%`,
    word, byHand,
    fbLive: () => fbLive(), liveReady: () => liveReady(), liveRev: p => liveRev(p), refusal: e => refusal(e),
    editorsHtml: ctx => planEditorsHtml(ctx),
    logHtml: () => planLogHtml(),
    pingPlan: opts => pingPlan(opts),
    period: (a, b) => (S.local ? T`${ownSpan(a, b)}, your time` : `<bdi>UTC ${utcSpan(a, b)}</bdi>`)
  });
  const roster = needStaff(table.page);
  const saveWord = (id, w, slots) => work(async () => { S.staff.words = (await ask('setWord', { date: S.data.battle, id, word: w, slots })).words; }, w || id === 'full' ? T`Saved for everyone.` : T`Back to automatic. Saved for everyone.`);

  function rallyNumbers(r) {
    const part = (title, types, v) => (Object.keys(v || {}).some(k => k !== 'deploy') ? `<div class="scroll"><table><thead><tr><th>${title}</th>${types.map(([, t]) => `<th class="n">${T(t)}</th>`).join('')}</tr></thead><tbody>${STAT_NAMES.map(([s, name]) => `<tr><td>${T(name)}</td>${types.map(([t]) => `<td class="n">${v[t + s] === undefined ? '–' : `${v[t + s]}%`}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '');
    return part(T`Battle report`, TROOPS, r.report) + part(T`Bonus Overview`, TYPE_NAMES, r.stats);
  }

  /* ---------- Insights ---------- */
  const colour = i => (i < 7 ? `var(--s${i + 1})` : 'var(--other)');
  const width = () => Math.max(270, Math.min(954, $('main').clientWidth - 66));
  const fcAvg = v => (v === null || v === undefined || !v ? '–' : `<span class="fc-avg" title="FC${v.toFixed(1)}">${fcIcon(Math.min(10, Math.max(1, Math.round(v))))}</span>`);
  const tile = (value, label, small) => `<div class="tile"><span>${label}</span><b>${value}</b><small class="muted">${small || ''}</small></div>`;
  const legend = list => `<div class="legend">${list.map(([c, t, raw]) => `<span><i style="background:${c}"></i>${raw ? t : esc(t)}</span>`).join('')}</div>`;
  /* A round number at or above the highest value */
  function top(v) { const p = 10 ** Math.floor(Math.log10(Math.max(1, v))); return [1, 1.5, 2, 3, 4, 6, 8, 10, 20].map(k => k * p).find(k => k >= v && k % 2 === 0); }
  /* Columns, stacked from `parts`: [{ x: label, parts: [numbers], tip }] */
  function columns(cols, colours, opt) {
    const W = width();
    const H = 230;
    const left = 40;
    const base = H - 24;
    const max = top(Math.max(...cols.map(c => c.parts.reduce((a, b) => a + b, 0))));
    const y = v => base - v / max * (base - 22);
    const step = (W - left) / cols.length;
    const bw = Math.min(24, step * 0.66);
    const narrow = step < 44;
    const marks = [0, max / 2, max].map(v => `<line x1="${left}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#E2D9C8"/><text x="${left - 7}" y="${y(v) + 4}" text-anchor="end">${opt.axis(v)}</text>`).join('');
    const bars = cols.map((c, i) => {
      const x = left + step * i + (step - bw) / 2;
      let at = 0;
      const seen = c.parts.map((v, k) => [v, k]).filter(([v]) => v > 0);
      const body = seen.map(([v, k], n) => {
        const y1 = y(at) - (n ? 2 : 0);
        at += v;
        const y0 = y(at);
        const h = Math.max(1, y1 - y0);
        const r = n === seen.length - 1 ? Math.min(4, h) : 0;
        return `<path d="M${x} ${y0 + h}V${y0 + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y0 + h}z" fill="${colours[k]}"/>`;
      }).join('');
      const label = opt.label(c, i) ? `<text class="v" x="${x + bw / 2}" y="${y(at) - 6}" text-anchor="middle">${opt.label(c, i)}</text>` : '';
      return `${body}${label}${narrow && i % 2 ? '' : `<text x="${narrow ? x : x + bw / 2}" y="${H - 6}" text-anchor="${narrow ? 'start' : 'middle'}">${c.x}</text>`}<rect class="hit" x="${left + step * i}" y="0" width="${step}" height="${base}" tabindex="0" role="img" aria-label="${esc(c.tip.replace(/<[^>]+>/g, ' '))}" data-tip="${esc(c.tip)}"/>`;
    }).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(opt.name)}">${marks}${bars}</svg>`;
  }
  function shares(rows, colours) {
    const W = width();
    const left = 46;
    const max = Math.max(1, ...rows.map(r => r.parts.reduce((a, b) => a + b, 0)));
    const H = rows.length * 38;
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="group" aria-label="${T`Players per part of the battle and alliance`}">${rows.map((r, i) => {
      let x = left;
      const seen = r.parts.map((v, k) => [v, k]).filter(([v]) => v);
      return `<text class="v" x="0" y="${i * 38 + 21}">${esc(r.name)}</text>${seen.map(([v, k]) => {
        const w = v / max * (W - left - 4) - 2;
        const text = w > 24 ? `<text x="${x + 7}" y="${i * 38 + 21}" style="fill:${[0, 4].includes(k) && k === 0 ? '#fff' : '#191919'};font-weight:700">${v}</text>` : '';
        const out = `<rect x="${x}" y="${i * 38 + 5}" width="${Math.max(2, w)}" height="24" rx="4" fill="${colours[k]}"/>${text}`;
        x += w + 2;
        return out;
      }).join('')}<rect class="hit" x="0" y="${i * 38}" width="${W}" height="34" tabindex="0" role="img" aria-label="${esc(r.tip.replace(/<[^>]+>/g, ' '))}" data-tip="${esc(r.tip)}"/>`;
    }).join('')}</svg>`;
  }
  const players = n => P(n)`{0} player|{0} players`;
  const tableOf = (head, rows) => `<details><summary>${T`Show as a table`}</summary><div class="scroll pinned"><table><thead><tr>${head.map((h, i) => `<th class="${i ? 'n' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((v, i) => `<td class="${i ? 'n' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  const names = list => list.map(m => `<bdi>${esc(m.name)}</bdi>${m.chief && m.chief.power ? ` (${C.power(m.chief.power)})` : ''}`).join(', ');
  /* Auto-Help by the alliance that players move to for SvS, and by its groups. Only for who may see the plan, and only for its battle. */
  function helpGroups() {
    if (!(planner() || canPage('plan')) || !S.plan || S.date !== S.data.battle) return '';
    const h = C.helpByGroup(C.insights(scope(), S.staff.attendance, S.date).list, S.plan, S.staff.members.map(m => m.tag.toUpperCase()));
    const rows = h.alliances.flatMap(a => [[a.name ? `<b><bdi>${esc(a.name)}</bdi></b>` : `<b>${T`Other groups`}</b>`, a, 'whole'], ...a.groups.map(g => [g.name ? `<bdi>${esc(g.name)}</bdi>` : T`Own words`, g, 'part'])]).concat([[T`Not assigned`, h.none, 'whole']]);
    const away = rows.some(([, r]) => r.away);
    const most = Math.max(1, ...rows.flatMap(([, r]) => r.slots));
    return `<div class="card"><h3>${T`Auto-Help by SvS alliance and group`}</h3><p class="muted">${T`Groups count for the alliance that players move to for SvS: DAZ primary and DAZ secondary both play under DAZ. The card above goes by each player's own alliance.`}</p>${clockNote()}
      <div class="scroll pinned"><table class="help-groups"><thead><tr><th>${T`SvS alliance and group`}</th><th class="n">${T`Players`}</th><th class="n">${T`Active`}</th><th class="n">${T`Not active`}</th><th class="n">${T`No answer`}</th>${away ? `<th class="n">${T`Can't join`}</th>` : ''}${C.SLOTS.map(hourHead).join('')}</tr></thead><tbody>${rows.map(([name, r, kind]) => `<tr class="${kind}"><td>${name}</td><td class="n">${r.n}</td><td class="n"><b>${r.yes}</b></td><td class="n">${r.no}</td><td class="n">${r.blank}</td>${away ? `<td class="n">${r.away}</td>` : ''}${r.slots.map(n => `<td class="n" style="background:rgba(15,118,110,${(n / most * 0.42).toFixed(2)})">${n}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="muted">${T`The half hours show how many players with Auto-Help can come then.`}${h.twice ? ` ${P(h.twice)`{0} player is in groups of two alliances and counts for both.|{0} players are in groups of two alliances and count for both.`}` : ''}${h.outside ? ` ${P(h.outside)`{0} assigned player is not in the list shown here and is not counted.|{0} assigned players are not in the list shown here and are not counted.`}` : ''}</p></div>`;
  }
  const insights = needStaff(() => {
    const x = C.insights(scope(), S.staff.attendance, S.date);
    const every = allTags();
    const tint = x.tags.map(t => colour(every.indexOf(t)));
    const few = C.lowest(x.slots, 'n');
    const weak = C.lowest(x.slots, 'power');
    const hours = list => when(C.SLOTS.map(i => (list.some(s => s.i === i) ? '1' : '0')).join(''));
    const best = x.slots.filter(s => s.n === x.peak && x.peak);
    const noPower = x.slots.reduce((a, s) => Math.max(a, s.noPower), 0);
    const powers = x.slots.map(s => s.power);
    const facts = !x.answered ? [] : [
      best.length ? `<b>${T`Most players:`}</b> ${x.peak}${hours(best)}` : '',
      few.length ? `<b>${T`Fewest players:`}</b> ${few[0].n}${hours(few)}` : '',
      weak.length ? `<b>${T`Least city power:`}</b> ${C.power(weak[0].power)}${hours(weak)}${weak[0].missing.length ? T`Strongest players missing then: ${names(weak[0].missing)}.` : ''}` : '',
      `<b>${T`There for the full battle:`}</b> ${players(x.full.length)}${x.full.length ? `. ${T`The strongest: ${names(x.full.slice(0, 5))}`}` : ''}.`,
      x.autoHelp ? `<b>${T`Auto-Help healing:`}</b> ${T`${players(x.autoHelp)} with Ultra Value Monthly Card (peak ${x.autoHelpPeak} online at once).`}` : '',
      x.total - x.answered ? `<b>${T`No answer yet:`}</b> ${P(x.total, x.total - x.answered)`{1} of {0} player|{1} of {0} players`}.` : ''
    ].filter(Boolean);
    const shiftKeys = ['full', 'first', 'second', 'flex', 'unsure'];
    return `${bar(T`Insights`, T`What players say about ${esc(longDate(S.date))}. It shows who said they can come, not who fought.`)}
      <div class="tiles">${tile(x.total, T`Registered chiefs`, T`${x.answered} answered`)}${tile(x.peak, T`Peak attendance`, best.length ? when(best[0].i) : T`no times yet`)}${tile(x.t11 === null ? '–' : `${Math.round(x.t11 * 100)}%`, T`T11 (Helios) readiness`, T`of ${x.troopsKnown} troop types entered`)}${tile(fcAvg(x.fc), T`Average Furnace`, x.power ? T`average power ${C.power(x.power)}` : '')}</div>
      ${facts.length ? `<div class="card"><h3>${T`What stands out`}</h3>${facts.map(l => `<div>${l}</div>`).join('')}</div>` : ''}
      <div class="card"><h3>${T`Players per half hour`}</h3>${clockNote()}${x.tags.length > 1 ? legend(x.tags.map((t, i) => [tint[i], t])) : ''}
        ${columns(x.slots.map(s => ({ x: hourHere(s.i), parts: s.tags, tip: `${when(s.i)}${players(s.n)}${x.tags.length > 1 ? x.tags.map((t, i) => `<br><i style="background:${tint[i]}"></i>${esc(t)}: ${s.tags[i]}`).join('') : ''}` })), tint, { name: T`Players per half hour`, axis: v => Math.round(v * 10) / 10, label: c => c.parts.reduce((a, b) => a + b, 0) || '' })}
        ${tableOf([T`Half hour`, ...x.tags, T`Total`], x.slots.map(s => [inOne(s.i), ...s.tags, s.n]))}</div>
      <div class="card"><h3>${T`City power per half hour`}</h3><p class="muted">${T`City power is a rough guide to fighting strength. It also counts buildings and research.`}${noPower ? ` ${P(noPower)`Up to {0} player per half hour has not entered theirs and is not included.|Up to {0} players per half hour have not entered theirs and are not included.`}` : ''}</p>${clockNote()}
        ${columns(x.slots.map(s => ({ x: hourHere(s.i), parts: [s.power], tip: `${when(s.i)}${P(s.n - s.noPower, C.power(s.power))`{1} from {0} player|{1} from {0} players`}${s.missing.length ? `<br>${T`Strongest missing: ${s.missing.slice(0, 3).map(m => `<bdi>${esc(m.name)}</bdi>`).join(', ')}`}` : ''}` })), ['var(--teal)'], { name: T`City power per half hour`, axis: v => (v ? C.power(v).replace(/\.0(?=[MB])/, '') : '0'), label: (c, i) => (powers[i] && (powers[i] === Math.max(...powers) || powers[i] === Math.min(...powers)) && powers.indexOf(powers[i]) === i ? C.power(powers[i]) : '') })}
        ${tableOf([T`Half hour`, T`Players`, T`City power`], x.slots.map(s => [inOne(s.i), s.n, C.power(s.power)]))}</div>
      <div class="card"><h3>${T`First half or second half`}</h3><div class="muted">${T`The second half starts at:`}${whenAt(C.FIRST_HALF)}${T`"${T(C.SHIFTS.flex)}" means times in both, but not all.`}</div>${legend(shiftKeys.map((k, i) => [colour(i), T(C.SHIFTS[k])]))}
        ${shares(x.alliances.map(a => ({ name: a.tag, parts: shiftKeys.map(k => a.shifts[k]), tip: `<b>${esc(a.tag)}</b>${Object.keys(C.SHIFTS).map(k => `<br>${esc(T(C.SHIFTS[k]))}: ${a.shifts[k]}`).join('')}` })), shiftKeys.map((k, i) => colour(i)))}
        ${tableOf([T`Alliance`, ...Object.values(C.SHIFTS).map(w => T(w))], x.alliances.map(a => [a.tag, ...Object.keys(C.SHIFTS).map(k => a.shifts[k])]))}</div>
      <div class="card"><h3>${T`Healing Auto-Help (Ultra Value Monthly Card)`}</h3><p class="muted">${T`Players with the Ultra Value Monthly Card active on SvS day keep auto-help running for faster alliance healing while online.`} ${x.autoHelp || x.autoHelpNo ? T`${x.autoHelp} active · ${x.autoHelpNo} not active · ${x.autoHelpBlank} without an answer.` : T`No one has answered this yet.`}</p>
        ${x.autoHelp ? `${clockNote()}${x.tags.length > 1 ? legend(x.tags.map((t, i) => [tint[i], t])) : ''}
        ${columns(x.slots.map(s => ({ x: hourHere(s.i), parts: s.autoHelpTags, tip: `${when(s.i)}${players(s.autoHelp)}${x.tags.length > 1 ? x.tags.map((t, i) => `<br><i style="background:${tint[i]}"></i>${esc(t)}: ${s.autoHelpTags[i]}`).join('') : ''}` })), tint, { name: T`Auto-Help online per half hour`, axis: v => Math.round(v * 10) / 10, label: c => c.parts.reduce((a, b) => a + b, 0) || '' })}
        ${tableOf([T`Half hour`, ...x.tags, T`Total`], x.slots.map(s => [inOne(s.i), ...s.autoHelpTags, s.autoHelp]))}` : ''}</div>
      <div id="help-groups">${helpGroups()}</div>
      <div class="card"><h3>${T`Troop readiness`}</h3><p class="muted">${T`Helios (T11+) breakdown by Furnace level among players who entered that troop type.`}</p>${legend([['var(--s1)', `${fcIcon(10)} Helios`, true], ['var(--s2)', `${fcIcon(9)} Helios`, true], ['var(--s3)', `${fcIcon(8)} Helios`, true]])}
        <div class="scroll pinned"><table><thead><tr><th>${T`Troop`}</th><th class="fc-th"><span class="fc-h">${fcIcon(10)} <span>Helios</span></span></th><th class="fc-th"><span class="fc-h">${fcIcon(9)} <span>Helios</span></span></th><th class="fc-th"><span class="fc-h">${fcIcon(8)} <span>Helios</span></span></th><th class="n">${T`Entered`}</th></tr></thead><tbody>${x.troops.map((t, i) => `<tr><td>${T(TROOPS[i][1])}</td>${[t.h10, t.h9, t.h8].map((n, k) => { const p = t.known ? Math.round(n / t.known * 100) : 0; return `<td style="min-width:104px"><div>${t.known ? `${p}%` : '–'} <span class="muted">(${n})</span></div><div style="height:8px;border-radius:4px;background:#EDE6D8"><div style="height:8px;border-radius:4px;width:${p}%;background:var(--s${k + 1})"></div></div></td>`; }).join('')}<td class="n">${t.known}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="card"><h3>${T`Alliances`}</h3><div class="scroll pinned"><table><thead><tr><th>${T`Alliance`}</th><th class="n">${T`Chiefs`}</th><th class="n">${T`Answered`}</th><th class="n">${T`Auto-Help`}</th><th class="n">${T`Average power`}</th><th class="n">${T`Average Furnace`}</th><th class="n">${T`Peak`}</th></tr></thead><tbody>${x.alliances.map(a => `<tr><td><b>${esc(a.tag)}</b></td><td class="n">${a.n}</td><td class="n">${a.answered}</td><td class="n">${a.autoHelp}</td><td class="n">${C.power(a.power)}</td><td class="n">${fcAvg(a.fc)}</td><td class="n">${a.peak}</td></tr>`).join('')}</tbody></table></div></div>`;
  });

  /* ---------- History, and who came: came.js ---------- */
  const came = window.Came.create({ S, esc, btn, options, can, isScriptOwner, reachesGuest, message, ask, draw, bar, shortDate, whenAt, hourHead, clockNote, dates: () => dates(), scope, allTags });
  const history = needStaff(came.page);

  /* ---------- State Sheet ---------- */
  function stateRows() {
    const x = C.insights(scope(), S.staff.attendance, S.date);
    const list = S.okOnly ? x.list.filter(m => m.check && m.check.result === 'ok') : x.list;
    /* The plan belongs to the next battle only */
    const groups = planner() && S.plan && S.date === S.data.battle && (Object.keys(S.plan.texts || {}).length || S.plan.groups.some(g => g.leads.length || g.joiners.length)) ? S.plan : null;
    return { x, list, groups, rows: C.stateRows(list, word, groups) };
  }
  const sheet = needStaff(() => {
    const { list, rows, groups } = stateRows();
    const full = (S.staff.words.full && S.staff.words.full.w) || 'Full Battle';
    const hand = planner() && S.staff.assigns && S.date === S.data.battle;
    const left = { no: list.filter(m => m.shift === 'no').length, none: list.filter(m => m.shift !== 'no' && !word(m)).length };
    return `${bar(T`State Sheet`, `${T`Rows in the order of the state sheet, from Chief Name to Marks Troops.`} ${groups ? T`Assignment comes from the Roster.` : T`Assignment stays yours to fill in.`}`)}
      <div class="card"><div class="row spread"><span><b>${T`All five hours are written as`}</b></span>${hand ? seg('full', full, [['Full Battle', 'Full Battle'], ['Full time', 'Full time']], T`Word for the full battle`) : esc(full)}</div>
      ${document.documentElement.lang === 'en' ? '' : `<p class="muted">${T`Only the page is translated. What you copy stays in English, as in the state's sheet.`}</p>`}
      <p class="muted">${T`Availability comes from each player's battle time and changes with it.`}${hand ? ` ${T`Choose another word in the table if you need one. It is saved for everyone, until the player changes their times.`}` : ''}</p>
      <label class="check"><input type="checkbox" data-okonly ${S.okOnly ? 'checked' : ''}> ${T`Only verified players`}</label>
      <p class="muted">${T`Left out: ${left.no} who can't join and ${left.none} without an answer.`}</p>
      <p class="muted">${T`The names Helios and Exalted show here only. They are not copied, because the state's sheet doesn't have them.`}</p></div>
      ${Object.keys(rows).sort().map(t => `<div class="card"><div class="row spread"><h3><bdi>${esc(t)}</bdi> · <bdi>${P(rows[t].length)`{0} row|{0} rows`}</bdi></h3>${btn('copy', S.copied === t ? T`Copied ✓` : T`Copy for the state sheet`, `data-v="${esc(t)}"`, 'main')}</div>
        <p class="muted">${T`Click the first empty Chief Name cell under ${esc(t)} and paste.`} ${P(rows[t].length)`Make sure {0} row is free there, or the next alliance is overwritten.|Make sure {0} rows are free there, or the next alliance is overwritten.`}</p>
        <div class="scroll"><table><thead><tr>${[K`Chief Name`, K`Availability`, K`Infantry troops`, K`Lancer Troops`, K`Marks Troops`, ...(groups ? [K`Assignment`] : [])].map(h => `<th>${sheetWord(h)}</th>`).join('')}</tr></thead><tbody>${rows[t].map(r => `<tr>${r.cells.map((c, i) => `<td>${i === 1 ? wordBox(r.m) : c ? `<bdi>${esc(i > 1 && i < 5 ? withName(c) : c)}</bdi>` : `<span class="muted">${T`empty`}</span>`}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`).join('') || `<div class="card"><p>${T`No rows yet.`}</p></div>`}
      <div class="card"><div class="row spread"><h3>${T`The whole roster`}</h3>${btn('copy', S.copied === '*' ? T`Copied ✓` : T`Copy the roster`, 'data-v="*"')}</div><p class="muted">${T`Rank, power, Furnace, troops and all ten half hours as TRUE or FALSE, to paste into an empty tab.`}</p></div>`;
  });
  /* Works inside Google Sites too, where the newer way of copying is often blocked */
  function copy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:0;left:-9999px';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    area.remove();
    return ok ? Promise.resolve() : navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error('copy'));
  }

  /* ---------- Rally Plan (streamlined: 3 lead hero slots, 4 joiner hero slots, lead/joiner ratios, player selection, live multi-admin guardrails, and edit log) ---------- */
  const people = () => { const x = C.insights(S.staff.members, S.staff.attendance, S.data.battle); return { list: x.list, byId: new Map(x.list.map(m => [m.id, m])) }; };
  const emptyGroup = name => ({ name, ratio: '', leadRatio: '', joinerRatio: '', leadNote: '', leadHeroes: ['', '', ''], joinerHeroes: ['', '', '', ''], joinerPriority: ['', '', '', ''], altLabel: '', altRatio: '', altHeroes: ['', '', '', ''], altPriority: ['', '', '', ''], inspector: '', note: '', leads: [], joiners: [] });
  const isCleared = g => !C.hasContent({ ...g, name: '' });
  /* The question is about one group. When another admin's save moves the groups meanwhile, it goes away instead of clearing a different one. */
  const clearKey = (g, i) => `clear${i}:${g.name}`;
  const activePlan = () => (S.planDemo ? S.planDemo.plan : S.plan);
  const planPeople = () => (S.planDemo ? { list: [...S.planDemo.byId.values()], byId: S.planDemo.byId } : people());
  const MAX_JOINERS = 14;
  const RATIO_PRESETS = ['40/4/56', '48/4/48', '60/40/0', '50/20/30', '40/10/50', '50/50/0'];
  function syncJoinerTop4(g, prevTop4) {
    if (!g) return;
    if (!Array.isArray(g.joinerPriority)) g.joinerPriority = ['', '', '', ''];
    const cur = Array.isArray(g.joiners) ? g.joiners : [];
    for (let i = 0; i < 4; i += 1) {
      const was = prevTop4 ? (prevTop4[i] || '') : '';
      const pri = g.joinerPriority[i] || '';
      const next = cur[i] ? cur[i].id : '';
      if (!pri || pri === was) g.joinerPriority[i] = next;
    }
  }
  const CUSTOM_RATIO_KEY = 'svs_custom_ratios_v1';
  function loadCustomRatios() {
    try {
      const raw = JSON.parse(localStorage.getItem(CUSTOM_RATIO_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      const seen = new Set(RATIO_PRESETS);
      const out = [];
      for (const item of raw) {
        const s = String(item || '').trim().slice(0, 24);
        if (s && !seen.has(s)) { seen.add(s); out.push(s); }
        if (out.length >= 12) break;
      }
      return out;
    } catch (e) { return []; }
  }
  function saveCustomRatios(list) {
    try { localStorage.setItem(CUSTOM_RATIO_KEY, JSON.stringify(list.slice(0, 12))); } catch (e) { /* ignore */ }
  }
  function parseRatioTriplet(val) {
    const m = String(val || '').match(/^\s*(\d{1,3})\s*\/\s*(\d{1,3})\s*\/\s*(\d{1,3})\s*$/);
    if (!m) return { inf: 50, lan: 20, mrk: 30 };
    return { inf: Math.min(100, +m[1]), lan: Math.min(100, +m[2]), mrk: Math.min(100, +m[3]) };
  }
  const cleanPct = v => { const n = parseInt(String(v || '').replace(/\D/g, ''), 10); return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0; };
  const formatCustomRatio = cr => `${cleanPct(cr.inf)}/${cleanPct(cr.lan)}/${cleanPct(cr.mrk)}`;
  const fbLive = () => LIVE && S.fb.available && S.fb.connected;
  /* Before a save: waits until Firebase has connected or failed, so that a quick save doesn't go to the Sheet, where the live plan never gets it */
  const liveReady = async () => { await joinLive(); return fbLive() && !!window.FirebasePlan; };
  /* The version of the live plan that this plan goes back to. The Sheet counts its own saves, so the number of a plan from there says nothing: 0 */
  const liveRev = plan => (plan && plan.live && plan.rev) || 0;
  const otherEditors = () => (S.editors || []).filter(e => {
    if (S.data && e.id === S.data.me.id) return false;
    if (S.fb.uid && e.uid === S.fb.uid) return false;
    return true;
  });
  const otherEditing = () => otherEditors().filter(e => e.editing);
  let planTimer = null;
  let planPinging = false;
  let scriptCache = '';
  let fbUnsub = null;
  let fbSubBattle = '';
  let fbSubOnce = '';
  let fbBooted = false;
  function prefetchScript() {
    if (scriptCache || !isScriptOwner()) return;
    fetch('backend/Code.gs', { cache: 'no-store' }).then(r => (r.ok ? r.text() : '')).then(txt => { if (txt) scriptCache = txt; }).catch(() => {});
  }
  const codeGsBtns = () => (isScriptOwner() ? `<div class="row" style="margin-top:8px">${btn('copyScript', S.copied === 'script' ? T`Copied ✓` : T`Copy Code.gs`, '', 'main')}<a class="btn" href="backend/Code.gs" download="Code.gs">${T`Download Code.gs`}</a></div>` : '');
  function clearPlanTimer() { if (planTimer) { clearInterval(planTimer); planTimer = null; } }
  function stopFirebasePlan() {
    if (fbUnsub) { try { fbUnsub(); } catch (e) { /* ignore */ } fbUnsub = null; }
    fbSubBattle = '';
  }
  /* Before something is saved: with Firebase, unless it is out of reach. Right after the page opened it may still be signing in, and then the Sheet would be the wrong place. */
  async function joinLive() {
    if (!LIVE || !canPage('plan')) return;
    if (!window.FirebasePlan) await ensureFirebasePlan();
    if (window.FirebasePlan && !S.fb.connected && !S.fb.needsAnon && !S.fb.failed) Object.assign(S.fb, await window.FirebasePlan.connect());
  }
  /* What the page says when Firebase refuses a save */
  const refusal = e => (e.code === 'permission-denied' ? Object.assign(new Error(T`The live plan did not accept this. Your access may have changed. Copy what you want to keep, then reload the page.`), { code: 'refused' }) : e);
  async function syncFirebasePlan() {
    if (!LIVE || !S.data || !S.data.battle || !canPage('plan') || !window.FirebasePlan) {
      stopFirebasePlan();
      return;
    }
    if (!S.fb.connected && !S.fb.needsAnon && !S.fb.failed) {
      const st = await window.FirebasePlan.connect();
      Object.assign(S.fb, st);
      if (S.view === 'plan' || S.view === 'roster') draw();
    }
    if (!fbLive()) return;
    const battleId = S.data.battle;
    if (fbUnsub && fbSubBattle === battleId) return;
    stopFirebasePlan();
    if (fbSubOnce !== battleId) Object.assign(S, { fbLogs: [], fbOlder: [], fbOldest: false });
    fbSubBattle = battleId;
    fbSubOnce = battleId;
    fbUnsub = window.FirebasePlan.subscribe(battleId, {
      onPlan: remote => {
        const prevRev = liveRev(S.plan);
        S.fbRemote = remote && JSON.parse(JSON.stringify(remote)); // apart from S.plan, so that what is typed on this page doesn't change it
        S.fbKnown = battleId;
        if (remote) {
          if (!S.plan || !S.plan.dirty) {
            S.plan = { ...remote, texts: remote.texts || {}, brief: remote.brief || { extraLeads: '', pets: '', plans: '' }, log: S.fbLogs.length ? S.fbLogs : ((S.plan && S.plan.log) || []), dirty: false };
            S.fbBaseGroups = JSON.parse(JSON.stringify(remote.groups));
            S.fbBaseBrief = JSON.parse(JSON.stringify(S.plan.brief));
            S.planConflict = null;
            if (prevRev && remote.rev > prevRev && (!S.data || remote.byId !== S.data.me.id)) {
              S.msg = { good: true, text: T`Updated with changes saved by ${remote.by || T`another admin`}.` };
            }
            if (S.view === 'plan') draw();
            else if (S.view === 'roster') { table.again(); table.refresh(); }
            else { table.again(); const part = $('help-groups'); if (part && S.view === 'insights') part.innerHTML = helpGroups(); }
          } else if (remote.rev > prevRev) {
            S.planConflict = { by: remote.by || '', at: remote.at || '', rev: remote.rev };
            const guard = $('plan-guard');
            if (guard) guard.innerHTML = planGuardHtml();
            const bar = $('plan-save-bar');
            if (bar) bar.innerHTML = planDirtyHtml();
          }
        } else {
          if (!S.plan) {
            S.plan = { rev: 0, groups: JSON.parse(JSON.stringify(C.GROUPS)), by: '', at: '', texts: {}, brief: { extraLeads: '', pets: '', plans: '' }, log: S.fbLogs || [], dirty: false };
          } else if (!S.plan.dirty) {
            S.plan.rev = 0;
          }
          S.fbBaseGroups = [];
          S.fbBaseBrief = { extraLeads: '', pets: '', plans: '' };
          if (S.view === 'plan' || S.view === 'roster') draw();
        }
        if (castle) castle.changed();
      },
      onPresence: editors => {
        S.editors = editors;
        if (S.view === 'plan') {
          const pres = $('plan-editors');
          if (pres) pres.innerHTML = planEditorsHtml('plan');
          if (S.plan && S.plan.dirty) {
            const bar = $('plan-save-bar');
            if (bar) bar.innerHTML = planDirtyHtml();
          }
        } else if (S.view === 'roster') {
          const pres = $('roster-editors');
          if (pres) pres.innerHTML = planEditorsHtml('roster');
        }
      },
      onLogs: logs => {
        S.fbOlder = S.fbOlder.concat(S.fbLogs.filter(e => !logs.some(x => x.id === e.id) && !S.fbOlder.some(x => x.id === e.id))).sort((a, b) => (a.at < b.at ? 1 : -1)); // those that a newer one pushed out
        S.fbLogs = logs;
        if (S.plan) S.plan.log = logs;
        if (S.view === 'plan') {
          const wrap = $('plan-log-wrap');
          if (wrap) wrap.innerHTML = planLogHtml();
        } else if (S.view === 'roster') {
          const wrap = $('roster-log-wrap');
          if (wrap) wrap.innerHTML = planLogHtml();
        }
      }
    });
    syncPresenceTimer();
  }
  function bootFirebase() {
    if (!LIVE || fbBooted || !window.FirebasePlan) return;
    fbBooted = true;
    /* The script signs a pass for the live plan, for staff alone (Code.gs, firebasePass_) */
    if (window.FirebasePlan.usePasses) window.FirebasePlan.usePasses({ on: () => !!(S.data && S.data.firebase), who: () => (S.data ? S.data.me.id : ''), get: () => ask('firebasePass', {}) });
    window.FirebasePlan.onState(st => {
      const lost = fbLive() && !st.connected && st.failed;
      const news = S.view === 'settings' && isScriptOwner() && st.pass !== S.fb.pass;
      Object.assign(S.fb, st);
      if (news) draw();
      if (!st.connected) stopFirebasePlan();
      if (lost && S.data && S.staff && !(S.plan && S.plan.dirty)) { S.fbRemote = null; loadStaff(); } // the page says that it shows the Sheet's plan now, so it has to
      if (castle) castle.changed(); // the map says when it still waits for the plan
      if (S.data && canPage('plan') && (st.connected || (!st.needsAnon && !st.failed))) syncFirebasePlan();
      else if (S.view === 'plan' || S.view === 'roster') draw();
    });
  }
  const isCollabView = v => v === 'plan' || (v === 'roster' && planner() && S.data && S.date === S.data.battle);
  function syncPresenceTimer() {
    const active = isCollabView(S.view) && (fbLive() || (S.view === 'plan' && S.staff && S.staff.planRules)) && S.plan && !document.hidden;
    if (active) {
      if (!planTimer) {
        pingPlan();
        planTimer = setInterval(() => pingPlan(), fbLive() ? 40000 : 20000);
      }
    } else {
      clearPlanTimer();
    }
  }
  async function pingPlan(opts = {}) {
    if (!S.data || !S.plan || S.assume) return;
    if (fbLive() && window.FirebasePlan) {
      if (opts.leave) { window.FirebasePlan.clearPresence(S.data.battle); return; }
      if (!planner()) return; // who only views the plan is not one of its editors
      window.FirebasePlan.setPresence(S.data.battle, {
        accountId: S.data.me.id,
        name: S.data.me.name,
        tag: S.data.me.tag,
        view: S.view === 'roster' ? 'roster' : 'plan',
        editing: S.view === 'roster' ? table.editing() : !!S.plan.dirty
      });
      return;
    }
    if (!S.token || !S.staff || !S.staff.planRules) return;
    if (planPinging && !opts.leave && !opts.force) return;
    planPinging = true;
    try {
      const out = await ask('planPresence', { date: S.data.battle, rev: S.plan.rev, editing: !!S.plan.dirty && !opts.leave, leave: !!opts.leave });
      S.editors = Array.isArray(out.editors) ? out.editors : [];
      if (!opts.leave && S.view === 'plan' && S.plan) {
        if (out.rev !== undefined && out.rev !== S.plan.rev) {
          if (!S.plan.dirty && out.plan) {
            S.plan = { ...out.plan, groups: out.plan.groups || JSON.parse(JSON.stringify(C.GROUPS)), texts: out.plan.texts || {}, log: out.plan.log || [], dirty: false };
            S.planConflict = null;
            S.msg = { good: true, text: T`Updated with changes saved by ${out.by || T`another admin`}.` };
            draw();
            return;
          }
          if (S.plan.dirty) {
            S.planConflict = { by: out.by || '', at: out.at || '', rev: out.rev };
            const guard = $('plan-guard');
            if (guard) guard.innerHTML = planGuardHtml();
            const bar = $('plan-save-bar');
            if (bar) bar.innerHTML = planDirtyHtml();
          }
        }
        const pres = $('plan-editors');
        if (pres) pres.innerHTML = planEditorsHtml();
      }
    } catch (e) { /* background presence ping should never interrupt editing */ } finally {
      planPinging = false;
    }
  }
  function planEditorsHtml(ctx = 'plan') {
    if (!fbLive() && (ctx === 'roster' || !S.staff || !S.staff.planRules)) return '';
    const others = otherEditors();
    const editing = otherEditing();
    if (!others.length) {
      const alone = ctx === 'roster' ? T`Only you are on Roster & Rally Plan right now.` : T`Only you are on the Rally Plan right now.`;
      return `<div class="rp-pres alone"><span class="rp-dot ok" aria-hidden="true"></span><span>${alone}</span></div>`;
    }
    const chips = others.map(e => `<span class="rp-ed${e.editing ? ' live' : ''}">${e.tag ? `<small>${esc(e.tag)}</small> ` : ''}<bdi>${esc(e.name)}</bdi> <em>${e.view === 'roster' ? T`Roster` : T`Rally Plan`} · ${e.editing ? T`editing` : T`viewing`}</em></span>`).join('');
    const title = ctx === 'roster'
      ? P(others.length + 1)`{0} admin on Roster & Rally Plan right now|{0} admins on Roster & Rally Plan right now`
      : P(others.length + 1)`{0} admin on the Rally Plan right now|{0} admins on the Rally Plan right now`;
    return `<div class="rp-pres ${editing.length ? 'warn' : 'info'}">
      <div class="rp-pres-top"><span class="rp-dot ${editing.length ? 'warn' : 'info'}" aria-hidden="true"></span><b>${title}</b></div>
      ${editing.length ? `<p class="rp-pres-note">${P(editing.length)`{0} other admin is editing right now. Coordinate before saving so edits don't conflict.|{0} other admins are editing right now. Coordinate before saving so edits don't conflict.`}</p>` : ''}
      <div class="rp-ed-list">${chips}</div>
    </div>`;
  }
  function planGuardHtml() {
    if (!S.planConflict) return '';
    const who = S.planConflict.by || T`Another admin`;
    return `<div class="note bad">
      <b>${T`${esc(who)} saved a newer plan while you were editing.`}</b>
      <p style="margin-top:4px">${T`Saving is paused so your changes don't overwrite theirs. Copy your changes first if you want to keep them, then load the newest plan.`}</p>
      <div class="row" style="margin-top:10px">${btn('reloadPlan', T`Load newest plan`, '', 'main')}${btn('copyPlan', S.copied === 'plan' ? T`Copied ✓` : T`Copy my changes as text`)}</div>
    </div>`;
  }
  /* Firebase (and the demo) keep a full copy of every save. The Sheet doesn't, but Google's version history of the Sheet has it. */
  const keepsCopies = () => fbLive() || !LIVE;
  /* When the plan is read from and saved to the Sheet although it belongs in Firebase, nobody must take that for the live plan */
  const offLive = () => LIVE && S.fb.ready && !fbLive() && !S.fb.needsAnon && (S.fb.failed || !S.fb.available);
  const offLiveHtml = () => (offLive() ? `<div class="note bad" role="alert"><b>${T`The live plan can't be reached right now.`}</b> ${T`This page shows the plan in the Google Sheet, and saves go there. Other admins may not see them. Tap Refresh to connect again.`}</div>` : '');
  const lastSave = () => (S.plan.rev ? `<div class="muted">${T`Last saved by ${`<b><bdi>${esc(S.plan.by)}</bdi></b>`}`}${S.plan.at ? past(S.plan.at) : ''}</div>` : `<div class="muted">${T`Nothing is saved yet for this battle.`}</div>`);
  /* Says at all times whether the plan is saved, when and by whom, and how many players are in it: an empty plan is plain to see */
  const planSavedHtml = () => {
    if (!S.plan.rev) return `<div class="note" id="plan-saved"><b>${T`Nothing is saved yet for this battle.`}</b></div>`;
    const count = key => new Set(S.plan.groups.flatMap(g => g[key].map(x => x.id))).size;
    return `<div class="note good" id="plan-saved"><b>✓ ${T`The plan is saved.`}</b> ${T`It has ${P(count('leads'))`{0} lead|{0} leads`} and ${P(count('joiners'))`{0} joiner|{0} joiners`}.`}${lastSave()}</div>`;
  };
  const lossNow = () => C.planLoss(savedGroups, S.plan.groups);
  const lossHtml = () => {
    const { gone, emptied } = lossNow();
    const names = people().byId;
    return `<div class="note bad" id="plan-dirty" role="alert"><b>${T`This save takes something out of the plan. Is that right?`}</b>
      <ul>${gone.length ? `<li>${T`No longer in any group: ${gone.map(id => `<bdi>${esc(names.has(id) ? names.get(id).name : id)}</bdi>`).join(', ')}.`}</li>` : ''}${emptied.length ? `<li>${T`Groups that are empty or removed: ${emptied.map(n => `<bdi>${esc(n)}</bdi>`).join(', ')}.`}</li>` : ''}</ul>
      ${keepsCopies() && S.plan.rev ? `<p>${T`The current plan stays in the Edit log and can be brought back.`}</p>` : ''}
      <div class="row" style="margin-top:8px">${btn('savePlan', S.busy ? T`Saving…` : T`Save anyway`, 'data-v="sure"', 'danger')}${btn('keepPlan', T`Cancel`)}</div></div>`;
  };
  const planDirtyHtml = () => {
    if (S.planConflict) return '';
    if (S.setup === 'planLoss') return lossHtml();
    const editing = otherEditing();
    const warn = editing.length ? `<p class="muted" style="margin-top:4px">${T`Also editing right now: ${editing.map(e => e.name).join(', ')}.`}</p>` : '';
    const saveLabel = S.busy ? T`Saving…` : (editing.length && S.setup === 'saveAnyway') ? T`Tap again to save anyway` : T`Save the plan`;
    return `<div class="note" id="plan-dirty"><b>${T`Not saved yet.`}</b> ${T`Other admins can't see your changes.`}${lastSave()}${warn}<div class="row" style="margin-top:8px">${btn('savePlan', saveLabel, '', 'main')}</div></div>`;
  };
  function playerOptLabel(m, prefix) {
    const base = m.tag ? `[${m.tag}] ${m.name}` : m.name;
    return prefix ? `${prefix} ${base}` : base;
  }
  function resolveSelectVal(val, allList) {
    if (!val) return '';
    if (allList.some(m => m.id === val)) return val;
    const byName = allList.find(m => m.name && m.name.toLowerCase() === String(val).trim().toLowerCase());
    return byName ? byName.id : val;
  }
  function prioritySelectHtml(gIdx, field, slotIdx, val, g, byId, allList) {
    const curVal = resolveSelectVal(val, allList);
    const joiners = Array.isArray(g.joiners) ? g.joiners : [];
    const inJoiners = new Set(joiners.map(x => x.id));
    const jOpts = joiners.map((x, idx) => {
      const m = byId.get(x.id);
      const lbl = m ? playerOptLabel(m, `#${idx + 1}`) : `#${idx + 1} ${x.id}`;
      return [x.id, lbl];
    });
    const restOpts = allList.filter(m => !inJoiners.has(m.id)).map(m => [m.id, playerOptLabel(m)]);
    const known = new Set([...jOpts.map(o => o[0]), ...restOpts.map(o => o[0])]);
    let html = `<option value="">${esc(T`Priority player`)}</option>`;
    if (curVal && !known.has(curVal)) {
      const m = byId.get(curVal);
      html += `<option value="${esc(curVal)}" selected>${esc(m ? playerOptLabel(m) : curVal)}</option>`;
    }
    if (jOpts.length) {
      html += `<optgroup label="${esc(T`Assigned joiners`)}">${jOpts.map(([id, lbl]) => `<option value="${esc(id)}"${id === curVal ? ' selected' : ''}>${esc(lbl)}</option>`).join('')}</optgroup>`;
    }
    if (restOpts.length) {
      html += `<optgroup label="${esc(T`All players`)}">${restOpts.map(([id, lbl]) => `<option value="${esc(id)}"${id === curVal ? ' selected' : ''}>${esc(lbl)}</option>`).join('')}</optgroup>`;
    }
    return `<select class="rp-pri-sel${curVal ? ' set' : ''}" data-g="${gIdx}" data-pri="${field}" data-slot="${slotIdx}" aria-label="${T`Priority player`}">${html}</select>`;
  }
  function inspectorSelectHtml(gIdx, val, g, byId, allList) {
    const curVal = resolveSelectVal(val, allList);
    const groupIds = [];
    const seen = new Set();
    [...(g.leads || []), ...(g.joiners || [])].forEach(x => {
      if (x && x.id && !seen.has(x.id)) { seen.add(x.id); groupIds.push(x.id); }
    });
    const grpOpts = groupIds.map(id => {
      const m = byId.get(id);
      return [id, m ? playerOptLabel(m) : id];
    });
    const restOpts = allList.filter(m => !seen.has(m.id)).map(m => [m.id, playerOptLabel(m)]);
    const known = new Set([...grpOpts.map(o => o[0]), ...restOpts.map(o => o[0])]);
    let html = `<option value="">${esc(T`Select inspector`)}</option>`;
    if (curVal && !known.has(curVal)) {
      const m = byId.get(curVal);
      html += `<option value="${esc(curVal)}" selected>${esc(m ? playerOptLabel(m) : curVal)}</option>`;
    }
    if (grpOpts.length) {
      html += `<optgroup label="${esc(T`Group players`)}">${grpOpts.map(([id, lbl]) => `<option value="${esc(id)}"${id === curVal ? ' selected' : ''}>${esc(lbl)}</option>`).join('')}</optgroup>`;
    }
    if (restOpts.length) {
      html += `<optgroup label="${esc(T`All players`)}">${restOpts.map(([id, lbl]) => `<option value="${esc(id)}"${id === curVal ? ' selected' : ''}>${esc(lbl)}</option>`).join('')}</optgroup>`;
    }
    return `<select class="rp-ins-sel${curVal ? ' set' : ''}" data-g="${gIdx}" data-f="inspector" aria-label="${T`Inspector`}">${html}</select>`;
  }
  function heroSlotCard(gIdx, kind, slotIdx, heroId, g, byId, allList) {
    const H = window.Heroes;
    const h = H && heroId ? H.byId(heroId) : null;
    const priField = kind === 'alt' ? 'altPriority' : kind === 'joiner' ? 'joinerPriority' : '';
    const rawPri = priField && g && Array.isArray(g[priField]) ? (g[priField][slotIdx] || '') : '';
    const autoTop = kind === 'joiner' && !rawPri && Array.isArray(g.joiners) && g.joiners[slotIdx] ? g.joiners[slotIdx].id : '';
    const priVal = rawPri || autoTop;
    const priMember = priVal ? (byId.get(priVal) || allList.find(m => m.name && m.name.toLowerCase() === String(priVal).trim().toLowerCase())) : null;
    const priName = priMember ? priMember.name : (priVal || '');
    const slotLabel = kind === 'lead'
      ? T`Lead Hero ${slotIdx + 1}`
      : priName ? `#${slotIdx + 1} · ${priName}` : T`Joiner Hero ${slotIdx + 1}`;
    const dataAttrs = `data-g="${gIdx}" data-kind="${kind}" data-slot="${slotIdx}"`;
    let card;
    if (!h) {
      card = `<button type="button" class="rp-slot empty" data-act="openHeroPick" ${dataAttrs}>
        <span class="rp-plus" aria-hidden="true">+</span>
        <b>${esc(slotLabel)}</b>
        <small>${T`Choose hero`}</small>
      </button>`;
    } else {
      const extra = kind === 'lead'
        ? (h.weaponName ? `<span class="rp-extra">${H.weaponHtml(h, 22)}<span>${esc(h.weaponName)}</span></span>` : '')
        : (h.expedition[0] ? `<span class="rp-extra">${H.skillHtml(h, h.expedition[0].idx, h.expedition[0].name, 20)}<span>${esc(h.expedition[0].name)}</span></span>` : '');
      card = `<div class="rp-slot filled">
        <button type="button" class="rp-slot-main" data-act="openHeroPick" ${dataAttrs} aria-label="${esc(`${slotLabel}: ${h.name}`)}">
          ${H.portraitHtml(h, kind === 'lead' ? 48 : 44)}
          <span class="rp-slot-body">
            <small class="rp-slot-num">${kind !== 'lead' && priName ? `#${slotIdx + 1} · <bdi>${esc(priName)}</bdi>` : esc(slotLabel)}</small>
            <b>${esc(h.name)}</b>
            ${heroBadge(h)}
            ${extra}
          </span>
        </button>
        <div class="rp-slot-acts">
          <button type="button" class="rp-mini" data-act="heroInfo" data-v="${esc(h.id)}" aria-label="${T`Details for ${esc(h.name)}`}" title="${T`Details for ${esc(h.name)}`}">i</button>
          <button type="button" class="rp-mini" data-act="clearHeroSlot" ${dataAttrs} aria-label="${T`Clear ${esc(slotLabel)}`}" title="${T`Clear slot`}">✕</button>
        </div>
      </div>`;
    }
    if (!priField) return card;
    return `<div class="rp-slot-col">${card}${prioritySelectHtml(gIdx, priField, slotIdx, priVal, g, byId, allList)}</div>`;
  }
  function ratioControl(gIdx, field, value, label, placeholder) {
    const customList = loadCustomRatios();
    const trimmed = String(value || '').trim();
    const isOpen = !!(S.customRatio && S.customRatio.g === gIdx && S.customRatio.f === field);
    const isCustomVal = !!trimmed && !RATIO_PRESETS.includes(trimmed) && !customList.includes(trimmed);
    const customChips = customList.map(p => `<span class="rp-cchip${trimmed === p ? ' active' : ''}"><button type="button" class="rp-cchip-set" data-act="setRatio" data-g="${gIdx}" data-f="${field}" data-v="${esc(p)}">${esc(p)}</button><button type="button" class="rp-cchip-del" data-act="dropCustomRatio" data-v="${esc(p)}" aria-label="${T`Remove preset`}" title="${T`Remove preset`}">×</button></span>`).join('');
    let builder = '';
    if (isOpen) {
      const cr = S.customRatio;
      const sum = cleanPct(cr.inf) + cleanPct(cr.lan) + cleanPct(cr.mrk);
      const preview = formatCustomRatio(cr);
      builder = `<div class="rp-cbox">
        <div class="rp-cfields">
          <label class="rp-cf"><span>${T`Infantry`} %</span><input type="text" inputmode="numeric" maxlength="3" data-cr="inf" value="${esc(cr.inf)}"></label>
          <span class="rp-csep" aria-hidden="true">/</span>
          <label class="rp-cf"><span>${T`Lancer`} %</span><input type="text" inputmode="numeric" maxlength="3" data-cr="lan" value="${esc(cr.lan)}"></label>
          <span class="rp-csep" aria-hidden="true">/</span>
          <label class="rp-cf"><span>${T`Marksman`} %</span><input type="text" inputmode="numeric" maxlength="3" data-cr="mrk" value="${esc(cr.mrk)}"></label>
        </div>
        <div class="rp-cfoot">
          <span class="rp-csum ${sum === 100 ? 'ok' : 'warn'}" data-cr-sum>${T`Total`}: <b>${sum}%</b> <span class="muted">(${esc(preview)})</span></span>
          <div class="row">
            <button type="button" class="btn main rp-cact" data-act="applyCustomRatio" data-v="use">${T`Apply`}</button>
            <button type="button" class="btn rp-cact" data-act="applyCustomRatio" data-v="save">${T`Save preset`}</button>
            <button type="button" class="btn link rp-cact" data-act="closeCustomRatio">${T`Cancel`}</button>
          </div>
        </div>
      </div>`;
    }
    return `<div class="rp-ratio">
      <label class="f"><span class="sr">${label}</span><input data-g="${gIdx}" data-f="${field}" maxlength="40" placeholder="${placeholder}" value="${esc(value)}"></label>
      <div class="rp-presets" role="group" aria-label="${label}">${RATIO_PRESETS.map(p => `<button type="button" class="chip-btn${trimmed === p ? ' active' : ''}" data-act="setRatio" data-g="${gIdx}" data-f="${field}" data-v="${p}">${p}</button>`).join('')}${customChips}<button type="button" class="chip-btn rp-custom-btn${isOpen || isCustomVal ? ' active' : ''}" data-act="toggleCustomRatio" data-g="${gIdx}" data-f="${field}" aria-expanded="${isOpen}">+ ${T`Custom`}</button></div>
      ${builder}
    </div>`;
  }
  function autoLeadText(g, byId) {
    const CF = window.ChatFormat;
    if (CF && typeof CF.autoLeadOrderLine === 'function') return CF.autoLeadOrderLine(g, byId);
    return (g && g.leads || []).map(x => {
      const m = byId.get(x.id);
      const name = m ? m.name : x.id;
      return x.timing ? `${name} (${x.timing})` : name;
    }).join(' › ');
  }
  /* Who takes over during the battle: one row each, with who, when and why. It is kept as a lead with that timing, in g.leads.
     When that player leads another rally until then, one tap sends the lead they replace there. */
  const switchesOf = g => (g && window.ChatFormat && window.ChatFormat.leadSwitches ? window.ChatFormat.leadSwitches(g) : []);
  const leadsNow = (g, id) => (g.leads || []).some(l => l.id === id) && !switchesOf(g).some(s => s.id === id);
  const SWITCH_WHY = { pets: K`Pet buffs end`, leave: K`Lead has to leave`, swap: K`Planned swap` };
  function switchWhoOptions(g, cur, byId) {
    const ap = activePlan();
    const here = new Set((g.leads || []).map(l => l.id));
    const seen = new Set();
    const label = id => (byId.get(id) ? playerOptLabel(byId.get(id)) : id);
    const others = ap.groups.filter(o => o !== g).flatMap(o => (o.leads || []).filter(l => !here.has(l.id) && !seen.has(l.id) && leadsNow(o, l.id)).map(l => { seen.add(l.id); return [l.id, `${label(l.id)} · ${o.name}`]; }));
    const rest = planPeople().list.filter(m => !here.has(m.id) && !seen.has(m.id)).sort((x, y) => String(x.tag || '').localeCompare(String(y.tag || '')) || C.byName(x, y)).map(m => [m.id, playerOptLabel(m)]);
    const part = (title, list) => (list.length ? `<optgroup label="${esc(title)}">${list.map(([id, text]) => `<option value="${esc(id)}">${esc(text)}</option>`).join('')}</optgroup>` : '');
    return `${cur ? `<option value="${esc(cur)}" selected>${esc(label(cur))}</option>` : `<option value="">${esc(T`Choose a player`)}</option>`}${part(T`Leads of other rallies`, others)}${part(T`All players`, rest)}`;
  }
  function leadSwitchHtml(gIdx, byId) {
    const ap = activePlan();
    const g = ap && ap.groups[gIdx];
    if (!g || !window.ChatFormat || !window.ChatFormat.leadSwitches) return '';
    const mayEdit = !!S.planDemo || can('editPlan');
    const who = id => `<b><bdi>${esc(byId.get(id) ? byId.get(id).name : id)}</bdi></b>`;
    const pickOf = (at, what, label, list, cur) => `<label class="f">${label}<select data-g="${gIdx}" data-sw="${what}" data-i="${at}"><option value="">${what === 'when' ? T`No set time` : T`No reason given`}</option>${list.map(([v, text]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
    const box = (at, id, when, why, words, drop) => `<div class="rp-switch">
      <div class="rp-switch-fields">
        <label class="f">${T`Who takes over?`}<select data-g="${gIdx}" data-sw="who" data-i="${at}">${switchWhoOptions(g, id, byId)}</select></label>
        ${pickOf(at, 'when', T`When?`, window.ChatFormat.SWITCH_WHEN.map(t => [t, t === 'mid' ? T`At midpoint` : `${t} UTC`]), when)}
        ${pickOf(at, 'why', T`Why?`, Object.entries(SWITCH_WHY).map(([v, text]) => [v, T(text)]), why)}
        ${mayEdit ? drop : ''}
      </div>${words}</div>`;
    const list = switchesOf(g).map(s => {
      const drop = `<button type="button" class="rp-mini" data-act="dropPlanPlayer" data-g="${gIdx}" data-kind="lead" data-id="${esc(s.id)}" aria-label="${T`Remove`}" title="${T`Remove`}">✕</button>`;
      if (!s.from) return box(s.at, s.id, s.when, s.why, `<p>${T`Nobody leads before ${who(s.id)} yet. Select the first lead above.`}</p>`, drop);
      const other = ap.groups.find(o => o !== g && leadsNow(o, s.id));
      const name = other ? `<b><bdi>${esc(other.name)}</bdi></b>` : '';
      const back = other && (other.leads || []).find(l => l.id === s.from);
      const next = !other ? '' : back ? (back.timing === s.timing ? `<p>${T`At the same time, ${who(s.from)} takes over ${name}.`}</p>` : '')
        : `<p>${T`${who(s.id)} leads ${name} until then.`}</p>${mayEdit ? `<button type="button" class="btn rp-add-btn" data-act="swapLeads" data-g="${gIdx}" data-id="${esc(s.id)}"><span>${T`${who(s.from)} takes over ${name}`}</span></button>` : ''}`;
      const pets = !s.when && s.why === 'pets';
      const say = pets ? T`When pet buffs end, ${who(s.id)} takes over from ${who(s.from)}.` : s.when === 'mid' ? T`At midpoint, ${who(s.id)} takes over from ${who(s.from)}.`
        : s.when ? T`From ${`${s.when} UTC`}, ${who(s.id)} takes over from ${who(s.from)}.` : T`Later, ${who(s.id)} takes over from ${who(s.from)}.`;
      const because = s.why && !pets ? ` ${T`Reason: ${T(SWITCH_WHY[s.why])}.`}` : '';
      return box(s.at, s.id, s.when, s.why, `<p>${say}${because}</p>${next}`, drop);
    }).join('');
    const first = (g.leads || []).length > switchesOf(g).length;
    if (!mayEdit || !first || g.leads.length >= 10) return list;
    return list + (S.switchDraft && S.switchDraft.key === clearKey(g, gIdx)
      ? box('new', '', S.switchDraft.when, S.switchDraft.why, '', `<button type="button" class="rp-mini" data-act="dropSwitch" aria-label="${T`Cancel`}" title="${T`Cancel`}">✕</button>`)
      : `<button type="button" class="btn rp-add-btn rp-switch-add" data-act="addSwitch" data-g="${gIdx}">+ ${list ? T`Someone takes over after that` : T`Someone takes over later`}</button>`);
  }
  function groupPlayersHtml(gIdx, kind, entries, byId, g) {
    const label = kind === 'lead' ? T`Assigned lead players` : T`Assigned joiner players`;
    const emptyText = kind === 'lead' ? T`No lead players selected yet.` : T`No joiner players selected yet.`;
    if (kind === 'lead') {
      const CF = window.ChatFormat;
      const presets = ((CF && Array.isArray(CF.LEAD_TIMINGS)) ? CF.LEAD_TIMINGS : []);
      const later = new Set(switchesOf(g || { leads: entries }).map(s => s.at));
      const first = entries.map((x, idx) => idx).filter(idx => !later.has(idx));
      const timingOptions = cur => {
        let html = `<option value="">${esc(T`Timing (optional)`)}</option>`;
        if (cur && !presets.some(p => p.v === cur)) {
          html += `<option value="${esc(cur)}" selected>${esc(cur)}</option>`;
        }
        const groups = [];
        presets.forEach(p => {
          const gName = p.group || '';
          let bucket = groups.find(b => b.name === gName);
          if (!bucket) { bucket = { name: gName, items: [] }; groups.push(bucket); }
          bucket.items.push(p);
        });
        groups.forEach(b => {
          const inner = b.items.map(p => `<option value="${esc(p.v)}"${p.v === cur ? ' selected' : ''}>${esc(p.label)}</option>`).join('');
          html += b.name ? `<optgroup label="${esc(b.name)}">${inner}</optgroup>` : inner;
        });
        return html;
      };
      const rows = first.map((idx, n) => {
        const x = entries[idx];
        const m = byId.get(x.id);
        const name = m ? m.name : x.id;
        const tag = m && m.tag ? `<small>${esc(m.tag)}</small> ` : '';
        const shift = m && m.shift === 'first' ? ` <span class="rp-shift" title="12:00–14:30 UTC">${T`First half`}</span>` : m && m.shift === 'second' ? ` <span class="rp-shift" title="14:30–17:00 UTC">${T`Second half`}</span>` : '';
        const cur = x.timing || '';
        const move = first.length > 1
          ? `<button type="button" class="rp-mv" data-act="moveLead" data-g="${gIdx}" data-i="${idx}" data-v="-1" aria-label="${T`Move up`}" title="${T`Move up`}"${n === 0 ? ' disabled' : ''}>↑</button><button type="button" class="rp-mv" data-act="moveLead" data-g="${gIdx}" data-i="${idx}" data-v="1" aria-label="${T`Move down`}" title="${T`Move down`}"${n === first.length - 1 ? ' disabled' : ''}>↓</button>`
          : '';
        return `<div class="rp-lead-row">
          <span class="rp-lead-num">${n + 1}</span>
          <span class="rp-lead-who">${tag}<bdi>${esc(name)}</bdi>${shift}</span>
          <select class="rp-lead-sel${cur ? ' set' : ''}" data-g="${gIdx}" data-lt="${idx}" aria-label="${T`Timing`}">${timingOptions(cur)}</select>
          <span class="rp-lead-acts">${move}<button type="button" data-act="dropPlanPlayer" data-g="${gIdx}" data-kind="lead" data-id="${esc(x.id)}" aria-label="${T`Remove ${esc(name)}`}" title="${T`Remove`}">✕</button></span>
        </div>`;
      }).join('');
      const preview = entries.length ? autoLeadText(g || { leads: entries }, byId) : '';
      return `<div class="rp-players rp-players-step">
        ${rows ? `<div class="rp-lead-list">${rows}</div>` : `<div class="rp-pchips"><span class="muted">${emptyText}</span></div>`}
        <div class="rp-switches" data-lswitch="${gIdx}">${leadSwitchHtml(gIdx, byId)}</div>
        ${preview ? `<div class="rp-lead-preview" data-lprev="${gIdx}"><span>${T`Lead order`}:</span> <b><bdi>${esc(preview)}</bdi></b></div>` : ''}
      </div>`;
    }
    const chips = entries.map((x, idx) => {
      const m = byId.get(x.id);
      const name = m ? m.name : x.id;
      const tag = m && m.tag ? `<small>${esc(m.tag)}</small> ` : '';
      const shift = m && m.shift === 'first' ? ` <span class="rp-shift" title="12:00–14:30 UTC">${T`First half`}</span>` : m && m.shift === 'second' ? ` <span class="rp-shift" title="14:30–17:00 UTC">${T`Second half`}</span>` : '';
      const isTop = idx < 4;
      const move = isTop
        ? (entries.length > 1
          ? `<button type="button" class="rp-jmv" data-act="moveJoiner" data-g="${gIdx}" data-i="${idx}" data-v="-1" aria-label="${T`Move up`}" title="${T`Move up`}"${idx === 0 ? ' disabled' : ''}>↑</button><button type="button" class="rp-jmv" data-act="moveJoiner" data-g="${gIdx}" data-i="${idx}" data-v="1" aria-label="${T`Move down`}" title="${T`Move down`}"${idx === entries.length - 1 ? ' disabled' : ''}>↓</button>`
          : '')
        : `<button type="button" class="rp-jmv" data-act="moveJoiner" data-g="${gIdx}" data-i="${idx}" data-v="top" aria-label="${T`Move to Top 4`}" title="${T`Move to Top 4`}">↑</button>`;
      return `<span class="rp-pchip${isTop ? ' top' : ' rest'}"><span class="rp-jnum">${idx + 1}</span><span class="rp-jwho">${tag}<bdi>${esc(name)}</bdi>${shift}</span><span class="rp-jacts">${move}<button type="button" data-act="dropPlanPlayer" data-g="${gIdx}" data-kind="${kind}" data-id="${esc(x.id)}" aria-label="${T`Remove ${esc(name)}`}" title="${T`Remove`}">✕</button></span></span>`;
    }).join('');
    return `<div class="rp-players rp-players-step">
      <div class="rp-pchips">${chips || `<span class="muted">${emptyText}</span>`}</div>
    </div>`;
  }
  function planLogHtml() {
    const live = (S.plan && Array.isArray(S.plan.log)) ? S.plan.log : [];
    const older = fbLive() ? S.fbOlder.filter(e => !live.some(x => x.id === e.id)) : [];
    const entries = live.concat(older);
    const more = fbLive() && live.length >= 40 && !S.fbOldest;
    const copies = keepsCopies() && can('editPlan');
    /* Copies began with 34.10.0. Of the saves before it, only the last one can have one: the next save added it. */
    const before = e => LIVE && e.at < '2027-01-01T08:00:00';
    const noCopy = (e, i) => before(e) && (!i || before(entries[i - 1]));
    const said = logs.planLines(entries); // as on the page Logs
    return `<details class="card kept" ${S.planLogOpen ? 'open' : ''} data-planlog>
      <summary><span>${T`Edit log`} (${entries.length}${more ? '+' : ''})</span></summary>
      ${copies ? `<p class="muted">${S.view === 'plan' ? T`Every save keeps the whole plan, as it was after that save. Open one to look at it or bring it back.` : T`To bring back an earlier plan, open the Edit log on the Rally Plan page.`}</p>` : ''}
      <div class="rp-log">${entries.map((e, i) => `<div class="rp-log-row">
        <div class="rp-log-head"><b>${said[i].by}</b><time class="muted" datetime="${esc(e.at || '')}" title="${esc(window.Logs.clock(e.at, true))}"><bdi>${esc(window.Logs.clock(e.at))}</bdi></time></div>
        ${said[i].lines}
        ${copies && S.view === 'plan' && e.id ? noCopy(e, i) ? `<p class="muted">${T`No copy: this was saved before copies were kept.`}</p>` : `<div class="row">${btn('seeCopy', T`See this version`, `data-v="${esc(e.id)}"`, 'link')}</div>` : ''}
      </div>`).join('') || `<p class="muted">${T`No edits logged yet.`}</p>`}</div>
      ${more ? `<div class="row">${btn('olderLogs', S.busy ? T`Loading…` : T`Show earlier edits`)}</div>` : ''}
    </details>`;
  }
  const plan = needStaff(() => {
    const ap = activePlan();
    const isDemo = !!S.planDemo;
    const readOnly = !isDemo && !can('editPlan');
    if (!ap) return `<div class="card"><p>${T`The plan could not be loaded. Tap Refresh in the Roster.`}</p></div>`;
    if (!window.Heroes || !window.ChatFormat) ensurePlanAssets();
    const H = window.Heroes;
    const { groups } = ap;
    const brief = ap.brief || { extraLeads: '', pets: '', plans: '' };
    const hasBrief = !!(brief.extraLeads || brief.pets || brief.plans);
    const { list: allPlayers, byId } = planPeople();
    const sortedPlayers = [...allPlayers].sort((a, b) => String(a.tag || '').localeCompare(String(b.tag || '')) || C.byName(a, b));
    const demoBar = isDemo
      ? `<div class="rp-demo-bar">
          <div>
            <b>${T`Demo Mode: Made-up battle plan`}</b>
            <p>${T`Previewing how a full battle plan looks. You can test editing groups or open Alliance Chat. Nothing here is saved to your live plan.`}</p>
          </div>
          <div class="row">${btn('openChatExport', T`View Alliance Chat Messages`, '', 'main')}${btn('togglePlanDemo', T`Exit Demo Mode`)}</div>
        </div>`
      : '';
    const readOnlyBar = readOnly ? `<div class="note">${T`Read-only view. You can review the Rally Plan and copy Alliance Chat messages, but your role cannot edit it.`}</div>` : '';
    const saveBar = isDemo
      ? ''
      : `<div id="plan-save-bar">${!readOnly && S.plan.dirty ? planDirtyHtml() : S.planConflict ? '' : planSavedHtml()}</div>`;
    const anonNote = !isDemo && !readOnly && LIVE && S.fb.needsAnon
      ? `<div class="note"><b>${T`One-time switch needed for live sync.`}</b> ${T`Turn on Anonymous sign-in in Firebase Console once, then tap Refresh.`}</div>`
      : '';
    const oldBackend = isScriptOwner() && !isDemo && !readOnly && !fbLive() && !anonNote && (!LIVE || (S.fb.ready && !S.fb.available)) && !S.staff.planRules
      ? `<div class="note"><b>${T`Hero slots and separate ratios need the updated script.`}</b> ${T`The Google Sheet still runs an older version of the tracker's script. Paste the new <b>Code.gs</b> and deploy a new version. The steps are in docs/SETUP.md, under "Later".`}${codeGsBtns()}</div>`
      : '';
    const stepHead = (n, title, right = '') => `<div class="rp-step-head"><span class="rp-step-l"><span class="rp-step-num">${T`Step ${n}`}</span><span class="rp-step-title">${title}</span></span>${right}</div>`;
    return `<div class="card">
      <div class="row spread"><h2>${T`Rally Plan`}</h2><div class="row">${btn('openChatExport', T`View Alliance Chat Messages`, '', 'main')}${btn('togglePlanDemo', isDemo ? T`Exit Demo Mode` : T`Demo Mode`)}${isDemo ? '' : btn('reload', S.busy ? T`Loading…` : T`Refresh`)}</div></div>
      <p class="muted">${isDemo ? T`Everything in this battle plan is made up.` : T`For ${esc(longDate(S.data.battle))}. Only staff with access to the Rally Plan see this page.`} ${H ? T`Heroes up to Gen ${H.MAX_GEN}.` : ''}</p>
      ${demoBar}${readOnlyBar}
      ${isDemo ? '' : `<div id="plan-editors">${planEditorsHtml()}</div><div id="plan-guard">${planGuardHtml()}</div>`}
      ${message()}${anonNote}${readOnly || isDemo ? '' : offLiveHtml()}${oldBackend}${saveBar}
    </div>
    <fieldset class="rp-fieldset" ${readOnly ? 'disabled' : ''}>
    ${groups.map((g, i) => {
      const r = C.groupRules(g);
      const rosterCount = g.leads.length + g.joiners.length;
      const autoLead = autoLeadText(g, byId);
      const altHeroes = Array.isArray(g.altHeroes) ? g.altHeroes : ['', '', '', ''];
      const hasAlt = !!(g.altLabel || g.altRatio || altHeroes.some(Boolean));
      const leadBtn = readOnly ? '' : `<button type="button" class="btn rp-add-btn" data-act="openPlayerPick" data-g="${i}" data-kind="lead">+ ${T`Select players`}</button>`;
      const joinBtn = readOnly ? '' : `<button type="button" class="btn rp-add-btn" data-act="openPlayerPick" data-g="${i}" data-kind="joiner">+ ${T`Select players`}</button>`;
      return `<div class="card rp-card">
        <div class="rp-head">
          <div class="rp-head-fields">
            <label class="f rp-name">${T`Group`}<input data-g="${i}" data-f="name" maxlength="40" value="${esc(g.name)}"></label>
          </div>
          <div class="row">
            ${rosterCount ? `<span class="pill">${T`${rosterCount} assigned`}</span>` : ''}
            ${readOnly || isCleared(g) ? '' : btn('askClear', T`Clear this rally`, `data-v="${i}"`, 'link')}
            ${readOnly ? '' : btn('dropGroup', S.setup === `drop${i}` ? T`Tap again to remove the group` : T`Remove the group`, `data-v="${i}"`, 'link')}
          </div>
        </div>
        ${!readOnly && S.setup === clearKey(g, i) ? `<div class="note bad" role="alert"><b>${T`Are you sure you want to clear ${`<bdi>${esc(g.name)}</bdi>`}?`}</b> ${T`This empties its players, heroes, ratios, inspector and notes. Its name and all other rallies stay as they are.`}<div class="row" style="margin-top:8px">${btn('clearGroup', T`Yes, clear it`, `data-v="${i}"`, 'danger')}${btn('keepGroup', T`Cancel`)}</div></div>` : ''}
        ${!readOnly && S.cleared && S.cleared.now === g && isCleared(g) ? `<div class="note" role="status"><b>${T`This rally is cleared.`}</b> ${isDemo ? '' : T`The others see it after you save the plan.`}<div class="row" style="margin-top:8px">${btn('undoClear', T`Undo`, `data-v="${i}"`)}</div></div>` : ''}
        <section class="rp-sec">
          <div class="rp-sec-head"><h3>${T`Rally Lead`}</h3><span class="muted">${T`3 hero slots & required troop ratio`}</span></div>
          <div class="rp-step">
            ${stepHead(1, `${T`Assign lead players`} (${(g.leads || []).length - switchesOf(g).length})`, leadBtn)}
            ${groupPlayersHtml(i, 'lead', g.leads || [], byId, g)}
          </div>
          <div class="rp-step">
            ${stepHead(2, T`Choose lead heroes`)}
            <div class="rp-slots-box"><div class="rp-slots rp-slots-3">${[0, 1, 2].map(slot => heroSlotCard(i, 'lead', slot, r.leadHeroes[slot], g, byId, sortedPlayers)).join('')}</div></div>
          </div>
          <div class="rp-step">
            ${stepHead(3, T`Configure rally lead ratio`)}
            ${ratioControl(i, 'leadRatio', r.leadRatio, T`Rally lead ratio`, '50/20/30')}
          </div>
          <div class="rp-step">
            ${stepHead(4, T`Notes`)}
            <input data-g="${i}" data-f="leadNote" maxlength="100" placeholder="${esc(autoLead || T`Lead order / timing`)}" aria-label="${T`Notes`}" value="${esc(g.leadNote || '')}">
          </div>
        </section>
        <section class="rp-sec">
          <div class="rp-sec-head"><h3>${T`Rally Joiner`}</h3><span class="muted">${T`Up to 14 joiners · Top 1–4 skill heroes`}</span></div>
          <div class="rp-step">
            ${stepHead(1, `${T`Assign joiner players`} (${(g.joiners || []).length}/${MAX_JOINERS})`, joinBtn)}
            ${groupPlayersHtml(i, 'joiner', g.joiners || [], byId)}
          </div>
          <div class="rp-step">
            ${stepHead(2, T`Top 1–4 joiner heroes`)}
            <div class="rp-slots-box"><div class="rp-slots rp-slots-4">${[0, 1, 2, 3].map(slot => heroSlotCard(i, 'joiner', slot, r.joinerHeroes[slot], g, byId, sortedPlayers)).join('')}</div></div>
          </div>
          <div class="rp-step">
            ${stepHead(3, T`Configure rally joiner ratio`)}
            ${ratioControl(i, 'joinerRatio', r.joinerRatio, T`Rally joiner ratio`, '40/4/56')}
          </div>
          <div class="rp-meta rp-meta-steps">
            <div class="rp-step">
              ${stepHead(4, T`Configure inspector`)}
              ${inspectorSelectHtml(i, g.inspector || '', g, byId, sortedPlayers)}
            </div>
            <div class="rp-step">
              ${stepHead(5, T`Notes`)}
              <input data-g="${i}" data-f="note" maxlength="200" placeholder="${T`Optional group note`}" aria-label="${T`Group note`}" value="${esc(g.note || '')}">
            </div>
          </div>
          <details class="rp-alt" ${hasAlt ? 'open' : ''}>
            <summary><span>${T`Alternate / Plan C joiners (optional)`}</span><span aria-hidden="true">▾</span></summary>
            <div class="rp-alt-body">
              <div class="rp-alt-row">
                <label class="f">${T`Label`}<input data-g="${i}" data-f="altLabel" maxlength="60" placeholder="PLAN C" value="${esc(g.altLabel || '')}"></label>
                <label class="f">${T`Ratio`}<input data-g="${i}" data-f="altRatio" maxlength="40" placeholder="40/10/50" value="${esc(g.altRatio || '')}"></label>
              </div>
              <div class="rp-slots-box"><div class="rp-slots rp-slots-4">${[0, 1, 2, 3].map(slot => heroSlotCard(i, 'alt', slot, altHeroes[slot] || '', g, byId, sortedPlayers)).join('')}</div></div>
            </div>
          </details>
        </section>
      </div>`;
    }).join('')}
    <details class="card kept" ${S.briefOpen || hasBrief ? 'open' : ''} data-briefbox>
      <summary><span>${T`SFC Battle Brief (Extra leads, Pets, Plans)`}</span></summary>
      <div class="rp-brief-grid">
        <label class="f">${T`Extra leads`}<textarea data-brief="extraLeads" maxlength="400" placeholder="${T`Backup and as-available leads`}">${esc(brief.extraLeads || '')}</textarea></label>
        <label class="f">${T`Pets schedule`}<textarea data-brief="pets" maxlength="500" placeholder="${T`Pet activation and swap schedule`}">${esc(brief.pets || '')}</textarea></label>
        <label class="f">${T`Battle plans (Plan A / B / C)`}<textarea data-brief="plans" maxlength="800" placeholder="${T`Plan A, Plan B, Plan C overview`}">${esc(brief.plans || '')}</textarea></label>
      </div>
    </details>
    </fieldset>
    <div class="card"><div class="row">${readOnly ? '' : btn('addGroup', T`Add a group`)}${!readOnly && !isDemo && S.plan.dirty && !S.planConflict ? btn('savePlan', S.busy ? T`Saving…` : T`Save the plan`, '', 'main') : ''}${btn('openChatExport', T`View Alliance Chat Messages`, '', 'main')}${isDemo ? btn('togglePlanDemo', T`Exit Demo Mode`) : ''}</div>${document.documentElement.lang === 'en' ? '' : `<p class="muted">${T`The copied plan is in English.`}</p>`}</div>
    ${isDemo ? '' : `<div id="plan-log-wrap">${planLogHtml()}</div>`}`;
  });

  /* ---------- Castle map: castle-page.js ---------- */
  function castleMap() {
    if (canPage('castle') && !S.staff) return needStaff(() => '')();
    if (!castle && !castleFail) ensureCastle();
    return castle ? castle.html() : `<div class="card"><h2>${T`Castle Map`}</h2>${castleFail ? `<p>${T`This page could not be loaded. Check your connection.`}</p><div class="row">${btn('castleAgain', T`Try again`)}</div>` : `<p class="muted">${T`Loading…`}</p>`}</div>`;
  }

  /* ---------- Live Battle: battle-page.js ---------- */
  function liveBattle() {
    if (canPage('plan') && !S.staff) return needStaff(() => '')();
    if (!battle && !battleFail) ensureBattle();
    return battle ? battle.html() : `<div class="card"><h2>${T`Live Battle`}</h2>${battleFail ? `<p>${T`This page could not be loaded. Check your connection.`}</p><div class="row">${btn('battleAgain', T`Try again`)}</div>` : `<p class="muted">${T`Loading…`}</p>`}</div>`;
  }

  /* ---------- Chief names that an admin corrected for the Roster ----------
     The profile keeps the registered name (core.js, named). Code.gs is pasted by hand, so it can be older than the page and not know this yet. */
  const noNames = () => `<div class="note"><b>${T`Names can't be corrected here yet.`}</b>${isScriptOwner() ? ` ${T`The Google Sheet still runs an older version of the tracker's script. Paste the new <b>Code.gs</b> and deploy a new version. The steps are in docs/SETUP.md, under "Later".`}` : ''}</div>`;
  const registered = m => T`Registered as ${`<b><bdi>${esc(C.ownName(m))}</bdi></b>`}.`;
  const newName = value => `<label class="f">${T`Name in the Roster`}<input data-newname dir="auto" maxlength="60" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(value)}"><small>${T`Exactly as in the game. You can copy and paste it.`}</small></label>`;
  /* An empty name takes the correction back */
  function saveName(m, name) {
    const to = name.trim();
    S.about = '';
    if (name && !to) { S.msg = { text: T`Please enter the Chief Name.` }; draw(); return; }
    if (to === m.name) { S.msg = { text: T`There is nothing to save yet.` }; draw(); return; }
    work(async () => {
      let out;
      try { out = await ask('fixName', { id: m.id, own: C.ownName(m), was: m.name, name: to }); } catch (e) { if (e.code === 'changed') await getStaff().catch(() => {}); throw e; }
      replace(out.member);
      S.staff.names = out.names;
      S.act = null;
      const is = member(m.id);
      const twin = S.staff.members.some(y => y.manual && C.sameName(y, is));
      return `${is.own === undefined ? T`The registered name shows again: ${C.apart(is.name)}` : T`Saved. The Roster now shows ${C.apart(is.name)}`}${twin ? `. ${T`A row added by hand has the same name. Open that row in the Roster and choose who it is, so that the player is not there twice.`}` : ''}`;
    });
  }

  /* ---------- Admin & Access Control (RBAC presets & guardrails) ---------- */
  function makeAccessDraft(m) {
    const ownTag = ownScopeTag();
    const defaultPreset = ownTag ? 'rep_editor' : 'rep_editor';
    if (!m) {
      const p = JSON.parse(JSON.stringify(C.ROLE_PRESETS[defaultPreset]));
      return { id: '', isNew: true, role: p.role, preset: defaultPreset, roleTag: ownTag || '', access: C.sanitizeAccess(p.role, p, S.data.settings), sure: false };
    }
    const existing = accessOfMember(m);
    const preset = m.role ? C.presetOf(m, S.data.settings, S.staff.members) : defaultPreset;
    const base = existing ? JSON.parse(JSON.stringify(existing)) : JSON.parse(JSON.stringify(C.ROLE_PRESETS[defaultPreset]));
    const role = m.role || C.ROLE_PRESETS[defaultPreset].role;
    return { id: m.id, isNew: false, role, preset, roleTag: ownTag || m.roleTag || m.tag || '', access: C.sanitizeAccess(role, base, S.data.settings), sure: false };
  }
  /* Was anything chosen in Add staff or Edit access? */
  function accessChanged(ed) {
    if (ed.isNew) return !!ed.id || ed.sure || ed.roleTag !== makeAccessDraft(null).roleTag || JSON.stringify(ed.access) !== JSON.stringify(makeAccessDraft(null).access);
    const was = makeAccessDraft(member(ed.id));
    return ed.sure || ed.roleTag !== was.roleTag || JSON.stringify(ed.access) !== JSON.stringify(was.access);
  }
  /* An older Code.gs keeps the role alone, so the switches are kept in Firebase. When that fails there, they are not saved at all. */
  async function keepAccess(id, role, roleTag, access) {
    if (!LIVE || S.staff.rbac) return;
    const fp = await ensureFirebasePlan();
    const kept = fp && await fp.saveStaffAccess(id, { role, roleTag, access, by: S.data.me.name, byId: S.data.me.id }).catch(() => null);
    if (!kept) throw Object.assign(new Error(K`The role is saved, but its switches are not. Please try again.`), { code: 'access' });
  }
  /* Who may do nothing but plan, or only look, is a planner. An older Code.gs knows the role alone, and "admin" there may do everything. */
  function roleFor(a) {
    if (a.manageAdmins) return 'admin';
    if (a.scope !== 'all') return 'rep';
    const plans = (a.editPlan || a.editCastle) && !a.verify && !a.editProfile && !a.manageMembers && !a.manageSettings;
    return plans || !C.ACCESS_FUNCS.some(k => a[k]) ? 'planner' : 'admin';
  }
  /* An older Code.gs knows no castle map, so its two switches don't show and follow those of the Rally Plan */
  function withoutCastle(a) { if (!S.data.castle) { a.editCastle = a.editPlan; a.pages.castle = a.pages.plan || a.editPlan; } }
  function detectPreset(ed) {
    const a = ed.access;
    for (const [id, p] of Object.entries(C.ROLE_PRESETS)) {
      if (a.scope === p.scope && C.ACCESS_PAGES.every(k => !!a.pages[k] === !!p.pages[k]) && C.ACCESS_FUNCS.every(k => !!a[k] === !!p[k])) return id;
    }
    return 'custom';
  }
  function accessScopeLabel(m) {
    const a = accessOfMember(m);
    if (!a) return '';
    if (a.scope === 'all') return T`All alliances`;
    const tag = esc(m.roleTag || m.tag);
    return a.viewAll ? T`${tag} only · Views all alliances` : T`${tag} only`;
  }
  function accessSummaryLine(m) {
    const a = accessOfMember(m);
    if (!a) return '';
    const preset = C.presetOf(m, S.data.settings, S.staff.members);
    if (preset === 'site_admin') return T`Full access to every page, setting & role`;
    if (preset === 'alliance_admin') return T`Full control & create roles for own alliance`;
    if (preset === 'planner') return T`Roster, State Sheet & Rally Plan (all alliances)`;
    if (preset === 'rep_editor') return T`Own alliance: verify, add & edit player accounts`;
    if (preset === 'rep_viewer') return T`View only`;
    const parts = [];
    if (a.manageAdmins) parts.push(a.scope === 'all' ? T`Manage all roles` : T`Create alliance roles`);
    if (a.editPlan) parts.push(T`Edit Rally Plan & roster assignments`);
    else if (a.pages.plan) parts.push(T`View Rally Plan`);
    if (S.data.castle && a.editCastle) parts.push(T`Edit the castle map`);
    else if (S.data.castle && a.pages.castle) parts.push(T`View the castle map`);
    if (a.pages.logs) parts.push(T`View Logs`);
    if (a.editProfile) parts.push(T`Add & edit profiles`);
    if (a.verify) parts.push(T`Verify`);
    if (a.manageMembers) parts.push(T`PIN & Remove`);
    if (a.markAttendance) parts.push(T`Mark attendance`);
    if (a.manageSettings) parts.push(T`Site settings`);
    return parts.length ? parts.join(' · ') : T`View only`;
  }
  function accessFormHtml(ed, inPopup = false) {
    const master = isMasterAdmin();
    const ownTag = ownScopeTag();
    const target = ed.id ? member(ed.id) : null;
    const allPresets = [
      ['site_admin', T`Super Admin`, T`Full access to every page, setting & role`],
      ['alliance_admin', T`Alliance Admin`, T`Full control & create roles for own alliance`],
      ['planner', T`Rally Planner`, T`Roster, State Sheet & Rally Plan (all alliances)`],
      ['rep_editor', T`Alliance Rep (R4)`, T`Own alliance: verify, add & edit player accounts`],
      ['rep_viewer', T`Alliance Rep (View only)`, T`Own alliance: view only (toggle other alliances)`]
    ];
    const presets = master ? allPresets : allPresets.filter(([id]) => ['alliance_admin', 'rep_editor', 'rep_viewer'].includes(id));
    const selfId = S.assume && S.assume.memberId ? S.assume.memberId : S.data.me.id;
    const eligible = ed.isNew ? visibleMembers()
      .filter(m => !m.manual && m.id !== selfId && (master || (String(m.tag || '').toUpperCase() === ownTag && !(accessOfMember(m) && accessOfMember(m).scope === 'all'))))
      .sort((a, b) => a.tag.toUpperCase().localeCompare(b.tag.toUpperCase()) || C.byName(a, b)) : [];
    const a = ed.access;
    const isOwn = a.scope === 'own';
    const pageLabels = [
      ['roster', T`Roster`],
      ['insights', T`Insights`],
      ['history', T`History`],
      ['sheet', T`State Sheet`],
      ['settings', master ? T`Admin / Settings` : T`Alliance Admin`]
    ];
    const funcLabels = [
      ['verify', T`Verify & ask to fix`],
      ['editProfile', T`Add & edit player accounts (profile & troops)`],
      ['manageMembers', T`Reset passwords and PINs, remove members`],
      ['fixNames', T`Correct chief names`],
      ['markAttendance', T`Mark battle attendance`],
      ...(master ? [['manageSettings', T`Manage site settings & registration code`]] : []),
      ['manageAdmins', isOwn ? T`Create & manage roles for own alliance` : T`Manage all admins & roles (Super Admin)`]
    ];
    const masterCount = S.staff.members.filter(m => C.isMasterAdmin(m, S.data.settings, S.staff.members)).length;
    const lastMaster = !!(target && C.isMasterAdmin(target, S.data.settings, S.staff.members) && masterCount <= 1);
    const saveAct = inPopup ? 'setRole' : 'saveAccess';
    const cancelAct = inPopup ? 'staffAct' : 'closeAccessEdit';
    const cancelAttr = inPopup ? `data-id="${esc(ed.id)}" data-v=""` : '';
    return `<div class="acc-editor stack">
      ${ed.isNew ? `<label class="f">${T`Choose player`}<select data-accwho>${options(eligible.map(m => [m.id, `[${m.tag}] ${C.apart(m.name)}${m.role ? ` (${roleShort(m)})` : ''}`]), ed.id, T`Choose a registered player`)}</select></label>`
        : `<div class="row spread"><div><b><bdi>${esc(target ? target.name : '')}</bdi></b> <span class="muted">${target ? `${esc(target.tag)} · ${esc(target.id)}` : ''}</span></div>${target && target.role ? `<span class="pill">${roleText(target)}</span>` : ''}</div>`}
      <div class="note"><b>${T`Ask them in the game first whether they registered here themselves.`}</b> ${T`The tracker cannot prove who registered an Account ID.`}</div>
      <div class="stack" style="gap:8px">
        <span class="acc-lbl">${T`Role preset`}</span>
        <div class="acc-presets">${presets.map(([id, title, desc]) => `<button type="button" class="acc-preset${ed.preset === id ? ' on' : ''}" data-act="pickPreset" data-v="${id}" data-in="${inPopup ? 'popup' : 'page'}"><b>${title}</b><small>${desc}</small></button>`).join('')}</div>
      </div>
      <div class="acc-box stack">
        <span class="acc-lbl">${T`Alliance scope & visibility`}</span>
        ${master ? `<div class="seg" role="group" aria-label="${T`Alliance scope`}">
          <button type="button" data-act="setAccessScope" data-v="all" data-in="${inPopup ? 'popup' : 'page'}" aria-pressed="${!isOwn}">${T`All alliances`}</button>
          <button type="button" data-act="setAccessScope" data-v="own" data-in="${inPopup ? 'popup' : 'page'}" aria-pressed="${isOwn}">${T`Own alliance only`}</button>
        </div>` : `<p class="muted" style="margin:0">${T`Locked to alliance ${esc(ownTag)}. Alliance Admins can only create roles inside their own alliance.`}</p>`}
        ${isOwn ? `<div class="fields" style="align-items:end">
          <label class="f" style="max-width:180px">${T`Assigned alliance`}<input data-acctag data-caps maxlength="3" value="${esc(ownTag || ed.roleTag || (target ? target.tag : ''))}" ${ownTag ? 'readonly disabled' : ''}></label>
          <label class="check" style="margin-bottom:8px"><input type="checkbox" data-accviewall data-in="${inPopup ? 'popup' : 'page'}" ${a.viewAll ? 'checked' : ''}> ${T`Can view other alliances (read-only)`}</label>
        </div>
        <p class="muted" style="margin:0">${a.viewAll ? T`Can view other alliances in Roster, Insights & State Sheet, but can only edit members inside their own alliance.` : T`Can only see and manage members inside their own alliance.`}</p>` : `<p class="muted" style="margin:0">${T`Can view and act across all alliances according to the permissions below.`}</p>`}
      </div>
      ${master ? `<div class="acc-box stack">
        <span class="acc-lbl">${T`Rally Plan`}</span>
        <div class="acc-switches">
          <label class="acc-switch"><span>${T`View Rally Plan`}</span><input type="checkbox" role="switch" data-accpage="plan" data-in="${inPopup ? 'popup' : 'page'}" ${a.pages.plan ? 'checked' : ''} ${a.editPlan || a.editCastle ? 'disabled' : ''}></label>
          <label class="acc-switch"><span>${T`Edit Rally Plan & roster assignments`}</span><input type="checkbox" role="switch" data-accfunc="editPlan" data-in="${inPopup ? 'popup' : 'page'}" ${a.editPlan ? 'checked' : ''}></label>
        </div>
        ${a.editPlan ? `<p class="muted" style="margin:0">${T`Editing includes viewing.`}</p>` : ''}
        ${a.pages.plan && isOwn && !a.viewAll ? `<p class="muted" style="margin:0">${T`Players of other alliances show there as Account IDs, unless this person can view other alliances.`}</p>` : ''}
      </div>${S.data.castle ? `<div class="acc-box stack">
        <span class="acc-lbl">${T`Castle Map`}</span>
        <div class="acc-switches">
          <label class="acc-switch"><span>${T`View the castle map`}</span><input type="checkbox" role="switch" data-accpage="castle" data-in="${inPopup ? 'popup' : 'page'}" ${a.pages.castle ? 'checked' : ''} ${a.editCastle ? 'disabled' : ''}></label>
          <label class="acc-switch"><span>${T`Edit the castle map`}</span><input type="checkbox" role="switch" data-accfunc="editCastle" data-in="${inPopup ? 'popup' : 'page'}" ${a.editCastle ? 'checked' : ''}></label>
        </div>
        ${a.editCastle ? `<p class="muted" style="margin:0">${T`Editing includes viewing, and seeing the Rally Plan, because the map takes the leads and joiners from there.`}</p>` : ''}
      </div>` : ''}${S.staff.logs ? `<div class="acc-box stack">
        <span class="acc-lbl">${T`Logs`}</span>
        <div class="acc-switches">
          <label class="acc-switch"><span>${T`View Logs`}</span><input type="checkbox" role="switch" data-accpage="logs" data-in="${inPopup ? 'popup' : 'page'}" ${a.pages.logs ? 'checked' : ''} ${a.manageAdmins && !isOwn ? 'disabled' : ''}></label>
        </div>
        <p class="muted" style="margin:0">${a.manageAdmins && !isOwn ? T`Super Admins always see the Logs.` : T`The Logs show the edits of all alliances.`}</p>
      </div>` : ''}` : ''}
      <div class="acc-box stack">
        <span class="acc-lbl">${T`Pages they can view`}</span>
        <div class="acc-grid">${pageLabels.map(([k, label]) => {
          const locked = k === 'settings' || (k === 'history' && a.markAttendance); // Settings comes with managing roles or site settings
          return `<label class="check"><input type="checkbox" data-accpage="${k}" data-in="${inPopup ? 'popup' : 'page'}" ${a.pages[k] ? 'checked' : ''} ${locked ? 'disabled' : ''}> ${label}</label>`;
        }).join('')}</div>
      </div>
      <div class="acc-box stack">
        <span class="acc-lbl">${T`Functions they can use`}</span>
        <div class="acc-grid">${funcLabels.map(([k, label]) => `<label class="check"><input type="checkbox" data-accfunc="${k}" data-in="${inPopup ? 'popup' : 'page'}" ${a[k] ? 'checked' : ''}> ${label}</label>`).join('')}</div>
      </div>
      <label class="check"><input type="checkbox" data-accsure data-in="${inPopup ? 'popup' : 'page'}" ${ed.sure ? 'checked' : ''}> ${T`I confirmed it with them in the game`}</label>
      <div class="row">
        ${btn(saveAct, S.busy ? T`Saving…` : T`Save access`, `data-id="${esc(ed.id)}" ${!ed.id || !ed.sure || S.busy ? 'disabled' : ''}`, 'main')}
        ${!ed.isNew && target && target.role ? btn('revokeAccess', T`Remove staff role`, `data-id="${esc(ed.id)}" data-in="${inPopup ? 'popup' : 'page'}" ${lastMaster || S.busy ? 'disabled' : ''}`, 'danger') : ''}
        ${btn(cancelAct, T`Cancel`, cancelAttr)}
      </div>
      ${lastMaster ? `<p class="muted" style="margin:0">${T`At least one Super Admin must remain.`}</p>` : ''}
    </div>`;
  }
  function accessPanel() {
    const master = isMasterAdmin();
    const ownTag = ownScopeTag();
    /* Highest first. The names are those that roleShort gives. */
    const order = [T`Super Admin`, T`State Admin`, T`Alliance Admin`, T`Rally Planner`, T`Alliance Rep (R4)`, T`Alliance Rep`, T`Alliance Rep (View only)`];
    const tierOf = m => order.indexOf(roleShort(m));
    const team = visibleMembers()
      .filter(m => m.role && !m.manual && (master || String(m.roleTag || m.tag || '').toUpperCase() === ownTag))
      .sort((a, b) => tierOf(a) - tierOf(b) || a.tag.toUpperCase().localeCompare(b.tag.toUpperCase()) || C.byName(a, b));
    const roleCls = m => {
      const a = accessOfMember(m);
      if (a && a.manageAdmins && a.scope === 'all') return 'master';
      if (a && a.manageAdmins) return 'aadmin';
      if (m.role === 'planner') return 'planner';
      return '';
    };
    const selfId = S.assume && S.assume.memberId ? S.assume.memberId : S.data.me.id;
    const assumeBox = canAssume() && !S.assume ? (() => {
      const p = S.assumePick;
      const isOwnPick = ['alliance_admin', 'rep_editor', 'rep_viewer'].includes(p.preset);
      const tags = allTags();
      const curTag = p.tag && tags.includes(p.tag) ? p.tag : (S.data.me.tag ? S.data.me.tag.toUpperCase() : tags[0] || '');
      const presets = [
        ['site_admin', T`Super Admin`],
        ['alliance_admin', T`Alliance Admin`],
        ['planner', T`Rally Planner`],
        ['rep_editor', T`Alliance Rep (R4)`],
        ['rep_viewer', T`Alliance Rep (View only)`],
        ['member', T`Regular Player`]
      ];
      return `<div class="assume-row">
        <div class="assume-row-head"><b>${T`Assume role`}</b> <span class="muted">${T`Preview what another access level sees.`}</span></div>
        <div class="assume-ctrl">
          <select data-assumepreset aria-label="${T`Preview as role`}">${options(presets, p.preset)}</select>
          ${isOwnPick && tags.length ? `<select data-assumetags aria-label="${T`Alliance`}">${options(tags, curTag)}</select>
            <label class="check assume-chk"><input type="checkbox" data-assumeall ${p.viewAll ? 'checked' : ''}> ${T`View other alliances`}</label>` : ''}
          ${btn('startAssume', T`Preview`, '', 'x')}
        </div>
      </div>`;
    })() : '';
    const staffRow = m => {
      const self = m.id === selfId;
      const canEdit = canManageTargetRole(m);
      const canPrev = canAssume() && !S.assume && !self;
      return `<div class="acc-item">
        <div class="acc-main">
          <div class="acc-top">
            <div class="acc-id"><b><bdi>${esc(m.name)}</bdi></b><span class="acc-meta">${esc(m.tag)} · ${esc(m.id)}${self ? ` · ${T`You`}` : ''}</span></div>
            <span class="acc-scope">${accessScopeLabel(m)}</span>
          </div>
          <div class="acc-desc">${accessSummaryLine(m)}</div>
        </div>
        ${canPrev || canEdit ? `<div class="acc-act">${canPrev ? btn('assumeMember', T`Preview`, `data-id="${m.id}"`, 'x') : ''}${canEdit ? btn('openAccessEdit', T`Edit access`, `data-id="${m.id}"`, 'x') : ''}</div>` : ''}
      </div>`;
    };
    const groups = order.map((title, i) => [title, team.filter(m => tierOf(m) === i)]).filter(([, list]) => list.length);
    return `<div class="card stack" id="access">
      <div class="row spread">
        <div>
          <h2>${master ? T`Admin & Access Control` : T`Alliance Access Control (${esc(ownTag)})`}</h2>
          <p class="muted" style="margin:4px 0 0">${master ? T`Assign role presets and guardrails so each admin, planner, or alliance rep only edits what they should.` : T`Create and manage roles for ${esc(ownTag)}. Alliance Admins and R4 Reps are locked to your alliance.`}</p>
        </div>
        ${btn('openAccessAdd', `+ ${T`Add staff`}`, '', 'main')}
      </div>
      ${S.about === 'access' && !S.accessEdit ? message() : ''}
      ${!S.staff.rbac && isScriptOwner() ? (S.fb.connected || S.staff.fbRbac ? `<div class="note good"><b>${T`Role presets & guardrails sync live via Firebase.`}</b> ${T`You can manage access right now from phone or desktop. Updating <b>Code.gs</b> later adds backup enforcement in Google Sheets too.`}${codeGsBtns()}</div>` : `<div class="note"><b>${T`Update Code.gs to enforce guardrails on the server.`}</b> ${T`The Google Sheet still runs an older script. Paste the updated <b>Code.gs</b> and deploy a new version so these role presets and alliance guardrails are enforced everywhere.`}${codeGsBtns()}</div>`) : ''}
      ${assumeBox}
      ${groups.map(([title, list]) => `<section class="acc-group"><h3 class="acc-role ${roleCls(list[0])}">${title} <span class="acc-count">${list.length}</span></h3><div class="acc-list">${list.map(staffRow).join('')}</div></section>`).join('') || `<p class="muted">${T`No staff roles assigned yet.`}</p>`}
    </div>`;
  }

  /* ---------- Settings / Admin ---------- */
  const settings = needStaff(() => {
    const s = S.data.settings;
    const canAdmin = can('manageAdmins');
    const canSet = can('manageSettings');
    return `${canAdmin ? accessPanel() : ''}
      ${canSet ? `<div class="card"><h2>${T`Settings`}</h2>${S.about === 'access' ? '' : message()}
      <label class="f" style="max-width:280px">${T`Next battle`}<span class="datebox"><b data-dateshown>${esc(capsDate(S.data.battle))}</b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 2.5v4M16 2.5v4"/></svg><input type="date" data-date value="${esc(S.data.battle)}"></span><small>${T`SvS comes every 28 days, and the tracker moves on by itself after 17:00 UTC. Change this only when the state moves the battle. Times already saved stay with their old date.`}</small></label>
      <div class="row">${btn('setDate', T`Save the date`)}${s.date ? btn('setDate', T`Back to every 28 days`, 'data-v="auto"', 'link') : ''}</div>
      <label class="check"><input type="checkbox" data-setting="closed" ${s.closed ? 'checked' : ''}> ${T`Close registration. Registered players can still sign in.`}</label>
      <label class="check"><input type="checkbox" data-setting="seeAll" ${s.seeAll ? 'checked' : ''}> ${T`Default for older representatives without custom visibility: allow viewing every alliance.`}</label></div>
      <div class="card"><h3>${T`Registration code`}</h3>${S.staff.code ? `<div class="pin">${esc(S.staff.code)}</div><p class="muted">${T`New players need this code to register. Share it in the alliance chats only. Players who are registered don't need it.`}</p>` : `<p class="muted">${T`Off. Anyone who has the link can register. With a code, only players who have it can.`}</p>`}
      <div class="row">${S.setup === 'code' ? btn('setCode', T`Yes, make a new code`, 'data-v="on"') + btn('setup', T`Keep this one`, 'data-v=""') : S.staff.code ? btn('setup', T`New code`, 'data-v="code"') : btn('setCode', T`Turn it on`, 'data-v="on"', 'main')}${S.staff.code && S.setup !== 'code' ? btn('setCode', T`Turn it off`, 'data-v=""', 'link') : ''}</div>${S.setup === 'code' ? `<p class="muted">${T`The old code stops working at once.`}</p>` : ''}</div>` : ''}
      ${canSet && isScriptOwner() ? `<div class="card"><h3>${T`Google Sheet script (Code.gs)`}</h3><p class="muted">${T`Use these buttons whenever the tracker gets a new feature that needs the updated Google Sheet script. Open Extensions > Apps Script in your Sheet, replace all code, and deploy a new version.`}</p>${codeGsBtns()}</div>${LIVE ? protection() : ''}` : ''}`;
  });
  /* Does the live plan ask who somebody is? For the owner of the script, who sets it up: docs/SETUP.md, "Protect the Rally Plan" */
  function protection() {
    const sign = !S.data.firebase ? `<div class="note">${T`The script has no key yet. The steps are in docs/SETUP.md, under "Protect the Rally Plan".`}</div>`
      : S.fb.pass === 'ok' ? `<div class="note good">✓ ${T`The script signed you in to the live plan.`}</div>`
      : S.fb.pass === 'failed' ? `<div class="note bad">${T`The script has a key, but its sign-in to the live plan did not work.`}</div>` : `<p class="muted">${T`One moment…`}</p>`;
    const lock = S.lock === 'locked' ? `<div class="note good">✓ ${T`Protected. Only staff with access can open the live plan.`}</div>`
      : S.lock === 'open' ? `<div class="note bad">${T`Not protected yet.`}${S.data.firebase && S.fb.pass === 'ok' ? ` ${T`The new rules can be published in Firebase now.`}` : ''}</div>` : '';
    return `<div class="card" id="protection"><h3>${T`Protection of the live Rally Plan`}</h3>${sign}${lock}${S.about === 'protection' ? message() : ''}<div class="row">${btn('checkLock', S.busy ? T`Loading…` : T`Check the protection`)}</div></div>`;
  }

  /* ---------- Logs: logs.js ---------- */
  const logs = window.Logs.create({ S, esc, seesAll: () => !!meAccess() && (meAccess().scope === 'all' || !!meAccess().viewAll) && (!S.assume || meAccess().scope === 'all'), btn, ask, draw, isScriptOwner, codeGsBtns, shortDate, serverSays, live: LIVE, firebase: () => ensureFirebasePlan(), dates: () => dates() });
  const logsPage = needStaff(logs.page);

  /* ---------- What the buttons do ---------- */
  const member = id => S.staff.members.find(m => m.id === id);
  const replace = m => { const i = S.staff.members.findIndex(x => x.id === m.id); S.staff.members[i] = C.named({ ...m, mine: S.staff.members[i].mine }); };
  /* Leaving a field by a tap on a button redraws the page between the press and the click, and the click is lost with the old button.
     So a field's change is drawn only once the press is over. */
  let pressed = false;
  let late = false;
  const released = () => setTimeout(() => { pressed = false; if (late) { late = false; draw(); } });
  document.addEventListener('mousedown', () => { pressed = true; }, true);
  ['mouseup', 'dragend', 'blur'].forEach(name => window.addEventListener(name, e => { if (name !== 'blur' || e.target === window) released(); }, true));
  const drawLate = () => { if (pressed) late = true; else draw(); };
  const changed = (redraw = draw) => {
    if (S.planDemo) { S.setup = ''; redraw(); return; }
    if (!can('editPlan')) return;
    const wasDirty = S.plan.dirty;
    S.plan.dirty = true;
    S.setup = '';
    redraw();
    if (!wasDirty) pingPlan({ force: true });
  };
  const noSecrets = () => { const f = S.form; f.old = f.pin = f.pin2 = f.pass = f.pass2 = f.how = ''; f.show = false; };
  const acts = {
    ...table.acts,
    ...came.acts,
    ...logs.acts,
    door: v => { S.door = v; S.pasting = false; S.msg = null; S.form.show = false; if (v === 'new') knowWays(); draw(); },
    show: () => { S.form.show = !S.form.show; draw(); },
    how: v => { S.form.how = v; S.msg = null; draw(); },
    long: v => { S.long = !!v; S.msg = null; draw(); },
    copyMade: () => {
      const { kind, text } = S.made;
      copy(kind === 'long' ? `${T`SvS Battle Attendance`}\n${T`Long code`}: ${text}` : `${T`SvS Battle Attendance`}\n${T`Account ID`}: ${S.data.me.id}\nPIN: ${text}`)
        .then(() => { S.copied = 'made'; S.msg = null; draw(); }, () => { S.msg = { text: T`Your browser did not allow copying. Please write it down.` }; draw(); });
    },
    savedMade: () => { S.msg = { good: true, text: S.made.said() }; S.made = null; S.copied = ''; draw(); },
    demo: v => work(async () => { enter(await ask('login', { id: v })); start(); }),
    leave: () => { leave(); S.msg = null; draw(); },
    wake: () => { wake(); },
    paste: v => pasteFrom(v),
    me: () => acts.view('account'),
    castleAgain: () => { castleFail = false; draw(); },
    battleAgain: () => { battleFail = false; draw(); },
    view: v => {
      const leaving = S.view;
      const wasCollab = isCollabView(leaving);
      const nextCollab = isCollabView(v);
      if (wasCollab && !nextCollab) pingPlan({ leave: true });
      S.pasting = false;
      S.view = v;
      if (wasCollab && nextCollab && leaving !== v) pingPlan({ force: true });
      S.msg = null;
      S.setup = '';
      S.act = null;
      S.edit = null;
      S.accessEdit = null;
      S.open = '';
      S.heroPick = null;
      S.playerPick = null;
      S.chatExport = null;
      if (leaving === 'plan' && v !== 'plan') S.planDemo = null;
      S.versOpen = '';
      S.wiped = null;
      if (leaving !== v) { S.shots = []; S.seen = []; S.total = null; S.reading = ''; noSecrets(); }
      draw();
      window.scrollTo(0, 0);
      if (v === 'plan') ensurePlanAssets();
      if (isCollabView(v) && canPage('plan')) ensureFirebasePlan().then(() => syncFirebasePlan());
      if (v === 'battle' && canPage('plan')) ensureFirebasePlan().then(() => syncFirebasePlan());
      if ((C.ACCESS_PAGES.includes(v) ? canPage(v) : v === 'battle' && canPage('plan')) && !S.staff && !S.wake) loadStaff();
      if (v === 'logs') logs.load();
    },
    slot: v => { const f = S.form; if (f.answer !== 'yes') f.slots = Array(10).fill('0'); f.slots[+v] = f.slots[+v] === '1' ? '0' : '1'; f.answer = f.slots.includes('1') ? 'yes' : ''; S.msg = null; draw(); },
    quick: v => { S.form.slots = v.split(''); S.form.answer = v.includes('1') ? 'yes' : ''; S.msg = null; draw(); },
    answer: v => { S.form.answer = S.form.answer === v ? '' : v; S.form.slots = Array(10).fill('0'); if (S.form.answer === 'no') S.form.autoHelp = ''; S.msg = null; draw(); },
    autoHelp: v => { S.form.autoHelp = S.form.autoHelp === v ? '' : v; S.msg = null; draw(); },
    saveTime: () => work(async () => {
      const battle = S.data.battle;
      const autoHelp = S.form.answer === 'no' ? '' : (S.form.autoHelp || '');
      const out = await ask('saveBattle', { date: battle, answer: S.form.answer, slots: S.form.slots.join(''), autoHelp });
      enter(out);
      const cur = answerFor(battle);
      if (cur) cur.autoHelp = autoHelp;
      S.form.autoHelp = autoHelp;
      S.staff = null;
      return S.form.answer === 'yes' ? T`Saved. Thank you! You can change your times until the battle.` : T`Saved. Thank you for telling us. You can still change your answer.`;
    }),
    mode: v => { S.mode[S.view] = v; S.pasting = false; S.msg = null; draw(); },
    editMode: v => { if (!S.edit) return; S.edit.mode = v; S.pasting = false; S.msg = null; draw(); },
    ackAdminEdit: () => work(async () => { enter(await ask('ackAdminEdit', {})); S.staff = null; }, T`Confirmed. Thank you!`),
    askWipe: v => {
      if (S.data.me[v]) S.setup = `wipe-${v}`; else resetPart(v); // nothing saved: only the boxes
      S.msg = null;
      draw();
    },
    wipe: v => {
      if (S.assume) { S.msg = { text: T`Preview mode is active. Exit preview to save real changes.` }; draw(); return; }
      const before = S.data.me[v];
      if (S.setup !== `wipe-${v}` || !before) return;
      S.setup = '';
      work(async () => { await savePart(v, { clear: true }); S.wiped = { part: v, before }; });
    },
    unwipe: v => {
      if (!S.wiped || S.wiped.part !== v || S.data.me[v]) return;
      work(async () => { await savePart(v, { [v]: S.wiped.before }); S.wiped = null; }, T`This version is back.`);
    },
    versions: v => { S.versOpen = S.versOpen === v ? '' : v; S.msg = null; draw(); },
    retryVersions: () => { S.versFail = ''; draw(); },
    bringBack: (v, el) => {
      if (S.assume) { S.msg = { text: T`Preview mode is active. Exit preview to save real changes.` }; draw(); return; }
      const body = S.vers && S.vers[v] && C.unpackPart(v, S.vers[v][+el.dataset.id]);
      if (!body) return;
      work(async () => { await savePart(v, { [v]: body }); S.wiped = null; }, T`This version is back.`);
    },
    saveChief: () => {
      const f = S.form;
      const power = f.power ? C.powerFrom(f.power) : null;
      if (f.power && power === null) { S.msg = { text: T`The city power is not clear. Write it as the game does, such as 512.5M or 1.4B.` }; draw(); return; }
      const odd = askPower(power, S.data.me.chief && S.data.me.chief.power, S.data.me.id);
      if (odd) { S.msg = { text: odd }; draw(); return; }
      const [, kind, n] = f.furnace.match(/^(fc|lv)(\d+)$/) || [];
      const body = { power, fc: kind === 'fc' ? +n : null, level: kind === 'lv' ? +n : null, gear: {}, charms: {}, from: from(['power', 'furnace', 'gear', 'charms'], S.data.me.chief) };
      C.PIECES.forEach(p => { if (f.gear[p]) body.gear[p] = f.gear[p]; body.charms[p] = f.charms[p].map(x => (x === '' ? null : +x)); });
      if (!power && !kind && !Object.keys(body.gear).length && !C.PIECES.some(p => body.charms[p].some(x => x !== null))) { S.msg = { text: T`There is nothing to save yet.` }; draw(); return; }
      work(async () => {
        enter(await ask('saveChief', { chief: body }));
        S.staff = null;
        const kept = savedForm();
        PART.chief.fields.forEach(k => { S.form[k] = kept[k]; });
      }, T`Saved. Thank you!`);
    },
    undoChief: () => { resetPart('chief'); S.msg = null; draw(); },
    undoTroops: () => { resetPart('troops'); S.msg = null; draw(); },
    saveTroops: () => {
      const all = Object.fromEntries(TROOPS.map(([k]) => [k, rowsNow(k)]));
      const which = test => TROOPS.filter(([k]) => test(all[k])).map(([, name]) => T(name)).join(', ');
      const stop = text => { S.msg = { text }; draw(); };
      const odd = which(x => x.rows.some(v => v.n.trim() && C.countFrom(v.n) === null));
      if (odd) { stop(T`Please write the number like 1,200,000 or 1.2M: ${odd}.`); return; }
      const half = which(x => x.rows.some(v => v.fc === '' || v.t === ''));
      if (half) { stop(T`Please choose both the FC level and the tier: ${half}.`); return; }
      const twice = which(x => new Set(x.list.map(v => `${v.t} ${v.fc}`)).size < x.list.length);
      if (twice) { stop(T`The same tier is there twice. Please correct or remove one: ${twice}.`); return; }
      const open = which(x => !C.counted(x.list));
      if (open) { stop(T`Please add how many you have of each tier, or remove the tier you don't need: ${open}.`); return; }
      if (!TROOPS.some(([k]) => all[k].rows.length)) { stop(T`There is nothing to save yet.`); return; }
      const { me } = S.data;
      const out = { ...C.packTroops(Object.fromEntries(TROOPS.map(([k]) => [k, all[k].list])), [me.verified && me.verified.troops, me.troops]), from: from(['troops'], me.troops) };
      work(async () => {
        enter(await ask('saveTroops', { troops: out }));
        S.staff = null;
        S.seen = []; // a screenshot from now on is compared with what is saved
        S.form.troops = savedForm().troops;
        const kept = JSON.stringify(TROOPS.map(([k]) => C.troopsOf(S.data.me, k)));
        if (kept !== JSON.stringify(TROOPS.map(([k]) => C.troopsOf({ troops: out }, k)))) return T`Your troops are saved, but not how many. The tracker can't keep the numbers yet.`;
        return T`Saved. Thank you!`;
      });
    },
    adminSave: (v, el) => {
      const m = member(el.dataset.id);
      if (!m || !S.edit || S.edit.id !== m.id) return;
      const f = S.edit.form;
      const stop = text => { S.msg = { text }; draw(); };
      const lockedTag = ownScopeTag();
      const tag = lockedTag || String(f.tag || '').trim();
      if (!/^[A-Za-z0-9]{3}$/.test(tag)) { stop(T`The alliance tag has 3 letters or numbers, such as ABC.`); return; }
      const rank = String(f.rank || '');
      if (!/^R[1-5]$/.test(rank)) { stop(T`Please choose your alliance rank, R1 to R5.`); return; }
      const power = f.power ? C.powerFrom(f.power) : null;
      if (f.power && power === null) { stop(T`The city power is not clear. Write it as the game does, such as 512.5M or 1.4B.`); return; }
      const unusual = askPower(power, m.chief && m.chief.power, m.id);
      if (unusual) { stop(unusual); return; }
      const [, kind, n] = f.furnace.match(/^(fc|lv)(\d+)$/) || [];
      const chiefBody = { power, fc: kind === 'fc' ? +n : null, level: kind === 'lv' ? +n : null, gear: {}, charms: {}, from: from(['power', 'furnace', 'gear', 'charms'], m.chief, true, m) };
      C.PIECES.forEach(p => { if (f.gear[p]) chiefBody.gear[p] = f.gear[p]; chiefBody.charms[p] = f.charms[p].map(x => (x === '' ? null : +x)); });
      const hasChief = !!(power || kind || Object.keys(chiefBody.gear).length || C.PIECES.some(p => chiefBody.charms[p].some(x => x !== null)));
      const all = Object.fromEntries(TROOPS.map(([k]) => [k, rowsNow(k, true)]));
      const which = test => TROOPS.filter(([k]) => test(all[k])).map(([, name]) => T(name)).join(', ');
      const odd = which(x => x.rows.some(row => row.n.trim() && C.countFrom(row.n) === null));
      if (odd) { stop(T`Please write the number like 1,200,000 or 1.2M: ${odd}.`); return; }
      const half = which(x => x.rows.some(row => row.fc === '' || row.t === ''));
      if (half) { stop(T`Please choose both the FC level and the tier: ${half}.`); return; }
      const twice = which(x => new Set(x.list.map(row => `${row.t} ${row.fc}`)).size < x.list.length);
      if (twice) { stop(T`The same tier is there twice. Please correct or remove one: ${twice}.`); return; }
      const open = which(x => !C.counted(x.list));
      if (open) { stop(T`Please add how many you have of each tier, or remove the tier you don't need: ${open}.`); return; }
      const hasTroops = TROOPS.some(([k]) => all[k].rows.length);
      const troopsBody = hasTroops ? { ...C.packTroops(Object.fromEntries(TROOPS.map(([k]) => [k, all[k].list])), [m.verified && m.verified.troops, m.troops]), from: from(['troops'], m.troops, true, m) } : null;
      const before = { tag: m.tag, rank: m.rank, chief: m.chief || null, troops: m.troops || null };
      const after = { tag, rank, chief: hasChief ? chiefBody : m.chief || null, troops: hasTroops ? troopsBody : m.troops || null };
      const diff = C.adminDiff({ before, after });
      if (!diff.fresh.length) { stop(T`There is nothing to save yet.`); return; }
      work(async () => {
        let out;
        try {
          out = await ask('adminSave', { id: m.id, stamp: stamp(m), ...(diff.hasAccount ? { tag, rank } : {}), ...(diff.hasChief ? { chief: chiefBody } : {}), ...(diff.hasTroops ? { troops: troopsBody } : {}) });
        } catch (e) { if (e.code === 'changed') await getStaff().catch(() => {}); throw e; }
        replace(out.member);
        if (m.id === S.data.me.id) {
          Object.assign(S.data.me, { tag: out.member.tag, rank: out.member.rank, chief: out.member.chief, troops: out.member.troops, check: out.member.check, verified: out.member.verified, adminEdit: out.member.adminEdit });
          Object.assign(S.form, { tag: S.data.me.tag, rank: S.data.me.rank, ...profileFormOf(S.data.me) });
        }
        S.act = null;
        S.edit = null;
        return m.id === S.data.me.id ? T`Saved.` : T`Saved. The player will be notified of your update.`;
      });
    },
    addTroop: k => { const id = newRow(k); const box = document.querySelector(`#main [data-army="${k}"]`); box.innerHTML = troopRows(k); troopNotes(k); box.querySelector(`[data-row="${k}.${id}"] select`).focus(); },
    dropTroop: v => { const [k, id] = v.split('.'); dropRow(k, id); const box = document.querySelector(`#main [data-army="${k}"]`); box.innerHTML = troopRows(k); troopNotes(k); box.querySelector('[data-act="addTroop"]').focus({ preventScroll: true }); },
    eAddTroop: k => { const id = newRow(k, true); const box = document.querySelector(`#popup [data-army="${k}"]`); box.innerHTML = troopRows(k, true); troopNotes(k, true); box.querySelector(`[data-row="${k}.${id}"] select`).focus(); },
    eDropTroop: v => { const [k, id] = v.split('.'); dropRow(k, id, true); const box = document.querySelector(`#popup [data-army="${k}"]`); box.innerHTML = troopRows(k, true); troopNotes(k, true); box.querySelector('[data-act="eAddTroop"]').focus({ preventScroll: true }); },
    setup: v => { S.setup = v; if (S.view === 'account') { noSecrets(); S.msg = null; if (v === 'pin' && S.passwords) S.form.how = 'random'; } draw(); if ((v === 'word' || v === 'pin') && $('box-old')) $('box-old').focus(); },
    deleteMe: () => work(async () => { await ask('deleteMe', {}); leave(); }, T`Your record is deleted.`),
    reload: () => {
      if (S.view === 'plan' && S.plan && S.plan.dirty) {
        if (S.setup !== 'dropPlan') { S.setup = 'dropPlan'; S.msg = { text: T`Your plan has changes that are not saved. Tap Refresh again to drop them and load the newest plan.` }; draw(); return; }
        S.plan.dirty = false;
        S.setup = '';
        if (fbLive() && S.fbRemote) acts.reloadPlan(); // the Sheet's answer doesn't bring the live plan, so the dropped changes would stay on the page
      }
      if (S.fb.needsAnon || S.fb.failed) {
        S.fb.needsAnon = false;
        S.fb.failed = false;
        if (window.FirebasePlan && typeof window.FirebasePlan.resetConnect === 'function') window.FirebasePlan.resetConnect();
      }
      loadStaff();
    },
    joiner: v => { const l = S.form.rally.joiners; if (l.includes(v)) l.splice(l.indexOf(v), 1); else l.push(v); draw(); },
    leadHero: v => { const h = S.form.rally.heroes; if (h[v]) delete h[v]; else h[v] = { stars: '', widget: '' }; draw(); },
    wants: v => { S.form.rally.wants = S.form.rally.wants === v ? '' : v; S.msg = null; draw(); },
    saveRally: () => {
      const { out, bad } = rallyBody();
      if (bad) { S.msg = { text: T`This value is not clear: ${bad}. Write it as the game does.` }; draw(); return; }
      if (!out.wants && !out.joiners.length) { S.msg = { text: T`There is nothing to save yet.` }; draw(); return; }
      work(async () => { enter(await ask('saveRally', { rally: out })); S.staff = null; }, T`Saved. Thank you!`);
    },
    savePlan: v => {
      if (S.assume) { S.msg = { text: T`Preview mode is active. Exit preview to save real changes.` }; draw(); return; }
      if (S.planDemo || S.planConflict) return;
      if (otherEditing().length && S.setup !== 'saveAnyway') {
        S.setup = 'saveAnyway';
        S.msg = { text: T`Another admin is editing the Rally Plan right now. Coordinate first, or tap Save again to save anyway.` };
        draw();
        return;
      }
      /* Players or whole groups that would go: say who, and ask. The yes counts only for what was shown. */
      const loss = lossNow();
      if (loss.gone.length || loss.emptied.length) {
        const key = JSON.stringify(loss);
        if (v !== 'sure' || S.setup !== 'planLoss' || S.lossShown !== key) {
          S.setup = 'planLoss';
          S.lossShown = key;
          S.msg = null;
          draw();
          const box = $('plan-dirty');
          if (box) show(box);
          return;
        }
      }
      S.setup = '';
      const back = S.plan.back || null;
      work(async () => {
        if (await liveReady()) {
          const namesMap = new Map((S.staff ? S.staff.members : []).map(m => [m.id, m.name]));
          let out;
          try {
            out = await window.FirebasePlan.savePlan(S.data.battle, {
              expectedRev: liveRev(S.plan),
              prevGroups: S.fbBaseGroups || [],
              groups: S.plan.groups,
              texts: S.plan.texts || {},
              prevBrief: S.fbBaseBrief || {},
              brief: S.plan.brief || {},
              view: 'plan',
              by: S.data.me.name,
              byId: S.data.me.id,
              tag: S.data.me.tag,
              namesMap,
              note: back ? back.note : ''
            });
          } catch (e) {
            if (e.code === 'changed') {
              S.planConflict = e.remote || { by: '', at: '', rev: (S.plan.rev || 0) + 1 };
              throw Object.assign(new Error(T`Another admin saved a newer plan while you were editing.`), { code: 'changed' });
            }
            throw refusal(e);
          }
          S.plan = { ...S.plan, live: true, rev: out.rev, groups: out.groups, texts: out.texts || {}, brief: out.brief || { extraLeads: '', pets: '', plans: '' }, by: out.by, at: out.at, back: null, dirty: false };
          S.fbBaseGroups = JSON.parse(JSON.stringify(out.groups));
          S.fbBaseBrief = JSON.parse(JSON.stringify(S.plan.brief));
          S.planConflict = null;
          if (out.kept === false) return T`The plan is saved, but without a copy for the Edit log. Please tell the owner of this tracker.`;
          return back ? T`The earlier plan is back, and saved for everyone.` : T`The plan is saved.`;
        }
        let out;
        try {
          out = await ask('savePlan', { date: S.data.battle, rev: S.plan.rev, groups: S.plan.groups, ...(back ? { texts: S.plan.texts, note: back.note } : {}) });
        } catch (e) {
          if (e.code === 'changed') {
            S.planConflict = { by: '', at: '', rev: S.plan.rev + 1 };
            pingPlan({ force: true });
          }
          throw e;
        }
        S.plan = { ...out.plan, texts: out.plan.texts || {}, brief: S.plan.brief || { extraLeads: '', pets: '', plans: '' }, log: out.plan.log || [], dirty: false };
        S.planConflict = null;
        if (Array.isArray(out.editors)) S.editors = out.editors;
        return back ? T`The earlier plan is back, and saved for everyone.` : T`The plan is saved.`;
      });
    },
    /* Not to save after all. A version that was about to be brought back goes, and the plan stands as it was. */
    keepPlan: () => {
      S.setup = '';
      if (S.plan.back) S.plan = S.plan.back.before;
      draw();
    },
    seeCopy: async id => {
      const e = [...(S.plan.log || []), ...S.fbOlder].find(x => x.id === id);
      if (!e) return;
      const c = { id, by: e.by, at: e.at, now: e.rev === S.plan.rev };
      S.planCopy = c;
      drawCopyPopup();
      try {
        const plan = LIVE ? await window.FirebasePlan.getCopy(id) : (await ask('planCopy', { id })).copy;
        if (plan) c.plan = plan; else c.fail = T`No copy was kept of this version. Saves keep one since version ${'34.10.0'}.`;
      } catch (err) {
        c.fail = err.code === 'altered' ? T`This copy was changed after it was saved, so it can't be used.` : T`This version could not be loaded. Check your connection and try again.`;
      }
      if (S.planCopy === c) drawCopyPopup();
    },
    planBack: () => {
      const c = S.planCopy;
      if (!c || !c.plan || S.busy || S.plan.dirty || S.planConflict || !can('editPlan')) return;
      const before = S.plan;
      /* The edit log is in English and in the game's time: Jan 1, 2027 - 3:51 PM [UTC] */
      const at = opt => new Date(c.at).toLocaleString('en-US', { timeZone: 'UTC', ...opt }).replace(/\u202f/g, ' ');
      const when = `${at({ month: 'short', day: 'numeric', year: 'numeric' })} - ${at({ hour: 'numeric', minute: '2-digit' })} [UTC]`;
      const note = `Brought back the plan that ${c.by} saved on ${when}`;
      S.planCopy = null;
      S.cleared = null;
      S.plan = { ...before, ...JSON.parse(JSON.stringify(c.plan)), back: { before, note }, dirty: true };
      S.setup = '';
      drawCopyPopup();
      acts.savePlan();
    },
    olderLogs: async () => {
      const all = [...(S.plan.log || []), ...S.fbOlder].sort((a, b) => (a.at < b.at ? 1 : -1));
      if (!all.length || !fbLive()) return;
      const battle = S.data.battle;
      await work(async () => {
        const got = await window.FirebasePlan.olderLogs(battle, all[all.length - 1].id);
        if (S.data.battle !== battle) return;
        S.fbOlder = S.fbOlder.concat(got);
        S.fbOldest = got.length < 40;
      });
    },
    reloadPlan: () => {
      if (fbLive() && S.fbRemote) {
        S.plan = { ...JSON.parse(JSON.stringify(S.fbRemote)), texts: { ...S.fbRemote.texts }, brief: S.fbRemote.brief || { extraLeads: '', pets: '', plans: '' }, log: S.fbLogs || [], dirty: false };
        S.fbBaseGroups = JSON.parse(JSON.stringify(S.fbRemote.groups));
        S.fbBaseBrief = JSON.parse(JSON.stringify(S.plan.brief));
        S.planConflict = null;
        S.setup = '';
        pingPlan({ force: true });
        draw();
        return;
      }
      S.plan.dirty = false;
      S.planConflict = null;
      S.setup = '';
      loadStaff();
    },
    checkLock: () => work(async () => {
      S.lock = '';
      const fp = await ensureFirebasePlan();
      const lock = fp && await fp.checkLock(S.data.battle).catch(e => { console.error(e); return ''; });
      if (!lock) throw Object.assign(new Error(K`This could not be checked. Please try again.`), { code: 'offline' });
      S.lock = lock;
    }, '', 'protection'),
    copyScript: () => {
      if (!isScriptOwner()) return;
      const done = txt => copy(txt).then(
        () => { S.copied = 'script'; draw(); setTimeout(() => { S.copied = ''; if (S.view === 'plan' || S.view === 'settings') draw(); }, 2500); },
        () => { S.msg = { text: T`Your browser did not allow copying.` }; draw(); }
      );
      if (scriptCache) { done(scriptCache); return; }
      fetch('backend/Code.gs', { cache: 'no-store' })
        .then(r => { if (!r.ok) throw new Error('load'); return r.text(); })
        .then(txt => { scriptCache = txt; return done(txt); })
        .catch(() => { S.msg = { text: T`Could not load Code.gs. Try downloading it instead.` }; draw(); });
    },
    togglePlanDemo: () => {
      if (!S.planDemo && !window.ChatFormat) {
        ensurePlanAssets().then(() => { if (S.view === 'plan' && !S.planDemo && window.ChatFormat) acts.togglePlanDemo(); });
        return;
      }
      S.heroPick = null;
      S.playerPick = null;
      S.chatExport = null;
      S.setup = '';
      S.msg = null;
      if (S.planDemo) {
        S.planDemo = null;
      } else if (window.ChatFormat && typeof window.ChatFormat.buildDemoPlan === 'function') {
        S.planDemo = window.ChatFormat.buildDemoPlan();
        S.briefOpen = true;
      }
      draw();
    },
    openPlayerPick: (v, el) => {
      S.heroPick = null;
      S.chatExport = null;
      S.playerPick = { g: +el.dataset.g, kind: el.dataset.kind, q: '', tag: '', only: '' };
      drawPlayerPopup();
      if (!window.matchMedia('(pointer: coarse)').matches) {
        const inp = document.querySelector('#popup [data-pfind]');
        if (inp) inp.focus({ preventScroll: true });
      }
    },
    closePlayerPick: () => { S.playerPick = null; drawPlayerPopup(); draw(); },
    playerFilter: v => { if (!S.playerPick) return; S.playerPick.only = v; drawPlayerPopup(); },
    togglePlanPlayer: v => {
      const p = S.playerPick;
      const ap = activePlan();
      if (!p || !ap) return;
      const g = ap.groups[p.g];
      if (!g) return;
      if (!Array.isArray(g.leads)) g.leads = [];
      if (!Array.isArray(g.joiners)) g.joiners = [];
      const prevTop4 = g.joiners.slice(0, 4).map(x => x.id);
      const list = p.kind === 'lead' ? g.leads : g.joiners;
      const other = p.kind === 'lead' ? g.joiners : g.leads;
      const idx = list.findIndex(x => x.id === v);
      if (idx >= 0) {
        list.splice(idx, 1);
      } else {
        const limit = p.kind === 'lead' ? 10 : MAX_JOINERS;
        if (list.length >= limit) return;
        const oIdx = other.findIndex(x => x.id === v);
        if (oIdx >= 0) other.splice(oIdx, 1);
        const now = p.kind === 'lead' ? { id: v, from: 0, to: 10, timing: '' } : { id: v, hero: '' };
        if (p.kind === 'lead' && list.length && list.length === switchesOf(g).length) list.unshift(now); else list.push(now);
      }
      syncJoinerTop4(g, prevTop4);
      const box = $('pplist');
      if (box) box.innerHTML = playerPickerList(p);
      const cnt = $('pp-count');
      if (cnt) cnt.textContent = p.kind === 'joiner' ? T`${list.length} / 14 selected` : P(list.length)`{0} selected|{0} selected`;
      if (!S.planDemo) {
        const wasDirty = S.plan.dirty;
        S.plan.dirty = true;
        const bar = $('plan-save-bar');
        if (bar) bar.innerHTML = planDirtyHtml();
        if (!wasDirty) pingPlan({ force: true });
      }
    },
    dropPlanPlayer: (v, el) => {
      const ap = activePlan();
      const g = ap && ap.groups[+el.dataset.g];
      if (!g) return;
      const prevTop4 = (g.joiners || []).slice(0, 4).map(x => x.id);
      const list = el.dataset.kind === 'lead' ? g.leads : g.joiners;
      const idx = list.findIndex(x => x.id === el.dataset.id);
      if (idx >= 0) {
        list.splice(idx, 1);
        if (el.dataset.kind === 'joiner') syncJoinerTop4(g, prevTop4);
        changed();
      }
    },
    moveLead: (v, el) => {
      const ap = activePlan();
      const g = ap && ap.groups[+el.dataset.g];
      if (!g || !Array.isArray(g.leads)) return;
      /* Who takes over later stands in its own box and keeps its place */
      const later = new Set(switchesOf(g).map(s => s.at));
      const first = g.leads.map((x, i) => i).filter(i => !later.has(i));
      const idx = first.indexOf(+el.dataset.i);
      const to = idx + (+v);
      if (idx < 0 || to < 0 || to >= first.length) return;
      [g.leads[first[idx]], g.leads[first[to]]] = [g.leads[first[to]], g.leads[first[idx]]];
      changed();
    },
    addSwitch: (v, el) => {
      const ap = activePlan();
      const g = ap && ap.groups[+el.dataset.g];
      if (!g) return;
      S.switchDraft = { key: clearKey(g, +el.dataset.g), when: '', why: '' };
      draw();
      const who = document.querySelector(`[data-g="${el.dataset.g}"][data-sw="who"][data-i="new"]`);
      if (who) who.focus({ preventScroll: true });
    },
    dropSwitch: () => { S.switchDraft = null; draw(); },
    swapLeads: (v, el) => {
      const ap = activePlan();
      const g = ap && ap.groups[+el.dataset.g];
      const s = g && window.ChatFormat.leadSwitches(g).find(x => x.id === el.dataset.id);
      const other = s && s.from && ap.groups.find(o => o !== g && leadsNow(o, s.id));
      if (!other || other.leads.some(l => l.id === s.from)) return;
      if (other.leads.length >= 10) { S.msg = { text: T`This rally already has 10 leads.` }; draw(); return; }
      const top4 = (other.joiners || []).slice(0, 4).map(x => x.id);
      const j = (other.joiners || []).findIndex(x => x.id === s.from);
      if (j >= 0) { other.joiners.splice(j, 1); syncJoinerTop4(other, top4); }
      other.leads.splice(other.leads.findIndex(l => l.id === s.id) + 1, 0, { id: s.from, from: 0, to: 10, timing: s.timing });
      changed();
    },
    moveJoiner: (v, el) => {
      const ap = activePlan();
      const g = ap && ap.groups[+el.dataset.g];
      if (!g || !Array.isArray(g.joiners)) return;
      const idx = +el.dataset.i;
      const to = v === 'top' ? Math.min(3, g.joiners.length - 1) : idx + (+v);
      if (idx < 0 || to < 0 || to >= g.joiners.length || to === idx) return;
      const prevTop4 = g.joiners.slice(0, 4).map(x => x.id);
      const [item] = g.joiners.splice(idx, 1);
      g.joiners.splice(to, 0, item);
      syncJoinerTop4(g, prevTop4);
      changed();
    },
    openHeroPick: (v, el) => {
      const g = +el.dataset.g;
      const kind = el.dataset.kind;
      const slot = +el.dataset.slot;
      const open = () => {
        if (S.view !== 'plan' || !window.Heroes) return;
        S.playerPick = null;
        S.chatExport = null;
        S.heroPick = { g, kind, slot, q: '', cls: '', detail: '' };
        drawHeroPopup();
        if (!window.matchMedia('(pointer: coarse)').matches) {
          const inp = document.querySelector('#popup [data-hfind]');
          if (inp) inp.focus({ preventScroll: true });
        }
      };
      if (!window.Heroes) { ensurePlanAssets().then(open); return; }
      open();
    },
    heroCls: v => { if (!S.heroPick) return; S.heroPick.cls = v; drawHeroPopup(); },
    heroInfo: v => {
      const open = () => {
        if (!window.Heroes) return;
        if (S.heroPick) S.heroPick.detail = v; else S.heroPick = { detail: v };
        drawHeroPopup();
      };
      if (!window.Heroes) { ensurePlanAssets().then(open); return; }
      open();
    },
    heroBack: () => { if (!S.heroPick) return; S.heroPick.detail = ''; drawHeroPopup(); },
    heroChoose: v => {
      const p = S.heroPick;
      const ap = activePlan();
      if (!p || p.g === undefined || !ap) return;
      const g = ap.groups[p.g];
      if (!g) return;
      const r = C.groupRules(g);
      g.leadHeroes = r.leadHeroes;
      g.joinerHeroes = r.joinerHeroes;
      g.leadRatio = r.leadRatio;
      g.joinerRatio = r.joinerRatio;
      if (!Array.isArray(g.altHeroes)) g.altHeroes = ['', '', '', ''];
      const arr = p.kind === 'lead' ? g.leadHeroes : p.kind === 'alt' ? g.altHeroes : g.joinerHeroes;
      arr[p.slot] = v || '';
      if (p.kind === 'joiner' && Array.isArray(g.joiners) && g.joiners[p.slot]) {
        const pri = Array.isArray(g.joinerPriority) && g.joinerPriority[p.slot];
        if (!pri || pri === g.joiners[p.slot].id) g.joiners[p.slot].hero = v || '';
      }
      S.heroPick = null;
      changed();
    },
    clearHeroSlot: (v, el) => {
      const ap = activePlan();
      const g = ap && ap.groups[+el.dataset.g];
      if (!g) return;
      const r = C.groupRules(g);
      g.leadHeroes = r.leadHeroes;
      g.joinerHeroes = r.joinerHeroes;
      g.leadRatio = r.leadRatio;
      g.joinerRatio = r.joinerRatio;
      if (!Array.isArray(g.altHeroes)) g.altHeroes = ['', '', '', ''];
      const kind = el.dataset.kind;
      const slot = +el.dataset.slot;
      (kind === 'lead' ? g.leadHeroes : kind === 'alt' ? g.altHeroes : g.joinerHeroes)[slot] = '';
      if (kind === 'joiner' && Array.isArray(g.joinerPriority)) g.joinerPriority[slot] = '';
      if (kind === 'alt' && Array.isArray(g.altPriority)) g.altPriority[slot] = '';
      changed();
    },
    setRatio: (v, el) => {
      const ap = activePlan();
      const g = ap && ap.groups[+el.dataset.g];
      if (!g) return;
      g[el.dataset.f] = v;
      if (el.dataset.f === 'leadRatio') g.ratio = v;
      if (S.customRatio && S.customRatio.g === +el.dataset.g && S.customRatio.f === el.dataset.f) S.customRatio = null;
      changed();
    },
    toggleCustomRatio: (_, el) => {
      const gIdx = +el.dataset.g;
      const f = el.dataset.f;
      if (S.customRatio && S.customRatio.g === gIdx && S.customRatio.f === f) {
        S.customRatio = null;
        draw();
        return;
      }
      const ap = activePlan();
      const g = ap && ap.groups[gIdx];
      const cur = g ? (f === 'leadRatio' ? (g.leadRatio || g.ratio || '') : (g[f] || '')) : '';
      const t = parseRatioTriplet(cur);
      S.customRatio = { g: gIdx, f, inf: String(t.inf), lan: String(t.lan), mrk: String(t.mrk) };
      draw();
      const first = document.querySelector('.rp-cbox input[data-cr="inf"]');
      if (first) { first.focus(); first.select(); }
    },
    closeCustomRatio: () => { S.customRatio = null; draw(); },
    applyCustomRatio: v => {
      const cr = S.customRatio;
      const ap = activePlan();
      const g = cr && ap && ap.groups[cr.g];
      if (!g) return;
      const ratio = formatCustomRatio(cr);
      g[cr.f] = ratio;
      if (cr.f === 'leadRatio') g.ratio = ratio;
      if (v === 'save' && !RATIO_PRESETS.includes(ratio)) {
        const list = loadCustomRatios();
        if (!list.includes(ratio)) { list.push(ratio); saveCustomRatios(list); }
      }
      S.customRatio = null;
      changed();
    },
    dropCustomRatio: v => {
      const list = loadCustomRatios().filter(x => x !== v);
      saveCustomRatios(list);
      draw();
    },
    addGroup: () => {
      const ap = activePlan();
      if (!ap) return;
      ap.groups.push(emptyGroup(`Group ${ap.groups.length + 1}`));
      changed();
    },
    dropGroup: v => {
      const ap = activePlan();
      if (!ap) return;
      if (S.setup !== `drop${v}`) { S.setup = `drop${v}`; draw(); return; }
      S.setup = '';
      S.customRatio = null;
      ap.groups.splice(+v, 1);
      changed();
    },
    /* Empties one group, here only: others see it after "Save the plan", which is refused when somebody saved a newer plan meanwhile */
    askClear: v => {
      const g = activePlan() && activePlan().groups[+v];
      if (!g || (!S.planDemo && !can('editPlan'))) return;
      S.setup = clearKey(g, +v);
      draw();
    },
    clearGroup: v => {
      const ap = activePlan();
      const g = ap && ap.groups[+v];
      if (!g || (!S.planDemo && !can('editPlan')) || S.setup !== clearKey(g, +v)) return;
      const now = emptyGroup(g.name);
      ap.groups[+v] = now;
      S.cleared = { now, before: g };
      S.customRatio = null;
      changed();
    },
    undoClear: v => {
      const ap = activePlan();
      const g = ap && ap.groups[+v];
      if (!g || !S.cleared || S.cleared.now !== g || !isCleared(g)) return;
      ap.groups[+v] = { ...S.cleared.before, name: g.name };
      S.cleared = null;
      changed();
    },
    keepGroup: () => { S.setup = ''; draw(); },
    openChatExport: () => {
      S.heroPick = null;
      S.playerPick = null;
      S.chatExport = { mode: 'group', target: 'game', copied: {} };
      if (!window.ChatFormat) { ensurePlanAssets().then(() => { if (S.chatExport && S.view === 'plan') drawChatPopup(); }); return; }
      drawChatPopup();
    },
    chatTarget: v => { if (!S.chatExport) return; S.chatExport.target = v === 'discord' ? 'discord' : 'game'; drawChatPopup(); },
    chatMode: v => { if (!S.chatExport) return; S.chatExport.mode = v === 'pack' ? 'pack' : 'group'; S.chatExport.copied = {}; drawChatPopup(); },
    copyChatCard: v => {
      const CF = window.ChatFormat;
      const ap = activePlan();
      if (!CF || !ap || !S.chatExport) return;
      const msgs = CF.buildChatMessages(ap, planPeople().byId, { mode: S.chatExport.mode });
      const m = msgs[+v];
      if (!m) return;
      copy(m.text).then(() => {
        if (!S.chatExport) return;
        S.chatExport.copied[+v] = { ...(S.chatExport.copied[+v] || {}), game: true };
        const box = $('chat-cards');
        if (box) box.innerHTML = chatCardsHtml();
      }, () => { S.msg = { text: T`Your browser did not allow copying.` }; draw(); });
    },
    copyChatDiscord: v => {
      const CF = window.ChatFormat;
      const ap = activePlan();
      if (!CF || !ap || !S.chatExport) return;
      const msgs = CF.buildChatMessages(ap, planPeople().byId, { mode: S.chatExport.mode });
      const m = msgs[+v];
      if (!m) return;
      copy(m.discord || m.preview).then(() => {
        if (!S.chatExport) return;
        S.chatExport.copied[+v] = { ...(S.chatExport.copied[+v] || {}), discord: true };
        const box = $('chat-cards');
        if (box) box.innerHTML = chatCardsHtml();
      }, () => { S.msg = { text: T`Your browser did not allow copying.` }; draw(); });
    },
    copyPlan: () => {
      const ap = activePlan();
      if (!ap) return;
      const dateStr = S.planDemo ? 'SFC Demo' : english(() => shortDate(S.data.battle));
      const text = window.ChatFormat ? window.ChatFormat.buildDiscordText(ap, planPeople().byId, dateStr) : C.planText(ap.groups, planPeople().byId, dateStr);
      copy(text).then(() => {
        S.copied = 'plan';
        if (S.chatExport) drawChatPopup();
        else draw();
        setTimeout(() => { S.copied = ''; if (S.chatExport) drawChatPopup(); else if (S.view === 'plan') draw(); }, 2500);
      }, () => { S.msg = { text: T`Your browser did not allow copying.` }; draw(); });
    },
    /* A note that was begun and not sent is still there when the player is opened again */
    person: (v, el) => { const { id } = el.dataset; table.from(el); S.open = id; S.edit = null; S.act = S.notes[id] ? { id, kind: 'fix', note: S.notes[id] } : null; S.msg = null; drawChief(); },
    nameBack: (v, el) => saveName(member(el.dataset.id), ''),
    shut: () => { S.open = ''; S.act = null; S.edit = null; S.pasting = false; S.msg = null; draw(); },
    staffAct: (v, el) => {
      const { id } = el.dataset;
      if (!v) delete S.notes[id];
      if (v === 'edit') startEdit(member(id)); else S.edit = null;
      S.pasting = false;
      S.act = v ? { id, kind: v, ...(v === 'name' ? { name: member(id).name } : {}), ...(v === 'role' ? { accessEdit: makeAccessDraft(member(id)) } : {}) } : null;
      S.msg = null;
      draw();
      const t = document.querySelector('[data-note], #popup [data-newname]');
      if (t) { t.focus({ preventScroll: true }); show(t.closest('.f').parentNode.querySelector('.f ~ .row')); show(t); }
    },
    check: (v, el) => { const m = member(el.dataset.id); const note = v === 'fix' ? (S.act && S.act.note) || '' : ''; if (v === 'fix' && !note.trim()) { const t = document.querySelector('[data-note]'); if (t) t.focus({ preventScroll: true }); return; } work(async () => {
      /* When the player was faster, their new details come with the message that says so */
      try { replace((await ask('verify', { id: m.id, result: v, note, stamp: stamp(m) })).member); } catch (e) { if (e.code === 'changed') await getStaff().catch(() => {}); throw e; }
      delete S.notes[m.id];
      S.act = null;
    }); },
    resetPin: (v, el) => work(async () => { const { pin } = await ask('resetPin', { id: el.dataset.id }); S.act = { id: el.dataset.id, kind: 'pin', pin }; }),
    remove: (v, el) => work(async () => { await ask('remove', { id: el.dataset.id }); S.staff.members = S.staff.members.filter(m => m.id !== el.dataset.id); S.staff.attendance = S.staff.attendance.filter(a => a.id !== el.dataset.id); if (S.staff.seen) S.staff.seen = S.staff.seen.filter(s => s.id !== el.dataset.id); S.open = ''; S.act = null; }, T`Removed.`),
    openAccessAdd: () => { S.accessEdit = makeAccessDraft(null); S.msg = null; draw(); },
    openAccessEdit: (v, el) => { const m = member(el.dataset.id); if (!m) return; S.accessEdit = makeAccessDraft(m); S.msg = null; draw(); },
    closeAccessEdit: () => { S.accessEdit = null; S.msg = null; draw(); },
    pickPreset: (v, el) => {
      const ed = el.dataset.in === 'popup' ? (S.act && S.act.accessEdit) : S.accessEdit;
      const p = C.ROLE_PRESETS[v];
      if (!ed || !p) return;
      if (!isMasterAdmin() && !['alliance_admin', 'rep_editor', 'rep_viewer'].includes(v)) return;
      ed.preset = v;
      ed.role = p.role;
      ed.access = C.sanitizeAccess(p.role, JSON.parse(JSON.stringify(p)), S.data.settings);
      if (ownScopeTag()) { ed.access.scope = 'own'; ed.roleTag = ownScopeTag(); }
      if (!isMasterAdmin()) { // the Rally Plan stays as a Super Admin set it
        const was = ed.id && member(ed.id) ? accessOfMember(member(ed.id)) : null;
        ed.access.editPlan = !!(was && was.editPlan);
        ed.access.pages.plan = !!(was && was.pages.plan);
        ed.access.editCastle = !!(was && was.editCastle); // and so does the castle map
        ed.access.pages.castle = !!(was && was.pages.castle);
        ed.access.pages.logs = !!(was && was.pages.logs);
        ed.access = C.sanitizeAccess(ed.role, ed.access, S.data.settings);
        ed.preset = detectPreset(ed);
      }
      draw();
    },
    setAccessScope: (v, el) => {
      const ed = el.dataset.in === 'popup' ? (S.act && S.act.accessEdit) : S.accessEdit;
      if (!ed || !isMasterAdmin()) return;
      ed.access.scope = v === 'all' ? 'all' : 'own';
      if (ed.access.scope === 'all') {
        ed.access.viewAll = true;
        if (ed.role === 'rep') ed.role = roleFor(ed.access);
      } else {
        ed.access.manageSettings = false;
        if (!ed.access.manageAdmins) ed.role = 'rep';
        if (!ed.roleTag && ed.id && member(ed.id)) ed.roleTag = member(ed.id).tag;
      }
      ed.access = C.sanitizeAccess(ed.role, ed.access, S.data.settings);
      ed.preset = detectPreset(ed);
      draw();
    },
    saveAccess: () => {
      const ed = S.accessEdit;
      if (!ed || !ed.id || !ed.sure) return;
      const m = member(ed.id);
      if (!m) return;
      const ownTag = ownScopeTag();
      const roleTag = ed.access.scope === 'own' ? String(ownTag || ed.roleTag || m.tag || '').trim().toUpperCase() : '';
      if (ed.access.scope === 'own' && !/^[A-Z0-9]{3}$/.test(roleTag)) { S.about = 'access'; S.msg = { text: T`The alliance tag has 3 letters or numbers, such as ABC.` }; draw(); return; }
      const role = roleFor(ed.access);
      work(async () => {
        const saved = (await ask('setRole', { id: m.id, role, preset: ed.preset, roleTag, access: ed.access })).member;
        await keepAccess(m.id, role, roleTag, ed.access);
        replace(S.staff.rbac ? saved : { ...saved, role, roleTag, access: ed.access });
        S.accessEdit = null;
      }, T`Access permissions saved.`, 'access');
    },
    setRole: (v, el) => {
      const ed = S.act && S.act.accessEdit;
      if (!ed || !ed.id || !ed.sure) return;
      const m = member(el.dataset.id);
      if (!m) return;
      const ownTag = ownScopeTag();
      const roleTag = ed.access.scope === 'own' ? String(ownTag || ed.roleTag || m.tag || '').trim().toUpperCase() : '';
      if (ed.access.scope === 'own' && !/^[A-Z0-9]{3}$/.test(roleTag)) { S.msg = { text: T`The alliance tag has 3 letters or numbers, such as ABC.` }; draw(); return; }
      const role = roleFor(ed.access);
      work(async () => {
        const saved = (await ask('setRole', { id: m.id, role, preset: ed.preset, roleTag, access: ed.access })).member;
        await keepAccess(m.id, role, roleTag, ed.access);
        replace(S.staff.rbac ? saved : { ...saved, role, roleTag, access: ed.access });
        S.act = null;
      }, T`The role is saved.`);
    },
    revokeAccess: (v, el) => {
      const m = member(el.dataset.id);
      if (!m) return;
      const inPopup = el.dataset.in === 'popup';
      work(async () => {
        const saved = (await ask('setRole', { id: m.id, role: '' })).member;
        if (LIVE && !S.staff.rbac) {
          const fp = await ensureFirebasePlan();
          if (fp) await fp.saveStaffAccess(m.id, { role: '', roleTag: '', access: null, by: S.data.me.name, byId: S.data.me.id }).catch(() => null);
        }
        replace(S.staff.rbac ? saved : { ...saved, role: '', roleTag: '', access: undefined });
        if (inPopup) S.act = null; else S.accessEdit = null;
      }, T`Staff role removed.`, inPopup ? '' : 'access');
    },
    startAssume: () => {
      if (!canAssume()) return;
      const p = S.assumePick;
      const tags = allTags();
      const tag = p.tag && tags.includes(p.tag) ? p.tag : (S.data.me.tag ? S.data.me.tag.toUpperCase() : tags[0] || '');
      applyAssume(buildPresetAssume(p.preset, tag, p.viewAll));
    },
    assumeMember: (v, el) => {
      if (!canAssume() || !S.staff) return;
      const m = member(el.dataset.id);
      if (!m) return;
      const a = C.accessOf(m, S.data.settings, S.staff.members);
      const roleTag = a && a.scope === 'own' ? String(m.roleTag || m.tag || '').toUpperCase() : '';
      applyAssume({
        preset: m.role ? C.presetOf(m, S.data.settings, S.staff.members) : 'member',
        role: m.role || '',
        roleTag,
        access: a ? JSON.parse(JSON.stringify(a)) : null,
        label: `${m.name} (${m.role ? roleShort(m) : T`Regular Player`})`,
        memberId: m.id
      });
    },
    exitAssume: () => {
      applyAssume(null);
    },
    full: v => saveWord('full', v === 'Full Battle' ? '' : v),
    copy: v => {
      const { x, rows } = stateRows();
      copy(C.paste(v === '*' ? C.rosterRows(x.list) : rows[v].map(r => r.cells))).then(() => { S.copied = v; draw(); setTimeout(() => { S.copied = ''; if (S.view === 'sheet') draw(); }, 2500); }, () => { S.msg = { text: T`Your browser did not allow copying. Open the tracker outside Google Sites and try again.` }; draw(); });
    },
    setCode: v => work(async () => { S.staff.code = (await ask('setCode', { on: v === 'on' })).code; S.setup = ''; return S.staff.code ? T`The new code works now. Share it in the alliance chats.` : T`The code is off.`; }),
    setDate: v => { const date = v === 'auto' ? '' : document.querySelector('[data-date]').value; work(async () => { const out = await ask('setSettings', { date }); S.data.battle = out.battle; S.data.settings = out.settings; S.date = out.battle; start('settings'); }, T`Saved.`); }
  };
  /* Closing or reloading the page would drop a plan that is not saved: the browser asks first */
  window.addEventListener('beforeunload', e => { if (S.data && S.plan && S.plan.dirty && !S.assume) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el && !el.disabled) acts[el.dataset.act](el.dataset.v, el); });
  document.addEventListener('submit', e => { e.preventDefault(); if (!S.busy) forms[e.target.dataset.form](); });
  document.addEventListener('paste', pasted);
  /* A dropped picture goes to the page's upload box, wherever it lands, and never opens in place of the page */
  ['dragover', 'drop', 'dragleave'].forEach(name => document.addEventListener(name, e => {
    const box = document.querySelector('#popup:not([hidden]) [data-drop], [data-drop]');
    if (!box || !e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    box.classList.toggle('over', name === 'dragover');
    if (name !== 'drop') return;
    const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
    if (files.length) readFiles(box.dataset.drop === 'door' ? files.slice(0, 1) : files, box.dataset.drop);
  }));
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'pastespot') { el.textContent = ''; return; }
    /* Data fields are written in capitals. The chief name stays exactly as in the game. */
    if ('caps' in el.dataset && !e.isComposing && el.value !== el.value.toUpperCase()) {
      const at = el.selectionStart;
      el.value = el.value.toUpperCase();
      el.setSelectionRange(at, at);
    }
    if (el.dataset.bind || el.dataset.ebind) {
      const admin = !!el.dataset.ebind;
      const path = admin ? el.dataset.ebind : el.dataset.bind;
      const c = ctx(admin);
      if (!c) return;
      const keys = path.split('.');
      const last = keys.pop();
      const troop = keys[0] === 'troops' && c.form.troops[keys[1]][keys[2]];
      if (troop && last === 't' && troop.t && troop.n) {
        /* The number belonged to the tier before */
        troop.n = '';
        const box = document.querySelector(`[${admin ? 'data-ebind' : 'data-bind'}="${keys.join('.')}.n"]`);
        if (box) { box.value = ''; box.classList.remove('read'); }
      }
      keys.reduce((o, k) => o[k], c.form)[last] = el.value;
      if (c.read.has(path)) el.classList.toggle('read', isRead(path, admin));
      if (admin) showEditGaps(); else showGaps();
      if (troop) troopNotes(keys[1], admin);
    } else if ('newname' in el.dataset) S.act.name = el.value;
    else if ('note' in el.dataset) S.act.note = S.notes[S.act.id] = el.value;
    else if ('hfind' in el.dataset && S.heroPick) { S.heroPick.q = el.value; const list = $('hplist'); if (list) list.innerHTML = heroPickerList(S.heroPick); }
    else if ('pfind' in el.dataset && S.playerPick) { S.playerPick.q = el.value; const list = $('pplist'); if (list) list.innerHTML = playerPickerList(S.playerPick); }
    else if (el.dataset.brief && activePlan()) {
      const ap = activePlan();
      if (!ap.brief) ap.brief = { extraLeads: '', pets: '', plans: '' };
      ap.brief[el.dataset.brief] = el.value;
      if (!S.planDemo && !S.plan.dirty) { S.plan.dirty = true; const bar = $('plan-save-bar'); if (bar) bar.innerHTML = planDirtyHtml(); pingPlan({ force: true }); }
    }
    else if (el.dataset.cr && S.customRatio) {
      S.customRatio[el.dataset.cr] = el.value.replace(/\D/g, '').slice(0, 3);
      if (el.value !== S.customRatio[el.dataset.cr]) el.value = S.customRatio[el.dataset.cr];
      const box = el.closest('.rp-cbox');
      const sumEl = box && box.querySelector('[data-cr-sum]');
      if (sumEl) {
        const sum = cleanPct(S.customRatio.inf) + cleanPct(S.customRatio.lan) + cleanPct(S.customRatio.mrk);
        sumEl.className = `rp-csum ${sum === 100 ? 'ok' : 'warn'}`;
        sumEl.innerHTML = `${T`Total`}: <b>${sum}%</b> <span class="muted">(${esc(formatCustomRatio(S.customRatio))})</span>`;
      }
    }
    else if (el.dataset.g !== undefined && el.dataset.f && activePlan()) {
      const g = activePlan().groups[+el.dataset.g];
      if (!g) return;
      g[el.dataset.f] = el.value;
      if (el.dataset.f === 'leadRatio') g.ratio = el.value;
      const box = el.closest('.rp-ratio');
      if (box) {
        const val = el.value.trim();
        const customList = loadCustomRatios();
        box.querySelectorAll('.rp-presets button[data-act="setRatio"]').forEach(b => {
          const on = b.dataset.v === val;
          b.classList.toggle('active', on);
          const wrap = b.closest('.rp-cchip');
          if (wrap) wrap.classList.toggle('active', on);
        });
        const cbtn = box.querySelector('.rp-custom-btn');
        if (cbtn) {
          const open = !!(S.customRatio && S.customRatio.g === +el.dataset.g && S.customRatio.f === el.dataset.f);
          cbtn.classList.toggle('active', open || (!!val && !RATIO_PRESETS.includes(val) && !customList.includes(val)));
        }
      }
      if (!S.planDemo && !S.plan.dirty) { S.plan.dirty = true; const bar = $('plan-save-bar'); if (bar) bar.innerHTML = planDirtyHtml(); pingPlan({ force: true }); }
    }
    else if ('acctag' in el.dataset) {
      const ed = el.closest('#popup') ? (S.act && S.act.accessEdit) : S.accessEdit;
      if (ed) ed.roleTag = el.value.toUpperCase();
    }
    else if ('find' in el.dataset) { S[el.dataset.find] = el.value; const at = el.selectionStart; draw(); const again = document.querySelector('[data-find]'); again.focus(); again.setSelectionRange(at, at); }
  });
  document.addEventListener('change', e => {
    const el = e.target;
    const d = el.dataset;
    if ('ptag' in d && S.playerPick) { S.playerPick.tag = el.value; const list = $('pplist'); if (list) list.innerHTML = playerPickerList(S.playerPick); return; }
    if (d.sw && activePlan()) {
      const g = activePlan().groups[+d.g];
      const draft = d.i === 'new';
      const lead = g && !draft ? g.leads[+d.i] : null;
      if (!g || !(draft ? S.switchDraft : lead)) return;
      if (d.sw !== 'who') {
        if (draft) { S.switchDraft[d.sw] = el.value; return; }
        const is = switchesOf(g).find(x => x.at === +d.i);
        if (!is) return;
        const next = { when: is.when, why: is.why, [d.sw]: el.value };
        lead.timing = window.ChatFormat.switchTiming(next.when, next.why);
      } else {
        if (!el.value || g.leads.some(l => l.id === el.value)) return;
        const joiners = g.joiners || [];
        const top4 = joiners.slice(0, 4).map(x => x.id);
        const j = joiners.findIndex(x => x.id === el.value);
        if (j >= 0) { joiners.splice(j, 1); syncJoinerTop4(g, top4); }
        if (draft) {
          /* After the last one who takes over, or else after the first lead, who is at the top then */
          const last = switchesOf(g).pop();
          g.leads.splice((last ? last.at : 0) + 1, 0, { id: el.value, from: 0, to: 10, timing: window.ChatFormat.switchTiming(S.switchDraft.when, S.switchDraft.why) });
          S.switchDraft = null;
        } else lead.id = el.value;
      }
      changed(drawLate);
      return;
    }
    if (d.g !== undefined && d.lt !== undefined && activePlan()) {
      const g = activePlan().groups[+d.g];
      if (g && Array.isArray(g.leads) && g.leads[+d.lt]) {
        g.leads[+d.lt].timing = el.value;
        el.classList.toggle('set', !!el.value);
        const { byId } = planPeople();
        const auto = autoLeadText(g, byId);
        const prevEl = document.querySelector(`[data-lprev="${d.g}"] b bdi`);
        if (prevEl) prevEl.textContent = auto;
        const noteEl = document.querySelector(`input[data-g="${d.g}"][data-f="leadNote"]`);
        if (noteEl) noteEl.placeholder = auto || T`Lead order / timing`;
        document.querySelectorAll('[data-lswitch]').forEach(box => { box.innerHTML = leadSwitchHtml(+box.dataset.lswitch, byId); });
        if (!S.planDemo && !S.plan.dirty) { S.plan.dirty = true; const bar = $('plan-save-bar'); if (bar) bar.innerHTML = planDirtyHtml(); pingPlan({ force: true }); }
      }
      return;
    }
    if (d.g !== undefined && d.pri && d.slot !== undefined && activePlan()) {
      const g = activePlan().groups[+d.g];
      if (g) {
        if (!Array.isArray(g[d.pri])) g[d.pri] = ['', '', '', ''];
        g[d.pri][+d.slot] = el.value;
        changed();
      }
      return;
    }
    if (d.g !== undefined && d.f && activePlan()) {
      const g = activePlan().groups[+d.g];
      if (g) { g[d.f] = el.value; if (d.f === 'leadRatio') g.ratio = el.value; changed(drawLate); }
      return;
    }
    if ('accwho' in el.dataset && S.accessEdit) {
      const m = el.value ? member(el.value) : null;
      S.accessEdit = m ? { ...makeAccessDraft(m), isNew: true } : makeAccessDraft(null);
      draw();
      return;
    }
    if ('accsure' in el.dataset) {
      const ed = el.dataset.in === 'popup' ? (S.act && S.act.accessEdit) : S.accessEdit;
      if (ed) { ed.sure = el.checked; draw(); }
      return;
    }
    if ('accviewall' in el.dataset) {
      const ed = el.dataset.in === 'popup' ? (S.act && S.act.accessEdit) : S.accessEdit;
      if (ed) { ed.access.viewAll = el.checked; ed.preset = detectPreset(ed); draw(); }
      return;
    }
    if (el.dataset.accpage) {
      const ed = el.dataset.in === 'popup' ? (S.act && S.act.accessEdit) : S.accessEdit;
      if (ed) {
        ed.access.pages[el.dataset.accpage] = el.checked;
        withoutCastle(ed.access);
        ed.access = C.sanitizeAccess(ed.role, ed.access, S.data.settings);
        ed.preset = detectPreset(ed);
        draw();
      }
      return;
    }
    if (el.dataset.accfunc) {
      const ed = el.dataset.in === 'popup' ? (S.act && S.act.accessEdit) : S.accessEdit;
      if (ed) {
        const k = el.dataset.accfunc;
        ed.access[k] = el.checked;
        if (k === 'manageSettings') ed.access.settingsGiven = el.checked; // turned on for this person, and not by a role's default
        withoutCastle(ed.access);
        if (k === 'manageAdmins') {
          ed.role = el.checked ? 'admin' : (ed.access.scope === 'own' ? 'rep' : ed.role);
          if (!isMasterAdmin() && !el.checked) ed.access.pages.settings = false;
        }
        ed.access = C.sanitizeAccess(ed.role, ed.access, S.data.settings);
        ed.preset = detectPreset(ed);
        draw();
      }
      return;
    }
    if ('assumepreset' in el.dataset) { S.assumePick.preset = el.value; draw(); return; }
    if ('assumetags' in el.dataset) { S.assumePick.tag = el.value; draw(); return; }
    if ('assumeall' in el.dataset) { S.assumePick.viewAll = el.checked; draw(); return; }
    if ('assumeswitch' in el.dataset && S.assume && el.value !== '@member') {
      const tags = S.staff ? [...new Set(S.staff.members.map(m => m.tag.toUpperCase()))].sort() : [String(S.data.me.tag || '').toUpperCase()];
      const tag = S.assume.roleTag || (S.data.me.tag ? S.data.me.tag.toUpperCase() : tags[0] || '');
      const viewAll = !!(S.assume.access && S.assume.access.viewAll);
      applyAssume(buildPresetAssume(el.value, tag, viewAll));
      return;
    }
    if ('assumeswitchtag' in el.dataset && S.assume && !S.assume.memberId) {
      applyAssume(buildPresetAssume(S.assume.preset, el.value, !!(S.assume.access && S.assume.access.viewAll)));
      return;
    }
    if ('assumeswitchall' in el.dataset && S.assume && !S.assume.memberId) {
      applyAssume(buildPresetAssume(S.assume.preset, S.assume.roleTag, el.checked));
      return;
    }
    if ('date' in el.dataset) { const shown = document.querySelector('[data-dateshown]'); if (shown) shown.textContent = el.value ? capsDate(el.value) : '–'; return; }
    if (el.dataset.files) { readFiles([...el.files], el.dataset.files); el.value = ''; }
    else if (el.dataset.set) { S[el.dataset.set] = el.value; S.msg = null; draw(); if (el.dataset.set === 'date' && LIVE) syncStaffFirebaseExtras(S.date); }
    else if ('fillCharms' in el.dataset && el.value !== '') fillCharms(el.value);
    else if ('efillCharms' in el.dataset && el.value !== '' && S.edit) fillCharms(el.value, true);
    else if (el.dataset.piece && el.value) { const s = S.shots[+el.dataset.piece]; s.html = useGear(s.wait, el.value); s.piece = el.value; s.choices = null; draw(); }
    else if (el.dataset.epiece && el.value && S.edit) { const s = S.edit.shots[+el.dataset.epiece]; s.html = useGear(s.wait, el.value, true); s.piece = el.value; s.choices = null; draw(); }
    else if (el.dataset.side !== undefined) { const s = S.shots[+el.dataset.side]; s.side = +el.value; s.html = useComparison(s.wait, s.side, false); draw(); }
    else if (el.dataset.eside !== undefined && S.edit) { const s = S.edit.shots[+el.dataset.eside]; s.side = +el.value; s.html = useComparison(s.wait, s.side, true); draw(); }
    else if (el.dataset.word) { const m = S.staff.members.find(y => y.id === el.dataset.word); const a = S.staff.attendance.find(y => y.id === m.id && y.date === S.data.battle); saveWord(m.id, el.value, a ? a.slots : '0000000000'); }
    else if ('okonly' in el.dataset) { S.okOnly = el.checked; draw(); }
    else if (el.dataset.setting) { const k = el.dataset.setting; work(async () => { S.data.settings = (await ask('setSettings', { [k]: el.checked })).settings; }, T`Saved.`); }
  });
  document.addEventListener('keydown', e => {
    if (!e.target || !e.target.dataset || !e.target.dataset.cr || !S.customRatio) return;
    if (e.key === 'Enter') { e.preventDefault(); acts.applyCustomRatio('use'); }
    else if (e.key === 'Escape') { e.preventDefault(); acts.closeCustomRatio(); }
  });
  document.addEventListener('toggle', e => {
    if (e.target.dataset && 'planlog' in e.target.dataset) S.planLogOpen = e.target.open;
    if (e.target.dataset && 'briefbox' in e.target.dataset) S.briefOpen = e.target.open;
  }, true);
  document.addEventListener('visibilitychange', () => {
    syncPresenceTimer();
    if (!document.hidden && isCollabView(S.view)) pingPlan({ force: true });
  });
  window.addEventListener('pagehide', () => {
    if (isCollabView(S.view) && fbLive() && S.data && window.FirebasePlan) {
      window.FirebasePlan.clearPresence(S.data.battle);
      return;
    }
    if (S.view === 'plan' && S.token && S.staff && S.staff.planRules && S.plan && LIVE && navigator.sendBeacon) {
      navigator.sendBeacon(window.SVS_BACKEND, JSON.stringify({ action: 'planPresence', token: S.token, date: S.data.battle, rev: S.plan.rev, editing: false, leave: true }));
    }
  });
  /* Chart tooltips, by mouse, touch or keyboard */
  function tip(el, x, y) {
    const t = $('tip');
    t.hidden = !el;
    if (!el) return;
    t.innerHTML = el.dataset.tip;
    const b = el.getBoundingClientRect();
    const px = x === undefined ? b.left + b.width / 2 : x;
    const py = y === undefined ? b.top + 30 : y;
    t.style.left = `${Math.max(8, Math.min(window.innerWidth - t.offsetWidth - 8, px + 14))}px`;
    t.style.top = `${Math.max(8, Math.min(window.innerHeight - t.offsetHeight - 8, py - t.offsetHeight - 10))}px`;
  }
  document.addEventListener('pointermove', e => tip(e.target.closest && e.target.closest('[data-tip]'), e.clientX, e.clientY));
  document.addEventListener('pointerdown', e => tip(e.target.closest && e.target.closest('[data-tip]'), e.clientX, e.clientY));
  document.addEventListener('focusin', e => { if (e.target.dataset && e.target.dataset.tip && e.target.matches(':focus-visible')) tip(e.target); });
  document.addEventListener('scroll', () => tip(null), { passive: true });
  let wide = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth !== wide) { wide = window.innerWidth; if (S.view === 'insights') draw(); } });

  /* ---------- Start ---------- */
  let saved = '';
  try { saved = LIVE ? localStorage.getItem(KEY) || '' : ''; } catch (e) { saved = ''; }
  /* For the header's clock and switch in guests.js, as HTML */
  function clockNow() {
    const now = new Date();
    const opt = { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
    const utc = now.toISOString().slice(11, 16);
    return S.local ? listed(lines(`<bdi>UTC ${utc}</bdi>`, `<bdi>${esc(now.toLocaleString(localeHere(), opt))} (${esc(offset())})</bdi>`)) : `${now.toLocaleDateString(localeHere(), { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })}, ${utc} UTC`;
  }
  function useLocalTime(on) {
    S.local = on;
    try { localStorage.setItem(ZONE_KEY, on ? 'local' : 'utc'); } catch (e) { /* the browser blocks it */ }
    draw();
  }
  window.Tracker = { time: () => ({ local: !!S.local, zone: offset(), now: clockNow() }), useLocalTime, unsaved, copy, redraw: () => { S.msg = null; S.reading = ''; if (S.form) S.form.reading = ''; draw(); } };
  window.addEventListener('firebase-plan-ready', bootFirebase);
  if (window.FirebasePlan) bootFirebase();
  S.token = saved;
  if (saved) wake(); else draw();
  /* After guests.js, which compares the page's files with the live ones and must not count demo.js */
  if (betaView) document.addEventListener('DOMContentLoaded', () => acts.demo(betaView[0]));
}());
