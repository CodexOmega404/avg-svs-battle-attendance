/* Throwaway: signs in as a made-up player and gives it a name, a tag, a language */
(function () {
  const q = new URLSearchParams(location.search);
  try { localStorage.setItem('wos_resource_event_stacker_lang_v1', q.get('lang') || 'en'); } catch (e) {}
  const make = window.Demo.create;
  window.Demo.create = () => { const d = make(); const login = d.login || (d.calls && d.calls.login); return new Proxy(d, { get(o, k) { const f = o[k]; if (typeof f !== 'function') return f; return function (...a) { const r = f.apply(o, a); const fix = x => { if (x && x.me) { const n = q.get('name'); const t = q.get('tag'); if (n) x.me.name = n; if (t) x.me.tag = t; if (q.get('nofc')) x.me.chief = null; } return x; }; return r && r.then ? r.then(fix) : fix(r); }; } }); };
  addEventListener('load', () => setTimeout(async () => {
    if (q.get('local')) document.querySelector('[data-time-mode="local"]').click();
    if (!q.get('out')) document.querySelector(`[data-act="demo"][data-v="${q.get('as') || '900000001'}"]`).click();
  }, 1200));
}());
