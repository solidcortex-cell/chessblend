# ChessBlend

Play chess against Tal, Fischer, your friends, or a mix of them all. Everything runs in the browser: there is no server, and games stay on the player's device.

## Run it

```bash
npm install
npm run dev      # http://localhost:3001
npm test         # unit tests
npm run build    # type-check, website and one-file version, all in dist/
```

Upload the contents of `dist/` to any static host. Paths are relative, so a subfolder works too. `dist/chessblend-standalone.html` is the whole app in one file for offline use; Settings links to it. Use `npm run build:web` to skip it, but then remove that link or it will lead nowhere.

## What's in it

| Screen | What people do there |
| --- | --- |
| **Welcome** | Shown once, to new visitors: what the site does and one button to start. |
| **Play** | Pick one of 20 legends, a saved mix, an imported player or Average Joe. Choose a side and a strength. |
| **Mix** | Combine up to six players into one opponent by dragging the seams of a shared portrait. |
| **Game** | Play with hints, undo, premoves and drawings. The Coach tab answers questions about the position, and the Opponent tab shows what the bot is considering. A review follows every game. |
| **Games** | Continue unfinished games, and look back over finished ones. |
| **Study** | A free board for any game or position: engine lines, plans, move symbols, famous games and saved positions. |
| **Players** | Import from Chess.com, Lichess or a PGN file. Each player gets a report: how to beat them, mindset, openings, tactics, rivals and a Chess Wrapped story. |
| **Settings** | Language (English, Arabic, Spanish, Italian, German), theme, board, pieces, backups, and the engine's progress and prediction test. |

## More languages with Weglot

The five languages above are translated in `src/i18n`. To add others, set `WEGLOT_API_KEY` where the website is built (see `.env.example`). The languages of that Weglot project then join the same menu. The build sends the interface text to Weglot to translate it, and fails if Weglot does not answer. Players' names and games are never sent. A few labels, such as the menu, stay in English in the added languages, because Weglot only finds text written directly in a screen. The one-file version always has the five built-in languages.

## How the opponent picks a move

1. While the position is in the opponent's opening lines, it plays from those.
2. After that, Maia-3 predicts what a human of that strength would play, and the opponent's own past games tilt the choice.
3. Stockfish removes moves that lose too much for the chosen strength.

Strength comes only from move quality: average centipawn loss per game, through `2900 * exp(-ACPL / 100)`. Website ratings are never used.

## Code layout

```
src/
  app/          entry, routes, theme and the page frame
  features/     one folder per screen: welcome, home, game, mix, games, study, players, report, wrapped, settings
  components/   shared pieces: board/, icons/, insight/ (engine answers), ui/
  i18n/         translations, downloaded only by people who need them
  state/        app data, split into small hooks
  lib/          chess logic with no interface code; this is what the tests cover
  data/         legends, famous games and the opening table
  styles/       colours, type and base styles
public/         Stockfish and Maia-3, loaded when first needed
scripts/        the one-file build and the opening table builder
```

The design and code rules are in [AGENTS.md](AGENTS.md). `npm run check` enforces the ones a machine can check.

## Licences

| Part | Licence |
| --- | --- |
| Maia-3 5M model and modified worker ([maia3](https://github.com/CSSLab/maia3), [maia3-uci](https://github.com/Lorenchess/maia3-uci)) | AGPL-3.0, see `public/maia/` |
| [Stockfish.js 19](https://github.com/nmrugg/stockfish.js) | GPL-3.0, see `public/engine/Copying.txt` |
| [Opening table](https://github.com/lichess-org/chess-openings) | CC0 |
| Pieces, icons and logo | Drawn for ChessBlend |
| Portraits | Wikimedia Commons, public domain or free licences |
| Gabarito, Atkinson Hyperlegible Next | SIL Open Font License 1.1 |
| ONNX Runtime Web, React | MIT |
| chess.js / Lucide | BSD-2-Clause / ISC |

If you publish a build, follow the AGPL-3.0 and GPL-3.0 terms for the engines it includes.
