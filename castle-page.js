/* The page Castle Map: loads the map of castle.js from the private Sheet, saves every change by itself, and brings in what other admins change.
   Loaded when somebody opens the page. Who may see or change it is decided by backend/Code.gs; what this page hides is for comfort only.
   Two admins at once: each change says what was there before. If the Sheet holds something else by then, the first one counts, and the second one is told who was faster. */
(function (root) {
  'use strict';
  const { T, K } = root.I18N;
  void K`Your role does not allow editing the castle map.`; // what Code.gs says, for the language files
  const EVERY = 20000; // how often to ask what others changed, while the page is open
  const AGAIN = 15000; // after a lost connection
  const FRESH = 15000; // how long a change of somebody else stands on the map without the Sheet having said so
  const COLORS = ['#1D4ED8', '#0E7490', '#7C3AED', '#BE185D', '#B45309', '#4D7C0F', '#9F1239', '#166534', '#6B21A8', '#1E3A8A'];
  const SIGNS = { DAZ: '🔵', ASH: '🔶' };
  /* The alliances of the state that can always get a quadrant (JP, 1 January 2027), and their colors when no group of the Rally Plan gives one */
  const SIDES = { ASH: '#7C3AED', AVG: '#B45309', BLS: '#0E7490', DAZ: '#1D4ED8', HOT: '#BE185D', RTS: '#4D7C0F' };

  /* Live news: whoever changes the map says so at once in Firebase (firebase-plan.js, saveDesk), and everybody else sees it in about a second instead of after the next
     question to the Sheet. The Sheet stays the truth: each page shows the news on top of it, asks the Sheet right after, and then lets the news go. Without Firebase it is as before.
     o: { S, C, ask, esc, draw, serverSays, members(), sees(page), edits(), master(), planKnown(), shortDate, live() } */
  function create(o) {
    const { S, C, esc } = o;
    const R = root.Castle.rules;
    const node = document.createElement('div');
    node.className = 'stack';
    node.innerHTML = '<section class="card" data-part="head"></section><div data-part="map"></div>';
    const head = node.querySelector('[data-part="head"]');
    const field = node.querySelector('[data-part="map"]');
    let M; // everything about the map of one battle and one sign-in
    const clear = () => { if (M) { clearTimeout(M.timer); if (M.stop) M.stop(); } M = { battle: S.data ? S.data.battle : '', token: S.token, rev: '', open: false, map: null, people: {}, queue: [], sending: false, asking: false, turn: 0, fail: '', retry: false, error: '', told: '', desks: [], news: {}, known: {}, mine: [], n: 0, said: 0, app: null, key: '', timer: 0, flip: false }; field.innerHTML = ''; };
    clear();
    const current = m => m === M && S.data && M.battle === S.data.battle && M.token === S.token;
    const here = () => S.view === 'castle' && node.isConnected && !document.hidden;

    /* ---------- What to show ---------- */
    /* The Sheet's map with the changes on top that are still on their way */
    const fresh = () => Object.values(M.news).filter(x => Date.now() - x.at < FRESH).sort((a, b) => a.at - b.at);
    const now = () => [...fresh().flatMap(x => x.sets), ...M.queue].reduce((s, set) => R.apply(s, set).state || s, R.fresh(M.map));
    /* With the Rally Plan, everybody is listed with their group. Without it, only who has a spot, with the group that was saved with it. */
    const whole = () => !!(S.staff && S.plan && S.plan.groups && o.sees('plan') && o.sees('castle'));
    const byGroup = list => { const at = n => { const i = C.GROUPS.findIndex(g => g.name === n); return i < 0 ? 99 : i; }; return list.sort((a, b) => at(a) - at(b) || a.localeCompare(b)); };
    function cast() {
      const own = {};
      const all = whole();
      if (all) S.plan.groups.forEach(g => { (g.leads || []).forEach(l => { if (!own[l.id] || !own[l.id][1]) own[l.id] = [g.name, true]; }); (g.joiners || []).forEach(j => { own[j.id] = own[j.id] || [g.name, false]; }); });
      const group = id => (all ? own[id] : M.people[id] && [M.people[id].group, M.people[id].lead]) || ['', false];
      const att = all && S.staff && Array.isArray(S.staff.attendance)
        ? new Map(S.staff.attendance.filter(a => a.date === S.data.battle).map(a => [a.id, a]))
        : new Map();
      const fullWord = (S.staff && S.staff.words && S.staff.words.full && S.staff.words.full.w) || 'Full time';
      const players = (all ? o.members() : []).map(m => {
        const a = att.get(m.id);
        return {
          id: m.id, name: m.name, tag: m.tag,
          fc: (m.chief && m.chief.fc) || 0, lv: (m.chief && m.chief.level) || 0,
          nofc: !(m.chief && (m.chief.fc || m.chief.level)),
          shift: a ? C.shift(a) : 'none', avail: a ? C.word(a, fullWord) : ''
        };
      });
      const known = new Set(players.map(p => p.id));
      Object.entries(M.people).forEach(([id, p]) => { if (!known.has(id)) players.push({ id, name: p.name, tag: p.tag, fc: p.fc, shift: 'none', avail: '' }); });
      players.forEach(p => { [p.group, p.lead] = group(p.id); });
      const names = all ? S.plan.groups.map(g => g.name) : byGroup([...new Set(players.map(p => p.group).filter(Boolean))]);
      const tags = [...new Set([...Object.keys(SIDES), ...players.map(p => String(p.tag).toUpperCase())])]; // the state's own ones too: a player who looks at the map only gets those who are on it
      const colors = {};
      names.forEach((n, i) => { const at = C.GROUPS.findIndex(g => g.name === n); colors[n] = COLORS[(at < 0 ? C.GROUPS.length + i : at) % COLORS.length]; });
      const groups = names.map(name => ({ name, alliance: C.allianceOfGroup(name, tags), color: colors[name] }));
      const tints = {};
      groups.forEach(g => { if (g.alliance && !tints[g.alliance]) tints[g.alliance] = g.alliance === 'ASH' ? COLORS[2] : g.color; });
      Object.keys(SIDES).forEach(a => { tints[a] = tints[a] || SIDES[a]; });
      return { state: now(), players, groups, tints, waits: all && !o.planKnown(), battle: S.data ? o.shortDate(S.data.battle) : '', meId: (S.data && S.data.me && S.data.me.id) || '' };
    }
    const edits = () => o.edits() && whole() && !S.assume;

    function show(note) {
      if (!M.map) { top(); return; }
      const c = cast();
      const key = [document.documentElement.lang, edits(), whole(), M.old, M.oldSpeeds].join();
      if (!M.app || M.key !== key) {
        field.innerHTML = '';
        if (!node.isConnected) { M.app = null; return; }
        M.key = key;
        const m = M;
        const older = T`The Google Sheet still runs an older version of the tracker's script. Paste the new <b>Code.gs</b> and deploy a new version. The steps are in docs/SETUP.md, under "Later".`;
        const box = document.createElement('div'); // a new one each time, so that the listeners of the old map go with it
        field.append(box);
        M.app = root.Castle.mount(box, {
          ...c.state, players: c.players, groups: c.groups, tints: c.tints, waits: c.waits, battle: c.battle, meId: c.meId, signs: SIGNS, sides: Object.keys(SIDES), old: M.old ? older : '', oldSpeeds: M.oldSpeeds ? older : '', edit: edits(), whole: whole(), art: n => `images/${n}.webp`,
          changed: set => { if (!current(m)) return; m.queue.push(set); m.fail = ''; tell(set); send(); }
        });
      }
      if (M.app) M.app.update({ ...c, note });
      top();
    }
    /* The card above the map. Its switch keeps the keyboard's place. */
    function top() {
      const inside = head.contains(document.activeElement) && document.activeElement.dataset.cm;
      const me = S.data && S.data.me;
      const spot = me && M.map && M.map.spots[me.id];
      const edit = edits();
      const state = M.fail ? `<div class="note bad" role="alert"><b>${T`Not saved yet.`}</b> ${esc(M.fail)}<div class="row" style="margin-top:8px"><button type="button" class="btn main" data-cm="again">${T`Try again`}</button></div></div>`
        : M.error ? `<div class="note bad" role="alert">${esc(M.error)}<div class="row" style="margin-top:8px"><button type="button" class="btn" data-cm="load">${T`Try again`}</button></div></div>`
          : !M.map ? `<p class="muted">${T`Loading…`}</p>`
            : edit ? `<p class="cm-state" role="status">${M.queue.length || M.sending ? T`Saving…` : T`All changes are saved.`}</p>` : '';
      const others = liveNow() ? M.desks.filter(d => d.page === 'castle' && Date.now() - d.beat < 400000) : [];
      const names = others.length ? `<p class="cm-state">${T`On the map now: ${others.map(d => `<b><bdi>${esc(d.name)}</bdi></b>`).join(', ')}`}</p>` : '';
      const text = !M.map ? '' : edit ? liveNow() ? T`Every change is saved by itself, and everybody who has the map open sees it at once.` : T`Every change is saved by itself. What other admins change appears here within about 20 seconds.`
        : o.sees('castle') ? T`You can look at the map. Only admins who may edit it can change it.`
          : spot ? T`Your spot: ${`<b><bdi>X:${spot[0]} Y:${spot[1]}</bdi></b>`}.` : T`No spot is set for you. Take any free spot in the quadrant of the alliance you play for.`;
      const flip = o.master() && !S.assume && M.map ? `<label class="acc-switch"><span>${T`Show the map to players`}</span><input type="checkbox" role="switch" data-cm="open" ${M.open ? 'checked' : ''} ${M.flip ? 'disabled' : ''}></label><p class="muted">${M.open ? T`Every signed-in player can see the whole map now, but not change it. After this battle it is hidden again.` : T`Players can't see it. Turn this on when the plan is ready.`}</p>` : '';
      head.innerHTML = `<div class="row spread"><h2>${T`Castle Map`}</h2><span class="muted">${S.data ? esc(o.shortDate(S.data.battle)) : ''}</span></div>${text ? `<p>${text}</p>` : ''}${names}${state}${flip}`;
      if (inside) { const again = head.querySelector(`[data-cm="${inside}"]`); if (again) again.focus({ preventScroll: true }); }
    }

    /* ---------- The Sheet ---------- */
    function take(out) {
      M.rev = out.rev;
      M.open = !!out.open;
      if (S.data && S.data.castle) S.data.castle.open = M.open;
      if (out.map) { M.old = !out.map.holds; M.oldSpeeds = !out.map.allySpeeds; M.map = R.fresh(out.map); M.people = out.people || {}; }
    }
    /* The groups of the placed players, for those who can't see the Rally Plan. Null when the Sheet has them already, or the plan is not known for sure. */
    function labels(state) {
      if (!edits() || !o.planKnown() || S.plan.dirty) return null;
      const list = {};
      cast().players.forEach(p => { if (state.spots[p.id]) list[p.id] = [p.group.trim().slice(0, 40), p.lead ? 1 : 0]; });
      const text = JSON.stringify(list);
      const old = Object.keys(list).every(id => M.people[id] && M.people[id].group === list[id][0] && !!M.people[id].lead === !!list[id][1]);
      return old || text === M.told ? null : { list, text };
    }
    /* ---------- Live news ---------- */
    const liveNow = () => !!(M.live && o.live && o.live() === M.live);
    function join() {
      const store = (o.live && o.live()) || null;
      if (M.live === store) return;
      if (M.stop) M.stop();
      M.live = store; M.desks = [];
      if (!store) { M.stop = null; return; }
      const m = M;
      m.stop = store.desks(m.battle, list => { if (current(m)) heard(list); });
      say();
    }
    /* What the others changed. The first time it is what is in the Sheet already, unless it has only just happened. */
    function heard(list) {
      M.desks = list;
      let some = false;
      list.filter(d => d.page === 'castle' && d.sets).forEach(d => {
        if (M.known[d.uid] === d.n) return;
        const late = M.known[d.uid] === undefined && Date.now() - d.beat > FRESH;
        M.known[d.uid] = d.n;
        if (late) return;
        try { const sets = JSON.parse(d.sets); if (Array.isArray(sets) && sets.every(s => Array.isArray(s) && s.every(c => c && typeof c === 'object'))) { M.news[d.uid] = { at: Date.now(), sets, name: d.name }; some = true; } } catch (e) { /* not ours */ }
      });
      if (!M.map) return;
      if (some) { show(); [1500, 4000, 9000].forEach(ms => { const m = M; setTimeout(() => { if (current(m) && here()) load(); }, ms); }); setTimeout(() => { if (here()) show(); }, FRESH + 200); } else top();
    }
    /* Tells the others what this page has just changed: the changes of the last seconds, in case one of them missed the one before */
    function tell(set) {
      M.mine = [...M.mine.filter(x => Date.now() - x.at < FRESH), { at: Date.now(), set }];
      while (M.mine.length > 1 && JSON.stringify(M.mine.map(x => x.set)).length > 5500) M.mine.shift();
      M.n = (M.n + 1) % 1000000 || 1;
      say();
    }
    function say() {
      if (!liveNow() || !edits()) return;
      const sets = JSON.stringify(M.mine.filter(x => Date.now() - x.at < FRESH).map(x => x.set));
      M.said = Date.now(); M.live.at = 'castle';
      Promise.resolve(M.live.desk(M.battle, { page: 'castle', on: '', sets: sets.length > 5900 ? '' : sets, n: M.n })).catch(() => {});
    }
    async function send() {
      const m = M;
      if (m.sending || !m.map || S.assume) return;
      const sets = [];
      let size = 0;
      for (const set of m.queue) { size += JSON.stringify(set).length; if (sets.length && (sets.length >= 40 || size > 30000)) break; sets.push(set); }
      const who = labels(now());
      if (!sets.length && !who) return;
      clearTimeout(m.timer);
      m.sending = true; m.turn += 1; m.fail = '';
      top();
      let note = '';
      try {
        const out = await o.ask('saveCastle', { date: m.battle, sets, ...(who ? { who: who.list } : {}) });
        if (!current(m)) return;
        if (who) m.told = who.text;
        m.queue.splice(0, sets.length);
        /* What somebody else has just changed and this page has changed again is in the Sheet by now, and must not come back on top of it */
        const mine = new Set(sets.flat().map(c => `${c.k}:${c.i}`));
        Object.values(m.news).forEach(x => { x.sets = x.sets.filter(set => !set.some(c => mine.has(`${c.k}:${c.i}`))); });
        take(out);
        if (out.missed.length) { const by = (out.missed.find(x => x.by) || {}).by; note = by ? T`Not saved: ${esc(by)} was faster with this spot or player. The map shows what counts now.` : T`Not saved: another admin was faster with this spot or player. The map shows what counts now.`; }
      } catch (e) {
        if (!current(m)) return;
        const text = o.serverSays(e.message);
        if (!e.code) console.error(e);
        if (!sets.length) m.told = who.text; // only the groups: they go along with the next change
        else if (['offline', 'busy'].includes(e.code)) { m.fail = text; m.timer = setTimeout(() => { if (current(m) && m.fail) send(); }, AGAIN); } else if (e.code === 'error' || !e.code) m.fail = text;
        else { m.queue = []; note = esc(text); m.rev = ''; }
      }
      m.sending = false;
      show(note);
      if (m.queue.length && !m.fail) send();
      else if (!m.queue.length && !m.rev) load();
    }
    async function load() {
      if (!S.data) return;
      if (!current(M)) clear();
      const m = M;
      if (m.asking || m.sending || m.queue.length) return;
      const turn = m.turn;
      m.asking = true;
      try {
        const out = await o.ask('castle', { date: m.battle, rev: (m.old || m.oldSpeeds ? '' : m.rev) || undefined }); // after an older script the whole map, so that an open page notices the new one
        if (!current(m)) return;
        m.asking = false;
        if (m.turn !== turn) return; // saved something meanwhile: that answer is newer
        const was = m.open;
        m.error = '';
        take(out);
        if (out.map || was !== m.open || !m.app) show(); else top();
        send(); // the groups, when they differ
      } catch (e) {
        if (!current(m)) return;
        m.asking = false;
        if (!e.code) console.error(e);
        if (e.code === 'closed' || e.code === 'denied') { m.map = null; m.app = null; m.rev = ''; field.innerHTML = ''; if (S.data.castle) S.data.castle.open = false; }
        if (!m.map || e.code !== 'offline') m.error = o.serverSays(e.message);
        top();
      }
    }
    async function flip(on) {
      const m = M;
      m.flip = true; m.turn += 1;
      top();
      try { const out = await o.ask('openCastle', { date: m.battle, open: on }); if (!current(m)) return; m.open = out.open; m.error = ''; if (S.data.castle) S.data.castle.open = out.open; } catch (e) { if (!current(m)) return; m.error = o.serverSays(e.message); }
      m.flip = false;
      top();
    }
    head.addEventListener('click', e => { const b = e.target.closest('[data-cm]'); if (!b) return; if (b.dataset.cm === 'again') send(); else if (b.dataset.cm === 'load') { M.error = ''; top(); load(); } });
    head.addEventListener('change', e => { if (e.target.dataset.cm === 'open') flip(e.target.checked); });
    /* The fields of the map have their own listeners; the tracker's would take them for its own */
    ['change', 'input'].forEach(t => node.addEventListener(t, e => e.stopPropagation()));
    setInterval(() => { if (here()) load(); }, EVERY);
    setInterval(() => { if (!here() || !current(M)) return; join(); if (Date.now() - M.said > 180000) say(); }, 2000);
    setInterval(() => { if (!here() && M.said && M.live) { M.said = 0; if (M.live.at === 'castle') Promise.resolve(M.live.leave(M.battle)).catch(() => {}); } }, 500);
    document.addEventListener('visibilitychange', () => { if (here()) load(); });
    window.addEventListener('beforeunload', e => { if (busy()) { e.preventDefault(); e.returnValue = ''; } });
    const busy = () => M.queue.length > 0;

    return {
      html: () => '<div id="castle"></div>',
      /* After every redraw of the tracker: back into the page */
      placed() {
        const box = document.getElementById('castle');
        if (!box) return;
        const first = !current(M) || !M.map;
        if (!current(M)) clear();
        box.append(node);
        join();
        show();
        if (first || Date.now() - (M.seen || 0) > EVERY) { M.seen = Date.now(); load(); }
      },
      changed: () => { if (current(M) && M.map && node.isConnected) { show(); send(); } },
      busy, forget: clear
    };
  }
  root.CastlePage = { create };
})(window);
