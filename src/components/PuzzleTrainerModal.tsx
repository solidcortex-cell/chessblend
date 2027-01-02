import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  ExternalLink,
  Lightbulb,
  RotateCcw,
} from 'lucide-react';
import type { BoardArrow } from './Board';
import { Board } from './Board';
import { Badge, Button, Modal } from './ui';
import {
  puzzlePrinciple,
  puzzleTitle,
  themeLabel,
  TIER_META,
  type TrainerPuzzle,
} from '../lib/puzzleTrainer';
import {
  applySolverMove,
  initialSolverState,
  revealPuzzle,
  sideName,
  type SolverState,
} from '../lib/puzzleSolver';
import { engineVerdictText, explainPuzzle } from '../lib/puzzleExplain';
import { getReckless } from '../lib/engine';
import { uciToMove } from '../lib/chess';

interface PuzzleTrainerModalProps {
  open: boolean;
  puzzles: TrainerPuzzle[];
  initialPuzzleId: string | null;
  solvedDaily: string[];
  solvedPersonal: string[];
  onSolved: (puzzle: TrainerPuzzle) => void;
  onClose: () => void;
}

const EMPTY_SOLVER: SolverState = {
  fen: '',
  step: 0,
  status: 'solving',
  feedback: '',
  lastMove: null,
};

const CLASS_LABEL: Record<string, string> = {
  blunder: 'Blunder',
  mistake: 'Mistake',
  inaccuracy: 'Inaccuracy',
};

