import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { LEGENDS, getLegend, searchLegends } from '../src/data/legends';
import { buildLegendBook } from '../src/lib/legends';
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

  it('finds legends by name and looks them up by ID', () => {
    expect(getLegend('tal')?.name).toBe('Mikhail Tal');
    expect(getLegend('missing')).toBeNull();
    expect(getLegend(null)).toBeNull();
    expect(searchLegends('fischer').map((l) => l.id)).toEqual(['fischer']);
    expect(searchLegends('hungary').map((l) => l.id)).toContain('polgar');
    expect(searchLegends('sacrifices').map((l) => l.id)).toContain('tal');
    expect(searchLegends('').length).toBe(LEGENDS.length);
    expect(searchLegends('zzzz-no-match')).toEqual([]);
  });
});
