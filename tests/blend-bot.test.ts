import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { blendEntryCount, buildBlendData, buildBook, defaultBlendConfig, effectiveAccountShares, lookupBook, normalizeBlendConfig, sanitizeConfig, summarizeBlendElo } from '../src/lib/blend';
import { buildLegendBook } from '../src/lib/legends';
import { getLegend } from '../src/data/legends';
import { blendCandidates, chooseBotMove, effectiveMaiaElo, estimateThinkTimeMs, formatDifficulty, isDifficulty, lookupBook as lookupBookBot, topBotMoves, type BotCandidateInput } from '../src/lib/bot';
import type { MaiaClient, StockfishClient } from '../src/lib/engine';
import { START_FEN, normalizeFenKey, phaseForPly, replayUcis } from '../src/lib/chess';
import { DEFAULT_TC_INFLUENCE, DIFFICULTIES, TIME_CLASSES, type BlendConfig, type PlayerAccount, type StoredGame, type TimeClass } from '../src/types';

function game(id: string, overrides: Partial<StoredGame> = {}): StoredGame {
  const idPart = id;
  return {
    id: idPart,
    recordId: `acct::${idPart}`,
    accountId: 'acct',
    platform: 'pgn',
    opponent: 'Opponent',
    playerColor: 'w',
    result: 'win',
    date: 0,
    timeControl: '300+0',
    timeClass: 'blitz',
    termination: 'resignation',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'],
    ucis: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'],
    importedAt: 1,
    ...overrides,
  };
}

function account(id: string, games: StoredGame[]): PlayerAccount {
  return {
    id,
    platform: 'pgn',
    username: id,
    displayName: id.toUpperCase(),
    importedAt: 1,
    updatedAt: 1,
    games: games.map((g) => ({ ...g, accountId: id, recordId: `${id}::${g.id}` })),
    counts: { imported: games.length, skipped: 0, duplicates: 0, variantsSkipped: 0 },
  };
}

function configFor(entries: [string, number][], tc: Partial<Record<TimeClass, number>> = {}): BlendConfig {
  return {
    accounts: entries.map(([accountId, percent]) => ({ accountId, percent })),
    tcInfluence: { ...DEFAULT_TC_INFLUENCE, ...tc },
  };
}

const ALL_TC_ON = Object.fromEntries(TIME_CLASSES.map((tc) => [tc, 100])) as Record<TimeClass, number>;

