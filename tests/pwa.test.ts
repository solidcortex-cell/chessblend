import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isIosDevice } from '../src/lib/pwa';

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

  it('detects iPhone and iPad devices, including iPadOS desktop user agents', () => {
    expect(isIosDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe(true);
    expect(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5)).toBe(true);
    expect(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
    expect(isIosDevice('Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140.0', 5)).toBe(false);
  });
});
