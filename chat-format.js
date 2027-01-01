/* Whiteout Survival Alliance & Group Chat Battle Plan Formatter.
   Uses the measured in-game chat limits & wide-space (\u3000) line-wrap logic from
   2931-wos-event-resource-guide (max 500 characters, max 10 real line breaks / 11 lines)
   so every copied message pastes cleanly without truncation or lost line breaks. */
(function (root) {
  'use strict';

  const CHAT_LIMIT = 500;
  const CHAT_MAX_BREAKS = 10;
  const CHAT_LINES = CHAT_MAX_BREAKS + 1; // 11 visual lines with real \n breaks
  const GAME_LINE = 316;
  const GAME_WIDE_SPACE = 17.5;
  const GAME_LETTERS = {
    5: " ',.Iijl",
    6: '()-:;`f',
    7: '!J[]rt{}•›',
    8: 'Lcsz',
    9: '"/?FS\\vxy▸',
    10: '#$*+0123456789<=>CETYZ^_ek|~',
    11: 'BKPRXabdghnopqu',
    12: 'AV',
    13: 'DGHNOU→',
    14: '&Q',
    15: '%w',
    16: 'm',
    18: '@MW',
  };
  const LETTER_WIDTH = Object.fromEntries(
    Object.entries(GAME_LETTERS).flatMap(([w, list]) => [...list].map((c) => [c, +w]))
  );

  function gameWidth(s) {
    const clean = String(s || '')
      .replace(/\ufe0f/g, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return [...clean].reduce(
      (sum, c) => sum + (LETTER_WIDTH[c] || (c.codePointAt(0) > 0x2000 ? 19 : 11)),
      0
    );
  }

  /* Fits an array of lines into one Whiteout Survival chat message (<= 500 chars, <= 10 real \n).
     When rows.length > 11, replaces the excess line breaks on the lines needing the least padding
     with ideographic full-width spaces (\u3000) + space so the game wraps them onto a new line
     automatically without spending a real line break. Returns null if it cannot fit cleanly. */
  function joinGameLines(rows) {
    const clean = rows.map((r) => String(r || '').replace(/\r?\n/g, ' ').trim()).filter((r) => r.length > 0);
    if (!clean.length) return { text: '', preview: '', wrapped: 0, chars: 0, breaks: 0 };

    const plain = clean.join('\n');
    const extra = clean.length - CHAT_LINES;
    if (extra <= 0) {
      if (plain.length > CHAT_LIMIT) return null;
      return {
        text: plain,
        preview: plain,
        wrapped: 0,
        chars: plain.length,
        breaks: Math.max(0, clean.length - 1),
      };
    }

    const gaps = clean.slice(0, -1).map((row, i) => {
      const nextWord = clean[i + 1].split(' ')[0] || '';
      const nextW = gameWidth(nextWord);
      const rowW = gameWidth(row);
      const wide = Math.max(0, Math.round((GAME_LINE - nextW / 2 - rowW) / GAME_WIDE_SPACE));
      return { i, wide: rowW < GAME_LINE - 16 ? wide : Infinity };
    });

    const chosen = [...gaps].sort((a, b) => a.wide - b.wide).slice(0, extra);
    if (chosen.length < extra || chosen.some((g) => !Number.isFinite(g.wide))) return null;

    const wrappedMap = new Map(chosen.map((g) => [g.i, g.wide]));
    const text = clean
      .map((row, i) => {
        if (i === clean.length - 1) return row;
        if (wrappedMap.has(i)) return `${row}${'\u3000'.repeat(wrappedMap.get(i))} `;
        return `${row}\n`;
      })
      .join('');

    const breaks = (text.match(/\n/g) || []).length;
    if (text.length > CHAT_LIMIT || breaks > CHAT_MAX_BREAKS) return null;
    return {
      text,
      preview: plain,
      wrapped: extra,
      chars: text.length,
      breaks,
    };
  }

  /* Splits a single overly-long comma-separated line (e.g. a 25-player Joiners list) into
     smaller lines without ever cutting a player name in half. */
  function breakLongLine(line, maxLen) {
    const str = String(line || '').trim();
    if (str.length <= maxLen) return [str];
    const colon = str.indexOf(': ');
    const prefix = colon > 0 && colon < 34 ? str.slice(0, colon + 2) : '';
    const contPrefix = prefix ? '  ' : '';
    const body = prefix ? str.slice(colon + 2) : str;
    const parts = body.includes(', ') ? body.split(', ') : body.split(' ');
    const sep = body.includes(', ') ? ', ' : ' ';
    const out = [];
    let cur = prefix;
    parts.forEach((p, idx) => {
      const lead = idx === 0 && cur === prefix ? '' : cur === contPrefix || cur === '' ? '' : sep;
      if (cur.length + lead.length + p.length <= maxLen || cur === prefix || cur === contPrefix || !cur) {
        cur += lead + p;
      } else {
        out.push(cur);
        cur = contPrefix + p;
      }
    });
    if (cur) out.push(cur);
    return out;
  }

  /* Packs a section's lines into 1 or more guaranteed game-chat-safe messages (<=500 chars, <=10 \n). */
  function packSection(title, rows) {
    const safeRows = [];
    rows.forEach((r) => {
      const line = String(r || '').trim();
      if (!line) return;
      safeRows.push(...breakLongLine(line, 360));
    });
    if (!safeRows.length) return [];

    const single = joinGameLines(safeRows);
    if (single) return [{ title, ...single }];

    const header = safeRows[0];
    const body = safeRows.slice(1);
    const chunks = [];
    let cur = [];

    const flush = () => {
      if (!cur.length) return;
      chunks.push(cur);
      cur = [];
    };

    body.forEach((line) => {
      const contHead = chunks.length > 0 ? `${header} (cont.)` : header;
      const trial = [contHead, ...cur, line];
      if (joinGameLines(trial)) {
        cur.push(line);
      } else if (cur.length) {
        flush();
        cur = [line];
      } else {
        const split = breakLongLine(line, 240);
        split.forEach((s) => {
          const h2 = chunks.length > 0 ? `${header} (cont.)` : header;
          if (joinGameLines([h2, ...cur, s])) cur.push(s);
          else { flush(); cur = [s]; }
        });
      }
    });
    flush();

    return chunks.map((lines, idx) => {
      const partHead = chunks.length > 1 ? `${header} (${idx + 1}/${chunks.length})` : header;
      const packed = joinGameLines([partHead, ...lines]) || {
        text: [partHead, ...lines].join('\n').slice(0, CHAT_LIMIT),
        preview: [partHead, ...lines].join('\n'),
        wrapped: 0,
        chars: [partHead, ...lines].join('\n').length,
        breaks: lines.length,
      };
      return {
        title: chunks.length > 1 ? `${title} (${idx + 1}/${chunks.length})` : title,
        ...packed,
      };
    });
  }

  function heroName(id) {
    if (!id) return '';
    const H = root.Heroes;
    const h = H && typeof H.byId === 'function' ? H.byId(id) : null;
    return h ? h.name : id;
  }

  function playerLabel(id, byId, withShift) {
    const m = byId && byId.get(id);
    const name = m ? m.name : id;
    if (!withShift || !m) return name;
    if (m.shift === 'first') return `${name} (1st)`;
    if (m.shift === 'second') return `${name} (2nd)`;
    return name;
  }

  function priorityName(val, byId) {
    if (!val) return '';
    const m = byId && byId.get(val);
    return m ? m.name : val;
  }

  const LEAD_TIMINGS = [
    { group: 'Castle Hours (UTC)', v: '12:00-13:00 UTC · H1', label: '12:00–13:00 UTC (Castle Hr 1)' },
    { group: 'Castle Hours (UTC)', v: '13:00-14:00 UTC · H2', label: '13:00–14:00 UTC (Castle Hr 2)' },
    { group: 'Castle Hours (UTC)', v: '14:00-15:00 UTC · H3', label: '14:00–15:00 UTC (Castle Hr 3)' },
    { group: 'Castle Hours (UTC)', v: '15:00-16:00 UTC · H4', label: '15:00–16:00 UTC (Castle Hr 4)' },
    { group: 'Castle Hours (UTC)', v: '16:00-17:00 UTC · H5', label: '16:00–17:00 UTC (Castle Hr 5)' },
    { group: 'Shifts & Backup', v: 'Full Battle', label: 'Full Battle (12:00–17:00 UTC)' },
    { group: 'Shifts & Backup', v: '1st Half · 12:00-14:30', label: '1st Half (12:00–14:30 UTC)' },
    { group: 'Shifts & Backup', v: '2nd Half · 14:30-17:00', label: '2nd Half (14:30–17:00 UTC)' },
    { group: 'Shifts & Backup', v: 'Plan B/+', label: 'Plan B/+' },
    { group: 'Shifts & Backup', v: 'Backup', label: 'Backup' },
    { group: 'Shifts & Backup', v: 'Flexible', label: 'Flexible' },
  ];

  /* A lead who takes over later: when, and why the lead before them stops. Both are optional and are kept as words in that lead's timing (40
     characters at most), so that every copy of the plan keeps them and the messages can show them as they are. The words from 34.5.0 still count. */
  const SWITCH_WHEN = ['mid', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'];
  const SWITCH_WHY = { pets: 'pet buffs end', leave: 'lead has to leave', swap: 'planned swap' };
  const HOUR_MARKS = { '14:00': '2hr', '15:00': '3hr', '16:00': '4hr' };
  function switchTiming(when, why) {
    const reason = SWITCH_WHY[why] || '';
    if (when === 'mid') return reason ? `at midpoint · ${reason}` : 'takes over at midpoint';
    if (when) return `from ${when} UTC${reason ? ` · ${reason}` : HOUR_MARKS[when] ? ` · ${HOUR_MARKS[when]} mark` : ''}`;
    return why === 'swap' ? 'takes over in a planned swap' : reason ? `takes over when ${reason}` : 'takes over later';
  }
  const SWITCHES = new Map(['', ...SWITCH_WHEN].flatMap((when) => ['', ...Object.keys(SWITCH_WHY)].map((why) => [switchTiming(when, why), { when, why }])));

  /* Who takes over this rally during the battle, and from whom: the nearest lead before them who is not only a reserve, or else the first lead of
     the rally. `from` is empty when nobody leads first. `at` is the place in g.leads. */
  function leadSwitches(g) {
    const leads = (g && Array.isArray(g.leads)) ? g.leads : [];
    return leads.flatMap((l, i) => {
      const t = SWITCHES.get(l.timing);
      if (!t) return [];
      const before = leads.slice(0, i).reverse().find((x) => !['Plan B/+', 'Backup', 'Flexible'].includes(x.timing)) || leads.find((x) => !SWITCHES.has(x.timing));
      return [{ id: l.id, timing: l.timing, ...t, from: before ? before.id : '', at: i }];
    });
  }

  /* A lead note replaces the lead order in the messages, and the timings with it. A switch is still said then, on its own line. */
  function switchLines(g, byId) {
    if (!g || !String(g.leadNote || '').trim()) return [];
    return leadSwitches(g).map((s) => {
      const pets = !s.when && s.why === 'pets';
      const head = pets ? 'When pet buffs end' : s.when === 'mid' ? 'At midpoint' : s.when ? `From ${s.when} UTC` : 'Later';
      const why = s.why && !pets ? ` (${SWITCH_WHY[s.why]})` : '';
      return [head, `${playerLabel(s.id, byId)} takes over${s.from ? ` from ${playerLabel(s.from, byId)}` : ''}${why}`];
    });
  }

  function autoLeadOrderLine(g, byId) {
    if (!g || !g.leads || !g.leads.length) return '';
    return g.leads
      .map((l) => {
        const timing = l && l.timing ? String(l.timing).trim() : '';
        const base = playerLabel(l.id, byId, !timing);
        return timing ? `${base} (${timing})` : base;
      })
      .join(' › ');
  }

  function leadOrderLine(g, byId) {
    if (g && g.leadNote && g.leadNote.trim()) {
      return g.leadNote.trim().replace(/\s*>\s*/g, ' › ');
    }
    return autoLeadOrderLine(g, byId);
  }

  function priorityPairs(heroes, priority, byId) {
    const list = [];
    const hArr = Array.isArray(heroes) ? heroes : [];
    const pArr = Array.isArray(priority) ? priority : [];
    for (let i = 0; i < hArr.length; i += 1) {
      const h = heroName(hArr[i]);
      const p = priorityName(pArr[i], byId);
      if (h && p) list.push(`${h} (${p})`);
      else if (h) list.push(h);
      else if (p) list.push(p);
    }
    return list;
  }

  /* Formats priority hero pairs as clean 2-per-line bullets when they fit inside Whiteout
     Survival's ~316px chat bubble, automatically falling back to 1-per-line for long player
     names so no name ever wraps awkwardly mid-line. */
  function pairLines(pairs) {
    if (!pairs.length) return [];
    const out = [];
    for (let i = 0; i < pairs.length; i += 2) {
      const chunk = pairs.slice(i, i + 2);
      const joined = `• ${chunk.join(' | ')}`;
      if (chunk.length === 2 && gameWidth(joined) > GAME_LINE) {
        chunk.forEach((item) => out.push(`• ${item}`));
      } else {
        out.push(joined);
      }
    }
    return out;
  }

  function alliancePrefix(groupName, allGroups) {
    const m = String(groupName || '').trim().match(/^([A-Za-z0-9]{2,5})[\s\-:]+(.+)$/);
    if (!m) return { tag: '', rest: String(groupName || '').trim() };
    const tag = m[1].toUpperCase();
    const sameTagCount = (allGroups || []).filter((g) => {
      const gm = String(g.name || '').trim().match(/^([A-Za-z0-9]{2,5})[\s\-:]+(.+)$/);
      return gm && gm[1].toUpperCase() === tag;
    }).length;
    if (sameTagCount >= 2 || /^(DAZ|ASH|HOT|AVG)$/i.test(tag)) {
      return { tag, rest: m[2].trim() };
    }
    return { tag: '', rest: String(groupName || '').trim() };
  }

  /* Structured, easy-to-scan Whiteout Survival chat card for one rally group (no raw markdown). */
  function groupRows(g, allGroups, byId) {
    const { tag, rest } = alliancePrefix(g.name, allGroups);
    const titleBase = tag ? rest : g.name;
    const header = tag ? `⚔️ [${tag}] ${titleBase.toUpperCase()}` : `⚔️ ${titleBase.toUpperCase()}`;
    const leadsStr = leadOrderLine(g, byId);
    const rows = [header];

    if (leadsStr) rows.push(`👑 Leads: ${leadsStr}`);
    switchLines(g, byId).forEach(([when, what]) => rows.push(`🔜 ${when}: ${what}`));

    const leadHeroes = (Array.isArray(g.leadHeroes) ? g.leadHeroes : []).filter(Boolean).map(heroName);
    const leadRatio = String(g.leadRatio || g.ratio || '').trim();
    if (leadHeroes.length || leadRatio) {
      const rPart = leadRatio ? ` (${leadRatio})` : '';
      rows.push(leadHeroes.length ? `🔥 Lead${rPart}: ${leadHeroes.join(' · ')}` : `🔥 Lead ratio: ${leadRatio}`);
    }

    const priPairs = priorityPairs(g.joinerHeroes, g.joinerPriority, byId);
    const jRatio = String(g.joinerRatio || '').trim();
    if (priPairs.length || jRatio) {
      const rPart = jRatio ? ` (${jRatio})` : '';
      if (priPairs.length) {
        rows.push(`⭐ Priority Joiners${rPart}:`);
        rows.push(...pairLines(priPairs));
      } else {
        rows.push(`⭐ Joiner ratio: ${jRatio}`);
      }
    }

    const altPairs = priorityPairs(g.altHeroes, g.altPriority, byId);
    const altLabel = String(g.altLabel || '').trim();
    const altRatio = String(g.altRatio || '').trim();
    if (altPairs.length || altLabel || altRatio) {
      const lbl = altLabel || 'Alt Joiners';
      const rPart = altRatio ? ` (${altRatio})` : '';
      if (altPairs.length) {
        rows.push(`🔄 ${lbl}${rPart}:`);
        rows.push(...pairLines(altPairs));
      } else {
        rows.push(`🔄 ${lbl}${rPart}`);
      }
    }

    if (g.joiners && g.joiners.length) {
      rows.push(`🛡️ Joiners: ${g.joiners.map((j) => playerLabel(j.id, byId, true)).join(', ')}`);
    }

    if (g.inspector && g.inspector.trim()) {
      rows.push(`🔍 Inspector: ${priorityName(g.inspector.trim(), byId)}`);
    }

    if (g.note && g.note.trim()) {
      rows.push(`📌 Note: ${g.note.trim()}`);
    }

    return { tag, title: tag ? `${tag} · ${rest}` : g.name, rows };
  }

  function formatBriefLines(kind, rawText) {
    const clean = String(rawText || '').trim();
    if (!clean) return [];
    const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return [];
    const heads = {
      extraLeads: '📋 EXTRA LEADS',
      pets: '🐾 PETS SCHEDULE',
      plans: '🗺️ SFC BATTLE PLANS',
    };
    const bullet = kind === 'plans' ? '▸ ' : '• ';
    const body = lines.map((l) => (/^[•▸\-*]/.test(l) ? l : `${bullet}${l}`));
    return [heads[kind] || kind.toUpperCase(), ...body];
  }

  function discordPriorityLines(heroes, priority, byId) {
    const out = [];
    const hArr = Array.isArray(heroes) ? heroes : [];
    const pArr = Array.isArray(priority) ? priority : [];
    for (let i = 0; i < Math.max(hArr.length, pArr.length); i += 1) {
      const h = heroName(hArr[i]);
      const p = priorityName(pArr[i], byId);
      if (h && p) out.push(`  - **${h}** — ${p}`);
      else if (h) out.push(`  - **${h}**`);
      else if (p) out.push(`  - ${p}`);
    }
    return out;
  }

  /* Rich Discord Markdown block for one rally group (headings, bold, inline code ratios, sub-bullets, quote notes). */
  function formatDiscordGroup(g, allGroups, byId) {
    const { tag, rest } = alliancePrefix(g.name, allGroups);
    const titleBase = tag ? `[${tag}] ${rest}` : g.name;
    const leadsStr = leadOrderLine(g, byId);
    const out = [`### ⚔️ ${titleBase}`];

    if (leadsStr) out.push(`- **👑 Leads:** ${leadsStr}`);
    switchLines(g, byId).forEach(([when, what]) => out.push(`- **🔜 ${when}:** ${what}`));

    const leadHeroes = (Array.isArray(g.leadHeroes) ? g.leadHeroes : []).filter(Boolean).map(heroName);
    const leadRatio = String(g.leadRatio || g.ratio || '').trim();
    if (leadHeroes.length || leadRatio) {
      const rPart = leadRatio ? ` \`${leadRatio}\`` : '';
      if (leadHeroes.length) {
        out.push(`- **🔥 Lead**${rPart}: ${leadHeroes.map((h) => `**${h}**`).join(' · ')}`);
      } else {
        out.push(`- **🔥 Lead Ratio:** \`${leadRatio}\``);
      }
    }

    const priLines = discordPriorityLines(g.joinerHeroes, g.joinerPriority, byId);
    const jRatio = String(g.joinerRatio || '').trim();
    if (priLines.length || jRatio) {
      const rPart = jRatio ? ` \`${jRatio}\`` : '';
      if (priLines.length) {
        out.push(`- **⭐ Priority Joiners**${rPart}:`);
        out.push(...priLines);
      } else {
        out.push(`- **⭐ Joiner Ratio:** \`${jRatio}\``);
      }
    }

    const altLines = discordPriorityLines(g.altHeroes, g.altPriority, byId);
    const altLabel = String(g.altLabel || '').trim();
    const altRatio = String(g.altRatio || '').trim();
    if (altLines.length || altLabel || altRatio) {
      const lbl = altLabel || 'Alt Joiners';
      const rPart = altRatio ? ` \`${altRatio}\`` : '';
      if (altLines.length) {
        out.push(`- **🔄 ${lbl}**${rPart}:`);
        out.push(...altLines);
      } else {
        out.push(`- **🔄 ${lbl}**${rPart}`);
      }
    }

    if (g.joiners && g.joiners.length) {
      out.push(`- **🛡️ Joiners (${g.joiners.length}):** ${g.joiners.map((j) => playerLabel(j.id, byId, true)).join(', ')}`);
    }

    if (g.inspector && g.inspector.trim()) {
      out.push(`- **🔍 Inspector:** ${priorityName(g.inspector.trim(), byId)}`);
    }

    if (g.note && g.note.trim()) {
      out.push(`> 📌 **Note:** ${g.note.trim()}`);
    }

    return out.join('\n');
  }

  function formatDiscordBrief(kind, rawText) {
    const clean = String(rawText || '').trim();
    if (!clean) return '';
    const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return '';
    const heads = {
      extraLeads: '### 📋 Extra Leads',
      pets: '### 🐾 Pets Schedule',
      plans: '### 🗺️ SFC Battle Plans',
    };
    const body = lines.map((l) => {
      const stripped = l.replace(/^[•▸\-*]\s*/, '');
      const colon = stripped.indexOf(': ');
      if (colon > 0 && colon <= 44 && !stripped.startsWith('**')) {
        return `- **${stripped.slice(0, colon)}:** ${stripped.slice(colon + 2)}`;
      }
      return `- ${stripped}`;
    });
    return [heads[kind] || `### ${kind}`, ...body].join('\n');
  }

  /* Builds ready-to-paste Alliance/Group Chat message cards, each containing both
     in-game text (<= 500 chars, <= 10 line breaks) and rich Discord Markdown (.discord).
     opts.mode: 'group' (one clear card per rally group, recommended) | 'pack' (pack short groups together) */
  function buildChatMessages(plan, byId, opts = {}) {
    const groups = (plan && Array.isArray(plan.groups)) ? plan.groups : [];
    const brief = (plan && plan.brief && typeof plan.brief === 'object') ? plan.brief : {};
    const mode = opts.mode === 'pack' ? 'pack' : 'group';
    const activeGroups = groups.filter((g) => {
      const hasHeroes = (g.leadHeroes || []).some(Boolean) || (g.joinerHeroes || []).some(Boolean) || (g.altHeroes || []).some(Boolean);
      const hasPlayers = (g.leads && g.leads.length) || (g.joiners && g.joiners.length);
      return hasHeroes || hasPlayers || g.leadRatio || g.joinerRatio || g.inspector || g.note || g.leadNote;
    });

    const messages = [];
    const pushWithDiscord = (packedCards, discordText) => {
      packedCards.forEach((card) => {
        messages.push({ ...card, discord: discordText });
      });
    };

    if (mode === 'pack') {
      let curRows = [];
      let curTitles = [];
      let curDiscord = [];
      const flushPacked = () => {
        if (!curRows.length) return;
        pushWithDiscord(packSection(curTitles.join(' + '), curRows), curDiscord.join('\n\n'));
        curRows = [];
        curTitles = [];
        curDiscord = [];
      };
      activeGroups.forEach((g) => {
        const built = groupRows(g, activeGroups, byId);
        const dBlock = formatDiscordGroup(g, activeGroups, byId);
        const candidate = curRows.length ? [...curRows, '━━━━━━━━━━', ...built.rows] : built.rows;
        if (curRows.length && joinGameLines(candidate)) {
          curRows = candidate;
          curTitles.push(built.title);
          curDiscord.push(dBlock);
        } else {
          flushPacked();
          curRows = built.rows;
          curTitles = [built.title];
          curDiscord = [dBlock];
        }
      });
      flushPacked();
    } else {
      activeGroups.forEach((g) => {
        const built = groupRows(g, activeGroups, byId);
        const dBlock = formatDiscordGroup(g, activeGroups, byId);
        pushWithDiscord(packSection(built.title, built.rows), dBlock);
      });
    }

    const briefSections = [
      ['extraLeads', 'Extra leads', brief.extraLeads],
      ['pets', 'Pets', brief.pets],
      ['plans', 'Plans', brief.plans],
    ]
      .map(([kind, title, raw]) => {
        const rows = formatBriefLines(kind, raw);
        return rows.length ? { title, rows, discord: formatDiscordBrief(kind, raw) } : null;
      })
      .filter(Boolean);

    if (mode === 'pack' && briefSections.length) {
      let curRows = [];
      let curTitles = [];
      let curDiscord = [];
      const flushBrief = () => {
        if (!curRows.length) return;
        pushWithDiscord(packSection(curTitles.join(' + '), curRows), curDiscord.join('\n\n'));
        curRows = [];
        curTitles = [];
        curDiscord = [];
      };
      briefSections.forEach((sec) => {
        const candidate = curRows.length ? [...curRows, '━━━━━━━━━━', ...sec.rows] : sec.rows;
        if (curRows.length && joinGameLines(candidate)) {
          curRows = candidate;
          curTitles.push(sec.title);
          curDiscord.push(sec.discord);
        } else {
          flushBrief();
          curRows = sec.rows;
          curTitles = [sec.title];
          curDiscord = [sec.discord];
        }
      });
      flushBrief();
    } else {
      briefSections.forEach((sec) => {
        pushWithDiscord(packSection(sec.title, sec.rows), sec.discord);
      });
    }
    return messages;
  }

  /* Clean Discord-formatted Markdown export for the full plan (headings, bold, inline ratios, nested bullets). */
  function buildDiscordText(plan, byId, dateLabel) {
    const groups = (plan && Array.isArray(plan.groups)) ? plan.groups : [];
    const brief = (plan && plan.brief && typeof plan.brief === 'object') ? plan.brief : {};
    const activeGroups = groups.filter((g) => {
      const hasHeroes = (g.leadHeroes || []).some(Boolean) || (g.joinerHeroes || []).some(Boolean) || (g.altHeroes || []).some(Boolean);
      const hasPlayers = (g.leads && g.leads.length) || (g.joiners && g.joiners.length);
      return hasHeroes || hasPlayers || g.leadRatio || g.joinerRatio || g.inspector || g.note || g.leadNote;
    });
    const sections = [dateLabel ? `## ⚔️ SvS Battle Plan (${dateLabel})` : '## ⚔️ SvS Battle Plan'];
    activeGroups.forEach((g) => {
      sections.push(formatDiscordGroup(g, activeGroups, byId));
    });
    const extraD = formatDiscordBrief('extraLeads', brief.extraLeads);
    if (extraD) sections.push(extraD);
    const petsD = formatDiscordBrief('pets', brief.pets);
    if (petsD) sections.push(petsD);
    const plansD = formatDiscordBrief('plans', brief.plans);
    if (plansD) sections.push(plansD);
    return sections.join('\n\n');
  }

  /* Complete sample SFC Battle Plan based on the previous SvS final battle setup
     so admins can preview both the editor layout and Alliance Chat export without
     touching any live Firestore or Sheet data. */
  /* All names here are made up: this file is public. */
  function buildDemoPlan() {
    const rawMembers = [
      ['d-bramble', 'Bramble', 'DAZ', 'full', 10, 620],
      ['d-fjord', 'Fjord', 'DAZ', 'full', 10, 595],
      ['d-cinder', 'Cinder', 'DAZ', 'full', 10, 580],
      ['d-juniper', 'Juniper', 'ASH', 'full', 10, 540],
      ['d-tarn', 'Tarn', 'ASH', 'full', 10, 515],
      ['d-qrs', 'QRS', 'DAZ', 'full', 9, 440],
      ['d-oakley', 'Oak ley', 'DAZ', 'full', 9, 410],
      ['d-ladymoss', 'Lady Moss', 'AVG', 'full', 9, 395],
      ['d-alder', 'Alder', 'DAZ', 'full', 9, 380],
      ['d-pip', 'Pip', 'DAZ', 'full', 10, 465],
      ['d-pippa', 'Pippa', 'DAZ', 'full', 10, 455],
      ['d-thistle', 'thistle', 'DAZ', 'full', 9, 370],
      ['d-hazel', 'Hazel', 'DAZ', 'full', 9, 360],
      ['d-oats', 'Oats', 'DAZ', 'full', 10, 445],
      ['d-comet', 'Comet', 'DAZ', 'full', 10, 470],
      ['d-burdock', 'Burdock', 'HOT', 'full', 10, 485],
      ['d-lichen', 'Lichen', 'DAZ', 'full', 9, 420],
      ['d-osprey', 'Osprey', 'DAZ', 'full', 9, 390],
      ['d-sweetmaple', 'Sweet Maple', 'DAZ', 'full', 9, 385],
      ['d-fig', 'Fig', 'DAZ', 'full', 9, 430],
      ['d-saffron', 'Saffron', 'DAZ', 'first', 9, 375],
      ['d-nutmeg', 'Nutmeg', 'DAZ', 'second', 9, 372],
      ['d-larch', 'Larch', 'HOT', 'full', 10, 460],
      ['d-flint', 'Flint', 'DAZ', 'full', 9, 405],
      ['d-barrydebrook', 'Barry De Brook', 'DAZ', 'full', 9, 415],
      ['d-rowan', 'Rowan', 'ASH', 'full', 9, 412],
      ['d-marlo', 'Marlo', 'ASH', 'full', 9, 425],
      ['d-clover', 'Clover', 'ASH', 'full', 9, 368],
      ['d-heath', 'Heath', 'ASH', 'full', 9, 365],
      ['d-bracken', 'Bracken', 'ASH', 'full', 9, 362],
      ['d-wren', 'Wren', 'ASH', 'full', 9, 418],
      ['d-stonebadger', 'StoneBadger', 'ASH', 'full', 10, 450],
      ['d-elm', 'Elm', 'HOT', 'full', 10, 448],
      ['d-poppylark', 'Poppy Lark', 'ASH', 'first', 9, 360],
      ['d-buttonbear', 'Button Bear', 'ASH', 'second', 9, 358],
      ['d-nettle', 'Nettle', 'ASH', 'full', 10, 442],
      ['d-kestrel', 'Kestrel', 'ASH', 'full', 9, 392],
      ['d-ladygale', 'Lady Gale', 'ASH', 'full', 9, 382],
      ['d-latch', 'Latch', 'ASH', 'full', 9, 408],
      ['d-mica', 'Mica', 'HOT', 'full', 9, 398],
      ['d-quill', 'Quill', 'ASH', 'full', 9, 404],
      ['d-gigglefrost', 'Gigglefrost', 'ASH', 'full', 10, 438],
      ['d-peppermint', 'PepperMint', 'ASH', 'full', 9, 402],
      ['d-sandyy', 'Sandyy', 'ASH', 'full', 9, 378],
      ['d-sorrel', 'Sorrel', 'ASH', 'full', 9, 374],
      ['d-emberfox', 'Ember Fox', 'ASH', 'full', 9, 366],
      ['d-dovetail', 'Dovetail', 'ASH', 'full', 9, 396],
      ['d-soba', 'Soba', 'ASH', 'full', 9, 364],
      ['d-aspen', 'Aspen', 'ASH', 'full', 9, 371],
      ['d-silverbirch', 'Silverbirch', 'ASH', 'full', 10, 434],
      ['d-cedar', 'Cedar', 'ASH', 'full', 9, 409],
      ['d-walrus', 'Walrus', 'ASH', 'full', 9, 376],
      ['d-moraine', 'Moraine', 'ASH', 'full', 9, 394],
      ['d-nimbus', 'Nimbus', 'ASH', 'full', 9, 399],
      ['d-novalee', 'Nova Lee', 'ASH', 'full', 9, 411],
      ['d-profelk', 'Prof Elk', 'ASH', 'full', 10, 436],
      ['d-sirsnowcap', 'Sir Snow Cap', 'ASH', 'first', 9, 355],
      ['d-zephyr', 'Zephyr', 'ASH', 'second', 9, 352],
      ['d-leglacier', 'Le Glacier', 'ASH', 'first', 9, 350],
      ['d-eider', 'Eider', 'ASH', 'first', 9, 348],
      ['d-abcdefg123', 'ABCDEFG 123', 'ASH', 'second', 9, 346],
      ['d-magma', 'MAGMA', 'ASH', 'second', 9, 344],
    ];

    const slotStr = (sh) => (sh === 'first' ? '1111100000' : sh === 'second' ? '0000011111' : '1111111111');
    const byId = new Map();
    rawMembers.forEach(([id, name, tag, shift, fc, power]) => {
      byId.set(id, {
        id,
        name,
        tag,
        shift,
        chief: { fc, power },
        a: { answer: 'yes', slots: slotStr(shift) },
      });
    });

    const lead = (id, timing = '') => ({ id, from: 0, to: 10, timing });
    const join = (id) => ({ id, hero: '' });

    const plan = {
      rev: 0,
      by: '',
      at: '',
      texts: {},
      log: [],
      dirty: false,
      groups: [
        {
          name: 'DAZ Primary rally',
          leadNote: '',
          ratio: '60/40/0',
          leadRatio: '60/40/0',
          joinerRatio: '60/40/0',
          leadHeroes: ['gatot', 'sonya', 'hendrik'],
          joinerHeroes: ['mia', 'renee', 'hendrik', 'patrick'],
          joinerPriority: ['d-comet', 'd-pippa', 'd-pip', 'd-oats'],
          altLabel: "Cinder's joiners",
          altRatio: '40/10/50',
          altHeroes: ['norah', 'reina', 'seo-yoon', 'jessie'],
          altPriority: ['d-pip', 'd-pippa', 'd-comet', 'd-oats'],
          inspector: 'Pip',
          note: '',
          leads: [lead('d-bramble'), lead('d-fjord', 'takes over when pet buffs end'), lead('d-cinder')],
          joiners: ['d-oakley', 'd-ladymoss', 'd-alder', 'd-pip', 'd-pippa', 'd-thistle', 'd-hazel', 'd-oats', 'd-comet'].map(join),
        },
        {
          name: 'DAZ Secondary rally',
          leadNote: '',
          ratio: '50/20/30',
          leadRatio: '50/20/30',
          joinerRatio: '40/4/56',
          leadHeroes: ['gatot', 'sonya', 'hendrik'],
          joinerHeroes: ['norah', 'norah', 'seo-yoon', 'jessie'],
          joinerPriority: ['d-larch', 'd-barrydebrook', 'd-lichen', 'd-flint'],
          altLabel: '',
          altRatio: '',
          altHeroes: ['', '', '', ''],
          altPriority: ['', '', '', ''],
          inspector: 'Larch',
          note: "QRS is flexible, based on who's available",
          leads: [lead('d-juniper'), lead('d-tarn'), lead('d-qrs', 'Flexible')],
          joiners: ['d-burdock', 'd-lichen', 'd-osprey', 'd-sweetmaple', 'd-fig', 'd-saffron', 'd-nutmeg', 'd-larch', 'd-flint', 'd-barrydebrook'].map(join),
        },
        {
          name: 'ASH GROUP 1',
          leadNote: '',
          ratio: '50/20/30',
          leadRatio: '50/20/30',
          joinerRatio: '40/4/56',
          leadHeroes: ['gatot', 'sonya', 'hendrik'],
          joinerHeroes: ['norah', 'norah', 'seo-yoon', 'jessie'],
          joinerPriority: ['d-stonebadger', 'd-marlo', 'd-wren', 'd-rowan'],
          altLabel: 'PLAN C joiners',
          altRatio: '460',
          altHeroes: ['mia', 'renee', 'hendrik', 'patrick'],
          altPriority: ['d-rowan', 'd-stonebadger', 'd-marlo', 'd-wren'],
          inspector: 'Elm',
          note: '',
          leads: [lead('d-fjord'), lead('d-bramble', 'takes over when pet buffs end')],
          joiners: ['d-rowan', 'd-marlo', 'd-clover', 'd-heath', 'd-bracken', 'd-wren', 'd-stonebadger', 'd-elm'].map(join),
        },
        {
          name: 'ASH GROUP 2',
          leadNote: '',
          ratio: '50/20/30',
          leadRatio: '50/20/30',
          joinerRatio: '40/4/56',
          leadHeroes: ['gatot', 'sonya', 'hendrik'],
          joinerHeroes: ['norah', 'norah', 'seo-yoon', 'jessie'],
          joinerPriority: ['d-nettle', 'd-gigglefrost', 'd-latch', 'd-quill'],
          altLabel: '',
          altRatio: '',
          altHeroes: ['', '', '', ''],
          altPriority: ['', '', '', ''],
          inspector: 'Nettle',
          note: '',
          leads: [lead('d-cinder'), lead('d-fjord', 'from 16:00 UTC · 4hr mark')],
          joiners: ['d-poppylark', 'd-buttonbear', 'd-nettle', 'd-kestrel', 'd-ladygale', 'd-latch', 'd-mica', 'd-quill', 'd-gigglefrost'].map(join),
        },
        {
          name: 'ASH GROUP 3',
          leadNote: '',
          ratio: '50/20/30',
          leadRatio: '50/20/30',
          joinerRatio: '',
          leadHeroes: ['gatot', 'sonya', 'hendrik'],
          joinerHeroes: ['norah', 'norah', 'patrick', 'jessie'],
          joinerPriority: ['d-silverbirch', 'd-cedar', 'd-peppermint', 'd-dovetail'],
          altLabel: '',
          altRatio: '',
          altHeroes: ['', '', '', ''],
          altPriority: ['', '', '', ''],
          inspector: 'Silverbirch',
          note: '',
          leads: [lead('d-tarn'), lead('d-juniper', 'from 14:00 UTC · 2hr mark')],
          joiners: ['d-peppermint', 'd-sandyy', 'd-sorrel', 'd-emberfox', 'd-dovetail', 'd-soba', 'd-aspen', 'd-silverbirch', 'd-cedar'].map(join),
        },
        {
          name: 'ASH GROUP 4',
          leadNote: 'Juniper, then (Burdock/ as available) if we move to plan B/+',
          ratio: '50/20/30',
          leadRatio: '50/20/30',
          joinerRatio: '',
          leadHeroes: ['gatot', 'sonya', 'hendrik'],
          joinerHeroes: ['norah', 'norah', 'patrick', 'jessie'],
          joinerPriority: ['d-profelk', 'd-novalee', 'd-nimbus', 'd-moraine'],
          altLabel: '',
          altRatio: '',
          altHeroes: ['', '', '', ''],
          altPriority: ['', '', '', ''],
          inspector: 'Prof Elk',
          note: '',
          leads: [lead('d-juniper'), lead('d-burdock', 'Plan B/+')],
          joiners: ['d-walrus', 'd-moraine', 'd-nimbus', 'd-novalee', 'd-profelk', 'd-sirsnowcap', 'd-zephyr', 'd-leglacier', 'd-eider', 'd-abcdefg123', 'd-magma'].map(join),
        },
      ],
      brief: {
        extraLeads: 'Backup: Burdock [added into plan already, may be replaced by an "as available" person], Oak ley, Fig\nAs available: YZ, Fern, Dill, Sage',
        pets: 'Pets at start: Bramble (DAZ), Juniper (ASH)\nDAZ/ Pets at 2 hours: Fjord, Tarn\nPets at 3 hours, swap in to DAZ at 4 hour mark: Cinder, Burdock/ as available crew',
        plans: 'Plan A: DAZ holds SFC majority of time; pairs launch 2 waves of counter rallies from ASH\nPlan B: DAZ still to hold majority; add the secondary rally from DAZ onto the end of ASH counters (manually kick garrison if ASH captures), add Burdock/ as available leads to ASH\nPlan C: Split time between alliances; doubles from DAZ, quad from ASH (Fjord/Bramble swap over to gen 8, 460)',
      },
    };

    return { plan, byId };
  }

  const api = {
    CHAT_LIMIT,
    CHAT_MAX_BREAKS,
    CHAT_LINES,
    LEAD_TIMINGS,
    leadSwitches,
    SWITCH_WHEN,
    switchTiming,
    gameWidth,
    joinGameLines,
    packSection,
    autoLeadOrderLine,
    leadOrderLine,
    buildChatMessages,
    buildDiscordText,
    buildDemoPlan,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ChatFormat = api;
}(typeof self !== 'undefined' ? self : global));
