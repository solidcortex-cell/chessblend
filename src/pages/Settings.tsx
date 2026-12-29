import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Cpu,
  Database,
  Download,
  Info,
  Layers,
  Palette,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  DIFFICULTIES,
  type AppSettings,
  type BoardAppearance,
  type PlayerAccount,
  type SavedBot,
  type ScoutPreset,
} from '../types';
import { useApp } from '../state/AppContext';
import { fenFromLine } from '../components/Board';
import { Board } from '../components/Board';
import { PIECE_THEMES, PieceIcon } from '../components/Pieces';
import { playSound } from '../lib/sounds';
import { formatDifficulty } from '../lib/bot';
import { Badge, Button, Card, CardHeader, Notice } from '../components/ui';

const PREVIEW_LINE = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3', 'e6', 'f3', 'Be7'];

const COLOR_PRESETS: { name: string; light: string; dark: string }[] = [
  { name: 'ChessBlend green', light: '#eeeed2', dark: '#739552' },
  { name: 'Tournament green', light: '#eeeed2', dark: '#769656' },
  { name: 'Slate', light: '#dee3e6', dark: '#8ca2ad' },
  { name: 'Walnut', light: '#f0d9b5', dark: '#b58863' },
  { name: 'Ocean', light: '#dee8f1', dark: '#6b8fae' },
  { name: 'Violet', light: '#e8e1f2', dark: '#8471a8' },
  { name: 'Midnight', light: '#9aa7a1', dark: '#3b4a44' },
];

const PIECE_KEYS = ['neo', 'classic', 'flat', 'ocean', 'royal'] as const;

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="toggle-row">
      <div>
        <strong>{label}</strong>
        <span>{hint}</span>
      </div>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="switch-input" />
      <span className={`switch ${checked ? 'is-on' : ''}`} aria-hidden="true"><i /></span>
    </label>
  );
}

