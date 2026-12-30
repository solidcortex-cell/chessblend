import type { Color, GameAnalysis, PlayerAccount } from '../../types';
import type { HistoricalGame } from '../../data/historicalGames';
import { START_FEN, formatDate, moveToUci, replayMoves } from '../../lib/chess';
import type { HistoryGame } from '../../lib/gameHistory';
import { historicalGameUcis } from '../../lib/historical';
import { parseAnalysisInput } from '../../lib/analysisInput';

/** A game or position opened on the study board. */
export interface LoadedGame {
  baseFen: string;
  ucis: string[];
  title: string | null;
  detail: string | null;
  note?: string;
  url?: string;
  orientation: Color;
  /** Earlier engine check of this same game, when there is one. */
  analysis?: GameAnalysis;
}

function resultText(result: 'win' | 'loss' | 'draw', color: Color): string {
  if (result === 'draw') return 'Draw';
  return (result === 'win') === (color === 'w') ? 'White won' : 'Black won';
}

const versus = (color: Color, player: string, opponent: string) => (color === 'w' ? `${player} against ${opponent}` : `${opponent} against ${player}`);

/** Find a finished game against a bot, or an imported game, by its id. */
export function findGame(id: string, history: HistoryGame[], accounts: PlayerAccount[]): LoadedGame | null {
  const played = history.find((g) => g.id === id);
  if (played) {
    return {
      baseFen: START_FEN,
      ucis: played.moves.map((m) => m.uci),
      title: versus(played.playerColor, 'You', played.botName),
      detail: `${resultText(played.result, played.playerColor)}. ${formatDate(played.playedAt)}`,
      orientation: played.playerColor,
    };
  }
  for (const account of accounts) {
    const game = account.games.find((g) => g.recordId === id);
    if (!game) continue;
    try {
      const replay = replayMoves(game.moves, game.startFen);
      return {
        baseFen: replay.startFen,
        ucis: replay.moves.map(moveToUci),
        title: versus(game.playerColor, account.displayName, game.opponent || 'an unknown player'),
        detail: [resultText(game.result, game.playerColor), game.date ? formatDate(game.date) : null, game.timeControl].filter(Boolean).join(', '),
        url: game.url?.startsWith('https://') ? game.url : undefined,
        orientation: game.playerColor,
        analysis: game.analysis,
      };
    } catch {
      return null;
    }
  }
  return null;
}

export function fromFamous(game: HistoricalGame): LoadedGame {
  return {
    baseFen: START_FEN,
    ucis: historicalGameUcis(game),
    title: `${game.white} against ${game.black}`,
    detail: `${game.title}, ${game.year}. ${game.result === '1-0' ? 'White won' : game.result === '0-1' ? 'Black won' : 'Draw'}`,
    note: game.note,
    orientation: 'w',
  };
}

/** Read pasted text as a position or a game. Throws AnalysisInputError when it is neither. */
export function fromText(text: string): LoadedGame {
  const parsed = parseAnalysisInput(text);
  if (parsed.kind === 'fen') return { baseFen: parsed.fen, ucis: [], title: null, detail: null, orientation: parsed.fen.split(' ')[1] === 'b' ? 'b' : 'w' };
  return {
    baseFen: parsed.baseFen,
    ucis: parsed.ucis,
    title: `${parsed.white} against ${parsed.black}`,
    detail: [parsed.event, parsed.year, parsed.result].filter(Boolean).join(', '),
    orientation: 'w',
  };
}
