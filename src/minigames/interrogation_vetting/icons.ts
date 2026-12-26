/**
 * The Room — small pictures for what people say, carry and want, so that a conversation can be followed with the words
 * covered. Each is built from a few shapes in a 100 by 100 box. A memory is in colour; an invention is pencil on paper.
 */
type Ctx = CanvasRenderingContext2D;
type Pt = readonly [number, number];

class Pen {
  constructor(readonly ctx: Ctx, readonly pencil: boolean) {}
  private paint(color: string, stroke = '#2a221c', w = 3): void {
    const c = this.ctx;
    if (this.pencil) { c.strokeStyle = '#5b5750'; c.lineWidth = 3.4; c.stroke(); return; }
    c.fillStyle = color; c.fill(); c.strokeStyle = stroke; c.lineWidth = w; c.stroke();
  }
  poly(color: string, ...pts: Pt[]): this { const c = this.ctx; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); this.paint(color); return this; }
  box(color: string, x: number, y: number, w: number, h: number): this { return this.poly(color, [x, y], [x + w, y], [x + w, y + h], [x, y + h]); }
  oval(color: string, x: number, y: number, rx: number, ry = rx, rot = 0): this { const c = this.ctx; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); this.paint(color); return this; }
  line(color: string, w: number, ...pts: Pt[]): this { const c = this.ctx; c.strokeStyle = this.pencil ? '#5b5750' : color; c.lineWidth = this.pencil ? Math.min(w, 3.6) : w; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); return this; }
  arc(color: string, w: number, x: number, y: number, r: number, a = 0, b = Math.PI * 2): this { const c = this.ctx; c.strokeStyle = this.pencil ? '#5b5750' : color; c.lineWidth = this.pencil ? Math.min(w, 3.6) : w; c.beginPath(); c.arc(x, y, r, a, b); c.stroke(); return this; }
}
const clockAt = (h: number, m: number) => (p: Pen): void => {
  p.oval('#f2ead6', 0, 0, 40); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; p.line('#2a221c', 3, [Math.sin(a) * 32, -Math.cos(a) * 32], [Math.sin(a) * 36, -Math.cos(a) * 36]); }
  const a = ((h + m / 60) / 12) * Math.PI * 2; const b = (m / 60) * Math.PI * 2;
  p.line('#2a221c', 7, [0, 0], [Math.sin(a) * 20, -Math.cos(a) * 20]).line('#2a221c', 4, [0, 0], [Math.sin(b) * 30, -Math.cos(b) * 30]);
};
const person = (p: Pen, x: number, y: number, s: number, coat: string, hair = '#3b2a1c', skirt = false): Pen => {
  if (skirt) p.poly(coat, [x - 11 * s, y - 8 * s], [x + 11 * s, y - 8 * s], [x + 22 * s, y + 40 * s], [x - 22 * s, y + 40 * s]);
  else p.poly(coat, [x - 18 * s, y - 6 * s], [x + 18 * s, y - 6 * s], [x + 20 * s, y + 40 * s], [x - 20 * s, y + 40 * s]);
  p.oval('#e3b48c', x, y - 24 * s, 14 * s, 16 * s);
  return p.poly(hair, [x - 15 * s, y - 24 * s], [x - 12 * s, y - 40 * s], [x + 12 * s, y - 40 * s], [x + 15 * s, y - 24 * s], [x, y - 33 * s]);
};
const cup = (p: Pen, tea: string): Pen => p.oval('#d8cdb6', 0, 34, 40, 8).arc('#efe6d2', 7, 28, 4, 13, -1.3, 1.5).poly('#efe6d2', [-28, -16], [28, -16], [20, 28], [-20, 28]).oval(tea, 0, -16, 28, 8);

