export type PageId = 'dashboard' | 'players' | 'play' | 'games' | 'history' | 'playbot' | 'aivai' | 'board' | 'scout' | 'analysis' | 'settings';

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
}
