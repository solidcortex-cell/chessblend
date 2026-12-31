import { describe, expect, it } from 'vitest';
import type { MaiaClient } from '../src/lib/engine';
import { runHeldOutValidation, validationPreview } from '../src/lib/validation';
import { defaultBlendConfig } from '../src/lib/blend';
import { importPgn } from '../src/lib/importers';
import { readFileSync } from 'node:fs';
import type { PlayerAccount, StoredGame } from '../src/types';
import type { WeightedGame } from '../src/lib/blend';

const samplePgn = readFileSync(new URL('./fixtures/sample.pgn', import.meta.url), 'utf8');

function weighted(id: string, moves: string[], ucis: string[], weight = 0.5): WeightedGame {
  const game: StoredGame = {
    id,
    recordId: `acct::${id}`,
    accountId: 'acct',
    platform: 'pgn',
    opponent: 'Opponent',
    playerColor: 'w',
    result: 'draw',
    date: 0,
    timeControl: '300+0',
    timeClass: 'blitz',
    termination: 'resignation',
    moves,
    ucis,
    importedAt: 1,
  };
  return { game, accountId: 'acct', accountName: 'Acct', weight, accountShare: 1, tcShare: 1 };
}

const ruy = weighted('ruy', ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6'], ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6']);
const qgd = weighted('qgd', ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7'], ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'c1g5', 'f8e7']);

function fakeMaia(): MaiaClient {
  return {
    async predict({ legalUcis }: { legalUcis: string[] }) {
      const probs: Record<string, number> = {};
      // Deliberately favours the first legal move with 60%; it is not tuned to the actual move.
      legalUcis.forEach((uci, i) => {
        probs[uci] = i === 0 ? 0.6 : 0.4 / Math.max(1, legalUcis.length - 1);
      });
      return probs;
    },
  } as unknown as MaiaClient;
}

describe('held-out move-prediction test', () => {
  it('splits games deterministically, keeps held-out games out of the book, and scores both models', async () => {
    const result = await runHeldOutValidation({
      weightedGames: [ruy, qgd],
      maia: fakeMaia(),
      baseElo: 1800,
      maxPositions: 4,
    });
    expect(result.holdoutGames).toBe(1);
    expect(result.trainingGames).toBe(1);
    expect(result.positions).toBeGreaterThanOrEqual(2);
    expect(result.positions).toBeLessThanOrEqual(4);
    // The two games have completely different lines, so the training book cannot cover held-out positions.
    expect(result.bookCoverage).toBe(0);
    expect(result.maiaElo).toBe(1800);
    expect(result.baseElo).toBe(1800);
    expect(result.usedBaselineElo).toBe(false);
    expect(result.maiaTop1).toBeGreaterThanOrEqual(0);
    expect(result.maiaTop1).toBeLessThanOrEqual(100);
    expect(result.maiaTop3).toBeGreaterThanOrEqual(result.maiaTop1);
    expect(result.maiaTop3).toBeLessThanOrEqual(100);
    expect(result.maiaLogLoss).toBeGreaterThan(0);
    // Both openings share only the initial position, so the training book contains the other
    // game's first move there. That adds a little history mass to a non-actual move, which can
    // only lower the actual move's blended probability at the first sampled position.
    expect(result.blendTop1).toBeCloseTo(result.maiaTop1, 5);
    expect(result.blendTop3).toBeCloseTo(result.maiaTop3, 5);
    expect(result.blendLogLoss).toBeGreaterThan(result.maiaLogLoss);
    expect(result.blendLogLoss).toBeLessThan(result.maiaLogLoss + 0.5);

    const second = await runHeldOutValidation({
      weightedGames: [qgd, ruy], // order must not change the deterministic hash split
      maia: fakeMaia(),
      baseElo: 1800,
      maxPositions: 4,
    });
    expect(second.positions).toBe(result.positions);
    expect(second.holdoutGames).toBe(result.holdoutGames);
    expect(second.trainingGames).toBe(result.trainingGames);
    expect(second.maiaTop1).toBeCloseTo(result.maiaTop1, 12);
    expect(second.maiaLogLoss).toBeCloseTo(result.maiaLogLoss, 12);
    expect(second.blendLogLoss).toBeCloseTo(result.blendLogLoss, 12);
  });

  it('uses only training games for the history book and rewards a matching historical book', async () => {
    // Two identical games: one is held out, the other trains the book, so held-out positions are covered.
    const twin = weighted('ruy-twin', ruy.game.moves, ruy.game.ucis!);
    const result = await runHeldOutValidation({
      weightedGames: [ruy, twin],
      maia: fakeMaia(),
      baseElo: 1600,
      maxPositions: 4,
    });
    expect(result.holdoutGames).toBe(1);
    expect(result.trainingGames).toBe(1);
    expect(result.positions).toBeGreaterThanOrEqual(2);
    expect(result.bookCoverage).toBe(result.positions); // every sampled move appears in training history
    expect(result.maiaElo).toBe(1600);
    expect(result.blendTop3).toBeGreaterThanOrEqual(result.blendTop1);
    // The history blend moves probability toward the actual move, improving log loss here.
    expect(result.blendLogLoss).toBeLessThan(result.maiaLogLoss);
  });

  it('uses the real base Elo for Maia with no offset and falls back to 1500 with a note', async () => {
    const hard = await runHeldOutValidation({
      weightedGames: [ruy, qgd],
      maia: fakeMaia(),
      baseElo: 2000,
      maxPositions: 1,
    });
    expect(hard.maiaElo).toBe(2000);
    expect(hard.usedBaselineElo).toBe(false);
    expect(hard.note).toMatch(/conditioned on the blend/);

    const clamped = await runHeldOutValidation({
      weightedGames: [ruy, qgd],
      maia: fakeMaia(),
      baseElo: 2800,
      maxPositions: 1,
    });
    expect(clamped.maiaElo).toBe(2600);

    const fallback = await runHeldOutValidation({
      weightedGames: [ruy, qgd],
      maia: fakeMaia(),
      baseElo: null,
      maxPositions: 1,
    });
    expect(fallback.maiaElo).toBe(1500);
    expect(fallback.usedBaselineElo).toBe(true);
    expect(fallback.baseElo).toBe(1500);
    expect(fallback.note).toMatch(/1500/);
  });

  it('requires at least two usable games and reports a validation preview from a blend', () => {
    return expect(
      runHeldOutValidation({ weightedGames: [ruy], maia: fakeMaia(), baseElo: 1500 }),
    ).rejects.toThrow(/at least two selected games/);
  });

  it('previews the held-out split from real imported accounts', () => {
    const outcome = importPgn(samplePgn, 'both');
    const account: PlayerAccount = outcome.accounts.find((a) => a.displayName === 'TestBlend')!;
    const preview = validationPreview([account], defaultBlendConfig([account]));
    // TestBlend has 4 games, but the 4-ply Fool's Mate is too short for the held-out test (needs 6+ plies).
    expect(preview.usableGames).toBe(3);
    expect(preview.holdoutGames).toBe(1);
    expect(preview.trainingGames).toBe(2);
    const result = runHeldOutValidation({
      weightedGames: [ruy, qgd],
      maia: fakeMaia(),
      baseElo: 1800,
      maxPositions: 2,
    });
    return expect(result).resolves.toMatchObject({ maiaElo: 1800, usedBaselineElo: false });
  });
});
