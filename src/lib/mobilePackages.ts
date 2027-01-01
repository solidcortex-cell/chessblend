/**
 * Mobile package helpers.
 * Android ships as a self-contained APK in public/downloads/. iPhone and iPad
 * use a Web Clip configuration profile (.mobileconfig): iOS installs it from
 * Settings and adds a full-screen ChessBlend icon to the Home Screen.
 */

export interface WebClipOptions {
  /** Page URL that the Home Screen icon opens. Must be http(s). */
  url: string;
  /** Name under the Home Screen icon. */
  label: string;
  /** Base64 PNG data for the icon (180-400 px is fine). Omit for the default icon. */
  iconPngBase64?: string | null;
  /** Unique profile identifier. Defaults to a new UUID-based identifier. */
  uuid?: string;
}

/** Escape text for XML element content and attributes. */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Make a UUID for the profile payloads. */
export function createProfileUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toUpperCase();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const value = Math.floor(Math.random() * 16);
    return (char === 'x' ? value : (value & 0x3) | 0x8).toString(16);
  }).toUpperCase();
}

/** Build the Apple configuration profile XML that adds ChessBlend to the Home Screen. */
export function buildWebClipProfile(options: WebClipOptions): string {
  const payloadUuid = options.uuid ?? createProfileUuid();
  const profileUuid = createProfileUuid();
  const label = escapeXml(options.label);
  const url = escapeXml(options.url);
  const payloadIdentifier = `com.chessblend.webclip.${payloadUuid}`;
  const icon = options.iconPngBase64
    ? `\n        <key>Icon</key>\n        <data>${options.iconPngBase64}</data>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
      <key>IgnoreManifestScope</key>
      <false/>
      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>${label}</string>
      <key>Precomposed</key>
      <false/>
      <key>URL</key>
      <string>${url}</string>${icon}
      <key>PayloadDescription</key>
      <string>Adds the ChessBlend web app to the Home Screen.</string>
      <key>PayloadDisplayName</key>
      <string>${label}</string>
      <key>PayloadIdentifier</key>
      <string>${escapeXml(payloadIdentifier)}</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>${payloadUuid}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>ChessBlend mobile app profile. It adds a full-screen ChessBlend icon to the Home Screen.</string>
  <key>PayloadDisplayName</key>
  <string>ChessBlend Mobile</string>
  <key>PayloadIdentifier</key>
  <string>${escapeXml(`com.chessblend.mobile.${profileUuid}`)}</string>
  <key>PayloadOrganization</key>
  <string>ChessBlend</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${profileUuid}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;
}

/** Read the app icon as base64 so the profile gets the ChessBlend Home Screen icon. */
export async function fetchWebClipIconBase64(): Promise<string | null> {
  try {
    const response = await fetch('./icons/apple-touch-icon.png');
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  } catch {
    return null;
  }
}

/** Download the iPhone/iPad Web Clip profile for the current site. */
export async function downloadWebClipProfile(): Promise<boolean> {
  try {
    const iconPngBase64 = await fetchWebClipIconBase64();
    const pageUrl = `${window.location.origin}${window.location.pathname}`;
    const xml = buildWebClipProfile({ url: pageUrl, label: 'ChessBlend', iconPngBase64 });
    const blob = new Blob([xml], { type: 'application/x-apple-aspen-config' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ChessBlend-iOS.mobileconfig';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  } catch {
    return false;
  }
}
