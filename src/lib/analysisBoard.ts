import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color } from '../types';
import {
  PIECE_NAMES,
  PIECE_VALUES,
  describeGameOver,
  formatEval,
  materialBalance,
  phaseForPly,
  seeGain,
  uciToMove,
} from './chess';
import type { StockfishLine, StockfishResult } from './engine';
import { classifyOpening, openingFamily, openingVariation } from './openings';

/* --------------------------------- Helpers -------------------------------- */

function sideNameFor(color: Color): string {
  return color === 'w' ? 'White' : 'Black';
}

interface SimplePiece {
  square: string;
  type: PieceSymbol;
  color: Color;
}

function listPieces(chess: Chess): SimplePiece[] {
  const pieces: SimplePiece[] = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) pieces.push({ square: cell.square, type: cell.type, color: cell.color });
    }
  }
  return pieces;
}

function moveLabelAt(fen: string, san: string): string {
  const parts = fen.split(' ');
  const side = parts[1] === 'b' ? 'b' : 'w';
  const number = Number(parts[5]) || 1;
  return side === 'w' ? `${number}. ${san}` : `${number}... ${san}`;
}

/**
 * Turn a UCI principal variation into readable SAN moves, e.g.
 * "1. e4 e5 2. Nf3". Invalid or illegal moves stop the line.
 */
export function formatPvSan(fen: string, pv: string[], maxPlies = 10): string {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return '';
  }
  const parts: string[] = [];
  let whiteToMove = chess.turn() === 'w';
  let moveNumber = Number(fen.split(' ')[5]) || 1;
  for (const uci of pv.slice(0, maxPlies)) {
    try {
      if (whiteToMove) parts.push(`${moveNumber}.`);
      else if (parts.length === 0) parts.push(`${moveNumber}...`);
      const move = chess.move(uciToMove(uci));
      parts.push(move.san);
      if (whiteToMove) whiteToMove = false;
      else {
        whiteToMove = true;
        moveNumber++;
      }
    } catch {
      break;
    }
  }
  return parts.join(' ');
}

/** A short, grounded description of what the first move of a line does. */
function ideaForMove(fenBefore: string, uci: string): string {
  let before: Chess;
  try {
    before = new Chess(fenBefore);
  } catch {
    return '';
  }
  const turn = before.turn();
  const opponent: Color = turn === 'w' ? 'b' : 'w';
  const victim = before.get(uci.slice(2, 4) as Square);
  let move: Move;
  try {
    move = before.move(uciToMove(uci));
  } catch {
    return '';
  }
  const chessAfter = new Chess(before.fen());
  const pieces = listPieces(chessAfter);

  if (move.san.includes('#')) return 'Checkmate. The opposing king has no legal reply.';

  const bits: string[] = [];
  if (move.promotion) {
    bits.push(`Promotes the pawn on ${move.to} to a ${PIECE_NAMES[move.promotion].toLowerCase()}.`);
  }
  if (victim) {
    const recapture = seeGain(before.fen(), move.to as Square);
    const value = PIECE_VALUES[victim.type] + (move.promotion ? PIECE_VALUES[move.promotion] - 1 : 0);
    const gain = value - recapture;
    if (gain >= 1) bits.push(`Wins about ${gain} pawn${gain === 1 ? '' : 's'} of material with the capture on ${move.to}.`);
    else bits.push(`Captures on ${move.to}, but the opponent can recapture.`);
  }
  if (move.san.includes('+')) bits.push('Gives check, so the opponent must answer at once.');
  if (move.flags.includes('k') || move.flags.includes('q')) bits.push('Moves the king away from the centre and brings the rook into play.');
  if (!bits.length) {
    const enemyQueen = pieces.find((p) => p.type === 'q' && p.color === opponent);
    if (enemyQueen) {
      const attacksQueen = chessAfter
        .moves({ verbose: true })
        .some((m) => m.from === move.to && m.to === enemyQueen.square);
      if (attacksQueen) bits.push(`Attacks the queen on ${enemyQueen.square}.`);
    }
  }
  if (!bits.length) bits.push('Improves the piece placement without an immediate capture or check.');
  return bits.join(' ');
}

