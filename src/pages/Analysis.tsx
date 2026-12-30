import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Gauge,
  LoaderCircle,
  Pause,
  Play,
  ShieldCheck,
  Square,
  Target,
  TriangleAlert,
} from 'lucide-react';
import {
  DIFFICULTIES,
  TIME_CLASSES,
  type Difficulty,
  type TimeClass,
} from '../types';
import { useApp } from '../state/AppContext';
import { GAME_PHASES, PHASE_LABEL, analysisMatches, summarizeGameElo } from '../lib/analysis';
import { buildBlendData, summarizeBlendElo } from '../lib/blend';
import { loadBuilderConfig } from '../lib/blendStorage';
import { getLegend } from '../data/legends';
import { getMaia } from '../lib/engine';
import { runHeldOutValidation, validationPreview, type ValidationProgress, type ValidationResult } from '../lib/validation';
import { formatDifficulty } from '../lib/bot';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Notice,
  ProgressBar,
  Stat,
} from '../components/ui';
import { FilterBar, FilterSelect } from '../components/Filters';

const DEPTH_INFO: Record<number, string> = {
  8: 'Fast — about 1–3 seconds per game on a typical laptop. Good for imports of hundreds of games.',
  10: 'Balanced — slower than depth 8 and somewhat more precise move grading.',
  12: 'Deep — can take several times longer per game. Use for smaller samples when accuracy matters most.',
};

function formatLogLoss(v: number): string {
  return v.toFixed(3);
}

