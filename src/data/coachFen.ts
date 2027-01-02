import type { Color } from '../types';
import type { LegendBot } from './legends';
import { COACH_FEN_EXTRA_OPENINGS } from './coachFenExtra';

export interface CoachOpening {
  id: string;
  name: string;
  eco: string;
  /** The side Coach Fen plays in this opening. You play the other side. */
  side: Color;
  /** One-line idea shown on opening cards. */
  summary: string;
  /** Full plan shown in the coach panel. */
  plan: string;
  keyIdeas: string[];
  /** SAN lines from the starting position with branches for common replies. */
  lines: string[];
  /** Short lesson keyed by the SAN of a Coach Fen move. */
  tips: Record<string, string>;
}

export const COACH_FEN_OPENINGS: CoachOpening[] = [
  {
    id: 'sicilian',
    name: 'Sicilian Defence',
    eco: 'B20',
    side: 'b',
    summary: 'Fight for d4 with ...c5, open the c-file and create unbalanced play on the queenside.',
    plan:
      'Coach Fen answers 1.e4 with 1...c5. The Sicilian does not copy White’s centre: Black trades a wing pawn for a centre pawn, opens the c-file for the rook and creates an unbalanced game with chances for both sides. The main plans are ...d6 and ...Nf6 to develop, ...a6 to take b5 away from White’s pieces, and the breaks ...d5 or ...b5 to free the position. White often gains space with d4 and attacks on the kingside, so Black must finish development and find counterplay on the queenside before White’s attack becomes dangerous. In the Closed Sicilian, Black builds a solid setup with ...Nf6, ...d6 and ...Be7 and expands with ...f5 or ...b5.',
    keyIdeas: [
      'Fight for the d4 square at once with ...c5.',
      'Trade a wing pawn for a centre pawn after ...cxd4 and open the c-file.',
      'Develop with ...d6, ...Nf6 and ...Nc6 before choosing ...e5, ...e6 or ...d5.',
      'Use ...a6 and ...b5 for queenside space, or ...d5 to free the game.',
      'Watch White’s kingside attack and answer with counterplay on the queenside.',
    ],
    lines: [
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7',
      'e4 c5 Nc3 Nc6 Nf3 Nf6 d4 cxd4 Nxd4 e6',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5 dxe5 Nxe5 Bd7',
    ],
    tips: {
      c5: 'The Sicilian fights for d4 at once. The c-pawn opens a file for the rook and creates an unbalanced game.',
      d6: '...d6 supports the centre and prepares ...Nf6. Keep the bishop ready to develop.',
      cxd4: '...cxd4 trades a wing pawn for a centre pawn and opens the c-file for your rook.',
      Nf6: 'Develop the knight toward the centre and put pressure on the e4 pawn.',
      a6: '...a6 takes the b5 square away from White’s pieces and prepares ...e5 or ...b5.',
      e5: '...e5 gains space in the centre and kicks the knight away from d4.',
      Nc6: 'Develop a piece and add pressure to the d4 square.',
      e6: '...e6 builds a solid centre and prepares to develop the dark-squared bishop.',
      Be6: 'Develop the bishop to an active square and support the centre.',
      Be7: 'Develop the bishop and prepare to castle short.',
      'O-O': 'Castle short. The king moves away from the centre, and the rook joins the game.',
      Nbd7: 'Bring the last minor piece into play and support the centre.',
      Qc7: 'Move the queen to c7 to support ...b5 or ...d5 and to connect the heavy pieces on the queenside.',
      dxe5: 'Exchange in the centre and open lines for the pieces.',
      Nd5: 'Centralise the knight and block the e-pawn.',
      Nb6: 'Move the knight out of the way and keep the centre under control.',
      Bd7: 'Develop the bishop and connect the rooks.',
    },
  },
  {
    id: 'french',
    name: 'French Defence',
    eco: 'C00',
    side: 'b',
    summary: 'Build a solid pawn chain, hit d4 with ...c5 and solve the light-squared bishop.',
    plan:
      'Coach Fen meets 1.e4 with 1...e6 and 2...d5. The pawn chain on e6 and d5 is strong, but the light-squared bishop needs a plan. In the Advance, Black attacks the base of White’s centre on d4 with ...c5 and ...Nc6; ...Qb6 supports the c5 pawn and attacks b2, while ...Bd7 prepares ...cxd4 and ...Nxd4. In the Winawer, ...Bb4 and ...Bxc3+ give White doubled c-pawns; ...b6 with ...Ba6, or the ...Bd7–...Bb5 move, frees the light-squared bishop and a knight on a6 can reroute to c6 through b8. In the Tarrasch, ...c5 meets 3.Nd2 and the isolated pawn gives Black active piece play. In the Exchange, ...Bd6 develops the dark-squared bishop at once and ...O-O follows. Castle short in most lines, or castle long for a kingside pawn storm. If pieces are traded, watch the light-squared bishop: it can become a passive piece.',
    keyIdeas: [
      'Support the centre with ...d5 and ...e6, and keep the pawn chain flexible.',
      'Attack the base on d4 with ...c5 and ...Nc6; ...Qb6 supports c5 and hits b2.',
      'Winawer: meet 3.Nc3 with ...Bb4 and trade on c3 to give White doubled c-pawns.',
      'Tarrasch: answer 3.Nd2 with ...c5. The isolated pawn gives active piece play.',
      'Free the light-squared bishop with ...b6 and ...Ba6, or ...Bd7–...Bb5. Play ...Bd6 in the Exchange.',
      'Castle short for safety, or castle long for a kingside pawn storm with ...Qb6, ...Bb7 and ...f6.',
    ],
    lines: [
      'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Qg4 O-O',
      'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Nf3 b6 Bd3 Ba6 Bxa6 Nxa6',
      'e4 e6 d4 d5 Nd2 c5 Ngf3 Nc6 c3 Nf6 Bd3 Bd6 O-O O-O Re1 Qc7',
      'e4 e6 d4 d5 Nd2 c5 exd5 Qxd5 Ngf3 cxd4 Bc4 Qd6 O-O Nf6 Nb3 Nc6',
      'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Bd7 Be2 Nge7 O-O Qb6 Nbd2 cxd4 cxd4 Nf5',
      'e4 e6 d4 d5 exd5 exd5 Nc3 Nf6 Bg5 Be7 Bd3 O-O Nge2 Re8',
      'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O Re1 Re8',
    ],
    tips: {
      e6: '...e6 is the French move. It supports ...d5 and builds a solid pawn chain.',
      d5: '...d5 takes space in the centre and challenges the e4 pawn.',
      exd5: 'Recapture on d5 and keep the centre balanced. Develop the dark-squared bishop with ...Bd6 next.',
      Nf6: 'Develop the knight and challenge the e4 pawn.',
      Bb4: '...Bb4 pins the knight on c3 to the king. In the Winawer this is the standard reply to 3.Nc3.',
      c5: '...c5 is the main pawn break. It attacks the base of White’s centre on d4 and answers the Tarrasch and the Advance.',
      'Bxc3+': 'Trade the bishop for the knight and give White doubled c-pawns. Use the dark squares and active pieces.',
      Ne7: 'Move the knight toward c6 or f5 and prepare to castle.',
      'O-O': 'Castle short. The king moves away from the centre, and the rook joins the game.',
      b6: '...b6 prepares ...Ba6 to trade the light-squared bishop, the main Winawer bishop solution.',
      Ba6: '...Ba6 offers the trade of the light-squared bishop and frees the rest of the position.',
      Nxa6: 'Recapture on a6 and reroute the knight toward c6 (Na6–Nb8–Nc6).',
      Nc6: 'Add pressure to d4 and develop another piece.',
      Be7: '...Be7 breaks the pin from Bg5 and prepares to castle short.',
      Bd6: '...Bd6 develops the dark-squared bishop to an active square, a first priority in the Exchange French.',
      Qc7: 'Place the queen on c7 and support ...cxd4 ideas in the centre.',
      Qxd5: '...Qxd5 recaptures in the Tarrasch Open. The isolated pawn gives Black active piece play.',
      Qd6: '...Qd6 places the queen on a safe square and defends the pawn on d4.',
      Nf5: '...Nf5 puts the knight on an active square and adds pressure to d4.',
      Bd7: 'Develop the bishop to d7 and prepare ...Bb5 to trade or activate the light-squared bishop.',
      Nge7: 'Knight to e7 on its way to f5 or g6. It also frees the light-squared bishop’s path.',
      Qb6: 'The queen supports the pawn on c5 and attacks b2. The c5 pawn blocks the diagonal to d4, so pressure on d4 comes from the pawn and the knight on c6.',
      cxd4: 'Trade on d4 and open lines for the active pieces.',
      Re8: '...Re8 contests the open e-file and finishes development.',
    },
  },
  {
    id: 'french-classical',
    name: 'French Defence: Classical',
    eco: 'C11',
    side: 'b',
    summary: 'Meet 3.Nc3 with ...Nf6 and ...Be7, or strike at once with the Burn move ...dxe4.',
    plan:
      'Coach Fen answers 1.e4 e6 2.d4 d5 with ...Nf6 after 3.Nc3. In the Classical, ...Be7 breaks the pin on the knight and ...c5 hits the base of White’s centre; ...Nc6 and ...O-O finish development before the centre opens. The Burn move ...dxe4 strikes at once; after ...Be7, ...Bxf6 and ...gxf6, Black has the bishop pair and a half-open g-file, but doubled f-pawns to look after. If White plays e5, use ...Nfd7 and ...c5, then ...Qb6 to hit b2 while ...c5 holds the centre. The light-squared bishop can still be a problem, so develop it before ...e6 locks it in or trade it with ...b6 and ...Ba6. Castle short in most games and watch for knight against bad bishop endgames.',
    keyIdeas: [
      'Answer 3.Nc3 with ...Nf6 and challenge e4 with ...dxe4 at the right time.',
      'After Bg5, break the pin with ...Be7 or play the Burn move ...dxe4.',
      'Recapture on f6 with the g-pawn to open the g-file and keep the bishop pair.',
      'Meet e5 with ...Nfd7 and ...c5 to attack the base on d4.',
      'Use ...c5 and ...Nc6 to pressure d4, and ...Qb6 to attack b2 and support c5.',
      'Find a good square or trade the light-squared bishop before it becomes passive.',
    ],
    lines: [
      'e4 e6 d4 d5 Nc3 Nf6 Bg5 dxe4 Nxe4 Be7 Bxf6 gxf6 Nf3 O-O',
      'e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 f4 c5 Nf3 Nc6 Be2 Be7 O-O O-O Kh1 Qb6',
    ],
    tips: {
      e6: '...e6 is the French move. It supports ...d5 and builds a solid pawn chain.',
      d5: '...d5 takes space in the centre and challenges the e4 pawn.',
      Nf6: 'Develop the knight and challenge the e4 pawn. Against 3.Nc3 this enters the Classical French.',
      dxe4: 'The Burn move. Strike at e4 at once and avoid a slow manoeuvre battle.',
      Be7: '...Be7 breaks the pin from Bg5 and prepares to castle short.',
      gxf6: '...gxf6 opens the g-file and keeps the bishop pair, but gives Black doubled f-pawns to attack.',
      'O-O': 'Castle short. The king moves away from the centre, and the rook joins the game.',
      Nfd7: 'Knight to d7 supports ...c5 and keeps the centre covered.',
      c5: '...c5 is the main pawn break. It attacks the base of White’s centre on d4.',
      Nc6: 'Add pressure to d4 and develop another piece.',
      Qb6: 'The queen attacks b2. The c5 pawn blocks the diagonal to d4, so pressure on d4 comes from the pawn and the knight on c6.',
    },
  },
  {
    id: 'dutch-stonewall',
    name: 'Dutch Stonewall',
    eco: 'A90',
    side: 'b',
    summary: 'Lock the d5–e6–f5 wall, put a knight on e4 and build a kingside attack.',
    plan:
      'Coach Fen meets 1.d4 with ...e6 and ...f5, then ...d5. The wall d5–e6–f5 stops White’s centre and takes space, but it also locks in the light-squared bishop and weakens e4. The main plan is ...Ne4: a knight on e4 is hard to remove and supports play on the kingside. Against the London, ...Bd6 challenges the bishop on f4 at once; against a fianchetto, ...Bd6 eyes h2 and ...c5 hits d4. The light-squared bishop can reroute with ...Bd7–...Be8–...Bh5, and the queen moves to e8 or e7 to support the attack. Castle short, then choose between ...c5 on the queenside, ...g5–...g4 on the kingside, or ...b6 and ...Bb7 to develop the last bishop.',
    keyIdeas: [
      'Build the wall with ...e6, ...f5 and ...d5.',
      'Put a knight on the strong e4 outpost.',
      'Against the London, play ...Bd6 to challenge Bf4 at once.',
      'Reroute the light-squared bishop with ...Bd7–...Be8–...Bh5.',
      'Move the queen with ...Qe8 or ...Qe7 and castle short.',
      'Look for ...c5 on the queenside and ...g5–...g4 on the kingside.',
    ],
    lines: [
      'd4 e6 Bf4 f5 e3 Nf6 Nf3 d5 Bg3 Bd6 Nbd2 O-O c3 c5 Bd3 Qe8 O-O Ne4',
      'd4 e6 c4 f5 Nc3 Nf6 g3 d5 Bg2 Bd6 Nf3 O-O O-O c6 Bf4 Bd7 Ne5 Be8 Bg5 Bh5',
      'd4 e6 Nf3 f5 g3 Nf6 Bg2 d5 O-O Bd6 c4 c6 b3 O-O Bb2 Qe8 Nbd2 Nbd7 Ne5 Ne4',
    ],
    tips: {
      e6: '...e6 prepares ...d5 and ...f5 for the Stonewall wall.',
      f5: '...f5 takes space and starts the d5–e6–f5 wall.',
      d5: '...d5 locks the Stonewall centre and stops White’s pawn breaks.',
      Nf6: 'Develop the knight and get ready to jump to e4.',
      Bd6: '...Bd6 challenges White’s dark-squared bishop. Against the London, it attacks Bf4 at once.',
      'O-O': 'Castle short. The king moves away from the centre, and the rook joins the game.',
      c6: '...c6 supports d5 and gives the queen or the bishop extra squares.',
      c5: '...c5 hits d4 and gains queenside space.',
      Qe8: '...Qe8 reroutes the queen toward h5 or the kingside attack.',
      Nbd7: 'Develop the knight toward b6, c5 or e5.',
      Ne4: 'Ne4 is the main Black Stonewall plan. The knight is strong on e4 and hard to attack.',
      Bd7: 'Start the light-squared bishop manoeuvre: ...Bd7–...Be8–...Bh5.',
      Be8: '...Be8 continues the bishop manoeuvre toward h5.',
      Bh5: '...Bh5 puts the bishop on its best diagonal and finishes the manoeuvre.',
    },
  },
  {
    id: 'caro-kann',
    name: 'Caro–Kann Defence',
    eco: 'B10',
    side: 'b',
    summary: 'Build a solid centre and develop the light-squared bishop before ...e6 closes the pawn chain.',
    plan:
      'Coach Fen answers 1.e4 with 1...c6 and 2...d5. Black supports the centre with pawns and develops the light-squared bishop to f5 or g4 before playing ...e6. In the Classical, ...Bf5, ...e6 and ...Nd7 give a solid setup; White gains space with e5 and the bishop goes to g6 or h7. In the Advance, meet e5 with ...Bf5 and ...c5 to hit d4. In the Exchange, ...Nc6 and ...Nf6 develop quickly and ...Bg4 attacks the queen on d1. The main plan is ...c5 to pressure d4, with ...Qb6 hitting b2; the c5 pawn blocks the diagonal to d4, so pressure on d4 comes from the pawn and the knight on c6. Black can castle short or long and reroute the knight with ...Nge7–...Ng6 or ...Nf5.',
    keyIdeas: [
      'Support ...d5 with ...c6 and keep the pawn chain solid.',
      'Develop the bishop to f5 or g4 before ...e6 closes it in.',
      'Attack d4 with ...c5 and ...Nc6; ...Qb6 hits b2 while ...c5 blocks the bishop’s diagonal.',
      'Castle short or long and reroute the kingside knight through e7 to f5 or g6.',
      'Use ...Bg4 in the Exchange to attack the queen and fight for the centre.',
    ],
    lines: [
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 Ngf6',
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 Qb6 b3 Nc6',
      'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4',
      'e4 c6 d4 d5 Nd2 dxe4 Nxe4 Bf5 Nf3 e6 c3 Nd7 Bc4 Ngf6',
    ],
    tips: {
      c6: '...c6 prepares ...d5 while keeping the pawn chain solid.',
      d5: '...d5 challenges the centre at once.',
      dxe4: 'Trade in the centre and open the d-file for the pieces.',
      Bf5: 'Develop the light-squared bishop outside the pawn chain before playing ...e6.',
      Bg6: 'Retreat the bishop to g6 where it stays active and safe.',
      Nd7: 'Develop the knight on d7 and prepare ...Ngf6.',
      Ngf6: 'Bring the other knight out and contest the centre.',
      h6: '...h6 gives the bishop on f5 a retreat on h7 and stops Ng5 or Bg5 ideas.',
      Bh7: 'Retreat the bishop to h7 where it stays safe and keeps an eye on the long diagonal.',
      Bxd3: 'Trade the bishop for White’s bishop on d3 and activate the queen after Qxd3.',
      cxd5: 'Recapture on d5 and open the c-file for the rook in the Exchange Caro-Kann.',
      e6: '...e6 supports d5 and opens the path for the dark-squared bishop.',
      c5: '...c5 strikes at d4 and gains space on the queenside.',
      Qb6: 'The queen attacks b2. The c5 pawn blocks the diagonal to d4, so use ...Nc6 and ...c5 for pressure on d4.',
      Nc6: 'Develop the knight and add pressure to d4.',
      Bg4: 'Develop the bishop to g4 and attack the queen on d1.',
    },
  },
  {
    id: 'kings-indian',
    name: "King's Indian Defence",
    eco: 'E60',
    side: 'b',
    summary: 'Let White take the centre, then hit it with ...e5 and build a kingside attack.',
    plan:
      'Coach Fen meets 1.d4 with ...Nf6 and ...g6, then fianchettoes the bishop on g7 and castles short. Black lets White build a large centre with c4, Nc3 and e4, then attacks it with ...d6 and ...e5. The bishop on g7 pressures d4 and supports the counterplay. The typical plans are ...f5 to open the f-file, ...Nh5 or ...Ne8 to bring the knight toward the kingside, ...h6 and ...g5 to gain space, and ...a5 or ...c6 on the queenside. If White closes the centre with d5, Black looks for ...f5 or ...c6 to open lines. If White plays on the queenside, Black must attack quickly on the kingside before White breaks through.',
    keyIdeas: [
      'Fianchetto the dark-squared bishop on g7 and pressure d4.',
      'Castle short early, then strike at the centre with ...e5.',
      'Choose ...c5 or ...e5 to challenge White’s pawn chain.',
      'Build a kingside attack with ...f5, ...Nh5, ...h6 and ...g5.',
      'Use ...a5 or ...c6 for queenside space and keep the bishop on g7 active.',
    ],
    lines: [
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7',
      'd4 Nf6 c4 g6 Nf3 Bg7 g3 O-O Bg2 d6 O-O Nbd7 Nc3 e5',
    ],
    tips: {
      Nf6: 'Control the centre from a distance and prepare ...g6.',
      g6: 'Prepare to fianchetto the bishop on g7.',
      Bg7: 'The bishop on g7 controls the long diagonal and supports ...e5.',
      d6: '...d6 supports ...e5 and keeps the centre flexible.',
      'O-O': 'Castle short and prepare the pawn break ...e5.',
      e5: '...e5 is the King’s Indian break. It hits d4 and frees the bishop on g7.',
      Nc6: 'Develop the knight and add pressure to d4.',
      Ne7: 'Knight to e7 supports ...f5 and keeps the centre covered.',
      Nbd7: 'Develop the knight toward b6 or c5 and support ...e5.',
    },
  },
  {
    id: 'nimzo-indian',
    name: 'Nimzo–Indian Defence',
    eco: 'E20',
    side: 'b',
    summary: 'Pin the knight with ...Bb4, fight for e4 and give White doubled pawns at the right time.',
    plan:
      'Coach Fen answers 1.d4 Nf6 and 2.c4 with ...e6 and ...Bb4. The pin on c3 fights for control of e4 without taking space with pawns. Black castles short, then chooses ...d5 to hit the centre or ...c5 to gain queenside space and pressure d4. The bishop can trade on c3 at the right moment to give White doubled c-pawns and give Black the bishop pair. If White plays Qc2 or a3, Black develops the other bishop with ...b6 and ...Bb7, or uses ...Ne4 to pressure c3 and the centre. In the Classical lines with e3, ...d5 and ...c5 leave White with an isolated or hanging pawn, and ...Nc6 and ...Qc7 increase the pressure. Keep the king safe and do not open the centre before development is complete.',
    keyIdeas: [
      'Pin the knight on c3 with ...Bb4 to fight for e4.',
      'Castle short before opening the centre.',
      'Choose ...d5 or ...c5 to pressure White’s centre.',
      'Trade ...Bxc3 to give White doubled c-pawns and keep the bishop pair.',
      'Fianchetto with ...b6 and ...Bb7, or use ...Ne4 to pressure c3.',
      'Put the queen on c7 to protect c4 and increase pressure on the centre.',
    ],
    lines: [
      'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7',
      'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3 Qxc3 b6 Bg5 Bb7 f3 h6 Bh4 d5',
      'd4 Nf6 c4 e6 Nc3 Bb4 f3 d5 a3 Bxc3 bxc3 c5 cxd5 Qxd5 e3 Nc6',
    ],
    tips: {
      Nf6: 'Control the centre and prepare ...e6.',
      e6: '...e6 prepares ...Bb4 and keeps the centre flexible.',
      Bb4: 'The pin on c3 fights for e4 and increases the pressure on White’s centre.',
      'O-O': 'Castle short and finish development before opening the position.',
      d5: '...d5 strikes at the centre and opens lines for the pieces.',
      c5: '...c5 attacks d4 and gains space on the queenside.',
      Nc6: 'Develop the knight and add pressure to d4.',
      Bxc3: 'Trade the bishop for the knight and give White doubled c-pawns.',
      dxc4: 'Take the c4 pawn and open the d-file for the queen or rook.',
      Qc7: 'Place the queen on c7 and put pressure on c4 and the c-file.',
      b6: 'Prepare ...Bb7 to control the long diagonal.',
      Bb7: 'Fianchetto the bishop and fight for e4.',
      h6: 'Give the bishop on g5 a decision and keep the kingside safe.',
      Qxd5: 'Recapture in the centre with the queen and keep the pieces active.',
    },
  },
  {
    id: 'qgd',
    name: "Queen's Gambit Declined",
    eco: 'D30',
    side: 'b',
    summary: 'Hold the centre with ...e6 and ...d5, develop solidly and free the game with ...c5 or ...dxc4.',
    plan:
      'Coach Fen meets 1.d4 d5 2.c4 with ...e6. Black supports the d5 pawn with e6 and Nf6, develops the bishop to e7 and castles short. The position is solid: White often pins with Bg5, and ...Be7 or ...h6 puts the question to the bishop. Black aims to free the game with ...c5 at the right time, or ...dxc4 followed by ...b5 to take space on the queenside. The light-squared bishop can go to b7 after ...b6, or to e6 or f5 if the pawn structure allows it. ...Nbd7 supports the centre and prepares ...c5 or ...Re8. If pieces are traded, recapture toward the centre and keep the pawn structure healthy; ...Qxe7 or ...exd5 often gives a comfortable game.',
    keyIdeas: [
      'Support d5 with ...e6 and ...Nf6.',
      'Develop the bishop to e7 and castle short quickly.',
      'Put the question to the bishop with ...h6 or ...Be7.',
      'Free the position with ...c5 or ...dxc4 followed by ...b5.',
      'Develop the light-squared bishop with ...b6 and ...Bb7, or on e6.',
    ],
    lines: [
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 O-O Bd3 Nbd7 Nf3 Re8',
      'd4 d5 c4 e6 Nf3 Nf6 Nc3 Be7 Bg5 O-O e3 h6 Bh4 b6',
    ],
    tips: {
      d5: '...d5 takes space in the centre and challenges White’s plan.',
      e6: '...e6 supports d5 and opens the path for the dark-squared bishop.',
      Nf6: 'Develop the knight and control e4.',
      Be7: 'Develop the bishop and prepare to castle short.',
      'O-O': 'Castle short. The king moves away from the centre, and the rook joins the game.',
      h6: 'Put the question to the bishop on g5 and give it a square to choose.',
      b6: 'Prepare ...Bb7 to develop the light-squared bishop.',
      Nxd5: 'Recapture with the knight and keep the centre stable.',
      exd5: 'Recapture with the pawn and keep a solid centre.',
      Qxe7: 'Recapture with the queen and connect the pieces.',
      Nbd7: 'Develop the knight and support ...Re8 or ...c5.',
      Re8: 'Place the rook on the e-file and prepare to unfreeze the position.',
    },
  },
  {
    id: 'scandinavian',
    name: 'Scandinavian Defence',
    eco: 'B01',
    side: 'b',
    summary: 'Challenge 1.e4 at once with ...d5, move the queen to safety and develop quickly.',
    plan:
      'Coach Fen answers 1.e4 with 1...d5. Black trades a centre pawn early, then develops the bishop and knights and castles. After ...Qxd5, the queen goes to a5 so it does not become a target on the open d-file. The light-squared bishop develops to f5 before ...e6, and the dark-squared bishop can go to b4 to pressure c3. In the main lines White plays d4, Nc3 and Nf3, and Black answers with ...Nf6, ...c6 and ...Bf5 or ...Bg4. If White advances e5, Black attacks the pawn with ...c5 and ...Nc6 and develops with ...Nh6 or ...Nge7. The main goal is easy development and a safe king; then use the e-file or c-file for counterplay.',
    keyIdeas: [
      'Challenge the e4 pawn with ...d5 and avoid a slow build-up.',
      'Move the queen to a5 after the trade so it is not a target.',
      'Develop the light-squared bishop to f5 or g4 before ...e6.',
      'Use ...c5 and ...Nc6 to hit the centre or the advanced e5 pawn.',
      'Castle short and put the rooks on the c-file or e-file.',
    ],
    lines: [
      'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6 Qe2 Bb4',
      'e4 d5 e5 c5 c3 Nc6 Nf3 Bg4 d4 cxd4 cxd4 e6 Be2 Nge7',
      'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bd3 Bf5 Bd2 e6 Qe2 Bb4',
    ],
    tips: {
      d5: '...d5 strikes at the centre at once and avoids a slow build-up.',
      Qxd5: 'Recapture in the centre with the queen. Move it to a safe square next.',
      Qa5: '...Qa5 moves the queen away from the knight on c3 and keeps it active.',
      Nf6: 'Develop the knight and control the centre.',
      c6: '...c6 gives the queen another square and prepares ...Bf5.',
      Bf5: 'Develop the bishop before ...e6 and keep it active.',
      e6: '...e6 opens a path for the dark-squared bishop.',
      Bb4: 'Develop with pressure on the knight on c3 and on the centre.',
      c5: '...c5 attacks the advanced e5 pawn and gains space.',
      Nc6: 'Develop a piece and put pressure on d4.',
      Bg4: 'Pin the knight on f3 and fight for the centre.',
      cxd4: 'Trade on d4 and open the c-file for the rook.',
      Nge7: 'Develop the knight to e7 and prepare ...Ng6 or ...O-O.',
    },
  },
  {
    id: 'italian',
    name: 'Italian Game',
    eco: 'C50',
    side: 'w',
    summary: 'Develop quickly with Bc4 aiming at f7, build a strong centre and castle short.',
    plan:
      'Coach Fen plays 1.e4, 2.Nf3 and 3.Bc4. The bishop aims at f7, the weak point next to Black’s king. White supports the centre with c3 and then chooses between the quiet Giuoco Pianissimo with d3 or the sharper d4 break. In the quiet lines White develops with O-O, Re1, Bb3 and Nbd2, then plays d4 or builds a kingside attack with Nf1–Ng3 or h3. In the open lines after d4 and ...exd4, White recaptures with cxd4 or Nxd4 and gets active pieces and space. The main plans are to put the rook on e1, keep the bishop on a2–g8 aimed at f7, and use d4 or f4 to open lines. Black often plays ...Bc5 or ...Be7, ...Nf6, ...d6 and ...O-O; White must watch ...Nd4 and the ...d5 break.',
    keyIdeas: [
      'Aim the bishop at f7 with Bc4 and keep it active with Bb3 or Bc2.',
      'Support the centre with c3 and choose between d3 and d4.',
      'Castle short and put the rook on e1.',
      'Develop the knight to c3 or d2 and look for d4 or f4 breaks.',
      'Watch Black’s ...Nd4 and ...d5 breaks in the centre.',
    ],
    lines: [
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3 d6 O-O O-O Re1 a6 Bb3 Ba7',
      'e4 e5 Nf3 Nc6 Bc4 Be7 d4 exd4 c3 Nf6 e5 Nd5 cxd4 d6 O-O O-O',
      'e4 e5 Nf3 d6 Bc4 Be7 d4 exd4 Nxd4 Nf6 Nc3 O-O O-O c6',
    ],
    tips: {
      e4: '1.e4 takes space in the centre and opens lines for the bishop and queen.',
      Nf3: 'Develop the knight and control d4 and g5.',
      Bc4: 'The bishop on c4 aims at f7, the weak point next to Black’s king.',
      c3: 'Support the centre and prepare to build with d4 or d3.',
      d3: 'A small pawn move that supports e4 and opens the f1 bishop’s diagonal.',
      'O-O': 'Castle short. The king moves away from the centre, and the rook joins the game.',
      Re1: 'Place the rook on the e-file behind the e4 pawn and support the centre.',
      Bb3: 'Retreat the bishop to b3 and keep it aimed at f7.',
      d4: 'Strike in the centre and open lines for the pieces.',
      Nxd4: 'Recapture in the centre with the knight and keep the pieces active.',
      Nc3: 'Develop the knight and support the centre.',
      cxd4: 'Recapture with the pawn and build a strong pawn centre.',
      e5: 'Push the pawn to e5 and gain space while attacking the knight.',
    },
  },
  {
    id: 'ruy-lopez',
    name: 'Ruy Lopez',
    eco: 'C60',
    side: 'w',
    summary: 'Pressure the knight on c6 with Bb5, castle short and build the centre with c3 and d4.',
    plan:
      'Coach Fen plays 1.e4, 2.Nf3 and 3.Bb5. The bishop puts pressure on the knight on c6, which defends the e5 pawn. White castles short, puts the rook on e1 and prepares c3 and d4 to build a large centre. In the main lines Black plays ...a6, ...Nf6 and ...Be7, and White retreats with Ba4 and Bb3 before playing h3, Bc2 and d4. The bishop on b3 stays aimed at f7 while the knights go to c3, f1 or e5. If Black plays ...d6, White opens the centre with d4 at once and exchanges pieces to damage Black’s pawns. Black often gets space on the queenside with ...b5 and ...Na5, so White must keep the centre stable and watch the d4 pawn.',
    keyIdeas: [
      'Attack the knight on c6 with Bb5 and add pressure to e5.',
      'Retreat with Ba4 and Bb3 and keep the bishop aimed at f7.',
      'Castle short and play Re1 behind the e-pawn.',
      'Build the centre with c3, h3 and d4.',
      'Answer ...d6 with d4 and trade pieces to damage Black’s queenside pawns.',
    ],
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d6 h3 Na5 Bc2 c5 d4 Qc7',
      'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8 Kxd8',
      'e4 e5 Nf3 Nc6 Bb5 Bc5 c3 Nf6 d3 d6 O-O O-O',
    ],
    tips: {
      e4: '1.e4 takes the centre and opens the bishop and queen.',
      Nf3: 'Develop the knight and attack the e5 pawn.',
      Bb5: 'The bishop attacks the knight on c6 and adds pressure to e5.',
      Ba4: 'Keep the bishop on the a4–e8 diagonal and avoid the trade.',
      'O-O': 'Castle short. The rook comes to e1 next.',
      Re1: 'Support the e4 pawn and press on the e-file.',
      Bb3: 'Retreat the bishop to b3 and keep it aimed at f7.',
      c3: 'Prepare d4 and give the bishop a retreat on c2.',
      h3: 'Give the king a square on h2 and stop ...Bg4.',
      Bc2: 'Reposition the bishop on the strong a2–g8 diagonal.',
      d4: 'Open the centre and attack with the pawns and pieces.',
      Bxc6: 'Trade the bishop for the knight and damage Black’s pawns.',
      dxe5: 'Capture in the centre and keep the initiative.',
      d3: 'Support e4 and keep the centre flexible.',
      'Qxd8+': 'Trade queens on d8 with check and enter a favourable endgame with the bishop pair and better pawn structure.',
    },
  },
  {
    id: 'scotch',
    name: 'Scotch Game',
    eco: 'C45',
    side: 'w',
    summary: 'Open the centre early with d4, develop quickly and use the active pieces for a lead in space.',
    plan:
      'Coach Fen plays 1.e4 e5 2.Nf3 Nc6 3.d4. White trades in the centre and brings the knight to d4, then develops the bishops and knights and castles. The open position rewards fast development and clear piece play: the knight on d4 attacks c6 and f5, and the bishop on c4 or d3 aims at the kingside. Against ...Nf6 and ...Bb4, White trades on c6 and plays Bd3 or Be2, then castles short. Against ...Bc5, White retreats the knight to b3 and builds with Nc3, Be2 or Bd3 and O-O. The main plans are to put a rook on e1, play exd5 or e5 at the right time, and use the open lines before Black catches up in development. White must watch ...d5 and ...Qxd4 ideas if the centre opens too early.',
    keyIdeas: [
      'Open the centre with d4 and challenge Black’s e5 pawn.',
      'Recapture with the knight on d4 to activate it and attack c6 and f5.',
      'Develop quickly with Nc3, Bd3 or Be2 and castle short.',
      'Trade on c6 when Black plays ...Bb4 to damage the pawn structure.',
      'Use the open centre and the e-file before Black finishes development.',
    ],
    lines: [
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 Bb4 Nxc6 bxc6 Bd3 d5 exd5 cxd5 O-O O-O',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 d6 Be2 Be7 O-O O-O',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Nb3 Bb6 Nc3 Nf6',
    ],
    tips: {
      e4: '1.e4 takes the centre and opens lines for the pieces.',
      Nf3: 'Develop the knight and attack the e5 pawn.',
      d4: 'Open the centre and challenge Black’s pawn on e5.',
      Nxd4: 'Recapture with the knight and place it on an active central square.',
      Nc3: 'Develop the knight and support the centre.',
      Be2: 'Develop the bishop and prepare to castle short.',
      'O-O': 'Castle short and bring the rook into the game.',
      Nxc6: 'Trade the knight for the knight and damage Black’s pawn structure.',
      Bd3: 'Develop the bishop and aim it at the kingside.',
      Nb3: 'Move the knight to b3 and avoid the exchange on d4.',
      exd5: 'Trade in the centre and open lines for the rooks.',
    },
  },
  {
    id: 'queens-gambit',
    name: "Queen's Gambit",
    eco: 'D06',
    side: 'w',
    summary: 'Offer the c-pawn to challenge d5, build a strong centre and play on the open c-file.',
    plan:
      'Coach Fen plays 1.d4 and 2.c4. The c-pawn challenges Black’s d5 pawn and offers a trade for the centre. White develops the pieces with Nc3, Nf3, Bg5 and e3, castles short and puts the rooks on the c-file and d-file. If Black takes on c4, White regains the pawn with Bxc4 or e3 and gains a lead in development while Black spends time protecting the extra pawn. If Black holds the centre with ...e6 or ...c6, White plays cxd5 at the right time to open the c-file, or builds with e4 to take space. The main plans are to pressure d5, trade the dark-squared bishop at the right moment and play on the queenside with a4 or b4. White must not push e4 too early if it leaves the d4 pawn weak.',
    keyIdeas: [
      'Challenge d5 with c4 and open the c-file for the rook.',
      'Develop with Nc3, Nf3, Bg5 and e3 before castling short.',
      'If Black takes on c4, regain the pawn and use the lead in development.',
      'Use cxd5 or e4 to change the pawn structure at the right time.',
      'Play on the queenside with a4 or b4 and keep d4 well defended.',
    ],
    lines: [
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7',
      'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6 Qe2 b5 Bb3 Bb7',
      'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O Nbd7',
    ],
    tips: {
      d4: '1.d4 takes the centre and opens lines for the bishop and queen.',
      c4: 'The Queen’s Gambit. The c-pawn challenges Black’s d5 pawn and offers a trade.',
      Nc3: 'Develop the knight and add support to the centre.',
      Nf3: 'Develop the knight and prepare e3 or e4.',
      Bg5: 'Pin the knight on f6 and increase the pressure on d8.',
      e3: 'Support d4 and open the path for the bishop on f1.',
      'O-O': 'Castle short. The king moves away from the centre, and the rook joins the game.',
      Bxc4: 'Recapture the c4 pawn and place the bishop on a strong diagonal.',
      Qe2: 'Move the queen off the d-file and prepare a central advance.',
      Bb3: 'Keep the bishop aimed at f7 and avoid a trade.',
      cxd5: 'Trade in the centre and open the c-file for the rook.',
      Bh4: 'Retreat the bishop to h4 and keep it active while waiting for the right moment to take on d5.',
      a4: 'Stop ...b5 and keep the bishop on c4 active.',
      Bxe7: 'Trade the bishop for a defender and reduce Black’s control on the centre.',
    },
  },
  {
    id: 'stonewall-attack',
    name: 'Stonewall Attack',
    eco: 'D00',
    side: 'w',
    summary: 'Build the d4–e3–f4 wall, put a knight on e5 and attack on the kingside.',
    plan:
      'Coach Fen plays 1.d4, 2.e3 and 3.f4, and brings the bishop to d3 early. The pawn wall d4–e3–f4 supports a knight on e5. Nd2 supports the centre and frees the queen to e1 or e2. The main plans are Ne5, the e4 break in the centre, and a g4 pawn storm on the kingside with Qe1, g4 and g5. Bxh7+ can be a tactic when Black castles short and the defence is loose. The dark-squared bishop is the main problem: it can get stuck behind the pawn wall, so develop it to d2, e3 or b2, or trade it before it becomes passive. Black often plays ...Bd6 to challenge the bishop on d3 and ...c5 to hit d4, so White must keep the centre stable and time the breaks well.',
    keyIdeas: [
      'Set the wall with d4, e3 and f4 and play Bd3 early.',
      'Play Nd2 to support the centre, then put a knight on e5.',
      'Choose a break: e4 in the centre or g4 on the kingside.',
      'Look for Bxh7+ when Black castles short and the defence is loose.',
      'Develop or trade the dark-squared bishop before it gets stuck.',
      'Keep d4 defended against ...c5 and ...Bd6.',
    ],
    lines: [
      'd4 d5 e3 Nf6 f4 g6 Nf3 Bg7 Bd3 O-O O-O c5 c3 Nc6 Nbd2 Qc7 Ne5 Rd8',
      'd4 d5 e3 Nf6 f4 e6 Bd3 Bd6 Nf3 c5 c3 Nc6       O-O Qc7 Qe1 b6 Nbd2 Bb7 e4 dxe4 Nxe4 Nxe4 Bxe4',
      'd4 d5 e3 Nf6 f4 c5 Nf3 e6 Bd3 Nc6 c3 Bd6 O-O O-O Nbd2 Qc7 Qe1 b6 g4 Bb7 g5',
    ],
    tips: {
      d4: '1.d4 takes the centre and starts the Stonewall wall.',
      e3: 'Support d4 and open the f1 bishop’s path to d3.',
      f4: 'Complete the Stonewall pawn wall on d4, e3 and f4.',
      Nf3: 'Develop the knight and prepare to castle short.',
      Bd3: 'Play Bd3 early. The bishop aims at h7 and supports the centre.',
      c3: 'Support d4 and keep the centre solid.',
      'O-O': 'Castle short. The king is safe and the rook comes toward the centre.',
      Nbd2: 'Nd2 supports the centre by covering e4 and f3, and frees the queen.',
      Ne5: 'Ne5 is the main Stonewall plan. The knight on e5 is strong and attacks c6, d7 and f7.',
      Qe1: 'Move the queen to e1 and prepare the kingside attack.',
      g4: 'g4 starts the kingside pawn storm. Prepare it first so the king stays safe.',
      g5: 'Push g5 to kick the knight on f6 and open lines for the attack.',
      e4: 'e4 is the central break. It opens the position for the pieces.',
      Nxe4: 'Recapture on e4 with the knight and keep a strong central piece.',
      Bxe4: 'Recapture with the bishop and aim it toward h7.',
    },
  },
  {
    id: 'london',
    name: 'London System',
    eco: 'D02',
    side: 'w',
    summary: 'Develop the bishop to f4 before e3, build a solid base with c3 and castle short.',
    plan:
      'Coach Fen plays 1.d4, 2.Nf3 and 3.Bf4. The bishop develops outside the pawn chain before e3 locks it in. White builds a solid wall with e3 and c3, castles short and then plays Bd3, Nbd2 and a timely e4 or c4. If Black challenges the bishop with ...Bd6, White retreats to g3 and keeps it aimed at the queenside. If Black plays ...Nh5, the bishop can go to g5 or e5. The main plans are to develop every piece, put a rook on e1, and choose between the e4 break in the centre and a kingside attack with Ne5, Qf3 or h4–h5. Black often plays ...c5 to hit d4, so White must keep the centre defended and avoid leaving the bishop on f4 short of squares.',
    keyIdeas: [
      'Develop the bishop to f4 before e3 closes the pawn chain.',
      'Build a solid base with e3 and c3 and develop the knight to d2.',
      'Castle short and choose the central break e4 or c4.',
      'Retreat the bishop to g3 when Black plays ...Bd6.',
      'Use Ne5, Qf3 or h4–h5 for kingside play after development.',
    ],
    lines: [
      'd4 d5 Nf3 Nf6 Bf4 e6 e3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3 b6',
      'd4 Nf6 Nf3 g6 Bf4 Bg7 e3 O-O Be2 d6 O-O Nbd7 c3 Qe8',
      'd4 e6 Nf3 Nf6 Bf4 d5 e3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O',
    ],
    tips: {
      d4: '1.d4 takes the centre and opens lines for the bishop and queen.',
      Nf3: 'Develop the knight and control the central squares.',
      Bf4: 'Develop the bishop to f4 before e3 closes the pawn chain.',
      e3: 'Support d4 and open a path for the bishop on f1.',
      c3: 'Support d4 and prepare Nbd2.',
      Nbd2: 'Develop the knight and support the centre.',
      Bg3: 'Retreat the bishop to g3 and keep it aimed at the queenside.',
      Bd3: 'Develop the bishop and aim it at the kingside.',
      'O-O': 'Castle short. The king moves away from the centre, and the rook joins the game.',
      Be2: 'Develop the bishop and prepare to castle short.',
    },
  },
  {
    id: 'english',
    name: 'English Opening',
    eco: 'A20',
    side: 'w',
    summary: 'Control d5 from the side with c4 and the g2 bishop, and keep the position flexible.',
    plan:
      'Coach Fen plays 1.c4 and often fianchettoes the bishop on g2. White controls d5 from a distance, develops the knights and castles short. The position is flexible: White can attack on the queenside with b4 or play d4 later to open the centre. Against the Symmetrical English with ...c5 and ...g6, White builds with Nf3, Nc3, g3, Bg2 and O-O, then plays d4 or b3 and Bb2. Against the reversed Sicilian with ...e5, White plays g3, Bg2, Nf3 and d3 before expanding with b4 or breaking with d4. Black often tries ...d5 or ...f5 to free the game, so White must keep the centre under control and use the long diagonal for the bishop.',
    keyIdeas: [
      'Control d5 with c4 and the bishop on g2.',
      'Develop the knights and castle short before choosing a wing.',
      'Use d4 to open the centre when Black’s pieces are not ready.',
      'Expand on the queenside with b4 and Bb2 in reversed Sicilian lines.',
      'Watch Black’s ...d5 and ...f5 breaks and keep the centre stable.',
    ],
    lines: [
      'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7 d3 O-O',
      'c4 e5 Nc3 Nf6 Nf3 d5 cxd5 Nxd5 g3 Nb6 Bg2 Be7 O-O O-O d3',
      'c4 c5 Nf3 Nf6 Nc3 Nc6 g3 g6 Bg2 Bg7 O-O O-O d4 cxd4 Nxd4',
    ],
    tips: {
      c4: '1.c4 controls d5 from the side and keeps the centre flexible.',
      Nc3: 'Develop the knight and add support to d5.',
      Nf3: 'Develop the knight and prepare to castle.',
      g3: 'Prepare to fianchetto the bishop on g2.',
      Bg2: 'The bishop on g2 controls the long diagonal and supports d5.',
      'O-O': 'Castle short. The king moves away from the centre, and the rook joins the game.',
      d3: 'Support the centre and open the c1 bishop.',
      d4: 'Open the centre when the pieces are ready.',
      cxd5: 'Trade on d5 and open the c-file for the rook while keeping the bishop on g2 aimed at the long diagonal.',
      Nxd4: 'Recapture in the centre with the knight and keep the initiative.',
    },
  },
  ...COACH_FEN_EXTRA_OPENINGS,
];