const ART = {
  bus: (p: Pen) => { p.box('#c0392b', -42, -34, 84, 60).box('#cfe3ea', -36, -28, 72, 14).box('#cfe3ea', -36, -5, 50, 13).box('#efe6d2', 18, -5, 16, 31).oval('#222', -22, 28, 10).oval('#222', 22, 28, 10); },
  tram: (p: Pen) => { p.line('#333', 3, [-30, -46], [30, -46]).line('#333', 3, [0, -46], [-8, -32]).box('#e8c33c', -38, -32, 76, 58).box('#cfe3ea', -31, -24, 27, 24).box('#cfe3ea', 4, -24, 27, 24).line('#333', 4, [-46, 36], [46, 36]).oval('#222', -18, 29, 7).oval('#222', 18, 29, 7); },
  train: (p: Pen) => { p.poly('#3f5a78', [-30, 28], [-32, -20], [-20, -38], [20, -38], [32, -20], [30, 28]).box('#ffe9a8', -22, -26, 44, 22).oval('#ffe9a8', -17, 12, 6).oval('#ffe9a8', 17, 12, 6).line('#333', 4, [-26, 32], [-40, 46]).line('#333', 4, [26, 32], [40, 46]); },
  shoe: (p: Pen) => { p.poly('#7a4a28', [-36, -26], [-8, -26], [-4, -4], [30, 8], [40, 24], [-36, 24]).box('#2a1a10', -38, 24, 80, 8).line('#e8d9b8', 3, [-4, -10], [8, -16]).line('#e8d9b8', 3, [4, -4], [16, -9]); },
  cab: (p: Pen) => { p.poly('#23262b', [-46, 22], [-44, -2], [-28, -6], [-18, -28], [20, -28], [30, -6], [46, 0], [46, 22]).poly('#cfe3ea', [-22, -6], [-14, -22], [0, -22], [0, -6]).poly('#cfe3ea', [6, -6], [6, -22], [17, -22], [24, -6]).box('#ffb52e', -10, -38, 20, 9).oval('#111', -25, 24, 10).oval('#111', 26, 24, 10); },
  milk: (p: Pen) => { cup(p, '#d9b48a'); p.poly('#f8f6ef', [4, -48], [28, -44], [24, -24], [2, -28]); },
  cup: (p: Pen) => { cup(p, '#1f120a'); p.arc('#9a9184', 3, -8, -34, 7, 1.6, 4.6).arc('#9a9184', 3, 8, -34, 7, 1.6, 4.6); },
  sugar: (p: Pen) => { cup(p, '#a9683a'); p.box('#ffffff', -19, -46, 16, 16).box('#ffffff', 2, -46, 16, 16).box('#ffffff', -8, -30, 16, 14); },
  cinema: (p: Pen) => { p.box('#1b1b22', -42, -32, 84, 64).box('#f4e6b0', -28, -20, 56, 40); for (const y of [-26, -9, 8, 25]) p.box('#f2ead6', -39, y - 3, 7, 7).box('#f2ead6', 32, y - 3, 7, 7); p.poly('#c0392b', [-9, -12], [14, 0], [-9, 12]); },
  broom: (p: Pen) => { p.line('#a5773b', 7, [26, -44], [-6, 8]).poly('#d9a441', [-14, 0], [6, 12], [-8, 42], [-40, 24]).line('#8a5a24', 3, [-16, 12], [-26, 28]).line('#8a5a24', 3, [-8, 18], [-14, 36]); },
  ball: (p: Pen) => { p.oval('#f5f1e6', 0, 0, 38).poly('#222', [0, -14], [14, -3], [8, 13], [-8, 13], [-14, -3]).line('#222', 3, [0, -14], [0, -36]).line('#222', 3, [14, -3], [35, -12]).line('#222', 3, [-14, -3], [-35, -12]).line('#222', 3, [8, 13], [21, 31]).line('#222', 3, [-8, 13], [-21, 31]); },
  cat: (p: Pen) => { p.poly('#d98a3c', [-26, -12], [-28, -42], [-10, -28], [10, -28], [28, -42], [26, -12], [20, 24], [-20, 24]).oval('#d98a3c', 0, -2, 28, 25).oval('#2c4', -11, -8, 5, 7).oval('#2c4', 11, -8, 5, 7).poly('#e58a8a', [-4, 3], [4, 3], [0, 8]).line('#333', 2, [8, 8], [36, 2]).line('#333', 2, [-8, 8], [-36, 2]); },
  dog: (p: Pen) => { p.oval('#a5773b', 0, -2, 27, 30).oval('#5f3d1d', -29, 0, 10, 24, 0.2).oval('#5f3d1d', 29, 0, 10, 24, -0.2).oval('#efe0c4', 0, 13, 15, 12).oval('#111', 0, 5, 7, 5).oval('#111', -11, -10, 4).oval('#111', 11, -10, 4).poly('#e26a6a', [-5, 21], [5, 21], [3, 36], [-3, 36]); },
  coat: (p: Pen) => { p.poly('#6b5a41', [-14, -40], [14, -40], [38, -20], [30, 6], [22, 0], [24, 44], [-24, 44], [-22, 0], [-30, 6], [-38, -20]).line('#2a221c', 3, [0, -30], [0, 44]).oval('#2a221c', 7, -4, 2).oval('#2a221c', 7, 14, 2); },
  egg: (p: Pen) => { p.poly('#e8dfc8', [-22, 8], [22, 8], [12, 30], [18, 42], [-18, 42], [-12, 30]).oval('#f0cda0', 0, -8, 21, 28).line('#c79b64', 3, [-20, -14], [-10, -20], [-2, -12], [8, -20], [20, -13]); },
  toast: (p: Pen) => { p.poly('#8a5a24', [-32, 32], [-32, -10], [-38, -22], [-24, -36], [24, -36], [38, -22], [32, -10], [32, 32]).poly('#e6b566', [-24, 25], [-24, -10], [-28, -20], [-18, -28], [18, -28], [28, -20], [24, -10], [24, 25]).box('#ffe680', -11, -10, 20, 14); },
  plate: (p: Pen) => { p.oval('#f2ead6', 0, 0, 42, 40).oval('#e2d8c0', 0, 0, 27, 25).oval('#c79b64', -6, 4, 3).oval('#c79b64', 9, -5, 2); },
  sister: (p: Pen) => { person(p, 0, 2, 1.1, '#c74a5a', '#7a3a1c', true); p.poly('#7a3a1c', [-17, -24], [-10, -24], [-13, 2], [-22, 0]).poly('#7a3a1c', [17, -24], [10, -24], [13, 2], [22, 0]); },
  brothers: (p: Pen) => { person(p, -20, 6, 0.95, '#3f5a78'); person(p, 21, 0, 1.05, '#5a6b3c', '#1d1410'); },
  solo: (p: Pen) => { person(p, 0, 2, 1.1, '#55504a'); },
  aunt: (p: Pen) => { person(p, 0, 4, 1.1, '#6a4b7a', '#cfc8bc', true); p.oval('#cfc8bc', 0, -42, 10, 8).arc('#333', 2.5, -6, -22, 5).arc('#333', 2.5, 7, -22, 5); },
  lady: (p: Pen) => { person(p, 0, 6, 1.05, '#8a2f4a', '#1d1410', true); p.oval('#8a2f4a', 0, -29, 32, 7).poly('#8a2f4a', [-15, -31], [-12, -48], [12, -48], [15, -31]).line('#f2d06a', 4, [-14, -34], [14, -34]); },
  pint: (p: Pen) => { p.arc('#c9d6d8', 7, 24, 4, 14, -1.4, 1.4).poly('#d9952b', [-24, -28], [22, -28], [18, 38], [-20, 38]).oval('#fff8e6', -14, -30, 12, 9).oval('#fff8e6', 2, -33, 14, 10).oval('#fff8e6', 16, -29, 9, 8); },
  house: (p: Pen) => { p.box('#c9826a', -30, -8, 60, 48).poly('#5a3c30', [-40, -6], [0, -42], [40, -6]).box('#3f5a48', -8, 14, 16, 26).box('#ffe9a8', -24, 2, 13, 13).box('#ffe9a8', 12, 2, 13, 13); },
  river: (p: Pen) => { p.box('#1f2f4a', -44, -40, 88, 80).oval('#f4eec8', 18, -20, 11); for (const y of [4, 16, 28]) p.line('#7fb0d0', 4, [-40, y], [-24, y - 5], [-8, y], [8, y - 5], [24, y], [40, y - 5]); },
  parcel: (p: Pen) => { p.box('#c79b64', -36, -24, 72, 54).line('#e8dcc0', 5, [0, -24], [0, 30]).line('#e8dcc0', 5, [-36, 2], [36, 2]).arc('#e8dcc0', 4, -8, -30, 7).arc('#e8dcc0', 4, 8, -30, 7); },
  suitcase: (p: Pen) => { p.arc('#2a1a10', 6, 0, -24, 12, Math.PI, 0).box('#8a4f2a', -42, -22, 84, 56).line('#d9a441', 5, [-24, -22], [-24, 34]).line('#d9a441', 5, [24, -22], [24, 34]); },
  umbrella: (p: Pen) => { p.line('#333', 5, [0, -30], [0, 32]).arc('#333', 5, 7, 32, 7, 0, Math.PI).poly('#23262b', [-42, 0], [-32, -24], [0, -40], [32, -24], [42, 0], [22, -7], [0, 0], [-22, -7]); },
  clock9: clockAt(9, 0), clock10: clockAt(10, 0), clock12: clockAt(12, 4),
  wages: (p: Pen) => { p.box('#d9c08a', -34, -18, 60, 48).box('#8fb58a', -20, -36, 50, 26).oval('#efe6d2', 5, -23, 8).poly('#c9ab6c', [-34, -18], [-4, 8], [26, -18]); },
  letter: (p: Pen) => { p.box('#f2ead6', -40, -26, 80, 52).line('#8a7a60', 3, [-40, -26], [0, 6], [40, -26]).oval('#b8322a', 0, 6, 8); },
  horse: (p: Pen) => { p.poly('#7a4a28', [-34, 40], [-26, 0], [-10, -26], [-6, -44], [2, -30], [18, -20], [38, 4], [30, 16], [10, 6], [10, 40]).poly('#2a1a10', [-30, 4], [-26, -18], [-8, -38], [-8, -22], [-20, 6]).oval('#111', 10, -13, 3); },
  tin: (p: Pen) => { p.box('#b9c0c4', -26, -22, 52, 58).box('#d96a3c', -26, -8, 52, 32).oval('#dfe4e6', 0, -22, 26, 8).poly('#cfd6d9', [-24, -26], [8, -48], [26, -32], [-20, -22]).oval('#f2b04a', 0, 8, 10); },
  glass: (p: Pen) => { p.box('#cfe3ea', -36, -40, 72, 80).line('#6b4a2c', 6, [0, -40], [0, 40]).line('#6b4a2c', 6, [-36, 0], [36, 0]).poly('#1b1b22', [6, -34], [30, -28], [20, -18], [32, -8], [14, -4], [4, -14]).poly('#b8322a', [18, 30], [23, 40], [13, 40]); },
  mountain: (p: Pen) => { p.poly('#6f7f8f', [-46, 34], [-16, -34], [6, 6], [18, -14], [46, 34]).poly('#ffffff', [-16, -34], [-26, -12], [-16, -17], [-8, -8]); },
  beach: (p: Pen) => { p.box('#8fc7dd', -44, -34, 88, 44).box('#f0d79a', -44, 10, 88, 26).line('#7a4a28', 4, [6, 22], [16, -14]).poly('#d6472f', [-16, -14], [14, -34], [42, 0]).oval('#ffe066', -28, -20, 9); },
  scissors: (p: Pen) => { p.line('#9aa4aa', 8, [-24, -40], [14, 18]).line('#9aa4aa', 8, [24, -40], [-14, 18]).arc('#23262b', 6, -20, 28, 11).arc('#23262b', 6, 20, 28, 11); },
  purse: (p: Pen) => { p.poly('#8a4f5a', [-28, -10], [28, -10], [38, 32], [-38, 32]).line('#d9a441', 6, [-28, -12], [28, -12]).oval('#d9a441', -5, -19, 5).oval('#d9a441', 5, -19, 5); },
  chess: (p: Pen) => { p.poly('#f0e6cc', [-20, 38], [-14, 24], [-18, 0], [-6, -14], [-8, -34], [4, -28], [22, -10], [16, 0], [4, -4], [12, 24], [20, 38]).oval('#222', 4, -16, 2.5); },
  bottle: (p: Pen) => { p.poly('#5a3a1a', [-14, 42], [-14, -8], [-6, -20], [-6, -44], [6, -44], [6, -20], [14, -8], [14, 42]).box('#efe0b8', -14, 4, 28, 22); },
  book: (p: Pen) => { p.poly('#7a2f2a', [-42, -26], [0, -18], [42, -26], [42, 28], [0, 36], [-42, 28]).poly('#f6efdc', [-36, -28], [0, -20], [0, 30], [-36, 22]).poly('#f6efdc', [36, -28], [0, -20], [0, 30], [36, 22]).line('#8a7a60', 2.5, [-28, -14], [-8, -9]).line('#8a7a60', 2.5, [-28, -3], [-8, 2]).line('#8a7a60', 2.5, [28, -14], [8, -9]).line('#8a7a60', 2.5, [28, -3], [8, 2]); },
  paint: (p: Pen) => { p.oval('#d9b98a', 0, 4, 40, 30).oval('#efe6d2', 16, 16, 7).oval('#c0392b', -22, -2, 7).oval('#2f6fb0', -8, -14, 7).oval('#e8b13c', 12, -14, 7).line('#6b4a2c', 5, [6, 30], [36, -40]); },
  note: (p: Pen) => { p.line('#23262b', 7, [-14, 26], [-14, -34], [26, -42], [26, 18]).line('#23262b', 7, [-14, -22], [26, -30]).oval('#23262b', -23, 27, 12, 9, -0.4).oval('#23262b', 17, 19, 12, 9, -0.4); },
  flag: (p: Pen) => { p.line('#6b4a2c', 7, [-28, 44], [-28, -42]).poly('#c0392b', [-26, -40], [6, -32], [36, -38], [36, 0], [6, 6], [-26, -2]); },
  plant: (p: Pen) => { p.poly('#b5602f', [-18, 10], [18, 10], [12, 40], [-12, 40]).line('#4f7a3a', 5, [0, 10], [0, -14]).oval('#5f8f45', -16, -12, 17, 9, 0.6).oval('#5f8f45', 16, -14, 17, 9, -0.6).oval('#4f7a3a', 0, -28, 10, 16); },
  paper: (p: Pen) => { p.box('#efe9da', -36, -34, 72, 70).box('#23262b', -30, -28, 60, 9).box('#8d8a84', -30, -13, 27, 24); for (const y of [-11, -3, 5, 18, 26]) p.line('#6f6b64', 3, [y > 12 ? -28 : 4, y], [28, y]); },
  key: (p: Pen) => { p.arc('#c9973a', 9, -20, 0, 14).line('#c9973a', 8, [-5, 0], [38, 0]).line('#c9973a', 8, [24, 0], [24, 14]).line('#c9973a', 8, [36, 0], [36, 12]); },
  medal: (p: Pen) => { p.poly('#2f4f8f', [-18, -44], [18, -44], [8, -4], [-8, -4]).line('#fff', 5, [0, -44], [0, -4]).oval('#d9a441', 0, 14, 21).oval('#f2d06a', 0, 14, 12); },
  ship: (p: Pen) => { p.poly('#3b4a5a', [-46, 10], [46, 10], [32, 34], [-32, 34]).box('#f2ead6', -22, -12, 44, 22).box('#c0392b', -6, -38, 14, 26).line('#7fb0d0', 5, [-44, 40], [-22, 36], [0, 40], [22, 36], [44, 40]); },
  ladder: (p: Pen) => { p.line('#a5773b', 7, [-20, 44], [-8, -44]).line('#a5773b', 7, [20, 44], [12, -44]); for (const y of [-30, -12, 6, 24]) p.line('#a5773b', 6, [-14 - y * 0.06, y], [15 + y * 0.06, y]); },
  spider: (p: Pen) => { for (const s of [-1, 1]) for (const y of [-14, -4, 6, 16]) p.line('#222', 4, [0, y], [s * 24, y - 14], [s * 40, y + 8]); p.oval('#222', 0, 6, 16, 19).oval('#222', 0, -16, 10).oval('#fff', -4, -18, 3).oval('#fff', 4, -18, 3).line('#777', 2, [0, -26], [0, -48]); },
  bike: (p: Pen) => { p.arc('#222', 5, -24, 16, 19).arc('#222', 5, 24, 16, 19).line('#2f6fb0', 5, [-24, 16], [-8, -14], [16, -14], [0, 16], [-24, 16]).line('#2f6fb0', 5, [24, 16], [14, -24], [24, -28]).line('#222', 6, [-16, -20], [-2, -20]); },
  gate: (p: Pen) => { p.box('#8a8f92', -44, -36, 14, 76).box('#8a8f92', 30, -36, 14, 76); for (let x = -22; x <= 24; x += 11) p.line('#2b2f33', 5, [x, -28], [x, 40]); p.line('#2b2f33', 5, [-30, -16], [30, -16]).line('#2b2f33', 5, [-30, 26], [30, 26]); },
  bed: (p: Pen) => { p.line('#3b3f44', 7, [-42, -28], [-42, 34]).line('#3b3f44', 7, [42, -6], [42, 34]).box('#6f8f9f', -40, 2, 80, 18).oval('#f6f1e4', -24, -4, 15, 9); },
  sofa: (p: Pen) => { p.box('#8a5a6a', -34, -26, 68, 34).box('#a06a7a', -34, 4, 68, 20).box('#7a4a5a', -46, -8, 15, 36).box('#7a4a5a', 31, -8, 15, 36); },
  spanner: (p: Pen) => { p.line('#8f9aa2', 13, [-22, 26], [18, -16]).poly('#8f9aa2', [8, -14], [12, -36], [26, -42], [22, -26], [30, -18], [44, -24], [38, -8], [20, -2]).oval('#8f9aa2', -25, 29, 12).oval('#efe6d2', -25, 29, 5); },
  fish: (p: Pen) => { p.poly('#6f93a5', [-44, -18], [-22, 0], [-44, 18]).oval('#88adbd', 6, 0, 34, 19).oval('#fff', 24, -5, 5).oval('#111', 25, -5, 2.5).arc('#4f6f80', 3, 8, 0, 12, -1, 1); },
  hospital: (p: Pen) => { p.box('#e9ecec', -36, -34, 72, 74).box('#c0392b', -5, -26, 10, 28).box('#c0392b', -14, -17, 28, 10).box('#7fa9b8', -28, 8, 13, 12).box('#7fa9b8', 15, 8, 13, 12).box('#4a5a60', -9, 16, 18, 24); },
  bridge: (p: Pen) => { p.line('#7fb0d0', 5, [-46, 38], [-22, 34], [0, 38], [22, 34], [46, 38]).box('#7a6a5a', -26, -36, 10, 68).box('#7a6a5a', 16, -36, 10, 68).box('#4a4038', -48, 4, 96, 9).line('#4a4038', 3, [-48, 0], [-21, -34], [0, 0], [21, -34], [48, 0]); },
  school: (p: Pen) => { p.box('#b5603f', -42, -8, 84, 46).poly('#5a3c30', [-14, -8], [0, -28], [14, -8]).line('#333', 3, [0, -28], [0, -46]).poly('#e8b13c', [0, -46], [18, -41], [0, -36]).box('#3b4a5a', -8, 14, 16, 24); for (const x of [-32, 20]) p.box('#ffe9a8', x, 4, 13, 14); },
  chair: (p: Pen) => { p.box('#8a2f2a', -22, -42, 44, 46).box('#a53a34', -26, 4, 52, 14).line('#4a2f1b', 7, [-22, 18], [-26, 44]).line('#4a2f1b', 7, [22, 18], [26, 44]).oval('#d9a441', 0, -30, 5); },
  helmet: (p: Pen) => { p.poly('#1f2a44', [-26, 16], [-22, -16], [-10, -34], [10, -34], [22, -16], [26, 16]).poly('#141c30', [-38, 24], [-26, 14], [26, 14], [38, 24]).poly('#d6dde4', [0, -20], [5, -8], [17, -7], [8, 1], [11, 12], [0, 6], [-11, 12], [-8, 1], [-17, -7], [-5, -8]); },
  factory: (p: Pen) => { p.poly('#9a6a50', [-44, 38], [-44, -4], [-22, -18], [-22, -4], [0, -18], [0, -4], [22, -18], [22, 38]).box('#7a4f3a', 26, -42, 14, 80).oval('#c8c4bc', 26, -48, 9, 6); for (const x of [-34, -14, 6]) p.box('#ffe9a8', x, 10, 11, 12); },
  cross: (p: Pen) => { p.line('#b8322a', 14, [-28, -28], [28, 28]).line('#b8322a', 14, [28, -28], [-28, 28]); },
  heart: (p: Pen) => { const c = p.ctx; c.beginPath(); c.moveTo(0, 36); c.bezierCurveTo(-52, 0, -34, -42, 0, -16); c.bezierCurveTo(34, -42, 52, 0, 0, 36); c.closePath(); if (p.pencil) { c.strokeStyle = '#5b5750'; c.lineWidth = 3.4; c.stroke(); } else { c.fillStyle = '#c0394b'; c.fill(); c.strokeStyle = '#2a221c'; c.lineWidth = 3; c.stroke(); } },
  briefcase: (p: Pen) => { p.arc('#1b1410', 6, 0, -22, 11, Math.PI, 0).box('#4a2f1b', -42, -20, 84, 54).line('#2a1a10', 4, [-42, 4], [42, 4]).box('#d9a441', -7, -2, 14, 13); },
  hush: (p: Pen) => { p.poly('#c0596a', [-36, 0], [-14, -14], [0, -9], [14, -14], [36, 0], [14, 14], [-14, 14]).line('#7a2f3a', 4, [-34, 0], [34, 0]).line('#e3b48c', 15, [0, 40], [0, -26]).line('#c4906a', 3, [-6, -14], [6, -14]); },
  folder: (p: Pen) => { p.poly('#c9a86a', [-40, -26], [-10, -26], [-4, -34], [36, -34], [40, 32], [-40, 32]).box('#f4efe0', -28, -18, 58, 34).poly('#dcbc7c', [-44, -6], [38, -6], [42, 34], [-38, 34]); },
  nod: (p: Pen) => { person(p, 0, 4, 1.15, '#55504a').line('#4fbf6a', 9, [8, 18], [18, 30], [38, 2]); },
  handshake: (p: Pen) => { p.poly('#2f3a4a', [-48, -14], [-24, -18], [-20, 14], [-48, 18]).poly('#7a3a2a', [48, -14], [24, -18], [20, 14], [48, 18]).poly('#e3b48c', [-24, -14], [4, -14], [20, 4], [8, 16], [-22, 10]).poly('#b57c50', [24, -14], [2, -10], [-10, 2], [0, 14], [22, 10]); },
} satisfies Record<string, (p: Pen) => void>;
export type IconId = keyof typeof ART;
export const ICON_IDS = Object.keys(ART) as readonly IconId[];

/** Draw one picture centred on x, y, `size` across. */
export function drawIcon(ctx: Ctx, id: IconId, x: number, y: number, size: number, pencil = false, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha *= alpha; ctx.translate(x, y); ctx.scale(size / 100, size / 100); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ART[id](new Pen(ctx, pencil));
  ctx.restore();
}
