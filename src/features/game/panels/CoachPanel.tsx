import type { AppSettings } from '../../../types';
import { CHESS_PRINCIPLE_LABEL, MOVE_CLASS_LABEL, type MoveExplanation } from '../../../lib/explain';
import { BestMoves, Standing, Tactics, Threats } from '../../../components/insight';
import { Ask, Problem, Switch, Wait } from '../../../components/ui';
import type { BotGame } from '../useBotGame';

const CLASS_COLOR: Record<string, string> = { brilliant: 'good', best: 'good', excellent: 'good', good: '', inaccuracy: 'warn', mistake: 'bad', blunder: 'bad' };

interface CoachPanelProps {
  bot: BotGame;
  botName: string;
  explanation: MoveExplanation | { failed: string } | null;
  accuracy: { you: number | null; them: number | null } | null;
  settings: AppSettings;
  onSettings: (patch: Partial<AppSettings>) => void;
}

export function CoachPanel({ bot, botName, explanation, accuracy, settings, onSettings }: CoachPanelProps) {
  const { ply, game, positions } = bot;
  const fen = positions[ply];
  return (
    <div className="coach">
      <div className="coach-move" aria-live="polite">
        {ply === 0 ? (
          <p>Play a move and I’ll tell you what it does.</p>
        ) : !explanation ? (
          <Wait>{`Checking ${game.moves[ply - 1].san}`}</Wait>
        ) : 'failed' in explanation ? (
          <Problem>{explanation.failed}</Problem>
        ) : (
          <>
            <h3><bdi dir="ltr" translate="no">{explanation.moveLabel}</bdi> <span className={CLASS_COLOR[explanation.cls]}>{MOVE_CLASS_LABEL[explanation.cls]}</span></h3>
            <p>{explanation.surface}</p>
            <Ask key={ply} question="Why?">
              <p>{explanation.deeper}</p>
              <p className="muted">{`The idea behind it: ${CHESS_PRINCIPLE_LABEL[explanation.principle].toLowerCase()}.`}</p>
            </Ask>
          </>
        )}
      </div>
      <Ask question="What’s the best move here?"><BestMoves fen={fen} /></Ask>
      <Ask question="What does the last move threaten?"><Threats fenBefore={ply > 0 ? positions[ply - 1] : null} uci={game.moves[ply - 1]?.uci ?? null} /></Ask>
      <Ask question="Are there any tactics?"><Tactics fen={fen} moves={game.moves.slice(0, ply).map((m) => m.san)} /></Ask>
      <Ask question="Who is doing better?"><Standing fen={fen} /></Ask>
      <Switch label="Show who’s ahead beside the board" checked={settings.showEval} onChange={(showEval) => onSettings({ showEval })} />
      {accuracy && accuracy.you !== null && accuracy.them !== null && (
        <p className="muted small num">{`Accuracy so far: you ${Math.round(accuracy.you)}%. ${botName}: ${Math.round(accuracy.them)}%`}</p>
      )}
    </div>
  );
}
