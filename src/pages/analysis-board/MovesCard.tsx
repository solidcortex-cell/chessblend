import { Fragment, useState, type MouseEvent } from 'react';
import { History } from 'lucide-react';
import type { OpeningInfo } from '../../lib/openings';
import { annotationColor, type AnnotationMap } from '../../lib/annotations';
import { START_FEN } from '../../lib/chess';
import { Button, Card } from '../../components/ui';
import { CollapsibleCardHeader } from './CollapsibleCardHeader';
import type { MovePair } from './types';

export interface BranchView {
  /** Number of main-line moves before the branch starts. */
  fromPly: number;
  /** Branch moves in SAN, in order. */
  moves: string[];
  /** 1-based index of the selected move inside the branch, or null. */
  activePly: number | null;
}

export interface MovesCardProps {
  opening: OpeningInfo | null;
  baseFen: string;
  safePly: number;
  activePly: number | null;
  hasMoves: boolean;
  pairs: MovePair[];
  branch: BranchView | null;
  annotations: AnnotationMap;
  annotationsHidden: boolean;
  onSelectPly: (ply: number) => void;
  onSelectBranchPly: (branchPly: number) => void;
  onBackToGame: () => void;
  onOpenNotationMenu: (e: MouseEvent, ply: number, label: string) => void;
}

function annotationBadge(ply: number, annotations: AnnotationMap, annotationsHidden: boolean) {
  if (annotationsHidden || !annotations[ply]) return null;
  return (
    <span className="move-annotation" style={{ color: annotationColor(annotations[ply]) }}>
      {annotations[ply]}
    </span>
  );
}

export function MovesCard({
  opening,
  baseFen,
  safePly,
  activePly,
  hasMoves,
  pairs,
  branch,
  annotations,
  annotationsHidden,
  onSelectPly,
  onSelectBranchPly,
  onBackToGame,
  onOpenNotationMenu,
}: MovesCardProps) {
  const [open, setOpen] = useState(true);
  const branchRow = branch ? (
    <div className="moves-branch" aria-label="Branch">
      <span className="moves-branch-tag">Branch</span>
      <div className="moves-branch-moves" translate="no">
        {branch.moves.map((san, i) => {
          const fullIndex = branch.fromPly + i;
          const moveNo = Math.floor(fullIndex / 2) + 1;
          const isWhite = fullIndex % 2 === 0;
          const idx = i + 1;
          const fullPly = branch.fromPly + idx;
          return (
            <span className="moves-branch-item" key={`${san}-${idx}`}>
              {isWhite ? (
                <span className="moves-branch-no">{moveNo}.</span>
              ) : i === 0 ? (
                <span className="moves-branch-no">{moveNo}…</span>
              ) : null}
              <button
                type="button"
                className={`move-san ${branch.activePly === idx ? 'is-active' : ''}`}
                onClick={() => onSelectBranchPly(idx)}
                onContextMenu={(e) =>
                  onOpenNotationMenu(e, fullPly, `${moveNo}${isWhite ? '.' : '…'} ${san}`)
                }
              >
                {san}
                {annotationBadge(fullPly, annotations, annotationsHidden)}
              </button>
            </span>
          );
        })}
      </div>
    </div>
  ) : null;
  const branchAfterPair = branch ? Math.ceil(branch.fromPly / 2) : -1;

  return (
    <Card className="moves-card analysis-moves-card">
      <CollapsibleCardHeader
        open={open}
        onToggle={() => setOpen((value) => !value)}
        icon={<History size={18} />}
        title="Moves"
        subtitle="Click a move to jump to that position. Right-click a move to add a symbol. A different move you play starts a branch."
        controlsId="analysis-moves-list"
        collapseLabel="Collapse moves"
        expandLabel="Expand moves"
      />
      <div className="analysis-moves-body" id="analysis-moves-list" hidden={!open}>
        <div className="moves-opening">
          {opening ? (
            <>
              <strong>{opening.name}</strong> <span className="moves-opening-eco">{opening.eco}</span>
            </>
          ) : safePly === 0 && baseFen === START_FEN ? (
            'Waiting for the first move.'
          ) : (
            'Opening not in the table yet.'
          )}
      </div>
      {branch && (
        <div className="moves-branch-bar" role="status">
          <span>Exploring a branch. The real game is unchanged.</span>
          <Button variant="secondary" size="sm" onClick={onBackToGame}>
            Back to game
          </Button>
        </div>
      )}
      {!hasMoves && !branch ? (
        <p className="moves-empty">Play a move on the board, or load a game or position, to see the moves here.</p>
      ) : (
        <div className="moves-list" translate="no">
          {branch && branch.fromPly === 0 && branchRow}
          {pairs.map((pair) => (
            <Fragment key={pair.no}>
              <div className="move-row">
                <span className="move-no">{pair.no}.</span>
                {pair.white ? (
                  <button
                    type="button"
                    className={`move-san ${activePly === pair.white.idx ? 'is-active' : ''}`}
                    onClick={() => onSelectPly(pair.white!.idx)}
                    onContextMenu={(e) => onOpenNotationMenu(e, pair.white!.idx, `${pair.no}. ${pair.white!.san}`)}
                  >
                    {pair.white.san}
                    {annotationBadge(pair.white.idx, annotations, annotationsHidden)}
                  </button>
                ) : (
                  <span className="move-san is-empty">…</span>
                )}
                {pair.black ? (
                  <button
                    type="button"
                    className={`move-san ${activePly === pair.black.idx ? 'is-active' : ''}`}
                    onClick={() => onSelectPly(pair.black!.idx)}
                    onContextMenu={(e) => onOpenNotationMenu(e, pair.black!.idx, `${pair.no}… ${pair.black!.san}`)}
                  >
                    {pair.black.san}
                    {annotationBadge(pair.black.idx, annotations, annotationsHidden)}
                  </button>
                ) : (
                  <span className="move-san is-empty" />
                )}
              </div>
              {branch && branchAfterPair === pair.no && branchRow}
            </Fragment>
          ))}
        </div>
      )}
      </div>
    </Card>
  );
}
