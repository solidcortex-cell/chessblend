import { describe, expect, it } from 'vitest';
import { ARCHETYPES, classifyArchetype } from '../src/lib/archetypes';
import type { ScoutData } from '../src/lib/scout';

interface Metrics {
  games?: number;
  analyzedMoves?: number;
  aggression?: number;
  tactics?: number;
  consistency?: number;
  endgameFreq?: number;
  predictability?: number;
  sacrifices?: number;
  briliants?: number;
  blunders?: number;
  gambitGames?: number;
  earlyQueenPct?: number;
  conversionPct?: number | null;
  savePct?: number | null;
  upGames?: number;
  downGames?: number;
  acpl?: number | null;
}

function makeData(metrics: Metrics = {}): ScoutData {
  const games = metrics.games ?? 10;
  const analyzedMoves = metrics.analyzedMoves ?? 200;
  return {
    sample: { games, analyzedMoves },
    overview: {
      predictability: { value: metrics.predictability ?? 0.5 },
      style: [
        { key: 'aggression', value: metrics.aggression ?? 50 },
        { key: 'tactics', value: metrics.tactics ?? 50 },
        { key: 'consistency', value: metrics.consistency ?? 50 },
        { key: 'clock', value: 60 },
        { key: 'endgame', value: metrics.endgameFreq ?? 50 },
      ],
    },
    tactics: {
      playerMoves: 200,
      earlyQueenMoves: Math.round(((metrics.earlyQueenPct ?? 1) / 100) * 200),
      analysis: {
        sacrificeMoves: metrics.sacrifices ?? 0,
        brilliantMoves: metrics.briliants ?? 0,
        blunderRate: metrics.blunders ?? 0,
      },
    },
    endgames: {
      games: Math.max(metrics.upGames ?? 2, metrics.downGames ?? 2),
      conversionPct: metrics.conversionPct ?? null,
      savePct: metrics.savePct ?? null,
      upGames: metrics.upGames ?? 2,
      downGames: metrics.downGames ?? 2,
      acpl: metrics.acpl ?? null,
      analyzedEndgameMoves: 30,
    },
    openings: {
      gambits: metrics.gambitGames ? [{ games: metrics.gambitGames }] : [],
    },
  } as unknown as ScoutData;
}

describe('player archetypes', () => {
  it('defines the six requested archetypes with legends, taglines and style descriptions', () => {
    expect(ARCHETYPES).toHaveLength(6);
    expect(ARCHETYPES.map((a) => a.name)).toEqual([
      'The Relentless Aggressor',
      'The Boa Constrictor',
      'The Universal Genius',
      'The Iron wall',
      'The Endgame Surgeon',
      'The Romantic Attacker',
    ]);
    expect(ARCHETYPES.map((a) => a.legend)).toEqual([
      'Mikhail Tal',
      'Anatoly Karpov',
      'Bobby Fischer',
      'Tigran Petrosian',
      'Jose Raul Capablanca',
      'Paul Morphy',
    ]);
    expect(ARCHETYPES.map((a) => a.tagline)).toEqual([
      'Sacrificial attacks, chaos over the board',
      'Slow positional squeezes',
      'No weaknesses in any position type',
      'Prophylaxis and defense',
      'Simple, clear endgames',
      'Fast development, open-board attack',
    ]);
    for (const a of ARCHETYPES) {
      expect(a.description.length).toBeGreaterThan(120);
      expect(a.traits.length).toBeGreaterThanOrEqual(3);
      expect(new Set(a.traits).size).toBe(a.traits.length);
    }
  });

  it('picks the Relentless Aggressor for a high-aggression, sacrifice-heavy profile', () => {
    const result = classifyArchetype(
      makeData({ aggression: 92, tactics: 88, consistency: 60, endgameFreq: 40, sacrifices: 12, briliants: 3, analyzedMoves: 200 }),
    );
    expect(result.archetype.id).toBe('aggressor');
    expect(result.evidence.join(' ')).toMatch(/Aggression 92\/100/);
    expect(result.evidence.join(' ')).toMatch(/12 sacrifices and 3 brilliant moves/);
  });

  it('picks the Boa Constrictor for a patient, predictable squeezer', () => {
    const result = classifyArchetype(
      makeData({ aggression: 18, tactics: 30, consistency: 88, endgameFreq: 72, predictability: 0.92 }),
    );
    expect(result.archetype.id).toBe('boa');
    expect(result.evidence.join(' ')).toMatch(/Predictability 92%/);
  });

  it('picks the Universal Genius for an even, consistent profile', () => {
    const result = classifyArchetype(
      makeData({ aggression: 78, tactics: 78, consistency: 88, endgameFreq: 78 }),
    );
    expect(result.archetype.id).toBe('universal');
    expect(result.evidence.join(' ')).toMatch(/Balanced profile/);
  });

  it('picks the Iron wall for a low-aggression defender who saves worse endgames', () => {
    const result = classifyArchetype(
      makeData({ aggression: 12, tactics: 14, consistency: 90, endgameFreq: 30, savePct: 85, downGames: 6 }),
    );
    expect(result.archetype.id).toBe('iron-wall');
    expect(result.evidence.join(' ')).toMatch(/saved 85% of worse endgames/);
  });

  it('picks the Endgame Surgeon for a clean endgame converter', () => {
    const result = classifyArchetype(
      makeData({ aggression: 42, tactics: 45, consistency: 82, endgameFreq: 92, conversionPct: 82, upGames: 8, acpl: 14 }),
    );
    expect(result.archetype.id).toBe('endgame');
    expect(result.evidence.join(' ')).toMatch(/Converted 82% of winning endgames/);
    expect(result.evidence.join(' ')).toMatch(/Endgame ACPL 14/);
  });

  it('picks the Romantic Attacker for fast, gambit-heavy play', () => {
    const result = classifyArchetype(
      makeData({ aggression: 84, tactics: 70, consistency: 64, endgameFreq: 24, gambitGames: 6, earlyQueenPct: 10 }),
    );
    expect(result.archetype.id).toBe('romantic');
    expect(result.evidence.join(' ')).toMatch(/6 of 10 games used a gambit/);
  });

  it('returns sorted scores, a runner-up, three evidence lines and sample warnings', () => {
    const result = classifyArchetype(makeData({ games: 3, analyzedMoves: 0 }));
    expect(result.scores).toHaveLength(6);
    for (let i = 1; i < result.scores.length; i++) {
      expect(result.scores[i - 1].score).toBeGreaterThanOrEqual(result.scores[i].score);
    }
    expect(result.score).toBe(result.scores[0].score);
    expect(result.runnerUp?.id).toBe(result.scores[1].archetype.id);
    expect(result.evidence).toHaveLength(3);
    for (const line of result.evidence) expect(line.length).toBeGreaterThan(3);
    expect(result.sampleNote).toMatch(/Small sample: 3 games/);
    expect(result.sampleNote).toMatch(/No engine analysis/);

    const clean = classifyArchetype(makeData({ games: 12, analyzedMoves: 200 }));
    expect(clean.sampleNote).toBeNull();
  });
});
