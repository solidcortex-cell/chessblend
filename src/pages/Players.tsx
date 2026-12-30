import { Play, Users } from 'lucide-react';
import type { NavOptions, PageId } from '../nav';
import type { PlayerAccount } from '../types';
import { useApp } from '../state/AppContext';
import { Button } from '../components/ui';
import { ImportCard } from './players/ImportCard';
import { BlendBuilder } from './players/BlendBuilder';
import { LibraryCard } from './players/LibraryCard';
import { SavedBotsCard } from './players/SavedBotsCard';
import { useBlendBuilder } from './players/useBlendBuilder';
import { usePlayerImport } from './players/usePlayerImport';

export function Players({ onNavigate }: { onNavigate: (page: PageId, opts?: NavOptions) => void }) {
  const { accounts, bots, ready, importAccounts, removeAccount, addBot, removeBot, pushToast, analysis } = useApp();
  const builder = useBlendBuilder({ accounts, ready, addBot, pushToast, analysis, onNavigate });
  const importer = usePlayerImport({ accounts, importAccounts, pushToast, updateConfig: builder.updateConfig });

  const removeAccountConfirmed = async (acc: PlayerAccount) => {
    const ok = window.confirm(`Remove ${acc.displayName} and all ${acc.games.length} stored games from this browser? This cannot be undone.`);
    if (!ok) return;
    await removeAccount(acc.id);
    pushToast(`Removed ${acc.displayName}.`, 'info');
  };

  return (
    <div className="page page-players">
      <div className="page-header">
        <div>
          <div className="eyebrow">Create custom opponent</div>
          <h1 className="page-title">Create a custom opponent</h1>
          <p className="page-subtitle">
            Import completed games, then mix up to six accounts and historical players with any number of time controls. Every game counts equally in its bin; age is never weighted.
          </p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" onClick={() => onNavigate('scout')}>
            <Users size={16} /> Open Player Insights
          </Button>
          <Button variant="primary" onClick={() => builder.playBot()}>
            <Play size={16} /> Play a bot
          </Button>
        </div>
      </div>

      <ImportCard importer={importer} />

      <div className="players-two-col">
        <BlendBuilder builder={builder} accounts={accounts} ready={ready} />
        <div className="players-side">
          <LibraryCard accounts={accounts} onNavigate={onNavigate} onRemoveAccount={removeAccountConfirmed} />
          <SavedBotsCard
            bots={bots}
            onLoadBot={builder.loadBot}
            onPlayBot={builder.playBot}
            onRemoveBot={removeBot}
            onNavigate={onNavigate}
          />
        </div>
      </div>
    </div>
  );
}
