/* The language button, the turtle and the mascots. They are drawn and animated in the Event Guide, and
   tools/sync_from_guide.js copies them into shared.js. This file gives shared.js what it needs from the page. */
const TEXT = {
  en: { langDesc: 'You can switch anytime from the top bar.', turtlePrep: 'SvS Prep Day {n}: OK, NOW you can spend! Check the Event Guide first.' },
  ko: { langDesc: '상단 버튼에서 언제든 변경할 수 있습니다.', turtlePrep: 'SvS 준비 {n}일차: 이제 써도 돼요! 먼저 이벤트 가이드를 확인하세요.' },
  zh: { langDesc: '可随时在顶部栏切换。', turtlePrep: 'SvS 准备第 {n} 天：现在可以花了！先看看活动指南。' },
  ja: { langDesc: '上部のボタンからいつでも切り替えられます。', turtlePrep: 'SvS準備{n}日目：さあ、使ってOK！まずイベントガイドを確認してね。' },
  es: { langDesc: 'Puedes cambiarlo en cualquier momento arriba.', turtlePrep: 'Preparación de SvS, día {n}: ¡AHORA sí puedes gastar! Mira antes la Guía de Eventos.' },
  pt: { langDesc: 'Você pode trocar a qualquer momento no topo.', turtlePrep: 'Preparação do SvS, dia {n}: AGORA pode gastar! Veja antes o Guia de Eventos.' },
  tr: { langDesc: 'Üst çubuktan istediğiniz zaman değiştirebilirsiniz.', turtlePrep: 'SvS Hazırlık {n}. Gün: ŞİMDİ harcayabilirsin! Önce Etkinlik Rehberi’ne bak.' },
  ar: { langDesc: 'يمكنك التغيير في أي وقت من الشريط العلوي.', turtlePrep: 'تحضير SvS، اليوم {n}: الآن يمكنك الإنفاق! راجع دليل الفعاليات أولًا.' },
  id: { langDesc: 'Anda dapat mengubahnya kapan saja di bagian atas.', turtlePrep: 'Persiapan SvS Hari {n}: SEKARANG boleh dipakai! Cek dulu Panduan Acara.' },
  de: { langDesc: 'Du kannst sie jederzeit oben ändern.', turtlePrep: 'SvS-Vorbereitung, Tag {n}: JETZT darfst du ausgeben! Schau zuerst in den Event-Guide.' },
  fr: { langDesc: 'Vous pouvez changer à tout moment en haut.', turtlePrep: 'Préparation SvS, jour {n} : MAINTENANT, dépense ! Regarde d’abord le Guide des Événements.' },
  it: { langDesc: 'Puoi cambiarla in qualsiasi momento in alto.', turtlePrep: 'Preparazione SvS, giorno {n}: ORA puoi spendere! Prima guarda la Guida agli Eventi.' },
  ru: { langDesc: 'Язык можно изменить в любой момент в верхней панели.', turtlePrep: 'Подготовка к SvS, день {n}: ТЕПЕРЬ можно тратить! Сначала загляните в руководство по событиям.' }
};
let currentLang = 'en';
const t = key => [TEXT[currentLang], SHARED_TEXT[currentLang], TEXT.en, SHARED_TEXT.en].map(words => words && words[key]).find(Boolean) || '';
const fill = (key, vars) => t(key).replace(/\{(\w)\}/g, (all, name) => vars[name]);
const DAY = 86400000;
const today = () => Math.floor(Date.now() / DAY) * DAY;
const dayOf = text => Date.parse(`${text}T00:00:00Z`);
const stageOn = (run, day) => Math.round((day - run.start) / DAY) + 1;
const svsOn = day => RUNS.find(run => run.id === 'svsprep' && run.start <= day && day <= run.end);
const DATA = true; // the guide waits for its data before it shows a mascot; there is nothing to wait for here
/* The turtle counts from the SvS dates in the Event Guide's calendar. Without them it counts 28 days at a time from this battle. */
let RUNS = [{ id: 'svsbattle', start: dayOf('2027-01-02'), end: dayOf('2027-01-02') }];
async function loadSvsDates() {
  try {
    const res = await fetch(`https://wos-events-2931.pages.dev/data/calendar.json?d=${new Date().toISOString().slice(0, 13)}`);
    const runs = (await res.json()).runs.filter(r => /^svs(prep|battle)$/.test(r.id)).map(r => ({ id: r.id, start: dayOf(r.start), end: dayOf(r.end) }));
    if (!runs.some(r => r.id === 'svsbattle')) return;
    const before = turtleSays(today());
    RUNS = runs.sort((a, b) => a.start - b.start);
    if (turtleSays(today()) !== before) renderTurtle();
  } catch (e) { /* the count above goes on */ }
}

