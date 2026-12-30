/* The page without its private Google Sheet: made-up players, kept in memory only. Same answers as backend/Code.gs. */
(function (root) {
  'use strict';
  const NAMES = ['Frostbite', 'Ember', 'Snowfox', 'Juniper', 'Old Pike', 'Marrow', 'Cinder', 'Glacier', 'Pinecone', 'Hazel', 'Rook', 'Tundra', 'Birch', 'Maple', 'Drift', 'Quill', 'Saffron', 'Basalt', 'Wren', 'Onyx', 'Tallow', 'Bramble', 'Sable', 'Icicle', 'Flint', 'Mossy', 'Harbor', 'Zephyr', 'Lark', 'Copper', 'Nimbus', 'Thistle', 'Aspen', 'Dune', 'Pepper', 'Vesper', 'Badger', 'Clover', 'Nettle', 'Orchid', 'Comet', 'Ripple', 'Domino', 'Velvet', 'Walnut', 'Sprocket', 'Biscuit', 'Lantern'];
  const TAGS = ['AAA', 'BBB', 'CCC', 'DDD'];
  const PATTERNS = ['1111111111', '1111100000', '0000011111', '1111000000', '0011111100', '1111111111', '0000111111', '1100000011'];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pick = list => list[Math.floor(rnd() * list.length)];
  const day = 864e5;
  function nextBattle() { let d = Date.UTC(2027, 0, 2); while (Date.now() >= d + 17 * 36e5) d += 28 * day; return new Date(d).toISOString().slice(0, 10); }
  const back = (date, n) => new Date(Date.parse(date) - n * 28 * day).toISOString().slice(0, 10);

  function create() {
    const battle = nextBattle();
    const now = new Date().toISOString();
    let code = '';
    const settings = { closed: false, seeAll: false, date: '' };
    let attendance = [];
    const GEAR = root.Core.GEAR.filter(g => ['mythic', 'legendary'].includes(g.q) && g.t < 3).map(g => g.id);
    const members = NAMES.map((name, i) => {
      const fc = pick([8, 9, 9, 9, 10, 10]);
      const id = String(900000001 + i);
      const troop = () => ({ fc: Math.max(7, fc - pick([0, 0, 1])), t: rnd() < 0.6 ? 11 : 10 });
      const full = rnd() < 0.8;
      const m = {
        id, name, tag: TAGS[Math.floor(i / 12)], rank: i % 12 === 0 ? 'R5' : i % 12 < 3 ? 'R4' : pick(['R1', 'R2', 'R3']), role: '', roleTag: '', at: now, check: null, mine: true,
        chief: full ? { power: Math.round((420 + rnd() * 480) * 10) / 10, fc, level: null, gear: {}, charms: {}, from: pick(['auto', 'mixed', 'manual']), at: now } : null,
        troops: full ? { inf: troop(), lan: troop(), mrk: troop(), from: 'auto', at: now } : null
      };
      if (full && i % 3) ['inf', 'lan', 'mrk'].forEach((k, j) => { m.troops[k].n = 200000 + ((i * 7919 + j * 104729) % 90) * 10000; });
      if (full && i % 3 === 1 && m.troops.inf.t === 11) m.troops.more = [{ k: 'inf', fc: m.troops.inf.fc, t: 10, n: 40000 + i * 1000 }];
      if (full) root.Core.PIECES.forEach(p => { m.chief.gear[p] = pick(GEAR); m.chief.charms[p] = [pick([4, 5, 6, 7]), pick([4, 5, 6]), pick([4, 5])]; });
      if (full && rnd() < 0.5) m.check = { result: 'ok', note: '', by: 'Frostbite', at: now };
      const habit = pick(PATTERNS);
      [3, 2, 1, 0].forEach(n => {
        const r = rnd();
        if (r > 0.92) return;
        const answer = r > 0.86 ? 'unsure' : r > 0.78 ? 'no' : 'yes';
        attendance.push({ id, date: back(battle, n), answer, slots: answer === 'yes' ? (rnd() < 0.7 ? habit : pick(PATTERNS)) : '0000000000', at: now });
      });
      return m;
    });
    /* A few with the highest troops */
    members.forEach((m, i) => { if (m.chief && m.chief.fc === 10 && i % 2 === 0) m.troops = { inf: { fc: 10, t: 11 }, lan: { fc: 10, t: 11 }, mrk: { fc: 10, t: rnd() < 0.8 ? 11 : 10 }, from: 'auto', at: now }; });
    /* Two who are still promoting: few Helios Infantry beside many T10, and just enough Helios Marksmen to count */
    const army = (n, more) => ({ inf: { fc: 10, t: 11, n: 5000 }, lan: { fc: 10, t: 10, n: 846300 }, mrk: { fc: 10, t: 11, n: 100000 }, more: [{ k: 'inf', fc: 10, t: 10, n }, { k: 'mrk', fc: 10, t: 10, n: 951400 }, ...more], from: 'auto', at: now });
    members.filter(m => m.chief && !m.check).slice(-2).forEach((m, i) => { m.troops = army(1000000 + i * 64000, i ? [] : [{ k: 'lan', fc: 10, t: 9, n: 61250 }, { k: 'inf', fc: 10, t: 9, n: 38400 }]); });
    /* Some changed their details after they were verified. One of them had been asked to. */
    const ago = new Date(Date.now() - 6 * day).toISOString();
    members.filter((m, i) => i > 3 && m.chief && !m.check).slice(0, 5).forEach((m, i) => {
      m.verified = root.Core.snapshot(m, { by: 'Frostbite', at: ago });
      const old = m.verified;
      old.chief.power = Math.round((old.chief.power - 21.4) * 10) / 10;
      if (i % 2 === 0) { old.chief.gear.coat = 'mythic-0-2'; old.chief.charms.coat = [old.chief.charms.coat[0], 3, old.chief.charms.coat[2]]; }
      if (i % 3 === 1) old.troops.lan = { ...old.troops.lan, t: old.troops.lan.t - 1 };
      if (i === 1) m.asked = { note: 'Your lancers are one tier higher', by: 'Frostbite', at: ago };
    });
    const change = (m, to) => { root.Core.remember(m); Object.assign(m, to); root.Core.recheck(m); };
    /* Whom an admin saw in the battles so far. The one three battles ago has no marks, and a few players nobody looked for. */
    let seen = [];
    members.forEach(m => [2, 1].forEach(n => {
      const date = back(battle, n);
      const a = attendance.find(y => y.id === m.id && y.date === date);
      const yes = a && a.answer === 'yes';
      const r = rnd();
      if (r < 0.12 || (!yes && r < 0.7)) return;
      seen.push({ date, id: m.id, seen: r < (yes ? 0.88 : 0.9) ? 'yes' : 'no', by: r < 0.5 ? 'Frostbite' : 'Glacier', at: now });
    }));
    const guests = [];
    let last = 0;
    /* A chief name that an admin corrected for the Roster (Code.gs, fixName_) */
    const names = [];
    const nameOf = m => root.Core.named(m).name;
    const noted = (what, m, before, after, by, at) => names.unshift({ at: at || new Date().toISOString(), what, id: m.id, tag: m.tag, own: m.name, before, after, by });
    [['Saffron', '༺Saffron༻'], ['Quill', '『ǫᴜɪʟʟ』']].forEach(([name, to], i) => {
      const m = members.find(y => y.name === name);
      const at = new Date(Date.now() - (2 - i) * day).toISOString();
      m.fixed = { name: to, of: name, by: 'Frostbite', at };
      noted('corrected', m, name, to, 'Frostbite', at);
    });
    const demoGroups = JSON.parse(JSON.stringify(root.Core.GROUPS));
    Object.assign(demoGroups[0], { leadRatio: '50/20/30', ratio: '50/20/30', joinerRatio: '60/40/0', leadHeroes: ['gatot', 'sonya', 'hendrik'], joinerHeroes: ['jessie', 'jasser', 'seo-yoon', 'reina'], leads: [{ id: members[0].id, from: 0, to: 10 }], joiners: [{ id: members[2].id, hero: '' }, { id: members[3].id, hero: '' }] });
    Object.assign(demoGroups[1], { leadRatio: '50/30/20', ratio: '50/30/20', joinerRatio: '50/20/30', leadHeroes: ['edith', 'gordon', 'bradley'], joinerHeroes: ['patrick', 'sergey', 'norah', 'mia'] });
    const planEditors = {};
    let plan = { date: battle, rev: 1, groups: demoGroups, texts: {}, words: {}, log: [{ at: new Date(Date.now() - 2 * 36e5).toISOString(), by: 'Frostbite', tag: 'AVG', changes: ['DAZ primary: Lead heroes gatot, sonya, hendrik', 'DAZ primary: Lead ratio 50/20/30', 'DAZ primary: Joiner ratio 60/40/0'] }], by: 'Frostbite', at: now };
    Object.assign(members[0], { role: 'admin' });
    Object.assign(members[1], { role: 'rep', roleTag: 'AAA' });
    if (members[3] && members[3].chief) {
      const before = JSON.parse(JSON.stringify({ tag: members[3].tag, rank: members[3].rank, chief: members[3].chief, troops: members[3].troops }));
      members[3].chief.gear.helm = 'mythic-1-1';
      members[3].chief.charms.helm = [4, 4, 4];
      const after = JSON.parse(JSON.stringify({ tag: members[3].tag, rank: members[3].rank, chief: members[3].chief, troops: members[3].troops }));
      if (root.Core.adminDiff({ before, after }).fresh.length) {
        members[3].adminEdit = { by: 'Frostbite', at: new Date(Date.now() - 3 * 36e5).toISOString(), before, after };
      }
    }
    attendance = attendance.filter(a => !(a.date === battle && a.id === '900000004'));
    const fail = (code, error) => { throw Object.assign(new Error(error), { code }); };
    const who = q => members.find(m => m.id === q.token) || fail('signin', 'Please sign in again.');
    const mine = m => ({ me: { ...m, fixed: undefined }, battle, battles: attendance.filter(a => a.id === m.id), settings, token: m.id });
    const reach = (s, m) => s.role === 'admin' || (s.role === 'rep' && m.tag === s.roleTag);
    const other = q => { const s = who(q); const m = members.find(x => x.id === q.id); if (!m || !reach(s, m)) fail('denied', 'This member is not in your alliance.'); return [m, s]; };
    const act = {
      register(q) { if (code && String(q.code || '').toUpperCase() !== code) fail('code', 'The registration code is wrong.'); if (members.some(m => m.id === q.id)) fail('taken', 'This Account ID is already registered.'); const m = { id: q.id, name: q.name, tag: q.tag, rank: q.rank, role: '', roleTag: '', at: now, chief: null, troops: null, check: null, rally: null, mine: true }; members.push(m); return mine(m); },
      login(q) { return mine(members.find(m => m.id === q.id) || fail('wrong', 'The Account ID or the PIN is wrong.')); },
      loginKey() { return fail('wrong', 'The long code is wrong.'); },
      me: q => mine(who(q)),
      saveAccount(q) {
        const m = who(q);
        if (m.name !== q.name || m.tag !== q.tag || m.rank !== q.rank) {
          const f = m.fixed;
          if (f && f.of !== q.name) delete m.fixed;
          change(m, { name: q.name, tag: q.tag, rank: q.rank });
          if (f && !m.fixed) noted('ended', m, f.name, q.name, 'The player');
        }
        if (m.adminEdit) {
          m.adminEdit.before.tag = m.tag; m.adminEdit.after.tag = m.tag;
          m.adminEdit.before.rank = m.rank; m.adminEdit.after.rank = m.rank;
          if (!root.Core.adminDiff(m.adminEdit).fresh.length) delete m.adminEdit;
        }
        return mine(m);
      },
      fixName(q) {
        const [m, s] = other(q);
        if (s.role !== 'admin') fail('denied', 'Only an admin can do this.');
        const was = nameOf(m);
        if (q.own !== m.name || q.was !== was) fail('changed', 'This name has changed in the meantime. Please look again before you correct it.');
        const to = String(q.name || '').trim() || m.name;
        if (to !== was) {
          if (to === m.name) delete m.fixed; else m.fixed = { name: to, of: m.name, by: nameOf(s), at: new Date().toISOString() };
          noted(m.fixed ? 'corrected' : 'taken back', m, was, to, nameOf(s));
        }
        return { member: m, names };
      },
      saveChief(q) {
        const m = who(q);
        change(m, { chief: { ...q.chief, at: new Date().toISOString() } });
        if (m.adminEdit) {
          m.adminEdit.before.chief = JSON.parse(JSON.stringify(m.chief));
          m.adminEdit.after.chief = JSON.parse(JSON.stringify(m.chief));
          if (!root.Core.adminDiff(m.adminEdit).fresh.length) delete m.adminEdit;
        }
        return mine(m);
      },
      saveTroops(q) {
        const m = who(q);
        change(m, { troops: { ...q.troops, at: new Date().toISOString() } });
        if (m.adminEdit) {
          m.adminEdit.before.troops = JSON.parse(JSON.stringify(m.troops));
          m.adminEdit.after.troops = JSON.parse(JSON.stringify(m.troops));
          if (!root.Core.adminDiff(m.adminEdit).fresh.length) delete m.adminEdit;
        }
        return mine(m);
      },
      ackAdminEdit(q) { const m = who(q); delete m.adminEdit; return mine(m); },
      adminSave(q) {
        const [m, s] = other(q);
        if (s.role !== 'admin') fail('denied', 'Only an admin can do this.');
        const nowIso = new Date().toISOString();
        const snap = x => JSON.parse(JSON.stringify({ tag: x.tag || '', rank: x.rank || '', chief: x.chief || null, troops: x.troops || null }));
        const before = m.adminEdit && m.adminEdit.before ? JSON.parse(JSON.stringify(m.adminEdit.before)) : snap(m);
        const was = snap(m);
        const nextTag = q.tag !== undefined ? String(q.tag).trim() : m.tag;
        const nextRank = q.rank !== undefined ? String(q.rank) : m.rank;
        const nextChief = q.chief !== undefined ? { ...q.chief, at: nowIso } : m.chief;
        const nextTroops = q.troops !== undefined ? { ...q.troops, at: nowIso } : m.troops;
        const diff = root.Core.adminDiff({ before: was, after: snap({ tag: nextTag, rank: nextRank, chief: nextChief, troops: nextTroops }) });
        if (!diff.fresh.length) return { member: m };
        if (diff.hasAccount) { m.tag = nextTag; m.rank = nextRank; }
        if (diff.hasChief) m.chief = nextChief;
        if (diff.hasTroops) m.troops = nextTroops;
        const after = snap(m);
        if (m.id === s.id || !root.Core.adminDiff({ before, after }).fresh.length) delete m.adminEdit;
        else m.adminEdit = { by: nameOf(s), at: nowIso, before, after };
        root.Core.judge(m, 'ok', '', s.name, nowIso);
        return { member: m };
      },
      saveRally(q) { const m = who(q); change(m, { rally: { ...q.rally, at: new Date().toISOString() } }); return mine(m); },
      savePlan(q) {
        const s = who(q);
        if (q.rev !== undefined && Number(q.rev) !== plan.rev) fail('changed', `${plan.by || 'Someone'} saved the plan in the meantime. Copy your changes, then tap Refresh to see the newest plan.`);
        const prev = plan.groups || [];
        const whoId = id => { const m = [...members, ...guests].find(x => x.id === id); return m ? `[${m.tag}] ${nameOf(m)}` : id; };
        const diff = [];
        q.groups.forEach((g, idx) => {
          const old = prev.find(x => x.name === g.name) || (prev[idx] && !q.groups.some(x => x.name === prev[idx].name) ? prev[idx] : null);
          if (!old) { diff.push(`Added group "${g.name}"`); return; }
          if (old.name !== g.name) diff.push(`Renamed group "${old.name}" -> "${g.name}"`);
          if ((old.leadRatio || '') !== (g.leadRatio || '')) diff.push(`${g.name}: Lead ratio ${old.leadRatio || 'none'} -> ${g.leadRatio || 'none'}`);
          if ((old.joinerRatio || '') !== (g.joinerRatio || '')) diff.push(`${g.name}: Joiner ratio ${old.joinerRatio || 'none'} -> ${g.joinerRatio || 'none'}`);
          const sh = a => (a || []).filter(Boolean).join(', ') || 'none';
          if (sh(old.leadHeroes) !== sh(g.leadHeroes)) diff.push(`${g.name}: Lead heroes ${sh(g.leadHeroes)}`);
          if (sh(old.joinerHeroes) !== sh(g.joinerHeroes)) diff.push(`${g.name}: Joiner heroes ${sh(g.joinerHeroes)}`);
          const oL = (old.leads || []).map(x => x.id), nL = (g.leads || []).map(x => x.id);
          const aL = nL.filter(id => !oL.includes(id)), rL = oL.filter(id => !nL.includes(id));
          if (aL.length) diff.push(`${g.name}: +Lead ${aL.map(whoId).join(', ')}`);
          if (rL.length) diff.push(`${g.name}: -Lead ${rL.map(whoId).join(', ')}`);
          const oJ = (old.joiners || []).map(x => x.id), nJ = (g.joiners || []).map(x => x.id);
          const aJ = nJ.filter(id => !oJ.includes(id)), rJ = oJ.filter(id => !nJ.includes(id));
          if (aJ.length) diff.push(`${g.name}: +Joiner ${aJ.map(whoId).join(', ')}`);
          if (rJ.length) diff.push(`${g.name}: -Joiner ${rJ.map(whoId).join(', ')}`);
        });
        prev.forEach(old => { if (!q.groups.some(g => g.name === old.name) && !diff.some(d => d.startsWith(`Renamed group "${old.name}"`))) diff.push(`Removed group "${old.name}"`); });
        const log = [{ at: new Date().toISOString(), by: nameOf(s), tag: s.tag, changes: diff.length ? diff : [`Saved rally plan for ${q.date}`] }, ...(plan.log || [])].slice(0, 40);
        plan = { date: q.date, rev: plan.rev + 1, groups: q.groups, texts: plan.texts || {}, words: plan.words, log, by: s.name, at: new Date().toISOString() };
        planEditors[s.id] = { id: s.id, name: nameOf(s), tag: s.tag, editing: false, at: Date.now() };
        return { plan, editors: Object.values(planEditors) };
      },
      planPresence(q) {
        const s = who(q);
        const nowMs = Date.now();
        Object.keys(planEditors).forEach(id => { if (nowMs - planEditors[id].at > 90000) delete planEditors[id]; });
        if (q.leave) delete planEditors[s.id];
        else planEditors[s.id] = { id: s.id, name: nameOf(s), tag: s.tag, editing: !!q.editing, at: nowMs };
        const editors = Object.values(planEditors);
        const out = { editors, rev: plan.rev, by: plan.by, at: plan.at };
        if (q.rev !== undefined && Number(q.rev) !== plan.rev) out.plan = plan;
        return out;
      },
      assign(q) {
        const s = who(q);
        if (!['admin', 'planner'].includes(s.role)) fail('denied', 'Only admins and state planners can do this.');
        const next = JSON.parse(JSON.stringify({ groups: plan.groups || root.Core.GROUPS, texts: plan.texts || {} }));
        const missed = [];
        const did = [];
        q.changes.forEach(c => {
          if (root.Core.cellKey(root.Core.cellOf(next, c.id)) !== root.Core.cellKey(c.was)) missed.push(c.id);
          else {
            root.Core.setCell(next, c.id, c.to);
            const m = [...members, ...guests].find(x => x.id === c.id);
            did.push(`Assigned ${m ? nameOf(m) : c.id} = ${c.to.leads.map(l => `Lead ${l.g}`).concat(c.to.joins.map(j => j.g), c.to.text || []).join(', ') || 'empty'}`);
          }
        });
        const log = did.length ? [{ at: new Date().toISOString(), by: nameOf(s), tag: s.tag, changes: did }, ...(plan.log || [])].slice(0, 40) : (plan.log || []);
        plan = { date: q.date, rev: plan.rev + 1, ...next, words: plan.words, log, by: s.name, at: new Date().toISOString() };
        return { plan, missed };
      },
      saveBattle(q) { const m = who(q); attendance = attendance.filter(a => a.id !== m.id || a.date !== q.date); attendance.push({ id: m.id, date: q.date, answer: q.answer, slots: q.slots, at: new Date().toISOString() }); return mine(m); },
      changePin: q => mine(who(q)),
      deleteMe(q) { const m = who(q); members.splice(members.indexOf(m), 1); attendance = attendance.filter(a => a.id !== m.id); return {}; },
      list(q) { const s = who(q); const list = members.filter(m => settings.seeAll || s.role === 'planner' || reach(s, m)).map(m => ({ ...m, mine: reach(s, m) })); if (s.role !== 'rep') list.push(...guests); return { members: list, attendance: attendance.filter(a => list.some(m => m.id === a.id)), battle, settings, assigns: true, rechecks: true, edits: true, planRules: true, seen: seen.filter(a => list.some(m => m.id === a.id)), words: plan.words, ...(s.role === 'rep' ? {} : { plan, editors: Object.values(planEditors) }), ...(s.role === 'admin' ? { code, names } : {}) }; },
      verify(q) { const [m, s] = other(q); root.Core.judge(m, q.result, q.note || '', s.name, new Date().toISOString()); return { member: m }; },
      mark(q) {
        const s = who(q);
        if (s.role !== 'admin') fail('denied', 'Only an admin can do this.');
        if (Date.now() < Date.parse(q.date) + 12 * 36e5) fail('early', 'Marking opens when the battle starts, at UTC 12:00.');
        const missed = [];
        q.marks.forEach(c => {
          const old = seen.find(a => a.id === c.id && a.date === q.date);
          const there = old ? old.seen : '';
          if (there === c.to) return;
          if (there !== c.was) { missed.push(c.id); return; }
          seen = seen.filter(a => a !== old);
          if (c.to) seen.push({ date: q.date, id: c.id, seen: c.to, by: s.name, at: new Date().toISOString() });
        });
        return { seen: seen.filter(a => a.date === q.date), missed };
      },
      resetPin(q) { other(q); return { pin: '402817' }; },
      setWord(q) { who(q); if (q.word) plan.words[q.id] = { w: q.word, s: q.slots || '' }; else delete plan.words[q.id]; return { words: plan.words }; },
      saveGuests(q) {
        const s = who(q);
        const out = q.players.map(p => {
          const m = { id: p.id || `g${last += 1}`, tag: p.tag, name: p.name, rank: '', role: '', roleTag: '', at: new Date().toISOString(), by: s.name, word: p.word, chief: null, troops: Object.values(p.troops).some(Boolean) ? { ...p.troops, from: 'manual' } : null, check: null, manual: true, mine: false };
          const i = guests.findIndex(g => g.id === m.id);
          if (i < 0) guests.push(m); else guests[i] = m;
          attendance = attendance.filter(a => a.id !== m.id);
          if (p.answer) attendance.push({ id: m.id, date: battle, answer: p.answer, slots: p.slots, at: m.at });
          return m;
        });
        return { members: out, attendance: attendance.filter(a => out.some(m => m.id === a.id)) };
      },
      joinGuest(q) {
        who(q);
        const cell = root.Core.cellOf(plan, q.id);
        if (plan.groups && root.Core.isEmpty(root.Core.cellOf(plan, q.to))) root.Core.setCell(plan, q.to, cell);
        seen.filter(a => a.id === q.id && !seen.some(b => b.id === q.to && b.date === a.date)).forEach(a => seen.push({ ...a, id: q.to }));
        act.remove(q);
        return { plan };
      },
      remove(q) {
        seen = seen.filter(a => a.id !== q.id);
        const i = guests.findIndex(g => g.id === q.id);
        if (i >= 0) { guests.splice(i, 1); attendance = attendance.filter(a => a.id !== q.id); if (plan.groups) root.Core.setCell(plan, q.id, root.Core.EMPTY); return {}; }
        const [m] = other(q); members.splice(members.indexOf(m), 1); return {}; },
      setRole(q) { const [m] = other(q); m.role = q.role; m.roleTag = q.role === 'rep' ? q.roleTag : ''; return { member: m }; },
      setCode(q) { code = q.on ? 'DEMO-2345' : ''; return { code }; },
      setSettings(q) { ['closed', 'seeAll', 'date'].forEach(k => { if (q[k] !== undefined) settings[k] = q[k]; }); return { battle, settings }; }
    };
    return async q => {
      await new Promise(done => setTimeout(done, 60));
      try { return JSON.parse(JSON.stringify({ ...act[q.action](q), ok: true })); } catch (e) { return { ok: false, code: e.code || 'error', error: e.message }; }
    };
  }
  root.Demo = { create };
}(self));
