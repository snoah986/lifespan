/**
 * Kit preview — one page showing every pose, effect and sound.
 *
 *   Playable figure: arrows/WASD move, Space/Enter jump, X punch, S/Down duck, P pause.
 *   Gamepad: stick/d-pad move, A jump, X punch, Start pause.
 *   Mouse: click the stage to cheer and move there; click the bust for the next expression.
 *
 * Run with:  npx vite src/minigames/kit --host 127.0.0.1 --port 5210 --strictPort
 */
import {
  BUST_EXPRESSIONS,
  BeatClock,
  Fx,
  FixedLoop,
  Figure,
  InputState,
  KIT_ACTIONS,
  KIT_SOUND_NAMES,
  SoundBoard,
  drawBust,
  drawClockRing,
  drawPerson,
  drawPrompt,
  drawSpeechBubble,
  drawStaminaArc,
  drawTopdownFloor,
  drawTopdownPerson,
  drawWalls,
  drawLightCone,
  defaultLook,
  fitCanvas,
  hudColorsFrom,
  pickPalette,
  prefersReducedMotion,
  type BustExpression,
  type KitPalette,
  type PoseName,
  type Wall,
  type KitSound,
  type TopdownPersonOptions,
} from './index';

const canvas = document.querySelector<HTMLCanvasElement>('#canvas');
const stage = document.querySelector<HTMLDivElement>('#stage');
const citySelect = document.querySelector<HTMLSelectElement>('#city');
const decadeSelect = document.querySelector<HTMLSelectElement>('#decade');
const nightButton = document.querySelector<HTMLButtonElement>('#night');
const rainButton = document.querySelector<HTMLButtonElement>('#rain');
const pauseButton = document.querySelector<HTMLButtonElement>('#pause');
const fpsLabel = document.querySelector<HTMLSpanElement>('#fps');
const fxButtons = document.querySelector<HTMLDivElement>('#fxButtons');
const soundButtons = document.querySelector<HTMLDivElement>('#soundButtons');
if (!canvas || !stage || !citySelect || !decadeSelect || !nightButton || !rainButton || !pauseButton || !fpsLabel || !fxButtons || !soundButtons) {
  throw new Error('Kit preview: markup is missing');
}
const canvasEl = canvas;
const ctx = canvasEl.getContext('2d');
const stageEl = stage;
const cityEl = citySelect;
const decadeEl = decadeSelect;
const nightEl = nightButton;
const rainEl = rainButton;
const pauseEl = pauseButton;
const fpsEl = fpsLabel;

let year = Number(decadeEl.value);
let city = cityEl.value;
let night = false;
let rain = false;
let paused = false;
let width = 1280;
let height = 720;

const board = new SoundBoard();
const fx = new Fx({ seed: 20261223, max: 700 });
const input = new InputState();
const beat = new BeatClock(116);
const reducedMotion = prefersReducedMotion();

/* ------------------------------------------------------------------ playable figure */

const hero = new Figure({
  x: 340,
  y: 520,
  scale: 210,
  look: defaultLook(7, { year, age: 0.3, outfit: 'casual' }),
  pose: 'idle',
});

let heroVx = 0;
let heroVy = 0;
let onGround = true;
let punchMs = 0;
let ducking = false;
let heroGroundY = 460;
let walkPhase = 0;

/* ------------------------------------------------------------------ showcase state */

const poseFutures = new Map<PoseName, { look: ReturnType<typeof defaultLook>; phase: number; time: number }>();
const lookSeeds = [11, 22, 33, 44, 55, 66, 77, 88, 99, 110, 121, 132, 143, 154];
let bustExpressionIndex = 0;
let bustBlinkMs = 0;
let bustMouthMs = 0;
let bustSweat = 0.25;
const topPeople: TopdownPersonOptions[] = [];
for (let i = 0; i < 5; i++) {
  topPeople.push({
    x: 200 + i * 90,
    y: 300,
    facing: 0,
    moving: true,
    phase: i * 0.17,
    radius: 17 + (i % 3) * 2,
    look: defaultLook(200 + i, { year, age: 0.2 + i * 0.1 }),
  });
}

/* ------------------------------------------------------------------ layout */

interface Layout {
  w: number;
  h: number;
  ui: number;
  stageBottom: number;
  heroGround: number;
  bust: { x: number; y: number; r: number; left: number };
  posesTop: number;
  posesBottom: number;
  posesY: number;
  posesCol: number;
  posesScale: number;
  topdownTop: number;
  topdownBottom: number;
}

