import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isNativeMobileApp } from '../src/lib/pwa';

describe('mobile app', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as {
    name: string;
    short_name: string;
    start_url: string;
    display: string;
    icons: { src: string; sizes: string; type: string; purpose?: string }[];
  };

  it('defines a standalone app manifest with 192, 512 and maskable icons', () => {
    expect(manifest.name).toContain('ChessBlend');
    expect(manifest.short_name).toBe('ChessBlend');
    expect(manifest.start_url).toBe('./');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.map((icon) => `${icon.sizes}:${icon.purpose ?? 'any'}`)).toEqual([
      '192x192:any',
      '512x512:any',
      '512x512:maskable',
    ]);
    for (const icon of manifest.icons) {
      expect(icon.type).toBe('image/png');
      expect(existsSync(`public/${icon.src}`)).toBe(true);
    }
    expect(existsSync('public/icons/apple-touch-icon.png')).toBe(true);
  });

  it('links the manifest and the Apple touch icon from index.html', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain('rel="manifest" href="./manifest.webmanifest"');
    expect(html).toContain('rel="apple-touch-icon" href="./icons/apple-touch-icon.png"');
  });

  it('ships a service worker that caches the shell and handles offline navigation', () => {
    const sw = readFileSync('public/sw.js', 'utf8');
    expect(sw).toContain("addEventListener('install'");
    expect(sw).toContain("addEventListener('activate'");
    expect(sw).toContain("addEventListener('fetch'");
    expect(sw).toContain("request.mode === 'navigate'");
    expect(sw).toContain("caches.match('./index.html')");
  });

  it('offers the large hero Download for Mobile button and the Android package on the landing page', () => {
    const welcome = readFileSync('src/pages/Welcome.tsx', 'utf8');
    expect(welcome).toContain('className="hero-download-btn"');
    expect(welcome).toContain('Download for Mobile');
    expect(welcome).toContain('./downloads/ChessBlend-Android.apk');
    expect(welcome).toContain('Download for iPhone');
    const apk = 'public/downloads/ChessBlend-Android.apk';
    expect(existsSync(apk)).toBe(true);
    expect(statSync(apk).size).toBeGreaterThan(10 * 1024 * 1024);
  });

  it('detects the bundled Android app user agent', () => {
    const androidApp =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 ChessBlendAndroid/1.0';
    expect(isNativeMobileApp(androidApp)).toBe(true);
    expect(
      isNativeMobileApp(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe(false);
    expect(isNativeMobileApp('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1')).toBe(false);
  });
});
