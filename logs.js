/* Logs: who changed what, and when. app.js makes it once and gives it what it needs in `x`.
   Two places know it. The Sheet's tab Log holds every change that went through backend/Code.gs (logs_). The Rally Plan and the Assignments are saved in
   Firebase, with their own log (firebase-plan.js, planLogs). Here they stand in one list, newest first.
   An entry is stored as English words, such as "reset the PIN of". `read` sorts it into a category and makes it readable, for old and for new entries. */
(function (root) {
  'use strict';
  const C = root.Core;
  const { T, K, dated, locale } = root.I18N;
  const CATS = [['plan', K`Rally Plan`], ['castle', K`Castle Map`], ['roster', K`Roster`], ['names', K`Chief names`], ['members', K`Profiles and checks`], ['came', K`Who came`], ['access', K`Access and roles`], ['settings', K`Settings`]];
  const STEP = 100; // entries that show at once
  const FEW = 6; // lines of one entry that show at once
  const SOON = 5000; // the first look for newer entries, for what was being saved while the page opened
  const AGAIN = 30000; // and the following ones
  const SPLIT = /; (?=\S)/;

  /* What happened to it, as a chip in front of a line. What can't be told from the entry is Edited: that the map or a role changed is sure. */
  const ACTS = { add: K`New`, edit: K`Edited`, del: K`Deleted`, back: K`Restored` };
  const add = text => ({ act: 'add', text });
  const edit = text => ({ act: 'edit', text });
  const del = text => ({ act: 'del', text });
  const plain = text => ({ act: '', text });

  /* What the log says -> category, and how to put it: one line, or several, each with what happened */
  const KINDS = [
    [/^Rally plan \([\d-]+\): (.+)$/s, 'plan', m => m[1].split(SPLIT).map(planned)],
    [/^assigned (.+)$/is, 'roster', m => m[1].split(SPLIT).map(given)],
    [/^castle map: (.+)$/s, 'castle', m => m[1].split(SPLIT).map(spot)],
    [/^(showed|hid) the castle map/, 'castle', (m, e) => edit(capital(e.did))],
    [/^Availability: (.+)$/s, 'roster', m => edit(m[1] === 'automatic' ? 'Set the availability back to automatic' : `Set the availability to ${m[1]}`)],
    [/^added by hand$/, 'roster', () => add('Added this player by hand')],
    [/^changed by hand$/, 'roster', () => edit('Changed this player, who was added by hand')],
    [/^added \d+ players by hand$/, 'roster', (m, e) => add(capital(e.did))],
    [/^joined the row added by hand with$/, 'roster', () => edit('Joined the row added by hand with this registered player')],
    [/^removed the row added by hand of$/, 'roster', () => del('Removed this player, who was added by hand')],
    [/^corrected the name for the Roster to (.+)$/s, 'names', (m, e) => edit(`Corrected the name for the Roster${e.name ? ` from ${C.apart(e.name)}` : ''} to ${C.apart(m[1])}`)],
    [/^(took back the corrected name|changed their own name)/, 'names', (m, e) => edit(capital(e.did))],
    [/^verified$/, 'members', () => plain('Verified the profile')],
    [/^took back the check of$/, 'members', () => del('Took back the check of the profile')],
    [/^updated the profile of$/, 'members', () => edit('Updated the profile')],
    [/^updated the profile: (.+)$/s, 'members', m => m[1].split(SPLIT).map(value)],
    [/^reset the PIN of$/, 'members', () => edit('Reset the PIN')],
    [/^removed$/, 'members', () => del('Removed this player')],
    [/^deleted their record/, 'members', () => del('Deleted their own record')],
    [/^(asked to fix|verified again|confirmed the admin update)/, 'members'],
    [/^marked who came/, 'came', (m, e) => edit(capital(e.did))],
    [/^took the role from$/, 'access', () => del('Took the role away')],
    [/^set access \((.+)\) for$/, 'access', m => edit(`Set the role to ${m[1]}`)],
    [/^set the access: (.+)$/s, 'access', m => m[1].split(SPLIT).map(access)],
    [/^took the role away/, 'access', (m, e) => del(capital(e.did))],
    [/^made (?:Master|Super) Admin/, 'access', () => add('Made Super Admin')],
    [/^changed the settings: (\{.*\})$/s, 'settings', m => older(m[1])],
    [/^changed the settings: (.+)$/s, 'settings', m => m[1].split(SPLIT).map(s => edit(setting(s)))],
    [/^made a new registration code/, 'settings', () => add('Made a new registration code')],
    [/registration code/, 'settings', (m, e) => del(capital(e.did))]
  ];
  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  /* "[AAA] Ember" or "Ember": the name is set apart, so that `named` in `create` can find its alliance */
  const who = s => { const m = s.match(/^(\[\w{3}\] )?(.+)$/s); return m ? `${m[1] || ''}${C.apart(m[2])}` : s; };
  const all = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
  const heroes = s => s.split(', ').map(h => (root.Heroes && (root.Heroes.byId(h) || {}).name) || capital(h)).join(', ');

  /* The Rally Plan: "DAZ primary: +Lead Ember, Cinder", as firebase-plan.js (diffGroups) and Code.gs (planDiff_) write it */
  function planned(s) {
    if (/^Assigned .+ = /s.test(s)) return given(s);
    if (/^Brought back the plan/.test(s)) return { act: 'back', text: s };
    if (/^Saved rally plan/.test(s)) return plain(s.replace('rally plan', 'the Rally Plan'));
    let m = s.match(/^(Added|Removed) group "(.*)"$/s);
    if (m) return (m[1] === 'Added' ? add : del)(`${m[1]} the group ${m[2]}`);
    m = s.match(/^Renamed (?:group )?"(.*)" (?:to|->) "(.*)"$/s);
    if (m) return edit(`Renamed the group ${m[1]} to ${m[2]}`);
    m = s.match(/^Updated (Extra leads|Pets schedule|Battle plans)(.*)$/s);
    if (m) return edit(`Changed the ${m[1].charAt(0).toLowerCase()}${m[1].slice(1)}${m[2]} of the SFC Battle Brief`);
    m = s.match(/^(.+?): ([+-])(Lead|Joiner) (.+)$/s);
    if (m) {
      const list = m[4].split(', ');
      const as = `as ${m[3].toLowerCase()}${list.length > 1 ? 's' : ''} of ${m[1]}`;
      return m[2] === '+' ? add(`Added ${all(list.map(who))} ${as}`) : del(`Removed ${all(list.map(who))} ${as}`);
    }
    m = s.match(/^(.+?): (Lead ratio|Joiner ratio|Lead heroes|Joiner heroes) (.+)$/s);
    if (m) {
      const what = `${m[2].toLowerCase()} of ${m[1]}`;
      const say = v => (/heroes/.test(m[2]) && v !== 'none' ? heroes(v) : v);
      const [a, b] = m[3].includes(' -> ') ? m[3].split(' -> ') : [undefined, m[3]];
      if (b === 'none') return del(`Cleared the ${what}${a ? `, which ${/heroes/.test(m[2]) ? 'were' : 'was'} ${say(a)}` : ''}`);
      return a === 'none' ? add(`Set the ${what} to ${say(b)}`) : edit(`Changed the ${what}${a ? ` from ${say(a)}` : ''} to ${say(b)}`);
    }
    m = s.match(/^(.+?): Lead note "(.*)"$/s);
    if (m) return edit(m[2] === 'auto' ? `Set the lead note of ${m[1]} back to automatic` : `Changed the lead note of ${m[1]} to “${m[2]}”`);
    m = s.match(/^(.+?): Inspector (.+)$/s);
    if (m) return m[2] === 'cleared' ? del(`Removed the inspector of ${m[1]}`) : edit(`Made ${who(m[2])} the inspector of ${m[1]}`);
    m = s.match(/^(.+?): (.+) updated$/s);
    if (m) return edit(m[2] === 'Lead order / timing' ? `Changed the order or the timing of the leads of ${m[1]}` : `Changed the ${/^(Priority|Note)/.test(m[2]) ? m[2].toLowerCase() : m[2]} of ${m[1]}`);
    return plain(s);
  }
  /* "Ember = Lead DAZ primary", with or without "Assigned" in front */
  function given(s) {
    const m = s.replace(/^Assigned /, '').match(/^(.+) = (.+)$/s);
    return !m ? plain(s) : m[2] === 'empty' ? del(`Cleared the assignment of ${who(m[1])}`) : edit(`Assigned ${who(m[1])} to ${m[2].replace(/(^|, )Lead /g, '$1lead ')}`);
  }
  /* "City power: 512.4 → 530.1" */
  function value(s) {
    const m = s.match(/^(.+?): (.+) → (.+)$/s);
    if (!m) return plain(capital(s));
    return m[2] === 'empty' ? add(`${m[1]}: ${m[3]}`) : m[3] === 'empty' ? del(`${m[1]}, which was ${m[2]}`) : edit(s);
  }
  /* "Rally Planner, new", "Alliance Admin (AAA) → Super Admin", "may now View Logs" */
  function access(s, n) {
    if (/^may no longer /.test(s)) return del(capital(s));
    if (/^may now /.test(s)) return add(capital(s));
    if (n) return plain(capital(s));
    if (/, new$/.test(s)) return add(`Gave the role ${s.replace(/, new$/, '')}`);
    return edit(s.includes(' → ') ? `Changed the role from ${s.replace(' → ', ' to ')}` : `Changed what this ${s} may do`);
  }
  function setting(s) {
    return capital(s).replace(/^Registration closed$/, 'Closed the registration').replace(/^Registration open$/, 'Opened the registration').replace(/^Next battle moved/, 'Moved the next battle').replace(/^Older representatives see/, 'Older representatives now see');
  }
  /* "Ember = X:606 Y:590", "NW = enemy", "base = {"bonus":5,"pet":8}": how Code.gs notes a change on the castle map.
     Since 34.15.0 a place or a sphere says what was there before: ", new" or ", was X:600 Y:590" */
  function spot(s) {
    const speed = s.match(/^(.*) = (\{.*\}|null)$/s);
    if (speed) {
      let v = {};
      try { v = JSON.parse(speed[2]) || {}; } catch (e) { return plain(s); }
      const says = [v.bonus !== undefined ? `march speed ${v.bonus}%` : '', v.pet !== undefined ? `Snow Leopard level ${v.pet}` : ''].filter(Boolean).join(', ');
      const name = speed[1] === 'base' ? 'everyone else' : who(speed[1]);
      return says ? edit(`Set for ${name}: ${says}`) : del(`Cleared the march speed of ${name}`);
    }
    const ally = s.match(/^([A-Z0-9]{3}) alliance march speed = (?:([\d.]+%)|default)(?:, (new)|, was ([\d.]+%))?$/);
    if (ally) return ally[2] ? (ally[3] ? add : edit)(`March speed of ${ally[1]}: ${ally[4] ? `${ally[4]} → ` : ''}${ally[2]}`) : del(`Cleared the march speed of ${ally[1]}`);
    const quad = s.match(/^(NW|NE|SW|SE) = (.*)$/s);
    if (quad) return edit(`Quadrant ${quad[1]} is now ${{ '*': 'enemy', enemy: 'enemy', '': 'open', open: 'open' }[quad[2]] || `for ${quad[2].replace(/•/g, ' • ')}`}`);
    const hold = s.match(/^(Sunfire Castle|(?:North|East|South|West) turret) = (?!X:|off the map|Frost Sphere)(.*)$/s);
    if (hold) return hold[2] === 'open' ? del(`${hold[1]} is for nobody now`) : edit(`${hold[1]} is now for ${hold[2] === 'enemy' ? 'the enemy' : hold[2].replace(/•/g, ' • ')}`);
    const enemy = s.match(/^enemy = ?(.*)$/s);
    if (enemy) { const v = enemy[1].replace(/^"(.*)"$/, '$1'); return v ? edit(`The enemy state is now ${v}`) : del('Cleared the enemy state'); }
    const place = s.match(/^(.+) = (?:(X:\d+ Y:\d+)|(off the map)|Frost Sphere (\d))(?:, (new)|, was (X:\d+ Y:\d+|\d))?$/s);
    if (!place) return plain(s);
    const [, whose, at, off, level, fresh, was] = place;
    const name = who(whose);
    if (at) return fresh ? add(`Placed ${name} at ${at}`) : edit(was ? `Moved ${name} from ${was} to ${at}` : `Placed ${name} at ${at}`);
    if (off) return del(`Took ${name} off the map${was ? `, from ${was}` : ''}`);
    return +level ? (fresh ? add : edit)(`Frost Sphere of ${name}: level ${was ? `${was} → ` : ''}${level}`) : del(`Removed the Frost Sphere of ${name}`);
  }
  /* Before 34.12.0 the log kept all settings as they were after a change, and not which one had changed */
  function older(text) {
    try {
      const s = JSON.parse(text);
      return edit(`Saved the settings: registration ${s.closed ? 'closed' : 'open'}, next battle ${s.date || 'every 28 days'}, older representatives see ${s.seeAll ? 'every alliance' : 'their own alliance only'}`);
    } catch (e) { return edit('Changed the settings'); }
  }
  /* Gear by its id, dates as people write them, and the role's new name */
  const words = s => dated(s).replace(/\b(?:uncommon|rare|epic|mythic|legendary)-\d-\d\b/g, id => (C.gearOf(id) || { label: id }).label).replace(/\bMaster Admin\b/g, 'Super Admin');
  /* `e.changes` is a list of lines from the Rally Plan's own log. An entry of the Sheet has `e.did`. */
  function read(e) {
    const done = (cat, says) => ({ ...e, cat, lines: [].concat(says).map(l => ({ act: l.act, text: words(l.text) })) });
    if (e.changes) return done(e.changes.length && e.changes.every(c => /^Assigned /.test(c)) ? 'roster' : 'plan', e.changes.map(planned));
    for (const [is, cat, says] of KINDS) {
      const m = e.did.match(is);
      if (m) return done(cat, says ? says(m, e) : plain(capital(e.did)));
    }
    return done('', plain(capital(e.did)));
  }
  /* Jan 1, 2027 - 3:51 PM [UTC] */
  function clock(iso, seconds) {
    const at = new Date(iso);
    if (isNaN(at)) return String(iso);
    const day = at.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const time = at.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), timeZone: 'UTC' });
    return `${day} - ${time} [UTC]`.replace(/\u202f/g, ' ');
  }

  function create(x) {
    const { S, esc, btn } = x;
    const fresh = () => ({ who: S.data && S.data.me.id, sheet: null, plan: null, before: 0, cat: '', find: '', show: STEP, busy: false, bad: '', planBad: false, at: '' });
    let L = fresh();
    let all = [];
    let timer = 0;

    const old = () => !S.staff.logs; // Code.gs is pasted by hand, so it can be older than the page and have no answer
    /* A player's alliance by their name, for entries that kept the name alone. Two players with the same name get none, and neither does
       anybody while this admin doesn't see every alliance: the other one of that name could be out of sight. */
    function alliances() {
      const ids = new Map();
      if (x.seesAll()) S.staff.members.forEach(m => new Set([m.name, C.ownName(m)]).forEach(n => ids.set(n, ids.has(n) ? '' : m.tag)));
      return ids;
    }
    const named = (tags, lines) => lines.map(l => ({ ...l, text: l.text.replace(/(\[\w{3}\] )?\u2068([^\u2069]+)\u2069/g, (all, has, n) => (!has && tags.get(n) ? `[${tags.get(n)}] ${all}` : all)) }));
    function mix() {
      const tags = alliances();
      all = [...(L.sheet || []), ...(L.plan || [])].map(read).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
      all.forEach(e => {
        if (!e.byTag) e.byTag = e.by === 'The member' ? e.tag : !e.name && !e.id && e.tag ? e.tag : tags.get(e.by) || '';
        if (['castle', 'roster', 'plan'].includes(e.cat)) e.lines = named(tags, e.lines);
        e.by = e.by === 'The member' ? e.name || T`A player who deleted their record` : e.by === 'The tracker' ? T`The tracker, by itself` : e.by === 'Sheet owner' ? T`The owner of the Sheet` : e.by;
        e.text = [e.by, e.byTag, e.tag, e.name, e.id, ...e.lines.flatMap(l => [l.act ? T(ACTS[l.act]) : '', l.text])].join(' ');
      });
    }
    const hits = () => {
      const find = C.simple(L.find.trim());
      return all.filter(e => (!L.cat || e.cat === L.cat) && (!find || C.simple(e.text).includes(find)));
    };
    async function planLogs() {
      if (!x.live) return [];
      const fp = await x.firebase();
      if (!fp || !fp.planLogs) throw new Error('No Firebase');
      const lists = await Promise.all(x.dates().slice(0, 3).map(d => fp.planLogs(d)));
      /* What was assigned in the Roster is saved into the plan too, and belongs to the Roster */
      return lists.flat().map(e => ({ at: e.at, by: e.by, byTag: e.tag, id: '', tag: '', name: '', did: '', changes: e.changes }));
    }
    /* Newest entries in front of those that are here already, so that older ones which were asked for stay */
    function join(list, had) {
      const last = JSON.stringify(list[list.length - 1]);
      const at = had && list.length ? had.findIndex(e => JSON.stringify(e) === last) : -1;
      return at < 0 ? null : [...list, ...had.slice(at + 1)];
    }
    /* `more` adds what is older. Otherwise the newest are asked for again, and what shows stays until the answer is there.
       `quiet` is the look that the page takes by itself: it only draws when there is something new. */
    async function load(more, quiet) {
      if (!S.data || !S.staff || (L.busy && L.who === S.data.me.id)) return;
      if (L.who !== S.data.me.id) { L = fresh(); all = []; }
      const mine = L;
      const was = quiet ? JSON.stringify([mine.sheet, mine.plan, mine.bad, mine.planBad, old()]) : '';
      mine.busy = true;
      if (!quiet) { mine.bad = ''; paint(); }
      const sheet = async () => {
        let out;
        try { out = await x.ask('logs', more ? { before: mine.before } : {}); } catch (e) { if (old()) return; throw e; }
        if (!S.staff) return;
        S.staff.logs = true; // also when the new script was deployed while this page was open
        const both = more ? null : join(out.log, mine.sheet);
        mine.sheet = more ? [...mine.sheet, ...out.log] : both || out.log;
        if (!both) mine.before = out.before;
        mine.bad = '';
      };
      const plan = more ? null : planLogs().then(list => { mine.plan = list; mine.planBad = false; }, e => { console.error(e); mine.planBad = true; });
      let ok = true;
      try { await sheet(); } catch (e) { ok = false; mine.bad = x.serverSays(e.message); }
      await plan;
      mine.busy = false;
      if (L !== mine || !S.data || !S.staff) return;
      if (ok && !mine.planBad && !more) mine.at = new Date().toISOString();
      if (was && was === JSON.stringify([mine.sheet, mine.plan, mine.bad, mine.planBad, old()])) { const el = document.getElementById('logat'); if (el) el.textContent = asOf(); return; }
      mix();
      paint();
    }
    /* While the page is open and seen, it looks for newer entries by itself */
    const seen = () => S.view === 'logs' && S.data && S.staff && !document.hidden;
    function watch(ms) {
      clearTimeout(timer);
      timer = setTimeout(async () => { if (S.view !== 'logs') return; if (seen()) await load(false, true); watch(AGAIN); }, ms);
    }
    document.addEventListener('visibilitychange', () => { if (seen()) { load(false, true); watch(AGAIN); } });
    const asOf = () => (L.at ? T`As of ${clock(L.at, true)}. New entries appear by themselves.` : '');
    const paint = () => { if (S.view === 'logs' && S.data && S.staff) { const el = document.getElementById('loglist'); if (el) { el.innerHTML = list(); document.getElementById('logstate').innerHTML = state(); document.getElementById('logat').textContent = asOf(); document.getElementById('logold').innerHTML = outdated(); } else x.draw(); } };

    const chip = tag => (tag ? `<span class="me-tag">${esc(tag)}</span> ` : '');
    /* "[AAA] Ember" in an entry: the alliance as a chip. Only alliances that somebody is in, because a chief name can have brackets too. */
    const chips = l => esc(l).replace(/\[(\w{3})\] /g, (all, tag) => (S.staff.members.some(m => m.tag === tag) ? chip(tag) : all)).replace(/\u2068([^\u2069]*)\u2069/g, '<b>\u2068$1\u2069</b>');
    const li = lines => `<ul class="lg-lines">${lines.map(l => `<li>${l.act ? `<span class="pill lg-act ${l.act}">${T(ACTS[l.act])}</span>` : ''}<span dir="auto">${chips(l.text)}</span></li>`).join('')}</ul>`;
    /* Entries of the Edit log on the Rally Plan page, in the same words: for each one the alliance of who made it, and its lines */
    function planLines(entries) {
      const tags = alliances();
      return entries.map(e => ({ by: `${chip(e.tag || tags.get(e.by))}<bdi>${esc(e.by || '')}</bdi>`, lines: li(named(tags, read({ ...e, changes: e.changes || [] }).lines)) }));
    }
    function row(e) {
      const more = e.lines.length - FEW;
      const cat = CATS.find(c => c[0] === e.cat);
      const about = e.name && e.by !== e.name ? `<div class="lg-for">${chip(e.tag)}<b><bdi>${esc(e.name)}</bdi></b></div>` : '';
      return `<article class="lg">
        <div class="lg-who"><b>${chip(e.byTag)}<bdi>${esc(e.by)}</bdi></b><time datetime="${esc(e.at)}" title="${esc(clock(e.at, true))}"><bdi>${esc(clock(e.at))}</bdi></time></div>
        <div class="lg-what">${about}${li(e.lines.slice(0, FEW))}${more > 0 ? `<details><summary>${T`${more} more`}</summary>${li(e.lines.slice(FEW))}</details>` : ''}</div>
        ${cat ? `<span class="pill lg-cat" data-cat="${e.cat}">${T(cat[1])}</span>` : '<span></span>'}</article>`;
    }
    function list() {
      if (!L.sheet && !L.plan) return !L.busy && (L.bad || L.planBad) ? '' : `<p class="muted">${T`Loading…`}</p>`;
      const found = hits();
      const first = all[all.length - 1];
      const older = found.length > L.show || L.before;
      return `${found.slice(0, L.show).map(row).join('') || `<p class="muted">${T`No entries match this.`}</p>`}
        <div class="row lg-end">${older ? btn('logMore', L.busy ? T`Loading…` : T`Show older entries`, L.busy ? 'disabled' : '') : first ? `<p class="muted">${T`The log starts on ${esc(clock(first.at))}.`}</p>` : ''}</div>`;
    }
    const state = () => `${L.bad ? `<div class="note bad" role="alert">${esc(L.bad)}</div>` : ''}${L.planBad ? `<div class="note">${T`The Rally Plan's entries could not be loaded. Tap Refresh to try again.`}</div>` : ''}`;
    const outdated = () => (old() ? `<div class="note"><b>${T`Most entries need the updated script.`}</b> ${T`Until the new <b>Code.gs</b> is deployed in the Google Sheet, only the Rally Plan's entries show here. The others are being kept and will appear then.`}${x.codeGsBtns()}</div>` : '');
    function page() {
      if (L.who !== S.data.me.id || (!L.sheet && !L.plan && !L.busy && !L.bad && !L.planBad)) setTimeout(() => load());
      return `<div class="card stack" id="logs">
        <div class="row spread"><h2>${T`Logs`}</h2>${btn('logAgain', T`Refresh`)}</div>
        <p class="muted">${T`Who changed what, and when. Newest first. What players save about themselves is not listed.`}</p>
        <p class="muted" id="logat" style="margin:0">${esc(asOf())}</p>
        <div id="logold">${outdated()}</div>
        <label class="f lg-find">${T`Search the log`}<input data-logfind value="${esc(L.find)}" placeholder="${T`Name, alliance or change`}" autocomplete="off"></label>
        <div class="lg-cats" role="group" aria-label="${T`Category`}">${[['', K`All`], ...CATS].map(([v, t]) => `<button type="button" data-act="logCat" data-v="${v}" aria-pressed="${L.cat === v}">${T(t)}</button>`).join('')}</div>
        <div id="logstate">${state()}</div>
        <div id="loglist">${list()}</div>
      </div>`;
    }
    document.addEventListener('input', e => { if (e.target.dataset && 'logfind' in e.target.dataset) { L.find = e.target.value; L.show = STEP; paint(); } });
    return {
      page, planLines, load: () => { load(); watch(SOON); },
      forget() { L = fresh(); all = []; },
      acts: {
        logCat: v => { L.cat = v; L.show = STEP; x.draw(); },
        logAgain: () => { load(); },
        logMore: () => { if (hits().length > L.show) { L.show += STEP; paint(); } else { L.show += STEP; load(true); } }
      }
    };
  }
  root.Logs = { create, read, clock };
}(self));
