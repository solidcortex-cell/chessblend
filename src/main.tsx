import { createRoot } from 'react-dom/client';
import '@fontsource-variable/gabarito';
import '@fontsource-variable/atkinson-hyperlegible-next';
import './styles/tokens.css';
import './styles/base.css';
import { App } from './app/App';

createRoot(document.getElementById('root')!).render(<App />);