export function PuzzleTrainerModal({
  open,
  puzzles,
  initialPuzzleId,
  solvedDaily,
  solvedPersonal,
  onSolved,
  onClose,
}: PuzzleTrainerModalProps) {
  const [index, setIndex] = useState(0);
  const [solver, setSolver] = useState<SolverState>(EMPTY_SOLVER);
  const [showHint, setShowHint] = useState(false);
  const [solvedAtOpen, setSolvedAtOpen] = useState(false);
  const [engineNote, setEngineNote] = useState<string | null>(null);
  const [engineChecking, setEngineChecking] = useState(false);
  const [wrongLanding, setWrongLanding] = useState<{ fen: string; lastMove: { from: string; to: string } } | null>(null);
  const wrongTimerRef = useRef<number | null>(null);

  const clearWrongLanding = () => {
    if (wrongTimerRef.current !== null) {
      window.clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = null;
    }
    setWrongLanding(null);
  };

  const puzzle = puzzles[index] ?? null;

  useEffect(() => {
    if (!open) return;
    const found = puzzles.findIndex((p) => p.id === initialPuzzleId);
    setIndex(found >= 0 ? found : 0);
  }, [open, initialPuzzleId, puzzles]);

  useEffect(() => {
    if (!open || !puzzle) return;
    const wasSolved =
      puzzle.source === 'personal' || puzzle.source === 'breakthrough'
        ? solvedPersonal.includes(puzzle.id)
        : solvedDaily.includes(puzzle.id);
    setSolvedAtOpen(wasSolved);
    setSolver(initialSolverState(puzzle));
    setShowHint(false);
    if (wrongTimerRef.current !== null) {
      window.clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = null;
    }
    setWrongLanding(null);
  }, [open, puzzle?.id]);

  useEffect(() => () => {
    if (wrongTimerRef.current !== null) window.clearTimeout(wrongTimerRef.current);
  }, []);

  const explanation = useMemo(() => (puzzle ? explainPuzzle(puzzle) : null), [puzzle]);
  const answerShown = solver.status === 'solved' || solver.status === 'revealed';

  // After a correct answer or "Show answer", Reckless confirms the key move.
  useEffect(() => {
    if (!open || !puzzle || !answerShown) {
      setEngineNote(null);
      setEngineChecking(false);
      return;
    }
    let cancelled = false;
    setEngineNote(null);
    setEngineChecking(true);
    const depth = 12;
    getReckless()
      .analyze(puzzle.fen, { depth, multipv: 3 })
      .then((result) => {
        if (cancelled) return;
        setEngineNote(engineVerdictText(puzzle, result, depth));
        setEngineChecking(false);
      })
      .catch(() => {
        if (cancelled) return;
        setEngineNote(null);
        setEngineChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, puzzle, answerShown]);

  if (!puzzle) return null;

  const { fen, step, status, feedback, lastMove } = solver;
  const userColor = puzzle.side;
  const expected = puzzle.source === 'personal' ? puzzle.solution[0] : puzzle.solution[step];
  // A wrong try lands on the board for a moment, then the piece reverts.
  const canMove = (status === 'solving' || status === 'wrong') && !wrongLanding;
  const isBreakthrough = puzzle.source === 'breakthrough';
  const isDaily = puzzle.source === 'open-pgn' || puzzle.source === 'lichess-daily';
  const deckLabel = isBreakthrough ? 'Breakthrough Puzzles' : isDaily ? 'Daily queue' : 'Your mistake drills';

  const reset = () => {
    clearWrongLanding();
    setSolver(initialSolverState(puzzle));
    setShowHint(false);
  };

  const goTo = (nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= puzzles.length) return;
    setIndex(nextIndex);
  };

  const reveal = () => {
    clearWrongLanding();
    setSolver(revealPuzzle(puzzle, solver));
    setShowHint(false);
  };

  const handleMove = (from: string, to: string) => {
    if (!canMove) return;
    const result = applySolverMove(puzzle, solver, from, to);
    if (result.state === solver) return;
    setSolver(result.state);
    if (result.solved || result.state.step !== solver.step) setShowHint(false);
    if (result.solved) onSolved(puzzle);
    if (!result.solved && result.state.status === 'wrong' && result.state.step === solver.step) {
      // Show the piece on the wrong square first, then put it back.
      try {
        const board = new Chess(solver.fen);
        const played = board.move(uciToMove(`${from}${to}`));
        if (played) {
          if (wrongTimerRef.current !== null) window.clearTimeout(wrongTimerRef.current);
          setWrongLanding({ fen: board.fen(), lastMove: { from, to } });
          wrongTimerRef.current = window.setTimeout(() => {
            wrongTimerRef.current = null;
            setWrongLanding(null);
          }, 700);
        }
      } catch {
        /* The wrong move could not be replayed on a board, so keep the position. */
      }
    }
  };

  const arrows: BoardArrow[] =
    status === 'revealed' && expected
      ? [{ from: expected.slice(0, 2), to: expected.slice(2, 4), color: '#8be36b' }]
      : [];
  const hintSquare = showHint && canMove && expected ? expected.slice(0, 2) : null;
  const statusTitle =
    status === 'solved' ? 'Solved' : status === 'revealed' ? 'Answer' : status === 'wrong' ? 'Not quite' : 'Your turn';
  const metaTags: string[] = [];
  if (puzzle.breakthrough) {
    metaTags.push(puzzle.breakthrough.kind === 'stalemate' ? 'Stalemate position' : 'Slippage point');
    for (const pattern of puzzle.breakthrough.patterns) metaTags.push(pattern);
  } else if (puzzle.personal) {
    metaTags.push(CLASS_LABEL[puzzle.personal.cls] ?? puzzle.personal.cls);
    if (puzzle.personal.missedWin) metaTags.push('Missed win');
  } else {
    if (puzzle.tier) metaTags.push(TIER_META[puzzle.tier].label);
    if (puzzle.rating) metaTags.push(`${puzzle.rating} rated`);
    for (const theme of puzzle.themes.slice(0, 3)) metaTags.push(themeLabel(theme));
  }
  const principle = puzzlePrinciple(puzzle);
  if (principle) metaTags.push(`Principle: ${principle}`);
  metaTags.push(`${sideName(puzzle.side)} to move`);

  const footer = (
    <>
      <Button variant="ghost" size="sm" onClick={reset}>
        <RotateCcw size={14} /> Reset
      </Button>
      <Button variant="secondary" size="sm" onClick={reveal} disabled={!canMove}>
        Show answer
      </Button>
      {index > 0 && (
        <Button variant="ghost" size="sm" onClick={() => goTo(index - 1)}>
          <ChevronLeft size={14} /> Previous
        </Button>
      )}
      {index < puzzles.length - 1 ? (
        <Button variant="primary" size="sm" onClick={() => goTo(index + 1)}>
          Next puzzle <ChevronRight size={14} />
        </Button>
      ) : (
        <Button variant="primary" size="sm" onClick={onClose}>
          Done
        </Button>
      )}
    </>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="full"
      title={puzzleTitle(puzzle)}
      subtitle={`${deckLabel} · ${index + 1} of ${puzzles.length}${puzzle.rating && isDaily ? ` · ${puzzle.rating} rated` : ''}`}
      footer={footer}
    >
      <div className="pt-modal-layout">
        <div className={`pt-feedback is-${status}`} role="status" aria-live="polite">
          <div className="pt-feedback-title">{statusTitle}</div>
          <p>{feedback}</p>
          {showHint && canMove && expected && (
            <p className="pt-hint-line">
              <Lightbulb size={13} /> <span>{`Hint: the best move starts on ${expected.slice(0, 2)}.`}</span>
            </p>
          )}
          {(status === 'solved' || status === 'revealed') && isDaily && (
            <div className="pt-move-line">{puzzle.san.join(' ')}</div>
          )}
        </div>

        <div className="pt-board-wrap">
          <div className="pt-board-toolbar">
            <Button
              variant={showHint ? 'secondary' : 'primary'}
              size="sm"
              onClick={() => setShowHint(true)}
              disabled={!canMove || showHint}
              aria-pressed={showHint}
              title="Highlight the piece that starts the best move"
            >
              <Lightbulb size={15} /> {showHint ? 'Hint shown' : 'Hint'}
            </Button>
            {showHint && canMove && expected && <span className="pt-toolbar-note">{`Look at ${expected.slice(0, 2)}.`}</span>}
          </div>
          <Board
            fen={wrongLanding ? wrongLanding.fen : fen}
            orientation={userColor}
            movableColor={canMove ? userColor : null}
            onMove={handleMove}
            lastMove={wrongLanding ? wrongLanding.lastMove : lastMove}
            hintSquare={hintSquare}
            arrows={arrows}
            interactive
            coordinates
            animations={false}
            size="viewer"
          />
          <p className="pt-board-note">
            {isBreakthrough
              ? puzzle.solution.length > 1
                ? 'Find the best continuation for your side. The opponent answers automatically with the engine line.'
                : 'Play the engine’s best move for your side.'
              : isDaily
                ? 'Play the move on the board. The opponent answers automatically.'
                : 'Play the engine’s best move for your side. Other engine top moves count too.'}
          </p>
        </div>

        <aside className="pt-side">
          {answerShown && explanation && (
            <div className="pt-explain">
              <div className="pt-explain-head">
                <Lightbulb size={13} /> Why {explanation.keyMove} is the best move
              </div>
              <p className="pt-explain-summary">{explanation.summary}</p>
              <ul className="pt-explain-points">
                {explanation.points.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
              <div className="pt-explain-line">
                <span>Best line</span>
                <strong translate="no">{explanation.line}</strong>
              </div>
              {engineNote && (
                <p className="pt-engine-note">
                  <Cpu size={12} /> {engineNote}
                </p>
              )}
              {engineChecking && !engineNote && (
                <p className="pt-engine-note is-checking">Reckless is checking the move…</p>
              )}
            </div>
          )}

          {puzzle.breakthrough && (
            <div className="pt-context">
              <div className="pt-context-head">
                <strong>From your game vs {puzzle.breakthrough.opponent}</strong>
                {solvedAtOpen && <Badge tone="green">Solved before</Badge>}
              </div>
              <p>
                {puzzle.breakthrough.accountName} · {puzzle.breakthrough.moveLabel}
              </p>
              <p>
                You played <strong>{puzzle.breakthrough.playedSan}</strong>. This move lost{' '}
                <strong>{(puzzle.breakthrough.cpl / 100).toFixed(1)} pawns</strong>.
              </p>
              <p>{puzzle.breakthrough.explanation}</p>
              <p>
                Seen <strong>{puzzle.breakthrough.frequency}×</strong> · severity{' '}
                <strong>{puzzle.breakthrough.severity.toFixed(1)} pawns</strong>.
              </p>
              {(status === 'solved' || status === 'revealed') && (
                <p>
                  <strong>Correct line:</strong> {puzzle.san.join(' ')}
                </p>
              )}
            </div>
          )}

          {puzzle.personal && (
            <div className="pt-context">
              <div className="pt-context-head">
                <strong>From your game vs {puzzle.personal.opponent}</strong>
                {solvedAtOpen && <Badge tone="green">Solved before</Badge>}
              </div>
              <p>
                {puzzle.personal.accountName} · {puzzle.personal.moveLabel}
              </p>
              <p>
                You played <strong>{puzzle.personal.playedSan}</strong>. Engine swing:{' '}
                <strong>{(puzzle.personal.cpl / 100).toFixed(1)} pawns</strong>
                {puzzle.personal.evalBefore >= 0 ? ` from ${(puzzle.personal.evalBefore / 100).toFixed(1)}` : ''}.
              </p>
            </div>
          )}

          {!puzzle.personal && !isBreakthrough && solvedAtOpen && (
            <div className="pt-context">
              <div className="pt-context-head">
                <strong>Solved earlier</strong>
                <Badge tone="green">Done</Badge>
              </div>
              <p>Replay any time. Your daily progress is saved.</p>
            </div>
          )}

          <div className="pt-meta">
            {metaTags.map((tag) => (
              <span className="pt-meta-tag" key={tag}>
                {tag}
              </span>
            ))}
          </div>

          {puzzle.context && !puzzle.personal && !puzzle.breakthrough && <p className="pt-modal-note">{puzzle.context}</p>}

          {(puzzle.sourceUrl || puzzle.pgnUrl) && (
            <div className="pt-links">
              {puzzle.sourceUrl && (
                <a className="pt-link" href={puzzle.sourceUrl} target="_blank" rel="noreferrer">
                  {puzzle.source === 'personal' || isBreakthrough ? 'View game' : 'Source game'} <ExternalLink size={12} />
                </a>
              )}
              {puzzle.pgnUrl && (
                <a className="pt-link" href={puzzle.pgnUrl} target="_blank" rel="noreferrer">
                  PGN <ExternalLink size={12} />
                </a>
              )}
            </div>
          )}

          {status === 'solved' && (
            <p className="pt-modal-note pt-solved-note">
              <CheckCircle2 size={13} /> Saved to your progress.
            </p>
          )}
        </aside>
      </div>
    </Modal>
  );
}
