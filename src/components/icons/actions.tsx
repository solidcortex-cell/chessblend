import { icon, tone as t } from './make';

export const HintIcon = icon('Hint', (
  <>
    <path d="M16 1.500A10.300 10.300 0 0 0 5.700 11.800c0 4.200 2.400 6.300 4 8.600.7 1 1 2.100 1 3.100h10.600c0-1 .3-2.100 1-3.100 1.600-2.300 4-4.400 4-8.600A10.300 10.300 0 0 0 16 1.500z" fill={t.gold[1]} />
    <path d="M21.500 3.100a10.300 10.300 0 0 1 4.800 8.700c0 4.200-2.400 6.300-4 8.600-.7 1-1 2.100-1 3.100H16c5-5 7-12.500 5.500-20.400z" fill={t.gold[2]} />
    <path d="M9.700 10.500c.3-2.300 1.800-4 4-4.700" fill="none" stroke="#fff" strokeWidth="2.200" strokeLinecap="round" />
    <rect x="10.500" y="23.500" width="11" height="3" rx="1" fill={t.steel[1]} />
    <rect x="11.500" y="26.500" width="9" height="2.500" rx="1" fill={t.steel[2]} />
    <path d="M13.500 29h5a2.500 2 0 0 1-5 0z" fill={t.dark[1]} />
  </>
));

export const UndoIcon = icon('Undo', (
  <>
    <path d="M12.500 3v5.500H18a10.500 10.500 0 0 1 0 21h-7.500V23H18a4 4 0 0 0 0-8h-5.500v5.500L2 11.700z" fill={t.blue[1]} />
    <path d="M28.500 19A10.500 10.500 0 0 1 18 29.500h-7.500V23H18a4 4 0 0 0 4-4z" fill={t.blue[2]} />
    <path d="M12.500 3v5.500L6.500 11.700H2z" fill={t.blue[0]} />
  </>
));

export const FlipIcon = icon('Flip', (
  <>
    <path d="m9.500 2.500 7.500 9h-4.500v15h-6v-15H2z" fill={t.green[1]} />
    <path d="m9.500 2.500 7.500 9h-4.500v15h-3z" fill={t.green[2]} />
    <path d="m22.500 29.500 7.500-9h-4.500v-15h-6v15H15z" fill={t.orange[1]} />
    <path d="m22.500 29.500 7.500-9h-4.500v-15h-3z" fill={t.orange[2]} />
  </>
));

/** The white flag. */
export const ResignIcon = icon('Resign', (
  <>
    <path d="M8 4.500c4-2.500 7.500-1.500 10.500 0s6 2 9.500 0v14c-3.500 2-6.500 1.500-9.500 0s-6.500-2.500-10.500 0z" fill={t.steel[0]} />
    <path d="M18.500 4.500c3 1.500 6 2 9.500 0v14c-3.500 2-6.500 1.500-9.500 0z" fill={t.steel[1]} />
    <rect x="4.500" y="2" width="4" height="28" rx="2" fill={t.wood[1]} />
    <path d="M6.500 2a2 2 0 0 1 2 2v24a2 2 0 0 1-2 2z" fill={t.wood[2]} />
  </>
));

export const DrawArrowIcon = icon('DrawArrow', (
  <>
    <path d="m4 22 17-17 6 6-17 17-8 2z" fill={t.gold[1]} />
    <path d="m7 25 17-17 3 3-17 17-8 2z" fill={t.gold[2]} />
    <path d="m21 5 2.200-2.200a2.800 2.800 0 0 1 4 0l2 2a2.800 2.800 0 0 1 0 4L27 11z" fill={t.pink[1]} />
    <path d="m18.500 7.500 2.500-2.500 6 6-2.500 2.500z" fill={t.steel[1]} />
    <path d="m4 22 6 6-8 2z" fill={t.cream[1]} />
    <path d="m2.900 26.500 2.600 2.600L2 30z" fill={t.dark[2]} />
  </>
));

