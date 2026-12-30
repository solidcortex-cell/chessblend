import { useRef, useState, type ReactNode } from 'react';
import { DIFFICULTIES, type AppSettings, type BoardAppearance, type Difficulty } from '../../types';
import { hrefFor } from '../../app/routes';
import { parseBackup, serializeBackup } from '../../lib/backup';
import { DARK_BOARDS, LIGHT_BOARDS, type BoardTheme } from '../../lib/boardThemes';
import { errorText, plural } from '../../lib/labels';
import { playSound } from '../../lib/sounds';
import { Board, PIECE_THEMES, PieceIcon } from '../../components/board';
import { BoxIcon, ChipIcon, PaintIcon, PlayIcon } from '../../components/icons';
import { Ask, Button, Dialog, Field, Problem, Segmented, Switch } from '../../components/ui';
import { LANGUAGES, useLanguage, type Language } from '../../i18n';
import { useApp } from '../../state/AppContext';
import { STRENGTH_LABEL } from '../game/strength';
import { About } from './About';
import './settings.css';

const PREVIEW_FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
const PIECES = Object.keys(PIECE_THEMES) as BoardAppearance['pieceTheme'][];
const STANDALONE_FILE = './chessblend-standalone.html';
const isStandalone = '__CHESSBLEND_STANDALONE__' in globalThis;

