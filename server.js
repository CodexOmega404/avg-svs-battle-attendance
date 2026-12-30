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

app.use(express.static(__dirname, {
  dotfiles: 'ignore',
  index: 'index.html',
}));

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
