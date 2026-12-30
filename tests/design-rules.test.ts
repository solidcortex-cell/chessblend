import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DARK_BOARDS, LIGHT_BOARDS } from '../src/lib/boardThemes';

/**
 * The parts of AGENTS.md a machine can check. If one fails, change the code,
 * not this file. A new exception needs the owner's say-so.
 */
const SRC = join(__dirname, '..', 'src');
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .map((name) => ({ name: name.split(sep).join('/'), path: join(SRC, name) }))
  .filter(({ name }) => /\.(tsx?|css)$/.test(name))
  // Comments are blanked, not cut, so the line numbers in a failure stay right.
  .map((file) => ({ ...file, text: readFileSync(file.path, 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, (c) => c.replace(/[^\n]/g, ' ')) }));
const css = files.filter((f) => f.name.endsWith('.css'));
const screens = files.filter((f) => /^(app|features|components|state)\//.test(f.name));

/** Every match as "file:line  text", so a failure says where to look. */
function find(list: typeof files, pattern: RegExp, allowed: RegExp = /^$/): string[] {
  return list.filter((f) => !allowed.test(f.name)).flatMap((f) =>
    f.text.split('\n').flatMap((line, i) => (pattern.test(line) ? [`${relative('.', f.name)}:${i + 1}  ${line.trim().slice(0, 100)}`] : [])));
}

describe('design rules', () => {
  it('keeps colours in the shared files', () => {
    const shared = /^(styles\/tokens\.css|app\/theme\.ts|components\/(board|icons)\/|components\/ui\/(faces\.tsx|ui\.css)|features\/wrapped\/wrapped\.css)/;
    expect(find([...css, ...screens], /#[0-9a-f]{3,8}\b(?!\/)|\brgba?\(|\bhsla?\(/i, new RegExp(`${shared.source}|^features/mix/mix\\.css`))).toEqual([]);
  });

  it('has no cards: a rounded, padded box with a border or a fill', () => {
    const boxes = css.filter((f) => f.name !== 'components/ui/ui.css').flatMap((f) =>
      [...f.text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector, body]) => /border-radius/.test(body) && !/:hover|aria-|\[/.test(selector)
        && (/(^|[\s;])border:\s*[^0;]/.test(body) || (/padding:\s*(clamp|[1-9])/.test(body) && /background:\s*(var\(--(wash|raised)|linear|#)/.test(body)))).map(([, selector]) => `${f.name}  ${selector.trim()}`));
    expect(boxes).toEqual([]);
    expect(find([...css, ...screens], /[."'\s`-](card|badge|chip|pill|tile|eyebrow|kicker)s?(-[a-z]+)?["'\s{`.,]/, /^features\/report\/tabs\/Mindset\.tsx/)).toEqual([]);
  });

  it('saves shadows for things that float', () => {
    expect(find(css, /box-shadow|drop-shadow/, /^(components\/ui\/ui\.css|components\/board\/board\.css|styles\/base\.css|styles\/board-screen\.css|features\/mix\/mix\.css)/).filter((l) => !/0 0 0 1px|\.graph svg/.test(l))).toEqual([]);
  });

  it('has no capitals, wide spacing, gradients, glass or glow', () => {
    expect(find(css, /text-transform:\s*uppercase|letter-spacing:\s*0?\.\d|backdrop-filter|text-shadow|(linear|radial|conic)-gradient/, /^components\/(ui\/ui|board\/board)\.css/)).toEqual([]);
  });

  it('uses the drawn icons, with Lucide only for small controls', () => {
    const controls = ['ChevronFirst', 'ChevronLast', 'ChevronLeft', 'ChevronRight', 'Ellipsis', 'Pause', 'Play', 'Plus', 'X'];
    const used = files.flatMap((f) => [...f.text.matchAll(/import \{([^}]+)\} from 'lucide-react'/g)].flatMap(([, names]) => names.split(',').map((n) => n.trim())));
    expect([...new Set(used)].filter((name) => !controls.includes(name))).toEqual([]);
    expect(find(screens.filter((f) => f.name.endsWith('.tsx')), /\p{Extended_Pictographic}/u)).toEqual([]);
  });

  it('speaks plainly', () => {
    const technical = /^features\/(settings|wrapped)\//;
    // Text a person reads: between tags, or in a string that contains a space.
    const word = '(Elo|ELO|ACPL|[Cc]entipawns?|plies|Maia|Stockfish|IndexedDB|WASM)';
    const inTags = new RegExp(`>[^<>{}=;()]*\\b${word}\\b`);
    const inString = new RegExp(`'[^']* [^']*\\b${word}\\b[^']*'|'\\b${word}\\b [^']*'|"[^"]* [^"]*\\b${word}\\b[^"]*"|"\\b${word}\\b [^"]*"|\`[^\`]*\\b${word}\\b[^\`]*\``);
    const pages = screens.filter((f) => f.name.endsWith('.tsx'));
    expect(find(pages, inTags, technical)).toEqual([]);
    expect(find(pages, inString, technical)).toEqual([]);
    expect(find(screens.filter((f) => f.name.endsWith('.tsx')), /·|→|\s—\s/)).toEqual([]);
  });

  it('keeps interface files small and the chess logic separate', () => {
    expect(screens.filter((f) => f.text.split('\n').length > 250).map((f) => f.name)).toEqual([]);
    expect(find(files.filter((f) => f.name.startsWith('lib/')), /from '\.\.\/(app|features|components|state)\//)).toEqual([]);
  });

  it('only has boards where the squares are easy to tell apart', () => {
    const luminance = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a: string, b: string) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
    for (const board of [...LIGHT_BOARDS, ...DARK_BOARDS]) {
      expect(ratio(board.light, board.dark), `${board.name}: light against dark squares`).toBeGreaterThan(2.1);
      expect(ratio(board.light, '#4d4a47'), `${board.name}: black pieces on light squares`).toBeGreaterThan(2.5);
      expect(ratio(board.dark, '#ffffff'), `${board.name}: white pieces on dark squares`).toBeGreaterThan(2.5);
    }
  });
});