export interface AnalysisCandidate {
  rank: number;
  uci: string;
  san: string;
  /** e.g. "12. Nf3" or "12... Nf3". */
  label: string;
  /** Centipawns from White's point of view. */
  cpWhite: number;
  /** Mate distance from White's point of view: positive = White mates. */
  mateWhite: number | null;
  /** Evaluation from White's point of view, e.g. "+1.20" or "M3". */
  evalText: string;
  pvSan: string;
  pvUci: string[];
  idea: string;
}

function buildCandidate(
  fen: string,
  line: StockfishLine,
  rank: number,
  turn: Color,
  fallbackBest?: string,
): AnalysisCandidate | null {
  const firstUci = line.pv[0] || fallbackBest || '';
  if (!firstUci) return null;
  let san: string;
  try {
    const chess = new Chess(fen);
    san = chess.move(uciToMove(firstUci)).san;
  } catch {
    return null;
  }
  const cpWhite = turn === 'w' ? line.cp : -line.cp;
  const mateWhite = line.mate === null ? null : turn === 'w' ? line.mate : -line.mate;
  const pv = line.pv.length ? line.pv : [firstUci];
  return {
    rank,
    uci: firstUci,
    san,
    label: moveLabelAt(fen, san),
    cpWhite,
    mateWhite,
    evalText: formatEval(cpWhite),
    pvSan: formatPvSan(fen, pv, 10),
    pvUci: pv.slice(0, 10),
    idea: ideaForMove(fen, firstUci),
  };
}

/** Top engine lines as display candidates for the side to move. */
export function buildCandidateLines(fen: string, analysis: StockfishResult | null, limit = 3): AnalysisCandidate[] {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return [];
  }
  const turn = chess.turn();
  const out: AnalysisCandidate[] = [];
  const source = analysis?.lines ?? [];
  for (let i = 0; i < source.length && out.length < limit; i++) {
    const candidate = buildCandidate(fen, source[i], i + 1, turn, analysis?.bestMove);
    if (candidate) out.push(candidate);
  }
  return out;
}

/* ----------------------------- Refutation finder ---------------------------- */

export interface RefutationReport {
  fen: string;
  depth: number;
  sideToMove: Color;
  sideName: string;
  lastMoveSan: string | null;
  /** True when the game is already over and there is no reply. */
  terminalReason: string | null;
  summary: string;
  lines: AnalysisCandidate[];
}

/**
 * Build candidate refutations for the position on the board. Each line is a
 * Stockfish top reply for the side to move. When the board has a last move,
 * the lines are the candidate refutations of that move.
 */
export function buildRefutationReport(input: {
  fen: string;
  lastMoveSan?: string | null;
  depth: number;
  analysis: StockfishResult | null;
}): RefutationReport {
  const { fen, depth, analysis } = input;
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return {
      fen,
      depth,
      sideToMove: 'w',
      sideName: 'White',
      lastMoveSan: null,
      terminalReason: 'Invalid position',
      summary: 'This position cannot be read, so there is no reply to refute.',
      lines: [],
    };
  }
  const turn = chess.turn();
  const sideName = sideNameFor(turn);
  const lastMoveSan = input.lastMoveSan?.trim() || null;

  if (chess.isGameOver()) {
    const reason = describeGameOver(chess).reason || 'Game over';
    return {
      fen,
      depth,
      sideToMove: turn,
      sideName,
      lastMoveSan,
      terminalReason: reason,
      summary: `The game is over (${reason.toLowerCase()}). There is no reply to refute on this board.`,
      lines: [],
    };
  }

  const lines = buildCandidateLines(fen, analysis, 3);

  let summary: string;
  if (!lines.length) {
    summary = `Stockfish (depth ${depth}) did not return a reply line for ${sideName} in this position.`;
  } else {
    const top = lines[0];
    if (lastMoveSan) {
      summary = `Stockfish (depth ${depth}) gives ${sideName} ${lines.length} candidate refutation${lines.length === 1 ? '' : 's'} of ${lastMoveSan}. The top reply is ${top.label}: ${top.idea} The evaluation is ${top.evalText} from White's side.`;
    } else {
      summary = `No move has been played on this board yet, so there is no last move to refute. Stockfish (depth ${depth}) gives the top choices for ${sideName}. The first choice is ${top.label}: ${top.idea} The evaluation is ${top.evalText} from White's side.`;
    }
  }

  return {
    fen,
    depth,
    sideToMove: turn,
    sideName,
    lastMoveSan,
    terminalReason: null,
    summary,
    lines,
  };
}

