/**
 * Build src/data/puzzlePool.json from the open Lichess puzzle data hosted by
 * the SchachKenner project (CC0). Every selected puzzle is validated from its
 * FEN and UCI line, then its hosted PGN is downloaded and checked against the
 * index (PuzzleId, FEN, Rating, Solution). The PGN text and URL are kept in
 * the output for provenance.
 *
 * Usage: node scripts/build-puzzles.mjs
 */
import { writeFile } from 'node:fs/promises';
import { Chess } from 'chess.js';

const BASE = 'https://raw.githubusercontent.com/BucciMobile/SchachKenner/main';
const FILES = ['data/puzzles/easy.json', 'data/puzzles/hard.json'];
const PER_TIER = 120;
const PGN_CONCURRENCY = 16;

function validPuzzle(p) {
  if (!p || typeof p.fen !== 'string' || !Array.isArray(p.moves) || !p.moves.length) return false;
  if (!Array.isArray(p.san) || p.san.length !== p.moves.length) return false;
  if (p.moves.length > 7 || p.moves.length % 2 === 0) return false;
  if (p.moves.some((uci) => typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8]$/.test(uci))) return false;
  if (typeof p.rating !== 'number' || !Number.isFinite(p.rating)) return false;
  try {
    const chess = new Chess(p.fen);
    const side = chess.turn();
    if (p.side && p.side !== side) return false;
    for (const uci of p.moves) {
      const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
      if (!move) return false;
    }
    return chess.turn() !== side;
  } catch {
    return false;
  }
}

function spread(items, count) {
  if (items.length <= count) return items;
  const picked = [];
  for (let i = 0; i < count; i++) picked.push(items[Math.floor((i * items.length) / count)]);
  return picked;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, worker);
  await Promise.all(workers);
  return results;
}

function header(text, name) {
  const match = text.match(new RegExp(`^\\[${name} "(.*)"\\]$`, 'm'));
  return match ? match[1] : null;
}

async function fetchVerifiedPgn(id, puzzle) {
  if (!puzzle.pgn) throw new Error(`Puzzle ${id} has no PGN path`);
  const url = `${BASE}/${puzzle.pgn}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not fetch PGN for ${id}: ${res.status}`);
  const text = await res.text();
  const fail = (what) => {
    throw new Error(`PGN mismatch for ${id}: ${what}`);
  };
  if (header(text, 'PuzzleId') !== id) fail('PuzzleId');
  if (header(text, 'FEN') !== puzzle.fen) fail('FEN');
  if (header(text, 'Solution')?.replace(/\s+/g, ' ').trim() !== puzzle.moves.join(' ')) fail('Solution');
  if (header(text, 'SolutionSAN')?.replace(/\s+/g, ' ').trim() !== puzzle.san.join(' ')) fail('SolutionSAN');
  if (Number(header(text, 'Rating')) !== puzzle.rating) fail('Rating');
  if (header(text, 'SetUp') !== '1') fail('SetUp');
  return text;
}

const entries = new Map();
for (const file of FILES) {
  const res = await fetch(`${BASE}/${file}`);
  if (!res.ok) throw new Error(`Could not fetch ${file}: ${res.status}`);
  const json = await res.json();
  for (const [id, puzzle] of Object.entries(json.puzzles ?? {})) entries.set(id, puzzle);
}

const all = [...entries.entries()].filter(([, p]) => validPuzzle(p));
const byRating = (a, b) => a[1].rating - b[1].rating || a[0].localeCompare(b[0]);
const pools = {
  beginner: all.filter(([, p]) => p.rating < 1200).sort(byRating),
  hard: all.filter(([, p]) => p.rating >= 1700 && p.rating < 2400).sort(byRating),
  grandmaster: all.filter(([, p]) => p.rating >= 2400).sort(byRating),
};

async function buildTier(tier) {
  const picked = spread(pools[tier], PER_TIER);
  const rows = await mapLimit(picked, PGN_CONCURRENCY, async ([id, p]) => {
    const pgn = await fetchVerifiedPgn(id, p);
    return {
      id,
      tier,
      rating: p.rating,
      fen: p.fen,
      solution: p.moves,
      san: p.san,
      themes: String(p.themes ?? '').split(' ').filter(Boolean).slice(0, 5),
      gameUrl: p.gameUrl ?? null,
      pgnUrl: `${BASE}/${p.pgn}`,
      pgn,
    };
  });
  console.log(`${tier}: ${rows.length} puzzles selected from ${pools[tier].length} valid candidates (${picked.length} PGNs verified)`);
  return rows;
}

const out = {
  source: 'https://database.lichess.org/#puzzles',
  license: 'CC0-1.0',
  note: 'Lichess puzzle database sample with verified PGN text from the SchachKenner open collection.',
  beginner: await buildTier('beginner'),
  hard: await buildTier('hard'),
  grandmaster: await buildTier('grandmaster'),
};

await writeFile(new URL('../src/data/puzzlePool.json', import.meta.url), JSON.stringify(out));
console.log('Wrote src/data/puzzlePool.json');
