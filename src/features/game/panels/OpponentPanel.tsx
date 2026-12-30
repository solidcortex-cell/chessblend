import { DIFFICULTIES, TIME_CLASSES, type Difficulty, type PlayerAccount } from '../../../types';
import { GAME_PHASES, PHASE_LABEL } from '../../../lib/analysis';
import { summarizeWeightedElo } from '../../../lib/blend';
import { topBotMoves } from '../../../lib/bot';
import { TIME_LABEL, plural } from '../../../lib/labels';
import { Ask, Bar, MixFace, Slider, Switch, type Person } from '../../../components/ui';
import { STRENGTH_LABEL } from '../strength';
import type { OpponentBrain, TimeChoices } from '../opponent';
import type { BotGame } from '../useBotGame';

interface OpponentPanelProps {
  bot: BotGame;
  brain: OpponentBrain;
  name: string;
  people: Person[];
  accounts: PlayerAccount[];
  difficulty: Difficulty;
  onDifficulty: (difficulty: Difficulty) => void;
  timeChoices: TimeChoices;
  onTimeChoices: (choices: TimeChoices) => void;
}

export function OpponentPanel({ bot, brain, name, people, accounts, difficulty, onDifficulty, timeChoices, onTimeChoices }: OpponentPanelProps) {
  const { legend, blend } = brain;
  return (
    <div>
      <div className="opponent-intro">
        <MixFace people={people} size={144} />
        <div>
          <h3>{name}</h3>
          <p className="muted">{legend ? <><bdi dir="ltr">{legend.years}</bdi>, <span>{legend.country}</span></> : blend.style.traits.slice(0, 3).join(', ')}</p>
        </div>
      </div>
      {legend && <p>{legend.blurb}</p>}
      <div className="strength">
        <div className="row"><h4>{STRENGTH_LABEL[difficulty]}</h4><span className="push muted num">{`About ${brain.elo}`}</span></div>
        <Slider label="Strength" min={0} max={DIFFICULTIES.length - 1} value={DIFFICULTIES.indexOf(difficulty)} valueText={STRENGTH_LABEL[difficulty]} onChange={(i) => onDifficulty(DIFFICULTIES[i])} />
      </div>
      <Ask question={`What is ${name} thinking?`} startOpen><Thinking bot={bot} name={name} /></Ask>
      {legend ? (
        <Ask question="How will they play?">
          <p>{`Opens with the ${legend.openings.join(', ')}. Known for: ${legend.style.join(', ').toLowerCase()}.`}</p>
          <p className="muted">After the opening, a model trained on human games picks the moves at this strength. It imitates a style; it doesn’t replay real games.</p>
        </Ask>
      ) : (
        <>
          {people.length > 0 && brain.config.accounts.length + (brain.config.legends?.length ?? 0) > 0 && (
            <Ask question="Who is in this mix?"><Members brain={brain} people={people} accounts={accounts} /></Ask>
          )}
          {brain.config.accounts.length > 0 && (
            <Ask question="Which of their games count?">
              {TIME_CLASSES.map((tc) => (
                <Switch key={tc} label={TIME_LABEL[tc]} checked={brain.config.tcInfluence[tc] > 0} onChange={(on) => onTimeChoices({ ...timeChoices, [tc]: !on })} />
              ))}
              <p className="muted">This changes only the game you’re playing now.</p>
            </Ask>
          )}
        </>
      )}
      {bot.botInfo && <Ask question="How was the last move chosen?"><Decision info={bot.botInfo} /></Ask>}
    </div>
  );
}

/** A move is either from the opening lines, a surprise, or simply the likely one. */
function chosenWhy(listed: boolean, fromBook: boolean): string {
  if (fromBook) return ', from their opening lines';
  return listed ? '' : ', a surprise pick';
}

function Thinking({ bot, name }: { bot: BotGame; name: string }) {
  const source = bot.preview ?? bot.botInfo;
  if (!source) return <p>{bot.botThinking ? 'Choosing a move. The first one takes a moment while the engine loads.' : `Make a move to see which replies ${name} considers.`}</p>;
  const choices = topBotMoves(source.decision, source.uci, 3);
  const why = chosenWhy(choices.some((c) => c.uci === source.uci), source.usedBook);
  return (
    <>
      <ul className="thoughts">
        {choices.map((c) => (
          <li key={c.uci} className={c.chosen ? 'is-pick' : undefined}>
            <strong>{c.san}</strong>
            <Bar value={c.probability * 100} label={`Chance of ${c.san}`} color={c.chosen ? 'var(--mark)' : 'var(--draw)'} />
            <span className="num">{Math.round(c.probability * 100)}%</span>
          </li>
        ))}
      </ul>
      <p className="muted">
        {bot.preview ? `About to play ${source.san}${why}.` : `Played ${source.san}${why}.`}
      </p>
    </>
  );
}

function Members({ brain, people, accounts }: { brain: OpponentBrain; people: Person[]; accounts: PlayerAccount[] }) {
  const eloOf = (person: Person) => {
    const legendShare = brain.blend.legendShares.find((l) => l.legendId === person.id);
    if (legendShare) return legendShare.strength;
    const account = accounts.find((a) => a.id === person.id);
    return account ? summarizeWeightedElo(account.games.map((game) => ({ game, weight: 1 })))?.elo ?? null : null;
  };
  const phases = brain.summary?.phases;
  return (
    <>
      <ul className="factors">
        {people.map((p) => {
          const elo = eloOf(p);
          return <li key={p.id}><span>{p.name}{elo !== null && `, about ${Math.round(elo)}`}</span><strong className="num">{Math.round(p.share * 100)}%</strong></li>;
        })}
      </ul>
      <p className="muted">{`Learned from ${plural(brain.blend.rawSelectedGames, 'game')}.`}</p>
      {phases && GAME_PHASES.some((phase) => phases[phase].elo !== null) && (
        <ul className="factors">
          {GAME_PHASES.map((phase) => <li key={phase}><span>{PHASE_LABEL[phase]}</span><strong className="num">{phases[phase].elo === null ? 'Not known yet' : Math.round(phases[phase].elo)}</strong></li>)}
        </ul>
      )}
    </>
  );
}

function Decision({ info }: { info: NonNullable<BotGame['botInfo']> }) {
  const { chosen, lambda, cplCap } = info.decision;
  const rows: [string, string][] = info.usedBook
    ? [['Source', 'Opening lines'], ['How often they play it', `${Math.round(chosen.probability * 100)}%`]]
    : [
        ['A human would play it', `${Math.round(chosen.maiaProb * 100)}%`],
        ['Weight of their own past games', `${Math.round(lambda * 100)}%`],
        ['Worse than the best move by', `${(chosen.cpl / 100).toFixed(1)} pawns`],
        ['Largest slip allowed', `${(cplCap / 100).toFixed(1)} pawns`],
        ['Final chance of being picked', `${Math.round(chosen.probability * 100)}%`],
      ];
  return (
    <>
      <ul className="factors">
        {[...rows, ['Playing strength', String(info.maiaElo)], ['Time taken', `${(info.elapsedMs / 1000).toFixed(1)} s`]].map(([label, value]) => (
          <li key={label}><span>{label}</span><strong className="num">{value}</strong></li>
        ))}
      </ul>
      {info.warnings?.map((warning) => <p key={warning} className="muted">{warning}</p>)}
    </>
  );
}