/* ------------------------------ Tactics planner ----------------------------- */

export interface PlanIdea {
  title: string;
  detail: string;
}

export interface OpeningPlan {
  known: boolean;
  name: string;
  eco: string | null;
  family: string | null;
  variation: string | null;
  plans: string[];
  /** Which side the plan ideas are written for, or null when unclear. */
  planSide: Color | null;
}

export interface TacticsPlan {
  fen: string;
  depth: number;
  sideToMove: Color;
  sideName: string;
  phase: 'opening' | 'middlegame' | 'endgame';
  /** Material from White's point of view. */
  materialWhite: number;
  opening: OpeningPlan;
  positionIdeas: PlanIdea[];
  engineMoves: AnalysisCandidate[];
  summary: string;
}

const GENERIC_OPENING_PLANS = [
  'Develop the knights and bishops toward the centre before you start an attack.',
  'Castle early to move the king away from the centre, then connect the rooks.',
  'Contest or control the four central squares: d4, e4, d5 and e5.',
  'Put rooks on open or half-open files and look for a useful pawn break.',
];

const GAMBIT_PLANS = [
  'Gambit idea: give a pawn for fast development and open lines.',
  'Bring every piece out with tempo and castle short before the opponent can trade pieces.',
  'Attack the uncastled king while your pieces are active.',
  'If the attack slows down, be ready to win the pawn back.',
];

