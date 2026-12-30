import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { GamesIcon, GlobeIcon, LogoIcon, MoonIcon, PlayIcon, PlayersIcon, SettingsIcon, StudyIcon, SunIcon, type Icon } from '../components/icons';
import { Bar, Menu } from '../components/ui';
import { LANGUAGES, useLanguage } from '../i18n';
import { hrefFor, type Route } from './routes';
import './shell.css';

const PLACES: { route: Route; label: string; Icon: Icon; pages: Route['page'][] }[] = [
  { route: { page: 'home' }, label: 'Play', Icon: PlayIcon, pages: ['home', 'game', 'mix'] },
  { route: { page: 'games' }, label: 'Games', Icon: GamesIcon, pages: ['games'] },
  { route: { page: 'study' }, label: 'Study', Icon: StudyIcon, pages: ['study'] },
  { route: { page: 'players' }, label: 'Players', Icon: PlayersIcon, pages: ['players', 'report'] },
];

export function Shell({ route, theme, children }: { route: Route; theme: 'light' | 'dark'; children: ReactNode }) {
  const { updateSettings, toasts, dismissToast, analysis, importJob } = useApp();
  const { language, setLanguage } = useLanguage();
  const next = theme === 'dark' ? 'light' : 'dark';
  const link = (to: Route, label: string, Icon: Icon, active: boolean, extra = '') => (
    <a key={label} href={hrefFor(to)} className={`side-link ${extra}`} aria-current={active ? 'page' : undefined}><Icon size={28} /><span>{label}</span></a>
  );
  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <a href="#/" className="brand"><LogoIcon size={32} /><span>ChessBlend</span></a>
        {PLACES.map(({ route: to, label, Icon, pages }) => link(to, label, Icon, pages.includes(route.page)))}
        <div className="side-end">
          {importJob.busy && (
            <a href={hrefFor({ page: 'players' })} className="side-progress">
              <span>{importJob.progress?.imported ? `Adding a player, ${importJob.progress.imported} games so far` : 'Adding a player'}</span>
            </a>
          )}
          {analysis.running && (
            <a href={hrefFor({ page: 'accuracy' })} className="side-progress">
              <span className="num">{`Checking games, ${analysis.done} of ${analysis.total}`}</span>
              <Bar value={analysis.done} max={analysis.total} label="Games checked" />
            </a>
          )}
          <div className="side-language">
            <Menu
              up
              label="Language"
              items={LANGUAGES.map((item) => ({ label: item.label, checked: item.code === language, onSelect: () => setLanguage(item.code) }))}
              trigger={(props) => <button type="button" className="side-link" {...props}><GlobeIcon size={28} /><span>Language</span></button>}
            />
          </div>
          <button type="button" className="side-link" aria-label={`Switch to ${next} theme`} onClick={() => updateSettings({ theme: next })}>
            {theme === 'dark' ? <SunIcon size={28} /> : <MoonIcon size={28} />}<span>{next === 'dark' ? 'Dark' : 'Light'}</span>
          </button>
          {link({ page: 'settings' }, 'Settings', SettingsIcon, route.page === 'settings' || route.page === 'accuracy')}
        </div>
      </nav>
      <main className="shell-main">{children}</main>
      <div className="toasts" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.tone === 'error' ? 'is-error' : ''}`}>
            {toast.message}
            <button type="button" aria-label="Dismiss" onClick={() => dismissToast(toast.id)}><X size={16} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
