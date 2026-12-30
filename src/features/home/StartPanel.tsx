import { useMemo, useState } from 'react';
import { DIFFICULTIES, type Difficulty, type PlayerAccount } from '../../types';
import { go } from '../../app/router';
import { PieceIcon } from '../../components/board';
import { DiceIcon } from '../../components/icons';
import { Button, MixFace, Segmented, Slider } from '../../components/ui';
import { useApp } from '../../state/AppContext';
import { opponentName, opponentPeople, useOpponentBrain, type Opponent } from '../game/opponent';
import { startSession, type SideChoice } from '../game/session';
import { STRENGTH_LABEL } from '../game/strength';

const NO_CHOICES = {};

function describe(opponent: Opponent, brain: ReturnType<typeof useOpponentBrain>): string {
  if (brain.legend) return brain.legend.blurb;
  if (brain.blend.style.traits.length) return `Plays a style that is ${brain.blend.style.traits.slice(0, 3).join(', ').toLowerCase()}.`;
  return opponent.config.accounts.length ? 'Their games haven’t been checked yet, so the strength is a guess for now.' : 'Plays like an ordinary club player: natural moves and natural mistakes.';
}

/** Side, strength and the button that starts the game. */
export function StartPanel({ opponent, accounts, onStart }: { opponent: Opponent; accounts: PlayerAccount[]; onStart?: () => void }) {
  const { settings } = useApp();
  const [side, setSide] = useState<SideChoice>('w');
  const [difficulty, setDifficulty] = useState<Difficulty>(settings.defaultDifficulty);
  const brain = useOpponentBrain(opponent, accounts, 'b', NO_CHOICES, difficulty);
  const name = opponentName(opponent, accounts);
  const people = useMemo(() => opponentPeople(opponent, accounts), [opponent, accounts]);
  const start = () => {
    onStart?.();
    go({ page: 'game', id: startSession(opponent, side, difficulty).id });
  };
  return (
    <div className="start">
      <div className="start-who">
        <MixFace people={people} size={220} />
        <div><h2>{name}</h2>{brain.legend && <p className="muted"><bdi dir="ltr">{brain.legend.years}</bdi></p>}</div>
      </div>
      <p className="start-blurb">{describe(opponent, brain)}</p>
      <div className="start-choice">
        <div className="row"><h4>{STRENGTH_LABEL[difficulty]}</h4><span className="push muted num">{`About ${brain.elo}`}</span></div>
        <Slider label="Strength" min={0} max={DIFFICULTIES.length - 1} value={DIFFICULTIES.indexOf(difficulty)} valueText={STRENGTH_LABEL[difficulty]} onChange={(i) => setDifficulty(DIFFICULTIES[i])} />
      </div>
      <Segmented
        wide
        label="Your pieces"
        value={side}
        onChange={setSide}
        options={[
          { value: 'w', name: 'Play White', label: <><PieceIcon type="k" color="w" size={26} /> White</> },
          { value: 'b', name: 'Play Black', label: <><PieceIcon type="k" color="b" size={26} /> Black</> },
          { value: 'random', name: 'Either side, by chance', label: <><DiceIcon size={22} /> Either</> },
        ]}
      />
      <Button look="main" size="big" onClick={start}>{`Play ${brain.legend ? name.split(' ').at(-1) : name}`}</Button>
    </div>
  );
}
