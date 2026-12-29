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
    tagline: 'Sacrificial attacks, chaos over the board',
    description:
      'You would rather attack than defend. You give up pawns and pieces to open lines, push your pawns at the enemy king and keep the game sharp. Quiet positions bore you; your best games are short, forcing and full of checks and sacrifices. This style is exciting but risky: when the attack is not there, your own king can be left open.',
    traits: ['Attack', 'Sacrifices', 'Chaos'],
  },
  {
    id: 'boa',
    name: 'The Boa Constrictor',
    legend: 'Anatoly Karpov',
    legendYears: 'born 1951',
    tagline: 'Slow positional squeezes',
    description:
      'You do not need a direct attack. You take space, fix small weaknesses, trade the opponent\'s active pieces and improve your position move by move. You win many games by leaving your opponent with no good moves. You are patient, consistent and hard to surprise; your style needs good technique and steady nerves in quiet positions.',
    traits: ['Positional play', 'Patience', 'Squeeze'],
  },
  {
    id: 'universal',
    name: 'The Universal Genius',
    legend: 'Bobby Fischer',
    legendYears: '1943–2008',
    tagline: 'No weaknesses in any position type',
    description:
      'You have no clear weakness. You develop soundly, defend when you must, attack when the moment comes and play endgames with good technique. You choose the plan that fits the position instead of forcing one style. Your games are balanced and reliable, and you adapt well to different opponents and time controls.',
    traits: ['Balanced', 'Flexible', 'Sound technique'],
  },
  {
    id: 'iron-wall',
    name: 'The Iron wall',
    legend: 'Tigran Petrosian',
    legendYears: '1929–1984',
    tagline: 'Prophylaxis and defense',
    description:
      'You stop attacks before they start. You see your opponent\'s plan, prevent it and keep your king safe. You trade pieces when it helps and make your position hard to break. You are calm under pressure and you save worse positions that look lost. Your style can look quiet, but your defence is active and full of small traps.',
    traits: ['Defence', 'Prophylaxis', 'Safe king'],
  },
  {
    id: 'endgame',
    name: 'The Endgame Surgeon',
    legend: 'Jose Raul Capablanca',
    legendYears: '1888–1942',
    tagline: 'Simple, clear endgames',
    description:
      'You simplify when you can. You trade queens into clean endgames and win from small advantages with exact technique. You avoid risk and prefer clear positions with little calculation. Your style is calm and efficient: you do not need a spectacular attack when a small edge and good technique are enough to win.',
    traits: ['Endgame technique', 'Trading', 'Low risk'],
  },
  {
    id: 'romantic',
    name: 'The Romantic Attacker',
    legend: 'Paul Morphy',
    legendYears: '1837–1884',
    tagline: 'Fast development, open-board attack',
    description:
      'You bring your pieces out fast, take the centre and open lines as early as possible. You like open positions and direct attacks on the king, and you do not fear giving material for speed. Your games are lively and full of initiative. Your style is fast and brave; the main test is a well-timed counter-attack against your open king.',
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
 * Match a Scout profile to its closest playing archetype. The score uses only
 * the Scout metrics already on the page: style indices, sacrifices and
 * brilliant moves, endgame results and opening choices. It is a best fit, not
 * a fixed label; the evidence lines show which numbers decided it.
 */
export function classifyArchetype(data: ScoutData): ArchetypeResult {
  const styleValue = (key: string): number | null => data.overview.style.find((s) => s.key === key)?.value ?? null;
  const aggression = styleValue('aggression') ?? 50;
  const tactics = styleValue('tactics') ?? 50;
  const consistency = styleValue('consistency') ?? 50;
  const endgameFreq = styleValue('endgame') ?? 50;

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

  const dims = [aggression, tactics, endgameFreq];
  const spread = Math.max(...dims) - Math.min(...dims);
  const balance = Math.max(0, 100 - spread);
  const overall = (aggression + tactics + consistency + endgameFreq) / 4;

  const raw: Record<ArchetypeId, number> = {
    aggressor: 0.45 * aggression + 0.25 * tactics + 0.3 * attackSignal,
    boa: 0.35 * (100 - aggression) + 0.25 * consistency + 0.2 * predictability + 0.2 * endgameFreq,
    universal: 0.35 * consistency + 0.25 * balance + 0.4 * overall,
    'iron-wall': 0.4 * (100 - aggression) + 0.2 * (100 - tactics) + 0.25 * consistency + 0.15 * savePct,
    endgame: 0.45 * endgameFreq + 0.2 * conversion + 0.2 * consistency + 0.15 * (100 - aggression),
    romantic: 0.4 * aggression + 0.15 * tactics + 0.25 * quickSignal + 0.2 * (100 - endgameFreq),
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
        `Tacticality ${tactics}/100`,
        analyzedMoves > 0
          ? `${analysis.sacrificeMoves} sacrifices and ${analysis.brilliantMoves} brilliant moves in ${analyzedMoves} analyzed ${analyzedWord}`
          : 'Run engine analysis to measure sacrifices and brilliant moves',
      );
      break;
    case 'boa':
      evidence.push(
        `Low aggression: ${aggression}/100`,
        `Consistency ${consistency}/100`,
        data.overview.predictability.value !== null
          ? `Predictability ${Math.round(predictability)}% in repeated positions`
          : `Endgame frequency ${endgameFreq}/100`,
      );
      break;
    case 'universal':
      evidence.push(
        `Consistency ${consistency}/100`,
        `Aggression ${aggression} · Tacticality ${tactics} · Endgame ${endgameFreq}`,
        `Balanced profile: the style scores differ by ${spread} points`,
      );
      break;
    case 'iron-wall':
      evidence.push(
        `Low aggression: ${aggression}/100`,
        `Low tacticality: ${tactics}/100`,
        data.endgames.savePct !== null
          ? `Defence: saved ${Math.round(savePct)}% of worse endgames (${data.endgames.downGames} games)`
          : `Consistency ${consistency}/100`,
      );
      break;
    case 'endgame':
      evidence.push(
        `Endgame frequency ${endgameFreq}/100`,
        data.endgames.conversionPct !== null
          ? `Converted ${Math.round(conversion)}% of winning endgames (${data.endgames.upGames} games)`
          : `Consistency ${consistency}/100`,
        data.endgames.acpl !== null
          ? `Endgame ACPL ${Math.round(data.endgames.acpl)} across ${data.endgames.analyzedEndgameMoves} analyzed moves`
          : `Low aggression: ${aggression}/100`,
      );
      break;
    case 'romantic':
    default:
      evidence.push(
        `Aggression ${aggression}/100`,
        `Tacticality ${tactics}/100`,
        gambitGames > 0
          ? `${gambitGames} of ${totalGames} games used a gambit · early queen moves ${earlyQueenPct.toFixed(1)}%`
          : `Early queen moves ${earlyQueenPct.toFixed(1)}% · endgame frequency ${endgameFreq}/100`,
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

  return {
    archetype: best.archetype,
    score: best.score,
    runnerUp: runnerUp?.archetype ?? null,
    scores,
    evidence,
    sampleNote: notes.length ? notes.join(' ') : null,
  };
}
