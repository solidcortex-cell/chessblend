// Builds the bundled ECO/opening lookup from lichess-org/chess-openings (CC0).
// Usage: node scripts/build-openings.mjs /tmp/openings-a.tsv ...
import fs from 'node:fs';
import { Chess } from 'chess.js';

const inputFiles = process.argv.slice(2);
if (!inputFiles.length) {
  console.error('Pass the five TSV files as arguments.');
  process.exit(1);
}
const byKey = new Map();
let lines = 0;
for (const file of inputFiles) {
  const rows = fs.readFileSync(file, 'utf8').split(/\r?\n/).slice(1).filter(Boolean);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    if (!eco || !name || !pgn) continue;
    const chess = new Chess();
    try {
      for (const san of pgn.split(/\s+/)) {
        if (/^\d+\./.test(san) || san === '...') continue;
        chess.move(san);
      }
    } catch {
      continue;
    }
    const key = chess.fen().split(' ').slice(0, 4).join(' ');
    const prev = byKey.get(key);
    // A position can transpose into several named lines. Keep the most specific name.
    if (!prev || name.length > prev[1].length) byKey.set(key, [eco, name]);
    lines++;
  }
}
const out = {
  source: 'lichess-org/chess-openings (CC0 1.0)',
  generated: new Date().toISOString().slice(0, 10),
  positions: Object.fromEntries([...byKey.entries()].sort(([a], [b]) => a.localeCompare(b))),
};
fs.mkdirSync('src/data', { recursive: true });
fs.writeFileSync('src/data/openings.json', JSON.stringify(out));
console.log(`openings: ${lines} lines, ${byKey.size} named positions, ${(fs.statSync('src/data/openings.json').size / 1024).toFixed(0)} KB`);
