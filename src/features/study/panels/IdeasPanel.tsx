import { useMemo } from 'react';
import { buildRefutationReport, buildTacticsPlan, type AnalysisCandidate } from '../../../lib/analysisBoard';
import { BestMoves, EngineAnswer, Points, Standing, Threats, useEngineLines } from '../../../components/insight';
import { Ask, Segmented } from '../../../components/ui';
import type { StudyBoard } from '../useStudyBoard';

const DEPTHS = [{ value: 8, label: 'Quick' }, { value: 10, label: 'Normal' }, { value: 12, label: 'Deep' }, { value: 14, label: 'Deepest' }];

export function IdeasPanel({ board, depth, onDepth }: { board: StudyBoard; depth: number; onDepth: (depth: number) => void }) {
  const last = board.san[board.ply - 1];
  return (
    <div>
      <Ask question="What’s the best move here?" startOpen><BestMoves fen={board.fen} depth={depth} onPlay={board.playUci} /></Ask>
      {last && <Ask question={`How do I answer ${last}?`}><Answer board={board} depth={depth} /></Ask>}
      <Ask question="What’s the plan?"><Plan board={board} depth={depth} /></Ask>
      <Ask question="What does the last move threaten?"><Threats fenBefore={board.ply > 0 ? board.positions[board.ply - 1] : null} uci={board.lastUci} /></Ask>
      <Ask question="Who is doing better?"><Standing fen={board.fen} /></Ask>
      <div className="study-depth"><span>How hard to think</span><Segmented label="How hard to think" value={depth} options={DEPTHS} onChange={onDepth} /></div>
    </div>
  );
}

function Lines({ items, onPlay }: { items: AnalysisCandidate[]; onPlay: (uci: string) => void }) {
  return (
    <ul className="plain">
      {items.map((c) => (
        <li key={c.uci}>
          <button type="button" className="link" onClick={() => onPlay(c.uci)}>{c.label}</button> <span className="num">{c.evalText}</span>
          <br />{c.idea}
          <br /><span className="muted">{c.pvSan}</span>
        </li>
      ))}
    </ul>
  );
}

function Answer({ board, depth }: { board: StudyBoard; depth: number }) {
  const lines = useEngineLines(board.fen, { depth });
  const report = useMemo(
    () => (lines.result ? buildRefutationReport({ fen: board.fen, lastMoveSan: board.san[board.ply - 1] ?? null, depth, analysis: lines.result }) : null),
    // The position decides the last move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board.fen, lines.result],
  );
  return <EngineAnswer fen={board.fen} lines={lines}>{() => report && <Lines items={report.lines} onPlay={board.playUci} />}</EngineAnswer>;
}

function Plan({ board, depth }: { board: StudyBoard; depth: number }) {
  const lines = useEngineLines(board.fen, { depth });
  const plan = useMemo(
    () => (lines.result ? buildTacticsPlan({ fen: board.fen, movesSan: board.played, depth, analysis: lines.result }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board.fen, lines.result],
  );
  return (
    <EngineAnswer fen={board.fen} lines={lines}>
      {() => plan && (
        <div className="answer">
          <section><h4>{plan.opening.name}</h4><ul className="plain">{plan.opening.plans.map((p) => <li key={p}>{p}</li>)}</ul></section>
          {plan.positionIdeas.length > 0 && <Points title="On this board" items={plan.positionIdeas} />}
          {plan.engineMoves.length > 0 && <section><h4>Moves to consider</h4><Lines items={plan.engineMoves} onPlay={board.playUci} /></section>}
        </div>
      )}
    </EngineAnswer>
  );
}
