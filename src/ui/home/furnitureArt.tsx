/**
 * Furniture drawn for the cutaway: small original line-and-fill pieces, each standing on (0, 0) with its back to the
 * wall. Wall pieces hang from (0, 0). A few colours come from the room's own palette so that things belong together.
 */
import type { ReactNode } from 'react';
import type { Art } from '../../systems/furniture';

const WOOD = '#8a5f3c';
const DARK = '#5b3d28';
const PINE = '#c79a62';
const STEEL = '#aab2b8';
const CREAM = '#e6dcc4';
const INK = '#23211f';

const R = (x: number, y: number, w: number, h: number, fill: string, rx = 1.5): ReactNode => <rect x={x} y={y} width={w} height={h} rx={rx} fill={fill} />;
const L = (x1: number, y1: number, x2: number, y2: number, stroke: string, w = 2): ReactNode => <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={w} strokeLinecap="round" />;
const C = (cx: number, cy: number, r: number, fill: string): ReactNode => <circle cx={cx} cy={cy} r={r} fill={fill} />;
const P = (d: string, fill: string, stroke?: string, w = 1.5): ReactNode => <path d={d} fill={fill} {...(stroke ? { stroke, strokeWidth: w, strokeLinecap: 'round', strokeLinejoin: 'round' } : {})} />;

/** `cloth` is the room's upholstery colour. */
/** Round-2 pieces drawn only in 3D: the cutaway shows the nearest older drawing. */
const BORROW: Partial<Record<Art, Art>> = {
  four_poster: 'pine_bed', bunk_bed: 'pine_bed', cot: 'iron_bed', rocking_chair: 'armchair', recliner: 'armchair', sideboard: 'flat_shelves', cocktail_cabinet: 'radiogram',
  chest: 'flat_shelves', dressing_table: 'writing_desk', computer: 'computer_desk', console: 'hifi', jukebox: 'radiogram', clock: 'picture', desk_lamp: 'standard_lamp',
  microwave: 'hifi', stove: 'range', shed: 'bench', trampoline: 'swing', hot_tub: 'barbecue', rocking_horse: 'toy_box', dolls_house: 'toy_box',
};

