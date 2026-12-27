/**
 * The home cut open like a doll's house: its real rooms, the paper that was up when you came, the things you put in them
 * and whatever is wrong with the place. An evening scene, lit from inside. Rooms can be clicked; the page also lists them
 * as ordinary buttons for keyboard and gamepad.
 */
import type { ReactNode } from 'react';
import { ymdFromDay } from '../../engine/calendar';
import type { GameState } from '../../engine/state';
import { openCatch } from '../../systems/homeMarket';
import { marksHere } from '../../systems/homeLife';
import { placeOf } from '../../systems/homeState';
import { drawArt } from './furnitureArt';
import { ROOM_H, SINK, cutawayOf, type Paper, type RoomBox } from './cutawayLayout';

const BASE: Record<Paper['id'], [string, string]> = {
  distemper: ['#b9a98a', '#a39272'], floral: ['#c9b698', '#a8705f'], atomic: ['#c6cbb8', '#c98846'], loud: ['#c98a3c', '#8e4a22'], border: ['#dcc3ae', '#9a6b78'], magnolia: ['#e2d8c4', '#cfc3aa'], plain: ['#aab3b2', '#98a2a2'], institution: ['#8b978c', '#5f6e63'],
};

function PaperDefs({ paper }: { paper: Paper }) {
  const [base, mark] = BASE[paper.id];
  return (
    <defs>
      <pattern id="hp-paper" width={paper.id === 'loud' ? 34 : 22} height={paper.id === 'loud' ? 34 : 22} patternUnits="userSpaceOnUse">
        <rect width="34" height="34" fill={base} />
        {paper.id === 'floral' && <g fill={mark} opacity={0.55}><circle cx="6" cy="6" r="2.2" /><circle cx="3.6" cy="8.4" r="1.4" /><circle cx="8.6" cy="8.2" r="1.4" /><circle cx="17" cy="17" r="2.2" /><path d="M6 9v5M17 20v2" stroke="#6c7a55" strokeWidth="1" /></g>}
        {paper.id === 'atomic' && <g stroke={mark} strokeWidth="1" opacity={0.6}><path d="M11 3v14M4 10h14M6 5l10 10M16 5L6 15" /><circle cx="11" cy="10" r="2" fill={mark} stroke="none" /></g>}
        {paper.id === 'loud' && <g fill="none" stroke={mark} opacity={0.65}><circle cx="17" cy="17" r="12" strokeWidth="4" /><circle cx="17" cy="17" r="4" fill="#e7b75c" stroke="none" /></g>}
        {paper.id === 'border' && <path d="M5 0V22M16 0V22" stroke={mark} strokeWidth="1" opacity={0.3} />}
        {paper.id === 'distemper' && <circle cx="6" cy="9" r="0.8" fill={mark} />}
      </pattern>
      <pattern id="hp-tiles" width="13" height="13" patternUnits="userSpaceOnUse"><rect width="13" height="13" fill={paper.year < 1970 ? '#cfd3c8' : paper.year < 1985 ? '#b9c39a' : '#d7dee0'} /><path d="M0 0H13M0 0V13" stroke="rgba(40,50,50,.28)" strokeWidth="1" /></pattern>
      <pattern id="hp-boards" width="46" height="16" patternUnits="userSpaceOnUse"><rect width="46" height="16" fill="#7a553a" /><path d="M0 8H46M0 0H46M14 0V8M36 8V16" stroke="#54371f" strokeWidth="1" /></pattern>
      <pattern id="hp-brick" width="24" height="12" patternUnits="userSpaceOnUse"><rect width="24" height="12" fill="#6b3f33" /><path d="M0 0H24M0 6H24M6 0V6M18 6V12" stroke="#4c2a22" strokeWidth="1.2" /></pattern>
      <radialGradient id="home-glow"><stop offset="0" stopColor="#ffdf9a" stopOpacity="0.55" /><stop offset="1" stopColor="#ffdf9a" stopOpacity="0" /></radialGradient>
      <linearGradient id="hp-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1b1410" stopOpacity="0.42" /><stop offset="0.45" stopColor="#1b1410" stopOpacity="0.06" /><stop offset="1" stopColor="#1b1410" stopOpacity="0.28" /></linearGradient>
    </defs>
  );
}

