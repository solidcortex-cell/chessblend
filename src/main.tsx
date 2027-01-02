import { createRoot } from 'react-dom/client';
import { WeglotProvider } from '@weglot/translate-react/react';
import App from './App';
import { LanguageProvider } from './i18n';
import { registerServiceWorker } from './lib/pwa';
import './styles/base.css';
import './styles/board.css';
import './styles/dashboard.css';
import './styles/puzzle-trainer.css';
import './styles/welcome.css';
import './styles/players.css';
import './styles/analysis.css';
import './styles/play.css';
import './styles/game-review.css';
import './styles/deep-review.css';
import './styles/history.css';
import './styles/active-games.css';
import './styles/analysis-board.css';
import './styles/arena.css';
import './styles/multiplayer.css';
import './styles-scout.css';
import './styles-legends.css';
import './styles-responsive.css';

registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <WeglotProvider>
      <App />
    </WeglotProvider>
  </LanguageProvider>,
);
