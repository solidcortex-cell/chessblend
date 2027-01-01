import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color } from '../types';
import { PIECE_VALUES, seeGain, uciToMove } from './chess';
import type { ReviewMarkerClass } from './moveQuality';

/** The two special board moments: a brilliant move and a blunder. */
export type SpecialAnimationKind = 'brilliant' | 'blunder';

/** The five Brilliant FX looks that can be previewed in the Play menu. */
export type BrilliantFxStyle = 'aura' | 'laser' | 'lightning' | 'nova' | 'phantom';

export interface SpecialExplanation {
  /** Short grandmaster verdict, for example "A sound exchange sacrifice". */
  headline: string;
  /** One or two sentences that explain why the move is brilliant or a blunder. */
  body: string;
}

export interface SpecialAnimation {
  /** Unique id so a new animation restarts the CSS keyframes. */
  id: number;
  kind: SpecialAnimationKind;
  from: string;
  to: string;
  /** Colour of the side that made the move. */
  color: Color;
  /** Piece that moved, used by the slow-motion jump in the FX. */
  piece?: PieceSymbol;
  /** Enemy or loose squares lit with alert frames during the FX. */
  targets?: string[];
  /** Grandmaster-style reason shown with the animation. */
  explanation?: SpecialExplanation;
  /** FX look. Defaults to the dark aura look. */
  style?: BrilliantFxStyle;
}

export type SpecialAnimationTrigger = Omit<SpecialAnimation, 'id'>;

export interface SpecialPreview {
  id: string;
  kind: SpecialAnimationKind;
  style?: BrilliantFxStyle;
  label: string;
  hint: string;
  /** File name inside public/fx/. */
  video: string;
  trigger: SpecialAnimationTrigger;
}

const BRILLIANT_EXPLANATION: SpecialExplanation = {
  headline: 'A sound positional sacrifice',
  body: 'The piece is offered to deflect the defender and open lines against the king. The initiative and active piece coordination are full compensation for the material.',
};

const BLUNDER_EXPLANATION: SpecialExplanation = {
  headline: 'A fatal tactical oversight',
  body: 'The queen is left en prise and the king shelter is fatally weakened. The opponent wins material with tempo and the position collapses.',
};

function brilliantTrigger(style: BrilliantFxStyle): SpecialAnimationTrigger {
  return {
    kind: 'brilliant',
    style,
    from: 'f1',
    to: 'b5',
    color: 'w',
    piece: 'b',
    targets: ['c6', 'd7'],
    explanation: BRILLIANT_EXPLANATION,
  };
}

/** Sample moves for the "Play example" menu. Only the overlay is drawn. */
export const SPECIAL_PREVIEWS: SpecialPreview[] = [
  {
    id: 'brilliant-aura',
    kind: 'brilliant',
    style: 'aura',
    label: 'Brilliant · Dark Aura',
    hint: 'Smoke ring, slow-motion jump and cyan sparks',
    video: 'brilliant-fx.mp4',
    trigger: brilliantTrigger('aura'),
  },
  {
    id: 'brilliant-laser',
    kind: 'brilliant',
    style: 'laser',
    label: 'Brilliant · Laser Tracer',
    hint: 'A cyan orb shoots along a laser beam, like the reference video',
    video: 'brilliant-laser-fx.mp4',
    trigger: brilliantTrigger('laser'),
  },
  {
    id: 'brilliant-lightning',
    kind: 'brilliant',
    style: 'lightning',
    label: 'Brilliant · Lightning Strike',
    hint: 'Cyan lightning bolts jump from the old square to the target',
    video: 'brilliant-lightning-fx.mp4',
    trigger: brilliantTrigger('lightning'),
  },
  {
    id: 'brilliant-nova',
    kind: 'brilliant',
    style: 'nova',
    label: 'Brilliant · Nova Shockwave',
    hint: 'Bright star burst with expanding shockwaves at the target',
    video: 'brilliant-nova-fx.mp4',
    trigger: brilliantTrigger('nova'),
  },
  {
    id: 'brilliant-phantom',
    kind: 'brilliant',
    style: 'phantom',
    label: 'Brilliant · Phantom Trail',
    hint: 'The piece glides and leaves glowing copies behind it',
    video: 'brilliant-phantom-fx.mp4',
    trigger: brilliantTrigger('phantom'),
  },
  {
    id: 'blunder',
    kind: 'blunder',
    label: 'Blunder!!',
    hint: 'Glove slam, white flash, red dark aura and cracks',
    video: 'blunder-fx.mp4',
    trigger: {
      kind: 'blunder',
      from: 'd1',
      to: 'd5',
      color: 'w',
      piece: 'q',
      targets: ['b5', 'f5'],
      explanation: BLUNDER_EXPLANATION,
    },
  },
];