export const HighlightIcon = icon('Highlight', (
  <>
    <rect x="2" y="26" width="28" height="4" rx="2" fill={t.gold[0]} />
    <path d="m9 17 12-14.500a2.500 2.500 0 0 1 3.500-.3l4 3.300a2.500 2.500 0 0 1 .3 3.500L17 23.500z" fill={t.red[1]} />
    <path d="m13 20.300 13.500-16.500 2 1.700a2.500 2.500 0 0 1 .3 3.500L17 23.500z" fill={t.red[2]} />
    <path d="m9 17 8 6.500-3.500 2.500H6.500z" fill={t.dark[1]} />
  </>
));

export const EraseIcon = icon('Erase', (
  <>
    <path d="M3 19.500 17 4.700a3 3 0 0 1 4.200 0l7.200 7a3 3 0 0 1 0 4.300L17 28h-6.500z" fill={t.pink[1]} />
    <path d="M11 11 17 4.700a3 3 0 0 1 4.200 0l7.200 7a3 3 0 0 1 0 4.300L22 22.500z" fill={t.blue[1]} />
    <path d="m16.700 16.800 8-8.300 3.700 3.200a3 3 0 0 1 0 4.300L22 22.500z" fill={t.blue[2]} />
    <path d="m6.800 23.600 9.900-6.800 5.300 5.700-5 5.500h-6.500z" fill={t.pink[2]} />
    <rect x="9" y="28" width="21" height="2.200" rx="1.100" fill={t.steel[1]} />
  </>
));

export const RobotIcon = icon('Robot', (
  <>
    <rect x="15" y="2.500" width="2" height="6" fill={t.steel[2]} />
    <circle cx="16" cy="3.200" r="2.500" fill={t.red[1]} />
    <rect x="1" y="14" width="5" height="8" rx="2" fill={t.steel[2]} />
    <rect x="26" y="14" width="5" height="8" rx="2" fill={t.steel[2]} />
    <rect x="4" y="8" width="24" height="20" rx="6" fill={t.teal[1]} />
    <path d="M22 8a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6H10a6 6 0 0 1-5-2.700C17 25 23 19 22 8z" fill={t.teal[2]} />
    <rect x="7.500" y="12" width="17" height="8" rx="4" fill={t.dark[2]} />
    <circle cx="12" cy="16" r="2" fill={t.gold[0]} />
    <circle cx="20" cy="16" r="2" fill={t.gold[0]} />
    <rect x="12" y="22.500" width="8" height="2.200" rx="1.100" fill={t.teal[0]} />
  </>
));

export const ExpandIcon = icon('Expand', (
  <>
    <path d="M3 3h10l-3.500 3.500 4 4-3 3-4-4L3 13zM29 3v10l-3.500-3.500-4 4-3-3 4-4L19 3z" fill={t.purple[1]} />
    <path d="M29 29H19l3.500-3.500-4-4 3-3 4 4L29 19zM3 29V19l3.500 3.500 4-4 3 3-4 4L13 29z" fill={t.purple[2]} />
  </>
));

export const ImportIcon = icon('Import', (
  <>
    <path d="M3 18h6l2 4h10l2-4h6v8.500a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" fill={t.blue[1]} />
    <path d="M3 24.500h26v2a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" fill={t.blue[2]} />
    <path d="M12.500 2h7v9H25l-9 9-9-9h5.500z" fill={t.green[1]} />
    <path d="M16 2h3.500v9H25l-9 9z" fill={t.green[2]} />
  </>
));

export const SaveIcon = icon('Save', (
  <>
    <path d="M7 4.500A2.500 2.500 0 0 1 9.500 2h13A2.500 2.500 0 0 1 25 4.500V30l-9-6.500L7 30z" fill={t.red[1]} />
    <path d="M16 2h6.500A2.500 2.500 0 0 1 25 4.500V30l-9-6.500z" fill={t.red[2]} />
    <path d="M10.500 5.500h4" stroke={t.red[0]} strokeWidth="2" strokeLinecap="round" />
  </>
));

