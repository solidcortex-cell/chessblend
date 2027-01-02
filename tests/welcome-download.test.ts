import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WELCOME_SEEN_KEY, parsePageHash, shouldShowWelcome } from '../src/lib/welcomeGate';

const PAGE_IDS = ['dashboard', 'puzzles', 'players', 'play', 'multiplayer', 'games', 'history', 'playbot', 'aivai', 'board', 'scout', 'analysis', 'settings'];

describe('landing page at the main address', () => {
  it('always shows the landing page on the bare website address, even after a first visit', () => {
    // First visit: no stored flag.
    expect(shouldShowWelcome({ hash: '', installed: false, welcomeSeen: null, pageIds: PAGE_IDS })).toBe(true);
    // Later visits: the flag is already set, but the website still shows the landing page.
    expect(shouldShowWelcome({ hash: '', installed: false, welcomeSeen: '1', pageIds: PAGE_IDS })).toBe(true);
    // A trailing slash or unknown hash must not hide the landing page on the website.
    expect(shouldShowWelcome({ hash: '#/', installed: false, welcomeSeen: '1', pageIds: PAGE_IDS })).toBe(true);
    expect(shouldShowWelcome({ hash: '#not-a-page', installed: false, welcomeSeen: '1', pageIds: PAGE_IDS })).toBe(true);
  });

  it('does not show the landing page when a real page hash is open', () => {
    expect(parsePageHash('#dashboard', PAGE_IDS)).toBe('dashboard');
    expect(parsePageHash('#/dashboard', PAGE_IDS)).toBe('dashboard');
    expect(parsePageHash('#dashboard?x=1', PAGE_IDS)).toBe('dashboard');
    expect(shouldShowWelcome({ hash: '#dashboard', installed: false, welcomeSeen: '1', pageIds: PAGE_IDS })).toBe(false);
    expect(shouldShowWelcome({ hash: '#dashboard', installed: true, welcomeSeen: null, pageIds: PAGE_IDS })).toBe(false);
  });

  it('shows the landing page once in an installed app, then opens the dashboard', () => {
    expect(shouldShowWelcome({ hash: '', installed: true, welcomeSeen: null, pageIds: PAGE_IDS })).toBe(true);
    expect(shouldShowWelcome({ hash: '', installed: true, welcomeSeen: '1', pageIds: PAGE_IDS })).toBe(false);
  });

  it('uses the same welcome-seen key in the gate and in the app', () => {
    expect(WELCOME_SEEN_KEY).toBe('chessblend.welcomeSeen');
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('WELCOME_SEEN_KEY');
    expect(app).not.toContain("'chessblend.welcomeSeen'");
    expect(app).toContain('decideWelcome({');
  });
});

describe('Download for Mobile entry points', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const welcome = readFileSync('src/pages/Welcome.tsx', 'utf8');

  it('shows the hero Download for Mobile button on the landing page', () => {
    expect(welcome).toContain('className="hero-download-btn"');
    expect(welcome).toContain('Download for Mobile');
    expect(welcome).toContain('onClick={scrollToMobile}');
  });

  it('opens the download card from the sidebar link', () => {
    const link = app.match(/<a\s+className="side-nav-download"[\s\S]*?<\/a>/);
    expect(link).not.toBeNull();
    expect(link![0]).toContain('Download for Mobile');
    expect(link![0]).toContain("openWelcome('mobile')");
  });

  it('opens the download card from the mobile top-bar button', () => {
    const button = app.match(/<button\s+type="button"\s+className="icon-btn is-download"[\s\S]*?<\/button>/);
    expect(button).not.toBeNull();
    expect(button![0]).toContain('aria-label="Download for Mobile"');
    expect(button![0]).toContain("openWelcome('mobile')");
  });

  it('clears the page hash and scrolls the landing page to the download card', () => {
    const openWelcome = app.match(/const openWelcome = [\s\S]*?\n  };/);
    expect(openWelcome).not.toBeNull();
    expect(openWelcome![0]).toContain('window.history.replaceState');
    expect(openWelcome![0]).toContain('setWelcomeFocus(focus)');
    expect(openWelcome![0]).toContain('setShowWelcome(true)');
    expect(app).toContain('focusMobile={welcomeFocus === \'mobile\'}');
    expect(welcome).toContain('id="welcome-mobile"');
    expect(welcome).toContain("document.getElementById('welcome-mobile')?.scrollIntoView({ block: 'start' })");
  });
});
