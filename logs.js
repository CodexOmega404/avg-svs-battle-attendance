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
  const SPLIT = /; (?=\S)/;

  /* What the log says -> category, and how to put it. Without words, the entry's own stand. */
  const KINDS = [
    [/^Rally plan \([\d-]+\): (.+)$/s, 'plan', m => m[1].split(SPLIT)],
    [/^assigned (.+)$/is, 'roster', m => m[1].split(SPLIT).map(s => `Assigned ${s.replace(/^Assigned /, '')}`)],
    [/^castle map: (.+)$/s, 'castle', m => m[1].split(SPLIT).map(spot)],
    [/^(showed|hid) the castle map/, 'castle'],
    [/^Availability: /, 'roster'],
    [/^added by hand$/, 'roster', () => ['Added a player by hand']],
    [/^changed by hand$/, 'roster', () => ['Changed a player who was added by hand']],
    [/^added \d+ players by hand$/, 'roster'],
    [/^joined the row added by hand with$/, 'roster', () => ['Joined the row added by hand with this registered player']],
    [/^removed the row added by hand of$/, 'roster', () => ['Removed a player who was added by hand']],
    [/^corrected the name for the Roster to (.+)$/s, 'names', (m, e) => [`Corrected the name for the Roster${e.name ? `: ${C.apart(e.name)}` : ''} to ${C.apart(m[1])}`]],
    [/^(took back the corrected name|changed their own name)/, 'names'],
    [/^verified$/, 'members', () => ['Verified the profile']],
    [/^took back the check of$/, 'members', () => ['Took back the check']],
    [/^updated the profile of$/, 'members', () => ['Updated the profile']],
    [/^updated the profile: (.+)$/s, 'members', m => m[1].split(SPLIT)],
    [/^reset the PIN of$/, 'members', () => ['Reset the PIN']],
    [/^removed$/, 'members', () => ['Removed the player']],
    [/^(asked to fix|verified again|confirmed the admin update|deleted their record)/, 'members'],
    [/^marked who came/, 'came'],
    [/^took the role from$/, 'access', () => ['Took the role away']],
    [/^set access \((.+)\) for$/, 'access', m => [`Set the access: ${m[1]}`]],
    [/^set the access: (.+)$/s, 'access', m => { const [first, ...more] = m[1].split(SPLIT); return [`Set the access: ${first}`, ...more.map(capital)]; }],
    [/^(took the role away|made (Master|Super) Admin)/, 'access'],
    [/^changed the settings: (\{.*\})$/s, 'settings', m => older(m[1])],
    [/^changed the settings: (.+)$/s, 'settings', m => m[1].split(SPLIT).map(capital)],
    [/registration code/, 'settings']
  ];
  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  /* "NW = enemy", "base = {"bonus":5,"pet":8}": how Code.gs notes a change on the castle map */
  function spot(s) {
    const speed = s.match(/^(.*) = (\{.*\}|null)$/s);
    if (speed) {
      let v = {};
      try { v = JSON.parse(speed[2]) || {}; } catch (e) { return s; }
      const says = [v.bonus !== undefined ? `march speed ${v.bonus}%` : '', v.pet !== undefined ? `Snow Leopard level ${v.pet}` : ''].filter(Boolean).join(', ');
      return `${speed[1] === 'base' ? 'Everyone else' : C.apart(speed[1])} = ${says || 'march speed not set'}`;
    }
    return s.replace(/^(NW|NE|SW|SE) = /, 'Quadrant $1 = ').replace(/^enemy = ?$/, 'Enemy state = none').replace(/^enemy = /, 'Enemy state = ');
  }
  /* Before 34.11.0 the log kept all settings as they were after a change, and not which one had changed */
  function older(text) {
    try {
      const s = JSON.parse(text);
      return [`Saved the settings: registration ${s.closed ? 'closed' : 'open'}, next battle ${s.date || 'every 28 days'}, older representatives see ${s.seeAll ? 'every alliance' : 'their own alliance only'}`];
    } catch (e) { return ['Changed the settings']; }
  }
  /* Gear by its id, dates as people write them, and the role's new name */
  const words = s => dated(s).replace(/\b(?:uncommon|rare|epic|mythic|legendary)-\d-\d\b/g, id => (C.gearOf(id) || { label: id }).label).replace(/\bMaster Admin\b/g, 'Super Admin');
  function read(e) {
    for (const [is, cat, says] of KINDS) {
      const m = e.did.match(is);
      if (m) return { ...e, cat, lines: (says ? says(m, e) : [capital(e.did)]).map(words) };
    }
    return { ...e, cat: '', lines: [words(capital(e.did))] };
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
    const fresh = () => ({ who: S.data && S.data.me.id, sheet: null, plan: null, before: 0, cat: '', find: '', show: STEP, busy: false, bad: '', planBad: false });
    let L = fresh();
    let all = [];

    const old = () => !S.staff.logs; // Code.gs is pasted by hand, so it can be older than the page and have no answer
    function mix() {
      all = [...(L.sheet || []), ...(L.plan || [])].map(read).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
      all.forEach(e => {
        e.by = e.by === 'The member' ? e.name || T`A player who deleted their record` : e.by === 'The tracker' ? T`The tracker, by itself` : e.by === 'Sheet owner' ? T`The owner of the Sheet` : e.by;
        if (!e.byTag && !e.name && !e.id) e.byTag = e.tag; // without a player, the log keeps the alliance of who did it
        e.text = [e.by, e.byTag, e.tag, e.name, e.id, ...e.lines].join(' ');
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
      return lists.flat().map(e => ({ at: e.at, by: e.by, byTag: e.tag, id: '', tag: '', name: '', did: e.changes.every(c => /^Assigned /.test(c)) && e.changes.length ? e.changes.join('; ') : `Rally plan (0): ${e.changes.join('; ')}` }));
    }
    /* `more` adds what is older. Otherwise everything is asked for again, and what shows stays until the answer is there. */
    async function load(more) {
      if (!S.data || !S.staff || (L.busy && L.who === S.data.me.id)) return;
      if (L.who !== S.data.me.id) { L = fresh(); all = []; }
      const mine = L;
      L.busy = true;
      L.bad = '';
      paint();
      const sheet = async () => {
        if (old()) return;
        const out = await x.ask('logs', more ? { before: mine.before } : {});
        mine.sheet = more ? [...mine.sheet, ...out.log] : out.log;
        mine.before = out.before;
      };
      const plan = more ? null : planLogs().then(list => { mine.plan = list; mine.planBad = false; }, e => { console.error(e); mine.planBad = true; });
      try { await sheet(); } catch (e) { mine.bad = x.serverSays(e.message); }
      await plan;
      mine.busy = false;
      if (L !== mine) return;
      mix();
      paint();
    }
    const paint = () => { if (S.view === 'logs' && S.data && S.staff) { const el = document.getElementById('loglist'); if (el) { el.innerHTML = list(); document.getElementById('logstate').innerHTML = state(); } else x.draw(); } };

    function row(e) {
      const more = e.lines.length - FEW;
      const li = lines => `<ul>${lines.map(l => `<li dir="auto">${esc(l)}</li>`).join('')}</ul>`;
      const cat = CATS.find(c => c[0] === e.cat);
      const about = e.name && e.by !== e.name ? `<div class="lg-for"><small>${esc(e.tag)}</small> <b><bdi>${esc(e.name)}</bdi></b></div>` : '';
      return `<article class="lg">
        <div class="lg-who"><b>${e.byTag ? `<small>${esc(e.byTag)}</small> ` : ''}<bdi>${esc(e.by)}</bdi></b><time datetime="${esc(e.at)}" title="${esc(clock(e.at, true))}"><bdi>${esc(clock(e.at))}</bdi></time></div>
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
    function page() {
      if (L.who !== S.data.me.id || (!L.sheet && !L.plan && !L.busy && !L.bad && !L.planBad)) setTimeout(() => load());
      return `<div class="card stack" id="logs">
        <div class="row spread"><h2>${T`Logs`}</h2>${btn('logAgain', T`Refresh`)}</div>
        <p class="muted">${T`Who changed what, and when. Newest first. What players save about themselves is not listed.`}</p>
        ${old() ? `<div class="note"><b>${T`Most entries need the updated script.`}</b> ${T`Until the new <b>Code.gs</b> is deployed in the Google Sheet, only the Rally Plan's entries show here. The others are being kept and will appear then.`}${x.codeGsBtns()}</div>` : ''}
        <label class="f lg-find">${T`Search the log`}<input data-logfind value="${esc(L.find)}" placeholder="${T`Name, alliance or change`}" autocomplete="off"></label>
        <div class="lg-cats" role="group" aria-label="${T`Category`}">${[['', K`All`], ...CATS].map(([v, t]) => `<button type="button" data-act="logCat" data-v="${v}" aria-pressed="${L.cat === v}">${T(t)}</button>`).join('')}</div>
        <div id="logstate">${state()}</div>
        <div id="loglist">${list()}</div>
      </div>`;
    }
    document.addEventListener('input', e => { if (e.target.dataset && 'logfind' in e.target.dataset) { L.find = e.target.value; L.show = STEP; paint(); } });
    return {
      page, load,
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