function sideName(color: Color): string {
  return color === 'w' ? 'White' : 'Black';
}

function pieceName(piece: PieceSymbol): string {
  return { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[piece];
}

function pawnsText(pawns: number): string {
  const value = Math.round(pawns * 10) / 10;
  return `${Number.isInteger(value) ? value : value.toFixed(1)} pawn${value === 1 ? '' : 's'}`;
}

/** The biggest immediate capture for the opponent after the move. */
function bestOpponentCapture(
  after: Chess,
  opponent: Color,
): { san: string; to: Square; piece: PieceSymbol; gain: number } | null {
  if (after.turn() !== opponent) return null;
  let best: { san: string; to: Square; piece: PieceSymbol; gain: number } | null = null;
  for (const move of after.moves({ verbose: true })) {
    if (!move.captured) continue;
    let gain = PIECE_VALUES[move.captured];
    try {
      const next = new Chess(after.fen());
      next.move({ from: move.from, to: move.to, promotion: move.promotion });
      gain -= seeGain(next.fen(), move.to as Square);
    } catch {
      continue;
    }
    if (gain >= 1 && (!best || gain > best.gain)) {
      best = { san: move.san, to: move.to as Square, piece: move.captured, gain };
    }
  }
  return best;
}

/** A forced mate in one for the opponent after the move, as SAN. */
function mateInOne(after: Chess, opponent: Color): string | null {
  if (after.turn() !== opponent) return null;
  for (const move of after.moves({ verbose: true })) {
    if (move.san.endsWith('#')) return move.san;
  }
  return null;
}

/** True when the move opens a file for the rook or queen. */
function fileOpenFor(fen: string, file: string, mover: Color): boolean {
  const board = fen.split(' ')[0];
  const col = file.charCodeAt(0) - 97;
  let ownPawns = 0;
  let enemyPawns = 0;
  for (const row of board.split('/')) {
    let index = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        index += Number(ch);
        continue;
      }
      if (index === col) {
        if (ch === (mover === 'w' ? 'P' : 'p')) ownPawns++;
        if (ch === (mover === 'w' ? 'p' : 'P')) enemyPawns++;
      }
      index++;
    }
  }
  return ownPawns === 0 || enemyPawns === 0;
}

/**
 * Build a short grandmaster-style explanation for a brilliant move or a blunder.
 * It uses concrete board features: material offered, checks, mating threats,
 * loose pieces, open files and the engine's evaluation swing.
 */