const OPENING_RULES: { test: RegExp; plans: string[]; side: Color }[] = [
  {
    test: /italian/i,
    side: 'w',
    plans: [
      'Develop with Nf3 and Bc4, then castle short. The bishop on c4 looks at the weak f7 square.',
      'Build a pawn centre with c3 and d4, or play d3 and Re1 for a slow build-up.',
      'Put a rook on e1 after castling and bring the queen toward the kingside.',
      'Watch the ...d5 break: meet it with exd5 or close the centre with d3.',
    ],
  },
  {
    test: /ruy lopez/i,
    side: 'w',
    plans: [
      'The bishop on b5 puts pressure on the knight c6, which guards e5. Castle short early.',
      'Play d4 at the right time to open the centre, and put a rook on e1.',
      'If Black plays ...a6, retreat the bishop to a4 or b3 and keep the pressure on c6.',
      'Watch ...b5 and ...Bc5; answer with c3 and d4.',
    ],
  },
  {
    test: /sicilian/i,
    side: 'b',
    plans: [
      'Fight for the d4 square with ...c5 and ...d6, so White cannot build a big centre without a challenge.',
      'Trade on d4 to open the half-open c-file, then put a rook on c8.',
      'Attack on the queenside with ...b5 and ...a5, especially if White castles long.',
      'Trade the c-pawn for White’s d-pawn when it opens lines for your pieces.',
    ],
  },
  {
    test: /french/i,
    side: 'b',
    plans: [
      'Build a solid pawn chain with ...d5 and ...e6, then hit the centre with ...c5.',
      'The ...e6 pawn locks the light-squared bishop behind the chain. Free it with ...b6 and ...Ba6, or ...Bd7–...Bb5.',
      'Castle short and put rooks on the c-file and e-file.',
      'If White pushes e5, play ...c5 at once to attack the base of the chain.',
    ],
  },
  {
    test: /caro-kann/i,
    side: 'b',
    plans: [
      'Support the pawn on d5 with ...c6 and put the light-squared bishop on f5 before ...e6.',
      'Castle short, then aim for ...c5 or ...e6 to free the position.',
      'Keep the bishop on f5 safe with ...h6 and ...Bh7 if White attacks it.',
      'Attack the base of the centre with ...c5 or ...e6 at the right time.',
    ],
  },
  {
    test: /scandinavian/i,
    side: 'b',
    plans: [
      'The early queen sortie costs time. Move the queen to a5 or d6, then develop and castle short.',
      'Put pressure on d4 with ...Nf6 and ...c5 or ...e6.',
      'Develop the bishops before you castle.',
      'Look for ...Bg4 and ...e5 to free the game.',
    ],
  },
  {
    test: /king's indian attack/i,
    side: 'w',
    plans: [
      'Set up Nf3, g3, Bg2 and castle short, then build with d3 and e4.',
      'Use e5 to gain space and attack on the kingside.',
      'Bring the knight to d2-f1-g3 or c4; the knight has several good squares.',
      'Push f4-f5 to open the f-file when the king is castled.',
    ],
  },
  {
    test: /king's indian/i,
    side: 'b',
    plans: [
      'Fianchetto the king’s bishop with ...g6 and ...Bg7, then castle short.',
      'Strike the centre with ...e5, or ...c5 against a queenside build-up.',
      'Attack on the kingside with ...f5 when White castles short.',
      'Attack on the queenside with ...b5 and ...c5 when White castles long.',
    ],
  },
  {
    test: /nimzo-?indian/i,
    side: 'b',
    plans: [
      'Pin the knight on c3 with ...Bb4 to fight for control of e4.',
      'Build a solid centre with ...d5 and ...c5, then castle short.',
      'Trade the bishop for the knight when it gives you the bishop pair or doubles White\u2019s pawns.',
      'Use ...b6 and ...Bb7 to put pressure on e4.',
    ],
  },
  {
    test: /queen's gambit/i,
    side: 'w',
    plans: [
      'Play c4 to challenge the d5 pawn and fight for the centre.',
      'Develop the bishop and knight before you castle short.',
      'Use a minority attack with b4–b5 or a central break with e4 to create a target.',
      'Put rooks on the c-file and d-file once the centre opens.',
    ],
  },
  {
    test: /benko/i,
    side: 'b',
    plans: [
      'Give the b-pawn for open files and long-lasting queenside pressure with ...a6 and ...b5.',
      'Put rooks on the a-file and b-file and attack c3 and d4.',
      'Fianchetto the bishop with ...g6 and ...Bg7 or develop with ...e6 and ...Be7.',
      'Castle short and keep the initiative; do not hurry to win material back.',
    ],
  },
  {
    test: /catalan/i,
    side: 'w',
    plans: [
      'Fianchetto the bishop with g3 and Bg2; it aims at b7 and the long diagonal.',
      'Support the centre with d4 and castle short.',
      'Use the open c-file or a kingside attack with Re1, Qe2 and e4.',
      'Avoid blocking the bishop; keep the centre flexible.',
    ],
  },
  {
    test: /slav/i,
    side: 'b',
    plans: [
      'Support the pawn on d5 with ...c6 and develop the light-squared bishop to f5 before ...e6.',
      'Castle short and aim for ...c5 or ...e6 to free the position.',
      'Put pressure on White\u2019s c4 and d4 pawns.',
      'Use ...Nbd7 and ...Nb6 to attack c4.',
    ],
  },
  {
    test: /grünfeld|grunfeld/i,
    side: 'b',
    plans: [
      'Strike the centre with ...d5 and ...c5 against White\u2019s d4 pawn.',
      'Fianchetto the bishop with ...g6 and ...Bg7; it watches the long diagonal.',
      'Trade the knight on d5 with ...Nxd5 to open lines for your pieces.',
      'Put rooks on the c-file and d-file after the pawns come off.',
    ],
  },
  {
    test: /dutch/i,
    side: 'b',
    plans: [
      'Play ...f5 to take space and control e4.',
      'Develop with ...Nf6, ...e6 and ...Be7 or ...Bd6, then castle short.',
      'Attack on the kingside with ...Ne4, ...g5 or ...Qg5 when White castles short.',
      'Be ready to answer White\u2019s e4 with ...d5 or ...Nc6.',
    ],
  },
  {
    test: /pirc/i,
    side: 'b',
    plans: [
      'Fianchetto with ...g6 and ...Bg7, then castle short.',
      'Hit the centre with ...c5 or ...e5 after your pieces are active.',
      'Keep the knight on f6 and the bishop on g7 aimed at the centre.',
      'Use ...c6 and ...b5 for queenside space if White pushes e5.',
    ],
  },
  {
    test: /modern defense/i,
    side: 'b',
    plans: [
      'Fianchetto with ...g6 and ...Bg7 and stay flexible.',
      'Strike the centre with ...c5 or ...e5 after you castle short.',
      'Develop the pieces with ...Nh6-f5 or ...e6.',
      'Attack on the queenside with ...b5 when White castles short.',
    ],
  },
  {
    test: /benoni/i,
    side: 'b',
    plans: [
      'Fight for the d4 square with ...c5 and ...e6.',
      'Fianchetto the bishop and put pressure on d4 with ...Bg7 and ...Nf6.',
      'Use the half-open e-file and c-file for your rooks.',
      'Play ...b5 to clear the queenside and open the a6-f1 diagonal.',
    ],
  },
  {
    test: /english opening/i,
    side: 'w',
    plans: [
      'Control d5 and the dark squares. Fianchetto the bishop with g3 and Bg2, or b3 and Bb2.',
      'Castle short, then build a centre with d4 or e4.',
      'Put rooks on the open files and press on the d-file.',
      'Stop Black\u2019s ...d5 or ...c5 break before it frees the position.',
    ],
  },
  {
    test: /london system/i,
    side: 'w',
    plans: [
      'Build the triangle: d4, Nf3, Bf4, e3 and c3. Then castle short.',
      'Develop the knight to d2 and aim for e5 or a queenside attack with b4.',
      'Trade the dark-squared bishop before ...e6 or ...Bd6 blocks it.',
      'Use rooks on the e-file and open files against the opponent king.',
    ],
  },
  {
    test: /vienna/i,
    side: 'w',
    plans: [
      'Develop with e4, Nc3 and Bc4, then castle short.',
      'Push f4 or d4 to open lines against the f7 square.',
      'Look for Ng5 and Qh5 threats if Black leaves f7 weak.',
      'If Black plays ...Nf6, answer with f4 or Bc4 and keep the attack.',
    ],
  },
  {
    test: /scotch/i,
    side: 'w',
    plans: [
      'Play d4 to open the centre and exchange pawns on d4.',
      'Develop the bishop to c4 and castle short quickly.',
      'Use the open d-file and a rook on d1 or e1.',
      'Watch for Nf5, Ng5 and Qh5 ideas against f7.',
    ],
  },
  {
    test: /petrov/i,
    side: 'w',
    plans: [
      'The symmetrical position is solid; avoid early queen sorties.',
      'Develop pieces, castle short and look for a later d4 or c4 to gain space.',
      'Support the pawn on e4 with d3 or Nc3 so it does not become a target.',
      'Aim for the endgame if Black keeps the symmetry.',
    ],
  },
  {
    test: /philidor/i,
    side: 'b',
    plans: [
      'Keep a solid centre with ...d6 and ...Nf6, then develop with ...Be7 and castle short.',
      'Free the game with ...c6 or ...c5 at the right time.',
      'Develop the light-squared bishop before ...e6 or ...exd4 closes the centre.',
      'Use ...Re8 and ...Bf8 to defend the king.',
    ],
  },
  {
    test: /king's gambit/i,
    side: 'w',
    plans: [
      'Offer the f-pawn to open the f-file and fight for the centre.',
      'Develop the knight to f3 and the bishop to c4 before you castle short.',
      'Attack f7 and the opponent king on the half-open f-file.',
      'If Black accepts, do not spend time winning the pawn back unless it improves your position.',
    ],
  },
  {
    test: /queen's indian/i,
    side: 'b',
    plans: [
      'Fight for the centre with ...e6, ...b6 and ...Bb7.',
      'Develop the bishop to b7 and put pressure on d4 along the long diagonal.',
      'Use ...Bb4 or ...Ba6 to trade off an active White bishop.',
      'Castle short and aim for ...c5 or ...d5 to free the position.',
    ],
  },
  {
    test: /queen's pawn|trompowsky|colle|torre/i,
    side: 'w',
    plans: [
      'Support the pawn on d4 and contest the centre with e4 or c4.',
      'Develop the bishop to f4, g5 or g2, then castle short.',
      'Use e4 or c4 to gain space and open lines for your pieces.',
      'Trade off the opponent\u2019s active pieces to reach a good endgame.',
    ],
  },
  {
    test: /r[eé]ti/i,
    side: 'w',
    plans: [
      'Control d5 with Nf3 and c4 or b3 and Bb2.',
      'Castle short and keep the centre flexible.',
      'Choose between d4 and e4 after seeing how Black develops.',
      'Use the bishop on g2 or b2 to pressure the long diagonal.',
    ],
  },
  {
    test: /nimzo-larsen/i,
    side: 'w',
    plans: [
      'Develop the bishop to b2 with b3; it controls e5 and the long diagonal.',
      'Castle short and keep the pawn centre flexible with c4 or e4.',
      'Put rooks on open files and aim at the opponent king.',
      'Avoid weakening the dark squares around your own king.',
    ],
  },
  {
    test: /bird opening/i,
    side: 'w',
    plans: [
      'Push f4 to control e5, then develop with Nf3, b3, Bb2 and g3 with Bg2.',
      'Castle short and attack on the kingside with f5 or Ne5.',
      'Watch ...d5 and ...e4, which hit the base of your setup.',
      'Use the open f-file for a rook when the f-pawns trade.',
    ],
  },
  {
    test: /polish opening/i,
    side: 'w',
    plans: [
      'Push b4 to take space on the queenside and control a5 and c5.',
      'Fianchetto the bishop to b2 and keep the centre flexible with d4 or e4.',
      'Castle short and develop the knight to f3 and the bishop to e2 or c4.',
      'Use a queenside attack with a4 and b5 if Black castles short.',
    ],
  },
  {
    test: /king's pawn/i,
    side: 'w',
    plans: [
      'Take space in the centre with e4 and support the pawn with Nf3, Bc4 and d4 (or d3).',
      'Develop the knights and bishops before you attack.',
      'Castle short early and connect the rooks.',
      'Watch the f7 square: it is the weakest point in Black\u2019s camp.',
    ],
  },
];