function computeLayout(w: number, h: number): Layout {
  const ui = Math.min(w / 1920, h / 1080) || 1;
  const stageBottom = h * 0.44;
  const posesTop = stageBottom;
  const posesBottom = h * 0.76;
  const topdownTop = posesBottom;
  const posesCol = w / 14;
  return {
    w,
    h,
    ui,
    stageBottom,
    heroGround: stageBottom * 0.82,
    bust: { x: w * 0.78, y: stageBottom * 0.4, r: Math.min(w * 0.085, stageBottom * 0.3), left: w * 0.56 },
    posesTop,
    posesBottom,
    posesY: posesTop + (posesBottom - posesTop) * 0.8,
    posesCol,
    posesScale: Math.min((posesBottom - posesTop) * 0.78, posesCol * 1.15),
    topdownTop,
    topdownBottom: h,
  };
}

let layout = computeLayout(width, height);

function measure(): void {
  const rect = stageEl.getBoundingClientRect();
  width = Math.max(480, Math.round(rect.width) || window.innerWidth || 1280);
  height = Math.max(360, Math.round(rect.height) || window.innerHeight || 720);
  layout = computeLayout(width, height);
  const size = fitCanvas(canvasEl, width, height);
  ctx?.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
  heroGroundY = layout.heroGround;
  fx.setBounds({ x: 0, y: 0, w: width, h: height });
  fx.setReducedMotion(reducedMotion);
}

/* ------------------------------------------------------------------ hero controls */

const KEY_ACTION: Record<string, string> = {
  arrowleft: 'left',
  a: 'left',
  arrowright: 'right',
  d: 'right',
  arrowup: 'up',
  w: 'up',
  arrowdown: 'down',
  s: 'down',
  enter: 'confirm',
  ' ': 'confirm',
  x: 'alt',
  shift: 'alt',
  p: 'pause',
  escape: 'back',
  backspace: 'back',
  '[': 'tab_prev',
  ']': 'tab_next',
};

function actionFor(key: string): string | null {
  return KEY_ACTION[key.toLowerCase()] ?? null;
}

window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return;
  const action = actionFor(event.key);
  if (!action) return;
  event.preventDefault();
  if (event.repeat) return;
  input.press(action as (typeof KIT_ACTIONS)[number]);
  if (action === 'pause') togglePause();
});
window.addEventListener('keyup', (event) => {
  const action = actionFor(event.key);
  if (!action) return;
  event.preventDefault();
  input.release(action as (typeof KIT_ACTIONS)[number]);
});

/* gamepad: host translates pad buttons and stick to normalised actions */
const padDown: Record<string, boolean> = {};
const PAD_BUTTONS: Array<{ index: number; action: string }> = [
  { index: 0, action: 'confirm' },
  { index: 1, action: 'back' },
  { index: 2, action: 'alt' },
  { index: 4, action: 'tab_prev' },
  { index: 5, action: 'tab_next' },
  { index: 9, action: 'pause' },
  { index: 12, action: 'up' },
  { index: 13, action: 'down' },
  { index: 14, action: 'left' },
  { index: 15, action: 'right' },
];
function pollPad(): void {
  const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
  const pad = pads.find((candidate): candidate is Gamepad => candidate !== null);
  if (pad) {
    for (const { index, action } of PAD_BUTTONS) {
      if (action === 'up' || action === 'down' || action === 'left' || action === 'right') continue;
      const pressed = Boolean(pad.buttons[index]?.pressed);
      if (pressed !== Boolean(padDown[action])) {
        padDown[action] = pressed;
        feed(action, pressed);
      }
    }
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    const padLeft = Boolean(pad.buttons[14]?.pressed) || ax < -0.45;
    const padRight = Boolean(pad.buttons[15]?.pressed) || ax > 0.45;
    const padUp = Boolean(pad.buttons[12]?.pressed) || ay < -0.5;
    const padDownDir = Boolean(pad.buttons[13]?.pressed) || ay > 0.5;
    setHeld('left', padLeft);
    setHeld('right', padRight);
    setHeld('up', padUp);
    setHeld('down', padDownDir);
  }
  requestAnimationFrame(pollPad);
}
function feed(action: string, pressed: boolean): void {
  if (pressed) input.press(action as (typeof KIT_ACTIONS)[number]);
  else input.release(action as (typeof KIT_ACTIONS)[number]);
  if (pressed && action === 'pause') togglePause();
}
function setHeld(action: string, on: boolean): void {
  if (on && !padDown[action]) {
    padDown[action] = true;
    feed(action, true);
  } else if (!on && padDown[action]) {
    padDown[action] = false;
    feed(action, false);
  }
}
requestAnimationFrame(pollPad);

