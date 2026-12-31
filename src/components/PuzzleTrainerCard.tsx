import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Circle,
  ExternalLink,
  Play,
  Swords,
  Target,
} from 'lucide-react';
import type { PlayerAccount } from '../types';
import type { NavOptions, PageId } from '../nav';
import { Badge, Button, Card, ProgressBar } from './ui';
import { PuzzleTrainerModal } from './PuzzleTrainerModal';
import {
  buildDailyQueue,
  emptyProgress,
  fetchLichessDaily,
  PUZZLE_TIERS,
  readDailyCache,
  readPuzzleProgress,
  recordPuzzleSolved,
  themeLabel,
  TIER_META,
  utcDateKey,
  withLiveDaily,
  writeDailyCache,
  writePuzzleProgress,
  type PuzzleProgress,
  type PuzzleTier,
  type TrainerPuzzle,
} from '../lib/puzzleTrainer';
import { analyzedGameCount, buildMistakeDrills } from '../lib/personalDrills';

interface PuzzleTrainerCardProps {
  accounts: PlayerAccount[];
  onNavigate: (page: PageId, opts?: NavOptions) => void;
}

interface ModalState {
  puzzles: TrainerPuzzle[];
  initialId: string;
}

function initialQueue(dateKey: string): { queue: TrainerPuzzle[]; live: boolean } {
  const cached = readDailyCache(dateKey);
  if (cached) return { queue: cached.puzzles, live: cached.live };
  return { queue: buildDailyQueue(dateKey), live: false };
}

