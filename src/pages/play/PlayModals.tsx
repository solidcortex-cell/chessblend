import type { Dispatch, SetStateAction } from 'react';
import { Flag, RefreshCw, Swords, Trophy } from 'lucide-react';
import { GameReviewPanel } from '../../components/GameReviewPanel';
import { PieceIcon } from '../../components/Pieces';
import { Button, Modal } from '../../components/ui';
import type { LegendBot } from '../../data/legends';
import { summarizeBlendElo } from '../../lib/blend';
import { DIFFICULTY_INFO, formatDifficulty } from '../../lib/bot';
import type { GameReview } from '../../lib/review';
import type { Color, Difficulty } from '../../types';
import type { BlendMember, BotInfo, PlayResult } from './playCore';

export interface PlayModalsProps {
  selfPlay: boolean;
  blendInfoOpen: boolean;
  setBlendInfoOpen: Dispatch<SetStateAction<boolean>>;
  customBlendName: string;
  botName: string;
  blendMembers: BlendMember[];
  pendingPromotion: { from: string; to: string; custom?: boolean; color?: Color } | null;
  setPendingPromotion: Dispatch<SetStateAction<{ from: string; to: string; custom?: boolean; color?: Color } | null>>;
  choosePromotion: (piece: 'q' | 'r' | 'b' | 'n') => void;
  playerColor: Color;
  turn: Color;
  movesCount: number;
  resignOpen: boolean;
  setResignOpen: Dispatch<SetStateAction<boolean>>;
  confirmResign: () => void;
  showResult: boolean;
  setShowResult: Dispatch<SetStateAction<boolean>>;
  result: PlayResult | null;
  onNewGame: () => void;
  onRematch: () => void;
  onResultReviewPly: (ply: number) => void;
  difficulty: Difficulty;
  effectiveElo: number;
  legend: LegendBot | null;
  baseSummary: ReturnType<typeof summarizeBlendElo> | null;
  botInfo: BotInfo | null;
  review: GameReview | null;
  reviewRunning: boolean;
  reviewError: string | null;
  reviewProgress: { done: number; total: number };
  botAccent: string | undefined;
  botPortrait: string | undefined;
}