export const COACH_FEN: LegendBot = {
  id: 'coach-fen',
  name: 'Coach Fen',
  signature: 'Your Opening Coach',
  years: 'Always in your corner',
  country: 'ChessBlend Academy',
  title: 'Opening coach bot',
  blurb:
    'My job is simple: you pick an opening, I play it against you, and I explain the plan move by move. Stay in the book and I will show you the ideas. Leave the book and I will switch to normal play and help you see what changed.',
  openings: COACH_FEN_OPENINGS.map((opening) => opening.name),
  style: ['Coach', 'Clear plans', 'Opening trainer'],
  strength: 1800,
  accent: 'linear-gradient(140deg, #2f6f68, #122b29)',
  lines: [],
  isCoach: true,
};

export function getCoachOpening(id: string | null | undefined): CoachOpening | null {
  if (!id) return null;
  return COACH_FEN_OPENINGS.find((opening) => opening.id === id) ?? null;
}

export function coachOpeningsForSide(side: Color): CoachOpening[] {
  return COACH_FEN_OPENINGS.filter((opening) => opening.side === side);
}

export function sideName(color: Color): string {
  return color === 'w' ? 'White' : 'Black';
}

export function playerColorForOpening(opening: Pick<CoachOpening, 'side'>): Color {
  return opening.side === 'w' ? 'b' : 'w';
}

/** First opening Coach Fen can play against the given player colour. */
export function defaultCoachOpeningForPlayerColor(playerColor: Color): CoachOpening {
  const coachSide: Color = playerColor === 'w' ? 'b' : 'w';
  return COACH_FEN_OPENINGS.find((opening) => opening.side === coachSide) ?? COACH_FEN_OPENINGS[0];
}

export function coachLineCount(opening: Pick<CoachOpening, 'lines'>): number {
  return opening.lines.length;
}