/** The window: an evening sky, bare or leafy by the month, and whatever the catch puts outside it. */
function Window({ x, y, w = 46, h = 50, view, month }: { x: number; y: number; w?: number; h?: number; view?: 'railway' | 'wall' | 'brick' | 'pub' | 'bars'; month: number }) {
  const winter = month <= 2 || month === 12;
  return (
    <g transform={`translate(${x - w / 2} ${y})`}>
      <rect x={-4} y={-4} width={w + 8} height={h + 8} fill="#efe7d6" rx={1} />
      <svg width={w} height={h} overflow="hidden">
      <rect width={w} height={h} fill={winter ? '#22304a' : month >= 5 && month <= 8 ? '#5a6d92' : '#34436a'} />
      {view === 'wall' ? <><rect y={h * 0.42} width={w} height={h * 0.58} fill="#9b9d98" /><rect y={h * 0.38} width={w} height={5} rx={2.5} fill="#b6b8b2" /></>
        : view === 'railway' ? <><rect y={h * 0.66} width={w} height={h * 0.34} fill="#1d2126" /><rect x={-0} y={h * 0.4} width={w} height={h * 0.26} fill="#57322c" /><path d={`M4 ${h * 0.45}h9v7h-9zM18 ${h * 0.45}h9v7h-9zM32 ${h * 0.45}h9v7h-9z`} fill="#ffd98a" /></>
          : view === 'pub' ? <><rect y={h * 0.72} width={w} height={h * 0.28} fill="#1c2027" /><rect x={w * 0.55} y={h * 0.46} width={14} height={14} fill="#c8553d" /><circle cx={w * 0.55 + 7} cy={h * 0.46 + 7} r={4} fill="#ffd98a" /></>
            : <><path d={`M0 ${h * 0.72}h9v-8h7v5h8v-11h8v8h7v-5h7V${h}H0Z`} fill="#1c222e" /><circle cx={w * 0.76} cy={h * 0.22} r={3.4} fill="#efe6c6" /><path d={`M4 ${h}V${h * 0.46}M4 ${h * 0.62}l7 -8M4 ${h * 0.7}l-4 -6`} stroke="#151a22" strokeWidth={1.6} />{!winter && <circle cx={5} cy={h * 0.45} r={8} fill={month >= 9 ? '#7a4a24' : '#2c4a36'} />}</>}
      {winter && view !== 'wall' && <path d="M8 9l0 0M21 16l0 0M33 8l0 0M38 23l0 0M14 25l0 0M27 28l0 0" stroke="#eef2f6" strokeWidth={2.2} strokeLinecap="round" />}
      </svg>
      <path d={view === 'bars' ? `M${w * 0.2} 0V${h}M${w * 0.4} 0V${h}M${w * 0.6} 0V${h}M${w * 0.8} 0V${h}` : `M${w / 2} 0V${h}M0 ${h / 2}H${w}`} stroke={view === 'bars' ? '#2e3236' : '#efe7d6'} strokeWidth={view === 'bars' ? 3 : 2.4} />
      <rect x={-7} y={h + 4} width={w + 14} height={4} fill="#dcd2bd" />
    </g>
  );
}

const beds = (w: number, n: number, blanket: string) => Array.from({ length: n }, (_, i) => <g key={i} transform={`translate(${((i + 0.5) / n) * w} ${ROOM_H - 15})`}>
  <path d="M-48 0V-34M38 0V-24M-48 -14H38" stroke="#4a5055" strokeWidth={3} fill="none" /><rect x={-47} y={-23} width={85} height={9} rx={3} fill="#d9d4c6" /><rect x={-20} y={-26} width={58} height={12} rx={2} fill={blanket} /><rect x={-45} y={-29} width={20} height={7} rx={3} fill="#f1ede2" />
  <rect x={46} y={-44} width={18} height={44} fill="#5f6b62" /><path d="M50 -38h10M50 -33h10" stroke="#3f4841" strokeWidth={1.6} />
</g>);

