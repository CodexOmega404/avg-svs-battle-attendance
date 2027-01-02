#!/usr/bin/env node
/* Checks or syncs this workspace against the latest `gemini` branch on GitHub.
   Usage:
     node tools/sync_from_github.js --check   (lists any files that differ from GitHub)
     node tools/sync_from_github.js --apply   (downloads and SHA-verifies differing/missing files) */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO = 'CodexOmega404/avg-svs-battle-attendance';
const BRANCH = process.argv.find((a) => a.startsWith('--branch='))?.split('=')[1] || 'gemini';
const APPLY = process.argv.includes('--apply');
const ROOT = path.resolve(__dirname, '..');

const SKIP_PREFIXES = ['public/assets/aistudio/', 'node_modules/'];
const SKIP_FILES = new Set(['bun.lock', 'package-lock.json']);

function gitBlobSha(buf) {
  return crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

function shouldSkip(relPath) {
  return SKIP_FILES.has(relPath) || SKIP_PREFIXES.some((p) => relPath.startsWith(p));
}

async function main() {
  const commitRes = await fetch(`https://api.github.com/repos/${REPO}/commits/${encodeURIComponent(BRANCH)}`);
  if (!commitRes.ok) throw new Error(`GitHub commit lookup failed (${commitRes.status})`);
  const commit = await commitRes.json();
  const sha = commit.sha;
  const subject = (commit.commit && commit.commit.message || '').split('\n')[0];
  console.log(`GitHub ${BRANCH}: ${sha.slice(0, 7)} — ${subject}`);

  const treeRes = await fetch(`https://api.github.com/repos/${REPO}/git/trees/${sha}?recursive=1`);
  if (!treeRes.ok) throw new Error(`GitHub tree lookup failed (${treeRes.status})`);
  const tree = await treeRes.json();

  const diffs = [];
  for (const item of tree.tree || []) {
    if (item.type !== 'blob' || shouldSkip(item.path)) continue;
    const fullPath = path.join(ROOT, item.path);
    if (!fs.existsSync(fullPath)) {
      diffs.push({ status: 'MISSING', path: item.path, sha: item.sha });
      continue;
    }
    const localSha = gitBlobSha(fs.readFileSync(fullPath));
    if (localSha !== item.sha) {
      diffs.push({ status: 'DIFFERS', path: item.path, sha: item.sha });
    }
  }

  if (!diffs.length) {
    console.log('Workspace matches GitHub (no missing or differing files).');
    return;
  }

  console.log(`Found ${diffs.length} file(s) differing from GitHub ${BRANCH}:`);
  for (const d of diffs) console.log(`  ${d.status}  ${d.path}`);

  if (!APPLY) {
    console.log('Run `node tools/sync_from_github.js --apply` to pull these files from GitHub.');
    process.exitCode = 2;
    return;
  }

  let updated = 0;
  for (const d of diffs) {
    const rawUrl = `https://raw.githubusercontent.com/${REPO}/${sha}/${d.path}`;
    const res = await fetch(rawUrl);
    if (!res.ok) throw new Error(`Failed to fetch ${d.path} (${res.status})`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (gitBlobSha(buf) !== d.sha) throw new Error(`SHA mismatch for ${d.path}`);
    const fullPath = path.join(ROOT, d.path);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, buf);
    updated += 1;
  }
  console.log(`Synced and SHA-verified ${updated} file(s) from ${BRANCH} (${sha.slice(0, 7)}).`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
