import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Download,
  Play,
  Radar,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Swords,
  Upload,
  Users,
} from 'lucide-react';
import { Board, fenFromLine } from '../components/Board';
import { Piece } from '../components/Pieces';
import { Button } from '../components/ui';
import { isNativeMobileApp, isStandaloneApp } from '../lib/pwa';
import { downloadWebClipProfile } from '../lib/mobilePackages';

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
    text: 'Your games stay in this browser. Maia-3 and Reckless run on your device, with no account or upload.',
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

export function Welcome({
  onStart,
  headerAction,
  focusMobile = false,
}: {
  onStart: () => void;
  headerAction?: ReactNode;
  focusMobile?: boolean;
}) {
  const boardFen = useMemo(() => fenFromLine(WELCOME_LINE), []);
  const nativeApp = useMemo(() => isNativeMobileApp(), []);
  const installed = useMemo(() => nativeApp || isStandaloneApp(), [nativeApp]);
  const [steps, setSteps] = useState<'ios' | null>(null);

  const scrollToMobile = () => {
    document.getElementById('welcome-mobile')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  useEffect(() => {
    if (!focusMobile) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('welcome-mobile')?.scrollIntoView({ block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusMobile]);

  const handleIosDownload = async () => {
    setSteps('ios');
    await downloadWebClipProfile();
  };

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
            <button type="button" className="hero-download-btn" onClick={scrollToMobile}>
              <Download size={24} aria-hidden="true" /> Download for Mobile
            </button>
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
              <span><i className="pulse-dot" /> Reckless · local WASM</span>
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
                <strong>Maia-3 + Reckless</strong>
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

        <section className="welcome-mobile" id="welcome-mobile" aria-labelledby="welcome-mobile-title">
          <div className="welcome-mobile-copy">
            <div className="eyebrow"><Smartphone size={13} /> Mobile app</div>
            <h2 id="welcome-mobile-title">Download ChessBlend for your phone.</h2>
            <p>
              Get the Android app file or the iPhone and iPad profile. Both install ChessBlend on your phone with touch
              controls. Your games, engines and analysis stay on your device, and the app works offline.
            </p>
            <ul className="welcome-mobile-points">
              <li><CheckCircle2 size={14} /> Home-screen icon and full-screen play</li>
              <li><CheckCircle2 size={14} /> Local engines and games — no account needed</li>
              <li><CheckCircle2 size={14} /> Works offline</li>
            </ul>
          </div>
          <div className="welcome-mobile-actions">
            {installed ? (
              <div className="welcome-mobile-installed" role="status">
                <CheckCircle2 size={18} />
                <div>
                  <strong>ChessBlend is installed</strong>
                  <span>{nativeApp ? 'You are using the Android app.' : 'Open it from your home screen.'}</span>
                </div>
              </div>
            ) : (
              <>
                <a
                  className="mobile-app-btn is-primary"
                  href="./downloads/ChessBlend-Android.apk"
                  download="ChessBlend-Android.apk"
                >
                  <span className="mobile-app-icon" aria-hidden="true"><Smartphone size={20} /></span>
                  <span className="mobile-app-text">
                    <strong>Download for Android</strong>
                    <small>Android app file (APK) · works offline</small>
                  </span>
                  <Download size={18} aria-hidden="true" />
                </a>
                <button type="button" className="mobile-app-btn" onClick={() => void handleIosDownload()}>
                  <span className="mobile-app-icon" aria-hidden="true"><Smartphone size={20} /></span>
                  <span className="mobile-app-text">
                    <strong>Download for iPhone &amp; iPad</strong>
                    <small>Home-screen app profile</small>
                  </span>
                  <Download size={18} aria-hidden="true" />
                </button>
              </>
            )}
            {steps === 'ios' && !installed && (
              <div className="welcome-mobile-steps" role="status">
                <Download size={16} />
                <div>
                  <strong>Install the ChessBlend profile</strong>
                  <span>Open Settings, tap Profile Downloaded, then tap Install. ChessBlend then appears on your Home Screen. In Safari you can also tap Share, then Add to Home Screen.</span>
                </div>
              </div>
            )}
            {!installed && (
              <a className="welcome-mobile-file" href="./chessblend-standalone.html" download="ChessBlend.html">
                <Download size={16} />
                <span>
                  <strong>Download the offline HTML file</strong>
                  <small>Works in any mobile browser. No install needed.</small>
                </span>
              </a>
            )}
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