/** What is built in: the bath, the sink, the bunk. */
function Fixtures({ box, year }: { box: RoomBox; year: number }): ReactNode {
  const { room, w } = box;
  const floor = ROOM_H - 15;
  const suite = year >= 1968 && year < 1988 ? '#9fa66b' : '#eceae3';
  switch (room.type) {
    case 'bath': return <g transform={`translate(0 ${floor})`}>
      <path d={`M${w * 0.06} -26H${w * 0.55}Q${w * 0.55} 0 ${w * 0.46} 0H${w * 0.14}Q${w * 0.06} 0 ${w * 0.06} -26Z`} fill={suite} /><path d={`M${w * 0.05} -27H${w * 0.56}`} stroke="#c9c5ba" strokeWidth={3} strokeLinecap="round" /><path d={`M${w * 0.1} -27v-9h7`} stroke="#aab2b8" strokeWidth={2.4} fill="none" />
      <path d={`M${w * 0.63} 0v-15h15v15zM${w * 0.62} -15h18`} fill={suite} stroke={suite} strokeWidth={3} /><rect x={w * 0.63 - 1} y={-38} width={17} height={16} rx={2} fill={suite} />
      <path d={`M${w * 0.8} -34h20q0 11 -8 11v23h-5v-23q-7 0 -7 -11z`} fill={suite} />
    </g>;
    case 'kitchen': return <g transform={`translate(${w * SINK} ${floor})`}><rect x={-22} y={-34} width={44} height={34} fill={year < 1965 ? '#7d6147' : '#c9c2b2'} /><rect x={-24} y={-37} width={48} height={5} fill="#e9e6de" /><path d="M0 -30V-3M-12 -37v-9h8" stroke="rgba(30,30,30,.5)" strokeWidth={1.6} fill="none" /></g>;
    case 'cell': return <g transform={`translate(0 ${floor})`}><path d={`M20 -20H${w * 0.48}M20 -62H${w * 0.48}`} stroke="#3e464c" strokeWidth={6} /><path d={`M22 0V-86M${w * 0.47} 0V-86`} stroke="#3e464c" strokeWidth={4} /><rect x={28} y={-31} width={w * 0.38} height={9} rx={3} fill="#a7adb0" /><rect x={28} y={-73} width={w * 0.38} height={9} rx={3} fill="#a7adb0" /><path d={`M${w * 0.62} 0v-24h36M${w * 0.62 + 34} 0v-24`} stroke="#5d6a70" strokeWidth={4} fill="none" /><path d={`M${w * 0.88} 0v-20h16v20z`} fill="#c7ccce" /></g>;
    case 'bunks': return <g>{beds(w, 3, '#5f6b4c')}</g>;
    case 'dorm': return <g>{beds(w, 3, '#6d5a7c')}</g>;
    default: return null;
  }
}

