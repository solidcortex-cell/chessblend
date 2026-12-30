import type { MouseEvent } from 'react';
import { History } from 'lucide-react';
import type { OpeningInfo } from '../../lib/openings';
import { annotationColor, type AnnotationMap } from '../../lib/annotations';
import { START_FEN } from '../../lib/chess';
import { Card, CardHeader } from '../../components/ui';
import type { MovePair } from './types';

export interface MovesCardProps {
  opening: OpeningInfo | null;
  baseFen: string;
  safePly: number;
  hasMoves: boolean;
  pairs: MovePair[];
  annotations: AnnotationMap;
  annotationsHidden: boolean;
  onSelectPly: (ply: number) => void;
  onOpenNotationMenu: (e: MouseEvent, ply: number, label: string) => void;
}

export function MovesCard({
  opening,
  baseFen,
  safePly,
  hasMoves,
  pairs,
  annotations,
  annotationsHidden,
  onSelectPly,
  onOpenNotationMenu,
}: MovesCardProps) {
  return (
    <Card className="moves-card analysis-moves-card">
      <CardHeader
        icon={<History size={18} />}
        title="Moves"
        subtitle="Click a move to jump to that position. Right-click a move to add a symbol."
      />
      <div className="moves-opening">
        <span className="moves-opening-label">Opening</span>
        <strong>
          {opening
            ? opening.name
            : safePly === 0 && baseFen === START_FEN
              ? 'Waiting for the first move'
              : 'Opening not in the table yet'}
        </strong>
        {opening && <span className="eco-code">{opening.eco}</span>}
      </div>
      {!hasMoves ? (
        <p className="moves-empty">No moves yet. Play a move on the board or load a FEN or PGN.</p>
      ) : (
        <div className="moves-list">
          {pairs.map((pair) => (
            <div className="move-row" key={pair.no}>
              <span className="move-no">{pair.no}.</span>
              {pair.white ? (
                <button
                  type="button"
                  className={`move-san ${safePly === pair.white.idx ? 'is-active' : ''}`}
                  onClick={() => onSelectPly(pair.white!.idx)}
                  onContextMenu={(e) => onOpenNotationMenu(e, pair.white!.idx, `${pair.no}. ${pair.white!.san}`)}
                >
                  {pair.white.san}
                  {!annotationsHidden && annotations[pair.white.idx] && (
                    <span className="move-annotation" style={{ color: annotationColor(annotations[pair.white.idx]) }}>
                      {annotations[pair.white.idx]}
                    </span>
                  )}
                </button>
              ) : (
                <span className="move-san is-empty">…</span>
              )}
              {pair.black ? (
                <button
                  type="button"
                  className={`move-san ${safePly === pair.black.idx ? 'is-active' : ''}`}
                  onClick={() => onSelectPly(pair.black!.idx)}
                  onContextMenu={(e) => onOpenNotationMenu(e, pair.black!.idx, `${pair.no}... ${pair.black!.san}`)}
                >
                  {pair.black.san}
                  {!annotationsHidden && annotations[pair.black.idx] && (
                    <span className="move-annotation" style={{ color: annotationColor(annotations[pair.black.idx]) }}>
                      {annotations[pair.black.idx]}
                    </span>
                  )}
                </button>
              ) : (
                <span className="move-san is-empty" />
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