/* pointer: click the stage to move/cheer; click the bust to change expression */
canvasEl.addEventListener('pointerdown', (event) => {
  const rect = canvasEl.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  if (x > layout.bust.left && y < layout.stageBottom) {
    bustExpressionIndex = (bustExpressionIndex + 1) % BUST_EXPRESSIONS.length;
    board.play('pop');
    return;
  }
  if (y < layout.stageBottom) {
    hero.x = Math.max(80, Math.min(width * 0.52, x));
    if (onGround && y < layout.heroGround - 30) jump();
    fx.confetti(x, Math.min(y, layout.stageBottom - 20), { count: 14 });
    fx.ring(x, Math.min(y, layout.stageBottom - 20), { color: palette().accent });
    board.play('coin');
  } else {
    fx.sparks(x, y, { count: 10 });
    fx.popup('POP!', x, y - 20, { color: palette().accentAlt });
    board.play('pop');
  }
});

/* ------------------------------------------------------------------ DOM controls */

function palette(): KitPalette {
  return pickPalette(year, city, { night, rain });
}

function togglePause(): void {
  paused = !paused;
  loop.setPaused(paused);
  pauseEl.textContent = paused ? 'Resume' : 'Pause';
  pauseEl.setAttribute('aria-pressed', String(paused));
}

nightEl.addEventListener('click', () => {
  night = !night;
  nightEl.setAttribute('aria-pressed', String(night));
});
rainEl.addEventListener('click', () => {
  rain = !rain;
  rainEl.setAttribute('aria-pressed', String(rain));
  fx.setRain(rain ? 0.75 : 0);
});
cityEl.addEventListener('change', () => {
  city = cityEl.value;
  refreshLooks();
});
decadeEl.addEventListener('change', () => {
  year = Number(decadeEl.value);
  refreshLooks();
});
pauseEl.addEventListener('click', togglePause);

function refreshLooks(): void {
  hero.look = defaultLook(7, { year, age: 0.3, outfit: 'casual' });
  topPeople.forEach((person, index) => {
    person.look = defaultLook(200 + index, { year, age: 0.2 + index * 0.1 });
  });
}

fxButtons.querySelectorAll<HTMLButtonElement>('button[data-fx]').forEach((button) => {
  button.addEventListener('click', () => triggerFx(button.dataset.fx ?? ''));
});

function triggerFx(kind: string): void {
  const x = layout.w * 0.3;
  const y = layout.stageBottom * 0.55;
  switch (kind) {
    case 'dust':
      fx.dust(hero.x, heroGroundY, { count: 12, size: 10 });
      board.play('step');
      break;
    case 'sparks':
      fx.sparks(x, y, { count: 22 });
      board.play('hit');
      break;
    case 'sweat':
      fx.sweat(hero.x + 20, heroGroundY - 150, { count: 14 });
      board.play('swish');
      break;
    case 'confetti':
      fx.confetti(layout.w * 0.5, layout.stageBottom * 0.2, { count: 70 });
      board.play('sting');
      break;
    case 'speed':
      fx.speedLines(x, y, Math.PI, { count: 16, size: 120, speed: 200 });
      board.play('swish');
      break;
    case 'popup':
      fx.popup('NICE ONE!', layout.w * 0.3, layout.stageBottom * 0.42, { color: palette().accent, size: 40 });
      board.play('pop');
      break;
    case 'trail':
      for (let i = 0; i < 16; i++) {
        fx.trail(x + i * 18, y + Math.sin(i * 0.5) * 24, { color: palette().accentAlt, size: 12, lifeMs: 700 });
      }
      board.play('tick');
      break;
    case 'ring':
      fx.ring(hero.x, heroGroundY - 60, { size: 60, color: palette().accent });
      board.play('bell');
      break;
    case 'smoke':
      fx.smoke(x, y, { count: 14, size: 24 });
      board.play('thud');
      break;
    default:
      break;
  }
}

for (const name of KIT_SOUND_NAMES) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sound';
  button.dataset.sound = name;
  button.textContent = name;
  button.addEventListener('click', () => playKitSound(name));
  soundButtons.appendChild(button);
}

