import { Chess } from 'chess.js';
import type { Color, Termination } from '../types';
import { describeGameOver, moveToUci, uciToMove } from './chess';

/**
 * Link-based multiplayer helpers.
 * A room id is a random, unguessable string shared in the invite link.
 * All game data travels as small JSON messages with a full move list.
 */

export type MatchMode = 'friend' | 'bot';

export const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{10,40}$/;
export const MAX_MOVES = 500;

export function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function sideLabel(color: Color): 'White' | 'Black' {
  return color === 'w' ? 'White' : 'Black';
}

export function createRoomId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Read the room id from an invite link hash like `#multiplayer?join=<id>`. */
export function parseInviteHash(hash: string): string | null {
  if (!hash.startsWith('#multiplayer')) return null;
  const query = hash.indexOf('?');
  if (query < 0) return null;
  const id = new URLSearchParams(hash.slice(query + 1)).get('join');
  return id && ROOM_ID_PATTERN.test(id) ? id : null;
}

/** Build the shareable invite link from the site address (origin + path). */
export function buildInviteLink(base: string, roomId: string): string {
  return `${base.split('#')[0]}#multiplayer?join=${roomId}`;
}

export const PUBLIC_SITE_URL = 'https://chessblend.vercel.app/';

/**
 * Base address for invite links. The bundled Android app, the offline file
 * and local previews use addresses a friend cannot open, so those use the
 * public website instead.
 */
export function inviteBaseFrom(
  location: { protocol: string; origin: string; pathname: string },
  nativeApp: boolean,
): string {
  if (nativeApp || (location.protocol !== 'https:' && location.protocol !== 'http:')) return PUBLIC_SITE_URL;
  return `${location.origin}${location.pathname}`;
}

export type OutgoingRoomMessage =
  | { kind: 'hello'; role: 'guest'; ack?: boolean }
  | {
      kind: 'state';
      session: string;
      mode: MatchMode;
      hostSide: Color;
      botName?: string;
      moves: string[];
      resignedBy?: Color | null;
      /** Friend matches: 1 for the first game, 2 after a rematch, and so on. */
      gameNo?: number;
      /** Friend matches: true when both players agreed to a draw. */
      drawAgreed?: boolean;
    }
  | { kind: 'move'; moves: string[]; gameNo?: number }
  | { kind: 'resign'; color: Color; gameNo?: number }
  | { kind: 'draw-offer'; gameNo?: number }
  | { kind: 'draw-decline'; gameNo?: number }
  | { kind: 'draw-accept'; gameNo?: number }
  | { kind: 'rematch'; gameNo?: number };

export type RoomMessage =
  | ({ v: 1; from: string } & { kind: 'hello'; role: 'guest'; ack?: boolean })
  | ({
      v: 1;
      from: string;
    } & {
      kind: 'state';
      session: string;
      mode: MatchMode;
      hostSide: Color;
      botName?: string;
      moves: string[];
      resignedBy?: Color | null;
      gameNo?: number;
      drawAgreed?: boolean;
    })
  | ({ v: 1; from: string } & { kind: 'move'; moves: string[]; gameNo?: number })
  | ({ v: 1; from: string } & { kind: 'resign'; color: Color; gameNo?: number })
  | ({ v: 1; from: string } & { kind: 'draw-offer'; gameNo?: number })
  | ({ v: 1; from: string } & { kind: 'draw-decline'; gameNo?: number })
  | ({ v: 1; from: string } & { kind: 'draw-accept'; gameNo?: number })
  | ({ v: 1; from: string } & { kind: 'rematch'; gameNo?: number });

const UCI_PATTERN = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

/** Check a move list by replaying it from the starting position with chess.js. */
export function normalizeMoves(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length > MAX_MOVES) return null;
  const chess = new Chess();
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string' || !UCI_PATTERN.test(raw)) return null;
    let move;
    try {
      move = chess.move(uciToMove(raw));
    } catch {
      return null;
    }
    out.push(moveToUci(move));
  }
  return out;
}

/**
 * Accept an incoming move list when it is a legal, longer continuation of the
 * current game. A longer list is accepted when it starts with the current moves,
 * so a player who missed a message catches up on the next one.
 */
export function mergeMoveList(current: string[], incoming: unknown): string[] | null {
  const next = normalizeMoves(incoming);
  if (!next || next.length <= current.length) return null;
  for (let i = 0; i < current.length; i++) {
    if (next[i] !== current[i]) return null;
  }
  return next;
}

