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
          subtitle={`Counted by replaying all ${sample.games} games in the sample. Move counts use ${scout.tactics.playerMoves} player moves as the denominator; games with castling uses games.`}
        />
        <div className="pattern-grid">
          {[
            { label: 'Forks created', value: scout.tactics.forks, note: 'A moved piece attacks two or more valuable enemy pieces at the same time.' },
            { label: 'New pins', value: scout.tactics.pins, note: 'A bishop, rook or queen pins an enemy piece to a more valuable piece behind it. Counted when the pin is new.' },
            { label: 'New skewers', value: scout.tactics.skewers, note: 'A bishop, rook or queen attacks a valuable enemy piece. That piece must move, and the less valuable piece behind it is then exposed.' },
            { label: 'Captures', value: scout.tactics.captures, note: 'Player moves that captured a piece or pawn.' },
            { label: 'Checks given', value: scout.tactics.checks, note: 'Player moves that put the opponent’s king in check.' },
            { label: 'Promotions', value: scout.tactics.promotions, note: 'Pawns promoted to a queen, rook, bishop or knight.' },
            { label: 'Early queen moves', value: scout.tactics.earlyQueenMoves, note: 'Queen moves on the player’s first six turns. Promotions are not counted.' },
            { label: 'Advanced pawn moves', value: scout.tactics.advancedPawnMoves, note: 'Pawn moves to the 5th rank or beyond, from the player’s side of the board.' },
            { label: 'Games with castling', value: scout.tactics.gamesWithCastle, note: `${scout.tactics.castlesKingside} kingside and ${scout.tactics.castlesQueenside} queenside castles in ${sample.games} games.` },
          ].map((p) => {
            const percentOfGames = p.label === 'Games with castling';
            const denominator = percentOfGames ? sample.games : scout.tactics.playerMoves;
            return (
            <div className="pattern-tile" key={p.label}>
              <span>{p.label}</span>
              <strong>{p.value.toLocaleString()}</strong>
              <small>{denominator > 0 ? `${((p.value / denominator) * 100).toFixed(1)} ${percentOfGames ? '% of games' : 'per 100 player moves'}` : 'No moves replayed'}</small>
              <p>{p.note}</p>
            </div>
            );
          })}
        </div>
      </Card>

      <div className="scout-two-col">
        <Card className="engine-tactics-card">
          <CardHeader
            icon={<Target size={18} />}
            title="Engine-checked tactics"
            subtitle={
              scout.tactics.analysis.moves > 0
                ? `From ${scout.tactics.analysis.games} analyzed games and ${scout.tactics.analysis.moves} player moves.`
                : 'Needs Stockfish background analysis.'
            }
          />
          {scout.tactics.analysis.moves === 0 ? (
            <Notice tone="info" icon={<Info size={16} />}>
              No analyzed player moves in this sample yet. Brilliant moves, missed checkmates and blunder rates appear only after Stockfish grades the moves. Run analysis from the Analysis page.
            </Notice>
          ) : (
            <>
              <div className="engine-tactic-stats">
                <div><span>Brilliant moves</span><strong>{scout.tactics.analysis.brilliantMoves}</strong><small>sound sacrifices within 0.20 pawns of the best move that keep at least +1.00</small></div>
                <div><span>Sacrifices</span><strong>{scout.tactics.analysis.sacrificeMoves}</strong><small>moves that leave at least 1.5 pawns of material for the opponent to take</small></div>
                <div><span>Blunders</span><strong>{(scout.tactics.analysis.blunderRate! * 100).toFixed(1)}%</strong><small>{scout.tactics.analysis.blunderRate !== null ? `${Math.round(scout.tactics.analysis.blunderRate * scout.tactics.analysis.moves)} moves · lost more than 2.0 pawns` : ''}</small></div>
                <div><span>Mistakes</span><strong>{(scout.tactics.analysis.mistakeRate! * 100).toFixed(1)}%</strong><small>lost more than 1.0 and up to 2.0 pawns</small></div>
                <div><span>Inaccuracies</span><strong>{(scout.tactics.analysis.inaccuracyRate! * 100).toFixed(1)}%</strong><small>lost more than 0.5 and up to 1.0 pawn</small></div>
                <div><span>Stockfish top move</span><strong>{(scout.tactics.analysis.bestMoveRate! * 100).toFixed(1)}%</strong><small>the engine’s first choice was played</small></div>
                <div><span>Missed checkmates</span><strong>{scout.tactics.analysis.missedMates}</strong><small>a forced mate was available, but another move was played</small></div>
                <div><span>Move accuracy</span><strong>{scout.tactics.analysis.accuracy.toFixed(1)}%</strong><small>average per game · average loss {(scout.tactics.analysis.acpl / 100).toFixed(2)} pawns per move</small></div>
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
            <strong>How mates are named:</strong> a knight checkmate with every escape square blocked by the defender’s own pieces is a Smothered mate. A rook or queen checkmate with the king on its back rank is a Back-rank mate. Other mates are named for the piece that gives mate. The names come from the final board, so they are a simple guide.
          </div>
        </Card>
      </div>

      <Card className="brilliant-card">
        <CardHeader icon={<Sparkles size={18} />} title="Engine-verified brilliant moves" subtitle="A brilliant move is a sound sacrifice within 0.20 pawns of Stockfish’s best move that leaves the mover winning by at least +1.00. Rating changes the bar: a sacrifice that earns Brilliant for a lower-rated player can be only Best for a higher-rated player. This search requires at least 1.50 pawns of material given up." />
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
                  <th className="num">Eval after</th>
                  <th className="num">Gap to best (pawns)</th>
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
                    <td className="num" title={`${b.cpl} centipawns from Stockfish's best move`}>{(b.cpl / 100).toFixed(2)}</td>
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
