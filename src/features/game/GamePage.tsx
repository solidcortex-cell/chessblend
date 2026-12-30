import { useEffect, useMemo } from 'react';
import { useApp } from '../../state/AppContext';
import { go } from '../../app/router';
import { GameScreen } from './GameScreen';
import { findSession } from './session';

export default function GamePage({ id }: { id: string }) {
  const { activeGames, historyGames, accounts } = useApp();
  // Looked up once per game: the saved copy changes after every move, the sitting does not.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const session = useMemo(() => findSession(id, activeGames, accounts), [id]);
  useEffect(() => {
    if (session) return;
    const finished = historyGames.some((g) => g.id === id);
    go(finished ? { page: 'study', gameId: id } : { page: 'home' }, { replace: true });
  }, [session, historyGames, id]);
  return session && <GameScreen key={session.id} session={session} />;
}
