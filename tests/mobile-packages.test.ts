import { describe, expect, it } from 'vitest';
import { buildWebClipProfile, createProfileUuid, escapeXml } from '../src/lib/mobilePackages';

describe('iPhone web clip profile', () => {
  it('builds a full-screen web clip for the given URL', () => {
    const xml = buildWebClipProfile({
      url: 'https://example.com/app/',
      label: 'ChessBlend',
      iconPngBase64: 'iVBORw0KGgo=',
      uuid: '11111111-2222-4333-8444-555555555555',
    });
    expect(xml).toContain('<string>com.apple.webClip.managed</string>');
    expect(xml).toContain('<string>https://example.com/app/</string>');
    expect(xml).toContain('<key>FullScreen</key>\n      <true/>');
    expect(xml).toContain('<key>IsRemovable</key>\n      <true/>');
    expect(xml).toContain('<key>Icon</key>\n        <data>iVBORw0KGgo=</data>');
    expect(xml).toContain('<string>11111111-2222-4333-8444-555555555555</string>');
    expect(xml).toContain('<key>PayloadType</key>\n  <string>Configuration</string>');
  });

  it('escapes XML and omits the icon when it is not available', () => {
    expect(escapeXml(`A & B <"C"> 'D'`)).toBe('A &amp; B &lt;&quot;C&quot;&gt; &apos;D&apos;');
    const xml = buildWebClipProfile({
      url: 'https://example.com/?a=1&b=2',
      label: "Tom & Jerry's",
      iconPngBase64: null,
    });
    expect(xml).toContain('<string>https://example.com/?a=1&amp;b=2</string>');
    expect(xml).toContain('<string>Tom &amp; Jerry&apos;s</string>');
    expect(xml).not.toContain('<key>Icon</key>');
  });

  it('creates upper-case UUIDs for the profile payloads', () => {
    expect(createProfileUuid()).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/);
  });
});
