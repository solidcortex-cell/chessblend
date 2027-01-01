/**
 * Verify ChessBlend's move accuracy and evaluation-bar conversions against the
 * Reckless chess engine (https://github.com/codedeliveryservice/Reckless).
 *
 * Usage:
 *   npm run verify:reckless
 *   (optional: RECKLESS_DEPTH=10 for a faster check)
 *
 * The script runs the bundled Reckless WASM build in Node. Reckless `score cp`/
 * `score mate` values are from the side-to-move's point of view. This script
 * feeds those values into the app's own analysis functions and checks the White
 * and Black accuracy numbers, best-move credits and both sides of the eval bar.
 */
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import initReckless, { Engine } from '../public/engine/reckless.js';
import { clamp, formatEval, replayMoves } from '../src/lib/chess';
import { explainMove } from '../src/lib/explain';
import {
  MATE_CP,
  analyzeGame,
  evalBarWhitePercent,
  evalForWhite,
  recklessAccuracy,
} from '../src/lib/analysis';
import type { Color, StoredGame } from '../src/types';

const depth = Number(process.env.RECKLESS_DEPTH || 12);

const wasmBytes = readFileSync(new URL('../public/engine/reckless_bg.wasm', import.meta.url));
await initReckless({ module_or_path: wasmBytes });
const engine = new Engine();

function mateToCp(mate: number): number {
  if (mate > 0) return 10000 - Math.min(500, mate) * 10;
  if (mate < 0) return -10000 + Math.min(500, Math.abs(mate)) * 10;
  return -10000;
}

function evalWithReckless(fen: string): { cp: number; bestMove: string } {
  const infos: string[] = [];
  engine.reset();
  engine.set_position(fen);
  engine.go_uci(depth, 0, 1, (line: string) => infos.push(String(line)));
  const bestMove = engine.last_bestmove();
  let scoreType = '';
  let scoreValue = 0;
  let depthSeen = 0;
  for (const line of infos) {
    if (line.startsWith('info ') && line.includes(' pv ')) {
      const dm = / depth (\d+)/.exec(line);
      const sm = / score (cp|mate) (-?\d+)/.exec(line);
      if (dm && sm && Number(dm[1]) >= depthSeen) {
        depthSeen = Number(dm[1]);
        scoreType = sm[1];
        scoreValue = Number(sm[2]);
      }
    }
  }
  if (!bestMove) throw new Error(`Reckless returned no move for ${fen}.`);
  return { cp: scoreType === 'mate' ? mateToCp(scoreValue) : scoreValue, bestMove };
}

const rawCache = new Map<string, { cp: number; bestMove: string }>();

function rawEval(fen: string): { cp: number; bestMove: string } {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return { cp: -MATE_CP, bestMove: '' }; // the side to move is mated
  if (chess.isGameOver()) return { cp: 0, bestMove: '' };
  if (!rawCache.has(fen)) rawCache.set(fen, evalWithReckless(fen));
  return rawCache.get(fen)!;
}

function makeGame(id: string, moves: string[], startFen?: string): StoredGame {
  return {
    id,
    recordId: `verify::${id}`,
    accountId: 'verify',
    platform: 'pgn',
    opponent: 'Reckless check',
    playerColor: 'w',
    result: 'win',
    date: 0,
    timeControl: '',
    timeClass: 'other',
    termination: 'checkmate',
    moves,
    startFen,
    importedAt: 1,
  };
}

