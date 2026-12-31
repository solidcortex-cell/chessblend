import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import { BarChart3, Sparkles } from 'lucide-react';
import type { Color } from '../types';
import { evalBarWhitePercent, evalForWhite } from '../lib/analysis';
import { formatEval } from '../lib/chess';
import { getStockfish } from '../lib/engine';
import type { PositionFactor } from '../lib/positionFactors';
import { Button } from './ui';

export interface BoardEvalView {
  cpForWhite: number | null;
  label: string;
  pct: number;
}

/** Live Stockfish evaluation for a position, from White's point of view. */
export function useBoardEval(fen: string, enabled: boolean, depth = 8): BoardEvalView {
  const [info, setInfo] = useState<{ fen: string; cp: number }>({ fen: '', cp: 0 });

  useEffect(() => {
    if (!enabled || !fen) return;
    let terminalCp: number | null = null;
    try {
      const position = new Chess(fen);
      if (position.isCheckmate()) terminalCp = position.turn() === 'b' ? 10000 : -10000;
      else if (position.isGameOver()) terminalCp = 0;
    } catch {
      terminalCp = null;
    }
    if (terminalCp !== null) {
      setInfo({ fen, cp: terminalCp });
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      getStockfish()
        .evaluate(fen, depth)
        .then((res) => {
          if (cancelled) return;
          const turn: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w';
          setInfo({ fen, cp: evalForWhite(res.cp, turn) });
        })
        .catch(() => {
          /* Keep the previous value when Stockfish is unavailable. */
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [fen, enabled, depth]);

  const cp = enabled && fen && info.fen === fen ? info.cp : null;
  return {
    cpForWhite: cp,
    label: cp === null ? '…' : formatEval(cp),
    pct: cp === null ? 50 : evalBarWhitePercent(cp),
  };
}

/** Vertical evaluation bar shown beside the board. */
export function EvalBar({
  label,
  pct,
  whiteOnTop,
  title = "Stockfish 19 evaluation from White's view",
}: {
  label: string;
  pct: number;
  whiteOnTop: boolean;
  title?: string;
}) {
  return (
    <div className="eval-bar" role="img" aria-label={`Stockfish evaluation ${label} for White`}>
      <div className="eval-bar-track" style={{ flexDirection: whiteOnTop ? 'column' : 'column-reverse' }}>
        <div className="eval-bar-white" style={{ height: `${pct}%` }} />
        <div className="eval-bar-black" style={{ height: `${100 - pct}%` }} />
      </div>
      <span className="eval-bar-value" title={title}>
        {label}
      </span>
    </div>
  );
}

/** Bottom-of-board toggle for the evaluation bar. */
export function EvalToggle({ showEval, onToggle }: { showEval: boolean; onToggle: () => void }) {
  return (
    <Button
      variant={showEval ? 'secondary' : 'ghost'}
      size="sm"
      aria-pressed={showEval}
      onClick={onToggle}
      title="Show or hide the evaluation bar"
    >
      <BarChart3 size={15} /> Eval bar
    </Button>
  );
}

/** On/off slider for the position factor panel. */
export function PositionFactorsToggle({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`slider-toggle${show ? ' is-on' : ''}`}
      role="switch"
      aria-checked={show}
      onClick={onToggle}
      title="Show or hide position factors"
    >
      <span className="slider-toggle-track" aria-hidden="true">
        <span className="slider-toggle-thumb" />
      </span>
      Position factors
    </button>
  );
}

/** Bottom-of-board toggle for move quality icons above the moved piece. */
export function EvalSymbolsToggle({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <Button
      variant={show ? 'secondary' : 'ghost'}
      size="sm"
      aria-pressed={show}
      onClick={onToggle}
      title="Show or hide move quality icons above pieces"
    >
      <Sparkles size={15} /> Eval symbols
    </Button>
  );
}

/** Position factor list shown beside the evaluation bar. */
export function PositionFactors({ factors, className }: { factors: PositionFactor[]; className?: string }) {
  return (
    <div className={className ? `position-factors ${className}` : 'position-factors'} aria-label="Position factors">
      <span className="position-factors-title">Position factors</span>
      {factors.map((factor, index) => (
        <div
          className="position-factor"
          key={factor.key}
          title={`${factor.label}: White ${factor.whiteScore}, Black ${factor.blackScore}`}
        >
          <span className="position-factor-label">
            <i>{index + 1}</i>
            {factor.label}
          </span>
          <span className={`position-factor-verdict is-${factor.verdict}`}>
            {factor.verdict === 'white' ? 'White' : factor.verdict === 'black' ? 'Black' : 'Equal'}
          </span>
        </div>
      ))}
    </div>
  );
}
