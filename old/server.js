const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const BLOCKED_PREFIXES = ['/backend/', '/tools/', '/node_modules/'];
const BLOCKED_FILES = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/metadata.json',
  '/firestore.rules',
  '/firebase-blueprint.json',
  '/security_spec.md',
  '/eslint.config.mjs',
]);

app.use((req, res, next) => {
  const reqPath = req.path;
  if (reqPath === '/backend/Code.gs') return next();
  if (BLOCKED_FILES.has(reqPath) || BLOCKED_PREFIXES.some((prefix) => reqPath.startsWith(prefix))) {
    return res.status(404).end();
  }
  next();
});

app.use((req, res, next) => {
  const p = req.path;
  if (p === '/' || p === '/index.html' || p === '/config.js' || p === '/firebase-applet-config.json') {
    res.setHeader('Cache-Control', 'no-cache');
  } else if (req.query && typeof req.query.v === 'string' && /^[a-f0-9]{6,}$/i.test(req.query.v)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (/\.(?:webp|png|jpg|jpeg|svg|woff2?|wasm|gz)$/i.test(p) || p.startsWith('/vendor/') || p.startsWith('/images/') || p.startsWith('/data/')) {
    res.setHeader('Cache-Control', 'public, max-age=86400');
  } else if (/\.(?:css|js|json)$/i.test(p)) {
    res.setHeader('Cache-Control', 'public, max-age=300');
  }
  next();
});

app.use(express.static(__dirname, {
  dotfiles: 'ignore',
  index: 'index.html',
  cacheControl: false,
}));

app.get('/', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
