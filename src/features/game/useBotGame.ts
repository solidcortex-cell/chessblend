import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppSettings, Color, Difficulty } from '../../types';
import { chooseBotMove, type BotDecisionPreview, type BotMoveResult } from '../../lib/bot';
import {
  gameFrom,
  legalMoves,
  otherColor,
  playUci,
  pliesAfterUndo,
  replayGame,
  resignGame,
  type BotGameState,
  type PromotionChoice,
} from '../../lib/botGame';
import { replayUcis } from '../../lib/chess';
import { errorText } from '../../lib/labels';
import { playCheckmate, playSound } from '../../lib/sounds';
import type { OpponentBrain } from './opponent';
import type { GameSession } from './session';

interface Squares {
  from: string;
  to: string;
}

function moveSound(san: string): Parameters<typeof playSound>[0] {
  if (san.includes('=')) return 'promote';
  if (san.startsWith('O-O')) return 'castle';
  if (san.includes('x')) return 'capture';
  return san.includes('+') ? 'check' : 'move';
}

interface Options {
  session: GameSession;
  brain: Pick<OpponentBrain, 'book' | 'baseElo'>;
  difficulty: Difficulty;
  settings: Pick<AppSettings, 'sound' | 'botThink'>;
}

/** The running game: whose turn it is, the bot's replies, undo, premoves and the result. */
export function useBotGame({ session, brain, difficulty, settings }: Options) {
  const playerColor: Color = session.playerColor;
  const botColor = otherColor(playerColor);
  const [game, setGame] = useState<BotGameState>(() => gameFrom(session.saved?.historyUcis ?? [], playerColor));
  const latest = useRef(game);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [premove, setPremove] = useState<Squares | null>(null);
  const premoveRef = useRef<Squares | null>(null);
  premoveRef.current = premove;
  const [pendingPromotion, setPendingPromotion] = useState<Squares | null>(null);
  const [moveForBot, setMoveForBot] = useState(false);
  const [botInfo, setBotInfo] = useState<BotMoveResult | null>(session.saved?.botInfo ?? null);
  const [preview, setPreview] = useState<BotDecisionPreview | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const inputs = useRef({ brain, difficulty, settings });
  inputs.current = { brain, difficulty, settings };

  const commit = useCallback((next: BotGameState) => {
    const before = latest.current;
    latest.current = next;
    setGame(next);
    setViewPly(null);
    const { sound } = inputs.current.settings;
    if (next.result && !before.result) {
      const { outcome, termination } = next.result;
      if (outcome === 'win' && termination === 'checkmate') playCheckmate(sound);
      else playSound(outcome === 'loss' ? 'lose' : outcome, sound);
    } else if (next.moves.length > before.moves.length) {
      playSound(moveSound(next.moves[next.moves.length - 1].san), sound);
    }
  }, []);

  const botThinking = !game.result && game.turn === botColor && !moveForBot && engineError === null;

  useEffect(() => {
    if (!botThinking) return;
    const controller = new AbortController();
    const now = inputs.current;
    const history = latest.current.moves.map((m) => m.uci);
    chooseBotMove({
      chess: replayGame(history),
      book: now.brain.book,
      baseElo: now.brain.baseElo,
      difficulty: now.difficulty,
      historyUcis: history,
      remainingSec: null,
      thinkMode: now.settings.botThink,
      signal: controller.signal,
      onDecision: (decision) => { if (!controller.signal.aborted) setPreview(decision); },
    })
      .then((reply) => {
        if (controller.signal.aborted) return;
        setBotInfo(reply);
        setPreview(null);
        const afterBot = playUci(latest.current, reply.uci, playerColor);
        const queued = premoveRef.current;
        setPremove(null);
        const legal = queued && !afterBot.result ? legalMoves(afterBot, queued.from, queued.to) : [];
        const queuedUci = queued && legal.length ? `${queued.from}${queued.to}${legal.some((m) => m.promotion) ? 'q' : ''}` : null;
        commit(queuedUci ? playUci(afterBot, queuedUci, playerColor) : afterBot);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setPreview(null);
        setEngineError(errorText(err, 'The engine stopped.'));
      });
    return () => {
      controller.abort();
      setPreview(null);
    };
  }, [botThinking, game.fen, attempt, commit, playerColor]);

  const live = viewPly === null || viewPly >= game.moves.length;
  const canMove = live && !game.result && (game.turn === playerColor || moveForBot);

  const play = useCallback((from: string, to: string, promotion?: PromotionChoice) => {
    const current = latest.current;
    if (!canMove) return;
    const legal = legalMoves(current, from, to);
    if (!legal.length) {
      playSound('illegal', inputs.current.settings.sound);
      return;
    }
    if (legal.some((m) => m.promotion) && !promotion) {
      setPendingPromotion({ from, to });
      return;
    }
    setPendingPromotion(null);
    setPremove(null);
    if (current.turn === botColor) setMoveForBot(false);
    commit(playUci(current, `${from}${to}${promotion ?? ''}`, playerColor));
  }, [botColor, canMove, commit, playerColor]);

  const queuePremove = useCallback((from: string, to: string) => {
    setPremove((prev) => (prev?.from === from && prev.to === to ? null : { from, to }));
    playSound('notify', inputs.current.settings.sound);
  }, []);

  const rewind = useCallback((plies: number) => {
    const kept = latest.current.moves.slice(0, plies).map((m) => m.uci);
    setBotInfo(null);
    setPremove(null);
    setPendingPromotion(null);
    setMoveForBot(false);
    setEngineError(null);
    commit(gameFrom(kept, playerColor));
    playSound('notify', inputs.current.settings.sound);
  }, [commit, playerColor]);

  const undoTo = pliesAfterUndo(game, playerColor);
  const botMovedLast = game.moves.at(-1)?.color === botColor;

  const positions = useMemo(() => replayUcis(game.moves.map((m) => m.uci)).positions, [game.moves]);
  const ply = live ? game.moves.length : viewPly ?? 0;

  return {
    game, playerColor, botColor, positions, ply, live, canMove, premove, pendingPromotion, moveForBot, botThinking, botInfo, preview, engineError,
    view: setViewPly,
    play,
    queuePremove,
    clearPremove: () => setPremove(null),
    cancelPromotion: () => setPendingPromotion(null),
    setMoveForBot: (on: boolean) => { setMoveForBot(on); setPremove(null); setEngineError(null); },
    undo: undoTo === null ? null : () => rewind(undoTo),
    /** Take back only the bot's last move and let it choose again. */
    askForAnotherReply: botMovedLast ? () => rewind(game.moves.length - 1) : null,
    resign: () => { setPremove(null); commit(resignGame(latest.current)); },
    retry: () => { setEngineError(null); setAttempt((n) => n + 1); },
  };
}

export type BotGame = ReturnType<typeof useBotGame>;
