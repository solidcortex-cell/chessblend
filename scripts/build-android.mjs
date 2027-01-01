#!/usr/bin/env node
/**
 * Build the ChessBlend Android package (a signed debug APK for sideloading).
 *
 * Requirements: JDK 17 and an Android SDK with platform android-34 and
 * build-tools 34.0.0. Use the build tools directly so no Gradle download or
 * project sync is needed.
 *
 * Usage:
 *   npm run build
 *   ANDROID_HOME=/path/to/android-sdk JAVA_HOME=/path/to/jdk-17 node scripts/build-android.mjs
 *
 * Output: public/downloads/ChessBlend-Android.apk (also copied into dist/downloads).
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = join(root, 'android');
const buildDir = join(androidDir, 'build');
const distDir = join(root, 'dist');
const outDir = join(root, 'public', 'downloads');
const outApk = join(outDir, 'ChessBlend-Android.apk');

function fail(message) {
  console.error(`Android build failed: ${message}`);
  process.exit(1);
}

function collectFiles(dir, extension, found = []) {
  if (!existsSync(dir)) return found;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, extension, found);
    else if (entry.name.endsWith(extension)) found.push(full);
  }
  return found;
}

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '';
if (!sdk) fail('Set ANDROID_HOME (or ANDROID_SDK_ROOT) to your Android SDK directory.');
const buildTools = join(sdk, 'build-tools', '34.0.0');
const androidJar = join(sdk, 'platforms', 'android-34', 'android.jar');
const tools = ['aapt2', 'd8', 'zipalign', 'apksigner'];
for (const tool of tools) {
  if (!existsSync(join(buildTools, tool))) fail(`Missing ${tool} in ${buildTools}. Install "build-tools;34.0.0".`);
}
if (!existsSync(androidJar)) fail(`Missing ${androidJar}. Install "platforms;android-34".`);
if (!existsSync(join(distDir, 'index.html'))) fail('dist/index.html was not found. Run "npm run build" first.');

const javaHome = process.env.JAVA_HOME || '';
const javaBin = javaHome ? join(javaHome, 'bin') : '';
const env = {
  ...process.env,
  ...(javaHome ? { JAVA_HOME: javaHome } : {}),
  PATH: [buildTools, ...(javaBin ? [javaBin] : []), process.env.PATH || ''].join(delimiter),
};

function run(command, args) {
  console.log(`> ${command} ${args.join(' ')}`);
  execFileSync(command, args, { stdio: 'inherit', env });
}

const tool = (name) => join(buildTools, name);
const jdk = (name) => (javaBin ? join(javaBin, name) : name);

/* 1. Copy the built web app into the APK assets.
 * The 80 MB single-file build and the downloads folder are left out. */
rmSync(buildDir, { recursive: true, force: true });
const assetsDir = join(buildDir, 'assets');
mkdirSync(assetsDir, { recursive: true });
const skip = new Set(['chessblend-standalone.html', 'standalone-manifest.json', 'downloads']);
for (const entry of readdirSync(distDir, { withFileTypes: true })) {
  if (skip.has(entry.name)) continue;
  cpSync(join(distDir, entry.name), join(assetsDir, entry.name), { recursive: true });
}
console.log('Copied web app assets into the APK.');

/* 2. Compile the resources and link the APK. */
const compiledRes = join(buildDir, 'resources.zip');
run(tool('aapt2'), ['compile', '--dir', join(androidDir, 'res'), '-o', compiledRes]);

const genDir = join(buildDir, 'gen');
const unsignedApk = join(buildDir, 'unsigned.apk');
run(tool('aapt2'), [
  'link',
  '-o', unsignedApk,
  '-I', androidJar,
  '--manifest', join(androidDir, 'AndroidManifest.xml'),
  '-A', assetsDir,
  '--java', genDir,
  compiledRes,
]);

/* 3. Compile the Java sources. */
const javaFiles = [...collectFiles(join(androidDir, 'java'), '.java'), ...collectFiles(genDir, '.java')];
const classesDir = join(buildDir, 'classes');
mkdirSync(classesDir, { recursive: true });
run(jdk('javac'), [
  '-encoding', 'UTF-8',
  '-source', '8',
  '-target', '8',
  '-bootclasspath', androidJar,
  '-d', classesDir,
  ...javaFiles,
]);

/* 4. Turn the classes into classes.dex and add it to the APK. */
const dexDir = join(buildDir, 'dex');
mkdirSync(dexDir, { recursive: true });
run(tool('d8'), [
  '--release',
  '--lib', androidJar,
  '--min-api', '24',
  '--output', dexDir,
  ...collectFiles(classesDir, '.class'),
]);
run('zip', ['-q', '-j', unsignedApk, join(dexDir, 'classes.dex')]);

/* 5. Align and sign the APK with a self-signed debug key. */
const alignedApk = join(buildDir, 'aligned.apk');
run(tool('zipalign'), ['-f', '4', unsignedApk, alignedApk]);

const keystore = join(androidDir, 'debug.keystore');
if (!existsSync(keystore)) {
  console.log('Creating android/debug.keystore (self-signed key for sideload updates).');
  run(jdk('keytool'), [
    '-genkeypair',
    '-keystore', keystore,
    '-storepass', 'android',
    '-alias', 'androiddebugkey',
    '-keypass', 'android',
    '-dname', 'CN=ChessBlend Debug,O=ChessBlend,C=US',
    '-keyalg', 'RSA',
    '-keysize', '2048',
    '-validity', '10000',
  ]);
}

mkdirSync(outDir, { recursive: true });
run(tool('apksigner'), [
  'sign',
  '--ks', keystore,
  '--ks-key-alias', 'androiddebugkey',
  '--ks-pass', 'pass:android',
  '--key-pass', 'pass:android',
  '--out', outApk,
  alignedApk,
]);
run(tool('apksigner'), ['verify', '--verbose', outApk]);

const distDownloads = join(distDir, 'downloads');
mkdirSync(distDownloads, { recursive: true });
copyFileSync(outApk, join(distDownloads, 'ChessBlend-Android.apk'));

console.log(`APK written: ${outApk} (${(statSync(outApk).size / 1024 / 1024).toFixed(2)} MB)`);
console.log('A copy was also written to dist/downloads for the running preview server.');