describe('blend configuration and weights', () => {
  const accounts = Array.from({ length: 8 }, (_, i) => account(`a${i}`, [game(`g${i}`)]));

  it('keeps at most six existing accounts, removes duplicates and unknown IDs', () => {
    const cfg = configFor([['a0', 10], ['a1', 20], ['a1', 30], ['a2', 40], ['a3', 50], ['a4', 60], ['a5', 70], ['a6', 80], ['a7', 90], ['missing', 100]]);
    const clean = normalizeBlendConfig(accounts, cfg);
    expect(clean.accounts.map((a) => a.accountId)).toEqual(['a0', 'a1', 'a2', 'a3', 'a4', 'a5']);
    expect(clean.accounts).toHaveLength(6);
    expect(defaultBlendConfig(accounts).accounts).toHaveLength(6);
    // sanitizeConfig clamps percent and influence values.
    const clamped = sanitizeConfig({ accounts: [{ accountId: 'a0', percent: 250 }], tcInfluence: { ...ALL_TC_ON, blitz: -10 } });
    expect(clamped.accounts[0].percent).toBe(100);
    expect(clamped.tcInfluence.blitz).toBe(0);
    expect(clamped.tcInfluence.rapid).toBe(100);
  });

  it('keeps a custom blend name and removes extra spaces', () => {
    const named = normalizeBlendConfig(accounts, { ...configFor([['a0', 100]]), name: '  My Blend  ' });
    expect(named.name).toBe('My Blend');
    expect(normalizeBlendConfig(accounts, { ...configFor([['a0', 100]]), name: '   ' }).name).toBeUndefined();
    expect(sanitizeConfig({ ...configFor([]), name: 'x'.repeat(60) }).name).toHaveLength(40);
    expect(defaultBlendConfig().name).toBeUndefined();
  });

  it('normalizes account shares from percentage sliders', () => {
    const shares = effectiveAccountShares(accounts, configFor([['a0', 75], ['a1', 25]]));
    expect(shares[0]).toMatchObject({ accountId: 'a0', rawPercent: 75 });
    expect(shares[0].share).toBeCloseTo(0.75, 12);
    expect(shares[1].share).toBeCloseTo(0.25, 12);
    const zero = effectiveAccountShares(accounts, configFor([['a0', 0]]));
    expect(zero[0].share).toBe(0);
  });

  it('gives every game in a time-control bin equal weight and ignores game age', () => {
    const acct = account('acct', [
      game('old', { date: Date.UTC(2008, 5, 1), timeClass: 'blitz' }),
      game('new', { date: Date.UTC(2026, 5, 1), timeClass: 'blitz' }),
    ]);
    const data = buildBlendData([acct], configFor([['acct', 100]], { blitz: 50 }), { withBook: false });
    expect(data.weightedGames).toHaveLength(2);
    expect(data.weightedGames[0].weight).toBeCloseTo(0.5, 12);
    expect(data.weightedGames[1].weight).toBeCloseTo(0.5, 12);
    expect(data.weightedGames[0].weight).toBeCloseTo(data.weightedGames[1].weight, 12); // age does not matter
    expect(data.totalWeight).toBeCloseTo(1, 12);
    expect(data.tcShares.blitz).toBeCloseTo(1, 12);
    expect(data.tcShares.rapid).toBe(0);
  });

  it('applies independent time-control influence sliders and excludes zeroed time controls', () => {
    const acct = account('acct', [
      game('b1', { timeClass: 'blitz' }),
      game('b2', { timeClass: 'blitz' }),
      game('r1', { timeClass: 'rapid' }),
    ]);
    const data = buildBlendData([acct], configFor([['acct', 100]], { blitz: 75, rapid: 25 }), { withBook: false });
    const blitz = data.weightedGames.filter((w) => w.game.timeClass === 'blitz');
    const rapid = data.weightedGames.filter((w) => w.game.timeClass === 'rapid');
    expect(blitz.map((w) => w.weight)).toEqual([0.375, 0.375]); // 0.75 split equally across 2 games
    expect(rapid.map((w) => w.weight)).toEqual([0.25]);
    expect(data.totalWeight).toBeCloseTo(1, 12);
    expect(data.tcShares.blitz).toBeCloseTo(0.75, 12);
    expect(data.tcShares.rapid).toBeCloseTo(0.25, 12);

    const onlyRapid = buildBlendData([acct], configFor([['acct', 100]], { blitz: 0, rapid: 50 }), { withBook: false });
    expect(onlyRapid.weightedGames.map((w) => `${w.game.id}:${w.weight}`)).toEqual(['r1:1']);
    expect(onlyRapid.rawSelectedGames).toBe(1);
    expect(onlyRapid.totalWeight).toBeCloseTo(1, 12);

    const none = buildBlendData([acct], configFor([['acct', 100]], { blitz: 0, rapid: 0 }), { withBook: false });
    expect(none.weightedGames).toHaveLength(0);
    expect(none.totalWeight).toBe(0);
  });

  it('blends multiple accounts by slider share and sums time-control influence', () => {
    const a = account('a', [game('a1', { timeClass: 'blitz' }), game('a2', { timeClass: 'rapid' })]);
    const b = account('b', [game('b1', { timeClass: 'blitz' })]);
    const data = buildBlendData([a, b], configFor([['a', 75], ['b', 25]], { blitz: 60, rapid: 40 }), { withBook: false });
    expect(data.legendShares).toEqual([]);
    expect(data.totalWeight).toBeCloseTo(1, 12);
    const w = Object.fromEntries(data.weightedGames.map((x) => [`${x.accountId}:${x.game.id}`, x.weight]));
    // Account A has 75% share: 60/40 split across its blitz and rapid games (one each).
    expect(w['a:a1']).toBeCloseTo(0.75 * 0.6, 12);
    expect(w['a:a2']).toBeCloseTo(0.75 * 0.4, 12);
    // Account B has 25% share and only blitz games.
    expect(w['b:b1']).toBeCloseTo(0.25, 12);
    expect(data.tcShares.blitz).toBeCloseTo(0.75 * 0.6 + 0.25, 12);
    expect(data.tcShares.rapid).toBeCloseTo(0.75 * 0.4, 12);
    expect(data.accountShares.find((x) => x.accountId === 'a')!.share).toBeCloseTo(0.75, 12);
    expect(data.accountShares.find((x) => x.accountId === 'b')!.share).toBeCloseTo(0.25, 12);
  });

  it('mixes historical players with accounts for shares, opening book and base Elo', () => {
    const acct = account('acct', [game('g1')]);
    const tal = getLegend('tal')!;
    const cfg: BlendConfig = {
      accounts: [{ accountId: 'acct', percent: 60 }],
      legends: [{ legendId: 'tal', percent: 40 }, { legendId: 'missing', percent: 50 }],
      tcInfluence: { ...ALL_TC_ON },
    };
    const clean = normalizeBlendConfig([acct], cfg);
    expect(clean.legends).toEqual([{ legendId: 'tal', percent: 40 }]);
    expect(blendEntryCount(clean)).toBe(2);
    expect(defaultBlendConfig().legends).toEqual([]);

    const data = buildBlendData([acct], cfg);
    expect(data.accountShares[0].share).toBeCloseTo(0.6, 12);
    expect(data.legendShares).toHaveLength(1);
    expect(data.legendShares[0]).toMatchObject({ legendId: 'tal', name: tal.name, share: 0.4, strength: tal.strength });
    const legendBook = buildLegendBook(tal);
    expect(data.book.sampleGames).toBe(1 + legendBook.sampleGames);
    expect(data.book.positionsCount).toBeGreaterThanOrEqual(legendBook.positionsCount);
    const startKey = normalizeFenKey(START_FEN);
    expect(data.book.positions[startKey].total).toBeGreaterThan(0.6);
    // No analyzed account games, so the legend strength target alone sets base Elo.
    expect(summarizeBlendElo(data)!.elo).toBeCloseTo(tal.strength, 12);
  });

  it('uses side-specific legend lines and combined style for custom blends', () => {
    const cfg: BlendConfig = {
      ...configFor([]),
      legends: [
        { legendId: 'kann', percent: 50 },
        { legendId: 'tal', percent: 50 },
      ],
      tcInfluence: { ...ALL_TC_ON },
    };
    const blend = buildBlendData([], cfg, { botColor: 'b' });
    const afterE4 = new Chess();
    afterE4.move('e4');
    const legal = afterE4.moves({ verbose: true }).map((m) => `${m.from}${m.to}${m.promotion ?? ''}`);
    const blackMoves = lookupBook(blend.book, afterE4.fen(), legal);
    expect(blackMoves.moves.c7c6).toBeGreaterThan(0);
    expect(blackMoves.moves.c7c5).toBeGreaterThan(0);
    expect(blackMoves.moves.e7e5).toBeUndefined();
    expect(blend.style.traits).toEqual(expect.arrayContaining(['Attacking', 'Initiative', 'Classical']));
    expect(blend.style.summary).toMatch(/Combined style:/);
    expect(blend.style.aggression).not.toBeNull();

    const whiteBlend = buildBlendData([], cfg, { botColor: 'w' });
    const start = new Chess();
    const whiteMoves = lookupBook(
      whiteBlend.book,
      start.fen(),
      start.moves({ verbose: true }).map((m) => `${m.from}${m.to}${m.promotion ?? ''}`),
    );
    expect(Object.keys(whiteMoves.moves)).toEqual(['e2e4']);
  });

  it('describes account style and endgame frequency for a custom blend', () => {
    const acct = account('acct', [game('g1')]);
    const data = buildBlendData([acct], configFor([['acct', 100]]));
    expect(data.book.style.aggression).not.toBeNull();
    expect(data.book.style.endgame).toBe(0);
    expect(data.style.traits.length).toBeGreaterThan(0);
    expect(data.style.summary).toContain('Combined style:');
    expect(data.style.summary).toContain('Aggression');
  });

  it('has Kann and Tal choose their black signature defence on 1.e4', async () => {
    const maia = {
      predict: async () => ({ e7e5: 0.4, c7c5: 0.3, c7c6: 0.2, d7d5: 0.1 }),
    } as unknown as MaiaClient;
    const sf = {
      analyze: async () => ({
        bestMove: 'e7e5',
        lines: [
          { multipv: 1, depth: 8, cp: 20, mate: null, pv: ['e7e5'] },
          { multipv: 2, depth: 8, cp: 30, mate: null, pv: ['c7c5'] },
        ],
      }),
    } as unknown as StockfishClient;
    for (const [id, expected] of [['kann', 'c7c6'], ['tal', 'c7c5']] as const) {
      const book = buildLegendBook(getLegend(id)!, 'b');
      const chess = new Chess();
      chess.move('e4');
      const result = await chooseBotMove({
        chess,
        book,
        difficulty: 600,
        baseElo: 2600,
        historyUcis: ['e2e4'],
        remainingSec: 0,
        rng: () => 0.99,
        maia,
        sf,
      });
      expect(result.usedBook, `${id} uses book`).toBe(true);
      expect(result.uci, `${id} reply`).toBe(expected);
      expect(result.decision.lambda).toBe(1);
    }
  });

  it('never uses Chess.com or Lichess ratings when analyzed Elo is missing', () => {
    const rated = account('rated', [game('r1', { playerRating: 1850 }), game('r2', { playerRating: 1750 })]);
    const data = buildBlendData([rated], configFor([['rated', 100]]), { withBook: false });
    expect(summarizeBlendElo(data)).toBeNull();
  });

  it('weights base Elo only by accounts that contribute games and by legend shares', () => {
    const analyzed = (id: string, elo: number) =>
      game(id, {
        analysis: {
          summary: { w: { moves: 10, estElo: elo, accuracy: 80, acpl: 40 } },
        } as unknown as NonNullable<StoredGame['analysis']>,
      });
    const a = account('a', [analyzed('a1', 2000)]);
    const b = account('b', [game('b1', { timeClass: 'rapid' })]);
    const tal = getLegend('tal')!;
    const cfg: BlendConfig = {
      accounts: [{ accountId: 'a', percent: 40 }, { accountId: 'b', percent: 20 }],
      legends: [{ legendId: 'tal', percent: 40 }],
      tcInfluence: { ...ALL_TC_ON, rapid: 0 },
    };
    const data = buildBlendData([a, b], cfg, { withBook: false });
    const summary = summarizeBlendElo(data)!;
    // B has no active games, so only A (40%) and Tal (40%) count: a 50/50 split.
    expect(summary.elo).toBeCloseTo((2000 + tal.strength) / 2, 10);
    expect(summary.weight).toBeCloseTo(0.8, 12);
    expect(summary.games).toBe(1);
  });
});

