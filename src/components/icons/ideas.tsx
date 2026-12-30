import { icon, tone as t } from './make';

export const TrophyIcon = icon('Trophy', (
  <>
    <path d="M7 5H2.500c0 6 2 9.500 7 10M25 5h4.500c0 6-2 9.500-7 10" fill="none" stroke={t.gold[2]} strokeWidth="3" />
    <path d="M7 2.500h18v9a9 9 0 0 1-18 0z" fill={t.gold[1]} />
    <path d="M18.500 2.500H25v9a9 9 0 0 1-9 9c2.500-5 3-11 2.500-18z" fill={t.gold[2]} />
    <path d="M10.500 6v5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    <path d="M14 20h4v4h-4z" fill={t.gold[2]} />
    <rect x="9" y="24" width="14" height="6" rx="1.500" fill={t.wood[1]} />
    <path d="M9 27.500h14v1a1.500 1.500 0 0 1-1.500 1.500h-11A1.500 1.500 0 0 1 9 28.500z" fill={t.wood[2]} />
  </>
));

/** A toppled pawn. */
export const FallenIcon = icon('Fallen', (
  <>
    <ellipse cx="16" cy="28" rx="14" ry="2" fill={t.steel[1]} />
    <g transform="rotate(-72 16 19)">
      <path d="M8.500 30c0-3 2.500-4 3.700-6.500 1-2 1.300-4.500 1.300-7.500h5c0 3 .3 5.500 1.300 7.500 1.200 2.500 3.700 3.500 3.700 6.500z" fill={t.dark[1]} />
      <path d="M16 16h2.500c0 3 .3 5.500 1.300 7.500 1.200 2.500 3.700 3.500 3.700 6.500H16z" fill={t.dark[2]} />
      <rect x="10.500" y="14" width="11" height="3" rx="1.500" fill={t.dark[2]} />
      <circle cx="16" cy="9.500" r="5.500" fill={t.dark[1]} />
      <circle cx="14" cy="7.500" r="1.700" fill={t.dark[0]} />
    </g>
  </>
));

export const ScalesIcon = icon('Scales', (
  <>
    <rect x="14.500" y="4" width="3" height="23" fill={t.gold[2]} />
    <circle cx="16" cy="4" r="2.500" fill={t.gold[1]} />
    <rect x="4" y="7" width="24" height="2.800" rx="1.400" fill={t.gold[1]} />
    <path d="M6.500 9 2.500 18M6.500 9l4 9M25.500 9l-4 9M25.500 9l4 9" stroke={t.steel[2]} strokeWidth="1.300" />
    <path d="M1 17.500h11a5.500 5 0 0 1-11 0z" fill={t.blue[1]} />
    <path d="M20 17.500h11a5.500 5 0 0 1-11 0z" fill={t.red[1]} />
    <path d="M9 30a7 4 0 0 1 14 0z" fill={t.gold[1]} />
  </>
));

export const TargetIcon = icon('Target', (
  <>
    <circle cx="15" cy="17" r="13" fill={t.red[1]} />
    <path d="M24.200 7.800A13 13 0 0 1 5.800 26.200z" fill={t.red[2]} />
    <circle cx="15" cy="17" r="8.500" fill={t.cream[0]} />
    <circle cx="15" cy="17" r="4.500" fill={t.red[1]} />
    <path d="M15 17 25 7" stroke={t.dark[2]} strokeWidth="2.200" strokeLinecap="round" />
    <path d="m23 9 .5-5L27 1l.7 3.300L31 5l-3 3.500z" fill={t.blue[1]} />
  </>
));

export const BoltIcon = icon('Bolt', (
  <>
    <path d="M18.500 1 5 18h9l-2.500 13L27 13h-9.500z" fill={t.gold[1]} />
    <path d="m27 13-15.500 18L14 18l6.500-5z" fill={t.orange[1]} />
  </>
));

