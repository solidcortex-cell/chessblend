import { useMemo, useState } from 'react';
import type { PlayerAccount } from '../../types';
import { hrefFor } from '../../app/routes';
import { PLATFORM_LABEL, countResults } from '../../lib/accounts';
import { summarizeGameElo } from '../../lib/analysis';
import { plural } from '../../lib/labels';
import { TrashIcon } from '../../components/icons';
import { Button, Dialog, Face, IconButton, ScoreStrip } from '../../components/ui';
import { useApp } from '../../state/AppContext';
import { AddPlayer } from './AddPlayer';
import './players.css';

export default function PlayersPage() {
  const { accounts, removeAccount, pushToast } = useApp();
  const [removing, setRemoving] = useState<PlayerAccount | null>(null);
  const remove = async (account: PlayerAccount) => {
    setRemoving(null);
    await removeAccount(account.id);
    pushToast(`Removed ${account.displayName}.`);
  };
  return (
    <div className="page">
      <h1>Players</h1>
      <p className="players-lead prose">Add yourself, a friend or your next opponent. You get a report on how they play, and you can play against them.</p>
      <AddPlayer />
      {accounts.length > 0 && <ul className="players">{accounts.map((account) => <PlayerRow key={account.id} account={account} onRemove={() => setRemoving(account)} />)}</ul>}
      <Dialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.displayName ?? ''}?`}
        footer={<><Button onClick={() => setRemoving(null)}>Keep</Button><Button look="danger" onClick={() => removing && void remove(removing)}>Remove</Button></>}
      >
        <p>This deletes {plural(removing?.games.length ?? 0, 'game')} from this browser. You can add the player again later.</p>
      </Dialog>
    </div>
  );
}

function PlayerRow({ account, onRemove }: { account: PlayerAccount; onRemove: () => void }) {
  const elo = useMemo(() => summarizeGameElo(account.games), [account.games]);
  const checked = account.games.filter((g) => g.analysis).length;
  const score = countResults(account.games);
  return (
    <li>
      <a href={hrefFor({ page: 'report', accountId: account.id, tab: 'overview' })}>
        <Face name={account.displayName} size={80} />
        <span className="players-who">
          <strong>{account.title && <em>{account.title}</em>}{account.displayName}</strong>
          <span className="muted small">{plural(account.games.length, 'game')} from {PLATFORM_LABEL[account.platform]}</span>
        </span>
        <span className="players-score"><ScoreStrip {...score} /><span className="muted small num">{score.wins} won, {score.draws} drawn, {score.losses} lost</span></span>
        <span className="players-elo num"><strong>{elo ? Math.round(elo.elo) : 'Not yet'}</strong><span className="muted small">{checked < account.games.length ? `${checked} of ${account.games.length} checked` : 'strength'}</span></span>
      </a>
      <IconButton label={`Remove ${account.displayName}`} onClick={onRemove}><TrashIcon /></IconButton>
    </li>
  );
}
