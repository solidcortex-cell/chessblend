import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Difficulty } from '../../types';
import { useApp } from '../../state/AppContext';
import { go } from '../../app/router';
import { classifyOpening } from '../../lib/openings';
import { Board, EvalBar, MoveList, PromotionDialog, Stepper, type BoardTool } from '../../components/board';
import { OverlayContext, useEngineLines, useOverlayState, whiteScore } from '../../components/insight';
import { Button, PLAIN_COLOR, Problem, Tabs } from '../../components/ui';
import { Controls } from './Controls';
import { PlayerRow } from './PlayerRow';
import { MOVE_MARK } from './moveMarks';
import { opponentName, opponentPeople, useOpponentBrain, type TimeChoices } from './opponent';
import { CoachPanel } from './panels/CoachPanel';
import { OpponentPanel } from './panels/OpponentPanel';
import { ReviewPanel } from './panels/ReviewPanel';
import { startSession, type GameSession } from './session';
import { useBotGame } from './useBotGame';
import { useExplanations } from './useExplanations';
import { useGameReview } from './useGameReview';
import { useHint } from './useHint';
import { useSavedGame } from './useSavedGame';
import '../../styles/board-screen.css';
import './game.css';

type Panel = 'review' | 'moves' | 'coach' | 'opponent';
const YOU = [{ id: 'you', name: 'You', share: 1, color: PLAIN_COLOR }];