describe('history book learning', () => {
  it('measures aggression from the player moves in the selected games', () => {
    const calm = account('calm', [game('calm1', { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'], ucis: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'] })]);
    const sharp = account('sharp', [
      game('sharp1', {
        moves: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
        ucis: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'],
        result: 'win',
      }),
    ]);
    const calmBook = buildBlendData([calm], configFor([['calm', 100]])).book;
    const sharpBook = buildBlendData([sharp], configFor([['sharp', 100]])).book;
    expect(calmBook.style.aggression).toBe(0);
    expect(sharpBook.style.aggression).toBeGreaterThan(70);
  });

  it('stores weighted move frequencies per position and learns clock medians', () => {
    const g1 = game('g1', {
      initialClock: 300,
      increment: 3,
      clocks: [297, 296, 290, 289, 284, 283], // white spent 6s and 6s, black spent 7s and 7s
    });
    const g2 = game('g2', {
      initialClock: 300,
      increment: 0,
      clocks: [290, 290, 280, 280, 270, 270], // white spent 10s, 10s
    });
    const acct = account('acct', [g1, g2]);
    const data = buildBlendData([acct], configFor([['acct', 100]]));
    const book = data.book;
    expect(book.sampleGames).toBe(2);
    expect(book.positionsCount).toBeGreaterThan(0);
    // The book keys the position before the player's move, starting with the initial position.
    const startKey = normalizeFenKey(START_FEN);
    const pos = book.positions[startKey];
    expect(pos).toBeTruthy();
    expect(pos.moves.e2e4).toBeCloseTo(1, 12); // both games (weight 0.5 each) played 1.e4
    expect(pos.total).toBeCloseTo(1, 12);
    // Positions after White's second move are keyed before that move (after 1...e5).
    const afterE4E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(Object.keys(book.positions)).toContain(normalizeFenKey(afterE4E5));
    // Clock-use median is learned from the player's own moves: 6, 10, 9 seconds (game 1)
    // and 10, 10, 10 seconds (game 2), so the weighted median is 10 seconds.
    expect(book.thinkMedians.opening).not.toBeNull();
    expect(book.thinkMedians.opening!).toBeGreaterThan(0);
    expect(book.thinkMedians.opening!).toBeLessThanOrEqual(15);

    // lookupBook only exposes legal moves and returns relative probabilities.
    const botLookup = lookupBookBot(book, START_FEN, ['e2e4', 'd2d4']);
    expect(botLookup.total).toBeGreaterThan(0);
    expect(botLookup.topUci).toBe('e2e4');
    expect(botLookup.topProb).toBeCloseTo(1, 6);
    expect(lookupBookBot(book, START_FEN, ['d2d4']).total).toBe(0);

    const compat = lookupBook(book, START_FEN);
    expect(compat.moves.e2e4).toBeGreaterThan(0);
  });

  it('skips illegal games and zero-weight games without crashing', () => {
    const bad = game('bad', { moves: ['e4', 'e5', 'Ke3', 'Qh4'], ucis: ['e2e4', 'e7e5', 'e1e3', 'd8h4'] });
    const good = game('good');
    const book = buildBook([
      { game: bad, accountId: 'acct', accountName: 'A', weight: 1, accountShare: 1, tcShare: 1 },
      { game: good, accountId: 'acct', accountName: 'A', weight: 0, accountShare: 1, tcShare: 1 },
    ]);
    expect(book.sampleGames).toBe(0);
    expect(book.positionsCount).toBe(0);
  });
});

