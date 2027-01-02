import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color } from '../types';
import { PIECE_NAMES, PIECE_VALUES, describeGameOver, seeGain, uciToMove } from './chess';
import type { RecklessResult } from './engine';
import {
  buildCandidateLines,
  buildTacticsPlan,
  type AnalysisCandidate,
  type OpeningPlan,
  type PlanIdea,
} from './analysisBoard';

export interface TacticMotif {
  kind: 'mate' | 'check' | 'capture' | 'fork' | 'pin' | 'skewer' | 'loose' | 'none';
  title: string;
  detail: string;
  squares: string[];
}

export interface TacticCandidate extends AnalysisCandidate {
  tags: string[];
  explanation: string;
}

export interface TacticArrow {
  from: string;
  to: string;
  color: string;
}

export interface TacticsFinderReport {
  fen: string;
  depth: number;
  sideToMove: Color;
  sideName: string;
  lastMoveSan: string | null;
  opening: OpeningPlan;
  summary: string;
  motifs: TacticMotif[];
  ideas: PlanIdea[];
  candidates: TacticCandidate[];
  arrows: TacticArrow[];
  terminalReason: string | null;
}

const CANDIDATE_COLORS = ['#8be36b', '#6bb3ff', '#f7d36b'];

function sideName(color: Color): string {
  return color === 'w' ? 'White' : 'Black';
}

function pieceName(type: PieceSymbol): string {
  return PIECE_NAMES[type].toLowerCase();
}

function opponentOf(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

interface PinGeometry {
  pins: { front: string; back: string; frontType: PieceSymbol; backType: PieceSymbol; absolute: boolean }[];
  skewers: { front: string; back: string; frontType: PieceSymbol; backType: PieceSymbol }[];
}

/** Slider pins and skewers currently made by `color`. */
function pinSkewers(chess: Chess, color: Color): PinGeometry {
  const pins: PinGeometry['pins'] = [];
  const skewers: PinGeometry['skewers'] = [];
  const board = chess.board();
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece || piece.color !== color || !['b', 'r', 'q'].includes(piece.type)) continue;
      for (const [df, dr] of dirs) {
        const ray: { f: number; r: number }[] = [];
        let cf = f + df;
        let cr = r + dr;
        while (cf >= 0 && cf < 8 && cr >= 0 && cr < 8) {
          ray.push({ f: cf, r: cr });
          cf += df;
          cr += dr;
        }
        const occupied = ray.map((p) => board[p.r][p.f]).filter(Boolean) as NonNullable<(typeof board)[number][number]>[];
        if (occupied.length < 2) continue;
        const front = occupied[0];
        const back = occupied[1];
        if (front.color === color || back.color === color) continue;
        // A king in front is a royal skewer: check forces the king away and
        // exposes the piece behind it.
        if (front.type === 'k') {
          if (back.type !== 'k') {
            skewers.push({ front: front.square, back: back.square, frontType: front.type, backType: back.type });
          }
          continue;
        }
        if (back.type === 'k') {
          // Absolute pin: the front piece may not legally leave the line.
          pins.push({ front: front.square, back: back.square, frontType: front.type, backType: back.type, absolute: true });
        } else if (PIECE_VALUES[front.type] < PIECE_VALUES[back.type]) {
          // Relative pin: moving is legal, but it loses the more valuable piece behind.
          pins.push({ front: front.square, back: back.square, frontType: front.type, backType: back.type, absolute: false });
        } else if (PIECE_VALUES[front.type] > PIECE_VALUES[back.type]) {
          // Skewer: the more valuable front piece must move and exposes the piece behind.
          skewers.push({ front: front.square, back: back.square, frontType: front.type, backType: back.type });
        }
      }
    }
  }
  return { pins, skewers };
}

function forkTargets(after: Chess, mover: Color, from: Square, movedValue: number): string[] {
  const targetSquares: string[] = [];
  let total = 0;
  for (const row of after.board()) {
    for (const cell of row) {
      if (!cell || cell.color === mover || cell.type === 'p') continue;
      const attackers = after.attackers(cell.square, mover);
      if (!attackers.includes(from)) continue;
      targetSquares.push(cell.square);
      total += PIECE_VALUES[cell.type];
    }
  }
  if (targetSquares.length < 2 || total < movedValue) return [];
  return targetSquares;
}

