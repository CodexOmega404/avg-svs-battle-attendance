/* Google's own Firestore and sign-in emulators on this computer, and the page in front of them, for the checks that need real Firebase behaviour. Nothing
   reaches the real Firebase or Sheet.
   The folder has to hold: firestore.jar (tools/check_rules.js says where from), and the packages firebase@11.4.0 and firebase-tools. */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp' };
const wait = ms => new Promise(r => setTimeout(r, ms));

/* A key file as Google gives one, made here and worth nothing */
function keyFile(project) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  return { text: JSON.stringify({ type: 'service_account', project_id: project, private_key_id: 'made-up', private_key: privateKey, client_email: `sign-in@${project}.iam.gserviceaccount.com` }, null, 2), publicKey };
}

async function start(folder, { project, port }) {
  const ports = { store: port, auth: port + 1, hub: port + 2, logging: port + 3 };
  const config = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'stage-')), 'firebase.json');
  fs.writeFileSync(config, JSON.stringify({ emulators: { auth: { host: '127.0.0.1', port: ports.auth }, hub: { port: ports.hub }, logging: { port: ports.logging }, ui: { enabled: false } } }));
  const jobs = [
    spawn('java', ['-jar', path.join(folder, 'firestore.jar'), '--host', '127.0.0.1', '--port', String(ports.store)], { stdio: 'ignore' }),
    spawn(process.execPath, [path.join(folder, 'node_modules/firebase-tools/lib/bin/firebase.js'), 'emulators:start', '--only', 'auth', '--project', project, '--config', config], { stdio: 'ignore', cwd: path.dirname(config), env: { ...process.env, NODE_OPTIONS: '' } }),
  ];
  const up = async p => { for (let i = 0; i < 80; i += 1) { try { await fetch(`http://127.0.0.1:${p}/`); return; } catch (e) { await wait(500); } } throw new Error(`nothing answers on ${p}`); };
  await Promise.all([up(ports.store), up(ports.auth)]);
  const stage = { backendUrl: '', down: false, late: 0, root: ROOT };
  const server = http.createServer((req, res) => {
    const file = path.join(stage.root, path.normalize(decodeURIComponent(req.url.split('?')[0])).replace(/\/$/, '/index.html'));
    const name = path.basename(file);
    if (!file.startsWith(stage.root) || !fs.existsSync(file) || (stage.down && name === 'firebase-applet-config.json')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    if (name === 'config.js') res.end(`window.SVS_BACKEND = '${stage.backendUrl}';`);
    else if (name === 'firebase-applet-config.json') setTimeout(() => res.end(JSON.stringify({ apiKey: 'x', projectId: project, firestoreDatabaseId: '(default)' })), stage.late);
    else if (name === 'firebase-plan.js') {
      /* The same file, with every sign-in and every database led to the emulators */
      const text = fs.readFileSync(file, 'utf8');
      const signs = text.includes('initializeAuth,') ? 'initializeAuth' : 'getAuth';
      res.end(text.replace(`  ${signs},`, `  ${signs} as realAuth,\n  connectAuthEmulator,`).replace('  getFirestore,', '  getFirestore as realStore,\n  connectFirestoreEmulator,')
        .replace(/(from '[^']*firebase-firestore\.js';\n)/, `$1const ${signs} = (...a) => { const x = realAuth(...a); connectAuthEmulator(x, 'http://127.0.0.1:${ports.auth}', { disableWarnings: true }); return x; };
const getFirestore = (...a) => { const x = realStore(...a); connectFirestoreEmulator(x, '127.0.0.1', ${ports.store}); return x; };\n`));
    } else res.end(fs.readFileSync(file));
  });
  await new Promise(done => server.listen(0, done));
  return Object.assign(stage, {
    url: () => `http://127.0.0.1:${server.address().port}/`,
    async rules(text) {
      const res = await fetch(`http://127.0.0.1:${ports.store}/emulator/v1/projects/${project}:securityRules`, { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: text }] } }) });
      assert(res.ok, await res.text());
    },
    /* What stands there, past the rules, as the owner sees it in Google's console */
    async look(where) {
      const res = await fetch(`http://127.0.0.1:${ports.store}/v1/projects/${project}/databases/(default)/documents/${where}`, { headers: { Authorization: 'Bearer owner' } });
      return res.json();
    },
    async drop(where) {
      const res = await fetch(`http://127.0.0.1:${ports.store}/v1/projects/${project}/databases/(default)/documents/${where}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
      assert(res.ok, await res.text());
    },
    async put(where, fields) {
      const res = await fetch(`http://127.0.0.1:${ports.store}/v1/projects/${project}/databases/(default)/documents/${where}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ fields }) });
      assert(res.ok, await res.text());
    },
    /* Firebase's own files come from the folder, and nothing else from outside gets through */
    route: context => context.route(u => !['localhost', '127.0.0.1'].includes(u.hostname), r => {
      const m = r.request().url().match(/^https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/(firebase-(?:app|auth|firestore)\.js)$/);
      return m ? r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(folder, 'node_modules/firebase', m[1])) }) : r.abort();
    }),
    stop() { jobs.forEach(j => j.kill('SIGTERM')); server.close(); },
  });
}
module.exports = { start, keyFile, ROOT };