export interface MatchResultInfo {
  /** Winning side, or 'draw'. */
  winner: Color | 'draw';
  reason: string;
  termination: Termination;
}

export interface MatchView {
  moves: string[];
  fen: string;
  turn: Color;
  lastMove: { from: string; to: string } | null;
  over: boolean;
  result: MatchResultInfo | null;
  check: boolean;
}

/** Build the board view and result for a UCI move list, with an optional resignation or agreed draw. */
export function viewForMoves(moves: string[], resignedBy: Color | null = null, drawAgreed = false): MatchView {
  const chess = new Chess();
  let lastMove: { from: string; to: string } | null = null;
  for (const uci of moves) {
    const move = chess.move(uciToMove(uci));
    lastMove = { from: move.from, to: move.to };
  }
  let result: MatchResultInfo | null = null;
  if (drawAgreed) {
    result = {
      winner: 'draw',
      reason: 'Draw by agreement',
      termination: 'draw',
    };
  } else if (resignedBy) {
    result = {
      winner: opposite(resignedBy),
      reason: `${sideLabel(resignedBy)} resigned`,
      termination: 'resignation',
    };
  } else {
    const info = describeGameOver(chess);
    if (info.over) {
      result = {
        winner: info.result === 'win' ? 'w' : info.result === 'loss' ? 'b' : 'draw',
        reason: info.reason,
        termination: info.termination,
      };
    }
  }
  return {
    moves,
    fen: chess.fen(),
    turn: chess.turn() as Color,
    lastMove,
    over: Boolean(result),
    result,
    check: chess.inCheck(),
  };
}

/** Title for the result banner from one player's point of view. Null means spectator. */
export function resultTitle(result: MatchResultInfo, viewer: Color | null): string {
  if (result.winner === 'draw') return 'Draw';
  if (!viewer) return result.winner === 'w' ? 'White wins' : 'Black wins';
  return result.winner === viewer ? 'You win' : 'You lose';
}

/** Validate one relay payload (object or JSON text). */
export function parseRoomMessage(raw: unknown): RoomMessage | null {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  if (data.v !== 1 || typeof data.from !== 'string' || !data.from) return null;
  const base = { v: 1 as const, from: data.from };
  if (data.kind === 'hello') {
    if (data.role !== 'guest') return null;
    return { ...base, kind: 'hello', role: 'guest', ...(data.ack === true ? { ack: true } : {}) };
  }
  const gameNo = readGameNo(data.gameNo);
  // A game number that is present but invalid makes the whole message invalid.
  if (gameNo === null) return null;
  const withGameNo = gameNo === undefined ? {} : { gameNo };
  if (data.kind === 'move') {
    const moves = normalizeMoves(data.moves);
    if (!moves || moves.length === 0) return null;
    return { ...base, kind: 'move', moves, ...withGameNo };
  }
  if (data.kind === 'resign') {
    if (data.color !== 'w' && data.color !== 'b') return null;
    return { ...base, kind: 'resign', color: data.color, ...withGameNo };
  }
  if (data.kind === 'draw-offer' || data.kind === 'draw-decline' || data.kind === 'draw-accept' || data.kind === 'rematch') {
    return { ...base, kind: data.kind, ...withGameNo };
  }
  if (data.kind === 'state') {
    if (typeof data.session !== 'string' || !data.session) return null;
    if (data.mode !== 'friend' && data.mode !== 'bot') return null;
    if (data.hostSide !== 'w' && data.hostSide !== 'b') return null;
    const moves = normalizeMoves(data.moves);
    if (!moves) return null;
    const resignedBy = data.resignedBy === 'w' || data.resignedBy === 'b' ? data.resignedBy : null;
    const botName =
      typeof data.botName === 'string' && data.botName.trim() ? data.botName.trim().slice(0, 40) : undefined;
    return {
      ...base,
      kind: 'state',
      session: data.session,
      mode: data.mode,
      hostSide: data.hostSide,
      moves,
      ...(botName ? { botName } : {}),
      resignedBy,
      ...withGameNo,
      ...(data.drawAgreed === true ? { drawAgreed: true } : {}),
    };
  }
  return null;
}

/** Read an optional game number. Undefined means absent; null means invalid. */
function readGameNo(value: unknown): number | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 9999) return null;
  return value;
}
