import { useMemo, type ReactNode } from 'react';
import { buildTacticsFinder } from '../../lib/tacticsFinder';
import { buildThreatReport } from '../../lib/threats';
import { buildTopMoves } from '../../lib/topMoves';
import { buildPositionFactors, type PositionFactorKey } from '../../lib/positionFactors';
import { RANK_COLORS } from '../board';
import { Ask, Problem, Wait } from '../ui';
import { gameOverReason, sideToMove, useEngineLines, whiteScore, type EngineLines } from './useEngine';
import { useBoardArrows } from './overlay';
import './insight.css';

/** Shared handling of the engine's waiting, failed and finished-game states. */
export function EngineAnswer({ fen, lines, children }: { fen: string; lines: EngineLines; children: () => ReactNode }) {
  const over = gameOverReason(fen);
  if (over) return <p>{`${over}. There is nothing left to play.`}</p>;
  if (lines.error) return <Problem>{lines.error}</Problem>;
  if (!lines.result) return <Wait>Looking at the board</Wait>;
  return <>{children()}</>;
}

export function BestMoves({ fen, onPlay, depth = 12 }: { fen: string; onPlay?: (uci: string) => void; depth?: number }) {
  const lines = useEngineLines(fen, { depth });
  const moves = useMemo(() => (lines.result ? buildTopMoves(fen, lines.result.lines, 3) : []), [fen, lines.result]);
  const arrows = useMemo(() => moves.map((m, i) => ({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), color: RANK_COLORS[i] })), [moves]);
  useBoardArrows('best', arrows);
  return (
    <EngineAnswer fen={fen} lines={lines}>
      {() => (
        <ol className="bestmoves">
          {moves.map((move, i) => (
            <li key={move.uci}>
              <i style={{ background: RANK_COLORS[i] }} />
              <strong translate="no">{move.san}</strong>
              <span className="num" dir="ltr">{move.evalLabel}</span>
              <span className="bestmoves-line" dir="ltr" translate="no">{move.continuation.slice(0, 5).join(' ')}</span>
              {onPlay && <button type="button" className="link" onClick={() => onPlay(move.uci)}>Play it</button>}
            </li>
          ))}
        </ol>
      )}
    </EngineAnswer>
  );
}

export function Threats({ fenBefore, uci }: { fenBefore: string | null; uci: string | null }) {
  const report = useMemo(() => (fenBefore && uci ? buildThreatReport(fenBefore, uci) : null), [fenBefore, uci]);
  const arrows = useMemo(() => report?.threats.map((t) => ({ from: t.from, to: t.to, color: t.color })), [report]);
  useBoardArrows('threats', arrows);
  if (!report) return <p>Play a move first.</p>;
  if (report.checkmate) return <p>Checkmate. The game ends here.</p>;
  return (
    <div className="answer">
      {report.threats.length > 0 ? (
        <ul className="keyed">
          {report.threats.map((t) => <li key={`${t.from}${t.to}${t.kind}`}><i style={{ background: t.color }} />{t.label}</li>)}
        </ul>
      ) : (
        <p>{`${report.givenCheck ? 'It gives check, but nothing' : 'Nothing'} new is under attack.${report.ongoingCount > 0 ? ' Older threats are still on the board.' : ''}`}</p>
      )}
      <ul className="plain">{report.dynamics.map((line) => <li key={line}>{line}</li>)}</ul>
    </div>
  );
}

export function Tactics({ fen, moves }: { fen: string; moves: string[] }) {
  const lines = useEngineLines(fen);
  const report = useMemo(
    () => (lines.result ? buildTacticsFinder({ fen, movesSan: moves, lastMoveSan: moves.at(-1) ?? null, depth: 12, analysis: lines.result }) : null),
    // The move list belongs to the position, so the position alone decides.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fen, lines.result],
  );
  useBoardArrows('tactics', report?.arrows);
  const chances = report?.motifs.filter((m) => m.kind !== 'none') ?? [];
  return (
    <EngineAnswer fen={fen} lines={lines}>
      {() => report && (
        <div className="answer">
          {chances.length > 0 ? <Points title={`Chances for ${report.sideName}`} items={chances} /> : <p>Nothing to win right now. These are sensible moves instead.</p>}
          <ul className="keyed">
            {report.candidates.map((c, i) => <li key={c.uci}><i style={{ background: report.arrows[i]?.color }} /><span><strong>{c.san}</strong> {c.idea}</span></li>)}
          </ul>
          <Ask question="What should I aim for?">
            <div className="answer">
              {report.ideas.length > 0 && <Points title="On this board" items={report.ideas} />}
              <section><h4>{report.opening.name}</h4><ul className="plain">{report.opening.plans.map((plan) => <li key={plan}>{plan}</li>)}</ul></section>
            </div>
          </Ask>
        </div>
      )}
    </EngineAnswer>
  );
}

export function Points({ title, items }: { title: string; items: { title: string; detail: string }[] }) {
  return (
    <section>
      <h4>{title}</h4>
      <ul className="plain">{items.map((item, i) => <li key={i}><strong>{item.title}.</strong> {item.detail}</li>)}</ul>
    </section>
  );
}

const FACTOR_NAME: Record<PositionFactorKey, string> = {
  material: 'More pieces',
  'king-safety': 'Safer king',
  'piece-activity': 'Busier pieces',
  'centre-control': 'Holds the centre',
  'pawn-structure': 'Healthier pawns',
};

function verdict(cp: number | null): string {
  if (cp === null) return '';
  const size = Math.abs(cp);
  if (size < 40) return 'The game is level.';
  const side = cp > 0 ? 'White' : 'Black';
  if (size >= 9000) return `${side} has a forced checkmate.`;
  if (size < 120) return `${side} is a little better.`;
  if (size < 300) return `${side} is clearly better.`;
  return `${side} is winning.`;
}

export function Standing({ fen }: { fen: string }) {
  const lines = useEngineLines(fen, { depth: 10, multipv: 1 });
  const factors = useMemo(() => buildPositionFactors(fen).factors, [fen]);
  const score = whiteScore(fen, lines.result);
  return (
    <div className="answer">
      {lines.error ? <Problem>{lines.error}</Problem> : score === null ? <Wait>Weighing it up</Wait> : <p className="verdict">{verdict(score)}</p>}
      <ul className="factors">
        {factors.map((f) => (
          <li key={f.key}>
            <span>{FACTOR_NAME[f.key]}</span>
            <strong>{f.verdict === 'equal' ? 'Even' : f.verdict === 'white' ? 'White' : 'Black'}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

export { sideToMove };