export const ThoughtIcon = icon('Thought', (
  <>
    <path d="M9.500 4A7 7 0 0 1 21 3.500a6.500 6.500 0 0 1 7 6.500 6.200 6.200 0 0 1-3 9.500 6.500 6.500 0 0 1-9 2 7 7 0 0 1-10.500-2A6.200 6.200 0 0 1 4 9 6 6 0 0 1 9.500 4z" fill={t.blue[1]} />
    <path d="M28 10a6.200 6.200 0 0 1-3 9.500 6.500 6.500 0 0 1-9 2 7 7 0 0 1-10.500-2C15 20 24 17 28 10z" fill={t.blue[2]} />
    <circle cx="8.500" cy="25" r="2.800" fill={t.blue[1]} />
    <circle cx="4" cy="29" r="1.700" fill={t.blue[2]} />
    <circle cx="10.500" cy="12" r="1.900" fill="#fff" /><circle cx="16" cy="12" r="1.900" fill="#fff" /><circle cx="21.500" cy="12" r="1.900" fill="#fff" />
  </>
));

export const CrownIcon = icon('Crown', (
  <>
    <path d="m2.500 8 7 6L16 4l6.500 10 7-6L27 24H5z" fill={t.gold[1]} />
    <path d="m16 4 6.500 10 7-6L27 24H16z" fill={t.gold[2]} />
    <circle cx="2.700" cy="7.500" r="2" fill={t.red[1]} /><circle cx="16" cy="3.500" r="2.200" fill={t.red[1]} /><circle cx="29.300" cy="7.500" r="2" fill={t.red[1]} />
    <rect x="5" y="24" width="22" height="4.500" rx="1.500" fill={t.gold[2]} />
    <circle cx="16" cy="19" r="2.300" fill={t.blue[1]} />
  </>
));

export const ShieldIcon = icon('Shield', (
  <>
    <path d="M16 1.500 28 5.500V15c0 8-5 13-12 15.500C9 28 4 23 4 15V5.500z" fill={t.steel[1]} />
    <path d="M16 5v22c-5.500-2.200-9-6.200-9-12V7.700z" fill={t.blue[1]} />
    <path d="M16 5l9 2.700V15c0 5.800-3.500 9.800-9 12z" fill={t.blue[2]} />
    <path d="m16 9.500 1.900 4 4.300.5-3.200 3 .9 4.300-3.900-2.200-3.900 2.200.9-4.300-3.200-3 4.300-.5z" fill={t.gold[1]} />
  </>
));

function sword(blade: string, edge: string) {
  return (
    <>
      <path d="M14 2.500 16 0l2 2.500V20h-4z" fill={blade} />
      <path d="m16 0 2 2.500V20h-2z" fill={edge} />
      <rect x="10.500" y="20" width="11" height="3" rx="1.500" fill={t.gold[1]} />
      <rect x="14.500" y="23" width="3" height="5.500" fill={t.wood[1]} />
      <circle cx="16" cy="29.500" r="2" fill={t.gold[2]} />
    </>
  );
}

export const SwordsIcon = icon('Swords', (
  <>
    <g transform="rotate(42 16 16)">{sword(t.steel[1], t.steel[2])}</g>
    <g transform="rotate(-42 16 16)">{sword(t.steel[0], t.steel[1])}</g>
  </>
));

export const BookIcon = icon('Book', (
  <>
    <path d="M5 5.500A3.500 3.500 0 0 1 8.500 2H27v24H8.500A3.500 3.500 0 0 0 5 29z" fill={t.green[1]} />
    <path d="M5 5.500A3.500 3.500 0 0 1 8.500 2H10v24H8.500A3.500 3.500 0 0 0 5 28z" fill={t.green[2]} />
    <path d="M8.500 25H27v5H8.500a2.500 2.500 0 0 1 0-5z" fill={t.cream[1]} />
    <path d="M8.500 29H27v1.500H8.500A3 3 0 0 1 5 27.500 3.500 3.500 0 0 0 8.500 29z" fill={t.green[2]} />
    <path d="M14 7h9v9h-9z" fill={t.cream[0]} />
    <path d="M14 7h4.500v4.500H14zM18.500 11.500H23V16h-4.500z" fill={t.green[2]} />
  </>
));

export const HeartIcon = icon('Heart', (
  <>
    <path d="M16 29S2.500 21 2.500 11.500A7.500 7.500 0 0 1 16 7a7.500 7.500 0 0 1 13.500 4.500C29.500 21 16 29 16 29z" fill={t.pink[1]} />
    <path d="M25 4.600a7.500 7.500 0 0 1 4.500 6.900C29.500 21 16 29 16 29s-5-3-8.800-7.500C18 21 25 15 25 4.600z" fill={t.pink[2]} />
    <path d="M6.500 11.500a3.700 3.700 0 0 1 3.200-3.700" fill="none" stroke="#fff" strokeWidth="2.200" strokeLinecap="round" />
  </>
));

