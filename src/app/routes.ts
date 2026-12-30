export type ReportTab = 'overview' | 'mindset' | 'openings' | 'tactics' | 'rivals';
export const REPORT_TABS: ReportTab[] = ['overview', 'mindset', 'openings', 'tactics', 'rivals'];

export type Route =
  | { page: 'home' }
  | { page: 'game'; id: string }
  | { page: 'mix' }
  | { page: 'games' }
  | { page: 'study'; gameId?: string; ply?: number }
  | { page: 'players' }
  | { page: 'report'; accountId: string; tab: ReportTab }
  | { page: 'settings' }
  | { page: 'accuracy' };

/** Links saved from the previous version of the site still open the right page. */
const OLD_LINKS: Record<string, Route> = {
  dashboard: { page: 'home' },
  play: { page: 'home' },
  playbot: { page: 'home' },
  history: { page: 'games' },
  board: { page: 'study' },
  scout: { page: 'players' },
  analysis: { page: 'accuracy' },
};

function decode(part: string | undefined): string {
  if (!part) return '';
  try {
    return decodeURIComponent(part);
  } catch {
    return '';
  }
}

export function parseRoute(hash: string): Route {
  const [first = '', ...rest] = hash.replace(/^#\/?/, '').split('/');
  const id = decode(rest[0]);
  switch (first) {
    case 'game':
      return id ? { page: 'game', id } : { page: 'home' };
    case 'mix':
    case 'games':
    case 'settings':
    case 'accuracy':
      return { page: first };
    case 'study':
      return id ? { page: 'study', gameId: id, ply: /^\d+$/.test(rest[1] ?? '') ? Number(rest[1]) : 0 } : { page: 'study' };
    case 'players': {
      if (!id) return { page: 'players' };
      const tab = REPORT_TABS.find((t) => t === rest[1]) ?? 'overview';
      return { page: 'report', accountId: id, tab };
    }
    default:
      return Object.hasOwn(OLD_LINKS, first) ? OLD_LINKS[first] : { page: 'home' };
  }
}

export function hrefFor(route: Route): string {
  switch (route.page) {
    case 'home':
      return '#/';
    case 'game':
      return `#/game/${encodeURIComponent(route.id)}`;
    case 'study':
      return route.gameId ? `#/study/${encodeURIComponent(route.gameId)}${route.ply ? `/${route.ply}` : ''}` : '#/study';
    case 'report':
      return `#/players/${encodeURIComponent(route.accountId)}${route.tab === 'overview' ? '' : `/${route.tab}`}`;
    default:
      return `#/${route.page}`;
  }
}
