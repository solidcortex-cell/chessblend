import { Crosshair, Info, Play, Sparkles, Target } from 'lucide-react';
import { Button, Card, CardHeader, Notice } from '../../components/ui';
import { formatDate, formatEval } from '../../lib/chess';
import type { ScoutData } from '../../lib/scout';
import { InsightList } from './InsightList';

export function TacticsTab({
  scout,
  sample,
  onOpenGame,
}: {
  scout: ScoutData;
  sample: ScoutData['sample'];
  onOpenGame: (recordId: string, opts?: { ply?: number; brilliant?: number }) => void;
}) {
  return (
    <div className="scout-tab-body">
      <Card className="tactic-patterns-card">
        <CardHeader
          icon={<Crosshair size={18} />}
          title="Tactical patterns"
          subtitle={`Counted by replaying all ${sample.games} games in the sample. Rates use ${scout.tactics.playerMoves} player moves as the denominator.`}
        />
        <div className="pattern-grid">
          {[
            { label: 'Forks created', value: scout.tactics.forks, note: 'Moved piece attacks 2+ opposing non-pawn pieces whose value covers the attacker.' },
            { label: 'New pins', value: scout.tactics.pins, note: 'Pin geometry that was not present before the player’s move.' },
            { label: 'New skewers', value: scout.tactics.skewers, note: 'Front piece worth more than the piece behind it on a slider line.' },
            { label: 'Captures', value: scout.tactics.captures, note: 'Every player move that captured a piece.' },
            { label: 'Checks given', value: scout.tactics.checks, note: 'Player moves after which the opponent is in check.' },
            { label: 'Promotions', value: scout.tactics.promotions, note: 'Pawns promoted, any piece.' },
            { label: 'Early queen moves', value: scout.tactics.earlyQueenMoves, note: 'Queen moves on the player’s first six turns, excluding promotions.' },
            { label: 'Advanced pawn moves', value: scout.tactics.advancedPawnMoves, note: 'Pawn moves reaching the 5th rank or beyond (relative to the player).' },
            { label: 'Games with castling', value: scout.tactics.gamesWithCastle, note: `${scout.tactics.castlesKingside} kingside and ${scout.tactics.castlesQueenside} queenside castles; denominator ${sample.games} games.` },
          ].map((p) => (
            <div className="pattern-tile" key={p.label}>
              <span>{p.label}</span>
              <strong>{p.value.toLocaleString()}</strong>
              <small>{scout.tactics.playerMoves > 0 ? `${((p.value / scout.tactics.playerMoves) * 100).toFixed(1)} per 100 player moves` : 'No moves replayed'}</small>
              <p>{p.note}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="scout-two-col">
        <Card className="engine-tactics-card">
          <CardHeader
            icon={<Target size={18} />}
            title="Engine-verified tactics"
            subtitle={
              scout.tactics.analysis.moves > 0
                ? `From ${scout.tactics.analysis.games} analyzed games and ${scout.tactics.analysis.moves} player moves.`
                : 'Needs Stockfish background analysis.'
            }
          />
          {scout.tactics.analysis.moves === 0 ? (
            <Notice tone="info" icon={<Info size={16} />}>
              No analyzed player moves in this sample yet. Brilliant moves, missed mates and blunder rates are only shown when Stockfish has graded them. Run analysis from the Analysis page.
            </Notice>
          ) : (
            <>
              <div className="engine-tactic-stats">
                <div><span>Brilliant moves</span><strong>{scout.tactics.analysis.brilliantMoves}</strong><small>sound sacrifices with winning evaluation</small></div>
                <div><span>Sacrifices (SEE)</span><strong>{scout.tactics.analysis.sacrificeMoves}</strong><small>moves leaving ≥1.5 pawns of material en prise</small></div>
                <div><span>Blunders</span><strong>{(scout.tactics.analysis.blunderRate! * 100).toFixed(1)}%</strong><small>{scout.tactics.analysis.blunderRate !== null ? `${Math.round(scout.tactics.analysis.blunderRate * scout.tactics.analysis.moves)} moves · 250+ cp lost` : ''}</small></div>
                <div><span>Mistakes</span><strong>{(scout.tactics.analysis.mistakeRate! * 100).toFixed(1)}%</strong><small>100–250 cp lost</small></div>
                <div><span>Inaccuracies</span><strong>{(scout.tactics.analysis.inaccuracyRate! * 100).toFixed(1)}%</strong><small>50–100 cp lost</small></div>
                <div><span>Stockfish top move</span><strong>{(scout.tactics.analysis.bestMoveRate! * 100).toFixed(1)}%</strong><small>played the engine’s first choice</small></div>
                <div><span>Missed forced mates</span><strong>{scout.tactics.analysis.missedMates}</strong><small>mate available before the move, not played</small></div>
                <div><span>Move accuracy</span><strong>{scout.tactics.analysis.accuracy.toFixed(1)}%</strong><small>mean per game · mean ACPL {scout.tactics.analysis.acpl.toFixed(1)} cp</small></div>
              </div>
              <div className="tactic-insights">
                <div>
                  <h4>Tactical strengths</h4>
                  <InsightList items={scout.tactics.strengths.length ? scout.tactics.strengths : [{ title: 'No strength rule triggered', detail: `No tactical-strength threshold was met across ${scout.tactics.analysis.moves} analyzed moves.`, tone: 'info' }]} />
                </div>
                <div>
                  <h4>Tactical weaknesses</h4>
                  <InsightList items={scout.tactics.weaknesses.length ? scout.tactics.weaknesses : [{ title: 'No weakness rule triggered', detail: `No tactical-weakness threshold was met across ${scout.tactics.analysis.moves} analyzed moves.`, tone: 'info' }]} />
                </div>
              </div>
            </>
          )}
        </Card>

        <Card className="mating-card">
          <CardHeader icon={<Sparkles size={18} />} title="Mating patterns" subtitle={`Checkmates delivered by the player across ${sample.games} games. Mates received are not counted here.`} />
          {scout.tactics.matingPatterns.length === 0 ? (
            <p className="muted-note">No checkmates were delivered by this player in the current sample.</p>
          ) : (
            <div className="mating-list">
              {scout.tactics.matingPatterns.map((m) => (
                <div className="mating-row" key={m.name}>
                  <span>{m.name}</span>
                  <div className="mating-bar"><i style={{ width: `${(m.count / Math.max(...scout.tactics.matingPatterns.map((x) => x.count))) * 100}%` }} /></div>
                  <strong>{m.count}</strong>
                </div>
              ))}
            </div>
          )}
          <div className="mating-note">
            <strong>Classification rules:</strong> knight mate with every king-adjacent square blocked by the defender&apos;s own pieces → Smothered mate; rook or queen mate with the king on its home rank → Back-rank mate; otherwise named for the mating piece.
          </div>
        </Card>
      </div>

      <Card className="brilliant-card">
        <CardHeader icon={<Sparkles size={18} />} title="Engine-verified brilliant moves" subtitle="A brilliant move sacrifices at least 1.5 pawns by static exchange evaluation, loses at most 20 cp against Stockfish's best, and keeps a winning evaluation (+100 cp or more for the mover)." />
        {scout.tactics.analysis.brilliantExamples.length === 0 ? (
          <p className="muted-note">
            {scout.tactics.analysis.moves === 0
              ? 'Run background analysis to check for brilliant moves in this sample.'
              : `No brilliant moves were found in the ${scout.tactics.analysis.moves} analyzed player moves. That is a real zero for this definition and sample.`}
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table brilliant-table">
              <thead>
                <tr>
                  <th>Move</th>
                  <th>Color</th>
                  <th>Game</th>
                  <th>Opening</th>
                  <th className="num">Stockfish eval after</th>
                  <th className="num">CPL</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {scout.tactics.analysis.brilliantExamples.map((b, i) => (
                  <tr key={`${b.gameRecordId}-${b.ply}-${i}`}>
                    <td><strong>{b.moveNumber}{b.color === 'w' ? '.' : '…'} {b.san}!!</strong></td>
                    <td>{b.color === 'w' ? 'White' : 'Black'}</td>
                    <td>{b.opponent} · {formatDate(b.date || 0)}</td>
                    <td>{b.opening}</td>
                    <td className="num good-text">{formatEval(b.evalAfter)}</td>
                    <td className="num">{b.cpl} cp</td>
                    <td><Button variant="secondary" size="sm" onClick={() => onOpenGame(b.gameRecordId, { ply: b.ply + 1, brilliant: b.ply + 1 })} title="Open the board at the brilliant move"><Play size={13} /> Replay</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
