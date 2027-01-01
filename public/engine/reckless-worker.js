/**
 * Web Worker host for the Reckless chess engine (WASM build).
 * https://github.com/codedeliveryservice/Reckless
 *
 * The worker loads the engine once and answers JSON analyze requests with a
 * single text line:
 *   ok <id> {"bestMove":"e2e4","lines":[{"multipv":1,"depth":10,"cp":31,"mate":null,"pv":["e2e4"]}]}
 */
import init, { Engine } from './reckless.js';

let engine = null;

function mateToCp(mate) {
  if (mate > 0) return 10000 - Math.min(500, mate) * 10;
  if (mate < 0) return -10000 + Math.min(500, Math.abs(mate)) * 10;
  return -10000;
}

function parseInfoLine(line) {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const mpvMatch = / multipv (\d+)/.exec(line);
  const depthMatch = / depth (\d+)/.exec(line);
  const scoreMatch = / score (cp|mate) (-?\d+)/.exec(line);
  const pvIdx = line.indexOf(' pv ');
  if (!scoreMatch || pvIdx < 0) return null;
  const pv = line.slice(pvIdx + 4).trim().split(/\s+/).filter(Boolean);
  if (!pv.length) return null;
  const mate = scoreMatch[1] === 'mate' ? Number(scoreMatch[2]) : null;
  const cp = mate !== null ? mateToCp(mate) : Number(scoreMatch[2]);
  return {
    multipv: mpvMatch ? Number(mpvMatch[1]) : 1,
    depth: depthMatch ? Number(depthMatch[1]) : 0,
    cp,
    mate,
    pv,
  };
}

const ready = init({ module_or_path: new URL('./reckless_bg.wasm', import.meta.url) })
  .then(() => {
    engine = new Engine();
    postMessage('ready');
  })
  .catch((err) => {
    postMessage(`error ${String((err && err.message) || err).replace(/\s+/g, ' ')}`);
    throw err;
  });

self.onmessage = async (event) => {
  let data = event.data;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      return;
    }
  }
  if (!data || typeof data !== 'object' || data.type !== 'analyze') return;
  const id = data.id;
  try {
    await ready;
    const infoLines = [];
    engine.set_position(data.fen);
    engine.go_uci(
      Math.max(1, Math.trunc(data.depth) || 10),
      0,
      Math.max(1, Math.trunc(data.multipv) || 1),
      (line) => infoLines.push(String(line)),
    );
    const best = engine.last_bestmove() || '(none)';
    const latestDepth = new Map();
    const lines = new Map();
    for (const raw of infoLines) {
      const parsed = parseInfoLine(raw);
      if (!parsed) continue;
      const seenDepth = latestDepth.get(parsed.multipv) ?? -1;
      if (parsed.depth < seenDepth) continue;
      latestDepth.set(parsed.multipv, parsed.depth);
      lines.set(parsed.multipv, parsed);
    }
    const ordered = [...lines.values()].sort((a, b) => a.multipv - b.multipv);
    if (!ordered.length && best && best !== '(none)') {
      ordered.push({ multipv: 1, depth: data.depth || 10, cp: 0, mate: null, pv: [best] });
    }
    postMessage(`ok ${id} ${JSON.stringify({ bestMove: best, lines: ordered })}`);
  } catch (err) {
    postMessage(`err ${id} ${String((err && err.message) || err).replace(/\s+/g, ' ')}`);
  }
};
