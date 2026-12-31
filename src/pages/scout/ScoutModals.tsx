import { Save } from 'lucide-react';
import { TIME_CLASSES, type GameFilter } from '../../types';
import { ARCHETYPES, type ArchetypeId } from '../../lib/archetypes';
import { Badge, Button, Modal } from '../../components/ui';
import { ARCHETYPE_ICON, TC_LABEL } from './scoutShared';

export function SavePresetModal({
  open,
  onClose,
  presetName,
  onPresetNameChange,
  onSave,
  canSave,
  accountName,
  filter,
}: {
  open: boolean;
  onClose: () => void;
  presetName: string;
  onPresetNameChange: (value: string) => void;
  onSave: () => void;
  canSave: boolean;
  accountName: string | undefined;
  filter: GameFilter;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Save Insights preset"
      subtitle="Presets store the player, date range, color and time controls locally. They do not copy games."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={onSave} disabled={!canSave}>
            <Save size={15} /> Save preset
          </Button>
        </>
      }
    >
      <label className="field">
        <span>Preset name</span>
        <input type="text" value={presetName} onChange={(e) => onPresetNameChange(e.target.value)} placeholder="e.g. Blitz as White, 2026" maxLength={50} autoFocus onKeyDown={(e) => e.key === 'Enter' && onSave()} />
      </label>
      <div className="preset-current">
        <strong>{accountName}</strong>
        <span>
          {filter.color === 'all' ? 'Both colors' : filter.color === 'w' ? 'White only' : 'Black only'} ·{' '}
          {filter.timeClasses.length === TIME_CLASSES.length ? 'All time controls' : filter.timeClasses.map((t) => TC_LABEL[t]).join(', ') || 'No time controls'} ·{' '}
          {filter.from || 'first game'} → {filter.to || 'latest game'}
        </span>
      </div>
    </Modal>
  );
}

export function ArchetypeInfoModal({
  open,
  onClose,
  currentArchetypeId,
}: {
  open: boolean;
  onClose: () => void;
  currentArchetypeId: ArchetypeId | null;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Player archetypes"
      subtitle="Six model styles. Player Insights picks the closest fit from the games in the current filter. It is a best fit, not a fixed label."
      size="lg"
    >
      <div className="archetype-list">
        {ARCHETYPES.map((archetype) => {
          const isCurrent = currentArchetypeId === archetype.id;
          return (
            <div className={`archetype-list-item ${isCurrent ? 'is-current' : ''}`} key={archetype.id}>
              <div className="archetype-list-icon" aria-hidden="true">
                {ARCHETYPE_ICON[archetype.id]}
              </div>
              <div className="archetype-list-main">
                <div className="archetype-list-head">
                  <strong>{archetype.name}</strong>
                  {isCurrent && <Badge tone="purple">Current player</Badge>}
                </div>
                <span className="archetype-list-legend">{archetype.legend} · {archetype.tagline}</span>
                <p>{archetype.description}</p>
                <div className="archetype-traits">
                  {archetype.traits.map((trait) => (
                    <span key={trait}>{trait}</span>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