export function drawArt(given: Art, cloth: string): ReactNode {
  const art = BORROW[given] ?? given;
  switch (art) {
    case 'iron_bed': return <>{P('M-46 0V-40M-46 -36H-34M-34 0V-40M46 0V-28M36 0V-28M36 -26H46', 'none', '#3c4044', 2.5)}{R(-44, -20, 88, 9, CREAM, 3)}{R(-20, -23, 64, 12, cloth, 3)}{R(-42, -27, 20, 8, '#f4efe2', 4)}</>;
    case 'divan': return <>{P('M-48 0V-38Q-48 -46 -40 -46H-40V0Z', cloth)}{R(-44, -16, 92, 14, '#cbb9a0', 2)}{R(-44, -25, 92, 11, '#efe8d8', 4)}{R(-16, -27, 64, 14, cloth, 4)}{R(-42, -32, 24, 9, '#fbf7ee', 4)}</>;
    case 'pine_bed': return <>{R(-50, -44, 6, 44, PINE)}{R(-50, -40, 10, 4, PINE)}{R(-50, -30, 10, 4, PINE)}{R(44, -28, 6, 28, PINE)}{R(-46, -14, 92, 6, PINE)}{R(-44, -23, 88, 10, '#f3ecdd', 4)}{R(-14, -25, 58, 13, cloth, 4)}{R(-42, -30, 24, 9, '#fff9ee', 4)}</>;
    case 'low_bed': return <>{R(-50, -30, 5, 30, '#d9cbb4')}{R(-48, -9, 98, 6, '#d9cbb4')}{R(-45, -21, 94, 13, '#f5f1e8', 5)}{R(-12, -24, 62, 16, cloth, 5)}{R(-43, -28, 26, 9, '#ffffff', 4)}</>;
    case 'armchair': return <>{P('M-16 -8V-42Q-16 -50 -6 -50H8Q16 -50 16 -42V-8Z', cloth)}{R(-20, -26, 7, 20, WOOD, 3)}{R(13, -26, 7, 20, WOOD, 3)}{R(-14, -20, 28, 9, cloth, 4)}{P('M-14 -20H14', 'none', 'rgba(0,0,0,.25)')}{L(-16, -6, -16, 0, DARK)}{L(16, -6, 16, 0, DARK)}</>;
    case 'settee': return <>{R(-44, -38, 88, 28, cloth, 6)}{R(-48, -26, 10, 20, cloth, 4)}{R(38, -26, 10, 20, cloth, 4)}{R(-38, -20, 37, 11, cloth, 4)}{R(1, -20, 37, 11, cloth, 4)}{P('M-38 -20H-1M1 -20H38M0 -36V-21', 'none', 'rgba(0,0,0,.28)')}{L(-40, -6, -43, 0, WOOD, 2.5)}{L(40, -6, 43, 0, WOOD, 2.5)}</>;
    case 'corner_sofa': return <>{R(-52, -40, 104, 34, '#4a322a', 8)}{R(-56, -29, 13, 28, '#5a3d33', 6)}{R(43, -29, 13, 28, '#5a3d33', 6)}{[-42, -14, 14].map((x) => <g key={x}>{R(x, -38, 27, 18, '#63443a', 5)}{R(x, -21, 27, 13, '#6d4c41', 5)}</g>)}</>;
    case 'beanbag': return <>{P('M-20 0Q-26 -14 -12 -24Q-2 -34 10 -24Q26 -14 20 0Z', '#c8553d')}{P('M-8 -20Q0 -10 10 -20', 'none', 'rgba(0,0,0,.25)')}</>;
    case 'gateleg': return <>{R(-30, -30, 60, 4, DARK)}{L(-20, -26, -20, 0, DARK, 3)}{L(20, -26, 20, 0, DARK, 3)}{L(-20, -8, 20, -8, DARK)}{chair(-42, DARK)}{chair(42, DARK, true)}</>;
    case 'kitchen_chairs': return <>{R(-32, -31, 64, 5, '#e2c65c', 2)}{L(-26, -26, -29, 0, STEEL, 2.2)}{L(26, -26, 29, 0, STEEL, 2.2)}{chair(-44, STEEL)}{chair(44, STEEL, true)}</>;
    case 'dining_table': return <>{R(-48, -32, 96, 5, WOOD, 2)}{P('M-34 -27Q-28 -14 -34 0M34 -27Q28 -14 34 0', 'none', DARK, 4)}{chair(-60, DARK)}{chair(60, DARK, true)}{chair(-14, DARK)}{chair(14, DARK, true)}{P('M-5 -32Q-6 -40 0 -40Q6 -40 5 -32Z', '#b8c9c4')}{C(0, -43, 4, '#d7806a')}</>;
    case 'coffee_table': return <>{R(-26, -16, 52, 3, 'rgba(120,140,140,.75)', 1)}{L(-22, -13, -22, 0, STEEL)}{L(22, -13, 22, 0, STEEL)}{R(-10, -19, 14, 3, '#c8a15a', 0)}</>;
    case 'standard_lamp': return <>{L(0, 0, 0, -58, DARK, 2.5)}{R(-8, -3, 16, 3, DARK)}{P('M-9 -74H9L16 -56H-16Z', '#e8c07a')}{P('M-16 -56v4M-10 -56v4M-4 -56v4M2 -56v4M8 -56v4M14 -56v4', 'none', '#b98f4d', 1)}{glow(0, -60)}</>;
    case 'lava_lamp': return <>{R(-7, -20, 14, 20, DARK, 1)}{P('M-6 -22L-3 -46H3L6 -22Z', '#e0714f')}{C(-1, -30, 3, '#f8c25c')}{C(1, -39, 2, '#f8c25c')}{P('M-3 -46H3L1 -52H-1Z', STEEL)}{glow(0, -34)}</>;
    case 'uplighter': return <>{L(0, 0, 0, -68, INK, 2)}{R(-8, -2, 16, 2, INK)}{P('M-11 -74H11L4 -67H-4Z', INK)}{glow(0, -84)}</>;
    case 'smart_lamp': return <>{L(0, 0, 0, -30, STEEL, 2)}{R(-6, -2, 12, 2, STEEL)}{C(0, -38, 9, '#d9b8ff')}{glow(0, -38)}</>;
    case 'rag_rug': return <>{P('M-42 0H42L34 -9H-34Z', '#8d5a4a')}{P('M-40 -2H40M-37 -5H37M-35 -8H35', 'none', '#c9a26b', 1.2)}</>;
    case 'swirl_rug': return <>{P('M-70 1H70L58 -11H-58Z', '#a85a24')}{[-44, -22, 0, 22, 44].map((x) => <ellipse key={x} cx={x} cy={-5} rx={8} ry={3} fill="none" stroke="#e2a03c" strokeWidth={1.5} />)}</>;
    case 'plain_rug': return <>{P('M-56 1H56L46 -10H-46Z', cloth)}{P('M-50 -1H50L42 -8H-42Z', 'none', 'rgba(255,255,255,.35)', 1)}</>;
    case 'bath_mat': return <ellipse cx={0} cy={-3} rx={20} ry={4} fill={cloth} />;
    case 'wireless': return <>{table(24)}{P('M-13 -24V-38Q-13 -46 0 -46Q13 -46 13 -38V-24Z', WOOD)}{C(0, -36, 6, '#d6b878')}{R(-8, -29, 16, 2.5, '#f3dfa8', 1)}</>;
    case 'bush_tv': return <>{table(20)}{R(-16, -48, 32, 27, WOOD, 3)}{R(-12, -45, 20, 17, '#6f8791', 5)}{C(12, -42, 1.6, CREAM)}{C(12, -36, 1.6, CREAM)}{L(-2, -48, -10, -60, STEEL, 1.2)}{L(2, -48, 10, -60, STEEL, 1.2)}</>;
    case 'colour_tv': return <>{table(18)}{R(-23, -50, 46, 32, DARK, 3)}{R(-19, -46, 32, 24, '#5f9fb0', 6)}{P('M-19 -30Q-6 -40 13 -30V-24Q13 -22 11 -22H-17Q-19 -22 -19 -24Z', '#7dac5c')}{C(17, -42, 1.8, CREAM)}{C(17, -36, 1.8, CREAM)}</>;
    case 'flat_tv': return <>{R(-30, -14, 60, 12, '#3a3f45', 2)}{R(-34, -56, 68, 39, '#101418', 2)}{R(-31, -53, 62, 33, '#35617c', 1)}{P('M-31 -32L-12 -44L4 -32L16 -38L31 -28V-20H-31Z', '#274454')}{R(-6, -17, 12, 3, '#101418')}</>;
    case 'gramophone': return <>{table(26)}{R(-13, -38, 26, 12, WOOD)}{P('M4 -38Q4 -50 -4 -54L16 -66Q20 -56 10 -50Q7 -46 7 -38Z', '#c8993f')}</>;
    case 'radiogram': return <>{R(-32, -32, 64, 28, WOOD, 2)}{R(-28, -28, 24, 20, '#c9b07c', 1)}{R(2, -28, 26, 9, '#efe0b4', 1)}{C(8, -12, 2.4, CREAM)}{C(20, -12, 2.4, CREAM)}{L(-26, -4, -28, 0, DARK, 2.5)}{L(26, -4, 28, 0, DARK, 2.5)}</>;
    case 'hifi': return <>{R(-13, -46, 26, 46, '#23262a', 1)}{[-43, -32, -21, -10].map((y, i) => <g key={y}>{R(-11, y, 22, 9, '#33383e', 1)}{C(-6, y + 4.5, 1.6, i % 2 ? '#e2625a' : '#5cc08a')}{L(-1, y + 4.5, 7, y + 4.5, '#7c858d', 1.4)}</g>)}{R(16, -34, 11, 34, '#2d2926', 1)}{C(21.5, -24, 3.5, '#5b554f')}{C(21.5, -11, 4.5, '#5b554f')}</>;
    case 'speaker': return <>{table(24)}{R(-8, -40, 16, 16, '#dfe3e6', 5)}{C(0, -32, 5, '#b7bec4')}</>;
    case 'piano': return <>{R(-34, -50, 68, 50, '#3d2519', 2)}{R(-36, -27, 72, 7, '#2c1a11', 1)}{R(-31, -26, 62, 4, '#f3efe2', 0)}{P('M-27 -26v2.5M-21 -26v2.5M-13 -26v2.5M-7 -26v2.5M1 -26v2.5M7 -26v2.5M15 -26v2.5M23 -26v2.5', 'none', INK, 2)}{R(-12, -44, 24, 12, '#efe6cf', 0)}</>;
    case 'picture': return <>{R(-17, -12, 34, 25, '#b08a45', 1)}{R(-14, -9, 28, 19, '#8fa58c', 0)}{P('M-14 4L-4 -3L6 3L14 0V10H-14Z', '#5f7757')}{P('M0 5V-1M0 -1L-3 -5M0 -1L3 -5', 'none', '#4b2f1d', 1.6)}</>;
    case 'ducks': return <>{[[-20, 8], [-2, 0], [15, -8]].map(([x, y], i) => <g key={i} transform={`translate(${x} ${y}) scale(${1 - i * 0.16})`}>{P('M-9 1Q0 -3 5 0Q8 -5 11 -3L14 -2L10 0Q4 6 -9 1Z', '#6b7f52')}{P('M-3 0Q-8 -9 -2 -10Q2 -5 3 0Z', '#8a6a48')}{C(11, -3, 2, '#2f5b4a')}</g>)}</>;
    case 'poster': return <>{R(-12, -17, 24, 34, '#d8482f', 0)}{C(0, -4, 7, '#f6d25a')}{R(-9, 7, 18, 3, INK, 0)}{R(-6, 11, 12, 2, INK, 0)}</>;
    case 'mirror': return <>{P('M-18 14V-4Q-18 -18 0 -18Q18 -18 18 -4V14Z', '#c49a4a')}{P('M-14 11V-3Q-14 -14 0 -14Q14 -14 14 -3V11Z', '#a9c0c6')}{L(-8, 4, 2, -9, 'rgba(255,255,255,.6)', 1.5)}</>;
    case 'aspidistra': return <>{pot('#a8553b')}{P('M0 -12Q-16 -22 -18 -38Q-6 -32 0 -12Q-6 -34 0 -46Q8 -32 0 -12Q12 -32 18 -36Q18 -22 0 -12Z', '#456b43')}</>;
    case 'cheese_plant': return <>{pot('#d9cbb0')}{P('M0 -12Q-3 -34 -14 -42M0 -12Q2 -36 12 -50M0 -12Q6 -24 18 -30', 'none', '#3f6040')}{[[-15, -44], [13, -52], [20, -31]].map(([x, y], i) => <g key={i}>{P(`M${x! - 9} ${y}Q${x} ${y! - 11} ${x! + 9} ${y}Q${x} ${y! + 11} ${x! - 9} ${y}Z`, '#4d8450')}{L(x! - 3, y! + 3, x! + 1, y!, '#26402a', 1.6)}</g>)}</>;
    case 'fig': return <>{pot('#e5e2dc')}{L(0, -12, 0, -46, '#6b4d34')}{[[-7, -30], [7, -36], [-7, -44], [6, -50], [-1, -56]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx={7} ry={5} fill="#5b8a4e" />)}</>;
    case 'bookcase': return <>{R(-20, -66, 40, 66, DARK, 1)}{[-62, -46, -30, -14].map((y, i) => <g key={y}>{R(-17, y, 34, 13, '#38251a', 0)}{[0, 1, 2, 3, 4, 5].map((b) => <rect key={b} x={-16 + b * 5.4} y={y + 2 + ((b + i) % 3)} width={4.4} height={11 - ((b + i) % 3)} fill={['#a4473a', '#40688a', '#c9a45a', '#5f7f58', '#8b5a7a', '#d8cfb8'][(b * 2 + i) % 6]} />)}</g>)}</>;
    case 'flat_shelves': return <>{R(-19, -62, 38, 62, '#ece7dc', 0)}{[[-17, -60], [1, -60], [-17, -40], [1, -40], [-17, -20], [1, -20]].map(([x, y], i) => <g key={i}>{R(x!, y!, 16, 18, '#c9c2b4', 0)}{i % 2 ? R(x! + 2, y! + 8, 12, 10, ['#b0603f', '#567d8c', '#d2ac54'][i % 3]!, 1) : R(x! + 3, y! + 4, 4, 14, '#7b5f86', 0)}</g>)}</>;
    case 'wardrobe': return <>{P('M-23 -76Q0 -84 23 -76V-3H-23Z', WOOD)}{P('M0 -78V-6M-19 -70H-3V-20H-19ZM3 -70H19V-20H3Z', 'none', DARK, 1.6)}{C(-3, -42, 1.4, '#d8b15f')}{C(3, -42, 1.4, '#d8b15f')}{L(-20, -3, -20, 0, DARK, 3)}{L(20, -3, 20, 0, DARK, 3)}</>;
    case 'writing_desk': return <>{R(-24, -32, 48, 4, WOOD)}{R(8, -28, 14, 22, WOOD)}{C(15, -23, 1.2, '#d8b15f')}{C(15, -14, 1.2, '#d8b15f')}{L(-21, -28, -21, 0, DARK, 2.5)}{L(21, -6, 21, 0, DARK, 2.5)}{R(-16, -35, 14, 3, '#efe6cf', 0)}{P('M2 -32V-40', 'none', INK)}{chair(-6, DARK)}</>;
    case 'computer_desk': return <>{R(-24, -32, 48, 3, '#c9a77a')}{L(-22, -29, -22, 0, STEEL)}{L(22, -29, 22, 0, STEEL)}{R(-18, -26, 28, 2.5, '#b8966a')}{R(-13, -52, 24, 18, '#d6d2c6', 2)}{R(-10, -49, 18, 12, '#3c6f7d', 1)}{R(14, -20, 8, 19, '#d6d2c6', 1)}</>;
    case 'range': return <>{R(-22, -36, 44, 36, '#26282a', 2)}{R(-18, -28, 17, 15, '#3a3d40')}{R(3, -28, 15, 22, '#3a3d40')}{R(-15, -10, 11, 6, '#e2752f')}{R(8, -76, 8, 40, '#26282a', 0)}{P('M-14 -36V-41Q-8 -46 -2 -41V-36Z', '#6d7276')}</>;
    case 'gas_cooker': return <>{R(-15, -36, 30, 36, '#e9e4d6', 2)}{R(-11, -25, 22, 18, '#c9c4b4', 1)}{L(-9, -28, 9, -28, STEEL)}{P('M-12 -36V-54H12V-48H-8V-36Z', '#d8d2c2')}{C(-9, -32, 1.3, INK)}{C(-3, -32, 1.3, INK)}{C(3, -32, 1.3, INK)}{C(9, -32, 1.3, INK)}{R(-8, -42, 14, 6, '#5f7f8c', 2)}</>;
    case 'electric_oven': return <>{R(-16, -36, 32, 36, '#2e3236', 1)}{R(-16, -38, 32, 3, '#15181b', 0)}{R(-12, -26, 24, 17, '#14171a', 1)}{L(-11, -30, 11, -30, STEEL)}{R(5, -34, 7, 2.4, '#5cc08a', 0)}</>;
    case 'meat_safe': return <>{R(-14, -40, 28, 32, '#7c8a6e', 1)}{R(-10, -36, 20, 24, '#59654e', 0)}{P('M-10 -30H10M-10 -24H10M-10 -18H10M-5 -36V-12M0 -36V-12M5 -36V-12', 'none', '#7c8a6e', .8)}{L(-11, -8, -11, 0, DARK)}{L(11, -8, 11, 0, DARK)}</>;
    case 'fridge': return <>{R(-14, -46, 28, 44, '#efece2', 5)}{L(-9, -32, -9, -22, STEEL, 2.4)}{R(3, -41, 7, 3, STEEL)}{L(-10, -2, -10, 0, INK)}{L(10, -2, 10, 0, INK)}</>;
    case 'fridge_freezer': return <>{R(-15, -74, 30, 73, '#dfe3e4', 2)}{L(-15, -30, 15, -30, '#a9b1b4', 1.4)}{L(-10, -44, -10, -34, '#8b9599', 2.2)}{L(-10, -26, -10, -16, '#8b9599', 2.2)}{R(-2, -62, 6, 7, '#e8c65a', 0)}{R(5, -57, 6, 5, '#d77a68', 0)}</>;
    case 'twin_tub': return <>{R(-17, -34, 34, 32, '#e4e7e6', 2)}{L(-17, -28, 17, -28, '#9aa6aa', 1.2)}{L(0, -34, 0, -28, '#9aa6aa', 1.2)}{C(-11, -31, 1.4, '#40688a')}{C(11, -31, 1.4, '#40688a')}{P('M17 -20Q24 -18 22 -4', 'none', '#6d7276', 2.4)}</>;
    case 'washing_machine': return <>{R(-15, -34, 30, 34, '#eceeee', 2)}{C(0, -15, 9, '#8fa3ad')}{C(0, -15, 6.5, '#3f5b69')}{R(-11, -31, 9, 3, '#c0c8cb', 1)}{C(9, -29.5, 1.8, '#5b6a71')}</>;
    case 'paraffin': return <>{P('M-9 0H9L7 -24H-7Z', '#4d6a5a')}{R(-5, -20, 10, 10, '#f0a24a', 2)}{P('M-6 -24Q0 -34 6 -24', 'none', STEEL)}</>;
    case 'gas_fire': return <>{R(-19, -28, 38, 28, '#8a6d52', 2)}{R(-14, -23, 28, 17, '#2a2320', 1)}{[-20, -15, -10].map((y) => <g key={y}>{R(-12, y, 24, 2.4, '#f08a3c', 1)}</g>)}</>;
    case 'oil_radiator': return <>{[-14, -8, -2, 4, 10].map((x) => <g key={x}>{R(x, -27, 4.6, 24, '#e8e6df', 2)}</g>)}{C(-10, -1.5, 1.8, INK)}{C(10, -1.5, 1.8, INK)}</>;
    case 'bench': return <>{R(-30, -17, 60, 4, WOOD)}{R(-30, -33, 60, 3.4, WOOD)}{R(-30, -27, 60, 3.4, WOOD)}{L(-27, -34, -27, 0, DARK, 3)}{L(27, -34, 27, 0, DARK, 3)}</>;
    case 'swing': return <>{P('M-24 0L-14 -70H14L24 0M-14 -70L-4 0M14 -70L4 0', 'none', '#b04b3b', 2.6)}{P('M-6 -70V-18M6 -70V-18', 'none', STEEL, 1.3)}{R(-9, -18, 18, 3, WOOD)}</>;
    case 'barbecue': return <>{P('M-14 -26Q0 -10 14 -26Z', INK)}{P('M-14 -28Q0 -46 14 -28Z', '#8e2f28')}{L(-6, -18, -12, 0, STEEL)}{L(6, -18, 12, 0, STEEL)}{L(0, -17, 0, -4, STEEL)}</>;
    case 'toy_box': return <>{R(-17, -18, 34, 18, '#3f7a8c', 2)}{R(-19, -22, 38, 5, '#d8a53f', 2)}{C(-7, -25, 5, '#c8553d')}{P('M2 -22L7 -32L12 -22Z', '#6fa15c')}{C(0, -9, 3.4, '#f0dba4')}</>;
    case 'train_set': return <>{<ellipse cx={0} cy={-3} rx={32} ry={5} fill="none" stroke="#8d8577" strokeWidth={2} />}{R(-9, -13, 14, 8, '#2f6b4a', 1)}{R(-9, -18, 6, 6, '#2f6b4a', 1)}{R(1, -17, 3, 5, INK)}{C(-6, -4, 2, INK)}{C(2, -4, 2, INK)}{R(-22, -11, 11, 6, '#a4473a', 1)}</>;
    case 'towel_rail': return <>{P('M-10 -58V-16M10 -58V-16M-10 -54H10M-10 -44H10M-10 -34H10M-10 -24H10', 'none', STEEL, 2)}{R(-9, -45, 18, 17, cloth, 1)}</>;
  }
}

