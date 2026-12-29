export type HistoricalResult = '1-0' | '0-1' | '1/2-1/2';

export interface HistoricalGame {
  id: string;
  title: string;
  white: string;
  black: string;
  year: number;
  event: string;
  result: HistoricalResult;
  eco: string;
  opening: string;
  /** One sentence about why the game is famous. */
  note: string;
  /** The move or line that made the game famous. */
  keyMove: string;
  /** Moves in SAN from the standard starting position. */
  moves: string[];
}

export const HISTORICAL_GAMES: HistoricalGame[] = [
  {
    id: 'tal-koblents-1961',
    title: 'Tal vs Koblents, 1961',
    white: 'Mikhail Tal',
    black: 'Alexander Koblents',
    year: 1961,
    event: 'Riga, training game',
    result: '1-0',
    eco: 'B99',
    opening: 'Sicilian Defense: Najdorf Variation',
    note: 'A famous attacking game by Tal. He gives up a knight on e6, then opens the h-file and hunts the black king across the board.',
    keyMove: '15. Nxe6 fxe6 16. Bh5+! g6 17. Bxg6+!',
    moves: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Bg5', 'e6', 'f4', 'Be7',
      'Qf3', 'Qc7', 'O-O-O', 'Nbd7', 'Be2', 'h6', 'Bh4', 'b5', 'e5', 'Bb7', 'exf6', 'Bxf3', 'Bxf3', 'd5',
      'Nxe6', 'fxe6', 'Bh5+', 'g6', 'Bxg6+', 'Kf8', 'fxe7+', 'Kg7', 'Bg3', 'Nf6', 'Rhe1', 'b4', 'Rxe6',
      'bxc3', 'f5', 'Qb7', 'b3', 'Qd7', 'Be5', 'Qxe6', 'fxe6', 'Kxg6', 'Rf1', 'Nh7', 'Bxh8', 'Rxh8',
      'Rf8', 'Rxf8', 'exf8=Q', 'Nxf8', 'e7', 'Kf7', 'exf8=Q+', 'Kxf8', 'Kd1',
    ],
  },
  {
    id: 'gold-coins-1912',
    title: 'The Gold Coins Game',
    white: 'Stepan Levitsky',
    black: 'Frank Marshall',
    year: 1912,
    event: 'Breslau',
    result: '0-1',
    eco: 'C10',
    opening: 'French Defense',
    note: 'Marshall plays 23...Qg3!! and offers his queen in three ways. Every capture loses, and legend says spectators threw gold coins on the board.',
    keyMove: '23... Qg3!!',
    moves: [
      'd4', 'e6', 'e4', 'd5', 'Nc3', 'c5', 'Nf3', 'Nc6', 'exd5', 'exd5', 'Be2', 'Nf6', 'O-O', 'Be7',
      'Bg5', 'O-O', 'dxc5', 'Be6', 'Nd4', 'Bxc5', 'Nxe6', 'fxe6', 'Bg4', 'Qd6', 'Bh3', 'Rae8', 'Qd2',
      'Bb4', 'Bxf6', 'Rxf6', 'Rad1', 'Qc5', 'Qe2', 'Bxc3', 'bxc3', 'Qxc3', 'Rxd5', 'Nd4', 'Qh5', 'Ref8',
      'Re5', 'Rh6', 'Qg5', 'Rxh3', 'Rc5', 'Qg3',
    ],
  },
  {
    id: 'opera-game-1858',
    title: 'The Opera Game',
    white: 'Paul Morphy',
    black: 'Duke Karl & Count Isouard',
    year: 1858,
    event: 'Paris Opera House',
    result: '1-0',
    eco: 'C41',
    opening: 'Philidor Defense',
    note: 'Morphy shows how fast development and open lines win. He sacrifices his queen on move 16 and mates with 17.Rd8#.',
    keyMove: '16. Qb8+!! Nxb8 17. Rd8#',
    moves: [
      'e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4', 'dxe5', 'Bxf3', 'Qxf3', 'dxe5', 'Bc4', 'Nf6', 'Qb3', 'Qe7',
      'Nc3', 'c6', 'Bg5', 'b5', 'Nxb5', 'cxb5', 'Bxb5+', 'Nbd7', 'O-O-O', 'Rd8', 'Rxd7', 'Rxd7', 'Rd1',
      'Qe6', 'Bxd7+', 'Nxd7', 'Qb8+', 'Nxb8', 'Rd8#',
    ],
  },
  {
    id: 'fatal-attraction-1912',
    title: 'Fatal Attraction',
    white: 'Edward Lasker',
    black: 'George Alan Thomas',
    year: 1912,
    event: 'London',
    result: '1-0',
    eco: 'A84',
    opening: 'Dutch Defense',
    note: 'Lasker gives his queen with 11.Qxh7+!! and hunts the black king across the board. Every black move is forced, and 18.Kd2# ends the chase.',
    keyMove: '11. Qxh7+!!',
    moves: [
      'd4', 'e6', 'Nf3', 'f5', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'Bxf6', 'Bxf6', 'e4', 'fxe4', 'Nxe4', 'b6',
      'Ne5', 'O-O', 'Bd3', 'Bb7', 'Qh5', 'Qe7', 'Qxh7+', 'Kxh7', 'Nxf6+', 'Kh6', 'Neg4+', 'Kg5', 'h4+',
      'Kf4', 'g3+', 'Kf3', 'Be2+', 'Kg2', 'Rh2+', 'Kg1', 'Kd2#',
    ],
  },
  {
    id: 'nezhmetdinov-chernikov-1962',
    title: "Nezhmetdinov's Immortal Game",
    white: 'Rashid Nezhmetdinov',
    black: 'Oleg Chernikov',
    year: 1962,
    event: 'Rostov-on-Don, Chigorin Team Cup',
    result: '1-0',
    eco: 'B35',
    opening: 'Sicilian Defense: Accelerated Dragon',
    note: 'Nezhmetdinov gives his queen on move 12 for a bishop and a knight, then gets a lasting attack from his active pieces.',
    keyMove: '12. Qxf6!!',
    moves: [
      'e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'g6', 'Nc3', 'Bg7', 'Be3', 'Nf6', 'Bc4', 'O-O',
      'Bb3', 'Ng4', 'Qxg4', 'Nxd4', 'Qh4', 'Qa5', 'O-O', 'Bf6', 'Qxf6', 'Ne2+', 'Nxe2', 'exf6', 'Nc3',
      'Re8', 'Nd5', 'Re6', 'Bd4', 'Kg7', 'Rad1', 'd6', 'Rd3', 'Bd7', 'Rf3', 'Bb5', 'Bc3', 'Qd8', 'Nxf6',
      'Be2', 'Nxh7+', 'Kg8', 'Rh3', 'Re5', 'f4', 'Bxf1', 'Kxf1', 'Rc8', 'Bd4', 'b5', 'Ng5', 'Rc7',
      'Bxf7+', 'Rxf7', 'Rh8+', 'Kxh8', 'Nxf7+', 'Kh7', 'Nxd8', 'Rxe4', 'Nc6', 'Rxf4+', 'Ke2',
    ],
  },
  {
    id: 'steinitz-bardeleben-1895',
    title: "Steinitz's Immortal Game",
    white: 'Wilhelm Steinitz',
    black: 'Curt von Bardeleben',
    year: 1895,
    event: 'Hastings',
    result: '1-0',
    eco: 'C54',
    opening: 'Italian Game: Classical Variation',
    note: 'Steinitz puts his rook deep in black territory and builds an attack that cannot be stopped. After 25.Rxh7+ Black resigned because mate is forced, so the score stops here.',
    keyMove: '25. Rxh7+!!',
    moves: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4', 'cxd4', 'Bb4+', 'Nc3', 'd5',
      'exd5', 'Nxd5', 'O-O', 'Be6', 'Bg5', 'Be7', 'Bxd5', 'Bxd5', 'Nxd5', 'Qxd5', 'Bxe7', 'Nxe7', 'Re1',
      'f6', 'Qe2', 'Qd7', 'Rac1', 'c6', 'd5', 'cxd5', 'Nd4', 'Kf7', 'Ne6', 'Rhc8', 'Qg4', 'g6', 'Ng5+',
      'Ke8', 'Rxe7+', 'Kf8', 'Rf7+', 'Kg8', 'Rg7+', 'Kh8', 'Rxh7+',
    ],
  },
  {
    id: 'game-of-the-century-1956',
    title: 'The Game of the Century',
    white: 'Donald Byrne',
    black: 'Robert James Fischer',
    year: 1956,
    event: 'New York, Rosenwald Tournament',
    result: '0-1',
    eco: 'D92',
    opening: 'Grünfeld Defense',
    note: '13-year-old Bobby Fischer stuns Byrne with 17...Be6!!, a queen sacrifice that starts a forced king hunt and ends in mate on move 41.',
    keyMove: '17... Be6!!',
    moves: [
      'Nf3', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'd4', 'O-O', 'Bf4', 'd5', 'Qb3', 'dxc4', 'Qxc4', 'c6',
      'e4', 'Nbd7', 'Rd1', 'Nb6', 'Qc5', 'Bg4', 'Bg5', 'Na4', 'Qa3', 'Nxc3', 'bxc3', 'Nxe4', 'Bxe7',
      'Qb6', 'Bc4', 'Nxc3', 'Bc5', 'Rfe8+', 'Kf1', 'Be6', 'Bxb6', 'Bxc4+', 'Kg1', 'Ne2+', 'Kf1', 'Nxd4+',
      'Kg1', 'Ne2+', 'Kf1', 'Nc3+', 'Kg1', 'axb6', 'Qb4', 'Ra4', 'Qxb6', 'Nxd1', 'h3', 'Rxa2', 'Kh2',
      'Nxf2', 'Re1', 'Rxe1', 'Qd8+', 'Bf8', 'Nxe1', 'Bd5', 'Nf3', 'Ne4', 'Qb8', 'b5', 'h4', 'h5', 'Ne5',
      'Kg7', 'Kg1', 'Bc5+', 'Kf1', 'Ng3+', 'Ke1', 'Bb4+', 'Kd1', 'Bb3+', 'Kc1', 'Ne2+', 'Kb1', 'Nc3+',
      'Kc1', 'Rc2#',
    ],
  },
];