export const OpenIcon = icon('Open', (
  <>
    <path d="M2 7a2.500 2.500 0 0 1 2.500-2.500h7l3 3.500H26a2.500 2.500 0 0 1 2.500 2.500V24H2z" fill={t.gold[2]} />
    <rect x="6" y="9.500" width="19" height="12" rx="1.500" fill={t.cream[0]} />
    <path d="M1.500 14.500h29L28 26a2.500 2.500 0 0 1-2.500 2H5.500A2.500 2.500 0 0 1 3 26z" fill={t.gold[1]} />
    <path d="M2.700 24h25.700l-.4 2a2.500 2.500 0 0 1-2.500 2h-20A2.500 2.500 0 0 1 3 26z" fill={t.gold[2]} />
  </>
));

const STAR = 'm16 2 4.300 9 9.700 1.300-7.100 6.800 1.800 9.900L16 24.200 7.300 29l1.800-9.900L2 12.300 11.700 11z';

export const StarIcon = icon('Star', (
  <>
    <path d={STAR} fill={t.gold[1]} />
    <path d="M16 2v22.200L24.700 29l-1.800-9.900 7.100-6.800-9.700-1.300z" fill={t.gold[2]} />
  </>
));

export const StarOffIcon = icon('StarOff', <path d={STAR} fill={t.steel[1]} />);

export const TrashIcon = icon('Trash', (
  <>
    <path d="M6 10h20l-1.700 17.300A3 3 0 0 1 21.300 30H10.700a3 3 0 0 1-3-2.700z" fill={t.steel[1]} />
    <path d="M17 10h9l-1.700 17.300A3 3 0 0 1 21.300 30H16c1.500-6 1.500-13 1-20z" fill={t.steel[2]} />
    <path d="M11.500 14.500 12.300 25M20.500 14.500 19.700 25M16 14.500V25" stroke={t.dark[0]} strokeWidth="1.800" strokeLinecap="round" />
    <path d="M12 2h8l1 3h6a1.500 1.500 0 0 1 1.500 1.500V10h-25V6.500A1.500 1.500 0 0 1 5 5h6z" fill={t.red[1]} />
    <path d="M3.500 7.800h25V10h-25z" fill={t.red[2]} />
  </>
));

export const FilterIcon = icon('Filter', (
  <>
    <path d="M2 6h28L19.500 18v9l-7 3.500V18z" fill={t.purple[1]} />
    <path d="M19 6h11L19.500 18v9L16 28.800c1-8 2-15 3-22.800z" fill={t.purple[2]} />
    <ellipse cx="16" cy="6" rx="14" ry="3.500" fill={t.purple[0]} />
  </>
));

export const GiftIcon = icon('Gift', (
  <>
    <path d="M15.500 9C9 9 6 7 6.500 4.500S12 1 15.500 9zM16.500 9C23 9 26 7 25.500 4.500S20 1 16.500 9z" fill={t.gold[2]} />
    <rect x="4" y="14" width="24" height="16" rx="2" fill={t.red[1]} />
    <path d="M18.500 14H28v14a2 2 0 0 1-2 2h-7.500z" fill={t.red[2]} />
    <rect x="2" y="8.500" width="28" height="7" rx="2" fill={t.red[0]} />
    <rect x="13" y="8.500" width="6" height="21.500" fill={t.gold[1]} />
  </>
));

export const DiceIcon = icon('Dice', (
  <>
    <path d="m16 1.500 13 7-13 7-13-7z" fill={t.red[0]} />
    <path d="m3 8.500 13 7v15l-13-7z" fill={t.red[1]} />
    <path d="m29 8.500-13 7v15l13-7z" fill={t.red[2]} />
    <g fill="#fff">
      <ellipse cx="16" cy="8.500" rx="2.400" ry="1.400" />
      <ellipse cx="6.800" cy="15" rx="1.400" ry="1.900" /><ellipse cx="12.200" cy="24" rx="1.400" ry="1.900" />
      <ellipse cx="25.500" cy="14.500" rx="1.400" ry="1.900" /><ellipse cx="22.500" cy="19.500" rx="1.400" ry="1.900" /><ellipse cx="19.500" cy="24.500" rx="1.400" ry="1.900" />
    </g>
  </>
));
