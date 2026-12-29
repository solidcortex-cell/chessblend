import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { LEGENDS, getLegend, searchLegends } from '../src/data/legends';
import { buildLegendBook, legendLineSides } from '../src/lib/legends';
import { lookupBook } from '../src/lib/bot';
import { normalizeFenKey } from '../src/lib/chess';

const REQUIRED_NAMES = [
  'Bobby Fischer',
  'Mikhail Tal',
  'Alexander Koblents',
  'Tigran Petrosian',
  'Anatoly Karpov',
  'Garry Kasparov',
  'Frank Marshall',
  'Paul Morphy',
  'Judit Polgar',
  'Jose Raul Capablanca',
  'Igor Smirnov',
  'Marcus Kann',
  'Napoleon Bonaparte',
  'Alexander Alekhine',
  'Emanuel Lasker',
  'Mikhail Botvinnik',
  'Wilhelm Steinitz',
  'Vasily Smyslov',
  'Boris Spassky',
  'Jan Timman',
];

function legalUcis(fen: string): string[] {
  return new Chess(fen).moves({ verbose: true }).map((m) => `${m.from}${m.to}${m.promotion ?? ''}`);
}

describe('legend bots', () => {
  it('lists the 20 requested players with unique IDs and valid fields', () => {
    expect(LEGENDS).toHaveLength(20);
    expect(new Set(LEGENDS.map((l) => l.id)).size).toBe(20);
    for (const name of REQUIRED_NAMES) {
      expect(LEGENDS.some((legend) => legend.name === name), `missing ${name}`).toBe(true);
    }
    for (const legend of LEGENDS) {
      expect(legend.signature.length).toBeGreaterThan(0);
      expect(legend.years.length).toBeGreaterThan(0);
      expect(legend.country.length).toBeGreaterThan(0);
      expect(legend.title.length).toBeGreaterThan(0);
      expect(legend.blurb.length).toBeGreaterThan(40);
      expect(legend.openings.length, `${legend.name} signature openings`).toBeGreaterThanOrEqual(2);
      for (const opening of legend.openings) expect(opening.length).toBeGreaterThan(2);
      expect(legend.style.length).toBeGreaterThanOrEqual(2);
      expect(legend.lines.length).toBeGreaterThanOrEqual(3);
      // Maia-3 Elo input range.
      expect(legend.strength).toBeGreaterThanOrEqual(600);
      expect(legend.strength).toBeLessThanOrEqual(2600);
    }
  });

  it('every signature opening line is legal SAN chess', () => {
    for (const legend of LEGENDS) {
      for (const line of legend.lines) {
        const chess = new Chess();
        for (const san of line.trim().split(/\s+/)) {
          expect(() => chess.move(san), `${legend.name}: ${line} (${san})`).not.toThrow();
        }
      }
    }
  });

  it('builds a usable opening book for every legend', () => {
    for (const legend of LEGENDS) {
      const book = buildLegendBook(legend);
      expect(book.sampleGames, `${legend.name} sample lines`).toBe(legend.lines.length);
      expect(book.positionsCount, `${legend.name} positions`).toBeGreaterThan(10);
      // White's first move is in the book at the starting position.
      const startKey = normalizeFenKey(new Chess().fen());
      expect(book.positions[startKey]?.total, `${legend.name} start position`).toBeGreaterThan(0);
      // At least one Black reply exists after 1.e4 or 1.d4, so the bot can open as Black.
      const afterE4 = new Chess();
      afterE4.move('e4');
      const afterD4 = new Chess();
      afterD4.move('d4');
      const blackBook =
        lookupBook(book, afterE4.fen(), legalUcis(afterE4.fen())).total +
        lookupBook(book, afterD4.fen(), legalUcis(afterD4.fen())).total;
      expect(blackBook, `${legend.name} black repertoire`).toBeGreaterThan(0);
      // The book cache returns the same object.
      expect(buildLegendBook(legend)).toBe(book);
    }
  });

  it('keeps every legend line on the side where the legend plays it', () => {
    for (const legend of LEGENDS) {
      const sides = legendLineSides(legend);
      expect(sides, `${legend.name} line sides`).not.toBeNull();
      expect(sides, `${legend.name} line side count`).toHaveLength(legend.lines.length);
      expect(sides!.some((side) => side === 'w' || side === 'both'), `${legend.name} White lines`).toBe(true);
      expect(sides!.some((side) => side === 'b' || side === 'both'), `${legend.name} Black lines`).toBe(true);

      const whiteBook = buildLegendBook(legend, 'w');
      const blackBook = buildLegendBook(legend, 'b');
      expect(whiteBook.sampleGames, `${legend.name} White sample lines`).toBeGreaterThan(0);
      expect(blackBook.sampleGames, `${legend.name} Black sample lines`).toBeGreaterThan(0);
      expect(buildLegendBook(legend, 'b')).toBe(blackBook);

      const startKey = normalizeFenKey(new Chess().fen());
      expect(whiteBook.positions[startKey]?.total, `${legend.name} White first move`).toBeGreaterThan(0);
      const afterE4 = new Chess();
      afterE4.move('e4');
      const afterD4 = new Chess();
      afterD4.move('d4');
      const blackBookMoves =
        lookupBook(blackBook, afterE4.fen(), legalUcis(afterE4.fen())).total +
        lookupBook(blackBook, afterD4.fen(), legalUcis(afterD4.fen())).total;
      expect(blackBookMoves, `${legend.name} Black reply after 1.e4 or 1.d4`).toBeGreaterThan(0);
    }
  });

  it('makes Kann answer 1.e4 with the Caro-Kann and Tal with the Sicilian', () => {
    const afterE4 = new Chess();
    afterE4.move('e4');
    const legal = legalUcis(afterE4.fen());
    const kann = buildLegendBook(getLegend('kann')!, 'b');
    const tal = buildLegendBook(getLegend('tal')!, 'b');
    expect(Object.keys(lookupBook(kann, afterE4.fen(), legal).moves)).toEqual(['c7c6']);
    expect(Object.keys(lookupBook(tal, afterE4.fen(), legal).moves)).toEqual(['c7c5']);
    // The White book is not polluted by Black-only lines either.
    const start = new Chess();
    const whiteStart = lookupBook(buildLegendBook(getLegend('tal')!, 'w'), start.fen(), legalUcis(start.fen()));
    expect(Object.keys(whiteStart.moves)).toEqual(['e2e4']);
  });

  it('finds legends by name and looks them up by ID', () => {
    expect(getLegend('tal')?.name).toBe('Mikhail Tal');
    expect(getLegend('missing')).toBeNull();
    expect(getLegend(null)).toBeNull();
    expect(searchLegends('fischer').map((l) => l.id)).toEqual(['fischer']);
    expect(searchLegends('hungary').map((l) => l.id)).toContain('polgar');
    expect(searchLegends('sacrifices').map((l) => l.id)).toContain('tal');
    expect(searchLegends('caro-kann').map((l) => l.id)).toContain('kann');
    expect(searchLegends('fischer-sozin').map((l) => l.id)).toContain('fischer');
    expect(searchLegends("alekhine's defence").map((l) => l.id)).toContain('alekhine');
    expect(searchLegends('').length).toBe(LEGENDS.length);
    expect(searchLegends('zzzz-no-match')).toEqual([]);
  });
});
