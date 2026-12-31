import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeGame, summarizeGameElo } from '../src/lib/analysis';
import { materialBalance } from '../src/lib/chess';
import { importPgn } from '../src/lib/importers';
import { classifyOpening, isGambitName, isTrapName, openingFamily, openingVariation } from '../src/lib/openings';
import { buildScoutData } from '../src/lib/scout';
import { buildPsychology } from '../src/lib/scout/psychology';
import { EMPTY_FILTER, TIME_CLASSES, type GameFilter, type PlayerAccount } from '../src/types';

const samplePgn = readFileSync(new URL('./fixtures/sample.pgn', import.meta.url), 'utf8');

async function buildAnalyzedTestBlend(): Promise<PlayerAccount> {
  const outcome = importPgn(samplePgn, 'both');
  const base = outcome.accounts.find((a) => a.displayName === 'TestBlend')!;
  // Deterministic material-based evaluator; runs through the real analyzeGame pipeline.
  const evaluate = async (fen: string) => ({ cp: materialBalance(fen) * 0.7 + (fen.includes(' w ') ? 8 : -8), bestMove: '' });
  const games = await Promise.all(
    base.games.map(async (g) => ({ ...g, analysis: await analyzeGame(g, 8, evaluate) })),
  );
  return { ...base, games };
}

const filter = (overrides: Partial<GameFilter> = {}): GameFilter => ({
  ...EMPTY_FILTER,
  timeClasses: [...TIME_CLASSES],
  ...overrides,
});

describe('opening classification helpers', () => {
  it('classifies real opening lines and keeps gambit naming precise', () => {
    const italian = classifyOpening([
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O', 'O-O',
      'Nbd2', 'a6', 'Bb3', 'Ba7', 'Re1', 'h6', 'Nf1', 'Be6', 'Ng3', 'd5', 'Bg5', 'dxe4',
      'Nxe4', 'Nxe4', 'Rxe4', 'Qd7', 'Qe2', 'f6', 'Bd2', 'Rad8', 'Re1', 'Rfe8', 'Qe3',
      'Bxb3', 'axb3',
    ]);
    expect(italian?.name).toMatch(/Italian Game/);
    expect(italian?.eco).toMatch(/^C/);

    expect(isGambitName("Queen's Gambit Declined")).toBe(false);
    expect(isGambitName('Queen’s Gambit Declined, Orthodox Defense')).toBe(false);
    expect(isGambitName("Queen's Gambit Accepted")).toBe(false);
    expect(isGambitName("King's Gambit Accepted")).toBe(true);
    expect(isGambitName('Evans Gambit')).toBe(true);
    expect(isGambitName('Smith-Morra Gambit')).toBe(true);
    expect(isGambitName('Gambit Declined')).toBe(false);
    expect(isGambitName('Refused Gambit')).toBe(false);
    expect(isGambitName('Italian Game')).toBe(false);
    expect(isGambitName(null)).toBe(false);

    expect(openingFamily('Italian Game: Classical Variation, Giuoco Pianissimo')).toBe('Italian Game');
    expect(openingVariation('Italian Game: Classical Variation, Giuoco Pianissimo')).toBe('Classical Variation, Giuoco Pianissimo');
    expect(isTrapName("Legal's Mate")).toBe(true);
    expect(isTrapName("Queen's Gambit Declined")).toBe(false);
  });
});

