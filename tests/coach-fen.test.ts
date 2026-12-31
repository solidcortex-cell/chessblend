import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { COACH_FEN, COACH_FEN_OPENINGS, getCoachOpening, coachOpeningsForSide, playerColorForOpening } from '../src/data/coachFen';
import { getLegend, LEGENDS } from '../src/data/legends';
import { buildCoachBook, coachUpdateFor, isCoachBookPosition } from '../src/lib/coachFen';
import { lookupBook } from '../src/lib/bot';
import { normalizeFenKey } from '../src/lib/chess';
import { sanitizeActiveGame } from '../src/lib/activeGames';
import { START_FEN } from '../src/lib/chess';

describe('Coach Fen data', () => {
  it('is a coach bot separate from the historical legends', () => {
    expect(LEGENDS).toHaveLength(20);
    expect(getLegend('coach-fen')?.name).toBe('Coach Fen');
    expect(getLegend('coach-fen')?.isCoach).toBe(true);
    expect(COACH_FEN.name).toBe('Coach Fen');
    expect(coachOpeningsForSide('w').length).toBeGreaterThanOrEqual(5);
    expect(coachOpeningsForSide('b').length).toBeGreaterThanOrEqual(5);
    expect(COACH_FEN.openings).toHaveLength(COACH_FEN_OPENINGS.length);
  });

  it('has unique openings with plans, tips and legal SAN lines', () => {
    const ids = new Set<string>();
    for (const opening of COACH_FEN_OPENINGS) {
      expect(ids.has(opening.id), `duplicate id ${opening.id}`).toBe(false);
      ids.add(opening.id);
      expect(opening.name).toBeTruthy();
      expect(opening.summary.length).toBeGreaterThan(10);
      expect(opening.plan.length).toBeGreaterThan(30);
      expect(opening.keyIdeas.length).toBeGreaterThanOrEqual(2);
      expect(opening.lines.length).toBeGreaterThanOrEqual(2);
      expect(playerColorForOpening(opening)).not.toBe(opening.side);
      const coachSans = new Set<string>();
      for (const line of opening.lines) {
        const chess = new Chess();
        const moves = line.trim().split(/\s+/);
        moves.forEach((san, index) => {
          let move;
          try {
            move = chess.move(san);
          } catch {
            throw new Error(`${opening.name}: illegal move ${san} in line "${line}" at ply ${index + 1}`);
          }
          const mover = index % 2 === 0 ? 'w' : 'b';
          if (mover === opening.side) coachSans.add(move.san);
        });
      }
      expect(coachSans.size).toBeGreaterThan(0);
      const tipKeys = Object.keys(opening.tips);
      expect(tipKeys.length, `${opening.name} tips`).toBeGreaterThanOrEqual(4);
      for (const key of tipKeys) {
        expect(coachSans.has(key), `${opening.name}: tip key ${key} is not a Coach move in any line`).toBe(true);
      }
      for (const san of coachSans) {
        if (!(san in opening.tips)) {
          // Missing tips are allowed, but the main first three Coach moves should have one.
          const main = opening.lines[0].trim().split(/\s+/);
          const earlyCoachMoves = main.filter((_, index) => (index % 2 === 0 ? 'w' : 'b') === opening.side).slice(0, 3);
          expect(earlyCoachMoves.includes(san), `${opening.name}: no tip for Coach move ${san}`).toBe(false);
        }
      }
    }
  });

  it('builds a deterministic book only for Coach’s side of the opening', () => {
    for (const opening of COACH_FEN_OPENINGS) {
      const book = buildCoachBook(opening, opening.side);
      expect(book.positionsCount, `${opening.name} book`).toBeGreaterThan(4);
      const other = buildCoachBook(opening, opening.side === 'w' ? 'b' : 'w');
      expect(other.positionsCount).toBe(0);
      for (const line of opening.lines) {
        const chess = new Chess();
        for (const san of line.trim().split(/\s+/)) {
          const fen = chess.fen();
          const turn = chess.turn();
          const move = chess.move(san);
          if (turn === opening.side) {
            const bookEntry = book.positions[normalizeFenKey(fen)];
            expect(bookEntry, `${opening.name}: missing book position for ${san}`).toBeTruthy();
            const legal = [bookEntry ? Object.keys(bookEntry.moves)[0] : ''];
            const lookup = lookupBook(book, fen, [bookEntry ? Object.keys(bookEntry.moves)[0] : '']);
            expect(lookup.total).toBeGreaterThan(0);
            // Every Coach reply at a book position must be one move so the chosen opening stays on plan.
            expect(Object.keys(bookEntry!.moves), `${opening.name}: multiple Coach replies at ${fen}`).toHaveLength(1);
            expect(legal[0]).toBe(`${move.from}${move.to}${move.promotion ?? ''}`);
          }
        }
      }
      expect(isCoachBookPosition(opening, opening.side, START_FEN)).toBe(true);
      expect(isCoachBookPosition(opening, opening.side === 'w' ? 'b' : 'w', START_FEN)).toBe(false);
    }
  });

  it('keeps corrected training tips accurate', () => {
    const french = getCoachOpening('french')!;
    expect(french.tips.Qb6).toMatch(/c5 pawn blocks the diagonal to d4/);
    expect(french.keyIdeas.join(' ')).not.toMatch(/Strike at d4 with \.\.\.c5, \.\.\.Nc6 and \.\.\.Qb6/);

    const classical = getCoachOpening('french-classical')!;
    expect(classical.tips.gxf6).toMatch(/Black doubled f-pawns/);
    expect(classical.tips.gxf6).not.toMatch(/White doubled f-pawns/);
    expect(classical.tips.Qb6).toMatch(/c5 pawn blocks the diagonal to d4/);
    expect(classical.keyIdeas.join(' ')).not.toMatch(/Qb6 and \.\.\.c5 to pile up pressure on d4/);

    const caro = getCoachOpening('caro-kann')!;
    expect(caro.tips.Qb6).toMatch(/c5 pawn blocks the diagonal to d4/);
    expect(caro.tips.Bg4).not.toMatch(/Pin the knight on f3/);
    expect(caro.tips.Bg4).toMatch(/attacks? the queen on d1/);
  });
});

