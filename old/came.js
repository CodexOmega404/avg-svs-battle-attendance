/* History, and the list where State Admins mark whom they saw in the battle. app.js makes it once and gives it what it needs in `x`.
   What a player said and what an admin saw are two things (core.js, history). A mark is "yes", "no" or nothing, and nothing means that nobody looked.
   Every mark is saved on its own, with what it was before, so two admins can mark at the same time (backend/Code.gs, mark_). */
(function (root) {
  'use strict';
  const C = root.Core;
  const { T, K, P, say: sheetSays } = root.I18N;
  const START = 432e5; // 12:00 UTC, when the battle and the marking start
  const SAID = [['yes', K`Said they'd come`], ['unsure', K`Unsure`], ['', K`No answer`], ['no', K`Said they can't join`]];
  const SHOW = [['all', K`Everyone`], ['todo', K`Not marked`], ['yes', K`Seen`], ['no', K`Not seen`]];
  const FEW = 6; // battles that show at once
  const players = n => P(n)`{0} player|{0} players`;
  /* What another admin marked: under a player's name, and when that admin was faster */
  const marked = s => (s.seen === 'yes' ? T`seen, says ${C.apart(s.by)}` : T`not seen, says ${C.apart(s.by)}`);

  function create(x) {
    const { S, esc, btn, options } = x;
    const G = { tab: 'past', date: '', find: '', show: 'all', list: null, say: '', bad: false, open: '', more: false };
    /* Marks on their way to the Sheet: "date|id" -> { date, id, was: what the Sheet had, to: what it should have } */
    const wait = new Map();
    const past = [];
    const news = new Map(); // players another admin has just marked, and when that came up here
    let sending = false;
    let timer = 0;
    let bell = 0;
    let tries = 0;

    const admin = () => !!S.data && x.can('markAttendance');
    /* Code.gs is pasted by hand, so it can be older than the page and know no marks */
    const able = () => Array.isArray(S.staff.seen);
    const started = d => Date.now() >= Date.parse(`${d}T00:00:00Z`) + START;
    const dates = () => [...new Set([...x.dates(), ...(S.staff.seen || []).map(s => s.date)])].sort().reverse();
    /* The battle that is on or was last. Before the first one, the next. */
    const day = () => (dates().includes(G.date) ? G.date : dates().find(started) || S.data.battle);
    const locked = d => !able() || !started(d);
    function marks(d) {
      const out = new Map((S.staff.seen || []).filter(s => s.date === d).map(s => [s.id, s]));
      wait.forEach(w => { if (w.date !== d) return; if (w.to) out.set(w.id, { date: d, id: w.id, seen: w.to, by: S.data.me.name, wait: true }); else out.delete(w.id); });
      return out;
    }
    const now = (d, id) => (marks(d).get(id) || { seen: '' }).seen;
    /* Every mark, with those on their way */
    const all = () => { const kept = (S.staff.seen || []).filter(s => !wait.has(`${s.date}|${s.id}`)); wait.forEach(w => { if (w.to) kept.push({ date: w.date, id: w.id, seen: w.to }); }); return kept; };

    /* ---------- The list to mark ---------- */
    const said = m => (m.a && m.a.answer) || '';
    const people = d => C.insights(x.scope().filter(m => m.mine || (m.manual && x.reachesGuest(m))), S.staff.attendance, d).list.sort((a, b) => a.tag.toUpperCase().localeCompare(b.tag.toUpperCase()) || SAID.findIndex(s => s[0] === said(a)) - SAID.findIndex(s => s[0] === said(b)) || C.byName(a, b));
    /* Who shows stays the same while somebody marks: a row that left the list at once would put the next one under the finger */
    function shown(d) {
      const key = [d, S.tag, G.find, G.show].join('|');
      if (!G.list || G.list.key !== key || G.list.staff !== S.staff) {
        const have = marks(d);
        const fits = m => { const s = (have.get(m.id) || { seen: '' }).seen; return G.show === 'all' || (G.show === 'todo' ? !s : s === G.show); };
        G.list = { key, staff: S.staff, ids: new Set(people(d).filter(m => C.finds(m, G.find) && fits(m)).map(m => m.id)) };
      }
      return people(d).filter(m => G.list.ids.has(m.id));
    }
    const state = (d, s) => (s ? `${s.seen}|${s.by || ''}|${s.wait ? (G.bad ? 'late' : 'wait') : ''}` : '');
    function row(m, d, s) {
      const seen = s ? s.seen : '';
      const off = locked(d) ? 'disabled' : '';
      const words = T(said(m) === 'yes' ? C.word(m.a) : (SAID.find(y => y[0] === said(m)) || SAID[2])[1]);
      const note = !s ? '' : s.wait ? (G.bad ? T`not saved yet` : T`saving…`) : esc(marked(s));
      return `<div class="cm ${seen}${s && s.wait && G.bad ? ' late' : ''}" data-cm="${m.id}" data-k="${esc(state(d, s))}">
        <button type="button" class="cm-yes" data-act="cYes" data-id="${m.id}" aria-pressed="${seen === 'yes'}" ${off}><i class="tick" aria-hidden="true"></i><span><b><bdi>${esc(m.name)}</bdi></b><small>${esc(words)}${m.manual ? ` · ${T`not registered`}` : ''}${note ? ` · <em>${note}</em>` : ''}</small></span></button>
        <button type="button" class="cm-no" data-act="cNo" data-id="${m.id}" aria-pressed="${seen === 'no'}" aria-label="${T`Not seen`}: ${esc(m.name)}" ${off}>${T`Not seen`}</button></div>`;
    }
    const heads = (list, have) => { const yes = list.filter(m => said(m) === 'yes'); return T`Seen: ${yes.filter(m => (have.get(m.id) || {}).seen === 'yes').length} of ${yes.length} who said yes`; };
    function rows(d) {
      const list = shown(d);
      const have = marks(d);
      if (!list.length) return `<div class="card"><p>${T`Nobody matches this.`} ${G.find || G.show !== 'all' ? btn('cAll', T`Show everyone`, '', 'link') : ''}</p></div>`;
      const every = people(d);
      return [...new Set(list.map(m => m.tag.toUpperCase()))].map(t => {
        const mine = list.filter(m => m.tag.toUpperCase() === t);
        return `<section class="team"><div class="team-head"><span>${esc(t)}</span><span data-ctag="${esc(t)}">${heads(every.filter(m => m.tag.toUpperCase() === t), have)}</span></div>${SAID.map(([k, title]) => { const part = mine.filter(m => said(m) === k); return part.length ? `<h3 class="cm-part">${T(title)} (${part.length})</h3><div class="cms">${part.map(m => row(m, d, have.get(m.id))).join('')}</div>` : ''; }).join('')}</section>`;
      }).join('');
    }
    function counts(d) {
      const have = marks(d);
      const list = people(d);
      const n = k => list.filter(m => (have.get(m.id) || { seen: '' }).seen === k).length;
      return `<span>${T`<b>${n('yes')}</b> seen`.replace('<b', '<b class="yes"')}</span><span>${T`<b>${n('no')}</b> not seen`.replace('<b', '<b class="no"')}</span><span>${T`<b>${n('')}</b> not marked`}</span>`;
    }
    const last = d => (past.length && past[past.length - 1].date === d ? past[past.length - 1] : null);
    const status = d => `<span id="csay" role="status" class="${G.bad ? 'bad' : ''}">${esc(G.say || (wait.size ? T`Saving…` : ''))}</span>${G.bad && wait.size ? btn('cAgain', T`Try again`, '', 'x') : ''}${btn('cUndo', T`Undo`, last(d) && !locked(d) ? '' : 'disabled', 'x')}`;
    function bulk(d) {
      const have = marks(d);
      const open = shown(d).filter(m => !have.has(m.id)).length;
      if (locked(d) || !open) return '';
      return `<span>${P(open)`<b>{0} player</b> below is not marked. Mark this one as|<b>{0} players</b> below are not marked. Mark all of them as`}</span><span class="row">${btn('cMany', T`Seen`, 'data-v="yes"', 'x')}${btn('cMany', T`Not seen`, 'data-v="no"', 'x')}</span>`;
    }
    function reason(d) {
      if (!able()) return `<div class="note"><b>${T`Marking doesn't work yet.`}</b>${x.isScriptOwner && x.isScriptOwner() ? ` ${T`The Google Sheet still runs an older version of the tracker's script. Paste the new <b>Code.gs</b> and deploy a new version. The steps are in docs/SETUP.md, under "Later".`}` : ''}</div>`;
      if (started(d)) return '';
      clearTimeout(bell);
      const left = Date.parse(`${d}T00:00:00Z`) + START - Date.now();
      if (left < 864e5) bell = setTimeout(() => { if (S.view === 'history' && S.staff && G.tab === 'mark') x.draw(); }, left + 500);
      return `<div class="note"><b>${T`Marking opens when the battle of ${esc(x.shortDate(d))} starts:`}</b>${x.whenAt(0, d)}${T`Until then you can only look.`}</div>`;
    }
    function marking() {
      const d = day();
      const tags = x.allTags();
      return `<div class="card">${tabs()}<div class="row spread"><h2>${T`Who came?`}</h2>${btn('reload', S.busy ? T`Loading…` : T`Refresh`)}</div>
        <p class="muted">${T`Tap a player you saw in the battle. Tap again to take it back. It saves by itself, and other admins can mark at the same time. Leave out whoever nobody looked for: not marked never counts as away.`}</p>
        <div class="fields"><label class="f">${T`Battle`}<select data-cset="date">${options(dates().map(o => [o, started(o) ? x.shortDate(o) : T`${x.shortDate(o)} (next)`]), d)}</select></label>${tags.length > 1 ? `<label class="f">${T`Alliance`}<select data-set="tag">${options(tags, S.tag, T`All alliances`)}</select></label>` : ''}<label class="f">${T`Find a player`}<input data-cfind value="${esc(G.find)}" placeholder="${T`Name, ID or alliance`}" autocomplete="off"></label></div>
        <div class="seg" role="group" aria-label="${T`Show`}">${SHOW.map(([v, t]) => `<button type="button" data-act="cShow" data-v="${v}" aria-pressed="${G.show === v}">${T(t)}</button>`).join('')}</div>${x.message()}${reason(d)}</div>
        <div class="cbar"><div class="cnums" id="cnums">${counts(d)}</div><div class="row" id="cstat">${status(d)}</div></div>
        <div class="row cbulk" id="cbulk">${bulk(d)}</div>
        <div id="clist" class="stack">${rows(d)}</div>
        <p class="muted">${T`Somebody who came is missing here? Add them in the Roster with Add players, then mark them.`}</p>`;
    }
    /* Changes what is different and leaves the rest alone, so that the page doesn't move while somebody marks */
    function paint(list) {
      const box = document.getElementById('clist');
      if (!box || !S.staff) return;
      const d = day();
      const have = marks(d);
      if (list) box.innerHTML = rows(d); else {
        const byId = new Map(people(d).map(m => [m.id, m]));
        box.querySelectorAll('[data-cm]').forEach(el => {
          const m = byId.get(el.dataset.cm);
          if (!m || el.dataset.k === state(d, have.get(m.id))) return;
          const on = document.activeElement && el.contains(document.activeElement) ? document.activeElement.dataset.act : '';
          el.outerHTML = row(m, d, have.get(m.id));
          if (on) box.querySelector(`[data-cm="${m.id}"] [data-act="${on}"]`).focus({ preventScroll: true });
        });
        box.querySelectorAll('[data-ctag]').forEach(el => { el.textContent = heads([...byId.values()].filter(m => m.tag.toUpperCase() === el.dataset.ctag), have); });
      }
      document.getElementById('cnums').innerHTML = counts(d);
      document.getElementById('cbulk').innerHTML = bulk(d);
      const focus = document.activeElement && document.activeElement.closest('#cstat') ? document.activeElement.dataset.act : '';
      document.getElementById('cstat').innerHTML = status(d);
      const again = focus && document.querySelector(`#cstat [data-act="${focus}"]`);
      if (again) again.focus({ preventScroll: true });
    }

    /* ---------- Saving ---------- */
    function change(d, list, undo) {
      if (locked(d)) return;
      const step = list.map(([id, to]) => [id, now(d, id), to]).filter(([, was, to]) => was !== to);
      if (!step.length) return;
      step.forEach(([id, was, to]) => { const key = `${d}|${id}`; const old = wait.get(key); wait.set(key, { date: d, id, was: old ? old.was : was, to }); });
      if (!undo) { past.push({ date: d, step }); if (past.length > 50) past.shift(); }
      G.say = '';
      G.bad = false;
      paint();
      later(400);
    }
    const later = ms => { clearTimeout(timer); timer = setTimeout(send, ms); };
    async function send() {
      if (sending || !wait.size) return;
      if (S.busy) { later(300); return; } // a list on its way would not have these marks yet
      sending = true;
      const { date } = wait.values().next().value;
      const batch = [...wait.values()].filter(w => w.date === date).slice(0, 100).map(w => ({ ...w }));
      const drop = b => wait.delete(`${b.date}|${b.id}`);
      try {
        const out = await x.ask('mark', { date, marks: batch.map(b => ({ id: b.id, was: b.was, to: b.to })) });
        tries = 0;
        batch.forEach(b => { const w = wait.get(`${b.date}|${b.id}`); if (!w) return; if (out.missed.includes(b.id) || w.to === b.to) drop(b); else w.was = b.to; });
        if (S.staff && able()) out.seen.forEach(s => { if (!batch.some(b => b.id === s.id) && now(date, s.id) !== s.seen) news.set(s.id, Date.now()); });
        if (S.staff && able()) S.staff.seen = S.staff.seen.filter(s => s.date !== date).concat(out.seen);
        const lost = S.staff ? out.missed.map(id => { const m = S.staff.members.find(y => y.id === id); const s = out.seen.find(y => y.id === id); const who = m ? C.apart(m.name) : id; return !s ? T`${who} is not marked, or was removed` : s.seen === 'yes' ? T`${who} is seen, says ${C.apart(s.by)}` : T`${who} is not seen, says ${C.apart(s.by)}`; }) : [];
        G.bad = !!lost.length;
        G.say = lost.length ? T`Another admin was faster, so yours was not saved: ${lost.join('; ')}.` : wait.size ? '' : T`Saved ✓`;
      } catch (e) {
        tries += 1;
        const again = !e.code || ['busy', 'offline', 'error'].includes(e.code);
        if (!again) batch.forEach(drop); // the Sheet said no, and would say it again
        G.say = again ? T`Not saved yet: ${sheetSays(e.message)}` : T`Not saved: ${sheetSays(e.message)}`;
        G.bad = true;
        if (again && tries < 4) later(5000 * tries);
      }
      sending = false;
      paint();
      if (wait.size && !G.bad) later(50);
    }
    const idle = async () => { while (sending) await new Promise(done => setTimeout(done, 100)); };

    /* ---------- What happened so far ---------- */
    const tabs = () => (admin() ? `<div class="seg" role="group" aria-label="${T`History or marking`}">${[['past', T`All battles`], ['mark', T`Mark who came`]].map(([v, t]) => `<button type="button" data-act="cTab" data-v="${v}" aria-pressed="${G.tab === v}">${t}</button>`).join('')}</div>` : '');
    const PARTS = [['kept', K`Said they'd come, seen`], ['gone', K`Said they'd come, not seen`], ['extra', K`Came without saying they'd come`], ['open', K`Said they'd come, not marked`]];
    function battle(b) {
      const go = admin() && able() && started(b.date) ? btn('cGo', b.marked ? T`Change the marks` : T`Mark who came`, `data-v="${b.date}"`, 'x') : '';
      const head = text => `<div class="row spread"><span><b>${esc(x.shortDate(b.date))}</b>${text ? ` <span class="muted">${text}</span>` : ''}</span>${go}</div>`;
      if (!b.marked) return `<div class="bt">${head('')}<p>${started(b.date) ? P(b.coming)`{0} player said they'd come. Nobody has marked who came, so this is only what players said.|{0} players said they'd come. Nobody has marked who came, so this is only what players said.` : P(b.coming)`{0} player said they'd come so far. The battle has not started.|{0} players said they'd come so far. The battle has not started.`}</p></div>`;
      const k = PARTS.find(([p]) => G.open === `${b.date}|${p}`);
      const list = k ? b[k[0]] : [];
      const names = [...new Set(list.map(m => m.tag.toUpperCase()))].sort().map(t => `<p><b>${esc(t)}</b> ${list.filter(m => m.tag.toUpperCase() === t).map(m => `<bdi>${esc(m.name)}</bdi>`).join(', ')}</p>`).join('');
      return `<div class="bt">${head(T`${b.kept.length + b.extra.length} seen in the battle`)}<div class="bts">${PARTS.map(([p, t]) => `<button type="button" class="btn-n ${p}" data-act="cWho" data-v="${b.date}|${p}" aria-expanded="${!!k && k[0] === p}"><b>${b[p].length}</b><span>${T(t)}</span></button>`).join('')}</div>${k ? `<div class="note who">${names || `<p>${T`Nobody.`}</p>`}</div>` : ''}</div>`;
    }
    function always(h, n) {
      const full = h.people.filter(p => n > 1 && p.full === n);
      const list = ms => ms.map(p => `<bdi>${esc(p.m.name)}</bdi>`).join(', ');
      const k = h.counted;
      return `<div class="card"><h3>${T`Always there`}</h3>
        <p>${k < 2 ? (k ? T`This needs at least two battles with marks. So far there is one.` : T`This needs at least two battles with marks. So far there is none.`)
    : h.always.length ? T`Seen in every battle that has marks, ${k} so far: <b>${players(h.always.length)}</b>. ${list(h.always)}.` : T`Nobody was marked as seen in every battle that has marks, ${k} so far.`}</p>
        ${n > 1 ? `<p class="muted"><b>${T`Only what players said:`}</b> ${full.length ? T`${players(full.length)} chose the full battle every time, ${n} battles so far: ${list(full)}.` : T`nobody chose the full battle every time, ${n} battles so far.`}</p>` : ''}</div>`;
    }
    function overview() {
      const h = C.history(x.scope(), S.staff.attendance, all());
      const n = h.battles.length;
      const max = Math.max(1, ...h.battles.flatMap(b => b.n));
      const list = S.setup === 'all' ? h.people : h.people.slice(0, 20);
      const down = h.battles.slice().reverse();
      const some = h.counted > 0;
      const shade = v => `style="background:rgba(15,118,110,${(v * 0.42).toFixed(2)})"`;
      return `${admin() ? `<div class="card">${tabs()}</div>` : ''}${x.bar(T`History`, T`Every battle is kept. <b>Said they'd come</b> is what players chose here. <b>Seen</b> means that a State Admin saw them in the game and marked it. Without a mark nobody looked, and that never counts as away.`, true)}
        ${admin() && !able() ? reason() : ''}
        ${n ? `<div class="card"><h3>${T`Who came, battle by battle`}</h3>${some ? `<p class="muted">${T`Tap a number for the names.`}</p>` : ''}${(G.more ? down : down.slice(0, FEW)).map(battle).join('')}${down.length > FEW && !G.more ? `<div class="row">${btn('cMore', T`Show all ${down.length} battles`)}</div>` : ''}</div>
        ${always(h, n)}
        <div class="card"><h3>${T`Player by player`}</h3><p class="muted">${some ? `${T`Seen: in how many of the battles where an admin marked this player.`} ` : ''}${T`Said yes, full battle and the hours are only what players chose. Darker means chosen in more of the ${n} battles.`}</p>${x.clockNote()}<div class="scroll pinned"><table><thead><tr><th>${T`Player`}</th>${some ? `<th class="n">${T`Seen`}</th><th class="n">${T`Said yes, not seen`}</th>` : ''}<th class="n">${T`Said yes`}</th><th class="n">${T`Full battle`}</th>${C.SLOTS.map(x.hourHead).join('')}</tr></thead><tbody>${list.map(p => `<tr><td><b><bdi>${esc(p.m.name)}</bdi></b> <span class="muted">${esc(p.m.tag)}</span></td>${some ? `<td class="n">${p.marked ? `<b>${T`${p.seen} of ${p.marked}`}</b>` : `<span class="muted">${T`not marked`}</span>`}</td><td class="n">${p.marked ? p.gone : '–'}</td>` : ''}<td class="n">${T`${p.coming} of ${n}`}</td><td class="n">${p.full}</td>${p.n.map(v => `<td class="n" ${shade(v / n)}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${h.people.length > list.length ? `<div class="row">${btn('setup', T`Show all ${h.people.length} players`, 'data-v="all"')}</div>` : ''}</div>
        <div class="card"><h3>${T`Said they'd come, per half hour`}</h3><p class="muted">${T`Only what players chose, battle by battle.`}</p><div class="scroll pinned"><table><thead><tr><th>${T`Battle`}</th><th class="n">${T`Said yes`}</th>${C.SLOTS.map(x.hourHead).join('')}</tr></thead><tbody>${down.map(b => `<tr><td>${esc(x.shortDate(b.date))}</td><td class="n">${b.coming}</td>${b.n.map(v => `<td class="n" ${shade(v / max)}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>` : `<div class="card"><p>${T`No battle times yet.`}</p></div>`}`;
    }

    /* A tap meant for an empty row must not take back what another admin marked in that same moment */
    const flip = (id, to) => { const d = day(); if (Date.now() - (news.get(id) || 0) < 1200) return; change(d, [[id, now(d, id) === to ? '' : to]]); };
    const acts = {
      cTab: v => { G.tab = v; G.find = ''; G.show = 'all'; G.list = null; S.msg = null; x.draw(); },
      cGo: v => { G.date = v; acts.cTab('mark'); window.scrollTo(0, 0); },
      cYes: (v, el) => flip(el.dataset.id, 'yes'),
      cNo: (v, el) => flip(el.dataset.id, 'no'),
      cShow: v => { G.show = v; G.list = null; x.draw(); },
      cAll: () => { G.show = 'all'; G.find = ''; x.draw(); },
      cMany: v => { const d = day(); const have = marks(d); const ids = shown(d).filter(m => !have.has(m.id)).map(m => m.id); change(d, ids.map(id => [id, v])); },
      /* Takes back the last step, but not where somebody has marked something else since */
      cUndo: () => { const d = day(); if (!last(d)) return; const { step } = past.pop(); change(d, step.filter(([id, , to]) => now(d, id) === to).map(([id, was]) => [id, was]), true); paint(); },
      cAgain: () => { tries = 0; G.say = ''; G.bad = false; paint(); send(); },
      cWho: v => { G.open = G.open === v ? '' : v; x.draw(); },
      cMore: () => { G.more = true; x.draw(); }
    };
    document.addEventListener('input', e => { if (e.target.dataset && 'cfind' in e.target.dataset) { G.find = e.target.value; paint(true); } });
    document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.cset === 'date') { G.date = e.target.value; S.msg = null; x.draw(); } });
    return { page: () => (admin() && G.tab === 'mark' ? marking() : overview()), acts, idle, busy: () => wait.size > 0 || sending, forget: () => { wait.clear(); news.clear(); past.length = 0; clearTimeout(timer); clearTimeout(bell); Object.assign(G, { tab: 'past', date: '', find: '', show: 'all', list: null, say: '', bad: false, open: '', more: false }); } };
  }
  root.Came = { create };
}(self));
