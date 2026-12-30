import type { ChangeEvent, Dispatch, RefObject, SetStateAction } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eraser,
  FlipVertical2,
  Highlighter,
  Info,
  RotateCcw,
} from 'lucide-react';
import type { Color } from '../../types';
import { Board, type AnnotationTool, type BoardArrow, type BoardMarker } from '../../components/Board';
import { Badge, Button } from '../../components/ui';
import type { OpeningInfo } from '../../lib/openings';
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
  evalLabel: string;
  whiteOnTop: boolean;
  evalPct: number;
  arrows: BoardArrow[];
  boardMarkers: BoardMarker[];
  annotationTool: AnnotationTool;
  coordinates: boolean;
  animations: boolean;
  baseFen: string;
  clearMarksKey: number;
  onBoardMove: (from: string, to: string) => void;
  onViewPly: (ply: number) => void;
  onFlip: () => void;
  onReset: () => void;
  onAnnotationToolChange: Dispatch<SetStateAction<AnnotationTool>>;
  onClearMarks: () => void;
  onOpenSaveModal: () => void;
  loadInput: string;
  onLoadInputChange: (value: string) => void;
  loadError: string | null;
  onLoadErrorChange: (value: string | null) => void;
  onApplyAnalysisInput: () => void;
  pgnFileRef: RefObject<HTMLInputElement | null>;
  onLoadPgnFile: (event: ChangeEvent<HTMLInputElement>) => void | Promise<void>;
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
  evalLabel,
  whiteOnTop,
  evalPct,
  arrows,
  boardMarkers,
  annotationTool,
  coordinates,
  animations,
  baseFen,
  clearMarksKey,
  onBoardMove,
  onViewPly,
  onFlip,
  onReset,
  onAnnotationToolChange,
  onClearMarks,
  onOpenSaveModal,
  loadInput,
  onLoadInputChange,
  loadError,
  onLoadErrorChange,
  onApplyAnalysisInput,
  pgnFileRef,
  onLoadPgnFile,
}: BoardCardProps) {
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
      </div>

      <div className="play-board-holder">
        <div className="play-board-stage">
          {engineOn && (
            <div className="eval-bar" role="img" aria-label={`Stockfish evaluation ${evalLabel} for White`}>
              <div className="eval-bar-track" style={{ flexDirection: whiteOnTop ? 'column' : 'column-reverse' }}>
                <div className="eval-bar-white" style={{ height: `${evalPct}%` }} />
                <div className="eval-bar-black" style={{ height: `${100 - evalPct}%` }} />
              </div>
              <span className="eval-bar-value" title="Stockfish 19 evaluation from White's view">
                {evalLabel}
              </span>
            </div>
          )}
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
              annotationTool={annotationTool}
              arrows={arrows}
              markers={boardMarkers}
              resetKey={`${baseFen}-${safePly}-${clearMarksKey}`}
              size="play"
            />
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
          <Button
            variant={annotationTool === 'arrow' ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={annotationTool === 'arrow'}
            onClick={() => onAnnotationToolChange((t) => (t === 'arrow' ? 'move' : 'arrow'))}
            title="Drag from one square to another to draw an arrow"
          >
            <ArrowUpRight size={15} /> Arrow
          </Button>
          <Button
            variant={annotationTool === 'highlight' ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={annotationTool === 'highlight'}
            onClick={() => onAnnotationToolChange((t) => (t === 'highlight' ? 'move' : 'highlight'))}
            title="Click a square to highlight it"
          >
            <Highlighter size={15} /> Highlight
          </Button>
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
          {annotationTool === 'arrow'
            ? 'Arrow tool is on. Drag from one square to another to draw an arrow. Click Arrow again to move pieces.'
            : annotationTool === 'highlight'
              ? 'Highlight tool is on. Click a square to highlight it. Click Highlight again to move pieces.'
              : 'Drag or tap to play a move for the side to move. Right-click a square to highlight; right-drag to draw an arrow. Right-click a move in the move list to add an annotation symbol; the symbol also shows on the board at that move’s square. The board shows the best engine move as an arrow.'}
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
