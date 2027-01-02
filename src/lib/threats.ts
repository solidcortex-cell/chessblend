import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color } from '../types';
import { PIECE_NAMES, PIECE_VALUES, kingSquare, seeGain, uciToMove } from './chess';

export type ThreatKind = 'mate' | 'check' | 'capture';

export interface Threat {
  from: string;
  to: string;
  kind: ThreatKind;
  san: string;
  attacker: PieceSymbol;
  victim: PieceSymbol | null;
  label: string;
  color: string;
}

export interface ThreatReport {
  mover: Color;
  sideToMove: Color;
  givenCheck: boolean;
  checkmate: boolean;
  /** New capture or mate threats created by the move. */
  threats: Threat[];
  /** Number of threats that were already there before the move. */
  ongoingCount: number;
  /** Short lines about material, centre control, mobility and kings. */
  dynamics: string[];
  summary: string;
}

const CENTRE = new Set(['d4', 'e4', 'd5', 'e5']);
const THREAT_COLOR: Record<ThreatKind, string> = {
  mate: '#ff4d4d',
  check: '#ff9f43',
  capture: '#f7d36b',
};
const THREAT_ORDER: Record<ThreatKind, number> = { mate: 0, check: 1, capture: 2 };

function otherSide(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

function sideName(color: Color): string {
  return color === 'w' ? 'White' : 'Black';
}

function pieceName(type: PieceSymbol): string {
  return PIECE_NAMES[type].toLowerCase();
}

/** FEN with the side to move set to `side`, so we can list that side's moves. */
function fenForSide(fen: string, side: Color): string {
  const parts = fen.split(' ');
  parts[1] = side;
  parts[3] = '-';
  return parts.join(' ');
}

function legalMovesFor(fen: string, side: Color): Move[] {
  try {
    return new Chess(fenForSide(fen, side)).moves({ verbose: true });
  } catch {
    return [];
  }
}

function threatLabel(move: Move, kind: ThreatKind): string {
  if (kind === 'mate') return `Threatens ${move.san} — checkmate on ${move.to}.`;
  const victim = move.captured ? `the ${pieceName(move.captured)} on ${move.to}` : `the piece on ${move.to}`;
  if (kind === 'check') return `Threatens ${move.san} — captures ${victim} with check.`;
  return `Threatens ${move.san} — captures ${victim}.`;
}

/** All immediate capture and mate-in-one threats for `mover` in this position. */
function collectThreats(fen: string, mover: Color): Threat[] {
  const fenForMover = fenForSide(fen, mover);
  let board: Chess;
  try {
    board = new Chess(fenForMover);
  } catch {
    return [];
  }
  let moves: Move[];
  try {
    moves = board.moves({ verbose: true });
  } catch {
    return [];
  }
  const found: Threat[] = [];
  const seen = new Set<string>();
  for (const move of moves) {
    if (move.color !== mover) continue;
    const isCapture = !!move.captured;
    let isMate = move.san.includes('#');
    if (!isMate) {
      try {
        const test = new Chess(fenForMover);
        const played = test.move({ from: move.from, to: move.to, promotion: move.promotion ?? 'q' });
        isMate = test.isCheckmate();
        // A quiet move is only a threat if it would be checkmate next move.
        if (!isCapture) {
          if (!isMate) continue;
        } else {
          // A capture is a real threat only when it wins material after the
          // best recapture (positive SEE), not when it simply trades pieces.
          const victim = played.captured ? PIECE_VALUES[played.captured] : 0;
          const promotion = played.promotion ? PIECE_VALUES[played.promotion] - 1 : 0;
          const recapture = seeGain(test.fen(), played.to as Square);
          if (victim + promotion - recapture < 0.5) continue;
        }
      } catch {
        continue;
      }
    }
    const kind: ThreatKind = isMate ? 'mate' : move.san.includes('+') ? 'check' : 'capture';
    const key = `${move.from}-${move.to}-${kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({
      from: move.from,
      to: move.to,
      kind,
      san: move.san,
      attacker: move.piece,
      victim: move.captured ?? null,
      label: threatLabel(move, kind),
      color: THREAT_COLOR[kind],
    });
  }
  found.sort((a, b) => {
    const kindDiff = THREAT_ORDER[a.kind] - THREAT_ORDER[b.kind];
    if (kindDiff !== 0) return kindDiff;
    const valueDiff = (b.victim ? PIECE_VALUES[b.victim] : 0) - (a.victim ? PIECE_VALUES[a.victim] : 0);
    if (valueDiff !== 0) return valueDiff;
    return `${a.from}${a.to}`.localeCompare(`${b.from}${b.to}`);
  });
  return found;
}

function materialFor(fen: string, color: Color): number {
  let total = 0;
  for (const ch of fen.split(' ')[0]) {
    const lower = ch.toLowerCase() as PieceSymbol;
    if (!(lower in PIECE_VALUES)) continue;
    if ((color === 'w' && ch === ch.toUpperCase()) || (color === 'b' && ch === ch.toLowerCase())) {
      total += PIECE_VALUES[lower];
    }
  }
  return total;
}

function centreControl(fen: string, color: Color): number {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return 0;
  }
  let count = 0;
  for (const square of CENTRE) {
    try {
      const occupant = chess.get(square as Square);
      // A piece standing on a central square controls it. Other central
      // squares are controlled only when a piece attacks them.
      if ((occupant && occupant.color === color) || chess.attackers(square as Square, color).length > 0) count += 1;
    } catch {
      /* ignore a square lookup that fails on a strange position */
    }
  }
  return count;
}

function kingStatus(fen: string, color: Color): string {
  const square = kingSquare(fen, color);
  if (!square) return 'missing';
  if (square === (color === 'w' ? 'g1' : 'g8')) return 'castled kingside';
  if (square === (color === 'w' ? 'c1' : 'c8')) return 'castled queenside';
  const homeRank = color === 'w' ? '1' : '8';
  if (square[1] === homeRank && square[0] === 'e') return `uncastled on ${square}`;
  return `on ${square}`;
}

/**
 * Analyse the position after the given move. It finds the new capture and mate
 * threats for the side that just moved, and describes the board dynamics.
 */
export function buildThreatReport(fenBefore: string, uci: string): ThreatReport | null {
  try {
    const before = new Chess(fenBefore);
    const mover = before.turn();
    before.move(uciToMove(uci));
    const fenAfter = before.fen();
    const after = new Chess(fenAfter);
    const opponent = otherSide(mover);
    const checkmate = after.isCheckmate();
    const givenCheck = after.inCheck();

    let threats: Threat[] = [];
    let ongoingCount = 0;
    if (!checkmate) {
      const beforeThreats = collectThreats(fenBefore, mover);
      const afterThreats = collectThreats(fenAfter, mover);
      const beforeKeys = new Set(beforeThreats.map((t) => `${t.from}-${t.to}-${t.kind}`));
      threats = afterThreats.filter((t) => !beforeKeys.has(`${t.from}-${t.to}-${t.kind}`));
      ongoingCount = afterThreats.length - threats.length;
    }
    const shownThreats = threats.slice(0, 6);

    const whiteMaterial = materialFor(fenAfter, 'w');
    const blackMaterial = materialFor(fenAfter, 'b');
    const whiteCentre = centreControl(fenAfter, 'w');
    const blackCentre = centreControl(fenAfter, 'b');
    const whiteMobility = legalMovesFor(fenAfter, 'w').length;
    const blackMobility = legalMovesFor(fenAfter, 'b').length;

    const initiativeLine = checkmate
      ? 'Checkmate: the opponent has no legal reply.'
      : givenCheck
        ? `${sideName(mover)} gives check, so ${sideName(opponent)} must respond.`
        : shownThreats.length > 0
          ? `${sideName(mover)} has ${shownThreats.length} new threat${shownThreats.length === 1 ? '' : 's'}; ${sideName(opponent)} to move.`
          : `No new capture or mate threat; ${sideName(opponent)} to move.`;
    const materialDiff = whiteMaterial - blackMaterial;
    const materialLine =
      materialDiff === 0
        ? `Material is level (${whiteMaterial} points each).`
        : `${materialDiff > 0 ? 'White' : 'Black'} leads by ${Math.abs(materialDiff)} point${Math.abs(materialDiff) === 1 ? '' : 's'} of material.`;
    const centreMobilityLine = `Centre: White ${whiteCentre}/4, Black ${blackCentre}/4. Mobility: White ${whiteMobility} legal moves, Black ${blackMobility}.`;
    const kingLine = `Kings: White ${kingStatus(fenAfter, 'w')}; Black ${kingStatus(fenAfter, 'b')}.`;
    const dynamics = [initiativeLine, materialLine, centreMobilityLine, kingLine];

    return {
      mover,
      sideToMove: after.turn(),
      givenCheck,
      checkmate,
      threats: shownThreats,
      ongoingCount,
      dynamics,
      summary: dynamics.join(' '),
    };
  } catch {
    return null;
  }
}
