import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Play, Sparkles, Square } from 'lucide-react';
import { playBlunderMove, playBrilliantMove } from '../lib/sounds';
import {
  SPECIAL_PREVIEWS,
  type SpecialAnimation,
  type SpecialAnimationTrigger,
} from '../lib/specialAnimations';
import { Button } from './ui';

/** Keep in step with the special overlay animation length in board.css. */
export const SPECIAL_ANIMATION_MS = 3500;

export interface SpecialAnimationsApi {
  specialAnimations: boolean;
  toggleSpecialAnimations: () => void;
  specialAnimation: SpecialAnimation | null;
  previewLabel: string | null;
  triggerSpecialAnimation: (next: SpecialAnimationTrigger) => void;
  clearSpecialAnimation: () => void;
  cancelPreview: () => void;
  playPreview: (previewId: string) => void;
  stopPreview: () => void;
}

/** Shared state for the special animation toggle, preview menu and move triggers. */
export function useSpecialAnimations(sound: boolean): SpecialAnimationsApi {
  const [specialAnimations, setSpecialAnimations] = useState(true);
  const [specialAnimation, setSpecialAnimation] = useState<SpecialAnimation | null>(null);
  const [previewLabel, setPreviewLabel] = useState<string | null>(null);
  const animTimerRef = useRef<number | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const seqRef = useRef(0);
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const cancelAnimationTimer = useCallback(() => {
    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }
  }, []);

  const cancelPreview = useCallback(() => {
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    setPreviewLabel(null);
  }, []);

  const clearSpecialAnimation = useCallback(() => {
    cancelAnimationTimer();
    cancelPreview();
    setSpecialAnimation(null);
  }, [cancelAnimationTimer, cancelPreview]);

  const triggerSpecialAnimation = useCallback(
    (next: SpecialAnimationTrigger) => {
      const id = ++seqRef.current;
      cancelPreview();
      setSpecialAnimation({ ...next, id });
      cancelAnimationTimer();
      animTimerRef.current = window.setTimeout(() => {
        animTimerRef.current = null;
        setSpecialAnimation(null);
      }, SPECIAL_ANIMATION_MS);
      if (next.kind === 'brilliant') playBrilliantMove(soundRef.current);
      else playBlunderMove(soundRef.current);
    },
    [cancelAnimationTimer, cancelPreview],
  );

  const playPreview = useCallback(
    (previewId: string) => {
      const item = SPECIAL_PREVIEWS.find((entry) => entry.id === previewId);
      if (!item) return;
      setSpecialAnimations(true);
      triggerSpecialAnimation(item.trigger);
      setPreviewLabel(item.label);
      previewTimerRef.current = window.setTimeout(() => {
        previewTimerRef.current = null;
        setPreviewLabel(null);
      }, SPECIAL_ANIMATION_MS);
    },
    [triggerSpecialAnimation],
  );

  const toggleSpecialAnimations = useCallback(() => {
    setSpecialAnimations((value) => {
      if (value) clearSpecialAnimation();
      return !value;
    });
  }, [clearSpecialAnimation]);

  useEffect(() => {
    return () => {
      if (animTimerRef.current !== null) window.clearTimeout(animTimerRef.current);
      if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
    };
  }, []);

  return {
    specialAnimations,
    toggleSpecialAnimations,
    specialAnimation,
    previewLabel,
    triggerSpecialAnimation,
    clearSpecialAnimation,
    cancelPreview,
    playPreview,
    stopPreview: clearSpecialAnimation,
  };
}

/** Toggle plus a Play menu that previews each special animation. */
export function SpecialAnimationsControl({
  specialAnimations,
  onToggleSpecialAnimations,
  exampleStatus,
  onPlayExample,
  onStopExample,
}: {
  specialAnimations: boolean;
  onToggleSpecialAnimations: () => void;
  exampleStatus: string | null;
  onPlayExample: (previewId: string) => void;
  onStopExample: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const brilliantPreviews = SPECIAL_PREVIEWS.filter((item) => item.kind === 'brilliant');
  const blunderPreviews = SPECIAL_PREVIEWS.filter((item) => item.kind === 'blunder');

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (exampleStatus) setMenuOpen(false);
  }, [exampleStatus]);

  return (
    <>
      <Button
        variant={specialAnimations ? 'secondary' : 'ghost'}
        size="sm"
        aria-pressed={specialAnimations}
        onClick={onToggleSpecialAnimations}
        title="Show 3D animations for brilliant moves and blunders"
      >
        <Sparkles size={15} /> Special animations
      </Button>
      <div className="special-play" ref={menuRef}>
        <Button
          variant={exampleStatus ? 'secondary' : 'ghost'}
          size="sm"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-pressed={!!exampleStatus}
          onClick={() => {
            if (exampleStatus) {
              setMenuOpen(false);
              onStopExample();
            } else {
              setMenuOpen((value) => !value);
            }
          }}
          title={exampleStatus ? 'Stop the animation example' : 'Play a special animation example'}
        >
          {exampleStatus ? <Square size={15} /> : <Play size={15} />}{' '}
          {exampleStatus ? 'Stop example' : 'Play example'}
          {!exampleStatus && <ChevronDown size={13} aria-hidden="true" />}
        </Button>
        {menuOpen && !exampleStatus && (
          <div className="special-play-menu" role="menu" aria-label="Special animation examples">
            <span className="special-play-heading">Brilliant FX · pick your favourite</span>
            {brilliantPreviews.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className="special-play-item"
                onClick={() => {
                  setMenuOpen(false);
                  onPlayExample(item.id);
                }}
              >
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </button>
            ))}
            <span className="special-play-heading">Blunder</span>
            {blunderPreviews.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className="special-play-item"
                onClick={() => {
                  setMenuOpen(false);
                  onPlayExample(item.id);
                }}
              >
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </button>
            ))}
            <div className="special-play-downloads">
              <span className="special-play-heading">Download videos (MP4)</span>
              {SPECIAL_PREVIEWS.map((item) => (
                <a key={item.id} href={`./fx/${item.video}`} download={item.video}>
                  {item.label}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
      {exampleStatus && (
        <span className="special-example-note" role="status">
          <Sparkles size={14} /> {exampleStatus}
        </span>
      )}
    </>
  );
}
