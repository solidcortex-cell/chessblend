import { LoaderCircle, Plus, Save, Swords, Users, X } from 'lucide-react';
import {
  DIFFICULTIES,
  TIME_CLASSES,
  defaultBlendConfig,
  type Difficulty,
  type PlayerAccount,
} from '../../types';
import { GAME_PHASES, PHASE_LABEL } from '../../lib/analysis';
import { formatDifficulty } from '../../lib/bot';
import { LEGENDS, getLegend } from '../../data/legends';
import { legendPortrait } from '../../lib/legendPortraits';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  RangeSlider,
  ScoreBar,
} from '../../components/ui';
import { TC_COLOR, TC_LABEL } from './playersUtils';
import type { BlendBuilderController } from './useBlendBuilder';

const SHARE_COLORS = ['#8be36b', '#6fc7f7', '#f7d36b', '#b99bf7', '#f09b74', '#e58eb8'];

/** Blend builder card: player slots, sliders, time controls, Elo summary and save row. */
export function BlendBuilder({
  builder,
  accounts,
  ready,
}: {
  builder: BlendBuilderController;
  accounts: PlayerAccount[];
  ready: boolean;
}) {
  const {
    config,
    difficulty,
    setDifficulty,
    legendToAdd,
    setLegendToAdd,
    tcCounts,
    updateConfig,
    accountById,
    blend,
    blendElo,
    blendSummary,
    effective,
    legendConfig,
    shareRows,
    analyzedGames,
    rawSelected,
    rawSliderSum,
    selectedCount,
    addAccount,
    addLegend,
    removeFromBlend,
    removeLegend,
    setPercent,
    setLegendPercent,
    balanceAccounts,
    setTc,
    toggleTcExcluded,
    excludeFastTcs,
    resetTc,
    saveBot,
    analysis,
  } = builder;

  return (
    <Card className="blend-builder">
      <CardHeader
        icon={<Swords size={18} />}
        title="Blend builder"
        subtitle={`${selectedCount} of 6 player slots used · ${
          blendElo
            ? `≈ ${Math.round(blendElo.elo)} estimated Elo${blendElo.games ? ` from ${blendElo.games} analyzed game${blendElo.games === 1 ? '' : 's'}` : ''}${blendElo.source === 'legends' || blendElo.source === 'mixed' ? ' with legend strength targets' : ''}`
            : selectedCount ? 'no analyzed games yet' : 'select accounts or historical players to begin'
        }`}
        action={
          selectedCount > 0 ? (
            <Button variant="ghost" size="sm" onClick={balanceAccounts}>
              Balance to 100%
            </Button>
          ) : undefined
        }
      />

      <div className="blend-add-row blend-legend-add">
        <label className="blend-add-label" htmlFor="add-legend-select">Add historical player:</label>
        <select
          id="add-legend-select"
          className="blend-legend-select"
          value={legendToAdd}
          onChange={(e) => setLegendToAdd(e.target.value)}
          disabled={selectedCount >= 6}
        >
          <option value="">{selectedCount >= 6 ? 'Blend is full (6 max)' : 'Choose a historical player…'}</option>
          {LEGENDS.filter((l) => !legendConfig.some((e) => e.legendId === l.id)).map((l) => (
            <option key={l.id} value={l.id}>{l.name} · ≈{l.strength} Elo · {l.signature}</option>
          ))}
        </select>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => { if (legendToAdd) { addLegend(legendToAdd); setLegendToAdd(''); } }}
          disabled={!legendToAdd || selectedCount >= 6}
        >
          <Plus size={14} /> Add historical player
        </Button>
        {selectedCount >= 6 && <span className="blend-add-limit">Limit reached: remove a player to add another.</span>}
      </div>

      {selectedCount === 0 ? (
        <EmptyState
          icon={<Users size={24} />}
          title="No players in the blend yet"
          compact
          action={
            accounts.length > 0 ? (
              <Button variant="primary" onClick={() => updateConfig(() => defaultBlendConfig(accounts))}>
                <Plus size={16} /> Blend first {Math.min(6, accounts.length)} account{accounts.length === 1 ? '' : 's'}
              </Button>
            ) : undefined
          }
        >
          Pick accounts below, or add a historical player above. You can blend up to six accounts and historical players with percentage sliders. Total slider value is normalized to 100%.
        </EmptyState>
      ) : (
        <>
          <div className="blend-accounts">
            {config.accounts.map((entry) => {
              const acc = accountById.get(entry.accountId);
              if (!acc) return null;
              const share = effective.find((e) => e.accountId === entry.accountId)?.share ?? 0;
              return (
                <div className="blend-account-row" key={entry.accountId}>
                  <div className="blend-account-id">
                    <Avatar name={acc.displayName} size={34} />
                    <div>
                      <strong>{acc.displayName}</strong>
                      <span>{acc.games.length.toLocaleString()} games · {acc.platform === 'chesscom' ? 'Chess.com' : acc.platform === 'lichess' ? 'Lichess' : 'PGN'}</span>
                    </div>
                    <Badge tone="green" title="Effective share after normalizing all account sliders">{(share * 100).toFixed(1)}% effective</Badge>
                  </div>
                  <div className="blend-account-control">
                    <RangeSlider
                      compact
                      label="Account influence"
                      value={entry.percent}
                      onChange={(v) => setPercent(entry.accountId, v)}
                      hint={`Raw slider sum is ${rawSliderSum}%. Effective account share is ${(share * 100).toFixed(1)}%.`}
                    />
                    <button type="button" className="icon-btn" onClick={() => removeFromBlend(entry.accountId)} aria-label={`Remove ${acc.displayName} from blend`} title="Remove from blend">
                      <X size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
            {legendConfig.map((entry) => {
              const leg = getLegend(entry.legendId);
              if (!leg) return null;
              const share = blend.legendShares.find((l) => l.legendId === entry.legendId)?.share ?? 0;
              return (
                <div className="blend-account-row" key={`legend:${entry.legendId}`}>
                  <div className="blend-account-id">
                    <Avatar name={leg.name} size={34} tone={leg.accent} image={legendPortrait(leg.id)} />
                    <div>
                      <strong>{leg.name}</strong>
                      <span>Historical player · ≈ {leg.strength} Elo · {leg.openings.join(', ')}</span>
                    </div>
                    <Badge tone="green" title="Effective share after normalizing all player sliders">{(share * 100).toFixed(1)}% effective</Badge>
                  </div>
                  <div className="blend-account-control">
                    <RangeSlider
                      compact
                      label="Player influence"
                      value={entry.percent}
                      onChange={(v) => setLegendPercent(entry.legendId, v)}
                      hint={`Raw slider sum is ${rawSliderSum}%. Effective share is ${(share * 100).toFixed(1)}%.`}
                    />
                    <button type="button" className="icon-btn" onClick={() => removeLegend(entry.legendId)} aria-label={`Remove ${leg.name} from blend`} title="Remove from blend">
                      <X size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Available accounts */}
          {accounts.some((a) => !config.accounts.some((c) => c.accountId === a.id)) && (
            <div className="blend-add-row">
              <span className="blend-add-label">Add account{selectedCount >= 6 ? ' (limit 6 reached)' : ''}:</span>
              <div className="blend-add-chips">
                {accounts
                  .filter((a) => !config.accounts.some((c) => c.accountId === a.id))
                  .map((acc) => (
                    <button
                      type="button"
                      key={acc.id}
                      className="add-chip"
                      disabled={selectedCount >= 6}
                      onClick={() => addAccount(acc.id)}
                      title={selectedCount >= 6 ? 'A blend can contain at most six players (accounts and historical players)' : `Add ${acc.displayName} to the blend`}
                    >
                      <Plus size={13} /> {acc.displayName}
                    </button>
                  ))}
              </div>
            </div>
          )}

          <div className="blend-section-head">
            <div>
              <h4>Time control influence</h4>
              <p>Each type gets its own 0–100 slider and an Exclude button. Excluded time controls stay out of the bot: they do not change its estimated Elo, learned opening book or move choices. Historical players have no imported time controls; their signature lines and strength apply at every time control. Your saved bots keep these exclusions.</p>
            </div>
            <div className="blend-section-actions">
              <Button variant="ghost" size="sm" onClick={excludeFastTcs} title="Set bullet and blitz influence to 0">
                Exclude bullet &amp; blitz
              </Button>
              <Button variant="ghost" size="sm" onClick={resetTc}>Reset</Button>
            </div>
          </div>
          <div className="tc-grid">
            {TIME_CLASSES.map((tc) => {
              const share = (blend.tcShares[tc] ?? 0) * 100;
              const count = tcCounts[tc] ?? 0;
              const excluded = (config.tcInfluence[tc] ?? 0) === 0;
              return (
                <div className={`tc-row ${excluded ? 'is-off is-excluded' : ''}`} key={tc}>
                  <div className="tc-head">
                    <span className="tc-name"><i className="tc-dot" style={{ background: TC_COLOR[tc] }} /> {TC_LABEL[tc]}</span>
                    <div className="tc-head-right">
                      <span className="tc-count">{count} game{count === 1 ? '' : 's'} · {excluded ? 'excluded' : `${share.toFixed(1)}% of blend`}</span>
                      <button
                        type="button"
                        className={`tc-exclude-btn ${excluded ? 'is-excluded' : ''}`}
                        onClick={() => toggleTcExcluded(tc)}
                        disabled={count === 0}
                        aria-pressed={excluded}
                        title={excluded ? `Include ${TC_LABEL[tc]} games in the blend again` : `Exclude ${TC_LABEL[tc]} games from the blend and the bots built from it`}
                      >
                        {excluded ? 'Include' : 'Exclude'}
                      </button>
                    </div>
                  </div>
                  <RangeSlider
                    compact
                    label="Influence"
                    value={config.tcInfluence[tc]}
                    onChange={(v) => setTc(tc, v)}
                    accent={TC_COLOR[tc]}
                    disabled={count === 0}
                    hint={count === 0 ? 'No games of this time control in the selected accounts.' : excluded ? 'Excluded. Press Include, or raise the slider, to use this time control again.' : undefined}
                  />
                </div>
              );
            })}
          </div>

          {/* Live summary */}
          <div className="blend-summary">
            <div className="blend-summary-head">
              <div>
                <span className="eyebrow">Estimated base Elo</span>
                <div className="blend-elo-value">
                  {blendElo ? Math.round(blendElo.elo) : '—'}
                  {blendElo && <small>± {Math.round(blendElo.weight)} weighted weight</small>}
                </div>
                <p>
                  {blendElo
                    ? blendElo.games > 0
                      ? `Weighted mean of per-game performance from ${blendElo.games} analyzed game${blendElo.games === 1 ? '' : 's'} (of ${rawSelected} selected)${blendElo.source === 'legends' || blendElo.source === 'mixed' ? ' and historical player strength targets' : ''}, by slider share. Only Stockfish 19 move quality from the selected games is used; Chess.com and Lichess ratings are excluded, and dates are excluded.`
                      : 'Weighted mean of historical player strength targets by slider share. Add analyzed account games to include measured Elo; site ratings are never used.'
                    : selectedCount
                      ? 'No analyzed games in this blend yet. Stockfish analysis runs in the background and fills this estimate automatically.'
                      : 'Add accounts, games or historical players first.'}
                </p>
              </div>
              <div className="blend-summary-side">
                <div><span>Games in blend</span><strong>{rawSelected.toLocaleString()}</strong></div>
                <div><span>Analyzed</span><strong>{analyzedGames}</strong></div>
                <div><span>Avg. accuracy</span><strong>{blendElo && blendElo.games ? `${blendElo.accuracy.toFixed(1)}%` : '—'}</strong></div>
                <div><span>Avg. ACPL</span><strong>{blendElo && blendElo.games ? `${blendElo.acpl.toFixed(0)} cp` : '—'}</strong></div>
              </div>
            </div>
            <div className="phase-elo-grid blend-phase-grid">
              {GAME_PHASES.map((phase) => {
                const phaseElo = blendElo?.phases[phase] ?? null;
                return (
                  <div className="phase-elo-item" key={phase}>
                    <span>{PHASE_LABEL[phase]} Elo</span>
                    <strong>{phaseElo && phaseElo.elo !== null ? Math.round(phaseElo.elo) : '—'}</strong>
                    <small>
                      {phaseElo && phaseElo.elo !== null
                        ? `${phaseElo.games} analyzed game${phaseElo.games === 1 ? '' : 's'} · ${phaseElo.moves} moves${phaseElo.accuracy !== null ? ` · ${phaseElo.accuracy.toFixed(1)}% acc` : ''}`
                        : 'No analyzed moves in this phase yet'}
                    </small>
                  </div>
                );
              })}
            </div>
            <div className="blend-distribution">
              <div className="blend-dist-head">
                <span>Effective account split</span>
                <span>Time control split</span>
              </div>
              <div className="stacked-bar" aria-label="Effective account split">
                {shareRows.map((a, i) => (
                  <span key={a.id} style={{ width: `${a.share * 100}%`, background: SHARE_COLORS[i % 6] }} title={`${a.name}: ${(a.share * 100).toFixed(1)}%`} />
                ))}
              </div>
              <div className="stacked-legend">
                {shareRows.map((a, i) => (
                  <span key={a.id}><i style={{ background: SHARE_COLORS[i % 6] }} /> {a.name} {(a.share * 100).toFixed(1)}%</span>
                ))}
              </div>
              <div className="stacked-bar" aria-label="Time control split">
                {TIME_CLASSES.filter((tc) => (blend.tcShares[tc] ?? 0) > 0).map((tc) => (
                  <span key={tc} style={{ width: `${(blend.tcShares[tc] ?? 0) * 100}%`, background: TC_COLOR[tc] }} title={`${TC_LABEL[tc]}: ${((blend.tcShares[tc] ?? 0) * 100).toFixed(1)}%`} />
                ))}
              </div>
              <div className="stacked-legend">
                {TIME_CLASSES.filter((tc) => (blend.tcShares[tc] ?? 0) > 0).map((tc) => (
                  <span key={tc}><i style={{ background: TC_COLOR[tc] }} /> {TC_LABEL[tc]} {((blend.tcShares[tc] ?? 0) * 100).toFixed(1)}%</span>
                ))}
              </div>
            </div>
            <div className="blend-wdl">
              <ScoreBar wins={blendSummary.wins} draws={blendSummary.draws} losses={blendSummary.losses} height={8} />
            </div>
          </div>

          {/* Save bot */}
          <div className="save-bot-row">
            <label className="field field-grow">
              <span>Bot name (optional)</span>
              <input type="text" value={config.name ?? ''} onChange={(e) => updateConfig((prev) => ({ ...prev, name: e.target.value }))} placeholder="e.g. Club Blend 1700" maxLength={40} />
            </label>
            <label className="field">
              <span>Default difficulty</span>
              <select value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value) as Difficulty)}>
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {formatDifficulty(d)} Elo
                  </option>
                ))}
              </select>
            </label>
            <Button variant="primary" onClick={() => void saveBot()} disabled={!selectedCount || !ready}>
              <Save size={16} /> Save custom bot
            </Button>
          </div>
          {analysis.running && (
            <p className="blend-analysis-note">
              <LoaderCircle size={14} className="spin" /> Analysis in progress: {analysis.done} of {analysis.total} games at depth {analysis.depth}. Elo updates as games finish.
            </p>
          )}
        </>
      )}
    </Card>
  );
}
