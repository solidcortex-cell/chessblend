import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ellipsis, Pause, Play } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import { annotationColor, boardMarkersForAnnotations } from '../../lib/annotations';
import { formatEval } from '../../lib/chess';
import { Board, EvalBar, MoveList, MoveMark, PromotionDialog, Stepper, inkOn, qualityMarkers, type BoardTool } from '../../components/board';
import { OverlayContext, sideToMove, useEngineLines, useOverlayState, whiteScore } from '../../components/insight';
import { DrawArrowIcon, EraseIcon, FlipIcon, HighlightIcon, OpenIcon, PlayIcon, SaveIcon, ScalesIcon, StarIcon } from '../../components/icons';
import { Button, IconButton, Menu, Tabs } from '../../components/ui';
import { MarkDialog } from './MarkDialog';
import { OpenDialog } from './OpenDialog';
import { SaveDialog } from './SaveDialog';
import { Verdict } from './Verdict';
import { findGame, type LoadedGame } from './loadedGame';
import { IdeasPanel } from './panels/IdeasPanel';
import { LibraryPanel } from './panels/LibraryPanel';
import { useStudyBoard } from './useStudyBoard';
import '../../styles/board-screen.css';
import './study.css';

type Panel = 'moves' | 'ideas' | 'library';
const PANELS: { value: Panel; label: string }[] = [{ value: 'moves', label: 'Moves' }, { value: 'ideas', label: 'Ideas' }, { value: 'library', label: 'Library' }];
const AUTOPLAY_MS = 900;

