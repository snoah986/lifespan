/**
 * The front of a home for sale or to let, drawn from what it is: when it was built, where, what kind, what is wrong with
 * it, and a few things of its own (door, curtains, which windows are lit) that come from its id. No two in a list are
 * quite the same, and the same one always is.
 */
import type { ReactNode } from 'react';
import type { Dwelling } from '../../systems/homeTypes';
import { byCity } from '../../world/countries';

const cityIs = (d: Pick<Dwelling, 'city'>) => byCity(d.city, { london: { ny: false, berlin: false }, new_york: { ny: true, berlin: false }, berlin: { ny: false, berlin: true } });

const W = 128;
const GROUND = 84;
const FRAME = '#e8dfcc';
/** Small steady numbers from an id. */
function dice(id: string): (n: number) => number {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return (n) => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = (h ^ (h >>> 13)) >>> 0; return h % n; };
}
const DOORS = ['#31576a', '#7a2f2c', '#2f5a43', '#3a3f63', '#b08a34', '#24272c', '#7b4b6b'];
const LONDON = ['#8a6248', '#7c5442', '#a58a5e', '#6f4a3d'];
const BRICKS: Record<string, readonly string[]> = { london: LONDON, new_york: ['#6d4438', '#5d3a30', '#7d5a48'], berlin: ['#b7a27a', '#a8958a', '#9aa08c', '#b98f76'] };

export type Style = 'terrace' | 'semi' | 'plain' | 'estate' | 'new' | 'brownstone' | 'clapboard' | 'altbau' | 'mansion' | 'deco' | 'tower' | 'lowrise' | 'glass' | 'tenement';
/** What was being put up, there and then. */
export function styleOf(d: Pick<Dwelling, 'kind' | 'city' | 'builtYear'>): Style {
  const y = d.builtYear;
  const { ny, berlin } = cityIs(d);
  const house = d.kind === 'house' || d.kind === 'big_house' || d.kind === 'shared_house';
  if (house) {
    if (ny) return y < 1925 ? 'brownstone' : y < 1995 ? 'clapboard' : 'new';
    if (!berlin && y < 1919) return 'terrace';
    return y < 1946 ? 'semi' : y < 1974 ? 'plain' : y < 2002 ? 'estate' : 'new';
  }
  if (ny && y < 1935) return 'tenement';
  if (berlin && y < 1935) return 'altbau';
  // Rooms and flats over shops in old London streets are the old houses, cut up.
  if (y < 1919) return d.kind === 'two_bed' ? 'mansion' : 'terrace';
  return y < 1950 ? 'deco' : y < 1981 ? 'tower' : y < 2003 ? 'lowrise' : 'glass';
}

