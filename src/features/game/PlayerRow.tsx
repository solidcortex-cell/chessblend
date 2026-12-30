import type { BoardAppearance, Color } from '../../types';
import { capturesBy, otherColor } from '../../lib/botGame';
import { PieceIcon } from '../../components/board';
import { Dots, MixFace, type Person } from '../../components/ui';

export function PlayerRow({ name, people, color, fen, theme, detail, thinking }: {
  name: string;
  people: Person[];
  color: Color;
  fen: string;
  theme: BoardAppearance['pieceTheme'];
  detail?: string;
  thinking?: boolean;
}) {
  const taken = capturesBy(color, fen);
  return (
    <div className="player">
      <MixFace people={people} size={64} />
      <div className="player-who">
        <strong>{name}</strong>
        {detail && <span className="muted num">{detail}</span>}
        {thinking && <span className="player-thinking" role="status"><Dots /><span className="sr-only">{`${name} is thinking`}</span></span>}
      </div>
      <div className="player-taken" aria-label={taken.pieces.length ? `Captured ${taken.pieces.length}` : undefined}>
        {taken.pieces.map((piece, i) => <PieceIcon key={i} type={piece} color={otherColor(color)} theme={theme} size={20} />)}
        {taken.lead > 0 && <span className="num">+{taken.lead}</span>}
      </div>
    </div>
  );
}
