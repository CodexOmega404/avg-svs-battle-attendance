/* Throwaway: signs in as a made-up player and gives it a name, a tag, a language */
(function () {
  document.head.insertAdjacentHTML('beforeend', '<style>html{scrollbar-width:none}</style>');
  const q = new URLSearchParams(location.search);
  try { localStorage.setItem('wos_resource_event_stacker_lang_v1', q.get('lang') || 'en'); } catch (e) {}
  const make = window.Demo.create;
  window.Demo.create = () => { const d = make(); return async x => { const r = await d(x); if (r && r.me) { if (q.get('name')) r.me.name = q.get('name'); if (q.get('tag')) r.me.tag = q.get('tag'); if (q.get('staff')) r.me.role = 'admin'; if (q.get('nofc')) r.me.chief = null; } return r; }; };
  addEventListener('load', () => setTimeout(async () => {
    if (q.get('local')) document.querySelector('[data-time-mode="local"]').click();
    if (!q.get('out')) document.querySelector(`[data-act="demo"][data-v="${q.get('as') || '900000001'}"]`).click();
  }, 1200));
}());
