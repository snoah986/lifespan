/** Things worth having, and one thing in every building that is worth nothing at all. About 24 pixels each. */
import type { Pen } from './pen';
import type { GoodKind } from './plan';

export function paintGood(g: Pen, kind: GoodKind, trophy?: string, year = 1970): void {
  if (trophy) { paintTrophy(g, trophy); return; }
  switch (kind) {
    case 'silver': g.poly([[-9, -14], [9, -14], [6, -4], [-6, -4]], '#d9e0e4').rect(-2, -5, 4, 5, '#b4bec4').ell(0, 0, 8, 3, '#c9d2d8').ell(0, -14, 9, 3, '#f4f8fa').ring(-10, -10, 4, 4, '#c9d2d8', 2).ring(10, -10, 4, 4, '#c9d2d8', 2); break;
    case 'jewels': g.rect(-11, -8, 22, 9, '#6a2338', 2).rect(-11, -16, 22, 9, '#8a3048', 2).ring(0, -8, 7, 5, '#f2d778', 2.5, 0.2, Math.PI - 0.2).poly([[-4, -5], [0, -9], [4, -5], [0, 0]], '#8fe0f0').ell(-7, -8, 2, 2, '#f7f3e8').ell(7, -8, 2, 2, '#f7f3e8'); break;
    case 'cash': case 'notes': for (let i = 0; i < 3; i++) g.rect(-12 + i * 2, -4 - i * 5, 22, 7, i % 2 ? '#8fb088' : '#a9c49a', 1).rect(-3 + i * 2, -4 - i * 5, 5, 7, '#efe6c8'); g.ell(-1 + 4, -11, 2.5, 2.5, '#5f7f5a'); break;
    case 'camera': g.rect(-12, -14, 24, 14, '#2a2a2e', 3).rect(-12, -14, 24, 4, '#b9bec2', 2).ell(0, -6, 6, 6, '#8d9498').ell(0, -6, 4, 4, '#20303a').ell(-1.5, -7.5, 1.4, 1.4, '#e8f4f8').rect(-5, -18, 10, 5, '#3a3a40', 1); break;
    case 'vase': g.blob([[-5, -22], [5, -22], [4, -16], [11, -8], [6, 1], [-6, 1], [-11, -8], [-4, -16]], '#3f7fa0').ell(0, -21, 6, 2.5, '#e6f0f2').ring(0, -9, 9, 3, '#f0e6c8', 2, 0, Math.PI).ell(0, -7, 3, 3, '#e8b84a'); break;
    case 'painting': g.rect(-15, -24, 30, 24, '#c29a4a', 1).rect(-12, -21, 24, 18, '#8fb0b8').poly([[-12, -7], [-3, -15], [4, -9], [12, -14], [12, -3], [-12, -3]], '#5a7a4a').ell(6, -17, 2.5, 2.5, '#f6e6a0'); break;
    case 'fur': g.blob([[-12, -20], [0, -25], [12, -20], [14, 0], [0, 2], [-14, 0]], '#7a5238').line([[0, -21], [0, 0]], '#553622', 2.5).ell(-6, -20, 6, 4, '#a07a54').ell(6, -20, 6, 4, '#a07a54'); break;
    case 'watch': g.ring(0, -8, 9, 6, '#d6a83a', 3).ell(0, -3, 6, 6, '#e8c050').ell(0, -3, 4.4, 4.4, '#faf6e8').line([[0, -3], [0, -6]], '#2a2a2a', 1.3).line([[0, -3], [2.4, -3]], '#2a2a2a', 1.3); break;
    case 'bottle': for (const x of [-6, 5]) g.rect(x - 4, -15, 9, 15, x < 0 ? '#8a5a20' : '#3a6a44', 3).rect(x - 1.5, -22, 4, 8, x < 0 ? '#8a5a20' : '#3a6a44', 1).rect(x - 4, -11, 9, 6, '#f0e6cc').rect(x - 2, -24, 5, 3, '#c9382c', 1); break;
    case 'records': for (let i = 0; i < 4; i++) g.rect(-13 + i * 3, -20 + i, 20, 20, ['#c9584a', '#3f6f8c', '#e0b84a', '#7a4a78'][i]!, 1); g.ell(6, -7, 6, 6, 'rgba(255,255,255,0.25)').ell(6, -7, 2, 2, '#f0e6cc'); break;
    case 'carton': g.poly([[-13, -12], [-8, -18], [14, -18], [10, -12]], '#e0d2b0').rect(-13, -12, 23, 12, '#c9b488', 1).rect(-13, -8, 23, 3, '#b0402f').poly([[10, -12], [14, -18], [14, -5], [10, 0]], '#a8946a'); break;
    case 'handbag': g.ring(0, -13, 7, 8, '#6a2a30', 3, Math.PI, Math.PI * 2).poly([[-11, -14], [11, -14], [13, 0], [-13, 0]], '#8a3a44').rect(-4, -15, 8, 4, '#e0b84a', 1).line([[-10, -9], [10, -9]], '#6a2a30', 1.5); break;
    case 'ledger': g.rect(-12, -7, 24, 8, '#7a2a30', 1).rect(-11, -5, 22, 4, '#f0e8d0').rect(-12, -16, 24, 11, '#9a3a40', 1).rect(-12, -16, 5, 11, '#c9a24a').rect(-3, -13, 11, 4, '#efe2be'); break;
    case 'papers': g.turned(0, -5, -0.12, (p) => p.rect(-9, -9, 18, 14, '#e6dfca', 1)).turned(1, -8, 0.1, (p) => { p.rect(-9, -9, 18, 14, '#faf6e8', 1); for (let i = 0; i < 4; i++) p.rect(-6, -6 + i * 3, 12 - i * 2, 1.2, '#8a94a0'); }); break;
    case 'stamp': g.rect(-9, -5, 18, 5, '#7a3a2a', 1).rect(-7, -9, 14, 4, '#a85a3a', 1).ell(0, -14, 4, 4, '#4a2418').rect(-1.5, -14, 3, 6, '#4a2418').rect(7, -4, 11, 4, '#2f4f8a', 1); break;
    case 'parcel': g.poly([[-14, -12], [-9, -18], [15, -18], [11, -12]], '#d8b884').rect(-14, -12, 25, 12, '#bd9860', 1).poly([[11, -12], [15, -18], [15, -5], [11, 0]], '#9a7844').rect(-3, -12, 3, 12, '#efe6cc').line([[-14, -6], [11, -6]], '#efe6cc', 2); break;
    case 'tools': g.rect(-13, -8, 26, 9, '#a8382c', 2).rect(-13, -12, 26, 5, '#c94a3a', 2).ring(0, -12, 6, 5, '#2a2a2a', 2.5, Math.PI, Math.PI * 2).rect(-2, -7, 4, 3, '#e0d6b0'); break;
    case 'keys': g.ring(-5, -11, 5, 5, '#d8b14a', 2.5).line([[-2, -8], [8, 0]], '#d8b14a', 3).line([[5, -3], [8, -6]], '#d8b14a', 2.5).line([[-6, -6], [-4, 2]], '#b9bec2', 3).line([[-4, 0], [-1, -1]], '#b9bec2', 2); break;
    case 'rope': for (let i = 0; i < 3; i++) g.ring(0, -4 - i * 4, 12 - i, 5, i % 2 ? '#c9ab70' : '#e0c890', 3.5); break;
    case 'blanket': for (let i = 0; i < 3; i++) g.rect(-13 + i, -5 - i * 5, 26 - i * 2, 6, ['#8a8d84', '#a9aca2', '#93968c'][i]!, 2); g.rect(-13, -4, 26, 1.5, '#b0402f'); break;
    case 'civvies': g.poly([[-12, -18], [-4, -21], [4, -21], [12, -18], [9, -9], [7, -11], [7, 0], [-7, 0], [-7, -11], [-9, -9]], '#4a6a8a').line([[0, -19], [0, 0]], '#33506c', 1.5).poly([[-4, -21], [0, -15], [4, -21]], '#f0ead8'); break;
    case 'hook': g.line([[0, -2], [0, -14]], '#9aa2a4', 3.5).bend([0, -3], [-10, 2], [-11, -8], '#b9c0c2', 3).bend([0, -3], [10, 2], [11, -8], '#b9c0c2', 3).ring(0, -17, 3.5, 3.5, '#b9c0c2', 2.5); break;
    case 'wireless': if (year < 1975) g.rect(-14, -18, 28, 18, '#7a4a2a', 5).rect(-11, -15, 15, 12, '#d8c08a', 3).ell(9, -11, 3, 3, '#f0e2b0').ell(9, -4, 2.4, 2.4, '#3a2418').line([[-7, -14], [-7, -4]], '#9a7a44', 1).line([[-3, -14], [-3, -4]], '#9a7a44', 1); else if (year < 2006) g.rect(-15, -14, 30, 14, '#3a3d42', 2).ell(-9, -7, 4.6, 4.6, '#7d848a').ell(9, -7, 4.6, 4.6, '#7d848a').rect(-3.5, -11, 7, 6, '#c9d2d6', 1).ring(0, -13, 11, 6, '#7d848a', 2, Math.PI, Math.PI * 2); else g.rect(-12, -17, 24, 15, '#1d2126', 2).rect(-10, -15, 20, 11, '#4a7a9a', 1).rect(-14, -3, 28, 3, '#9aa2a8', 1); break;
    case 'shirt': g.rect(-11, -4, 22, 5, '#d6d0c0', 1).rect(-10, -9, 20, 6, '#8fb0cc', 1).poly([[-10, -9], [10, -9], [8, -14], [-8, -14]], '#f4f0e4').poly([[-4, -14], [0, -10], [4, -14]], '#c9c2ae'); break;
    case 'shoes': for (const x of [-7, 6]) g.blob([[x - 5, -8], [x + 1, -9], [x + 7, -3], [x + 7, 1], [x - 6, 1]], '#6a3422').rect(x - 6, -1, 13, 2.5, '#2a1a12', 1); break;
    case 'scent': g.rect(-7, -12, 14, 12, '#f0b8c4', 3).rect(-5, -9, 10, 7, '#e28aa0', 2).rect(-3, -18, 6, 7, '#e0c060', 1).ell(8, -17, 4, 3.4, '#e0c060'); break;
    case 'sweets': for (let i = 0; i < 6; i++) { const x = -9 + (i % 3) * 9; const y = -3 - Math.floor(i / 3) * 7; g.poly([[x - 6, y - 3], [x - 3, y], [x - 6, y + 3]], '#f4ecd8').poly([[x + 6, y - 3], [x + 3, y], [x + 6, y + 3]], '#f4ecd8').ell(x, y, 3.6, 3.2, ['#d9483a', '#e8b030', '#4f9a5a', '#4a7ac0', '#b05aa0', '#e07a30'][i]!); } break;
    case 'bars': for (const [x, y] of [[-8, 0], [6, 0], [-1, -8]] as const) g.poly([[x - 7, y], [x - 5, y - 7], [x + 5, y - 7], [x + 7, y]], '#d8a42c').poly([[x - 5, y - 7], [x - 3, y - 10], [x + 6, y - 10], [x + 5, y - 7]], '#f6d264'); break;
    case 'photo': g.turned(-3, -7, -0.16, (p) => p.rect(-8, -8, 15, 16, '#e6dfca')).turned(3, -8, 0.12, (p) => p.rect(-8, -8, 16, 17, '#faf6e8').rect(-6, -6, 12, 10, '#6f8a94').ell(0, -1, 2.6, 3, '#e2bc94').rect(-3.5, 1.6, 7, 2.6, '#3a3a44')); break;
    case 'clue': g.rect(-11, -14, 22, 14, '#d8c08c', 1).rect(-11, -17, 9, 4, '#d8c08c', 1).rect(-8, -11, 14, 8, '#faf6e8').line([[-6, -8], [3, -8]], '#b0302a', 2).line([[-6, -5], [0, -5]], '#6a6a6a', 1.4); break;
    case 'packet': g.turned(0, -7, -0.1, (p) => p.rect(-9, -6, 18, 13, '#a98a5a', 2).rect(-2, -6, 3, 13, '#e6d8b0').line([[-9, 1], [9, 1]], '#e6d8b0', 2)); break;
    case 'wheel': g.ell(0, -9, 12, 12, '#1d1d20').ell(0, -9, 6.5, 6.5, '#b0b6b8').ell(0, -9, 2, 2, '#4a4e50'); break;
    case 'clock': g.poly([[-13, 0], [-10, -12], [-6, -20], [6, -20], [10, -12], [13, 0]], '#6a3f26').ell(0, -11, 7, 7, '#f6f0dc').line([[0, -11], [0, -16]], '#2a2a2a', 1.6).line([[0, -11], [4, -10]], '#2a2a2a', 1.6); break;
  }
}

