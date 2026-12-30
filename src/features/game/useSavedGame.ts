import { useEffect, useRef } from 'react';
import type { Difficulty } from '../../types';
import { useApp } from '../../state/AppContext';
import type { TimeChoices } from './opponent';
import { forgetSession, type GameSession } from './session';
import type { BotGame } from './useBotGame';

interface Options {
  session: GameSession;
  bot: BotGame;
  name: string;
  difficulty: Difficulty;
  timeChoices: TimeChoices;
}

/** Keeps the game in "Still playing" after each move, and moves it to "Finished" at the end. */
export function useSavedGame({ session, bot, name, difficulty, timeChoices }: Options) {
  const { saveActiveGame, removeActiveGame, recordHistoryGame, removeHistoryGame } = useApp();
  const { game, playerColor, botColor, botInfo } = bot;
  const recorded = useRef(false);

  useEffect(() => {
    const { opponent } = session;
    if (game.result) {
      recorded.current = true;
      removeActiveGame(session.id);
      forgetSession(session.id);
      recordHistoryGame({
        id: session.id, playedAt: Date.now(), createdAt: session.createdAt, botName: name, legendId: opponent.legendId,
        selectedBotId: opponent.savedBotId, botConfig: opponent.config, difficulty, playerColor, result: game.result.outcome,
        title: game.result.title, reason: game.result.reason, termination: game.result.termination, moves: game.moves,
      });
      return;
    }
    if (recorded.current) {
      recorded.current = false;
      removeHistoryGame(session.id);
    }
    // A board nobody has touched is not worth listing.
    if (!game.moves.length && playerColor === 'w') return;
    const last = game.moves.at(-1)?.uci;
    saveActiveGame({
      id: session.id, createdAt: session.createdAt, updatedAt: Date.now(), playerColor, botColor, moves: game.moves,
      historyUcis: game.moves.map((m) => m.uci), fen: game.fen, turn: game.turn,
      lastMove: last ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null,
      botName: name, legendId: opponent.legendId, selectedBotId: opponent.savedBotId, activeBotName: opponent.name, config: opponent.config,
      difficulty, tcOverrides: timeChoices, sideChoice: session.side, botInfo: botInfo && { ...botInfo, warnings: botInfo.warnings ?? [] },
    });
  }, [session, game, name, difficulty, timeChoices, botInfo, playerColor, botColor, saveActiveGame, removeActiveGame, recordHistoryGame, removeHistoryGame]);
}
