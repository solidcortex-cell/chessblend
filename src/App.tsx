import { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  Crown,
  Download,
  History,
  Info,
  LayoutDashboard,
  LoaderCircle,
  Puzzle,
  Radar,
  Search,
  Settings as SettingsIcon,
  Share2,
  Swords,
  TriangleAlert,
  Users,
  X,
} from 'lucide-react';
import { AppProvider, useApp } from './state/AppContext';
import { unlockSounds } from './lib/sounds';
import type { NavOptions, PageId } from './nav';
import { Dashboard } from './pages/Dashboard';
import { DailyPuzzles } from './pages/DailyPuzzles';
import { Players } from './pages/Players';
import { Play } from './pages/Play';
import { Multiplayer } from './pages/Multiplayer';
import { ActiveGames } from './pages/ActiveGames';
import { HistoryPage } from './pages/History';
import { PlayBot } from './pages/PlayBot';
import { AnalysisBoard } from './pages/AnalysisBoard';
import { Scout } from './pages/Scout';
import { Analysis } from './pages/Analysis';
import { Settings } from './pages/Settings';
import { Piece } from './components/Pieces';
import { Welcome } from './pages/Welcome';
import { isNativeMobileApp, isStandaloneApp } from './lib/pwa';
import { WELCOME_SEEN_KEY, parsePageHash, shouldShowWelcome as decideWelcome } from './lib/welcomeGate';
import { AiVsAi } from './pages/AiVsAi';
import { ProgressBar } from './components/ui';
import { LanguageSwitcher as FlagLanguageSwitcher } from './components/LanguageSwitcher';
import { LanguageSwitcher } from './components/WeglotLanguageSwitcher';

const NAV_ITEMS: { id: PageId; label: string; mobileLabel?: string; icon: React.ReactNode; mobile: boolean }[] = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: <LayoutDashboard size={18} />, mobile: true },
  { id: 'puzzles', label: 'Daily Puzzles', mobileLabel: 'Puzzles', icon: <Puzzle size={18} />, mobile: true },
  { id: 'players', label: 'Create custom opponent', mobileLabel: 'Custom', icon: <Users size={18} />, mobile: true },
  { id: 'play', label: 'New Game', mobileLabel: 'New', icon: <Swords size={18} />, mobile: true },
  { id: 'multiplayer', label: 'Multiplayer', mobileLabel: 'Multi', icon: <Share2 size={18} />, mobile: true },
  { id: 'games', label: 'Active games', mobileLabel: 'Games', icon: <Clock size={18} />, mobile: true },
  { id: 'history', label: 'History', icon: <History size={18} />, mobile: true },
  { id: 'playbot', label: 'Legend Bots', mobileLabel: 'Legends', icon: <Crown size={18} />, mobile: true },
  { id: 'aivai', label: 'AI vs AI', icon: <Bot size={18} />, mobile: false },
  { id: 'board', label: 'Analysis', icon: <Search size={18} />, mobile: true },
  { id: 'scout', label: 'Player Insights', mobileLabel: 'Insights', icon: <Radar size={18} />, mobile: true },
  { id: 'analysis', label: 'Accuracy', icon: <Activity size={18} />, mobile: false },
  { id: 'settings', label: 'Settings', icon: <SettingsIcon size={18} />, mobile: false },
];

const PAGE_IDS = NAV_ITEMS.map((n) => n.id);

function parseHash(): PageId | null {
  return parsePageHash(window.location.hash, PAGE_IDS) as PageId | null;
}

function shouldShowWelcome(): boolean {
  let welcomeSeen: string | null = null;
  try {
    welcomeSeen = window.localStorage.getItem(WELCOME_SEEN_KEY);
  } catch {
    // Storage may be blocked; the landing page still shows.
    welcomeSeen = null;
  }
  return decideWelcome({
    hash: window.location.hash,
    installed: isNativeMobileApp() || isStandaloneApp(),
    welcomeSeen,
    pageIds: PAGE_IDS,
  });
}