/** What the building came with: a rail and a fireplace, a radiator, a door, something at the window. */
function Bones({ box, built, heated, tint, cloth, winX }: { box: RoomBox; built: number; heated: boolean; tint: string; cloth: string; winX: number }): ReactNode {
  const { room, w, pieces } = box;
  const floor = ROOM_H - 15;
  const wet = room.type === 'bath' || room.type === 'kitchen';
  const old = built < 1939;
  const doorAt = room.type === 'living' ? 0.13 : room.type === 'bedsit' ? 0.67 : room.type === 'bed' ? 0.76 : room.type === 'dining' ? 0.85 : room.type === 'study' ? 0.86 : room.type === 'kitchen' ? 0.62 : undefined;
  const hearth = old && (room.type === 'living' || room.type === 'bedsit' || room.type === 'dining') && !pieces.some((p) => p.model.slot === 'heat');
  const hearthAt = room.type === 'bedsit' ? 0.54 : room.type === 'living' ? 0.62 : 0.3;
  const x = w * winX;
  return (
    <g>
      {!wet && <rect width={w} height={ROOM_H} fill={tint} opacity={0.2} />}
      {!wet && old && <><rect width={w} height={9} fill="#eee5d2" opacity={0.85} /><path d={`M0 9H${w}M0 ${ROOM_H * 0.17}H${w}`} stroke="#cdbf9f" strokeWidth={2.2} /><path d={`M0 11H${w}`} stroke="#8c7d62" strokeWidth={0.8} opacity={0.6} /></>}
      {!wet && !old && <rect width={w} height={4} fill="#eee5d2" opacity={0.6} />}
      {doorAt !== undefined && <g transform={`translate(${w * doorAt} ${floor})`}><rect x={-19} y={-88} width={38} height={88} fill="#e8dfcb" /><rect x={-15.5} y={-85} width={31} height={85} fill={old ? '#6b4a33' : built < 1980 ? '#c9b28a' : '#e2ddd0'} />
        <path d={old ? 'M-11 -80h9v32h-9zM2 -80h9v32h-9zM-11 -40h9v32h-9zM2 -40h9v32h-9z' : 'M-11 -78h22v26h-22zM-11 -44h22v34h-22z'} fill="none" stroke="#2b1c12" strokeWidth={1} opacity={old ? 0.7 : 0.25} /><circle cx={11.5} cy={-41} r={1.6} fill="#d9b765" /></g>}
      {!wet && <g transform={`translate(${x} ${ROOM_H * 0.2 - 9})`}><path d="M-40 0H40" stroke={old ? '#7a5a34' : '#c3c8ca'} strokeWidth={2.4} strokeLinecap="round" /><path d="M-38 1h15q-1 30 -7 62h-8zM38 1h-15q1 30 7 62h8z" fill={cloth} /><path d="M-34 3v58M-29 3v52M34 3v58M29 3v52" stroke="#000" strokeWidth={1} opacity={0.2} /></g>}
      {(heated || built >= 1985) && !wet && <g transform={`translate(${x} ${floor - 4})`}><rect x={-26} y={-24} width={52} height={21} rx={2} fill="#e9e6dc" /><path d={Array.from({ length: 9 }, (_, i) => `M${-21 + i * 5.2} -21v15`).join('')} stroke="#b9b5a6" strokeWidth={1.2} /></g>}
      {hearth && <g transform={`translate(${w * hearthAt} ${floor})`}><path d="M-27 0v-46h-4v-6h62v6h-4v46h-12v-32h-30v32z" fill="#e6dcc6" /><rect x={-15} y={-32} width={30} height={32} fill="#1d1614" /><path d="M-10 -2q-2 -9 3 -13q1 5 3 6q0 -9 5 -13q-1 8 4 11q4 4 2 9z" fill="#e88a3a" /><path d="M-4 -2q0 -6 4 -9q3 4 3 9z" fill="#ffd98a" /><ellipse cx={0} cy={-6} rx={38} ry={26} fill="url(#home-glow)" opacity={0.6} /><rect x={-6} y={-64} width={9} height={12} rx={1} fill="#6b4a33" /><circle cx={-1.5} cy={-58.5} r={3.2} fill="#efe7d6" /><path d="M14 -52v-9l3 -3l3 3v9z" fill="#8a9fa0" /></g>}
    </g>
  );
}
const TINTS = ['#4f7f86', '#a8623f', '#6a7f4b', '#8a5478', '#b99a3f', '#4c5f8f', '#9a4a4a', '#c9c2ae'];
const steady = (id: string, n: number): number => { let h = 7; for (const c of id) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return h % n; };

