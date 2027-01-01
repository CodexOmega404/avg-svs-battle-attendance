/* The Roster: one row per player, in the columns the state's Google Sheet has, with the Assignment changed right in its cell.
   app.js makes it once and gives it what it needs in `x`. Assignments are kept in the plan's groups (core.js, "One player's Assignment"),
   and every cell is saved on its own, so two admins can work at the same time. */
(function (root) {
  'use strict';
  const C = root.Core;
  const { T, K, P, say: sheetSays, english } = root.I18N;
  const TROOPS = [['inf', K`Infantry`], ['lan', K`Lancer`], ['mrk', K`Marks`]];
  const CHECKED = ['again', 'none', 'fix', 'ok']; // in the order in which they need somebody
  const SHOW = { all: [K`Everyone`, () => true], todo: [K`Not checked`, m => C.checkOf(m) === 'none' && (m.chief || m.troops)], again: [K`Changed, check again`, m => C.checkOf(m) === 'again'], ok: [K`Verified`, m => C.checkOf(m) === 'ok'], fix: [K`To fix`, m => C.checkOf(m) === 'fix'] };
  const players = n => P(n)`{0} player|{0} players`;
  const level = v => (v ? v.t * 11 + v.fc : -1);

  /* ---------- The size of the table ----------
     Only the table grows or shrinks (--z in style.css), not the page, so its heading and the names stay in place. The choice is kept on this device. */
  const ZOOM_KEY = 'svs_roster_zoom';
  const SIZES = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5];
  /* Older Safari gives the place of something inside a zoomed table in the table's own pixels */
  let own;
  function rect(el) {
    const b = el.getBoundingClientRect();
    if (!el.closest('#grid table')) return b;
    if (own === undefined) {
      const box = document.createElement('div');
      box.style.cssText = 'position:absolute;visibility:hidden;width:10px;height:1px;zoom:2';
      document.body.appendChild(box);
      own = box.getBoundingClientRect().width < 15;
      box.remove();
    }
    const z = own ? parseFloat(document.getElementById('grid').style.getPropertyValue('--z')) || 1 : 1;
    return z === 1 ? b : new DOMRect(b.x * z, b.y * z, b.width * z, b.height * z);
  }
  /* Safari keeps letters at 9 pixels or more. Below 70% they would no longer fit their rows there, so that is its smallest size. */
  let least = 0;
  function smallest() {
    if (least) return least;
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;visibility:hidden;width:max-content;white-space:nowrap;font-size:12px';
    box.textContent = 'mmmmmmmmmmmmmmmmmmmm';
    document.body.appendChild(box);
    const full = box.offsetWidth;
    const line = document.createElement('div');
    line.style.cssText = 'font-size:12px;zoom:.5;width:max-content';
    line.textContent = box.textContent;
    box.textContent = '';
    box.appendChild(line);
    least = box.offsetWidth > full * 0.6 ? 0.7 : SIZES[0];
    box.remove();
    return least;
  }
  function zoomer() {
    let mode = '1'; // a size from SIZES, or 'fit'
    let z = 1;
    let can = true; // whether all columns fit at a size that can still be read
    try { const kept = localStorage.getItem(ZOOM_KEY); if (kept === 'fit' || SIZES.includes(+kept)) mode = kept; } catch (e) { /* the browser blocks it */ }
    if (mode !== 'fit') z = Math.max(smallest(), +mode);
    const percent = () => `${Math.round(z * 100)}%`;
    const html = () => `<div class="seg zoom" id="rzoom" role="group" aria-label="${T`Size of the table`}"><button type="button" data-act="rZoom" data-v="-" aria-label="${T`Make the table smaller`}" title="${T`Make the table smaller`}" ${z <= smallest() ? 'disabled' : ''}>−</button><button type="button" data-act="rZoom" data-v="1" aria-label="${T`Size of the table`}: ${percent()}. ${T`Back to 100%`}" title="${T`Back to 100%`}"><bdi>${percent()}</bdi></button><button type="button" data-act="rZoom" data-v="+" aria-label="${T`Make the table larger`}" title="${T`Make the table larger`}" ${z >= SIZES[SIZES.length - 1] ? 'disabled' : ''}>+</button><button type="button" data-act="rZoom" data-v="fit" aria-pressed="${mode === 'fit'}" ${can || mode === 'fit' ? '' : 'hidden'}>${T`Fit width`}</button></div>`;
    function show() {
      const bar = document.getElementById('rzoom');
      const next = html();
      if (!bar || bar.outerHTML === next) return;
      const at = bar.contains(document.activeElement) ? document.activeElement.dataset.v : '';
      bar.outerHTML = next;
      const again = at && document.querySelector(`#rzoom [data-v="${at}"]:not([disabled])`);
      if (again) again.focus({ preventScroll: true });
    }
    /* What was at the top and beside the names stays there */
    function put(grid, to) {
      const [top, left] = [grid.scrollTop / z, grid.scrollLeft / z];
      z = to;
      grid.style.setProperty('--z', z);
      grid.scrollTop = top * z;
      grid.scrollLeft = left * z;
    }
    /* The size at which every column shows, never above 100%. 0: not even the smallest one is enough. */
    function widest(grid) {
      const table = grid.querySelector('table');
      const was = [grid.scrollTop, grid.scrollLeft];
      const over = n => { grid.style.setProperty('--z', n); return grid.scrollWidth > grid.clientWidth; };
      table.style.width = '1px'; // as narrow as its columns allow
      const need = table.offsetWidth;
      table.style.width = '';
      let best = Math.min(1, Math.floor(grid.clientWidth / (need + 1) * 1000) / 1000);
      /* Safari keeps small letters at 9 pixels, so its table shrinks less than the size says. Then the size is searched for */
      if (best < smallest()) best = 0;
      else if (over(best)) {
        let [low, high] = [smallest(), best];
        best = over(low) ? 0 : low;
        for (let i = 0; best && i < 6; i += 1) { const mid = Math.round((low + high) * 500) / 1000; if (over(mid)) high = mid; else { low = mid; best = mid; } }
      }
      grid.style.setProperty('--z', z);
      [grid.scrollTop, grid.scrollLeft] = was;
      return best;
    }
    function fit() {
      const grid = document.getElementById('grid');
      if (!grid || !grid.clientWidth) return;
      const best = widest(grid);
      can = best > 0;
      if (mode === 'fit' && Math.abs((best || smallest()) - z) > 0.002) put(grid, best || smallest());
      show();
    }
    function set(v) {
      const grid = document.getElementById('grid');
      if (!grid) return;
      if (v === 'fit') mode = mode === 'fit' ? '1' : 'fit';
      else if (v === '-') mode = String([...SIZES].reverse().find(n => n < z - 0.004 && n >= smallest()) || smallest());
      else if (v === '+') mode = String(SIZES.find(n => n > z + 0.004) || SIZES[SIZES.length - 1]);
      else mode = '1';
      try { localStorage.setItem(ZOOM_KEY, mode); } catch (e) { /* the browser blocks it: the size holds until the page closes */ }
      if (mode !== 'fit') put(grid, +mode);
      fit();
    }
    let wide = window.innerWidth;
    window.addEventListener('resize', () => { if (window.innerWidth !== wide) { wide = window.innerWidth; fit(); } });
    /* After one changed cell. Measuring takes time in a long table, so only when it no longer fits. */
    const check = () => { const grid = document.getElementById('grid'); if (mode === 'fit' && can && grid.scrollWidth > grid.clientWidth) fit(); };
    return { html, now: () => z, fit, check, set };
  }

  function create(x) {
    const { S, esc, btn, options } = x;
    const G = { sort: '', down: false, by: true, f: {}, picked: new Set(), last: '', at: null, edit: null, hints: new Map(), left: null, add: null, form: null, grp: null, card: null, say: '', bad: false, sums: true };
    /* Cells on their way to the Sheet: id -> { was: what the Sheet had, to: what it should have } */
    const wait = new Map();
    const past = [];
    const Z = zoomer();
    let sending = false;
    let timer = 0;
    let tries = 0;

    const planning = () => x.planner() && S.plan && S.date === S.data.battle;
    /* The Assignment can change via silent Firebase live sync or the Google Sheet backend */
    const plans = () => planning() && (x.fbLive() || S.staff.assigns);
    const canAdd = () => (plans() || (x.can('editProfile') && S.staff.assigns && S.date === S.data.battle));
    const canEditGuest = m => plans() || (x.can('editProfile') && S.staff.assigns && x.reachesGuest(m));
    const ownTag = () => (x.ownScopeTag ? x.ownScopeTag() : '');
    const cell = id => C.cellOf(S.plan, id);
    const people = () => C.insights(x.members ? x.members() : S.staff.members, S.staff.attendance, S.date).list;

    /* ---------- What a row shows ---------- */
    const side = name => {
      if (/^DAZ/i.test(name)) return 'daz';
      if (/^ASH/i.test(name)) return 'ash';
      const prefixes = [];
      ((S.plan && S.plan.groups) || []).forEach(g => {
        if (/^(DAZ|ASH)/i.test(g.name)) return;
        const p = (g.name.trim().split(/[\s\-_:/]+/)[0] || '').toUpperCase();
        if (p && !prefixes.includes(p)) prefixes.push(p);
      });
      const p = (String(name || '').trim().split(/[\s\-_:/]+/)[0] || '').toUpperCase();
      const idx = prefixes.indexOf(p);
      return idx >= 0 ? `g${idx % 4}` : 'own';
    };
    /* The names of the groups and RALLY LEAD are the state sheet's own words. They stay as they are in every language. */
    const tag = (name, lead, times) => `<span class="tag ${side(name)}${lead ? ' lead' : ''}">${lead ? `<b>⚑ ${T`LEAD`}</b> ` : ''}<bdi>${esc(name)}</bdi>${times ? ` <small>${times}</small>` : ''}</span>`;
    const tags = c => c.leads.map(l => tag(l.g, true, x.period(l.from, l.to))).concat(c.joins.map(j => tag(j.g)), c.text ? [`<span class="tag own"><bdi>${esc(c.text)}</bdi></span>`] : []).join(' ');
    const named = c => c.leads.map(l => T`Lead: ${l.g}`).concat(c.joins.map(j => j.g), c.text || []).join(', ') || T`empty`;
    const inOrder = c => [...c.leads.map(l => `${l.g} `), ...c.joins.map(j => j.g), c.text || []].join(', '); // for sorting: a group's lead after its joiners
    /* The tier that counts, and small under it what the player has above it: they are still promoting */
    const rising = (m, k) => C.higherTroops(m, k).map(v => `<small class="up" dir="ltr">+${C.countShort(v.n)} T${v.t}${x.TIER[v.t] ? ` (${x.TIER[v.t]})` : ''}</small>`).join('');
    const troop = (m, k) => { const v = C.mainTroop(m, k); return `<td class="tr ${k}${v && v.t >= 11 ? ` f${v.fc >= 10 ? 10 : v.fc}` : ''}" data-c="${k}">${v ? `<span class="troop">${x.fcIcon(v.fc)} <span>T${v.t}${x.TIER[v.t] ? `<small>${x.TIER[v.t]}</small>` : ''}</span></span>${G.counts && v.n !== undefined ? `<small class="num">${C.countShort(v.n)}</small>` : ''}${rising(m, k)}` : '<span class="none">–</span>'}</td>`; };
    function hintText(m, h) {
      if (h.lead) return T`Gear and charms ${x.pct(h.score)}, #${h.rank} of those free, and there at UTC ${x.utcSpan(h.at[0], h.at[1])}`;
      return T`#${h.rank} by troops of those free, and ${h.cell.joins[0].g} has room at all their times`;
    }
    function assigned(m) {
      const h = G.hints.get(m.id);
      const c = cell(m.id);
      const body = h && C.isEmpty(c) ? `<span class="hint">${tags(h.cell)}<button type="button" class="yes" data-act="rYes" data-id="${m.id}" aria-label="${T`Accept for ${esc(m.name)}`}">✓</button><button type="button" class="nope" data-act="rNo" data-id="${m.id}" aria-label="${T`Not for ${esc(m.name)}`}">✕</button></span><small class="why">${esc(hintText(m, h))}</small>` : tags(c) || `<span class="none">${T`Choose…`}</span>`;
      return `<td class="asg${wait.has(m.id) ? ' saving' : ''}" data-c="asg" aria-label="${T`Assignment of ${esc(m.name)}: ${esc(named(c))}`}">${body}</td>`;
    }
    /* Each piece with its three charm levels beside it, one per line. A piece without a level and without charms has only its empty shape, but keeps the
       place of the numbers, so that the pieces stand below each other. The numbers are said with the piece, so screen readers skip them here. */
    const gear = m => {
      const { gear: g = {}, charms = {} } = m.chief || {};
      return C.PIECES.map(p => {
        const v = [0, 1, 2].map(i => { const n = (charms[p] || [])[i]; return n === undefined ? null : n; });
        const level = C.gearOf(g[p]);
        const some = v.some(n => n !== null);
        const name = `${T(C.PIECE[p].name)}: ${level ? x.gearLabel(g[p]) : T`empty`}${some || level ? `. ${T`Charms ${some ? v.map(n => (n === null ? T`empty` : n)).join(', ') : T`empty`}`}` : ''}`;
        return `<span class="kit">${x.gearIcon(p, g[p], name)}<span class="charms" aria-hidden="true">${level || some ? v.map(n => (n === null ? '<i>–</i>' : `<b>${n}</b>`)).join('') : ''}</span></span>`;
      }).join('');
    };
    function row(m) {
      const c = m.chief || {};
      const miss = x.missing(m);
      const free = m.a && m.a.answer === 'yes';
      return `<tr data-id="${m.id}" class="${G.picked.has(m.id) ? 'on' : ''}" ${G.picked.has(m.id) ? 'aria-selected="true"' : ''}>
        <th scope="row" class="nm" data-c="name"><span><input type="checkbox" data-pick="${m.id}" ${G.picked.has(m.id) ? 'checked' : ''} aria-label="${T`Select ${esc(m.name)}`}"><button type="button" class="person" data-act="person" data-id="${m.id}" aria-haspopup="dialog"><b><bdi>${esc(m.name)}</bdi></b><small>${m.own === undefined ? '' : `<i class="by-hand" role="img" ${['title', 'aria-label'].map(a => `${a}="${T`Corrected by an admin. Registered as ${esc(C.apart(m.own))}`}"`).join(' ')}></i>`}${G.by ? '' : `${esc(m.tag)} · `}${m.manual ? T`Not registered` : esc(m.rank)}${m.role ? ` · ${x.roleShort(m)}` : ''}</small></button></span></th>
        <td class="av ${m.shift}" data-c="av">${free ? x.strip(m.a.slots) : ''}<span class="word">${x.sheetWord(avail(m), x.byHand(m) ? ` <i title="${T`Chosen by an admin`}">✎</i>` : '')}</span></td>${TROOPS.map(([k]) => troop(m, k)).join('')}${plans() ? assigned(m) : ''}${help(m)}
        <td class="n" data-c="power">${c.power ? C.power(c.power) : '<span class="none">–</span>'}</td><td class="mid" data-c="fc">${x.fcIcon(c.fc) || (c.level ? `Lv. ${c.level}` : '<span class="none">–</span>')}</td>
        <td class="gears" data-c="gear">${gear(m)}</td><td data-c="check"><button type="button" class="look" data-act="person" data-id="${m.id}" aria-haspopup="dialog">${x.checkPill(m)}<span class="sr"> ${T`Open ${esc(m.name)}.`}</span>${S.notes[m.id] ? `<small class="miss">✎ ${T`Your note is not sent yet`}</small>` : ''}${miss ? `<small class="miss">${T`Missing: ${miss}`}</small>` : ''}</button></td></tr>`;
    }
    /* The Auto-Help card, after the columns that the state's sheet has. No answer looks different from a No. */
    const HELP = { yes: K`Active`, no: K`Not active`, '': K`No answer`, away: K`Can't join` };
    const help = m => { const h = C.helpOf(m); return `<td class="ah" data-c="ah">${h === 'yes' ? `<span class="ah-pill" title="${T`Ultra Value Monthly Card (Auto-Help) active`}">♥ ${T(HELP.yes)}</span>` : h === 'no' ? T(HELP.no) : h === 'away' ? `<span class="none" title="${T(HELP.away)}">–</span>` : `<span class="none blank">${T(HELP[''])}</span>`}</td>`; };
    /* Availability in the state sheet's own words. Filters and copies go by these, and only what shows is translated. */
    function avail(m) { return x.word(m) || C.SHIFTS[m.shift]; }

    /* ---------- Sorting and filters ---------- */
    const HELPED = ['yes', 'no', '', 'away'];
    const order = ['full', 'first', 'flex', 'second', 'unsure', 'no', 'none'];
    const by = {
      name: C.byName, av: (a, b) => order.indexOf(a.shift) - order.indexOf(b.shift),
      ...Object.fromEntries(TROOPS.map(([k]) => [k, (a, b) => level(C.mainTroop(b, k)) - level(C.mainTroop(a, k))])),
      asg: (a, b) => (C.isEmpty(cell(a.id)) - C.isEmpty(cell(b.id))) || inOrder(cell(a.id)).localeCompare(inOrder(cell(b.id))),
      ah: (a, b) => HELPED.indexOf(C.helpOf(a)) - HELPED.indexOf(C.helpOf(b)),
      power: () => 0, fc: (a, b) => ((b.chief && b.chief.fc) || 0) - ((a.chief && a.chief.fc) || 0),
      gear: (a, b) => C.kit(b).gear + C.kit(b).charms - C.kit(a).gear - C.kit(a).charms, check: (a, b) => CHECKED.indexOf(C.checkOf(a)) - CHECKED.indexOf(C.checkOf(b))
    };
    function shown() {
      const f = G.f;
      const c = id => cell(id);
      const fits = m => (!f.name || C.finds(m, f.name)) && (!f.tag || m.tag.toUpperCase() === f.tag)
        && (!f.av || (/^\d$/.test(f.av) ? m.a && m.a.answer === 'yes' && m.a.slots[+f.av] === '1' : avail(m) === f.av))
        && (!f.ah || (C.helpOf(m) || '-') === f.ah)
        && TROOPS.every(([k]) => !f[k] || (C.troopText(C.mainTroop(m, k)) || '-') === f[k])
        && (!f.asg || !plans() || (f.asg === '-' ? C.isEmpty(c(m.id)) : f.asg === '*' ? !C.isEmpty(c(m.id)) : f.asg === 'lead' ? c(m.id).leads.length || /^rally lead$/i.test(c(m.id).text) : f.asg === 'text' ? c(m.id).text : [...c(m.id).leads, ...c(m.id).joins].some(y => y.g === f.asg)))
        && (!f.fc || String((m.chief && m.chief.fc) || '-') === f.fc) && (!f.gear || (f.gear === 'all') === (C.kit(m).pieces === 6 && C.kit(m).levels === 18)) && (!f.check || SHOW[f.check][1](m));
      const list = people().filter(fits);
      if (G.sort) { const go = by[G.sort]; list.sort((a, b) => go(a, b)); if (G.down) list.reverse(); }
      return G.by ? list.map((m, i) => [m, i]).sort((a, b) => a[0].tag.toUpperCase().localeCompare(b[0].tag.toUpperCase()) || a[1] - b[1]).map(y => y[0]) : list;
    }
    function heads(all) {
      const seen = k => [...new Set(all.map(m => C.troopText(C.mainTroop(m, k))).filter(Boolean))].sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
      const pick = (k, list, any) => `<select data-rf="${k}" class="${G.f[k] ? 'set' : ''}" aria-label="${T`Filter`}">${options(list, G.f[k] || '', any)}</select>`;
      const cols = [
        ['name', K`Chief Name`, `<input data-rf="name" class="${G.f.name ? 'set' : ''}" value="${esc(G.f.name || '')}" placeholder="${T`Find`}" aria-label="${T`Find a player by name, ID or alliance`}" autocomplete="off">`],
        ['av', K`Availability`, pick('av', [...[...new Set(all.map(avail))].map(w => [w, x.sheetWordText(w)]).sort((a, b) => a[1].localeCompare(b[1])), ...C.SLOTS.map(i => [String(i), T`At ${x.inOne(i)}`])], T`All`)],
        ...TROOPS.map(([k, t]) => [k, t, pick(k, [...seen(k).map(v => [v, x.withName(v)]), ['-', T`Empty`]], T`All`)]),
        ...(plans() ? [['asg', K`Assignment`, pick('asg', [['-', T`Empty`], ['*', T`Assigned`], ['lead', T`Rally leads`], ...S.plan.groups.map(g => g.name), ['text', T`Own words`]], T`All`)]] : []),
        ['ah', K`Auto-Help`, pick('ah', [['yes', T(HELP.yes)], ['no', T(HELP.no)], ['-', T(HELP[''])], ['away', T(HELP.away)]], T`All`)],
        ['power', K`Power`, ''], ['fc', K`Furnace`, pick('fc', [...new Set(all.map(m => m.chief && m.chief.fc).filter(Boolean))].sort((a, b) => b - a).map(n => [String(n), `FC${n}`]).concat([['-', T`Other`]]), T`All`)],
        ['gear', K`Chief Gear`, pick('gear', [['all', T`Gear and charms complete`], ['part', T`Something missing`]], T`All`)], ['check', K`Check`, pick('check', Object.entries(SHOW).slice(1).map(([k, v]) => [k, T(v[0])]), T`All`)]];
      const own = ['name', 'av', 'inf', 'lan', 'mrk', 'asg']; // the columns that the state's sheet has too
      const arrow = k => (G.sort === k ? (G.down ? ' ▲' : ' ▼') : '');
      return `<thead><tr>${cols.map(([k, t]) => `<th scope="col" class="${k === 'name' ? 'nm' : k === 'power' ? 'n' : k === 'gear' ? 'wide' : k === 'fc' ? 'mid' : ''}" aria-sort="${G.sort === k ? (G.down ? 'ascending' : 'descending') : 'none'}"><button type="button" data-act="rSort" data-v="${k}">${own.includes(k) ? x.sheetWord(t, arrow(k)) : `${T(t)}${arrow(k)}`}</button></th>`).join('')}</tr>
        <tr class="filters">${cols.map(([k, , f]) => `<td class="${k === 'name' ? 'nm' : k === 'gear' ? 'wide' : ''}">${f}</td>`).join('')}</tr></thead>`;
    }
    function body(list) {
      if (!list.length) return `<tbody><tr><td colspan="11"><p class="stay" style="padding:18px">${T`Nobody matches the filters.`} ${btn('rAll', T`Show everyone`, '', 'link')}</p></td></tr></tbody>`;
      let tagNow = null;
      return `<tbody>${list.map(m => {
        const t = m.tag.toUpperCase();
        let head = '';
        if (G.by && t !== tagNow) {
          tagNow = t;
          const mine = list.filter(y => y.tag.toUpperCase() === t);
          const powers = mine.map(y => y.chief && y.chief.power).filter(Boolean);
          head = `<tr class="band"><td colspan="11"><span class="stay"><b><bdi>${esc(t)}</bdi></b> · <bdi>${players(mine.length)}</bdi>${powers.length ? ` · <bdi>${T`average power ${C.power(powers.reduce((a, b) => a + b, 0) / powers.length)}`}</bdi>` : ''}${plans() ? ` · <bdi>${T`${mine.filter(y => !C.isEmpty(cell(y.id))).length} assigned`}</bdi>` : ''}</span></td></tr>`;
        }
        return head + row(m);
      }).join('')}</tbody>`;
    }

    /* ---------- Players per group and half hour ---------- */
    function sums() {
      if (!plans()) return '';
      const all = people();
      const byId = new Map(all.map(m => [m.id, m]));
      const { groups } = S.plan;
      const comes = (m, i) => m.a && m.a.answer === 'yes' && m.a.slots[i] === '1';
      const lost = all.filter(m => C.isEmpty(cell(m.id)) && C.SLOTS.some(i => comes(m, i)));
      /* Said once for each stretch of time, so that a real gap stands out */
      const gaps = slots => { const none = slots.map(y => (y.leads.length ? '0' : '1')).join(''); return !none.includes('0') ? T`no lead yet` : none.includes('1') ? T`no lead UTC ${C.spans(none, x.utcSpan)}` : ''; };
      const shade = n => `background:rgba(15,118,110,${(Math.min(1, n / 14) * 0.42).toFixed(2)})`;
      return `<details class="card sums" ${G.sums ? 'open' : ''} data-sums><summary><span>${T`Players per group: ${all.filter(m => !C.isEmpty(cell(m.id))).length} assigned, ${lost.length} available without an assignment`}</span></summary>
        <div class="scroll pinned"><table class="cover"><thead><tr><th>${T`Group`}</th><th>${T`Leads`}</th><th class="n">${T`Joiners`}</th>${C.SLOTS.map(x.hourHead).join('')}</tr></thead><tbody>${groups.map(g => {
    const s = C.checkGroup(g, groups, byId).slots;
    const any = g.leads.length || g.joiners.length;
    return `<tr><td><button type="button" class="plain" data-act="rGroup" data-v="${esc(g.name)}" aria-pressed="${G.f.asg === g.name}">${tag(g.name)}</button></td><td class="leads">${!any ? '–' : gaps(s) ? `${g.leads.length || ''} <span class="nolead">${gaps(s)}</span>` : g.leads.length}</td><td class="n">${g.joiners.length || '–'}</td>${s.map(y => `<td class="n" style="${shade(y.joiners)}">${y.leads.length ? `<span class="flag" title="${T`A lead is there`}">⚑</span> ` : ''}${any ? y.joiners : '–'}</td>`).join('')}</tr>`;
  }).join('')}<tr class="lost"><td>${T`Not assigned`}</td><td></td><td class="n">${lost.length}</td>${C.SLOTS.map(i => `<td class="n">${lost.filter(m => comes(m, i)).length}</td>`).join('')}</tr></tbody></table></div>
        <div class="row spread"><p class="muted" style="margin:0;flex:1 1 320px">${T`Joiners who are there in each half hour. ⚑ means the group has a lead then. A full rally is 15 players, the lead included, once the alliance has researched all of Rally Expansion (from a player guide, wosunraveled.com). Tap a group to see only its players.`}</p>${btn('rGroups', G.grp ? T`Close` : T`Add or edit groups`, `aria-expanded="${!!G.grp}"`, 'x')}</div></details>`;
    }

    /* ---------- The page ---------- */
    function status() {
      const n = wait.size;
      return `<span id="rsay" role="status" class="${G.bad ? 'bad' : ''}">${esc(G.say || (n ? P(n)`Saving {0} change…|Saving {0} changes…` : ''))}</span>${G.bad && n ? btn('rAgain', T`Try again`, '', 'x') : ''}`;
    }
    function tools(list, all) {
      const n = G.picked.size;
      const tagsNow = [...new Set(all.map(m => m.tag.toUpperCase()))].sort();
      const filtered = Object.values(G.f).some(Boolean);
      const hints = [...G.hints.keys()].filter(id => C.isEmpty(cell(id)));
      return `<div class="rtools">
        ${tagsNow.length > 1 ? `<div class="seg" role="group" aria-label="${T`Alliance`}">${[['', T`All`], ...tagsNow.map(t => [t, t])].map(([v, t]) => `<button type="button" data-act="rTag" data-v="${esc(v)}" aria-pressed="${(G.f.tag || '') === v}">${esc(t)}</button>`).join('')}</div>` : ''}
        ${plans() ? btn('rSuggest', T`Suggest a roster`, '', 'x') + btn('rUndo', T`Undo`, past.length ? '' : 'disabled', 'x') : ''}${canAdd() ? btn('rAdd', T`Add players`, `aria-expanded="${!!G.add}"`, 'x') : ''}${plans() ? btn('rGroups', T`Groups`, `aria-expanded="${!!G.grp}"`, 'x') : ''}
        ${btn('rCopy', S.copied === 'roster' ? T`Copied ✓` : n ? P(n)`Copy {0} row|Copy {0} rows` : T`Copy for Google Sheets`, '', 'x')}
        <label class="check"><input type="checkbox" data-rby ${G.by ? 'checked' : ''}> ${T`By alliance`}</label>
        ${all.some(m => m.troops && TROOPS.some(([k]) => C.troopsOf(m, k).some(v => v.n !== undefined))) ? `<label class="check"><input type="checkbox" data-rcount ${G.counts ? 'checked' : ''}> ${T`Troop numbers`}</label>` : ''}
        ${Z.html()}
        <span class="muted">${list.length === all.length ? players(all.length) : P(all.length, list.length)`{1} of {0} player|{1} of {0} players`}</span>${filtered ? btn('rAll', T`Clear the filters`, '', 'link') : ''}${status()}</div>
        ${n ? `<div class="rbar"><b>${T`${n} selected`}</b>${plans() ? btn('rMany', T`Assign…`, '', 'x main') + btn('rClear', G.sure === sureKey() ? T`Tap again to empty: ${T`${busyOnes().length} assigned`}` : T`Empty their Assignment`, '', G.sure === sureKey() ? 'x danger' : 'x') : ''}${btn('rNone', T`Unselect`, '', 'link')}</div>` : ''}
        ${hints.length || G.left ? `<div class="rbar soft"><span><b>${P(hints.length)`{0} suggestion.|{0} suggestions.`}</b> ${T`Nothing is saved until you accept.`}${G.left ? ` ${esc(G.left)}` : ''}</span>${hints.length ? btn('rYesAll', T`Accept all ${hints.length}`, '', 'x main') : ''}${btn('rNoAll', hints.length ? T`Discard them` : T`Close`, '', 'link')}</div>` : ''}`;
    }
    function page() {
      const all = people();
      const list = shown();
      const dates = x.dates();
      return `<div class="card rhead"><div class="row spread"><h2>${T`Roster`}</h2><div class="row"><select data-set="date" aria-label="${T`Battle`}" style="width:auto">${options(dates.map(d => [d, d === S.data.battle ? T`${x.shortDate(d)} (next)` : x.shortDate(d)]), S.date)}</select>${btn('reload', S.busy ? T`Loading…` : T`Refresh`)}</div></div>
        <p class="muted">${plans() ? `${T`Click an Assignment to change it. It saves by itself.`} ` : ''}${T`Tap a name or a check for the details and to verify.`}</p>${plans() ? `<div id="roster-editors">${x.editorsHtml('roster')}</div>` : ''}${x.message()}${S.plan && S.plan.dirty && plans() ? `<div class="note"><b>${T`The Rally Plan has changes that are not saved.`}</b> ${T`Save them first, then assign here.`} <div class="row" style="margin-top:8px">${btn('savePlan', T`Save the plan`, '', 'main')}</div></div>` : ''}${planning() && !plans() ? `<div class="note"><b>${T`Assignments can't be changed here yet.`}</b>${x.isScriptOwner && x.isScriptOwner() ? ` ${T`The Google Sheet still runs an older version of the tracker's script. Paste the new <b>Code.gs</b> and deploy a new version. The steps are in docs/SETUP.md, under "Later".`}` : ''}</div>` : ''}</div>
        <div id="radd">${adding()}</div><div id="rgroups">${grouping()}</div><div id="rsums">${sums()}</div><div class="card rcard"><div id="rtools">${tools(list, all)}</div>
        <div class="grid" id="grid" style="--z:${Z.now()}"><table>${heads(all)}${body(list)}</table></div></div>${plans() ? `<div id="roster-log-wrap">${x.logHtml()}</div>` : ''}`;
    }
    /* Redraws the table alone, and keeps the place in it */
    function draw(only) {
      if (S.view !== 'roster' || !document.getElementById('grid')) return;
      const list = shown();
      document.getElementById('rtools').innerHTML = tools(list, people());
      if (!only) {
        if (!G.add) document.getElementById('radd').innerHTML = '';
        if (!G.grp) document.getElementById('rgroups').innerHTML = '';
        document.getElementById('rsums').innerHTML = sums();
        const now = document.activeElement;
        const inside = now && now.closest && now.closest('#grid tbody');
        const grid = document.getElementById('grid');
        const [top, left] = [grid.scrollTop, grid.scrollLeft];
        document.querySelector('#grid tbody').outerHTML = body(list);
        document.querySelectorAll('#grid thead [data-rf]').forEach(el => el.classList.toggle('set', !!G.f[el.dataset.rf]));
        aim(inside && !G.edit && !now.matches('button, input'));
        grid.scrollTop = top;
        grid.scrollLeft = left;
        Z.check();
      }
    }
    document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('#grid tbody tr[data-id] > [data-c]')) G.at = { id: e.target.parentNode.dataset.id, c: e.target.dataset.c }; });
    const say = (text, bad = false) => { G.say = text; G.bad = bad; draw(true); };

    /* ---------- Players who have not registered ----------
       An admin adds them one by one, or pastes their rows from the state's sheet. Their own registration replaces the row (Code.gs, adopt_). */
    const ANSWERS = [['', K`No answer yet`], ['full', K`Full Battle`], ['first', K`First Half`], ['second', K`Second Half`], ['unsure', K`Unsure`], ['no', K`Can't fight`]];
    const WORD = { '': '', full: 'full battle', first: 'first half', second: 'second half', unsure: 'unsure', no: "can't fight" };
    const guestForm = m => ({ id: m ? m.id : '', name: m ? m.name : '', tag: ownTag() || (m ? m.tag : G.f.tag || ''), av: m && m.a ? ANSWERS.map(a => a[0]).find(k => k && k === m.shift) || 'keep' : '', ...Object.fromEntries(TROOPS.map(([k]) => [k, m ? x.withName(C.troopText(C.mainTroop(m, k))) : ''])) });
    /* G.form is the form under "Add players", G.card the one of an added player who is open in the pop-up. Both can be there at once. */
    const field = (f, k, label, more) => `<label class="f">${label}<input data-rg="${k}" value="${esc(f[k])}" autocomplete="off" ${more}></label>`;
    const boxes = f => {
      const lockedTag = ownTag();
      return `<div class="fields">${field(f, 'name', T`Chief Name`, 'dir="auto" maxlength="60"')}${field({ ...f, tag: lockedTag || f.tag }, 'tag', T`Alliance tag`, lockedTag ? 'data-caps maxlength="3" readonly disabled' : 'data-caps maxlength="3"')}<label class="f">${T`Availability`}<select data-rg="av">${options((f.av === 'keep' ? [...ANSWERS, ['keep', K`As it is now`]] : ANSWERS).map(([v, t]) => [v, T(t)]), f.av)}</select></label>${TROOPS.map(([k, t]) => field(f, k, T(t), 'data-caps maxlength="20" placeholder="FC9 T11 (Helios)"')).join('')}</div>`;
    };
    const note = text => (text ? `<div class="note bad" role="alert">${esc(text)}</div>` : '');
    /* What a form or a pasted row becomes. Throws a sentence for the admin. */
    function player(f, m) {
      const name = f.name.trim();
      const lockedTag = ownTag();
      const tagOk = (lockedTag || f.tag).trim().toUpperCase();
      if (!name) throw new Error(T`Please enter the Chief Name.`);
      if (!/^[A-Z0-9]{3}$/.test(tagOk)) throw new Error(T`The alliance tag has 3 letters or numbers, such as ABC.`);
      const troops = {};
      TROOPS.forEach(([k, t]) => { troops[k] = f[k].trim() ? C.troopFrom(f[k]) : null; if (f[k].trim() && !troops[k]) throw new Error(T`${T(t)}: please write it like FC9 T11 (Helios), or T10 without Fire Crystals.`); });
      const when = f.av === 'keep' ? { answer: m.a.answer, slots: m.a.slots, word: '' } : { ...C.timesFrom(WORD[f.av]), word: m && !f.av ? m.word : '' };
      return { ...(m ? { id: m.id } : {}), name, tag: tagOk, ...when, troops };
    }
    /* By the name in the Roster or by the registered one: the state's sheet can have either */
    const twin = p => S.staff.members.find(m => C.sameName(m, p) || C.sameName({ tag: m.tag, name: C.ownName(m) }, p));
    function pasted() {
      const lockedTag = ownTag();
      const got = C.rowsFrom(G.add.text, lockedTag || G.add.tag);
      const seen = [];
      const fresh = [];
      const there = [];
      let otherTag = 0;
      got.players.forEach(p => {
        if (lockedTag && p.tag && p.tag.toUpperCase() !== lockedTag) { otherTag += 1; return; }
        if (seen.some(o => C.sameName(o, p))) return;
        seen.push(p);
        const m = twin(p);
        if (m) there.push([m, p]);
        else fresh.push(p);
      });
      return { ...got, fresh, there, otherTag, set: plans() ? there.filter(([m, p]) => p.assignment && C.isEmpty(cell(m.id))) : [] };
    }
    function summary() {
      if (!G.add.text.trim()) return `<p class="muted">${T`Copy the rows in the state's sheet, from the alliance line down, and paste them here. Columns: alliance, Chief Name, Availability, Infantry, Lancer, Marks, Assignment.`}</p>`;
      const p = pasted();
      const by = {};
      p.fresh.forEach(o => { by[o.tag] = (by[o.tag] || 0) + 1; });
      const words = p.fresh.filter(o => o.word).length;
      const n = p.fresh.length;
      const list = [`<b>${P(n)`{0} new player|{0} new players`}</b>${n && !p.noTag ? `: ${Object.entries(by).map(([t, k]) => `${esc(t)} ${k}`).join(', ')}` : ''}`,
        p.there.length && T`${p.there.length} already in the Roster, not added again` + (p.set.length ? `. ${P(p.set.length)`{0} of them gets the Assignment from these rows, because it was still empty|{0} of them get the Assignment from these rows, because it was still empty`}` : ''),
        words && T`${words} with an availability that has no exact time (such as “${esc(p.fresh.find(o => o.word).word)}”). It is kept as text and counts as no answer`,
        p.unclear && P(p.unclear)`{0} troop cell not readable, left empty|{0} troop cells not readable, left empty`,
        p.otherTag && `<span class="nolead">${T`${p.otherTag} skipped (other alliances)`}</span>`,
        p.noTag && `<span class="nolead">${T`${p.noTag} without an alliance: type the tag above`}</span>`].filter(Boolean);
      return `<ul class="found">${list.map(l => `<li>${l}</li>`).join('')}</ul>${(n || p.set.length) && !p.noTag ? `<div class="row">${btn('rAddRows', n ? P(n)`Add {0} player|Add {0} players` : T`Fill in the Assignments`, G.sending ? 'disabled' : '', 'main')}</div>` : ''}`;
    }
    function adding() {
      if (!G.add || !canAdd()) return '';
      const one = G.add.mode === 'one';
      const lockedTag = ownTag();
      return `<div class="card"><div class="row spread"><h3>${T`Add players who haven't registered`}</h3>${btn('rAdd', T`Close`, '', 'link')}</div>
        <div class="seg" role="group" aria-label="${T`How`}">${[['one', T`One player`], ['rows', T`Paste from the sheet`]].map(([v, t]) => `<button type="button" data-act="rAddMode" data-v="${v}" aria-pressed="${G.add.mode === v}">${t}</button>`).join('')}</div>
        ${one ? `${boxes(G.form)}${note(G.note)}<div class="row">${btn('rAddOne', T`Add this player`, G.sending ? 'disabled' : '', 'main')}<span class="muted">${T`When they register with the same alliance and name, this row becomes theirs.`}</span></div>`
          : `<div class="fields"><label class="f">${T`Alliance, if the rows don't say it`}<input data-radd="tag" data-caps maxlength="3" value="${esc(lockedTag || G.add.tag)}" autocomplete="off" ${lockedTag ? 'readonly disabled' : ''}></label></div><label class="f">${T`Rows from the sheet`}<textarea data-radd="text" rows="5" spellcheck="false">${esc(G.add.text)}</textarea></label>${note(G.note)}<div id="rfound">${summary()}</div>`}</div>`;
    }
    const redraw = () => { const el = document.getElementById('radd'); if (el) el.innerHTML = adding(); };
    /* Emptying several at once asks first, for exactly the players who are selected and what they have now */
    const busyOnes = () => [...G.picked].filter(id => !C.isEmpty(cell(id)));
    const sureKey = () => JSON.stringify(busyOnes().map(id => [id, C.cellKey(cell(id))]));
    /* ---------- Assignment groups (add, rename, remove directly from the Roster) ---------- */
    const cleanGroup = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    function grouping() {
      if (!G.grp || !plans()) return '';
      const { groups } = S.plan;
      const full = groups.length >= 20;
      return `<div class="card"><div class="row spread"><h3>${T`Groups`}</h3>${btn('rGroups', T`Close`, '', 'link')}</div>
        <p class="muted">${T`Add, rename or remove groups for Assignment and the Rally Plan. Changes save for everyone.`}</p>
        <form data-form="rGroupAdd" class="rgrp-add"><input data-rgrp="add" maxlength="40" autocomplete="off" value="${esc(G.grp.add)}" placeholder="${T`New group name, such as AVG Primary`}" aria-label="${T`New group name, such as AVG Primary`}" ${G.sending || full ? 'disabled' : ''}><button class="btn main" ${G.sending || full ? 'disabled' : ''}>${T`Add a group`}</button></form>
        ${full ? `<p class="muted">${T`You can have up to 20 groups.`}</p>` : ''}
        ${note(G.grp.note)}
        <div class="rgrp-list">${groups.map((g, i) => {
    const count = g.leads.length + g.joiners.length;
    if (G.grp.edit === i) {
      return `<form data-form="rGroupRename" class="rgrp-item"><input data-rgrp="editName" maxlength="40" autocomplete="off" value="${esc(G.grp.editName)}" aria-label="${T`Group`}" ${G.sending ? 'disabled' : ''}><div class="row"><button class="btn main x" ${G.sending ? 'disabled' : ''}>${T`Save`}</button>${btn('rGroupCancel', T`Cancel`, G.sending ? 'disabled' : '', 'x')}</div></form>`;
    }
    return `<div class="rgrp-item"><span class="rgrp-name">${tag(g.name)}${count ? ` <small class="muted">${T`${count} assigned`}</small>` : ''}</span><div class="row">${btn('rGroupEdit', T`Rename`, `data-v="${i}" ${G.sending ? 'disabled' : ''}`, 'x')}${G.grp.drop === i ? btn('rGroupDrop', `${T`Tap again to remove the group`}${count ? ` (${T`${count} assigned`})` : ''}`, `data-v="${i}" ${G.sending ? 'disabled' : ''}`, 'x danger') : btn('rGroupDrop', T`Remove`, `data-v="${i}" ${G.sending ? 'disabled' : ''}`, 'x link')}</div></div>`;
  }).join('')}</div></div>`;
    }
    const redrawGroups = () => { const el = document.getElementById('rgroups'); if (el) el.innerHTML = grouping(); };
    async function saveGroups(nextGroups, onDone, onFail) {
      if (S.assume) { onFail(T`Preview mode is active. Exit preview to save real changes.`); return false; }
      if (S.plan.dirty) { onFail(T`Save the Rally Plan first.`); return false; }
      if (wait.size || sending) { onFail(T`An Assignment is still being saved. Please try again in a moment.`); return false; }
      G.sending = true;
      if (G.grp) G.grp.note = '';
      redrawGroups();
      try {
        let out;
        if (x.fbLive() && root.FirebasePlan) {
          const namesMap = new Map((S.staff ? S.staff.members : []).map(m => [m.id, m.name]));
          const saved = await root.FirebasePlan.savePlan(S.data.battle, {
            expectedRev: S.plan.rev || 0,
            prevGroups: S.plan.groups || [],
            groups: nextGroups,
            texts: S.plan.texts || {},
            prevBrief: S.plan.brief || {},
            brief: S.plan.brief || {},
            view: 'roster',
            by: S.data.me.name,
            byId: S.data.me.id,
            tag: S.data.me.tag,
            namesMap
          });
          out = { plan: saved };
          S.fbBaseGroups = JSON.parse(JSON.stringify(saved.groups));
        } else {
          out = await x.ask('savePlan', { date: S.data.battle, rev: S.plan.rev, groups: nextGroups });
        }
        G.sending = false;
        if (!S.staff) return false;
        S.plan = { ...out.plan, texts: out.plan.texts || {}, log: S.fbLogs.length ? S.fbLogs : ((S.plan && S.plan.log) || []), dirty: false };
        G.hints.clear();
        onDone();
        x.draw();
        return true;
      } catch (e) {
        G.sending = false;
        if (e.code === 'changed' && !x.fbLive()) await x.loadStaff();
        onFail(sheetSays(e.message));
        return false;
      }
    }
    function groupCheck(name, skipIdx = -1) {
      if (!name) return T`Please enter a group name.`;
      if (skipIdx < 0 && S.plan.groups.length >= 20) return T`You can have up to 20 groups.`;
      if (S.plan.groups.some((g, i) => i !== skipIdx && g.name.toLowerCase() === name.toLowerCase())) return T`A group with that name already exists.`;
      return '';
    }
    async function addGroupAndAssign(raw, ids, all, move) {
      const name = cleanGroup(raw);
      const err = groupCheck(name);
      if (err) { say(err, true); return false; }
      const next = [...S.plan.groups, { name, ratio: '', leadRatio: '', joinerRatio: '', leadHeroes: ['', '', ''], joinerHeroes: ['', '', '', ''], inspector: '', note: '', leads: [], joiners: [] }];
      const ok = await saveGroups(next, () => { say(T`Group added: ${name}.`); }, msg => { say(msg, true); });
      if (!ok) return false;
      if (all) many(ids, () => C.joinCell(name));
      else {
        G.at = { id: ids[0], c: 'asg' };
        change([[ids[0], C.joinCell(name)]]);
        if (move) go(1, 0);
        aim(true);
      }
      return true;
    }
    async function save(players, after) {
      G.sending = true;
      G.note = G.oops = '';
      const made = [];
      let ok = true;
      try {
        for (let i = 0; i < players.length; i += 100) {
          const out = await x.ask('saveGuests', { date: S.data.battle, players: players.slice(i, i + 100) });
          if (!S.staff) return;
          const ids = new Set(out.members.map(m => m.id));
          S.staff.members = S.staff.members.filter(m => !ids.has(m.id)).concat(out.members);
          S.staff.attendance = S.staff.attendance.filter(a => !(ids.has(a.id) && a.date === S.data.battle)).concat(out.attendance);
          made.push(...out.members);
        }
      } catch (e) { G[S.open ? 'oops' : 'note'] = made.length ? T`Players added before it stopped: ${made.length}. ${sheetSays(e.message)}` : sheetSays(e.message); ok = false; }
      G.sending = false;
      after(made, ok);
      x.draw();
    }
    /* Where the keyboard was when a player was opened, and back there afterwards. A filter may have taken the row away meanwhile: then the one in its place. */
    let left = null;
    function from(el) {
      const now = document.activeElement;
      left = { id: el.dataset.id, c: el.closest('[data-c]').dataset.c, i: shown().findIndex(m => m.id === el.dataset.id), cell: !!now && now.matches('#grid tbody [data-c]') };
    }
    function back() {
      const rows = left ? shown().map(m => m.id) : [];
      const id = rows.includes(left && left.id) ? left.id : rows[Math.min(left ? left.i : 0, rows.length - 1)];
      if (!id) return;
      if (left.cell) { G.at = { id, c: left.c }; aim(true); return; }
      document.querySelector(`#grid tr[data-id="${id}"] [data-c="${left.c}"] [data-act="person"]`).focus({ preventScroll: true });
    }
    /* A row added by hand, opened */
    function card(m) {
      if (!canEditGuest(m)) return `<div class="detail"><p class="muted">${T`Added by hand by ${`<bdi>${esc(m.by)}</bdi>`}. Not registered.`}</p></div>`;
      if (!G.card || G.card.id !== m.id) { G.card = guestForm(m); G.oops = ''; }
      const lockedTag = ownTag();
      const real = S.staff.members.filter(y => !y.manual && (!lockedTag || y.tag.toUpperCase() === lockedTag)).sort((a, b) => (b.tag.toUpperCase() === m.tag.toUpperCase()) - (a.tag.toUpperCase() === m.tag.toUpperCase()) || a.tag.localeCompare(b.tag) || C.byName(a, b));
      return `<div class="detail"><p class="muted">${T`Added by hand by ${`<bdi>${esc(m.by)}</bdi>`}, ${esc(x.shortDate(m.at.slice(0, 10)))}. This player has not registered.`}${m.word ? ` ${T`Availability in the sheet: “${esc(m.word)}”.`}` : ''}</p>${boxes(G.card)}${note(G.oops)}
        <div class="row">${btn('rSave', T`Save`, `data-id="${m.id}" ${G.sending ? 'disabled' : ''}`, 'main')}${G.sure === m.id ? btn('rDrop', T`Yes, remove ${`<bdi>${esc(m.name)}</bdi>`}`, `data-id="${m.id}"`, 'danger') : btn('rSure', T`Remove`, `data-id="${m.id}"`, 'danger')}</div>
        <div class="fields"><label class="f">${T`Registered under another name? This is`}<select data-rjoin>${options(real.map(y => [y.id, `[${y.tag}] ${C.apart(y.name)}`]), '', T`Choose a player`)}</select></label></div><p class="muted">${T`Their own details count then. The Assignment moves over if theirs is still empty, and this row goes away.`}</p><div class="row">${btn('rJoin', T`Join them`, `data-id="${m.id}" ${G.sending ? 'disabled' : ''}`)}</div></div>`;
    }
    async function away(job, id, said) {
      if (wait.size) { G.oops = T`An Assignment is still being saved. Please try again in a moment.`; x.draw(); return; }
      G.sending = true;
      try { await job(); past.length = 0; G.picked.delete(id); G.card = null; G.oops = ''; S.open = ''; G.sending = false; await x.loadStaff(); say(said); } catch (e) { G.sending = false; G.oops = sheetSays(e.message); x.draw(); }
    }

    /* ---------- Changing and saving ---------- */
    function change(list, undo, more) {
      if (S.assume) { say(T`Preview mode is active. Exit preview to save real changes.`, true); return; }
      if (S.plan.dirty) { say(T`Save the Rally Plan first.`, true); return; }
      const wasEmpty = wait.size === 0;
      const step = [];
      list.forEach(([id, to]) => {
        const was = cell(id);
        if (C.cellKey(was) === C.cellKey(to)) return;
        step.push([id, was, to]);
        C.setCell(S.plan, id, to);
        const old = wait.get(id);
        wait.set(id, { was: old ? old.was : was, to });
        G.hints.delete(id);
      });
      if (!step.length) return;
      if (!undo) { past.push(step.map(([id, was, to]) => [id, was, to])); if (past.length > 50) past.shift(); }
      G.say = '';
      G.bad = false;
      if (wasEmpty && wait.size) x.pingPlan({ force: true });
      if (!more) draw();
      later(400);
    }
    const later = ms => { clearTimeout(timer); timer = setTimeout(send, ms); };
    async function send() {
      if (sending || !wait.size) return;
      sending = true;
      const batch = [...wait].slice(0, 60).map(([id, w]) => ({ id, was: w.was, to: w.to }));
      try {
        let out;
        if (x.fbLive() && root.FirebasePlan) {
          const namesMap = new Map((S.staff ? S.staff.members : []).map(m => [m.id, m.name]));
          out = await root.FirebasePlan.assignCells(S.data.battle, {
            changes: batch,
            by: S.data.me.name,
            byId: S.data.me.id,
            tag: S.data.me.tag,
            namesMap,
            fallbackGroups: S.plan.groups || [],
            fallbackTexts: S.plan.texts || {}
          });
          S.fbBaseGroups = JSON.parse(JSON.stringify(out.plan.groups));
        } else {
          out = await x.ask('assign', { date: S.data.battle, changes: batch });
        }
        tries = 0;
        batch.forEach(b => {
          const w = wait.get(b.id);
          if (out.missed.includes(b.id) || C.cellKey(w.to) === C.cellKey(b.to)) wait.delete(b.id); else w.was = b.to;
        });
        S.plan = { ...out.plan, texts: out.plan.texts || {}, log: S.fbLogs.length ? S.fbLogs : ((S.plan && S.plan.log) || []), dirty: false };
        const lost = out.missed.map(id => { const m = S.staff.members.find(y => y.id === id); return T`${m ? C.apart(m.name) : id} has ${named(cell(id))} now`; });
        wait.forEach((w, id) => C.setCell(S.plan, id, w.to));
        G.bad = !!lost.length;
        G.say = lost.length ? T`Someone else changed this first, so yours was not saved: ${lost.join('; ')}.` : wait.size ? '' : T`Saved ✓`;
        sending = false;
        draw();
        if (wait.size) later(50);
        else x.pingPlan({ force: true });
      } catch (e) {
        sending = false;
        tries += 1;
        const again = !e.code || ['busy', 'offline', 'error'].includes(e.code);
        G.say = T`Not saved yet: ${sheetSays(e.message)}`;
        G.bad = true;
        draw(true);
        if (again && tries < 4) later(5000 * tries);
      }
    }

    /* ---------- The list that opens in a cell ---------- */
    const targets = () => (G.edit && G.edit.many ? [...G.picked] : [G.edit.id]);
    function choices(text) {
      const raw = cleanGroup(text);
      const w = text.trim().toLowerCase();
      const list = S.plan.groups.map(g => ({ label: g.name, html: tag(g.name), make: () => C.joinCell(g.name) }))
        /* "Lead: DAZ primary" can be typed in English and in the page's language */
        .concat(S.plan.groups.map(g => ({ label: `Lead: ${g.name}`, also: T`Lead: ${g.name}`, html: tag(g.name, true), make: () => C.leadCell(S.plan, g.name) })), [{ label: 'RALLY LEAD', html: `<span class="tag own"><b>⚑ RALLY LEAD</b> <small>${T`no group yet`}</small></span>`, make: () => ({ ...C.EMPTY, text: 'RALLY LEAD' }) }])
        .filter(o => !w || [o.label, o.also || ''].some(t => t.toLowerCase().includes(w)));
      const exact = list.some(o => [o.label, o.also || ''].some(t => t.toLowerCase() === w));
      if (w && !exact) {
        list.push({ label: text, html: T`Write “${esc(text.trim())}”`, make: () => C.cellFrom(S.plan, text) });
        if (raw && !/^lead\s*[:·]/i.test(raw) && raw.toLowerCase() !== 'rally lead' && S.plan.groups.length < 20 && !S.plan.groups.some(g => g.name.toLowerCase() === raw.toLowerCase())) {
          list.push({ label: raw, addGroup: raw, html: `<b>+</b> ${T`Add group “${esc(raw)}”`}` });
        }
      }
      if (!w) list.push({ label: '', html: `<span class="muted">${T`Empty`}</span>`, make: () => C.EMPTY });
      return list;
    }
    function edit(id, first, many) {
      if (!plans()) return;
      close();
      if (G.touch && !first) { choose(many ? [...G.picked] : [id], many); return; }
      const from = many ? document.querySelector('[data-act="rMany"]') : document.querySelector(`#grid tr[data-id="${id}"] .asg`);
      if (!from) return;
      G.edit = { id, many, on: 0 };
      const el = document.createElement('div');
      el.id = 'rpick';
      el.innerHTML = `<input aria-label="${T`Assignment`}${many ? `: ${players(G.picked.size)}` : ''}" role="combobox" aria-expanded="true" aria-controls="rlist" autocomplete="off" maxlength="60" placeholder="${T`Choose, or type your own`}"><ul id="rlist" role="listbox"></ul>`;
      document.body.appendChild(el);
      const box = rect(from);
      const field = el.querySelector('input');
      field.value = first || '';
      list();
      const w = Math.min(290, window.innerWidth - 16);
      el.style.width = `${w}px`;
      const below = window.innerHeight - box.bottom;
      const h = el.offsetHeight;
      el.style.left = `${window.scrollX + Math.max(8, Math.min(window.innerWidth - w - 8, box.left))}px`;
      el.style.top = `${window.scrollY + (below > h + 8 || box.top < h ? box.bottom + 2 : box.top - h - 2)}px`;
      field.focus({ preventScroll: true });
      field.addEventListener('input', () => { G.edit.on = 0; list(); });
      field.addEventListener('keydown', e => {
        const all = choices(field.value);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { G.edit.on = (G.edit.on + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length; list(); e.preventDefault(); } else if (e.key === 'Enter' || e.key === 'Tab') { take(G.edit.on, 1); e.preventDefault(); } else if (e.key === 'Escape') { close(true); e.preventDefault(); }
        e.stopPropagation();
      });
      function list() { el.querySelector('ul').innerHTML = choices(field.value).map((o, i) => `<li role="option" id="ro${i}" data-ro="${i}" aria-selected="${i === G.edit.on}">${o.html}</li>`).join(''); field.setAttribute('aria-activedescendant', `ro${G.edit.on}`); const li = el.querySelector('[aria-selected="true"]'); const ul = el.querySelector('ul'); if (li) { if (li.offsetTop < ul.scrollTop) ul.scrollTop = li.offsetTop; else if (li.offsetTop + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = li.offsetTop + li.offsetHeight - ul.clientHeight; } }
    }
    /* On a touch screen the list would open a keyboard that covers it. There it is a pop-up with big buttons, and the keyboard comes only for own words. */
    function choose(ids, all, mode) {
      const cells = ids.map(cell);
      const now = cells.every(c => C.cellKey(c) === C.cellKey(cells[0])) ? cells[0] : null;
      const one = !all && S.staff.members.find(m => m.id === ids[0]);
      const pickOf = (act, v, html, on) => `<button type="button" data-act="${act}" data-v="${esc(v)}" aria-pressed="${!!on}">${html}</button>`;
      const own = mode === 'own';
      const add = mode === 'group';
      G.ids = { ids, all };
      window.Popup.show({
        id: 'assign', close: () => { window.Popup.hide(); after(); }, outside: () => !((own && document.getElementById('rown') && document.getElementById('rown').value.trim()) || (add && document.getElementById('rnewgrp') && document.getElementById('rnewgrp').value.trim())),
        head: `<h2 id="popup-title">${one ? `<bdi>${esc(one.name)}</bdi>` : players(ids.length)}</h2><span class="muted">${now ? T`Assignment now: ${esc(named(now))}` : T`Assignment`}</span>`,
        body: `<div class="picks"><h3>${T`Joiner in`}</h3><div>${S.plan.groups.map(g => pickOf('rJoiner', g.name, tag(g.name), now && now.joins.some(j => j.g === g.name))).join('')}</div>
          <h3>${T`Rally lead of`}</h3><div>${S.plan.groups.map(g => pickOf('rLead', g.name, `<span class="tag ${side(g.name)} lead">⚑ <bdi>${esc(g.name)}</bdi></span>`, now && now.leads.some(l => l.g === g.name))).join('')}${pickOf('rWords', 'RALLY LEAD', `<span class="tag own">⚑ ${T`No group yet`}</span>`, now && now.text === 'RALLY LEAD')}</div>
          <h3>${T`Or`}</h3>${own ? `<form data-form="rOwn"><label class="f">${T`Your own words`}<input id="rown" maxlength="60" autocomplete="off" value="${esc(now ? now.text : '')}"></label><button class="btn main">${T`Save`}</button></form>` : ''}${add ? `<form data-form="rAddGroupPick"><label class="f">${T`New group name, such as AVG Primary`}<input id="rnewgrp" maxlength="40" autocomplete="off"></label><div class="row"><button class="btn main" ${G.sending ? 'disabled' : ''}>${T`Add and assign`}</button></div></form>` : ''}<div>${add || S.plan.groups.length >= 20 ? '' : pickOf('rNewGroup', '', `+ ${T`Add a group`}`, false)}${own ? '' : pickOf('rOwn', '', now && now.text && now.text !== 'RALLY LEAD' ? `<span class="tag own"><bdi>${esc(now.text)}</bdi></span>` : T`Type your own`, now && now.text && now.text !== 'RALLY LEAD')}${pickOf('rEmpty', '', T`Empty`, now && C.isEmpty(now))}</div></div>`
      });
      if (own) document.getElementById('rown').focus({ preventScroll: true });
      if (add) document.getElementById('rnewgrp').focus({ preventScroll: true });
    }
    function after() { const p = G.ids; G.ids = null; if (!p) return; if (p.all) { const b = document.querySelector('[data-act="rMany"]'); if (b) b.focus({ preventScroll: true }); } else { G.at = { id: p.ids[0], c: 'asg' }; aim(true); } }
    function chosen(make, el) {
      const p = G.ids;
      if (!p) return;
      window.Popup.hide();
      if (el && el.getAttribute('aria-pressed') === 'true') { /* it is that already, with its times */ } else if (p.all) many(p.ids, make); else change([[p.ids[0], make()]]);
      after();
    }
    function close(back) { const el = document.getElementById('rpick'); if (el) el.remove(); const was = G.edit; G.edit = null; if (back && was && !was.many) { G.at = { id: was.id, c: 'asg' }; aim(true); } }
    function take(i, move) {
      const o = choices(document.querySelector('#rpick input').value)[i];
      const ids = targets();
      const all = G.edit.many;
      close();
      if (!o) return;
      if (o.addGroup) { addGroupAndAssign(o.addGroup, ids, all, move); return; }
      if (all) many(ids, o.make); else { G.at = { id: ids[0], c: 'asg' }; change([[ids[0], o.make()]]); if (move) go(1, 0); aim(true); }
    }

    /* ---------- Keys, as in a spreadsheet ---------- */
    const rtl = () => document.documentElement.dir === 'rtl';
    const cols = () => ['name', 'av', 'inf', 'lan', 'mrk', ...(plans() ? ['asg'] : []), 'ah', 'power', 'fc', 'gear', 'check'];
    function aim(focus) {
      const grid = document.getElementById('grid');
      if (!grid) return;
      if (!G.at || !grid.querySelector(`tr[data-id="${G.at.id}"]`)) { const f = grid.querySelector('tr[data-id]'); if (!f) return; if (!G.at || focus) G.at = { id: f.dataset.id, c: plans() ? 'asg' : 'name' }; else return; }
      grid.querySelectorAll('[tabindex="0"]').forEach(el => el.removeAttribute('tabindex'));
      const el = grid.querySelector(`tr[data-id="${G.at.id}"] > [data-c="${G.at.c}"]`);
      if (!el) return;
      el.tabIndex = 0;
      if (!focus) return;
      el.focus({ preventScroll: true });
      /* Our own scrolling: the head and the names cover part of the table */
      const top = rect(grid.querySelector('thead')).height;
      const left = rect(grid.querySelector('th.nm')).width;
      const a = rect(el);
      const b = grid.getBoundingClientRect();
      if (a.top < b.top + top) grid.scrollTop -= b.top + top - a.top; else if (a.bottom > b.top + grid.clientHeight) grid.scrollTop += a.bottom - b.top - grid.clientHeight;
      if (G.at.c === 'name') return;
      const [from, to] = rtl() ? [b.right - grid.clientWidth, b.right - left] : [b.left + left, b.left + grid.clientWidth]; // what shows beside the names
      if (rtl() ? a.right > to : a.left < from) grid.scrollLeft += rtl() ? a.right - to : a.left - from; else if (rtl() ? a.left < from : a.right > to) grid.scrollLeft += rtl() ? a.left - from : a.right - to;
    }
    function go(down, right) {
      const rows = shown().map(m => m.id);
      const all = cols();
      const r = rows.indexOf(G.at.id);
      G.at = { id: rows[Math.max(0, Math.min(rows.length - 1, r + down))], c: all[Math.max(0, Math.min(all.length - 1, all.indexOf(G.at.c) + right))] };
    }
    function key(e) {
      if (S.view !== 'roster' || !S.staff) return;
      const inGrid = e.target.closest && e.target.closest('#grid tbody');
      const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox';
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'z' && !typing && plans()) { undo(); e.preventDefault(); return; }
      if (!inGrid || typing) return;
      const td = e.target.closest('[data-c]');
      if (td) G.at = { id: td.parentNode.dataset.id, c: td.dataset.c };
      if (!G.at) return;
      const step = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, rtl() ? -1 : 1], ArrowLeft: [0, rtl() ? 1 : -1], PageDown: [10, 0], PageUp: [-10, 0] }[e.key];
      if (step && !ctrl) { if (e.shiftKey && step[0]) pick(G.at.id, true); go(...step); if (e.shiftKey && step[0]) { pick(G.at.id, true); draw(); } aim(true); e.preventDefault(); return; }
      if (ctrl) return;
      if (e.target.matches('button, input')) return;
      if (e.key === ' ') { pick(G.at.id, !G.picked.has(G.at.id)); draw(); aim(true); e.preventDefault(); } else if (e.key === 'Enter' || e.key === 'F2') { if (G.at.c === 'name' || G.at.c === 'check') { document.querySelector(`#grid tr[data-id="${G.at.id}"] [data-c="${G.at.c}"] [data-act="person"]`).click(); } else if (G.at.c === 'asg') edit(G.at.id); else go(1, 0), aim(true); e.preventDefault(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && G.at.c === 'asg') { change([[G.at.id, C.EMPTY]]); aim(true); e.preventDefault(); } else if (e.key.length === 1 && !e.altKey && G.at.c === 'asg' && plans()) { edit(G.at.id, e.key); e.preventDefault(); }
    }
    const here = () => { const el = document.activeElement; return S.view === 'roster' && S.staff && el && el.closest && el.closest('#grid tbody [data-c]') && !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? { id: el.closest('tr').dataset.id, c: el.closest('[data-c]').dataset.c } : null; };
    function onCopy(e) {
      const at = here();
      if (!at || String(window.getSelection())) return;
      e.clipboardData.setData('text/plain', G.picked.size ? C.paste(rowsFor([...G.picked])) : cellCopy(at));
      e.preventDefault();
      say(G.picked.size ? P(G.picked.size)`{0} row copied.|{0} rows copied.` : T`Copied.`);
    }
    /* One cell as text. It is English in every language, as the state's sheet is. */
    function cellCopy(at) {
      const m = people().find(y => y.id === at.id);
      if (at.c === 'asg') return C.cellText(cell(at.id));
      if (at.c === 'av') return avail(m);
      if (TROOPS.some(([k]) => k === at.c)) return C.troopText(C.mainTroop(m, at.c));
      if (document.documentElement.lang === 'en') return document.activeElement.innerText.trim();
      const box = document.createElement('table');
      box.innerHTML = english(() => row(m));
      return box.querySelector(`[data-c="${at.c}"]`).textContent.replace(/\s+/g, ' ').trim();
    }
    function onPaste(e) {
      const at = here();
      if (!at || at.c !== 'asg' || !plans()) return;
      e.preventDefault();
      const lines = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '').split('\n').map(l => l.split('\t')[0]);
      const rows = shown().map(m => m.id);
      const from = rows.indexOf(at.id);
      const ids = lines.length === 1 && G.picked.size ? [...G.picked] : rows.slice(from, from + lines.length);
      many(ids, i => C.cellFrom(S.plan, lines.length === 1 ? lines[0] : lines[i]));
      aim(true);
    }

    function pick(id, on) { if (on) G.picked.add(id); else G.picked.delete(id); G.last = id; }
    /* The state sheet's own seven columns, with the alliance on a line of its own */
    function rowsFor(ids) {
      const want = ids ? new Set(ids) : null;
      const list = shown().filter(m => !want || want.has(m.id));
      const cells = m => ['', m.name, x.word(m) || (m.shift === 'no' ? C.SHIFTS.no : ''), ...TROOPS.map(([k]) => C.troopText(C.mainTroop(m, k))), ...(plans() ? [C.cellText(cell(m.id))] : [])];
      if (want) return list.map(cells);
      const out = [['Alliance', 'Chief Name', 'Availability', 'Infantry troops', 'Lancer Troops', 'Marks Troops', ...(plans() ? ['Assignment'] : [])]];
      [...new Set(list.map(m => m.tag.toUpperCase()))].sort().forEach(t => { out.push([t]); list.filter(m => m.tag.toUpperCase() === t).forEach(m => out.push(cells(m))); });
      return out;
    }
    function undo() { const step = past.pop(); if (!step) return; change(step.filter(([id, , to]) => C.cellKey(cell(id)) === C.cellKey(to)).map(([id, was]) => [id, was]), true); say(P(step.length)`Undone: {0} change.|Undone: {0} changes.`); }
    /* One step for undo, although each new lead starts where the one before ends */
    function many(ids, make) {
      const before = ids.map(id => [id, cell(id)]);
      ids.forEach((id, i) => change([[id, make(i)]], true, true)); /* the table is drawn once, after the last one */
      const step = before.map(([id, was]) => [id, was, cell(id)]).filter(([, a, b]) => C.cellKey(a) !== C.cellKey(b));
      if (step.length) { past.push(step); draw(); }
    }

    const acts = {
      rZoom: v => Z.set(v),
      rAdd: () => { G.add = G.add ? null : { mode: 'one', tag: G.f.tag || '', text: '' }; G.grp = null; G.note = ''; S.open = ''; G.form = G.add ? guestForm() : null; x.draw(); },
      rGroups: () => { G.grp = G.grp ? null : { add: '', edit: -1, editName: '', drop: -1, note: '' }; G.add = null; G.form = null; S.open = ''; x.draw(); if (G.grp) { const inp = document.querySelector('#rgroups [data-rgrp="add"]'); if (inp) inp.focus({ preventScroll: true }); } },
      rGroupEdit: v => { const i = +v; const g = S.plan.groups[i]; if (!g || !G.grp) return; G.grp.edit = i; G.grp.editName = g.name; G.grp.drop = -1; G.grp.note = ''; redrawGroups(); const inp = document.querySelector('#rgroups [data-rgrp="editName"]'); if (inp) { inp.focus({ preventScroll: true }); inp.select(); } },
      rGroupCancel: () => { if (!G.grp) return; G.grp.edit = -1; G.grp.editName = ''; G.grp.note = ''; redrawGroups(); },
      rGroupDrop: v => {
        const i = +v;
        const g = S.plan.groups[i];
        if (!g || !G.grp) return;
        if (G.grp.drop !== i) { G.grp.drop = i; G.grp.edit = -1; G.grp.note = ''; redrawGroups(); return; }
        const oldName = g.name;
        const next = S.plan.groups.filter((_, idx) => idx !== i);
        saveGroups(next, () => {
          past.length = 0;
          if (G.f.asg === oldName) G.f.asg = '';
          if (G.grp) { G.grp.drop = -1; G.grp.note = ''; }
          say(T`Group removed.`);
        }, msg => { if (G.grp) { G.grp.note = msg; G.grp.drop = -1; redrawGroups(); } else say(msg, true); });
      },
      rAddMode: v => { G.add.mode = v; G.note = ''; redraw(); },
      rAddOne: () => {
        let p;
        try { p = player(G.form); if (twin(p)) throw new Error(T`${`[${p.tag}] ${C.apart(p.name)}`} is already in the Roster.`); } catch (e) { G.note = e.message; redraw(); return; }
        save([p], (made, ok) => { if (ok) { G.form = { ...guestForm(), tag: p.tag }; say(T`${C.apart(p.name)} added.`); } });
      },
      rAddRows: () => {
        const p = pasted();
        const own = p.set.map(([m, o]) => [m.id, o.assignment]);
        const done = (made, ok) => {
          const list = plans() ? own.concat(made.map((m, i) => [m.id, p.fresh[i].assignment])).filter(([, t]) => t) : [];
          if (list.length) many(list.map(([id]) => id), i => C.cellFrom(S.plan, list[i][1]));
          if (ok) { G.add = null; G.form = null; }
          say(P(made.length)`{0} player added.|{0} players added.`);
        };
        if (p.fresh.length) save(p.fresh.map(({ assignment, ...o }) => o), done); else { done([], true); x.draw(); }
      },
      rSave: (v, el) => {
        const m = S.staff.members.find(y => y.id === el.dataset.id);
        let p;
        try { p = player({ ...G.card }, { ...m, a: people().find(y => y.id === m.id).a }); } catch (e) { G.oops = e.message; x.draw(); return; }
        save([p], (made, ok) => { if (ok) { G.card = null; S.open = ''; say(T`Saved ✓`); } });
      },
      rSure: (v, el) => { G.sure = el.dataset.id; x.draw(); },
      rDrop: (v, el) => away(() => x.ask('remove', { id: el.dataset.id }), el.dataset.id, T`Removed.`),
      rJoin: (v, el) => { const to = document.querySelector('[data-rjoin]').value; if (!to) { G.oops = T`Choose the player first.`; x.draw(); return; } away(() => x.ask('joinGuest', { id: el.dataset.id, to }), el.dataset.id, T`Joined.`); },
      rJoiner: (v, el) => chosen(() => C.joinCell(v), el),
      rLead: (v, el) => chosen(() => C.leadCell(S.plan, v), el),
      rWords: (v, el) => chosen(() => ({ ...C.EMPTY, text: v }), el),
      rEmpty: (v, el) => chosen(() => C.EMPTY, el),
      rOwn: () => choose(G.ids.ids, G.ids.all, 'own'),
      rNewGroup: () => choose(G.ids.ids, G.ids.all, 'group'),
      rSort: v => { if (G.sort === v) { if (G.down) { G.sort = ''; G.down = false; } else G.down = true; } else { G.sort = v; G.down = false; } x.draw(); },
      rTag: v => { G.f.tag = v; draw(); },
      rGroup: v => { G.f.asg = G.f.asg === v ? '' : v; x.draw(); },
      rAll: () => { G.f = {}; x.draw(); },
      rUndo: undo,
      rAgain: () => { tries = 0; G.say = ''; G.bad = false; send(); draw(true); },
      rNone: () => { G.picked.clear(); draw(); },
      rMany: () => edit('', '', true),
      rClear: () => {
        if (busyOnes().length && G.sure !== sureKey()) { G.sure = sureKey(); x.draw(); return; }
        G.sure = '';
        many([...G.picked], () => C.EMPTY);
      },
      rCopy: () => { const ids = G.picked.size ? [...G.picked] : null; x.copy(C.paste(rowsFor(ids))).then(() => { S.copied = 'roster'; draw(true); setTimeout(() => { S.copied = ''; draw(true); }, 2500); }, () => say(T`Your browser did not allow copying. Open the tracker in its own tab and try again.`, true)); },
      rSuggest: () => {
        const out = C.suggestRoster(people(), S.plan);
        G.hints = out.cells;
        const e = out.empty;
        const left = [e.time && T`${e.time} without a battle time`, e.troops && T`${e.troops} without all three troops`, e.full && T`${e.full} with no room at their times`].filter(Boolean).join(', ');
        G.left = [left && T`Left empty: ${left}.`, out.noLead.length && T`Not enough leads with all gear and charms entered for: ${out.noLead.join(', ')}.`].filter(Boolean).join(' ') || (out.cells.size ? null : T`Everybody has an Assignment.`);
        draw();
      },
      rYes: (v, el) => { const h = G.hints.get(el.dataset.id); if (h) change([[el.dataset.id, h.cell]]); },
      rNo: (v, el) => { G.hints.delete(el.dataset.id); draw(); },
      rYesAll: () => { const list = [...G.hints].filter(([id]) => C.isEmpty(cell(id))).map(([id, h]) => [id, h.cell]); G.left = null; G.hints.clear(); change(list); },
      rNoAll: () => { G.hints.clear(); G.left = null; draw(); }
    };
    document.addEventListener('keydown', key);
    document.addEventListener('copy', onCopy);
    document.addEventListener('paste', onPaste);
    document.addEventListener('keydown', () => { G.touch = false; }, true);
    document.addEventListener('pointerdown', e => {
      G.touch = e.pointerType !== 'mouse';
      const li = e.target.closest && e.target.closest('[data-ro]');
      if (li) { e.preventDefault(); return; }
      if (G.edit && !(e.target.closest && e.target.closest('#rpick'))) close();
    });
    document.addEventListener('click', e => {
      if (!e.target.closest) return;
      const li = e.target.closest('[data-ro]');
      if (li) { take(+li.dataset.ro); return; }
      const box = e.target.closest('[data-pick]');
      if (box) {
        const rows = shown().map(m => m.id);
        const [a, b] = [rows.indexOf(G.last), rows.indexOf(box.dataset.pick)];
        const on = box.checked;
        if (e.shiftKey && a >= 0) rows.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(id => pick(id, on)); else pick(box.dataset.pick, on);
        draw();
        const again = document.querySelector(`[data-pick="${box.dataset.pick}"]`);
        if (again) again.focus({ preventScroll: true });
        return;
      }
      const td = e.target.closest('#grid tbody tr[data-id] > [data-c]');
      if (!td || e.target.closest('button')) return;
      G.at = { id: td.parentNode.dataset.id, c: td.dataset.c };
      aim(true);
      if (td.dataset.c === 'asg') edit(G.at.id);
    });
    document.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.rf === 'name') { G.f.name = e.target.value; draw(); } });
    document.addEventListener('input', e => {
      const d = e.target.dataset || {};
      const form = e.target.closest('#popup') ? G.card : G.form;
      if (d.rg && form) form[d.rg] = e.target.value; else if (d.radd && G.add) { G.add[d.radd] = e.target.value; document.getElementById('rfound').innerHTML = summary(); } else if (d.rgrp && G.grp) G.grp[d.rgrp] = e.target.value;
    });
    document.addEventListener('change', e => {
      const d = e.target.dataset || {};
      if (d.rf && d.rf !== 'name') { G.f[d.rf] = e.target.value; draw(); } else if ('rcount' in d) { G.counts = e.target.checked; draw(); } else if ('rby' in d) { G.by = e.target.checked; draw(); }
    });
    document.addEventListener('toggle', e => { if (e.target.dataset && 'sums' in e.target.dataset) G.sums = e.target.open; }, true);
    return {
      page, acts, card, from, back, person: id => people().find(m => m.id === id),
      drawn: () => { Z.fit(); aim(); },
      refresh: () => draw(),
      editing: () => wait.size > 0 || !!G.sending || !!(G.grp && (G.grp.add || G.grp.edit >= 0)),
      busy: () => wait.size > 0 || !!G.sending || !!(G.add && (G.add.text || (G.form && G.form.name))) || !!(G.grp && (G.grp.add || G.grp.edit >= 0)),
      again: () => wait.forEach((w, id) => C.setCell(S.plan, id, w.to)),
      forget: () => { wait.clear(); past.length = 0; G.picked.clear(); G.hints.clear(); G.f = {}; G.at = null; G.add = null; G.form = null; G.grp = null; G.card = null; S.open = ''; close(); if (G.ids) { G.ids = null; window.Popup.hide(); } },
      own: () => { const text = document.getElementById('rown').value.trim(); if (text) chosen(() => C.cellFrom(S.plan, text)); },
      groupAdd: () => {
        if (!G.grp) return;
        const name = cleanGroup(G.grp.add);
        const err = groupCheck(name);
        if (err) { G.grp.note = err; redrawGroups(); return; }
        const next = [...S.plan.groups, { name, ratio: '', leadRatio: '', joinerRatio: '', leadHeroes: ['', '', ''], joinerHeroes: ['', '', '', ''], inspector: '', note: '', leads: [], joiners: [] }];
        saveGroups(next, () => {
          if (G.grp) { G.grp.add = ''; G.grp.note = ''; G.grp.drop = -1; }
          say(T`Group added: ${name}.`);
        }, msg => { if (G.grp) { G.grp.note = msg; redrawGroups(); } else say(msg, true); });
      },
      groupRename: () => {
        if (!G.grp || G.grp.edit < 0) return;
        const i = G.grp.edit;
        const g = S.plan.groups[i];
        if (!g) return;
        const name = cleanGroup(G.grp.editName);
        const err = groupCheck(name, i);
        if (err) { G.grp.note = err; redrawGroups(); return; }
        if (name === g.name) { G.grp.edit = -1; G.grp.editName = ''; G.grp.note = ''; redrawGroups(); return; }
        const oldName = g.name;
        const next = S.plan.groups.map((o, idx) => (idx === i ? { ...o, name } : o));
        saveGroups(next, () => {
          past.length = 0;
          if (G.f.asg === oldName) G.f.asg = name;
          if (G.grp) { G.grp.edit = -1; G.grp.editName = ''; G.grp.note = ''; }
          say(T`Group renamed to ${name}.`);
        }, msg => { if (G.grp) { G.grp.note = msg; redrawGroups(); } else say(msg, true); });
      },
      groupPick: () => {
        const p = G.ids;
        const inp = document.getElementById('rnewgrp');
        if (!p || !inp) return;
        const raw = inp.value;
        window.Popup.hide();
        G.ids = null;
        addGroupAndAssign(raw, p.ids, p.all, false);
      }
    };
  }
  root.Roster = { create };
}(self));