export function GameScreen({ session }: { session: GameSession }) {
  const app = useApp();
  const { settings, updateSettings, pushToast } = app;
  // Background checks keep updating the accounts. The opponent stays as it was when you sat down.
  const [accounts] = useState(app.accounts);
  const [difficulty, setDifficulty] = useState<Difficulty>(session.difficulty);
  const [timeChoices, setTimeChoices] = useState<TimeChoices>(session.timeChoices);
  const [panel, setPanel] = useState<Panel>('moves');
  const [flipped, setFlipped] = useState(false);
  const [tool, setTool] = useState<BoardTool>('move');
  const [drawings, setDrawings] = useState(0);

  const { opponent, playerColor } = session;
  const botColor = playerColor === 'w' ? 'b' : 'w';
  const name = useMemo(() => opponentName(opponent, accounts), [opponent, accounts]);
  const people = useMemo(() => opponentPeople(opponent, accounts), [opponent, accounts]);
  const brain = useOpponentBrain(opponent, accounts, botColor, timeChoices, difficulty);
  const bot = useBotGame({ session, brain, difficulty, settings });
  const { game, positions, ply } = bot;
  const fen = positions[ply] ?? game.fen;
  const lastMove = useMemo(() => {
    const uci = game.moves[ply - 1]?.uci;
    return uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null;
  }, [game.moves, ply]);

  useSavedGame({ session, bot, name, difficulty, timeChoices });
  const { current: explanation, accuracy } = useExplanations({ moves: game.moves, positions, ply, botColor, botName: name, enabled: panel === 'coach' });
  const review = useGameReview({ game, playerColor, botName: name, book: brain.book });
  const hint = useHint(fen, (message) => pushToast(message, 'error'));
  const overlay = useOverlayState();
  const evaluation = useEngineLines(fen, { depth: 10, multipv: 1, enabled: settings.showEval });

  // The menu is hidden in full screen, so leaving the game leaves full screen too.
  useEffect(() => () => { if (document.fullscreenElement) void document.exitFullscreen(); }, []);

  const over = game.result !== null;
  useEffect(() => setPanel((prev) => (over ? 'review' : prev === 'review' ? 'moves' : prev)), [over]);

  const orientation = flipped ? botColor : playerColor;
  const yourTurn = bot.canMove && game.turn === playerColor;
  const opening = useMemo(() => classifyOpening(game.moves.map((m) => m.san)), [game.moves]);
  const shownClass = review.classes.get(ply);
  const mark = shownClass ? MOVE_MARK[shownClass] : undefined;
  const markers = mark && lastMove ? [{ square: lastMove.to, ...mark }] : undefined;
  const view = bot.view;
  const selectPly = useCallback((next: number) => view(next >= game.moves.length ? null : next), [view, game.moves.length]);

  const toggleFullscreen = () => {
    const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    action.catch(() => pushToast('Your browser did not allow full screen.', 'error'));
  };
  const rematch = () => go({ page: 'game', id: startSession(opponent, playerColor === 'w' ? 'b' : 'w', difficulty).id }, { replace: true });

  const themName = <PlayerRow name={name} people={people} color={botColor} fen={fen} theme={settings.pieceTheme} detail={String(brain.elo)} thinking={bot.botThinking} />;
  const youName = <PlayerRow name="You" people={YOU} color={playerColor} fen={fen} theme={settings.pieceTheme} />;
  const panels: { value: Panel; label: string }[] = [
    ...(over ? [{ value: 'review' as const, label: 'Review' }] : []),
    { value: 'moves', label: 'Moves' },
    { value: 'coach', label: 'Coach' },
    { value: 'opponent', label: 'Opponent' },
  ];

  return (
    <OverlayContext.Provider value={overlay.show}>
      <div className="game">
        <div className="game-main">
          {flipped ? youName : themName}
          <div className={settings.showEval ? 'game-board has-eval' : 'game-board'}>
            {settings.showEval && <EvalBar whiteCp={whiteScore(fen, evaluation.result)} orientation={orientation} />}
            <Board
              fen={fen}
              orientation={orientation}
              appearance={settings}
              lastMove={lastMove}
              movable={bot.canMove ? game.turn : null}
              premovable={bot.live && !over && bot.botThinking ? playerColor : null}
              premove={bot.live ? bot.premove : null}
              onMove={bot.play}
              onPremove={bot.queuePremove}
              coordinates={settings.coordinates}
              animations={settings.animations}
              tool={tool}
              arrows={[...overlay.arrows, ...hint.arrows]}
              markers={markers}
              hintSquare={yourTurn ? hint.square : null}
              resetKey={`${ply}-${game.moves.length}-${drawings}`}
            />
          </div>
          {flipped ? themName : youName}
          <Controls
            bot={bot}
            botName={name}
            hint={{ available: yourTurn, busy: hint.busy, onAsk: () => void hint.ask() }}
            tool={tool}
            onTool={setTool}
            onFlip={() => setFlipped((v) => !v)}
            onClearDrawings={() => setDrawings((n) => n + 1)}
            onFullscreen={toggleFullscreen}
          />
          <Note bot={bot} name={name} tool={tool} hint={yourTurn ? hint.text : null} onToolOff={() => setTool('move')} />
        </div>

        <aside className="game-side">
          <Tabs label="Game panel" value={panel} options={panels} onChange={setPanel} />
          <div className="game-panel">
            {panel === 'review' && game.result && (
              <ReviewPanel result={game.result} data={review} moves={game.moves.map((m) => m.san)} ply={ply} botName={name} onSelect={selectPly} onRematch={rematch} onNewOpponent={() => go({ page: 'home' })} />
            )}
            {panel === 'moves' && (
              game.moves.length === 0 ? (
                <p className="muted">{playerColor === 'w' ? 'You’re White, so you go first. Drag a piece, or tap it and then a square.' : `You’re Black. ${name} goes first.`}</p>
              ) : (
                <>
                  <p className="muted">{opening ? `${opening.name}, ${opening.eco}` : 'Off the beaten path'}</p>
                  <MoveList moves={game.moves.map((m) => m.san)} current={ply} onSelect={selectPly} mark={(n) => { const m = MOVE_MARK[review.classes.get(n) ?? 'best']; return m && <b style={{ color: m.color }}>{m.label}</b>; }} />
                </>
              )
            )}
            {panel === 'coach' && (
              <CoachPanel bot={bot} botName={name} explanation={explanation} accuracy={accuracy && { you: accuracy[playerColor], them: accuracy[botColor] }} settings={settings} onSettings={updateSettings} />
            )}
            {panel === 'opponent' && (
              <OpponentPanel bot={bot} brain={brain} name={name} people={people} accounts={accounts} difficulty={difficulty} onDifficulty={setDifficulty} timeChoices={timeChoices} onTimeChoices={setTimeChoices} />
            )}
          </div>
          {game.moves.length > 0 && <Stepper ply={ply} total={game.moves.length} onChange={selectPly} keys={bot.pendingPromotion === null} />}
        </aside>

        <PromotionDialog open={bot.pendingPromotion !== null} color={game.turn} theme={settings.pieceTheme} onClose={bot.cancelPromotion} onPick={(piece) => bot.pendingPromotion && bot.play(bot.pendingPromotion.from, bot.pendingPromotion.to, piece)} />
      </div>
    </OverlayContext.Provider>
  );
}

/** One line under the board that says what is going on, only when something is. */
function Note({ bot, name, tool, hint, onToolOff }: { bot: ReturnType<typeof useBotGame>; name: string; tool: BoardTool; hint: string | null; onToolOff: () => void }) {
  if (bot.engineError) return <Problem>{name} couldn’t move. {bot.engineError} <Button size="small" onClick={bot.retry}>Try again</Button></Problem>;
  const [text, action, onAction] =
    tool !== 'move' ? [tool === 'arrow' ? 'Drag between two squares to draw an arrow.' : 'Tap a square to highlight it.', 'Back to playing', onToolOff]
    : !bot.live ? ['You’re looking at an earlier move.', 'Back to the game', () => bot.view(null)]
    : bot.moveForBot ? [bot.game.turn === bot.botColor ? `Make a move for ${name}.` : `Your move first, then you’ll move for ${name}.`, 'Cancel', () => bot.setMoveForBot(false)]
    : bot.premove ? [`You’ll play ${bot.premove.from} to ${bot.premove.to} as soon as ${name} moves.`, 'Cancel', bot.clearPremove]
    : [hint, null, null];
  return (
    <p className="game-note" role="status">
      {text}{action && <button type="button" className="link" onClick={() => onAction?.()}>{action}</button>}
    </p>
  );
}
