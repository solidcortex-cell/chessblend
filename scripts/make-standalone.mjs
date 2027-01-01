#!/usr/bin/env node
/**
 * Build chessblend-standalone.html: one HTML file with the interface, React app,
 * Reckless (WASM), Maia-3 5M (ONNX), ONNX Runtime Web, and the bundled
 * opening table. Engine payloads are gzip + base64 inside the HTML and unpacked
 * into Blob workers when the file opens.
 *
 * Usage: npm run build && npm run standalone
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const publicDir = join(root, 'public');
const fmt = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;

function fail(message) {
  console.error(`Standalone build failed: ${message}`);
  process.exit(1);
}

if (!existsSync(join(dist, 'index.html'))) fail('dist/index.html was not found. Run "npm run build" first.');

const distIndex = readFileSync(join(dist, 'index.html'), 'utf8');
const jsMatch = /<script[^>]+src="([^"]+\.js)"/.exec(distIndex);
const cssMatch = /<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/.exec(distIndex) || /<link[^>]+href="([^"]+\.css)"[^>]+rel="stylesheet"/.exec(distIndex);
if (!jsMatch || !cssMatch) fail('Could not find the built JS and CSS files in dist/index.html.');
const assetPath = (href) => join(dist, href.replace(/^\//, ''));
const appJs = readFileSync(assetPath(jsMatch[1]), 'utf8');
const appCss = readFileSync(assetPath(cssMatch[1]), 'utf8');
if (/<\/script/i.test(appJs)) fail('The app bundle contains a closing script tag and cannot be inlined safely.');
if (/\bimport\s+[^(]/.test(appJs.slice(0, 4000))) console.warn('Warning: app bundle may contain static imports; standalone output may need review.');

const readPublic = (rel) => readFileSync(join(publicDir, rel));
const recklessWorkerJs = readPublic('engine/reckless-worker.js').toString('utf8');
const recklessJs = readPublic('engine/reckless.js').toString('utf8');
const recklessWasm = readPublic('engine/reckless_bg.wasm');
const maiaWorker = readPublic('maia/maia3-worker.js').toString('utf8');
const maiaModel = readPublic('maia/maia3-5m-fp16.onnx');
const ortJs = readPublic('maia/ort.wasm.min.js').toString('utf8');
const ortMjs = readPublic('maia/ort-wasm-simd-threaded.mjs');
const ortWasm = readPublic('maia/ort-wasm-simd-threaded.wasm');

/* Reckless is a wasm-bindgen module worker. The boot script embeds reckless.js,
 * reckless-worker.js and the WASM binary as Blob URLs and patches the relative
 * WASM URL in reckless.js. */

/* ------------------------------ Patch Maia worker ----------------------------- */
let maiaSrc = maiaWorker;
function mustReplace(source, from, to, label) {
  if (!source.includes(from)) fail(`Maia worker layout changed: could not find ${label}.`);
  return source.replace(from, to);
}
// ORT is inlined before the worker instead of loaded with importScripts().
maiaSrc = mustReplace(maiaSrc, "importScripts('ort.wasm.min.js');\n", '', 'the importScripts line');
// The wasm binary is injected as an ArrayBuffer. The JS glue is loaded from a Blob URL.
maiaSrc = mustReplace(
  maiaSrc,
  "ort.env.wasm.wasmPaths = new URL('./', self.location.href).href;",
  'ort.env.wasm.wasmBinary = globalThis.__MAIA_ORT_WASM__;\nort.env.wasm.wasmPaths = { mjs: globalThis.__MAIA_ORT_MJS_URL__ };',
  'the wasmPaths line',
);
// Serve the model from the embedded bytes instead of fetching a relative file.
maiaSrc = mustReplace(
  maiaSrc,
  '  const response = await fetch(MODEL.file);',
  '  const response = { ok: true, status: 200, body: new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(globalThis.__MAIA_MODEL__)); controller.close(); } }) };',
  'the model fetch line',
);

/* ---------------------------------- Helpers ---------------------------------- */
const b64 = (buffer) => Buffer.from(buffer).toString('base64');
const gzB64 = (buffer) => gzipSync(buffer, { level: 9 }).toString('base64');
const hashOf = (buffer) => createHash('sha256').update(buffer).digest('hex').slice(0, 12);