function Group({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return <section className="set"><h2>{icon}{title}</h2><div className="set-body">{children}</div></section>;
}

export default function SettingsPage() {
  const app = useApp();
  const { settings, updateSettings } = app;
  const { language, setLanguage } = useLanguage();
  const set = <K extends keyof AppSettings>(key: K) => (value: AppSettings[K]) => updateSettings({ [key]: value });
  return (
    <div className="page page-narrow">
      <h1>Settings</h1>
      <Group title="Look" icon={<PaintIcon size={36} />}>
        <div className="set-row"><span>Language</span><select className="input" aria-label="Language" translate="no" value={language} onChange={(e) => setLanguage(e.target.value as Language)}>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select></div>
        <div className="set-row"><span>Theme</span><Segmented label="Theme" value={settings.theme} onChange={set('theme')} options={[{ value: 'system', label: 'Automatic' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></div>
        <div className="set-board">
          <Board fen={PREVIEW_FEN} orientation="w" appearance={settings} coordinates={settings.coordinates} interactive={false} />
          <div className="stack">
            <div role="radiogroup" aria-label="Pieces" className="set-picks">
              {PIECES.map((theme) => (
                <button key={theme} type="button" role="radio" aria-checked={settings.pieceTheme === theme} onClick={() => updateSettings({ pieceTheme: theme })}><PieceIcon type="n" color="w" theme={theme} size={34} /><PieceIcon type="n" color="b" theme={theme} size={34} /><span>{PIECE_THEMES[theme].label}</span></button>
              ))}
            </div>
            <BoardPicks label="Light boards" boards={LIGHT_BOARDS} />
            <BoardPicks label="Dark boards" boards={DARK_BOARDS} />
            <div className="row set-custom">
              <label><input type="color" value={settings.lightSquare} onChange={(e) => updateSettings({ lightSquare: e.target.value })} /> Light squares</label>
              <label><input type="color" value={settings.darkSquare} onChange={(e) => updateSettings({ darkSquare: e.target.value })} /> Dark squares</label>
            </div>
          </div>
        </div>
      </Group>
      <Group title="Playing" icon={<PlayIcon size={36} />}>
        <Switch label="Sounds" checked={settings.sound} onChange={(on) => { updateSettings({ sound: on }); playSound('move', on); }} />
        <Switch label="Slide pieces when they move" checked={settings.animations} onChange={set('animations')} />
        <Switch label="Letters and numbers on the board" checked={settings.coordinates} onChange={set('coordinates')} />
        <Switch label="Show who’s ahead during a game" checked={settings.showEval} onChange={set('showEval')} />
        <div className="set-row"><span>How long opponents think</span><Segmented label="How long opponents think" value={settings.botThink} onChange={set('botThink')} options={[{ value: 'realistic', label: 'Like a person' }, { value: 'quick', label: 'Quickly' }]} /></div>
        <div className="set-row"><span>Usual strength</span><select className="input" aria-label="Usual strength" value={settings.defaultDifficulty} onChange={(e) => updateSettings({ defaultDifficulty: Number(e.target.value) as Difficulty })}>{DIFFICULTIES.map((d) => <option key={d} value={d}>{STRENGTH_LABEL[d]}</option>)}</select></div>
      </Group>
      <Group title="Checking games" icon={<ChipIcon size={36} />}>
        <Switch label="Check new games on their own" checked={settings.autoAnalyze} onChange={set('autoAnalyze')} />
        <div className="set-row"><span>How closely to check</span><Segmented label="How closely to check" value={settings.analysisDepth} onChange={set('analysisDepth')} options={[{ value: 8, label: 'Fast' }, { value: 10, label: 'Balanced' }, { value: 12, label: 'Deep' }]} /></div>
        <p><a className="link" href={hrefFor({ page: 'accuracy' })}>See progress and test the engine</a></p>
      </Group>
      <Group title="Your data" icon={<BoxIcon size={36} />}><DataSettings /></Group>
      <section className="section"><Ask question="How does ChessBlend work, and who made the parts?"><About /></Ask></section>
    </div>
  );
}

function BoardPicks({ label, boards }: { label: string; boards: BoardTheme[] }) {
  const { settings, updateSettings } = useApp();
  return (
    <div>
      <h4>{label}</h4>
      <div role="radiogroup" aria-label={label} className="set-picks">
        {boards.map((b) => (
          <button key={b.name} type="button" role="radio" aria-checked={settings.lightSquare === b.light && settings.darkSquare === b.dark} onClick={() => updateSettings({ lightSquare: b.light, darkSquare: b.dark })}><i style={{ background: `linear-gradient(90deg, ${b.light} 50%, ${b.dark} 50%)` }} /><span>{b.name}</span></button>
        ))}
      </div>
    </div>
  );
}

function DataSettings() {
  const { accounts, bots, presets, settings, activeGames, historyGames, repertoire, persistence, restoreBackup, clearAllData, pushToast } = useApp();
  const [clearing, setClearing] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const games = accounts.reduce((sum, a) => sum + a.games.length, 0);

  const download = () => {
    const url = URL.createObjectURL(new Blob([serializeBackup({ accounts, bots, presets, settings, activeGames, historyGames, repertoire })], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `chessblend-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const restore = async (chosen: File | undefined) => {
    if (!chosen) return;
    try {
      const backup = parseBackup(await chosen.text());
      const added = await restoreBackup(backup);
      pushToast(`Restored your backup, with ${plural(added, 'imported game')} that weren’t here.`, 'success');
    } catch (err) {
      pushToast(errorText(err, 'That backup could not be read.'), 'error');
    }
  };
  return (
    <>
      <p>{`${plural(accounts.length, 'player')}, ${plural(games, 'game')} and ${plural(bots.length, 'mix', 'mixes')} are stored in this browser. Nothing is uploaded.`}</p>
      {persistence === 'memory' && <Problem>This browser won’t let ChessBlend save. Download a backup before you close the tab.</Problem>}
      <div className="row">
        <Button onClick={download}>Download a backup</Button>
        <Button onClick={() => file.current?.click()}>Restore a backup</Button>
        <Button look="bare" className="bad" onClick={() => setClearing(true)}>Delete everything</Button>
        <input ref={file} type="file" hidden accept=".json,application/json" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {!isStandalone && import.meta.env.PROD && <p>Want it offline? <a className="link" href={STANDALONE_FILE} download="ChessBlend.html">Download ChessBlend as one file</a> and open it in any browser.</p>}
      <Dialog
        open={clearing}
        onClose={() => setClearing(false)}
        title="Delete everything?"
        footer={<><Button onClick={() => setClearing(false)}>Keep it</Button><Button look="danger" onClick={() => { setClearing(false); void clearAllData().then(() => pushToast('Everything was deleted.')); }}>Delete everything</Button></>}
      >
        <p>This removes every player, game, mix, saved position and setting from this browser. It can’t be undone, so download a backup first if you might want it.</p>
      </Dialog>
    </>
  );
}
