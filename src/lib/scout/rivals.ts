import type { StoredGame } from '../../types';
import { scoreOf } from '../chess';
import type { RivalRow } from './types';

export function buildRivals(rivalMap: Map<string, { opponent: string; games: StoredGame[] }>): { frequent: RivalRow[]; toughest: RivalRow[]; all: RivalRow[] } {
  const rivalsAll: RivalRow[] = [...rivalMap.values()].map(({ opponent, games: rivalGames }) => {
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let first: number | null = null;
    let last: number | null = null;
    const byOpening = new Map<string, { games: number; score: number }>();
    for (const g of rivalGames) {
      if (g.result === 'win') wins++;
      else if (g.result === 'draw') draws++;
      else losses++;
      if (g.date) {
        if (first === null || g.date < first) first = g.date;
        if (last === null || g.date > last) last = g.date;
      }
      const name = g.opening || 'Unclassified';
      if (!byOpening.has(name)) byOpening.set(name, { games: 0, score: 0 });
      const entry = byOpening.get(name)!;
      entry.games++;
      entry.score += scoreOf(g.result);
    }
    return {
      key: opponent.toLowerCase(),
      opponent,
      games: rivalGames.length,
      wins,
      draws,
      losses,
      scorePct: ((wins + 0.5 * draws) / rivalGames.length) * 100,
      firstDate: first,
      lastDate: last,
      openings: [...byOpening.entries()]
        .map(([name, v]) => ({ name, games: v.games, scorePct: (v.score / v.games) * 100 }))
        .sort((a, b) => b.games - a.games || a.scorePct - b.scorePct)
        .slice(0, 3),
      gameRecordIds: rivalGames.map((g) => g.recordId),
    };
  });
  const frequent = rivalsAll.filter((r) => r.games >= 2).sort((a, b) => b.games - a.games || a.scorePct - b.scorePct).slice(0, 12);
  const toughest = rivalsAll.filter((r) => r.games >= 2).sort((a, b) => a.scorePct - b.scorePct || b.games - a.games).slice(0, 8);
  const allRivals = [...rivalsAll].sort((a, b) => b.games - a.games || a.scorePct - b.scorePct);
  return { frequent, toughest, all: allRivals };
}
