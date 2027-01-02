export type PageId = 'dashboard' | 'puzzles' | 'players' | 'play' | 'multiplayer' | 'games' | 'history' | 'playbot' | 'aivai' | 'board' | 'scout' | 'analysis' | 'settings';

export interface NavOptions {
  accountId?: string;
  scoutTab?: string;
  /** Preselect a legend bot on the Play page. */
  legendId?: string;
  /** Preselect the player's side for a new game on the Play page. */
  playAs?: 'w' | 'b' | 'random';
  /** Resume this saved ongoing game on the Play page. */
  gameId?: string;
  /** Preselect and play a saved custom blend on the Play page. */
  botId?: string;
  /** Start a new game directly against the current blend builder opponent. */
  blend?: boolean;
  /** Start a local two-player game where the player moves both sides. */
  selfPlay?: boolean;
  /** Open the New Game setup on this opponent tab. */
  setupCategory?: 'coach' | 'legend' | 'blend' | 'self';
  /** Load this finished game from History into the Analysis board. */
  historyGameId?: string;
}
