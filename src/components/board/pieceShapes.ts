import type { PieceSymbol } from 'chess.js';

/**
 * The ChessBlend set, drawn for this project on a 100 unit grid.
 * Wide feet, big heads and few details, so a piece reads at 24 pixels.
 * Shading and outline are not drawn here: Pieces.tsx adds them to every shape,
 * which keeps the light and the line weight the same across the set.
 */
export interface PieceShape {
  /** Closed paths that together make the silhouette, bottom part first. */
  body: string[];
  /** Lines cut into the front, such as the bishop's slit. */
  marks?: string[];
  /** Filled dots, such as the knight's eye. */
  dots?: string[];
}

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;
const bar = (x: number, y: number, w: number, h: number, r = h / 2) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

const WIDE_FOOT = 'M18 90C18 80 24 75 33 73H67C76 75 82 80 82 90C82 92 81 93 79 93H21C19 93 18 92 18 90z';

export const PIECE_SHAPES: Record<PieceSymbol, PieceShape> = {
  p: {
    body: [
      'M23 90C23 79 31 74 37 67C42 61 43 55 43 48H57C57 55 58 61 63 67C69 74 77 79 77 90C77 92 76 93 74 93H26C24 93 23 92 23 90z',
      bar(33, 44, 34, 9),
      circle(50, 31, 16.5),
    ],
  },
  r: {
    body: [WIDE_FOOT, 'M32 76L35 42H65L68 76z', 'M24 19C24 17 25 16 27 16H36C38 16 39 17 39 19V24H44V19C44 17 45 16 47 16H53C55 16 56 17 56 19V24H61V19C61 17 62 16 64 16H73C75 16 76 17 76 19V37C76 43 72 46 67 46H33C28 46 24 43 24 37z', bar(29, 69, 42, 8)],
  },
  n: {
    body: ['M26 92C25 75 35 67 42 57C44 54 44 52 43 49C39 53 34 54 31 58C27 63 22 62 18 58C14 54 15 49 18 44C23 36 27 28 35 21L35 10C41 11 46 14 50 18C73 18 88 44 86 90C86 92 85 93 83 93H28C27 93 26 93 26 92z'],
    marks: ['M60 29C70 38 75 53 75 70'],
    dots: [circle(38, 33, 3.6), circle(21, 51, 2)],
  },
  b: {
    body: [WIDE_FOOT, 'M39 77C41 70 41 66 40 60H60C59 66 59 70 61 77z', 'M50 17C64 26 71 37 71 47C71 56 66 63 59 65H41C34 63 29 56 29 47C29 37 36 26 50 17z', bar(32, 60, 36, 8), circle(50, 14, 6.5)],
    marks: ['M60 31L50 44'],
  },
  q: {
    body: [
      WIDE_FOOT,
      'M29 77L17 35L33 51L34 24L46 47L50 18L54 47L66 24L67 51L83 35L71 77z',
      bar(27, 68, 46, 9),
      circle(16, 32, 6), circle(33.500, 21, 6), circle(50, 15, 6), circle(66.500, 21, 6), circle(84, 32, 6),
    ],
  },
  k: {
    body: [
      WIDE_FOOT,
      'M46 7.500C46 6 47 5 48.500 5H51.500C53 5 54 6 54 7.500V12H58.500C60 12 61 13 61 14.500V17.500C61 19 60 20 58.500 20H54V32H46V20H41.500C40 20 39 19 39 17.500V14.500C39 13 40 12 41.500 12H46z',
      'M50 35C55 25 84 24 84 45C84 58 73 65 70 77H30C27 65 16 58 16 45C16 24 45 25 50 35z',
      bar(27, 68, 46, 9),
    ],
    marks: ['M50 38V58'],
  },
};
