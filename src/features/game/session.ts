import type { BlendConfig, Color, Difficulty, PlayerAccount } from '../../types';
import { newActiveGameId, type ActiveGame } from '../../lib/activeGames';
import { normalizeBlendConfig } from '../../lib/blend';
import { getLegend } from '../../data/legends';
import type { Opponent, TimeChoices } from './opponent';

export type SideChoice = 'w' | 'b' | 'random';

/** One sitting at the board. A new game is a new session, so no state carries over by accident. */
export interface GameSession {
  id: string;
  createdAt: number;
  opponent: Opponent;
  difficulty: Difficulty;
  side: SideChoice;
  playerColor: Color;
  timeChoices: TimeChoices;
  saved: ActiveGame | null;
}

/** Games started in this tab. Saved games are rebuilt from storage instead. */
const started = new Map<string, GameSession>();

export function startSession(opponent: Opponent, side: SideChoice, difficulty: Difficulty): GameSession {
  const playerColor: Color = side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : side;
  const session: GameSession = { id: newActiveGameId(), createdAt: Date.now(), opponent, difficulty, side, playerColor, timeChoices: {}, saved: null };
  started.set(session.id, session);
  return session;
}

/** A finished game is read from history from now on, not reopened as a new one. */
export function forgetSession(id: string): void {
  started.delete(id);
}

function fromSaved(saved: ActiveGame, accounts: PlayerAccount[]): GameSession {
  const config: BlendConfig = normalizeBlendConfig(accounts, saved.config);
  return {
    id: saved.id,
    createdAt: saved.createdAt,
    opponent: { legendId: getLegend(saved.legendId)?.id ?? null, savedBotId: saved.selectedBotId, name: saved.activeBotName, config },
    difficulty: saved.difficulty,
    side: saved.sideChoice,
    playerColor: saved.playerColor,
    timeChoices: saved.tcOverrides,
    saved,
  };
}

export function findSession(id: string, activeGames: ActiveGame[], accounts: PlayerAccount[]): GameSession | null {
  const saved = activeGames.find((g) => g.id === id);
  return saved ? fromSaved(saved, accounts) : started.get(id) ?? null;
}
