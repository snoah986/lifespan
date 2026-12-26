/**
 * The painted scene behind every page while a big job is held: the court, the chamber, the floodlit ground. One drawing
 * per workplace, and five sizes of it, so the room grows as the player rises. Drawn in SVG, kept dark and quiet at the
 * middle where the words are, and never moves.
 */
import { memo, type ReactNode } from 'react';
import type { JobScene as Scene, SceneId } from '../../systems/jobScene';
import './jobScene.css';

const W = 1600;
const H = 900;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** A steady scatter: the same picture every time. */
const at = (i: number, k = 1) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

const Glow = ({ x, y, r, c, o = 0.5 }: { x: number; y: number; r: number; c: string; o?: number }) => <g transform={`translate(${x} ${y}) scale(${r * 1.5} ${r * 1.2})`}><circle r="1" fill={c} opacity={o * 1.25} mask="url(#js-fade)" /></g>;
const Beam = ({ x, y, to, w, c, o = 0.14 }: { x: number; y: number; to: number; w: number; c: string; o?: number }) => <path d={`M${x - 8} ${y} L${x + 8} ${y} L${to + w} ${H} L${to - w} ${H} Z`} fill={c} opacity={o} filter="url(#js-soft)" />;

/** A room seen down its length: back wall, two sides, floor and ceiling. */
function Room({ wall, side, floor, ceil, box = [430, 190, 1170, 560] }: { wall: string; side: string; floor: string; ceil: string; box?: [number, number, number, number] }) {
  const [l, t, r, b] = box;
  return (
    <>
      <rect width={W} height={H} fill={side} />
      <path d={`M0 0 H${W} L${r} ${t} H${l} Z`} fill={ceil} />
      <path d={`M0 ${H} H${W} L${r} ${b} H${l} Z`} fill={floor} />
      <rect x={l} y={t} width={r - l} height={b - t} fill={wall} />
      {range(7).map((i) => <path key={i} d={`M${l + ((r - l) * (i + 0.5)) / 7} ${b} L${(W * (i + 0.5)) / 7} ${H}`} stroke="#000" strokeOpacity="0.25" strokeWidth="2" />)}
    </>
  );
}

/** Heads and shoulders in rows, for a jury, a gallery or a stand. */
const Crowd = ({ x, y, w, rows, gap = 26, c = '#0b0a0c', size = 1, k = 1, full }: { x: number; y: number; w: number; rows: number; gap?: number; c?: string; size?: number; k?: number; /** Nobody missing: a parade, a jury. */ full?: boolean }) => (
  <g fill={c}>
    {range(rows).flatMap((r) => range(Math.floor(w / (gap * size))).filter((i) => full || at(i + r * 71, k) > 0.12).map((i) => {
      const cx = x + (i + 0.5 + (r % 2) * 0.5) * gap * size;
      const cy = y + r * 24 * size + at(i + r * 31, k + 2) * 5;
      return <path key={`${r}-${i}`} d={`M${cx - 12 * size} ${cy + 27 * size} q0 -${17 * size} ${12 * size} -${17 * size} q${12 * size} 0 ${12 * size} ${17 * size} Z M${cx - 6.5 * size} ${cy} a${6.5 * size} ${7.5 * size} 0 1 0 ${13 * size} 0 a${6.5 * size} ${7.5 * size} 0 1 0 -${13 * size} 0`} />;
    }))}
  </g>
);

const Person = ({ x, y, size, c }: { x: number; y: number; size: number; c: string }) => <Crowd x={x - 13 * size} y={y} w={27 * size} rows={1} size={size} c={c} full />;

const Columns = ({ xs, y, h, w = 34, c, light }: { xs: number[]; y: number; h: number; w?: number; c: string; light: string }) => (
  <g>{xs.map((x) => <g key={x}><rect x={x - w / 2} y={y} width={w} height={h} fill={c} /><rect x={x - w / 2} y={y} width={w * 0.28} height={h} fill={light} opacity="0.35" /><rect x={x - w * 0.75} y={y - 12} width={w * 1.5} height="14" fill={c} /><rect x={x - w * 0.75} y={y + h - 8} width={w * 1.5} height="14" fill={c} /></g>)}</g>
);
const Lamp = ({ x, y, c = '#ffdca0', drop = 0 }: { x: number; y: number; c?: string; drop?: number }) => <g><path d={`M${x} ${y - drop} V${y}`} stroke="#000" strokeWidth="3" /><path d={`M${x - 26} ${y + 12} Q${x} ${y - 16} ${x + 26} ${y + 12} Z`} fill="#17130f" /><ellipse cx={x} cy={y + 13} rx="22" ry="5" fill={c} /><Glow x={x} y={y + 50} r={120} c={c} o={0.24} /></g>;
const TallWindow = ({ x, y, w, h, c, arch = true }: { x: number; y: number; w: number; h: number; c: string; arch?: boolean }) => <g><path d={arch ? `M${x} ${y + h} V${y + w / 2} A${w / 2} ${w / 2} 0 0 1 ${x + w} ${y + w / 2} V${y + h} Z` : `M${x} ${y} H${x + w} V${y + h} H${x} Z`} fill={c} /><path d={`M${x + w / 2} ${y} V${y + h} M${x} ${y + h * 0.45} H${x + w} M${x} ${y + h * 0.72} H${x + w}`} stroke="#0a0a0c" strokeWidth="4" /></g>;
const Skyline = ({ y, c, k = 1, lit, tall = 1 }: { y: number; c: string; k?: number; lit?: string; tall?: number }) => (
  <g>{range(34).map((i) => { const x = i * 48; const h = (60 + at(i, k) * 190) * tall; return <g key={i}><rect x={x} y={y - h} width={46} height={h + 10} fill={c} />{lit && range(Math.floor(h / 22)).flatMap((r) => range(3).filter((j) => at(i * 9 + r * 3 + j, k + 5) > 0.55).map((j) => <rect key={`${r}-${j}`} x={x + 7 + j * 12} y={y - h + 10 + r * 21} width="7" height="10" fill={lit} opacity={0.35 + at(r + j, i) * 0.5} />))}</g>; })}</g>
);