function RoomView({ box, paper, on, onPick, view, month, tired, damp, winterLight, marks, built, heated, home }: { built: number; heated: boolean; home: string; box: RoomBox; paper: Paper; on: boolean; onPick?: (() => void) | undefined; view?: 'railway' | 'wall' | 'pub' | undefined; month: number; tired: boolean; damp: boolean; winterLight: boolean; marks: number[] }) {
  const { room, x, y, w, pieces } = box;
  const wet = room.type === 'bath' || room.type === 'kitchen';
  const bare = room.type === 'cell' || room.type === 'bunks' || room.type === 'dorm';
  const winX = room.type === 'bedsit' ? 0.42 : room.type === 'kitchen' ? 0.47 : room.type === 'bath' ? 0.3 : room.type === 'cell' ? 0.7 : room.type === 'living' ? 0.5 : 0.52;
  const lit = pieces.some((p) => p.model.slot === 'light');
  if (room.type === 'garden') {
    return (
      <g transform={`translate(${x} ${y})`} className={`hc-room${on ? ' on' : ''}`} onClick={onPick}>
        <rect width={w} height={ROOM_H} fill="transparent" />
        <path d={`M4 ${ROOM_H - 62}H${w}V${ROOM_H - 12}H4Z`} fill="#4d3a2b" />
        <path d={Array.from({ length: Math.floor(w / 14) }, (_, i) => `M${10 + i * 14} ${ROOM_H - 66}V${ROOM_H - 12}`).join('')} stroke="#382a1f" strokeWidth={2} />
        <path d={`M0 ${ROOM_H - 16}H${w}V${ROOM_H}H0Z`} fill={month <= 2 || month === 12 ? '#56685a' : '#4c7544'} />
        {pieces.map((p) => <g key={p.key} transform={`translate(${p.x} ${ROOM_H - 8})`} className={p.condition < 35 ? 'worn' : ''}>{drawArt(p.model.art, paper.cloth)}</g>)}
        <rect className="hc-edge" x={2} y={2} width={w - 4} height={ROOM_H - 4} rx={3} />
      </g>
    );
  }
  return (
    <g transform={`translate(${x} ${y})`} className={`hc-room${on ? ' on' : ''}`} onClick={onPick}>
      <svg width={w} height={ROOM_H} overflow="hidden">
      <rect width={w} height={ROOM_H} fill={bare ? BASE.institution[0] : wet ? 'url(#hp-tiles)' : 'url(#hp-paper)'} />
      {wet && <rect width={w} height={ROOM_H * 0.42} fill={BASE[paper.id][0]} />}
      {bare && <rect y={ROOM_H * 0.5} width={w} height={ROOM_H * 0.5} fill={BASE.institution[1]} />}
      {paper.id === 'border' && !wet && !bare && <rect y={ROOM_H * 0.56} width={w} height={7} fill="#9a6b78" opacity={0.7} />}
      <rect y={ROOM_H - 26} width={w} height={6} fill={bare ? '#434c46' : '#e4dac6'} />
      <rect y={ROOM_H - 20} width={w} height={20} fill={wet ? '#6f6a5e' : bare ? '#4c5250' : 'url(#hp-boards)'} />
      {!wet && !bare && built >= 1960 && <rect y={ROOM_H - 20} width={w} height={20} fill={built < 1996 ? paper.cloth : '#b99a72'} opacity={built < 1996 ? 0.9 : 0.55} />}
      <Window x={w * winX} y={ROOM_H * (room.type === 'bath' ? 0.16 : 0.2)} w={room.type === 'bath' ? 28 : 46} h={room.type === 'bath' ? 32 : 46} view={room.type === 'cell' ? 'bars' : view} month={month} />
      {!bare && <Bones box={box} built={built} heated={heated} winX={winX} tint={TINTS[steady(home + room.id, TINTS.length)]!} cloth={TINTS[steady(home, TINTS.length)]!} />}
      {damp && !wet && !bare && <g opacity={0.5}><ellipse cx={w * 0.94} cy={ROOM_H * 0.2} rx={24} ry={30} fill="#5b5a3c" opacity={0.55} /><ellipse cx={w * 0.9} cy={ROOM_H * 0.34} rx={13} ry={19} fill="#4a4a33" opacity={0.6} /></g>}
      {tired && <path d={`M${w * 0.08} 0l6 16l-5 12l9 14M${w * 0.86} 0l-5 20l7 10`} stroke="#3a2c22" strokeWidth={1.3} fill="none" opacity={0.75} />}
      <Fixtures box={box} year={paper.year} />
      {marks.length > 0 && <g transform={`translate(${w * 0.985} ${ROOM_H - 20})`}><rect x={-7} y={-112} width={9} height={112} fill="#eee6d5" />{marks.map((cm, i) => <path key={i} d={`M-6 ${-cm * 0.6}h6`} stroke="#4b4640" strokeWidth={1.2} />)}</g>}
      {pieces.map((p) => <g key={p.key} transform={`translate(${p.x} ${p.y})`} className={p.condition < 35 ? 'worn' : ''}>{drawArt(p.model.art, paper.cloth)}</g>)}
      {!lit && !bare && <g><path d={`M${w * 0.5} 0V13`} stroke="#2b241f" strokeWidth={1.4} /><circle cx={w * 0.5} cy={16} r={3.2} fill="#ffe7ae" /><circle cx={w * 0.5} cy={16} r={26} fill="url(#home-glow)" /></g>}
      <rect width={w} height={ROOM_H} fill="url(#hp-shade)" opacity={lit ? 0.75 : winterLight ? 1.15 : 1} />
      </svg>
      <rect className="hc-edge" x={2} y={2} width={w - 4} height={ROOM_H - 4} rx={2} />
    </g>
  );
}

