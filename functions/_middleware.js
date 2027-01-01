/* The login in front of the beta page. Cloudflare runs this before it sends any file, so without a login nobody gets the page, its code or its
   pictures (README.md, "The beta page"). This file belongs on the branch `beta` only. If it ever reached the live page, it would let everyone pass.
   The passwords are not here, because this file is public. They are in Cloudflare: Settings > Variables and Secrets, for Preview.
   Without them the page stays locked. */
const LOGINS = {
  member: { name: 'Member', secret: 'BETA_MEMBER_PASSWORD' },
  rep: { name: 'Alliance Rep', secret: 'BETA_REP_PASSWORD' },
  admin: { name: 'Admin', secret: 'BETA_ADMIN_PASSWORD' }
};
const MIN_LENGTH = 12; // too long to be found by trying
const DAYS = 7;
const COOKIE = '__Host-beta';
const TRIES = 10; // wrong ones for each visitor in 10 minutes, as far as one Cloudflare server sees them
const PERIOD = 600000;
const wrongOnes = new Map();

const isBeta = host => /\.wos-svs-2931\.pages\.dev\.?$/i.test(host);
const text = new TextEncoder();
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
/* Of two different texts, never says how much of them is the same */
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(async t => new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(t)))));
  return x.reduce((sum, byte, i) => sum | (byte ^ y[i]), 0) === 0;
}
/* Each login signs with its own password, so a member can't make themselves an admin's pass, and a new password ends the old passes */
async function sign(password, what) {
  const key = await crypto.subtle.importKey('raw', text.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, text.encode(what)));
}
/* The passwords that count: long enough, and no two the same, or a member's would open the admin's view */
function passwords(env) {
  const all = Object.entries(LOGINS).map(([role, l]) => [role, String(env[l.secret] || '').trim()]).filter(([, p]) => p.length >= MIN_LENGTH);
  return new Map(all.filter(([, p]) => all.filter(([, q]) => p === q).length === 1));
}
/* What is wrong with a password that doesn't count. It opens nothing, so this may be said to everyone. */
function faults(env) {
  const all = Object.values(LOGINS).map(l => [l, String(env[l.secret] || '').trim()]);
  return all.map(([l, p]) => [l.secret, !p ? 'not set' : p.length < MIN_LENGTH ? `too short, it needs at least ${MIN_LENGTH} characters` : all.filter(([, q]) => q === p).length > 1 ? 'the same as another one' : '']).filter(([, why]) => why);
}
async function roleFrom(request, known) {
  const pass = (request.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`));
  const [role, until, sum] = pass ? pass.slice(COOKIE.length + 1).split('.') : [];
  if (!known.has(role) || !/^\d{13}$/.test(until) || Number(until) < Date.now() || !sum) return '';
  return await same(sum, await sign(known.get(role), `${role}.${until}`)) ? role : '';
}
const cookie = (value, seconds) => `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Lax`;

function page(status, said, ready = true) {
  const form = `<form method="post" action="/beta-login">
      <label for="name">Login</label><input id="name" name="name" autocomplete="username" autocapitalize="none" spellcheck="false" required>
      <label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required>
      <button>Open the beta</button></form>`;
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>BETA · State 2931</title>
    <style>*{box-sizing:border-box}body{margin:0;padding:24px 16px;background:#F5F0E4;color:#1C1917;font:16px/1.5 system-ui,sans-serif}main{max-width:400px;margin:6vh auto 0;padding:24px;background:#FCF9F2;border:1px solid #E2DCCB;border-radius:16px}
    h1{margin:0 0 8px;font:700 24px/1.25 Georgia,serif}b.tag{display:inline-block;padding:2px 8px;border-radius:6px;background:#B45309;color:#fff;font-size:13px}p{margin:8px 0}label{display:block;margin:14px 0 4px;font-weight:700}
    input{width:100%;height:46px;padding:0 12px;border:1px solid #C4BBA5;border-radius:10px;background:#fff;font:inherit}button{width:100%;height:48px;margin-top:20px;border:0;border-radius:10px;background:#1C1917;color:#fff;font:700 16px system-ui,sans-serif;cursor:pointer}
    .bad{overflow-wrap:anywhere;padding:10px 12px;border:1px solid #F5A3A3;border-radius:10px;background:#FEE2E2;color:#991B1B}a{color:inherit;font-weight:700}</style></head>
    <body><main><b class="tag">BETA</b><h1>SvS tracker test page</h1><p>For testers only. Use the login you were given. Your tracker account doesn't work here.</p>
    ${said ? `<p class="bad" role="alert">${said}</p>` : ''}${ready ? form : ''}<p>The real tracker: <a href="https://wos-svs-2931.pages.dev/">wos-svs-2931.pages.dev</a></p></main></body></html>`, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
    }
  });
}
const goTo = (where, setCookie) => new Response(null, { status: 303, headers: { Location: where, 'Set-Cookie': setCookie, 'Cache-Control': 'no-store' } });

async function login(request, known) {
  const visitor = request.headers.get('CF-Connecting-IP') || '';
  const now = Date.now();
  if (wrongOnes.size > 5000) wrongOnes.clear();
  const before = (wrongOnes.get(visitor) || []).filter(t => now - t < PERIOD);
  if (before.length >= TRIES) return page(429, 'Too many wrong tries. Wait 10 minutes and try again.');
  const origin = request.headers.get('Origin');
  if (origin && origin !== 'null' && origin !== new URL(request.url).origin) return page(403, 'Please log in on this page.');
  let f;
  try { f = await request.formData(); } catch (e) { return page(400, 'Please try again.'); }
  const typed = String(f.get('name') || '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  const role = { member: 'member', rep: 'rep', 'alliance rep': 'rep', 'alliance representative': 'rep', admin: 'admin' }[typed] || '';
  const given = String(f.get('password') || '').trim();
  if (known.has(role) && await same(given, known.get(role))) {
    wrongOnes.delete(visitor);
    const until = now + DAYS * 864e5;
    return goTo('/', cookie(`${role}.${until}.${await sign(known.get(role), `${role}.${until}`)}`, DAYS * 86400));
  }
  wrongOnes.set(visitor, [...before, now]);
  return page(401, 'The login or the password is wrong.');
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (!isBeta(url.hostname)) return context.next();
  const known = passwords(env);
  if (!known.size) return page(503, `The beta is locked until its passwords are right in Cloudflare:<br>${faults(env).map(([name, why]) => `${name}: ${why}`).join('<br>')}`, false);
  if (url.pathname === '/beta-login') return request.method === 'POST' ? login(request, known) : Response.redirect(new URL('/', url).href, 303);
  if (url.pathname === '/beta-logout') return goTo('/', cookie('', 0));
  const role = await roleFrom(request, known);
  if (!role) return page(401, '');
  /* The page learns from config.js which view the login is for */
  const file = url.pathname === '/config.js' ? await env.ASSETS.fetch(new URL('/config.js', url)) : await context.next();
  const own = url.pathname === '/config.js' && file.ok;
  const out = own ? new Response(`${await file.text()}\nwindow.SVS_BETA_ROLE = '${role}';\n`, { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } }) : new Response(file.body, file);
  out.headers.set('Cache-Control', own ? 'no-store' : 'private, no-cache'); // no shared copy that someone without a login could get
  out.headers.set('X-Robots-Tag', 'noindex');
  return out;
}
