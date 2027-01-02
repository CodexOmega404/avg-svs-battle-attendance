/* The page Live Battle: who holds the castle, which rallies are on their way, what each of ours has to do, the exact start times for the in-game chat, and whether
   the battle can still be won. Every rally, every change of the castle and every leader is saved on its own (firebase-plan.js, followBoard), so several people can
   work at once. Loaded when somebody opens the page. `rules` works without a browser: tools/check_battle.js.
   Times are milliseconds in UTC, lengths are seconds. What the game does, and what nobody has confirmed yet: README.md, "Live Battle". */
(function (root) {
  'use strict';
  const LEN = 300; // a castle rally waits 5 minutes, on both sides (JP, 2 January 2027)
  const COVER = 20; // a rally of ours that lands at most this long after one of theirs covers it
  const BEHIND = 2; // DAZ retook the castle when it landed 2 seconds after the enemy, and failed when it came so late that they had filled it (JP, 2 January 2027)
  const MAIN = 30; // a main leader's march with the pet, on both sides (JP, 2 January 2027). Taken for an enemy leader whose march nobody knows yet.
  const PAIR = 2; // rallies with which BLS can take the castle (JP, after the battle of 2 January 2027)
  const TRIPLE = 3; // rallies, in the same second, that it takes to take it back from their triple (the same)
  const CLOSE = 6; // our guess at "too late": nobody has measured yet when they have filled it
  const TOGETHER = 5; // rallies of theirs that land at most this far apart are one blow, such as the triple one of that day
  const LATE = 6; // seconds before landing by which a recall has to be called
  const HOLD = 9000; // 2.5 hours in a row win at once
  const START = 12 * 36e5;
  const END = 17 * 36e5;
  const pad = n => String(n).padStart(2, '0');
  const dur = s => { const n = Math.max(0, Math.ceil(s)); const h = Math.floor(n / 3600); return h ? `${h}:${pad(Math.floor(n / 60) % 60)}:${pad(n % 60)}` : `${Math.floor(n / 60)}:${pad(n % 60)}`; };
  /* "1:30:45", "46:33" or "55" as seconds, NaN for anything else */
  const secs = x => { const a = String(x === undefined ? '' : x).trim().split(':'); return !a.length || a.length > 3 || a.some(v => !/^\d{1,5}$/.test(v)) || a.slice(1).some(v => +v > 59) ? NaN : a.reduce((n, v) => n * 60 + +v, 0); };
  const game = ms => new Date(Math.round(ms / 1000) * 1000).toISOString().slice(11, 19); // the game's own clock
  const clock = ms => { const d = new Date(Math.round(ms / 1000) * 1000); const h = d.getUTCHours(); return `${h % 12 || 12}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} ${h < 12 ? 'AM' : 'PM'}`; };

  /* What the saved items say at a moment. items: [{ id, k, gone, ... }] */
  function board(items, now, o) {
    const on = items.filter(x => !x.gone);
    const set = on.find(x => x.k === 'set') || {};
    const day = Date.parse(`${o.battle}T00:00:00Z`);
    const us = set.usTag || o.us || 'BLS';
    const foe = set.foeTag || o.foe || 'FOE';
    const endAt = set.endAt || day + END;
    const startAt = set.endAt ? set.endAt - (END - START) : day + START;
    const rallies = on.filter(x => x.k === 'rally').map(x => {
      const launch = x.start + (x.solo ? 0 : x.len === undefined ? LEN : x.len) * 1000;
      return { ...x, tag: x.tag || (x.foe ? foe : us), name: x.name || '', end: x.end || '', launch, land: launch + x.march * 1000 };
    }).sort((a, b) => a.land - b.land || (b.foe ? 1 : 0) - (a.foe ? 1 : 0) || (a.id < b.id ? -1 : 1));
    const holds = on.filter(x => x.k === 'hold' && x.at <= now).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    /* The same alliance again is no change */
    const turns = holds.filter((h, i) => !i || holds[i - 1].tag !== h.tag);
    const last = turns[turns.length - 1];
    const until = Math.min(now, endAt);
    const read = on.filter(x => x.k === 'total' && x.at <= now).sort((a, b) => b.at - a.at)[0];
    const from = read ? read.at : startAt;
    const tot = { us: read ? read.us : 0, foe: read ? read.them : 0, ours: 0 };
    turns.forEach((h, i) => {
      const a = Math.max(h.at, from);
      const b = Math.min(i + 1 < turns.length ? turns[i + 1].at : until, until);
      if (b > a) tot[h.tag === us ? 'us' : h.foe ? 'foe' : 'ours'] += (b - a) / 1000;
    });
    return {
      now, us, foe, need: set.need === undefined ? TRIPLE : set.need, needUs: set.needUs === undefined ? PAIR : set.needUs, endAt, startAt, rallies, turns, read, tot, holder: last ? last.tag : '', foeHolds: !!(last && last.foe), since: last ? last.at : 0,
      open: rallies.filter(r => !r.end), known: !!(read || turns.length), pages: o.pages || {},
      hits: rallies.filter(r => r.foe && r.end).map(r => ({ id: r.id, name: r.name, out: r.end, at: r.endAt || r.land })),
      waits: rallies.filter(r => r.foe && !r.end && r.land <= now && now - r.land < 180000)
    };
  }
  /* Can it still be won on total time? B: seconds that nobody else may take. While they hold, each second costs two: theirs grows, and one is gone for us. */
  function race(b) {
    const left = Math.max(0, Math.floor((b.endAt - b.now) / 1000));
    const behind = Math.round(b.tot.foe - b.tot.us);
    const B = left - behind; // a lead of ours may be spent too
    const row = b.holder ? b.since + HOLD * 1000 : 0;
    const tie = B === 0 && behind > 0; // on equal totals the one who got there first counts, and that are they
    return { left, behind, B, allow: Math.max(0, Math.min(HOLD - 1, left, Math.floor((B - 1) / 2))), lost: B < 0 || tie, won: behind < 0 && -behind > left, passes: b.holder === b.us && behind >= 0 && B > 0 ? b.now + (behind + 1) * 1000 : 0, row: row && row <= b.endAt && (b.holder === b.us || b.foeHolds) ? row : 0 };
  }
  const gap = (r, f) => Math.round((r.land - f.land) / 1000);
  /* The last landing of the blow that an enemy rally belongs to: only behind that one a counter-rally keeps the castle */
  function blow(f, b) {
    const all = b.rallies.filter(z => z.foe && (!z.end || z.id === f.id)).sort((x, y) => x.land - y.land);
    let n = all.findIndex(z => z.id === f.id);
    let first = n;
    if (n < 0) return { first: f, last: f, n: 1 };
    while (first > 0 && all[first].land - all[first - 1].land <= TOGETHER * 1000) first -= 1;
    while (n + 1 < all.length && all[n + 1].land - all[n].land <= TOGETHER * 1000) n += 1;
    return { first: all[first], last: all[n], n: n - first + 1 };
  }
  /* Ours that land soon enough after theirs to take the castle back. A rally of the alliance that holds it, begun before it did, counts too. */
  const coverOf = (f, b) => { const { last } = blow(f, b); return b.open.filter(r => !r.foe && gap(r, last) > 0 && gap(r, last) <= COVER); };
  /* How many it takes behind them: three against their triple, and no more than they send themselves */
  const wanted = (f, b) => Math.min(b.need, blow(f, b).n);
  /* What a rally of ours should do now. k: go, wait, ready, recall, unknown. f, h: the enemy rally it is about. by: until when */
  function advise(r, b) {
    const gone = b.now >= r.launch;
    const f = b.open.filter(z => z.foe && gap(r, z) > 0 && gap(r, z) <= COVER).pop();
    /* One of theirs lands with it or just after it, and would take the castle again */
    const after = r.tag !== b.us && b.open.find(z => z.foe && z.land > b.now && gap(z, r) >= 0 && gap(z, r) <= TOGETHER);
    if (b.foeHolds) {
      /* A recapture: BLS lands first. What comes behind it is for the enemy's answer. */
      const u = r.tag !== b.us && b.open.filter(z => !z.foe && z.tag === b.us && gap(r, z) > 0 && gap(r, z) <= COVER && z.land > b.now).pop();
      if (!u) return { k: 'go', t: 'land' };
      if (after) return { k: 'warn', t: 'early', f: after };
      return f && f.land > u.land ? { k: 'wait', t: 'keep', f, u } : { k: 'wait', t: 'second', u };
    }
    if (b.holder && r.tag === b.us && b.holder !== b.us) return { k: 'go', t: 'in' };
    if (after) return { k: 'warn', t: 'early', f: after };
    if (f && f.land > b.now) return { k: 'wait', t: 'keep', f };
    if (f && gap(r, f) < 4) return { k: 'go', t: 'close', f }; // nobody can answer and recall in that time
    if (f) return { k: 'unknown', t: 'ask', f }; // landed, and nobody has said yet who holds the castle
    if (!b.holder) return { k: 'ready', t: 'noholder' };
    const h = b.hits.filter(z => z.out === 'held' && r.land - z.at <= COVER * 1000 && r.land > z.at).pop();
    if (!gone && r.tag === b.us) return { k: 'ready', t: 'backup' };
    if (!gone && !h) return { k: 'ready', t: 'ready' };
    return { k: 'recall', t: h ? 'held' : 'own', h, by: Math.max(h ? h.at + 2000 : r.land - LATE * 1000, r.launch) };
  }
  /* All calls, the most pressing one first: { k, t, r, f, at, p } */
  function calls(b) {
    const out = [];
    const ours = b.open.filter(r => !r.foe && r.land > b.now);
    b.waits.forEach(f => out.push({ k: 'ask', t: 'held', f, at: f.land, p: b.now - 1e6 }));
    b.open.filter(r => r.foe && r.land > b.now).forEach((f, i, list) => {
      if (b.foeHolds && !ours.some(z => z.tag === b.us && z.land <= f.land)) return; // more of theirs, moving in
      if (list.slice(0, i).some(z => blow(f, b).first.id === blow(z, b).first.id)) return; // one call for a blow
      if (!coverOf(f, b).length) out.push({ k: 'warn', t: 'cover', f, last: blow(f, b).last, n: blow(f, b).n, next: ours.find(z => z.tag !== b.us && z.land > blow(f, b).last.land), at: f.land, p: Math.min(f.land - 14000, b.now + 30000) });
      else if (coverOf(f, b).length < wanted(f, b)) out.push({ k: 'warn', t: 'few', want: wanted(f, b), f, last: blow(f, b).last, n: coverOf(f, b).length, at: f.land, p: Math.min(f.land - 14000, b.now + 40000) });
      if (!b.foeHolds) out.push({ k: 'fill', t: 'fill', f, at: f.land, p: f.land - 14000 });
    });
    ours.forEach(r => {
      const a = advise(r, b);
      if (a.k === 'wait') out.push({ k: 'wait', t: a.t, r, f: a.f, u: a.u, at: r.land, p: (a.f || a.u).land - 1000 });
      if (a.t === 'early') out.push({ k: 'warn', t: 'early', r, f: a.f, at: r.land, p: r.land - 30000 });
      if (a.k === 'recall' && b.now >= a.by - 16000) out.push({ k: 'recall', t: a.t, r, f: a.h, at: r.land, p: a.by - 20000 });
      if (a.k === 'go' && (a.t === 'in' || r === ours[0])) out.push({ k: 'go', t: a.t, r, at: r.land, p: r.land - 25000 });
      if (a.k === 'go' && a.t === 'in') out.push({ k: 'warn', t: 'empty', r, at: r.land - 1000, p: b.now + 20000 });
    });
    /* DAZ has taken it back: it goes out, and BLS goes in. Not while another blow is close. */
    if (b.holder && !b.foeHolds && b.holder !== b.us && !ours.some(r => r.tag === b.us)) {
      const near = b.open.find(r => r.land > b.now && r.land - b.now < 30000 && (r.foe || r.tag !== b.us));
      out.push({ k: near ? 'wait' : 'go', t: 'hand', f: near, at: near ? near.land : 0, p: near ? near.land + 1000 : b.now });
    }
    if (b.foeHolds && !ours.length) out.push({ k: 'warn', t: 'take', at: 0, p: b.now });
    out.sort((x, y) => x.p - y.p || x.at - y.at);
    /* The same call for two who land together is one call */
    return out.filter((x, i) => {
      const y = out.slice(0, i).find(z => !z.same && z.k === x.k && z.t === x.t && z.r && x.r && Math.abs(z.at - x.at) <= 1000);
      if (!y) return true;
      y.with = [...(y.with || []), x.r]; x.same = true;
      return false;
    });
  }

  /* ---------- Exact start times ---------- */
  /* A leader is { name, off, pet, petEnd, late }: march seconds without and with the speed pet, when the pet ends, and how late the last rally landed.
     The pet counts when it still runs at the moment the troops leave. */
  const petRuns = (l, at) => !!(l.petEnd && l.pet && l.petEnd > at);
  const marchAt = (l, land) => (petRuns(l, land - l.pet * 1000) ? l.pet : l.off);
  /* Where a leader lands who starts at `start` */
  function landFrom(l, start) {
    const at = march => start + (LEN + march + (l.late || 0)) * 1000;
    return l.pet && marchAt(l, at(l.pet)) === l.pet ? at(l.pet) : at(l.off);
  }
  /* A time as somebody types it, "16:10:00", "16:10" or "4:10:00 PM", as the next such moment in UTC. One that passed in the last two hours counts as missed and stays in the past. NaN for anything else */
  function utc(text, now) {
    const m = /^\s*(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap]m)?\s*$/i.exec(String(text));
    if (!m) return NaN;
    const half = (m[4] || '').toLowerCase();
    if (+m[2] > 59 || +(m[3] || 0) > 59 || (half ? +m[1] < 1 || +m[1] > 12 : +m[1] > 23)) return NaN;
    const h = half ? (+m[1] % 12) + (half === 'pm' ? 12 : 0) : +m[1];
    const t = Math.floor(now / 864e5) * 864e5 + ((h * 60 + +m[2]) * 60 + +(m[3] || 0)) * 1000;
    return [t - 864e5, t, t + 864e5].find(x => x > now - 72e5);
  }
  /* Everybody lands together, or `step` seconds apart in the order of the list, or `at(i)` seconds after the first, and nobody has to start before `from`.
     o.land: the first landing is fixed, because a planner has set when the main leader starts. Then a start may lie in the past. */
  function together(list, o) {
    const len = o.len === undefined ? LEN : o.len;
    const need = (l, land) => (len + marchAt(l, land) + (l.late || 0)) * 1000;
    const off = o.at || (i => i * (o.step || 0));
    const at = (base, i) => base + off(i) * 1000;
    let base = o.land || Math.ceil(o.from / 1000) * 1000 + Math.max(0, ...list.map((l, i) => (len + Math.min(l.off, l.pet || l.off) + (l.late || 0) - off(i)) * 1000));
    for (let n = 0; !o.land && n < 4000 && list.some((l, i) => at(base, i) - need(l, at(base, i)) < o.from); n += 1) base += 1000;
    return list.map((l, i) => { const land = at(base, i); return { l, march: marchAt(l, land), start: land - need(l, land), land }; });
  }
  /* A recapture, as it went on 2 January 2027 (JP): BLS takes the castle, their counter-rally hits `delay` seconds later, and DAZ has to land `gap` seconds behind that.
     us, daz: leaders. All of DAZ lands in one second. A second wave, `second` seconds later, only when there are two whole ones of `size`: one triple is never split.
     All of it is worked out before anybody starts, from the delay that is expected. */
  function recapture(us, daz, o) {
    const size = o.size || TRIPLE;
    const wave = i => (o.second && daz.length >= 2 * size && i >= size ? 1 : 0);
    const first = us.length ? o.delay + o.gap : 0;
    const out = together([...us, ...daz], { from: o.from, land: o.land, at: i => (i < us.length ? 0 : first + wave(i - us.length) * (o.second || 0)) });
    return out.map((s, i) => ({ ...s, us: i < us.length, wave: i < us.length ? 0 : wave(i - us.length) }));
  }
  /* Defence. BLS holds the castle, and both sides wait 5 minutes and march about 30 seconds, so DAZ has to start about 2 seconds after they do (JP, 3 January 2027: 30 is the shortest).
     Nobody can wait for a message then. How long each leader waits once their rally starts. All land in one second, `behind` seconds after theirs: `gapS`, or later when
     the `size` fastest can't all make that. Who can't make that second either is left out. */
  function standby(list, foeMarch, gapS, now, size = TRIPLE) {
    const all = list.map(l => ({ l, march: marchAt(l, now + (LEN + foeMarch) * 1000) + (l.late || 0) })).sort((a, b) => a.march - b.march);
    if (!all.length) return [];
    const behind = Math.max(gapS, all[Math.min(size, all.length) - 1].march - foeMarch);
    return all.map(s => ({ ...s, behind, wait: foeMarch + behind - s.march })).filter(s => s.wait >= 0);
  }
  /* Too few can be on time: the fastest `size` land together as early as they can when they start at `from` or later, and `behind` says how late that is */
  function tooLate(list, f, size, from) {
    const fast = [...list].sort((x, y) => marchAt(x, from + 33e4) + (x.late || 0) - marchAt(y, from + 33e4) - (y.late || 0)).slice(0, size);
    return fast.length ? together(fast, { from }).map(s => ({ ...s, shows: Math.round((f.launch - s.start) / 1000), behind: Math.round((s.land - f.land) / 1000) })).sort((x, y) => x.start - y.start) : [];
  }
  /* Who of these leaders can still start and land at `land`, the one with the most time first */
  function stillCan(list, land, now) {
    return list.filter(l => l.off).map(l => { const march = marchAt(l, land); return { l, march, land, start: land - (LEN + march + (l.late || 0)) * 1000 }; }).filter(s => s.start > now + 2000).sort((a, b) => b.start - a.start);
  }
  /* How much later a wave has to land to be `gap` seconds behind the blow that is now known, or null when none of theirs lands near it */
  function shiftFor(land, b, gapS) {
    const near = b.open.filter(z => z.foe && z.land > b.now && Math.abs(z.land - land) <= 15000).sort((x, y) => Math.abs(x.land - land) - Math.abs(y.land - land))[0];
    if (!near) return null;
    const { last, n } = blow(near, b);
    return { f: last, n, by: Math.round((last.land + gapS * 1000 - land) / 1000), now: Math.round((land - last.land) / 1000) };
  }
  /* Just behind a rally of theirs. `shows`: their countdown at the moment ours has to start. */
  function behind(list, f, gapS, now, len = LEN) {
    const need = (l, land) => len + marchAt(l, land) + (l.late || 0);
    const land = f.land + gapS * 1000;
    return list.map(l => {
      const start = land - need(l, land) * 1000;
      return { l, march: marchAt(l, land), start, land, shows: Math.round((f.launch - start) / 1000), late: start < now, lands: Math.ceil((now + need(l, now + len * 1000) * 1000 - f.land) / 1000) };
    }).sort((a, b) => b.start - a.start);
  }
  /* The way the state's planners post it (JP, 2 January 2027): title, hour, minutes and seconds, landing. Starts on both sides of an hour get the hour each.
     The in-game chat takes 500 characters and 10 line breaks, so more than seven leaders make a second message. */
  /* A recapture in one message, so that DAZ stands by before BLS starts (JP's planners, 2 January 2027). null when it is too long for the game's chat: 10 line breaks, 500 characters */
  function postBoth(title, groups) {
    const all = groups.flatMap(g => g.out);
    const hours = new Set(all.map(s => game(s.start).slice(0, 2)));
    const one = hours.size === 1;
    const when = g => [...new Set(g.out.map(s => s.land).sort((x, y) => x - y).map(game))].join(' and ');
    /* By start time, whoever it is: some of DAZ start before the main leader of BLS */
    const rows = groups.flatMap(g => g.out.map(s => ({ s, tag: g.tag }))).sort((x, y) => x.s.start - y.s.start).map(({ s, tag }) => `${tag} ${s.l.name} - ${game(s.start).slice(one ? 3 : 0)}${s.l.est ? ' (estimate)' : ''}`);
    const ends = groups.map(g => `${g.tag} lands ${when(g)}`);
    const text = [title, one ? `${[...hours][0]} (UTC)` : '(UTC)', ...rows, ...(rows.length + ends.length > 8 ? [] : ['']), ...ends];
    return text.length > 11 || text.join('\n').length > 500 ? null : text.join('\n');
  }
  function post(title, list) {
    const out = [];
    for (let i = 0; i < list.length; i += 7) {
      const part = list.slice(i, i + 7);
      const hours = new Set(part.map(s => game(s.start).slice(0, 2)));
      const lands = [...new Set(part.map(s => s.land).sort((x, y) => x - y).map(game))];
      out.push([title, hours.size === 1 ? `${[...hours][0]} (UTC)` : '(UTC)', ...part.map(s => `${s.l.name} - ${game(s.start).slice(hours.size === 1 ? 3 : 0)}${s.l.est ? ' (estimate)' : ''}`), '', lands.length > 1 ? `Lands from ${lands[0]} to ${lands[lands.length - 1]}` : `Lands at ${lands[0]}`].join('\n'));
    }
    return out;
  }

  /* ---------- Reading a picture of the game ---------- */
  /* "#2931 [DAZ|Tim BLs" as { tag, name }. A reader takes ] for |, J or I. What stands small behind the name is somebody's partner alliance. */
  function whoIs(text) {
    const m = String(text || '').replace(/^[^[(]*/, '').match(/^[[(]+\s*([A-Za-z0-9]{3})\s*[\])|JIl!]?\s*(.*)$/);
    if (!m) return null;
    return { tag: m[1].toUpperCase(), name: m[2].replace(/[|©®™*~_"“”‘’=]+/g, ' ').replace(/\s+\S{0,2}$/, '').replace(/\s+[A-Z]{2}[A-Za-z]$/, '').trim().slice(0, 40) };
  }
  const plainName = s => String(s || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (x, i) => i);
    for (let i = 1; i <= a.length; i += 1) { const next = [i]; for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
    return row[b.length];
  }
  /* The leader that a read name most likely means, or null. list: [{ name }] */
  function closest(name, list) {
    const a = plainName(name);
    if (!a) return null;
    const all = list.map(l => ({ l, d: distance(a, plainName(l.name)) })).sort((x, y) => x.d - y.d);
    return all[0] && all[0].d <= Math.max(1, Math.floor(a.length / 4)) && (!all[1] || all[1].d > all[0].d) ? all[0].l : null;
  }
  /* Where the countdowns of the War page stand, and with them the leader of each rally. Sizes are for a screen 920 wide, measured on two of JP's pictures. */
  const TIME = /(\d{2})\s?:\s?(\d{2})\s?:?\s?(\d{0,2})/;
  function warRows(lines, width) {
    const s = width / 920;
    const mid = l => (l.y0 + l.y1) / 2;
    return lines.filter(l => l.x1 > 780 * s && l.x0 > 520 * s && TIME.test(l.text) && /[a-z]{3}/i.test(l.text)).map(l => {
      const head = lines.find(h => h.x0 < 120 * s && h.x1 < 330 * s && Math.abs(mid(h) - mid(l)) < 26 * s && /[a-z]{3}/i.test(h.text));
      return { y: mid(l), text: l.text, guard: !!head && /def|line/i.test(head.text), turret: lines.some(t => t.x1 < 330 * s && t.y0 > l.y0 && t.y0 < l.y0 + 420 * s && /tur+et/i.test(t.text)) };
    }).sort((a, b) => a.y - b.y).map(r => ({ ...r, who: r.y + (r.guard ? 303 : 74) * s, s }));
  }
  const timeOf = text => { const m = String(text).replace(/[oO]/g, '0').match(/(\d{1,2})\s?:\s?(\d{2})\s?:\s?(\d{2})/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : NaN; };
  /* The Castle Battle page: time left, who holds the castle, and the two totals */
  function occupation(lines) {
    const all = [...lines].sort((a, b) => a.y0 - b.y0);
    const at = re => all.find(l => re.test(l.text));
    const own = at(/my\s*alliance/i);
    const held = at(/occupied\s*by/i);
    const rank = at(/occupation\s*ranking/i);
    const time = all.find(l => /^\D{0,3}\d{2}:\d{2}:\d{2}\D{0,3}$/.test(l.text) && (!held || l.y0 < held.y0));
    if (!held || !own || !time) return null;
    const between = (a, b) => all.filter(l => l.y0 > a.y0 && (!b || l.y0 < b.y0));
    const tag = list => { const l = list.find(x => /[[(]\s*[A-Za-z0-9]{3}\s*[\])|]/.test(x.text)); const m = l && l.text.match(/[[(]\s*([A-Za-z0-9]{3})\s*[\])|]/g); return m ? m[m.length - 1].replace(/[^A-Za-z0-9]/g, '').toUpperCase() : ''; };
    const spot = (list, re) => { const l = list.find(x => re.test(x.text)); return l ? { x: l.x0, x1: l.x1, y0: l.y0, y1: l.y1 } : null; };
    const total = list => { const l = list.find(x => /total/i.test(x.text) && !Number.isNaN(timeOf(x.text))); return l ? timeOf(l.text) : NaN; };
    const mine = between(own, rank);
    const first = rank ? between(rank) : [];
    const us = { tag: tag(mine), total: total(mine) };
    const top = { tag: tag(first), total: total(first) };
    const over = between(held, own);
    const holder = tag(over);
    return { left: timeOf(time.text), holder, held: total(over), heldAt: spot(over, /total\s*occ/i), row: NaN, rowAt: spot(over, /contin/i), us, them: top.tag && top.tag !== us.tag ? top : { tag: holder !== us.tag ? holder : '', total: NaN } };
  }
  /* A rally on the board that a read one most likely is: the same leader, or nobody's name and the same countdown within four seconds. A rally can't be changed
     once it has started, so the same leader with a countdown more than a minute off has started a new one. */
  const sameRally = (list, x) => {
    const like = list.filter(r => !r.end && !!r.foe === !!x.foe && (r.tag === x.tag || !x.tag));
    const off = r => Math.abs(r.launch - x.launch);
    const a = plainName(x.name);
    const mine = a ? like.filter(r => r.name && distance(a, plainName(r.name)) <= Math.max(1, Math.floor(a.length / 4)) && off(r) <= 60000) : [];
    return [...mine, ...like.filter(r => (!a || !r.name) && off(r) <= 4000)].sort((p, q) => off(p) - off(q))[0] || null;
  };
  /* How old a picture is. Its name often says it ("Screenshot_20270102-155848.png", in the device's own time), then the file's date.
     null when neither can be right: phones that hand over a copy give it today's date. */
  function takenAt(file, now) {
    const m = String(file.name || '').match(/(20\d\d)[-_.]?(\d\d)[-_.]?(\d\d)\D{1,4}(\d\d)[-_.:hH]?(\d\d)[-_.:mM]?(\d\d)/);
    const t = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : NaN;
    const fits = x => x <= now + 2000 && now - x < 40 * 60000;
    if (fits(t)) return Math.min(t, now);
    return fits(file.lastModified) && now - file.lastModified > 5000 ? file.lastModified : null;
  }
  /* A War page says by how much a picture is older than now when one of its rallies is on the board already. rows: [{ left, foe, tag, name }] */
  function datedBy(rows, list, now) {
    const found = rows.map(x => {
      const a = plainName(x.name);
      const r = a && list.find(z => !z.end && !!z.foe === !!x.foe && z.tag === x.tag && plainName(z.name) === a && z.launch - x.left * 1000 <= now + 2000 && now - (z.launch - x.left * 1000) < 240000);
      return r ? r.launch - x.left * 1000 : NaN;
    }).filter(x => !Number.isNaN(x)).sort((p, q) => p - q);
    return found.length ? found[Math.floor(found.length / 2)] : null;
  }
  const twins = b => b.open.filter((r, i) => r.foe && b.open.slice(0, i).some(z => z.foe && z.tag === r.tag && Math.abs(z.launch - r.launch) <= 3000 && (!z.name || !r.name || plainName(z.name) === plainName(r.name))));

  const rules = { LEN, MAIN, PAIR, TRIPLE, standby, tooLate, landFrom, utc, wanted, stillCan, postBoth, COVER, BEHIND, CLOSE, HOLD, blow, recapture, shiftFor, dur, secs, game, clock, board, race, coverOf, advise, calls, petRuns, marchAt, together, behind, post, whoIs, closest, distance, warRows, timeOf, occupation, sameRally, takenAt, datedBy, twins };
  if (typeof module === 'object' && module.exports) { module.exports = { rules }; return; }
  root.Battle = { ...(root.Battle || {}), rules };
})(typeof window === 'object' ? window : globalThis);