type Draw = (rank: number, bench: boolean) => ReactNode;
const PAINT: Record<SceneId, Draw> = {
  court: (n, bench) => bench ? (
    // From the judge's chair: the well of the court, the dock, everybody looking up.
    <>
      <Room wall="#3b2418" side="#26160f" floor="#1a0f0b" ceil="#120b09" />
      {range(n + 2).map((i) => <TallWindow key={i} x={470 + (i * 660) / (n + 2) + 40} y={205} w={60} h={150} c="#8c7a58" />)}
      <rect x="600" y="400" width="400" height="140" fill="#22130c" /><path d="M600 400 H1000 M600 420 H1000" stroke="#a7793f" strokeWidth="3" />
      {range(12).map((i) => <rect key={i} x={610 + i * 33} y="350" width="4" height="52" fill="#a7793f" />)}
      <Person x={800} y={362} size={1.9} c="#0a0706" />
      <Crowd x={90} y={330} w={330} rows={n + 2} c="#0f0907" size={1.3} k={3} /><Crowd x={1200} y={330} w={330} rows={n + 2} c="#0f0907" size={1.3} k={4} />
      <Lamp x={420} y={110} drop={120} /><Lamp x={1180} y={110} drop={120} />
      <path d={`M0 ${H} V780 Q800 690 ${W} 780 V${H} Z`} fill="#3a2114" /><path d={`M0 782 Q800 692 ${W} 782`} stroke="#c08a4a" strokeWidth="6" fill="none" />
      <g transform="translate(1330 745) rotate(-14)"><rect width="120" height="42" rx="8" fill="#5a3420" /><rect x="52" y="40" width="14" height="70" fill="#5a3420" /></g>
      <Glow x={800} y={300} r={420} c="#d9a45c" o={0.2} />
    </>
  ) : n <= 1 ? (
    // The corridor of the lower court, and people waiting in it.
    <>
      <Room wall="#4a4a40" side="#33342e" floor="#23231f" ceil="#1b1b18" box={[620, 250, 980, 520]} />
      <rect x="720" y="300" width="160" height="220" fill="#2b1c13" /><path d="M800 300 V520" stroke="#0d0906" strokeWidth="4" /><rect x="735" y="262" width="130" height="26" fill="#b7b08d" opacity="0.8" />
      {range(3).map((i) => <Lamp key={i} x={800} y={60 + i * 62} c="#e8edd0" />)}
      {[0, 1, 2].map((i) => <rect key={i} x={70 + i * 190} y={300 + i * 14} width={110 - i * 18} height={250 - i * 40} fill="#23170f" />)}
      <path d="M0 720 L560 560 V590 L0 770 Z M1600 720 L1040 560 V590 L1600 770 Z" fill="#3e2a1a" />
      <Crowd x={60} y={585} w={420} rows={1} gap={62} size={2} c="#0c0c0b" k={2} /><Crowd x={1160} y={585} w={400} rows={1} gap={62} size={2} c="#0c0c0b" k={6} />
    </>
  ) : (
    // The court itself: small panelling at first, then the great room with the jury and the gallery full.
    <>
      <Room wall="#3a2519" side="#28180f" floor="#1b100b" ceil="#130b08" />
      <Columns xs={n >= 4 ? [470, 600, 1000, 1130] : [470, 1130]} y={200} h={250} c="#4d3222" light="#c08a4a" />
      <path d="M700 330 V215 Q800 160 900 215 V330 Z" fill="#241309" stroke="#b5813f" strokeWidth="4" />
      <circle cx="800" cy="250" r="30" fill="#b5813f" opacity="0.75" /><path d="M800 224 V276 M774 250 H826" stroke="#241309" strokeWidth="6" />
      <rect x="560" y="400" width="480" height="90" fill="#2a170d" /><path d="M560 402 H1040" stroke="#b5813f" strokeWidth="5" />
      <Person x={800} y={350} size={2.1} c="#7a2022" />
      {n >= 3 && <><Crowd x={1200} y={400} w={390} rows={2} c="#0e0806" size={1.5} k={8} /><path d="M1180 480 L1600 560 V600 L1180 510 Z" fill="#3a2114" /></>}
      <Crowd x={40} y={210} w={360} rows={Math.max(1, n - 1)} c="#0e0806" size={1.15} k={9} /><path d={`M0 ${240 + n * 26} L420 ${230 + n * 22} V${255 + n * 22} L0 ${275 + n * 26} Z`} fill="#3a2114" />
      <TallWindow x={1330} y={60} w={110} h={260} c="#7d8790" /><Beam x={1385} y={120} to={900} w={260} c="#c8d4dc" o={0.12} />
      <Lamp x={560} y={130} drop={140} /><Lamp x={1040} y={130} drop={140} />
      <path d={`M0 ${H} V790 H${W} V${H} Z`} fill="#2c190e" /><path d="M0 792 H1600" stroke="#a7793f" strokeWidth="4" />
      <path d="M210 790 l90 -14 l84 14 z M1230 790 l70 -12 l96 12 z" fill="#d8cdb0" opacity="0.5" />
    </>
  ),

  parliament: (n) => (
    <>
      <Room wall="#3d2c18" side="#20160d" floor="#1c2a20" ceil="#140e08" box={[540, 170, 1060, 500]} />
      {range(3).map((i) => <TallWindow key={i} x={580 + i * 160} y={190} w={110} h={170} c="#9a8a5e" />)}
      <rect x="690" y="385" width="220" height="110" fill="#2a1c0f" /><path d="M700 388 V350 L800 318 L900 350 V388" fill="#2a1c0f" stroke="#b8923f" strokeWidth="4" />
      <Person x={800} y={366} size={1.7} c="#0b0a08" />
      {range(4).map((r) => <g key={r}><path d={`M0 ${860 - r * 110} L540 ${500 - r * 34} V${470 - r * 34} L0 ${790 - r * 110} Z`} fill={r % 2 ? '#1f4a35' : '#265a40'} /><path d={`M1600 ${860 - r * 110} L1060 ${500 - r * 34} V${470 - r * 34} L1600 ${790 - r * 110} Z`} fill={r % 2 ? '#1f4a35' : '#265a40'} /></g>)}
      {range(n + 1).map((r) => <g key={r}><Crowd x={40} y={700 - r * 105} w={250} rows={1} gap={58} size={2} c="#0b0f0c" k={r + 2} /><Crowd x={300} y={560 - r * 62} w={210} rows={1} gap={44} size={1.4} c="#0b0f0c" k={r + 12} /><Crowd x={1300} y={700 - r * 105} w={260} rows={1} gap={58} size={2} c="#0b0f0c" k={r + 22} /><Crowd x={1090} y={560 - r * 62} w={210} rows={1} gap={44} size={1.4} c="#0b0f0c" k={r + 32} /></g>)}
      <path d="M690 900 L740 620 H860 L910 900 Z" fill="#3a2815" /><path d="M740 620 H860" stroke="#c9a24b" strokeWidth="5" />
      {n >= 3 && <><rect x="700" y="580" width="58" height="42" fill="#8a1f1f" /><path d="M700 592 H758" stroke="#d9b55a" strokeWidth="4" /><rect x="842" y="580" width="58" height="42" fill="#8a1f1f" /></>}
      <Lamp x={440} y={110} drop={120} /><Lamp x={800} y={90} drop={100} /><Lamp x={1160} y={110} drop={120} />
      <Glow x={800} y={330} r={360} c="#e0b45a" o={0.22} />
    </>
  ),

  palace: () => (
    // The office at the top: a long carpet, flags, and a balcony over a square that is lit all night.
    <>
      <Room wall="#3a1c1c" side="#241012" floor="#1b0c0e" ceil="#140809" box={[380, 130, 1220, 560]} />
      <Columns xs={[440, 620, 980, 1160]} y={150} h={400} w={50} c="#5b3a2c" light="#e0b45a" />
      <path d="M690 560 V270 A110 110 0 0 1 910 270 V560 Z" fill="#1c2238" /><g clipPath="url(#js-balcony)"><Skyline y={470} c="#0c1020" lit="#f0c060" k={4} tall={0.6} /></g>
      <Crowd x={700} y={505} w={200} rows={2} gap={18} size={0.7} c="#05070d" /><path d="M680 545 H920" stroke="#d9b55a" strokeWidth="6" />
      <path d="M560 900 L730 560 H870 L1040 900 Z" fill="#7c1b1f" /><path d="M560 900 L730 560 M1040 900 L870 560" stroke="#d9b55a" strokeWidth="5" />
      {[230, 1370].map((x) => { const d = x < 800 ? 1 : -1; return <g key={x}><path d={`M${x} 760 V190`} stroke="#d9b55a" strokeWidth="9" /><circle cx={x} cy="184" r="12" fill="#d9b55a" /><path d={`M${x} 206 q${d * 60} 26 ${d * 84} 90 q${d * 20} 120 ${d * -6} 250 q${d * -30} 14 ${d * -50} 6 q${d * -22} 34 ${d * -28} 30 Z`} fill="#8a1f24" /><path d={`M${x + d * 24} 226 q${d * 30} 120 ${d * 6} 330 M${x + d * 52} 246 q${d * 26} 120 ${d * 4} 300`} stroke="#4e1013" strokeWidth="8" fill="none" /></g>; })}
      <Glow x={800} y={360} r={330} c="#f0b050" o={0.28} />
    </>
  ),

  throne: () => (
    <>
      <Room wall="#3a2352" side="#22142f" floor="#1a1024" ceil="#140b1d" box={[420, 120, 1180, 550]} />
      <Columns xs={[470, 1130]} y={140} h={400} w={56} c="#58407a" light="#e6c36a" />
      <path d="M610 130 H990 L950 400 Q800 330 650 400 Z" fill="#6d1f35" /><path d="M610 130 H990" stroke="#e6c36a" strokeWidth="12" />
      <path d="M720 520 V300 Q800 240 880 300 V520 Z" fill="#7c2038" stroke="#e6c36a" strokeWidth="8" /><circle cx="800" cy="285" r="14" fill="#e6c36a" /><rect x="700" y="455" width="200" height="75" fill="#5a1629" stroke="#e6c36a" strokeWidth="6" />
      <path d="M600 550 H1000 L1040 590 H560 Z" fill="#48305f" /><path d="M560 900 L710 590 H890 L1040 900 Z" fill="#6d1f35" />
      {[260, 1340].map((x) => <g key={x}><path d={`M${x} 760 V360`} stroke="#e6c36a" strokeWidth="8" />{[-50, 0, 50].map((d) => <g key={d}><path d={`M${x} 400 Q${x + d} 410 ${x + d} 350`} stroke="#e6c36a" strokeWidth="6" fill="none" /><Glow x={x + d} y={335} r={46} c="#ffd890" o={0.6} /></g>)}</g>)}
      <Glow x={800} y={330} r={340} c="#e6c36a" o={0.2} />
    </>
  ),

  pitch: (n) => (
    <>
      <defs><linearGradient id="js-sky" x2="0" y2="1"><stop offset="0" stopColor={n >= 3 ? '#070d1c' : '#3d4a55'} /><stop offset="1" stopColor={n >= 3 ? '#1b2c4a' : '#7b8078'} /></linearGradient></defs>
      <rect width={W} height={H} fill="url(#js-sky)" />
      {n <= 1 ? <>{range(18).map((i) => <circle key={i} cx={i * 95 + at(i) * 40} cy={430 - at(i, 3) * 60} r={50 + at(i, 2) * 40} fill="#1d2a22" />)}<Skyline y={430} c="#2c3438" tall={0.4} /></> : <>
        <path d={`M0 ${440 - n * 62} Q800 ${400 - n * 44} 1600 ${440 - n * 62} V480 H0 Z`} fill="#12151d" />
        {range(n * 2).map((r) => <Crowd key={r} x={0} y={452 - r * 24 - (n >= 3 ? 6 : 0)} w={1600} rows={1} gap={17} size={0.75} c={r % 2 ? '#2b3350' : '#3a3444'} k={r + 1} />)}
        <path d={`M0 ${420 - n * 66} Q800 ${370 - n * 44} 1600 ${420 - n * 66} V${440 - n * 66} Q800 ${392 - n * 44} 0 ${440 - n * 66} Z`} fill="#05070b" />
      </>}
      <rect y="470" width={W} height="430" fill={n <= 1 ? '#2c4526' : '#1f5a2c'} />
      {range(9).filter((i) => i % 2 === 0).map((i) => <path key={i} d={`M${560 + i * 54} 470 H${614 + i * 54} L${(i + 1) * 250 - 300} 900 H${i * 250 - 300} Z`} fill="#fff" opacity="0.05" />)}
      <g stroke="#e9f0e4" strokeWidth="5" fill="none" opacity="0.75"><path d="M0 500 H1600 M800 500 V900" /><ellipse cx="800" cy="700" rx="270" ry="82" /></g>
      <g stroke="#f4f4ee" strokeWidth="7" fill="none"><path d="M690 500 V415 H910 V500" /></g>{n >= 2 && <path d="M690 415 L720 485 M910 415 L880 485 M720 485 H880" stroke="#dfe5e8" strokeWidth="2" opacity="0.6" />}
      {n >= 2 && [130, 1470].map((x) => <g key={x}><path d={`M${x} 480 V120`} stroke="#0a0c12" strokeWidth="14" /><rect x={x - 62} y="70" width="124" height="66" fill="#10131b" />{range(8).map((i) => <circle key={i} cx={x - 45 + (i % 4) * 30} cy={88 + Math.floor(i / 4) * 30} r="10" fill="#fffbe6" />)}<Glow x={x} y={104} r={170} c="#eaf2ff" o={0.55} /><Beam x={x} y={110} to={x < 800 ? 640 : 960} w={420} c="#e6efff" o={0.1} /></g>)}
      {n >= 4 && range(90).map((i) => <circle key={i} cx={at(i, 7) * 1600} cy={190 + at(i, 8) * 230} r="2.4" fill="#fff" opacity={0.5 + at(i, 9) * 0.5} />)}
      <circle cx="300" cy="800" r="24" fill="#ecece4" /><path d="M300 786 l12 9 l-5 14 h-14 l-5 -14 z" fill="#1a1a1a" />
    </>
  ),

  arena: (n) => (
    <>
      <rect width={W} height={H} fill="#0c0d14" />
      {range(n + 3).map((r) => <g key={r}><path d={`M0 ${180 + r * 58} Q800 ${250 + r * 40} 1600 ${180 + r * 58} V${240 + r * 58} H0 Z`} fill={r % 2 ? '#171a28' : '#12141f'} /><Crowd x={0} y={195 + r * 52} w={1600} rows={1} gap={22} size={0.95} c={r % 2 ? '#262a40' : '#30263a'} k={r + 3} /></g>)}
      <path d="M0 620 Q800 500 1600 620 V900 H0 Z" fill="#6e4426" /><path d="M0 640 Q800 520 1600 640" stroke="#e8d9b8" strokeWidth="6" fill="none" opacity="0.7" /><ellipse cx="800" cy="760" rx="260" ry="70" stroke="#e8d9b8" strokeWidth="6" fill="none" opacity="0.7" />
      {range(5).map((i) => <g key={i}><Glow x={260 + i * 270} y={70} r={90} c="#fff2cc" o={0.6} /><Beam x={260 + i * 270} y={60} to={500 + i * 150} w={150} c="#fff2cc" o={0.09} /></g>)}
    </>
  ),

  hospital: (n) => (
    <>
      <Room wall="#38545a" side="#25393f" floor="#1d2c31" ceil="#18252a" box={[520, 200, 1080, 520]} />
      <rect x="690" y="290" width="100" height="230" fill="#2a4148" /><rect x="810" y="290" width="100" height="230" fill="#2a4148" /><rect x="722" y="325" width="36" height="70" fill="#cfe6e4" opacity="0.7" /><rect x="842" y="325" width="36" height="70" fill="#cfe6e4" opacity="0.7" />
      {n <= 2 ? <>{[0, 1, 2].map((i) => <g key={i}><path d={`M${40 + i * 180} ${690 - i * 70} h${170 - i * 40} v${46 - i * 10} h-${170 - i * 40} Z`} fill="#b9cdcb" opacity="0.75" /><path d={`M${40 + i * 180} ${640 - i * 62} v${170 - i * 40} M${210 + i * 140} ${670 - i * 66} v${130 - i * 36}`} stroke="#0f1a1d" strokeWidth="7" /><path d={`M${10 + i * 180} ${230 + i * 20} q${100 - i * 20} 24 ${190 - i * 34} 0 V${560 - i * 40} H${10 + i * 180} Z`} fill="#4c7a78" opacity="0.55" /></g>)}
        {[0, 1].map((i) => <g key={i}><path d={`M${1380 - i * 200} ${690 - i * 70} h${190 - i * 50} v${46 - i * 10} h-${190 - i * 50} Z`} fill="#b9cdcb" opacity="0.75" /><path d={`M${1350 - i * 190} ${230 + i * 20} q100 24 ${240 - i * 60} 0 V${560 - i * 40} H${1350 - i * 190} Z`} fill="#4c7a78" opacity="0.55" /></g>)}</> : <>
        <g><path d="M800 0 V90" stroke="#0f1a1d" strokeWidth="14" /><ellipse cx="800" cy="120" rx="210" ry="46" fill="#22353a" />{range(7).map((i) => <circle key={i} cx={650 + i * 50} cy={130} r="17" fill="#f3fffb" />)}<Glow x={800} y={190} r={330} c="#dffcf4" o={0.42} /><Beam x={800} y={130} to={800} w={420} c="#dffcf4" o={0.12} /></g>
        <path d="M520 690 H1080 L1120 740 H480 Z" fill="#4f8b86" /><rect x="770" y="740" width="60" height="160" fill="#172529" /><Crowd x={440} y={540} w={720} rows={1} gap={115} size={2.9} c="#1c4644" k={5} />
        <rect x="1300" y="330" width="210" height="150" rx="8" fill="#0a1214" /><path d="M1312 410 h44 l12 -44 l18 88 l14 -44 h40 l10 -26 l14 26 h36" stroke="#5fe0a0" strokeWidth="5" fill="none" /></>}
      {range(3).map((i) => <rect key={i} x={700 + i * 14} y={30 + i * 56} width={200 - i * 28} height="16" fill="#eafff9" opacity="0.8" />)}
      <Glow x={800} y={120} r={420} c="#c9f2ea" o={0.2} />
    </>
  ),

  school: (n) => (
    <>
      <Room wall="#50563f" side="#383a2b" floor="#2b2418" ceil="#1f1f17" box={[360, 170, 1240, 540]} />
      <rect x="470" y="215" width="660" height="220" fill="#1c3328" stroke="#6b4c2c" strokeWidth="14" /><path d="M520 275 h190 M520 310 h300 M520 345 h150 M900 280 l70 100 h-140 Z M1010 275 h80" stroke="#dfe8dc" strokeWidth="5" fill="none" opacity="0.6" />
      {[40, 190].map((x, i) => <TallWindow key={x} x={x} y={150 + i * 24} w={120 - i * 20} h={330 - i * 40} c="#b9b58f" arch={false} />)}<Beam x={120} y={200} to={700} w={330} c="#fff0c0" o={0.14} />
      {range(2 + n).map((r) => range(6).map((c) => { const k = 1 + r * 0.32; return <g key={`${r}-${c}`}><path d={`M${800 + (c - 3) * 175 * k + 12} ${565 + r * 82} h${140 * k} v${16 * k} h-${140 * k} Z`} fill="#6b4c2c" /><Crowd x={800 + (c - 3) * 175 * k + 45 * k} y={530 + r * 80} w={50 * k} rows={1} gap={48} size={1.05 * k} c="#15140f" k={r * 7 + c + 20} /></g>; }))}
    </>
  ),

  station: (n) => (
    <>
      <Room wall="#2b374a" side="#1c2534" floor="#151b26" ceil="#10151e" box={[380, 180, 1220, 510]} />
      {/* The board: faces, places, and string between them. More of it the higher you are. */}
      <rect x="560" y="215" width="480" height="205" fill="#6a5338" stroke="#1a1410" strokeWidth="12" />
      {range(6 + n * 2).map((i) => { const x = 585 + (i % 7) * 62; const y = 232 + Math.floor(i / 7) * 88 + at(i, 6) * 16; return <g key={i}><rect x={x} y={y} width="44" height="54" fill="#d9d6c8" opacity="0.8" /><circle cx={x + 22} cy={y + 20} r="10" fill="#2b2a2e" /><path d={`M${x + 8} ${y + 46} q14 -20 28 0 Z`} fill="#2b2a2e" />{i > 0 && <path d={`M${x + 22} ${y} L${800 + (at(i, 8) - 0.5) * 300} ${390 - at(i, 9) * 60}`} stroke="#b83a35" strokeWidth="2.5" opacity="0.8" />}</g>; })}
      {/* Cells to the left, a window with a blue light going round outside to the right. */}
      <path d="M0 150 L300 215 V640 L0 760 Z" fill="#0c1018" />{range(9).map((i) => <path key={i} d={`M${20 + i * 34} ${154 + i * 7.4} V${752 - i * 13.6}`} stroke="#54627a" strokeWidth={9 - i * 0.6} />)}<path d="M0 440 L300 420" stroke="#54627a" strokeWidth="9" />
      <path d="M1310 215 L1600 150 V600 L1310 520 Z" fill="#0b1220" /><path d="M1455 182 V560 M1310 365 L1600 372" stroke="#1c2534" strokeWidth="12" /><Glow x={1470} y={470} r={230} c="#4d8dff" o={0.55} />
      {range(2 + Math.ceil(n / 2)).map((r) => { const y = 560 + r * 92; const k = 1 + r * 0.34; return <g key={r}>{range(4).map((c) => { const x = 800 + (c - 1.5) * 290 * k; return <g key={c}><path d={`M${x - 100 * k} ${y} h${200 * k} v${16 * k} h-${200 * k} Z`} fill="#39424f" /><path d={`M${x - 92 * k} ${y + 16 * k} v${40 * k} M${x + 92 * k} ${y + 16 * k} v${40 * k}`} stroke="#222a35" strokeWidth={8 * k} /><rect x={x - 70 * k} y={y - 16 * k} width={44 * k} height={16 * k} fill="#b9b39d" opacity="0.7" /><Person x={x + 26 * k} y={y - 38 * k} size={1.5 * k} c="#0d1119" /></g>; })}</g>; })}
      {[600, 1000].map((x) => <g key={x}><rect x={x - 80} y="70" width="160" height="14" fill="#e8f1ff" opacity="0.85" /><Beam x={x} y={84} to={x} w={300} c="#dbe8ff" o={0.08} /></g>)}
    </>
  ),

  laboratory: (n) => (
    <>
      <Room wall="#3a4d49" side="#263431" floor="#1a2422" ceil="#17201e" box={[400, 180, 1200, 500]} />
      {[450, 700, 950].map((x) => <g key={x}><rect x={x} y="215" width="200" height="165" fill="#bcd8cf" opacity="0.26" /><path d={`M${x + 100} 215 v165 M${x} 298 h200`} stroke="#263431" strokeWidth="8" /></g>)}<Glow x={800} y={300} r={400} c="#d9fff0" o={0.12} />
      {/* Shelves of bottles down both walls. */}
      {[0, 1, 2].map((r) => <g key={r}><path d={`M0 ${250 + r * 130} L370 ${262 + r * 82} M1600 ${250 + r * 130} L1230 ${262 + r * 82}`} stroke="#121a18" strokeWidth="10" />{range(8).map((i) => { const k = 1 - i * 0.06; const y = 250 + r * 130 + (i * 46 * (12 - r * 48)) / 370; const h = (34 + at(i, r + 3) * 34) * k; const c = ['#7fb7a0', '#c08a4d', '#8aa9c9', '#a8b26a'][Math.floor(at(i + r * 9, 5) * 4)]!; return <g key={i} opacity="0.75"><rect x={10 + i * 45} y={y - h - 4} width={24 * k} height={h} rx="4" fill={c} /><rect x={1566 - i * 45} y={y - h - 4} width={24 * k} height={h} rx="4" fill={c} /></g>; })}</g>)}
      {range(2 + Math.ceil(n / 2)).map((r) => { const y = 560 + r * 98; const k = 1 + r * 0.36; return <g key={r}>
        <path d={`M${800 - 440 * k} ${y} h${880 * k} l${20 * k} ${26 * k} h-${920 * k} Z`} fill="#5b6f69" /><rect x={800 - 450 * k} y={y + 26 * k} width={900 * k} height={56 * k} fill="#1f2b28" />
        {range(5).map((c) => { const x = 800 + (c - 2) * 170 * k; const f = ['#8ef0b4', '#f0c46a', '#79b9f2'][Math.floor(at(c + r * 5, 11) * 3)]!; return <g key={c}><path d={`M${x - 9 * k} ${y - 58 * k} h${18 * k} v${22 * k} l${20 * k} ${36 * k} h-${58 * k} l${20 * k} -${36 * k} Z`} fill="#dcefe9" opacity="0.28" stroke="#dcefe9" strokeWidth="2.5" /><path d={`M${x - 21 * k} ${y - 18 * k} h${42 * k} l${9 * k} ${18 * k} h-${60 * k} Z`} fill={f} opacity="0.75" /></g>; })}
        {range(3).map((c) => <Person key={c} x={800 + (c - 1) * 300 * k + 80 * k} y={y - 52 * k} size={1.7 * k} c="#c9d8d2" />)}
      </g>; })}
      {[560, 1040].map((x) => <rect key={x} x={x - 100} y="80" width="200" height="14" fill="#effff8" opacity="0.8" />)}
    </>
  ),

  newsroom: (n) => (
    <>
      <Room wall="#28313c" side="#1b222b" floor="#14181e" ceil="#101318" box={[340, 170, 1260, 500]} />
      <g transform="translate(0 0)"><rect x="380" y="195" width="840" height="230" fill="#0c1320" /><g clipPath="url(#js-news)"><Skyline y={425} c="#141d30" lit="#ffcf7a" k={9} tall={0.8} /></g>{range(6).map((i) => <path key={i} d={`M${380 + i * 168} 195 V425`} stroke="#1b222b" strokeWidth="10" />)}</g>
      {range(4).map((i) => <g key={i}><circle cx={560 + i * 160} cy="140" r="27" fill="#e9e4d4" /><path d={`M${560 + i * 160} 140 v-16 M${560 + i * 160} 140 l${10 - i * 6} 9`} stroke="#111" strokeWidth="4" /></g>)}
      {range(3 + n).map((r) => { const y = 520 + r * 58; const k = 1 + r * 0.24; return <g key={r}>{range(6).map((c) => { const x = 800 + (c - 2.5) * 210 * k; return <g key={c}><path d={`M${x - 80 * k} ${y} h${160 * k} v${14 * k} h-${160 * k} Z`} fill="#3b2f24" /><rect x={x - 26 * k} y={y - 38 * k} width={52 * k} height={36 * k} fill={at(r * 9 + c) > 0.4 ? '#8fb7d8' : '#27313c'} opacity="0.8" /><path d={`M${x + 34 * k} ${y - 14 * k} h${30 * k} v${12 * k} h-${30 * k} Z`} fill="#d9d2bd" opacity="0.7" /></g>; })}</g>; })}
      <Lamp x={480} y={90} drop={90} /><Lamp x={1120} y={90} drop={90} />
    </>
  ),

  trading: (n) => (
    <>
      <defs><linearGradient id="js-dusk" x2="0" y2="1"><stop offset="0" stopColor="#0a1024" /><stop offset="1" stopColor="#6b3f3a" /></linearGradient></defs>
      <rect width={W} height={H} fill="url(#js-dusk)" />
      <Skyline y={620 + n * 40} c="#111a30" lit="#ffd58a" k={2} tall={1.3} /><Skyline y={760 + n * 40} c="#0a1020" lit="#ffe2ad" k={6} tall={1.5} />
      {range(5).map((i) => <path key={i} d={`M${i * 400} 0 V900`} stroke="#05070d" strokeWidth="16" />)}<path d="M0 90 H1600" stroke="#05070d" strokeWidth="14" />
      <path d="M0 790 H1600 V900 H0 Z" fill="#0b0d14" />
      {range(8).map((i) => <g key={i}><rect x={30 + i * 200} y="680" width="150" height="96" rx="5" fill="#060a10" stroke="#1d2734" strokeWidth="5" /><path d={`M${42 + i * 200} ${750 - at(i) * 20} ${range(6).map((j) => `L${42 + i * 200 + (j + 1) * 21} ${755 - at(i * 7 + j, 3) * 60}`).join(' ')}`} stroke={at(i, 4) > 0.45 ? '#5fe0a0' : '#ff7a70'} strokeWidth="4" fill="none" /></g>)}
    </>
  ),

  stage: (n) => (
    <>
      <rect width={W} height={H} fill="#0d0812" />
      <path d="M0 0 H1600 V150 Q800 250 0 150 Z" fill="#5d1326" />{range(16).map((i) => <path key={i} d={`M${i * 100} 0 q30 90 6 ${170 + Math.sin(i / 5) * 30}`} stroke="#2c0711" strokeWidth="12" fill="none" />)}
      <path d="M0 0 H190 Q230 420 120 760 H0 Z M1600 0 H1410 Q1370 420 1480 760 H1600 Z" fill="#6f172d" />{[40, 90, 140].map((x) => <g key={x}><path d={`M${x} 0 Q${x + 30} 400 ${x - 10} 760`} stroke="#33091a" strokeWidth="12" fill="none" /><path d={`M${1600 - x} 0 Q${1570 - x} 400 ${1610 - x} 760`} stroke="#33091a" strokeWidth="12" fill="none" /></g>)}
      <path d="M120 760 L300 560 H1300 L1480 760 Z" fill="#4b2f1d" /><path d="M120 760 H1480 V790 H120 Z" fill="#2b190f" />
      {range(3 + n).map((i) => { const x = 330 + (i * 940) / (2 + n); return <g key={i}><Glow x={x} y={180} r={60} c={['#ffd58a', '#ff8fb0', '#8fb8ff'][i % 3]!} o={0.75} /><Beam x={x} y={180} to={620 + i * 60} w={120} c={['#ffd58a', '#ff8fb0', '#8fb8ff'][i % 3]!} o={0.15} /></g>; })}
      <path d="M800 640 V500 M770 645 h60" stroke="#c9c9cf" strokeWidth="7" /><ellipse cx="800" cy="490" rx="13" ry="18" fill="#c9c9cf" />
      <Crowd x={0} y={800} w={1600} rows={n >= 2 ? 3 : 1} gap={34} size={1.5} c="#050308" k={3} />
    </>
  ),

  army: (n) => n >= 3 ? (
    // The map room.
    <>
      <Room wall="#3a3d2a" side="#25281b" floor="#191b12" ceil="#13150e" box={[340, 140, 1260, 520]} />
      <rect x="440" y="180" width="720" height="290" fill="#8a8258" stroke="#2a2415" strokeWidth="12" /><path d="M470 330 q90 -110 190 -60 t170 -30 t140 60 t160 -40 M520 440 q120 -60 230 -10 t300 -60" stroke="#4c5a36" strokeWidth="26" fill="none" opacity="0.6" /><path d="M640 200 q40 120 -10 250 M900 200 q-30 130 40 250" stroke="#46708a" strokeWidth="8" fill="none" /><path d="M560 390 q120 -90 260 -40 t240 -70" stroke="#a5281f" strokeWidth="7" strokeDasharray="18 10" fill="none" />{range(9).map((i) => <path key={i} d={`M${520 + i * 66} ${270 + at(i) * 120} l0 -26 l18 7 l-18 8`} stroke="#1a1a12" strokeWidth="3" fill={i % 2 ? '#a5281f' : '#24456b'} />)}
      <path d="M260 760 L460 600 H1140 L1340 760 Z" fill="#5b4a2c" /><path d="M520 640 h560 l70 80 H450 Z" fill="#b2a878" /><path d="M260 760 H1340 V820 H260 Z" fill="#332815" />
      <Crowd x={150} y={560} w={300} rows={1} gap={92} size={2.8} c="#12140c" k={3} /><Crowd x={1170} y={560} w={300} rows={1} gap={92} size={2.8} c="#12140c" k={4} /><Lamp x={800} y={90} drop={100} /><Glow x={800} y={640} r={360} c="#ffe0a0" o={0.24} />
    </>
  ) : (
    <>
      <defs><linearGradient id="js-dawn" x2="0" y2="1"><stop offset="0" stopColor="#2a3034" /><stop offset="1" stopColor="#a48a62" /></linearGradient></defs>
      <rect width={W} height={H} fill="url(#js-dawn)" /><path d="M0 440 Q300 370 620 420 T1200 390 T1600 430 V600 H0 Z" fill="#3b4232" />
      {range(5).map((i) => <g key={i}><rect x={60 + i * 320} y="430" width="240" height="90" fill="#2c3125" /><path d={`M${45 + i * 320} 432 l135 -54 l135 54 Z`} fill="#20241b" />{range(4).map((j) => <rect key={j} x={82 + i * 320 + j * 54} y="455" width="24" height="26" fill="#e2c27c" opacity="0.6" />)}</g>)}
      <rect y="515" width={W} height="385" fill="#4a4a3d" /><path d="M800 515 V230" stroke="#1a1c15" strokeWidth="9" /><path d="M804 236 q60 -16 110 6 v62 q-50 -20 -110 -4 Z" fill="#54613a" />
      {range(3 + n).map((r) => <Crowd key={r} x={-20} y={560 + r * 62} w={1640} rows={1} gap={44} size={1.2 + r * 0.22} c={r % 2 ? '#1f2418' : '#262c1c'} k={40} full />)}
    </>
  ),

  spies: (n) => n >= 3 ? (
    // The room with no windows.
    <>
      <Room wall="#101a22" side="#0a1118" floor="#080d12" ceil="#070b0f" box={[340, 140, 1260, 500]} />
      {range(3).flatMap((r) => range(5).map((c) => <g key={`${r}-${c}`}><rect x={380 + c * 170} y={165 + r * 105} width="150" height="90" fill={at(r * 5 + c) > 0.3 ? '#16384a' : '#0a1319'} stroke="#05080b" strokeWidth="5" />{at(r * 5 + c) > 0.3 && <path d={`M${392 + c * 170} ${230 + r * 105} q30 -${20 + at(c, r) * 40} 60 -10 t60 -8`} stroke="#66c6e0" strokeWidth="3" fill="none" opacity="0.7" />}</g>))}
      <Glow x={800} y={320} r={420} c="#3fa3c4" o={0.22} /><path d="M330 720 L520 590 H1080 L1270 720 Z" fill="#141c22" /><path d="M330 720 H1270" stroke="#3fa3c4" strokeWidth="4" opacity="0.6" /><Crowd x={300} y={545} w={1000} rows={1} gap={110} size={2.7} c="#04070a" k={6} />
    </>
  ) : (
    <>
      <defs><linearGradient id="js-fog" x2="0" y2="1"><stop offset="0" stopColor="#0a1016" /><stop offset="1" stopColor="#33424a" /></linearGradient></defs>
      <rect width={W} height={H} fill="url(#js-fog)" /><Skyline y={520} c="#121b22" k={3} tall={0.9} lit="#d8c48a" /><rect y="520" width={W} height="380" fill="#10181e" />
      <path d="M0 520 L560 520 L240 900 H0 Z M1600 520 L1040 520 L1360 900 H1600 Z" fill="#0b1116" />{range(9).map((i) => <ellipse key={i} cx={300 + at(i, 2) * 1000} cy={600 + i * 32} rx={60 + i * 12} ry="4" fill="#d9c58c" opacity="0.18" />)}
      {[330, 1270].map((x) => <g key={x}><path d={`M${x} 700 V270`} stroke="#05080b" strokeWidth="12" /><path d={`M${x - 20} 270 h40 l-8 -46 h-24 Z`} fill="#ffe2a0" /><Glow x={x} y={250} r={150} c="#ffd98c" o={0.45} /><Beam x={x} y={260} to={x} w={220} c="#ffd98c" o={0.14} /></g>)}
      <path d="M1010 760 v-150 q0 -46 38 -46 q38 0 38 46 v150 l-16 60 h-44 Z" fill="#04070a" /><path d="M1006 548 h84 M1022 548 q4 -38 26 -38 q22 0 26 38 Z" stroke="#04070a" strokeWidth="9" fill="#04070a" /><circle cx="1048" cy="556" r="20" fill="#04070a" />
    </>
  ),

  boardroom: (n) => (
    <>
      <defs><linearGradient id="js-eve" x2="0" y2="1"><stop offset="0" stopColor="#101a30" /><stop offset="1" stopColor={n >= 3 ? '#c47a4a' : '#5a5560'} /></linearGradient></defs>
      <rect width={W} height={H} fill="url(#js-eve)" /><Skyline y={600 + n * 16} c="#17213a" lit="#ffdf9e" k={12} tall={1.1} />
      {range(6).map((i) => <path key={i} d={`M${i * 320} 0 V640`} stroke="#0a0d14" strokeWidth="14" />)}<rect y="640" width={W} height="260" fill="#17120f" />
      <path d="M200 830 Q800 650 1400 830 L1500 900 H100 Z" fill="#4a2f1f" /><path d="M200 830 Q800 650 1400 830" stroke="#c08a4a" strokeWidth="5" fill="none" />
      {range(4 + n * 2).map((i) => { const u = (i + 0.5) / (4 + n * 2); const x = 230 + u * 1140; const y = 700 + Math.abs(u - 0.5) ** 2 * 260; return <path key={i} d={`M${x - 34} ${y + 90} V${y} q0 -30 34 -30 q34 0 34 30 V${y + 90} Z`} fill="#0c0a0a" />; })}
    </>
  ),
};