export function HomeCutaway({ state, room, onRoom }: { state: GameState; room?: string | undefined; onRoom?: (id: string) => void }) {
  const place = placeOf(state);
  const d = place.dwelling;
  const cut = cutawayOf(state);
  const month = ymdFromDay(state.day).month;
  const snag = openCatch(d).comfort < 0 ? d.catch : 'plain';
  const view = snag === 'railway' ? 'railway' : snag === 'the_wall' ? 'wall' : snag === 'pub' ? 'pub' : undefined;
  const pad = 26;
  const { bodyW, roofH, height } = cut;
  const left = pad;
  const heights = marksHere(state).map((m) => m.cm);
  const institution = place.status === 'cell' || place.status === 'barracks';
  const wide = left * 2 + cut.width;
  return (
    <svg className={`home-cutaway${cut.width < 640 ? ' small' : ''}`} viewBox={`0 0 ${wide} ${height + 34}`} role="img" aria-label={`${place.title}${d.address ? `, ${d.address}` : ''}: ${cut.boxes.map((b) => b.room.label.toLowerCase()).join(', ')}`}>
      <PaperDefs paper={cut.paper} />
      <rect x={0} y={height} width={wide} height={34} fill="#191c21" />
      <path d={`M0 ${height + 3}H${wide}`} stroke="#33383f" strokeWidth={6} />
      {/* The shell: a roof on a house, the neighbours' floors above and below a flat. */}
      {cut.house ? (
        <g>
          <path d={`M${left - 20} ${roofH}L${left + bodyW * 0.2} 6H${left + bodyW * 0.8}L${left + bodyW + 20} ${roofH}Z`} fill="#3c3230" />
          <path d={Array.from({ length: Math.floor(roofH / 13) }, (_, i) => { const t = (i + 1) * 13; const k = (t - 6) / (roofH - 6); return t > 8 ? `M${left + bodyW * 0.2 - k * (bodyW * 0.2 + 20)} ${t}H${left + bodyW * 0.8 + k * (bodyW * 0.2 + 20)}` : ''; }).join('')} stroke="#2a2220" strokeWidth={2} />
          <rect x={left + bodyW * 0.72} y={-4} width={30} height={32} fill="url(#hp-brick)" /><rect x={left + bodyW * 0.72 + 4} y={-10} width={8} height={10} fill="#a8553b" /><rect x={left + bodyW * 0.72 + 17} y={-10} width={8} height={10} fill="#a8553b" />
        </g>
      ) : <rect x={left - 12} y={0} width={bodyW + 24} height={roofH} fill={institution ? '#3c4246' : 'url(#hp-brick)'} />}
      <rect x={left - 12} y={roofH - 6} width={bodyW + 24} height={height - roofH + 6} fill={institution ? '#3c4246' : 'url(#hp-brick)'} />
      <g transform={`translate(${left} 0)`}>
        {cut.boxes.map((b) => (
          <RoomView key={b.room.id} box={b} paper={cut.paper} on={room === b.room.id} onPick={onRoom && (() => onRoom(b.room.id))} view={view} month={month}
            built={d.builtYear} heated={d.works.includes('heating')} home={d.id || d.address} tired={d.condition < 38} damp={snag === 'damp'} winterLight={month <= 2 || month >= 11} marks={b.room.type === 'kitchen' ? heights : []} />
        ))}
        {cut.boxes.filter((b) => b.room.type !== 'garden').map((b) => <rect key={`w${b.room.id}`} x={b.x} y={b.y} width={b.w} height={b.h} fill="none" stroke="#241d1a" strokeWidth={5} />)}
      </g>
    </svg>
  );
}