function playKitSound(name: KitSound): void {
  if (name === 'crowd') {
    board.setCrowd(0.9);
    window.setTimeout(() => board.setCrowd(0.35), 900);
    return;
  }
  if (name === 'engine') {
    board.setEngine(0.9);
    window.setTimeout(() => board.stopEngine(), 900);
    return;
  }
  if (name === 'strings') {
    board.setStrings(true, 2);
    window.setTimeout(() => board.setStrings(false), 1200);
    return;
  }
  board.play(name);
}

/* ------------------------------------------------------------------ simulation tick */

const POSE_LIST: PoseName[] = ['idle', 'walk', 'run', 'jump', 'carry', 'punch', 'duck', 'sit', 'talk', 'cheer', 'fall', 'guard', 'throw', 'kick'];

function seedPoseFutures(): void {
  POSE_LIST.forEach((pose, index) => {
    poseFutures.set(pose, { look: defaultLook(lookSeeds[index % lookSeeds.length]!, { year, age: (index % 5) * 0.16 }), phase: index * 0.07, time: index * 0.3 });
  });
}
seedPoseFutures();

function jump(): void {
  if (!onGround || paused) return;
  heroVy = -760;
  onGround = false;
  hero.setPose('jump');
  fx.dust(hero.x, heroGroundY, { count: 8, size: 8 });
  board.play('step');
}

function stepHero(dt: number): void {
  const speed = 330;
  const dir = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0);
  ducking = input.held('down') && onGround;
  const targetVx = ducking ? 0 : dir * speed;
  const ease = 1 - Math.exp(-12 * dt);
  heroVx += (targetVx - heroVx) * ease;
  hero.x += heroVx * dt;
  if (hero.x < 70) hero.x = 70;
  if (hero.x > layout.w * 0.54) hero.x = layout.w * 0.54;
  if (dir !== 0 && !ducking) hero.facing = dir > 0 ? 1 : -1;

  if (input.wasPressed('confirm')) jump();
  if (input.wasPressed('alt') && punchMs <= 0) {
    punchMs = 0.24;
    heroVx *= 0.2;
    fx.popup('POW!', hero.x + hero.facing * 90, heroGroundY - 130, { color: palette().accent, size: 34 * layout.ui + 14 });
    fx.sparks(hero.x + hero.facing * 88, heroGroundY - 105, { count: 8, angle: hero.facing > 0 ? 0 : Math.PI, spread: 0.9 });
    board.play('hit');
  }

  if (!onGround) {
    heroVy += 1900 * dt;
    hero.y += heroVy * dt;
    if (hero.y >= heroGroundY) {
      hero.y = heroGroundY;
      heroVy = 0;
      onGround = true;
      fx.dust(hero.x, heroGroundY, { count: 10, size: 9 });
    }
  } else {
    hero.y = heroGroundY;
  }

  if (punchMs > 0) {
    punchMs = Math.max(0, punchMs - dt);
    hero.setPose('punch');
  } else if (!onGround) {
    hero.setPose('jump');
  } else if (ducking) {
    hero.setPose('duck');
    heroVx = 0;
  } else if (Math.abs(heroVx) > 25) {
    hero.setPose('run');
    walkPhase += dt * Math.min(2.4, 1.4 + Math.abs(heroVx) / 280);
  } else {
    hero.setPose('idle');
    walkPhase = 0;
    heroVx *= 0.8;
  }
  hero.phase = walkPhase;
  hero.scale = Math.max(120, layout.stageBottom * 0.42);
  hero.update(dt);

  // bust blink / mouth timers (deterministic-ish from elapsed time)
  bustBlinkMs -= dt * 1000;
  if (bustBlinkMs < -2200) bustBlinkMs = 140;
  bustMouthMs += dt;
  bustSweat = Math.max(0, bustSweat - dt * 0.02);

  // topdown walkers pace left and right
  for (let i = 0; i < topPeople.length; i++) {
    const p = topPeople[i]!;
    const rangeX = layout.w * 0.32;
    const baseX = layout.w * 0.34 + i * (layout.w * 0.065);
    const t = elapsedMs / 1000;
    const swing = Math.sin(t * (0.5 + i * 0.13) + i * 1.7);
    p.x = baseX + swing * rangeX * 0.16;
    p.y = layout.topdownTop + (layout.topdownBottom - layout.topdownTop) * (0.42 + 0.12 * Math.sin(t * 0.4 + i));
    p.facing = Math.cos(t * (0.5 + i * 0.13) + i * 1.7) >= 0 ? 0.12 * Math.sin(t + i) : Math.PI - 0.12 * Math.sin(t + i);
    p.phase = (p.phase ?? 0) + dt * 1.8;
  }
}

