/**
 * Procedural wood-grain tile for the board squares.
 *
 * An SVG filter stretches fractal noise along the horizontal axis to make wood
 * grain. Every square shows its own 1/8 slice of the 640x640 tile, so each
 * square has a different grain pattern. No external image files are used.
 */
const GRAIN_SVG = `<svg xmlns='http://www.w3.org/2000/svg' width='640' height='640' viewBox='0 0 640 640'><filter id='band' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='0.002 0.05' numOctaves='2' seed='11'/><feColorMatrix type='matrix' values='0 0 0 0 0.20 0 0 0 0 0.09 0 0 0 0 0.03 0.8 0.4 0 0 -0.45'/></filter><filter id='dark' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='0.005 0.24' numOctaves='3' seed='23'/><feColorMatrix type='matrix' values='0 0 0 0 0.16 0 0 0 0 0.07 0 0 0 0 0.02 1.4 0.9 0 0 -1.05'/></filter><filter id='light' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='0.005 0.26' numOctaves='3' seed='41'/><feColorMatrix type='matrix' values='0 0 0 0 1 0 0 0 0 0.84 0 0 0 0 0.56 0 0.9 0.45 0 -0.78'/></filter><rect width='640' height='640' filter='url(#band)'/><rect width='640' height='640' filter='url(#dark)'/><rect width='640' height='640' filter='url(#light)'/></svg>`;

export const WOOD_GRAIN_URL = `url("data:image/svg+xml,${encodeURIComponent(GRAIN_SVG)}")`;

/** Background position (%) that shows the tile slice for a file and rank index (0..7). */
export function woodGrainPosition(fileIndex: number, rankIndex: number): string {
  return `${(fileIndex * 100) / 7}% ${(rankIndex * 100) / 7}%`;
}
