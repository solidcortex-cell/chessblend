import { useMemo, type ReactNode } from 'react';
import {
  ArrowRight,
  Cpu,
  Play,
  Radar,
  ShieldCheck,
  Sparkles,
  Swords,
  Upload,
  Users,
} from 'lucide-react';
import { Board, fenFromLine } from '../components/Board';
import { Piece } from '../components/Pieces';
import { Button } from '../components/ui';

const WELCOME_LINE = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'Nf6', 'O-O', 'd6', 'c3', 'O-O'];

const FEATURES = [
  {
    icon: <Swords size={20} />,
    title: 'Real playing styles',
    text: "Import games from Chess.com, Lichess, or PGN. ChessBlend learns each player's openings, habits, and mistakes from the moves they really played.",
  },
  {
    icon: <Users size={20} />,
    title: 'Blend up to six players',
    text: 'Mix accounts and chess legends with simple sliders. The result is one opponent with a style that belongs to no single player.',
  },
  {
    icon: <Radar size={20} />,
    title: 'See the full picture',
    text: 'Player Insights, Chess Wrapped, move review, and accuracy estimates turn your games into clear stories and useful lessons.',
  },
  {
    icon: <ShieldCheck size={20} />,
    title: 'Private and local',
    text: 'Your games stay in this browser. Maia-3 and Stockfish 19 run on your device, with no account or upload.',
  },
];

const STEPS = [
  {
    icon: <Upload size={19} />,
    title: 'Import real games',
    text: 'Add a Chess.com or Lichess username, or load a PGN file.',
  },
  {
    icon: <Users size={19} />,
    title: 'Build your blend',
    text: 'Choose up to six players and set how much each one shapes the bot.',
  },
  {
    icon: <Play size={19} />,
    title: 'Play and explore',
    text: 'Play your blend, scout any player, and review every move with engine feedback.',
  },
];

export function Welcome({ onStart, headerAction }: { onStart: () => void; headerAction?: ReactNode }) {
  const boardFen = useMemo(() => fenFromLine(WELCOME_LINE), []);

  return (
    <div className="welcome-root">
      <main className="welcome-page">
        <header className="welcome-header">
          <div className="brand welcome-brand">
            <span className="brand-mark" aria-hidden="true"><Piece type="n" color="w" /></span>
            <span className="brand-text">
              <strong translate="no">Chess<span>Blend</span></strong>
            </span>
          </div>
          {headerAction && <div className="welcome-header-action">{headerAction}</div>}
        </header>

        <section className="hero-card">
          <div className="hero-copy">
            <div className="eyebrow">
              <Sparkles size={13} /> Human chess, blended
            </div>
            <h1 className="hero-title welcome-title">Play like the players you <span className="text-accent">study</span></h1>
            <p className="hero-text welcome-lead">
              ChessBlend learns from real games. It studies how players open, attack, defend, and make mistakes, then
              blends them into one opponent you can play.
            </p>
            <div className="hero-actions">
              <Button variant="primary" size="lg" className="welcome-cta" onClick={onStart}>
                Get Started <ArrowRight size={18} />
              </Button>
            </div>
            <div className="hero-engines">
              <span><i className="pulse-dot" /> Stockfish 19 Lite · local WASM</span>
              <span><i className="pulse-dot" /> Maia-3 5M · local ONNX</span>
              <span><i className="pulse-dot" /> Data stays in this browser</span>
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-board-glow" />
            <div className="hero-board">
              <Board
                fen={boardFen}
                orientation="w"
                coordinates
                animations={false}
                interactive={false}
                size="hero"
              />
            </div>
            <div className="floating-chip chip-top">
              <span className="chip-icon"><Cpu size={15} /></span>
              <div>
                <strong>Maia-3 + Stockfish 19</strong>
                <small>Human moves, engine-checked</small>
              </div>
            </div>
            <div className="floating-chip chip-bottom">
              <span className="chip-icon"><Users size={15} /></span>
              <div>
                <strong>Up to 6 players</strong>
                <small>One unique playing style</small>
              </div>
            </div>
          </div>
        </section>

        <section className="welcome-section" aria-labelledby="welcome-features-title">
          <div className="welcome-section-head">
            <div className="eyebrow">Why ChessBlend</div>
            <h2 id="welcome-features-title">Chess that feels human.</h2>
          </div>
          <div className="welcome-feature-grid">
            {FEATURES.map((feature) => (
              <article className="welcome-feature-card" key={feature.title}>
                <span className="welcome-card-icon" aria-hidden="true">{feature.icon}</span>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="welcome-section" aria-labelledby="welcome-steps-title">
          <div className="welcome-section-head">
            <div className="eyebrow">How it works</div>
            <h2 id="welcome-steps-title">Three simple steps to your first game.</h2>
          </div>
          <ol className="welcome-step-grid">
            {STEPS.map((step, index) => (
              <li className="welcome-step-card" key={step.title}>
                <div className="welcome-step-top">
                  <span className="welcome-step-no">{index + 1}</span>
                  <span className="welcome-card-icon" aria-hidden="true">{step.icon}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </div>
  );
}
