#!/usr/bin/env node
/**
 * Build chessblend-standalone.html: one HTML file with the interface, React app,
 * Stockfish 19 Lite (WASM), Maia-3 5M (ONNX), ONNX Runtime Web, and the bundled
 * opening table. Engine payloads are gzip + base64 inside the HTML and unpacked
 * into Blob workers when the file opens.
 *
 * Runs as the last step of "npm run build", after Vite has made the
 * single-bundle build in dist-standalone/.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const bundle = join(root, 'dist-standalone');
const out = join(root, 'dist');
const publicDir = join(root, 'public');
const fmt = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;

function fail(message) {
  console.error(`Standalone build failed: ${message}`);
  process.exit(1);
}

if (!existsSync(join(bundle, 'index.html'))) fail('dist-standalone/index.html was not found. Use "npm run build", which builds it first.');

const distIndex = readFileSync(join(bundle, 'index.html'), 'utf8');
const jsMatch = /<script[^>]+src="([^"]+\.js)"/.exec(distIndex);
const cssMatch = /<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/.exec(distIndex) || /<link[^>]+href="([^"]+\.css)"[^>]+rel="stylesheet"/.exec(distIndex);
if (!jsMatch || !cssMatch) fail('Could not find the built JS and CSS files in dist/index.html.');
const assetPath = (href) => join(bundle, href.replace(/^\//, ''));
const appJs = readFileSync(assetPath(jsMatch[1]), 'utf8');
const appCss = readFileSync(assetPath(cssMatch[1]), 'utf8');
if (/<\/script/i.test(appJs)) fail('The app bundle contains a closing script tag and cannot be inlined safely.');
if (/\bimport\s+[^(]/.test(appJs.slice(0, 4000))) console.warn('Warning: app bundle may contain static imports; standalone output may need review.');

const readPublic = (rel) => readFileSync(join(publicDir, rel));
// Git may check text files out with Windows line endings; the patches below expect \n.
const readText = (rel) => readPublic(rel).toString('utf8').replace(/\r\n/g, '\n');
const sfJs = readText('engine/stockfish-19-lite-single.js');
const sfWasm = readPublic('engine/stockfish-19-lite-single.wasm');
const maiaWorker = readText('maia/maia3-worker.js');
const maiaModel = readPublic('maia/maia3-5m-fp16.onnx');
const ortJs = readText('maia/ort.wasm.min.js');
const ortMjs = readPublic('maia/ort-wasm-simd-threaded.mjs');
const ortWasm = readPublic('maia/ort-wasm-simd-threaded.wasm');

/* --------------------------- Patch Stockfish worker --------------------------- */
// The stockfish.js worker fetches its .wasm relative to its own script URL. In a
// Blob worker that URL cannot be fetched, so inject the embedded binary through
// the Emscripten instantiateWasm hook.
const sfMarker = '.instantiateWasm=function(e,r){';
if (sfJs.split(sfMarker).length !== 2) fail('Unexpected stockfish-19-lite-single.js layout (instantiateWasm hook not found once).');
const sfInjected =
  sfMarker +
  'if(globalThis.__CHESSBLEND_SF_WASM__){WebAssembly.instantiate(globalThis.__CHESSBLEND_SF_WASM__,e).then(function(res){r(res.instance,res.module)}).catch(function(err){setTimeout(function(){throw err},1)});return {};}';
const patchedSfJs = sfJs.replace(sfMarker, sfInjected);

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
  'gz-sf': gzB64(sfWasm),
  'gz-ort': gzB64(ortWasm),
  'gz-model': gzB64(maiaModel),
  'txt-sf': b64(Buffer.from(patchedSfJs, 'utf8')),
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
      const [sfWasm, ortWasm, model] = await Promise.all([gunzip(tag('gz-sf')), gunzip(tag('gz-ort')), gunzip(tag('gz-model'))]);

      // Stockfish Blob worker: embedded wasm is handed to Emscripten through a global.
      const sfSource =
        'globalThis.__CHESSBLEND_SF_WASM__=Uint8Array.from(atob("' + bytesB64(sfWasm) + '"),function(c){return c.charCodeAt(0)}).buffer;\\n' +
        text('txt-sf');
      const sfUrl = URL.createObjectURL(new Blob([sfSource], { type: 'text/javascript' }));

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
        'engine/stockfish-19-lite-single.js': sfUrl,
        'maia/maia3-worker.js': maiaUrl,
      };
      window.__CHESSBLEND_STANDALONE__ = { sfWasm: sfWasm.length, ortWasm: ortWasm.length, model: model.length };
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

// The page head comes from index.html, minus the links to the files embedded below.
const head = /<head>([\s\S]*?)<\/head>/.exec(distIndex)[1]
  .replace(/<script[^>]+src=[\s\S]*?<\/script>/g, '')
  .replace(/<link[^>]+rel="(?:stylesheet|modulepreload)"[^>]*>/g, '')
  .trim();

const html = `<!DOCTYPE html>
<html lang="en">
<head>
${head}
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
  if (box) { box.style.display = 'block'; box.textContent = 'Embedded engine assets could not be unpacked in this browser: ' + bootError + ' The interface still runs, but Stockfish and Maia-3 may be unavailable.'; }
}
${appJs}
</script>
</body>
</html>
`;

mkdirSync(out, { recursive: true });
const outPath = join(out, 'chessblend-standalone.html');
writeFileSync(outPath, html, 'utf8');
rmSync(bundle, { recursive: true, force: true });

const report = {
  generatedAt: new Date().toISOString(),
  file: 'chessblend-standalone.html',
  sizeBytes: Buffer.byteLength(html),
  appJsBytes: appJs.length,
  appCssBytes: appCss.length,
  embedded: {
    stockfishWasmRaw: sfWasm.length,
    stockfishWasmGzip: gzipSync(sfWasm, { level: 9 }).length,
    maiaModelRaw: maiaModel.length,
    maiaModelSha256: modelSha,
    ortWasmRaw: ortWasm.length,
    ortWasmGzip: gzipSync(ortWasm, { level: 9 }).length,
    standaloneManifest: {
      stockfish: hashOf(sfWasm),
      maia: hashOf(maiaModel),
      ort: hashOf(ortWasm),
    },
  },
};
writeFileSync(join(out, 'standalone-manifest.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(`Standalone HTML written: ${outPath} (${fmt(Buffer.byteLength(html))})`);
console.log(`  app JS ${(appJs.length / 1024).toFixed(0)} KB, CSS ${(appCss.length / 1024).toFixed(0)} KB`);
console.log(`  Stockfish wasm ${fmt(sfWasm.length)} raw / ${fmt(gzipSync(sfWasm, { level: 9 }).length)} gzip`);
console.log(`  Maia model ${fmt(maiaModel.length)} raw / ${fmt(gzipSync(maiaModel, { level: 9 }).length)} gzip`);
console.log(`  ORT wasm ${fmt(ortWasm.length)} raw / ${fmt(gzipSync(ortWasm, { level: 9 }).length)} gzip`);
