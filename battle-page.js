/* The page Live Battle: shows what battle.js works out, and saves every tap by itself. Everybody who may see the Rally Plan can watch, everybody who may edit it can enter.
   Loaded when somebody opens the page. Who may do what is decided by firestore.rules; what this page hides is for comfort only. */
(function (root) {
  'use strict';
  const { T, P } = root.I18N;
  const B = root.Battle.rules;
  const OURS = ['ASH', 'AVG', 'BLS', 'DAZ', 'HOT', 'RTS']; // the state's alliances in SvS (castle-page.js, SIDES)
  const PET = 120; // minutes that the speed pet runs
  const STATE = '2931';
  const COLORS = ['#0E7490', '#B45309', '#7C3AED', '#BE185D', '#4D7C0F', '#1D4ED8'];
  const sx = (x, y) => (x - y) * 10;
  const sy = (x, y) => (1200 - x - y) * 6.2;
  const box = (x, y, s) => [[x + s, y + s], [x + s, y], [x, y], [x, y + s]].map(p => `${sx(...p)},${sy(...p)}`).join(' ');

  /* o: { S, C, esc, ask, art, copy, members(), sees(page), edits(), store(), why(), pixels(file), reader(), shortDate } */
  function create(o) {
    const { S, C, esc } = o;
    const node = document.createElement('div');
    node.className = 'stack bl';
    let X; // everything about one battle and one sign-in
    let off = 0; // how far this device's clock is from the real one
    let sure = false;
    const now = () => Date.now() + off;
    const fresh = () => {
      if (X) { X.stop(); X.stopDesks(); }
      X = {
        battle: S.data ? S.data.battle : '', token: S.token, items: [], ready: false, store: null, stop() {}, stopDesks() {}, desks: [], undo: [], saving: 0, slow: false, fail: '', say: '', shell: '',
        tab: 'now', panel: '', sel: '', over: false, map: null, rev: '', asked: 0, wipe: false, done: '', deskOn: '', deskAt: 0, n: 0,
        add: { foe: true, tag: '', name: '', pid: '', solo: false, gone: false, left: '5:00', march: '' }, fix: '', nums: null, pic: null,
        time: { mode: 'both', f: '', gap: B.BEHIND, step: 0, head: 30, delay: 2, second: 0, later: 0, made: 0, at: 0, atText: '', read: 10, foeMarch: B.MAIN, title: '', tag: 'DAZ', on: {}, pets: null }
      };
    };
    fresh();
    const current = x => x === X && S.data && x.battle === S.data.battle && x.token === S.token;
    const here = () => S.view === 'battle' && node.isConnected && !document.hidden;
    /* What a player without a role would see (only on the beta page so far): who holds the castle, their landings and the counter. Never a rally of ours, because a player may be from the other state. */
    const plain = () => !o.sees('plan') || X.plain;
    const shown = x => ['hold', 'total', 'set'].includes(x.k) || (x.k === 'rally' && !!x.foe);
    const edits = () => o.edits() && !S.assume && !plain();
    const $ = k => node.querySelector(`[data-part="${k}"]`);
    const put = (k, html) => { const el = $(k); if (el && el.was !== html) { el.was = html; el.innerHTML = html; return true; } return false; };
    const btn = (b, text, v = '', cls = '', more = '') => `<button type="button" class="btn ${cls}" data-b="${b}"${v === '' ? '' : ` data-v="${esc(v)}"`} ${more}>${text}</button>`;
    const seg = (b, at, list, label) => `<div class="seg" role="group" aria-label="${esc(label)}">${list.map(([v, t]) => `<button type="button" data-b="${b}" data-v="${esc(v)}" aria-pressed="${String(v) === String(at)}">${t}</button>`).join('')}</div>`;
    const cd = ms => `<span data-at="${ms}"></span>`;
    const name = r => (r.name ? `<bdi>${esc(r.name)}</bdi>` : r.foe ? T`${esc(r.tag)}'s rally` : T`Our rally`);
    const both = r => `${name(r)}${r.name ? ` (${esc(r.tag)})` : ''}`;

    /* ---------- The real time ----------
       A start time is worth nothing on a clock that is off. Each answer of our own server says which second it was there; a few of them, spread over a second, narrow it down. */
    async function setClock() {
      let low = -Infinity;
      let high = Infinity;
      try {
        for (let i = 0; i < 7; i += 1) {
          const a = Date.now();
          const res = await fetch(`config.js?clock=${a}`, { method: 'HEAD', cache: 'no-store' });
          const z = Date.now();
          const d = Date.parse(res.headers.get('date'));
          if (Number.isNaN(d)) return;
          const [l, h] = [d - z, d + 1000 - a];
          if (Math.max(low, l) < Math.min(high, h)) { low = Math.max(low, l); high = Math.min(high, h); }
          await new Promise(r => setTimeout(r, 140));
        }
        if (high - low < 1500) { off = Math.round((low + high) / 2); sure = true; if (Math.abs(off) < 250) off = 0; }
      } catch (e) { /* offline: the device's own clock */ }
    }

    /* ---------- What is there ---------- */
    const item = id => X.items.find(x => x.id === id);
    const leadKey = l => (l.pid ? `lead_${l.pid}` : `name_${slug(`${l.tag}_${l.name}`)}`);
    const foeKey = r => `foe_${slug(`${r.tag}_${r.name}`)}`;
    const slug = s => { const a = String(s).normalize('NFKD').replace(/[^A-Za-z0-9_]/g, ''); let h = 7; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) % 1000000007; return `${a.slice(0, 24)}_${h.toString(36)}`; };
    function state() {
      const holds = X.map && X.map.holds && root.Castle ? root.Castle.rules.sidesOf(X.map.holds.C)[0] : '';
      return B.board(plain() ? X.items.filter(shown) : X.items, now(), { battle: X.battle, us: holds || 'BLS', foe: 'VIP' });
    }
    /* The rally leads of the plan, then those whom somebody added by hand. Their march times are what they read in the game themselves, without and with the pet (JP,
       2 January 2027). They hold for the spot they were read at. The Castle Map's formula only gives an estimate, which is marked as one and is never used by itself.
       is: 'ok', 'moved' (their city stands somewhere else now) or 'open' (nobody confirmed them) */
    function leaders() {
      const out = new Map();
      const R = root.Castle && root.Castle.rules;
      const byId = new Map(o.members().map(m => [m.id, m]));
      ((S.plan && S.plan.groups) || []).forEach(g => (g.leads || []).forEach(l => {
        const m = byId.get(l.id);
        if (!m || out.has(l.id)) return;
        out.set(l.id, { pid: l.id, name: m.name, tag: C.allianceOfGroup(g.name, OURS) || String(m.tag).toUpperCase(), group: g.name });
      }));
      X.items.filter(x => x.k === 'lead' && !x.gone && !x.foe && !(x.pid && out.has(x.pid))).forEach(x => out.set(x.id, { pid: x.pid || '', name: x.name, tag: x.tag, group: '', own: x.id }));
      return [...out.values()].map(l => {
        const x = item(leadKey(l)) || item(l.own) || {};
        const y = x.gone ? {} : x;
        const at = X.map && X.map.spots && X.map.spots[l.pid];
        const spot = at ? at.join() : '';
        let guess = null;
        if (at && R) { const v = R.speedOf(X.map, l.pid, l.tag); guess = [R.march(...at, v.bonus), R.march(...at, v.bonus + R.LEOPARD[v.pet])]; }
        const is = !y.off ? 'open' : y.spot && spot && y.spot !== spot ? 'moved' : 'ok';
        const est = is !== 'ok';
        const [a, b] = is === 'moved' ? [y.off, y.pet || 0] : est ? guess || [0, 0] : [y.off, y.pet || 0];
        return { ...l, key: leadKey(l), at, spot, guess, is, est, off: a, pet: b || a, both: !!b, petEnd: y.petEnd || 0, late: y.late || 0, main: !!y.main, okAt: y.okAt || 0, okBy: y.by || '', typed: [y.off || '', y.pet || ''] };
      });
    }
    /* The leaders as a plan counts them. Main leaders march with the speed pet on, so a start that is typed long before the battle counts with it. Right before a start the pets count as they really run. */
    const petsOn = () => (X.time.pets === null ? X.time.mode !== 'back' && X.time.at - now() > 18e5 : X.time.pets);
    const crew = () => leaders().map(l => ({ ...l, runs: l.petEnd, ...(petsOn() && l.both ? { petEnd: 9e15 } : {}) }));
    /* How many seconds late this one lands unless the pet is still turned on, or 0 */
    const needsPet = (name, tag, march, land) => { const l = leaders().find(z => z.name === name && z.tag === tag); return l && l.both && march === l.pet && B.marchAt(l, land) !== l.pet ? l.off - l.pet : 0; };
    /* Who stands for a name in a picture or a box: a leader, or else anybody on the Roster */
    const knownAs = n => { const all = leaders(); const l = all.find(z => z.name === n) || B.closest(n, all); if (l) return l; const m = [...n].length > 3 ? B.closest(n, o.members()) : null; return m ? { pid: m.id, name: m.name } : null; };
    /* What is known about a leader of theirs: the march that somebody measured, and the pet */
    const foeOf = r => (r.name && item(foeKey(r))) || {};
    const foes = () => X.items.filter(x => x.k === 'lead' && x.foe && !x.gone);

    /* ---------- Saving ---------- */
    const NEW = () => `${Math.round(now()).toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    async function save(list, say, quiet) {
      if (!edits() || !X.store || !list.length) return;
      const x = X;
      /* What to put back: the fields as they were, or off the board when it was new */
      if (!quiet) {
        x.undo.push(list.map(({ id, ...f }) => { const was = item(id); return { id, set: f, back: was ? Object.fromEntries(Object.keys({ ...f, gone: 1 }).map(k => [k, k === 'gone' ? !!was.gone : was[k] === undefined ? null : was[k]])) : { k: f.k, gone: true } }; }));
        if (x.undo.length > 30) x.undo.shift();
      }
      x.say = say || '';
      x.saving += 1;
      const wait = setTimeout(() => { x.slow = true; paint(); }, 4000);
      try { await x.store.save(x.battle, list); x.fail = ''; } catch (e) {
        console.error(e);
        if (!quiet) x.undo.pop();
        x.fail = e.code === 'permission-denied' ? T`The live board did not accept this. Your access may have changed. Reload the page.` : T`This was not saved. Check your connection and try again.`;
      }
      clearTimeout(wait);
      x.saving -= 1;
      if (!x.saving) x.slow = false;
      paint();
    }
    function undo() {
      const last = X.undo.pop();
      if (!last) return;
      const mine = last.filter(u => { const is = item(u.id); return is && Object.entries(u.set).every(([k, v]) => (v === null ? is[k] === undefined : JSON.stringify(is[k]) === JSON.stringify(v))); });
      const other = last.length - mine.length;
      save(mine.map(u => ({ id: u.id, ...u.back })), other ? T`Somebody else has changed this since, so it stays as it is.` : T`Undone.`, true);
      if (!mine.length) { X.say = T`Somebody else has changed this since, so it stays as it is.`; paint(); }
    }
    /* Who holds the castle from a moment on. An enemy rally that has just landed and wasn't marked yet gets its answer with it. */
    function hold(tag, at, id) { const b = state(); return { id: id || `hold_${NEW()}`, k: 'hold', tag, foe: !OURS.includes(tag) && tag !== b.us, at: Math.round(at) }; }
    function setHolder(tag) {
      const b = state();
      if (b.holder === tag) return;
      const f = b.waits[b.waits.length - 1];
      const theirs = tag === b.foe;
      if (f && theirs) return mark(f.id, 'fell');
      const list = [hold(tag, now())];
      if (!theirs) { const r = b.rallies.filter(z => !z.foe && !z.end && z.tag === tag && Math.abs(z.land - b.now) < 15000)[0]; if (r) { list[0].at = Math.round(Math.min(b.now, r.land)); list.push({ id: r.id, end: 'took', endAt: list[0].at }); } }
      save(list, T`${esc(tag)} holds the castle now.`);
    }
    function mark(id, end) {
      const b = state();
      const r = b.rallies.find(z => z.id === id);
      if (!r) return;
      const at = Math.round(Math.min(b.now, r.land));
      const linked = `hold_${id}`.slice(0, 60);
      const list = [{ id, end, endAt: at }];
      if (end === 'fell' || end === 'took') list.push({ ...hold(r.tag, at, linked), foe: !!r.foe });
      else if (item(linked) && !item(linked).gone) list.push({ id: linked, gone: true });
      save(list, { held: T`Marked: we held against ${both(r)}.`, fell: T`Marked: ${both(r)} took the castle.`, took: T`Marked: ${both(r)} took the castle.`, recalled: T`Marked: ${both(r)} was recalled.` }[end]);
    }
    /* What one has in hand, for the others */
    function desk(force) {
      if (!X.store || !X.ready || !edits()) return;
      const on = X.panel === 'fix' ? `fix:${X.fix}` : X.panel || (X.tab === 'time' ? 'time' : '');
      if (!force && on === X.deskOn && Date.now() - X.deskAt < 180000) return; // every line is read by everybody here, and the free plan of Firebase has a daily limit
      X.deskOn = on; X.deskAt = Date.now(); X.store.at = 'battle';
      Promise.resolve(X.store.desk(X.battle, { page: 'battle', on })).catch(() => {});
    }

    /* ---------- Drawing ---------- */
    function shell() {
      const key = [document.documentElement.lang, edits(), plain(), X.battle].join();
      if (X.shell === key && node.firstChild) return;
      X.shell = key;
      if (plain()) {
        node.innerHTML = `<section class="card bl-head"><div class="row spread"><h2>${T`Live Battle`}</h2><div class="bl-clock"><b data-part="clock"></b><small>UTC</small></div></div><div data-part="state"></div><div data-part="as"></div></section>
          <div class="bl-now" data-part="p-now"><div class="stack"><section class="card bl-score" data-part="score" aria-label="${T`Can we still win?`}"></section><div data-part="call" aria-live="polite"></div>
            <div class="bl-stage"><svg viewBox="-200 -142 400 262" role="group" aria-label="${T`Map around the castle`}"><g data-part="ground"></g><g data-part="live"></g></svg></div></div>
            <div class="stack"><h3>${T`Enemy rallies`}</h3><ul class="bl-lands" data-part="lands"></ul><section class="card" data-part="mine"></section></div></div>`;
        return;
      }
      node.innerHTML = `<section class="card bl-head"><div class="row spread"><h2>${T`Live Battle`}</h2><div class="bl-clock"><b data-part="clock"></b><small>UTC</small></div></div><div data-part="state"></div><div data-part="who" class="row"></div><div data-part="as"></div><div data-part="tabs"></div></section>
        <div class="bl-now" data-part="p-now"><div class="stack">
          <section class="card bl-score" data-part="score" aria-label="${T`Can we still win?`}"></section>
          <div data-part="call" aria-live="polite"></div><div data-part="next"></div>
          <div class="bl-stage"><svg viewBox="-200 -142 400 262" role="group" aria-label="${T`Map around the castle`}"><g data-part="ground"></g><g data-part="live"></g></svg></div>
          <p class="muted" data-part="spot" role="status"></p></div>
          <div class="stack">${edits() ? '<div data-part="shots"></div><div class="row" data-part="tools"></div>' : ''}<div data-part="panel"></div><p class="bl-say" role="status" data-part="say"></p><h3>${T`Landing order`}</h3><ul class="bl-lands" data-part="lands"></ul><h3>${T`Latest changes`}</h3><ul class="bl-log" data-part="log"></ul>${edits() ? '<div data-part="wipe"></div>' : ''}</div></div>
        <div class="bl-time" data-part="p-time"><div class="stack"><section class="card" data-part="t-set"></section><section class="card" data-part="t-msg"></section></div>
          <div class="stack"><div data-part="t-waves" class="stack"></div><section class="card"><div class="row spread"><h3>${T`Rally leaders`}</h3></div><div data-part="t-list"></div></section></div></div>`;
    }
    function paint() {
      if (!node.isConnected || !S.data) return;
      shell();
      const b = state();
      const text = !X.store ? o.why() : X.fail ? '' : !X.ready ? T`Loading…` : '';
      put('state', `${X.fail ? `<div class="note bad" role="alert">${X.fail}</div>` : ''}${X.slow ? `<div class="note bad" role="alert">${T`Not sent yet. Check your connection.`}</div>` : ''}${text ? `<p class="muted">${text}</p>` : ''}${X.ready && !edits() && !plain() ? `<p class="muted">${T`You can watch. Who may edit the Rally Plan can enter rallies here.`}</p>` : ''}${sure && Math.abs(off) >= 1500 ? `<p class="bl-off">${off > 0 ? T`Your device's clock is ${Math.round(off / 1000)} s behind. This page corrects it.` : T`Your device's clock is ${Math.round(-off / 1000)} s ahead. This page corrects it.`}</p>` : ''}`);
      if (o.trial()) put('as', o.sees('plan') ? btn('plain', plain() ? 'Back to the planners\' view' : 'See what players would see', '', 'link') : '<p class="muted">This is what players would see. It isn\'t decided yet whether they get it.</p>');
      if (plain()) { paintPlain(b); beat(); return; }
      $('p-now').hidden = X.tab !== 'now';
      $('p-time').hidden = X.tab !== 'time';
      put('tabs', seg('tab', X.tab, [['now', T`Battle`], ['time', T`Start times`]], T`Live Battle`));
      const alive = X.desks.filter(d => Date.now() - d.beat < 400000 && d.page === 'battle');
      const busy = d => { const r = d.on.startsWith('fix:') && item(d.on.slice(4)); return r ? T`corrects ${name(r)}` : { add: T`adds a rally`, nums: T`types the totals`, pic: T`reads screenshots`, time: T`makes start times` }[d.on] || ''; };
      put('who', X.ready ? `<span class="muted">${T`On this page now:`}</span>${[...(edits() ? [{ name: T`You`, on: '', you: 1 }] : []), ...alive].map((d, i) => `<span class="bl-chip"><i style="background:${d.you ? 'var(--ink)' : COLORS[i % COLORS.length]}">${esc([...d.name][0] || '?')}</i><bdi>${esc(d.name)}</bdi>${busy(d) ? ` <em>${busy(d)}</em>` : ''}</span>`).join('')}` : '');
      if (X.tab === 'now') {
        put('score', score(b));
        const c = B.calls(b);
        put('call', X.ready ? callCard(c[0], b) : '');
        put('next', c[1] ? `<p class="bl-next"><span>${T`Then:`} ${says(c[1], b).who}: ${says(c[1], b).h}</span><b>${c[1].at ? cd(c[1].at) : ''}</b></p>` : '');
        put('ground', ground());
        put('live', live(b));
        put('spot', X.sel ? spotText(b) : T`Only rally leaders with a rally and your own city have names. Tap a dot to see who stands there.`);
        if (!(X.pic && X.pic.busy)) put('shots', `<label class="bl-drop" data-drop><input type="file" accept="image/*" multiple data-i="file"><b>${T`Upload screenshots`}</b><small>${T`The War page and Castle Battle. Several at once, or paste one on a PC.`}</small></label>`);
        put('tools', `${btn('quick', T`Enemy rally starts now`, '', 'danger')}${btn('panel', T`Add a rally`, 'add', '', `aria-expanded="${X.panel === 'add'}"`)}${btn('panel', T`Type the totals`, 'nums', '', `aria-expanded="${X.panel === 'nums'}"`)}${btn('undo', T`Undo`, '', '', X.undo.length ? '' : 'disabled')}`);
        put('say', X.say);
        if (!typing('panel')) put('panel', panel(b));
        put('lands', lands(b));
        put('log', log());
        put('wipe', X.items.some(x => !x.gone && ['rally', 'hold', 'total', 'set'].includes(x.k)) ? (X.wipe ? `<div class="note bad"><b>${T`Take everything off the board, for everybody?`}</b> ${T`The leaders' march times stay.`}<div class="row" style="margin-top:8px">${btn('wipe', T`Clear the board`, '', 'danger')}${btn('keep', T`Cancel`)}</div></div>` : btn('ask', T`Clear the board after practice`, '', 'link')) : '');
      } else timing(b);
      beat();
    }
    function paintPlain(b) {
      put('score', score(b));
      const next = b.open.find(r => r.foe && r.land > b.now);
      const card = (who, h, why, at) => `<div class="bl-call ${at ? 'fill' : ''}"><div><small>${who}</small><h3>${h}</h3></div>${at ? `<b class="bl-big">${cd(at)}</b>` : ''}<p>${why}</p></div>`;
      put('call', !X.ready ? '' : b.holder && !b.foeHolds && next ? card(T`Everybody near the castle`, T`Fill the castle`, T`Be inside before ${B.clock(next.land)} UTC, when ${both(next)} lands.`, next.land)
        : b.foeHolds ? card(T`Everybody`, T`Stay ready`, T`${esc(b.holder)} holds the castle. Join the rally that your leader calls in the chat.`) : card(T`Everybody`, T`Stay ready`, T`No enemy rally is on its way.`));
      put('ground', ground());
      put('live', live(b));
      put('lands', b.open.filter(r => r.foe && b.now - r.land < 60000).map(r => `<li class="foe"><div class="bl-nm"><b>${name(r)}</b> <small>${esc(r.tag)}</small></div><b class="bl-cd">${cd(r.land)}</b><small>${b.now < r.launch ? T`Rallying, leaves in ${cd(r.launch)}` : T`On the march`}</small><small class="end">${T`lands ${B.clock(r.land)}`}</small></li>`).join('') || `<li class="none">${X.ready ? T`No enemy rally is on its way.` : '…'}</li>`);
      if (typing('mine')) return;
      const me = X.items.find(x => x.id === `lead_${S.data.me.id}` && !x.gone) || {};
      put('mine', `<h3>${T`Are you a rally leader?`}</h3><p>${T`Open the march screen in the game, read the seconds to the castle, and don't send. Your planners time your rally with them.`}</p><div class="bl-nums"><label>${T`No pet`}<input data-i="me-off" ${num} value="${me.off || ''}">s</label><label>${T`with pet`}<input data-i="me-pet" ${num} value="${me.pet || ''}">s</label></div><p class="muted" role="status">${X.say || (me.off && me.pet ? T`Saved. Type them again after your city moves.` : '')}</p>`);
    }
    const typing = k => { const a = document.activeElement; return !!a && $(k) && $(k).contains(a) && a.matches('input, select') && a.type !== 'file'; };
    /* Only what counts on: the buttons around it stay where they are */
    function beat() {
      const t = now();
      const c = $('clock');
      if (c) c.textContent = B.clock(Math.floor(t / 1000) * 1000);
      node.querySelectorAll('[data-at]').forEach(e => { const s = B.dur((e.dataset.at - t) / 1000); if (e.textContent !== s) e.textContent = s; });
      node.querySelectorAll('[data-up]').forEach(e => { const s = B.dur(Math.floor((Math.min(t, +e.dataset.end || t) - e.dataset.up) / 1000)); if (e.textContent !== s) e.textContent = s; });
      node.querySelectorAll('[data-go]').forEach(e => { const v = (e.dataset.go - t) / 1000; const s = v > 0 ? T`in ${B.dur(v)}` : v > -6 ? T`Start now` : T`Started`; if (e.textContent !== s) { e.textContent = s; e.classList.toggle('soon', v < 11 && v > -6); } });
    }

    const tagBox = (tag, b) => `<b class="bl-tag ${tag === b.us ? 'us' : tag && tag !== b.foe ? 'ally' : 'foe'}">${esc(tag)}</b>`;
    function score(b) {
      const [us, foe] = [esc(b.us), esc(b.foe)];
      const hold = edits() && X.ready ? `<div class="bl-hold"><small>${T`Who holds it now?`}</small><div class="row">${[...new Set([b.us, 'DAZ', b.foe])].map(t => btn('holder', esc(t), t, '', `aria-pressed="${b.holder === t}"`)).join('')}</div></div>` : '';
      if (b.now < b.startAt) return `<div><small>${T`The battle starts`}</small><b>${o.shortDate(new Date(b.startAt).toISOString().slice(0, 10))}</b><small>${B.clock(b.startAt).replace(':00 ', ' ')} UTC</small></div><p>${T`Until then you can practice here with real start times. To try the counter too, type the totals.`}</p>`;
      const q = B.race(b);
      const over = b.now >= b.endAt;
      const line = over ? T`The battle is over.`
        : !b.known ? T`Say who holds the castle, or type the totals, and the counter starts.`
          : q.won ? T`${us} has won on total time: ${foe} can't catch up any more.`
            : q.lost ? `<span class="bl-bad">${T`${us} can no longer win on total time. Only 2:30:00 in a row would still count.`}</span>`
              : b.foeHolds ? `<span class="bl-bad">${T`Every second they hold costs us two. It is over at ${B.clock(b.now + (q.allow + 1) * 1000)} UTC if nobody takes it back.`}</span>`
                : b.holder && b.holder !== b.us ? T`${esc(b.holder)} keeps them out, but this time does not count for ${us}. Every second costs us one.`
                  : q.passes ? T`${us} passes ${foe} at ${B.clock(q.passes)} UTC if it holds without a break.` : q.behind < 0 ? T`${us} is ahead by ${B.dur(-q.behind)}.` : '';
      const row = q.row ? `<p class="${b.foeHolds ? 'bl-bad' : ''}">${T`${esc(b.holder)} wins at once at ${B.clock(q.row)} UTC, after 2:30:00 in a row.`}</p>` : '';
      return `<div><small>${T`Castle`}</small>${b.holder ? tagBox(b.holder, b) : '<b>?</b>'}${b.holder ? `<small>${T`for ${`<span data-up="${b.since}" data-end="${b.endAt}"></span>`}`}</small>` : ''}</div>
        <div><small>${T`${foe} may still hold`}</small><b class="${q.allow < 240 && !q.won ? 'bl-bad' : ''}">${b.known && !over ? (b.foeHolds && !q.lost ? cd(b.now + q.allow * 1000) : B.dur(q.allow)) : '?'}</b><small>${T`in total`}</small></div>
        <div><small>${T`Battle left`}</small><b>${cd(b.endAt)}</b><small>${b.known ? (q.behind > 0 ? T`${us} behind by ${B.dur(q.behind)}` : T`${us} ahead by ${B.dur(-q.behind)}`) : ''}</small></div><p>${line}</p>${row}${hold}`;
    }
    /* How full the castle was on the newest War page picture */
    const room = b => { const x = item('room'); return x && !x.gone && !b.foeHolds && b.now - x.at < 180000 && x.at >= b.since - 1000 ? ` ${T`${x.us} of ${x.them} places were taken ${B.dur((b.now - x.at) / 1000)} ago.`}` : ''; };
    /* A call as words. chat: what goes into the in-game chat, in English like the planners' posts */
    function says(c, b) {
      const [r, f] = [c.r, c.f];
      const all = r ? [r, ...(c.with || [])] : [];
      const who = all.map(both).join(', ');
      const list = all.map(x => x.name || x.tag).join('\n');
      const us = esc(b.us);
      const gap = r && f ? Math.round((r.land - f.land) / 1000) : 0;
      const last = c.last || f;
      switch (`${c.k}.${c.t}`) {
        case 'ask.held': return { who: T`Who sees the castle`, h: T`Did we hold?`, why: T`${both(f)} has landed. Your answer tells every leader whether to recall.` };
        case 'warn.cover': return { who: T`Counter-rally`, h: f.name ? T`Nobody covers ${name(f)}` : T`Nobody covers this rally`, why: c.next ? T`The next rally of ours, ${both(c.next)}, lands ${B.dur((c.next.land - last.land) / 1000)} after it.` : c.n > 1 ? T`${c.n} of theirs land together, the last at ${B.clock(last.land)}. None of ours lands behind them.` : T`None of ours lands after it.`, chat: `Nobody covers the rally of ${f.name || f.tag}\nLands at ${B.game(last.land)}` };
        case 'fill.fill': return { who: T`Everybody near the castle`, h: T`Fill the castle`, why: `${T`Be inside before ${B.clock(f.land)} UTC, when ${both(f)} lands.`}${room(b)}`, chat: `FILL THE CASTLE\nBe inside before ${B.game(f.land)}` };
        case 'warn.early': return { who, h: T`Lands too early`, why: T`${both(f)} lands ${f.land > r.land ? T`${Math.round((f.land - r.land) / 1000)} s after it` : T`in the same second`} and can take the castle again. Another rally of ours has to land behind it.`, chat: '' };
        case 'wait.second': return { who, h: T`Keep going`, why: T`Lands ${Math.round((r.land - c.u.land) / 1000)} s after ${both(c.u)}, to take the castle back if they answer. Put their rally on the board as soon as it starts.`, chat: `KEEP GOING\n${list}\n\nTakes the castle back if they answer` };
        case 'go.close': return { who, h: T`Let it land`, why: T`Lands ${gap} s after ${both(f)}. That is too short to wait for an answer.`, chat: `LET IT LAND\n${list}\nLands at ${B.game(r.land)}` };
        case 'go.hand': return { who: T`${esc(b.holder)} and ${us}`, h: T`${esc(b.holder)} leaves, ${us} moves in`, why: T`No enemy rally is close. The time counts for ${us} only once ${us} holds the castle.`, chat: `${b.holder}: LEAVE THE CASTLE NOW\n${b.us}: FILL IT RIGHT AWAY` };
        case 'wait.hand': return { who: esc(b.holder), h: T`Stay in the castle`, why: T`${both(f)} lands soon. Hand the castle over to ${us} after that.`, chat: `${b.holder}: STAY IN THE CASTLE\n${f.name || f.tag} lands at ${B.game(f.land)}` };
        case 'warn.few': return { who: T`Counter-rally`, h: T`Too few behind ${name(f)}`, why: T`${c.n} of ${c.want} rallies of ours land behind them.`, chat: `MORE COUNTER-RALLIES\n${f.name || f.tag} lands at ${B.game(last.land)}` };
        case 'wait.keep': return { who, h: T`Keep going`, why: `${T`Lands ${gap} s after ${both(f)}.`} ${T`If they take the castle, let it land. If we hold, recall.`}`, chat: `KEEP GOING\n${list}\n\nRecall only if we still hold the castle` };
        case 'recall.held': return { who, h: T`Recall`, why: T`We held against ${f && f.name ? esc(f.name) : T`their rally`}. Landing now would hit our own troops.`, chat: `RECALL\n${list}\n\nWe still hold the castle` };
        case 'recall.own': return { who, h: T`Recall`, why: T`We hold the castle. Landing now would hit our own troops.`, chat: `RECALL\n${list}\n\nWe still hold the castle` };
        case 'go.land': return { who, h: T`Let it land`, why: T`${esc(b.holder)} holds the castle. This one takes it back.`, chat: `LET IT LAND\n${list}\nLands at ${B.game(r.land)}` };
        case 'go.in': return { who, h: T`Move in`, why: T`${esc(b.holder)} empties the castle just before, so ${us} holds it again.`, chat: `MOVE IN\n${list}\nLands at ${B.game(r.land)}` };
        case 'warn.empty': return { who: esc(b.holder), h: T`Empty the castle`, why: T`${both(r)} lands right after. From then on the time counts for ${us}. Only while no enemy rally is close.`, chat: `${b.holder}: EMPTY THE CASTLE at ${B.game(c.at)}\n${r.name || r.tag} moves in` };
        default: return { who: T`Everybody`, h: T`Take it back`, why: T`${esc(b.holder)} holds the castle and no rally of ours is on its way.`, chat: `${b.holder} HOLDS THE CASTLE\nStart a rally now` };
      }
    }
    const copyBtn = (text, label = T`Copy for the chat`) => (text ? btn('copy', X.done === text ? T`Copied ✓` : label, text) : '');
    /* A wave of DAZ that can still be moved behind them, in one tap */
    const waveBehind = b => { for (const w of new Set(b.open.filter(r => !r.foe && r.wave && r.tag !== b.us).map(r => r.wave))) { const t = followBtn(w, b); if (t) return t; } return ''; };
    function callCard(c, b) {
      if (!c) return `<div class="bl-call"><div><small>${T`Everybody`}</small><h3>${b.holder ? T`Hold, and keep a counter-rally ready` : T`Nothing is on its way`}</h3></div><p>${b.holder === b.us ? T`While ${esc(b.us)} holds the castle, only another alliance of ours can have a rally waiting.` : T`Add the first rally as soon as you see one.`}</p></div>`;
      const w = says(c, b);
      const more = c.k === 'ask' && edits() ? `${btn('held', T`We held`, c.f.id)}${btn('fell', T`They took it`, c.f.id)}` : (c.t === 'cover' || c.t === 'few' || c.t === 'early') && edits() ? waveBehind(b) + btn('cover', T`Start times for DAZ`, c.f.id) : c.t === 'take' && edits() ? btn('retake', T`Plan the recapture`) : c.t === 'hand' && c.k === 'go' && edits() ? btn('holder', T`${esc(b.us)} is in`, b.us) : '';
      return `<div class="bl-call ${c.k}"><div><small>${w.who}</small><h3>${w.h}</h3></div>${c.at > b.now ? `<b class="bl-big">${cd(c.at)}</b>` : ''}<p>${w.why}</p><div class="row">${more}${copyBtn(w.chat)}</div></div>`;
    }

    /* ---------- The map ---------- */
    const inBlock = (x, y) => x < 606 && x + 2 > 594 && y < 606 && y + 2 > 594;
    function quarter(x, y) { const q = X.map && X.map.quads; if (!q || !root.Castle) return x + y + 2 < 1200 ? '*' : ''; const k = root.Castle.rules.quads(x, y); return k.length ? q[k[0]] : ''; }
    function ground() {
      const g = [];
      for (let x = 584; x < 616; x += 2) for (let y = 584; y < 616; y += 2) {
        if (inBlock(x, y)) continue;
        const q = quarter(x, y);
        const c = q === '*' ? ['#5C1D24', '#F87171'] : x - y < 0 ? ['#3B3563', '#9D7CE8'] : ['#23447A', '#60A5FA'];
        g.push(`<polygon points="${box(x + 0.1, y + 0.1, 1.8)}" fill="${c[0]}" fill-opacity=".75" stroke="${c[1]}" stroke-opacity=".3"/>`);
      }
      const tower = [['n', 604, 604], ['e', 604, 594], ['w', 594, 604], ['s', 594, 594]].map(([d, x, y]) => `<image href="${o.art(`castle/turret-${d}`)}" x="${sx(x + 1, y + 1) - 13}" y="${sy(x + 1, y + 1) - 22}" width="26" height="31"/>`).join('');
      const signs = X.map && X.map.quads ? [['NW', -192, -124], ['NE', 192, -124], ['SW', -192, 112], ['SE', 192, 112]].map(([k, x, y]) => { const v = X.map.quads[k]; const t = v === '*' ? X.map.enemy || T`Enemy` : v; return t ? `<text x="${x}" y="${y}" font-size="12" style="text-anchor:${x < 0 ? 'start' : 'end'}" fill="${v === '*' ? '#FCA5A5' : '#BFDBFE'}">${esc(t)}</text>` : ''; }).join('') : '';
      const mine = S.data && S.data.me.id;
      const dots = X.map && X.map.spots ? Object.entries(X.map.spots).map(([id, [x, y]]) => `<g data-b="dot" data-v="${esc(id)}" class="bl-dot"><polygon points="${box(x, y, 2)}" fill="${id === mine ? '#FACC15' : '#7FA6D9'}" fill-opacity="${id === mine ? 0.55 : 0.34}"/><circle cx="${sx(x + 1, y + 1)}" cy="${sy(x + 1, y + 1)}" r="2.8" fill="#fff" fill-opacity=".75"/></g>`).join('') : '';
      return `<rect x="-400" y="-300" width="800" height="600" fill="#111C27"/>${g.join('')}<polygon points="${box(594, 594, 12)}" fill="#3B1A22" stroke="#EF4444" stroke-width="1.8"/>${dots}<ellipse rx="50" ry="30" fill="#F59E0B" fill-opacity=".3"/><ellipse rx="50" ry="30" fill="none" stroke="#FDE047" stroke-width="2"/>${tower}<image href="${o.art('castle/castle')}" x="-34" y="-32" width="68" height="55"/>${signs}`;
    }
    /* Where a rally comes from. Theirs, and ours without a spot on the Castle Map, stand around the castle on their side, in the order they came. */
    function placeOf(r, guess) {
      const at = !r.foe && r.pid && X.map && X.map.spots && X.map.spots[r.pid];
      if (at) return [sx(at[0] + 1, at[1] + 1), sy(at[0] + 1, at[1] + 1), false];
      const n = guess[r.foe ? 'foe' : 'us']++;
      const turn = [0, -1, 1, -2, 2, -3, 3][n % 7] * 0.5 * (n % 14 > 6 ? 0.55 : 1);
      const q = (X.map && X.map.quads) || {};
      const side = ['NW', 'NE', 'SW', 'SE'].filter(k => q[k] === '*').reduce((v, k) => [v[0] + (k[1] === 'E' ? 1 : -1), v[1] + (k[0] === 'S' ? 1 : -1)], [0, 0]);
      const at0 = (side[0] || side[1] ? Math.atan2(side[1], side[0]) : Math.PI / 2) + (r.foe ? 0 : Math.PI) + turn;
      return [Math.cos(at0) * 150, Math.sin(at0) * 86, true];
    }
    function live(b) {
      const lines = [];
      const marks = [];
      const guess = { foe: 0, us: 0 };
      const mine = S.data && S.data.me.id;
      const own = X.map && X.map.spots && X.map.spots[mine];
      const shown = [...b.open.filter(r => b.now - r.land < 15000)].sort((x, y) => (x.start - y.start) || (x.id < y.id ? -1 : 1));
      const taken = []; // no name covers another one
      const label = (x, y, text, sub, c, me) => {
        const t = [...text].length > 14 ? `${[...text].slice(0, 13).join('')}…` : text;
        const w = Math.max([...t].length * 7.4, sub ? 38 : 0) + 8;
        const tx = Math.max(w / 2 - 197, Math.min(197 - w / 2, x));
        const h = sub ? 32 : 19;
        const fits = v => v >= -124 && v <= 103 && !taken.some(r => Math.abs(r.x - tx) < (r.w + w) / 2 + 2 && v - 16 < r.y + r.h && r.y < v - 16 + h);
        const y0 = Math.max(-124, Math.min(103, y));
        const shift = [0, -12, 12, -22, 22, -33, 33, -44, 44, -66, 66, -88, 88].find(s => fits(y0 + s));
        const ty = y0 + (shift || 0);
        taken.push({ x: tx, y: ty - 16, w, h });
        return `<g pointer-events="none"><rect x="${tx - w / 2}" y="${ty - 15}" width="${w}" height="${sub ? 30 : 17}" rx="4" fill="#09111A" fill-opacity=".76"/><text x="${tx}" y="${ty - 2}" font-size="12.5" fill="${me ? '#FDE047' : '#fff'}">${esc(t)}</text>${sub ? `<text x="${tx}" y="${ty + 11}" font-size="12" fill="${c}"><tspan data-at="${sub}"></tspan></text>` : ''}</g>`;
      };
      const named = new Set();
      shown.forEach(r => {
        const [x, y, guessed] = placeOf(r, guess);
        const c = r.foe ? '#F87171' : r.tag === b.us ? '#60A5FA' : '#C4B5FD';
        const soft = r.foe ? '#FECACA' : '#FDE68A';
        if (r.pid) named.add(r.pid);
        marks.push(`<polygon points="${x},${y - 12} ${x + 19},${y} ${x},${y + 12} ${x - 19},${y}" fill="${r.foe ? '#7F1D1D' : r.tag === b.us ? '#1E3A8A' : '#4C1D95'}" stroke="${c}" stroke-width="2"${guessed ? ' stroke-dasharray="3 3"' : ''}/>`);
        if (b.now >= r.launch) {
          lines.push(`<path d="M${x} ${y}L0 0" stroke="${c}" stroke-width="3" stroke-dasharray="7 4" stroke-opacity=".85"/>`);
          marks.push(`<circle data-from="${x},${y}" data-run="${r.launch},${r.land}" r="7.5" fill="${c}" stroke="#09111A" stroke-width="2"/>`);
          marks.push(label(x, y, r.name || r.tag, r.land, soft));
        } else marks.push(label(x, y, r.name || r.tag, r.launch, soft));
      });
      if (own && !named.has(mine)) marks.push(label(sx(own[0] + 1, own[1] + 1), sy(own[0] + 1, own[1] + 1), T`You`, 0, '', true));
      const fill = b.foeHolds ? '#991B1B' : b.holder === b.us ? '#1D4ED8' : '#6D28D9';
      return `${lines.join('')}${marks.join('')}${b.holder ? `<rect x="-27" y="14" width="54" height="20" rx="6" fill="${fill}" stroke="#fff" stroke-width="2"/><text y="28.500" font-size="13" fill="#fff" style="stroke:none">${esc(b.holder)}</text>` : ''}`;
    }
    /* The troops on the march move every time the clock is read, without drawing the map again */
    function run() {
      const t = now();
      node.querySelectorAll('[data-run]').forEach(e => { const [a, z] = e.dataset.run.split(',').map(Number); const [x, y] = e.dataset.from.split(',').map(Number); const f = 1 - Math.max(0, Math.min(1, (t - a) / (z - a))); e.setAttribute('cx', (x * f).toFixed(1)); e.setAttribute('cy', (y * f).toFixed(1)); });
    }
    function spotText() {
      const m = o.members().find(p => p.id === X.sel);
      const at = X.map && X.map.spots && X.map.spots[X.sel];
      const who = m || (X.people && X.people[X.sel]);
      if (!at || !who) return '';
      const v = root.Castle.rules.speedOf(X.map, X.sel, String(who.tag).toUpperCase());
      return `<b><bdi>${esc(who.name)}</bdi></b> [${esc(who.tag)}], <bdi>X:${at[0]} Y:${at[1]}</bdi>. ${T`March to the castle: ${root.Castle.rules.march(...at, v.bonus)} s, with the speed pet ${root.Castle.rules.march(...at, v.bonus + root.Castle.rules.LEOPARD[v.pet])} s.`}`;
    }

    /* ---------- The lists ---------- */
    const minutes = end => Math.max(0, Math.ceil((end - now()) / 60000));
    function lands(b) {
      const twin = new Set(B.twins(b).map(r => r.id));
      const all = leaders();
      const list = b.open.filter(r => b.now - r.land < (r.foe ? 180000 : 45000));
      return list.map(r => {
        const gone = b.now >= r.launch;
        const cover = r.foe ? B.coverOf(r, b) : [];
        const a = r.foe ? null : B.advise(r, b);
        const l = r.foe ? foeOf(r) : all.find(z => z.pid && z.pid === r.pid) || {};
        let ad = '';
        const last = r.foe ? B.blow(r, b).last : r;
        const secsAfter = cover.length ? Math.round((cover[0].land - last.land) / 1000) : 0;
        if (r.land <= b.now) ad = r.foe ? `<b class="bl-bad">${T`It has landed. Did we hold?`}</b>` : `<b>${T`It has landed. Did it take the castle?`}</b>`;
        else if (r.foe) ad = b.foeHolds && !b.open.some(z => !z.foe && z.tag === b.us && z.land <= r.land) ? T`More of theirs, moving in.` : cover.length ? `<b class="${secsAfter > B.CLOSE ? '' : 'bl-good'}">${last.id === r.id ? T`Covered: ${both(cover[0])} lands ${secsAfter} s after it.` : T`Covered: ${both(cover[0])} lands ${secsAfter} s after the last of them.`}</b>${cover.length < B.wanted(r, b) ? ` <b class="bl-bad">${T`${cover.length} of ${B.wanted(r, b)} rallies.`}</b>` : ''}${secsAfter > B.CLOSE ? ` ${T`They may have filled the castle by then.`}` : ''}` : `<b class="bl-bad">${T`Nobody of ours lands within ${B.COVER} s after it.`}</b>`;
        else ad = { go: `<b class="bl-good">${a.t === 'in' ? T`Move in.` : T`Let it land.`}</b>`, wait: `<b class="bl-blue">${T`Keep going.`}</b> ${a.f || a.u ? T`Lands ${Math.round((r.land - (a.f || a.u).land) / 1000)} s after ${both(a.f || a.u)}.` : ''}`, warn: a.f ? `<b class="bl-bad">${T`Too early:`}</b> ${T`${both(a.f)} lands with it or after it.`}` : '', unknown: `<b class="bl-bad">${T`Wait for the answer: did we hold?`}</b>`, recall: `<b class="bl-bad">${T`Recall by ${B.clock(a.by || 0)}.`}</b> ${T`We hold the castle.`}`, ready: { backup: T`Backup: it helps only if they take the castle first.`, noholder: T`Say who holds the castle, then the advice comes.` }[a.t] || T`No enemy rally lands just before this one.` }[a.k];
        /* The pet: for one of ours that hasn't left yet, whether the march it was planned with still holds */
        let pet = '';
        if (r.foe) pet = `${l.off ? T`March ${r.march} s, corrected on an earlier rally.` : T`March of ${r.march} s is assumed.`}${l.petEnd > b.now ? ` ${T`Speed pet: about ${minutes(l.petEnd)} min left.`}` : ''}`;
        else if (r.est) pet = `<b class="bl-bad">${T`March of ${r.march} s is an estimate, not confirmed.`}</b>`;
        else if (l.petEnd) pet = l.petEnd > b.now ? T`Speed pet: ${minutes(l.petEnd)} min left.` : T`Speed pet has ended.`;
        const should = !r.foe && !gone && !r.solo && l.off && !l.est ? B.marchAt(l, r.land) : 0;
        if (should && should !== r.march && (l.petEnd || r.est)) pet = r.est ? `${T`Their confirmed march is ${should} s.`}${edits() ? ` ${btn('march', T`Use ${should} s`, `${r.id}:${should}`)}` : ''}` : `<b class="bl-bad">${should > r.march ? T`The pet ends before it leaves: the march takes ${should} s, not ${r.march} s.` : T`With the pet the march takes ${should} s, not ${r.march} s.`}</b>${edits() ? ` ${btn('march', T`Use ${should} s`, `${r.id}:${should}`)}` : ''}`;
        const miss = gone || r.solo || r.foe || (pet && r.launch - b.now < 18e5) ? 0 : needsPet(r.name, r.tag, r.march, r.land);
        if (miss) pet = `<b class="bl-bad">${T`Needs the speed pet when it leaves, or it lands ${miss} s late.`}</b>`;
        const tools = !edits() ? '' : `<div class="row">${r.foe ? `${btn('held', T`We held`, r.id)}${btn('fell', T`They took it`, r.id)}` : r.land - b.now < 15000 ? `${btn('took', T`It took the castle`, r.id)}${gone ? btn('recalled', T`Recalled`, r.id) : ''}` : gone ? btn('recalled', T`Recalled`, r.id) : ''}${btn('fix', T`Correct`, r.id)}</div>`;
        return `<li class="${r.foe ? 'foe' : r.tag === b.us ? '' : 'ally'}"><div class="bl-nm"><b>${name(r)}</b> <small>${esc(r.tag)}${r.join ? `, ${P(r.join)`{0} joiner|{0} joiners`}` : ''}${r.solo ? `, ${T`single march`}` : ''}${r.wave ? `, <bdi>${esc(r.wave)}</bdi>` : ''}</small></div><b class="bl-cd">${cd(r.land)}</b>
          <small>${r.solo || gone ? T`On the march` : b.now < r.start ? T`Starts ${B.clock(r.start)}` : T`Rallying, leaves in ${cd(r.launch)}`}</small><small class="end">${T`lands ${B.clock(r.land)}`}</small><p>${ad}</p>${twin.has(r.id) ? `<p class="bl-bad">${T`This looks like a rally that is on the board already.`}${edits() ? ` ${btn('off', T`Take this one off`, r.id)}` : ''}</p>` : ''}${pet ? `<p class="muted">${pet}</p>` : ''}${tools}</li>`;
      }).join('') || `<li class="none">${X.ready ? T`No rally is on the board.` : '…'}</li>`;
    }
    function log() {
      const line = x => {
        if (x.gone) return x.k === 'rally' ? T`took ${name(x)} off the board` : '';
        if (x.k === 'rally') return x.end ? { held: T`marked: we held against ${name(x)}`, fell: T`marked: ${name(x)} took the castle`, took: T`marked: ${name(x)} took the castle`, recalled: T`marked: ${name(x)} was recalled` }[x.end] || '' : T`put ${both(x)} on the board`;
        if (x.k === 'hold') return x.id.startsWith('hold_r') ? '' : T`said that ${esc(x.tag)} holds the castle`;
        if (x.k === 'total') return T`typed the totals`;
        return '';
      };
      return X.items.map(x => [x, line(x)]).filter(l => l[1]).sort((a, b) => b[0].savedAt - a[0].savedAt).slice(0, 6).map(([x, text]) => `<li><time>${B.clock(x.savedAt)}</time><span><b><bdi>${esc(x.by)}</bdi></b> ${text}</span></li>`).join('') || `<li class="muted">${T`Nothing yet.`}</li>`;
    }

    /* ---------- What opens below the buttons ---------- */
    const field = (k, label, value, more = '', small = '') => `<label class="f">${label}<input data-i="${k}" value="${esc(value)}" autocomplete="off" ${more}>${small ? `<small>${small}</small>` : ''}</label>`;
    const num = 'inputmode="numeric" maxlength="8"';
    function panel(b) { const p = { add: addPanel, nums: numsPanel, pic: picPanel, fix: fixPanel }[X.panel]; return p && edits() ? `<section class="card bl-panel">${p(b)}</section>` : ''; }
    const marchFor = a => { const l = !a.foe && leaders().find(z => (a.pid ? z.pid === a.pid : z.name === a.name)); if (l && l.off) return B.marchAt(l, now() + 3e5); const f = a.foe && foes().find(z => z.name === a.name && z.tag === a.tag); return (f && f.off) || (a.foe ? B.MAIN : 40); };
    function addPanel(b) {
      const a = X.add;
      const list = a.foe ? foes().map(z => z.name) : leaders().map(z => z.name);
      const m = a.march || marchFor({ ...a, tag: a.tag || b.foe });
      const left = B.secs(a.left);
      const quick = a.gone || a.solo ? [60, 45, 30, 20] : [300, 240, 180, 120, 60, 30];
      return `<div class="row spread"><h3>${T`Add a rally`}</h3>${btn('panel', T`Close`, '')}</div>
        ${seg('a-foe', a.foe ? 1 : 0, [[1, T`Theirs`], [0, T`Ours`]], T`Whose rally`)} ${seg('a-solo', a.solo ? 1 : 0, [[0, T`Rally`], [1, T`Single march`]], T`Kind`)}
        <div class="fields">${field('name', T`Leader`, a.name, `list="bl-names" maxlength="40" dir="auto"`, a.foe ? T`Can stay empty for now.` : '')}${field('tag', T`Alliance`, a.tag || (a.foe ? b.foe : 'DAZ'), 'maxlength="5" autocapitalize="characters"')}</div><datalist id="bl-names">${[...new Set(list)].map(n => `<option value="${esc(n)}">`).join('')}</datalist>
        ${a.solo ? '' : seg('a-gone', a.gone ? 1 : 0, [[0, T`Still rallying`], [1, T`On the march`]], T`Where it is`)}
        <div class="bl-pick"><b>${a.gone || a.solo ? T`Seconds until it lands` : T`Countdown`}</b><p class="muted">${T`Pick the next round number, then press Add in the second the game shows it. That is more exact than typing.`}</p><div class="row">${quick.map(s => btn('a-left', B.dur(s), B.dur(s), '', `aria-pressed="${left === s}"`)).join('')}</div></div>
        <div class="fields">${field('left', T`Or type it`, a.left, num)}${field('march', T`March time, seconds`, m, num, a.foe ? (marchFor({ ...a, tag: a.tag || b.foe }) === B.MAIN && !a.march ? T`${B.MAIN} is assumed. Correct it after their first landing.` : '') : '')}</div>
        ${btn('add', Number.isNaN(left) ? T`Type a time like 2:05` : T`Add: the game shows ${B.dur(left)} now`, '', 'main wide', Number.isNaN(left) ? 'disabled' : '')}`;
    }
    function addRally(x) {
      const b = state();
      const a = { ...X.add, ...x };
      const tag = (a.tag || (a.foe ? b.foe : 'DAZ')).toUpperCase().slice(0, 5);
      const left = B.secs(a.left);
      const march = Math.round(+a.march) || marchFor({ ...a, tag });
      if (Number.isNaN(left) || march < 1 || march > 3600) return;
      const t = now();
      const len = a.solo ? 0 : B.LEN;
      const launch = a.gone || a.solo ? t + (left - march) * 1000 : t + left * 1000;
      const l = !a.foe && leaders().find(z => z.name === a.name);
      const r = { id: `r_${NEW()}`, k: 'rally', name: a.name.trim().slice(0, 40), tag, foe: !!a.foe, solo: !!a.solo, start: Math.round(launch - len * 1000), len, march };
      if (l && l.pid) r.pid = l.pid;
      if (!a.foe && !+a.march && !(l && !l.est)) r.est = true;
      const list = [r];
      /* A measured march of theirs is worth keeping for the next time */
      if (a.foe && r.name && +a.march && +a.march !== foeOf(r).off) list.push({ id: foeKey(r), k: 'lead', foe: true, name: r.name, tag, off: march });
      save(list, T`${both(r)} is on the board.`);
      X.add = { ...X.add, name: '', pid: '', march: '', tag: a.foe ? '' : a.tag };
    }
    function numsPanel(b) {
      const n = X.nums || (X.nums = { left: B.dur((b.endAt - b.now) / 1000), us: b.us, ut: B.dur(b.tot.us), foe: b.foe, ft: B.dur(b.tot.foe), who: b.holder || b.us, row: '' });
      const bad = ['left', 'ut', 'ft'].some(k => Number.isNaN(B.secs(n[k]))) || (n.row && Number.isNaN(B.secs(n.row)));
      return `<div class="row spread"><h3>${T`Type the totals`}</h3>${btn('panel', T`Close`, '')}</div><p class="muted">${T`From the Castle Battle page of the event: Occupation Details. Write times as the game does, like 46:33 or 1:30:45.`}</p>
        <div class="fields">${field('n-left', T`Battle left`, n.left, num)}<label class="f">${T`Who holds it`}<select data-i="n-who">${[...new Set([n.us, n.foe, ...OURS])].filter(Boolean).map(t => `<option ${t === n.who ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        ${field('n-us', T`Our alliance`, n.us, 'maxlength="5" autocapitalize="characters"')}${field('n-ut', T`Its total`, n.ut, num)}${field('n-foe', T`Their alliance`, n.foe, 'maxlength="5" autocapitalize="characters"')}${field('n-ft', T`Its total`, n.ft, num)}${field('n-row', T`In a row so far`, n.row, num, T`Continuous Occupation. Can stay empty.`)}</div>
        ${btn('nums', bad ? T`Write times like 46:33 or 1:30:45` : T`Save: the game shows this now`, '', 'main wide', bad ? 'disabled' : '')}`;
    }
    /* What typed or read totals of the moment t change. Times held that the board counted from later on give way. */
    function numsList(n, t) {
      const b = state();
      const end = Math.round((t + B.secs(n.left) * 1000) / 1000) * 1000;
      const up = s => s.trim().toUpperCase().slice(0, 5);
      const [us, foe, who] = [up(n.us) || b.us, up(n.foe) || b.foe, up(n.who)];
      const list = [{ id: 'set', k: 'set', usTag: us, foeTag: foe, ...(Math.abs(end - b.endAt) > 2000 ? { endAt: end } : {}) }, { id: `total_${NEW()}`, k: 'total', at: Math.round(t), us: B.secs(n.ut), them: B.secs(n.ft) }];
      const then = B.board(X.items, t, { battle: X.battle, us, foe });
      const since = n.row ? t - B.secs(n.row) * 1000 : then.holder === who ? 0 : t;
      if (since) { X.items.filter(x => x.k === 'hold' && !x.gone && x.at >= since - 1000 && x.at <= t).forEach(x => list.push({ id: x.id, gone: true })); list.push({ id: `hold_${NEW()}`, k: 'hold', tag: who, foe: who === foe || (who !== us && !OURS.includes(who)), at: Math.round(since) }); }
      return list;
    }
    function saveNums(n, t) { save(numsList(n, t), T`The totals are saved.`); X.panel = ''; X.nums = null; }
    function fixPanel(b) {
      const r = b.rallies.find(z => z.id === X.fix);
      if (!r) return `<p>${T`This rally is not on the board any more.`}</p>${btn('panel', T`Close`, '')}`;
      const step = (act, list, unit) => list.map(s => btn(act, `${s > 0 ? '+' : '−'}${Math.abs(s)}${unit}`, `${r.id}:${s}`)).join('');
      const l = r.foe ? foeOf(r) : leaders().find(z => z.pid && z.pid === r.pid);
      const gone = b.now >= r.launch;
      return `<div class="row spread"><h3>${T`Correct ${name(r)}`}</h3>${btn('panel', T`Close`, '')}</div>
        <div class="bl-pick"><b>${gone ? T`The march shows` : T`The countdown shows`} <span class="bl-cd">${cd(gone ? r.land : r.launch)}</span></b><p class="muted">${T`Press until it agrees with the game.`}</p><div class="row">${step('shift', [-10, -5, -1, 1, 5, 10], ' s')}</div></div>
        <div class="bl-pick"><b>${T`March time: ${r.march} s`}</b><div class="row">${step('marched', [-5, -1, 1, 5], ' s')}</div>${r.foe && r.name ? `<p class="muted">${T`The next rally of ${name(r)} starts with this march time.`}</p>` : ''}</div>
        <div class="fields">${field('f-name', T`Leader`, r.name, 'maxlength="40" dir="auto"')}${field('f-tag', T`Alliance`, r.tag, 'maxlength="5" autocapitalize="characters"')}${!r.foe && !l ? '' : field('f-pet', T`Speed pet, minutes left`, l.petEnd ? minutes(l.petEnd) : '', num, r.foe ? T`Theirs show only in a battle report: the ! beside Stat Bonuses.` : '')}</div>
        <div class="row">${r.foe || l ? btn('pet', T`The pet starts now`, r.id) : ''}${btn('off', T`Take it off the board`, r.id, 'danger')}</div>`;
    }
    const petKey = r => (r.foe ? (r.name ? { id: foeKey(r), k: 'lead', foe: true, name: r.name, tag: r.tag } : null) : r.pid ? { id: `lead_${r.pid}`, k: 'lead', foe: false, name: r.name, tag: r.tag, pid: r.pid } : null);

    /* ---------- Pictures of the game: the main way in (JP, 2 January 2027) ---------- */
    /* X.pic: { busy } while reading, then { shots: [{ at, how, rows, nums, holder, room }], bad } with the oldest picture first. at: when it was taken. how: where that is known from. */
    const numsRows = n => [[T`Battle left`, B.dur(n.left)], [T`Who holds it`, `${esc(n.holder || '?')}${Number.isNaN(n.row) ? '' : `, ${T`${B.dur(n.row)} in a row`}`}`], ...[n.us, n.them].map(x => [esc(x.tag || '?'), Number.isNaN(x.total) ? T`not read` : B.dur(x.total)])];
    function picPanel(b) {
      const p = X.pic;
      const top = `<div class="row spread"><h3>${p && p.busy ? T`Reading…` : T`Is this right?`}</h3>${p && p.busy ? '' : btn('panel', T`Close`, '')}</div>`;
      if (!p) return '';
      if (p.busy) return `${top}<p role="status">${p.busy}</p>`;
      const some = p.shots.some(s => s.nums || s.holder || (s.rows || []).some(r => r.on));
      return `${top}${p.bad.map(x => `<div class="note bad">${x}</div>`).join('')}${p.shots.map((s, n) => `<div class="bl-shot"><p class="muted">${s.how === 'game' ? T`Castle Battle, taken at ${B.clock(s.at)} UTC by its own countdown.` : `${s.nums ? T`Castle Battle` : T`War page`}. ${s.how ? T`Taken ${B.dur((b.now - s.at) / 1000)} ago.` : `<b class="bl-bad">${T`The file does not say when it was taken. Compare one countdown with the game.`}</b>`}`}</p>
        ${s.nums ? `<table class="bl-read"><tbody>${numsRows(s.nums).map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</tbody></table><div class="row">${btn('p-edit', T`Correct these numbers`, n)}</div>` : ''}
        ${s.rows && s.rows.length ? `<ul class="bl-found">${s.rows.map((r, i) => { const old = B.sameRally(b.rallies, { ...r, launch: s.at + r.left * 1000 }); return `<li class="${r.on ? '' : 'out'}"><input type="checkbox" data-i="p-on:${n}:${i}" ${r.on ? 'checked' : ''} aria-label="${T`Put it on the board`}"><input data-i="p-name:${n}:${i}" value="${esc(r.name)}" maxlength="40" dir="auto" placeholder="${T`Leader`}" aria-label="${T`Leader`}"><input class="tag" data-i="p-tag:${n}:${i}" value="${esc(r.tag)}" maxlength="5" aria-label="${T`Alliance`}"><b>${cd(s.at + r.left * 1000)}</b>${seg(`p-foe:${n}:${i}`, r.foe ? 1 : 0, [[1, T`Theirs`], [0, T`Ours`]], T`Whose rally`)}<small>${[r.said && r.said !== r.name ? T`Read as ${`<bdi>${esc(r.said)}</bdi>`}.` : '', r.cut ? T`The leader is cut off in the picture. Tick it only if you know who it is.` : !r.name ? T`The name could not be read.` : '', r.turret ? T`It goes to a turret, not to the castle.` : '', old ? T`On the board already: it gets updated.` : ''].filter(Boolean).join(' ')}</small></li>`; }).join('')}</ul>` : ''}
        ${s.holder && s.holder !== b.holder ? `<label class="bl-check"><input type="checkbox" data-i="p-hold:${n}" ${s.hold ? 'checked' : ''}> ${T`${esc(s.holder)} held the castle on this picture. Put that on the board too.`}</label>` : ''}
        ${s.rows && s.rows.length ? `<div class="row bl-move"><small>${T`Move these countdowns:`}</small>${[-10, -5, -1, 1, 5, 10].map(v => btn('p-at', `${v > 0 ? '+' : '−'}${Math.abs(v)} s`, `${n}:${v}`)).join('')}</div>` : ''}</div>`).join('')}
        ${some ? btn('p-add', T`Yes, put it on the board`, '', 'main wide') : `<p>${T`Nothing was found. It has to be the War page or Castle Battle, as a whole screenshot.`}</p>`}`;
    }
    /* Part of the picture, larger and as black letters on white */
    function cut(img, x0, y0, x1, y1, dark) {
      const k = 3 * Math.max(1, 920 / img.width);
      const [x, y, w, h] = [x0, y0, x1 - x0, y1 - y0].map(Math.round);
      const a = document.createElement('canvas');
      a.width = w; a.height = h;
      a.getContext('2d').putImageData(img, -x, -y);
      const c = document.createElement('canvas');
      c.width = Math.round(w * k); c.height = Math.round(h * k);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high';
      g.drawImage(a, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) {
        const [r, n, b] = [d.data[i], d.data[i + 1], d.data[i + 2]];
        const v = dark ? Math.max(0, Math.min(1, ((r + n + b) / 3 - 70) / 110)) : 1 - Math.max(0, Math.min(1, (Math.min(r, n, b) - 130) / 90));
        d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.round(255 * v);
        d.data[i + 3] = 255;
      }
      return d;
    }
    const OURSIDE = tag => OURS.includes(tag);
    async function readWar(ocr, img, lines, b) {
      const rows = [];
      let holder = '';
      let room = null;
      for (const r of B.warRows(lines, img.width)) {
        const s = r.s;
        const end = Math.min(img.height, 1430 * s); // below it the game's own bar covers the list
        const part = async (x0, y, x1, dark, o2) => (y + 26 * s < end ? (await ocr(cut(img, x0 * s, y - 24 * s, x1 * s, y + 24 * s, dark), { mode: 'line', ...o2 })).text : '');
        const time = B.timeOf(await part(600, r.y, 900, false, { chars: 'Ralying:0123456789 ' }));
        const left = Number.isNaN(time) ? B.timeOf(r.text) : time;
        if (Number.isNaN(left) || left > 3600) continue;
        const text = await part(368, r.who, 800, true);
        const who = B.whoIs(text) || { tag: '', name: '' };
        const no = (text.match(/\d{4,5}/) || [''])[0];
        /* "Def. Lineup": somebody attacks what one of our alliances holds, and that may be our own counter-rally. The state number says it, or the tag. */
        const foe = who.tag ? !OURSIDE(who.tag) && (who.tag === b.foe || !no || B.distance(no, STATE) > 1) : false;
        const full = (await part(790, r.y + 129 * s, 882, true, { chars: '0123456789/' })).match(/^(\d{1,2})\/(\d{1,2})$/);
        if (r.guard && !r.turret) {
          const top = B.whoIs(await part(368, r.y + 74 * s, 800, true));
          if (top && (OURSIDE(top.tag) || top.tag === b.foe)) holder = top.tag;
          if (full && +full[2] >= +full[1]) room = { us: +full[1], them: +full[2] };
        }
        const near = foe ? B.closest(who.name, foes()) : knownAs(who.name);
        rows.push({ left, tag: who.tag || (text ? 'DAZ' : ''), said: who.name, name: near ? near.name : who.name, foe, turret: r.turret, on: !r.turret && !!text, cut: !text, join: !r.guard && full ? +full[1] : 0 });
      }
      return { rows, holder, room };
    }
    /* The green numbers of Castle Battle often get lost on the whole page, so each one that is missing is read again alone */
    async function readNums(ocr, img, lines) {
      const n = B.occupation(lines);
      if (!n) return null;
      const s = img.width / 920;
      const again = async at => B.timeOf((await ocr(cut(img, at.x + (at.row ? 330 : 246) * s, at.y0 - 6 * s, 870 * s, at.y1 + 6 * s, true), { mode: 'line', chars: '0123456789:' })).text);
      if (Number.isNaN(n.held) && n.heldAt) n.held = await again(n.heldAt);
      if (n.rowAt) n.row = await again({ ...n.rowAt, row: 1 });
      if (Number.isNaN(n.them.total) && n.them.tag === n.holder) n.them.total = n.held;
      if (Number.isNaN(n.us.total) && n.us.tag === n.holder) n.us.total = n.held;
      if (n.row > n.held) n.row = NaN;
      return n;
    }
    async function readPictures(files) {
      const x = X;
      const list = files.filter(f => /^image\//.test(f.type || 'image/')).slice(0, 12);
      if (!list.length || !edits() || !x.store || (x.pic && x.pic.busy)) return;
      const got = now();
      const picked = Date.now(); // a copy that the phone made for us just now says nothing about the picture
      const step = text => { x.pic = { busy: text }; x.panel = 'pic'; paint(); };
      step(T`Getting the reader ready. The first time takes a few seconds…`);
      const shots = [];
      const bad = [];
      let ocr = null;
      try { ocr = await o.reader(); } catch (e) { console.error(e); bad.push(T`The reader could not be loaded. Check your connection.`); }
      for (let i = 0; ocr && i < list.length; i += 1) {
        step(T`Reading picture ${i + 1} of ${list.length}…`);
        try {
          const { img, url } = await o.pixels(list[i]);
          URL.revokeObjectURL(url);
          const b = state();
          const { lines } = await ocr(img, {});
          const taken = B.takenAt(list[i], picked);
          const at = taken === null ? got : taken + off;
          const nums = await readNums(ocr, img, lines);
          if (nums) {
            /* The battle's own countdown says exactly when this was */
            const own = b.endAt - nums.left * 1000;
            const good = own <= now() + 3000 && now() - own < 45 * 60000;
            shots.push({ nums, at: good ? own : at, how: good ? 'game' : taken === null ? '' : 'file' });
          } else {
            const war = await readWar(ocr, img, lines, b);
            if (!war.rows.length) { bad.push(list.length > 1 ? T`Picture ${i + 1}: no countdown was found.` : T`No countdown was found. It has to be the War page or Castle Battle, as a whole screenshot.`); continue; }
            const board = taken === null ? B.datedBy(war.rows, b.rallies, now()) : null;
            shots.push({ ...war, hold: true, at: board || at, how: taken !== null ? 'file' : board ? 'board' : '' });
          }
        } catch (e) { console.error(e); bad.push(T`Picture ${i + 1} could not be opened. Please choose a screenshot (PNG or JPEG).`); }
      }
      if (!current(x)) return;
      shots.sort((p, q) => p.at - q.at);
      x.pic = { shots, bad };
      paint();
    }
    /* All pictures together, the oldest first, so that the newest one counts */
    function addRead() {
      const b = state();
      const out = new Map();
      const set = (id, f) => out.set(id, { ...(out.get(id) || {}), id, ...f });
      const list = [...b.rallies];
      let n = 0;
      let known = b.holder;
      X.pic.shots.forEach((s, k) => {
        if (s.nums) { numsList(asNums(s.nums, s.at, s.at), s.at).forEach(({ id, ...f }) => set(id, f)); known = s.nums.holder || known; return; }
        s.rows.filter(r => r.on).forEach((r, i) => {
          const launch = Math.round(s.at + r.left * 1000);
          const tag = (r.tag || b.foe).toUpperCase().slice(0, 5);
          const name = r.name.trim().slice(0, 40);
          const old = B.sameRally(list, { ...r, name, tag, launch });
          const l = !r.foe && name && knownAs(name);
          n += 1;
          if (old) { set(old.id, { start: launch - old.len * 1000, ...(name && !old.name ? { name, ...(l && l.pid ? { pid: l.pid } : {}) } : {}), ...(r.join ? { join: r.join } : {}) }); old.launch = launch; return; }
          const sure = l && l.off && !l.est;
          const f = { k: 'rally', name, tag, foe: !!r.foe, solo: false, start: launch - B.LEN * 1000, len: B.LEN, march: marchFor({ ...r, name, tag, pid: l && l.pid }), ...(l && l.pid ? { pid: l.pid } : {}), ...(r.join ? { join: r.join } : {}), ...(r.foe || sure ? {} : { est: true }) };
          const id = `r_${NEW()}${k}${i}`;
          set(id, f);
          list.push({ ...f, id, launch });
        });
        if (s.hold && s.holder && s.holder !== known && s.at > b.since) { const h = hold(s.holder, s.at); set(h.id, h); known = s.holder; }
        if (s.room) set('room', { k: 'room', at: Math.round(s.at), ...s.room });
      });
      X.pic = null; X.panel = '';
      save([...out.values()], n ? P(n)`{0} rally is on the board.|{0} rallies are on the board.` : T`The totals are saved.`);
    }

    /* ---------- Start times ---------- */
    /* Only confirmed march times by themselves. Somebody with an estimate comes in when a planner says so, and the message says it too. */
    const isOn = l => !!l.off && (X.time.on[l.key] === undefined ? !l.est && !busyTill(l) : X.time.on[l.key]);
    /* A leader whose rally is still on its way when the new one would start. Until when, or 0 */
    function busyTill(l) {
      const t = now();
      const from = X.time.mode !== 'back' && X.time.at ? X.time.at : t + (X.time.mode === 'back' ? 0 : (X.time.head + X.time.later) * 1000);
      const r = X.items.filter(x => x.k === 'rally' && !x.gone && !x.end && !x.foe && x.start < Math.max(from, t) + (B.LEN + 60) * 1000 && (l.pid ? x.pid === l.pid : x.name === l.name && x.tag === l.tag)).map(x => x.start + ((x.solo ? 0 : x.len === undefined ? B.LEN : x.len) + x.march) * 1000);
      const land = Math.max(0, ...r);
      return land > Math.max(from, t) ? land : 0;
    }
    const inWave = (all, tag = X.time.tag) => all.filter(l => l.tag === tag && isOn(l));
    function plan(b, all) {
      const M = X.time;
      const list = inWave(all);
      if (M.put) return []; // its times stand on the wave's own card, and new ones beside them would get mixed up
      if (M.mode === 'back') { const f = b.open.find(r => r.id === M.f); if (!f) return [];
        const { last } = B.blow(f, b);
        const sharp = B.behind(list, last, M.gap, b.now);
        if (sharp.filter(s => s.start > b.now).length >= Math.min(b.need, list.length)) return sharp.sort((x, y) => x.start - y.start);
        const late = B.tooLate(list, last, b.need, (M.made || b.now) + M.read * 1000).map(s => ({ ...s, lands: Math.ceil(((M.made || b.now) + s.land - s.start - last.land) / 1000) })); // `lands`: how far behind they land when they start at once
        return late.length && late[0].behind <= 60 ? late : []; // a minute behind them is a new attack, and no counter-rally
      }
      return timed(b, all, M.at);
    }
    /* Both setups of a planner: everybody as soon as it can be done, or everybody around the second at which the main leader starts (`at`) */
    function timed(b, all, at) {
      const M = X.time;
      const from = M.made + (M.head + M.later) * 1000;
      const list = inWave(all);
      const first = M.mode === 'retake' ? (M.tag === b.us ? [] : inWave(all, b.us)) : list;
      if (!first.length || !list.length) return [];
      const main = mainOf(all, first[0].tag);
      const land = at ? B.landFrom(main, at) : 0;
      const lead = [main, ...first.filter(l => l.key !== main.key)];
      if (M.mode !== 'retake') return B.together(lead, { from, land, step: M.step }).sort((x, y) => x.start - y.start);
      const fast = [...list].sort((x, y) => B.marchAt(x, (land || from + 3e5)) - B.marchAt(y, (land || from + 3e5)));
      return B.recapture(lead, fast, { from, land, delay: M.delay, gap: M.gap, size: b.need, second: M.second }).sort((x, y) => x.start - y.start);
    }
    /* The main leader of an alliance: who a planner has named, or the first in the Rally Plan, as long as they are in the wave */
    const mainOf = (all, tag) => { const l = all.filter(x => x.tag === tag); return l.find(x => x.main && isOn(x)) || l.find(x => isOn(x)) || l[0]; };
    /* A recapture is two waves on the board and one message, so that DAZ stands by before BLS starts. Two messages only when it gets too long for the game's chat. */
    const parts = (b, out) => (X.time.mode !== 'retake' ? [{ tag: X.time.tag, title: X.time.title, out }]
      : [b.us, X.time.tag].map(tag => ({ tag, title: backTitle(tag, b, [b.us, X.time.tag]), out: out.filter(s => s.l.tag === tag) })).filter(p => p.out.length));
    const chatTexts = list => {
      const on = p => (p.out.some(s => needsPet(s.l.name, p.tag, s.march, s.land)) ? ', PETS ON' : '');
      const one = list.length > 1 && B.postBoth(list[0].title.replace(/^\S+ /, '').toUpperCase() + (list.some(on) ? ', PETS ON' : ''), list);
      return one ? [one] : list.flatMap(p => B.post(p.title + on(p), p.out));
    };
    const asPart = list => ({ tag: list[0].tag, title: list[0].wave, out: [...list].sort((x, y) => x.start - y.start).map(r => ({ l: { name: r.name, est: r.est }, start: r.start, land: r.land, march: r.march })) });
    /* The message for a wave that is on the board, with its other half */
    function waveTexts(w, b) {
      const by = new Map();
      mates(w, b).forEach(r => by.set(r.wave, [...(by.get(r.wave) || []), r]));
      return chatTexts([...by.values()].sort((x, y) => (y[0].tag === b.us) - (x[0].tag === b.us)).map(asPart));
    }
    /* How a wave of DAZ has to move to land behind their blow. Only those who haven't started can, so only they do. */
    function follow(w, b) {
      const list = b.open.filter(r => !r.foe && r.wave === w && r.tag !== b.us && r.launch > b.now);
      const free = list.filter(r => r.start > b.now);
      if (!list.length) return null;
      const m = B.shiftFor(Math.min(...(free.length ? free : list).map(r => r.land)), b, X.time.gap);
      return m && { ...m, can: m.by ? free.filter(r => r.start + m.by * 1000 > b.now) : [], all: list.length };
    }
    const followBtn = (w, b) => { const m = edits() && follow(w, b); return m && m.can.length ? btn('w-behind', T`Land ${X.time.gap} s behind them`, w) : ''; };
    const backTitle = (tag, b, tags = [tag]) => { const on = new Set(b.open.filter(r => r.wave && !r.foe).map(r => r.wave)); let end = ' retake'; for (let n = 2; tags.some(t => on.has(t + end)); n += 1) end = ` retake ${n}`; return tag + end; };
    /* The two waves of a recapture are moved together, or DAZ would no longer land behind */
    const mates = (w, b) => { const end = (w.match(/^\S+( retake(?: \d+)?)$/) || [])[1]; return b.open.filter(r => !r.foe && r.wave && r.launch > b.now && (r.wave === w || (end && r.wave === r.tag + end))); };
    function timing(b) {
      const M = X.time;
      const all = crew();
      const theirs = b.open.filter(r => r.foe && r.land > b.now);
      /* Defend opens with what to do before they come. A rally of theirs that has just started and isn't covered yet is taken by itself. */
      if (M.mode === 'back' && M.f && !theirs.some(r => r.id === M.f)) { M.f = ''; M.made = 0; }
      if (M.mode === 'back' && !M.f && !M.before) { const f = theirs.filter(r => b.now - r.start < 60000 && B.coverOf(r, b).length < B.wanted(r, b)).pop(); if (f) { M.f = f.id; M.made = 0; } }
      if (!M.made) M.made = Math.ceil(b.now / 1000) * 1000;
      const tags = [...new Set(['DAZ', ...all.map(l => l.tag), b.us])];
      if (!M.title || M.title === M.auto) M.title = M.auto = M.mode === 'back' ? backTitle(M.tag, b) : nextTitle(b); /* a name of ours follows the board, a typed one stays */
      const blow = M.mode === 'back' && M.f ? B.blow(theirs.find(r => r.id === M.f), b) : null;
      const pick = (k, label, list, v) => `<div class="bl-pick"><b>${label}</b><div class="row">${list.map(s => btn(k, `${s} s`, s, '', `aria-pressed="${v === s}"`)).join('')}</div></div>`;
      if (M.mode === 'retake' && M.tag === b.us) M.tag = 'DAZ';
      const out = plan(b, all);
      const go = out.filter(s => s.start > b.now); // a start that has passed never goes into a message
      const late = out.filter(s => s.start <= b.now);
      const first = M.mode === 'retake' ? b.us : M.tag;
      const boss = inWave(all, first).length ? mainOf(all, first) : null;
      const pets = `<div class="bl-pick"><b>${T`Speed pet`}</b><div class="row">${btn('t-pets', T`On for everybody`, '1', '', `aria-pressed="${petsOn()}"`)}${btn('t-pets', T`As it runs now`, '', '', `aria-pressed="${!petsOn()}"`)}</div></div>`;
      const bad = M.atText && !M.at;
      const soon = M.at && late.length && M.mode !== 'back' ? timed(b, all, 0).find(s => s.l.key === boss.key) : null;
      const setAt = `${field('t-at', `<span>${boss ? T`${name(boss)} starts at (UTC)` : T`The main leader starts at (UTC)`}</span>`, M.atText, 'placeholder="16:10:00" maxlength="12" autocomplete="off"', bad ? T`Type a time like 16:10:00 or 4:10:00 PM.` : M.at ? (M.at <= b.now ? T`${B.clock(M.at)} has passed.` : `${M.at - b.now > 36e5 ? T`${B.clock(M.at)}, in about ${Math.round((M.at - b.now) / 36e5)} h.` : T`${B.clock(M.at)}.`} ${T`All others follow from it.`}`) : T`Empty: as soon as everybody can.`)}
        ${soon ? `<p class="bl-bad">${T`Too late for ${late.map(s => name(s.l)).join(', ')}.`} ${btn('t-soon', T`Use ${B.clock(soon.start)}`, B.game(soon.start))}</p>` : ''}`;
      if (!typing('t-set')) put('t-set', `<h3>${T`New wave`}</h3>${seg('t-mode', M.mode, [['both', T`Land together`], ['retake', T`Recapture`], ['back', T`Defend`]], T`What for`)}
        ${M.mode === 'retake' ? `<p>${T`${esc(b.us)} takes the castle. Their counter-rally hits seconds later. ${esc(M.tag)} lands right behind it and hands the castle to ${esc(b.us)}.`}</p>` : ''}
        <div class="fields">${M.mode === 'retake' ? '' : field('t-title', T`Name of the wave`, M.title, 'maxlength="40"')}<label class="f">${M.mode === 'retake' ? T`Who lands behind them` : T`Alliance`}<select data-i="t-tag">${tags.filter(t => M.mode !== 'retake' || t !== b.us).map(t => `<option ${t === M.tag ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>
        ${M.mode !== 'back' ? `${setAt}${pick('t-head', M.at ? T`Or as soon as everybody can, with time to read` : T`As soon as everybody can, with time to read`, [20, 30, 45, 60, 90], M.at ? 0 : M.head)}${pets}${M.mode === 'retake' ? `${pick('t-delay', T`Their counter-rally lands after ${esc(b.us)}`, [1, 2, 3, 4, 6], M.delay)}${pick('t-gap', T`${esc(M.tag)} lands after that`, [1, 2, 3, 4], M.gap)}${b.need && inWave(all).length >= 2 * b.need ? `<div class="bl-pick"><b>${T`Second wave of ${esc(M.tag)}`}</b><div class="row">${[0, 2, 4].map(s => btn('t-second', s ? T`${s} s later` : T`None`, s, '', `aria-pressed="${M.second === s}"`)).join('')}</div></div>` : ''}<p class="muted">${T`On January 2 they hit 2 s after us, and a counter-rally 2 s behind them worked. Everybody of ${esc(M.tag)} lands in the same second.`}</p>` : pick('t-step', T`Between the landings`, [0, 1, 2], M.step)}<div class="bl-pick"><b>${T`Move it later`}</b><div class="row">${[10, 20, 30, 60].map(s => btn('t-later', `+${s} s`, s)).join('')}</div></div>${btn('t-new', T`New times from now`, '', 'wide')}`
          : `<p>${T`${esc(b.us)} holds the castle. ${esc(M.tag)} lands right behind their rallies and takes it back.`}</p>${edits() ? btn('quick', T`Enemy rally starts now`, '', 'danger wide') : ''}
          ${theirs.length ? `<div class="bl-pick"><b>${T`After which rally`}</b><div class="row">${btn('t-f', T`Before they start`, '-', '', `aria-pressed="${!M.f}"`)}${theirs.map(r => btn('t-f', `${both(r)} ${cd(r.land)}`, r.id, '', `aria-pressed="${M.f === r.id}"`)).join('')}</div></div>${blow && blow.n > 1 ? `<p>${T`${blow.n} of theirs land together. The times count from the last one, at ${B.clock(blow.last.land)}.`}</p>` : ''}` : ''}${M.f ? '' : pick('t-foe', T`Their march time, assumed`, [28, 30, 32, 35, 40], M.foeMarch)}
          ${pets}${pick('t-gap', T`How long after it`, [1, 2, 3, 4], M.gap)}${M.f ? `${pick('t-read', T`If they are late: time to read the message`, [0, 5, 10, 20], M.read)}${btn('t-new', T`New times from now`, '', 'wide')}` : `<p class="muted">${T`Both sides wait 5 minutes and march about 30 s, so ${esc(M.tag)} has only about 2 s. Post the standby message before they come, and press the red button the moment they start.`}</p>`}`}`);
      /* Before they come: what each leader of DAZ does the moment their rally starts */
      const wait = M.mode === 'back' && !M.f ? B.standby(inWave(all), M.foeMarch, M.gap, b.now, b.need).slice(0, 7).sort((x, y) => x.wait - y.wait) : [];
      M.waits = wait.map(s => s.l.key);
      const made = go.length ? chatTexts(parts(b, go)) : [];
      if (wait.length) made.push([`${M.tag} STANDBY${wait.some(s => needsPet(s.l.name, M.tag, s.march - (s.l.late || 0), b.now + (B.LEN + M.foeMarch) * 1000)) ? ', PETS ON' : ''}`, 'When their rally starts, start yours:', ...wait.map(s => `${s.l.name} - ${s.wait ? `${s.wait} s later` : 'at once'}`)].join('\n'));
      const texts = made.map((m, i) => ({ m, label: made.length > 1 ? T`Copy part ${i + 1}` : T`Copy only` }));
      const none = (M.mode === 'retake' ? [b.us, M.tag] : [M.tag]).find(t => !inWave(all, t).length);
      /* How many counter-rallies are ready, against the number that the planners want */
      const spare = M.mode === 'both' || M.put ? '' : (() => {
        const row = (tag, key, want) => {
          const n = go.filter(s => s.l.tag === tag).length;
          return `<p class="${n < want ? 'bl-bad' : ''}"><b>${T`${esc(tag)}: ${n} ready, ${want} needed.`}</b>${n < want ? ` ${M.mode === 'back' ? T`Too few can still make it.` : T`Too few. Don't start yet.`}` : ''}</p>${edits() ? `<div class="bl-pick"><b>${T`Rallies that ${esc(tag)} needs`}</b><div class="row">${[1, 2, 3, 4, 5].map(k => btn('t-need', String(k), `${key}:${k}`, '', `aria-pressed="${want === k}"`)).join('')}</div></div>` : ''}`;
        };
        const after = out.length && out[0].behind !== undefined ? out[0].behind : 0;
        const honest = after && go.length ? `<p class="bl-bad"><b>${T`Not on time: with these times they land ${after} s behind theirs.`}</b>${after > B.CLOSE ? ` ${T`They may have filled the castle by then. We assume that takes about ${B.CLOSE} s.`}` : ''}</p>` : '';
        if (M.mode === 'back' && !M.f) return !wait.length ? '' : `<p class="${wait.length < b.need || wait[0].behind > M.gap ? 'bl-bad' : ''}"><b>${wait.length < b.need ? T`${esc(M.tag)}: ${wait.length} ready, ${b.need} needed.` : T`All land together, ${wait[0].behind} s behind theirs.`}</b>${wait[0].behind > M.gap ? ` ${T`The march is too long for ${M.gap} s.`}` : ''}</p>`;
        /* DAZ stood by and started by itself: then no message is needed, only their rallies on the board */
        const stood = M.mode === 'back' && edits() ? `<p>${T`Was ${esc(M.tag)} standing by, and started by itself?`}</p>${btn('t-stood', T`Put the standby rallies on the board`, '', 'wide')}` : '';
        return `${stood}${honest}${M.mode === 'retake' ? row(b.us, 'needUs', b.needUs) : ''}${M.tag === b.us ? '' : row(M.tag, 'need', b.need)}${blow && blow.n > 1 ? `<p>${T`They land ${blow.n}.`}</p>` : ''}`;
      })();
      put('t-msg', `<h3>${T`For the game chat`}</h3>${spare}${texts.length ? texts.map(x => `<div class="bl-bubble" dir="auto">${esc(x.m)}</div>`).join('') : M.put ? `<p>${T`It is on the board. Copy the message from the card of the wave.`}</p>${btn('t-new', T`Plan another wave`, '', 'wide')}` : `<p>${none ? T`No leader of ${esc(none)} has a confirmed march time yet. Type them in the list, or ask with the message there.` : M.mode === 'back' ? (M.f ? T`Too late to land right behind this rally. Plan a recapture instead.` : '') : late.length ? T`Too late for all of them. Press New times, or take a rally that is on its way.` : ''}</p>`}${texts.length ? `<div class="row">${edits() && go.length ? btn('t-put', T`Copy, and put it on the board`, '', 'main') : ''}${texts.map(x => copyBtn(x.m, x.label)).join('')}</div>${wait.length ? '' : `<p class="muted">${T`The times use the game's 24-hour clock, like your planners' posts.`}${M.step || M.mode === 'retake' ? '' : ` ${T`Everybody lands at the same second if they start on theirs.`}`}</p>`}` : ''}`);
      /* Waves that are on the board and whose troops haven't left */
      const waves = new Map();
      b.open.filter(r => !r.foe && r.wave && r.launch > b.now).forEach(r => waves.set(r.wave, [...(waves.get(r.wave) || []), r]));
      put('t-waves', [...waves].map(([w, list]) => {
        const begun = mates(w, b).some(r => r.start <= b.now);
        const sorted = [...list].sort((x, y) => x.start - y.start);
        const texts = waveTexts(w, b);
        const m = follow(w, b);
        const hint = !m || !m.by ? '' : `<p class="${m.now <= 0 ? 'bl-bad' : ''}">${m.now > 0 ? T`Lands ${m.now} s behind theirs.` : T`Lands before theirs or with it.`}${m.can.length && m.can.length < m.all ? ` ${T`${m.can.length} of ${m.all} can still be moved.`}` : ''} ${followBtn(w, b)}</p>`;
        const want = w.includes(' retake') || (m && m.f) ? (sorted[0].tag === b.us ? b.needUs : b.need) : 0;
        const land = Math.min(...list.map(r => r.land));
        /* Somebody is missing: the next leader who can still land with them */
        const busy = new Set([...b.open.filter(r => !r.foe && r.land > b.now), ...X.items.filter(x => x.k === 'rally' && x.gone && x.wave === w)].map(r => r.pid || r.name)); // who rallies already, or said no to this one
        const next = list.length < want ? B.stillCan(all.filter(l => l.tag === sorted[0].tag && !l.est && !busy.has(l.pid || l.name)), land, b.now)[0] : null;
        const short = list.length < want ? `<p class="bl-bad"><b>${T`${list.length} of ${want} rallies.`}</b> ${next ? T`${name(next.l)} can still make it, start at ${B.clock(next.start)}.` : T`Nobody else with a confirmed march time can still make it.`} ${next && edits() ? btn('w-add', T`Add ${name(next.l)}`, `${land}:${next.l.key}:${w}`) : ''}</p>` : '';
        return `<section class="card bl-wave"><div class="row spread"><h3><bdi>${esc(w)}</bdi></h3><span>${T`lands ${B.clock(Math.min(...list.map(r => r.land)))}`}</span></div><ul>${sorted.map(r => `<li><b>${name(r)}</b><span>${B.clock(r.start)}</span><b data-go="${r.start}"></b>${edits() && r.launch > b.now ? btn('w-out', T`Can't make it`, r.id) : ''}</li>`).join('')}</ul>${short}${hint}<div class="row">${texts.map((t, i) => copyBtn(t, texts.length > 1 ? T`Copy part ${i + 1}` : undefined)).join('')}${edits() ? (begun ? `<span class="muted">${T`Somebody has started, so it can't be moved any more.`}</span>` : [10, 20, 30, 60].map(s => btn('w-later', `+${s} s`, `${s}:${w}`)).join('')) : ''}${edits() ? btn('w-off', T`Take it off`, w, 'danger') : ''}</div></section>`;
      }).join(''));
      const place = l => { const i = out.findIndex(s => s.l.key === l.key); return i < 0 ? 99 : i; }; // who has the most time left stands first
      /* A sub-leader's start, seen from the main leader's */
      const beside = (l, s) => {
        const main = mainOf(all, l.tag);
        const at = main && main.key !== l.key && out.find(z => z.l.key === main.key);
        if (!at) return '';
        const d = Math.round((s.start - at.start) / 1000);
        return ` <b>${d < 0 ? T`${-d} s before ${name(main)}.` : d ? T`${d} s after ${name(main)}.` : T`Together with ${name(main)}.`}</b>`;
      };
      const team = all.filter(l => l.tag === M.tag || (M.mode === 'retake' && l.tag === b.us)).sort((x, y) => (M.mode === 'retake' ? (y.tag === b.us) - (x.tag === b.us) : M.mode === 'back' ? place(x) - place(y) : 0));
      const open = team.filter(l => l.is !== 'ok' || !l.both);
      const askText = open.length ? ['MARCH TIME CHECK', 'How many seconds does your march to the castle take?', 'Open the march screen, read the time, don\'t send.', 'Write here: without pet / with pet', '', `Missing: ${open.map(l => l.name).join(', ')}`.slice(0, 300)].join('\n') : '';
      if (!typing('t-list')) put('t-list', `<p>${T`${team.filter(l => l.is === 'ok').length} of ${team.length} are confirmed.`} ${T`Each leader reads the seconds to the castle in the game and tells you, without and with the pet.`}</p>${askText ? `<div class="row">${copyBtn(askText, T`Copy the question for the chat`)}</div>` : ''}<ul class="bl-leads">${team.map(l => {
        const s = out.find(z => z.l.key === l.key);
        const on = isOn(l);
        const pet = l.runs > b.now;
        const busy = busyTill(l);
        const idle = wait.find(z => z.l.key === l.key);
        const line = idle ? `${idle.wait ? T`Starts ${idle.wait} s after theirs.` : T`Starts at once when theirs starts.`} ${T`Lands ${idle.behind} s behind them.`} ${T`March ${idle.march} s.`}` : wait.length && on ? `<span class="bl-bad">${T`Left out: the march is too long to land with the others.`}</span>` : !s ? (M.mode === 'back' && M.f && on && go.length ? T`Stays free: only the fastest ${b.need} land together.` : '') : s.start <= b.now ? (M.mode === 'back' ? `<span class="bl-bad">${s.shows > B.LEN ? T`Too late: would have had to start before theirs.` : T`Too late: had to start when their countdown showed ${B.dur(s.shows)}.`}</span> ${T`Started now, it lands ${Math.max(0, Math.ceil(s.lands + (b.now - M.made) / 1000))} s behind them.`}` : `<span class="bl-bad">${T`Too late: had to start at ${B.clock(s.start)}.`}</span>`)
            : `${M.mode === 'back' && s.shows > 0 ? T`Starts when their countdown shows ${B.dur(s.shows)}, at ${B.clock(s.start)}.` : T`Starts ${B.clock(s.start)}.`}${M.mode === 'retake' || M.step ? ` ${T`Lands ${B.clock(s.land)}.`}` : ''} ${s.march === l.pet && l.pet !== l.off ? T`March ${s.march} s, with the pet.` : T`March ${s.march} s.`}${beside(l, s)}${l.est ? ` <span class="bl-bad">${T`This start is an estimate.`}</span>` : ''}${pet && !l.both ? ` <span class="bl-bad">${T`The pet is on, but nobody gave the march with it.`}</span>` : ''}${pet && l.both && s.march !== l.pet ? ` <span class="bl-bad">${T`The pet ends before the troops leave.`}</span>` : ''}`;
        return `<li class="${on ? '' : 'out'}"><div class="row spread"><b><bdi>${esc(l.name)}</bdi>${M.mode === 'retake' ? ` <small>${esc(l.tag)}</small>` : ''}${mainOf(all, l.tag) === l ? ` <small>${T`main leader`}</small>` : ''}</b>${s && s.start > b.now ? `<b data-go="${s.start}"></b>` : ''}</div>
          <p class="bl-is ${l.is}"><b>${{ ok: T`Confirmed`, moved: T`Confirm again`, open: T`Not confirmed` }[l.is]}</b> ${l.is === 'ok' ? `${T`${l.off} s without the pet`}${l.both ? `, ${T`${l.pet} s with it`}` : `. ${T`With the pet: not given yet.`}`}` : l.is === 'moved' ? T`Their city has moved since.` : l.guess ? T`Estimate: ${l.guess[0]} s, with the pet ${l.guess[1]} s.` : T`No estimate either: no spot on the Castle Map.`}</p>${busy ? `<p class="bl-bad">${T`Has a rally on its way until ${B.clock(busy)}.`}</p>` : ''}${line ? `<p>${line}</p>` : ''}
          ${edits() ? `<div class="bl-nums">${btn('t-on', on ? T`In the wave ✓` : l.est && l.off ? T`Use it anyway` : T`Not in it`, l.key, '', `aria-pressed="${on}" ${l.off ? '' : 'disabled'}`)}<label>${T`No pet`}<input data-i="l-off:${l.key}" ${num} value="${l.typed[0]}">s</label><label>${T`with pet`}<input data-i="l-pet:${l.key}" ${num} value="${l.typed[1]}">s</label>${l.is === 'moved' ? btn('l-ok', T`Still right`, l.key) : ''}<label>${T`pet runs`}<input data-i="l-end:${l.key}" ${num} value="${pet ? minutes(l.runs) : ''}">${T`min`}</label>${btn('l-pet', T`Pet starts now`, l.key)}<span class="bl-late">${btn('l-late', '−', `${l.key}:-1`, '', `aria-label="${T`Last landing one second earlier`}"`)}<small>${l.late ? (l.late > 0 ? T`landed ${l.late} s late last time` : T`landed ${-l.late} s early last time`) : T`landed on time last time`}</small>${btn('l-late', '+', `${l.key}:1`, '', `aria-label="${T`Last landing one second later`}"`)}</span>${mainOf(all, l.tag) === l ? '' : btn('l-main', T`Make main leader`, l.key)}${l.pid ? '' : btn('l-off', T`Remove`, l.key)}</div>` : ''}</li>`;
      }).join('') || `<li class="muted">${T`No rally lead of ${esc(M.tag)} is in the Rally Plan.`}</li>`}</ul>${edits() ? `<div class="bl-more">${field('l-new', T`A leader who is not in the Rally Plan`, '', 'maxlength="40" dir="auto"')}${(M.mode === 'retake' ? [b.us, M.tag] : [M.tag]).map(t => btn('l-add', T`Add to ${esc(t)}`, t)).join('')}</div>` : ''}`);
    }
    const nextTitle = b => { const has = new Set(b.rallies.filter(r => r.wave && r.tag === X.time.tag && !r.foe).map(r => r.wave)); let n = has.size + 1; while (has.has(`${X.time.tag} Wave ${n}`)) n++; return `${X.time.tag} Wave ${n}`; };
    function putWave() {
      const b = state();
      const out = plan(b, crew()).filter(s => s.start > b.now);
      if (!out.length) return;
      copied(chatTexts(parts(b, out))[0]);
      keepWave(b, out);
    }
    /* Only the leaders who were in the standby message that was copied last: others became free later and were never told */
    function putStandby() {
      const b = state();
      const M = X.time;
      const f = b.open.find(r => r.id === M.f);
      const out = f ? B.standby(inWave(crew()).filter(l => !M.stood || M.stood.includes(l.key)), M.foeMarch, M.gap, f.start, b.need).map(s => ({ ...s, march: s.march - (s.l.late || 0), start: f.start + s.wait * 1000 })) : [];
      if (out.length) keepWave(b, out);
    }
    function keepWave(b, out) {
      const list = parts(b, out);
      const key = NEW();
      save(list.flatMap((p, n) => p.out.map((s, i) => ({ id: `r_${key}${n || ''}${n ? '_' : ''}${i}`, k: 'rally', name: s.l.name, tag: s.l.tag, foe: false, solo: false, start: s.start, len: B.LEN, march: s.march, wave: p.title, ...(s.l.pid ? { pid: s.l.pid } : {}), ...(s.l.est ? { est: true } : {}) }))), '');
      Object.assign(X.time, { title: '', made: 0, later: 0, at: 0, atText: '', put: true });
    }
    const setStart = text => { const t = B.utc(text, now()); Object.assign(X.time, { atText: text.trim(), at: Number.isNaN(t) ? 0 : t, put: false }); };
    const leadSave = (key, set) => { const l = leaders().find(z => z.key === key); if (l) save([{ id: key, k: 'lead', foe: false, name: l.name.slice(0, 40), tag: l.tag, ...(l.pid ? { pid: l.pid } : {}), ...set }], ''); };
    function copied(text) { if (text.startsWith(`${X.time.tag} STANDBY`)) X.time.stood = [...(X.time.waits || [])]; Promise.resolve(o.copy(text)).then(() => { X.done = text; paint(); setTimeout(() => { X.done = ''; paint(); }, 1800); }, () => { X.say = T`Your browser did not allow copying.`; paint(); }); }

    /* ---------- Taps and typing ---------- */
    const acts = {
      plain: () => { X.plain = !X.plain; X.say = ''; },
      tab: v => { X.tab = v; X.panel = ''; if (v === 'time') { X.time.made = 0; X.time.later = 0; } },
      panel: v => { X.panel = X.panel === v ? '' : v; X.nums = null; X.say = ''; if (v !== 'pic') X.pic = null; },
      quick: () => { Object.assign(X.time, { made: 0, put: false, before: false, f: '' }); addRally({ foe: true, solo: false, gone: false, left: '5:00', name: '', tag: '', march: '' }); },
      add: () => addRally({}), undo, holder: setHolder, held: v => mark(v, 'held'), fell: v => mark(v, 'fell'), took: v => mark(v, 'took'), recalled: v => mark(v, 'recalled'),
      fix: v => { X.fix = v; X.panel = 'fix'; X.say = ''; $('panel').scrollIntoView({ block: 'nearest' }); },
      off: v => { const r = item(v); save([{ id: v, gone: true }], T`${name(r || {})} is off the board.`); if (X.panel === 'fix') X.panel = ''; },
      shift: v => { const [id, s] = v.split(':'); const r = item(id); if (r) save([{ id, start: r.start + s * 1000 }], ''); },
      marched: v => { const [id, s] = v.split(':'); const r = item(id); if (!r) return; const march = Math.max(1, r.march + +s); save([{ id, march, est: false }, ...(r.foe && r.name ? [{ id: foeKey(r), k: 'lead', foe: true, name: r.name, tag: r.tag || state().foe, off: march }] : [])], ''); },
      march: v => { const [id, s] = v.split(':'); save([{ id, march: +s, est: false }], ''); },
      pet: v => { const r = state().rallies.find(z => z.id === v); const k = r && petKey(r); if (k) save([{ ...k, petEnd: Math.round(now() + PET * 60000) }], T`The pet of ${name(r)} is counted down.`); else X.say = T`Type the leader's name first.`; },
      cover: v => { X.tab = 'time'; X.panel = ''; Object.assign(X.time, { mode: 'back', before: false, f: v, tag: 'DAZ', title: '', made: 0, later: 0 }); window.scrollTo(0, 0); },
      retake: () => { X.tab = 'time'; X.panel = ''; Object.assign(X.time, { mode: 'retake', tag: 'DAZ', title: '', made: 0, later: 0 }); window.scrollTo(0, 0); },
      copy: copied,
      dot: v => { X.sel = X.sel === v ? '' : v; },
      'a-foe': v => { Object.assign(X.add, { foe: v === '1', name: '', tag: '', march: '' }); }, 'a-solo': v => { Object.assign(X.add, { solo: v === '1', left: v === '1' ? '0:30' : '5:00' }); }, 'a-gone': v => { Object.assign(X.add, { gone: v === '1', left: v === '1' ? '0:30' : '5:00' }); }, 'a-left': v => { X.add.left = v; },
      nums: () => saveNums(X.nums, now()),
      'p-at': v => { const [n, s] = v.split(':'); const p = X.pic.shots[+n]; p.at += s * 1000; p.how = p.how || 'hand'; }, 'p-add': addRead,
      'p-edit': v => { const s = X.pic.shots[+v]; X.nums = asNums(s.nums, s.at, now()); X.pic = null; X.panel = 'nums'; },
      ask: () => { X.wipe = true; }, keep: () => { X.wipe = false; },
      wipe: () => { X.wipe = false; save(X.items.filter(x => !x.gone && x.k !== 'lead').map(x => ({ id: x.id, gone: true })), T`The board is empty.`); },
      't-pets': v => { X.time.pets = !!v; },
      't-mode': v => { Object.assign(X.time, { mode: v, f: '', before: false, made: 0, later: 0, title: '' }); }, 't-head': v => { Object.assign(X.time, { head: +v, made: 0, later: 0, at: 0, atText: '' }); }, 't-soon': v => setStart(v), 't-step': v => { X.time.step = +v; }, 't-gap': v => { X.time.gap = +v; }, 't-delay': v => { X.time.delay = +v; }, 't-read': v => { Object.assign(X.time, { read: +v, made: 0 }); }, 't-foe': v => { X.time.foeMarch = +v; }, 't-second': v => { X.time.second = +v; }, 't-f': v => { Object.assign(X.time, { f: v === '-' ? '' : v, before: v === '-', made: 0 }); },
      't-need': v => { const [key, n] = v.split(':'); save([{ id: 'set', k: 'set', [key]: +n }], ''); },
      'l-main': v => { const l = leaders().find(z => z.key === v); if (!l) return; const row = (x, main) => ({ id: x.key, k: 'lead', foe: false, name: x.name.slice(0, 40), tag: x.tag, ...(x.pid ? { pid: x.pid } : {}), main }); save([...leaders().filter(z => z.tag === l.tag && z.main && z.key !== v).map(z => row(z, false)), row(l, true)], ''); },
      't-later': v => { if (X.time.at) setStart(B.game(X.time.at + v * 1000)); else X.time.later += +v; }, 't-new': () => { Object.assign(X.time, { made: 0, later: 0, at: 0, atText: '' }); }, 't-put': putWave, 't-stood': putStandby,
      't-on': v => { const l = leaders().find(z => z.key === v); if (l) X.time.on[v] = !isOn(l); },
      'l-ok': v => { const l = leaders().find(z => z.key === v); if (l && l.typed[0]) leadSave(v, { spot: l.spot, okAt: Math.round(now()) }); },
      'w-later': v => { const [s, ...w] = v.split(':'); const list = mates(w.join(':'), state()); if (list.every(r => r.start > now())) save(list.map(r => ({ id: r.id, start: r.start + s * 1000 })), ''); },
'w-behind': v => {
        const m = follow(v, state());
        if (!m || !m.can.length) return;
        const moved = new Map(m.can.map(r => [r.id, r.start + m.by * 1000]));
        save([...moved].map(([id, start]) => ({ id, start })), '');
        const text = waveTexts(v, state())[0]; // the new times, for the chat
        if (text) copied(text);
      },
      'w-out': v => save([{ id: v, gone: true }], ''),
      'w-add': v => {
        const [land, ...rest] = v.split(':');
        const l = leaders().find(z => rest.join(':').startsWith(`${z.key}:`));
        const s = l && B.stillCan([l], +land, now())[0];
        if (!s) return;
        const w = rest.join(':').slice(l.key.length + 1);
        save([{ id: `r_${NEW()}`, k: 'rally', name: l.name, tag: l.tag, foe: false, solo: false, start: s.start, len: B.LEN, march: s.march, wave: w, ...(l.pid ? { pid: l.pid } : {}), ...(l.est ? { est: true } : {}) }], '');
        const text = waveTexts(w, state())[0];
        if (text) copied(text);
      },
      'w-off': v => save(state().open.filter(r => r.wave === v && !r.foe && r.launch > now()).map(r => ({ id: r.id, gone: true })), ''),
      'l-pet': v => leadSave(v, { petEnd: Math.round(now() + PET * 60000) }), 'l-late': v => { const i = v.lastIndexOf(':'); const key = v.slice(0, i); const l = leaders().find(z => z.key === key); if (l) leadSave(key, { late: Math.max(-60, Math.min(60, l.late + +v.slice(i + 1))) }); },
      'l-off': v => save([{ id: v, gone: true }], ''),
      'l-add': v => { const box = node.querySelector('[data-i="l-new"]'); const n = box.value.trim(); if (!n) { box.focus(); return; } const l = { pid: '', name: n, tag: v || X.time.tag }; box.value = ''; save([{ id: leadKey(l), k: 'lead', foe: false, name: n, tag: l.tag }], ''); }
    };
    /* Numbers that were read, as they have to be typed a little later: what runs on meanwhile is added */
    function asNums(n, t, at) {
      const go = Math.max(0, Math.round((at - t) / 1000));
      const more = tag => (tag && tag === n.holder ? go : 0);
      const b = state();
      const val = (x, tag, old) => (Number.isNaN(x) ? B.dur(old) : B.dur(x + more(tag)));
      return { left: B.dur(n.left - go), us: n.us.tag || b.us, ut: val(n.us.total, n.us.tag, b.tot.us), foe: n.them.tag || b.foe, ft: val(n.them.total, n.them.tag, b.tot.foe), who: n.holder || b.holder || b.us, row: Number.isNaN(n.row) ? '' : B.dur(n.row + go) };
    }
    node.addEventListener('click', e => {
      const el = e.target.closest('[data-b]');
      if (!el || el.disabled) return;
      let [b, v] = [el.dataset.b, el.dataset.v || ''];
      if (b.startsWith('p-foe:')) { const [, n, i] = b.split(':'); const r = X.pic.shots[+n].rows[+i]; r.foe = v === '1'; paint(); return; }
      if (!acts[b]) return;
      if (/^(tab|cover|retake|t-)/.test(b)) X.time.put = false;
      acts[b](v);
      if (document.activeElement && node.contains(document.activeElement) && document.activeElement.matches('input')) document.activeElement.blur();
      paint(); desk();
    });
    const typed = (el, done) => {
      const [k, i] = el.dataset.i ? [el.dataset.i.split(':')[0], el.dataset.i.split(':').slice(1).join(':')] : [];
      const v = el.value;
      if (!k) return;
      if (k === 'file') { if (done && el.files.length) { const list = [...el.files]; el.value = ''; readPictures(list); } return; }
      if (['name', 'tag', 'left', 'march'].includes(k)) { X.add[k] = k === 'tag' ? v.toUpperCase() : v; if (k === 'name' && done) { const l = !X.add.foe && leaders().find(z => z.name === v); if (l) X.add.tag = l.tag; const f = X.add.foe && foes().find(z => z.name === v); if (f) X.add.tag = f.tag; } } else if (k.startsWith('n-')) X.nums[k.slice(2)] = v;
      else if (k.startsWith('p-')) { const [n, m] = i.split(':'); const s = X.pic.shots[+n]; if (k === 'p-hold') s.hold = el.checked; else if (k === 'p-on') s.rows[+m].on = el.checked; else s.rows[+m][k.slice(2)] = k === 'p-tag' ? v.toUpperCase() : v; } else if (k === 't-title') X.time.title = v.trim().slice(0, 40) || nextTitle(state());
      else if (k === 't-at') { setStart(v); if (done) el.blur(); }
      else if (k === 't-tag') { X.time.put = false; Object.assign(X.time, { tag: v, title: '', made: 0, stood: null }); } else if (done) saved(k, i, v);
      if (!done) { if (k === 'left' || k.startsWith('n-')) again(); return; }
      paint();
    };
    /* While somebody types, only the button below says what it will do */
    function again() {
      const p = document.createElement('div');
      p.innerHTML = panel(state());
      const key = X.panel === 'add' ? 'add' : 'nums';
      const [a, b] = [p, node].map(x => x.querySelector(`[data-part="panel"] [data-b="${key}"], .bl-panel [data-b="${key}"]`));
      if (a && b) { b.innerHTML = a.innerHTML; b.disabled = a.disabled; }
    }
    /* A player's own march time, and nothing else, goes to the board from the players' view */
    async function saveMine(f) {
      const me = S.data.me;
      const at = X.map && X.map.spots && X.map.spots[me.id];
      try { await X.store.save(X.battle, [{ id: `lead_${me.id}`, k: 'lead', foe: false, pid: me.id, name: C.named(me).name.slice(0, 40), tag: String(me.tag).toUpperCase(), ...f, ...(at ? { spot: at.join() } : {}), okAt: Math.round(now()) }]); X.say = ''; } catch (e) { X.say = T`This was not saved. Check your connection and try again.`; }
      paint();
    }
    function saved(k, i, v) {
      const n = Math.round(+v);
      const good = v.trim() !== '' && n >= 0 && n <= 3600;
      if (k === 'me-off' || k === 'me-pet') { if (X.store && (good && n || v.trim() === '')) saveMine({ [k === 'me-off' ? 'off' : 'pet']: n || null }); return; }
      const l = k.startsWith('l-') && leaders().find(z => z.key === i);
      if (k === 'l-off') leadSave(i, good && n ? { off: n, spot: l.spot, okAt: Math.round(now()), ...(l.is === 'moved' ? { pet: null } : {}) } : { off: null });
      if (k === 'l-pet') leadSave(i, { pet: good && n ? n : null });
      if (k === 'l-end') leadSave(i, { petEnd: good && n <= 24 * 60 ? Math.round(now() + n * 60000) : 0 });
      const r = X.panel === 'fix' && state().rallies.find(z => z.id === X.fix);
      if (!r) return;
      if (k === 'f-name') save([{ id: r.id, name: v.trim().slice(0, 40) }], '');
      if (k === 'f-tag' && v.trim()) save([{ id: r.id, tag: v.trim().toUpperCase().slice(0, 5) }], '');
      if (k === 'f-pet') { const key = petKey(r); if (key) save([{ ...key, petEnd: good && n <= 24 * 60 ? Math.round(now() + n * 60000) : 0 }], ''); else { X.say = T`Type the leader's name first.`; } }
    }
    node.addEventListener('input', e => { e.stopPropagation(); typed(e.target, false); });
    node.addEventListener('change', e => { e.stopPropagation(); typed(e.target, true); desk(); });
    node.addEventListener('focusout', () => setTimeout(() => { if (here()) paint(); }, 0));

    document.addEventListener('paste', e => { const list = here() && e.clipboardData ? [...e.clipboardData.files].filter(f => /^image\//.test(f.type)) : []; if (list.length && X.tab === 'now' && edits()) { e.preventDefault(); readPictures(list); } });
    const dropOn = (e, on) => { const d = e.target.closest && e.target.closest('[data-drop]'); if (!d) return; e.preventDefault(); d.classList.toggle('on', on); };
    node.addEventListener('dragover', e => dropOn(e, true));
    node.addEventListener('dragleave', e => dropOn(e, false));
    node.addEventListener('drop', e => { dropOn(e, false); if (e.defaultPrevented && e.dataTransfer) readPictures([...e.dataTransfer.files]); });

    /* ---------- Staying up to date ---------- */
    function join() {
      if (!S.data) return;
      if (!current(X)) fresh();
      const store = o.store();
      if (store === X.store) return;
      X.stop(); X.stopDesks();
      X.store = store; X.ready = false; X.fail = '';
      if (!store) { X.items = []; X.desks = []; return; }
      const x = X;
      x.stop = store.follow(x.battle, {
        items: list => { if (!current(x)) return; x.items = list; x.ready = true; if (here()) paint(); },
        fail: e => { if (!current(x)) return; x.fail = e && e.code === 'permission-denied' ? T`The live board is not open yet. The added database rules have to be published first.` : T`The live board can't be reached. Check your connection.`; paint(); }
      });
      x.stopDesks = store.desks(x.battle, list => { if (!current(x)) return; x.desks = list; if (here()) paint(); });
      desk(true);
    }
    async function loadMap() {
      if (!S.data || !S.data.castle || Date.now() - X.asked < 45000 || !(o.sees('castle') || S.data.castle.open)) return;
      const x = X;
      x.asked = Date.now();
      try {
        const out = await o.ask('castle', { date: x.battle, rev: x.rev || undefined });
        if (!current(x)) return;
        x.rev = out.rev;
        if (out.map) { x.map = root.Castle.rules.fresh(out.map); x.people = out.people || {}; if (here()) paint(); }
      } catch (e) { /* without the map the board works all the same */ }
    }
    let last = 0;
    setInterval(() => {
      if (!here()) { if (X.deskAt && X.store) { X.deskAt = 0; X.deskOn = ''; if (X.store.at === 'battle') Promise.resolve(X.store.leave(X.battle)).catch(() => {}); } return; }
      if (!X.deskAt && X.ready) desk(true);
      beat(); run();
      if (Date.now() - last < 490) return;
      last = Date.now();
      join(); paint(); desk(); loadMap();
    }, 120);
    document.addEventListener('visibilitychange', () => { if (here()) { X.asked = 0; setClock(); } });

    return {
      html: () => '<div id="battle"></div>',
      placed() {
        const at = document.getElementById('battle');
        if (!at) return;
        if (!current(X)) fresh();
        at.append(node);
        join(); paint(); run(); loadMap();
        if (!sure) setClock();
      },
      forget: fresh,
      test: { now, state, leaders, readPictures, get X() { return X; } }
    };
  }
  root.BattlePage = { create };
})(window);