/** Plans for the named opening, with a simple fallback for unknown lines. */
export function openingPlansFor(name: string): string[] {
  if (!name) return GENERIC_OPENING_PLANS;
  for (const rule of OPENING_RULES) {
    if (rule.test.test(name)) return rule.plans;
  }
  if (/gambit/i.test(name)) return GAMBIT_PLANS;
  return GENERIC_OPENING_PLANS;
}

/** Which side the opening plan ideas are written for. */
export function openingPlanSideFor(name: string): Color | null {
  if (!name) return null;
  for (const rule of OPENING_RULES) {
    if (rule.test.test(name)) return rule.side;
  }
  return null;
}

function passedPawnsFor(pieces: SimplePiece[], color: Color): string[] {
  const ownPawns = pieces.filter((p) => p.type === 'p' && p.color === color);
  const enemyPawns = pieces.filter((p) => p.type === 'p' && p.color !== color);
  const out: string[] = [];
  for (const pawn of ownPawns) {
    const file = pawn.square.charCodeAt(0);
    const rank = Number(pawn.square[1]);
    const blocked = enemyPawns.some((enemy) => {
      const enemyFile = enemy.square.charCodeAt(0);
      const enemyRank = Number(enemy.square[1]);
      if (Math.abs(enemyFile - file) > 1) return false;
      return color === 'w' ? enemyRank > rank : enemyRank < rank;
    });
    if (!blocked) out.push(pawn.square);
  }
  return out;
}

