import type { ReactNode } from 'react';
import { getLegend } from '../../data/legends';
import { legendPortrait } from '../../lib/legendPortraits';
import { GlobeIcon, LogoIcon, MixIcon, PlayIcon, PlayersIcon } from '../../components/icons';
import { Button, MixFace, SLICE_COLORS, type Person } from '../../components/ui';
import { LanguageMenu } from '../../app/LanguageMenu';
import './welcome.css';

const PEOPLE: Person[] = ['tal', 'polgar', 'karpov'].flatMap((id, i) => {
  const legend = getLegend(id);
  return legend ? [{ id, name: legend.name, image: legendPortrait(id), share: 1, color: SLICE_COLORS[i] }] : [];
});

const STEPS: { title: string; text: string; icon: ReactNode }[] = [
  { title: 'Pick someone', text: 'Choose a legend, or add a friend by their Chess.com or Lichess name.', icon: <PlayersIcon size={72} /> },
  { title: 'Mix them, if you like', text: 'Blend up to six players into one opponent.', icon: <MixIcon size={72} /> },
  { title: 'Play and learn', text: 'Ask for a hint during the game, then see where it turned.', icon: <PlayIcon size={72} /> },
];

export default function WelcomePage({ onStart }: { onStart: () => void }) {
  return (
    <main className="page welcome">
      <header className="welcome-top">
        <span className="brand" translate="no"><LogoIcon size={32} /><span>ChessBlend</span></span>
        <LanguageMenu trigger={(props) => <Button look="bare" {...props}><GlobeIcon size={24} />Language</Button>} />
      </header>
      <section className="welcome-hello">
        <div>
          <h1>Play chess against legends, friends, or a mix of them</h1>
          <p>ChessBlend learns from real games how someone opens, attacks and slips up. Then it plays like them.</p>
          <Button look="main" size="big" onClick={onStart}>Choose who to play</Button>
        </div>
        <MixFace people={PEOPLE} size={448} />
      </section>
      <ol className="welcome-steps">
        {STEPS.map((step) => (
          <li key={step.title}>{step.icon}<div><h2>{step.title}</h2><p>{step.text}</p></div></li>
        ))}
      </ol>
      <p className="muted">It’s free, there’s no account, and your games stay on this device.</p>
    </main>
  );
}