export function grandmasterExplanation(input: {
  kind: SpecialAnimationKind;
  fenBefore: string;
  uci: string;
  evalBefore?: number | null;
  evalAfter?: number | null;
  cpl?: number | null;
  bestSan?: string | null;
}): SpecialExplanation | null {
  let before: Chess;
  try {
    before = new Chess(input.fenBefore);
  } catch {
    return null;
  }
  const mover = before.turn();
  const opponent: Color = mover === 'w' ? 'b' : 'w';
  const side = sideName(mover);
  const other = sideName(opponent);
  let move: Move;
  try {
    move = before.move(uciToMove(input.uci));
  } catch {
    return null;
  }
  let after: Chess;
  try {
    after = new Chess(before.fen());
  } catch {
    return null;
  }
  const fenAfter = after.fen();
  const victim = new Chess(input.fenBefore).get(move.to as Square);
  const file = move.to[0];
  const openFile = fileOpenFor(fenAfter, file, mover);
  const isCheck = move.san.includes('+');
  const isMate = move.san.includes('#');
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  const offered = Math.max(0, seeGain(fenAfter, move.to as Square));
  const evalAfter = typeof input.evalAfter === 'number' && Number.isFinite(input.evalAfter) ? input.evalAfter : null;
  const cpl = typeof input.cpl === 'number' && Number.isFinite(input.cpl) ? input.cpl : null;
  const bestSan = input.bestSan?.trim() || null;

  if (input.kind === 'brilliant') {
    if (isMate) {
      return {
        headline: 'A mating sacrifice',
        body:
          `${move.san} is a sound mating sacrifice: ${side} gives up material on ${move.to} to deflect the defender and complete a mating net. ` +
          `The king has no escape square, so the sacrifice is fully justified.`,
      };
    }
    if (offered >= 1) {
      const sacrificeKind =
        offered >= 4
          ? 'A full piece sacrifice'
          : offered >= 2.5
            ? 'A sound exchange sacrifice'
            : 'A sound pawn sacrifice';
      const opening =
        isCheck
          ? `with check, forcing a reply and seizing the initiative`
          : openFile
            ? `to tear open the ${file}-file and expose the ${other.toLowerCase()} king`
            : `to deflect the defender and open lines for the attack`;
      const quiet = move.captured
        ? ` After capturing the ${pieceName(move.captured!)} on ${move.to},`
        : '';
      const evalLine =
        evalAfter !== null && evalAfter >= 100
          ? ` The engine confirms ${side} keeps a decisive advantage.`
          : ` The initiative and superior piece coordination are full compensation for the material.`;
      return {
        headline: sacrificeKind,
        body:
          `${move.san} is a sound sacrifice:${quiet} ${side} concedes about ${pawnsText(Math.max(1, offered))} of material on ${move.to} ${opening}.${evalLine}`,
      };
    }
    if (isCastle) {
      return {
        headline: 'A brilliant prophylactic idea',
        body: `${move.san} tucks the king away and brings the rook into play with tempo. The move quietly prevents counterplay and prepares a decisive central breakthrough.`,
      };
    }
    return {
      headline: move.captured ? 'A brilliant tactical strike' : 'A deep positional stroke',
      body:
        `${move.san} is a brilliant ${move.captured ? `capture of the ${pieceName(move.captured!)} on ${move.to}` : `piece improvement on ${move.to}`}${isCheck ? ', giving check with tempo' : ''}. ` +
        `${side} creates threats that are difficult to meet; the move improves piece coordination and takes the initiative.` +
        (evalAfter !== null && evalAfter >= 100 ? ` The engine rates ${side} clearly better.` : ''),
    };
  }

  // Blunder.
  const mate = isMate ? null : mateInOne(after, opponent);
  if (mate) {
    return {
      headline: 'A fatal king-safety lapse',
      body:
        `${move.san} is a decisive blunder: it ignores the mating attack and allows ${mate}, a forced checkmate. ` +
        `The ${other.toLowerCase()} pieces coordinate against an exposed king, so there is no defence.` +
        (bestSan ? ` The principled continuation was ${bestSan}.` : ''),
    };
  }
  const capture = bestOpponentCapture(after, opponent);
  if (capture) {
    const targetPiece = after.get(capture.to as Square);
    const targetName = targetPiece ? pieceName(targetPiece.type) : pieceName(capture.piece);
    const lossKind = capture.gain >= 4 ? 'A piece is left en prise' : capture.gain >= 1.5 ? 'A tactical oversight' : 'A loose piece';
    return {
      headline: lossKind,
      body:
        `${move.san} is a blunder: it leaves the ${targetName} on ${capture.to} insufficiently defended. ` +
        `${other} wins it with ${capture.san}, collecting about ${pawnsText(capture.gain)} of material and taking the initiative.` +
        (bestSan ? ` ${bestSan} kept the position tenable.` : ''),
    };
  }
  if (offered >= 1.5) {
    return {
      headline: 'A piece is left en prise',
      body:
        `${move.san} is a blunder: the ${pieceName(move.piece)} on ${move.to} is left en prise. ` +
        `${other} wins about ${pawnsText(offered)} of material, and the loss of a ${pieceName(move.piece)} is decisive.` +
        (bestSan ? ` The better move was ${bestSan}.` : ''),
    };
  }
  if (isCastle) {
    return {
      headline: 'A fatal weakening of the king shelter',
      body:
        `${move.san} is a blunder: it weakens the king shelter at the critical moment. ` +
        `${other} gains the initiative and opens lines against the king.` +
        (bestSan ? ` ${bestSan} was the principled defence.` : ''),
    };
  }
  const pawnsLost = cpl !== null && cpl > 0 ? (cpl / 100).toFixed(1) : null;
  return {
    headline: 'A serious positional blunder',
    body:
      `${move.san} is a blunder: ${side} loses the thread of the position and hands ${other} the initiative.` +
      (pawnsLost ? ` The move costs about ${pawnsLost} pawns of evaluation, and the resulting position is strategically lost.` : ' The resulting position is strategically lost.') +
      (bestSan ? ` The better move was ${bestSan}.` : ''),
  };
}

