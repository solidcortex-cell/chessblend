# Working on ChessBlend

A chess site where you play against legends, friends or a mix of them. It runs entirely in the browser and is hosted as static files: no server, no accounts, no tracking.

The owner threw away an earlier version because it was full of cards, tags, subtitles, neon and unexplained numbers. The design you see is deliberate. **When a request says "modern", "premium" or "eye-catching", it means better content, bigger faces and clearer words in this same style.**

## Before you finish

```bash
npm run check   # types and every test, including tests/design-rules.test.ts
npm run dev     # then look at your screen in light, dark and at phone width, and in Arabic
npm run build   # also needed after changing dependencies, assets, vite.config.ts or scripts/
```

A failing design rule means the code changes, not the test. If you could not look at the screen, say so in your report.

## The look

1. **Page, not boxes.** Content sits directly on the page. Separate things with space or one hairline between rows. A filled or bordered rounded container is a card, whatever its class name.
2. **White, black and grey.** Colour comes from faces, drawn icons, chess pieces and boards. Yellow (`--mark`) means "you are here" or "you picked this" and nothing else. Buttons are black on white, or white on black.
3. **Big faces.** People are the most interesting thing here. Use `<Face>` or `<MixFace>` at 64px or more; 48px only in dense lists.
4. **Drawn icons.** Use `src/components/icons`; about 40 exist, so check there before drawing one. Lucide is for tiny controls only (close, chevrons, play, pause, plus, more).
5. **One main action per screen**, `look="main"`. Everything else is `soft` or `bare`.
6. **Four places in the menu:** Play, Games, Study, Players, plus Settings. A new feature goes inside one of them.

## The words

- Write to a beginner. Say "strength", "checked", "lost 1.5 pawns". Elo, ACPL, centipawn, ply, Maia and Stockfish stay in Settings.
- One heading, then the content. A line under a heading must tell people something they need in order to act.
- Extra detail goes behind a question people would really ask: `<Ask question="Who is doing better?">`.
- Buttons say what happens: "Play Tal", "Add player". An empty screen says what to do next.
- The design test rejects the names card, badge, chip, pill, tile, eyebrow and kicker in code. Name things after what they are: `goals`, `rewards`, `rivals`.
- Sentence case. No middle dots, arrows or dashes as decoration, no emoji.

- Every phrase exists in Arabic, Spanish, Italian and German in `src/i18n/screenPhrases.ts`, and `npm run check` lists what is missing. Write a whole sentence as one template, `{`You won ${n} games`}`, because word order differs. Put `translate="no"` on usernames and moves.
- Arabic reads right to left: use `margin-inline-start` and `text-align: end` in CSS, never left or right. Boards stay left to right.

## The code

| Folder | Holds | Rule |
| --- | --- | --- |
| `src/lib` | Chess and data logic | Never imports React or the interface. New logic gets a test. |
| `src/features/<screen>` | One screen each | Under 250 lines a file. |
| `src/components` | Shared parts | Look here before building anything. |
| `src/state` | App data hooks | Data is replaced, never changed in place. |
| `src/styles/tokens.css` | Every interface colour, for both themes | A new colour is added here, twice. |

Links go through `src/app/routes.ts`, and old links must keep working. Saved data (IndexedDB and `chessblend.*` keys) belongs to real people: read old formats, and add new lists to `src/lib/backup.ts`.

## Roles

Take one role at a time. For a new screen or a visible change, go through all three in order.

| Role | Job | Hands over |
| --- | --- | --- |
| **Designer** | Decide which screen it belongs to, what the person wants to know, and what stays behind a question. Use the `chessblend-design` skill. | A few lines: the one main thing, the order, the exact words |
| **Builder** | Build it from existing parts, with logic in `src/lib` and tests. | `npm run check` passing |
| **Reviewer** | Judge the running screen against this file without having built it. Use the `design-reviewer` agent. | Pass, or a list of what to change |

New pieces, boards, icons or portraits: use the `chessblend-artwork` skill.

## Ask the owner first

Adding a menu item, a font, a dependency, a server or anything that sends data out; changing `tokens.css` values, the picker board or an exception in the design test; using artwork you did not draw.
