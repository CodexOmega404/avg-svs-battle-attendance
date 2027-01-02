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
        const ah = answer === 'no' ? '' : rnd() < 0.48 ? 'yes' : rnd() < 0.72 ? 'no' : '';
        attendance.push({ id, date: back(battle, n), answer, slots: answer === 'yes' ? (rnd() < 0.7 ? habit : pick(PATTERNS)) : '0000000000', autoHelp: ah, at: now });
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
    /* Invented heroes and ratios: this file is public, so nothing here may show how the state really fights */
    const demoGroups = JSON.parse(JSON.stringify(root.Core.GROUPS));
    Object.assign(demoGroups[0], { leadRatio: '40/30/30', ratio: '40/30/30', joinerRatio: '30/30/40', leadHeroes: ['natalia', 'molly', 'zinman'], joinerHeroes: ['jeronimo', 'flint', 'philly', 'alonso'], leads: [{ id: members[0].id, from: 0, to: 10 }, { id: members[1].id, from: 0, to: 10 }], joiners: [{ id: members[2].id, hero: '' }, { id: members[3].id, hero: '' }] });
    Object.assign(demoGroups[1], { leadRatio: '35/35/30', ratio: '35/35/30', joinerRatio: '30/40/30', leadHeroes: ['flint', 'philly', 'alonso'], joinerHeroes: ['natalia', 'molly', 'zinman', 'jeronimo'], leads: [{ id: members[7].id, from: 0, to: 10 }, { id: members[9].id, from: 0, to: 10 }] });
    const planEditors = {};
    const copies = {}; // the whole plan of every save, by the id of its line in the edit log, as firebase-plan.js keeps them
    const kept = p => { const id = `demo_${p.rev}`; p.log[0].id = id; p.log[0].rev = p.rev; copies[id] = JSON.parse(JSON.stringify({ groups: p.groups, texts: p.texts, brief: p.brief || {} })); return p; };
    let plan = { date: battle, rev: 1, groups: demoGroups, texts: {}, words: {}, log: [{ at: new Date(Date.now() - 2 * 36e5).toISOString(), by: 'Frostbite', tag: 'AAA', changes: ['DAZ primary: Lead heroes none -> natalia, molly, zinman', 'DAZ primary: Lead ratio 40/30/30 -> 34/33/33', 'DAZ primary: +Lead Snowfox, Ember', 'DAZ primary: -Joiner Hazel'] }], by: 'Frostbite', at: now };
    kept(plan);
    Object.assign(members[0], { role: 'admin', access: root.Core.sanitizeAccess('admin', root.Core.ROLE_PRESETS.site_admin, settings) });
    Object.assign(members[1], { role: 'rep', roleTag: 'AAA', access: root.Core.sanitizeAccess('rep', { ...root.Core.ROLE_PRESETS.rep_editor, viewAll: true }, settings) });
    if (members[2]) Object.assign(members[2], { role: 'planner', access: root.Core.sanitizeAccess('planner', root.Core.ROLE_PRESETS.planner, settings) });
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
    /* The castle map: a few players with a spot, made up like the rest */
    let castleOpen = false;
    let castle = null; // { rev, map, who, log }, made when it is first asked for, because castle.js comes later
    const castleNow = () => {
      if (!castle) castle = { rev: 1, who: {}, log: {}, map: root.Castle.rules.fresh({ spots: { [members[0].id]: [604, 592], [members[1].id]: [606, 598], [members[7].id]: [606, 594], [members[9].id]: [608, 596], [members[2].id]: [606, 590], [members[3].id]: [604, 590] }, spheres: { [members[0].id]: 4, [members[3].id]: 2 }, speeds: { [members[0].id]: { bonus: 15, pet: 6 } }, allySpeeds: { DAZ: { bonus: 10 } }, quads: { NW: '*', NE: 'ASH', SW: '*', SE: 'DAZ•AVG•BLS' }, holds: { C: 'DAZ', N: 'ASH', E: 'AVG', S: 'DAZ', W: '*' }, enemy: '9999' }) };
      return castle;
    };
    const castleAnswer = known => {
      const c = castleNow();
      if (known === String(c.rev)) return { rev: known, open: castleOpen };
      const people = {};
      [...members, ...guests].filter(m => c.map.spots[m.id]).forEach(m => { const w = c.who[m.id] || ['', 0]; people[m.id] = { name: nameOf(m), tag: m.tag, fc: (m.chief && m.chief.fc) || 0, group: w[0], lead: !!w[1] }; });
      return { rev: String(c.rev), open: castleOpen, map: c.map, people, by: 'Frostbite', at: now };
    };
    const castleMove = (from, to) => { if (castle) { const s = castle.map; [s.spots, s.spheres, s.speeds, castle.who].forEach(x => { if (x[from] !== undefined) { if (to !== from && x[to] === undefined) x[to] = x[from]; delete x[from]; } }); castle.rev += 1; } };
    const fail = (code, error) => { throw Object.assign(new Error(error), { code }); };
    const who = q => members.find(m => m.id === q.token) || fail('signin', 'Please sign in again.');
    const acc = m => root.Core.accessOf(m, settings, members);
    const need = (q, perm, msg) => { const s = who(q); const a = acc(s); if (!a || !a[perm]) fail('denied', msg || 'You do not have permission to do this.'); return [s, a]; };
    const open = m => (m.role ? { ...m, access: acc(m) } : { ...m, access: undefined });
    const ways = {}; // how the made-up players sign in
    const chosen = (m, q) => { ways[m.id] = q.key ? 'long' : q.password ? 'password' : 'pin'; return m; };
    const mine = m => ({ me: { ...open(m), fixed: undefined, way: ways[m.id] || 'password' }, passwords: true, battle, battles: attendance.filter(a => a.id === m.id), settings, versions: true, castle: { open: castleOpen }, token: m.id });
    const reach = (s, m) => { const a = acc(s); return !!a && (a.scope === 'all' || (s.roleTag && String(m.tag).toUpperCase() === String(s.roleTag).toUpperCase())); };
    const other = (q, perm, msg) => { const [s, a] = perm ? need(q, perm, msg) : [who(q), acc(who(q))]; const m = members.find(x => x.id === q.id); if (!m || !reach(s, m)) fail('denied', 'This member is not in your alliance.'); return [m, s, a]; };
    /* Earlier versions, as backend/Code.gs keeps them */
    const earlier = {};
    const Core = root.Core;
    const versionOf = (part, v) => ({ a: (v && v.at) || new Date().toISOString(), b: battle, v: Core.packPart(part, v) });
    const listOf = (m, was = m) => earlier[m.id] || { chief: was.chief ? [versionOf('chief', was.chief)] : [], troops: was.troops ? [versionOf('troops', was.troops)] : [] };
    const keep = (m, was) => { const old = listOf(m, was); earlier[m.id] = { chief: Core.addVersion(old.chief, versionOf('chief', m.chief)), troops: Core.addVersion(old.troops, versionOf('troops', m.troops)) }; };
    /* The log, as Code.gs keeps it: what each request of an admin changed */
    const log = [];
    const logged = (by, did, m, at) => log.unshift({ at: at || new Date().toISOString(), by, did, id: (m && m.id) || '', tag: (m && m.tag) || '', name: (m && m.name) || '' });
    const ago2 = hours => new Date(Date.now() - hours * 36e5).toISOString();
    [[50, 'Frostbite', 'corrected the name for the Roster to ༺Saffron༻', 'Saffron'], [47, 'Glacier', 'verified', 'Juniper'], [46, 'Glacier', 'asked to fix: Your lancers are one tier higher', 'Hazel'],
      [30, 'Frostbite', `changed the settings: next battle moved from ${back(battle, -1)} to ${battle}, back to every 28 days`, ''], [28, 'Frostbite', 'set the access: Alliance Rep (AAA · R4 Editor), new', 'Ember'], [26, 'Snowfox', 'Availability: First Half', 'Cinder'],
      [22, 'Frostbite', 'castle map: Snowfox = X:606 Y:590, new; Juniper = Frost Sphere 2, was 1; NW = enemy', ''], [20, 'Glacier', `marked who came on ${back(battle, 1)}, 31 players`, ''], [5, 'The member', 'confirmed the admin update', 'Old Pike'],
      [3, 'Frostbite', 'updated the profile: City power: 512.4 → 530.1; Helm: mythic-1-0 → mythic-1-1; Helm charms: 4/4/3 → 4/4/4', 'Juniper'], [2, 'Frostbite', `Rally plan (${battle}): DAZ primary: Lead heroes none -> natalia, molly, zinman; DAZ primary: Lead ratio 40/30/30 -> 34/33/33; DAZ primary: +Lead Snowfox, Ember; DAZ primary: -Joiner Hazel`, ''],
      [1, 'Snowfox', `Rally plan (${battle}): Brought back the plan that Frostbite saved on Dec 30, 2026, 14:05 UTC`, ''], [0.5, 'Frostbite', 'castle map: Snowfox = X:612 Y:596, was X:606 Y:590; Ember = X:608 Y:584, new; Hazel = off the map, was X:590 Y:600', '']]
      .forEach(([h, by, did, name]) => logged(by, did, members.find(m => m.name === name), ago2(h)));
    const act = {
      logs(q) { const a = acc(who(q)); if (!a || !a.pages.logs) fail('denied', 'Your role does not allow seeing the Logs.'); return { log, before: 0 }; },
      register(q) { if (code && String(q.code || '').toUpperCase() !== code) fail('code', 'The registration code is wrong.'); if (members.some(m => m.id === q.id)) fail('taken', 'This Account ID is already registered.'); const m = { id: q.id, name: q.name, tag: q.tag, rank: q.rank, role: '', roleTag: '', at: now, chief: null, troops: null, check: null, rally: null, mine: true }; members.push(m); return mine(chosen(m, q)); },
      login(q) { return mine(members.find(m => m.id === q.id) || fail('wrong', 'The Account ID, password or PIN is wrong.')); },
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
        const [m, s] = other(q, 'fixNames', 'You do not have permission to correct chief names.');
        const was = nameOf(m);
        if (q.own !== m.name || q.was !== was) fail('changed', 'This name has changed in the meantime. Please look again before you correct it.');
        const to = String(q.name || '').trim() || m.name;
        if (to !== was) {
          if (to === m.name) delete m.fixed; else m.fixed = { name: to, of: m.name, by: nameOf(s), at: new Date().toISOString() };
          noted(m.fixed ? 'corrected' : 'taken back', m, was, to, nameOf(s));
        }
        return { member: open(m), names };
      },
      saveChief(q) {
        const m = who(q);
        const was = { chief: m.chief, troops: m.troops };
        change(m, { chief: q.clear ? null : { ...q.chief, at: new Date().toISOString() } });
        keep(m, was);
        if (m.adminEdit) {
          m.adminEdit.before.chief = JSON.parse(JSON.stringify(m.chief));
          m.adminEdit.after.chief = JSON.parse(JSON.stringify(m.chief));
          if (!root.Core.adminDiff(m.adminEdit).fresh.length) delete m.adminEdit;
        }
        return mine(m);
      },
      saveTroops(q) {
        const m = who(q);
        const was = { chief: m.chief, troops: m.troops };
        change(m, { troops: q.clear ? null : { ...q.troops, at: new Date().toISOString() } });
        keep(m, was);
        if (m.adminEdit) {
          m.adminEdit.before.troops = JSON.parse(JSON.stringify(m.troops));
          m.adminEdit.after.troops = JSON.parse(JSON.stringify(m.troops));
          if (!root.Core.adminDiff(m.adminEdit).fresh.length) delete m.adminEdit;
        }
        return mine(m);
      },
      versions: q => listOf(who(q)),
      ackAdminEdit(q) { const m = who(q); delete m.adminEdit; return mine(m); },
      adminSave(q) {
        const [m, s, a] = other(q, 'editProfile', 'You do not have permission to edit member profiles.');
        const nowIso = new Date().toISOString();
        const snap = x => JSON.parse(JSON.stringify({ tag: x.tag || '', rank: x.rank || '', chief: x.chief || null, troops: x.troops || null }));
        const before = m.adminEdit && m.adminEdit.before ? JSON.parse(JSON.stringify(m.adminEdit.before)) : snap(m);
        const was = snap(m);
        const nextTag = q.tag !== undefined ? String(q.tag).trim() : m.tag;
        if (a.scope === 'own' && nextTag.toUpperCase() !== String(s.roleTag || '').toUpperCase()) fail('denied', 'You cannot move a member to another alliance.');
        const nextRank = q.rank !== undefined ? String(q.rank) : m.rank;
        const nextChief = q.chief !== undefined ? { ...q.chief, at: nowIso } : m.chief;
        const nextTroops = q.troops !== undefined ? { ...q.troops, at: nowIso } : m.troops;
        const diff = root.Core.adminDiff({ before: was, after: snap({ tag: nextTag, rank: nextRank, chief: nextChief, troops: nextTroops }) });
        if (!diff.fresh.length) return { member: open(m) };
        if (diff.hasAccount) { m.tag = nextTag; m.rank = nextRank; }
        if (diff.hasChief) m.chief = nextChief;
        if (diff.hasTroops) m.troops = nextTroops;
        const after = snap(m);
        if (m.id === s.id || !root.Core.adminDiff({ before, after }).fresh.length) delete m.adminEdit;
        else m.adminEdit = { by: nameOf(s), at: nowIso, before, after };
        root.Core.judge(m, 'ok', '', s.name, nowIso);
        return { member: open(m) };
      },
      saveRally(q) { const m = who(q); change(m, { rally: { ...q.rally, at: new Date().toISOString() } }); return mine(m); },
      savePlan(q) {
        const [s] = need(q, 'editPlan', 'Your role does not allow editing the Rally Plan.');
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
        const log = [{ at: new Date().toISOString(), by: nameOf(s), tag: s.tag, changes: (q.note ? [q.note] : []).concat(diff.length ? diff : [`Saved rally plan for ${q.date}`]) }, ...(plan.log || [])].slice(0, 40);
        plan = { date: q.date, rev: plan.rev + 1, groups: q.groups, texts: q.texts || plan.texts || {}, words: plan.words, log, by: s.name, at: new Date().toISOString() };
        kept(plan);
        planEditors[s.id] = { id: s.id, name: nameOf(s), tag: s.tag, editing: false, at: Date.now() };
        return { plan, editors: Object.values(planEditors) };
      },
      planCopy(q) { need(q, 'editPlan', 'Your role does not allow editing the Rally Plan.'); return { copy: copies[q.id] ? JSON.parse(JSON.stringify(copies[q.id])) : null }; },
      planPresence(q) {
        const s = who(q);
        const a = acc(s);
        if (!a || (!a.editPlan && !(a.pages && a.pages.plan))) fail('denied', 'Your role does not have access to the Rally Plan.');
        if (q.editing && !a.editPlan) fail('denied', 'Your role does not allow editing the Rally Plan.');
        const nowMs = Date.now();
        Object.keys(planEditors).forEach(id => { if (nowMs - planEditors[id].at > 90000) delete planEditors[id]; });
        if (a.editPlan) {
          if (q.leave) delete planEditors[s.id];
          else planEditors[s.id] = { id: s.id, name: nameOf(s), tag: s.tag, editing: !!q.editing, at: nowMs };
        }
        const editors = Object.values(planEditors);
        const out = { editors, rev: plan.rev, by: plan.by, at: plan.at };
        if (q.rev !== undefined && Number(q.rev) !== plan.rev) out.plan = plan;
        return out;
      },
      assign(q) {
        const [s] = need(q, 'editPlan', 'Only admins and state planners can do this.');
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
        if (did.length) kept(plan);
        return { plan, missed };
      },
      castle(q) {
        const a = acc(who(q));
        if (!(a && a.pages.castle) && !castleOpen) fail('closed', 'The castle map is not shown to players right now.');
        return castleAnswer(q.rev);
      },
      saveCastle(q) {
        const [s] = need(q, 'editCastle', 'Your role does not allow editing the castle map.');
        const c = castleNow();
        const missed = [];
        q.sets.forEach((set, n) => {
          const next = root.Castle.rules.apply(c.map, set);
          if (next.clash) { missed.push({ n, by: c.log[next.clash] || '' }); return; }
          c.map = next.state;
          set.forEach(x => { c.log[`${x.k}:${x.i}`] = nameOf(s); });
          const at = v => `X:${v[0]} Y:${v[1]}`;
          const moved = set.filter(x => x.k === 'spot').map(x => `${nameOf([...members, ...guests].find(m => m.id === x.i) || { name: x.i })} = ${x.to ? at(x.to) : 'off the map'}${x.was ? `, was ${at(x.was)}` : ', new'}`);
          if (moved.length) logged(s.name, `castle map: ${moved.join('; ')}`, { tag: s.tag });
        });
        Object.entries(q.who || {}).forEach(([id, w]) => { if (c.map.spots[id]) c.who[id] = w; });
        c.rev += 1;
        return { ...castleAnswer(), missed };
      },
      openCastle(q) {
        const [, a] = need(q, 'manageAdmins', 'Only a Super Admin can show the castle map to players.');
        if (a.scope !== 'all') fail('denied', 'Only a Super Admin can show the castle map to players.');
        castleOpen = !!q.open;
        return { open: castleOpen };
      },
      saveBattle(q) { const m = who(q); const autoHelp = q.answer !== 'no' && (q.autoHelp === 'yes' || q.autoHelp === 'no') ? q.autoHelp : ''; attendance = attendance.filter(a => a.id !== m.id || a.date !== q.date); attendance.push({ id: m.id, date: q.date, answer: q.answer, slots: q.slots, autoHelp, at: new Date().toISOString() }); return mine(m); },
      changePin: q => mine(chosen(who(q), q)),
      deleteMe(q) { const m = who(q); castleMove(m.id, m.id); members.splice(members.indexOf(m), 1); attendance = attendance.filter(a => a.id !== m.id); return {}; },
      list(q) {
        const s = who(q);
        const a = acc(s);
        if (!a) fail('denied', 'Only alliance representatives and admins can do this.');
        const everyone = a.scope === 'all' || !!a.viewAll;
        const seePlan = !!(a.pages && a.pages.plan) || !!a.editPlan;
        const list = members.filter(m => everyone || reach(s, m)).map(m => ({ ...open(m), mine: reach(s, m) }));
        if (seePlan || a.editProfile) {
          guests.filter(g => everyone || (s.roleTag && g.tag.toUpperCase() === s.roleTag.toUpperCase())).forEach(g => {
            list.push({ ...g, mine: a.scope === 'all' || !!(s.roleTag && g.tag.toUpperCase() === s.roleTag.toUpperCase()) });
          });
        }
        return {
          members: list,
          attendance: attendance.filter(x => list.some(m => m.id === x.id)),
          battle, settings, assigns: true, rechecks: true, edits: true, planRules: true, rbac: true, logs: true,
          seen: seen.filter(x => list.some(m => m.id === x.id)),
          words: plan.words,
          ...(seePlan ? { plan, editors: Object.values(planEditors) } : {}),
          ...(a.manageSettings ? { code } : {}),
          ...(a.fixNames || a.manageSettings || a.manageAdmins ? { names } : {})
        };
      },
      verify(q) { const [m, s] = other(q, 'verify', 'You do not have permission to verify members.'); root.Core.judge(m, q.result, q.note || '', s.name, new Date().toISOString()); return { member: open(m) }; },
      mark(q) {
        const [s, a] = need(q, 'markAttendance', 'Only admins can mark battle attendance.');
        if (Date.now() < Date.parse(q.date) + 12 * 36e5) fail('early', 'Marking opens when the battle starts, at UTC 12:00.');
        const missed = [];
        q.marks.forEach(c => {
          const target = members.find(x => x.id === c.id) || guests.find(x => x.id === c.id);
          if (!target || (a.scope === 'own' && String(target.tag).toUpperCase() !== String(s.roleTag || s.tag).toUpperCase())) { missed.push(c.id); return; }
          const old = seen.find(x => x.id === c.id && x.date === q.date);
          const there = old ? old.seen : '';
          if (there === c.to) return;
          if (there !== c.was) { missed.push(c.id); return; }
          seen = seen.filter(x => x !== old);
          if (c.to) seen.push({ date: q.date, id: c.id, seen: c.to, by: s.name, at: new Date().toISOString() });
        });
        return { seen: seen.filter(x => x.date === q.date), missed };
      },
      resetPin(q) {
        const [m, , a] = other(q, 'manageMembers', 'You do not have permission to reset PINs.');
        const ta = acc(m);
        if (m.role && (!a.manageAdmins || (a.scope === 'own' && ta && ta.scope === 'all'))) fail('denied', 'Only a Super Admin can reset the PIN of this staff member.');
        return { pin: '402817' };
      },
      setWord(q) { need(q, 'editPlan', 'Only admins and state planners can do this.'); if (q.word) plan.words[q.id] = { w: q.word, s: q.slots || '' }; else delete plan.words[q.id]; return { words: plan.words }; },
      saveGuests(q) {
        const s = who(q);
        const a = acc(s);
        if (!a || (!a.editPlan && !a.editProfile)) fail('denied', 'You do not have permission to add or edit players.');
        const ownTag = a.scope === 'own' ? String(s.roleTag || s.tag || '').toUpperCase() : '';
        const out = q.players.map(p => {
          if (ownTag && String(p.tag || '').toUpperCase() !== ownTag) fail('denied', 'You can only add or edit players in your own alliance.');
          const m = { id: p.id || `g${last += 1}`, tag: String(p.tag).toUpperCase(), name: p.name, rank: '', role: '', roleTag: '', at: new Date().toISOString(), by: s.name, word: p.word, chief: null, troops: Object.values(p.troops).some(Boolean) ? { ...p.troops, from: 'manual' } : null, check: null, manual: true, mine: true };
          const i = guests.findIndex(g => g.id === m.id);
          if (i < 0) guests.push(m); else guests[i] = m;
          attendance = attendance.filter(x => x.id !== m.id);
          if (p.answer) attendance.push({ id: m.id, date: battle, answer: p.answer, slots: p.slots, at: m.at });
          return m;
        });
        return { members: out, attendance: attendance.filter(x => out.some(m => m.id === x.id)) };
      },
      joinGuest(q) {
        const s = who(q);
        const a = acc(s);
        if (!a || (!a.editPlan && !a.editProfile)) fail('denied', 'You do not have permission to join players.');
        const cell = root.Core.cellOf(plan, q.id);
        if (plan.groups && root.Core.isEmpty(root.Core.cellOf(plan, q.to))) root.Core.setCell(plan, q.to, cell);
        seen.filter(x => x.id === q.id && !seen.some(b => b.id === q.to && b.date === x.date)).forEach(x => seen.push({ ...x, id: q.to }));
        castleMove(q.id, q.to);
        act.remove(q);
        return { plan };
      },
      remove(q) {
        if (who(q).id !== q.id) castleMove(q.id, q.id);
        seen = seen.filter(x => x.id !== q.id);
        const i = guests.findIndex(g => g.id === q.id);
        if (i >= 0) {
          const s = who(q);
          const a = acc(s);
          if (!a || (!a.editPlan && !a.editProfile)) fail('denied', 'You do not have permission to remove this player.');
          if (a.scope === 'own' && String(guests[i].tag).toUpperCase() !== String(s.roleTag || s.tag).toUpperCase()) fail('denied', 'You can only remove players in your own alliance.');
          guests.splice(i, 1); attendance = attendance.filter(x => x.id !== q.id); if (plan.groups) root.Core.setCell(plan, q.id, root.Core.EMPTY); return {};
        }
        const [m, s, a] = other(q, 'manageMembers', 'You do not have permission to remove members.');
        if (m.id === s.id) fail('denied', 'You cannot remove yourself here.');
        const ta = acc(m);
        if (m.role && (!a.manageAdmins || (a.scope === 'own' && ta && ta.scope === 'all'))) fail('denied', 'Only a Super Admin can remove this staff member.');
        members.splice(members.indexOf(m), 1); return {};
      },
      setRole(q) {
        const [m, s, a] = other(q, 'manageAdmins', 'Only a Super Admin or Alliance Admin can manage roles.');
        if (m.id === s.id) fail('denied', 'You cannot change your own role.');
        const isAllianceOnly = a.scope === 'own';
        const ta = acc(m);
        if (isAllianceOnly && ta && ta.scope === 'all') fail('denied', 'Only a Super Admin can change a state-wide admin or planner.');
        const preset = q.preset && root.Core.ROLE_PRESETS[q.preset] ? root.Core.ROLE_PRESETS[q.preset] : null;
        let role = q.role !== undefined ? String(q.role) : (preset ? preset.role : '');
        if (isAllianceOnly && role === 'planner') fail('denied', 'Only a Super Admin can assign Rally Planner or state-wide roles.');
        let rawAccess = q.access && typeof q.access === 'object' ? JSON.parse(JSON.stringify(q.access)) : (preset ? JSON.parse(JSON.stringify(preset)) : null);
        if (isAllianceOnly && role) {
          rawAccess = rawAccess || {};
          rawAccess.scope = 'own';
          rawAccess.manageSettings = false;
          rawAccess.editPlan = !!(ta && ta.editPlan); // the Rally Plan stays as a Super Admin set it
          rawAccess.pages = rawAccess.pages || {};
          rawAccess.pages.plan = !!(ta && ta.pages.plan);
          rawAccess.editCastle = !!(ta && ta.editCastle); // and so does the castle map
          rawAccess.pages.castle = !!(ta && ta.pages.castle);
          rawAccess.pages.logs = !!(ta && ta.pages.logs);
          if (!rawAccess.manageAdmins) rawAccess.pages.settings = false;
        }
        const nextAccess = role ? root.Core.sanitizeAccess(role, rawAccess, settings) : null;
        if (nextAccess && nextAccess.manageAdmins) role = 'admin';
        else if (isAllianceOnly && role === 'admin') role = 'rep';
        if (isSiteAdmin(m) && (!nextAccess || !nextAccess.manageAdmins || nextAccess.scope !== 'all')) {
          if (!members.some(x => x.id !== m.id && isSiteAdmin(x))) fail('denied', 'At least one Super Admin must remain.');
        }
        m.role = role;
        m.roleTag = role && nextAccess && nextAccess.scope === 'own' ? String(isAllianceOnly ? (s.roleTag || s.tag) : (q.roleTag || m.tag)).trim().toUpperCase() : '';
        if (role && (rawAccess || isAllianceOnly)) m.access = nextAccess; else delete m.access;
        return { member: open(m) };
      },
      setCode(q) { need(q, 'manageSettings', 'Only an admin with settings permission can do this.'); code = q.on ? 'DEMO-2345' : ''; return { code }; },
      setSettings(q) { need(q, 'manageSettings', 'Only an admin with settings permission can do this.'); ['closed', 'seeAll', 'date'].forEach(k => { if (q[k] !== undefined) settings[k] = q[k]; }); return { battle, settings }; }
    };
    return async q => {
      await new Promise(done => setTimeout(done, 60));
      try {
        const m = [...members, ...guests].find(x => x.id === q.id);
        const then = m && { id: m.id, tag: m.tag, name: m.name };
        const rev = plan.rev;
        const out = act[q.action](q);
        const did = {
          verify: () => ({ ok: 'verified', fix: `asked to fix: ${q.note}`, clear: 'took back the check of' }[q.result]), adminSave: () => 'updated the profile of', resetPin: () => 'reset the PIN of', remove: () => 'removed',
          fixName: () => (m.fixed ? `corrected the name for the Roster to ${m.fixed.name}` : 'took back the corrected name'), setWord: () => (m ? `Availability: ${q.word || 'automatic'}` : ''), joinGuest: () => 'joined the row added by hand with',
          setRole: () => (m.role ? `set the access: ${q.preset || m.role}` : 'took the role away'), setCode: () => (q.on ? 'made a new registration code' : 'turned the registration code off'), openCastle: () => (q.open ? 'showed the castle map to players' : 'hid the castle map from players'),
          setSettings: () => `changed the settings: ${q.closed !== undefined ? `registration ${q.closed ? 'closed' : 'open'}` : q.date !== undefined ? `next battle ${q.date || 'back to every 28 days'}` : 'older representatives'}`, saveGuests: () => `added ${q.players.length} players by hand`,
          mark: () => `marked who came on ${q.date}, ${q.marks.length} players`, saveCastle: () => 'castle map: changed', savePlan: () => (plan.rev > rev ? `Rally plan (${q.date}): ${plan.log[0].changes.join('; ')}` : ''), assign: () => (plan.rev > rev && plan.log[0] ? plan.log[0].changes.join('; ').replace(/^Assigned/, 'assigned') : '')
        }[q.action];
        if (did && did()) logged(nameOf(who(q)), did(), then);
        return JSON.parse(JSON.stringify({ ...out, ok: true }));
      } catch (e) { return { ok: false, code: e.code || 'error', error: e.message }; }
    };
  }
  /* The live battle board of the demo (battle-page.js), with the same answers as firebase-plan.js. Two made-up helpers work on it too, and a second tab of the same browser
     sees every change, so that editing together can be tried. Nothing leaves the browser. All names and results are invented. */
  function board({ battle, members, client }) {
    const items = new Map();
    const on = new Set();
    const onDesks = new Set();
    const desks = new Map();
    const me = { uid: `tab${Math.random().toString(36).slice(2, 7)}`, name: 'Other tab', tag: '' };
    const you = (members[0] && root.Core.named(members[0]).name) || 'You';
    const air = typeof BroadcastChannel === 'function' ? new BroadcastChannel(`svs-demo-board-${battle}`) : null;
    const tell = () => on.forEach(f => f.items([...items.values()].map(x => ({ ...x }))));
    const tellDesks = () => onDesks.forEach(f => f([...desks.values()].filter(d => d.uid !== me.uid)));
    const put = (list, by) => { list.forEach(({ id, ...f }) => { const x = { gone: false, ...items.get(id), gone: false, ...f, id, by, savedAt: Date.now() }; Object.keys(x).forEach(k => { if (x[k] === null) delete x[k]; }); items.set(id, x); }); tell(); };
    const save = (list, by) => { put(list, by); if (air) air.postMessage({ list, by }); };
    const desk = d => { desks.set(d.uid, { ...d, beat: Date.now() }); tellDesks(); if (air) air.postMessage({ desk: d }); };
    let full = false;
    let moved = false;
    if (air) {
      air.onmessage = ({ data: d }) => {
        if (d.list) put(d.list, d.by);
        if (d.desk) { desks.set(d.desk.uid, { ...d.desk, beat: Date.now() }); tellDesks(); if (d.desk.page === 'castle' && d.desk.sets && d.desk.sets !== '[]') client({ action: 'saveCastle', sets: JSON.parse(d.desk.sets) }); } // each tab has a made-up Sheet of its own
        if (d.gone) { desks.delete(d.gone); tellDesks(); }
        if (d.hello && full) air.postMessage({ all: [...items.values()], desks: [...desks.values()] });
        if (d.all && !full) { full = true; d.all.forEach(x => items.set(x.id, x)); d.desks.forEach(x => desks.set(x.uid, x)); tell(); tellDesks(); }
      };
      air.postMessage({ hello: 1 });
    }
    const pid = i => (members[i] ? { pid: members[i].id, name: root.Core.named(members[i]).name } : { name: `Lead ${i}` });
    const start = () => {
      if (full) return; // another tab has the board already
      full = true;
      const t = Date.now();
      const rally = (id, left, march, f) => ({ id, k: 'rally', foe: false, tag: 'DAZ', solo: false, start: t + (left - 300) * 1000, len: 300, march, ...f });
      put([{ id: 'set', k: 'set', usTag: 'BLS', foeTag: 'VIP', endAt: t + 3672e3 }, { id: 'total_0', k: 'total', at: t, us: 4908, them: 7862 }, { id: 'hold_0', k: 'hold', tag: 'BLS', foe: false, at: t - 122e3 },
        { id: `lead_${pid(0).pid}`, k: 'lead', foe: false, tag: 'DAZ', ...pid(0), off: 35, pet: 30, spot: '604,592', okAt: t - 9e5, petEnd: t + 52 * 6e4 }, { id: `lead_${pid(1).pid}`, k: 'lead', foe: false, tag: 'DAZ', ...pid(1), off: 37, pet: 32, spot: '606,598', okAt: t - 8e5, petEnd: t + 4 * 6e4 },
        { id: `lead_${pid(7).pid}`, k: 'lead', foe: false, tag: 'DAZ', ...pid(7), off: 34, pet: 29, spot: '608,600', okAt: t - 7e5 },
        ...[['Anvil', 36, 30, 'BLS', 48], ['Cobalt', 41, 35, 'BLS', 47], ['Otter', 36, 30, 'DAZ', 51], ['Heron', 37, 31, 'DAZ', 50], ['Kestrel', 36, 30, 'DAZ', 49], ['Marten', 38, 32, 'DAZ', 49]].map(([name, off, pet, tag, min]) => ({ id: `name_${tag}_${name}`.toLowerCase(), k: 'lead', foe: false, tag, name, off, pet, petEnd: t + min * 6e4, okAt: t - 6e5 })),
        rally('r_a', 41, 32, { ...pid(1), wave: 'DAZ Wave 1' }), rally('r_b', 43, 30, { ...pid(0), wave: 'DAZ Wave 1' }), rally('r_g', 43, 30, { name: 'Otter', tag: 'DAZ', wave: 'DAZ Wave 1' }), rally('r_c', 139, 36, { name: 'Boulder', tag: 'BLS' })], 'Ren');
      put([rally('r_d', 31, 38, { name: 'Polaris', tag: 'VIP', foe: true })], 'Mika');
      const helper = (name, page, doing) => desk({ uid: name, name, tag: 'AAA', page, on: doing, sets: '', n: 0 });
      helper('Mika', 'battle', ''); helper('Ren', 'battle', '');
      const later = (s, job) => setTimeout(() => { if (items.size && !items.get('set').gone) job(); }, s * 1000);
      const mark = (id, end, tag) => { const r = items.get(id); if (!r || r.gone || r.end) return; const at = Math.min(Date.now(), r.start + (r.len + r.march) * 1000); save([{ id, end, endAt: at }, ...(end === 'held' ? [] : [{ id: `hold_${id}`, k: 'hold', tag, foe: !!r.foe, at }])], 'Mika'); };
      later(5, () => helper('Mika', 'battle', 'fix:r_d'));
      later(11, () => { const r = items.get('r_d'); if (r && !r.end) save([{ id: 'r_d', start: r.start + 2000 }], 'Mika'); helper('Mika', 'battle', ''); });
      later(16, () => helper('Ren', 'battle', 'pic'));
      later(22, () => { save([['r_e', 'Aurora', 40], ['r_j', 'Meridian', 38], ['r_k', 'Solstice', 42]].map(([id, who, march]) => rally(id, 0, march, { name: who, tag: 'VIP', foe: true, start: Date.now() + (136 - 300 - march) * 1000 })), 'Ren'); helper('Ren', 'battle', ''); });
      later(75, () => mark('r_d', 'held'));
      later(79, () => ['r_a', 'r_b', 'r_g'].forEach(id => { const r = items.get(id); if (r && !r.end && !r.gone) save([{ id, end: 'recalled', endAt: Date.now() }], 'Mika'); }));
      /* They take the castle, DAZ lands 2 seconds behind them and hands it back to BLS */
      later(34, () => { const r = items.get('r_e'); if (!r) return; const land = r.start + (r.len + r.march + 2) * 1000; save([['r_f', 30, { name: 'Ibis' }], ['r_h', 33, { name: 'Lynx' }], ['r_i', 30, { name: 'Osprey' }]].map(([id, march, who]) => ({ ...rally(id, 0, march, { ...who, wave: 'DAZ Wave 2' }), start: land - (300 + march) * 1000 })), 'Ren'); });
      later(159, () => ['r_e', 'r_j', 'r_k'].forEach(id => mark(id, 'fell', 'VIP')));
      later(162, () => ['r_f', 'r_h', 'r_i'].forEach(id => mark(id, 'took', 'DAZ')));
      later(200, () => save([{ id: 'hold_back', k: 'hold', tag: 'BLS', foe: false, at: Date.now() }], 'Mika'));
      setInterval(() => ['Mika', 'Ren'].forEach(n => desks.has(n) && helper(n, 'battle', desks.get(n).on)), 50000);
    };
    setTimeout(start, 350);
    return {
      follow(b, f) { on.add(f); if (full) tell(); return () => on.delete(f); },
      save: async (b, list) => save(list, you),
      desks(b, f) { onDesks.add(f); tellDesks(); return () => onDesks.delete(f); },
      leave: async () => { if (air) air.postMessage({ gone: me.uid }); },
      desk: async (b, d) => {
        /* Somebody else is on the Castle Map too, and moves a city while you look */
        if (d.page === 'castle' && !moved && members[9]) {
          moved = true;
          const say = (sets, n) => desk({ uid: 'Ren', name: 'Ren', tag: 'AAA', page: 'castle', on: '', sets: JSON.stringify(sets), n });
          setTimeout(() => say([], 1), 1500);
          setTimeout(async () => {
            const now = await client({ action: 'castle' });
            const was = now.map && now.map.spots[members[9].id];
            const to = [608, 598];
            if (!was || String(was) === String(to)) return;
            const set = [{ k: 'spot', i: members[9].id, was, to }];
            say([set], 2);
            setTimeout(() => client({ action: 'saveCastle', sets: [set] }), 1200);
          }, 9000);
        }
        if (air) air.postMessage({ desk: { ...me, sets: '', n: 0, ...d } });
      }
    };
  }
  root.Demo = { create, board };
}(self));
