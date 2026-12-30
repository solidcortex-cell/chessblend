---
name: chessblend-artwork
description: Use when adding or changing ChessBlend chess pieces, piece sets, board colours, icons, the logo or player portraits, or when asked to use images from Chess.com, Lichess, GitHub or another site.
---

# ChessBlend artwork

Everything here is drawn for ChessBlend or free to use, because the site is public. Check the licence before downloading anything.

**Chess.com's pieces, boards and icons are its property, including copies on GitHub.** A repository with no licence gives no permission. When the owner links artwork like that, look at its style (line weight, shading, proportions), draw our own shapes to match the feel, and tell them why.

## Pieces

- Shapes: `src/components/board/pieceShapes.ts`, one silhouette per piece on a 100 unit grid, used by every set.
- Sets: `PIECE_THEMES` in `Pieces.tsx`. A new set is four colours per side: `fill`, `shade`, `edge`, `mark`.
- Style: bold dark outline, one soft light from the top left, wide feet, few details. Outline, shading and the light rim on black pieces come from `Pieces.tsx`; shapes contain none.
- Setting keys such as `neo` are saved in people's browsers. Change the label, never the key. A new key also goes in `types.ts` and `src/lib/backup.ts`.

## Boards

Add to `LIGHT_BOARDS` or `DARK_BOARDS` in `src/lib/boardThemes.ts`. The design test checks that squares and pieces stay easy to tell apart. On dark boards, keep the dark squares mid-toned so black pieces show.

## Icons

Draw in `src/components/icons` with `icon()` and `tone` from `make.tsx`:

- 32 unit grid, solid shapes, no outlines
- each material uses its light, base and shade tone, with light from the top left
- one clear object that reads at 22px on white and on dark grey

```tsx
export const SaveIcon = icon('Save', (
  <>
    <path d="M7 4.500A2.500 2.500 0 0 1 9.500 2h13A2.500 2.500 0 0 1 25 4.500V30l-9-6.500L7 30z" fill={t.red[1]} />
    <path d="M16 2h6.500A2.500 2.500 0 0 1 25 4.500V30l-9-6.500z" fill={t.red[2]} />
  </>
));
```

## Portraits

`src/assets/legends`, about 330px wide, face in the upper middle, listed in `src/lib/legendPortraits.ts`. Public domain or freely licensed only, usually Wikimedia Commons. Nobody gets an invented or generated likeness; without a photo, `<Face>` shows initials.

## Check

See every piece on a light and a dark board, and every icon at 22px and 48px in both themes, before calling it done.
