import { Suspense, lazy, useEffect, useState } from 'react';
import { AppProvider, useApp } from '../state/AppContext';
import { LanguageProvider } from '../i18n';
import { Wait } from '../components/ui';
import HomePage from '../features/home/HomePage';
import { hasSeenWelcome, isNewHere, rememberWelcome } from '../lib/firstVisit';
import { ErrorBoundary } from './ErrorBoundary';
import { Shell } from './Shell';
import { useRoute } from './router';
import { useTheme } from './theme';
import type { Route } from './routes';

// Each screen is its own file, so the first visit downloads only what it shows.
const WelcomePage = lazy(() => import('../features/welcome/WelcomePage'));
const GamePage = lazy(() => import('../features/game/GamePage'));
const MixPage = lazy(() => import('../features/mix/MixPage'));
const GamesPage = lazy(() => import('../features/games/GamesPage'));
const StudyPage = lazy(() => import('../features/study/StudyPage'));
const PlayersPage = lazy(() => import('../features/players/PlayersPage'));
const ReportPage = lazy(() => import('../features/report/ReportPage'));
const SettingsPage = lazy(() => import('../features/settings/SettingsPage'));
const AccuracyPage = lazy(() => import('../features/settings/AccuracyPage'));

const TITLE: Record<Route['page'], string> = {
  home: 'Play', game: 'Game', mix: 'Mix', games: 'Games', study: 'Study', players: 'Players', report: 'Player report', settings: 'Settings', accuracy: 'Accuracy',
};

function Screen({ route }: { route: Route }) {
  switch (route.page) {
    case 'home': return <HomePage />;
    case 'game': return <GamePage id={route.id} />;
    case 'mix': return <MixPage />;
    case 'games': return <GamesPage />;
    case 'study': return <StudyPage key={`${route.gameId}/${route.ply}`} gameId={route.gameId} ply={route.ply} />;
    case 'players': return <PlayersPage />;
    case 'report': return <ReportPage key={route.accountId} accountId={route.accountId} tab={route.tab} />;
    case 'settings': return <SettingsPage />;
    case 'accuracy': return <AccuracyPage />;
  }
}

/** The welcome page opens on a first visit to the front page. A link to any other screen skips it. */
function useWelcome(route: Route) {
  const { ready, accounts, bots, activeGames, historyGames } = useApp();
  const [open, setOpen] = useState(() => route.page === 'home' && !hasSeenWelcome());
  const newHere = isNewHere({ seen: !open, lists: [accounts, bots, activeGames, historyGames] });
  useEffect(() => {
    if (route.page !== 'home' || (ready && !newHere)) setOpen(false);
  }, [route.page, ready, newHere]);
  const start = () => {
    rememberWelcome();
    setOpen(false);
    window.scrollTo(0, 0);
  };
  return { welcome: open && route.page === 'home' && (!ready || newHere), start };
}

function Main() {
  const { ready, settings } = useApp();
  const route = useRoute();
  const { welcome, start } = useWelcome(route);
  const theme = useTheme(settings.theme, ready);
  useEffect(() => {
    document.title = `${TITLE[route.page]} | ChessBlend`;
  }, [route.page]);
  useEffect(() => { window.scrollTo(0, 0); }, [route]);
  const loading = <div className="page"><Wait>Setting up the board</Wait></div>;
  if (welcome) return <ErrorBoundary>{ready ? <Suspense fallback={loading}><WelcomePage onStart={start} /></Suspense> : loading}</ErrorBoundary>;
  return (
    <Shell route={route} theme={theme}>
      <ErrorBoundary key={route.page}>
        {ready ? <Suspense fallback={loading}><Screen route={route} /></Suspense> : loading}
      </ErrorBoundary>
    </Shell>
  );
}

export function App() {
  return <LanguageProvider><AppProvider><Main /></AppProvider></LanguageProvider>;
}
