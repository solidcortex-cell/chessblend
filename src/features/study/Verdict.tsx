import { useMemo } from 'react';
import { CHESS_PRINCIPLE_LABEL, MOVE_CLASS_LABEL, describeBrilliantMove } from '../../lib/explain';
import { replayUcisToSan } from '../../lib/chess';
import { Ask } from '../../components/ui';
import type { StudyBoard } from './useStudyBoard';

/** What an earlier engine check said about the move on the board. */
export function Verdict({ board }: { board: StudyBoard }) {
  const { loaded, ply, onOriginal, positions, lastUci } = board;
  const analysis = onOriginal ? loaded.analysis : undefined;
  const assessment = analysis && ply > 0 ? [...analysis.assessments.w, ...analysis.assessments.b].find((a) => a.ply === ply - 1) : undefined;
  const betterUci = analysis && assessment && assessment.cpl > 0 ? analysis.bestMoves[ply - 1] : undefined;
  const better = useMemo(() => {
    if (!betterUci || betterUci === lastUci) return null;
    try {
      return replayUcisToSan([betterUci], positions[ply - 1]).san[0] ?? null;
    } catch {
      return null;
    }
  }, [betterUci, lastUci, positions, ply]);
  if (!assessment || !lastUci) return null;
  const why = assessment.cls === 'brilliant'
    ? describeBrilliantMove({ fenBefore: positions[ply - 1], uci: lastUci, ply: ply + board.offset, evalBefore: assessment.evalBefore, evalAfter: assessment.evalAfter, cpl: assessment.cpl, depth: analysis?.depth ?? null })
    : null;
  return (
    <div>
      <p><strong>{assessment.san}: {MOVE_CLASS_LABEL[assessment.cls].toLowerCase()}.</strong>{better && ` ${better} was better${assessment.cpl >= 50 ? `, by ${(Math.min(assessment.cpl, 1000) / 100).toFixed(1)} pawns` : ''}.`}</p>
      {why && (
        <Ask key={ply} question="Why is it brilliant?" startOpen>
          <div className="answer">
            <p>{why.surface}</p>
            <p>{why.why}</p>
            {why.engine && <p className="muted">{why.engine}</p>}
            <p className="muted">{`The idea behind it: ${CHESS_PRINCIPLE_LABEL[why.principle].toLowerCase()}. Press play to watch the rest of the game.`}</p>
          </div>
        </Ask>
      )}
    </div>
  );
}
