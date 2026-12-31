import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { LEGENDS } from '../src/data/legends';
import {
  arenaAccuracy,
  buildArenaActiveGame,
  buildArenaHistoryGame,
  cancelArenaMatch,
  configureArenaMatch,
  getArenaMatchState,
  pauseArenaMatch,
  resumeArenaMatch,
  simulateArenaMatchToEnd,
  startArenaMatch,
  type ArenaGradeInput,
  type ArenaMoveGrade,
  type ArenaSide,
} from '../src/lib/arenaMatch';
import { sanitizeHistoryGame, type HistoryGame } from '../src/lib/gameHistory';
import { filterHistoryGames } from '../src/lib/listFilters';
import type { BotMoveRequest } from '../src/lib/bot';

const whiteLegend = LEGENDS[0];
const blackLegend = LEGENDS[1];

const WHITE_SIDE: ArenaSide = { kind: 'legend', legendId: whiteLegend.id };
const BLACK_SIDE: ArenaSide = { kind: 'legend', legendId: blackLegend.id };

/** Fool's mate, keyed by the FEN of the position where each move is played. */
const FOOLS_MATE = (() => {
  const script = new Map<string, string>();
  const fens: string[] = [];
  const board = new Chess();
  const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
  for (const uci of moves) {
    fens.push(board.fen());
    script.set(board.fen(), uci);
    board.move(uci);
  }
  return { script, moves, fens };
})();