function captureGains(fen: string, moves: Move[]): { san: string; gain: number }[] {
  const out: { san: string; gain: number }[] = [];
  for (const move of moves) {
    const captured = move.captured;
    if (!captured) continue;
    try {
      const next = new Chess(fen);
      const played = next.move({ from: move.from, to: move.to, promotion: move.promotion });
      const recapture = seeGain(next.fen(), move.to as Square);
      const value = PIECE_VALUES[captured] + (move.promotion ? PIECE_VALUES[move.promotion] - 1 : 0);
      const gain = Math.round((value - recapture) * 10) / 10;
      if (gain >= 1) out.push({ san: played.san, gain });
    } catch {
      /* skip a move that cannot be replayed */
    }
  }
  return out.sort((a, b) => b.gain - a.gain);
}

/**
 * Build a plan for the position on the board. Opening ideas come from the
 * opening name in the bundled table; board ideas and candidate moves come
 * from the position and the Stockfish lines. Nothing is invented.
 */
export function buildTacticsPlan(input: {
  fen: string;
  movesSan: string[];
  depth: number;
  analysis: StockfishResult | null;
}): TacticsPlan {
  let chess: Chess;
  try {
    chess = new Chess(input.fen);
  } catch {
    const opening: OpeningPlan = {
      known: false,
      name: 'No named opening yet',
      eco: null,
      family: null,
      variation: null,
      plans: GENERIC_OPENING_PLANS,
      planSide: null,
    };
    return {
      fen: input.fen,
      depth: input.depth,
      sideToMove: 'w',
      sideName: 'White',
      phase: 'opening',
      materialWhite: 0,
      opening,
      positionIdeas: [{ title: 'Invalid position', detail: 'This position cannot be read, so there is no plan to build.' }],
      engineMoves: [],
      summary: 'This position cannot be read, so there is no plan to build.',
    };
  }

  const turn = chess.turn();
  const sideName = sideNameFor(turn);
  const phase = phaseForPly(input.fen, input.movesSan.length);
  const materialWhite = materialBalance(input.fen);
  const openingInfo = classifyOpening(input.movesSan);
  const opening: OpeningPlan = openingInfo
    ? {
        known: true,
        name: openingInfo.name,
        eco: openingInfo.eco,
        family: openingFamily(openingInfo.name),
        variation: openingVariation(openingInfo.name),
        plans: openingPlansFor(openingInfo.name),
        planSide: openingPlanSideFor(openingInfo.name),
      }
    : {
        known: false,
        name: 'No named opening yet',
        eco: null,
        family: null,
        variation: null,
        plans: GENERIC_OPENING_PLANS,
        planSide: null,
      };

  const positionIdeas: PlanIdea[] = [];

  if (chess.isGameOver()) {
    const reason = describeGameOver(chess).reason || 'Game over';
    positionIdeas.push({ title: 'Game over', detail: `${reason}. There are no more moves to plan from this position.` });
    return {
      fen: input.fen,
      depth: input.depth,
      sideToMove: turn,
      sideName,
      phase,
      materialWhite,
      opening,
      positionIdeas,
      engineMoves: [],
      summary: `The game is over (${reason.toLowerCase()}). There is no plan to continue from this position.`,
    };
  }

  const engineMoves = buildCandidateLines(input.fen, input.analysis, 3);

  const pieces = listPieces(chess);
  const diff = turn === 'w' ? materialWhite : -materialWhite;
  if (diff === 0) {
    positionIdeas.push({ title: 'Material', detail: 'Material is equal. Look for a small positional gain or a tactic.' });
  } else if (diff > 0) {
    positionIdeas.push({
      title: 'Material',
      detail: `${sideName} is ahead by about ${diff} pawn${diff === 1 ? '' : 's'}. Trade pieces when it helps you convert the advantage.`,
    });
  } else {
    positionIdeas.push({
      title: 'Material',
      detail: `${sideName} is behind by about ${Math.abs(diff)} pawn${Math.abs(diff) === 1 ? '' : 's'}. Look for activity, a tactic, or a way to win the material back.`,
    });
  }

  const rights = input.fen.split(' ')[2] ?? '-';
  const canCastle =
    turn === 'w' ? rights.includes('K') || rights.includes('Q') : rights.includes('k') || rights.includes('q');
  if (canCastle && phase !== 'endgame') {
    positionIdeas.push({
      title: 'King safety',
      detail: `${sideName} can still castle. Castling moves the king away from the centre and brings a rook into play.`,
    });
  }

  const backRank = turn === 'w' ? '1' : '8';
  const undeveloped = pieces.filter(
    (p) => p.color === turn && (p.type === 'n' || p.type === 'b') && p.square[1] === backRank,
  ).length;
  if (phase === 'opening' && undeveloped >= 1) {
    positionIdeas.push({
      title: 'Development',
      detail: `${sideName} still has ${undeveloped} minor piece${undeveloped === 1 ? '' : 's'} on the back rank. Bring ${undeveloped === 1 ? 'it' : 'them'} toward the centre.`,
    });
  }

  const passed = passedPawnsFor(pieces, turn);
  if (passed.length) {
    const shown = passed.slice(0, 2).join(' and ');
    positionIdeas.push({
      title: 'Passed pawn',
      detail: `No enemy pawn blocks or guards the pawn on ${shown}. Push it or support it with a rook.`,
    });
  }

  const ownRookOnFile = pieces.find(
    (p) => p.color === turn && p.type === 'r' && !pieces.some((q) => q.color === turn && q.type === 'p' && q.square[0] === p.square[0]),
  );
  if (ownRookOnFile) {
    positionIdeas.push({
      title: 'Open file',
      detail: `The rook on ${ownRookOnFile.square} has no own pawn on the ${ownRookOnFile.square[0]}-file. Put rooks on open or half-open files.`,
    });
  }

  let legal: Move[] = [];
  try {
    legal = chess.moves({ verbose: true });
  } catch {
    legal = [];
  }

  const mates = legal.filter((m) => m.san.includes('#'));
  if (mates.length) {
    positionIdeas.push({
      title: 'Checkmates to look at',
      detail: `${mates.slice(0, 3).map((m) => m.san).join(', ')}. These moves end the game at once.`,
    });
  }
  const checks = legal.filter((m) => m.san.includes('+'));
  if (checks.length) {
    positionIdeas.push({
      title: 'Checks to look at',
      detail: `${checks.slice(0, 3).map((m) => m.san).join(', ')}. Checks force a reply, so check them first.`,
    });
  }

  const gains = captureGains(input.fen, legal);
  if (gains.length) {
    positionIdeas.push({
      title: 'Winning captures',
      detail: `${gains.slice(0, 3).map((g) => `${g.san} (about ${g.gain} pawn${g.gain === 1 ? '' : 's'})`).join(', ')}. These captures win material.`,
    });
  }

  const top = engineMoves[0];
  const summary = `${opening.known ? opening.name : 'No named opening yet'} · ${phase} · ${sideName} to move.${
    top ? ` Engine top choice: ${top.label} (${top.evalText} from White's side).` : ''
  }`;

  return {
    fen: input.fen,
    depth: input.depth,
    sideToMove: turn,
    sideName,
    phase,
    materialWhite,
    opening,
    positionIdeas,
    engineMoves,
    summary,
  };
}
