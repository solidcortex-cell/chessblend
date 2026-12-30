import { useState } from 'react';
import { Landmark } from 'lucide-react';
import { HISTORICAL_GAMES, type HistoricalGame } from '../../data/historicalGames';
import { Card } from '../../components/ui';
import { CollapsibleCardHeader } from './CollapsibleCardHeader';

export function HistoricalGamesCard({ onLoadGame }: { onLoadGame: (game: HistoricalGame) => void }) {
  const [open, setOpen] = useState(true);

  return (
    <Card className="historical-card">
      <CollapsibleCardHeader
        open={open}
        onToggle={() => setOpen((value) => !value)}
        icon={<Landmark size={18} />}
        title="Historical games"
        subtitle="Seven famous games. Select one to load its moves on the board and study it."
        controlsId="historical-games-list"
        collapseLabel="Collapse historical games"
        expandLabel="Expand historical games"
      />
      <div className="historical-list" id="historical-games-list" hidden={!open}>
        {HISTORICAL_GAMES.map((game) => (
          <button
            type="button"
            key={game.id}
            className="historical-item"
            onClick={() => onLoadGame(game)}
            title={`Load ${game.title} on the board`}
          >
            <span className="historical-item-head">
              <strong>{game.title}</strong>
              <span
                className={`historical-result is-${game.result === '1-0' ? 'white' : game.result === '0-1' ? 'black' : 'draw'}`}
              >
                {game.result}
              </span>
            </span>
            <span className="historical-players">
              {game.white} vs {game.black} · {game.year}
            </span>
            <span className="historical-note">{game.note}</span>
            <span className="historical-key">Key move: {game.keyMove}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}
