import type { ScoutData } from './scout';

export type ArchetypeId = 'aggressor' | 'boa' | 'universal' | 'iron-wall' | 'endgame' | 'romantic';

export interface Archetype {
  id: ArchetypeId;
  name: string;
  /** The grandmaster who best represents the style. */
  legend: string;
  /** Life dates of the model player. */
  legendYears: string;
  tagline: string;
  /** Longer description of the playing style. */
  description: string;
  /** Short style labels shown in the archetype guide. */
  traits: string[];
}

export const ARCHETYPES: Archetype[] = [
  {
    id: 'aggressor',
    name: 'The Relentless Aggressor',
    legend: 'Mikhail Tal',
    legendYears: '1936–1992',
    tagline: 'Attacks, sacrifices and open lines',
    description:
      'This style looks for active play first. It gives up pawns and pieces to open lines, pushes pawns toward the enemy king and keeps the game sharp. Quiet positions feel less natural. When no attack is there, an open king can become the weakness.',
    traits: ['Attack', 'Sacrifices', 'Open positions'],
  },
  {
    id: 'boa',
    name: 'The Boa Constrictor',
    legend: 'Anatoly Karpov',
    legendYears: 'born 1951',
    tagline: 'Slow, steady pressure',
    description:
      'This style does not need a direct attack. It takes space, fixes small weaknesses and improves each piece a little at a time. The aim is to leave the opponent with no good moves. It asks for patience and good technique in quiet positions.',
    traits: ['Positional play', 'Patience', 'Pressure'],
  },
  {
    id: 'universal',
    name: 'The Universal Genius',
    legend: 'Bobby Fischer',
    legendYears: '1943–2008',
    tagline: 'Balanced play in every position',
    description:
      'This profile has no strong lean toward one kind of position. It develops pieces, defends when needed, attacks when the moment comes and plays endgames with sound technique. The plan fits the position instead of forcing one style.',
    traits: ['Balanced', 'Flexible', 'Sound technique'],
  },
  {
    id: 'iron-wall',
    name: 'The Iron Wall',
    legend: 'Tigran Petrosian',
    legendYears: '1929–1984',
    tagline: 'Safety first and strong defence',
    description:
      'This style stops attacks before they start. It sees the opponent’s plan, prevents it and keeps the king safe. Pieces are traded when it helps, and the position becomes hard to break. The play can look quiet, but the defence is active and full of small traps.',
    traits: ['Defence', 'Prophylaxis', 'Safe king'],
  },
  {
    id: 'endgame',
    name: 'The Endgame Surgeon',
    legend: 'Jose Raul Capablanca',
    legendYears: '1888–1942',
    tagline: 'Trades into clear endgames',
    description:
      'This style simplifies when it can. Queens come off into clean endgames, and small advantages are converted with exact technique. It avoids risk and prefers clear positions with less calculation. A small edge and good technique can be enough.',
    traits: ['Endgame technique', 'Trading', 'Low risk'],
  },
  {
    id: 'romantic',
    name: 'The Romantic Attacker',
    legend: 'Paul Morphy',
    legendYears: '1837–1884',
    tagline: 'Fast development and open attacks',
    description:
      'This style brings pieces out fast, takes the centre and opens lines early. It likes open positions and direct attacks on the king, and will give material for speed. Games are lively and full of initiative. The main test is a well-timed counter-attack against an open king.',
    traits: ['Fast development', 'Open lines', 'Initiative'],
  },
];

export interface ArchetypeScore {
  archetype: Archetype;
  score: number;
}

