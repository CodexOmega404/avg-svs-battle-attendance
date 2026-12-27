/* The pop-up over the page, for one player's details in the Roster and, on touch screens, for the choices of an Assignment. It stands outside #main, so that drawing the page anew never closes it.
   The page behind it can't be reached or scrolled meanwhile. In the Google Site a fixed layer goes by our frame and not by the screen, so its place
   comes from placeOnScreen in shared.js, as for the language window. app.js and roster.js say what is in it, and what closing means. */
(function (root) {
  'use strict';
  const html = document.documentElement;
  const behind = () => document.querySelectorAll('.scroll-viewport, #update-notice');
  let el = null; // the layer; the card is in it
  let on = {};
  let timer = 0;
  let watch = [];
  let pressed = null;
  const pane = () => el.querySelector('.modal-body-scroll');
  const card = () => el.querySelector('.modal-card');
  const covered = () => parseFloat(getComputedStyle(html).getPropertyValue('--covered')) || 0;
  const typing = () => { const x = document.activeElement; return !!el && el.contains(x) && x.matches('textarea, input:not([type=checkbox])'); };
  const touch = () => root.matchMedia('(pointer: coarse)').matches;

  /* On a phone the browser's bar can cover the end of our frame. A long card goes on behind it, and its end can be scrolled above it. */
  function fit() {
    if (!el || (typing() && touch())) return;
    pane().style.paddingBottom = '';
    if (covered() && card().getBoundingClientRect().bottom > window.innerHeight - covered()) pane().style.paddingBottom = `${covered() + 14}px`;
  }
  /* A phone's keyboard covers the lower half of the screen, and inside the Google Site nothing tells us so or moves the box above it.
     So the box that is typed in goes to the top of the card, with room below to scroll by. */
  function lift(x) {
    if (!typing() || !touch()) return;
    pane().style.paddingBottom = `${Math.round(window.innerHeight * 0.6)}px`;
    pane().scrollTop += (x.closest('.f') || x).getBoundingClientRect().top - pane().getBoundingClientRect().top - 10;
  }
  function place() {
    if (!el || typing()) return; // with the keyboard open, the phone may move the site for a moment
    fit();
    root.placeOnScreen((above, below) => {
      if (!el) return;
      el.style.setProperty('--above', `${Math.round(above)}px`);
      el.style.setProperty('--below', `${Math.round(below)}px`);
      fit();
    });
  }
  const later = ms => { clearTimeout(timer); timer = setTimeout(place, ms); };

  function open(label) {
    el = document.createElement('div');
    el.id = 'popup';
    el.className = 'modal-backdrop';
    el.lang = html.lang;
    el.dir = html.dir || 'ltr';
    el.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="popup-title" tabindex="-1"><div class="modal-head"><div class="popup-head"></div><button type="button" class="modal-close" aria-label="${label}">✕</button></div><div class="modal-body-scroll"><div></div></div></div>`;
    html.style.setProperty('--bar', `${window.innerWidth - html.clientWidth}px`);
    html.classList.add('popup-open');
    behind().forEach(x => { x.inert = true; });
    document.body.appendChild(el);
    el.querySelector('.modal-close').addEventListener('click', () => on.close());
    /* Pressed and let go outside the card: marking text and letting go outside doesn't count */
    el.addEventListener('pointerdown', e => { pressed = e.target; });
    el.addEventListener('click', e => { if (e.target === el && pressed === el && on.outside()) on.close(); });
    el.addEventListener('touchend', () => later(300), { passive: true });
    el.addEventListener('focusin', e => lift(e.target));
    el.addEventListener('focusout', () => later(500)); // not at once: a tap on a button must still find it in its place
    if (root.IntersectionObserver) { const w = new IntersectionObserver(() => later(50), { threshold: Array.from({ length: 101 }, (_, i) => i / 100) }); w.observe(el); watch.push(w); }
    if (root.ResizeObserver) { const w = new ResizeObserver(fit); w.observe(pane().firstChild); watch.push(w); }
    place();
  }
  /* Opens it, or draws it anew in the same place. `what` = { id, head, body, close(), outside() } */
  function show(what) {
    const fresh = !el || on.id !== what.id;
    if (!el) open(root.I18N.T`Close`);
    on = what;
    const at = fresh ? 0 : pane().scrollTop;
    el.querySelector('.popup-head').innerHTML = what.head;
    pane().firstChild.innerHTML = what.body;
    fit();
    pane().scrollTop = at;
    if (fresh || !el.contains(document.activeElement)) card().focus({ preventScroll: true });
  }
  /* True when it was open */
  function hide() {
    if (!el) return false;
    clearTimeout(timer);
    watch.forEach(w => w.disconnect());
    watch = [];
    el.remove();
    el = null;
    on = {};
    html.classList.remove('popup-open');
    behind().forEach(x => { x.inert = false; });
    return true;
  }
  /* Scrolls something inside into view. scrollIntoView would also move the Google Site around us. */
  function reveal(x) {
    if (typing() && touch()) return;
    const a = x.getBoundingClientRect();
    const b = pane().getBoundingClientRect();
    const end = Math.min(b.bottom, window.innerHeight - covered());
    if (a.top < b.top + 10) pane().scrollTop -= b.top + 10 - a.top; else if (a.bottom > end - 10) pane().scrollTop += Math.min(a.bottom - end + 10, a.top - b.top - 10);
  }
  document.addEventListener('keydown', e => {
    if (!el || e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); on.close(); } else if (e.key === 'Tab') {
      const all = [...el.querySelectorAll('button, input, select, textarea, summary, a[href]')].filter(x => !x.disabled && x.offsetParent);
      const now = document.activeElement;
      const end = e.shiftKey ? all[0] : all[all.length - 1];
      if (now === end || !el.contains(now) || (e.shiftKey && now === card())) { all[e.shiftKey ? all.length - 1 : 0].focus(); e.preventDefault(); }
    }
  });
  window.addEventListener('resize', () => { if (el) { fit(); later(100); } });
  root.Popup = { show, hide, reveal, shows: id => !!el && on.id === id, holds: x => !!el && el.contains(x) };
}(self));
