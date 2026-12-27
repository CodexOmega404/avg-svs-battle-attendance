/* The page without its private Google Sheet: made-up players, kept in memory only. Same answers as backend/Code.gs. */
(function (root) {
  'use strict';
  const NAMES = ['Frostbite', 'Ember', 'Snowfox', 'Juniper', 'Old Pike', 'Marrow', 'Cinder', 'Glacier', 'Pinecone', 'Hazel', 'Rook', 'Tundra', 'Birch', 'Maple', 'Drift', 'Quill', 'Saffron', 'Basalt', 'Wren', 'Onyx', 'Tallow', 'Bramble', 'Sable', 'Icicle', 'Flint', 'Mossy', 'Harbor', 'Zephyr', 'Lark', 'Copper', 'Nimbus', 'Thistle', 'Aspen', 'Dune', 'Pepper', 'Vesper', 'Badger', 'Clover', 'Nettle', 'Orchid', 'Comet', 'Ripple', 'Domino', 'Velvet', 'Walnut', 'Sprocket', 'Biscuit', 'Lantern'];
  const TAGS = ['AAA', 'BBB', 'CCC', 'DDD'];
  const PATTERNS = ['1111111111', '1111110000', '0000001111', '1111000000', '0011111100', '1111111111', '0000111111', '1100000011'];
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
    /* Bonuses and heroes for some, more for those who offer to lead */
    members.forEach((m, i) => {
      if (!m.chief || i % 3 === 1) { m.rally = null; return; }
      const lead = m.chief.fc === 10 && i % 2 === 0;
      const some = (list, p) => list.filter(() => rnd() < p);
      const stats = (types, low, wide, d) => Object.fromEntries(types.flatMap(t => root.Core.STATS.map(s => [t + s, Math.round((low + rnd() * wide) * 10 ** d) / 10 ** d])));
      m.rally = { wants: lead ? 'lead' : '', joiners: some(root.Core.JOINER_HEROES.slice(0, 8), 0.4), heroes: {}, stats: {}, report: {}, powers: {}, other: '', from: 'auto', at: now };
      if (!lead) return;
      if (rnd() < 0.8) some(root.Core.LEAD_HEROES.slice(0, 7), 0.6).forEach(h => { m.rally.heroes[h] = { stars: pick([4, 5, 5]), widget: pick([3, 5, 8, 10]) }; });
      if (rnd() < 0.5) m.rally.report = stats(['inf', 'lan', 'mrk'], 1700, 1200, 1);
      if (rnd() < 0.85) { m.rally.stats = stats(['all', 'inf', 'lan', 'mrk'], 250, 200, 2); m.rally.powers = { hero: 50 + Math.round(rnd() * 300) / 10, gear: 20 + Math.round(rnd() * 150) / 10, pet: 18 + Math.round(rnd() * 120) / 10, tech: 35 + Math.round(rnd() * 100) / 10 }; }
      m.troops = { inf: { fc: 10, t: 11 }, lan: { fc: 10, t: 11 }, mrk: { fc: 10, t: rnd() < 0.8 ? 11 : 10 }, from: 'auto', at: now };
    });
    let plan = { date: battle, rev: 0, groups: null, by: '', at: '' };
    Object.assign(members[0], { role: 'admin' });
    Object.assign(members[1], { role: 'rep', roleTag: 'AAA' });
    attendance = attendance.filter(a => !(a.date === battle && a.id === '900000004'));
    const fail = (code, error) => { throw Object.assign(new Error(error), { code }); };
    const who = q => members.find(m => m.id === q.token) || fail('signin', 'Please sign in again.');
    const mine = m => ({ me: m, battle, battles: attendance.filter(a => a.id === m.id), settings, token: m.id });
    const reach = (s, m) => s.role === 'admin' || (s.role === 'rep' && m.tag === s.roleTag);
    const other = q => { const s = who(q); const m = members.find(x => x.id === q.id); if (!m || !reach(s, m)) fail('denied', 'This member is not in your alliance.'); return [m, s]; };
    const act = {
      register(q) { if (code && String(q.code || '').toUpperCase() !== code) fail('code', 'The registration code is wrong.'); if (members.some(m => m.id === q.id)) fail('taken', 'This Account ID is already registered.'); const m = { id: q.id, name: q.name, tag: q.tag, rank: q.rank, role: '', roleTag: '', at: now, chief: null, troops: null, check: null, rally: null, mine: true }; members.push(m); return mine(m); },
      login(q) { return mine(members.find(m => m.id === q.id) || fail('wrong', 'The Account ID or the PIN is wrong.')); },
      loginKey() { return fail('wrong', 'The long code is wrong.'); },
      me: q => mine(who(q)),
      saveAccount(q) { const m = who(q); Object.assign(m, { name: q.name, tag: q.tag, rank: q.rank, check: null }); return mine(m); },
      saveChief(q) { const m = who(q); m.chief = { ...q.chief, at: new Date().toISOString() }; m.check = null; return mine(m); },
      saveTroops(q) { const m = who(q); m.troops = { ...q.troops, at: new Date().toISOString() }; m.check = null; return mine(m); },
      saveRally(q) { const m = who(q); m.rally = { ...q.rally, at: new Date().toISOString() }; m.check = null; return mine(m); },
      setTrust(q) { const m = members.find(x => x.id === q.id); m.trust = { level: q.level, note: q.note }; return { trust: m.trust }; },
      savePlan(q) { plan = { date: q.date, rev: plan.rev + 1, groups: q.groups, by: who(q).name, at: new Date().toISOString() }; return { plan }; },
      saveBattle(q) { const m = who(q); attendance = attendance.filter(a => a.id !== m.id || a.date !== q.date); attendance.push({ id: m.id, date: q.date, answer: q.answer, slots: q.slots, at: new Date().toISOString() }); return mine(m); },
      changePin: q => mine(who(q)),
      deleteMe(q) { const m = who(q); members.splice(members.indexOf(m), 1); attendance = attendance.filter(a => a.id !== m.id); return {}; },
      list(q) { const s = who(q); const list = members.filter(m => settings.seeAll || s.role === 'planner' || reach(s, m)).map(m => ({ ...m, mine: reach(s, m) })); return { members: list, attendance: attendance.filter(a => list.some(m => m.id === a.id)), battle, settings, ...(s.role === 'rep' ? {} : { plan }), ...(s.role === 'admin' ? { code } : {}) }; },
      verify(q) { const [m, s] = other(q); m.check = q.result === 'clear' ? null : { result: q.result, note: q.note || '', by: s.name, at: now }; return { member: m }; },
      resetPin(q) { other(q); return { pin: '402817' }; },
      remove(q) { const [m] = other(q); members.splice(members.indexOf(m), 1); return {}; },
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