export default function StudyPage({ gameId, ply: startPly }: { gameId?: string; ply?: number }) {
  const { settings, historyGames, accounts, pushToast } = useApp();
  const [initial] = useState(() => (gameId ? findGame(gameId, historyGames, accounts) : null));
  const board = useStudyBoard(initial, startPly);
  const [panel, setPanel] = useState<Panel>(initial ? 'moves' : 'library');
  const [dialog, setDialog] = useState<'open' | 'save' | null>(null);
  const [marking, setMarking] = useState<number | null>(null);
  const [marksHidden, setMarksHidden] = useState(false);
  const [tool, setTool] = useState<BoardTool>('move');
  const [drawings, setDrawings] = useState(0);
  const [depth, setDepth] = useState(12);
  const [showEval, setShowEval] = useState(true);
  const [autoplay, setAutoplay] = useState(false);
  const overlay = useOverlayState();
  const { ply, fen, ucis, san, setPly, open } = board;
  const total = ucis.length;
  const evaluation = useEngineLines(fen, { depth, multipv: 3, enabled: showEval });
  const score = whiteScore(fen, evaluation.result);

  useEffect(() => {
    if (gameId && !initial) pushToast('That game is no longer saved in this browser.', 'error');
  }, [gameId, initial, pushToast]);

  useEffect(() => {
    if (!autoplay) return;
    if (ply >= total) {
      setAutoplay(false);
      return;
    }
    const timer = window.setTimeout(() => setPly(ply + 1), AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [autoplay, ply, total, setPly]);

  const step = useCallback((next: number) => {
    setAutoplay(false);
    setPly(next);
  }, [setPly]);
  const openGame = useCallback((game: LoadedGame, at?: number) => {
    setAutoplay(false);
    open(game, at);
    setPanel('moves');
  }, [open]);

  const lastMove = useMemo(() => (board.lastUci ? { from: board.lastUci.slice(0, 2), to: board.lastUci.slice(2, 4) } : null), [board.lastUci]);
  const ownMarks = useMemo(() => boardMarkersForAnnotations(board.marks, ucis, ply, marksHidden), [board.marks, ucis, ply, marksHidden]);
  // Your own mark on the current move wins over the engine's.
  const markers = board.marks[ply] && !marksHidden ? ownMarks : [...ownMarks, ...qualityMarkers(board.qualityAt(ply), lastMove?.to)];
  const toggle = (value: BoardTool) => setTool((prev) => (prev === value ? 'move' : value));

  return (
    <OverlayContext.Provider value={overlay.show}>
      <div className="game study">
        <div className="game-main">
          <div className="study-title">
            <h1>{board.loaded.title ?? 'Study board'}</h1>
            <p className="muted">{board.loaded.detail ?? 'Move pieces for both sides, or open a game.'}{board.loaded.url && <> <a className="link" href={board.loaded.url} target="_blank" rel="noreferrer noopener">See the original</a></>}</p>
          </div>
          <div className={showEval ? 'game-board has-eval' : 'game-board'}>
            {showEval && <EvalBar whiteCp={score} orientation={board.orientation} />}
            <Board
              fen={fen}
              orientation={board.orientation}
              appearance={settings}
              lastMove={lastMove}
              movable={sideToMove(fen)}
              onMove={(from, to) => { setAutoplay(false); board.move(from, to); }}
              coordinates={settings.coordinates}
              animations={settings.animations}
              tool={tool}
              arrows={overlay.arrows}
              markers={markers}
              resetKey={`${fen}-${drawings}`}
            />
          </div>
          <div className="controls">
            <Button look="bare" onClick={() => setDialog('open')}><OpenIcon /> Open</Button>
            <Button look="bare" onClick={() => setDialog('save')}><SaveIcon /> Save</Button>
            <Button look="bare" onClick={board.flip}><FlipIcon /> Flip</Button>
            <div className="push">
              <Menu
                up
                label="More"
                icon={<Ellipsis />}
                items={[
                  { label: 'Start over', icon: <PlayIcon />, onSelect: () => { setAutoplay(false); board.reset(); } },
                  { label: 'Mark this move', icon: <StarIcon />, disabled: ply === 0, onSelect: () => setMarking(ply) },
                  { label: 'Show who’s ahead', icon: <ScalesIcon />, checked: showEval, onSelect: () => setShowEval((v) => !v) },
                  { label: 'Draw arrows', icon: <DrawArrowIcon />, checked: tool === 'arrow', onSelect: () => toggle('arrow') },
                  { label: 'Highlight squares', icon: <HighlightIcon />, checked: tool === 'highlight', onSelect: () => toggle('highlight') },
                  { label: 'Clear drawings', icon: <EraseIcon />, onSelect: () => setDrawings((n) => n + 1) },
                ]}
              />
            </div>
          </div>
          {tool !== 'move' && <p className="game-note">{tool === 'arrow' ? 'Drag between two squares to draw an arrow.' : 'Tap a square to highlight it.'} <button type="button" className="link" onClick={() => setTool('move')}>Back to moving</button></p>}
        </div>

        <aside className="game-side">
          <Tabs label="Study panel" value={panel} options={PANELS} onChange={setPanel} />
          <div className="game-panel">
            {panel === 'moves' && (
              total === 0 ? <p className="muted">Make a move on the board, or pick a game from the Library.</p> : (
                <>
                  <p className="muted">{board.opening ? `${board.opening.name}, ${board.opening.eco}` : ply === 0 ? board.loaded.note ?? 'Step through with the arrow keys.' : 'Off the beaten path'}{score !== null && <span className="num"> ({formatEval(score)})</span>}</p>
                  <Verdict board={board} />
                  <MoveList
                    moves={san}
                    current={ply}
                    offset={board.offset}
                    onSelect={step}
                    onMenu={(e, at) => { e.preventDefault(); setMarking(at); }}
                    mark={(at) => (marksHidden || !board.marks[at] ? <MoveMark quality={board.qualityAt(at)} /> : <b className="mark" style={{ background: annotationColor(board.marks[at]), color: inkOn(annotationColor(board.marks[at])) }}>{board.marks[at]}</b>)}
                  />
                </>
              )
            )}
            {panel === 'ideas' && <IdeasPanel board={board} depth={depth} onDepth={setDepth} />}
            {panel === 'library' && <LibraryPanel onOpen={openGame} />}
          </div>
          {total > 0 && (
            <div className="row">
              <Stepper ply={ply} total={total} onChange={step} keys={dialog === null && marking === null && board.promotion === null} />
              <IconButton label={autoplay ? 'Pause' : 'Play the moves'} onClick={() => { if (!autoplay && ply >= total) setPly(0); setAutoplay((v) => !v); }}>{autoplay ? <Pause /> : <Play />}</IconButton>
            </div>
          )}
        </aside>

        <OpenDialog open={dialog === 'open'} onClose={() => setDialog(null)} onOpen={openGame} />
        <SaveDialog open={dialog === 'save'} onClose={() => setDialog(null)} board={board} />
        <MarkDialog ply={marking} board={board} hidden={marksHidden} onHidden={setMarksHidden} onClose={() => setMarking(null)} />
        <PromotionDialog open={board.promotion !== null} color={sideToMove(fen)} theme={settings.pieceTheme} onClose={board.cancelPromotion} onPick={(piece) => board.promotion && board.move(board.promotion.from, board.promotion.to, piece)} />
      </div>
    </OverlayContext.Provider>
  );
}
