import type { ChessPrinciple } from '../../lib/explain';
import type { StockfishResult } from '../../lib/engine';

export interface EngineState {
  fen: string;
  depth: number;
  result: StockfishResult | null;
  terminal: string | null;
}

export type AnalysisTool = 'none' | 'refute' | 'plan';

export interface LoadedGameInfo {
  title: string;
  white: string;
  black: string;
  year: number | null;
  event: string;
  result: string;
}

export interface NotationMenuState {
  x: number;
  y: number;
  ply: number;
  label: string;
}

export interface MovePair {
  no: number;
  white?: { san: string; idx: number };
  black?: { san: string; idx: number };
}

export interface GamePrincipleItem {
  ply: number;
  san: string;
  principle: ChessPrinciple;
  label: string;
}

export interface UniquePrincipleItem {
  principle: ChessPrinciple;
  label: string;
  count: number;
}

export const ENGINE_DEPTHS = [8, 10, 12, 14];