export interface ArchetypeResult {
  archetype: Archetype;
  score: number;
  runnerUp: Archetype | null;
  /** All six scores, highest first. */
  scores: ArchetypeScore[];
  /** Short facts from the Scout data that support the result. */
  evidence: string[];
  /** Warning when the sample is small or has no engine analysis. */
  sampleNote: string | null;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function cleanScore(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Match a Scout profile to its closest model style. The score uses only the
 * metrics already on the page: style indices, sacrifices and brilliant moves,
 * endgame results and opening choices. It is a best fit, not a fixed label.
 * The evidence lines show which numbers decided it.
 */
export function classifyArchetype(data: ScoutData): ArchetypeResult {
  const styleValue = (key: string): number | null => data.overview.style.find((s) => s.key === key)?.value ?? null;
  const aggression = styleValue('aggression') ?? 50;
  const tactics = styleValue('tactics') ?? 50;
  const endgameConversion = styleValue('endgame') ?? 50;

  const predictability = data.overview.predictability.value !== null ? clamp01(data.overview.predictability.value) * 100 : 50;
  const analyzedMoves = data.sample.analyzedMoves;
  const analysis = data.tactics.analysis;
  const totalGames = data.sample.games;
  const sacrificePct = analyzedMoves > 0 ? (analysis.sacrificeMoves / analyzedMoves) * 100 : 0;
  const brilliantPct = analyzedMoves > 0 ? (analysis.brilliantMoves / analyzedMoves) * 100 : 0;
  const attackSignal = Math.max(0, Math.min(100, sacrificePct * 14 + brilliantPct * 35));

  const conversion = data.endgames.conversionPct ?? 50;
  const savePct = data.endgames.savePct ?? 50;
  const gambitGames = Math.min(totalGames, data.openings.gambits.reduce((sum, g) => sum + g.games, 0));
  const gambitShare = totalGames > 0 ? gambitGames / totalGames : 0;
  const earlyQueenPct = data.tactics.playerMoves > 0 ? (data.tactics.earlyQueenMoves / data.tactics.playerMoves) * 100 : 0;
  const quickSignal = Math.max(0, Math.min(100, gambitShare * 70 + earlyQueenPct * 4));

  const dims = [aggression, tactics, endgameConversion];
  const spread = Math.max(...dims) - Math.min(...dims);
  const balance = Math.max(0, 100 - spread);
  const overall = (aggression + tactics + endgameConversion) / 3;

  const raw: Record<ArchetypeId, number> = {
    aggressor: 0.45 * aggression + 0.25 * tactics + 0.3 * attackSignal,
    boa: 0.35 * (100 - aggression) + 0.3 * predictability + 0.35 * endgameConversion,
    universal: 0.4 * balance + 0.35 * overall + 0.25 * tactics,
    'iron-wall': 0.4 * (100 - aggression) + 0.25 * (100 - tactics) + 0.2 * savePct + 0.15 * endgameConversion,
    endgame: 0.55 * endgameConversion + 0.25 * conversion + 0.2 * (100 - aggression),
    romantic: 0.4 * aggression + 0.2 * tactics + 0.25 * quickSignal + 0.15 * (100 - endgameConversion),
  };

  const scores: ArchetypeScore[] = ARCHETYPES.map((archetype) => ({
    archetype,
    score: cleanScore(raw[archetype.id]),
  })).sort((a, b) => b.score - a.score || ARCHETYPES.indexOf(a.archetype) - ARCHETYPES.indexOf(b.archetype));

  const best = scores[0];
  const runnerUp = scores[1] ?? null;

  const analyzedWord = analyzedMoves === 1 ? 'move' : 'moves';
  const evidence: string[] = [];
  switch (best.archetype.id) {
    case 'aggressor':
      evidence.push(
        `Aggression ${aggression}/100`,
        `Tactical play ${tactics}/100`,
        analyzedMoves > 0
          ? `${analysis.sacrificeMoves} sacrifices and ${analysis.brilliantMoves} brilliant moves in ${analyzedMoves} analyzed ${analyzedWord}`
          : 'Run engine analysis to measure sacrifices and brilliant moves',
      );
      break;
    case 'boa':
      evidence.push(
        `Aggression ${aggression}/100`,
        data.overview.predictability.value !== null
          ? `Predictability ${Math.round(predictability)}% in repeated positions`
          : 'No position was reached twice, so predictability is unavailable',
        `Endgame conversion rate ${endgameConversion}/100`,
      );
      break;
    case 'universal':
      evidence.push(
        `Aggression ${aggression} · Tactical play ${tactics} · Endgame conversion ${endgameConversion}`,
        `Balanced profile: the style scores differ by ${spread} points`,
        `Overall style average ${Math.round(overall)}/100`,
      );
      break;
    case 'iron-wall':
      evidence.push(
        `Aggression ${aggression}/100`,
        `Tactical play ${tactics}/100`,
        data.endgames.savePct !== null
          ? `Defence: saved ${Math.round(savePct)}% of worse endgames (${data.endgames.downGames} games)`
          : `Endgame conversion rate ${endgameConversion}/100`,
      );
      break;
    case 'endgame':
      evidence.push(
        `Endgame conversion rate ${endgameConversion}/100`,
        data.endgames.conversionPct !== null
          ? `Converted ${Math.round(conversion)}% of analyzed games after reaching +2.00 (${data.endgames.upGames} games)`
          : `Tactical play ${tactics}/100`,
        data.endgames.acpl !== null
          ? `Average loss in late endgames: ${(data.endgames.acpl / 100).toFixed(2)} pawns per move (${data.endgames.analyzedEndgameMoves} moves)`
          : `Aggression ${aggression}/100`,
      );
      break;
    case 'romantic':
    default:
      evidence.push(
        `Aggression ${aggression}/100`,
        `Tactical play ${tactics}/100`,
        gambitGames > 0
          ? `${gambitGames} of ${totalGames} games used a gambit · early queen moves ${earlyQueenPct.toFixed(1)}%`
          : `Early queen moves ${earlyQueenPct.toFixed(1)}% · endgame conversion rate ${endgameConversion}/100`,
      );
      break;
  }

  const notes: string[] = [];
  if (totalGames < 5) {
    notes.push(`Small sample: ${totalGames} game${totalGames === 1 ? '' : 's'} in the current filter. Treat this archetype as a first impression.`);
  }
  if (analyzedMoves === 0) {
    notes.push('No engine analysis in this sample, so sacrifices, accuracy and brilliant moves are not used.');
  }
  if (best.score - (runnerUp?.score ?? 0) < 3 && totalGames >= 5) {
    notes.push(`The fit is close between ${best.archetype.name} and ${runnerUp?.archetype.name ?? 'the next style'}. Read the style labels, not only the title.`);
  }

  return {
    archetype: best.archetype,
    score: best.score,
    runnerUp: runnerUp?.archetype ?? null,
    scores,
    evidence,
    sampleNote: notes.length ? notes.join(' ') : null,
  };
}