export function PuzzleTrainerCard({ accounts, onNavigate }: PuzzleTrainerCardProps) {
  const [dateKey, setDateKey] = useState(() => utcDateKey());
  const [initial] = useState(() => initialQueue(dateKey));
  const [queue, setQueue] = useState<TrainerPuzzle[]>(initial.queue);
  const [live, setLive] = useState(initial.live);
  const [progress, setProgress] = useState<PuzzleProgress>(() => readPuzzleProgress(dateKey));
  const [modal, setModal] = useState<ModalState | null>(null);

  // Roll the queue over at 00:00 UTC while the page stays open.
  useEffect(() => {
    const timer = window.setInterval(() => setDateKey(utcDateKey()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setProgress(readPuzzleProgress(dateKey));
    const cached = readDailyCache(dateKey);
    const base = cached?.puzzles ?? buildDailyQueue(dateKey);
    setQueue(base);
    setLive(cached?.live ?? false);
    if (cached?.live) return;

    let cancelled = false;
    if (!cached) {
      writeDailyCache({ dateKey, puzzles: base, live: false, updatedAt: Date.now() });
    }
    fetchLichessDaily().then((livePuzzle) => {
      if (cancelled || !livePuzzle) return;
      const protectedIds = readPuzzleProgress(dateKey).dailySolved;
      const merged = withLiveDaily(base, livePuzzle, protectedIds);
      if (merged === base) return;
      setQueue(merged);
      setLive(true);
      writeDailyCache({ dateKey, puzzles: merged, live: true, updatedAt: Date.now() });
    });
    return () => {
      cancelled = true;
    };
  }, [dateKey]);

  const drills = useMemo(() => buildMistakeDrills(accounts), [accounts]);
  const analyzedGames = useMemo(() => analyzedGameCount(accounts), [accounts]);

  const dailySolved = useMemo(() => new Set(progress.dailySolved), [progress.dailySolved]);
  const personalSolved = useMemo(() => new Set(progress.personalSolved), [progress.personalSolved]);
  const solvedCount = queue.filter((p) => dailySolved.has(p.id)).length;
  const personalSolvedCount = drills.filter((d) => personalSolved.has(d.id)).length;
  const nextDrill = drills.find((d) => !personalSolved.has(d.id)) ?? drills[0];

  const handleSolved = (puzzle: TrainerPuzzle) => {
    setProgress((previous) => {
      const base = previous.dateKey === dateKey ? previous : emptyProgress(dateKey);
      const next = recordPuzzleSolved(base, puzzle);
      writePuzzleProgress(next);
      return next;
    });
  };

  const openDeck = (puzzles: TrainerPuzzle[], puzzle: TrainerPuzzle | undefined) => {
    if (!puzzle || !puzzles.length) return;
    setModal({ puzzles, initialId: puzzle.id });
  };

  const personalCopy = (() => {
    if (!accounts.length) {
      return 'Import games from Chess.com, Lichess or PGN. After analysis, your blunders and missed tactics become personal drills.';
    }
    if (!analyzedGames) {
      return 'Run Accuracy analysis on your imported games. Your mistakes, blunders and missed wins become one-move drills.';
    }
    if (!drills.length) {
      return `${analyzedGames} analyzed game${analyzedGames === 1 ? '' : 's'} so far, but no clear blunders or missed wins found yet.`;
    }
    return `${drills.length} drill${drills.length === 1 ? '' : 's'} from ${analyzedGames} analyzed game${analyzedGames === 1 ? '' : 's'} · ${personalSolvedCount} solved. Built from mistakes and blunders with a 1.5-pawn swing, plus winning chances missed by 1+ pawn.`;
  })();

  return (
    <>
      <Card className="dash-trainer pt-card">
        <div className="card-header">
          <div className="card-header-main">
            <span className="card-header-icon"><Target size={18} /></span>
            <div>
              <h2 className="card-title">Personal Mistake Trainer</h2>
              <p className="card-subtitle">
                Daily puzzle queue with 3 beginner, 3 hard and 3 grandmaster puzzles. New set every day at 00:00 UTC.
              </p>
            </div>
          </div>
          <div className="card-header-action">
            <Badge tone={live ? 'blue' : 'neutral'}>{live ? 'Live Lichess daily' : 'Open Lichess bank'}</Badge>
            <Badge tone={solvedCount === queue.length && queue.length > 0 ? 'green' : 'neutral'}>
              {solvedCount} / {queue.length || 9} solved
            </Badge>
          </div>
        </div>

        <div className="pt-progress">
          <ProgressBar value={solvedCount} max={Math.max(1, queue.length)} label="Daily puzzle progress" />
          <span>{solvedCount === queue.length && queue.length > 0 ? 'Daily queue complete' : `${solvedCount} of ${queue.length} solved today`}</span>
          <span className="pt-date"><CalendarDays size={13} /> {dateKey} UTC</span>
        </div>

        <div className="pt-tiers">
          {PUZZLE_TIERS.map((tier: PuzzleTier) => {
            const list = queue.filter((p) => p.tier === tier);
            const tierSolved = list.filter((p) => dailySolved.has(p.id)).length;
            return (
              <section className="pt-tier" key={tier} aria-label={`${TIER_META[tier].label} puzzles`}>
                <div className="pt-tier-head">
                  <div>
                    <strong>{TIER_META[tier].label}</strong>
                    <span>{TIER_META[tier].hint}</span>
                  </div>
                  <span className="pt-tier-count">{tierSolved}/{list.length}</span>
                </div>
                <div className="pt-tier-list">
                  {list.map((puzzle, i) => {
                    const solved = dailySolved.has(puzzle.id);
                    return (
                      <button
                        key={puzzle.id}
                        type="button"
                        className={`pt-puzzle${solved ? ' is-solved' : ''}`}
                        onClick={() => openDeck(queue, puzzle)}
                        aria-label={`${solved ? 'Replay' : 'Solve'} ${TIER_META[tier].label} puzzle ${i + 1}${puzzle.rating ? `, rated ${puzzle.rating}` : ''}`}
                      >
                        <span className="pt-puzzle-status" aria-hidden="true">
                          {solved ? <CheckCircle2 size={17} /> : <Circle size={17} />}
                        </span>
                        <span className="pt-puzzle-body">
                          <span className="pt-puzzle-title">
                            Puzzle {i + 1}
                            {puzzle.source === 'lichess-daily' && <em className="pt-live-tag">Live</em>}
                          </span>
                          <span className="pt-puzzle-meta">
                            {puzzle.rating ?? '—'} rated · {puzzle.themes[0] ? themeLabel(puzzle.themes[0]) : 'tactic'} · {puzzle.side === 'w' ? 'White' : 'Black'} to move
                          </span>
                        </span>
                        <ChevronRight size={15} className="pt-puzzle-arrow" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <div className="pt-personal">
          <div className="pt-personal-main">
            <span className="pt-personal-icon" aria-hidden="true"><Swords size={17} /></span>
            <div>
              <strong>From your games</strong>
              <p>{personalCopy}</p>
            </div>
          </div>
          {drills.length > 0 ? (
            <Button variant="primary" size="sm" onClick={() => openDeck(drills, nextDrill)}>
              <Play size={14} /> Train {drills.length} drill{drills.length === 1 ? '' : 's'}
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => onNavigate(analyzedGames > 0 ? 'analysis' : 'players')}>
              {analyzedGames > 0 ? 'Open Accuracy' : 'Import games'}
            </Button>
          )}
        </div>

        <div className="pt-foot">
          <span>Pulled from the open Lichess puzzle database (CC0) with PGNs from the SchachKenner collection.</span>
          <a href="https://database.lichess.org/#puzzles" target="_blank" rel="noreferrer">
            Lichess puzzle database <ExternalLink size={11} />
          </a>
        </div>
      </Card>

      <PuzzleTrainerModal
        open={modal !== null}
        puzzles={modal?.puzzles ?? []}
        initialPuzzleId={modal?.initialId ?? null}
        solvedDaily={progress.dailySolved}
        solvedPersonal={progress.personalSolved}
        onSolved={handleSolved}
        onClose={() => setModal(null)}
      />
    </>
  );
}
