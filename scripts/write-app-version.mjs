#!/usr/bin/env node
/**
 * Write dist/app-version.json after the Vite build.
 *
 * The Android app reads this file from the live website when it opens. It
 * compares the file hashes with the files it already has, downloads only the
 * changed files, and then serves the new version from its local cache. The
 * installed app therefore follows website updates without an app store update.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
if (!existsSync(join(dist, 'index.html'))) {
  console.error('app-version build failed: dist/index.html was not found. Run "npm run build" first.');
  process.exit(1);
}

const skipFiles = new Set(['chessblend-standalone.html', 'standalone-manifest.json', 'app-version.json']);
const skipDirs = new Set(['downloads']);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name)) walk(join(dir, entry.name), out);
    } else if (!skipFiles.has(entry.name)) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const files = walk(dist).map((full) => {
  const data = readFileSync(full);
  return {
    path: relative(dist, full).split(sep).join('/'),
    size: data.length,
    sha256: sha256(data),
  };
});

if (!files.some((f) => f.path === 'index.html')) {
  console.error('app-version build failed: index.html is missing from the file list.');
  process.exit(1);
}

const version = sha256(JSON.stringify(files.map((f) => `${f.path}:${f.size}:${f.sha256}`)));
const manifest = {
  version,
  generatedAt: new Date().toISOString(),
  files,
};
writeFileSync(join(dist, 'app-version.json'), JSON.stringify(manifest, null, 2), 'utf8');
console.log(`App version manifest written: ${version.slice(0, 12)} (${files.length} files).`);