describe('bot candidate blending', () => {
  const inputs: BotCandidateInput[] = [
    { uci: 'e2e4', san: 'e4', maiaProb: 0.5, cpl: 0, historyWeight: 0 },
    { uci: 'd2d4', san: 'd4', maiaProb: 0.3, cpl: 20, historyWeight: 0 },
    { uci: 'a2a3', san: 'a3', maiaProb: 0.1, cpl: 150, historyWeight: 0 },
    { uci: 'h2h3', san: 'h3', maiaProb: 0.05, cpl: 400, historyWeight: 0 },
    { uci: 'g2g4', san: 'g4', maiaProb: 0.05, cpl: 600, historyWeight: 0 },
  ];

  it('produces normalized probabilities and blocks gross blunders at every difficulty', () => {
    for (const difficulty of DIFFICULTIES) {
      const decision = blendCandidates(inputs, difficulty, () => 0.5);
      const sum = decision.candidates.reduce((s, c) => s + c.probability, 0);
      expect(sum).toBeCloseTo(1, 10);
      expect(decision.chosen.allowed).toBe(true);
      expect(decision.chosen.probability).toBeGreaterThan(0);
      // 600 cp loss is far outside every quality cap (max 260 at -600).
      const blunder = decision.candidates.find((c) => c.uci === 'g2g4')!;
      expect(blunder.allowed).toBe(false);
      expect(blunder.probability).toBe(0);
    }
  });

  it('tightens quality as difficulty rises: lower caps, shorter odds on weaker moves', () => {
    const caps = DIFFICULTIES.map((d) => blendCandidates(inputs, d, () => 0.5).cplCap);
    expect(caps).toEqual([...caps].sort((a, b) => b - a));
    expect(caps[0]).toBe(260);
    expect(caps[caps.length - 1]).toBe(12);
    const pBest = DIFFICULTIES.map((d) => blendCandidates(inputs, d, () => 0.5).candidates[0].probability);
    expect(pBest[pBest.length - 1]).toBeGreaterThan(pBest[0]);
    // At +600 only the 0-loss move is inside the 12 cp cap.
    const hard = blendCandidates(inputs, 600, () => 0.5);
    expect(hard.candidates.filter((c) => c.allowed).map((c) => c.uci)).toEqual(['e2e4']);
    expect(hard.candidates[0].probability).toBeCloseTo(1, 10);
    // At -600, the 150 cp move is still allowed (realistic inaccuracy).
    const soft = blendCandidates(inputs, -600, () => 0.5);
    expect(soft.candidates.find((c) => c.uci === 'a2a3')!.allowed).toBe(true);
  });

  it('mixes history with Maia and lets history steer toward a playable known move', () => {
    const withoutHistory = blendCandidates(inputs, 0, () => 0.5);
    const withHistory = blendCandidates(
      inputs.map((c) => ({ ...c, historyWeight: c.uci === 'd2d4' ? 120 : 0 })),
      0,
      () => 0.5,
    );
    const pD4 = (d: ReturnType<typeof blendCandidates>) => d.candidates.find((c) => c.uci === 'd2d4')!.probability;
    const pE4 = (d: ReturnType<typeof blendCandidates>) => d.candidates.find((c) => c.uci === 'e2e4')!.probability;
    expect(withHistory.lambda).toBeGreaterThan(0);
    expect(pD4(withHistory)).toBeGreaterThan(pD4(withoutHistory));
    expect(pE4(withHistory)).toBeLessThan(pE4(withoutHistory));
    // A heavily known 900 cp blunder is still excluded by Stockfish quality filtering.
    const badHistory = blendCandidates(
      inputs.map((c) => ({ ...c, historyWeight: c.uci === 'g2g4' ? 5000 : 0 })),
      0,
      () => 0.5,
    );
    expect(badHistory.candidates.find((c) => c.uci === 'g2g4')!.allowed).toBe(false);
    // With no history at all, lambda is zero.
    expect(withoutHistory.lambda).toBe(0);
  });

  it('tilts move choice toward attacking moves for aggressive players', () => {
    const styleInputs: BotCandidateInput[] = [
      { uci: 'e2e4', san: 'e4', maiaProb: 0.55, cpl: 0, historyWeight: 0, styleSignal: 0 },
      { uci: 'd2d4', san: 'd4', maiaProb: 0.35, cpl: 0, historyWeight: 0, styleSignal: 0.7 },
      { uci: 'a2a3', san: 'a3', maiaProb: 0.1, cpl: 50, historyWeight: 0, styleSignal: 0 },
    ];
    const prob = (d: ReturnType<typeof blendCandidates>, uci: string) => d.candidates.find((c) => c.uci === uci)!.probability;
    const aggressive = blendCandidates(styleInputs, 0, () => 0.5, 80);
    const calm = blendCandidates(styleInputs, 0, () => 0.5, 20);
    expect(prob(aggressive, 'd2d4')).toBeGreaterThan(prob(calm, 'd2d4'));
    expect(prob(aggressive, 'e2e4')).toBeLessThan(prob(calm, 'e2e4'));
  });

  it('follows a player opening repertoire after normalized game weights are built into the book', async () => {
    const games = Array.from({ length: 20 }, (_, i) =>
      game(`d${i}`, {
        moves: ['d4', 'd5', 'c4', 'e6'],
        ucis: ['d2d4', 'd7d5', 'c2c4', 'e7e6'],
      }),
    );
    const acct = account('acct', games);
    const data = buildBlendData([acct], configFor([['acct', 100]]));
    const maia = {
      predict: async () => ({ e2e4: 0.85, d2d4: 0.1, g1f3: 0.03, b1c3: 0.02 }),
    } as unknown as MaiaClient;
    const sf = {
      analyze: async () => ({
        bestMove: 'e2e4',
        lines: [
          { multipv: 1, depth: 8, cp: 20, mate: null, pv: ['e2e4'] },
          { multipv: 2, depth: 8, cp: 20, mate: null, pv: ['d2d4'] },
        ],
      }),
    } as unknown as StockfishClient;
    const result = await chooseBotMove({
      chess: new Chess(),
      book: data.book,
      difficulty: 0,
      baseElo: 1700,
      historyUcis: [],
      remainingSec: 0,
      rng: () => 0.5,
      maia,
      sf,
    });
    const prob = (uci: string) => result.decision.candidates.find((c) => c.uci === uci)!.probability;
    expect(result.usedBook).toBe(true);
    expect(result.decision.lambda).toBeGreaterThan(0.4);
    expect(prob('d2d4')).toBeGreaterThan(prob('e2e4'));
  });

  it('follows its opening book in the opening, even when Maia prefers another move', () => {
    const decision = blendCandidates(
      inputs,
      600,
      () => 0.99,
      80,
      { d2d4: 3, a2a3: 1 },
    );
    expect(decision.chosen.uci).toBe('a2a3');
    expect(decision.lambda).toBe(1);
    expect(decision.bookTopProb).toBeCloseTo(0.75, 10);
    expect(decision.candidates.find((c) => c.uci === 'e2e4')!.allowed).toBe(false);
    expect(decision.candidates.find((c) => c.uci === 'g2g4')!.probability).toBe(0);
  });

  it('lists the top 3 bot moves with their real play percentages', () => {
    const bookDecision = blendCandidates(inputs, 600, () => 0.99, 80, { d2d4: 3, a2a3: 1 });
    const bookTop = topBotMoves(bookDecision, bookDecision.chosen.uci);
    expect(bookTop.map((m) => m.san)).toEqual(['d4', 'a3']);
    expect(bookTop.map((m) => m.rank)).toEqual([1, 2]);
    expect(bookTop[0].probability).toBeCloseTo(0.75, 10);
    expect(bookTop[1].probability).toBeCloseTo(0.25, 10);
    expect(bookTop[0].chosen).toBe(false);
    expect(bookTop[1].chosen).toBe(true);

    const blended = blendCandidates(inputs, -600, () => 0.5);
    const top = topBotMoves(blended, blended.chosen.uci);
    expect(top).toHaveLength(3);
    expect(top.map((m) => m.probability)).toEqual([...top].map((m) => m.probability).sort((a, b) => b - a));
    expect(top.reduce((sum, m) => sum + m.probability, 0)).toBeLessThanOrEqual(1);
    expect(top.every((m) => m.probability > 0)).toBe(true);
    expect(top.some((m) => m.chosen)).toBe(true);
  });

  it('reports a decision preview before the bot plays its move', async () => {
    const tal = getLegend('tal')!;
    const book = buildLegendBook(tal);
    const chess = new Chess();
    chess.move('e4');
    chess.move('c5');
    const maia = {
      predict: async () => ({ d2d4: 0.6, g1f3: 0.1, b1c3: 0.1, f1c4: 0.1, d1h5: 0.1 }),
    } as unknown as MaiaClient;
    const sf = {
      analyze: async () => ({
        bestMove: 'd2d4',
        lines: [
          { multipv: 1, depth: 8, cp: 20, mate: null, pv: ['d2d4'] },
          { multipv: 2, depth: 8, cp: 80, mate: null, pv: ['g1f3'] },
        ],
      }),
    } as unknown as StockfishClient;
    let preview: Parameters<NonNullable<Parameters<typeof chooseBotMove>[0]['onDecision']>>[0] | null = null;
    const result = await chooseBotMove({
      chess,
      book,
      difficulty: 600,
      baseElo: 2580,
      historyUcis: ['e2e4', 'c7c5'],
      remainingSec: 0,
      rng: () => 0.5,
      maia,
      sf,
      onDecision: (value) => {
        preview = value;
      },
    });
    expect(preview).not.toBeNull();
    expect(preview!.fen).toBe(chess.fen());
    expect(preview!.uci).toBe(result.uci);
    expect(preview!.usedBook).toBe(true);
    const top = topBotMoves(preview!.decision, preview!.uci);
    expect(top.length).toBeGreaterThan(0);
    expect(top[0].probability).toBeCloseTo(1, 10);
  });

  it('opens a legend bot with the legend signature lines', async () => {
    const tal = getLegend('tal')!;
    const book = buildLegendBook(tal);
    const chess = new Chess();
    chess.move('e4');
    chess.move('c5');
    const maia = {
      predict: async () => ({ d2d4: 0.6, g1f3: 0.1, b1c3: 0.1, f1c4: 0.1, d1h5: 0.1 }),
    } as unknown as MaiaClient;
    const sf = {
      analyze: async () => ({
        bestMove: 'd2d4',
        lines: [
          { multipv: 1, depth: 8, cp: 20, mate: null, pv: ['d2d4'] },
          { multipv: 2, depth: 8, cp: 80, mate: null, pv: ['g1f3'] },
        ],
      }),
    } as unknown as StockfishClient;
    const result = await chooseBotMove({
      chess,
      book,
      difficulty: 600,
      baseElo: 2580,
      historyUcis: ['e2e4', 'c7c5'],
      remainingSec: 0,
      rng: () => 0.5,
      maia,
      sf,
    });
    expect(result.usedBook).toBe(true);
    expect(result.uci).toBe('g1f3');
    expect(result.decision.lambda).toBe(1);
  });

  it('keeps following the legend book after the opening phase while still in the line', async () => {
    const fischer = getLegend('fischer')!;
    const book = buildLegendBook(fischer);
    // Fischer's Ruy Lopez line through 10...c5 (20 plies): the next move is 11.d4.
    const historyUcis = [
      'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1', 'f8e7',
      'f1e1', 'b7b5', 'a4b3', 'd7d6', 'c2c3', 'e8g8', 'h2h3', 'c6a5', 'b3c2', 'c7c5',
    ];
    const { finalFen } = replayUcis(historyUcis, START_FEN);
    const chess = new Chess(finalFen);
    expect(phaseForPly(finalFen, historyUcis.length)).toBe('middlegame');
    const maia = {
      predict: async () => ({ c2c3: 0.6, b1c3: 0.3, a2a3: 0.1 }),
    } as unknown as MaiaClient;
    const sf = {
      analyze: async () => ({
        bestMove: 'c2c3',
        lines: [
          { multipv: 1, depth: 8, cp: 20, mate: null, pv: ['c2c3'] },
          { multipv: 2, depth: 8, cp: 90, mate: null, pv: ['d2d4'] },
        ],
      }),
    } as unknown as StockfishClient;
    const result = await chooseBotMove({
      chess,
      book,
      difficulty: 600,
      baseElo: 2600,
      historyUcis,
      remainingSec: 0,
      rng: () => 0.99,
      maia,
      sf,
    });
    expect(result.usedBook).toBe(true);
    expect(result.uci).toBe('d2d4');
    expect(result.decision.lambda).toBe(1);
  });

  it('samples deterministically from the blended distribution', () => {
    const low = blendCandidates(inputs, 0, () => 0);
    expect(low.chosen.uci).toBe('e2e4');
    const high = blendCandidates(inputs, -600, () => 0.999999);
    const lastAllowed = [...high.candidates].reverse().find((c) => c.allowed)!;
    expect(high.chosen.uci).toBe(lastAllowed.uci);
  });

  it('maps difficulty offsets onto the Maia Elo conditioning and labels', () => {
    expect(effectiveMaiaElo(1500, -600)).toBe(900);
    expect(effectiveMaiaElo(1500, 0)).toBe(1500);
    expect(effectiveMaiaElo(1500, 600)).toBe(2100);
    expect(effectiveMaiaElo(2400, 600)).toBe(2600); // upper clamp
    expect(effectiveMaiaElo(700, -600)).toBe(600); // lower clamp
    expect(formatDifficulty(-200)).toBe('−200');
    expect(formatDifficulty(400)).toBe('+400');
    expect(formatDifficulty(0)).toBe('±0');
    for (const d of DIFFICULTIES) expect(isDifficulty(d)).toBe(true);
    expect(isDifficulty(100)).toBe(false);
  });
});

