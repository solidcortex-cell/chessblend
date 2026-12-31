import { useMemo, useState } from 'react';
import { Crown, Cpu, Info, Play as PlayIcon, Sparkles, Swords } from 'lucide-react';
import { LEGENDS, searchLegends, type LegendBot } from '../data/legends';
import { legendPortrait } from '../lib/legendPortraits';
import { filterLegendsByFacets } from '../lib/listFilters';
import type { NavOptions, PageId } from '../nav';
import { Avatar, Badge, Button, EmptyState, Notice } from '../components/ui';
import { FilterBar, FilterSearch, FilterSelect } from '../components/Filters';
import { LegendOpenings } from '../components/LegendOpenings';

function LegendCard({ legend, onNavigate }: { legend: LegendBot; onNavigate: (page: PageId, opts?: NavOptions) => void }) {
  return (
    <article className="legend-card" data-legend={legend.id}>
      <div className="legend-card-head">
        <Avatar name={legend.name} size={54} tone={legend.accent} image={legendPortrait(legend.id)} />
        <div className="legend-card-id">
          <span className="legend-signature">{legend.signature}</span>
          <h3>{legend.name}</h3>
          <span className="legend-meta">{legend.years} · {legend.country}</span>
        </div>
      </div>
      <div className="legend-title-row">
        <Badge tone="green">{legend.title}</Badge>
      </div>
      <p className="legend-blurb">{legend.blurb}</p>
      <LegendOpenings legend={legend} />
      <div className="legend-tags" aria-label="Play style">
        {legend.style.map((trait) => (
          <span className="legend-tag" key={trait}>{trait}</span>
        ))}
      </div>
      <div className="legend-foot">
        <div className="legend-strength">
          <span>{legend.name} strength</span>
          <strong>≈ {legend.strength}</strong>
          <small>engine setting, not a historical rating</small>
        </div>
        <div className="legend-actions">
          <Button variant="primary" size="sm" onClick={() => onNavigate('play', { legendId: legend.id, playAs: 'w' })}>
            <PlayIcon size={14} /> Play as White
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('play', { legendId: legend.id, playAs: 'b' })}>
            <PlayIcon size={14} /> Play as Black
          </Button>
        </div>
      </div>
    </article>
  );
}

export function PlayBot({ onNavigate }: { onNavigate: (page: PageId, opts?: NavOptions) => void }) {
  const [query, setQuery] = useState('');
  const [styleFilter, setStyleFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const styles = useMemo(() => [...new Set(LEGENDS.flatMap((legend) => legend.style))].sort(), []);
  const countries = useMemo(() => [...new Set(LEGENDS.map((legend) => legend.country))].sort(), []);
  const legends = useMemo(
    () => filterLegendsByFacets(searchLegends(query), styleFilter, countryFilter),
    [query, styleFilter, countryFilter],
  );
  const hasFilters = query.trim() !== '' || styleFilter !== 'all' || countryFilter !== 'all';
  const clearFilters = () => {
    setQuery('');
    setStyleFilter('all');
    setCountryFilter('all');
  };

  return (
    <div className="page page-playbot">
      <div className="page-header">
        <div>
          <div className="eyebrow">Legend Bots</div>
          <h1 className="page-title">Play the legends</h1>
          <p className="page-subtitle">
            Pick one of {LEGENDS.length} famous players from chess history. Each bot opens with that player&apos;s signature lines, then plays with Maia-3 and Stockfish at a strength set for the player.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone="green"><Crown size={13} /> {LEGENDS.length} legend bots</Badge>
          <Badge tone="green"><Cpu size={13} /> Stockfish 19 · local</Badge>
          <Badge tone="green"><Sparkles size={13} /> Maia-3 5M · local</Badge>
        </div>
      </div>

      <Notice tone="info" icon={<Info size={16} />}>
        <strong>How legend bots play.</strong> Each bot follows a small book of the player&apos;s signature opening lines. Outside those lines, or when you leave the line, Maia-3 and Stockfish choose the moves. The bot strength is an engine target, not a historical rating, and Maia-3 is capped at Elo 2600. These bots do not replay the player&apos;s career games.
      </Notice>

      <FilterBar
        className="legends-toolbar"
        count={`${legends.length} of ${LEGENDS.length} players`}
        onReset={hasFilters ? clearFilters : undefined}
      >
        <FilterSearch
          value={query}
          onChange={setQuery}
          placeholder="Search by name, country, era or style…"
          ariaLabel="Search legend bots"
        />
        <FilterSelect
          value={styleFilter}
          onChange={setStyleFilter}
          options={[
            { value: 'all', label: 'All styles' },
            ...styles.map((style) => ({ value: style, label: style })),
          ]}
          ariaLabel="Filter by style"
        />
        <FilterSelect
          value={countryFilter}
          onChange={setCountryFilter}
          options={[
            { value: 'all', label: 'All countries' },
            ...countries.map((country) => ({ value: country, label: country })),
          ]}
          ariaLabel="Filter by country"
        />
      </FilterBar>

      {legends.length === 0 ? (
        <EmptyState icon={<Swords size={22} />} title="No legend matches these filters">
          <p>Try a player name, a country like Hungary, or a style like Attacking.</p>
        </EmptyState>
      ) : (
        <div className="legends-grid">
          {legends.map((legend) => (
            <LegendCard key={legend.id} legend={legend} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </div>
  );
}
