import { useMemo, useState } from 'react';
import { ArrowRight, Play, Save, Swords, Trash2 } from 'lucide-react';
import type { NavOptions, PageId } from '../../nav';
import type { SavedBot } from '../../types';
import { formatDate } from '../../lib/chess';
import { formatDifficulty } from '../../lib/bot';
import { filterSavedBots } from '../../lib/listFilters';
import { Button, Card, CardHeader, EmptyState } from '../../components/ui';
import { FilterBar, FilterSearch } from '../../components/Filters';

/** Saved bots card: search, load into the builder, play or delete saved bots. */
export function SavedBotsCard({
  bots,
  onLoadBot,
  onPlayBot,
  onRemoveBot,
  onNavigate,
}: {
  bots: SavedBot[];
  onLoadBot: (bot: SavedBot) => void;
  onPlayBot: (bot?: SavedBot) => void;
  onRemoveBot: (id: string) => Promise<void>;
  onNavigate: (page: PageId, opts?: NavOptions) => void;
}) {
  const [botQuery, setBotQuery] = useState('');
  const visibleBots = useMemo(() => filterSavedBots(bots, botQuery), [bots, botQuery]);
  const hasBotFilter = botQuery.trim() !== '';

  return (
    <Card className="saved-bots-card">
      <CardHeader icon={<Save size={18} />} title="Saved bots" subtitle={`${bots.length} saved on this device`} />
      {bots.length === 0 ? (
        <EmptyState icon={<Swords size={22} />} title="No saved bots yet" compact>
          Configure a blend above and press “Save custom bot”. It keeps its account weights, time-control influences and default difficulty.
        </EmptyState>
      ) : (
        <>
          <FilterBar
            count={`${visibleBots.length} of ${bots.length} saved bots`}
            onReset={hasBotFilter ? () => setBotQuery('') : undefined}
          >
            <FilterSearch
              value={botQuery}
              onChange={setBotQuery}
              placeholder="Search saved bots by name…"
              ariaLabel="Search saved bots"
            />
          </FilterBar>
          {visibleBots.length === 0 ? (
            <div className="filter-empty">No saved bots match these filters.</div>
          ) : (
            <div className="saved-bots-list">
              {visibleBots.map((bot) => (
                <div className="saved-bot-row" key={bot.id}>
                  <div className="saved-bot-main">
                    <strong>{bot.name}</strong>
                    <span>
                      {bot.config.accounts.length} account{bot.config.accounts.length === 1 ? '' : 's'}{(bot.config.legends?.length ?? 0) > 0 ? ` · ${bot.config.legends!.length} historical player${bot.config.legends!.length === 1 ? '' : 's'}` : ''} · difficulty {formatDifficulty(bot.difficulty)} · saved {formatDate(bot.createdAt)}
                    </span>
                  </div>
                  <div className="saved-bot-actions">
                    <Button variant="ghost" size="sm" onClick={() => onLoadBot(bot)} title="Load into the blend builder">Load</Button>
                    <Button variant="secondary" size="sm" onClick={() => onPlayBot(bot)}>
                      <Play size={13} /> Play
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => void onRemoveBot(bot.id)} aria-label={`Delete ${bot.name}`} title="Delete saved bot">
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <div className="saved-bots-foot">
        <Button variant="ghost" size="sm" onClick={() => onNavigate('analysis')}>
          How Elo is estimated <ArrowRight size={14} />
        </Button>
      </div>
    </Card>
  );
}
