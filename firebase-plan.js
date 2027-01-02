/* Zero-build Firebase Firestore adapter for the Admin Roster & Rally Plan.
   Admins sign in ONLY with their existing Account ID + PIN (zero Google Sign-In buttons or popups). The tracker's script then gives the page a pass, which signs
   it in to Firebase (backend/Code.gs, firebasePass_), and firestore.rules go by what the pass says.
   Leaves the existing Google Sheet backend untouched while giving Rally Plan and Roster Assignments
   real-time sync, live multi-admin presence, server-enforced conflict guardrails, and immutable edit logs. */

import { initializeApp, deleteApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  initializeAuth,
  browserSessionPersistence,
  inMemoryPersistence,
  signInAnonymously,
  signInWithCustomToken,
  signOut,
  onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  collection,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  onSnapshot,
  setDoc,
  deleteDoc,
  writeBatch,
  deleteField,
  runTransaction,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

const PRESENCE_TTL_MS = 90000;

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

let app = null;
let auth = null;
let db = null;
let initPromise = null;
let connectPromise = null;
let available = false;
let currentUid = '';
let databaseId = '';
let lastState = { ready: false, available: false, connected: false, needsAnon: false, failed: false, uid: '', pass: '' };
const listeners = [];

/* ---------- The pass ----------
   Only the tracker's script knows who is on the staff, so it signs a pass that says who somebody is and whether they may see or edit the plan. Firebase takes it
   as their sign-in. It lasts some hours, and while the plan is followed the page asks for a new one every hour, so a role that was taken away ends here too.
   While the script has no key to sign with, or can't be reached, the page signs in without a name, as it did before there were passes. That is enough until the
   rules in Firebase ask for a pass. Afterwards the page says that the live plan can't be reached. */
const RENEW_MS = 3600000;
const AGAIN_MS = 300000; // after a pass could not be had
let passes = null; // from app.js: on() is there a key, who() is signed in to the tracker, get() asks the script
let pass = null; // the one in use: { name, tag, ends, renewAt }
let passFailedAt = 0;
let renewing = null;
let clearing = null;
let following = 0; // how many lists are followed live

async function readPass(user, hours) {
  pass = null;
  if (!user || user.isAnonymous) return;
  const { claims } = await user.getIdTokenResult();
  const says = claims && claims.svs;
  if (!says) return;
  /* How long a new one lasts is counted from now, because the device's own clock may be wrong. One from before a reload is replaced soon. */
  pass = { name: says.name, tag: says.tag, ends: hours ? Date.now() + hours * 3600000 : Number(says.until) || 0, renewAt: hours ? Date.now() + RENEW_MS : 0 };
}
/* Is this browser signed in to Firebase as it should be right now? */
function signedIn() {
  const user = auth && auth.currentUser;
  if (!user) return false;
  const wants = !!(passes && passes.on());
  if (user.isAnonymous || !passes) return !wants || Date.now() - passFailedAt < AGAIN_MS;
  return !!pass && user.uid === String(passes.who()) && Date.now() < pass.ends - 60000;
}
/* Signs in with a new pass. Says false when there is none to be had, and never throws. */
function renew() {
  if (!available || !passes || !passes.on()) return Promise.resolve(false);
  if (!renewing) {
    renewing = (async () => {
      try {
        const who = String(passes.who());
        const got = await passes.get();
        if (!got || !got.pass || String(passes.who()) !== who) throw new Error('no pass');
        const { user } = await signInWithCustomToken(auth, got.pass);
        if (String(passes.who()) !== who) { await signOut(auth); throw new Error('signed out meanwhile'); }
        await readPass(user, Number(got.hours) || 1);
        if (!pass) throw new Error('the pass says nothing');
        passFailedAt = 0;
        return true;
      } catch (err) {
        console.warn('No pass for the live Rally Plan:', (err && (err.code || err.message)) || err);
        passFailedAt = Date.now();
        return false;
      } finally { renewing = null; }
    })();
  }
  return renewing;
}
const passState = () => (pass ? 'ok' : passes && passes.on() ? 'failed' : 'none');
function keepFresh() {
  if (!following || document.hidden || !passes || !passes.on()) return;
  if (Date.now() > Math.max(pass ? pass.renewAt : 0, passFailedAt ? passFailedAt + AGAIN_MS : 0)) renew().then((ok) => { if (ok) emit({ uid: currentUid, pass: passState() }); });
}
/* Runs something in Firebase. When it is refused, the pass may be out of date: once more with a new one. */
async function allowed(job) {
  try {
    return await job();
  } catch (err) {
    if (!err || err.code !== 'permission-denied' || !(await renew())) throw err;
    return job();
  }
}
/* Follows something live: start(good, bad) begins and returns how to stop. After a refusal it begins again with a new pass, and when that is refused too,
   the page learns that the live plan is out of reach. */
function follow(start, bad) {
  let stop = () => {};
  let over = false;
  let tried = false;
  following += 1;
  const go = () => {
    stop = start(() => { tried = false; }, async (err) => {
      if (over) return;
      if (err && err.code === 'permission-denied') {
        if (!tried) {
          tried = true;
          if (await renew()) { if (!over) go(); return; }
        }
        if (!over && lastState.connected) emit({ connected: false, failed: true, pass: passState() });
      }
      if (!over) bad(err);
    });
  };
  go();
  return () => { if (!over) { over = true; following -= 1; stop(); } };
}
/* Whose name a change carries: the one in the pass, because the rules compare them */
function signer(user, by, byId, tag) {
  return {
    by: pass ? pass.name : clampStr(by || 'Admin', 60) || 'Admin',
    byId: pass ? user.uid : safeId(byId || user.uid, 30),
    tag: pass ? pass.tag : clampStr(tag || '', 10),
  };
}

function handleFirestoreError(error, operationType, path) {
  const user = auth && auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user ? user.uid : undefined,
      isAnonymous: user ? user.isAnonymous : undefined,
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  const out = new Error(JSON.stringify(errInfo));
  if (error && error.code) out.code = error.code;
  throw out;
}

function clampStr(v, max) {
  return String(v === null || v === undefined ? '' : v).trim().slice(0, max);
}

function safeId(v, max) {
  const cleaned = clampStr(v, max).replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned || 'admin';
}

function tsToIso(ts) {
  if (!ts) return new Date().toISOString();
  if (typeof ts.toDate === 'function') return ts.toDate().toISOString();
  if (ts instanceof Date) return ts.toISOString();
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

function cleanHeroSlots(arr, count) {
  const out = [];
  const src = Array.isArray(arr) ? arr : [];
  for (let i = 0; i < count; i += 1) {
    out.push(clampStr(src[i] || '', 40));
  }
  return out;
}

function cleanPrioritySlots(arr, count) {
  const out = [];
  const src = Array.isArray(arr) ? arr : [];
  for (let i = 0; i < count; i += 1) {
    out.push(clampStr(src[i] || '', 60));
  }
  return out;
}

function cleanGroups(groups) {
  if (!Array.isArray(groups)) return [];
  return groups.slice(0, 20).map((g, idx) => {
    const leadRatio = clampStr(g && (g.leadRatio !== undefined ? g.leadRatio : g.ratio), 40);
    const joinerRatio = clampStr(g && g.joinerRatio, 40);
    const leads = Array.isArray(g && g.leads)
      ? g.leads
          .filter((x) => x && x.id)
          .slice(0, 10)
          .map((x) => ({
            id: clampStr(x.id, 30),
            from: Number.isFinite(+x.from) ? Math.max(0, Math.min(10, Math.floor(+x.from))) : 0,
            to: Number.isFinite(+x.to) ? Math.max(0, Math.min(10, Math.floor(+x.to))) : 10,
            timing: clampStr(x.timing, 40),
          }))
      : [];
    const joiners = Array.isArray(g && g.joiners)
      ? g.joiners
          .filter((x) => x && x.id)
          .slice(0, 60)
          .map((x) => ({
            id: clampStr(x.id, 30),
            hero: clampStr(x.hero, 40),
          }))
      : [];
    return {
      name: clampStr(g && g.name, 40) || `Group ${idx + 1}`,
      ratio: leadRatio,
      leadRatio,
      joinerRatio,
      leadNote: clampStr(g && g.leadNote, 100),
      leadHeroes: cleanHeroSlots(g && g.leadHeroes, 3),
      joinerHeroes: cleanHeroSlots(g && g.joinerHeroes, 4),
      joinerPriority: cleanPrioritySlots(g && g.joinerPriority, 4),
      altLabel: clampStr(g && g.altLabel, 60),
      altRatio: clampStr(g && g.altRatio, 40),
      altHeroes: cleanHeroSlots(g && g.altHeroes, 4),
      altPriority: cleanPrioritySlots(g && g.altPriority, 4),
      inspector: clampStr(g && g.inspector, 60),
      note: clampStr(g && g.note, 200),
      leads,
      joiners,
    };
  });
}

function cleanBrief(brief) {
  const b = brief && typeof brief === 'object' ? brief : {};
  return {
    extraLeads: String(b.extraLeads || '').trim().slice(0, 400),
    pets: String(b.pets || '').trim().slice(0, 500),
    plans: String(b.plans || '').trim().slice(0, 800),
  };
}

function cleanTexts(texts) {
  const out = {};
  if (!texts || typeof texts !== 'object' || Array.isArray(texts)) return out;
  const entries = Object.entries(texts);
  let count = 0;
  for (let i = 0; i < entries.length && count < 500; i += 1) {
    const k = clampStr(entries[i][0], 30);
    const v = clampStr(entries[i][1], 60);
    if (k && v) {
      out[k] = v;
      count += 1;
    }
  }
  return out;
}

function heroName(id) {
  if (!id) return '';
  const H = window.Heroes;
  const h = H && typeof H.byId === 'function' ? H.byId(id) : null;
  return h ? h.name : id;
}

function heroListStr(arr) {
  return (Array.isArray(arr) ? arr : []).filter(Boolean).map(heroName).join(', ') || 'none';
}

function peopleIn(g, nameOf) {
  return [['Lead', g.leads], ['Joiner', g.joiners]].filter(([, list]) => list.length).map(([what, list]) => `${what} ${list.map((x) => nameOf(x.id)).join(', ')}`);
}

/* firestore.rules take 20 lines at most, so the last one says when there were more */
function logLines(changes) {
  const lines = changes.map((line) => clampStr(line, 200)).filter(Boolean);
  return lines.length > 20 ? [...lines.slice(0, 19), `And ${lines.length - 19} more changes`] : lines;
}

function diffGroups(prevGroups, nextGroups, namesMap, prevBrief, nextBrief) {
  const changes = [];
  const oldList = cleanGroups(prevGroups || []);
  const newList = cleanGroups(nextGroups || []);
  const nameOf = (id) => (namesMap && namesMap.get(id)) || id;
  const max = Math.max(oldList.length, newList.length);

  for (let i = 0; i < max; i += 1) {
    const a = oldList[i];
    const b = newList[i];
    if (!a && b) {
      changes.push(`Added group "${b.name}"`, ...peopleIn(b, nameOf).map((x) => `${b.name}: +${x}`));
      continue;
    }
    if (a && !b) {
      changes.push(`Removed group "${a.name}"`, ...peopleIn(a, nameOf).map((x) => `${a.name}: -${x}`));
      continue;
    }
    const label = b.name || `Group ${i + 1}`;
    if (a.name !== b.name) changes.push(`Renamed "${a.name}" to "${b.name}"`);
    if (a.leadNote !== b.leadNote) changes.push(`${label}: Lead note "${b.leadNote || 'auto'}"`);
    if (a.leadRatio !== b.leadRatio) changes.push(`${label}: Lead ratio ${a.leadRatio || 'none'} -> ${b.leadRatio || 'none'}`);
    if (a.joinerRatio !== b.joinerRatio) changes.push(`${label}: Joiner ratio ${a.joinerRatio || 'none'} -> ${b.joinerRatio || 'none'}`);
    if (a.leadHeroes.join('|') !== b.leadHeroes.join('|')) {
      changes.push(`${label}: Lead heroes ${heroListStr(a.leadHeroes)} -> ${heroListStr(b.leadHeroes)}`);
    }
    if (a.joinerHeroes.join('|') !== b.joinerHeroes.join('|') || a.joinerPriority.join('|') !== b.joinerPriority.join('|')) {
      changes.push(`${label}: Priority joiners updated`);
    }
    if (a.altLabel !== b.altLabel || a.altRatio !== b.altRatio || a.altHeroes.join('|') !== b.altHeroes.join('|') || a.altPriority.join('|') !== b.altPriority.join('|')) {
      changes.push(`${label}: ${b.altLabel || 'Alt joiners'} updated`);
    }
    if (a.inspector !== b.inspector) changes.push(`${label}: Inspector ${b.inspector ? nameOf(b.inspector) : 'cleared'}`);
    if (a.note !== b.note) changes.push(`${label}: Note updated`);
    const aLeads = new Set(a.leads.map((x) => x.id));
    const bLeads = new Set(b.leads.map((x) => x.id));
    const addL = [...bLeads].filter((id) => !aLeads.has(id)).map(nameOf);
    const delL = [...aLeads].filter((id) => !bLeads.has(id)).map(nameOf);
    if (addL.length) changes.push(`${label}: +Lead ${addL.join(', ')}`);
    if (delL.length) changes.push(`${label}: -Lead ${delL.join(', ')}`);
    const aSeq = a.leads.map((x) => `${x.id}:${x.timing || ''}`).join('|');
    const bSeq = b.leads.map((x) => `${x.id}:${x.timing || ''}`).join('|');
    if (!addL.length && !delL.length && aSeq !== bSeq) {
      changes.push(`${label}: Lead order / timing updated`);
    }

    const aJoin = new Set(a.joiners.map((x) => x.id));
    const bJoin = new Set(b.joiners.map((x) => x.id));
    const addJ = [...bJoin].filter((id) => !aJoin.has(id)).map(nameOf);
    const delJ = [...aJoin].filter((id) => !bJoin.has(id)).map(nameOf);
    if (addJ.length) changes.push(`${label}: +Joiner ${addJ.join(', ')}`);
    if (delJ.length) changes.push(`${label}: -Joiner ${delJ.join(', ')}`);
  }

  const ob = cleanBrief(prevBrief);
  const nb = cleanBrief(nextBrief);
  if (ob.extraLeads !== nb.extraLeads) changes.push('Updated Extra leads');
  if (ob.pets !== nb.pets) changes.push('Updated Pets schedule');
  if (ob.plans !== nb.plans) changes.push('Updated Battle plans (A/B/C)');

  return changes.length ? changes : ['Saved rally plan'];
}

function cellLabel(cell) {
  if (!cell) return 'empty';
  const parts = []
    .concat((cell.leads || []).map((l) => `Lead ${l.g}`))
    .concat((cell.joins || []).map((j) => j.g))
    .concat(cell.text ? [cell.text] : []);
  return parts.join(', ') || 'empty';
}

/* ---------- A full copy of every saved plan ----------
   Each save writes, in the same step, its line in the edit log and a copy of the whole plan as it was saved. The copy is a document in rally_plans
   under the log line's own id, so the edit log leads to it, and the published firestore.rules already allow it: they take any id of up to 20 characters
   there, and never a delete. A copy always has rev 1. Anything else was changed afterwards, and is not brought back.
   A plan that was saved without a copy, by an older version of the page, gets its copy just before the next save replaces it. */
const newestLog = {}; // for each battle, the newest line of the edit log: { id, rev }
const copied = new Set(); // ids that surely have a copy

function newLogId() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function copyDoc(id, uid, plan) {
  return {
    battleId: id,
    rev: 1,
    groups: cleanGroups(plan.groups),
    texts: cleanTexts(plan.texts),
    brief: cleanBrief(plan.brief),
    updatedBy: clampStr(plan.updatedBy, 60) || 'Admin',
    updatedById: safeId(plan.updatedById, 30),
    updatedByUid: uid,
    updatedByTag: clampStr(plan.updatedByTag, 10),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

/* Inside a transaction, before its first write: the id under which the plan that is about to be replaced still needs its copy, or '' */
async function lacksCopy(tx, battle, remote) {
  const last = newestLog[battle];
  if (!remote || !last || last.id.length > 20 || last.rev !== (Number(remote.rev) || 0) || copied.has(last.id)) return '';
  if (!(await tx.get(doc(db, 'rally_plans', last.id))).exists()) return last.id;
  copied.add(last.id);
  return '';
}

/* Runs a save that keeps copies. If the published rules refuse it, the plan itself is still saved, without a copy, and the answer says so. */
async function keepingCopies(save) {
  try {
    return { ...(await save(true)), kept: true };
  } catch (err) {
    if (!err || err.code !== 'permission-denied') throw err;
    const out = await save(false);
    console.warn('The plan was saved without a copy: the Firestore rules refused it.');
    return { ...out, kept: false };
  }
}

function emit(next) {
  lastState = { ...lastState, ...next };
  listeners.forEach((fn) => {
    try { fn(lastState); } catch (e) { console.error(e); }
  });
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

async function ensureInit() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const res = await fetch('./firebase-applet-config.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('Firebase config missing');
      const cfg = await res.json();
      if (!cfg || !cfg.apiKey || !cfg.projectId || !cfg.firestoreDatabaseId) {
        throw new Error('Firebase config incomplete');
      }
      app = initializeApp(cfg);
      databaseId = cfg.firestoreDatabaseId;
      auth = initializeAuth(app, { persistence: browserSessionPersistence }); // for this tab alone, and gone when it closes
      db = getFirestore(app, databaseId);
      available = true;
      testConnection();

      await new Promise((resolve) => {
        let settled = false;
        onAuthStateChanged(auth, async (user) => {
          currentUid = user ? user.uid : '';
          /* The first time it tells who was signed in before a reload. Later connect() says it, once it knows the pass too. */
          if (!settled) {
            settled = true;
            await readPass(user).catch(() => {});
            const here = signedIn();
            emit({ ready: true, available: true, connected: here, needsAnon: here ? false : lastState.needsAnon, failed: here ? false : lastState.failed, uid: currentUid, pass: passState() });
            resolve();
          } else if (!user) {
            pass = null;
            emit({ connected: false, uid: '', pass: passState() });
          }
        });
      });
    } catch (e) {
      console.warn('Firebase init skipped:', e.message);
      available = false;
      emit({ ready: true, available: false, connected: false, needsAnon: false, failed: true, uid: '' });
    }
  })();
  return initPromise;
}

/* ---------- Saving the plan, whole or one player at a time ---------- */
async function savePlanOnce(battleId, { expectedRev, prevGroups, groups, texts, prevBrief, brief, view, by, byId, tag, namesMap, note }) {
  await ensureInit();
  await FirebasePlan.connect();
  const user = auth && auth.currentUser;
  if (!db || !user) throw new Error('Live sync is not connected yet.');
  const safeBattle = safeId(battleId, 20);
  const cleaned = cleanGroups(groups);
  const cleanedTexts = cleanTexts(texts);
  const cleanedBrief = cleanBrief(brief);
  const { by: safeBy, byId: safeById, tag: safeTag } = signer(user, by, byId, tag);
  const safeView = view === 'roster' ? 'roster' : 'plan';
  const rev = Number(expectedRev) || 0;
  const nextRev = rev + 1;
  const changes = logLines((note ? [note] : []).concat(diffGroups(prevGroups || [], cleaned, namesMap, prevBrief, cleanedBrief)));
  const planRef = doc(db, 'rally_plans', safeBattle);
  const presRef = doc(db, 'rally_plans', safeBattle, 'presence', user.uid);

  const save = (keep) => runTransaction(db, async (tx) => {
    const snap = await tx.get(planRef);
    const remote = snap.exists() ? snap.data() : null;
    const now = remote ? Number(remote.rev) || 0 : 0;
    if (now !== rev) {
      const conflictErr = new Error('Another admin saved a newer plan while you were editing.');
      conflictErr.code = 'changed';
      conflictErr.remote = { rev: now, by: (remote && remote.updatedBy) || '', at: tsToIso(remote && remote.updatedAt) };
      throw conflictErr;
    }
    const missing = keep ? await lacksCopy(tx, safeBattle, remote) : '';
    const logId = newLogId();
    const plan = {
      rev: nextRev,
      groups: cleaned,
      texts: cleanedTexts,
      brief: cleanedBrief,
      updatedBy: safeBy,
      updatedById: safeById,
      updatedByUid: user.uid,
      updatedByTag: safeTag,
      updatedAt: serverTimestamp(),
    };
    if (remote) tx.update(planRef, plan);
    else tx.set(planRef, { battleId: safeBattle, ...plan, createdAt: serverTimestamp() });
    if (missing) tx.set(doc(db, 'rally_plans', missing), copyDoc(missing, user.uid, remote));
    if (keep) tx.set(doc(db, 'rally_plans', logId), copyDoc(logId, user.uid, plan));
    tx.set(doc(db, 'rally_plans', safeBattle, 'logs', logId), {
      battleId: safeBattle,
      rev: nextRev,
      byUid: user.uid,
      byId: safeById,
      by: safeBy,
      tag: safeTag,
      changes,
      createdAt: serverTimestamp(),
    });
    tx.set(presRef, {
      uid: user.uid,
      accountId: safeById,
      battleId: safeBattle,
      name: safeBy,
      tag: safeTag,
      view: safeView,
      editing: false,
      heartbeatMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    return { logId, missing };
  });

  try {
    const { logId, missing, kept } = await keepingCopies(save);
    if (kept) [logId, missing].filter(Boolean).forEach((id) => copied.add(id));
    newestLog[safeBattle] = { id: logId, rev: nextRev };
    return {
      live: true,
      rev: nextRev,
      groups: cleaned,
      texts: cleanedTexts,
      brief: cleanedBrief,
      by: safeBy,
      byId: safeById,
      byUid: user.uid,
      byTag: safeTag,
      at: new Date().toISOString(),
      changes,
      kept,
    };
  } catch (err) {
    if (err && err.code === 'changed') throw err;
    return handleFirestoreError(err, rev === 0 ? OperationType.CREATE : OperationType.UPDATE, `rally_plans/${safeBattle}`);
  }
}

async function assignCellsOnce(battleId, { changes, by, byId, tag, namesMap, fallbackGroups, fallbackTexts }) {
  await ensureInit();
  await FirebasePlan.connect();
  const user = auth && auth.currentUser;
  const C = window.Core;
  if (!db || !user || !C) throw new Error('Live sync is not connected yet.');
  const safeBattle = safeId(battleId, 20);
  const { by: safeBy, byId: safeById, tag: safeTag } = signer(user, by, byId, tag);
  const planRef = doc(db, 'rally_plans', safeBattle);
  const presRef = doc(db, 'rally_plans', safeBattle, 'presence', user.uid);
  const nameOf = (id) => (namesMap && namesMap.get(id)) || id;

  try {
    const { saved, kept, ...out } = await keepingCopies((keep) => runTransaction(db, async (tx) => {
      const snap = await tx.get(planRef);
      const existed = snap.exists();
      const remote = existed ? snap.data() : null;
      const curRev = existed ? (Number(remote.rev) || 0) : 0;
      const serverPlan = {
        groups: cleanGroups(existed ? remote.groups : (fallbackGroups && fallbackGroups.length ? fallbackGroups : C.GROUPS)),
        texts: cleanTexts(existed ? remote.texts : (fallbackTexts || {})),
        brief: cleanBrief(existed ? remote.brief : {}),
      };

      const missed = [];
      const did = [];
      const groupExists = (gName) => serverPlan.groups.some((g) => g.name === gName);

      (Array.isArray(changes) ? changes : []).slice(0, 60).forEach((item) => {
        const id = clampStr(item && item.id, 30);
        if (!id) return;
        const curCell = C.cellOf(serverPlan, id);
        const wasCell = item.was || C.EMPTY;
        const toCell = item.to || C.EMPTY;
        const leadsOk = (toCell.leads || []).every((l) => groupExists(l.g));
        const joinsOk = (toCell.joins || []).every((j) => groupExists(j.g));
        if (C.cellKey(curCell) !== C.cellKey(wasCell) || !leadsOk || !joinsOk) {
          missed.push(id);
          return;
        }
        C.setCell(serverPlan, id, toCell);
        did.push(clampStr(`Assigned ${nameOf(id)} = ${cellLabel(toCell)}`, 200));
      });

      const cleanedGroups = cleanGroups(serverPlan.groups);
      const cleanedTexts = cleanTexts(serverPlan.texts);

      if (did.length) {
        const nextRev = curRev + 1;
        const missing = keep ? await lacksCopy(tx, safeBattle, remote) : '';
        const logId = newLogId();
        if (!existed) {
          tx.set(planRef, {
            battleId: safeBattle,
            rev: 1,
            groups: cleanedGroups,
            texts: cleanedTexts,
            brief: serverPlan.brief,
            updatedBy: safeBy,
            updatedById: safeById,
            updatedByUid: user.uid,
            updatedByTag: safeTag,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(planRef, {
            rev: nextRev,
            groups: cleanedGroups,
            texts: cleanedTexts,
            updatedBy: safeBy,
            updatedById: safeById,
            updatedByUid: user.uid,
            updatedByTag: safeTag,
            updatedAt: serverTimestamp(),
          });
        }
        if (missing) tx.set(doc(db, 'rally_plans', missing), copyDoc(missing, user.uid, remote));
        if (keep) {
          tx.set(doc(db, 'rally_plans', logId), copyDoc(logId, user.uid, {
            groups: cleanedGroups, texts: cleanedTexts, brief: serverPlan.brief, updatedBy: safeBy, updatedById: safeById, updatedByTag: safeTag,
          }));
        }
        const logRef = doc(db, 'rally_plans', safeBattle, 'logs', logId);
        tx.set(logRef, {
          battleId: safeBattle,
          rev: nextRev,
          byUid: user.uid,
          byId: safeById,
          by: safeBy,
          tag: safeTag,
          changes: logLines(did),
          createdAt: serverTimestamp(),
        });
        tx.set(presRef, {
          uid: user.uid,
          accountId: safeById,
          battleId: safeBattle,
          name: safeBy,
          tag: safeTag,
          view: 'roster',
          editing: false,
          heartbeatMs: Date.now(),
          updatedAt: serverTimestamp(),
        });
        return {
          saved: { logId, missing, rev: nextRev },
          plan: {
            live: true,
            rev: nextRev,
            groups: cleanedGroups,
            texts: cleanedTexts,
            brief: serverPlan.brief,
            by: safeBy,
            byId: safeById,
            byUid: user.uid,
            byTag: safeTag,
            at: new Date().toISOString(),
          },
          missed,
        };
      }

      return {
        plan: {
          live: true,
          rev: curRev,
          groups: cleanedGroups,
          texts: cleanedTexts,
          brief: serverPlan.brief,
          by: existed ? (remote.updatedBy || '') : '',
          byId: existed ? (remote.updatedById || '') : '',
          byUid: existed ? (remote.updatedByUid || '') : '',
          byTag: existed ? (remote.updatedByTag || '') : '',
          at: existed ? tsToIso(remote.updatedAt) : new Date().toISOString(),
        },
        missed,
      };
    }));
    if (saved) {
      if (kept) [saved.logId, saved.missing].filter(Boolean).forEach((id) => copied.add(id));
      newestLog[safeBattle] = { id: saved.logId, rev: saved.rev };
    }
    return { ...out, kept: !saved || kept };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rally_plans/${safeBattle}`);
  }
}

const FirebasePlan = {
  state: () => lastState,

  onState(fn) {
    if (typeof fn === 'function') listeners.push(fn);
    return ensureInit().then(() => {
      if (typeof fn === 'function') fn(lastState);
      return lastState;
    });
  },

  resetConnect() {
    lastState = { ...lastState, needsAnon: false, failed: false };
    passFailedAt = 0;
  },

  /* Where a pass comes from: { on, who, get }. Called once, before anything else. */
  usePasses(source) {
    passes = source;
    window.setInterval(keepFresh, 60000);
    document.addEventListener('visibilitychange', keepFresh);
  },

  /* Somebody signs out of the tracker: nobody else may use their pass in this browser */
  async forget() {
    const uid = currentUid;
    const was = clearing;
    pass = null;
    passFailedAt = 0;
    emit({ connected: false, failed: false, needsAnon: false, uid: '', pass: '' });
    if (was) await Promise.race([was, new Promise((done) => { setTimeout(done, 3000); })]);
    const user = auth && auth.currentUser;
    if (user && !user.isAnonymous && user.uid === uid && !(passes && String(passes.who()) === uid)) await signOut(auth).catch(() => {});
  },

  /* Can a visitor without a pass read the plan? 'locked' when Firebase refuses them, 'open' when it doesn't. Only looks, and changes nothing. */
  async checkLock(battleId) {
    await ensureInit();
    if (!available) throw new Error('Firebase can\'t be reached.');
    const other = initializeApp(app.options, `visitor${Date.now()}`);
    try {
      const door = initializeAuth(other, { persistence: inMemoryPersistence });
      let user = null;
      try { ({ user } = await signInAnonymously(door)); } catch (err) {
        if (['auth/operation-not-allowed', 'auth/admin-restricted-operation'].includes(err.code)) return 'locked';
        throw err;
      }
      try {
        await getDocFromServer(doc(getFirestore(other, databaseId), 'rally_plans', safeId(battleId, 20)));
        return 'open';
      } catch (err) {
        if (err.code === 'permission-denied') return 'locked';
        throw err;
      } finally { await user.delete().catch(() => {}); }
    } finally { await deleteApp(other).catch(() => {}); }
  },

  async connect(opts) {
    await ensureInit();
    if (!available || !auth) return lastState;
    if (connectPromise) return connectPromise;
    const retry = !!(opts && opts.retry);
    if (!retry && (lastState.needsAnon || lastState.failed)) return lastState;
    if (signedIn()) {
      currentUid = auth.currentUser.uid;
      if (!lastState.connected || lastState.uid !== currentUid) emit({ ready: true, available: true, connected: true, needsAnon: false, failed: false, uid: currentUid, pass: passState() });
      return lastState;
    }
    connectPromise = (async () => {
      let nextState;
      try {
        if (!(await renew()) && !(auth.currentUser && auth.currentUser.isAnonymous)) {
          pass = null;
          await signInAnonymously(auth);
        }
        currentUid = auth.currentUser.uid;
        nextState = { ready: true, available: true, connected: true, needsAnon: false, failed: false, uid: currentUid };
      } catch (err) {
        const code = err && err.code ? err.code : '';
        const msg = err && err.message ? err.message : '';
        const needsAnon =
          code === 'auth/operation-not-allowed' ||
          code === 'auth/admin-restricted-operation' ||
          msg.includes('ADMIN_ONLY_OPERATION');
        if (needsAnon) {
          console.warn('Firebase Anonymous sign-in is not enabled yet in Firebase Console.');
        } else if (code === 'auth/permission-denied-on-the-service') {
          console.warn('Firebase Auth blocked for this domain (API key referrer restriction). Live sync still works on allowed domains.');
        } else {
          console.warn('Firebase live sync unavailable, falling back to Sheet backend:', code || msg);
        }
        nextState = { ready: true, available: true, connected: false, needsAnon, failed: true, uid: '' };
      } finally {
        connectPromise = null;
      }
      emit({ ...nextState, pass: passState() });
      return lastState;
    })();
    return connectPromise;
  },

  subscribe(battleId, callbacks) {
    if (!db || !auth || !auth.currentUser || !battleId) return () => {};
    const unsubs = [];
    const safeBattle = safeId(battleId, 20);

    // 1. Master Rally Plan + Roster Assignments document
    const planPath = `rally_plans/${safeBattle}`;
    unsubs.push(
      follow((good, bad) => onSnapshot(
        doc(db, 'rally_plans', safeBattle),
        (snap) => {
          good();
          if (!snap.exists()) {
            if (callbacks.onPlan) callbacks.onPlan(null);
            return;
          }
          const d = snap.data();
          if (callbacks.onPlan) {
            callbacks.onPlan({
              live: true,
              rev: Number(d.rev) || 0,
              groups: cleanGroups(d.groups),
              texts: cleanTexts(d.texts),
              brief: cleanBrief(d.brief),
              by: d.updatedBy || '',
              byId: d.updatedById || '',
              byUid: d.updatedByUid || '',
              byTag: d.updatedByTag || '',
              at: tsToIso(d.updatedAt),
            });
          }
        },
        bad
      ), (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, planPath);
        } catch (logged) {
          if (callbacks.onError) callbacks.onError(logged);
        }
      })
    );

    // 2. Live active-editor presence (bounded to 30, deduplicated by accountId)
    const presPath = `rally_plans/${safeBattle}/presence`;
    unsubs.push(
      follow((good, bad) => onSnapshot(
        query(collection(db, 'rally_plans', safeBattle, 'presence'), limit(30)),
        (snap) => {
          good();
          const now = Date.now();
          const byAccount = new Map();
          snap.forEach((docSnap) => {
            const d = docSnap.data();
            const beat = Number(d.heartbeatMs) || 0;
            if (now - beat <= PRESENCE_TTL_MS) {
              const accId = d.accountId || d.uid || docSnap.id;
              const prev = byAccount.get(accId);
              if (!prev || d.editing || beat > prev.beat) {
                byAccount.set(accId, {
                  id: accId,
                  uid: d.uid || docSnap.id,
                  name: d.name || '',
                  tag: d.tag || '',
                  view: d.view === 'roster' ? 'roster' : 'plan',
                  editing: !!(d.editing || (prev && prev.editing)),
                  beat,
                  at: tsToIso(d.updatedAt),
                });
              }
            }
          });
          const editors = [...byAccount.values()].sort(
            (a, b) => (b.editing ? 1 : 0) - (a.editing ? 1 : 0) || a.name.localeCompare(b.name)
          );
          if (callbacks.onPresence) callbacks.onPresence(editors);
        },
        bad
      ), (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, presPath);
        } catch (logged) {
          if (callbacks.onError) callbacks.onError(logged);
        }
      })
    );

    // 3. Immutable Edit Audit Log (newest first, bounded to 40)
    const logsPath = `rally_plans/${safeBattle}/logs`;
    unsubs.push(
      follow((good, bad) => onSnapshot(
        query(collection(db, 'rally_plans', safeBattle, 'logs'), orderBy('createdAt', 'desc'), limit(40)),
        (snap) => {
          good();
          const logs = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data();
            logs.push({
              id: docSnap.id,
              rev: Number(d.rev) || 0,
              by: d.by || '',
              byId: d.byId || '',
              byUid: d.byUid || '',
              tag: d.tag || '',
              at: tsToIso(d.createdAt),
              changes: Array.isArray(d.changes) ? d.changes : [],
            });
          });
          if (logs.length && logs[0].rev >= ((newestLog[safeBattle] || {}).rev || 0)) newestLog[safeBattle] = { id: logs[0].id, rev: logs[0].rev };
          if (callbacks.onLogs) callbacks.onLogs(logs);
        },
        bad
      ), (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, logsPath);
        } catch (logged) {
          if (callbacks.onError) callbacks.onError(logged);
        }
      })
    );

    return () => {
      unsubs.forEach((fn) => {
        try { fn(); } catch (e) { /* ignore */ }
      });
    };
  },

  /* ---------- The live battle board (battle.js) ----------
     Each rally, each change of the castle, each reading of the totals and each leader's march times is a document of its own, and a save touches only
     the fields that changed. So two people can work at once: different fields both stay, and for the same field the last one counts.
     on: { items(list), fail(err) } */
  followBoard(battleId, on) {
    if (!db || !auth || !auth.currentUser || !battleId) return () => {};
    const all = new Map();
    return follow((good, bad) => onSnapshot(
      collection(db, 'battle_boards', safeId(battleId, 20), 'items'),
      (snap) => {
        good();
        snap.docChanges().forEach((c) => {
          if (c.type === 'removed') all.delete(c.doc.id);
          else { const x = c.doc.data({ serverTimestamps: 'estimate' }); all.set(c.doc.id, { ...x, id: c.doc.id, savedAt: x.savedAt && x.savedAt.toMillis ? x.savedAt.toMillis() : Date.now() }); }
        });
        on.items([...all.values()]);
      },
      bad
    ), (err) => { if (on.fail) on.fail(err); });
  },

  /* list: [{ id, ...fields that change }], saved together or not at all. null takes a field away. */
  async saveBoard(battleId, list) {
    await ensureInit();
    await FirebasePlan.connect();
    const user = auth && auth.currentUser;
    if (!db || !user) throw new Error('Live sync is not connected yet.');
    const me = signer(user);
    await allowed(() => {
      const batch = writeBatch(db);
      list.forEach(({ id, ...fields }) => batch.set(doc(db, 'battle_boards', safeId(battleId, 20), 'items', safeId(id, 60)), { gone: false, ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v === null ? deleteField() : v])), by: me.by, byId: me.byId, byTag: me.tag, savedAt: serverTimestamp() }, { merge: true }));
      return batch.commit();
    });
  },

  /* What the others have in hand: [{ uid, name, tag, page, on, sets, n, beat }], without one's own. */
  followDesks(battleId, on) {
    if (!db || !auth || !auth.currentUser || !battleId) return () => {};
    return follow((good, bad) => onSnapshot(
      query(collection(db, 'battle_boards', safeId(battleId, 20), 'desks'), limit(40)),
      (snap) => {
        good();
        const list = [];
        snap.forEach((d) => { if (d.id !== currentUid) list.push(d.data()); });
        on(list);
      },
      bad
    ), () => {});
  },

  async clearDesk(battleId) {
    const user = auth && auth.currentUser;
    if (db && user && pass) await deleteDoc(doc(db, 'battle_boards', safeId(battleId, 20), 'desks', user.uid));
  },

  async saveDesk(battleId, { page, on, sets, n }) {
    const user = auth && auth.currentUser;
    if (!db || !user || !pass) return;
    await setDoc(doc(db, 'battle_boards', safeId(battleId, 20), 'desks', user.uid), {
      uid: user.uid, name: pass.name, tag: pass.tag, page, on: clampStr(on, 60), sets: sets || '', n: n || 0, beat: Date.now(), savedAt: serverTimestamp(),
    });
  },

  /* The newest entries of one battle's log, once and without following it, for the page Logs */
  async planLogs(battleId) {
    await ensureInit();
    await FirebasePlan.connect();
    if (!db || !auth || !auth.currentUser) throw new Error('Live sync is not connected yet.');
    const snap = await allowed(() => getDocs(query(collection(db, 'rally_plans', safeId(battleId, 20), 'logs'), orderBy('createdAt', 'desc'), limit(300))));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return { by: d.by || '', tag: d.tag || '', at: tsToIso(d.createdAt), changes: (Array.isArray(d.changes) ? d.changes : []).map(String) };
    });
  },

  async setPresence(battleId, { accountId, name, tag, view, editing }) {
    if (!db || !auth || !auth.currentUser || !battleId) return;
    const user = auth.currentUser;
    const safeBattle = safeId(battleId, 20);
    const path = `rally_plans/${safeBattle}/presence/${user.uid}`;
    const who = signer(user, name, accountId, tag);
    try {
      await setDoc(doc(db, 'rally_plans', safeBattle, 'presence', user.uid), {
        uid: user.uid,
        accountId: who.byId,
        battleId: safeBattle,
        name: who.by,
        tag: who.tag,
        view: view === 'roster' ? 'roster' : 'plan',
        editing: !!editing,
        heartbeatMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, path);
      } catch (logged) {
        /* background presence errors should not interrupt editing */
      }
    }
  },

  async clearPresence(battleId) {
    if (!db || !auth || !auth.currentUser || !battleId) return;
    const user = auth.currentUser;
    const safeBattle = safeId(battleId, 20);
    const path = `rally_plans/${safeBattle}/presence/${user.uid}`;
    try {
      clearing = deleteDoc(doc(db, 'rally_plans', safeBattle, 'presence', user.uid));
      await clearing;
    } catch (err) {
      if (err && err.code === 'not-found') return;
      try {
        handleFirestoreError(err, OperationType.DELETE, path);
      } catch (logged) {
        /* ignore cleanup errors */
      }
    }
  },

  /* The plan as it was saved with one line of the edit log, or null when no copy was kept */
  async getCopy(logId) {
    await ensureInit();
    await FirebasePlan.connect();
    if (!db || !auth || !auth.currentUser) throw new Error('Live sync is not connected yet.');
    const id = safeId(logId, 128);
    try {
      const snap = await allowed(() => getDocFromServer(doc(db, 'rally_plans', id)));
      if (!snap.exists()) return null;
      const d = snap.data();
      if (Number(d.rev) !== 1) throw Object.assign(new Error('This copy was changed after it was saved.'), { code: 'altered' });
      return { groups: cleanGroups(d.groups), texts: cleanTexts(d.texts), brief: cleanBrief(d.brief) };
    } catch (err) {
      if (err && err.code === 'altered') throw err;
      return handleFirestoreError(err, OperationType.GET, `rally_plans/${id}`);
    }
  },

  /* Lines of the edit log that are older than the given one, newest first */
  async olderLogs(battleId, logId) {
    if (!db || !auth || !auth.currentUser) throw new Error('Live sync is not connected yet.');
    const logs = collection(db, 'rally_plans', safeId(battleId, 20), 'logs');
    try {
      const from = await allowed(() => getDoc(doc(logs, logId)));
      const snap = await getDocs(query(logs, orderBy('createdAt', 'desc'), startAfter(from), limit(40)));
      return snap.docs.map((x) => {
        const d = x.data();
        return { id: x.id, rev: Number(d.rev) || 0, by: d.by || '', byId: d.byId || '', byUid: d.byUid || '', tag: d.tag || '', at: tsToIso(d.createdAt), changes: Array.isArray(d.changes) ? d.changes : [] };
      });
    } catch (err) {
      return handleFirestoreError(err, OperationType.LIST, 'logs');
    }
  },

  /* Each try takes the name and the sign-in anew, because a new pass can change them */
  savePlan(battleId, what) { return allowed(() => savePlanOnce(battleId, what)); },
  assignCells(battleId, what) { return allowed(() => assignCellsOnce(battleId, what)); },

  /* Auto-Help answers from before the Sheet kept them. Nothing is added here any more. */
  async loadBattleExtras(battleId) {
    await ensureInit();
    await FirebasePlan.connect();
    if (!db || !auth || !auth.currentUser || !battleId) return {};
    const safeBattle = safeId(battleId, 20);
    try {
      const q = query(collection(db, 'battle_extras', safeBattle, 'members'), where('battleId', '==', safeBattle), limit(500));
      const snap = await allowed(() => getDocs(q));
      const out = {};
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const id = d.accountId || docSnap.id;
        if (id && (d.autoHelp === 'yes' || d.autoHelp === 'no')) out[id] = { autoHelp: d.autoHelp };
      });
      return out;
    } catch (err) {
      try { handleFirestoreError(err, OperationType.LIST, `battle_extras/${safeBattle}/members`); } catch (e) { /* ignore */ }
      return {};
    }
  },

  /* staff_access is only for a Code.gs that keeps no more than the role (before 34.0.0). Today the Sheet keeps it all, and the rules have closed this copy. */
  async saveStaffAccess(accountId, { role, roleTag, access, by, byId }) {
    await ensureInit();
    await FirebasePlan.connect();
    const user = auth && auth.currentUser;
    if (!db || !user || !accountId) return null;
    const safeAcc = safeId(accountId, 30);
    const safeRole = ['', 'rep', 'planner', 'admin'].includes(String(role || '')) ? String(role || '') : '';
    const safeTag = clampStr(roleTag || '', 10).toUpperCase();
    const safeBy = clampStr(by || 'Admin', 60) || 'Admin';
    const safeById = safeId(byId || user.uid, 30);
    const cleanAccess = safeRole && access && typeof access === 'object' ? {
      scope: access.scope === 'all' ? 'all' : 'own',
      viewAll: !!access.viewAll,
      pages: {
        roster: !!(access.pages && access.pages.roster),
        insights: !!(access.pages && access.pages.insights),
        history: !!(access.pages && access.pages.history),
        sheet: !!(access.pages && access.pages.sheet),
        plan: !!(access.pages && access.pages.plan),
        settings: !!(access.pages && access.pages.settings),
      },
      verify: !!access.verify,
      editProfile: !!access.editProfile,
      manageMembers: !!access.manageMembers,
      fixNames: !!access.fixNames,
      editPlan: !!access.editPlan,
      markAttendance: !!access.markAttendance,
      manageSettings: !!access.manageSettings,
      manageAdmins: !!access.manageAdmins,
    } : null;
    const ref = doc(db, 'staff_access', safeAcc);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const base = {
          role: safeRole,
          roleTag: safeRole ? safeTag : '',
          updatedBy: safeBy,
          updatedById: safeById,
          updatedByUid: user.uid,
          updatedAt: serverTimestamp(),
        };
        if (cleanAccess) base.access = cleanAccess;
        if (!snap.exists()) {
          tx.set(ref, { accountId: safeAcc, ...base, createdAt: serverTimestamp() });
        } else {
          if (!cleanAccess) {
            tx.set(ref, { accountId: safeAcc, ...base, createdAt: snap.data().createdAt });
          } else {
            tx.update(ref, base);
          }
        }
      });
      return { accountId: safeAcc, role: safeRole, roleTag: safeRole ? safeTag : '', access: cleanAccess };
    } catch (err) {
      try { handleFirestoreError(err, OperationType.WRITE, `staff_access/${safeAcc}`); } catch (e) { /* ignore */ }
      return null;
    }
  },

  async getStaffAccess(accountId) {
    await ensureInit();
    await FirebasePlan.connect();
    if (!db || !auth || !auth.currentUser || !accountId) return null;
    const safeAcc = safeId(accountId, 30);
    try {
      const snap = await getDoc(doc(db, 'staff_access', safeAcc));
      if (!snap.exists()) return null;
      const d = snap.data();
      return { role: d.role || '', roleTag: d.roleTag || '', access: d.access || null };
    } catch (err) {
      try { handleFirestoreError(err, OperationType.GET, `staff_access/${safeAcc}`); } catch (e) { /* ignore */ }
      return null;
    }
  },

  async loadAllStaffAccess() {
    await ensureInit();
    await FirebasePlan.connect();
    if (!db || !auth || !auth.currentUser) return {};
    try {
      const q = query(collection(db, 'staff_access'), where('role', 'in', ['rep', 'planner', 'admin']), limit(200));
      const snap = await getDocs(q);
      const out = {};
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const id = d.accountId || docSnap.id;
        if (id && d.role) out[id] = { role: d.role, roleTag: d.roleTag || '', access: d.access || null };
      });
      return out;
    } catch (err) {
      try { handleFirestoreError(err, OperationType.LIST, 'staff_access'); } catch (e) { /* ignore */ }
      return {};
    }
  },
};

window.FirebasePlan = FirebasePlan;
window.dispatchEvent(new CustomEvent('firebase-plan-ready'));