let elapsedMs = 0;
const loop = new FixedLoop({
  onStep: (dt) => {
    elapsedMs += dt * 1000;
    input.update(dt * 1000);
    stepHero(dt);
    beat.update(dt);
    fx.update(dt);
    for (const [pose, future] of poseFutures) {
      future.time += dt;
      future.phase += dt * (pose === 'walk' ? 1.6 : pose === 'run' ? 2.6 : 0);
    }
  },
  onDraw: draw,
  onPauseChange: (isPaused) => {
    if (isPaused) board.pause();
    else board.resume();
  },
});
loop.setPaused(false);

/* ------------------------------------------------------------------ drawing */

function draw(): void {
  if (!ctx) return;
  const p = palette();
  const l = layout;
  ctx.clearRect(0, 0, l.w, l.h);

  /* --- stage A: sky, skyline, ground, hero --- */
  const sky = ctx.createLinearGradient(0, 0, 0, l.stageBottom);
  sky.addColorStop(0, p.skyTop);
  sky.addColorStop(1, p.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, l.w, l.stageBottom);
  drawSkyline(ctx, p, 0, l.stageBottom * 0.72, l.w * 0.56, l.stageBottom * 0.2);
  ctx.fillStyle = p.ground;
  ctx.fillRect(0, l.stageBottom * 0.78, l.w * 0.56, l.stageBottom * 0.22);
  ctx.fillStyle = p.groundAlt;
  ctx.fillRect(0, l.stageBottom * 0.9, l.w * 0.56, l.stageBottom * 0.1);
  // running lane marks
  ctx.strokeStyle = p.roadLine;
  ctx.lineWidth = 3;
  ctx.setLineDash([l.w * 0.03, l.w * 0.02]);
  ctx.beginPath();
  ctx.moveTo(0, l.stageBottom * 0.96);
  ctx.lineTo(l.w * 0.56, l.stageBottom * 0.96);
  ctx.stroke();
  ctx.setLineDash([]);

  hero.draw(ctx);
  const hud = hudColorsFrom(p);

  const promptAlpha = 1;
  drawPrompt(ctx, {
    x: 18,
    y: 30,
    text: 'WASD / arrows move · Space jump · X punch · S duck · P pause',
    keys: ['WASD', 'Space', 'X', 'S'],
    pad: ['A'],
    align: 'left',
    fontSize: Math.max(13, Math.round(19 * l.ui)),
    alpha: promptAlpha,
    colors: { ...hud, text: '#f4eedf', dim: '#b9b09a', panel: 'rgba(12, 16, 22, 0.8)' },
  });
  drawClockRing(ctx, {
    cx: 52,
    cy: 92,
    radius: 28,
    progress: (elapsedMs % 6000) / 6000,
    label: `${Math.max(0, Math.ceil((6000 - (elapsedMs % 6000)) / 1000))}`,
    colors: hud,
  });
  drawStaminaArc(ctx, { cx: 118, cy: 92, radius: 24, value: 0.72, label: '72', colors: hud });
  drawSpeechBubble(ctx, {
    x: 158,
    y: 62,
    text: 'Keep your guard up and watch the feet.',
    fontSize: Math.max(12, Math.round(17 * l.ui)),
    maxWidth: 360,
    fill: '#f7f0dc',
    ink: '#1e1912',
    outline: '#1e1912',
  });

  /* --- stage B: bust --- */
  ctx.fillStyle = p.panel;
  ctx.fillRect(l.bust.left, 0, l.w - l.bust.left, l.stageBottom);
  ctx.fillStyle = p.panelAlt;
  ctx.fillRect(l.bust.left, l.stageBottom - 4, l.w - l.bust.left, 4);
  ctx.fillStyle = p.panel;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(l.bust.left + 10, 8, l.w - l.bust.left - 20, 46);
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.text;
  ctx.font = `700 ${Math.round(15 * l.ui + 4)}px Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const expression = BUST_EXPRESSIONS[bustExpressionIndex] ?? 'neutral';
  ctx.fillText(`bust · ${expression}`, l.bust.left + 22, 24);
  ctx.fillStyle = p.textDim;
  ctx.font = `${Math.round(12 * l.ui + 2)}px Arial, sans-serif`;
  ctx.fillText('click the bust for the next face', l.bust.left + 22, 43);
  const blink = bustBlinkMs > 0 ? Math.min(1, bustBlinkMs / 140) : 0;
  const talking = Math.sin(bustMouthMs * 2.2) > 0.2 ? 0.5 : 0;
  drawBust(ctx, {
    x: l.bust.x,
    y: l.bust.y + 10,
    radius: l.bust.r,
    look: defaultLook(31, { year, age: 0.52, outfit: 'suit' }),
    expression: expression as BustExpression,
    blink,
    lookAt: { x: -0.2, y: 0.05 },
    mouthOpen: talking,
    sweat: bustSweat,
  });

  /* --- stage C: pose strip --- */
  ctx.fillStyle = p.groundAlt;
  ctx.fillRect(0, l.posesTop, l.w, l.posesBottom - l.posesTop);
  ctx.fillStyle = p.ground;
  ctx.fillRect(0, l.posesTop, l.w, Math.max(2, 3 * l.ui));
  ctx.fillStyle = p.roadLine;
  ctx.globalAlpha = 0.25;
  ctx.fillRect(0, l.posesY, l.w, 2);
  ctx.globalAlpha = 1;
  POSE_LIST.forEach((pose, index) => {
    const future = poseFutures.get(pose);
    if (!future) return;
    const cx = l.posesCol * (index + 0.5);
    const look = defaultLook(lookSeeds[index % lookSeeds.length]!, { year, age: (index % 5) * 0.16, outfit: index === 3 ? 'sport' : undefined });
    const poseY = l.posesY;
    if (pose === 'sit') {
      // draw a simple stool under the sitting pose
      ctx.fillStyle = p.wallDark;
      ctx.fillRect(cx - l.posesScale * 0.14, poseY - l.posesScale * 0.3, l.posesScale * 0.28, l.posesScale * 0.05);
      ctx.fillRect(cx - l.posesScale * 0.11, poseY - l.posesScale * 0.3, l.posesScale * 0.035, l.posesScale * 0.3);
      ctx.fillRect(cx + l.posesScale * 0.075, poseY - l.posesScale * 0.3, l.posesScale * 0.035, l.posesScale * 0.3);
    }
    drawPerson(ctx, {
      x: cx,
      y: pose === 'sit' ? poseY - l.posesScale * 0.02 : poseY,
      scale: l.posesScale,
      look,
      pose,
      phase: pose === 'jump' || pose === 'fall' ? 0 : future.phase,
      time: future.time,
      lookSeed: lookSeeds[index % lookSeeds.length],
      facing: index % 2 === 0 ? 1 : -1,
      carryColor: pose === 'carry' ? p.accent : undefined,
    });
    ctx.fillStyle = p.text;
    ctx.font = `700 ${Math.max(10, Math.round(13 * l.ui + 2))}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pose, cx, l.posesY + 18);
  });

  /* --- stage D: top-down room --- */
  const topH = l.topdownBottom - l.topdownTop;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, l.topdownTop, l.w, topH);
  ctx.clip();
  const floorBounds = { x: 0, y: l.topdownTop, w: l.w, h: topH };
  drawTopdownFloor(ctx, floorBounds.x, floorBounds.y, floorBounds.w, floorBounds.h, topdownPaletteFor(p), 58);
  const walls: Wall[] = [
    { x: 20, y: l.topdownTop + 8, w: l.w * 0.5, h: 16, kind: 'wall' },
    { x: l.w * 0.56, y: l.topdownTop + 8, w: l.w * 0.42, h: 16, kind: 'wall' },
    { x: l.w * 0.05, y: l.topdownTop + 40, w: 30, h: topH * 0.4, kind: 'wall' },
    { x: l.w * 0.72, y: l.topdownTop + 48, w: l.w * 0.16, h: 44, kind: 'counter' },
    { x: l.w * 0.9, y: l.topdownTop + 40, w: 34, h: topH * 0.34, kind: 'shelf' },
    { x: l.w * 0.24, y: l.topdownTop + 30, w: 80, h: 16, kind: 'door', open: 0.35 + 0.35 * Math.sin(elapsedMs / 1400), horizontal: true },
    { x: l.w * 0.5, y: l.topdownTop + 48, w: 16, h: topH * 0.22, kind: 'glass' },
  ];
  const cone = { x: l.w * 0.2, y: l.topdownTop + topH * 0.58, facing: -0.3 + Math.sin(elapsedMs / 1600) * 0.9, spread: Math.PI * 0.42, range: l.w * 0.2 };
  drawLightCone(ctx, cone, walls);
  drawWalls(ctx, walls, topdownPaletteFor(p));
  for (const person of topPeople) drawTopdownPerson(ctx, { ...person, look: person.look });
  ctx.fillStyle = p.text;
  ctx.font = `700 ${Math.max(11, Math.round(13 * l.ui + 2))}px Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('top-down: people, walls, door, shelf, counter, light cone', 26, l.topdownTop + 20);
  ctx.restore();

  /* --- effects over everything --- */
  fx.draw(ctx, { x: 0, y: 0, w: l.w, h: l.h });

  if (paused) {
    ctx.fillStyle = 'rgba(8, 10, 14, 0.6)';
    ctx.fillRect(0, 0, l.w, l.h);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(42 * l.ui + 8)}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PAUSED', l.w / 2, l.h / 2 - 10);
    ctx.font = `600 ${Math.round(17 * l.ui + 4)}px Arial, sans-serif`;
    ctx.fillStyle = '#c9d4de';
    ctx.fillText('P or the Pause button resumes · sound is suspended', l.w / 2, l.h / 2 + 30);
  }
}

function topdownPaletteFor(p: KitPalette) {
  return {
    floor: p.ground,
    floorAlt: p.groundAlt,
    wall: p.wall,
    wallTop: p.wallDark,
    wallEdge: p.outline,
    counter: p.wallTrim,
    shelf: p.accentAlt,
    door: p.warm,
    glass: p.cool,
    shadow: 'rgba(0,0,0,0.28)',
  };
}

function drawSkyline(ctx2d: CanvasRenderingContext2D, p: KitPalette, x: number, baseY: number, w: number, maxH: number): void {
  ctx2d.save();
  ctx2d.fillStyle = p.wallDark;
  ctx2d.globalAlpha = 0.55;
  let bx = x;
  let i = 0;
  while (bx < x + w) {
    const bw = 26 + ((i * 37) % 34);
    const bh = maxH * (0.35 + ((i * 53) % 60) / 100);
    ctx2d.fillRect(bx, baseY - bh, bw, bh);
    ctx2d.fillStyle = p.windowLit;
    ctx2d.globalAlpha = p.night ? 0.55 : 0.18;
    for (let wy = baseY - bh + 8; wy < baseY - 8; wy += 14) {
      for (let wx = bx + 5; wx < bx + bw - 5; wx += 11) {
        if ((wx + wy) % 3 === 0) ctx2d.fillRect(wx, wy, 4, 6);
      }
    }
    ctx2d.fillStyle = p.wallDark;
    ctx2d.globalAlpha = 0.55;
    bx += bw + 4;
    i += 1;
  }
  ctx2d.restore();
}

/* ------------------------------------------------------------------ resize + start */

stageEl.addEventListener('pointerdown', () => {
  // first click unlocks WebAudio in browsers
  board.play('click', { volume: 0.3 });
});

window.addEventListener('resize', measure);
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(measure).observe(stageEl);
}
measure();
seedPoseFutures();
hero.y = heroGroundY;
fx.setBounds({ x: 0, y: 0, w: width, h: height });

/* fps meter */
let fpsLast = performance.now();
let fpsFrames = 0;
function fpsTick(now: number): void {
  fpsFrames += 1;
  if (now - fpsLast >= 500) {
    const fps = (fpsFrames * 1000) / (now - fpsLast);
    fpsEl.textContent = `${fps.toFixed(0)} fps`;
    fpsLast = now;
    fpsFrames = 0;
  }
  requestAnimationFrame(fpsTick);
}
requestAnimationFrame(fpsTick);

loop.start();

// expose a small read-only handle for preview screenshots and manual checks
(window as unknown as { __kitPreview?: unknown }).__kitPreview = {
  get fps(): string {
    return fpsEl.textContent ?? '';
  },
  get poses(): readonly PoseName[] {
    return POSE_LIST;
  },
  get paused(): boolean {
    return paused;
  },
  setPaused(value: boolean): void {
    if (value !== paused) togglePause();
  },
  triggerFx,
};
