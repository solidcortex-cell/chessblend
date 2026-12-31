import { COACH_FEN } from './coachFen';

/**
 * Legend bots: 20 famous players that can be played from the "Play Bot" page.
 *
 * Each legend has:
 * - short, factual biography text;
 * - a small book of signature opening lines (SAN, starting from the standard
 *   position), which the bot follows while the game stays in those lines;
 * - a bot strength target (the Maia-3 Elo input). This is an engine setting,
 *   NOT a historical rating. Maia-3 is capped at Elo 2600.
 *
 * These bots do not contain full career databases. Outside the opening lines
 * they play with Maia-3 and Stockfish at the chosen strength.
 */
export interface LegendBot {
  id: string;
  name: string;
  /** Short epithet shown above the name. */
  signature: string;
  /** Life dates like "1943–2008", or "born 1951". */
  years: string;
  country: string;
  /** Main achievement, shown as a badge. */
  title: string;
  blurb: string;
  /** Named signature openings shown in the player biography. */
  openings: string[];
  style: string[];
  /** Maia-3 Elo target (engine setting, 600..2600). */
  strength: number;
  /** Avatar gradient. */
  accent: string;
  /** Signature opening lines in SAN. */
  lines: string[];
  /** True for Coach Fen, the opening trainer bot. */
  isCoach?: boolean;
}