export function Settings({ onNavigate }: { onNavigate: (page: 'dashboard') => void }) {
  const { settings, updateSettings, accounts, bots, presets, importAccounts, addBot, addPreset, clearAllData, persistence, pushToast } = useApp();
  const previewFen = useMemo(() => fenFromLine(PREVIEW_LINE), []);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [importingBackup, setImportingBackup] = useState(false);
  const appearance: BoardAppearance = { pieceTheme: settings.pieceTheme, lightSquare: settings.lightSquare, darkSquare: settings.darkSquare };
  const totalGames = accounts.reduce((s, a) => s + a.games.length, 0);

  const set = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => updateSettings({ [key]: value });

  const exportBackup = () => {
    const backup = {
      app: 'ChessBlend',
      version: 1,
      exportedAt: new Date().toISOString(),
      accounts,
      bots,
      presets,
      settings,
    };
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chessblend-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    pushToast('Backup exported as JSON.', 'success');
  };

  const importBackup = async (file: File | undefined | null) => {
    if (!file) return;
    setImportingBackup(true);
    try {
      const data = JSON.parse(await file.text()) as {
        app?: string;
        accounts?: PlayerAccount[];
        bots?: SavedBot[];
        presets?: ScoutPreset[];
        settings?: AppSettings;
      };
      if (!data || !Array.isArray(data.accounts)) throw new Error('This file is not a ChessBlend backup (no accounts array).');
      const cleanAccounts: PlayerAccount[] = data.accounts.map((acc) => ({
        ...acc,
        games: (Array.isArray(acc.games) ? acc.games : []).map((g) => ({
          ...g,
          accountId: acc.id,
          recordId: g.recordId || `${acc.id}::${g.id}`,
          importedAt: g.importedAt || Date.now(),
        })),
      }));
      const results = await importAccounts(cleanAccounts);
      let restoredBots = 0;
      for (const bot of data.bots ?? []) {
        if (bot && bot.id && bot.name && bot.config) {
          await addBot(bot);
          restoredBots++;
        }
      }
      let restoredPresets = 0;
      for (const preset of data.presets ?? []) {
        if (preset && preset.id && preset.name && preset.filter) {
          await addPreset(preset);
          restoredPresets++;
        }
      }
      if (data.settings) updateSettings(data.settings);
      const added = results.reduce((s, r) => s + r.added, 0);
      pushToast(`Backup restored: ${added} new games, ${restoredBots} bots, ${restoredPresets} presets.`, 'success');
    } catch (err) {
      pushToast(`Backup import failed: ${(err as Error).message}`, 'error');
    } finally {
      setImportingBackup(false);
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  const resetAll = async () => {
    const ok = window.confirm('Delete every imported player, game, saved bot, preset and setting from this browser? This cannot be undone.');
    if (!ok) return;
    const second = window.confirm('Last check: permanently clear all ChessBlend data on this device?');
    if (!second) return;
    await clearAllData();
    pushToast('All local ChessBlend data was cleared.', 'info');
  };

  return (
    <div className="page page-settings">
      <div className="page-header">
        <div>
          <div className="eyebrow">Settings</div>
          <h1 className="page-title">Make it yours</h1>
          <p className="page-subtitle">Board appearance, engine behaviour and local data. Changes save immediately in this browser.</p>
        </div>
      </div>

      <div className="settings-grid">
        <Card className="settings-board-card">
          <CardHeader icon={<Palette size={18} />} title="Board & pieces" subtitle="Neo is the original ChessBlend set. Switch sets or choose your own square colors." />
          <div className="settings-board-preview">
            <Board
              fen={previewFen}
              orientation="w"
              appearance={appearance}
              coordinates={settings.coordinates}
              animations={false}
              interactive={false}
              size="viewer"
              resetKey={`preview-${settings.pieceTheme}-${settings.lightSquare}-${settings.darkSquare}`}
            />
            <div className="preview-caption">
              <Badge tone="green"><Sparkles size={13} /> {PIECE_THEMES[settings.pieceTheme].label} pieces</Badge>
              <span>Live preview · {settings.coordinates ? 'coordinates on' : 'coordinates off'}</span>
            </div>
          </div>

          <div className="settings-block">
            <h4>Piece theme</h4>
            <div className="theme-grid">
              {PIECE_KEYS.map((key) => (
                <button
                  type="button"
                  key={key}
                  className={`theme-card ${settings.pieceTheme === key ? 'is-active' : ''}`}
                  onClick={() => set('pieceTheme', key)}
                  aria-pressed={settings.pieceTheme === key}
                >
                  <span className="theme-swatches">
                    <PieceIcon type="n" color="w" theme={key} size={38} />
                    <PieceIcon type="k" color="b" theme={key} size={38} />
                    <PieceIcon type="q" color="w" theme={key} size={38} />
                  </span>
                  <strong>{PIECE_THEMES[key].label}</strong>
                  {settings.pieceTheme === key && <Check size={14} className="theme-check" />}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-block">
            <h4>Square colors</h4>
            <div className="color-controls">
              <label className="color-picker-field">
                <span>Light squares</span>
                <div>
                  <input type="color" value={settings.lightSquare} onChange={(e) => set('lightSquare', e.target.value)} aria-label="Light square color" />
                  <code>{settings.lightSquare}</code>
                </div>
              </label>
              <label className="color-picker-field">
                <span>Dark squares</span>
                <div>
                  <input type="color" value={settings.darkSquare} onChange={(e) => set('darkSquare', e.target.value)} aria-label="Dark square color" />
                  <code>{settings.darkSquare}</code>
                </div>
              </label>
            </div>
            <div className="color-preset-grid">
              {COLOR_PRESETS.map((preset) => {
                const active = preset.light.toLowerCase() === settings.lightSquare.toLowerCase() && preset.dark.toLowerCase() === settings.darkSquare.toLowerCase();
                return (
                  <button
                    type="button"
                    key={preset.name}
                    className={`color-preset ${active ? 'is-active' : ''}`}
                    onClick={() => updateSettings({ lightSquare: preset.light, darkSquare: preset.dark })}
                    title={preset.name}
                  >
                    <span className="preset-swatch">
                      <i style={{ background: preset.light }} />
                      <i style={{ background: preset.dark }} />
                      <i style={{ background: preset.dark }} />
                      <i style={{ background: preset.light }} />
                    </span>
                    <span>{preset.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="settings-block">
            <h4>Board behavior</h4>
            <div className="toggle-list">
              <ToggleRow label="Piece animations" hint="Slide pieces smoothly after each move." checked={settings.animations} onChange={(v) => set('animations', v)} />
              <ToggleRow label="Board coordinates" hint="Show file and rank labels on the board edge." checked={settings.coordinates} onChange={(v) => set('coordinates', v)} />
              <ToggleRow label="Sound effects" hint="Synthesised move, capture, check and game-end sounds, plus the embedded checkmate clip." checked={settings.sound} onChange={(v) => set('sound', v)} />
            </div>
            <Button variant="ghost" size="sm" onClick={() => playSound('check', true)}>
              <Volume2 size={15} /> Test sound
            </Button>
          </div>
        </Card>

        <div className="settings-side">
          <Card className="settings-engine-card">
            <CardHeader icon={<Cpu size={18} />} title="Engine & play" subtitle="Stockfish 19 Lite handles analysis and bot quality checks. Maia-3 5M predicts human moves." />
            <div className="settings-form">
              <label className="field">
                <span>Analysis depth</span>
                <select value={settings.analysisDepth} onChange={(e) => set('analysisDepth', Number(e.target.value) as 8 | 10 | 12)}>
                  <option value={8}>8 · Fast (recommended for large imports)</option>
                  <option value={10}>10 · Balanced</option>
                  <option value={12}>12 · Deep</option>
                </select>
                <small>Used for the next analysis start. Games analyzed at a lower depth are re-queued when you start analysis at a higher depth.</small>
              </label>
              <label className="field">
                <span>Default bot difficulty</span>
                <select value={settings.defaultDifficulty} onChange={(e) => set('defaultDifficulty', Number(e.target.value) as AppSettings['defaultDifficulty'])}>
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>{formatDifficulty(d)} Elo</option>
                  ))}
                </select>
                <small>Starting offset for new games. The Play page lets you change it between −600 and +600.</small>
              </label>
              <div className="field">
                <span>Bot thinking time</span>
                <div className="segmented">
                  <button type="button" className={settings.botThink === 'realistic' ? 'is-active' : ''} onClick={() => set('botThink', 'realistic')}>Realistic</button>
                  <button type="button" className={settings.botThink === 'quick' ? 'is-active' : ''} onClick={() => set('botThink', 'quick')}>Quick</button>
                </div>
                <small>Realistic uses the player&apos;s median clock time per phase, position complexity and remaining time, with a maximum of 10 seconds. Quick shortens the pause to about 0.4–1.8 seconds for testing.</small>
              </div>
              <div className="toggle-list">
                <ToggleRow label="Auto-analyze after import" hint="Starts Stockfish background analysis automatically for new games and resumes unfinished work after reload." checked={settings.autoAnalyze} onChange={(v) => set('autoAnalyze', v)} />
              </div>
            </div>
          </Card>

          <Card className="settings-data-card">
            <CardHeader icon={<Database size={18} />} title="Local data" subtitle={`${persistence === 'indexeddb' ? 'IndexedDB' : 'In-memory fallback (IndexedDB unavailable)'} · ${accounts.length} players · ${totalGames.toLocaleString()} games · ${bots.length} bots · ${presets.length} presets`} />
            {persistence === 'memory' && (
              <Notice tone="warn" icon={<Info size={16} />}>
                IndexedDB could not be opened in this browser context, so data lives in memory for this tab only. Use the exported backup or a normal browser window to keep profiles between sessions.
              </Notice>
            )}
            <div className="data-actions">
              <Button variant="secondary" onClick={exportBackup}>
                <Download size={16} /> Export backup (JSON)
              </Button>
              <Button variant="secondary" onClick={() => backupInputRef.current?.click()} loading={importingBackup}>
                {!importingBackup && <Upload size={16} />} Import backup
              </Button>
              <input
                ref={backupInputRef}
                type="file"
                accept="application/json,.json"
                className="visually-hidden"
                onChange={(e) => void importBackup(e.target.files?.[0])}
              />
            </div>
            <p className="settings-note">
              The backup contains every stored game with its analysis, saved bots, Scout presets and settings. Importing merges by game ID, so duplicates are skipped. Imported profiles are stored in IndexedDB — never inside the HTML file — so the app&apos;s file size does not grow as you import.
            </p>
            <div className="danger-zone">
              <div>
                <strong><Trash2 size={15} /> Clear all local data</strong>
                <span>Removes all players, games, analyses, bots, presets and resets settings to defaults.</span>
              </div>
              <Button variant="danger" size="sm" onClick={() => void resetAll()}>
                <Trash2 size={14} /> Clear everything
              </Button>
            </div>
          </Card>

          <Card className="settings-download-card">
            <CardHeader icon={<Layers size={18} />} title="Take ChessBlend with you" subtitle="Offline-friendly HTML5 build and local engine assets." />
            <div className="download-box">
              <div>
                <strong>Standalone HTML5 version</strong>
                <p>One HTML file with the complete interface, workers and engine assets embedded. Open it directly in a modern browser — no server needed.</p>
              </div>
              <a className="btn btn-primary btn-md" href="./chessblend-standalone.html" download="ChessBlend.html">
                <Download size={16} /> Download HTML
              </a>
            </div>
            <ul className="asset-list">
              <li><span>Stockfish 19 Lite (single-thread WASM, NNUE)</span><Badge tone="green">local · 1.8 MB</Badge></li>
              <li><span>Maia-3 5M (ONNX, fp16)</span><Badge tone="green">local · 10.8 MB</Badge></li>
              <li><span>ONNX Runtime Web (WASM)</span><Badge tone="green">local · 15 MB</Badge></li>
              <li><span>Opening table · lichess-org/chess-openings</span><Badge tone="neutral">CC0 · bundled</Badge></li>
            </ul>
            <p className="settings-note">
              Engine files download once on first use, then the browser caches the Maia model and stores game data locally. No analysis or game data is sent to a ChessBlend server.
            </p>
          </Card>

          <Card className="settings-about-card">
            <CardHeader icon={<Shield size={18} />} title="Accuracy notes & licences" subtitle="What is measured, what is estimated, and what is never used." />
            <ul className="about-list">
              <li><strong>Estimated Elo</strong> uses only Stockfish move quality. Account ratings, opponent ratings and game age are not inputs. It is a rough performance estimate, not an official rating.</li>
              <li><strong>Statistics</strong> come from imported games in the selected filter. Every rate shows its sample. Missing clocks or missing analysis appear as “Pending” or “—”, never as invented values.</li>
              <li><strong>Maia-3</strong> (CSSLab, University of Toronto) weights are AGPL-3.0. The browser worker is adapted from Lorenchess/maia3-uci (AGPL-3.0); licence and notice are in <code>maia/</code>.</li>
              <li><strong>Stockfish.js 19</strong> by Nathan Rugg / Chess.com is GPL-3.0. <strong>chess.js</strong> is BSD-2-Clause. <strong>Openings</strong> data is CC0 from lichess-org/chess-openings.</li>
              <li><strong>Held-out test</strong> reports real Maia-3 top-1, top-3 and log loss on a deterministic 20% split. It is a move-prediction check, not a playing-strength guarantee.</li>
            </ul>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('dashboard')}>
              <RotateCcw size={14} /> Back to dashboard
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
