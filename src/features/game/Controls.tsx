import { useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { DrawArrowIcon, EraseIcon, ExpandIcon, FlipIcon, HighlightIcon, HintIcon, ResignIcon, RobotIcon, ThoughtIcon, UndoIcon } from '../../components/icons';
import type { BoardTool } from '../../components/board';
import { Button, Dialog, Menu } from '../../components/ui';
import type { BotGame } from './useBotGame';

interface ControlsProps {
  bot: BotGame;
  botName: string;
  hint: { available: boolean; busy: boolean; onAsk: () => void };
  tool: BoardTool;
  onTool: (tool: BoardTool) => void;
  onFlip: () => void;
  onClearDrawings: () => void;
  onFullscreen: () => void;
}

/** The four things people do during a game. Everything rarer is in the menu. */
export function Controls({ bot, botName, hint, tool, onTool, onFlip, onClearDrawings, onFullscreen }: ControlsProps) {
  const [confirming, setConfirming] = useState(false);
  const playing = !bot.game.result;
  const toggle = (value: BoardTool) => onTool(tool === value ? 'move' : value);
  return (
    <div className="controls">
      <Button look="bare" disabled={!hint.available || hint.busy} aria-busy={hint.busy} onClick={hint.onAsk}><HintIcon /> Hint</Button>
      <Button look="bare" disabled={!bot.undo} onClick={() => bot.undo?.()}><UndoIcon /> Undo</Button>
      <Button look="bare" onClick={onFlip}><FlipIcon /> Flip</Button>
      <Button look="bare" disabled={!playing} onClick={() => setConfirming(true)}><ResignIcon /> Resign</Button>
      <div className="push">
        <Menu
          up
          label="More"
          icon={<Ellipsis />}
          items={[
            { label: 'Draw arrows', icon: <DrawArrowIcon />, checked: tool === 'arrow', onSelect: () => toggle('arrow') },
            { label: 'Highlight squares', icon: <HighlightIcon />, checked: tool === 'highlight', onSelect: () => toggle('highlight') },
            { label: 'Clear drawings', icon: <EraseIcon />, onSelect: onClearDrawings },
            { label: 'Ask for a different reply', icon: <ThoughtIcon />, disabled: !bot.askForAnotherReply, onSelect: () => bot.askForAnotherReply?.() },
            { label: `Move for ${botName}`, icon: <RobotIcon />, checked: bot.moveForBot, disabled: !playing, onSelect: () => bot.setMoveForBot(!bot.moveForBot) },
            ...(document.fullscreenEnabled ? [{ label: 'Full screen', icon: <ExpandIcon />, onSelect: onFullscreen }] : []),
          ]}
        />
      </div>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Resign this game?"
        footer={
          <>
            <Button onClick={() => setConfirming(false)}>Keep playing</Button>
            <Button look="danger" onClick={() => { setConfirming(false); bot.resign(); }}>Resign</Button>
          </>
        }
      >
        <p>{`${botName} wins, and you can look back over the moves.`}</p>
      </Dialog>
    </div>
  );
}
