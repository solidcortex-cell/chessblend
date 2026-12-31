import { Activity, Check, Clock, Crosshair, Shield, Target, TrendingDown, TrendingUp, TriangleAlert } from 'lucide-react';
import { Badge, Card, CardHeader } from '../../components/ui';
import { MoveClassificationGuide } from '../../components/MoveClassificationGuide';
import { formatDate, formatEval } from '../../lib/chess';
import type {
  ConversionExample,
  EndgameStats,
  PhaseEvidence,
  PhaseFinding,
  PhaseReport,
  PhaseStats,
  ScoutData,
} from '../../lib/scout';
import type { GamePhase } from '../../types';

function pctText(value: number | null, digits = 1): string {
  return value === null ? '—' : `${value.toFixed(digits)}%`;
}

function resultLabel(result: 'win' | 'draw' | 'loss'): string {
  return result === 'win' ? 'Win' : result === 'draw' ? 'Draw' : 'Loss';
}

function EvidenceButton({
  evidence,
  onOpenGame,
}: {
  evidence: PhaseEvidence;
  onOpenGame: (recordId: string, opts?: { ply?: number }) => void;
}) {
  return (
    <button
      type="button"
      className="phase-evidence"
      onClick={() => onOpenGame(evidence.gameRecordId, { ply: evidence.ply })}
      title="Open the game at this move"
    >
      <span className="phase-evidence-head">
        <strong>{evidence.moveLabel}</strong>
        <Badge tone={evidence.result === 'win' ? 'green' : evidence.result === 'loss' ? 'red' : 'neutral'}>
          {resultLabel(evidence.result)}
        </Badge>
      </span>
      <span className="phase-evidence-meta">
        vs {evidence.opponent} · {evidence.color === 'w' ? 'White' : 'Black'} · {formatDate(evidence.date || 0)} · {evidence.opening}
      </span>
      <small>
        {evidence.evalBefore !== evidence.evalAfter
          ? `Eval ${formatEval(evidence.evalBefore)} → ${formatEval(evidence.evalAfter)} · `
          : ''}
        {evidence.note}
      </small>
      <em>Open board at this move</em>
    </button>
  );
}