export const LEGENDS: LegendBot[] = [
  {
    id: 'fischer',
    name: 'Bobby Fischer',
    signature: 'The American Legend',
    years: '1943–2008',
    country: 'United States',
    title: '11th World Champion, 1972–1975',
    blurb:
      'World champion from 1972 to 1975 and widely seen as one of the strongest players of all time. He prepared deeply, fought for every game and played with great accuracy.',
    openings: ['Fischer–Sozin Attack', 'Najdorf Sicilian', "King's Indian Defence"],
    style: ['Precision', 'Preparation', 'Fighting'],
    strength: 2600,
    accent: 'linear-gradient(140deg, #3f5b7a, #18222f)',
    lines: [
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bc4 e6 Bb3 b5 O-O Be7',
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4 Qc7',
      'e4 e6 d3 d5 Nd2 Nf6 Ngf3 c5 g3 Nc6 Bg2 Be7 O-O O-O',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7',
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7',
    ],
  },
  {
    id: 'tal',
    name: 'Mikhail Tal',
    signature: 'The Magician from Riga',
    years: '1936–1992',
    country: 'Soviet Union (Latvia)',
    title: '8th World Champion, 1960–1961',
    blurb:
      'World champion at 23 and famous for bold sacrifices and attacks. He often gave up material to keep the initiative and create chaos.',
    openings: ['Sicilian Defence', 'Evans Gambit', 'Nimzo–Indian Defence'],
    style: ['Sacrifices', 'Attacking', 'Initiative'],
    strength: 2580,
    accent: 'linear-gradient(140deg, #7a3f56, #2c1620)',
    lines: [
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7',
      'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Be2 Nf6 O-O Bb4',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d6 cxd4 Bb6',
      'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 e6 Nc3 Qc7 Be3 a6 Be2 Nf6 O-O Bb4',
      'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7',
    ],
  },
  {
    id: 'koblents',
    name: 'Alexander Koblents',
    signature: "Tal's Coach",
    years: '1916–1993',
    country: 'Soviet Union (Latvia)',
    title: 'Four-time Latvian champion; coach of Mikhail Tal',
    blurb:
      'A Latvian master and trainer who won the Latvian championship four times. He coached Mikhail Tal from 1955 to 1979, including during Tal’s world championship years.',
    openings: ['Ruy Lopez', "Queen's Gambit Declined", 'Caro–Kann Defence'],
    style: ['Positional', 'Classical', 'Coach'],
    strength: 2300,
    accent: 'linear-gradient(140deg, #4a6741, #1b2a18)',
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4 Qc7',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7',
      'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 Ngf6',
    ],
  },
  {
    id: 'petrosian',
    name: 'Tigran Petrosian',
    signature: 'Iron Tigran',
    years: '1929–1984',
    country: 'Soviet Union (Armenia)',
    title: '9th World Champion, 1963–1969',
    blurb:
      'World champion from 1963 to 1969 and famous for his defence. He stopped his opponent’s plans before they started and rarely left weaknesses.',
    openings: ['Caro–Kann Defence', 'Nimzo–Indian Defence', 'French Defence'],
    style: ['Prophylaxis', 'Defence', 'Positional'],
    strength: 2580,
    accent: 'linear-gradient(140deg, #445c80, #182130)',
    lines: [
      'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7',
      'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Be2 Nf6 O-O Bb4',
      'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3 bxc3 Ne7 Qg4 O-O',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 Ngf6',
    ],
  },
  {
    id: 'karpov',
    name: 'Anatoly Karpov',
    signature: 'The Positional Master',
    years: 'born 1951',
    country: 'Soviet Union / Russia',
    title: '12th World Champion, 1975–1985',
    blurb:
      'World champion from 1975 to 1985. He improved his pieces slowly, took small advantages and pressed for many moves.',
    openings: ['Caro–Kann Defence', 'Ruy Lopez', 'Sicilian Defence'],
    style: ['Positional', 'Endgames', 'Prophylaxis'],
    strength: 2600,
    accent: 'linear-gradient(140deg, #5a4b7a, #1e1a2b)',
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d6 h3 Na5 Bc2 c5 d4 Qc7',
      'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5',
      'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 Ngf6',
    ],
  },
  {
    id: 'kasparov',
    name: 'Garry Kasparov',
    signature: 'The Beast of Baku',
    years: 'born 1963',
    country: 'Soviet Union / Russia',
    title: '13th World Champion, 1985–2000',
    blurb:
      'World champion from 1985 to 2000. He played sharp, dynamic chess, used deep opening preparation and held the top rating for many years.',
    openings: ['Najdorf Sicilian', "King's Indian Defence", 'Semi–Slav Defence'],
    style: ['Dynamic', 'Aggressive', 'Preparation'],
    strength: 2600,
    accent: 'linear-gradient(140deg, #7a4a36, #2c1a12)',
    lines: [
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7',
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7',
      'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nb5 d6 c4 Nf6 N1c3 a6 Na3 d5',
      'd4 d5 c4 e6 Nc3 c6 Nf3 Nf6 Bg5 h6 Bh4 dxc4 e4 g5 Bg3 b5',
    ],
  },
  {
    id: 'marshall',
    name: 'Frank Marshall',
    signature: 'The Marshall Attack',
    years: '1877–1944',
    country: 'United States',
    title: 'US Champion, 1909–1936',
    blurb:
      'US champion for 27 years and one of the strongest players of his era. He loved open positions, gambits and attacks, and gave his name to the Marshall Attack in the Ruy Lopez.',
    openings: ['Marshall Attack', 'Evans Gambit', "Queen's Gambit Declined"],
    style: ['Attacking', 'Gambits', 'Tactics'],
    strength: 2500,
    accent: 'linear-gradient(140deg, #7a5a2e, #2c2010)',
    lines: [
      'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d6 cxd4 Bb6',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3 dxc4 Bxc4',
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5 exd5 Nxd5 Nxe5 Nxe5 Rxe5 c6 d4 Bd6',
    ],
  },
  {
    id: 'morphy',
    name: 'Paul Morphy',
    signature: 'The Pride of New Orleans',
    years: '1837–1884',
    country: 'United States',
    title: "Unofficial world's best player, 1850s",
    blurb:
      'An American lawyer who dominated the strongest players of his day in the late 1850s. He favoured open games, fast development and direct attacks on the king.',
    openings: ['Evans Gambit', 'Italian Game', 'Two Knights Defence'],
    style: ['Open games', 'Rapid development', 'Attacking'],
    strength: 2550,
    accent: 'linear-gradient(140deg, #6a5a8a, #221d2e)',
    lines: [
      'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d6 cxd4 Bb6',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5 c6 dxc6 bxc6 Be2 h6',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 O-O Nxe4 Re1 d5 Bxd5 Qxd5 Nc3 Qa5',
    ],
  },
  {
    id: 'polgar',
    name: 'Judit Polgar',
    signature: 'The Queen of Attack',
    years: 'born 1976',
    country: 'Hungary',
    title: 'Grandmaster at 15; first woman in the world top 10',
    blurb:
      'A Hungarian grandmaster who beat many of the world’s top players. She became a grandmaster at 15 and was the first woman to reach the top 10 of the world ranking.',
    openings: ['Sicilian Defence', 'Najdorf Sicilian', "King's Indian Defence"],
    style: ['Attacking', 'Tactics', 'Fighting'],
    strength: 2560,
    accent: 'linear-gradient(140deg, #6e3f6a, #27172a)',
    lines: [
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7',
      'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7',
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7',
    ],
  },
  {
    id: 'capablanca',
    name: 'Jose Raul Capablanca',
    signature: 'The Chess Machine',
    years: '1888–1942',
    country: 'Cuba',
    title: '3rd World Champion, 1921–1927',
    blurb:
      'World champion from 1921 to 1927 and famous for simple, clear play. He traded pieces when it helped and was very strong in endgames.',
    openings: ['Ruy Lopez', "Queen's Gambit Declined", 'Exchange Ruy Lopez'],
    style: ['Endgame mastery', 'Simple play', 'Positional'],
    strength: 2600,
    accent: 'linear-gradient(140deg, #3d6a6a, #142626)',
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 d4 exd4 Qxd4 Qxd4 Nxd4',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3 dxc4 Bxc4 Nd5',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7',
    ],
  },
  {
    id: 'smirnov',
    name: 'Igor Smirnov',
    signature: 'The Practical Coach',
    years: 'born 1987',
    country: 'Ukraine',
    title: 'Grandmaster (2008); founder of Remote Chess Academy',
    blurb:
      'A Ukrainian grandmaster and chess coach. He reached a peak FIDE rating of 2505 and founded Remote Chess Academy, which teaches practical plans and clear thinking.',
    openings: ['Ruy Lopez', 'Nimzo–Indian Defence', 'Caro–Kann Defence'],
    style: ['Positional', 'Clear plans', 'Coach'],
    strength: 2450,
    accent: 'linear-gradient(140deg, #38658a, #13202e)',
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4 Qc7',
      'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7',
      'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 Ngf6',
    ],
  },
  {
    id: 'kann',
    name: 'Marcus Kann',
    signature: 'The Caro–Kann Co-Namesake',
    years: '1820–1886',
    country: 'Austria',
    title: 'Co-namesake of the Caro–Kann Defence',
    blurb:
      'An Austrian master remembered for the Caro–Kann Defence (1.e4 c6). He beat Jacques Mieses with it in 1885, and Horatio Caro later published the analysis.',
    openings: ['Caro–Kann Defence', 'Giuoco Piano', 'Ruy Lopez'],
    style: ['Solid', 'Classical', 'Caro–Kann'],
    strength: 2200,
    accent: 'linear-gradient(140deg, #5c4c3a, #1e1913)',
    lines: [
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 Ngf6',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 Nf3 Nd7 h4 h6 h5 Bh7 Bd3 Bxd3 Qxd3 e6',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4 Nc3 Nxe4 O-O Bxc3 d5',
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5 exd5 Nxd5 Nxe5 Nxe5 Rxe5 c6 d4 Bd6',
    ],
  },
  {
    id: 'napoleon',
    name: 'Napoleon Bonaparte',
    signature: 'The Emperor Who Loved Chess',
    years: '1769–1821',
    country: 'France',
    title: 'Emperor of France; amateur player',
    blurb:
      'Napoleon loved chess but was described by people who knew him as a weak player. The Napoleon Opening (1.e4 e5 2.Qf3) is named after him, and stories say he played it against the fake Turk automaton in 1809.',
    openings: ['Napoleon Opening', "King's Gambit", 'Giuoco Piano'],
    style: ['Romantic', 'Quick attacks', 'Beginner'],
    strength: 900,
    accent: 'linear-gradient(140deg, #7a3e3e, #2c1414)',
    lines: [
      'e4 e5 Qf3 Nc6 Bc4 Nf6 Qb3 d6 Nf3 Be7',
      'e4 e5 Qf3 Nc6 Bc4 Bc5 Qg3 Nf6 d3 d6',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4',
      'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6 d4 d6 Nd3 Nxe4 Bxf4',
    ],
  },
  {
    id: 'alekhine',
    name: 'Alexander Alekhine',
    signature: 'The Combinational Genius',
    years: '1892–1946',
    country: 'Russia / France',
    title: '4th World Champion, 1927–1935 and 1937–1946',
    blurb:
      'A world champion known for complex attacks and deep combinations. He also gave his name to a defence to 1.e4: 1...Nf6.',
    openings: ["Alekhine's Defence", 'Ruy Lopez', "Queen's Gambit Declined"],
    style: ['Combinations', 'Dynamic', 'Attacking'],
    strength: 2600,
    accent: 'linear-gradient(140deg, #425a70, #17212a)',
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4 Qc7',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7',
      'e4 Nf6 e5 Nd5 d4 d6 Nf3 dxe5 Nxe5 c6',
      'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6',
    ],
  },
  {
    id: 'lasker',
    name: 'Emanuel Lasker',
    signature: 'The Practical Fighter',
    years: '1868–1941',
    country: 'Germany',
    title: '2nd World Champion, 1894–1921',
    blurb:
      'The second world champion held the title for 27 years, the longest reign in chess history. He adapted his play to each opponent and fought hard in difficult positions.',
    openings: ['Ruy Lopez Exchange', "Queen's Gambit Declined", 'Slav Defence'],
    style: ['Practical', 'Adaptable', 'Fighting'],
    strength: 2580,
    accent: 'linear-gradient(140deg, #5e5a3a, #201f13)',
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 d4 exd4 Qxd4 Qxd4 Nxd4',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 Ne4 Bxe7 Qxe7',
      'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O Nbd7',
    ],
  },
  {
    id: 'botvinnik',
    name: 'Mikhail Botvinnik',
    signature: 'The Patriarch',
    years: '1911–1995',
    country: 'Soviet Union (Russia)',
    title: '6th World Champion (1948–1957, 1958–1960, 1961–1963)',
    blurb:
      'World champion in three periods and a trained engineer. He prepared openings in great detail and played with clear positional plans.',
    openings: ['Semi–Slav Defence', 'Caro–Kann Defence', "King's Indian Defence"],
    style: ['Positional', 'Preparation', 'Endgames'],
    strength: 2580,
    accent: 'linear-gradient(140deg, #4a5a66, #191f23)',
    lines: [
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7',
      'd4 d5 c4 e6 Nc3 Nf6 Nf3 c6 Bg5 dxc4 e4 b5 e5 h6 Bh4 g5 Nxg5 hxg5 Bxg5 Nbd7',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 Ngf6',
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7',
    ],
  },
  {
    id: 'steinitz',
    name: 'Wilhelm Steinitz',
    signature: 'The Father of Modern Chess',
    years: '1836–1900',
    country: 'Austria-Hungary / United States',
    title: '1st World Champion, 1886–1894',
    blurb:
      'The first official world champion. He argued that a player should collect small advantages and avoid weaknesses, and he defended stubbornly.',
    openings: ['Ruy Lopez', "Queen's Gambit Declined", 'Steinitz Defence'],
    style: ['Positional', 'Defence', 'Prophylaxis'],
    strength: 2550,
    accent: 'linear-gradient(140deg, #5a4f6a, #1e1b24)',
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 d6 d4 Bd7 Nc3 Nf6 O-O Be7',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3 dxc4 Bxc4',
      'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8 Kxd8',
    ],
  },
  {
    id: 'smyslov',
    name: 'Vasily Smyslov',
    signature: 'The Harmonious Master',
    years: '1921–2010',
    country: 'Soviet Union (Russia)',
    title: '7th World Champion, 1957–1958',
    blurb:
      'World champion from 1957 to 1958. He played with a natural sense of harmony, had fine endgame technique and also trained as an opera singer.',
    openings: ['Ruy Lopez', "Queen's Indian Defence", 'Sicilian Defence'],
    style: ['Harmony', 'Endgames', 'Positional'],
    strength: 2580,
    accent: 'linear-gradient(140deg, #3f5e5a, #16211f)',
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 h6 d4 Re8 Nbd2 Bf8',
      'd4 Nf6 Nf3 e6 c4 b6 g3 Bb7 Bg2 Be7 O-O O-O Nc3 Ne4 Qc2 Nxc3 Qxc3',
      'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 d6 Be2 e5 Nb3 Be7 O-O O-O',
    ],
  },
  {
    id: 'spassky',
    name: 'Boris Spassky',
    signature: 'The Universal Player',
    years: 'born 1937',
    country: 'Soviet Union / Russia',
    title: '10th World Champion, 1969–1972',
    blurb:
      'World champion from 1969 to 1972. He played many styles well, from sharp attacks to quiet positional games, and was known for his sportsmanship.',
    openings: ['Ruy Lopez', "Queen's Gambit Declined", 'Sicilian Defence'],
    style: ['Universal', 'Dynamic', 'Endgames'],
    strength: 2580,
    accent: 'linear-gradient(140deg, #4b5a7a, #191e2c)',
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d6 h3 Na5 Bc2 c5 d4 Qc7',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7',
      'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Be2 Nf6 O-O Bb4',
      'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7',
    ],
  },
  {
    id: 'timman',
    name: 'Jan Timman',
    signature: 'The Dutch Master',
    years: 'born 1951',
    country: 'Netherlands',
    title: 'Grandmaster; FIDE World Championship finalist, 1993',
    blurb:
      'A Dutch grandmaster and one of the leading players from the 1970s to the 1990s. He played the FIDE World Championship final in 1993 and is also known as a chess writer and study composer.',
    openings: ['Ruy Lopez', 'Sicilian Defence', 'Nimzo–Indian Defence'],
    style: ['Attacking', 'Endgames', 'Creative'],
    strength: 2520,
    accent: 'linear-gradient(140deg, #7a5a3f, #2c2016)',
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d6 h3 Na5 Bc2 c5 d4 Qc7',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7',
      'd4 d5 c4 e6 Nc3 Nf6 Nf3 c6 e3 Nbd7 Bd3 dxc4 Bxc4 b5 Bd3 a6',
      'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7',
    ],
  },
];

export function getLegend(id: string | null | undefined): LegendBot | null {
  if (!id) return null;
  if (id === COACH_FEN.id) return COACH_FEN;
  return LEGENDS.find((legend) => legend.id === id) ?? null;
}

function searchKey(text: string): string {
  return text.toLowerCase().replace(/[\u2010-\u2015-]+/g, ' ');
}

export function searchLegends(query: string): LegendBot[] {
  const q = searchKey(query.trim());
  if (!q) return LEGENDS;
  return LEGENDS.filter((legend) =>
    searchKey(
      [legend.name, legend.signature, legend.country, legend.title, legend.blurb, legend.openings.join(' '), legend.style.join(' ')].join(' '),
    ).includes(q),
  );
}
