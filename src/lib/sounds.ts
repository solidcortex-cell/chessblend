import type { Chess, Move } from 'chess.js';
import brilliantMoveClipUrl from '../assets/sounds/brilliant-move.mp3';
import checkmateClipUrl from '../assets/sounds/witty-alien-brilliant-move.mp3';
import hikaruCastleClipUrl from '../assets/sounds/hikaru-castle.mp3';
import type { Termination } from '../types';

export type SoundName = 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'win' | 'lose' | 'draw' | 'illegal' | 'notify';

let audioCtx: AudioContext | null = null;
let brilliantMoveClip: HTMLAudioElement | null = null;
let checkmateClip: HTMLAudioElement | null = null;
let hikaruCastleClip: HTMLAudioElement | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctor = window.AudioContext ?? (window as any).webkitAudioContext;
      if (!Ctor) return null;
      audioCtx = new Ctor();
    }
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

function tone(ctx: AudioContext, freq: number, start: number, duration: number, type: OscillatorType, volume: number, slideTo?: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.03);
}

function noise(ctx: AudioContext, start: number, duration: number, volume: number) {
  const length = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1800;
  gain.gain.value = volume;
  source.buffer = buffer;
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(start);
}

/** Reuse one audio element per clip and restart it from the start. */
function playClip(clip: HTMLAudioElement | null, url: string, enabled: boolean): HTMLAudioElement | null {
  if (!enabled || typeof Audio === 'undefined') return clip;
  try {
    const audio = clip ?? new Audio(url);
    audio.preload = 'auto';
    audio.currentTime = 0;
    const played = audio.play();
    if (played) void played.catch(() => undefined);
    return audio;
  } catch {
    // Sound is a bonus; ignore autoplay or decode errors.
    return clip;
  }
}

/** Play the brilliant-move sting from the reference short. */
export function playBrilliantMove(enabled = true): void {
  brilliantMoveClip = playClip(brilliantMoveClip, brilliantMoveClipUrl, enabled);
}

/** Low thud and buzz for a blunder animation. */
export function playBlunderMove(enabled = true): void {
  if (!enabled) return;
  const ctx = context();
  if (!ctx) return;
  const t = ctx.currentTime + 0.01;
  tone(ctx, 180, t, 0.28, 'sawtooth', 0.16, 52);
  tone(ctx, 140, t + 0.02, 0.34, 'square', 0.08, 46);
  noise(ctx, t, 0.18, 0.18);
  tone(ctx, 74, t + 0.16, 0.3, 'sine', 0.16, 38);
}

/** Play the cheeky clip when the player delivers checkmate. */
export function playCheckmate(enabled = true): void {
  checkmateClip = playClip(checkmateClip, checkmateClipUrl, enabled);
}

/**
 * Play the "I'm just gonna castle" clip when the player draws many arrows.
 * This is Hikaru Nakamura's real voice, cut from the @chesszone TikTok clip
 * (video 7173369395396250922, 1.86s-12.42s): the "takes" riff, the move calls
 * and "I don't know what's going on, I'm just gonna castle."
 */
export function playHikaruCastle(enabled = true): void {
  hikaruCastleClip = playClip(hikaruCastleClip, hikaruCastleClipUrl, enabled);
}

/** Wake the shared AudioContext from a user gesture so later bot moves can play sound. */
export function unlockSounds(): void {
  context();
}

type MoveSoundInput = Pick<Move, 'isPromotion' | 'isKingsideCastle' | 'isQueensideCastle' | 'isCapture'>;
type CheckInput = Pick<Chess, 'inCheck'>;

/** Pick the sound for one completed move: promotion, castle, capture, check or quiet move. */
export function moveSoundName(chess: CheckInput, move: MoveSoundInput): SoundName {
  if (move.isPromotion()) return 'promote';
  if (move.isKingsideCastle() || move.isQueensideCastle()) return 'castle';
  if (move.isCapture()) return 'capture';
  if (chess.inCheck()) return 'check';
  return 'move';
}

export function playMoveSound(chess: CheckInput, move: MoveSoundInput, enabled = true): void {
  playSound(moveSoundName(chess, move), enabled);
}

/** Game-end sound for a finished match or analysis line. */
export function playGameEndSound(outcome: 'win' | 'loss' | 'draw', termination: Termination, enabled = true): void {
  if (outcome === 'win' && termination === 'checkmate') playCheckmate(enabled);
  else playSound(outcome === 'win' ? 'win' : outcome === 'loss' ? 'lose' : 'draw', enabled);
}

/** Synthesised move sounds, plus the embedded checkmate clip. All work offline. */
export function playSound(name: SoundName, enabled = true): void {
  if (!enabled) return;
  const ctx = context();
  if (!ctx) return;
  const t = ctx.currentTime + 0.01;
  switch (name) {
    case 'move':
      tone(ctx, 290, t, 0.075, 'triangle', 0.16, 180);
      noise(ctx, t, 0.035, 0.06);
      break;
    case 'capture':
      tone(ctx, 190, t, 0.1, 'sawtooth', 0.11, 105);
      noise(ctx, t, 0.06, 0.12);
      break;
    case 'castle':
      tone(ctx, 260, t, 0.07, 'triangle', 0.15, 200);
      tone(ctx, 330, t + 0.09, 0.08, 'triangle', 0.15, 250);
      break;
    case 'check':
      tone(ctx, 660, t, 0.11, 'triangle', 0.16, 880);
      tone(ctx, 880, t + 0.1, 0.13, 'triangle', 0.13);
      break;
    case 'promote':
      [523, 659, 784, 1046].forEach((f, i) => tone(ctx, f, t + i * 0.075, 0.13, 'triangle', 0.12));
      break;
    case 'win':
      [523, 659, 784, 1046].forEach((f, i) => tone(ctx, f, t + i * 0.11, 0.25, 'sine', 0.14));
      break;
    case 'lose':
      [392, 330, 262, 196].forEach((f, i) => tone(ctx, f, t + i * 0.13, 0.28, 'sine', 0.13));
      break;
    case 'draw':
      tone(ctx, 392, t, 0.18, 'sine', 0.12);
      tone(ctx, 392, t + 0.22, 0.24, 'sine', 0.12);
      break;
    case 'illegal':
      tone(ctx, 130, t, 0.1, 'square', 0.07, 95);
      break;
    case 'notify':
      tone(ctx, 700, t, 0.07, 'sine', 0.08);
      break;
  }
}
