import { useEffect, useMemo, useRef, useState } from 'react';
import { DIFFICULTIES, type AppSettings, type Difficulty } from '../../types';
import { hrefFor } from '../../app/routes';
import { GAME_PHASES, PHASE_LABEL, analysisMatches, summarizeGameElo } from '../../lib/analysis';
import { buildBlendData, summarizeBlendElo } from '../../lib/blend';
import { loadBuilderConfig } from '../../lib/blendStorage';
import { getMaia } from '../../lib/engine';
import { errorText, isAbort, plural } from '../../lib/labels';
import { runHeldOutValidation, validationPreview, type ValidationProgress, type ValidationResult } from '../../lib/validation';
import { Ask, Bar, Button, Field, Problem, Segmented } from '../../components/ui';
import { useApp } from '../../state/AppContext';
import { mixName, mixPeople } from '../game/opponent';
import { STRENGTH_LABEL } from '../game/strength';
import './settings.css';

export default function AccuracyPage() {
  const { accounts, settings, analysis, updateSettings, startAnalysis, pauseAnalysis, resumeAnalysis, cancelAnalysis } = useApp();
  const games = useMemo(() => accounts.flatMap((a) => a.games), [accounts]);
  const depth = settings.analysisDepth;
  const checked = games.filter((g) => analysisMatches(g.analysis, depth)).length;
  const active = analysis.running || analysis.paused;
  const setDepth = (value: AppSettings['analysisDepth']) => updateSettings({ analysisDepth: value });
  return (
    <div className="page">
      <p><a className="link" href={hrefFor({ page: 'settings' })}>Settings</a></p>
      <h1>Checking games</h1>
      {games.length === 0 ? (
        <p className="section">Once you <a className="link" href={hrefFor({ page: 'players' })}>add a player</a>, the engine checks their games here.</p>
      ) : (
        <>
          <section className="check stack">
            <p className="check-count num"><strong>{checked}</strong>{` of ${plural(games.length, 'game')} checked`}</p>
            <Bar value={checked} max={games.length} label="Games checked" />
            {analysis.current && <p className="muted">{`Now: ${analysis.current}`}</p>}
            {analysis.lastError && <Problem>{`The engine had trouble with a game. ${analysis.lastError}`}</Problem>}
            <div className="row">
              {!active && checked < games.length && <Button look="main" onClick={() => startAnalysis(depth)}>Check the rest</Button>}
              {analysis.running && !analysis.paused && <Button onClick={pauseAnalysis}>Pause</Button>}
              {analysis.paused && <Button look="main" onClick={resumeAnalysis}>Continue</Button>}
              {active && <Button look="bare" onClick={cancelAnalysis}>Stop</Button>}
              <span className="push"><Segmented label="How closely to check" value={depth} disabled={active} onChange={setDepth} options={[{ value: 8, label: 'Fast' }, { value: 10, label: 'Balanced' }, { value: 12, label: 'Deep' }]} /></span>
            </div>
          </section>
          <Strengths />
        </>
      )}
      <PredictionTest />
    </div>
  );
}

