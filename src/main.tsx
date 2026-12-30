import { createRoot } from 'react-dom/client';
import { WeglotProvider } from '@weglot/translate-react/react';
import App from './App';
import { LanguageProvider } from './i18n';
import './styles.css';
import './styles-pages.css';
import './styles-scout.css';
import './styles-legends.css';
import './styles-responsive.css';

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <WeglotProvider>
      <App />
    </WeglotProvider>
  </LanguageProvider>,
);
