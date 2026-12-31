import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  LoaderCircle,
  Repeat,
  Shield,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  TriangleAlert,
  Users,
} from 'lucide-react';
import type { ArchetypeId } from '../lib/archetypes';
import type { WrappedFilters, WrappedReport, WrappedTimeControl } from '../lib/wrapped';
import { formatDate, formatEval } from '../lib/chess';
import { Avatar, Badge, Button, Modal, ProgressBar } from './ui';
import talPortrait from '../assets/legends/mikhail-tal.jpg';
import karpovPortrait from '../assets/legends/anatoly-karpov.jpg';
import fischerPortrait from '../assets/legends/bobby-fischer.jpg';
import petrosianPortrait from '../assets/legends/tigran-petrosian.jpg';
import capablancaPortrait from '../assets/legends/jose-raoul-capablanca.jpg';
import morphyPortrait from '../assets/legends/paul-morphy.jpg';

const TOTAL_SLIDES = 8;

const TIME_CONTROL_OPTIONS: { value: WrappedTimeControl; label: string }[] = [
  { value: 'all', label: 'All time controls' },
  { value: 'bullet', label: 'Bullet' },
  { value: 'blitz', label: 'Blitz' },
  { value: 'rapid', label: 'Rapid' },
];

const GAME_LIMIT_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'All games' },
  { value: 10, label: 'Last 10 games' },
  { value: 25, label: 'Last 25 games' },
  { value: 50, label: 'Last 50 games' },
  { value: 100, label: 'Last 100 games' },
];

/** Draft Wrapped filters in the setup step. Empty strings mean "not chosen yet". */
export interface WrappedDraftFilters {
  timeControl: WrappedTimeControl | '';
  gameLimit: string;
}

export const EMPTY_WRAPPED_DRAFT: WrappedDraftFilters = { timeControl: '', gameLimit: '' };

/** Convert a complete draft to Wrapped filters. Returns null when a parameter is not set. */
export function wrappedFiltersFromDraft(draft: WrappedDraftFilters): WrappedFilters | null {
  if (!draft.timeControl || !draft.gameLimit) return null;
  return {
    timeControl: draft.timeControl,
    gameLimit: draft.gameLimit === 'all' ? null : Number(draft.gameLimit),
  };
}

const ARCHETYPE_ICON: Record<ArchetypeId, ReactNode> = {
  aggressor: <Swords size={20} />,
  boa: <Repeat size={20} />,
  universal: <Sparkles size={20} />,
  'iron-wall': <Shield size={20} />,
  endgame: <Target size={20} />,
  romantic: <Sparkles size={20} />,
};

/** Historical model player that each archetype resembles. */
const LEGEND_PORTRAIT: Record<ArchetypeId, string> = {
  aggressor: talPortrait,
  boa: karpovPortrait,
  universal: fischerPortrait,
  'iron-wall': petrosianPortrait,
  endgame: capablancaPortrait,
  romantic: morphyPortrait,
};

export interface WrappedProgress {
  total: number;
  analyzed: number;
  running: boolean;
  paused: boolean;
  current: string;
  error: string | null;
  depth: number;
  onRun: () => void;
}

function pawnText(cp: number): string {
  if (cp >= 9000) return 'a forced mate';
  const pawns = cp / 100;
  return `${pawns >= 10 ? Math.round(pawns) : pawns.toFixed(1).replace(/\.0$/, '')} pawns`;
}

function dateRangeText(report: WrappedReport): string {
  if (report.firstDate && report.lastDate) return `${formatDate(report.firstDate)} – ${formatDate(report.lastDate)}`;
  if (report.firstDate) return formatDate(report.firstDate);
  return 'Date range unknown';
}

function EmptyChapter({ text }: { text: string }) {
  return (
    <div className="wrapped-empty">
      <TriangleAlert size={20} />
      <p>{text}</p>
    </div>
  );
}