function winningCaptures(fen: string, legal: Move[]): { san: string; gain: number; to: string }[] {
  const out: { san: string; gain: number; to: string }[] = [];
  for (const move of legal) {
    if (!move.captured) continue;
    try {
      const next = new Chess(fen);
      const played = next.move({ from: move.from, to: move.to, promotion: move.promotion ? 'q' : undefined });
      const recapture = seeGain(next.fen(), played.to as Square);
      const value = PIECE_VALUES[move.captured] + (move.promotion ? PIECE_VALUES[move.promotion] - 1 : 0);
      const gain = Math.round((value - recapture) * 10) / 10;
      if (gain >= 1) out.push({ san: played.san, gain, to: move.to });
    } catch {
      /* skip a move that cannot be replayed */
    }
  }
  return out.sort((a, b) => b.gain - a.gain);
}

function looseOpponentPieces(fen: string, mover: Color): { square: string; type: PieceSymbol }[] {
  const chess = new Chess(fen);
  const opponent = opponentOf(mover);
  const out: { square: string; type: PieceSymbol }[] = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== opponent || cell.type === 'k') continue;
      try {
        const attacked = chess.attackers(cell.square, mover).length > 0;
        const defended = chess.attackers(cell.square, opponent).length > 0;
        if (attacked && !defended) out.push({ square: cell.square, type: cell.type });
      } catch {
        /* ignore an attacker lookup that fails on a strange position */
      }
    }
  }
  return out.sort((a, b) => PIECE_VALUES[b.type] - PIECE_VALUES[a.type]);
}

function buildMotifs(fen: string, chess: Chess, turn: Color, legal: Move[]): TacticMotif[] {
  const motifs: TacticMotif[] = [];

  const mateMoves = legal.filter((m) => m.san.includes('#'));
  if (mateMoves.length) {
    motifs.push({
      kind: 'mate',
      title: 'Mate in one',
      detail: `${sideName(turn)} can play ${mateMoves.slice(0, 3).map((m) => m.san).join(', ')} for checkmate.`,
      squares: mateMoves.slice(0, 3).map((m) => m.to),
    });
  }

  const checks = legal.filter((m) => (m.san.includes('+') || m.san.includes('#')) && !mateMoves.includes(m));
  if (checks.length) {
    motifs.push({
      kind: 'check',
      title: 'Forcing checks',
      detail: `${sideName(turn)} can give check with ${checks.slice(0, 4).map((m) => m.san).join(', ')}. Checks force a reply, so check them first.`,
      squares: checks.slice(0, 4).map((m) => m.to),
    });
  }

  const captures = winningCaptures(fen, legal);
  if (captures.length) {
    motifs.push({
      kind: 'capture',
      title: 'Winning captures',
      detail: captures
        .slice(0, 4)
        .map((capture) => `${capture.san} wins about ${capture.gain} pawn${capture.gain === 1 ? '' : 's'} on ${capture.to}`)
        .join('; ') + '. These captures win material, even after the best recapture.',
      squares: captures.slice(0, 4).map((capture) => capture.to),
    });
  }

  const forks: { san: string; squares: string[] }[] = [];
  for (const move of legal) {
    try {
      const next = new Chess(fen);
      const played = next.move({ from: move.from, to: move.to, promotion: move.promotion });
      const movedValue = PIECE_VALUES[(played.promotion ?? played.piece) as PieceSymbol];
      const targets = forkTargets(next, turn, played.to as Square, movedValue);
      if (targets.length >= 2) forks.push({ san: played.san, squares: targets });
    } catch {
      /* skip a move that cannot be replayed */
    }
  }
  if (forks.length) {
    const shown = forks.slice(0, 3);
    motifs.push({
      kind: 'fork',
      title: 'Fork ideas',
      detail: shown
        .map((fork) => `${fork.san} attacks ${fork.squares.map((square) => square).join(' and ')} at the same time`)
        .join('; ') + '. A fork hits two targets at once, so the opponent cannot save both.',
      squares: [...new Set(shown.flatMap((fork) => fork.squares))].slice(0, 4),
    });
  }

  const geometry = pinSkewers(chess, turn);
  if (geometry.pins.length) {
    const pins = geometry.pins.slice(0, 2);
    motifs.push({
      kind: 'pin',
      title: 'Pin',
      detail: pins
        .map((pin) =>
          pin.absolute
            ? `The ${pieceName(pin.frontType)} on ${pin.front} is absolutely pinned to the king on ${pin.back} and cannot move off the line`
            : `The ${pieceName(pin.frontType)} on ${pin.front} is relatively pinned to the ${pieceName(pin.backType)} on ${pin.back}; it can move, but that loses the more valuable piece behind`,
        )
        .join('; ') + '.',
      squares: pins.flatMap((pin) => [pin.front, pin.back]),
    });
  }
  if (geometry.skewers.length) {
    const skewers = geometry.skewers.slice(0, 2);
    motifs.push({
      kind: 'skewer',
      title: 'Skewer',
      detail: skewers
        .map(
          (skewer) =>
            `The ${pieceName(skewer.frontType)} on ${skewer.front} is in front of the ${pieceName(skewer.backType)} on ${skewer.back}`,
        )
        .join('; ') + '. Attack the front piece, and the less valuable piece behind it is exposed when the front piece moves.',
      squares: skewers.flatMap((skewer) => [skewer.front, skewer.back]),
    });
  }

  const loose = looseOpponentPieces(fen, turn);
  if (loose.length) {
    const shown = loose.slice(0, 3);
    motifs.push({
      kind: 'loose',
      title: 'Loose pieces',
      detail: shown
        .map((piece) => `the ${pieceName(piece.type)} on ${piece.square}`)
        .join(', ') + `. ${shown.length === 1 ? 'This piece is' : 'These pieces are'} attacked and ${shown.length === 1 ? 'has' : 'have'} no defender, so ${shown.length === 1 ? 'it must move or be defended' : 'they must move or be defended'}.`,
      squares: shown.map((piece) => piece.square),
    });
  }

  if (!motifs.length) {
    motifs.push({
      kind: 'none',
      title: 'No immediate tactic',
      detail: `${sideName(turn)} has no mate in one, winning capture, fork, pin, skewer or loose enemy piece right now. Use the ideas below to improve the position.`,
      squares: [],
    });
  }
  return motifs;
}