/** A chair in profile, for tables and desks. */
function chair(x: number, wood: string, flip = false): ReactNode {
  return <g key={`c${x}`} transform={`translate(${x} 0)${flip ? ' scale(-1 1)' : ''}`}><path d="M-6 -36V0M-6 -18H7V0" fill="none" stroke={wood} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" /></g>;
}
/** The small table things stand on. */
function table(h: number): ReactNode {
  return <>{R(-17, -h, 34, 3, DARK)}{L(-14, -h + 3, -15, 0, DARK)}{L(14, -h + 3, 15, 0, DARK)}</>;
}
function pot(fill: string): ReactNode {
  return <path d="M-8 -13H8L6 0H-6Z" fill={fill} />;
}
function glow(x: number, y: number): ReactNode {
  return <circle cx={x} cy={y} r={34} fill="url(#home-glow)" />;
}

const HUNG: ReadonlySet<Art> = new Set<Art>(['picture', 'ducks', 'poster', 'mirror']);

/** One piece on its own, for a card in the shop. */
export function FurnitureThumb({ art, tired }: { art: Art; tired?: boolean }) {
  return (
    <svg className={`fur-thumb${tired ? ' tired' : ''}`} viewBox={HUNG.has(art) ? '-44 -44 88 88' : '-66 -84 132 92'} aria-hidden="true">
      {!HUNG.has(art) && <line x1={-60} x2={60} y1={1} y2={1} stroke="currentColor" strokeOpacity={0.25} />}
      {drawArt(art, '#7d6a94')}
    </svg>
  );
}