export function ChessWrapped({
  open,
  report,
  onClose,
  progress,
  filters,
  onFiltersChange,
  onGenerate,
}: {
  open: boolean;
  report: WrappedReport | null;
  onClose: () => void;
  progress: WrappedProgress | null;
  filters: WrappedDraftFilters;
  onFiltersChange: (filters: WrappedDraftFilters) => void;
  onGenerate: () => void;
}) {
  const [slide, setSlide] = useState(0);
  const emptySample = report?.gameCount === 0;
  const canNavigate = open && report !== null && !emptySample;

  useEffect(() => {
    if (open) setSlide(0);
  }, [open, report?.playerName, filters.timeControl, filters.gameLimit]);

  useEffect(() => {
    if (!canNavigate) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setSlide((s) => Math.min(TOTAL_SLIDES - 1, s + 1));
      if (e.key === 'ArrowLeft') setSlide((s) => Math.max(0, s - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canNavigate]);

  const isLast = slide === TOTAL_SLIDES - 1;
  const pending = progress ? Math.max(0, progress.total - progress.analyzed) : 0;
  const canGenerate = wrappedFiltersFromDraft(filters) !== null;

  let body: ReactNode = null;
  let theme = 'cover';
  if (report) switch (slide) {
    case 0: {
      theme = 'cover';
      body = emptySample ? (
        <>
          <span className="wrapped-kicker"><Sparkles size={14} /> Chess Wrapped</span>
          <h3>No games match these Wrapped filters</h3>
          <p className="wrapped-body">
            Choose more games or another time control. The Wrapped filters work inside the current Insights filter.
          </p>
        </>
      ) : (
        <>
          <span className="wrapped-kicker"><Sparkles size={14} /> Chess Wrapped</span>
          <Avatar name={report.playerName} size={68} />
          <h3 className="wrapped-cover-name">{report.playerName}</h3>
          <p className="wrapped-cover-sub">
            {report.gameCount} game{report.gameCount === 1 ? '' : 's'} · {dateRangeText(report)}
          </p>
          <div className="wrapped-cover-stats">
            <span><strong>{report.wins}</strong>Wins</span>
            <span><strong>{report.draws}</strong>Draws</span>
            <span><strong>{report.losses}</strong>Losses</span>
            <span><strong>{Math.round(report.scorePct)}%</strong>Score</span>
          </div>
          <p className="wrapped-body wrapped-cover-line">
            Your chess story in seven chapters: style, identity, comebacks, upsets, rivals, mistakes and a performance
            score built from this sample.
          </p>
          {report.gameCount < 5 && (
            <p className="wrapped-note"><TriangleAlert size={13} /> Small sample: {report.gameCount} game{report.gameCount === 1 ? '' : 's'}. Treat these chapters as a first look.</p>
          )}
        </>
      );
      break;
    }
    case 1: {
      theme = 'personality';
      const personality = report.personality;
      const a = personality.archetype;
      body = (
        <>
          <span className="wrapped-kicker"><Sparkles size={14} /> Chapter 1 · Chess personality</span>
          <div className="wrapped-legend">
            <figure className="wrapped-legend-photo">
              <img src={LEGEND_PORTRAIT[a.id]} alt={`Portrait of ${a.legend}`} loading="lazy" />
              <figcaption>{a.legend} · {a.legendYears}</figcaption>
            </figure>
            <div className="wrapped-legend-info">
              <div className="wrapped-archetype-head">
                <div className="wrapped-icon">{ARCHETYPE_ICON[a.id]}</div>
                <div>
                  <h3>{a.name}</h3>
                  <p className="wrapped-tagline">{a.tagline}</p>
                </div>
              </div>
              <p className="wrapped-legend-caption">
                Your style in this sample is closest to <strong>{a.legend}</strong> ({a.legendYears}), the model player for this style. It is a best fit, not a direct comparison.
              </p>
              <div className="wrapped-chip-row">
                <Badge tone="purple">Model: {a.legend}</Badge>
                {a.traits.map((trait) => (
                  <span className="wrapped-chip" key={trait}>{trait}</span>
                ))}
              </div>
            </div>
          </div>
          <p className="wrapped-body">{a.description}</p>
          <ul className="wrapped-evidence" aria-label="Why this archetype">
            {personality.evidence.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          {personality.sampleNote && (
            <p className="wrapped-note"><TriangleAlert size={13} /> {personality.sampleNote}</p>
          )}
        </>
      );
      break;
    }
    case 2: {
      theme = 'identity';
      body = (
        <>
          <span className="wrapped-kicker"><Sparkles size={14} /> Chapter 2 · Chess identity</span>
          <h3>{report.identity.title}</h3>
          <p className="wrapped-body">{report.identity.summary}</p>
          <div className="wrapped-chip-row">
            {report.identity.traits.map((trait) => (
              <span className="wrapped-chip" key={trait}>{trait}</span>
            ))}
          </div>
        </>
      );
      break;
    }
    case 3: {
      theme = 'comeback';
      const c = report.comeback;
      body = (
        <>
          <span className="wrapped-kicker"><TrendingUp size={14} /> Chapter 3 · Greatest comeback</span>
          {c ? (
            <>
              <h3>From the brink to {c.result === 'win' ? 'victory' : 'a draw'}</h3>
              <p className="wrapped-body">
                Against <strong>{c.opponent}</strong>, you were <strong>{pawnText(c.deficitCp)} down</strong> at one
                point ({formatEval(-c.deficitCp)} from your side) — and still {c.result === 'win' ? 'won the game' : 'saved a draw'}.
              </p>
              <div className="wrapped-fact-grid">
                <div><span>Deficit</span><strong>{pawnText(c.deficitCp)}</strong></div>
                <div><span>Result</span><strong>{c.result === 'win' ? 'Win' : 'Draw'}</strong></div>
                <div><span>Opening</span><strong>{c.opening}</strong></div>
                <div><span>Date</span><strong>{formatDate(c.date || 0)}</strong></div>
              </div>
            </>
          ) : (
            <EmptyChapter text="No comeback from a losing position of 1.5 pawns or more is in this sample yet. Analyze more games to find one." />
          )}
        </>
      );
      break;
    }
    case 4: {
      theme = 'upset';
      const u = report.upset;
      body = (
        <>
          <span className="wrapped-kicker"><Swords size={14} /> Chapter 4 · Biggest upset</span>
          {u ? (
            <>
              <h3>You took down a higher-rated opponent</h3>
              <p className="wrapped-body">
                You beat <strong>{u.opponent}</strong> (rated {u.opponentRating}) while you were rated {u.playerRating}.
                The opponent was <strong>{u.ratingGap} points</strong> higher rated.
              </p>
              <div className="wrapped-fact-grid">
                <div><span>Rating gap</span><strong>+{u.ratingGap}</strong></div>
                <div><span>Your rating</span><strong>{u.playerRating}</strong></div>
                <div><span>Opponent rating</span><strong>{u.opponentRating}</strong></div>
                <div><span>Opening</span><strong>{u.opening}</strong></div>
              </div>
              <p className="wrapped-small">Played {formatDate(u.date || 0)}.</p>
            </>
          ) : (
            <EmptyChapter text="No win against a higher-rated opponent is in this sample with ratings on both players." />
          )}
        </>
      );
      break;
    }
    case 5: {
      theme = 'nemesis';
      const n = report.nemesis;
      body = (
        <>
          <span className="wrapped-kicker"><Crosshair size={14} /> Chapter 5 · Your nemesis</span>
          {n.opponent || n.opening ? (
            <>
              <h3>
                {n.opponent
                  ? `${n.opponent.opponent} gives you the most trouble`
                  : `${n.opening!.name} gives you the most trouble`}
              </h3>
              {n.opponent && (
                <p className="wrapped-body">
                  Across {n.opponent.games} game{n.opponent.games === 1 ? '' : 's'} against{' '}
                  <strong>{n.opponent.opponent}</strong> you scored <strong>{Math.round(n.opponent.scorePct)}%</strong>{' '}
                  ({n.opponent.wins}W {n.opponent.draws}D {n.opponent.losses}L).
                </p>
              )}
              {n.opponent && n.opponent.openings.length > 0 && (
                <div className="wrapped-chiplist">
                  <span className="wrapped-mini-label">Openings they use against you</span>
                  {n.opponent.openings.map((o) => (
                    <span className="wrapped-chip" key={o.name}>
                      {o.name} · {o.games} game{o.games === 1 ? '' : 's'} · {Math.round(o.scorePct)}%
                    </span>
                  ))}
                </div>
              )}
              {n.opening && (
                <div className="wrapped-callout">
                  <span className="wrapped-mini-label">Lowest-scoring opening in this sample</span>
                  <strong>{n.opening.name}{n.opening.eco ? ` (${n.opening.eco})` : ''}</strong>
                  <p>
                    With {n.opening.color === 'w' ? 'White' : 'Black'}: {n.opening.games} game{n.opening.games === 1 ? '' : 's'},{' '}
                    {n.opening.wins}W {n.opening.draws}D {n.opening.losses}L · score {Math.round(n.opening.scorePct)}%.
                  </p>
                  {n.opening.games < 5 && (
                    <p className="wrapped-small">Small sample: {n.opening.games} game{n.opening.games === 1 ? '' : 's'}. This is a lead, not proof that the opening causes the losses.</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <EmptyChapter text="No repeated opponent or opening in this sample has scored you below 50%, so a nemesis cannot be named." />
          )}
        </>
      );
      break;
    }
    case 6: {
      theme = 'mistake';
      const m = report.mistake;
      body = (
        <>
          <span className="wrapped-kicker"><TriangleAlert size={14} /> Chapter 6 · Most expensive mistake</span>
          {m ? (
            <>
              <h3>
                <span className="wrapped-move">{m.moveLabel}</span>{' '}
                {m.cls === 'blunder' ? 'was your costliest blunder' : 'was your costliest move'}
              </h3>
              <p className="wrapped-body">
                In the {m.opening} against <strong>{m.opponent}</strong>, Stockfish’s evaluation for you fell from{' '}
                <strong>{formatEval(m.evalBefore)}</strong> to <strong>{formatEval(m.evalAfter)}</strong>. The move cost about{' '}
                <strong>{m.cpl >= 1000 ? '10 or more pawns of value' : pawnText(m.cpl)}</strong>. Replay the game and find the
                better move.
              </p>
              <div className="wrapped-fact-grid">
                <div><span>Cost</span><strong>{(m.cpl / 100).toFixed(1)} pawns</strong></div>
                <div><span>Evaluation</span><strong>{formatEval(m.evalBefore)} → {formatEval(m.evalAfter)}</strong></div>
                <div><span>Game result</span><strong>{m.result === 'win' ? 'Win' : m.result === 'draw' ? 'Draw' : 'Loss'}</strong></div>
                <div><span>Date</span><strong>{formatDate(m.date || 0)}</strong></div>
              </div>
            </>
          ) : (
            <EmptyChapter text="No analyzed blunder or costly move is in this sample yet. Run engine analysis to reveal your most expensive move." />
          )}
        </>
      );
      break;
    }
    default: {
      theme = 'performance';
      const p = report.performance;
      body = (
        <>
          <span className="wrapped-kicker"><Activity size={14} /> Chapter 7 · Performance score</span>
          <div className="wrapped-score-row">
            <div
              className="wrapped-score-ring"
              style={{ ['--wrapped-score' as keyof CSSProperties]: `${p.score}%` } as CSSProperties}
              role="img"
              aria-label={`Performance score ${p.score} out of 100`}
            >
              <div>
                <strong>{p.score}</strong>
                <span>/ 100</span>
              </div>
            </div>
            <div className="wrapped-score-text">
              <Badge tone="green">{p.grade} · {p.title}</Badge>
              <p className="wrapped-body">{p.summary}</p>
            </div>
          </div>

          <div className="wrapped-accuracy-pair">
            {[p.white, p.black].map((split) => (
              <div className={`wrapped-color-card wrapped-color-${split.color}`} key={split.color}>
                <div className="wrapped-color-head">
                  <span className={`wrapped-color-dot wrapped-color-dot-${split.color}`} aria-hidden="true" />
                  <span>Average accuracy with {split.label}</span>
                </div>
                <strong className="wrapped-color-acc">
                  {split.accuracy !== null ? `${Math.round(split.accuracy)}%` : 'Not analyzed'}
                </strong>
                <p>
                  {split.analyzedGames > 0
                    ? `${split.analyzedGames} of ${split.games} game${split.games === 1 ? '' : 's'} analyzed · average loss ${((split.acpl ?? 0) / 100).toFixed(2)} pawns per move`
                    : split.games === 0
                      ? `No ${split.label} games in this filter`
                      : `No analyzed ${split.label} game${split.games === 1 ? '' : 's'} yet`}
                </p>
                <div className="wrapped-color-meta">
                  <span>{split.games} game{split.games === 1 ? '' : 's'} · {split.wins}W {split.draws}D {split.losses}L</span>
                  <span>{split.blunders} blunder{split.blunders === 1 ? '' : 's'}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="wrapped-perf-stats">
            <div><span>Analyzed games</span><strong>{p.analyzedGames} / {report.gameCount}</strong></div>
            <div><span>Your moves analyzed</span><strong>{p.analyzedMoves}</strong></div>
            <div><span>Overall accuracy</span><strong>{p.accuracy !== null ? `${Math.round(p.accuracy)}%` : 'Not analyzed'}</strong></div>
            <div><span>Average loss per move</span><strong>{p.acpl !== null ? `${(p.acpl / 100).toFixed(2)} pawns` : 'Not analyzed'}</strong></div>
            <div><span>Stockfish top move rate</span><strong>{p.bestMoveRate !== null ? `${Math.round(p.bestMoveRate)}%` : 'Not analyzed'}</strong></div>
            <div><span>Estimated Elo from moves</span><strong>{p.estElo !== null ? `${Math.round(p.estElo)} Elo` : 'Not analyzed'}</strong></div>
          </div>

          <div className="wrapped-breakdown">
            <span className="wrapped-mini-label">How the score is built</span>
            {p.components.map((c) => (
              <div className="wrapped-breakdown-row" key={c.key}>
                <div className="wrapped-breakdown-main">
                  <strong>{c.label}</strong>
                  <small>{c.value} · {c.detail}</small>
                </div>
                <div className="wrapped-breakdown-bar" aria-hidden="true">
                  <i style={{ width: `${c.score}%` }} />
                </div>
                <div className="wrapped-breakdown-nums">
                  <span>{c.weightPct}% weight</span>
                  <strong>+{c.points.toFixed(1)}</strong>
                </div>
              </div>
            ))}
          </div>

          {p.highlights.length > 0 && (
            <ul className="wrapped-highlights">
              {p.highlights.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}

          <details className="wrapped-method">
            <summary>How this score is calculated</summary>
            <p className="wrapped-small">This score is for fun and review. It is not a rating, a prediction, or proof of skill. Small samples are less reliable.</p>
            <ul>
              {p.methodology.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </details>
        </>
      );
      break;
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Chess Wrapped"
      subtitle={
        report
          ? `${report.playerName} · ${report.gameCount} game${report.gameCount === 1 ? '' : 's'} in the current Wrapped filter`
          : 'Set your Wrapped filters'
      }
      size="xl"
    >
      <div className="wrapped-shell">
        <div className="wrapped-filters">
          <label className="wrapped-filter">
            <span>Time control</span>
            <select
              value={filters.timeControl}
              onChange={(e) => onFiltersChange({ ...filters, timeControl: e.target.value as WrappedTimeControl | '' })}
            >
              <option value="" disabled>Select time control</option>
              {TIME_CONTROL_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label className="wrapped-filter">
            <span>Games included</span>
            <select
              value={filters.gameLimit}
              onChange={(e) => onFiltersChange({ ...filters, gameLimit: e.target.value })}
            >
              <option value="" disabled>Select games included</option>
              {GAME_LIMIT_OPTIONS.map((option) => (
                <option key={option.value ?? 'all'} value={option.value === null ? 'all' : String(option.value)}>{option.label}</option>
              ))}
            </select>
          </label>
        </div>

        {report ? (
          <>
        {progress && progress.total > 0 && pending > 0 && (
          <div className="wrapped-progress" role="status">
            <div className="wrapped-progress-head">
              <span className="wrapped-progress-title">
                <LoaderCircle size={14} className={progress.running && !progress.paused ? 'spin' : ''} />
                Preparing analysis for a complete Wrapped
              </span>
              <span className="wrapped-progress-count">{progress.analyzed} / {progress.total} games analyzed</span>
            </div>
            <ProgressBar value={progress.analyzed} max={progress.total} tone="green" height={7} label="Chess Wrapped analysis progress" />
            <p className="wrapped-progress-note">
              {progress.paused
                ? 'Analysis is paused. Continue it to fill the remaining chapters.'
                : progress.running
                  ? `Stockfish is analyzing your filtered games at depth ${progress.depth}.${progress.current ? ` Now: ${progress.current}.` : ''} Chapters fill in as each game finishes.`
                  : progress.error
                    ? `Analysis stopped: ${progress.error}`
                    : `Some games in this filter are not analyzed at depth ${progress.depth} yet.`}
            </p>
            {(!progress.running || progress.paused) && (
              <Button variant="secondary" size="sm" onClick={progress.onRun}>
                <Activity size={14} /> {progress.paused ? 'Continue analysis' : 'Run analysis for this filter'}
              </Button>
            )}
          </div>
        )}

        <div className={`wrapped-slide wrapped-theme-${theme}`}>
          <div className="wrapped-slide-head">
            <span className="wrapped-brand"><Sparkles size={13} /> Chess Wrapped</span>
            {!emptySample && <span className="wrapped-step">{slide + 1} / {TOTAL_SLIDES}</span>}
          </div>
          <div className="wrapped-slide-body">{body}</div>
        </div>

        {emptySample ? (
          <div className="wrapped-nav wrapped-nav-empty">
            <Button variant="primary" size="sm" onClick={onClose}>
              Close <Sparkles size={14} />
            </Button>
          </div>
        ) : (
          <div className="wrapped-nav">
            <Button variant="ghost" size="sm" onClick={() => setSlide((s) => Math.max(0, s - 1))} disabled={slide === 0}>
              <ChevronLeft size={15} /> Back
            </Button>
            <div className="wrapped-dots" aria-label="Wrapped chapters">
              {Array.from({ length: TOTAL_SLIDES }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  className={`wrapped-dot ${i === slide ? 'is-active' : ''}`}
                  onClick={() => setSlide(i)}
                  aria-label={`Chapter ${i + 1}`}
                  aria-current={i === slide ? 'true' : undefined}
                />
              ))}
            </div>
            {isLast ? (
              <Button variant="primary" size="sm" onClick={onClose}>
                Finish <Sparkles size={14} />
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={() => setSlide((s) => Math.min(TOTAL_SLIDES - 1, s + 1))}>
                Next <ChevronRight size={15} />
              </Button>
            )}
          </div>
        )}

        <p className="wrapped-footer-note">
          <Users size={13} /> All chapters use only the imported games in the current Wrapped filter. Use the arrow keys or the dots to move between chapters. Portrait photos are from Wikimedia Commons.
        </p>
        {progress && progress.total > 0 && (
          <p className={`wrapped-analysis-note ${pending === 0 ? 'is-ready' : ''}`}>
            {pending === 0 ? <CheckCircle2 size={13} /> : <Activity size={13} />}
            {pending === 0
              ? `Engine analysis ready: all ${progress.total} games in this filter are analyzed at depth ${progress.depth}.`
              : `Engine analysis: ${progress.analyzed} of ${progress.total} games in this filter are analyzed at depth ${progress.depth}.`}
          </p>
        )}
          </>
        ) : (
          <div className="wrapped-setup">
            <span className="wrapped-kicker"><Sparkles size={14} /> Chess Wrapped</span>
            <h3>Set your Wrapped filters</h3>
            <p className="wrapped-body">
              Choose a time control and how many games to include, then click Generate Wrapped. Nothing is generated or
              analyzed before you click the button.
            </p>
            <Button variant="primary" onClick={onGenerate} disabled={!canGenerate}>
              <Sparkles size={15} /> Generate Wrapped
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
