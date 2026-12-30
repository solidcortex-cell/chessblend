---
name: chessblend-design
description: Use when adding or changing anything visible in ChessBlend - a screen, section, button, list, stats, dialog, CSS or wording - or when a request asks for something modern, premium, eye-catching, or like another site.
---

# Designing for ChessBlend

A screen answers one question a chess player has. Decide the question first, then show the answer as plainly as possible. The rules are in `AGENTS.md`; this is how to work with them.

## Steps

1. **Write the question.** "How am I doing against the legends?" If you need "and", it is two screens or a tab.
2. **Find its home:** Play, Games, Study, Players or Settings.
3. **Pick the one main thing** and make it large. First choice is a face, then a board, then a drawn icon at 64px or more beside one big number. Everything else is smaller and quieter.
4. **Sort the rest.** Needed to act: show it. Nice to know: put it in `<Ask>`. Neither: leave it out. If the screen already has a main thing, your section shows its answer in one or two lines and puts the rest in `<Ask>`.
5. **Write the real words** before any CSS.
6. **Build from the parts below.**
7. **Ask, don't invent.** If the request names something the site doesn't have, such as a reward, build the part that is clear and ask the owner what the rest should be.
8. **Look at it** in light, dark and at 375px wide, then remove one thing.

## Parts

| To show | Use |
| --- | --- |
| A person or a mix | `<Face>`, `<MixFace>` |
| Rows of things | `<ul>` with a hairline between rows, as in `GamesPage.tsx` |
| Facts with values | `<Facts>` in `features/report/parts.tsx` |
| Results | `<ScoreStrip>` plus "3 won, 1 drawn, 2 lost" |
| Progress | `<Bar>` |
| Detail | `<Ask question="...">` |
| One choice of a few | `<Segmented>`; `<Tabs>` for parts of a page |
| Waiting, problems, nothing yet | `<Wait>`, `<Problem>`, `<Empty>` |

## Example: achievements

Asked for: "12 achievements with progress, points and levels. Modern, premium, eye-catching."

What usually comes out: a gold gradient banner with "LEVEL 3", twelve rounded tiles with grey outline medals, and a new menu item. That is the design the owner threw away.

What belongs here is a section on **Games**, because it is about games you played:

```tsx
<section className="section">
  <h2>Beat a legend next</h2>
  <div className="next-goal">
    <Face name="Mikhail Tal" image={legendPortrait('tal')} size={144} />
    <div>
      <p>You’ve beaten 4 of the 20 legends.</p>
      <Bar value={4} max={20} label="Legends beaten" />
    </div>
  </div>
  <Ask question="What else have I done?"><Goals done={done} /></Ask>
</section>
```

It is eye-catching because Tal is looking at you, not because of a gradient. The nearest goal leads, and the other eleven wait behind a question as rows.

## Thoughts that mean stop

| Thought | Instead |
| --- | --- |
| "It's a tile, not a card" | A filled rounded box with padding is a card. Use rows or space. |
| "Premium needs a gradient, glow or shadow" | Make the face bigger and cut words. |
| "Lucide was faster, they can swap it later" | Use a drawn icon, or none. |
| "It deserves its own menu item" | It has a home. Find it. |
| "I'll add an exception to the test" | Change the design. |
| "They want it quickly" | Fewer elements is the quick version. |
| "Other sites do it this way" | Take the idea, not the look. |