export const JobScene = memo(function JobScene({ scene }: { scene: Scene }) {
  return (
    <div className="job-scene" aria-hidden data-scene={scene.id} data-rank={scene.rank}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMin slice">
        <defs>
          <filter id="js-soft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="28" /></filter>
          {/* Brush marks: the edges wander a little and the flat colour gets a grain. */}
          <filter id="js-paint" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.018 0.03" numOctaves="3" seed="7" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="9" xChannelSelector="R" yChannelSelector="G" result="d" />
            <feTurbulence type="fractalNoise" baseFrequency="0.012 0.16" numOctaves="4" seed="3" result="b" />
            <feColorMatrix in="b" type="matrix" values="0 0 0 0 1  0 0 0 0 0.95  0 0 0 0 0.85  0.55 0 0 0 -0.2" result="g" />
            <feComposite in="g" in2="d" operator="in" result="grain" />
            <feBlend in="grain" in2="d" mode="soft-light" />
          </filter>
          <radialGradient id="js-round"><stop offset="0" stopColor="#fff" /><stop offset="0.35" stopColor="#fff" stopOpacity="0.55" /><stop offset="0.7" stopColor="#fff" stopOpacity="0.14" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
          <mask id="js-fade" maskUnits="userSpaceOnUse" x="-1" y="-1" width="2" height="2"><circle r="1" fill="url(#js-round)" /></mask>
          <clipPath id="js-balcony"><path d="M690 560 V270 A110 110 0 0 1 910 270 V560 Z" /></clipPath>
          <clipPath id="js-news"><rect x="380" y="195" width="840" height="230" /></clipPath>
        </defs>
        <g filter="url(#js-paint)" transform="translate(-24 -14) scale(1.03)">{PAINT[scene.id](scene.rank, Boolean(scene.bench))}</g>
      </svg>
      <div className="job-scene-shade" />
    </div>
  );
});