describe('simulated thinking time', () => {
  const base = {
    legalCount: 20,
    phase: 'middlegame' as const,
    bookTopProb: 0,
    historicalMedianSec: 3,
    remainingSec: 300,
    uncertaintyCp: 30,
    rng: () => 0.5,
  };

  it('grows with position complexity and shrinks for familiar book moves and quick mode', () => {
    const baseline = estimateThinkTimeMs(base);
    const moreMoves = estimateThinkTimeMs({ ...base, legalCount: 45 });
    const moreUncertainty = estimateThinkTimeMs({ ...base, uncertaintyCp: 120 });
    const bookMove = estimateThinkTimeMs({ ...base, bookTopProb: 0.9 });
    const quick = estimateThinkTimeMs({ ...base, thinkMode: 'quick' });
    expect(baseline).toBeGreaterThan(0);
    expect(moreMoves).toBeGreaterThan(baseline);
    expect(moreUncertainty).toBeGreaterThan(baseline);
    expect(bookMove).toBeLessThan(baseline);
    expect(quick).toBeLessThan(baseline);
  });

  it('anchors on historical clock usage per phase', () => {
    const fast = estimateThinkTimeMs({ ...base, historicalMedianSec: 1 });
    const slow = estimateThinkTimeMs({ ...base, historicalMedianSec: 10 });
    expect(slow).toBeGreaterThan(fast * 5);
    const opening = estimateThinkTimeMs({ ...base, phase: 'opening', historicalMedianSec: null });
    const endgame = estimateThinkTimeMs({ ...base, phase: 'endgame', historicalMedianSec: null });
    expect(opening).toBeGreaterThan(0);
    expect(endgame).toBeGreaterThan(0);
  });

  it('never plans to use a large slice of a low clock or time on a dead clock', () => {
    const lowClock = estimateThinkTimeMs({ ...base, historicalMedianSec: 20, remainingSec: 5 });
    expect(lowClock).toBeLessThanOrEqual(5 * 0.12 * 1000 + 1);
    expect(estimateThinkTimeMs({ ...base, remainingSec: 0 })).toBe(0);
    expect(estimateThinkTimeMs({ ...base, remainingSec: null })).toBeGreaterThan(0);
    // Realistic ceiling of 10 seconds even with a huge historical median.
    const capped = estimateThinkTimeMs({ ...base, historicalMedianSec: 100, legalCount: 60, uncertaintyCp: 200, remainingSec: 3600 });
    expect(capped).toBeLessThanOrEqual(10000);
    expect(capped).toBeGreaterThanOrEqual(400);
  });
});