/* The clock and the UTC / My Time switch. The clock shows the game's time in both, and beside My Time each has its own line. */
function renderTimeBar() {
  const { local, zone, now } = window.Tracker.time();
  document.getElementById('header-date-pill').innerHTML = now;
  document.querySelector('.time-switch').setAttribute('aria-label', t('timeSwitch'));
  document.querySelectorAll('[data-time-mode]').forEach(b => {
    const on = (b.dataset.timeMode === 'local') === local;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on);
    b.textContent = b.dataset.timeMode === 'utc' ? t('timeUtc') : fill('timeLocal', { z: zone });
  });
}

/* The short link in the header. The sign for "copied" shows only when it really was: some browsers refuse it inside Google Sites. */
const SHORT_LINK = 'x.gd/2931_svs';
function copyShortLink() {
  const { T } = window.I18N;
  const button = document.getElementById('btn-short-link');
  const show = done => {
    button.classList.toggle('copied', done);
    clearTimeout(copyShortLink.timer);
    if (done) copyShortLink.timer = setTimeout(() => button.classList.remove('copied'), 2200);
    showToast(done ? T`Copied short link: ${SHORT_LINK}` : T`Your browser did not allow copying.`);
  };
  /* A browser that waits for a permission nobody sees would leave the tap without an answer */
  const slow = setTimeout(() => show(false), 1200);
  window.Tracker.copy(`https://${SHORT_LINK}`).then(() => true, () => false).then(done => { clearTimeout(slow); show(done); });
  button.focus({ preventScroll: true }); // copying takes the focus away for a moment
}

/* On a phone, players who are signed in find it at the end of the page, so that it doesn't push their pages down every time */
function placeShortLink() {
  const link = document.querySelector('.short-link');
  const place = document.querySelector(window.innerWidth < 720 && document.getElementById('who').firstElementChild ? 'footer' : '.time-start');
  if (link.parentElement !== place) place.append(link);
}

async function applyLanguage(code, notify) {
  currentLang = TEXT[code] ? code : 'en';
  const lang = currentLang;
  if (!await window.I18N.use(lang)) return; // another one was picked meanwhile
  const { T } = window.I18N;
  const put = (id, words) => { document.getElementById(id).textContent = words; };
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = `${window.SVS_BETA ? 'BETA · ' : ''}${T`SvS Battle Attendance`} · ${T`State 2931`}`;
  document.querySelector('.masthead .eyebrow').textContent = T`State 2931`;
  put('title', T`SvS Battle Attendance`);
  put('foot', T`Made for State 2931 in Whiteout Survival. Times are saved in UTC, the game's time.`);
  document.getElementById('btn-lang-picker').setAttribute('aria-label', t('langPick'));
  document.getElementById('lang-close-btn').setAttribute('aria-label', t('langClose'));
  put('short-link-label', T`Short link to type or bookmark:`);
  document.getElementById('btn-short-link').setAttribute('aria-label', T`Copy short link ${SHORT_LINK}`);
  put('lang-btn-label', LANGUAGES.find(l => l.code === lang).native);
  window.Tracker.redraw();
  renderTimeBar();
  renderTurtle();
  if (mascotStarted) renderMascot();
  if (notify) showToast(t('langChangedToast'));
}
function detectBrowserLang() {
  const code = (navigator.language || 'en').toLowerCase().slice(0, 2);
  return TEXT[code] ? code : 'en';
}

/* This is a form, so the mascots keep further away from everything in it than they do in the guide */
const KEEP_CLEAR = '#main img, #main .pastebox, #main .stage, #main .savebar, #main .stats, #main .fields, #main .slots, #main .chips, #main table, #main .shot, #nav, .time-start .short-link';
const guideSpots = mascotSpots;
mascotSpots = () => {
  const things = [...document.querySelectorAll(KEEP_CLEAR)].map(e => e.getBoundingClientRect());
  return guideSpots().flatMap(s => {
    const foot = s.y - window.scrollY;
    let free = [[s.from + 12 - window.scrollX, s.to - 12 - window.scrollX + MASCOT_SIZE]];
    things.filter(r => r.bottom > foot - s.rise && r.top < foot).forEach(r => { free = free.flatMap(([a, b]) => (r.right < a || r.left > b ? [[a, b]] : [[a, r.left - 8], [r.right + 8, b]])); });
    return free.filter(([a, b]) => b - a > MASCOT_SIZE + 8).map(([a, b]) => ({ ...s, from: a + window.scrollX, to: b + window.scrollX - MASCOT_SIZE }));
  });
};
/* Browsers keep their copy of the page for 10 minutes, and an open page can fall behind the live one. So the page compares
   the versions in its own index.html with the live one, past every kept copy. On opening, and when someone comes back to
   it, it moves on to the new version by itself. While it is in use it only offers that. Something unsaved is never lost:
   then it waits. tools/stamp.js writes those versions. */