function paintTrophy(g: Pen, id: string): void {
  switch (id) {
    case 'cup': paintGood(g.at(0, 0, 1.5), 'silver'); g.ell(0, -30, 5, 6, '#e8962e').ell(0, -37, 3, 2.6, '#4f8a44'); break; // first prize, marrows
    case 'duck': g.ell(0, -7, 13, 8, '#f2c832').ell(8, -18, 8, 8, '#f2c832').poly([[15, -19], [23, -17], [15, -14]], '#e8812a').ell(10, -20, 1.6, 1.8, '#1d1a16').poly([[-12, -9], [-19, -15], [-9, -13]], '#dcae1e'); break;
    case 'swan': g.ell(-2, -7, 14, 8, '#f6f6f2').bend([7, -9], [16, -18], [8, -26], '#f6f6f2', 5.5).ell(9, -27, 5, 4, '#f6f6f2').poly([[13, -28], [20, -25], [13, -24]], '#e8812a').ell(-4, -9, 9, 5, '#dcdcd4'); break;
    case 'gnome': g.poly([[-9, 0], [-7, -14], [7, -14], [9, 0]], '#3f6fa8').ell(0, -18, 7, 6.5, '#e8b894').poly([[-8, -21], [0, -38], [8, -21]], '#cf3428').poly([[-6, -17], [0, -5], [6, -17]], '#f4f2ea').ell(-2.4, -20, 1, 1.2, '#1d1a16').ell(2.4, -20, 1, 1.2, '#1d1a16').ell(0, -17.6, 2, 1.7, '#d98a74').line([[10, -1], [14, -24]], '#8a6236', 2); break;
    case 'teapot': g.ell(0, -9, 13, 10, '#e8c8a0').ring(-14, -9, 5, 5, '#e8c8a0', 3).bend([11, -7], [18, -8], [19, -17], '#e8c8a0', 4.5).ell(0, -19, 7, 3, '#c9584a').ell(0, -23, 2.6, 2.6, '#c9584a').line([[-8, -14], [8, -4]], '#c9584a', 2).line([[-10, -8], [4, 0]], '#4f7a9a', 2).ell(0, -9, 3.4, 3.4, '#f6e27a'); break;
    case 'bust': g.blob([[-14, 0], [14, 0], [12, -13], [-12, -13]], '#eee8d8').ell(0, -22, 9, 11, '#f4efe2').ell(-9, -22, 3, 4, '#e0d8c4').ell(9, -22, 3, 4, '#e0d8c4').line([[-5, -19], [5, -19]], '#c2b9a2', 3).ell(-3.4, -24, 1.4, 1.4, '#a89f88').ell(3.4, -24, 1.4, 1.4, '#a89f88').ell(0, -21, 2, 3, '#d8cfba').rect(-10, -33, 20, 5, '#d8cfba', 3); break;
    case 'pike': g.rect(-21, -14, 42, 16, '#6a3f26', 3).blob([[-17, -6], [-6, -12], [10, -9], [18, -13], [17, 0], [9, -3], [-6, -1]], '#8a9a5a').ell(-11, -7, 1.8, 1.8, '#f6e27a').ell(-11, -7, 0.8, 0.9, '#1d1a16').line([[-17, -5], [-10, -4]], '#3a4424', 1.6).rect(-7, 3, 14, 4, '#d8b14a', 1); break;
    case 'mug': g.rect(-9, -19, 18, 19, '#f4f0e4', 3).ring(11, -10, 5, 6, '#f4f0e4', 3.5).ell(0, -19, 9, 3, '#5a3a22').ell(-3, -11, 1.4, 1.6, '#2a2a2a').ell(3, -11, 1.4, 1.6, '#2a2a2a').ring(0, -9, 5, 4, '#2a2a2a', 1.7, 0.3, Math.PI - 0.3); break;
    case 'dice': for (const [x, c] of [[-8, '#e85a8a'], [8, '#e85a8a']] as const) { g.line([[x, -14], [0, -30]], '#f0e6cc', 1.6).rect(x - 7, -15, 14, 14, c, 4); for (const [u, v] of [[-3, -11], [3, -5], [0, -8]] as const) g.ell(x + u, v, 1.6, 1.6, '#fff6f0'); } break;
    case 'matchship': g.poly([[-18, -8], [18, -8], [12, 0], [-13, 0]], '#d8b27a').line([[-6, -8], [-6, -30]], '#a87c44', 2).line([[6, -8], [6, -26]], '#a87c44', 2).poly([[-5, -29], [4, -20], [-5, -11]], '#f2ead4').poly([[7, -25], [15, -17], [7, -11]], '#f2ead4'); for (let i = 0; i < 6; i++) g.line([[-13 + i * 5, -7], [-11 + i * 4.4, -1]], '#b98f54', 1); break;
    case 'engine': g.rect(-17, -13, 22, 9, '#2f7a4a', 4).rect(3, -21, 13, 17, '#2f7a4a', 2).rect(6, -18, 7, 6, '#cfe0dc').rect(-13, -21, 5, 9, '#1d1d20', 1).rect(-18, -5, 35, 3, '#a8302a'); for (const x of [-12, -3, 10]) g.ell(x, -2, 4.6, 4.6, '#1d1d20').ell(x, -2, 2, 2, '#d8b14a'); g.ell(-11, -27, 5, 4, 'rgba(230,230,230,0.7)'); break;
    default: paintGood(g, 'vase');
  }
}
export const TROPHY_NAME: Readonly<Record<string, string>> = { cup: 'First Prize, Marrows', duck: 'Prize duck', swan: 'Swan', gnome: 'Gnome', teapot: 'Knitted teapot', bust: 'Unknown gentleman', pike: 'Stuffed pike', mug: 'World’s Best Boss', dice: 'Fluffy dice', matchship: 'Matchstick galleon', engine: 'Toy engine' };
