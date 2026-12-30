import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { DEFAULT_TC_INFLUENCE, TIME_CLASSES, type SavedBot, type TimeClass } from '../../types';
import { LEGENDS } from '../../data/legends';
import { hrefFor } from '../../app/routes';
import { GAME_PHASES, PHASE_LABEL } from '../../lib/analysis';
import { buildBlendData, summarizeBlendElo } from '../../lib/blend';
import { TIME_LABEL, plural } from '../../lib/labels';
import { legendPortrait } from '../../lib/legendPortraits';
import { MAX_MIX, addToMix, evenShares, moveSeam, removeFromMix } from '../../lib/mix';
import { DiceIcon, SaveIcon, TrashIcon } from '../../components/icons';
import { Ask, Button, Face, IconButton, MixFace, Slider } from '../../components/ui';
import { useApp } from '../../state/AppContext';
import { mixName, mixOpponent, mixPeople } from '../game/opponent';
import { StartPanel } from '../home/StartPanel';
import { MixStrip } from './MixStrip';
import { useMix } from './useMix';
import './mix.css';

export default function MixPage() {
  const { accounts, bots, addBot, removeBot, pushToast, settings } = useApp();
  const { config, entries, setConfig, edit, load } = useMix(accounts);
  const [name, setName] = useState(config.name ?? '');
  const people = useMemo(() => mixPeople(config, accounts), [config, accounts]);
  const blend = useMemo(() => buildBlendData(accounts, config, { withBook: false }), [accounts, config]);
  const summary = useMemo(() => summarizeBlendElo(blend), [blend]);
  const named = useMemo(() => ({ ...config, name: name.trim() || undefined }), [config, name]);
  const opponent = useMemo(() => mixOpponent(named), [named]);
  const full = entries.length >= MAX_MIX;
  const inMix = (id: string) => entries.some((e) => e.id === id);
  const toggle = (kind: 'account' | 'legend', id: string) => edit((prev) => (inMix(id) ? removeFromMix(prev, kind, id) : addToMix(prev, kind, id)));

  const surprise = () => {
    const picks = [...LEGENDS].map((l) => ({ l, r: Math.random() })).sort((a, b) => a.r - b.r).slice(0, 3);
    edit(() => picks.reduce((mix, { l }) => addToMix(mix, 'legend', l.id), [] as typeof entries));
  };
  const save = async () => {
    const title = name.trim() || mixName(people);
    await addBot({ id: `bot:${crypto.randomUUID?.() ?? Date.now()}`, name: title, config: { ...config, name: title }, difficulty: settings.defaultDifficulty, createdAt: Date.now() });
    setName(title);
    pushToast(`Saved ${title}. You’ll find it on the Play page.`, 'success');
  };
  const edited = (bot: SavedBot) => {
    load({ ...bot.config, name: bot.name });
    setName(bot.name);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="page">
      <header className="page-top">
        <h1>Mix an opponent</h1>
        <Button onClick={surprise}><DiceIcon /> Surprise me</Button>
      </header>

      {people.length > 0 ? (
        <>
          <MixStrip people={people} onSeam={(index, delta) => edit((prev) => moveSeam(prev, index, delta))} />
          <ul className="mix-names">
            {people.map((p) => (
              <li key={p.id}>
                <i style={{ background: p.color }} />{p.name}
                <IconButton label={`Remove ${p.name}`} className="btn-small" onClick={() => edit((prev) => removeFromMix(removeFromMix(prev, 'account', p.id), 'legend', p.id))}><X size={16} /></IconButton>
              </li>
            ))}
            {people.length > 1 && <li><button type="button" className="link" onClick={() => edit(evenShares)}>Make it even</button></li>}
          </ul>
          <p className="muted">{people.length > 1 ? 'Drag the lines to change how much each player counts.' : 'Add someone else below to start mixing.'}</p>
        </>
      ) : (
        <div className="strip is-empty"><p>Pick two or more players below. They become one opponent.</p></div>
      )}

      <div className="mix-body">
        <div>
          <h2>{full ? 'That’s six, the most a mix can hold' : 'Who goes in?'}</h2>
          <div className="mix-pool">
            {accounts.map((a) => (
              <button key={a.id} type="button" aria-pressed={inMix(a.id)} disabled={full && !inMix(a.id)} onClick={() => toggle('account', a.id)}><Face name={a.displayName} size={96} /><span>{a.displayName}</span></button>
            ))}
            {LEGENDS.map((l) => (
              <button key={l.id} type="button" aria-pressed={inMix(l.id)} disabled={full && !inMix(l.id)} onClick={() => toggle('legend', l.id)}><Face name={l.name} image={legendPortrait(l.id)} size={96} /><span>{l.name.split(' ').at(-1)}</span></button>
            ))}
          </div>
          <p className="muted">Real people can go in too. <a className="link" href={hrefFor({ page: 'players' })}>Add a Chess.com or Lichess player</a></p>

          <div className="section">
            {config.accounts.length > 0 && <Ask question="Which of their games count?"><TimeMix config={config} accounts={accounts} onChange={(tcInfluence) => setConfig((prev) => ({ ...prev, tcInfluence }))} /></Ask>}
            {summary && (
              <Ask question="How strong is this mix?">
                <p>About <strong>{Math.round(summary.elo)}</strong>{`, ${summary.games > 0 ? `judged from the moves in ${plural(summary.games, 'checked game')}` : 'from the strength set for each legend'}. Website ratings are never used.`}</p>
                <ul className="factors">
                  {GAME_PHASES.map((phase) => <li key={phase}><span>{PHASE_LABEL[phase]}</span><strong className="num">{summary.phases[phase].elo === null ? 'Not known yet' : Math.round(summary.phases[phase].elo)}</strong></li>)}
                </ul>
                {summary.games > 0 && <p className="muted num">{`Average accuracy ${summary.accuracy.toFixed(0)}%, losing ${(summary.acpl / 100).toFixed(2)} pawns a move.`}</p>}
              </Ask>
            )}
          </div>

          {bots.length > 0 && (
            <section className="section">
              <h2>Saved mixes</h2>
              <ul className="mix-saved">
                {bots.map((bot) => (
                  <li key={bot.id}>
                    <MixFace people={mixPeople(bot.config, accounts)} size={72} />
                    <strong>{bot.name}</strong>
                    <Button size="small" className="push" onClick={() => edited(bot)}>Edit a copy</Button>
                    <IconButton label={`Delete ${bot.name}`} onClick={() => { void removeBot(bot.id); pushToast(`Deleted ${bot.name}.`); }}><TrashIcon /></IconButton>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        {people.length > 0 && (
          <div className="mix-start">
            <StartPanel opponent={opponent} accounts={accounts} />
            <div className="mix-save">
              <input className="input" aria-label="Name this mix" placeholder={`Name it, like “${mixName(people)}”`} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
              <Button onClick={() => void save()}><SaveIcon /> Save</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TimeMix({ config, accounts, onChange }: Pick<ReturnType<typeof useMix>, 'config'> & { accounts: ReturnType<typeof useApp>['accounts']; onChange: (influence: Record<TimeClass, number>) => void }) {
  const chosen = accounts.filter((a) => config.accounts.some((c) => c.accountId === a.id));
  const games = chosen.flatMap((a) => a.games);
  const set = (patch: Partial<Record<TimeClass, number>>) => onChange({ ...config.tcInfluence, ...patch });
  return (
    <div className="answer">
      <p className="muted">Slide a speed to zero to leave those games out.</p>
      {TIME_CLASSES.map((tc) => {
        const count = games.filter((g) => g.timeClass === tc).length;
        if (!count) return null;
        const value = config.tcInfluence[tc];
        return (
          <div key={tc} className="time-row">
            <span>{TIME_LABEL[tc]}</span>
            <Slider label={`${TIME_LABEL[tc]} games`} value={value} onChange={(v) => set({ [tc]: v })} />
            <span className="muted num">{value === 0 ? 'Left out' : plural(count, 'game')}</span>
          </div>
        );
      })}
      <div className="row">
        <Button size="small" onClick={() => set({ bullet: 0, blitz: 0 })}>Leave out fast games</Button>
        <Button size="small" look="bare" onClick={() => onChange({ ...DEFAULT_TC_INFLUENCE })}>Count everything</Button>
      </div>
    </div>
  );
}