async function until(check: () => boolean, timeoutMs = 3000): Promise<void> {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting for the arena match.');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

type Grader = (input: ArenaGradeInput) => Promise<Omit<ArenaMoveGrade, 'color'>>;

function runConfigure(
  finished: HistoryGame[],
  chooseMove: (request: BotMoveRequest) => Promise<{ uci: string }>,
  options: {
    gradeMove?: Grader;
    minMoveIntervalMs?: number;
    betweenMoveMs?: number;
    wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
  } = {},
) {
  configureArenaMatch({
    getAccounts: () => [],
    getSoundEnabled: () => false,
    onFinished: (game) => finished.push(game),
    chooseMove,
    gradeMove: options.gradeMove ?? (async () => ({ accuracy: 90, cls: 'best', badge: null })),
    minMoveIntervalMs: options.minMoveIntervalMs ?? 0,
    betweenMoveMs: options.betweenMoveMs ?? 0,
    wait: options.wait ?? (async () => {}),
  });
}

describe('AI vs AI match runner', () => {
  beforeEach(() => {
    cancelArenaMatch();
  });

  afterEach(() => {
    cancelArenaMatch();
  });

  it('keeps playing with no page open and saves the finished match for History', async () => {
    const finished: HistoryGame[] = [];
    runConfigure(finished, async (request) => {
      const uci = FOOLS_MATE.script.get(request.chess.fen());
      if (!uci) throw new Error(`No scripted move for ${request.chess.fen()}`);
      return { uci };
    });

    startArenaMatch({ white: WHITE_SIDE, black: BLACK_SIDE });
    // Nobody subscribes here: this is the "user went to another page" case.
    await until(() => getArenaMatchState().status === 'over');
    const match = getArenaMatchState();

    expect(match.moves.map((move) => move.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(match.result).toMatchObject({
      winner: 'b',
      title: `${blackLegend.name} wins`,
      reason: 'Checkmate',
      termination: 'checkmate',
    });
    expect(finished).toHaveLength(1);
    const game = finished[0];
    expect(game).toMatchObject({
      botName: `${whiteLegend.name} vs ${blackLegend.name}`,
      arena: true,
      arenaWhite: { name: whiteLegend.name, legendId: whiteLegend.id },
      arenaBlack: { name: blackLegend.name, legendId: blackLegend.id },
      playerColor: 'w',
      result: 'loss',
      title: `${blackLegend.name} wins`,
      reason: 'Checkmate',
      termination: 'checkmate',
    });
    expect(game.moves.map((move) => move.uci)).toEqual(FOOLS_MATE.moves);
    expect(game.id).toBe(match.matchId);

    // The stored record keeps its arena mark and the two bot names.
    const saved = sanitizeHistoryGame(JSON.parse(JSON.stringify(game)));
    expect(saved?.arena).toBe(true);
    expect(saved?.arenaWhite).toEqual({ name: whiteLegend.name, legendId: whiteLegend.id });
    expect(saved?.arenaBlack).toEqual({ name: blackLegend.name, legendId: blackLegend.id });
    // The engine-facing helper builds the same record from the finished state.
    expect(buildArenaHistoryGame(match)?.arenaWhite?.name).toBe(whiteLegend.name);
  });

  it('waits while paused and continues from the same position after resume', async () => {
    const finished: HistoryGame[] = [];
    let blockOnBlack = true;
    runConfigure(finished, async (request) => {
      const uci = FOOLS_MATE.script.get(request.chess.fen());
      if (!uci) throw new Error(`No scripted move for ${request.chess.fen()}`);
      if (blockOnBlack && request.chess.fen() === FOOLS_MATE.fens[1]) {
        await new Promise<void>((_, reject) => {
          request.signal?.addEventListener(
            'abort',
            () => reject(Object.assign(new Error('Bot move cancelled.'), { name: 'AbortError' })),
            { once: true },
          );
        });
      }
      return { uci };
    });

    startArenaMatch({ white: WHITE_SIDE, black: BLACK_SIDE });
    await until(() => getArenaMatchState().moves.length === 1 && getArenaMatchState().thinkingSide === 'b');
    pauseArenaMatch();
    expect(getArenaMatchState().status).toBe('paused');
    expect(getArenaMatchState().thinkingSide).toBeNull();
    expect(finished).toHaveLength(0);

    blockOnBlack = false;
    resumeArenaMatch();
    expect(getArenaMatchState().status).toBe('playing');
    await until(() => getArenaMatchState().moves.length >= 2);
    expect(getArenaMatchState().moves.map((move) => move.san).slice(0, 2)).toEqual(['f3', 'e5']);
    cancelArenaMatch();
    expect(getArenaMatchState().status).toBe('idle');
  });

  it('stops a running match without saving it when it is cancelled', async () => {
    const finished: HistoryGame[] = [];
    runConfigure(finished, async (request) => {
      await new Promise<void>((_, reject) => {
        request.signal?.addEventListener(
          'abort',
          () => reject(Object.assign(new Error('Bot move cancelled.'), { name: 'AbortError' })),
          { once: true },
        );
      });
      return { uci: 'f2f3' };
    });

    startArenaMatch({ white: WHITE_SIDE, black: BLACK_SIDE });
    await until(() => getArenaMatchState().thinkingSide === 'w');
    cancelArenaMatch();
    expect(getArenaMatchState().status).toBe('idle');
    expect(getArenaMatchState().moves).toHaveLength(0);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(finished).toHaveLength(0);
  });

  it('lists a live match with its move number, turn and both accuracy scores', async () => {
    const finished: HistoryGame[] = [];
    runConfigure(
      finished,
      async (request) => {
        const uci = FOOLS_MATE.script.get(request.chess.fen());
        if (!uci) throw new Error(`No scripted move for ${request.chess.fen()}`);
        if (request.chess.fen() === FOOLS_MATE.fens[2]) {
          await new Promise<void>((_, reject) => {
            request.signal?.addEventListener(
              'abort',
              () => reject(Object.assign(new Error('Bot move cancelled.'), { name: 'AbortError' })),
              { once: true },
            );
          });
        }
        return { uci };
      },
      { gradeMove: async (input) => ({ accuracy: input.color === 'w' ? 82 : 64, cls: 'best', badge: null }) },
    );

    startArenaMatch({ white: WHITE_SIDE, black: BLACK_SIDE });
    // A live match is listed as soon as it starts, even before its first move.
    expect(buildArenaActiveGame(getArenaMatchState())).toMatchObject({ arena: true, arenaStatus: 'playing' });
    await until(() => getArenaMatchState().moves.length === 2 && getArenaMatchState().thinkingSide === 'w');
    await until(() => Object.keys(getArenaMatchState().grades).length === 2);
    const match = getArenaMatchState();
    const active = buildArenaActiveGame(match);
    expect(active).not.toBeNull();
    expect(active).toMatchObject({
      id: match.matchId,
      arena: true,
      arenaStatus: 'playing',
      botName: `${whiteLegend.name} vs ${blackLegend.name}`,
      arenaWhite: { name: whiteLegend.name, legendId: whiteLegend.id },
      arenaBlack: { name: blackLegend.name, legendId: blackLegend.id },
      turn: 'w',
      fen: match.fen,
    });
    expect(active!.moves.map((move) => move.san)).toEqual(['f3', 'e5']);
    // Two plies mean move 2 with White to move.
    expect(Math.floor(active!.moves.length / 2) + 1).toBe(2);
    expect(active!.arenaAccuracy).toEqual({ w: 82, b: 64 });
    expect(finished).toHaveLength(0);

    pauseArenaMatch();
    expect(buildArenaActiveGame(getArenaMatchState())?.arenaStatus).toBe('paused');
    cancelArenaMatch();
    expect(buildArenaActiveGame(getArenaMatchState())).toBeNull();
  });

  it('simulates a running match to the end at once and saves it to History', async () => {
    const finished: HistoryGame[] = [];
    const stalledWait = (_ms: number, signal?: AbortSignal) =>
      new Promise<void>((resolve) => {
        if (signal?.aborted) {
          resolve();
          return;
        }
        signal?.addEventListener('abort', () => resolve(), { once: true });
      });
    runConfigure(
      finished,
      async (request) => {
        const uci = FOOLS_MATE.script.get(request.chess.fen());
        if (!uci) throw new Error(`No scripted move for ${request.chess.fen()}`);
        return { uci };
      },
      { minMoveIntervalMs: 0, betweenMoveMs: 60_000, wait: stalledWait },
    );

    startArenaMatch({ white: WHITE_SIDE, black: BLACK_SIDE });
    // The normal loop is now stuck in its 60 s pause after the first move.
    await until(() => getArenaMatchState().moves.length === 1);
    const started = Date.now();
    simulateArenaMatchToEnd();
    expect(getArenaMatchState().simulating).toBe(true);
    expect(buildArenaActiveGame(getArenaMatchState())?.arenaStatus).toBe('simulating');
    await until(() => getArenaMatchState().status === 'over', 1000);
    expect(Date.now() - started).toBeLessThan(1000);
    const match = getArenaMatchState();
    expect(match.simulating).toBe(false);
    expect(match.moves.map((move) => move.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(finished).toHaveLength(1);
    expect(finished[0]).toMatchObject({ arena: true, title: `${blackLegend.name} wins`, termination: 'checkmate' });
    expect(buildArenaActiveGame(match)).toBeNull();
    await until(() => Object.keys(getArenaMatchState().grades).length === 4);
    expect(arenaAccuracy(getArenaMatchState().grades)).toEqual({ w: 90, b: 90 });
  });

  it('simulates a paused match from its current position to the end', async () => {
    const finished: HistoryGame[] = [];
    let blockOnBlack = true;
    runConfigure(finished, async (request) => {
      const uci = FOOLS_MATE.script.get(request.chess.fen());
      if (!uci) throw new Error(`No scripted move for ${request.chess.fen()}`);
      if (blockOnBlack && request.chess.fen() === FOOLS_MATE.fens[1]) {
        await new Promise<void>((_, reject) => {
          request.signal?.addEventListener(
            'abort',
            () => reject(Object.assign(new Error('Bot move cancelled.'), { name: 'AbortError' })),
            { once: true },
          );
        });
      }
      return { uci };
    });

    startArenaMatch({ white: WHITE_SIDE, black: BLACK_SIDE });
    await until(() => getArenaMatchState().moves.length === 1 && getArenaMatchState().thinkingSide === 'b');
    pauseArenaMatch();
    expect(getArenaMatchState().status).toBe('paused');
    blockOnBlack = false;
    simulateArenaMatchToEnd();
    expect(getArenaMatchState().simulating).toBe(true);
    await until(() => getArenaMatchState().status === 'over');
    expect(getArenaMatchState().moves.map((move) => move.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(finished).toHaveLength(1);
    expect(finished[0].arena).toBe(true);
  });

  it('filters AI vs AI games out of the personal win, draw and loss filters', () => {
    const arenaGame: HistoryGame = {
      id: 'arena-1',
      playedAt: 30,
      createdAt: 20,
      botName: 'Tal vs Fischer',
      legendId: null,
      selectedBotId: '',
      botConfig: { accounts: [], legends: [], tcInfluence: { bullet: 100, blitz: 100, rapid: 100, classical: 100, correspondence: 100, other: 60 } },
      playerColor: 'w',
      result: 'win',
      title: 'Tal wins',
      reason: 'Checkmate',
      termination: 'checkmate',
      moves: [],
      arena: true,
      arenaWhite: { name: 'Tal', legendId: 'tal' },
      arenaBlack: { name: 'Fischer', legendId: 'fischer' },
    };
    const personal: HistoryGame = { ...arenaGame, id: 'user-1', arena: false, botName: 'Club Blend', result: 'win', title: 'You win' };
    delete personal.arena;
    delete personal.arenaWhite;
    delete personal.arenaBlack;
    const games = [arenaGame, personal];
    expect(filterHistoryGames(games, '', 'all').map((g) => g.id)).toEqual(['arena-1', 'user-1']);
    expect(filterHistoryGames(games, '', 'win').map((g) => g.id)).toEqual(['user-1']);
    expect(filterHistoryGames(games, '', 'loss')).toEqual([]);
    expect(filterHistoryGames(games, 'tal', 'all').map((g) => g.id)).toEqual(['arena-1']);
  });
});
