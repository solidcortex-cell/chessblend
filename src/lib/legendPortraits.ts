import bobbyFischer from '../assets/legends/bobby-fischer.jpg';
import mikhailTal from '../assets/legends/mikhail-tal.jpg';
import alexanderKoblents from '../assets/legends/alexander-koblents.jpg';
import tigranPetrosian from '../assets/legends/tigran-petrosian.jpg';
import anatolyKarpov from '../assets/legends/anatoly-karpov.jpg';
import garryKasparov from '../assets/legends/garry-kasparov.jpg';
import frankMarshall from '../assets/legends/frank-marshall.jpg';
import paulMorphy from '../assets/legends/paul-morphy.jpg';
import juditPolgar from '../assets/legends/judit-polgar.jpg';
import joseRaulCapablanca from '../assets/legends/jose-raoul-capablanca.jpg';
import napoleon from '../assets/legends/napoleon.jpg';
import alexanderAlekhine from '../assets/legends/alexander-alekhine.jpg';
import emanuelLasker from '../assets/legends/emanuel-lasker.jpg';
import mikhailBotvinnik from '../assets/legends/mikhail-botvinnik.jpg';
import wilhelmSteinitz from '../assets/legends/wilhelm-steinitz.jpg';
import vasilySmyslov from '../assets/legends/vasily-smyslov.jpg';
import borisSpassky from '../assets/legends/boris-spassky.jpg';
import janTimman from '../assets/legends/jan-timman.jpg';
import coachFen from '../assets/legends/coach-fen.jpg';

/** Public portrait photos for the historical player bots. Missing entries use the initials avatar. */
const PORTRAITS: Record<string, string> = {
  fischer: bobbyFischer,
  tal: mikhailTal,
  koblents: alexanderKoblents,
  petrosian: tigranPetrosian,
  karpov: anatolyKarpov,
  kasparov: garryKasparov,
  marshall: frankMarshall,
  morphy: paulMorphy,
  polgar: juditPolgar,
  capablanca: joseRaulCapablanca,
  napoleon,
  alekhine: alexanderAlekhine,
  lasker: emanuelLasker,
  botvinnik: mikhailBotvinnik,
  steinitz: wilhelmSteinitz,
  smyslov: vasilySmyslov,
  spassky: borisSpassky,
  timman: janTimman,
  'coach-fen': coachFen,
};

export function legendPortrait(legendId: string | null | undefined): string | undefined {
  return legendId ? PORTRAITS[legendId] : undefined;
}
