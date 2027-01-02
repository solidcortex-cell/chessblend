import { defaultBlendConfig, type BlendConfig, type Color } from '../types';
import { replayUcisToSan } from './chess';
import type { HistoryGame } from './gameHistory';
import { opposite, resultTitle, sideLabel, type MatchMode, type MatchResultInfo } from './multiplayer';

export interface MultiplayerHistoryInput {
  roomId: string;
  /** Host started the room. Guest opened the invite link. */
  role: 'host' | 'guest';
  mode: MatchMode;
  /** Friend match: the host's color. Bot match: the bot's color. */
  hostSide: Color;
  moves: string[];
  result: MatchResultInfo;
  /** Name of the custom bot for a bot challenge. */
  botName?: string;
  /** Bot blend data, kept so Deep Review and History can describe the opponent. */
  botConfig?: BlendConfig | null;
  playedAt?: number;
  /** Friend matches: 1 for the first game, 2 after a rematch, and so on. */
  gameNo?: number;
}

/**
 * Build the History record for a finished link game.
 *
 * - Friend match: each device saves its own side, so both players can review it.
 * - Bot challenge: the guest played the bot. The host ran the bot, so the host
 *   record is marked as a hosted game with the guest's result.
 */
export function buildMultiplayerHistoryGame(input: MultiplayerHistoryInput): HistoryGame | null {
  if (!input.roomId) return null;
  let parsed: { san: string[]; ucis: string[] };
  try {
    parsed = replayUcisToSan(input.moves);
  } catch {
    return null;
  }
  const moves = parsed.san.map((san, index) => ({
    san,
    uci: parsed.ucis[index],
    color: (index % 2 === 0 ? 'w' : 'b') as Color,
  }));
  const isBot = input.mode === 'bot';
  const guestColor = opposite(input.hostSide);
  const spectator = isBot && input.role === 'host';
  const playerColor: Color = input.role === 'host' ? (isBot ? guestColor : input.hostSide) : guestColor;
  const result: HistoryGame['result'] =
    input.result.winner === 'draw' ? 'draw' : input.result.winner === playerColor ? 'win' : 'loss';
  const title = spectator
    ? input.result.winner === 'draw'
      ? 'Draw'
      : `${sideLabel(input.result.winner)} wins`
    : resultTitle(input.result, playerColor);
  const playedAt = input.playedAt ?? Date.now();
  return {
    id: `multiplayer:${input.roomId}:${input.role}${input.gameNo && input.gameNo > 1 ? `:${input.gameNo}` : ''}`,
    playedAt,
    createdAt: playedAt,
    botName: isBot ? input.botName?.trim() || 'Custom bot' : 'Friend match',
    legendId: null,
    selectedBotId: '',
    botConfig: isBot && input.botConfig ? input.botConfig : defaultBlendConfig(),
    playerColor,
    result,
    title,
    reason: input.result.reason,
    termination: input.result.termination,
    moves,
    selfPlay: false,
    online: isBot ? 'bot' : 'friend',
    ...(spectator ? { spectator: true } : {}),
  };
}