function tagsForMove(fen: string, uci: string, turn: Color): string[] {
  let before: Chess;
  try {
    before = new Chess(fen);
  } catch {
    return [];
  }
  const victim = before.get(uci.slice(2, 4) as Square);
  let move: Move;
  try {
    move = before.move(uciToMove(uci));
  } catch {
    return [];
  }
  const after = new Chess(before.fen());
  const tags: string[] = [];
  if (move.san.includes('#')) tags.push('Checkmate');
  else if (move.san.includes('+')) tags.push('Check');

  if (victim) {
    const recapture = seeGain(after.fen(), move.to as Square);
    const value = PIECE_VALUES[victim.type] + (move.promotion ? PIECE_VALUES[move.promotion] - 1 : 0);
    const gain = Math.round((value - recapture) * 10) / 10;
    if (gain >= 1) tags.push(`Wins about ${gain} pawn${gain === 1 ? '' : 's'}`);
    else tags.push('Captures a piece');
  }
  if (move.promotion) tags.push(`Promotes to ${pieceName(move.promotion)}`);
  if (move.isKingsideCastle() || move.isQueensideCastle()) tags.push('Castles the king');

  try {
    const movedValue = PIECE_VALUES[(move.promotion ?? move.piece) as PieceSymbol];
    const targets = forkTargets(after, turn, move.to as Square, movedValue);
    if (targets.length >= 2) tags.push(`Fork on ${targets.slice(0, 3).join(' and ')}`);
  } catch {
    /* ignore a failed fork check */
  }

  try {
    const beforeGeometry = pinSkewers(new Chess(fen), turn);
    const afterGeometry = pinSkewers(after, turn);
    const key = (p: { front: string; back: string }) => `${p.front}:${p.back}`;
    const oldPins = new Set(beforeGeometry.pins.map(key));
    const oldSkewers = new Set(beforeGeometry.skewers.map(key));
    if (afterGeometry.pins.some((p) => !oldPins.has(key(p)))) tags.push('Creates a pin');
    if (afterGeometry.skewers.some((p) => !oldSkewers.has(key(p)))) tags.push('Creates a skewer');
  } catch {
    /* ignore a failed pin check */
  }

  const enemyQueen = after
    .board()
    .flat()
    .find((cell) => cell && cell.color === opponentOf(turn) && cell.type === 'q');
  if (enemyQueen) {
    try {
      if (after.attackers(enemyQueen.square, turn).includes(move.to as Square)) tags.push(`Attacks the queen on ${enemyQueen.square}`);
    } catch {
      /* ignore an attacker lookup that fails on a strange position */
    }
  }

  if (!tags.length) tags.push('Quiet move; no immediate check, capture or new pin found');
  return tags;
}

