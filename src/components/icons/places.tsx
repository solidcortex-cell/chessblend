import { icon, tone as t } from './make';

/** A pawn standing on a small board. */
export const PlayIcon = icon('Play', (
  <>
    <path d="M1.5 21.5 16 14.5l14.5 7V24L16 31 1.5 24z" fill={t.wood[2]} />
    <path d="M16 28.5V31l14.5-7v-2.5z" fill={t.wood[1]} />
    <path d="m16 14.5 14.5 7-14.5 7-14.5-7z" fill={t.cream[1]} />
    <path d="m16 14.5 7.25 3.5L16 21.5 8.75 18zM16 21.5l7.25 3.5L16 28.5 8.75 25z" fill={t.green[1]} />
    <path d="M9.5 21.2c0-2 1.6-2.8 2.7-4 1.2-1.300 1.700-3.200 1.700-5.200h4.200c0 2 .5 3.900 1.700 5.200 1.100 1.200 2.700 2 2.700 4 0 1.700-2.900 2.800-6.500 2.800s-6.500-1.100-6.500-2.800z" fill={t.red[1]} />
    <path d="M16 12h2.100c0 2 .5 3.900 1.700 5.200 1.100 1.200 2.700 2 2.700 4 0 1.700-2.900 2.800-6.500 2.800 2.500-3 2.500-8 0-12z" fill={t.red[2]} />
    <ellipse cx="16" cy="12" rx="4.600" ry="1.700" fill={t.red[2]} />
    <circle cx="16" cy="6.500" r="5" fill={t.red[1]} />
    <path d="M18.500 2.200a5 5 0 0 1-4.800 8.700c3.800-.8 5.600-4.700 4.800-8.700z" fill={t.red[2]} />
    <circle cx="14.200" cy="4.800" r="1.600" fill={t.red[0]} />
  </>
));

/** A chess clock. */
export const GamesIcon = icon('Games', (
  <>
    <rect x="6" y="5.500" width="7" height="5" rx="1.500" fill={t.red[1]} />
    <rect x="19" y="3.500" width="7" height="7" rx="1.500" fill={t.gold[1]} />
    <rect x="1.500" y="8.500" width="29" height="19" rx="4" fill={t.wood[1]} />
    <path d="M1.500 21.500h29v2a4 4 0 0 1-4 4h-21a4 4 0 0 1-4-4z" fill={t.wood[2]} />
    <path d="M5.500 8.500h21a4 4 0 0 1 4 4v.5h-29v-.5a4 4 0 0 1 4-4z" fill={t.wood[0]} />
    <circle cx="9.500" cy="18" r="6" fill={t.cream[0]} />
    <circle cx="22.500" cy="18" r="6" fill={t.cream[0]} />
    <path d="M13.700 13.700a6 6 0 0 1-8.500 8.500zM26.700 13.700a6 6 0 0 1-8.500 8.500z" fill={t.cream[1]} />
    <path d="M9.500 14v4l2.800 1.800M22.500 14v4l-2.800-1.800" fill="none" stroke={t.dark[2]} strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="5" y="27" width="5" height="2.500" rx="1" fill={t.dark[1]} />
    <rect x="22" y="27" width="5" height="2.500" rx="1" fill={t.dark[1]} />
  </>
));

/** A magnifying glass over board squares. */
export const StudyIcon = icon('Study', (
  <>
    <path d="m19 21.500 3-3 8 7.500a2.800 2.800 0 0 1-4 4z" fill={t.wood[1]} />
    <path d="m20.500 23 1.800-1.800 7.900 7.600a2.800 2.800 0 0 1-4.200 1.200z" fill={t.wood[2]} />
    <circle cx="13" cy="13" r="12" fill={t.gold[1]} />
    <path d="M21.500 4.500a12 12 0 0 1-17 17z" fill={t.gold[2]} />
    <circle cx="13" cy="13" r="9" fill={t.blue[0]} />
    <path d="M13 4v9H4a9 9 0 0 1 9-9zM13 22v-9h9a9 9 0 0 1-9 9z" fill={t.blue[1]} />
    <path d="M6.500 11.500c.5-2.500 2.300-4.500 5-5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
  </>
));

/** Two players. */
export const PlayersIcon = icon('Players', (
  <>
    <circle cx="21.500" cy="8.500" r="5" fill={t.orange[1]} />
    <path d="M24 4.200a5 5 0 0 1-4.800 8.700c3.800-.8 5.600-4.700 4.800-8.700z" fill={t.orange[2]} />
    <path d="M13 26c0-6.500 3.500-11 8.500-11s9 4.500 9 11z" fill={t.orange[1]} />
    <path d="M21.500 15c5 0 9 4.500 9 11h-6c0-5-.8-9-3-11z" fill={t.orange[2]} />
    <circle cx="11.500" cy="11" r="5.700" fill={t.blue[1]} />
    <path d="M14.300 6a5.700 5.700 0 0 1-5.400 10c4.300-1 6.400-5.400 5.400-10z" fill={t.blue[2]} />
    <circle cx="9.400" cy="9" r="1.700" fill={t.blue[0]} />
    <path d="M1.500 29.500c0-7 4-11.500 10-11.500s10 4.500 10 11.500z" fill={t.blue[1]} />
    <path d="M11.500 18c6 0 10 4.500 10 11.500h-6.700c0-5.200-.8-9.300-3.300-11.500z" fill={t.blue[2]} />
  </>
));

