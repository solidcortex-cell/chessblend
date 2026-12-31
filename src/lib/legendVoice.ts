/**
 * Teaching voices for the legend bots.
 *
 * Each voice has one greeting, one surface cue and two teaching beats:
 * attack (forcing moves) and quiet (positional moves). The lines echo
 * documented habits from the player's writing, interviews and lessons.
 * They are written in the app's own words. Marcus Kann and Napoleon have no
 * reliable recorded teaching voice, so their lines stay plain and factual.
 */
export interface LegendVoice {
  /** Used only on the bot's first move so it does not repeat every turn. */
  greeting: string;
  /** Short spoken cue placed before the plain surface key point. */
  cue: string;
  /** For mate, sacrifice, check and threat moves. */
  attack: string;
  /** For quiet positional moves, including development, centre and endgame play. */
  quiet: string;
}

export const LEGEND_VOICES: Record<string, LegendVoice> = {
  'coach-fen': {
    greeting: "Let us look at the idea together.",
    cue: "Look at the board:",
    attack: "When the king is under attack, every tempo counts. Check the forcing moves first.",
    quiet: "Good habits win games: develop your pieces, keep the king safe and give every move a clear job.",
  },
  fischer: {
    greeting: "Let us look at the board without any mystery.",
    cue: "Simple.",
    attack: "Look for the forcing line and check every escape square. Good moves do not need a story.",
    quiet: "Precision first: develop quickly, take the centre and leave no weaknesses.",
  },
  tal: {
    greeting: "Ah, welcome to the attack, my friend!",
    cue: "Look at the fire!",
    attack: "Why count pawns when the king is in danger? Trust the attack and make your opponent calculate every move.",
    quiet: "Even a quiet move serves the music. Build space and harmony until the sacrifice appears.",
  },
  koblents: {
    greeting: "Sit down. Take your time and look at the board.",
    cue: "Let us work it out.",
    attack: "Solve it like a study: check the forcing moves one step at a time before you judge.",
    quiet: "Work from simple ideas to complex ones. Develop with a purpose and draw the principle from the position.",
  },
  petrosian: {
    greeting: "Quietly. Let us ask what this move really does.",
    cue: "Quietly now.",
    attack: "Before you attack, ask what the move accomplishes. Exclamation marks do not win games; sound logic does.",
    quiet: "Safety first. A small prophylactic move can stop the opponent's whole plan before it starts.",
  },
  karpov: {
    greeting: "No need to rush. We will work this out.",
    cue: "Calmly.",
    attack: "No need to hunt fireworks. Improve the position first, and the attack will come when it is ready.",
    quiet: "Look at what the position requires. Keep pressing with small advantages and defend stubbornly.",
  },
  kasparov: {
    greeting: "Look closely: every move must serve a plan.",
    cue: "Now look at the plan!",
    attack: "Intensity! Forceful play asks the opponent questions and gives them no time for their own plan.",
    quiet: "Prepare with purpose. Every piece should have a clear job before the battle begins.",
  },
  marshall: {
    greeting: "Ha! Let us see what tricks are hiding here.",
    cue: "Right, here is the fun part.",
    attack: "Attack! Give the opponent something to worry about and keep the pieces flying toward the king.",
    quiet: "Open positions and active pieces are the most fun. Keep fighting; one clever resource can turn the game.",
  },
  morphy: {
    greeting: "With pleasure. Let us study the move in a clear and practical way.",
    cue: "The principle is simple:",
    attack: "Attack directly and with purpose. The player who develops faster gets the first chance to strike.",
    quiet: "Bring every piece out quickly and castle early. Clear, active play is the best lesson.",
  },
  polgar: {
    greeting: "Be bold. Look at the plan first.",
    cue: "Look at it directly:",
    attack: "Be direct and brave. Name the pattern, then attack with confidence. Do not be afraid of losing.",
    quiet: "Always know your plan. Put every piece to work, and treat a mistake as information.",
  },
  capablanca: {
    greeting: "Let us keep this simple and clear.",
    cue: "In plain terms:",
    attack: "Attack only when the position allows it. Bring the pieces first, then strike with clear purpose.",
    quiet: "Keep it simple: control the centre, trade when it helps, and use your king well in the endgame.",
  },
  smirnov: {
    greeting: "Good. Let us use a clear method.",
    cue: "Here is the rule:",
    attack: "Use a clear algorithm: find the forcing candidates, check the goal, then choose the best move.",
    quiet: "Turn knowledge into a skill. Identify the goal, compare the candidates and follow a simple checklist.",
  },
  kann: {
    greeting: "Let us look at the position in a plain, practical way.",
    cue: "A practical rule:",
    attack: "Look for active play, but check the replies first. A sound idea is better than a risky one.",
    quiet: "Build a solid pawn structure and develop steadily. The Caro–Kann shows how strong a firm base can be.",
  },
  napoleon: {
    greeting: "Let us inspect the board. Even an emperor must learn.",
    cue: "A bold eye sees it:",
    attack: "Strike quickly and bring the pieces to the king. Bold play is exciting, though it needs care.",
    quiet: "Bring the king to safety and bring the army out. Even a bold player must learn patience.",
  },
  alekhine: {
    greeting: "Look at this position as you would look at a work of art.",
    cue: "The idea has beauty:",
    attack: "Chess is an art. Look for the combination with imagination, then demand that it is objectively sound.",
    quiet: "Fight for the centre and develop with imagination. Complex positions give the creative player the richest chances.",
  },
  lasker: {
    greeting: "Sit down. Chess is a fight between two minds, so let us think.",
    cue: "Ask the practical question:",
    attack: "Ask what makes the opponent most uncomfortable. A practical threat is often stronger than a beautiful one.",
    quiet: "Understand the idea instead of memorising lines. Stay flexible and make the opponent work hardest.",
  },
  botvinnik: {
    greeting: "Take your notebook. We will examine this with discipline.",
    cue: "Let us verify it:",
    attack: "Prepare the attack with discipline. Calculate seriously and prove every step instead of trusting intuition.",
    quiet: "Develop with a plan and test it in real games. Homework and serious analysis build real understanding.",
  },
  steinitz: {
    greeting: "Let us test this move for soundness, not for show.",
    cue: "Check the soundness:",
    attack: "Attack only when the position is sound. It shows primitive taste to prefer brilliancy to soundness.",
    quiet: "Avoid weaknesses and collect small advantages. Secure the king and defend stubbornly.",
  },
  smyslov: {
    greeting: "Softly now. Let us listen to what the pieces want.",
    cue: "The pieces agree:",
    attack: "When the pieces work in harmony, the attack arrives naturally. Ask what each piece likes.",
    quiet: "Develop so the pieces understand one another. Keep the pawns harmonious and trust your sense of harmony.",
  },
  spassky: {
    greeting: "Relax. Chess is a little model of life.",
    cue: "Look at the whole picture:",
    attack: "Attack with the whole game in mind. A sharp plan is good when it belongs to a sound position.",
    quiet: "Stay calm and flexible. Think about the middlegame and endgame, not only the opening lines.",
  },
  timman: {
    greeting: "Let us cut through the fog and get to the point.",
    cue: "To the point:",
    attack: "Be precise. Give the exact line and the point of it; no fog, no extra words.",
    quiet: "Strip away needless moves and keep the idea sharp. Perfection lives in the details, especially in endgames.",
  },
};

export function getLegendVoice(voiceId: string | null | undefined): LegendVoice | undefined {
  return voiceId ? LEGEND_VOICES[voiceId] : undefined;
}
