/* Throwaway: signs in as a made-up player and gives it a name, a tag, a language */
(function () {
  document.head.insertAdjacentHTML('beforeend', '<style>html{scrollbar-width:none}</style>');
  const q = new URLSearchParams(location.search);
  try { localStorage.setItem('wos_resource_event_stacker_lang_v1', q.get('lang') || 'en'); } catch (e) {}
  const make = window.Demo.create;
  window.Demo.create = () => { const d = make(); return async x => { const r = await d(x); if (r && r.me) { if (q.get('name')) r.me.name = q.get('name'); if (q.get('tag')) r.me.tag = q.get('tag'); if (q.get('staff')) r.me.role = 'admin'; r.me.chief = { power: 512.5, fc: +(q.get('fc') || 9), level: null, gear: {}, charms: {}, from: 'manual' }; if (q.get('nofc')) r.me.chief = null; } return r; }; };
  addEventListener('load', () => setTimeout(async () => {
    document.querySelector(`[data-time-mode="${q.get('local') ? 'local' : 'utc'}"]`).click();
    if (!q.get('out')) document.querySelector(`[data-act="demo"][data-v="${q.get('as') || '900000001'}"]`).click();
  }, 1200));
}());
