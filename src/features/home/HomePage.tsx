import { useMemo, useState } from 'react';
import { LEGENDS, searchLegends } from '../../data/legends';
import { hrefFor } from '../../app/routes';
import { isPlayersTurn } from '../../lib/activeGames';
import { legendPortrait } from '../../lib/legendPortraits';
import { filterLegendsByFacets } from '../../lib/listFilters';
import { MixIcon } from '../../components/icons';
import { Face, MixFace, PLAIN_COLOR, cx } from '../../components/ui';
import { useApp } from '../../state/AppContext';
import { mixPeople } from '../game/opponent';
import { StartPanel } from './StartPanel';
import { FIRST_CHOICE, TYPICAL_KEY, readLastChoice, rememberChoice, resolveChoice, type ChoiceKey } from './choices';
import './home.css';

const STYLES = [...new Set(LEGENDS.flatMap((l) => l.style))].sort();
const COUNTRIES = [...new Set(LEGENDS.map((l) => l.country))].sort();
const surname = (name: string) => name.split(' ').at(-1) ?? name;

export default function HomePage() {
  const { accounts, bots, activeGames } = useApp();
  const [picked, setPicked] = useState<ChoiceKey>(readLastChoice);
  const [query, setQuery] = useState('');
  const [style, setStyle] = useState('all');
  const [country, setCountry] = useState('all');
  const found = useMemo(() => new Set(filterLegendsByFacets(searchLegends(query), style, country).map((l) => l.id)), [query, style, country]);
  const waiting = activeGames[0];

  const key = resolveChoice(picked, accounts, bots) ? picked : FIRST_CHOICE;
  const opponent = useMemo(() => resolveChoice(key, accounts, bots)!, [key, accounts, bots]);
  const pick = (next: ChoiceKey) => {
    setPicked(next);
    rememberChoice(next);
    if (window.matchMedia('(max-width: 60rem)').matches) document.getElementById('start')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="page">
      <header className="home-top">
        <h1>Who do you want to play?</h1>
        {waiting && (
          <p>
            {`Your game with ${waiting.botName} is still open${isPlayersTurn(waiting) ? ', and it’s your move' : ''}. `}<a className="link" href={hrefFor({ page: 'game', id: waiting.id })}>Continue</a>
          </p>
        )}
      </header>
      <div className="home">
        <div>
          <div className="faces" role="radiogroup" aria-label="Legends">
            {LEGENDS.map((legend) => {
              const id = `legend:${legend.id}`;
              return (
                <button key={id} type="button" role="radio" aria-checked={key === id} className={cx('faces-sq', !found.has(legend.id) && 'is-out')} title={`${legend.name}, about ${legend.strength}`} onClick={() => pick(id)}>
                  <Face name={legend.name} image={legendPortrait(legend.id)} size={128} />
                  <span>{surname(legend.name)}</span>
                </button>
              );
            })}
          </div>
          <div className="find">
            <input className="input" type="search" placeholder="Find a legend" aria-label="Find a legend" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select className="input" aria-label="Style" value={style} onChange={(e) => setStyle(e.target.value)}><option value="all">Any style</option>{STYLES.map((s) => <option key={s}>{s}</option>)}</select>
            <select className="input" aria-label="Country" value={country} onChange={(e) => setCountry(e.target.value)}><option value="all">Any country</option>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          {found.size === 0 && <p className="muted">Nobody fits all of that. Try fewer choices.</p>}

          <section className="section">
            <h2>Your own opponents</h2>
            <div className="own">
              <a href={hrefFor({ page: 'mix' })}><MixIcon size={96} /><span>Mix a new one</span></a>
              {bots.map((bot) => (
                <button key={bot.id} type="button" aria-pressed={key === `bot:${bot.id}`} onClick={() => pick(`bot:${bot.id}`)}>
                  <MixFace people={mixPeople(bot.config, accounts)} size={96} /><span>{bot.name}</span>
                </button>
              ))}
              {accounts.map((account) => (
                <button key={account.id} type="button" aria-pressed={key === `account:${account.id}`} onClick={() => pick(`account:${account.id}`)}>
                  <Face name={account.displayName} size={96} /><span>{account.displayName}</span>
                </button>
              ))}
              <button type="button" aria-pressed={key === TYPICAL_KEY} onClick={() => pick(TYPICAL_KEY)}>
                <Face name="Average Joe" color={PLAIN_COLOR} size={96} /><span>Average Joe</span>
              </button>
            </div>
            {accounts.length === 0 && <p className="muted">Want to play a friend, or yourself? <a className="link" href={hrefFor({ page: 'players' })}>Add their Chess.com or Lichess name</a>.</p>}
          </section>
        </div>
        <div id="start" className="home-start"><StartPanel opponent={opponent} accounts={accounts} /></div>
      </div>
    </div>
  );
}