let failures = 0;
function check(label: string, ok: boolean, detail: string) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}: ${detail}`);
  if (!ok) failures++;
}

async function verifyGame(id: string, moves: string[], startFen?: string) {
  const replay = replayMoves(moves, startFen);
  const raw = replay.positions.map(rawEval);
  const game = await analyzeGame(makeGame(id, moves, startFen), depth, async (fen) => rawEval(fen));

  const expected: Record<Color, { accuracy: number[]; cpl: number[] }> = { w: { accuracy: [], cpl: [] }, b: { accuracy: [], cpl: [] } };
  for (let i = 0; i < replay.moves.length; i++) {
    const move = replay.moves[i];
    const before = raw[i].cp; // side-to-move POV at position i
    const after = -raw[i + 1].cp; // next side-to-move POV flipped to the mover's view
    expected[move.color].accuracy.push(recklessAccuracy(before, after, raw[i].bestMove === replay.ucis[i]));
    expected[move.color].cpl.push(clamp(before - after, 0, 1000));
  }
  const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

  console.log(`\nGame ${id}: ${replay.moves.length} plies${startFen ? ' (custom start FEN)' : ''}`);
  for (const color of ['w', 'b'] as const) {
    const expAcc = mean(expected[color].accuracy);
    const expCpl = mean(expected[color].cpl);
    const actualAcc = game.summary[color].accuracy;
    const actualCpl = game.summary[color].acpl;
    check(
      `${color === 'w' ? 'White' : 'Black'} move accuracy`,
      Math.abs(actualAcc - expAcc) < 1e-9,
      `app ${actualAcc.toFixed(3)}% vs Reckless ${expAcc.toFixed(3)}% (${expected[color].accuracy.length} moves)`,
    );
    check(
      `${color === 'w' ? 'White' : 'Black'} average centipawn loss`,
      Math.abs(actualCpl - expCpl) < 1e-9,
      `app ${actualCpl.toFixed(2)} cp vs Reckless ${expCpl.toFixed(2)} cp`,
    );
  }

  let whiteTurnPositions = 0;
  let blackTurnPositions = 0;
  for (let i = 0; i < replay.positions.length; i++) {
    const fen = replay.positions[i];
    const sideToMove: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    if (sideToMove === 'w') whiteTurnPositions++;
    else blackTurnPositions++;
    const whiteCp = evalForWhite(raw[i].cp, sideToMove);
    const bar = evalBarWhitePercent(whiteCp);
    const directWhiteCp = sideToMove === 'w' ? raw[i].cp : -raw[i].cp;
    const ok =
      whiteCp === directWhiteCp &&
      Number.isFinite(bar) &&
      bar >= 0 &&
      bar <= 100 &&
      Math.abs(evalBarWhitePercent(-whiteCp) - (100 - bar)) < 1e-9;
    if (!ok) check(`evaluation bar at ply ${i}`, false, `${fen} raw=${raw[i].cp} white=${whiteCp} bar=${bar}`);
  }
  check(
    'evaluation bar conversion for both sides',
    whiteTurnPositions > 0 && blackTurnPositions > 0,
    `${whiteTurnPositions} White-to-move and ${blackTurnPositions} Black-to-move positions checked`,
  );
  for (const ply of [0, 1, replay.moves.length - 1, replay.moves.length]) {
    if (ply < 0 || ply >= replay.positions.length) continue;
    const fen = replay.positions[ply];
    const sideToMove: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const whiteCp = evalForWhite(raw[ply].cp, sideToMove);
    console.log(
      `  ply ${ply}: ${sideToMove === 'w' ? 'White' : 'Black'} to move · Reckless ${raw[ply].cp >= 0 ? '+' : ''}${raw[ply].cp} cp (side view) · ` +
        `White view ${formatEval(whiteCp)} · bar White ${evalBarWhitePercent(whiteCp).toFixed(2)}% / Black ${(100 - evalBarWhitePercent(whiteCp)).toFixed(2)}%`,
    );
  }

  // Live accuracy in the Play page uses explainMove, which converts both
  // engine scores to the mover's point of view. Check one White move and one
  // Black move against Reckless.
  for (const index of [0, 1]) {
    if (index >= replay.moves.length) continue;
    const move = replay.moves[index];
    const fenBefore = replay.positions[index];
    const fenAfter = replay.positions[index + 1];
    const explanation = await explainMove({
      fenBefore,
      san: move.san,
      uci: replay.ucis[index],
      ply: index + 1,
      evaluate: async (fen) => rawEval(fen),
    });
    const directBefore = rawEval(fenBefore).cp;
    const directAfter = -rawEval(fenAfter).cp;
    const liveAccuracy = recklessAccuracy(explanation.evalBefore, explanation.evalAfter, explanation.isBest);
    const expectedAccuracy = recklessAccuracy(directBefore, directAfter, raw[index].bestMove === replay.ucis[index]);
    check(
      `${move.color === 'w' ? 'White' : 'Black'} live explanation accuracy (${move.san})`,
      explanation.turn === move.color &&
        explanation.evalBefore === directBefore &&
        explanation.evalAfter === directAfter &&
        explanation.bestUci === raw[index].bestMove &&
        explanation.isBest === (raw[index].bestMove === replay.ucis[index]) &&
        Math.abs(liveAccuracy - expectedAccuracy) < 1e-9,
      `mover POV ${explanation.evalBefore}/${explanation.evalAfter} cp · best ${explanation.bestUci || '-'} · accuracy ${liveAccuracy.toFixed(3)}%`,
    );
  }
}

const operaGame = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'.split(' ');
await verifyGame('opera-mate', operaGame);
await verifyGame('black-to-move-start', ['Kd7', 'Kf2', 'Ke6', 'Kg3'], '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1');

console.log(`\n${failures === 0 ? 'All Reckless verification checks passed.' : `${failures} verification check(s) failed.`}`);
if (failures > 0) process.exit(1);
