/** The lock, close to: a brass face, your two hands, and a picture that shivers when you are near. */
import { shadeColor as sh } from '../kit';
import { lifted, onIt, shiver, type Lock } from './lock';
import { Pen, type Ctx } from './pen';

export function drawLock(ctx: Ctx, l: Lock, x: number, y: number, t: number, on: string, calm: boolean): void {
  const near = shiver(l); const j = calm ? 0 : near * near * 4.5 + (l.jamMs > 0 ? 7 : 0); const g = new Pen(ctx, x + Math.sin(t * 71) * j, y + Math.cos(t * 83) * j * 0.8, 1); const up = lifted(l);
  const metal = on === 'loot' ? '#5d6c73' : on === 'alarm' ? '#9a3028' : '#7a5230';
  new Pen(ctx, x, y).rect(-206, -196, 412, 392, 'rgba(8,8,16,0.66)', 34);
  g.rect(-190, -180, 380, 360, metal, 26).rect(-190, -180, 380, 12, sh(metal, 1.35), 6).rect(-176, -164, 352, 328, sh(metal, 0.86), 18); for (const [u, v] of [[-160, -148], [160, -148], [-160, 148], [160, 148]] as const) g.ell(u, v, 8, 8, '#c9b27a').line([[u - 5, v - 3], [u + 5, v + 3]], '#6a5630', 2.4);
  // The pins, along the top.
  const n = l.pins; for (let i = 0; i < n; i++) { const px = (i - (n - 1) / 2) * 62; const set = i < l.set; const cur = i === l.set; const lift = set ? 26 : cur && l.lift >= 0 ? (up ? 26 : Math.min(26, (l.lift / 150) * 13)) : 0; g.rect(px - 17, -142, 34, 54, '#1d1a1a', 6).rect(px - 12, -108 - lift, 24, 40, set ? '#7fd06a' : up && cur ? '#fff2a8' : '#c9983e', 6).rect(px - 12, -108 - lift, 24, 6, '#ffeebc', 3); if (cur && up) g.ring(px, -116, 32, 38, '#fff2a8', 5); }
  // The dial.
  const c = '#d2a548'; g.ell(0, 42, 108, 108, '#2a221a').ell(0, 42, 100, 100, c).ell(0, 42, 84, 84, sh(c, 0.8)).ell(-20, 18, 50, 40, sh(c, 0.92)); const a = -Math.PI * 1.25 + l.at * Math.PI * 1.5; for (let i = 0; i <= 24; i++) { const q = -Math.PI * 1.25 + (i / 24) * Math.PI * 1.5; const r = i % 4 ? 92 : 86; g.line([[Math.cos(q) * 98, 42 + Math.sin(q) * 98], [Math.cos(q) * r, 42 + Math.sin(q) * r]], '#4a3618', i % 4 ? 2 : 4); }
  g.turned(0, 42, a + Math.PI / 2, (p) => p.rect(-9, -76, 18, 92, '#3a2c1a', 8).rect(-5, -72, 10, 30, onIt(l) ? '#fff2a8' : '#e8d8a8', 4)); g.ell(0, 42, 24, 24, '#5a4424').ell(0, 42, 13, 13, '#1d1712');
  if (near > 0.25) for (let i = 0; i < 3; i++) g.ring(0, 42, 112 + i * 12 + near * 6, 112 + i * 12 + near * 6, `rgba(255,236,170,${(near * (0.7 - i * 0.2)).toFixed(3)})`, 4, a - 0.32 - i * 0.05, a + 0.32 + i * 0.05);
  // Two gloves.
  const tx = Math.cos(a + Math.PI / 2 + Math.PI) * 4 + l.turn * 26; g.blob([[-186, 178], [-120, 96], [-62, 58 + tx], [-38, 66 + tx], [-52, 100], [-96, 178]], '#2c3140').line([[-56, 70 + tx], [-26, 50 + tx]], '#2c3140', 20).line([[-58, 88 + tx], [-30, 72 + tx]], '#383e50', 17); g.blob([[186, 178], [128, 104], [66, 66 - tx], [40, 72 - tx], [54, 108], [98, 178]], '#2c3140').line([[60, 78 - tx], [28, 58 - tx]], '#383e50', 18);
  if (l.clickMs > 0) g.ring(0, 42, 118 + (260 - l.clickMs) * 0.25, 118 + (260 - l.clickMs) * 0.25, `rgba(140,240,130,${(l.clickMs / 260).toFixed(3)})`, 8);
  if (l.jamMs > 0) g.ring(0, 42, 118, 118, `rgba(255,90,60,${(l.jamMs / 520).toFixed(3)})`, 9);
}
