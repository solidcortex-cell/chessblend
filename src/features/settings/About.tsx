/** Plain explanation plus the credits the licences ask for. */
export function About() {
  return (
    <div className="answer">
      <p>Everything runs in your browser. Maia-3, a model trained on human games, suggests moves a person would play at a given strength. The opponent’s own games tilt that choice toward their habits, and Stockfish stops moves that are too bad to be believable.</p>
      <p>Strength is estimated only from the quality of the moves, as judged by Stockfish. Website ratings and dates are never used, so treat it as a rough guide.</p>
      <ul className="plain muted" dir="ltr" translate="no">
        <li>Maia-3 by CSSLab, University of Toronto, with a browser worker adapted from Lorenchess/maia3-uci. AGPL-3.0.</li>
        <li>Stockfish.js 19 by Nathan Rugg and Chess.com. GPL-3.0.</li>
        <li>Openings from lichess-org/chess-openings. CC0.</li>
        <li>Portraits from Wikimedia Commons. Typefaces: Gabarito and Atkinson Hyperlegible Next, SIL Open Font License.</li>
        <li>chess.js, BSD-2-Clause. ONNX Runtime Web and React, MIT. Lucide, ISC.</li>
      </ul>
    </div>
  );
}