function FindingColumn({
  title,
  tone,
  items,
  onOpenGame,
}: {
  title: string;
  tone: 'positive' | 'negative';
  items: PhaseFinding[];
  onOpenGame: (recordId: string, opts?: { ply?: number }) => void;
}) {
  const Icon = tone === 'positive' ? TrendingUp : TrendingDown;
  return (
    <div className={`phase-findings phase-findings-${tone}`}>
      <h4>
        <Icon size={15} /> {title}
      </h4>
      <div className="phase-finding-list">
        {items.map((item, i) => (
          <article className="phase-finding" key={`${item.title}-${i}`}>
            <strong>{item.title}</strong>
            <p>{item.detail}</p>
            {item.examples.length > 0 && (
              <div className="phase-evidence-list">
                {item.examples.map((example, j) => (
                  <EvidenceButton key={`${example.gameRecordId}-${example.ply}-${j}`} evidence={example} onOpenGame={onOpenGame} />
                ))}
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

function AggressionBlock({
  phase,
  onOpenGame,
}: {
  phase: PhaseStats;
  onOpenGame: (recordId: string, opts?: { ply?: number }) => void;
}) {
  const a = phase.aggression;
  return (
    <section className="phase-metric-block" aria-label={`${phase.label} aggression`}>
      <h4>
        <Activity size={15} /> Aggression
      </h4>
      <div className="phase-metric-grid">
        <div>
          <span>Forcing moves</span>
          <strong>{pctText(a.forcingPct)}</strong>
          <small>{a.forcingMoves} of {a.playerMoves} replayed moves: {a.checks} checks, {a.captures} captures, {a.threats} threats (one move can count as more than one type).</small>
        </div>
        <div>
          <span>Forcing in level or worse positions</span>
          <strong>{pctText(a.levelForcingPct)}</strong>
          <small>{a.levelForcingMoves} forcing move{a.levelForcingMoves === 1 ? '' : 's'} at +0.50 or lower for the player, out of {a.analyzedMoves} graded moves.</small>
        </div>
        <div>
          <span>Sharp or simplify</span>
          <strong>{a.tendency}</strong>
          <small>{a.tradeMoves} of {a.playerMoves} replayed moves were recapturable trades ({pctText(a.tradePct)}).</small>
        </div>
        <div>
          <span>Sound / premature forcing</span>
          <strong>{a.calculatedMoves} / {a.prematureMoves}</strong>
          <small>{a.calculatedMoves} forcing moves stayed within 0.50 pawns of the best move (sound); {a.prematureMoves} were mistakes or blunders in level or worse positions (premature).{a.prematureAvgCpl !== null ? ` Premature moves lost ${(a.prematureAvgCpl / 100).toFixed(2)} pawns on average.` : ''}{a.forcingAvgCpl !== null ? ` All analyzed forcing moves averaged ${(a.forcingAvgCpl / 100).toFixed(2)} pawns lost.` : ''}</small>
        </div>
        <div>
          <span>Outcome split at 25% forcing</span>
          <strong>{pctText(a.sharpScorePct, 0)} vs {pctText(a.quietScorePct, 0)}</strong>
          <small>Sharp games (at least 25% forcing, 3+ moves): {a.sharpGames} game{a.sharpGames === 1 ? '' : 's'}, score {pctText(a.sharpScorePct, 0)}. Lower-forcing games: {a.quietGames} game{a.quietGames === 1 ? '' : 's'}, score {pctText(a.quietScorePct, 0)}.{a.sharpScorePct !== null && a.quietScorePct !== null ? (a.sharpScorePct === a.quietScorePct ? ' Higher-forcing and lower-forcing games scored the same in this sample.' : ` Higher-forcing games scored ${Math.abs(a.sharpScorePct - a.quietScorePct).toFixed(0)} points ${a.sharpScorePct > a.quietScorePct ? 'better' : 'worse'} in this sample.`) : ''}</small>
        </div>
        <div>
          <span>Forcing share by result</span>
          <strong>{pctText(a.winForcingPct)} / {pctText(a.lossForcingPct)}</strong>
          <small>Mean forcing share: wins {pctText(a.winForcingPct)}, draws {pctText(a.drawForcingPct)}, losses {pctText(a.lossForcingPct)}.</small>
        </div>
      </div>
      {a.prematureExamples.length > 0 && (
        <div className="phase-example-block">
          <h5>Premature aggression examples</h5>
          <div className="phase-evidence-list">
            {a.prematureExamples.map((example, i) => (
              <EvidenceButton key={`${example.gameRecordId}-${example.ply}-${i}`} evidence={example} onOpenGame={onOpenGame} />
            ))}
          </div>
        </div>
      )}
      {a.calculatedExamples.length > 0 && (
        <div className="phase-example-block">
          <h5>Calculated aggression examples</h5>
          <div className="phase-evidence-list">
            {a.calculatedExamples.slice(0, 2).map((example, i) => (
              <EvidenceButton key={`${example.gameRecordId}-${example.ply}-${i}`} evidence={example} onOpenGame={onOpenGame} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function TacticsBlock({
  phase,
  onOpenGame,
}: {
  phase: PhaseStats;
  onOpenGame: (recordId: string, opts?: { ply?: number }) => void;
}) {
  const t = phase.tactics;
  const motifs = t.motifs.filter((m) => m.count > 0);
  return (
    <section className="phase-metric-block" aria-label={`${phase.label} tactical play`}>
      <h4>
        <Crosshair size={15} /> Tactical play
      </h4>
      <div className="phase-metric-grid">
        <div>
          <span>Tactical opportunities</span>
          <strong>{t.converted} / {t.opportunities}</strong>
          <small>{pctText(t.conversionPct)} converted, {t.missed} missed. A chance is a position where the engine best move is mate, a fork, pin, skewer, discovered attack, sacrifice, or a capture that wins 2.00+ pawns.</small>
        </div>
        <div>
          <span>Accuracy on tactical chances</span>
          <strong>{pctText(t.opportunityAccuracy)}</strong>
          <small>{t.opportunities > 0 ? `Average move accuracy on the ${t.opportunities} tactical-chance move${t.opportunities === 1 ? '' : 's'}.` : 'No tactical chance in this phase.'} Accuracy in fully graded forcing sequences of 2+ moves: {pctText(t.forcingAccuracy)}.</small>
        </div>
        <div>
          <span>Missed chances in low time</span>
          <strong>{t.missedLowTime} / {t.missedWithClock}</strong>
          <small>{t.missedWithClock > 0 ? `${t.missedLowTime} missed chances with clock data were played with under 20% of the starting clock left.` : 'No missed chance had clock data.'}</small>
        </div>
      </div>

      <div className="phase-subgrid">
        <div>
          <h5>Motifs in graded moves</h5>
          {motifs.length === 0 ? (
            <p className="muted-note">No fork, pin, skewer, discovered attack, sacrifice or checkmate was counted in graded moves in this phase.</p>
          ) : (
            <table className="data-table phase-table">
              <thead>
                <tr>
                  <th>Motif</th>
                  <th className="num">Count</th>
                  <th className="num">Sound</th>
                </tr>
              </thead>
              <tbody>
                {motifs.map((m) => (
                  <tr key={m.key}>
                    <td>{m.label}</td>
                    <td className="num">{m.count}</td>
                    <td className="num">{m.sound} {m.soundPct !== null ? `(${m.soundPct.toFixed(0)}%)` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="phase-definition-note">Sound = the motif move stayed within 0.50 pawns of the engine best move. Unanalyzed games are not counted here.</p>
        </div>

        <div>
          <h5>Calculation depth</h5>
          <table className="data-table phase-table">
            <thead>
              <tr>
                <th>Forcing sequence</th>
                <th className="num">Sequences</th>
                <th className="num">Sound</th>
              </tr>
            </thead>
            <tbody>
              {t.depth.map((d) => (
                <tr key={d.key}>
                  <td>{d.label}</td>
                  <td className="num">{d.sequences}</td>
                  <td className="num">{d.sound}{d.successPct !== null ? ` (${d.successPct.toFixed(0)}%)` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="phase-definition-note">A sequence counts consecutive player turns with forcing moves. Sound = every move in the run stayed within 0.50 pawns of the engine best. This measures how deep the player kept finding sound forcing moves, not a full engine line.</p>
        </div>
      </div>

      {t.blindSpots.length > 0 && (
        <div className="phase-example-block">
          <h5>Tactical blind spots</h5>
          <div className="phase-blind-list">
            {t.blindSpots.map((spot) => (
              <div className="phase-blind-item" key={spot.key}>
                <strong>{spot.label} · {spot.count}</strong>
                <p>{spot.detail}</p>
                {spot.examples.length > 0 && (
                  <div className="phase-evidence-list">
                    {spot.examples.map((example, i) => (
                      <EvidenceButton key={`${example.gameRecordId}-${example.ply}-${i}`} evidence={example} onOpenGame={onOpenGame} />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {t.missedExamples.length > 0 && (
        <div className="phase-example-block">
          <h5>Missed tactical chances</h5>
          <div className="phase-evidence-list">
            {t.missedExamples.map((example, i) => (
              <EvidenceButton key={`${example.gameRecordId}-${example.ply}-${i}`} evidence={example} onOpenGame={onOpenGame} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function ConversionExampleButton({
  example,
  onOpenGame,
}: {
  example: ConversionExample;
  onOpenGame: (recordId: string, opts?: { ply?: number }) => void;
}) {
  return (
    <button
      type="button"
      className="phase-evidence"
      onClick={() => onOpenGame(example.gameRecordId, { ply: example.reachedPly })}
      title="Open the game where the advantage was reached"
    >
      <span className="phase-evidence-head">
        <strong>{example.reachedLabel}</strong>
        <Badge tone={example.result === 'win' ? 'green' : example.result === 'loss' ? 'red' : 'neutral'}>
          {resultLabel(example.result)}
        </Badge>
      </span>
      <span className="phase-evidence-meta">
        vs {example.opponent} · {example.color === 'w' ? 'White' : 'Black'} · {formatDate(example.date || 0)} · {example.opening}
      </span>
      <small>Eval {formatEval(example.evalAtReach)} · {example.note}</small>
      <em>Open board here</em>
    </button>
  );
}

function EndgameConversionCard({
  endgame,
  report,
  onOpenGame,
}: {
  endgame: EndgameStats;
  report: PhaseReport;
  onOpenGame: (recordId: string, opts?: { ply?: number }) => void;
}) {
  const types = endgame.types.filter((t) => t.games > 0);
  const winsExamined = endgame.conversionExamples.filter((e) => e.result === 'win');
  return (
    <Card className="endgame-conversion-card">
      <CardHeader
        icon={<Shield size={18} />}
        title="Endgame Conversion Rate"
        subtitle="The share of analyzed games where the player reached a winning advantage of at least +2.00 (or a forced mate) and then won, counted in any phase. Games without engine analysis are excluded."
      />
      <div className="conversion-hero">
        <div>
          <span>Endgame Conversion Rate</span>
          <strong>{endgame.conversionPct !== null ? `${endgame.conversionPct.toFixed(1)}%` : '—'}</strong>
          <small>
            Won {endgame.upWins} of {endgame.upGames} analyzed games after reaching +2.00. {endgame.analyzedGames} games had engine analysis; {report.unanalyzedGames} unanalyzed game{report.unanalyzedGames === 1 ? '' : 's'} excluded.
          </small>
        </div>
        <div>
          <span>White</span>
          <strong>{endgame.byColor.w.conversionPct !== null ? `${endgame.byColor.w.conversionPct.toFixed(1)}%` : '—'}</strong>
          <small>{endgame.byColor.w.wins} of {endgame.byColor.w.winAdvGames} games after +2.00 · {endgame.byColor.w.analyzedGames} analyzed White games · {endgame.byColor.w.cleanWins} clean, {endgame.byColor.w.immediateWins} short.</small>
        </div>
        <div>
          <span>Black</span>
          <strong>{endgame.byColor.b.conversionPct !== null ? `${endgame.byColor.b.conversionPct.toFixed(1)}%` : '—'}</strong>
          <small>{endgame.byColor.b.wins} of {endgame.byColor.b.winAdvGames} games after +2.00 · {endgame.byColor.b.analyzedGames} analyzed Black games · {endgame.byColor.b.cleanWins} clean, {endgame.byColor.b.immediateWins} short.</small>
        </div>
      </div>

      <div className="conversion-stats">
        <div>
          <span>Clean conversions</span>
          <strong>{endgame.cleanWins}</strong>
          <small>Held at least +2.00 for 5 further player moves before the win.</small>
        </div>
        <div>
          <span>Short or interrupted conversions</span>
          <strong>{endgame.immediateWins}</strong>
          <small>Won in fewer than 5 held player moves, or after the advantage dropped below +2.00.</small>
        </div>
        <div>
          <span>Opponent collapse after +2.00</span>
          <strong>{endgame.opponentAssistedWins}</strong>
          <small>Wins where the opponent made a mistake or blunder right after the advantage was reached.</small>
        </div>
        <div>
          <span>Failed conversions</span>
          <strong>{endgame.failedConversions}</strong>
          <small>{endgame.upDraws} draw{endgame.upDraws === 1 ? '' : 's'} and {endgame.failedConversions - endgame.upDraws} loss{endgame.failedConversions - endgame.upDraws === 1 ? '' : 'es'} after reaching +2.00.</small>
        </div>
        <div>
          <span>Saved a two-pawn deficit</span>
          <strong>{endgame.savePct !== null ? `${endgame.savePct.toFixed(0)}%` : '—'}</strong>
          <small>{endgame.downWins} win{endgame.downWins === 1 ? '' : 's'} and {endgame.downDraws} draw{endgame.downDraws === 1 ? '' : 's'} from {endgame.downGames} games entered at least two pawns down.</small>
        </div>
        <div>
          <span>Average loss from move 21</span>
          <strong>{endgame.acpl !== null ? `${(endgame.acpl / 100).toFixed(2)} pawns/move` : '—'}</strong>
          <small>{endgame.analyzedEndgameMoves} analyzed player moves from move 21 on.</small>
        </div>
      </div>
      <p className="phase-definition-note">
        Clean conversions kept at least +2.00 after each of 5 or more further player moves. Short or interrupted conversions won earlier, or let the advantage drop below +2.00 before the win. The opponent-collapse count can overlap both groups.
      </p>

      <div className="conversion-grid">
        <div>
          <h4>Endgame types in the sample</h4>
          {types.length === 0 ? (
            <p className="muted-note">No game in this sample reached a material endgame (13 or fewer points of non-pawn material after move 12).</p>
          ) : (
            <table className="data-table phase-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th className="num">Games</th>
                  <th className="num">Score</th>
                  <th className="num">Analyzed</th>
                  <th className="num">Conversion</th>
                </tr>
              </thead>
              <tbody>
                {types.map((t) => (
                  <tr key={t.key}>
                    <td>{t.label}</td>
                    <td className="num">{t.games}</td>
                    <td className="num">{pctText(t.scorePct, 0)}</td>
                    <td className="num">{t.analyzedGames}</td>
                    <td className="num">{pctText(t.conversionPct, 0)}{t.winAdvGames > 0 ? ` (${t.winAdvWins}/${t.winAdvGames})` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div>
          <h4>Conversion failures</h4>
          {endgame.failures.length === 0 ? (
            <p className="muted-note">
              {endgame.upGames === 0
                ? 'No analyzed game reached +2.00 yet, so failure types cannot be measured.'
                : `No failed conversion in ${endgame.upGames} analyzed game${endgame.upGames === 1 ? '' : 's'} that reached +2.00.`}
            </p>
          ) : (
            <div className="conversion-failure-list">
              {endgame.failures.map((failure) => (
                <div className="conversion-failure" key={failure.key}>
                  <strong>{failure.label} · {failure.count}</strong>
                  {failure.examples.map((example, i) => (
                    <ConversionExampleButton key={`${example.gameRecordId}-${i}`} example={example} onOpenGame={onOpenGame} />
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {winsExamined.length > 0 && (
        <div className="phase-example-block">
          <h4>Conversion wins</h4>
          <div className="phase-evidence-list">
            {winsExamined.slice(0, 4).map((example, i) => (
              <ConversionExampleButton key={`${example.gameRecordId}-${i}`} example={example} onOpenGame={onOpenGame} />
            ))}
          </div>
        </div>
      )}
      <p className="phase-definition-note">
        Conversion uses every analyzed game that reached +2.00, whether or not it reached a material endgame. The endgame-type table counts games with 13 or fewer points of non-pawn material after move 12; only analyzed games in each type enter its conversion column.
      </p>
    </Card>
  );
}

const PHASE_ICON: Record<GamePhase, typeof Target> = {
  opening: Target,
  middlegame: Crosshair,
  endgame: Shield,
};

export function PhasesTab({
  scout,
  sample,
  onOpenGame,
}: {
  scout: ScoutData;
  sample: ScoutData['sample'];
  onOpenGame: (recordId: string, opts?: { ply?: number }) => void;
}) {
  const report = scout.phases;
  return (
    <div className="scout-tab-body phases-tab">
      <Card className="phases-intro-card">
        <CardHeader
          icon={<Target size={18} />}
          title="Opening, middlegame and endgame analysis"
          subtitle={`Uses ${sample.games} game${sample.games === 1 ? '' : 's'} in the current filter. ${report.analyzedGames} game${report.analyzedGames === 1 ? '' : 's'} have engine analysis; ${report.unanalyzedGames} unanalyzed game${report.unanalyzedGames === 1 ? '' : 's'} are excluded from engine grades, motifs, tactical chances and conversion.`}
        />
        <ul className="phases-method-list">
          <li><strong>Forcing move:</strong> a check, a capture, or a threat by the moved piece to win an enemy piece worth a knight or more. Aggression uses the share of forcing moves and gives extra weight to forcing moves in level or worse positions.</li>
          <li><strong>Tactical chance:</strong> a position where the engine best move is mate, a fork, pin, skewer, discovered attack, sacrifice, or a capture that wins at least 2.00 pawns. Converted means the played move was the engine best move, or another engine top or tactical move within 0.50 pawns of the best evaluation.</li>
          <li><strong>Engine says vs practical difficulty:</strong> engine grades measure the move, not how easy it was to find. The practical notes below report clock data where it exists and say when clock data is missing.</li>
          <li><strong>Endgame Conversion Rate:</strong> wins after reaching +2.00 divided by analyzed games that reached +2.00. Clean conversions hold +2.00 for at least 5 further player moves; short or interrupted conversions win earlier or let the lead drop below +2.00. Opponent collapses are counted separately and can overlap both groups.</li>
        </ul>
        <MoveClassificationGuide />
      </Card>

      <EndgameConversionCard endgame={scout.endgames} report={report} onOpenGame={onOpenGame} />

      {report.phases.map((phase) => {
        const Icon = PHASE_ICON[phase.phase];
        return (
          <Card className={`phase-card phase-card-${phase.phase}`} key={phase.phase}>
            <CardHeader
              icon={<Icon size={18} />}
              title={`${phase.label} analysis`}
              subtitle={`${phase.games} game${phase.games === 1 ? '' : 's'} with moves in this phase · ${phase.allPlayerMoves} replayed player moves · ${phase.moves} engine-graded player moves.`}
            />
            <div className="phase-kpis">
              <div>
                <span>Accuracy</span>
                <strong>{pctText(phase.accuracy)}</strong>
              </div>
              <div>
                <span>Average loss</span>
                <strong>{phase.acpl !== null ? `${(phase.acpl / 100).toFixed(2)} pawns` : '—'}</strong>
              </div>
              <div>
                <span>Estimated Elo</span>
                <strong>{phase.estElo !== null ? Math.round(phase.estElo) : '—'}</strong>
              </div>
              <div>
                <span>Errors</span>
                <strong>{phase.errors.blunders}B · {phase.errors.mistakes}M · {phase.errors.inaccuracies}I</strong>
                <small>Blunders lose more than 2.00 pawns. Mistakes lose more than 1.00 and up to 2.00. Inaccuracies lose more than 0.50 and up to 1.00.</small>
              </div>
            </div>

            <div className="phase-notes">
              <p><strong>Engine says:</strong> {phase.engineNote}</p>
              <p><strong>Practical difficulty:</strong> {phase.practicalNote}</p>
            </div>

            <div className="phase-findings-grid">
              <FindingColumn title="Strengths" tone="positive" items={phase.strengths} onOpenGame={onOpenGame} />
              <FindingColumn title="Weaknesses" tone="negative" items={phase.weaknesses} onOpenGame={onOpenGame} />
            </div>

            <AggressionBlock phase={phase} onOpenGame={onOpenGame} />
            <TacticsBlock phase={phase} onOpenGame={onOpenGame} />
          </Card>
        );
      })}

      <Card className="phase-guide-card">
        <CardHeader
          icon={<Clock size={18} />}
          title="How to read this report"
          subtitle="Every number comes from the selected games and shows its own denominator."
        />
        <div className="phase-guide-grid">
          <div>
            <strong><Check size={14} /> Sample honesty</strong>
            <p>Small samples are leads, not proof. The report shows the analyzed game count and the unanalyzed count. Accuracy, motifs, tactical chances, forcing soundness and conversion use only analyzed moves or games.</p>
          </div>
          <div>
            <strong><TriangleAlert size={14} /> Engine limits</strong>
            <p>Tactical chances depend on the engine’s first-choice move and the stored depth. Calculation depth counts sound forcing sequences of player turns; it does not prove that a player saw a full line.</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