export function Facade({ d, lit }: { d: Dwelling; lit?: boolean }): ReactNode {
  const roll = dice(d.id || d.address);
  const style = styleOf(d);
  const tired = d.condition < 40;
  const shop = d.kind === 'shop_flat';
  const wall = tired ? '#5b4d45' : (BRICKS[d.city] ?? LONDON)[roll((BRICKS[d.city] ?? LONDON).length)]!;
  const door = DOORS[roll(DOORS.length)]!;
  const glow = '#ffd98a';
  const dark = '#232d3a';
  // The one that is yours to take is lit; so are some of the neighbours.
  const homeLit = lit ?? roll(3) > 0;
  const on = (mine: boolean) => (mine ? homeLit : roll(4) === 0);
  const pane = (x: number, y: number, w: number, h: number, mine = false, bars: 'sash' | 'metal' | 'none' = 'sash') => {
    const l = on(mine);
    return (
      <g key={`${x}-${y}`}>
        <rect x={x} y={y} width={w} height={h} fill={l ? glow : dark} stroke={bars === 'none' ? '#8d979c' : FRAME} strokeWidth={bars === 'none' ? 0.7 : 1.1} />
        {l && <path d={`M${x} ${y}h${w * 0.24}v${h}h${-w * 0.24}zM${x + w} ${y}h${-w * 0.2}v${h}h${w * 0.2}z`} fill={door} opacity={0.55} />}
        {bars === 'sash' && <path d={`M${x} ${y + h / 2}h${w}M${x + w / 2} ${y}v${h}`} stroke={FRAME} strokeWidth={0.7} />}
        {bars === 'metal' && <path d={`M${x} ${y + h / 3}h${w}M${x} ${y + (h * 2) / 3}h${w}M${x + w / 2} ${y}v${h}`} stroke="#cfd6d4" strokeWidth={0.6} />}
      </g>
    );
  };
  const step = (x: number, w = 10, h = 17, y = GROUND) => <g><rect x={x - 1.5} y={y - h - 1.5} width={w + 3} height={h + 1.5} fill={FRAME} /><rect x={x} y={y - h} width={w} height={h} fill={door} /><rect x={x + 1.6} y={y - h + 1.6} width={w - 3.2} height={3.6} fill={glow} opacity={0.75} /><circle cx={x + w - 2} cy={y - h / 2 + 1} r={0.8} fill="#e6c878" /></g>;
  const shopFront = (x: number, w: number) => shop && <g><rect x={x} y={GROUND - 24} width={w} height={24} fill="#2a2320" /><rect x={x} y={GROUND - 26} width={w} height={6} fill={door} /><rect x={x + 3} y={GROUND - 18} width={w - 19} height={14} fill={glow} opacity={0.9} /><rect x={x + w - 13} y={GROUND - 18} width={9} height={18} fill="#3b3330" /><path d={`M${x - 1} ${GROUND - 20}h${w + 2}l3 5h${-w - 8}z`} fill={FRAME} opacity={0.8} /></g>;
  const grid = (x0: number, y0: number, cols: number, rows: number, dx: number, dy: number, w: number, h: number, bars: 'sash' | 'metal' | 'none') => { const mine = roll(cols * rows); return Array.from({ length: rows * cols }, (_, i) => pane(x0 + (i % cols) * dx, y0 + Math.floor(i / cols) * dy, w, h, i === mine, bars)); };

  const body = (): ReactNode => {
    switch (style) {
      case 'terrace': {
        // One of a row, three floors where it was grand enough.
        const floors = d.kind === 'house' ? 2 : 3;
        const top = floors === 3 ? 16 : 30;
        const unit = 38;
        return [-1, 0, 1, 2].map((i) => {
          const x = 45 + i * unit;
          const me = i === 0;
          return <g key={i} opacity={me ? 1 : 0.55}>
            <path d={`M${x} ${top}h${unit}v-3l-4 -8h${-(unit - 8)}l-4 8z`} fill="#39393f" /><rect x={x + unit - 8} y={top - 17} width={8} height={14} fill={wall} />{[0, 3, 6].map((c) => <rect key={c} x={x + unit - 8 + c} y={top - 21} width={2} height={4} fill="#a8553b" />)}
            <rect x={x} y={top} width={unit} height={GROUND - top} fill={wall} /><path d={`M${x} ${top + 1}h${unit}`} stroke={FRAME} strokeWidth={1.6} />
            {Array.from({ length: floors - 1 }, (_, f) => [pane(x + 5, top + 6 + f * 21, 9, 13, me && f === 0), pane(x + 23, top + 6 + f * 21, 9, 13, me && f === 0)])}
            {me && shop ? shopFront(x, unit) : <><path d={`M${x + 3} ${GROUND}v-21l4 -3h9l4 3v21z`} fill={FRAME} /><g>{pane(x + 7, GROUND - 19, 9, 13, me && floors === 2)}</g>{step(x + 25, 9, 18)}</>}
          </g>;
        });
      }
      case 'brownstone': return [0, 1, 2].map((i) => {
        const x = 8 + i * 38; const me = i === 1;
        return <g key={i} opacity={me ? 1 : 0.55}><rect x={x} y={14} width={37} height={GROUND - 14} fill={wall} /><path d={`M${x - 1} 14h39v-5h-39z`} fill="#3a2a24" /><path d={`M${x + 3} 14v3M${x + 10} 14v3M${x + 17} 14v3M${x + 24} 14v3M${x + 31} 14v3`} stroke="#3a2a24" strokeWidth={2} />
          {[0, 1].map((f) => [3, 14.5, 26].map((c) => pane(x + c, 21 + f * 18, 8, 13, me && f === 0)))}{pane(x + 3, 58, 8, 13, me)}{pane(x + 14.5, 58, 8, 13, me)}{step(x + 26, 8, 16, 73)}<path d={`M${x + 24} ${GROUND}v-11h12v11zM${x + 21} ${GROUND}v-7h3v7z`} fill="#8a6a58" /></g>;
      });
      case 'semi': {
        const x = 26;
        return <g><path d={`M${x - 6} 36L${x + 14} 14H${x + 62}L${x + 82} 36Z`} fill="#6b3f33" /><rect x={x + 34} y={6} width={9} height={14} fill={wall} /><rect x={x} y={35} width={76} height={GROUND - 35} fill={d.city === 'berlin' ? wall : '#cbbfa5'} /><rect x={x} y={60} width={76} height={GROUND - 60} fill={wall} />
          <path d={`M${x + 38} 35V${GROUND}`} stroke="#4a3c33" strokeWidth={1} />{[0, 38].map((o) => <g key={o} opacity={o ? 0.6 : 1}><path d={`M${x + o + (o ? 13 : 3)} 40h22v16h-22z`} fill={FRAME} /><g>{pane(x + o + (o ? 15 : 5), 42, 18, 12, !o, 'metal')}{pane(x + o + (o ? 15 : 5), 64, 18, 12, !o, 'metal')}</g>{step(x + o + (o ? 2 : 26), 9, 17)}</g>)}</g>;
      }
      case 'plain': {
        const x = 34;
        return <g><path d={`M${x - 4} 34L${x + 4} 20H${x + 56}L${x + 64} 34Z`} fill="#5a4038" /><rect x={x} y={33} width={60} height={GROUND - 33} fill={wall} /><rect x={x} y={33} width={60} height={23} fill="#b9b3a4" />{pane(x + 5, 38, 20, 13, true, 'metal')}{pane(x + 36, 38, 14, 13, false, 'metal')}{pane(x + 5, 62, 24, 14, true, 'metal')}<rect x={x + 35} y={62} width={17} height={2.4} fill={FRAME} />{step(x + 38, 10, 18)}</g>;
      }
      case 'estate': {
        const x = 26;
        return <g><path d={`M${x - 4} 38L${x + 24} 14L${x + 52} 38Z`} fill="#6d4a3a" /><rect x={x} y={37} width={48} height={GROUND - 37} fill={wall} /><path d={`M${x + 46} 58l4 -7h30l4 7z`} fill="#6d4a3a" /><rect x={x + 48} y={57} width={32} height={GROUND - 57} fill={wall} /><rect x={x + 53} y={64} width={23} height={20} fill="#d9d4c8" /><path d={`M${x + 53} 69h23M${x + 53} 74h23M${x + 53} 79h23`} stroke="#a9a498" strokeWidth={0.8} />{pane(x + 6, 43, 14, 12, true)}{pane(x + 28, 43, 14, 12)}{pane(x + 5, 64, 18, 13, true)}{step(x + 30, 10, 18)}</g>;
      }
      case 'clapboard': {
        const x = 32;
        const paint = ['#c9d0cf', '#9fb2b8', '#d9cfa9', '#b7a6a0'][roll(4)]!;
        return <g><path d={`M${x - 5} 38L${x + 32} 10L${x + 69} 38Z`} fill="#4a4a50" /><rect x={x} y={37} width={64} height={GROUND - 37} fill={tired ? '#8b8880' : paint} /><path d={Array.from({ length: 11 }, (_, i) => `M${x} ${41 + i * 4}h64`).join('')} stroke="#000" strokeWidth={0.5} opacity={0.22} />{pane(x + 27, 24, 10, 11, true)}{pane(x + 7, 42, 11, 13)}{pane(x + 45, 42, 11, 13, true)}<path d={`M${x - 5} 60h74v4h-74z`} fill="#4a4a50" />{pane(x + 7, 67, 13, 13, true)}{step(x + 40, 10, 17)}<path d={`M${x - 2} 64V${GROUND}M${x + 30} 64V${GROUND}M${x + 66} 64V${GROUND}`} stroke={FRAME} strokeWidth={2} /></g>;
      }
      case 'new': {
        const x = 34;
        return <g><path d={`M${x - 2} 36L${x + 20} 14H${x + 24}L${x + 62} 36Z`} fill="#3b4147" /><rect x={x} y={35} width={60} height={GROUND - 35} fill={wall} /><rect x={x + 30} y={35} width={30} height={GROUND - 35} fill="#77828a" /><path d={Array.from({ length: 5 }, (_, i) => `M${x + 35 + i * 5} 35V${GROUND}`).join('')} stroke="#5d676e" strokeWidth={0.6} />{pane(x + 6, 41, 11, 17, true, 'none')}{pane(x + 37, 41, 17, 14, true, 'none')}{pane(x + 36, 64, 19, 20, true, 'none')}<path d={`M${x + 14} 62h14v2h-14z`} fill="#3b4147" />{step(x + 16, 10, 18)}<path d={`M${x + 36} 20l14 9l5 -1l-14 -9z`} fill="#26364a" /></g>;
      }
      case 'altbau': return <g><path d="M22 18L28 8H100L106 18Z" fill="#6f4335" /><rect x={24} y={17} width={80} height={GROUND - 17} fill={wall} />{[34, 50, 66].map((y) => <path key={y} d={`M24 ${y}h80`} stroke={FRAME} strokeWidth={1} opacity={0.6} />)}{grid(30, 20, 5, 3, 15.5, 16, 8, 12, 'sash')}{[0, 1].map((r) => <g key={r}><rect x={57} y={46 + r * -16} width={16} height={2} fill="#4a4d50" /><path d={`M58 ${41 - r * 16}h14M59 ${41 - r * 16}v5M63 ${41 - r * 16}v5M67 ${41 - r * 16}v5M71 ${41 - r * 16}v5`} stroke="#33373a" strokeWidth={0.7} /></g>)}{shop ? shopFront(28, 44) : <><rect x={24} y={67} width={80} height={17} fill="#000" opacity={0.14} />{pane(31, 69, 9, 10)}{pane(88, 69, 9, 10)}</>}<path d={`M${shop ? 82 : 57} ${GROUND}v-11a7 7 0 0 1 14 0v11z`} fill={door} stroke={FRAME} strokeWidth={1.2} /></g>;
      case 'mansion': return <g><rect x={20} y={14} width={88} height={GROUND - 14} fill={wall} />{[20, 78].map((x) => <g key={x}><path d={`M${x} 14L${x + 15} 2L${x + 30} 14Z`} fill={wall} /><path d={`M${x} 14L${x + 15} 2L${x + 30} 14`} stroke={FRAME} strokeWidth={1.4} fill="none" /></g>)}{[29, 45, 61].map((y) => <path key={y} d={`M20 ${y}h88`} stroke={FRAME} strokeWidth={1.8} />)}{grid(25, 16, 6, 3, 14, 16, 8, 11, 'sash')}{pane(25, 65, 10, 13)}{pane(39, 65, 10, 13)}{pane(80, 65, 10, 13)}{pane(94, 65, 10, 13)}{step(59, 11, 19)}</g>;
      case 'deco': return <g><rect x={18} y={20} width={92} height={GROUND - 20} fill="#d3cbb8" /><rect x={55} y={8} width={18} height={GROUND - 8} fill="#c2b99f" /><path d="M58 12h12M58 15h12" stroke="#8f8772" strokeWidth={1} />{[36, 52, 68].map((y) => <path key={y} d={`M18 ${y}h92`} stroke={wall} strokeWidth={2} />)}{[0, 1, 2, 3].map((r) => [22, 38, 77, 93].map((x) => pane(x, 23 + r * 16, 12, 10, r === roll(4), 'metal')))}{[24, 38, 52].map((y) => <rect key={y} x={61} y={y} width={6} height={9} fill={glow} opacity={0.55} />)}{shop ? shopFront(18, 36) : step(58.5, 11, 17)}</g>;
      case 'tower': {
        const slab = cityIs(d).berlin || roll(2) === 0;
        const x = slab ? 14 : 40;
        const cols = slab ? 9 : 4;
        return <g><rect x={x} y={4} width={cols * 11 + 4} height={GROUND - 4} fill={tired ? '#6e706c' : '#9a9c96'} /><rect x={x + 8} y={0} width={13} height={5} fill="#7e807b" />{Array.from({ length: 7 }, (_, r) => <path key={r} d={`M${x} ${14 + r * 9.4}h${cols * 11 + 4}`} stroke="#6f716d" strokeWidth={1.2} />)}{grid(x + 3, 6.5, cols, 7, 11, 9.4, 8.4, 5.4, 'none')}{shop ? shopFront(x, 40) : <><rect x={x} y={72} width={cols * 11 + 4} height={12} fill="#5d5f5b" /><rect x={x + 18} y={74} width={12} height={10} fill={glow} opacity={0.7} /></>}{Array.from({ length: cols }, (_, c) => (c % 3 === 1 ? Array.from({ length: 7 }, (_, r) => <rect key={`${c}-${r}`} x={x + 2 + c * 11} y={11.4 + r * 9.4} width={10} height={2.6} fill={['#4f7a80', '#b0642c', '#8b8f5a'][roll(1) + (d.builtYear % 3)]} />) : null))}</g>;
      }
      case 'lowrise': return <g><path d="M18 24L38 10H90L110 24Z" fill="#6d4a3a" /><rect x={20} y={23} width={88} height={GROUND - 23} fill={wall} /><rect x={56} y={16} width={16} height={GROUND - 16} fill="#d8cfb9" /><path d="M54 17L64 8L74 17Z" fill="#6d4a3a" />{[0, 1, 2].map((r) => [25, 40, 77, 92].map((x) => pane(x, 28 + r * 19, 10, 11, r === roll(3))))}{[27, 45].map((y) => <rect key={y} x={60} y={y} width={8} height={11} fill={glow} opacity={0.5} />)}{shop ? shopFront(20, 36) : step(59, 10, 17)}</g>;
      case 'glass': return <g><rect x={30} y={6} width={70} height={GROUND - 6} fill="#4a545c" /><rect x={30} y={6} width={22} height={GROUND - 6} fill={wall} />{Array.from({ length: 6 }, (_, r) => <g key={r}>{pane(34, 10 + r * 12, 5, 9, false, 'none')}{pane(43, 10 + r * 12, 5, 9, false, 'none')}{pane(56, 9 + r * 12, 18, 9.5, r === 2, 'none')}{pane(78, 9 + r * 12, 18, 9.5, false, 'none')}{r % 2 === roll(2) && <><rect x={74} y={18 + r * 12} width={30} height={1.8} fill="#c9d0d2" /><rect x={75} y={12.5 + r * 12} width={28} height={5.6} fill="#b7d3da" opacity={0.28} /></>}</g>)}{shop ? shopFront(30, 44) : <rect x={56} y={74} width={18} height={10} fill={glow} opacity={0.85} />}</g>;
      case 'tenement': return <g><path d="M52 4h12l-1.5 9h-9zM51 4l7 -4l7 4z" fill="#5a4030" /><rect x={30} y={13} width={68} height={GROUND - 13} fill={wall} /><path d="M28 13h72v-4h-72z" fill="#3a2a24" />{grid(35, 17, 4, 4, 15.5, 13.6, 9, 10, 'sash')}{shop ? shopFront(30, 50) : <><rect x={30} y={71} width={68} height={13} fill="#000" opacity={0.2} />{step(59, 10, 14)}</>}<path d="M47 29h33M47 42.6h33M47 56.2h33M50 29l22 13.6M72 42.6l-20 13.6M50 56.2l18 12M47 29v-5h33v5M47 42.6v-5h33v5M47 56.2v-5h33v5" stroke="#1d2125" strokeWidth={1.1} fill="none" /></g>;
    }
  };
  const treeX = roll(2) ? 12 : 116;
  return (
    <svg className="facade" viewBox={`0 0 ${W} 92`} aria-hidden="true">
      <circle cx={roll(2) ? 18 : 110} cy={12} r={3.4} fill="#efe6c6" opacity={0.8} />
      <path d={`M0 ${GROUND}V${62 - roll(8)}h14v-7h12v11h20V${58 - roll(7)}h16v8h18v-9h14v12h16V${60 - roll(8)}h18V${GROUND}Z`} fill="#1f2836" />
      {d.catch === 'railway' && <g><rect y={50} width={W} height={5} fill="#3d2f2a" />{Array.from({ length: 7 }, (_, i) => <path key={i} d={`M${i * 20} 55v29h5v-20a7 7 0 0 1 14 0v20h1V55z`} fill="#3d2f2a" />)}<path d="M4 43h34v7H4zM41 43h34v7H41z" fill="#5a2f2c" /><path d="M8 45h5M16 45h5M24 45h5M45 45h5M53 45h5M61 45h5" stroke={glow} strokeWidth={2.6} /></g>}
      {body()}
      {d.catch === 'damp' && <path d={`M${46 + roll(6)} ${GROUND}q-3 -9 2 -13q5 -5 8 1q4 5 1 12z`} fill="#2f3a2a" opacity={0.45} />}
      {d.catch === 'pub' && <g><path d="M100 60h9M109 58v20" stroke="#1d2125" strokeWidth={1.4} /><rect x={99} y={61} width={9} height={11} fill="#c8553d" stroke={FRAME} strokeWidth={0.7} /><circle cx={103.5} cy={66.5} r={2.6} fill={glow} /></g>}
      {d.catch === 'the_wall' && <path d={`M0 ${GROUND}V68h${W}V${GROUND}z`} fill="#a7a9a4" opacity={0.85} />}
      {d.garden && <g><path d={`M${treeX} ${GROUND}v-18`} stroke="#4a3626" strokeWidth={2} /><circle cx={treeX} cy={GROUND - 22} r={9} fill="#3f6b45" /><circle cx={treeX + 5} cy={GROUND - 16} r={6} fill="#35603c" /><path d={`M${treeX - 11} ${GROUND}v-6h22v6z`} fill="#2f5237" /></g>}
      <path d={`M0 ${GROUND}H${W}V92H0Z`} fill="#2a3038" /><path d={`M0 ${GROUND}H${W}`} stroke="#4a5058" strokeWidth={1.6} />
    </svg>
  );
}
