import { TriangleAlert } from 'lucide-react';
import type { PlayerAccount } from '../../types';
import type { ArchetypeResult } from '../../lib/archetypes';
import { Badge, Button, Card } from '../../components/ui';
import { ARCHETYPE_ICON } from './scoutShared';

export function ArchetypeBanner({
  account,
  archetypeResult,
  onShowInfo,
}: {
  account: PlayerAccount;
  archetypeResult: ArchetypeResult;
  onShowInfo: () => void;
}) {
  return (
    <Card className="archetype-card">
      <div className="archetype-banner">
        <div className="archetype-icon" aria-hidden="true">
          {ARCHETYPE_ICON[archetypeResult.archetype.id]}
        </div>
        <div className="archetype-main">
          <div className="archetype-kicker">
            <span className="eyebrow">Player archetype</span>
            <span className="archetype-player">{account.displayName}</span>
          </div>
          <div className="archetype-title-row">
            <h2 className="archetype-name">{archetypeResult.archetype.name}</h2>
            <Badge tone="purple">Model: {archetypeResult.archetype.legend}</Badge>
          </div>
          <p className="archetype-tagline">{archetypeResult.archetype.tagline}</p>
          <p className="archetype-desc">{archetypeResult.archetype.description}</p>
          <p className="archetype-fit-note">Closest model fit for this sample. It is not a rating or a fixed label.</p>
          <ul className="archetype-evidence" aria-label="Why this archetype">
            {archetypeResult.evidence.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          {archetypeResult.sampleNote && (
            <p className="archetype-note"><TriangleAlert size={13} /> {archetypeResult.sampleNote}</p>
          )}
        </div>
        <div className="archetype-side">
          <Button
            variant="secondary"
            size="sm"
            className="archetype-help-btn"
            onClick={onShowInfo}
            aria-label="Show all player archetypes"
            title="Show all archetypes"
          >
            ?
          </Button>
        </div>
      </div>
    </Card>
  );
}