// Sanity checks: Maia's worker verifies the model size and SHA-256 when SubtleCrypto exists.
const modelSha = createHash('sha256').update(maiaModel).digest('hex');
if (modelSha !== '4a013e05d69da7e74f102874384c41de93c761b7758cbda9368eb76d7da1af60') {
  fail('Maia-3 model checksum mismatch; the model file is not the expected 5M fp16 network.');
}
if (maiaModel.length !== 10823483) fail(`Maia-3 model size mismatch (${maiaModel.length}).`);

const payloads = {
  'gz-reckless': gzB64(recklessWasm),
  'gz-ort': gzB64(ortWasm),
  'gz-model': gzB64(maiaModel),
  'txt-reckless': b64(Buffer.from(recklessJs, 'utf8')),
  'txt-reckless-worker': b64(Buffer.from(recklessWorkerJs, 'utf8')),
  'txt-ort': b64(Buffer.from(ortJs, 'utf8')),
  'txt-ort-mjs': b64(ortMjs),
  'txt-maia': b64(Buffer.from(maiaSrc, 'utf8')),
};

/* ---------------------------------- Boot JS ---------------------------------- */
// Top-level classic script. It starts unpacking immediately and stores the promise
// on window.__CHESSBLEND_READY__. The app module below awaits it before mounting.
const boot = `(() => {
  const tag = (id) => document.getElementById(id).textContent.trim();
  window.__CHESSBLEND_READY__ = (async () => {
    try {
      const b64bytes = (b64) => {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      };
      const bytesB64 = (bytes) => {
        let s = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        return btoa(s);
      };
      const gunzip = async (b64) => {
        if (typeof DecompressionStream === 'undefined') throw new Error('This browser does not support DecompressionStream (gzip). Use a current Chrome, Edge, Firefox or Safari.');
        const gz = b64bytes(b64);
        const stream = new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
      };
      const text = (id) => new TextDecoder().decode(b64bytes(tag(id)));
      const [recklessWasm, ortWasm, model] = await Promise.all([gunzip(tag('gz-reckless')), gunzip(tag('gz-ort')), gunzip(tag('gz-model'))]);

      // Reckless module worker: reckless.js fetches its WASM relative to import.meta.url.
      // Give it a Blob URL for the embedded binary, then import reckless.js from its own Blob URL.
      const recklessWasmUrl = URL.createObjectURL(new Blob([recklessWasm], { type: 'application/wasm' }));
      const recklessModule =
        'globalThis.__CHESSBLEND_RECKLESS_WASM_URL__="' + recklessWasmUrl + '";\\n' +
        text('txt-reckless').replace("new URL('reckless_bg.wasm', import.meta.url)", 'globalThis.__CHESSBLEND_RECKLESS_WASM_URL__');
      const recklessModuleUrl = URL.createObjectURL(new Blob([recklessModule], { type: 'text/javascript' }));
      const recklessWorkerSource =
        text('txt-reckless-worker').replace("'./reckless.js'", JSON.stringify(recklessModuleUrl));
      const recklessWorkerUrl = URL.createObjectURL(new Blob([recklessWorkerSource], { type: 'text/javascript' }));

      // Maia Blob worker: preamble decodes ORT wasm and the model, then ORT JS and the patched worker run inline.
      const ortMjsUrl = URL.createObjectURL(new Blob([b64bytes(tag('txt-ort-mjs'))], { type: 'text/javascript' }));
      const maiaSource =
        'globalThis.__MAIA_ORT_WASM__=Uint8Array.from(atob("' + bytesB64(ortWasm) + '"),function(c){return c.charCodeAt(0)}).buffer;\\n' +
        'globalThis.__MAIA_MODEL__=Uint8Array.from(atob("' + bytesB64(model) + '"),function(c){return c.charCodeAt(0)}).buffer;\\n' +
        'globalThis.__MAIA_ORT_MJS_URL__="' + ortMjsUrl + '";\\n' +
        text('txt-ort') + '\\n' +
        text('txt-maia');
      const maiaUrl = URL.createObjectURL(new Blob([maiaSource], { type: 'text/javascript' }));

      window.__CHESSBLEND_ASSETS__ = {
        'engine/reckless-worker.js': recklessWorkerUrl,
        'maia/maia3-worker.js': maiaUrl,
      };
      window.__CHESSBLEND_STANDALONE__ = { recklessWasm: recklessWasm.length, ortWasm: ortWasm.length, model: model.length };
    } catch (err) {
      console.error('ChessBlend standalone assets could not be prepared:', err);
      window.__CHESSBLEND_BOOT_ERROR__ = String((err && err.message) || err);
    }
  })();
})();`;

