import { ChevronDown, ChevronUp, Search, TrendingDown, Users } from 'lucide-react';
import { Card, CardHeader, EmptyState } from '../../components/ui';
import type { RivalRow, ScoutData } from '../../lib/scout';
import { RivalDetail, RivalMiniCard } from './RivalCards';

export function RivalsTab({
  scout,
  accountId,
  selectedRival,
  rivalSearch,
  onRivalSearchChange,
  visibleRivals,
  rivalRows,
  showAllRivals,
  onToggleShowAll,
  onSelectRival,
  onReplay,
}: {
  scout: ScoutData;
  accountId: string;
  selectedRival: RivalRow | null;
  rivalSearch: string;
  onRivalSearchChange: (value: string) => void;
  visibleRivals: RivalRow[];
  rivalRows: RivalRow[];
  showAllRivals: boolean;
  onToggleShowAll: () => void;
  onSelectRival: (key: string) => void;
  onReplay: (recordId: string) => void;
}) {
  return (
    <div className="scout-tab-body">
      {scout.rivals.all.length === 0 ? (
        <Card>
          <EmptyState icon={<Users size={26} />} title="No named opponents in this sample">
            Rivals are grouped by the opponent name stored with each imported game. Games against “Anonymous” or missing names are left out. Import games with opponent names or widen the filter.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="rivals-two-col">
            <Card className="rivals-list-card">
              <CardHeader icon={<Users size={18} />} title="Frequent opponents" subtitle="At least 2 games in the current filter. Select one to open the head-to-head dossier." />
              {scout.rivals.frequent.length === 0 ? (
                <p className="muted-note">No opponent has faced this player twice in the current sample yet.</p>
              ) : (
                <div className="rival-mini-list">
                  {scout.rivals.frequent.slice(0, 8).map((r) => (
                    <RivalMiniCard key={r.key} rival={r} active={selectedRival?.key === r.key} onSelect={() => onSelectRival(r.key)} />
                  ))}
                </div>
              )}
            </Card>
            <Card className="rivals-list-card">
              <CardHeader icon={<TrendingDown size={18} />} title="Toughest matchups" subtitle="Lowest score among opponents faced at least twice. Two or three games are a lead, not a pattern." />
              {scout.rivals.toughest.length === 0 ? (
                <p className="muted-note">No opponent has faced this player twice, so “toughest” cannot be ranked yet.</p>
              ) : (
                <div className="rival-mini-list">
                  {scout.rivals.toughest.slice(0, 8).map((r) => (
                    <RivalMiniCard key={r.key} rival={r} active={selectedRival?.key === r.key} onSelect={() => onSelectRival(r.key)} />
                  ))}
                </div>
              )}
            </Card>
          </div>

          <div className="rivals-main-grid">
            <Card className="rivals-all-card">
              <CardHeader
                icon={<Search size={18} />}
                title={`All opponents (${scout.rivals.all.length})`}
                subtitle={`Denominator for each row is that opponent's games in the current filter.`}
                action={
                  <div className="input-with-icon input-sm">
                    <Search size={14} />
                    <input type="search" placeholder="Search opponents" value={rivalSearch} onChange={(e) => onRivalSearchChange(e.target.value)} aria-label="Search opponents" />
                  </div>
                }
              />
              <div className="rival-all-list">
                {visibleRivals.map((r) => (
                  <RivalMiniCard key={r.key} rival={r} active={selectedRival?.key === r.key} onSelect={() => onSelectRival(r.key)} />
                ))}
                {rivalRows.length === 0 && <p className="muted-note">No opponent name matches “{rivalSearch}”.</p>}
              </div>
              {rivalRows.length > 8 && (
                <button type="button" className="link-btn table-toggle" onClick={onToggleShowAll}>
                  {showAllRivals ? 'Show top 8' : `Show all ${rivalRows.length} opponents`} {showAllRivals ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              )}
            </Card>

            <Card className="rival-detail-card">
              <RivalDetail rival={selectedRival} accountId={accountId} onReplay={onReplay} />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