function Shell() {
  const { ready, accounts, toasts, dismissToast, analysis, persistence, activeGames, historyGames } = useApp();
  const [showWelcome, setShowWelcome] = useState(shouldShowWelcome);
  const [welcomeFocus, setWelcomeFocus] = useState<'top' | 'mobile'>('top');
  const [page, setPage] = useState<PageId>(() => parseHash() ?? 'dashboard');
  const [navOptions, setNavOptions] = useState<NavOptions>({});
  const [navSeq, setNavSeq] = useState(0);

  // Browsers allow audio only after a user gesture. Prepare the audio context on
  // the first click or key press so later bot moves can play their sounds.
  useEffect(() => {
    const unlock = () => unlockSounds();
    window.addEventListener('pointerdown', unlock, { once: true, capture: true });
    window.addEventListener('keydown', unlock, { once: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }, []);

  useEffect(() => {
    const onHash = () => {
      const parsed = parseHash();
      if (parsed) {
        setShowWelcome(false);
        setPage(parsed);
        setNavOptions({});
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = (next: PageId, options: NavOptions = {}) => {
    if (next === page) setNavSeq((value) => value + 1);
    setPage(next);
    setNavOptions(options);
    if (window.location.hash !== `#${next}`) {
      try {
        window.history.replaceState(null, '', `#${next}`);
      } catch {
        window.location.hash = `#${next}`;
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startFromWelcome = () => {
    try {
      window.localStorage.setItem(WELCOME_SEEN_KEY, '1');
    } catch {
      // The dashboard still opens when storage is blocked.
    }
    setShowWelcome(false);
    navigate('dashboard');
  };

  const openWelcome = (focus: 'top' | 'mobile' = 'top') => {
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    } catch {
      // The landing page still opens if the address cannot change.
    }
    setWelcomeFocus(focus);
    setShowWelcome(true);
    setPage('dashboard');
    setNavOptions({});
    window.scrollTo({ top: 0 });
  };

  const analysisPct = analysis.total > 0 ? Math.round((analysis.done / analysis.total) * 100) : 0;

  if (showWelcome) {
    return (
      <Welcome
        onStart={startFromWelcome}
        focusMobile={welcomeFocus === 'mobile'}
        headerAction={(
          <>
            <FlagLanguageSwitcher />
            <LanguageSwitcher />
          </>
        )}
      />
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button type="button" className="brand" onClick={() => navigate('dashboard')} aria-label="ChessBlend dashboard">
          <span className="brand-mark" aria-hidden="true"><Piece type="n" color="w" /></span>
          <span className="brand-text">
            <strong translate="no">Chess<span>Blend</span></strong>
            <small>Human chess, blended</small>
          </span>
        </button>

        <nav className="side-nav" aria-label="Main navigation">
          <div className="side-nav-label">Workspace</div>
          {NAV_ITEMS.filter((n) => n.id !== 'settings').map((item) => (
            <button
              key={item.id}
              type="button"
              className={`side-nav-item ${page === item.id ? 'is-active' : ''}`}
              onClick={() => navigate(item.id)}
              aria-current={page === item.id ? 'page' : undefined}
            >
              <span className="side-nav-icon">{item.icon}</span>
              <span className="side-nav-text">{item.label}</span>
              {item.id === 'players' && accounts.length > 0 && <span className="side-nav-badge">{accounts.length}</span>}
              {item.id === 'games' && activeGames.length > 0 && <span className="side-nav-badge">{activeGames.length}</span>}
              {item.id === 'history' && historyGames.length > 0 && <span className="side-nav-badge">{historyGames.length}</span>}
              {item.id === 'analysis' && analysis.running && (
                <span className="side-nav-live" title="Background analysis running"><i /> {analysisPct}%</span>
              )}
            </button>
          ))}
          <div className="side-nav-label side-nav-label-second">Preferences</div>
          <button
            type="button"
            className={`side-nav-item ${page === 'settings' ? 'is-active' : ''}`}
            onClick={() => navigate('settings')}
            aria-current={page === 'settings' ? 'page' : undefined}
          >
            <span className="side-nav-icon"><SettingsIcon size={18} /></span>
            <span className="side-nav-text">Settings</span>
          </button>
          <a
            className="side-nav-download"
            href="./"
            onClick={(event) => {
              event.preventDefault();
              openWelcome('mobile');
            }}
          >
            <Download size={17} aria-hidden="true" />
            <span>Download for Mobile</span>
          </a>
        </nav>

        {analysis.running && (
          <div className="side-analysis-card">
            <div className="side-analysis-head">
              <span><LoaderCircle size={13} className="spin" /> Analyzing</span>
              <strong>{analysisPct}%</strong>
            </div>
            <ProgressBar value={analysis.done} max={Math.max(1, analysis.total)} height={5} />
            <small>{analysis.done} / {analysis.total} games · depth {analysis.depth}</small>
          </div>
        )}

        <div className="sidebar-foot">
          <div className="engine-chip"><Cpu size={14} /><div><strong>Reckless</strong><span>local WASM · GPL-3.0</span></div><i className="engine-dot" /></div>
          <div className="engine-chip"><Cpu size={14} /><div><strong>Maia-3 5M</strong><span>local ONNX · AGPL-3.0</span></div><i className="engine-dot" /></div>
          <div className="local-note">
            <strong>{persistence === 'indexeddb' ? 'Local-first' : 'Memory mode'}</strong>
            <span>{persistence === 'indexeddb' ? 'Profiles stay in this browser.' : 'IndexedDB unavailable: export a backup.'}</span>
          </div>
        </div>
      </aside>

      <div className="app-main">
        <header className="mobile-topbar">
          <button type="button" className="brand brand-mobile" onClick={() => navigate('dashboard')}>
            <span className="brand-mark" aria-hidden="true"><Piece type="n" color="w" /></span>
            <span className="brand-text"><strong translate="no">Chess<span>Blend</span></strong></span>
          </button>
          <span className="mobile-page-label">{NAV_ITEMS.find((item) => item.id === page)?.label ?? ''}</span>
          <button
            type="button"
            className="icon-btn is-download"
            onClick={() => openWelcome('mobile')}
            aria-label="Download for Mobile"
            title="Download for Mobile"
          >
            <Download size={19} aria-hidden="true" />
          </button>
          <button type="button" className={`icon-btn ${page === 'settings' ? 'is-active' : ''}`} onClick={() => navigate('settings')} aria-label="Settings">
            <SettingsIcon size={19} />
          </button>
        </header>

        <main className="content">
          {!ready ? (
            <div className="app-loading">
              <div className="app-loading-mark"><Piece type="n" color="w" /></div>
              <LoaderCircle size={22} className="spin" />
              <div>
                <strong>Loading ChessBlend</strong>
                <span>Reading your local profiles and engine assets…</span>
              </div>
            </div>
          ) : (
            <div className="page-enter" key={`${page}-${navSeq}`}>
              {page === 'dashboard' && <Dashboard onNavigate={navigate} />}
              {page === 'puzzles' && <DailyPuzzles onNavigate={navigate} />}
              {page === 'players' && <Players onNavigate={navigate} />}
              {page === 'play' && <Play onNavigate={navigate} initialLegendId={navOptions.legendId} initialColor={navOptions.playAs} initialGameId={navOptions.gameId} initialBotId={navOptions.botId} initialBlend={navOptions.blend} initialSelfPlay={navOptions.selfPlay} initialSetupCategory={navOptions.setupCategory} />}
              {page === 'multiplayer' && <Multiplayer onNavigate={navigate} />}
              {page === 'games' && <ActiveGames onNavigate={navigate} />}
              {page === 'history' && <HistoryPage onNavigate={navigate} />}
              {page === 'playbot' && <PlayBot onNavigate={navigate} />}
              {page === 'aivai' && <AiVsAi onNavigate={navigate} />}
              {page === 'board' && <AnalysisBoard initialHistoryGameId={navOptions.historyGameId} />}
              {page === 'scout' && <Scout initialAccountId={navOptions.accountId} initialTab={navOptions.scoutTab} onNavigate={navigate} />}
              {page === 'analysis' && <Analysis />}
              {page === 'settings' && <Settings onNavigate={navigate} />}
            </div>
          )}
        </main>
      </div>

      <FlagLanguageSwitcher />
      <LanguageSwitcher />

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.filter((n) => n.mobile).map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mobile-nav-item ${page === item.id ? 'is-active' : ''}`}
            onClick={() => navigate(item.id)}
            aria-current={page === item.id ? 'page' : undefined}
          >
            {item.icon}
            <span>{item.mobileLabel ?? item.label}</span>
          </button>
        ))}
      </nav>

      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.tone}`}>
            <span className="toast-icon">
              {toast.tone === 'success' ? <CheckCircle2 size={17} /> : toast.tone === 'error' ? <TriangleAlert size={17} /> : <Info size={17} />}
            </span>
            <span className="toast-message">{toast.message}</span>
            <button type="button" className="toast-close" onClick={() => dismissToast(toast.id)} aria-label="Dismiss notification">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