export function Analysis() {
  const { accounts, settings, analysis, startAnalysis, pauseAnalysis, resumeAnalysis, cancelAnalysis, updateSettings } =
    useApp();
  const [depth, setDepth] = useState<number>(settings.analysisDepth);
  const [tableAccount, setTableAccount] = useState('all');
  useEffect(() => {
    if (!analysis.running && !analysis.paused) setDepth(settings.analysisDepth);
  }, [settings.analysisDepth]);

  const allGames = useMemo(() => accounts.flatMap((a) => a.games), [accounts]);
  const analyzedAny = allGames.filter((g) => g.analysis?.summary[g.playerColor]?.moves).length;
  const completedAtDepth = allGames.filter((g) => analysisMatches(g.analysis, depth)).length;
  const pendingAtDepth = allGames.length - completedAtDepth;
  const overall = useMemo(() => summarizeGameElo(allGames), [allGames]);
  const depthSet = useMemo(() => [...new Set(allGames.filter((g) => g.analysis).map((g) => g.analysis!.depth))].sort((a, b) => a - b), [allGames]);
  const perAccount = useMemo(
    () =>
      accounts.map((acc) => ({
        account: acc,
        elo: summarizeGameElo(acc.games),
        analyzed: acc.games.filter((g) => g.analysis?.summary[g.playerColor]?.moves).length,
      })),
    [accounts],
  );

  const tableRows = tableAccount === 'all' ? perAccount : perAccount.filter((row) => row.account.id === tableAccount);

  const progressPct = analysis.total > 0 ? (analysis.done / analysis.total) * 100 : 0;
  const pausing = analysis.running && analysis.paused;

  /* ------------------------------ Held-out test ----------------------------- */
  const config = useMemo(() => loadBuilderConfig(accounts), [accounts]);
  const blend = useMemo(() => buildBlendData(accounts, config, { withBook: false }), [accounts, config]);
  const blendElo = useMemo(() => summarizeBlendElo(blend), [blend]);
  const preview = useMemo(() => validationPreview(accounts, config), [accounts, config]);
  const [testPositions, setTestPositions] = useState(24);
  const [testDifficulty, setTestDifficulty] = useState<Difficulty>(settings.defaultDifficulty);
  const [testRunning, setTestRunning] = useState(false);
  const [testProgress, setTestProgress] = useState<ValidationProgress | null>(null);
  const [testResult, setTestResult] = useState<ValidationResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const selectedTcs = TIME_CLASSES.filter((tc: TimeClass) => (config.tcInfluence[tc] ?? 0) > 0).map((tc) => tc);
  const selectedNames = [
    ...config.accounts.map((a) => accounts.find((acc) => acc.id === a.accountId)?.displayName),
    ...(config.legends ?? []).map((l) => getLegend(l.legendId)?.name),
  ]
    .filter(Boolean)
    .join(' + ');

  const runTest = async () => {
    if (testRunning) return;
    setTestRunning(true);
    setTestError(null);
    setTestResult(null);
    setTestProgress({ done: 0, total: testPositions, detail: 'Starting Maia-3 worker…' });
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const result = await runHeldOutValidation({
        weightedGames: blend.weightedGames,
        maia: getMaia(),
        baseElo: blendElo?.elo ?? null,
        difficulty: testDifficulty,
        maxPositions: testPositions,
        signal: controller.signal,
        onProgress: setTestProgress,
      });
      setTestResult(result);
    } catch (err) {
      if ((err as Error).name === 'AbortError') setTestError('Held-out test cancelled.');
      else setTestError((err as Error).message || 'The held-out test failed.');
    } finally {
      setTestRunning(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="page page-analysis">
      <div className="page-header">
        <div>
          <div className="eyebrow">Background analysis</div>
          <h1 className="page-title">Accuracy &amp; Elo</h1>
          <p className="page-subtitle">
            Stockfish 19 grades every imported game in a Web Worker. Estimated Elo comes only from move quality, and a held-out test measures how well the blend predicts real held-out moves.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone={analysis.running ? 'green' : pendingAtDepth > 0 ? 'amber' : allGames.length ? 'green' : 'neutral'}>
            {analysis.running ? 'Analysis running' : pendingAtDepth > 0 ? `${pendingAtDepth} games pending` : allGames.length ? 'All games analyzed' : 'No games yet'}
          </Badge>
        </div>
      </div>

      <Card className="analysis-run-card">
        <CardHeader
          icon={<Activity size={18} />}
          title="Stockfish game analysis"
          subtitle="Each position is evaluated at the chosen depth, in a local Web Worker. Progress is saved after every game."
          action={
            <div className="analysis-controls">
              <label className="field field-inline">
                <span>Depth</span>
                <select value={depth} onChange={(e) => setDepth(Number(e.target.value))} disabled={analysis.running || analysis.paused}>
                  <option value={8}>8 · Fast</option>
                  <option value={10}>10 · Balanced</option>
                  <option value={12}>12 · Deep</option>
                </select>
              </label>
              {!analysis.running && !analysis.paused && (
                <Button variant="primary" onClick={() => { updateSettings({ analysisDepth: depth as 8 | 10 | 12 }); startAnalysis(depth); }} disabled={!accounts.length || pendingAtDepth === 0}>
                  <Play size={16} /> {pendingAtDepth === 0 && completedAtDepth > 0 ? 'Re-analyze' : 'Analyze all games'}
                </Button>
              )}
              {analysis.running && !analysis.paused && (
                <Button variant="secondary" onClick={pauseAnalysis} title="Finish the current game, then pause">
                  <Pause size={16} /> Pause
                </Button>
              )}
              {(analysis.paused || pausing) && (
                <Button variant="primary" onClick={resumeAnalysis}>
                  <Play size={16} /> {pausing ? 'Resuming…' : 'Resume'}
                </Button>
              )}
              {(analysis.running || analysis.paused) && (
                <Button variant="ghost" onClick={cancelAnalysis} title="Stop and clear the pending queue. Finished games stay saved.">
                  <Square size={15} /> Cancel
                </Button>
              )}
            </div>
          }
        />
        <div className="analysis-body">
          <div className="analysis-status-row">
            <div className="analysis-status-main">
              <div className="analysis-big">
                {completedAtDepth}
                <span>/ {allGames.length || 0} games at depth {depth}</span>
              </div>
              <p className="analysis-status-detail">
                {analysis.running
                  ? pausing
                    ? `Pausing after the current game${analysis.current ? `: ${analysis.current}` : ''}…`
                    : analysis.current
                      ? `Analyzing: ${analysis.current}`
                      : analysis.total > 0
                        ? `${analysis.done} of ${analysis.total} games finished in this run`
                        : 'Preparing engine…'
                  : analysis.paused
                    ? `Paused with ${analysis.total - analysis.done} queued game${analysis.total - analysis.done === 1 ? '' : 's'}. Resume continues where it stopped.`
                    : pendingAtDepth > 0
                      ? `${pendingAtDepth} game${pendingAtDepth === 1 ? '' : 's'} still need depth-${depth} analysis.`
                      : allGames.length
                        ? 'Every imported game has a matching or deeper analysis.'
                        : 'Import games on the Players page to begin.'}
              </p>
            </div>
            <div className="analysis-progress-block">
              <div className="analysis-progress-head">
                <span>{analysis.running || analysis.paused ? 'Current run' : 'Completion at current depth'}</span>
                <strong>{analysis.running || analysis.paused ? `${Math.round(progressPct)}%` : `${allGames.length ? Math.round((completedAtDepth / allGames.length) * 100) : 0}%`}</strong>
              </div>
              <ProgressBar
                value={analysis.running || analysis.paused ? analysis.done : completedAtDepth}
                max={Math.max(1, analysis.running || analysis.paused ? analysis.total : allGames.length)}
                height={10}
              />
              <div className="analysis-engine-line">
                <span><i className="pulse-dot" /> Stockfish 19 Lite, local WASM</span>
                <span>{DEPTH_INFO[depth]}</span>
              </div>
            </div>
          </div>
          {analysis.lastError && (
            <Notice tone={analysis.errors >= 2 ? 'error' : 'warn'} icon={<TriangleAlert size={16} />}>
              <strong>Engine message{analysis.errors > 1 ? ` (${analysis.errors} errors this run)` : ''}:</strong> {analysis.lastError}
            </Notice>
          )}
        </div>
      </Card>

      <div className="analysis-two-col">
        <Card className="elo-card">
          <CardHeader
            icon={<Gauge size={18} />}
            title="Estimated Elo from move quality"
            subtitle="Average each game's engine-derived performance equally. Moves are split into opening, middlegame and endgame. Chess.com, Lichess, opponent ratings and dates are never used."
          />
          {!overall ? (
            <EmptyState icon={<Gauge size={24} />} title="No analyzed games yet" compact>
              Start the background analysis above. The estimate appears once at least one game has been graded by Stockfish.
            </EmptyState>
          ) : (
            <>
              <div className="elo-hero">
                <div className="elo-hero-value">
                  <span>Estimated performance</span>
                  <strong>{Math.round(overall.elo)}</strong>
                  <small>game-average Elo estimate · {overall.games} analyzed game{overall.games === 1 ? '' : 's'}</small>
                </div>
                <div className="elo-hero-stats">
                  <div><span>Mean accuracy</span><strong>{overall.accuracy.toFixed(1)}%</strong></div>
                  <div><span>Average ACPL</span><strong>{overall.acpl.toFixed(1)} cp</strong></div>
                  <div><span>Game-to-game spread</span><strong>±{Math.round(overall.stdev)} Elo</strong></div>
                  <div><span>Avg. player moves / game</span><strong>{overall.avgMoves.toFixed(1)}</strong></div>
                </div>
              </div>
              <div className="phase-elo-grid">
                {GAME_PHASES.map((phase) => {
                  const data = overall.phases[phase];
                  return (
                    <div className="phase-elo-item" key={phase}>
                      <span>{PHASE_LABEL[phase]} Elo</span>
                      <strong>{data.elo !== null ? Math.round(data.elo) : '—'}</strong>
                      <small>
                        {data.elo !== null && data.accuracy !== null && data.acpl !== null
                          ? `${data.moves} moves · ${data.games} game${data.games === 1 ? '' : 's'} · ${data.accuracy.toFixed(1)}% acc · ${data.acpl.toFixed(1)} cp`
                          : 'No analyzed moves in this phase yet'}
                      </small>
                    </div>
                  );
                })}
              </div>
              {analyzedAny < allGames.length && (
                <Notice tone="warn" icon={<TriangleAlert size={16} />}>
                  <strong>Partial sample:</strong> {analyzedAny} of {allGames.length} games are analyzed. This estimate will change as the remaining games finish; it is not yet the all-games average.
                </Notice>
              )}
              {perAccount.length > 0 && (
                <FilterBar
                  count={`${tableRows.length} of ${perAccount.length} accounts`}
                  onReset={tableAccount !== 'all' ? () => setTableAccount('all') : undefined}
                >
                  <FilterSelect
                    value={tableAccount}
                    onChange={setTableAccount}
                    options={[
                      { value: 'all', label: 'All accounts' },
                      ...perAccount.map(({ account }) => ({ value: account.id, label: account.displayName })),
                    ]}
                    ariaLabel="Filter by account"
                  />
                </FilterBar>
              )}
              <div className="table-wrap">
                <table className="data-table elo-table">
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th className="num">Games analyzed</th>
                      <th className="num">Est. Elo</th>
                      <th className="num">Opening</th>
                      <th className="num">Middlegame</th>
                      <th className="num">Endgame</th>
                      <th className="num">Accuracy</th>
                      <th className="num">ACPL</th>
                      <th className="num">Spread</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.map(({ account, elo, analyzed }) => (
                      <tr key={account.id}>
                        <td><strong>{account.displayName}</strong></td>
                        <td className="num">{analyzed} / {account.games.length}</td>
                        <td className="num">{elo ? Math.round(elo.elo) : '—'}</td>
                        {GAME_PHASES.map((phase) => (
                          <td className="num" key={phase}>
                            {elo && elo.phases[phase].elo !== null ? Math.round(elo.phases[phase].elo!) : '—'}
                          </td>
                        ))}
                        <td className="num">{elo ? `${elo.accuracy.toFixed(1)}%` : '—'}</td>
                        <td className="num">{elo ? `${elo.acpl.toFixed(1)} cp` : '—'}</td>
                        <td className="num">{elo ? `±${Math.round(elo.stdev)}` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="method-note">
                <strong>Method.</strong> Every player move gets a centipawn loss: the Stockfish evaluation before the move minus the evaluation after it from the mover&apos;s view, floored at 0 and capped at 1,000 cp. A game&apos;s ACPL is the mean over that player&apos;s moves. Per-game estimate = 2900 × e^(−ACPL / 100), rounded to the nearest 50 and clamped to 400–2900 (published curve: mouseslip.com/methodology). The account estimate is the arithmetic mean of per-game estimates. Opening Elo uses moves before ply 20 with at least 26 non-pawn material points; endgame Elo uses moves from ply 24 with 13 or fewer; other moves are middlegame. Forced mates use ±10,000 cp. Analysis depth affects ACPL, so compare estimates made at the same depth. {depthSet.length > 0 ? `Depths present in stored analyses: ${depthSet.join(', ')}.` : ''}
              </p>
            </>
          )}
        </Card>

        <Card className="validation-card">
          <CardHeader
            icon={<FlaskConical size={18} />}
            title="Held-out move prediction test"
            subtitle="Train on 80% of selected games, then score real Maia-3 and the history+Maia blend on player moves from the other 20%."
          />
          {preview.usableGames < 2 ? (
            <EmptyState icon={<FlaskConical size={24} />} title="Not enough games yet" compact>
              The test needs at least two selected games with six or more moves. {accounts.length ? 'Import more games or add accounts to the blend on the Players page.' : 'Import games first.'}
            </EmptyState>
          ) : (
            <>
              <div className="validation-setup">
                <div className="validation-selection">
                  <div>
                    <span>Selected blend</span>
                    <strong>{selectedNames || 'No blend selected'}</strong>
                  </div>
                  <div>
                    <span>Time controls</span>
                    <strong>{selectedTcs.join(', ') || 'None'}</strong>
                  </div>
                  <div>
                    <span>Deterministic split</span>
                    <strong>{preview.trainingGames} train · {preview.holdoutGames} held out</strong>
                  </div>
                  <div>
                    <span>Maia rating input</span>
                    <strong>{blendElo ? `${Math.round(blendElo.elo)} base (${formatDifficulty(testDifficulty)} → ${Math.min(2600, Math.max(600, Math.round(blendElo.elo + testDifficulty)))})` : `1500 baseline (${formatDifficulty(testDifficulty)})`}</strong>
                  </div>
                </div>
                <div className="validation-controls">
                  <label className="field field-inline">
                    <span>Positions</span>
                    <select value={testPositions} onChange={(e) => setTestPositions(Number(e.target.value))} disabled={testRunning}>
                      <option value={12}>12</option>
                      <option value={24}>24</option>
                      <option value={48}>48</option>
                      <option value={72}>72</option>
                    </select>
                  </label>
                  <label className="field field-inline">
                    <span>Difficulty</span>
                    <select value={testDifficulty} onChange={(e) => setTestDifficulty(Number(e.target.value) as Difficulty)} disabled={testRunning}>
                      {DIFFICULTIES.map((d) => (
                        <option key={d} value={d}>{formatDifficulty(d)} Elo</option>
                      ))}
                    </select>
                  </label>
                  {testRunning ? (
                    <Button variant="ghost" onClick={() => abortRef.current?.abort()}>
                      <Square size={15} /> Cancel test
                    </Button>
                  ) : (
                    <Button variant="primary" onClick={() => void runTest()} disabled={!selectedNames}>
                      <FlaskConical size={16} /> Run held-out test
                    </Button>
                  )}
                </div>
              </div>

              {testRunning && testProgress && (
                <div className="validation-progress">
                  <div className="analysis-progress-head">
                    <span><LoaderCircle size={14} className="spin" /> {testProgress.detail || 'Scoring positions…'}</span>
                    <strong>{testProgress.done} / {testProgress.total}</strong>
                  </div>
                  <ProgressBar value={testProgress.done} max={Math.max(1, testProgress.total)} height={8} />
                  <p className="validation-loading-note">The first run loads Maia-3 5M (about 11 MB) and ONNX Runtime (about 15 MB) into browser storage. Later runs start much faster.</p>
                </div>
              )}

              {testError && (
                <Notice tone="error" icon={<TriangleAlert size={16} />}>
                  <strong>Test could not finish:</strong> {testError}
                </Notice>
              )}

              {testResult && (
                <div className="validation-results">
                  <div className="validation-headline">
                    <CheckCircle2 size={18} />
                    <div>
                      <strong>{testResult.positions} held-out positions scored</strong>
                      <span>from {testResult.holdoutGames} held-out game{testResult.holdoutGames === 1 ? '' : 's'} · trained on {testResult.trainingGames} game{testResult.trainingGames === 1 ? '' : 's'} · Maia at Elo {testResult.maiaElo} · top-3 means the actual move is in the model&apos;s top three legal moves</span>
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table className="data-table validation-table">
                      <thead>
                        <tr>
                          <th>Predictor</th>
                          <th className="num">Top-1</th>
                          <th className="num">Top-3</th>
                          <th className="num">Log loss ↓</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td><strong>Maia-3 5M</strong><span className="cell-sub">raw policy, conditioned on the blend Elo input</span></td>
                          <td className="num">{testResult.maiaTop1.toFixed(1)}%</td>
                          <td className="num">{testResult.maiaTop3.toFixed(1)}%</td>
                          <td className="num">{formatLogLoss(testResult.maiaLogLoss)}</td>
                        </tr>
                        <tr>
                          <td><strong>History book + Maia-3</strong><span className="cell-sub">training-game book mixed into Maia policy (±0 quality filter)</span></td>
                          <td className="num"><span className={testResult.blendTop1 >= testResult.maiaTop1 ? 'delta-up' : 'delta-down'}>{testResult.blendTop1.toFixed(1)}%</span></td>
                          <td className="num"><span className={testResult.blendTop3 >= testResult.maiaTop3 ? 'delta-up' : 'delta-down'}>{testResult.blendTop3.toFixed(1)}%</span></td>
                          <td className="num">{formatLogLoss(testResult.blendLogLoss)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div className="validation-kpis">
                    <Stat label="Book coverage" value={`${testResult.positions ? Math.round((testResult.bookCoverage / testResult.positions) * 100) : 0}%`} hint={`${testResult.bookCoverage} of ${testResult.positions} actual moves appeared in the training book at that exact position`} icon={<BookOpen size={16} />} />
                    <Stat label="Maia Elo input" value={testResult.maiaElo} hint={testResult.usedBaselineElo ? 'baseline 1500 used — no analyzed base Elo yet' : `blend base ${Math.round(testResult.baseElo)} ${formatDifficulty(testDifficulty)}`} icon={<Cpu size={16} />} />
                    <Stat label="Test scope" value="Move prediction only" hint="No Stockfish quality filter, to isolate book + Maia prediction accuracy." icon={<Target size={16} />} />
                  </div>
                  <p className="method-note">
                    <ShieldCheck size={14} /> {testResult.note} Held-out games are chosen by deterministic hash order from the selected games, so the split is repeatable. Book positions come only from training games. The test samples player moves across the full game, including openings; log loss uses the probability assigned to the actual move with a 1e-9 floor. Small samples (12–72 positions) are noisy; increase positions or import more games before treating a difference as real.
                  </p>
                </div>
              )}
              {!testResult && !testRunning && !testError && (
                <div className="validation-placeholder">
                  <p>
                    This runs the real Maia-3 5M model in your browser. It uses the blend selected on the Players page{blendElo ? ` (estimated base Elo ${Math.round(blendElo.elo)})` : ' (no analyzed Elo yet, so Maia uses the 1500 baseline)'}. Stockfish quality filtering is deliberately left out so the score reflects move prediction, not search strength. {selectedTcs.length === 0 ? 'Some selected accounts may have zero influence on the result.' : ''}
                  </p>
                </div>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