function Strengths() {
  const { accounts } = useApp();
  const rows = useMemo(() => accounts.map((account) => ({ account, elo: summarizeGameElo(account.games) })), [accounts]);
  const [only, setOnly] = useState('all');
  const shown = only === 'all' ? rows : rows.filter((row) => row.account.id === only);
  const cell = (value: number | null | undefined, format = (n: number) => String(Math.round(n))) => (value === null || value === undefined ? '?' : format(value));
  return (
    <section className="section">
      <h2>How strong everyone is</h2>
      {rows.length > 3 && <div className="find"><select className="input" aria-label="Which player to show" value={only} onChange={(e) => setOnly(e.target.value)}><option value="all">Everyone</option>{rows.map(({ account }) => <option key={account.id} value={account.id}>{account.displayName}</option>)}</select></div>}
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Player</th><th className="n">Strength</th>{GAME_PHASES.map((p) => <th key={p} className="n">{PHASE_LABEL[p]}</th>)}<th className="n">Accuracy</th><th className="n">Pawns lost a move</th><th className="n">Varies by</th><th className="n">Games</th></tr></thead>
          <tbody>
            {shown.map(({ account, elo }) => (
              <tr key={account.id}>
                <td><strong>{account.displayName}</strong></td>
                <td className="n"><strong>{cell(elo?.elo)}</strong></td>
                {GAME_PHASES.map((p) => <td key={p} className="n">{cell(elo?.phases[p].elo)}</td>)}
                <td className="n">{cell(elo?.accuracy, (n) => `${n.toFixed(0)}%`)}</td>
                <td className="n">{cell(elo?.acpl, (n) => (n / 100).toFixed(2))}</td>
                <td className="n">{cell(elo?.stdev, (n) => `±${Math.round(n)}`)}</td>
                <td className="n">{`${elo?.games ?? 0} of ${account.games.length}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Ask question="How is strength worked out?">
        <p className="prose">For every move, the engine measures how much worse it was than the best one. The average loss in a game becomes a strength with a published curve, 2900 × e^(−loss ÷ 100), rounded to 50 and kept between 400 and 2900. A player’s strength is the plain average over their checked games. The opening is the first 20 half-moves while most pieces are on the board, and the endgame starts once few are left. Compare only games checked equally closely.</p>
      </Ask>
    </section>
  );
}

function PredictionTest() {
  const { accounts, settings } = useApp();
  const config = useMemo(() => loadBuilderConfig(accounts), [accounts]);
  const preview = useMemo(() => validationPreview(accounts, config), [accounts, config]);
  const [positions, setPositions] = useState(24);
  const [difficulty, setDifficulty] = useState<Difficulty>(settings.defaultDifficulty);
  const [progress, setProgress] = useState<ValidationProgress | null>(null);
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const run = async () => {
    const controller = new AbortController();
    running.current = controller;
    setResult(null);
    setError(null);
    setProgress({ done: 0, total: positions, detail: '' });
    try {
      const blend = buildBlendData(accounts, config, { withBook: false });
      setResult(await runHeldOutValidation({ weightedGames: blend.weightedGames, maia: getMaia(), baseElo: summarizeBlendElo(blend)?.elo ?? null, difficulty, maxPositions: positions, signal: controller.signal, onProgress: setProgress }));
    } catch (err) {
      if (!isAbort(err)) setError(errorText(err, 'The test stopped before it finished.'));
    } finally {
      setProgress(null);
    }
  };
  const rows = result ? [['The human model alone', result.maiaTop1, result.maiaTop3, result.maiaLogLoss], ['With their own games mixed in', result.blendTop1, result.blendTop3, result.blendLogLoss]] as const : [];
  return (
    <section className="section">
      <h2>Can it guess their moves?</h2>
      <p className="prose">This hides some of the games in your current mix, then checks how often the opponent would have played the same move as the real person.</p>
      {preview.usableGames < 2 ? (
        <p className="muted">It needs at least two imported games in <a className="link" href={hrefFor({ page: 'mix' })}>your mix</a>.</p>
      ) : (
        <div className="stack guess">
          <p>Testing <strong>{mixName(mixPeople(config, accounts))}</strong>{`: learn from ${plural(preview.trainingGames, 'game')}, guess in ${preview.holdoutGames}.`}</p>
          <div className="row guess-form">
            <Field label="Moves to guess"><select className="input" value={positions} disabled={!!progress} onChange={(e) => setPositions(Number(e.target.value))}>{[12, 24, 48, 72].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
            <Field label="Strength"><select className="input" value={difficulty} disabled={!!progress} onChange={(e) => setDifficulty(Number(e.target.value) as Difficulty)}>{DIFFICULTIES.map((d) => <option key={d} value={d}>{STRENGTH_LABEL[d]}</option>)}</select></Field>
            {progress ? <Button onClick={() => running.current?.abort()}>Stop</Button> : <Button look="main" onClick={() => void run()}>Run the test</Button>}
          </div>
          {progress && <Bar value={progress.done} max={progress.total} label="Test progress" />}
          {error && <Problem>{error}</Problem>}
          {result && (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Guessing with</th><th className="n">Same move</th><th className="n">In its top three</th><th className="n">Log loss (lower is better)</th></tr></thead>
                  <tbody>{rows.map(([name, top1, top3, loss]) => <tr key={name}><td>{name}</td><td className="n"><strong>{top1.toFixed(0)}%</strong></td><td className="n">{top3.toFixed(0)}%</td><td className="n">{loss.toFixed(2)}</td></tr>)}</tbody>
                </table>
              </div>
              <p className="muted small prose">{`From ${plural(result.positions, 'move')} at strength ${result.maiaElo}; ${result.bookCoverage} had come up in the games it learned from. ${result.note}`}</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
