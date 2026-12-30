import { useCallback, useEffect, useState } from 'react';
import type { BlendConfig, PlayerAccount } from '../../types';
import { BLEND_CONFIG_KEY, loadBuilderConfig } from '../../lib/blendStorage';
import { normalizeBlendConfig } from '../../lib/blend';
import { readMix, writeMix, type MixEntry } from '../../lib/mix';

/** The mix being edited. It is remembered in this browser until it is changed. */
export function useMix(accounts: PlayerAccount[]) {
  const [config, setConfig] = useState<BlendConfig>(() => {
    const loaded = loadBuilderConfig(accounts);
    return writeMix(loaded, readMix(loaded));
  });
  useEffect(() => {
    try {
      localStorage.setItem(BLEND_CONFIG_KEY, JSON.stringify(config));
    } catch {
      /* Private mode: the mix lasts for this visit. */
    }
  }, [config]);
  const edit = useCallback((change: (entries: MixEntry[]) => MixEntry[]) => setConfig((prev) => writeMix(prev, change(readMix(prev)))), []);
  const load = useCallback((next: BlendConfig) => {
    const clean = normalizeBlendConfig(accounts, next);
    setConfig(writeMix({ ...clean, name: next.name }, readMix(clean)));
  }, [accounts]);
  return { config, entries: readMix(config), setConfig, edit, load };
}