const versionsIn = text => (text.match(/data-(?:version|words)="[\w.]+"|data-lazy="[^"]*"|(?:href|src)="[\w-]+\.(?:css|js)\?v=\w+"/g) || []).join(' ');
const { version, words, lazy } = document.documentElement.dataset;
const versionsHere = versionsIn([`<html data-version="${version}" data-words="${words}" data-lazy="${lazy || ''}">`, ...[...document.querySelectorAll('link[rel="stylesheet"], script[src]')].map(e => e.outerHTML)].join('\n'));
const asked = new URLSearchParams(window.location.search); // v: the version we were sent to, at: when, in minutes
const minute = () => Math.floor(Date.now() / 60000);
let newer = '';
let lastCheck = 0;
let mascotStarted = false;
/* A new address, because of the kept copy */
const moveOn = () => window.location.replace(`${window.location.pathname}?v=${newer}&at=${minute()}`);
async function checkForUpdate(arriving) {
  if (document.hidden || Date.now() - lastCheck < (arriving === true ? 5000 : 60000)) return;
  lastCheck = Date.now();
  try {
    const res = await fetch(`${window.location.pathname}?check=${lastCheck}`, { cache: 'no-store' });
    const live = res.ok ? versionsIn(await res.text()) : '';
    newer = '';
    if (live && live !== versionsHere) {
      const sum = live.split('').reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 7);
      newer = (sum >>> 0).toString(36);
      if (newer === asked.get('v')) newer = ''; // right after a publish, a server can still send the older page
    }
    /* At most once in 10 minutes, so that servers that don't agree yet can't send anyone round in circles */
    if (newer && arriving === true && !window.Tracker.unsaved() && minute() - (Number(asked.get('at')) || 0) >= 10) moveOn();
    else offerUpdate();
  } catch (e) { /* offline: try again later */ }
}
function offerUpdate() {
  const notice = document.getElementById('update-notice');
  notice.textContent = `🔄 ${t('newVersion')}`;
  notice.classList.toggle('hidden', !newer || window.Tracker.unsaved());
}

/* The page draws its cards anew after every tap. A mascot stays on its card when the new one is in the same place. */
window.Guests = {
  offerUpdate,
  redrawn(before, after) {
    placeShortLink();
    pets.forEach(pet => [pet.spot, pet.next].forEach(spot => {
      const at = spot ? before.indexOf(spot.ledge) : -1;
      if (at >= 0 && after[at]) spot.ledge = after[at];
    }));
  }
};

(function () {
  const get = id => document.getElementById(id);
  reserveCoveredStrip();
  window.addEventListener('resize', reserveCoveredStrip);
  keepTopVisible();
  if (document.fonts) document.fonts.ready.then(renderTurtle); // measures the sign again
  let width = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    placeShortLink();
    renderTurtle();
  });
  get('turtle-bye').addEventListener('click', sendTurtleAway);
  get('turtle-walker').addEventListener('animationend', e => { if (e.target.id === 'turtle-walker') turtleGone(); });
  document.querySelectorAll('[data-time-mode]').forEach(b => b.addEventListener('click', () => { window.Tracker.useLocalTime(b.dataset.timeMode === 'local'); renderTimeBar(); }));
  get('btn-short-link').addEventListener('click', copyShortLink);
  get('btn-lang-picker').addEventListener('click', openLangModal);
  ['lang-close-btn', 'lang-footer-close-btn'].forEach(id => get(id).addEventListener('click', closeLangModal));
  get('lang-modal').addEventListener('click', e => { if (e.target.id === 'lang-modal') closeLangModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLangModal(); });

  get('update-notice').addEventListener('click', () => {
    if (window.Tracker.unsaved()) offerUpdate(); // typed meanwhile
    else moveOn();
  });
  window.addEventListener('focus', () => checkForUpdate());
  window.addEventListener('pageshow', () => checkForUpdate(true));
  document.addEventListener('visibilitychange', () => checkForUpdate(true));
  document.addEventListener('input', offerUpdate);
  const whenIdle = (fn, delay) => (window.requestIdleCallback
    ? window.requestIdleCallback(fn, { timeout: delay })
    : setTimeout(fn, delay));
  setInterval(() => checkForUpdate(), 300000);
  setTimeout(() => whenIdle(() => checkForUpdate(true), 2000), 1500);
  document.querySelectorAll('[data-shown-version]').forEach(el => { el.textContent = `${window.SVS_BETA ? 'BETA ' : ''}v${version}`; el.classList.toggle('beta', !!window.SVS_BETA); }); // beside the title, and at the end of the page

  let saved = null;
  try { saved = localStorage.getItem(LANG_STORAGE_KEY); } catch (e) { /* the browser blocks it */ }
  applyLanguage(TEXT[saved] ? saved : detectBrowserLang());
  if (!TEXT[saved] && canRemember()) openLangModal(); // never asks when the answer can't be saved
  setupGuests();
  whenIdle(() => {
    mascotStarted = true;
    setupMascot();
    renderMascot();
    loadSvsDates();
  }, 1200);

  /* A new game day brings a new count, and brings back whoever was sent home */
  let shownDay = today();
  setInterval(() => {
    renderTimeBar();
    if (today() === shownDay) return;
    shownDay = today();
    renderTurtle();
    renderMascot();
    loadSvsDates();
  }, 15000);
}());
