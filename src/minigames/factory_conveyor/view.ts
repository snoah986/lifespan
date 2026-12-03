/**
 * Factory conveyor — Canvas 2D view and the interactive `mount`. Draws `ConveyorGame` state in the house style:
 * flat colour, thick outlines, an era palette per product. Lays out in a fixed 1600×900 virtual space, letterboxed
 * to any host size (1080p → 4K, 16:9 and 16:10).
 */
import type { MinigameAction, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import { ConveyorGame, GATE_END, GATE_START, resultFromGame, type ConveyorItem, type FeedbackKind, type ProductKind } from './logic';

const W = 1600;
const H = 900;
const BELT_X0 = 90;
const BELT_X1 = 1510;
const BELT_Y = 560; // belt top surface
const INK = '#1b1a17';
const LINE = 5;

interface Palette {
  wallTop: string;
  wallBottom: string;
  tile: string;
  window: string;
  sign: string;
  signInk: string;
  belt: string;
  frame: string;
}

const PALETTES: Record<ProductKind, Palette> = {
  biscuit: { wallTop: '#e6dcc2', wallBottom: '#5f7458', tile: '#53674d', window: '#b9c3b4', sign: '#f3ead2', signInk: '#3b2f22', belt: '#34322e', frame: '#6d5a3e' },
  tin: { wallTop: '#ead6ad', wallBottom: '#b2622c', tile: '#9c5424', window: '#c9cfc3', sign: '#2f3a44', signInk: '#f1e4c3', belt: '#2d2b29', frame: '#3f5562' },
  board: { wallTop: '#d4d8dd', wallBottom: '#7d8796', tile: '#6f7988', window: '#d9e7ee', sign: '#1f4e8c', signInk: '#ffffff', belt: '#26282b', frame: '#5b6470' },
  parcel: { wallTop: '#e4e6e8', wallBottom: '#9aa1a8', tile: '#8b9299', window: '#e8f2f7', sign: '#ffcc22', signInk: '#1b1a17', belt: '#202224', frame: '#ffcc22' },
};

const FEEDBACK_COLOURS: Record<FeedbackKind, string> = {
  caught: '#2f7d32',
  wrong_pull: '#b3402e',
  missed: '#b3402e',
  jam_cleared: '#2f7d32',
  jam_foreman: '#a8651c',
  empty_pull: '#6b665d',
};

function lerpColour(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i]! - v) * t)).join(',')})`;
}

function shape(ctx: CanvasRenderingContext2D, fill: string, draw: () => void, width = LINE): void {
  ctx.beginPath();
  draw();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = width;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.roundRect(x, y, w, h, r);
}

// ---------------------------------------------------------------------------------------------------------------------
// Items

function drawItem(ctx: CanvasRenderingContext2D, product: ProductKind, it: ConveyorItem, cx: number, subtlety: number): void {
  const vis = 1 - 0.55 * subtlety; // how obvious the fault is
  const f = it.fault;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  switch (product) {
    case 'biscuit': {
      const cy = BELT_Y - 34;
      const rx = f === 2 ? 38 + 10 * vis : 38;
      const ry = f === 2 ? 38 - 14 * vis : 30;
      const fill = f === 1 ? lerpColour('#d9a45b', '#5a3416', vis) : '#d9a45b';
      shape(ctx, fill, () => ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2));
      ctx.fillStyle = 'rgba(80,50,20,0.55)';
      for (const [dx, dy] of [[-14, -8], [0, -10], [14, -8], [-10, 6], [10, 6]] as const) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (f === 0) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2 + 3 * vis;
        ctx.beginPath();
        ctx.moveTo(cx - 20, cy - 24);
        ctx.lineTo(cx - 6, cy - 6);
        ctx.lineTo(cx - 14, cy + 4);
        ctx.lineTo(cx + 2, cy + 24);
        ctx.stroke();
      }
      break;
    }
    case 'tin': {
      const w = 64;
      const h = 82;
      const x = cx - w / 2;
      const y = BELT_Y - h - 4;
      shape(ctx, '#c7cbd0', () => roundRect(ctx, x, y, w, h, 8));
      if (f !== 1) {
        const labels = ['#c23b2c', '#2a6c3a', '#d79a24', '#2c4f8f'];
        ctx.fillStyle = labels[Math.floor(it.look * labels.length)]!;
        ctx.fillRect(x + 3, y + 20, w - 6, 40);
        ctx.fillStyle = '#f5ecd6';
        ctx.fillRect(x + 14, y + 32, w - 28, 16);
      } else {
        ctx.fillStyle = lerpColour('#c7cbd0', '#e6e8ea', vis);
        ctx.fillRect(x + 3, y + 20, w - 6, 40);
      }
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y + 12);
      ctx.lineTo(x + w, y + 12);
      ctx.stroke();
      if (f === 0) {
        const d = 8 + 14 * vis;
        shape(ctx, '#8d9299', () => {
          ctx.moveTo(x + w + 2, y + 26);
          ctx.lineTo(x + w - d, y + 40);
          ctx.lineTo(x + w + 2, y + 54);
        }, 4);
      }
      if (f === 2) {
        ctx.fillStyle = `rgba(150,40,30,${0.35 + 0.6 * vis})`;
        ctx.beginPath();
        ctx.ellipse(cx + 10, BELT_Y - 2, 10 + 16 * vis, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx + 12, y + h - 10);
        ctx.quadraticCurveTo(cx + 20, y + h + 2, cx + 12, BELT_Y - 4);
        ctx.lineWidth = 3 + 3 * vis;
        ctx.strokeStyle = `rgba(150,40,30,${0.4 + 0.6 * vis})`;
        ctx.stroke();
      }
      break;
    }
    case 'board': {
      const w = 104;
      const h = 30;
      const x = cx - w / 2;
      const y = BELT_Y - h - 6;
      shape(ctx, '#2f7d4a', () => roundRect(ctx, x, y, w, h, 4));
      // Seen from a low angle: chips as black blocks on top.
      const chips = [x + 12, x + 44, x + 76];
      chips.forEach((chipX, i) => {
        if (f === 0 && i === 1) {
          ctx.strokeStyle = lerpColour('#2f7d4a', '#e8d36a', vis);
          ctx.lineWidth = 3;
          ctx.strokeRect(chipX, y - 14, 18, 14);
          return;
        }
        shape(ctx, '#1d1d1f', () => ctx.rect(chipX, y - 14, 18, 14), 3);
        ctx.fillStyle = '#d8b84a';
        for (let p = 0; p < 3; p++) ctx.fillRect(chipX + 2 + p * 6, y - 1, 3, 4);
      });
      if (f === 1) {
        ctx.fillStyle = '#e3e6ea';
        ctx.beginPath();
        ctx.ellipse(x + 38, y - 4, 5 + 8 * vis, 5 + 3 * vis, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(200,40,30,${0.3 + 0.7 * vis})`;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (f === 2) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2 + 3 * vis;
        ctx.beginPath();
        ctx.moveTo(x + 66, y);
        ctx.lineTo(x + 60, y + 12);
        ctx.lineTo(x + 70, y + h);
        ctx.stroke();
      }
      break;
    }
    case 'parcel': {
      const w = 96;
      const h = f === 2 ? 70 - 22 * vis : 70;
      const x = cx - w / 2;
      const y = BELT_Y - h - 4;
      shape(ctx, '#c99a5c', () => {
        if (f === 2) {
          ctx.moveTo(x, y + 8 * vis);
          ctx.lineTo(x + w, y);
          ctx.lineTo(x + w, y + h);
          ctx.lineTo(x, y + h);
          ctx.closePath();
        } else ctx.rect(x, y, w, h);
      });
      if (f === 1) {
        shape(ctx, '#d8ad72', () => {
          ctx.moveTo(x + w / 2, y);
          ctx.lineTo(x + w / 2 + 10, y - 14 * vis - 6);
          ctx.lineTo(x + w - 4, y - 10 * vis - 4);
          ctx.lineTo(x + w, y);
        }, 4);
      } else {
        ctx.fillStyle = '#e9e2cf';
        ctx.fillRect(x + w / 2 - 9, y + 2, 18, h - 4);
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 10, y + h - 28, 30, 18);
      if (f === 0) {
        shape(ctx, '#3a2a18', () => {
          ctx.moveTo(x + w - 30, y + 14);
          ctx.lineTo(x + w - 10 + 6 * vis, y + 28);
          ctx.lineTo(x + w - 34, y + 24 + 14 * vis);
          ctx.closePath();
        }, 3);
      }
      break;
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------------------------
// Scene

const LEVER = { x: 1360, y: 690, w: 190, h: 150 };

function drawScene(ctx: CanvasRenderingContext2D, game: ConveyorGame, label: string): void {
  const pal = PALETTES[game.skin.product];
  const t = game.elapsed;

  // Wall
  ctx.fillStyle = pal.wallTop;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = pal.wallBottom;
  ctx.fillRect(0, 380, W, H - 380);
  ctx.strokeStyle = pal.tile;
  ctx.lineWidth = 2;
  for (let y = 400; y < H; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  // Windows
  for (const wx of [120, 470, 820]) {
    shape(ctx, pal.window, () => ctx.rect(wx, 70, 240, 200));
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(wx + 120, 70);
    ctx.lineTo(wx + 120, 270);
    ctx.moveTo(wx, 170);
    ctx.lineTo(wx + 240, 170);
    ctx.stroke();
  }
  // Works sign
  shape(ctx, pal.sign, () => ctx.rect(120, 300, 760, 56));
  ctx.fillStyle = pal.signInk;
  ctx.font = 'bold 24px Georgia, serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(game.skin.place.toUpperCase(), 140, 329);

  // Clock (time left in the shift)
  const cx = 1330;
  const cy = 170;
  shape(ctx, '#f4efe6', () => ctx.arc(cx, cy, 110, 0, Math.PI * 2), 7);
  ctx.strokeStyle = INK;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * 92, cy - Math.cos(a) * 92);
    ctx.lineTo(cx + Math.sin(a) * 104, cy - Math.cos(a) * 104);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(201,162,74,0.55)';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, 88, -Math.PI / 2, -Math.PI / 2 + (1 - game.progress) * Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = 'bold 44px Georgia, serif';
  ctx.textAlign = 'center';
  const left = game.timeLeftSec;
  ctx.fillText(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, cx, cy + 4);

  // Belt frame and legs
  ctx.fillStyle = pal.frame;
  for (let lx = BELT_X0 + 60; lx < BELT_X1; lx += 280) shape(ctx, pal.frame, () => ctx.rect(lx, BELT_Y + 40, 26, 190));
  // Belt
  shape(ctx, pal.belt, () => roundRect(ctx, BELT_X0, BELT_Y, BELT_X1 - BELT_X0, 44, 22));
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(BELT_X0 + 22, BELT_Y + 4, BELT_X1 - BELT_X0 - 44, 36, 4);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = 6;
  const slat = 56;
  const off = (game.beltOffset * (BELT_X1 - BELT_X0)) % slat;
  for (let x = BELT_X0 + off - slat; x < BELT_X1; x += slat) {
    ctx.beginPath();
    ctx.moveTo(x, BELT_Y + 6);
    ctx.lineTo(x, BELT_Y + 40);
    ctx.stroke();
  }
  ctx.restore();
  for (const rx of [BELT_X0 + 22, BELT_X1 - 22]) shape(ctx, '#8c8f94', () => ctx.arc(rx, BELT_Y + 22, 16, 0, Math.PI * 2), 4);

  // Gate
  const gx0 = BELT_X0 + GATE_START * (BELT_X1 - BELT_X0);
  const gx1 = BELT_X0 + GATE_END * (BELT_X1 - BELT_X0);
  const occupied = !!game.itemInGate();
  ctx.fillStyle = occupied ? 'rgba(255,230,120,0.32)' : 'rgba(255,255,255,0.12)';
  ctx.fillRect(gx0, BELT_Y - 150, gx1 - gx0, 150);
  shape(ctx, pal.frame, () => ctx.rect(gx0 - 14, BELT_Y - 180, 14, 180));
  shape(ctx, pal.frame, () => ctx.rect(gx1, BELT_Y - 180, 14, 180));
  shape(ctx, pal.frame, () => ctx.rect(gx0 - 14, BELT_Y - 200, gx1 - gx0 + 28, 26));
  shape(ctx, occupied ? '#ffe27a' : '#8c8a80', () => ctx.arc((gx0 + gx1) / 2, BELT_Y - 214, 14, 0, Math.PI * 2), 4);
  ctx.fillStyle = pal.wallTop;
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('INSPECT', (gx0 + gx1) / 2, BELT_Y - 186);

  // Scrap bin under the gate
  shape(ctx, '#5a5e63', () => {
    ctx.moveTo(gx0 - 10, BELT_Y + 120);
    ctx.lineTo(gx1 + 10, BELT_Y + 120);
    ctx.lineTo(gx1, BELT_Y + 240);
    ctx.lineTo(gx0, BELT_Y + 240);
    ctx.closePath();
  });
  ctx.fillStyle = '#f4efe6';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText(`REJECTS  ${game.metrics.caught + game.metrics.wrongPulls}`, (gx0 + gx1) / 2, BELT_Y + 180);

  // Items
  for (const it of game.items) {
    const x = BELT_X0 + it.x * (BELT_X1 - BELT_X0);
    if (x < BELT_X0 - 60 || x > BELT_X1 + 60) continue;
    drawItem(ctx, game.skin.product, it, x, game.tuning.subtlety);
  }

  // Jam lever
  const jam = game.jam;
  const flash = jam && Math.floor(t / 250) % 2 === 0;
  shape(ctx, '#3d4249', () => roundRect(ctx, LEVER.x, LEVER.y, LEVER.w, LEVER.h, 10));
  shape(ctx, flash ? '#ff4b2e' : jam ? '#8a2a1c' : '#3c5a3c', () => ctx.arc(LEVER.x + 40, LEVER.y + 40, 20, 0, Math.PI * 2), 4);
  ctx.save();
  ctx.translate(LEVER.x + 120, LEVER.y + 110);
  ctx.rotate(jam ? -0.5 : 0.5);
  shape(ctx, '#c9ccd0', () => ctx.rect(-6, -80, 12, 80), 4);
  shape(ctx, '#c23b2c', () => ctx.arc(0, -80, 14, 0, Math.PI * 2), 4);
  ctx.restore();
  ctx.fillStyle = '#f4efe6';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CLEAR JAM', LEVER.x + 70, LEVER.y + 135);

  if (jam) {
    ctx.fillStyle = 'rgba(179,64,46,0.85)';
    ctx.fillRect(BELT_X0, BELT_Y - 330, 520, 70);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LINE JAMMED', BELT_X0 + 24, BELT_Y - 295);
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(BELT_X0 + 290, BELT_Y - 305, 210 * (1 - game.jamUrgency), 20);
  }

  // HUD
  const m = game.metrics;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(label, 40, 830);
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText(`Caught ${m.caught}   ·   Missed ${m.missed}   ·   Wrong pulls ${m.wrongPulls}   ·   Run ${game.streak}`, 40, 866);

  // Feedback
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px Georgia, serif';
  [...game.feedback].reverse().slice(0, 3).forEach((fb, i) => {
    const age = (game.elapsed - fb.at) / 900;
    const y = BELT_Y - 262 - i * 52 - age * 12;
    const w = ctx.measureText(fb.text).width + 36;
    const x = Math.min((gx0 + gx1) / 2, W - w / 2 - 20);
    ctx.globalAlpha = Math.max(0, Math.min(1, (1 - age) * 1.6));
    shape(ctx, '#f4efe6', () => roundRect(ctx, x - w / 2, y - 22, w, 44, 10), 3);
    ctx.fillStyle = FEEDBACK_COLOURS[fb.kind];
    ctx.fillText(fb.text, x, y + 1);
  });
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------------------------------------------------
// Mount

export function mountConveyor(host: HTMLElement, input: MinigameInput, cb: MinigameSessionCallbacks): MinigameHandle {
  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.setAttribute('aria-label', 'Factory conveyor minigame');
  host.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;
  const game = new ConveyorGame(input, cb.rng);
  const label = `${input.skin.label} — ${game.skin.lineName}`;

  let scale = 1;
  let offX = 0;
  let offY = 0;
  let cssW = 0;
  let cssH = 0;
  let paused = false;
  let done = false;
  let raf = 0;
  let last = performance.now();
  let lastProgress = -1;

  const layout = (w: number, h: number) => {
    cssW = w;
    cssH = h;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    scale = Math.min(w / W, h / H);
    offX = (w - W * scale) / 2;
    offY = (h - H * scale) / 2;
  };

  const draw = () => {
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#14161a';
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offX, dpr * offY);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    drawScene(ctx, game, label);
    ctx.restore();
  };

  const finish = (completed: boolean) => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    draw();
    cb.onFinish(resultFromGame(game, completed));
  };

  const frame = (now: number) => {
    const dt = Math.min(100, now - last);
    last = now;
    if (!paused && !done) {
      game.tick(dt);
      const p = Math.round(game.progress * 100) / 100;
      if (p !== lastProgress) {
        lastProgress = p;
        cb.onProgress?.(p);
      }
      if (game.finished) {
        finish(true);
        return;
      }
    }
    draw();
    raf = requestAnimationFrame(frame);
  };

  const rect = host.getBoundingClientRect();
  layout(rect.width, rect.height);
  raf = requestAnimationFrame(frame);

  return {
    handleAction(action: MinigameAction, pressed: boolean) {
      if (!pressed || paused || done) return;
      if (action === 'confirm' || action === 'down') game.pull();
      else if (action === 'alt' || action === 'up') game.clearJam();
      else if (action === 'back') finish(false);
    },
    handlePointer(p: MinigamePointer) {
      if (p.kind !== 'down' || paused || done) return;
      const x = (p.x - offX) / scale;
      const y = (p.y - offY) / scale;
      if (x >= LEVER.x && x <= LEVER.x + LEVER.w && y >= LEVER.y && y <= LEVER.y + LEVER.h) game.clearJam();
      else if (y > BELT_Y - 260 && y < BELT_Y + 120) game.pull();
    },
    resize: layout,
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
      last = performance.now();
    },
    destroy() {
      done = true;
      cancelAnimationFrame(raf);
      canvas.remove();
    },
  };
}
