import { useMemo, type ChangeEvent, type RefObject } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eraser,
  FlipVertical2,
  Info,
  RotateCcw,
  Target,
} from 'lucide-react';
import type { Color } from '../../types';
import { Board, type BoardArrow, type BoardMarker } from '../../components/Board';
import { EvalBar, EvalSymbolsToggle, EvalToggle, PositionFactors, PositionFactorsToggle } from '../../components/BoardEval';
import { AccuracyMeter, AccuracyToggle } from '../../components/AccuracyMeter';
import { Badge, Button } from '../../components/ui';
import type { OpeningInfo } from '../../lib/openings';
import type { SpecialAnimation, SpecialAnimationKind } from '../../lib/specialAnimations';
import { SpecialAnimationsControl } from '../../components/SpecialAnimationsControl';
import { buildPositionFactors } from '../../lib/positionFactors';
import type { ThreatReport } from '../../lib/threats';
import type { LoadedGameInfo } from './types';

export interface BoardCardProps {
  loadedGame: LoadedGameInfo | null;
  sideToMove: Color;
  sideName: string;
  opening: OpeningInfo | null;
  safePly: number;
  totalPlies: number;
  displayFen: string;
  displayLastMove: { from: string; to: string } | null;
  orientation: Color;
  engineOn: boolean;
  showEval: boolean;
  showPositionFactors: boolean;
  showThreats: boolean;
  canShowThreats: boolean;
  threatReport: ThreatReport | null;
  threatSquares: string[];
  onToggleThreats: () => void;
  showEvalSymbols: boolean;
  onToggleEvalSymbols: () => void;
  showAccuracyMeters: boolean;
  onToggleAccuracyMeters: () => void;
  accuracyByColor: Record<Color, number | null>;
  evalLabel: string;
  whiteOnTop: boolean;
  evalPct: number;
  arrows: BoardArrow[];
  boardMarkers: BoardMarker[];
  dimmedSquares: string[];
  coordinates: boolean;
  animations: boolean;
  baseFen: string;
  clearMarksKey: number;
  onBoardMove: (from: string, to: string) => void;
  onViewPly: (ply: number) => void;
  onFlip: () => void;
  onReset: () => void;
  onToggleEval: () => void;
  onTogglePositionFactors: () => void;
  onClearMarks: () => void;
  onOpenSaveModal: () => void;
  loadInput: string;
  onLoadInputChange: (value: string) => void;
  loadError: string | null;
  onLoadErrorChange: (value: string | null) => void;
  onApplyAnalysisInput: () => void;
  pgnFileRef: RefObject<HTMLInputElement | null>;
  onLoadPgnFile: (event: ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  specialAnimation: SpecialAnimation | null;
  specialAnimations: boolean;
  onToggleSpecialAnimations: () => void;
  specialExampleStatus: string | null;
  onPlaySpecialAnimation: (kind: SpecialAnimationKind) => void;
  onStopSpecialAnimation: () => void;
}

export function BoardCard({
  loadedGame,
  sideToMove,
  sideName,
  opening,
  safePly,
  totalPlies,
  displayFen,
  displayLastMove,
  orientation,
  engineOn,
  showEval,
  showPositionFactors,
  showThreats,
  canShowThreats,
  threatReport,
  threatSquares,
  onToggleThreats,
  showEvalSymbols,
  onToggleEvalSymbols,
  showAccuracyMeters,
  onToggleAccuracyMeters,
  accuracyByColor,
  evalLabel,
  whiteOnTop,
  evalPct,
  arrows,
  boardMarkers,
  dimmedSquares,
  coordinates,
  animations,
  baseFen,
  clearMarksKey,
  onBoardMove,
  onViewPly,
  onFlip,
  onReset,
  onToggleEval,
  onTogglePositionFactors,
  onClearMarks,
  onOpenSaveModal,
  loadInput,
  onLoadInputChange,
  loadError,
  onLoadErrorChange,
  onApplyAnalysisInput,
  pgnFileRef,
  onLoadPgnFile,
  specialAnimation,
  specialAnimations,
  onToggleSpecialAnimations,
  specialExampleStatus,
  onPlaySpecialAnimation,
  onStopSpecialAnimation,
}: BoardCardProps) {
  const positionFactors = useMemo(() => buildPositionFactors(displayFen).factors, [displayFen]);
  const threatsActive = showThreats && canShowThreats;
  return (
    <div className="play-board-card">
      {loadedGame && (
        <div className="historical-game-banner">
          <div className="historical-game-players">
            <span className="historical-player">
              <i className="historical-dot is-white" aria-hidden="true" /> White: <strong>{loadedGame.white}</strong>
            </span>
            <span className="historical-player">
              <i className="historical-dot is-black" aria-hidden="true" /> Black: <strong>{loadedGame.black}</strong>
            </span>
          </div>
          <div className="historical-game-meta">
            {loadedGame.title} · {loadedGame.event}{loadedGame.year ? `, ${loadedGame.year}` : ''} · {loadedGame.result}
          </div>
        </div>
      )}
      <div className="analysis-board-head">
        <Badge tone={sideToMove === 'w' ? 'neutral' : 'blue'}>{sideName} to move</Badge>
        <span className="analysis-board-opening">
          {opening ? `${opening.name}${opening.eco ? ` (${opening.eco})` : ''}` : safePly === 0 ? 'Starting position' : 'No named opening for this line'}
        </span>
        <Button
          variant={threatsActive ? 'secondary' : 'ghost'}
          size="sm"
          className="analysis-threats-btn"
          aria-pressed={threatsActive}
          onClick={onToggleThreats}
          disabled={!canShowThreats}
          title={canShowThreats ? 'Show or hide threats from the last move' : 'Play a move to see threats'}
        >
          <Target size={15} /> Threats
        </Button>
      </div>

      {showAccuracyMeters && (
        <div className="analysis-accuracy-row" aria-label="Accuracy by side">
          <span className="analysis-accuracy-side"><i className="side-dot is-white" aria-hidden="true" /> White</span>
          <AccuracyMeter accuracy={accuracyByColor.w} className="analysis-accuracy-meter" />
          <span className="analysis-accuracy-side"><i className="side-dot is-black" aria-hidden="true" /> Black</span>
          <AccuracyMeter accuracy={accuracyByColor.b} className="analysis-accuracy-meter" />
        </div>
      )}

      {threatsActive && threatReport && (
        <div className="analysis-threats-panel" role="status">
          <div className="analysis-threats-head">
            <strong>Threats</strong>
            <span>{threatReport.summary}</span>
          </div>
          {threatReport.threats.length > 0 && (
            <ul className="analysis-threat-list">
              {threatReport.threats.map((threat, index) => (
                <li key={`${threat.from}-${threat.to}-${threat.kind}-${index}`}>
                  <i style={{ background: threat.color }} />
                  {threat.label}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="play-board-holder">
        <div className="play-board-stage">
          <div className={`play-board-main${showEval && engineOn ? ' has-eval' : ''}${showPositionFactors && engineOn ? ' has-factors' : ''}`}>
            {showEval && engineOn && (
              <EvalBar label={evalLabel} pct={evalPct} whiteOnTop={whiteOnTop} title="Stockfish 19 evaluation from White's view" />
            )}
            {showPositionFactors && engineOn && <PositionFactors factors={positionFactors} />}
            <div className="play-board-canvas">
              <Board
                fen={displayFen}
                orientation={orientation}
                lastMove={displayLastMove}
                movableColor={sideToMove}
                onMove={onBoardMove}
                coordinates={coordinates}
                animations={animations}
                interactive
                arrows={arrows}
                markers={boardMarkers}
                dimmedSquares={dimmedSquares}
                threatSquares={threatSquares}
                resetKey={`${baseFen}-${safePly}-${clearMarksKey}`}
                size="play"
                specialAnimation={specialAnimation}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="play-underboard">
        <div className="play-tools">
          <Button variant="ghost" size="sm" onClick={() => onViewPly(0)} disabled={safePly === 0} title="Start of the line" aria-label="Start of the line">
            <ChevronsLeft size={15} />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onViewPly(Math.max(0, safePly - 1))} disabled={safePly === 0} title="Previous move" aria-label="Previous move">
            <ChevronLeft size={15} />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onViewPly(Math.min(totalPlies, safePly + 1))} disabled={safePly >= totalPlies} title="Next move" aria-label="Next move">
            <ChevronRight size={15} />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onViewPly(totalPlies)} disabled={safePly >= totalPlies} title="End of the line" aria-label="End of the line">
            <ChevronsRight size={15} />
          </Button>
          <span className="analysis-ply-indicator">{safePly} / {totalPlies}</span>
          <Button variant="ghost" size="sm" onClick={onFlip}>
            <FlipVertical2 size={15} /> Flip
          </Button>
          <Button variant="ghost" size="sm" onClick={onReset}>
            <RotateCcw size={15} /> Reset
          </Button>
          <EvalToggle showEval={showEval} onToggle={onToggleEval} />
          <PositionFactorsToggle show={showPositionFactors} onToggle={onTogglePositionFactors} />
          <EvalSymbolsToggle show={showEvalSymbols} onToggle={onToggleEvalSymbols} />
          <AccuracyToggle show={showAccuracyMeters} onToggle={onToggleAccuracyMeters} />
          <SpecialAnimationsControl
            specialAnimations={specialAnimations}
            onToggleSpecialAnimations={onToggleSpecialAnimations}
            exampleStatus={specialExampleStatus}
            onPlayExample={onPlaySpecialAnimation}
            onStopExample={onStopSpecialAnimation}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={onClearMarks}
            title="Remove your arrows and highlights"
          >
            <Eraser size={15} /> Clear marks
          </Button>
        </div>
        <span className="play-underboard-hint">
          <Info size={14} />{' '}
          Drag or tap to play a move for the side to move. Hold right-click and drag to draw an arrow. Click an
          empty square to highlight it. Right-click the board to clear arrows and highlights. Right-click a move in
          the move list to add an annotation symbol; the symbol also shows on the board at that move&apos;s square.
          The board shows the best engine move as an arrow.
        </span>
      </div>

      <div className="repertoire-save-row">
        <Button variant="primary" onClick={onOpenSaveModal}>
          <Bookmark size={15} /> Save to repertoire
        </Button>
        <span className="repertoire-save-hint">
          Saves the position on the board with its line. Load it from the Repertoire list to study it and build a new position.
        </span>
      </div>

      <div className="analysis-fen-row">
        <label className="field field-grow">
          <span>Load a position (FEN) or a game (PGN)</span>
          <textarea
            className="analysis-load-input"
            value={loadInput}
            onChange={(e) => {
              onLoadInputChange(e.target.value);
              if (loadError) onLoadErrorChange(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && (e.ctrlKey || e.metaKey || !loadInput.includes('\n'))) {
                e.preventDefault();
                onApplyAnalysisInput();
              }
            }}
            placeholder={`Paste a FEN, or paste PGN headers and moves. Example:\n[Event "Club game"]\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0`}
            spellCheck={false}
            rows={3}
            aria-label="FEN position or PGN game to load"
          />
        </label>
        <div className="analysis-load-actions">
          <Button variant="secondary" size="sm" onClick={() => onApplyAnalysisInput()} disabled={!loadInput.trim()}>
            Load
          </Button>
          <Button variant="ghost" size="sm" onClick={() => pgnFileRef.current?.click()}>
            Choose PGN file
          </Button>
          <input
            ref={pgnFileRef}
            type="file"
            accept=".pgn,.txt,application/x-chess-pgn,text/plain"
            hidden
            onChange={(e) => void onLoadPgnFile(e)}
          />
        </div>
      </div>
      {loadError && <p className="analysis-inline-error">{loadError}</p>}
    </div>
  );
}
