import { useCallback, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import type { Color } from '../../types';
import { pruneAnnotations, toggleAnnotation, type AnnotationMap } from '../../lib/annotations';
import { START_FEN, replayUcis, replayUcisToSan, uciToMove } from '../../lib/chess';
import { classifyOpening } from '../../lib/openings';
import type { PromotionPiece } from '../../components/board';
import type { LoadedGame } from './loadedGame';

const FRESH: LoadedGame = { baseFen: START_FEN, ucis: [], title: null, detail: null, orientation: 'w' };

/** A line of moves you can walk through, branch from and mark up. */
export function useStudyBoard(initial: LoadedGame | null, initialPly = 0) {
  const [loaded, setLoaded] = useState<LoadedGame>(initial ?? FRESH);
  const [ucis, setUcis] = useState<string[]>(loaded.ucis);
  const [ply, setPly] = useState(Math.min(initialPly, loaded.ucis.length));
  const [orientation, setOrientation] = useState<Color>(loaded.orientation);
  const [marks, setMarks] = useState<AnnotationMap>({});
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);

  const san = useMemo(() => replayUcisToSan(ucis, loaded.baseFen).san, [ucis, loaded.baseFen]);
  const positions = useMemo(() => replayUcis(ucis, loaded.baseFen).positions, [ucis, loaded.baseFen]);
  const fen = positions[ply];
  const played = useMemo(() => san.slice(0, ply), [san, ply]);
  const opening = useMemo(() => classifyOpening(played, loaded.baseFen), [played, loaded.baseFen]);

  const open = useCallback((game: LoadedGame, at = 0) => {
    setLoaded(game);
    setUcis(game.ucis);
    setPly(Math.min(at, game.ucis.length));
    setOrientation(game.orientation);
    setMarks({});
    setPromotion(null);
  }, []);

  const playUci = useCallback((uci: string) => {
    setPromotion(null);
    // Playing the move that is already next just steps forward and keeps the rest of the game.
    if (ucis[ply] === uci) {
      setPly(ply + 1);
      return;
    }
    try {
      new Chess(fen).move(uciToMove(uci));
    } catch {
      return;
    }
    setUcis([...ucis.slice(0, ply), uci]);
    setPly(ply + 1);
    setMarks((prev) => pruneAnnotations(prev, ply));
  }, [fen, ply, ucis]);

  const move = useCallback((from: string, to: string, piece?: PromotionPiece) => {
    const legal = new Chess(fen).moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
    if (!legal.length) return;
    if (legal.some((m) => m.promotion) && !piece) setPromotion({ from, to });
    else playUci(`${from}${to}${piece ?? ''}`);
  }, [fen, playUci]);

  /** True while the moves up to here are the ones from the opened game. */
  const onOriginal = ucis.length >= ply && ucis.slice(0, ply).every((uci, i) => loaded.ucis[i] === uci);
  /** 1 when the line starts with a Black move, so move numbers come out right. */
  const offset: 0 | 1 = loaded.baseFen.split(' ')[1] === 'b' ? 1 : 0;
  const lastUci = ply > 0 ? ucis[ply - 1] : null;

  /** What the earlier engine check said about each move, while on the opened game. */
  const qualities = useMemo(() => new Map(loaded.analysis ? [...loaded.analysis.assessments.w, ...loaded.analysis.assessments.b].map((a) => [a.ply + 1, a.cls] as const) : []), [loaded.analysis]);
  const qualityAt = (at: number) => (ucis.slice(0, at).every((uci, i) => loaded.ucis[i] === uci) ? qualities.get(at) : undefined);

  return {
    qualityAt, loaded, ucis, san, positions, ply, fen, opening, orientation, marks, promotion, onOriginal, lastUci, played, offset,
    open, move, playUci, setPly,
    reset: () => open(FRESH),
    flip: () => setOrientation((prev) => (prev === 'w' ? 'b' : 'w')),
    mark: (at: number, symbol: string) => setMarks((prev) => toggleAnnotation(prev, at, symbol)),
    clearMarks: () => setMarks({}),
    cancelPromotion: () => setPromotion(null),
  };
}

export type StudyBoard = ReturnType<typeof useStudyBoard>;