export const SettingsIcon = icon('Settings', (
  <>
    {[0, 45, 90, 135].map((angle) => (
      <rect key={angle} x="13" y="1.500" width="6" height="29" rx="1.800" fill={angle < 90 ? t.steel[2] : t.steel[1]} transform={`rotate(${angle} 16 16)`} />
    ))}
    <circle cx="16" cy="16" r="10.500" fill={t.steel[1]} />
    <path d="M23.400 8.600a10.500 10.500 0 0 1-14.800 14.800z" fill={t.steel[2]} />
    <circle cx="16" cy="16" r="5.500" fill={t.blue[1]} />
    <path d="M19.900 12.100a5.500 5.500 0 0 1-7.800 7.800z" fill={t.blue[2]} />
  </>
));

export const SunIcon = icon('Sun', (
  <>
    {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
      <path key={angle} d="m16 .8 2.800 5.200h-5.600z" fill={t.orange[1]} transform={`rotate(${angle} 16 16)`} />
    ))}
    <circle cx="16" cy="16" r="8.500" fill={t.gold[1]} />
    <path d="M22 10a8.500 8.500 0 0 1-12 12z" fill={t.gold[2]} />
    <circle cx="13" cy="13" r="2" fill={t.gold[0]} />
  </>
));

export const MoonIcon = icon('Moon', (
  <>
    <path d="M19 3A13.200 13.200 0 1 0 29 20.500 11.500 11.500 0 0 1 19 3z" fill={t.purple[1]} />
    <path d="M5.500 23.500A13.200 13.200 0 0 0 29 20.500c-8.500 4.500-17.500 5-23.500 3z" fill={t.purple[2]} />
    <path d="m25 4 1.300 2.900 2.900 1.300-2.900 1.300L25 12.400l-1.300-2.900-2.900-1.300 2.900-1.300z" fill={t.gold[1]} />
  </>
));

/** A jar with three layers: the blend. */
export const MixIcon = icon('Mix', (
  <>
    <rect x="9" y="1.500" width="14" height="4.500" rx="1.500" fill={t.dark[1]} />
    <path d="M7 6h18l-2 20a3.500 3.500 0 0 1-3.500 3.200h-7A3.500 3.500 0 0 1 9 26z" fill={t.steel[0]} />
    <path d="M7.600 11.500h16.800L23.800 17H8.200z" fill={t.red[1]} />
    <path d="M8.200 17h15.600l-.5 5.500H8.700z" fill={t.gold[1]} />
    <path d="M8.700 22.500h14.600l-.4 3.700A3.500 3.500 0 0 1 19.500 29.200h-7A3.500 3.500 0 0 1 9 26z" fill={t.blue[1]} />
    <path d="M19 11.500h5.400L22.900 26.200a3.500 3.500 0 0 1-3.400 3H17c1.500-5 2-11 2-17.700z" fill="#16203a" opacity=".16" />
    <path d="m10.700 8.500 1 13" stroke="#fff" strokeWidth="1.800" strokeLinecap="round" opacity=".8" />
  </>
));

export const GlobeIcon = icon('Globe', (
  <>
    <circle cx="16" cy="14" r="12" fill={t.blue[1]} />
    <path d="M24.500 5.500a12 12 0 0 1-17 17z" fill={t.blue[2]} />
    <path d="M9 5c3-1.500 6-1 8 .5s0 3.500-2 4 .500 2.500-1.500 4.500-4 0-5.500 2-3.500-.5-3.900-3C4.500 9.500 6 6.500 9 5zM21 12c2-1.500 5-1.500 6.800-.5.700 4-1 8.500-4.300 11-2-.5-1.500-3-3-4.500s-1.500-4.500.5-6z" fill={t.green[1]} />
    <path d="M15 26h2v2h5a1 1 0 0 1 1 1v1.500H9V29a1 1 0 0 1 1-1h5z" fill={t.wood[1]} />
  </>
));

const PAWN = 'M16 1.500a6.500 6.500 0 0 1 4.300 11.400h1.200a1.500 1.500 0 0 1 0 3h-1.700c.2 3.800 1.500 6 3.700 8 1.600 1.400 2.500 2.900 2.500 4.600 0 1.100-.9 2-2 2H8a2 2 0 0 1-2-2c0-1.700.9-3.200 2.500-4.600 2.200-2 3.500-4.200 3.700-8h-1.700a1.500 1.500 0 0 1 0-3h1.200A6.500 6.500 0 0 1 16 1.500z';

/** The logo: one pawn made of three players. */
export const LogoIcon = icon('Logo', (
  <>
    <clipPath id="logo-pawn"><path d={PAWN} /></clipPath>
    <g clipPath="url(#logo-pawn)">
      <path d="M0 0h12.300v32H0z" fill={t.red[1]} />
      <path d="M12.300 0h7.400v32h-7.400z" fill={t.gold[1]} />
      <path d="M19.700 0H32v32H19.700z" fill={t.blue[1]} />
    </g>
  </>
));