function candidateExplanation(candidate: AnalysisCandidate, tags: string[]): string {
  const line = candidate.pvSan ? `Main line: ${candidate.pvSan}.` : '';
  const evaluation = `Reckless evaluates this at ${candidate.evalText} from White's side.`;
  return [candidate.idea, `Tactical notes: ${tags.join('; ')}.`, line, evaluation].filter(Boolean).join(' ');
}

/**
 * Build a detailed tactics and ideas report for the side to move in `fen`.
 * The board motifs are found from the position; the candidate moves and their
 * main lines come from Reckless.
 */
export function buildTacticsFinder(input: {
  fen: string;
  movesSan: string[];
  lastMoveSan?: string | null;
  depth: number;
  analysis: RecklessResult | null;
}): TacticsFinderReport {
  const { fen, depth, analysis } = input;
  const lastMoveSan = input.lastMoveSan?.trim() || null;
  const plan = buildTacticsPlan({ fen, movesSan: input.movesSan, depth, analysis });

  let chess: Chess | null = null;
  try {
    chess = new Chess(fen);
  } catch {
    chess = null;
  }

  if (!chess) {
    return {
      fen,
      depth,
      sideToMove: plan.sideToMove,
      sideName: plan.sideName,
      lastMoveSan,
      opening: plan.opening,
      summary: 'This position cannot be read, so there are no tactics or ideas to show.',
      motifs: [{ kind: 'none', title: 'Invalid position', detail: 'The board FEN is not valid.', squares: [] }],
      ideas: [],
      candidates: [],
      arrows: [],
      terminalReason: 'Invalid position',
    };
  }

  const turn = chess.turn();
  const side = sideName(turn);
  if (chess.isGameOver()) {
    const reason = describeGameOver(chess).reason || 'Game over';
    return {
      fen,
      depth,
      sideToMove: turn,
      sideName: side,
      lastMoveSan,
      opening: plan.opening,
      summary: `The game is over (${reason.toLowerCase()}). There are no next moves to find tactics for.`,
      motifs: [],
      ideas: plan.positionIdeas,
      candidates: [],
      arrows: [],
      terminalReason: reason,
    };
  }

  let legal: Move[] = [];
  try {
    legal = chess.moves({ verbose: true });
  } catch {
    legal = [];
  }

  const motifs = buildMotifs(fen, chess, turn, legal);
  const baseCandidates = buildCandidateLines(fen, analysis, 3);
  const candidates: TacticCandidate[] = baseCandidates.map((candidate) => {
    const tags = tagsForMove(fen, candidate.uci, turn);
    return { ...candidate, tags, explanation: candidateExplanation(candidate, tags) };
  });
  const arrows: TacticArrow[] = candidates.map((candidate, index) => ({
    from: candidate.uci.slice(0, 2),
    to: candidate.uci.slice(2, 4),
    color: CANDIDATE_COLORS[index % CANDIDATE_COLORS.length],
  }));

  const top = candidates[0];
  const summary = top
    ? `${lastMoveSan ? `After ${lastMoveSan}, ` : ''}${side} to move. Reckless (depth ${depth}) prefers ${top.label}: ${top.idea} The evaluation is ${top.evalText} from White's side.`
    : `${lastMoveSan ? `After ${lastMoveSan}, ` : ''}${side} to move. Reckless (depth ${depth}) did not return a candidate line for this position.`;

  return {
    fen,
    depth,
    sideToMove: turn,
    sideName: side,
    lastMoveSan,
    opening: plan.opening,
    summary,
    motifs,
    ideas: plan.positionIdeas,
    candidates,
    arrows,
    terminalReason: null,
  };
}