const PIECE_WEIGHT: Record<PieceSymbol, number> = { k: 6, q: 5, r: 4, b: 3, n: 2, p: 1 };

/** Enemy pieces that the moved piece attacks after the move, like a fork. */
function forkTargets(after: Chess, move: Move, mover: Color, opponent: Color): string[] {
  const [position, , castling, enPassant, halfmove, fullmove] = after.fen().split(' ');
  const found = new Map<string, number>();
  try {
    const probe = new Chess([position, mover, castling, enPassant, halfmove, fullmove].join(' '));
    for (const reply of probe.moves({ square: move.to as Square, verbose: true })) {
      if (reply.captured && reply.to !== move.to) {
        found.set(reply.to, PIECE_WEIGHT[reply.captured] ?? 0);
      }
    }
  } catch {
    // Use the check fallback below.
  }
  if (found.size === 0 && after.inCheck()) {
    for (const row of after.board()) {
      for (const cell of row) {
        if (cell && cell.type === 'k' && cell.color === opponent) found.set(cell.square, 6);
      }
    }
  }
  return [...found.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([square]) => square);
}

/** Own pieces that the opponent can capture at once after a blunder. */
function looseTargets(after: Chess, move: Move): string[] {
  if (after.turn() === move.color) return [];
  const found = new Map<string, number>();
  for (const reply of after.moves({ verbose: true })) {
    if (reply.captured && reply.to !== move.to) {
      found.set(reply.to, PIECE_WEIGHT[reply.captured] ?? 0);
    }
  }
  return [...found.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([square]) => square);
}

/**
 * Pick the special animation for a graded move, or null for an ordinary move.
 * A brilliant move shows the cyan FX. A blunder shows the red FX.
 * Both carry a short grandmaster-style reason.
 */
export function pickSpecialAnimation(input: {
  cls: ReviewMarkerClass;
  fenBefore: string;
  uci: string;
  evalBefore?: number | null;
  evalAfter?: number | null;
  cpl?: number | null;
  bestSan?: string | null;
}): SpecialAnimationTrigger | null {
  if (input.cls !== 'brilliant' && input.cls !== 'blunder') return null;
  let board: Chess;
  try {
    board = new Chess(input.fenBefore);
  } catch {
    return null;
  }
  let move: Move;
  try {
    move = board.move(uciToMove(input.uci));
  } catch {
    return null;
  }
  const explanation = grandmasterExplanation({
    kind: input.cls,
    fenBefore: input.fenBefore,
    uci: input.uci,
    evalBefore: input.evalBefore,
    evalAfter: input.evalAfter,
    cpl: input.cpl,
    bestSan: input.bestSan,
  });
  const opponent: Color = move.color === 'w' ? 'b' : 'w';
  let targets: string[] = [];
  try {
    targets = input.cls === 'brilliant' ? forkTargets(board, move, move.color, opponent) : looseTargets(board, move);
  } catch {
    targets = [];
  }
  return {
    kind: input.cls,
    from: move.from,
    to: move.to,
    color: move.color,
    piece: move.piece,
    ...(targets.length > 0 ? { targets } : {}),
    ...(explanation ? { explanation } : {}),
  };
}