export function PlayModals(props: PlayModalsProps) {
  const {
    selfPlay,
    blendInfoOpen,
    setBlendInfoOpen,
    customBlendName,
    botName,
    blendMembers,
    pendingPromotion,
    setPendingPromotion,
    choosePromotion,
    playerColor,
    turn,
    movesCount,
    resignOpen,
    setResignOpen,
    confirmResign,
    showResult,
    setShowResult,
    result,
    onNewGame,
    onRematch,
    onResultReviewPly,
    difficulty,
    effectiveElo,
    legend,
    baseSummary,
    botInfo,
    review,
    reviewRunning,
    reviewError,
    reviewProgress,
    botAccent,
    botPortrait,
  } = props;
  const promotingColor = pendingPromotion?.color ?? playerColor;
  const resigningSide = turn === 'w' ? 'White' : 'Black';
  return (
    <>
      {/* Custom blend breakdown */}
      <Modal
        open={blendInfoOpen}
        onClose={() => setBlendInfoOpen(false)}
        title={customBlendName || botName}
        subtitle="What this custom blend is made of"
        size="md"
      >
        {blendMembers.length === 0 ? (
          <p className="blend-breakdown-note">This blend has no active players right now.</p>
        ) : (
          <div className="blend-breakdown">
            {blendMembers.map((m) => (
              <div className="blend-breakdown-row" key={m.key}>
                <div className="blend-breakdown-who">
                  <strong>{m.name}</strong>
                  <span>{m.kind} · {m.detail}</span>
                </div>
                <div className="blend-breakdown-stat">
                  <span>Elo</span>
                  <strong>{m.elo !== null ? `${m.approx ? '≈ ' : ''}${Math.round(m.elo)}` : '—'}</strong>
                </div>
                <div className="blend-breakdown-stat">
                  <span>Weight</span>
                  <strong>{(m.weight * 100).toFixed(1)}%</strong>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="blend-breakdown-note">
          Weight is the share each player gives to the blend&apos;s games and opening book. Account Elo comes from analyzed games. Historical player Elo is a strength target.
        </p>
      </Modal>

      {/* Promotion */}
      <Modal
        open={!!pendingPromotion}
        onClose={() => setPendingPromotion(null)}
        title="Promote your pawn"
        subtitle="Choose the piece. The move is not played until you pick one."
        size="sm"
      >
        <div className="promotion-grid">
          {(['q', 'r', 'b', 'n'] as const).map((p) => (
            <button type="button" key={p} className="promotion-choice" onClick={() => choosePromotion(p)}>
              <PieceIcon type={p} color={promotingColor} size={64} />
              <span>{p === 'q' ? 'Queen' : p === 'r' ? 'Rook' : p === 'b' ? 'Bishop' : 'Knight'}</span>
            </button>
          ))}
        </div>
      </Modal>

      {/* Resign confirmation */}
      <Modal
        open={resignOpen}
        onClose={() => setResignOpen(false)}
        title={selfPlay ? `Resign for ${resigningSide}?` : 'Resign this game?'}
        subtitle={selfPlay ? 'This ends the game by resignation.' : 'This ends the game as a loss for you.'}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResignOpen(false)}>Keep playing</Button>
            <Button variant="danger" onClick={confirmResign}>
              <Flag size={15} /> Resign game
            </Button>
          </>
        }
      >
        <p className="resign-modal-text">
          {selfPlay
            ? 'The side to move resigns the game. Start a rematch with the colors swapped.'
            : legend?.isCoach
              ? `${botName} wins the game. You can review the moves afterward and start a rematch with the same opening.`
              : `${botName} wins the game. You can review the moves afterward and start a rematch with the colors swapped.`}
        </p>
      </Modal>

      {/* Result */}
      <Modal
        open={showResult && !!result}
        onClose={() => setShowResult(false)}
        title={result?.title ?? 'Game over'}
        subtitle={result?.reason}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setShowResult(false)}>Review board</Button>
            <Button variant="secondary" onClick={onNewGame}>
              New game
            </Button>
            <Button variant="primary" onClick={onRematch}>
              <RefreshCw size={16} /> {legend?.isCoach ? 'Rematch · same opening' : 'Rematch · swap colors'}
            </Button>
          </>
        }
      >
        {result && (
          <div className={`result-modal-body result-${result.outcome}`}>
            <div className="result-emblem">
              {result.outcome === 'win' ? <Trophy size={30} /> : result.outcome === 'loss' ? <Swords size={30} /> : <RefreshCw size={30} />}
            </div>
            <h3>{result.title}</h3>
            <p>
              {selfPlay
                ? `${result.reason} · ${movesCount === 1 ? '1 ply' : `${movesCount} plies`} · two-player local game`
                : `${result.reason} · ${movesCount} plies · ${playerColor === 'w' ? 'You were White' : 'You were Black'} · opponent: ${botName} (${formatDifficulty(difficulty)} offset, strength ${effectiveElo}).`}
            </p>
            {!selfPlay && (
              <div className="result-summary">
                <div><span>{botName} strength</span><strong>{effectiveElo}</strong><small>{legend?.isCoach ? 'engine setting; use difficulty to adjust' : legend ? 'engine setting, not a historical rating' : baseSummary ? (baseSummary.games > 0 ? 'estimated from analyzed games and legend targets' : 'historical player strength targets') : 'baseline; no analyzed games'}</small></div>
                <div><span>Difficulty</span><strong>{formatDifficulty(difficulty)}</strong><small>{DIFFICULTY_INFO[difficulty].title}</small></div>
                <div><span>Last bot move</span><strong>{botInfo?.san ?? '—'}</strong><small>{botInfo ? `${botInfo.mode} · ${(botInfo.elapsedMs / 1000).toFixed(1)}s` : 'No bot move recorded'}</small></div>
              </div>
            )}
            {selfPlay ? (
              <p className="blend-breakdown-note">This was a local two-player game. Open Analysis to review the moves with Stockfish.</p>
            ) : (
              <div className="result-review-wrap">
                <GameReviewPanel
                  review={review}
                  running={reviewRunning}
                  error={reviewError}
                  progress={reviewProgress}
                  botName={botName}
                  accent={botAccent}
                  image={botPortrait}
                  onSelectPly={onResultReviewPly}
                />
              </div>
            )}
            {movesCount > 0 && (
              <p className="result-review-hint">Tip: close this dialog or choose “Review board”, then click any move in Move history, or in the review, to see the board and its explanation.</p>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
