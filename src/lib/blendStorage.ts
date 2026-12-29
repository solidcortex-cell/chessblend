import type { BlendConfig, PlayerAccount } from '../types';
import { blendEntryCount, defaultBlendConfig, normalizeBlendConfig } from './blend';

export const BLEND_CONFIG_KEY = 'chessblend.blendConfig';
export const SELECTED_BOT_KEY = 'chessblend.selectedBotId';
export const SELECTED_LEGEND_KEY = 'chessblend.selectedLegendId';

/** Load the blend builder config from local storage, with a valid fallback. */
export function loadBuilderConfig(accounts: PlayerAccount[]): BlendConfig {
  try {
    const raw = localStorage.getItem(BLEND_CONFIG_KEY);
    if (raw) {
      const cleaned = normalizeBlendConfig(accounts, JSON.parse(raw) as BlendConfig);
      if (blendEntryCount(cleaned)) return cleaned;
    }
  } catch {
    /* ignore corrupt local settings */
  }
  return defaultBlendConfig(accounts);
}
