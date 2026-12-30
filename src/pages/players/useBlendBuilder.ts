import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_TC_INFLUENCE,
  defaultBlendConfig,
  type BlendConfig,
  type Difficulty,
  type PlayerAccount,
  type SavedBot,
  type TimeClass,
} from '../../types';
import type { NavOptions, PageId } from '../../nav';
import {
  blendEntryCount,
  buildBlendData,
  effectiveAccountShares,
  normalizeBlendConfig,
  summarizeBlendElo,
  summarizeWeightedGames,
} from '../../lib/blend';
import { BLEND_CONFIG_KEY, SELECTED_BOT_KEY, SELECTED_LEGEND_KEY, loadBuilderConfig } from '../../lib/blendStorage';
import { isDifficulty } from '../../lib/bot';
import type { AnalysisState, Toast } from '../../state/AppContext';

/** Blend builder state, derived numbers and actions (save, load and play bots). */
export function useBlendBuilder(input: {
  accounts: PlayerAccount[];
  ready: boolean;
  addBot: (bot: SavedBot) => Promise<void>;
  pushToast: (message: string, tone?: Toast['tone']) => void;
  analysis: AnalysisState;
  onNavigate: (page: PageId, opts?: NavOptions) => void;
}) {
  const { accounts, ready, addBot, pushToast, analysis, onNavigate } = input;
  const [config, setConfig] = useState<BlendConfig>(() => defaultBlendConfig());
  const [difficulty, setDifficulty] = useState<Difficulty>(0);
  const [legendToAdd, setLegendToAdd] = useState('');
  const [initialized, setInitialized] = useState(false);

  // Load local blend config once accounts are ready.
  useEffect(() => {
    if (!ready || initialized) return;
    setConfig(loadBuilderConfig(accounts));
    setInitialized(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, initialized]);

  // Drop accounts that no longer exist; do not re-add removed accounts unless untouched.
  useEffect(() => {
    if (!ready || !initialized) return;
    setConfig((prev) => {
      const ids = new Set(accounts.map((a) => a.id));
      const filtered = prev.accounts.filter((a) => ids.has(a.accountId));
      if (filtered.length === prev.accounts.length) return prev;
      return { ...prev, accounts: filtered };
    });
  }, [accounts, ready, initialized]);

  useEffect(() => {
    if (!initialized) return;
    try {
      localStorage.setItem(BLEND_CONFIG_KEY, JSON.stringify(config));
    } catch {
      /* storage can be unavailable in private mode; blend still works in memory */
    }
  }, [config, initialized]);

  const updateConfig = (updater: (prev: BlendConfig) => BlendConfig) => {
    setConfig((prev) => updater(prev));
  };

  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const blend = useMemo(() => buildBlendData(accounts, config, { withBook: false }), [accounts, config]);
  const blendElo = useMemo(() => summarizeBlendElo(blend), [blend]);
  const blendSummary = useMemo(() => summarizeWeightedGames(blend.weightedGames), [blend]);
  const effective = useMemo(() => effectiveAccountShares(accounts, config), [accounts, config]);
  const legendConfig = config.legends ?? [];
  const shareRows = useMemo(
    () => [
      ...blend.accountShares.filter((a) => a.share > 0).map((a) => ({ id: a.accountId, name: a.name, share: a.share })),
      ...blend.legendShares.filter((l) => l.share > 0).map((l) => ({ id: `legend:${l.legendId}`, name: l.name, share: l.share })),
    ],
    [blend],
  );

  const [tcCounts, setTcCounts] = useState<Record<TimeClass, number>>({ bullet: 0, blitz: 0, rapid: 0, classical: 0, correspondence: 0, other: 0 });
  useEffect(() => {
    const selectedIds = new Set(config.accounts.map((a) => a.accountId));
    const counts: Record<TimeClass, number> = { bullet: 0, blitz: 0, rapid: 0, classical: 0, correspondence: 0, other: 0 };
    for (const acc of accounts) {
      if (!selectedIds.has(acc.id)) continue;
      for (const game of acc.games) counts[game.timeClass]++;
    }
    setTcCounts(counts);
  }, [accounts, config.accounts]);

  const analyzedGames = blend.weightedGames.filter((w) => w.game.analysis?.summary[w.game.playerColor]?.moves).length;
  const rawSelected = blend.weightedGames.length;
  const rawSliderSum = [...config.accounts, ...legendConfig].reduce((s, a) => s + a.percent, 0);
  const selectedCount = config.accounts.length + legendConfig.length;

  const addAccount = (accountId: string) => {
    if (selectedCount >= 6 || config.accounts.some((a) => a.accountId === accountId)) return;
    updateConfig((prev) => ({
      ...prev,
      accounts: [...prev.accounts, { accountId, percent: blendEntryCount(prev) === 0 ? 100 : 50 }],
    }));
  };

  const addLegend = (legendId: string) => {
    if (!legendId || selectedCount >= 6 || legendConfig.some((l) => l.legendId === legendId)) return;
    updateConfig((prev) => ({
      ...prev,
      legends: [...(prev.legends ?? []), { legendId, percent: blendEntryCount(prev) === 0 ? 100 : 50 }],
    }));
  };

  const removeFromBlend = (accountId: string) => {
    updateConfig((prev) => ({ ...prev, accounts: prev.accounts.filter((a) => a.accountId !== accountId) }));
  };

  const removeLegend = (legendId: string) => {
    updateConfig((prev) => ({ ...prev, legends: (prev.legends ?? []).filter((l) => l.legendId !== legendId) }));
  };

  const setPercent = (accountId: string, percent: number) => {
    updateConfig((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.accountId === accountId ? { ...a, percent } : a)),
    }));
  };

  const setLegendPercent = (legendId: string, percent: number) => {
    updateConfig((prev) => ({
      ...prev,
      legends: (prev.legends ?? []).map((l) => (l.legendId === legendId ? { ...l, percent } : l)),
    }));
  };

  const balanceAccounts = () => {
    updateConfig((prev) => {
      const legends = prev.legends ?? [];
      const n = prev.accounts.length + legends.length;
      if (!n) return prev;
      const base = Math.floor(100 / n);
      let remainder = 100 - base * n;
      const nextPercent = () => {
        const extra = remainder > 0 ? 1 : 0;
        if (extra) remainder--;
        return base + extra;
      };
      return {
        ...prev,
        accounts: prev.accounts.map((a) => ({ ...a, percent: nextPercent() })),
        legends: legends.map((l) => ({ ...l, percent: nextPercent() })),
      };
    });
  };

  const tcLastValueRef = useRef<Partial<Record<TimeClass, number>>>({});

  const setTc = (tc: TimeClass, value: number) => {
    if (value > 0) tcLastValueRef.current[tc] = value;
    updateConfig((prev) => ({ ...prev, tcInfluence: { ...prev.tcInfluence, [tc]: value } }));
  };

  const toggleTcExcluded = (tc: TimeClass) => {
    updateConfig((prev) => {
      const current = prev.tcInfluence[tc] ?? 0;
      if (current > 0) {
        tcLastValueRef.current[tc] = current;
        return { ...prev, tcInfluence: { ...prev.tcInfluence, [tc]: 0 } };
      }
      const restore = tcLastValueRef.current[tc] ?? DEFAULT_TC_INFLUENCE[tc] ?? 100;
      return { ...prev, tcInfluence: { ...prev.tcInfluence, [tc]: restore > 0 ? restore : 100 } };
    });
  };

  const excludeFastTcs = () => {
    updateConfig((prev) => {
      const next = { ...prev.tcInfluence };
      for (const tc of ['bullet', 'blitz'] as TimeClass[]) {
        if ((next[tc] ?? 0) > 0) tcLastValueRef.current[tc] = next[tc];
        next[tc] = 0;
      }
      return { ...prev, tcInfluence: next };
    });
  };

  const resetTc = () => {
    updateConfig((prev) => ({ ...prev, tcInfluence: { ...DEFAULT_TC_INFLUENCE } }));
  };

  const saveBot = async () => {
    if (!selectedCount) {
      pushToast('Add at least one account to the blend before saving a bot.', 'info');
      return;
    }
    const blendNames = [...blend.accountShares.map((a) => a.name), ...blend.legendShares.map((l) => l.name)];
    const name = (config.name ?? '').trim() || `${blendNames.map((n) => n.split(' ')[0]).slice(0, 2).join(' + ')} blend`;
    const savedConfig = normalizeBlendConfig(accounts, { ...config, name });
    const bot: SavedBot = {
      id: `bot:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
      name,
      config: savedConfig,
      difficulty,
      createdAt: Date.now(),
    };
    await addBot(bot);
    // Keep the name in the builder so the next game shows it too.
    setConfig(savedConfig);
    pushToast(`Saved bot “${name}” locally.`, 'success');
  };

  const loadBot = (bot: SavedBot) => {
    setConfig(normalizeBlendConfig(accounts, { ...bot.config, name: bot.name }));
    setDifficulty(isDifficulty(bot.difficulty) ? bot.difficulty : 0);
    // Loading only fills the builder. Play should use the edited builder blend.
    try {
      localStorage.removeItem(SELECTED_BOT_KEY);
      localStorage.removeItem(SELECTED_LEGEND_KEY);
    } catch {
      /* ignore */
    }
    pushToast(`Loaded “${bot.name}” into the blend builder.`, 'info');
  };

  const playBot = (bot?: SavedBot) => {
    if (bot) {
      setConfig(normalizeBlendConfig(accounts, { ...bot.config, name: bot.name }));
      setDifficulty(isDifficulty(bot.difficulty) ? bot.difficulty : 0);
      try {
        localStorage.setItem(SELECTED_BOT_KEY, bot.id);
        localStorage.removeItem(SELECTED_LEGEND_KEY);
      } catch {
        /* ignore */
      }
    } else {
      // Play the current builder blend, not a legend or saved bot selected earlier.
      try {
        localStorage.setItem(BLEND_CONFIG_KEY, JSON.stringify(normalizeBlendConfig(accounts, config)));
        localStorage.removeItem(SELECTED_BOT_KEY);
        localStorage.removeItem(SELECTED_LEGEND_KEY);
      } catch {
        /* ignore */
      }
    }
    onNavigate('play', bot ? { botId: bot.id, playAs: 'w' } : { blend: true, playAs: 'w' });
  };

  return {
    config,
    difficulty,
    setDifficulty,
    legendToAdd,
    setLegendToAdd,
    tcCounts,
    updateConfig,
    accountById,
    blend,
    blendElo,
    blendSummary,
    effective,
    legendConfig,
    shareRows,
    analyzedGames,
    rawSelected,
    rawSliderSum,
    selectedCount,
    addAccount,
    addLegend,
    removeFromBlend,
    removeLegend,
    setPercent,
    setLegendPercent,
    balanceAccounts,
    setTc,
    toggleTcExcluded,
    excludeFastTcs,
    resetTc,
    saveBot,
    loadBot,
    playBot,
    analysis,
  };
}

export type BlendBuilderController = ReturnType<typeof useBlendBuilder>;
