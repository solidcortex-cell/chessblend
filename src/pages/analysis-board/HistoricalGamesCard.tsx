import { Landmark } from 'lucide-react';
import { HISTORICAL_GAMES, type HistoricalGame } from '../../data/historicalGames';
import { Card, CardHeader } from '../../components/ui';

export function HistoricalGamesCard({ onLoadGame }: { onLoadGame: (game: HistoricalGame) => void }) {
  return (
    <Card className="historical-card">
      <CardHeader
        icon={<Landmark size={18} />}
        title="Historical games"
        subtitle="Seven famous games. Select one to load its moves on the board and study it."
      />
      <div className="historical-list">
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
