import { useEffect, useState } from 'react';
import { EMPTY_FILTER, type GameFilter, type PlayerAccount } from '../../types';
import { go } from '../../app/router';
import type { ReportTab } from '../../app/routes';
import { PLATFORM_LABEL } from '../../lib/accounts';
import { ARCHETYPES } from '../../lib/archetypes';
import { plural } from '../../lib/labels';
import { FilterIcon, GiftIcon, PlayIcon } from '../../components/icons';
import { Button, Dialog, Empty, Face, ScoreStrip, Tabs } from '../../components/ui';
import { useApp } from '../../state/AppContext';
import { accountOpponent } from '../game/opponent';
import { StartPanel } from '../home/StartPanel';
import '../home/home.css';
import { WrappedDialog } from '../wrapped/WrappedDialog';
import { FilterPanel } from './FilterPanel';
import { modelPortrait } from './parts';
import { Mindset } from './tabs/Mindset';
import { Openings } from './tabs/Openings';
import { Overview } from './tabs/Overview';
import { Rivals } from './tabs/Rivals';
import { Tactics } from './tabs/Tactics';
import { useReport } from './useReport';
import './report.css';

const TABS: { value: ReportTab; label: string }[] = [
  { value: 'overview', label: 'Overview' }, { value: 'mindset', label: 'Mindset' }, { value: 'openings', label: 'Openings' }, { value: 'tactics', label: 'Tactics' }, { value: 'rivals', label: 'Rivals' },
];
const PANEL = { overview: Overview, mindset: Mindset, openings: Openings, tactics: Tactics, rivals: Rivals };

export default function ReportPage({ accountId, tab }: { accountId: string; tab: ReportTab }) {
  const { accounts } = useApp();
  const account = accounts.find((a) => a.id === accountId);
  useEffect(() => {
    if (!account) go({ page: 'players' }, { replace: true });
  }, [account]);
  return account ? <ReportView account={account} tab={tab} /> : null;
}

function ReportView({ account, tab }: { account: PlayerAccount; tab: ReportTab }) {
  const [filter, setFilter] = useState<GameFilter>(EMPTY_FILTER);
  const [filtering, setFiltering] = useState(false);
  const [dialog, setDialog] = useState<'play' | 'styles' | 'wrapped' | null>(null);
  const report = useReport(account, filter);
  const { scout, elo, archetype } = report;
  const { sample } = scout;
  const Panel = PANEL[tab];
  const close = () => setDialog(null);
  return (
    <div className="page">
      <header className="report-top">
        <Face name={account.displayName} size={120} />
        <div><h1 translate="no">{account.displayName}</h1><p className="muted">{`${sample.games === sample.totalAccountGames ? plural(sample.games, 'game') : `${sample.games} of ${plural(sample.totalAccountGames, 'game')}`} from ${PLATFORM_LABEL[account.platform]}`}</p></div>
        <div className="row push">
          <Button look="main" onClick={() => setDialog('play')}><PlayIcon /> Play them</Button>
          <Button disabled={!sample.games} onClick={() => setDialog('wrapped')}><GiftIcon /> Wrapped</Button>
          <Button aria-expanded={filtering} aria-pressed={filtering} onClick={() => setFiltering((v) => !v)}><FilterIcon /> Filter</Button>
        </div>
      </header>
      {filtering && <FilterPanel account={account} filter={filter} onApply={setFilter} />}
      {!sample.games ? (
        <Empty title="No games match"><p>Try wider dates or more speeds.</p><Button onClick={() => setFilter(EMPTY_FILTER)}>Use every game</Button></Empty>
      ) : (
        <>
          <div className="report-sum">
            {archetype && (
              <div className="report-style">
                <Face name={archetype.archetype.legend} image={modelPortrait(archetype.archetype.id)} size={200} />
                <div>
                  <h2>{`Plays like ${archetype.archetype.legend}`}</h2>
                  <p>{archetype.archetype.description}</p>
                  <button type="button" className="link" onClick={() => setDialog('styles')}>Why, and what else is there?</button>
                </div>
              </div>
            )}
            <dl className="report-numbers num">
              <div><dt>Strength</dt><dd>{elo ? Math.round(elo.elo) : '?'}</dd></div>
              <div><dt>Accuracy</dt><dd>{elo ? `${Math.round(elo.accuracy)}%` : '?'}</dd></div>
              <div><dt>Score</dt><dd>{Math.round(sample.scorePct)}%</dd></div>
              <div className="report-strip"><ScoreStrip wins={sample.wins} draws={sample.draws} losses={sample.losses} /><span className="muted small">{`${sample.wins} won, ${sample.draws} drawn, ${sample.losses} lost`}</span></div>
            </dl>
          </div>
          <Tabs label="Report" value={tab} options={TABS} onChange={(next) => go({ page: 'report', accountId: account.id, tab: next })} />
          <Panel report={report} />
        </>
      )}

      <Dialog open={dialog === 'play'} onClose={close} title="Set up your game"><StartPanel opponent={accountOpponent(account)} accounts={[account]} onStart={close} /></Dialog>
      <Dialog open={dialog === 'styles'} onClose={close} title="Six ways to play" wide>
        {archetype && <div className="styles-why"><h4>{`Why ${archetype.archetype.name}`}</h4><ul className="plain">{archetype.evidence.map((e) => <li key={e}>{e}</li>)}</ul>{archetype.sampleNote && <p className="muted">{archetype.sampleNote}</p>}</div>}
        <ul className="styles">
          {ARCHETYPES.map((a) => (
            <li key={a.id} className={a.id === archetype?.archetype.id ? 'is-them' : undefined}>
              <Face name={a.legend} image={modelPortrait(a.id)} size={104} />
              <div><h4>{a.name}</h4><p className="muted small">{a.legend}</p><p className="small">{a.description}</p></div>
            </li>
          ))}
        </ul>
      </Dialog>
      {dialog === 'wrapped' && <WrappedDialog account={account} filter={filter} onClose={close} />}
    </div>
  );
}
