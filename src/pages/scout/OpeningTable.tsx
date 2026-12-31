import { ChevronDown, ChevronUp } from 'lucide-react';
import { Badge, ScoreBar } from '../../components/ui';
import type { OpeningRow } from '../../lib/scout';

export function OpeningTable({
  rows,
  limit,
  showAll,
  onToggle,
  emptyText,
}: {
  rows: OpeningRow[];
  limit: number;
  showAll: boolean;
  onToggle: () => void;
  emptyText: string;
}) {
  if (!rows.length) return <p className="muted-note">{emptyText}</p>;
  const visible = showAll ? rows : rows.slice(0, limit);
  return (
    <>
      <div className="table-wrap">
        <table className="data-table opening-table">
          <thead>
            <tr>
              <th>Opening / variation</th>
              <th>ECO</th>
              <th className="num">Games</th>
              <th className="num">Score</th>
              <th>W / D / L</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.key}>
                <td>
                  <strong>{row.variation === row.family ? row.family : row.variation}</strong>
                  {row.variation !== row.family && <span className="cell-sub">{row.family}</span>}
                  {row.games < 5 && <span className="cell-sub">Small sample ({row.games} game{row.games === 1 ? '' : 's'})</span>}
                  {row.isGambit && <Badge tone="amber">Gambit</Badge>}
                </td>
                <td><span className="eco-code">{row.eco || '—'}</span></td>
                <td className="num">{row.games}</td>
                <td className={`num ${row.scorePct >= 60 ? 'good-text' : row.scorePct <= 35 ? 'bad-text' : ''}`}>{row.scorePct.toFixed(0)}%</td>
                <td>
                  <div className="wdl-cell">
                    <span>{row.wins} / {row.draws} / {row.losses}</span>
                    <ScoreBar wins={row.wins} draws={row.draws} losses={row.losses} showLegend={false} height={5} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > limit && (
        <button type="button" className="link-btn table-toggle" onClick={onToggle}>
          {showAll ? 'Show top lines' : `Show all ${rows.length} lines`} {showAll ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      )}
    </>
  );
}