export const ChipIcon = icon('Chip', (
  <>
    <path d="M9 1.500h3v29H9zM20 1.500h3v29h-3zM14.500 1.500h3v29h-3zM1.500 9h29v3h-29zM1.500 14.500h29v3h-29zM1.500 20h29v3h-29z" fill={t.steel[2]} />
    <rect x="5" y="5" width="22" height="22" rx="3" fill={t.green[2]} />
    <rect x="9" y="9" width="14" height="14" rx="2" fill={t.dark[1]} />
    <path d="M23 9v12a2 2 0 0 1-2 2H9z" fill={t.dark[2]} />
    <circle cx="12.500" cy="12.500" r="1.500" fill={t.gold[1]} />
  </>
));

export const PaintIcon = icon('Paint', (
  <>
    <path d="M16 2.500C7.500 2.500 1.500 8.500 1.500 16S7.500 29.500 15 29.500c3 0 3.500-2 2.500-4-1-2.200.5-4 3-4h4c3.500 0 6-2.500 6-6.500 0-7.500-6.500-12.500-14.500-12.500z" fill={t.wood[0]} />
    <path d="M30.500 15c0-1.500-.3-3-.8-4.200C28 17 22 18.500 18 19c-5 .7-4 5-6.500 10 1.100.3 2.300.5 3.500.5 3 0 3.500-2 2.500-4-1-2.200.5-4 3-4h4c3.500 0 6-2.500 6-6.500z" fill={t.wood[1]} />
    <circle cx="8" cy="16" r="2.700" fill={t.blue[1]} /><circle cx="11.500" cy="9.500" r="2.700" fill={t.green[1]} /><circle cx="19" cy="7.800" r="2.700" fill={t.gold[1]} /><circle cx="24.500" cy="12.500" r="2.700" fill={t.red[1]} />
  </>
));

export const BoxIcon = icon('Box', (
  <>
    <rect x="3" y="12" width="26" height="17" rx="2" fill={t.wood[0]} />
    <path d="M17 12h12v15a2 2 0 0 1-2 2H17z" fill={t.wood[1]} />
    <path d="M1.500 5.500A2 2 0 0 1 3.500 3.500h25a2 2 0 0 1 2 2V12h-29z" fill={t.wood[1]} />
    <path d="M1.500 9.500h29V12h-29z" fill={t.wood[2]} />
    <rect x="11" y="16" width="10" height="4" rx="2" fill={t.cream[0]} />
  </>
));

export const HourglassIcon = icon('Hourglass', (
  <>
    <path d="M8 4h16c0 6-2.500 9-6 12 3.500 3 6 6 6 12H8c0-6 2.500-9 6-12-3.500-3-6-6-6-12z" fill={t.steel[0]} />
    <path d="M10.500 9h11c-1 2.500-3 4.800-5.500 7-2.500-2.200-4.500-4.500-5.500-7zM16 19c3 2 5.500 4.500 6 9H10c.5-4.500 3-7 6-9z" fill={t.gold[1]} />
    <rect x="5" y="1.500" width="22" height="4" rx="1.500" fill={t.wood[1]} />
    <rect x="5" y="26.500" width="22" height="4" rx="1.500" fill={t.wood[1]} />
  </>
));

export const SnakeIcon = icon('Snake', (
  <>
    <path d="M27 26.500H11a5 5 0 0 1 0-10h9a4.500 4.500 0 0 0 0-9h-7" fill="none" stroke={t.green[2]} strokeWidth="6.500" strokeLinecap="round" />
    <path d="M27 25.500H11a5 5 0 0 1 0-10h9a4.500 4.500 0 0 0 0-9h-7" fill="none" stroke={t.green[1]} strokeWidth="4.500" strokeLinecap="round" />
    <path d="M3.500 7.500 0 5.800M3.500 7.500 0 9.200" stroke={t.red[1]} strokeWidth="1.500" strokeLinecap="round" />
    <ellipse cx="9" cy="7.500" rx="6" ry="4.800" fill={t.green[1]} />
    <circle cx="8" cy="5.800" r="1.300" fill={t.dark[2]} />
  </>
));