describe('Coach Fen lesson updates', () => {
  const sicilian = getCoachOpening('sicilian')!;
  const italian = getCoachOpening('italian')!;

  it('greets the player and shows the expected first book move', () => {
    const start = coachUpdateFor(sicilian, 'b', []);
    expect(start.status).toBe('in-book');
    expect(start.playerTurn).toBe(true);
    expect(start.expected).toEqual(['e4']);
    expect(start.detail).toMatch(/Sicilian Defence/);

    const afterE4 = coachUpdateFor(sicilian, 'b', ['e4']);
    expect(afterE4.status).toBe('in-book');
    expect(afterE4.playerTurn).toBe(false);

    const afterC5 = coachUpdateFor(sicilian, 'b', ['e4', 'c5']);
    expect(afterC5.status).toBe('in-book');
    expect(afterC5.tip).toMatch(/fights for d4/);
    expect(afterC5.expected).toContain('Nf3');
    expect(afterC5.expected).toContain('Nc3');
    expect(afterC5.expected).toContain('c3');
  });

  it('teaches when the player follows the book and when the player leaves it', () => {
    const followed = coachUpdateFor(sicilian, 'b', ['e4', 'c5', 'Nf3']);
    expect(followed.status).toBe('in-book');
    expect(followed.playerTurn).toBe(false);

    const left = coachUpdateFor(sicilian, 'b', ['e4', 'c5', 'Nh3']);
    expect(left.status).toBe('left-book');
    expect(left.title).toBe('You left the book');
    expect(left.detail).toMatch(/Nh3/);
    expect(left.detail).toMatch(/Nf3|Nc3|c3/);
    expect(left.expected).toEqual([]);
    expect(left.tip).toBeNull();

    const afterReply = coachUpdateFor(sicilian, 'b', ['e4', 'c5', 'Nh3', 'd6']);
    expect(afterReply.status).toBe('left-book');
    expect(afterReply.detail).toMatch(/Nh3/);
    expect(afterReply.detail).toMatch(/normal play/i);
    expect(afterReply.detail).toMatch(/d6/);

    const later = coachUpdateFor(sicilian, 'b', ['e4', 'c5', 'Nh3', 'd6', 'd4']);
    expect(later.status).toBe('left-book');
    expect(later.detail).toMatch(/Nh3/);
    expect(later.detail).toMatch(/Play on normally/i);

    const broken = coachUpdateFor(sicilian, 'b', ['e4', 'not-a-move']);
    expect(broken.status).toBe('out-of-book');
    expect(broken.detail).toMatch(/do not match/i);
  });

  it('works when Coach Fen plays White', () => {
    const start = coachUpdateFor(italian, 'w', []);
    expect(start.status).toBe('in-book');
    expect(start.playerTurn).toBe(false);
    expect(start.expected).toEqual([]);

    const afterE4 = coachUpdateFor(italian, 'w', ['e4']);
    expect(afterE4.playerTurn).toBe(true);
    expect(afterE4.expected).toContain('e5');

    const afterNf3 = coachUpdateFor(italian, 'w', ['e4', 'e5', 'Nf3']);
    expect(afterNf3.status).toBe('in-book');
    expect(afterNf3.playerTurn).toBe(true);
    expect(afterNf3.tip).toMatch(/develop/i);
    expect(afterNf3.expected).toContain('Nc6');

    const afterNc6 = coachUpdateFor(italian, 'w', ['e4', 'e5', 'Nf3', 'Nc6']);
    expect(afterNc6.playerTurn).toBe(false);
    expect(afterNc6.expected).toEqual([]);

    const afterBc4 = coachUpdateFor(italian, 'w', ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
    expect(afterBc4.playerTurn).toBe(true);
    expect(afterBc4.tip).toMatch(/f7/i);

    const left = coachUpdateFor(italian, 'w', ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bd6']);
    expect(left.status).toBe('left-book');
    expect(left.detail).toMatch(/Bd6/);
    expect(left.detail).toMatch(/Bc5|Be7/);
  });

  it('marks the end of a full line as complete', () => {
    const line = sicilian.lines[0].trim().split(/\s+/);
    const complete = coachUpdateFor(sicilian, 'b', line);
    expect(complete.status).toBe('complete');
    expect(complete.detail).toMatch(/end of this Sicilian Defence line/i);
    expect(complete.tip).toBeTruthy();
  });
});

describe('Coach Fen active games', () => {
  it('keeps the chosen opening when a game is saved and restored', () => {
    const saved = sanitizeActiveGame({
      id: 'g1',
      fen: START_FEN,
      moves: [],
      playerColor: 'w',
      botColor: 'b',
      turn: 'w',
      botName: 'Coach Fen',
      legendId: 'coach-fen',
      coachOpeningId: 'sicilian',
    });
    expect(saved?.coachOpeningId).toBe('sicilian');
    expect(saved?.legendId).toBe('coach-fen');
    expect(getLegend(saved?.legendId)?.name).toBe('Coach Fen');
  });
});