describe('Player Scout statistics from actual imported games', () => {
  it('reports sample sizes and consistent denominators for every section', async () => {
    const account = await buildAnalyzedTestBlend();
    const data = buildScoutData(account, filter());

    // Sample: 4 games, 24 player moves, all analyzed.
    expect(data.sample.games).toBe(4);
    expect(data.sample.totalAccountGames).toBe(4);
    expect(data.sample.wins).toBe(2);
    expect(data.sample.draws).toBe(1);
    expect(data.sample.losses).toBe(1);
    expect(data.sample.wins + data.sample.draws + data.sample.losses).toBe(data.sample.games);
    expect(data.sample.scorePct).toBeCloseTo(62.5, 10);
    expect(data.sample.whiteGames).toBe(3);
    expect(data.sample.blackGames).toBe(1);
    expect(data.sample.analyzedGames).toBe(4);
    expect(data.sample.analyzedMoves).toBe(24);
    expect(data.sample.firstDate).toBeLessThan(data.sample.lastDate!);
    expect(Object.values(data.sample.tcCounts).reduce((a, b) => a + b, 0)).toBe(4);

    // Estimated Elo is the equal average of game estimates and ignores ratings/dates.
    const elo = summarizeGameElo(account.games)!;
    const manual = account.games.reduce((s, g) => s + g.analysis!.summary[g.playerColor].estElo, 0) / account.games.length;
    expect(elo.games).toBe(4);
    expect(elo.elo).toBeCloseTo(manual, 10);
    const altered = account.games.map((g) => ({ ...g, playerRating: 3000, opponentRating: 400, date: 1 }));
    expect(summarizeGameElo(altered)!.elo).toBeCloseTo(elo.elo, 12);

    // Overview: every metric carries its denominator/sample text.
    expect(data.overview.style.map((style) => style.key)).toEqual(['aggression', 'tactics', 'endgame']);
    for (const style of data.overview.style) {
      expect(style.value === null || (style.value >= 0 && style.value <= 100)).toBe(true);
      expect(style.sample.length).toBeGreaterThan(0);
      expect(style.explanation.length).toBeGreaterThan(0);
    }
    expect(data.overview.recommendations.responses.length).toBeLessThanOrEqual(3);
    expect(data.overview.recommendations.openings.length).toBeLessThanOrEqual(3);
    expect(data.overview.recommendations.gambits.length).toBeLessThanOrEqual(3);
    for (const row of data.overview.recommendations.openings) expect(row.games).toBeGreaterThanOrEqual(2);
    expect(data.overview.tendencies.length).toBeGreaterThan(0);
    for (const t of data.overview.tendencies) {
      expect(t.label.length).toBeGreaterThan(0);
      expect(t.value.length).toBeGreaterThan(0);
      expect(t.detail.length).toBeGreaterThan(0);
    }
    // Predictability only uses positions seen more than once; its denominator is the
    // number of move instances in those repeated positions, not all player moves.
    expect(data.overview.predictability.positions).toBeGreaterThan(0);
    expect(data.overview.predictability.playerMoves).toBe(5);
    expect(data.overview.predictability.playerMoves).toBeLessThan(data.sample.analyzedMoves);
    expect(data.overview.predictability.value).not.toBeNull();
    expect(data.overview.predictability.value!).toBeGreaterThanOrEqual(0);
    expect(data.overview.predictability.value!).toBeLessThanOrEqual(1);

    // Psychology: hexagonal radar has at least the six requested axes, bounded or null with samples.
    expect(data.psychology.radar.length).toBeGreaterThanOrEqual(6);
    for (const point of data.psychology.radar) {
      expect(point.value === null || (point.value >= 0 && point.value <= 100)).toBe(true);
      expect(point.sample.length).toBeGreaterThan(0);
      expect(point.detail.length).toBeGreaterThan(0);
    }
    for (const tile of data.psychology.tiles) {
      expect(tile.value.length).toBeGreaterThan(0);
      expect(tile.sample.length).toBeGreaterThan(0);
      expect(['good', 'warn', 'bad', 'neutral']).toContain(tile.tone);
    }

    // Openings: each game belongs to exactly one family row and one variation row.
    expect(data.openings.families.reduce((s, r) => s + r.games, 0)).toBe(4);
    expect(data.openings.variations.reduce((s, r) => s + r.games, 0)).toBe(4);
    for (const row of [...data.openings.families, ...data.openings.variations]) {
      expect(row.games).toBe(row.wins + row.draws + row.losses);
      expect(row.scorePct).toBeGreaterThanOrEqual(0);
      expect(row.scorePct).toBeLessThanOrEqual(100);
      expect(row.name.length).toBeGreaterThan(0);
      expect(row.eco.length).toBeGreaterThan(0);
      expect(row.gameRecordIds).toHaveLength(row.games);
    }
    for (const row of data.openings.gambits) expect(row.isGambit).toBe(true);
    // Queen's Gambit Declined lines must not be flagged as gambits.
    expect(data.openings.gambits.some((r) => /Queen.s Gambit/i.test(r.name))).toBe(false);
    for (const counter of data.openings.counters) {
      expect(counter.games).toBe(counter.wins + counter.draws + counter.losses);
      expect(counter.reply.length).toBeGreaterThan(0);
      expect(counter.games).toBeGreaterThan(0);
    }
    for (const trap of data.openings.traps) {
      expect(trap.games).toBeGreaterThan(0);
      expect(trap.wins).toBeLessThanOrEqual(trap.games);
      expect(trap.gameRecordIds.length).toBeGreaterThan(0);
    }

    // Tactics: analysis denominators cover exactly the player's analyzed moves.
    expect(data.tactics.playerMoves).toBe(24);
    expect(data.tactics.analysis.games).toBe(4);
    expect(data.tactics.analysis.moves).toBe(24);
    for (const rate of [
      data.tactics.analysis.blunderRate,
      data.tactics.analysis.mistakeRate,
      data.tactics.analysis.inaccuracyRate,
      data.tactics.analysis.bestMoveRate,
    ]) {
      expect(rate).not.toBeNull();
      expect(rate!).toBeGreaterThanOrEqual(0);
      expect(rate!).toBeLessThanOrEqual(1);
    }
    expect(data.tactics.analysis.acpl).toBeGreaterThanOrEqual(0);
    expect(data.tactics.analysis.accuracy).toBeGreaterThanOrEqual(0);
    expect(data.tactics.analysis.accuracy).toBeLessThanOrEqual(100);

    // Phases: every phase has findings; endgame conversion is measured only from analyzed games.
    expect(data.phases.phases.map((p) => p.phase)).toEqual(['opening', 'middlegame', 'endgame']);
    expect(data.phases.analyzedGames).toBe(4);
    expect(data.phases.unanalyzedGames).toBe(0);
    for (const phase of data.phases.phases) {
      expect(phase.label.length).toBeGreaterThan(0);
      expect(phase.strengths.length).toBeGreaterThan(0);
      expect(phase.weaknesses.length).toBeGreaterThan(0);
      expect(phase.engineNote.length).toBeGreaterThan(0);
      expect(phase.practicalNote.length).toBeGreaterThan(0);
      expect(phase.aggression.playerMoves).toBeGreaterThanOrEqual(phase.aggression.forcingMoves);
      expect(phase.aggression.forcingPct === null || (phase.aggression.forcingPct >= 0 && phase.aggression.forcingPct <= 100)).toBe(true);
      expect(phase.tactics.depth.map((d) => d.key)).toEqual(['2', '3', '4+']);
    }
    expect(data.endgames.byColor.w.analyzedGames).toBe(3);
    expect(data.endgames.byColor.b.analyzedGames).toBe(1);
    expect(data.endgames.conversionPct === null || (data.endgames.conversionPct >= 0 && data.endgames.conversionPct <= 100)).toBe(true);

    // Rivals: every game is attributed to exactly one opponent, head-to-head adds up.
    expect(data.rivals.all.map((r) => r.opponent).sort()).toEqual(['Rival A', 'Rival B', 'Rival C']);
    expect(data.rivals.all.reduce((s, r) => s + r.games, 0)).toBe(4);
    for (const rival of data.rivals.all) {
      expect(rival.games).toBe(rival.wins + rival.draws + rival.losses);
      expect(rival.gameRecordIds).toHaveLength(rival.games);
      expect(rival.scorePct).toBeGreaterThanOrEqual(0);
      expect(rival.scorePct).toBeLessThanOrEqual(100);
    }
    const rivalById = Object.fromEntries(data.rivals.all.map((r) => [r.opponent, r]));
    expect(rivalById['Rival A']).toMatchObject({ games: 2, wins: 1, draws: 1, losses: 0 });
    expect(rivalById['Rival A'].scorePct).toBeCloseTo(75, 10);
    expect(rivalById['Rival B']).toMatchObject({ games: 1, wins: 1, draws: 0, losses: 0 });
    expect(rivalById['Rival B'].scorePct).toBeCloseTo(100, 10);
    expect(rivalById['Rival C']).toMatchObject({ games: 1, wins: 0, draws: 0, losses: 1 });
    expect(rivalById['Rival C'].scorePct).toBe(0);
    expect(data.rivals.all.find((r) => r.opponent === 'Rival A')!.openings.reduce((s, o) => s + o.games, 0)).toBe(2);

    // Repeated calls are deterministic.
    const again = buildScoutData(account, filter());
    expect(again.sample).toEqual(data.sample);
    expect(again.openings.families).toEqual(data.openings.families);
  });

  it('applies date, color and time-control filters with updated sample denominators', async () => {
    const account = await buildAnalyzedTestBlend();

    const whiteOnly = buildScoutData(account, filter({ color: 'w' }));
    expect(whiteOnly.sample.games).toBe(3);
    expect(whiteOnly.sample.whiteGames).toBe(3);
    expect(whiteOnly.sample.blackGames).toBe(0);
    expect(whiteOnly.sample.analyzedGames).toBe(3);
    expect(whiteOnly.sample.totalAccountGames).toBe(4); // total account size stays visible
    expect(whiteOnly.sample.analyzedMoves).toBe(22); // 24 total minus the 2 black moves
    expect(whiteOnly.rivals.all.map((r) => r.opponent).sort()).toEqual(['Rival A', 'Rival C']);
    expect(whiteOnly.rivals.all.reduce((s, r) => s + r.games, 0)).toBe(3);
    expect(whiteOnly.sample.wins + whiteOnly.sample.draws + whiteOnly.sample.losses).toBe(3);
    expect(whiteOnly.overview.predictability.playerMoves).toBeLessThanOrEqual(whiteOnly.sample.analyzedMoves);
    expect(whiteOnly.overview.predictability.playerMoves).toBe(5);

    const blackOnly = buildScoutData(account, filter({ color: 'b' }));
    expect(blackOnly.sample.games).toBe(1);
    expect(blackOnly.sample.blackGames).toBe(1);
    expect(blackOnly.sample.analyzedMoves).toBe(2);
    expect(blackOnly.rivals.all.map((r) => r.opponent)).toEqual(['Rival B']);
    // With only one game in the sample there are no repeated positions, so predictability is unavailable.
    expect(blackOnly.overview.predictability.playerMoves).toBe(0);
    expect(blackOnly.overview.predictability.value).toBeNull();

    const dateFiltered = buildScoutData(account, filter({ from: '2025-03-01', to: '2025-12-31' }));
    expect(dateFiltered.sample.games).toBe(2);
    expect(dateFiltered.sample.analyzedGames).toBe(2);
    expect(dateFiltered.sample.totalAccountGames).toBe(4);
    expect(dateFiltered.rivals.all.map((r) => r.opponent).sort()).toEqual(['Rival A', 'Rival C']);
    expect(dateFiltered.openings.families.reduce((s, r) => s + r.games, 0)).toBe(2);

    // Filtering to a time control no game uses yields an empty but valid sample.
    const tc = account.games[2].timeClass;
    const tcExpected = account.games.filter((g) => g.timeClass === tc).length;
    const tcFiltered = buildScoutData(account, filter({ timeClasses: [tc] }));
    expect(tcFiltered.sample.games).toBe(tcExpected);
    expect(tcFiltered.sample.analyzedGames).toBe(tcExpected);
    expect(tcFiltered.openings.families.reduce((s, r) => s + r.games, 0)).toBe(tcExpected);

    const noTc = buildScoutData(account, filter({ timeClasses: [] }));
    expect(noTc.sample.games).toBe(0);
    expect(noTc.sample.totalAccountGames).toBe(4);
    expect(noTc.sample.scorePct).toBe(0);
    expect(noTc.overview.predictability.value).toBeNull();
    expect(noTc.overview.predictability.positions).toBe(0);
    expect(noTc.rivals.all).toEqual([]);
    expect(noTc.psychology.radar.every((r) => r.value === null)).toBe(true);
    expect(noTc.openings.families).toEqual([]);
    expect(noTc.tactics.playerMoves).toBe(0);
    expect(noTc.tactics.analysis.moves).toBe(0);
  });

  it('never invents analysis metrics for unanalyzed games', () => {
    const outcome = importPgn(samplePgn, 'both');
    const account = outcome.accounts.find((a) => a.displayName === 'TestBlend')!;
    const data = buildScoutData(account, filter());
    expect(data.sample.games).toBe(4);
    expect(data.sample.analyzedGames).toBe(0);
    expect(data.sample.analyzedMoves).toBe(0);
    expect(summarizeGameElo(account.games)).toBeNull();
    expect(data.tactics.analysis.games).toBe(0);
    expect(data.tactics.analysis.moves).toBe(0);
    expect(data.tactics.analysis.blunderRate).toBeNull();
    expect(data.tactics.analysis.bestMoveRate).toBeNull();
    expect(data.tactics.analysis.brilliantExamples).toEqual([]);
    expect(data.tactics.analysis.brilliantMoves).toBe(0);
    // Move-pattern counts still come from real games, not from analysis.
    expect(data.tactics.playerMoves).toBe(24);
  });

  it('leaves clock composure unknown when no moves have clock data', () => {
    const { radar } = buildPsychology({
      analyzedCount: 4,
      stabilityMean: 1500,
      stabilitySd: 100,
      tiltDrop: null,
      tiltSampleCount: 0,
      recoveryRaw: null,
      recoveryN: 0,
      clockedMoves: 0,
      gamesWithClocks: 0,
      timeTroubleRate: null,
      timeoutLosses: 0,
      timeoutRate: 0,
      resignationRateOfLosses: null,
      resignationLosses: 0,
      losses: 1,
      longestStreak: 1,
      streakRuns3: 0,
      totalGames: 10,
    });
    const clock = radar.find((point) => point.key === 'clock')!;
    expect(clock.value).toBeNull();
    expect(clock.raw).toBe('No clock data');
  });
});