/* --------------------------------- Assemble ---------------------------------- */
const tags = Object.entries(payloads)
  .map(([id, value]) => `<script type="text/plain" id="${id}">${value}</script>`)
  .join('\n');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<meta name="theme-color" content="#080b0a" />
<meta name="description" content="ChessBlend standalone — import real chess games, scout players and play human-like bots with Maia-3 and Reckless." />
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230d1210'/%3E%3Cpath d='M14 16h18v18H14z' fill='%238be36b'/%3E%3Cpath d='M32 16h18v18H32zM14 34h18v18H14z' fill='%23243a2e'/%3E%3Cpath d='M32 34h18v18H32z' fill='%238be36b'/%3E%3Ccircle cx='41' cy='43' r='5' fill='%230d1210'/%3E%3C/svg%3E" />
<title>ChessBlend — Human chess, blended</title>
<style>
${appCss}
</style>
</head>
<body>
<div id="root"></div>
<div id="standalone-boot-error" style="display:none;padding:24px;color:#ffb3b3;background:#1a0f0f;border-bottom:1px solid #5a2c2c;font:14px/1.6 system-ui,sans-serif"></div>
${tags}
<script>
${boot}
</script>
<script type="module">
await globalThis.__CHESSBLEND_READY__;
const bootError = window.__CHESSBLEND_BOOT_ERROR__;
if (bootError) {
  const box = document.getElementById('standalone-boot-error');
  if (box) { box.style.display = 'block'; box.textContent = 'Embedded engine assets could not be unpacked in this browser: ' + bootError + ' The interface still runs, but Reckless and Maia-3 may be unavailable.'; }
}
${appJs}
</script>
</body>
</html>
`;

const outPath = join(dist, 'chessblend-standalone.html');
writeFileSync(outPath, html, 'utf8');
// Also place a copy in public/ so the Settings download link works in dev and in future builds.
mkdirSync(publicDir, { recursive: true });
writeFileSync(join(publicDir, 'chessblend-standalone.html'), html, 'utf8');

const report = {
  generatedAt: new Date().toISOString(),
  file: 'chessblend-standalone.html',
  sizeBytes: Buffer.byteLength(html),
  appJsBytes: appJs.length,
  appCssBytes: appCss.length,
  embedded: {
    recklessWasmRaw: recklessWasm.length,
    recklessWasmGzip: gzipSync(recklessWasm, { level: 9 }).length,
    maiaModelRaw: maiaModel.length,
    maiaModelSha256: modelSha,
    ortWasmRaw: ortWasm.length,
    ortWasmGzip: gzipSync(ortWasm, { level: 9 }).length,
    standaloneManifest: {
      reckless: hashOf(recklessWasm),
      maia: hashOf(maiaModel),
      ort: hashOf(ortWasm),
    },
  },
};
writeFileSync(join(dist, 'standalone-manifest.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(`Standalone HTML written: ${outPath} (${fmt(Buffer.byteLength(html))})`);
console.log(`  app JS ${(appJs.length / 1024).toFixed(0)} KB, CSS ${(appCss.length / 1024).toFixed(0)} KB`);
console.log(`  Reckless wasm ${fmt(recklessWasm.length)} raw / ${fmt(gzipSync(recklessWasm, { level: 9 }).length)} gzip`);
console.log(`  Maia model ${fmt(maiaModel.length)} raw / ${fmt(gzipSync(maiaModel, { level: 9 }).length)} gzip`);
console.log(`  ORT wasm ${fmt(ortWasm.length)} raw / ${fmt(gzipSync(ortWasm, { level: 9 }).length)} gzip`);
console.log('A copy was also written to public/chessblend-standalone.html for the Settings download link.');
