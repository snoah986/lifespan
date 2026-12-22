/**
 * Preview host for Music Composition.
 *
 * Like the game's own MinigameHost, this file translates real keyboard, pointer and gamepad
 * events into the contract's normalised actions; the module itself never listens to input
 * devices. It also exposes a small read-only API for the automated screenshot script.
 *
 * Run with:  npx vite src/minigames/music_composition
 */
import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import musicComposition from './index';
import * as logic from './logic';
import * as skins from './skins';
import { computeMusicLayout } from './game';

const host = document.querySelector<HTMLDivElement>('#host');
const skinSelect = document.querySelector<HTMLSelectElement>('#skin');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');
if (!host || !skinSelect || !intensitySelect || !difficultyInput || !restartButton || !resultLine || !liveScore) {
  throw new Error('Music Composition preview: markup is missing');
}

const hostElement = host;
const skinElement = skinSelect;
const intensityElement = intensitySelect;
const difficultyElement = difficultyInput;
const restartElement = restartButton;
const resultElement = resultLine;
const liveElement = liveScore;
let handle: MinigameHandle | null = null;

const SKIN_META: Record<string, { jobId: string; label: string }> = {
  dance_hall_1950s: { jobId: 'musician', label: 'Dance band arranger' },
  beat_group_1960s: { jobId: 'musician', label: 'Beat group songwriter' },
  session_1970s: { jobId: 'session_musician', label: 'Session arranger' },
  synth_studio_1980s: { jobId: 'songwriter', label: 'Synth pop writer' },
  studio_demo_2000s: { jobId: 'producer', label: 'Studio producer' },
  bedroom_producer_2020s: { jobId: 'producer', label: 'Bedroom producer' },
};

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

function buildInput(): MinigameInput {
  const skinId = skinElement.value;
  const intensity = intensityElement.value as Intensity;
  const decade = /(19|20)[0-9]{2}/.exec(skinId)?.[0] ?? '1950';
  const palette = `${decade}s`;
  const difficultyPct = Math.round(Number(difficultyElement.value));
  const meta = SKIN_META[skinId] ?? { jobId: 'musician', label: 'Musician' };
  return MinigameInputSchema.parse({
    sessionId: `preview-music-${skinId}-${intensity}-${difficultyPct}`,
    archetype: 'music_composition',
    skin: { id: skinId, jobId: meta.jobId, label: meta.label, palette },
    intensity,
    difficulty: difficultyPct / 100,
    year: Number(decade),
    city: 'london',
    attributes: { creativity: 14, coordination: 13, memory: 13, charisma: 13, analytical: 13, resilience: 13 },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
}

function start(): void {
  handle?.destroy();
  hostElement.replaceChildren();
  resultElement.textContent = 'playing';
  liveElement.textContent = '0%';
  const input = buildInput();
  handle = musicComposition.mount(hostElement, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · tunes ${result.metrics.tunesCompleted ?? 0} · shape ${Math.round((result.metrics.shapeScore ?? 0) * 100)}% · range ${Math.round((result.metrics.fitScore ?? 0) * 100)}%`;
    },
    onAbandon: () => {
      resultElement.textContent = 'left the room';
    },
    onProgress: (p) => {
      liveElement.textContent = `${Math.round(p * 100)}%`;
    },
  });
  handle.resize(hostElement.clientWidth, hostElement.clientHeight);
}

const KEYS: Record<string, MinigameAction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  Enter: 'confirm',
  ' ': 'confirm',
  x: 'alt',
  Escape: 'back',
  p: 'pause',
  P: 'pause',
};

window.addEventListener('keydown', (event) => {
  const action = KEYS[event.key] ?? KEYS[event.key.toLowerCase()];
  if (!action) return;
  event.preventDefault();
  if (!event.repeat) handle?.handleAction(action, true);
});
window.addEventListener('keyup', (event) => {
  const action = KEYS[event.key] ?? KEYS[event.key.toLowerCase()];
  if (!action) return;
  event.preventDefault();
  handle?.handleAction(action, false);
});

const pointer = (kind: 'move' | 'down' | 'up') => (event: PointerEvent) => {
  const rect = hostElement.getBoundingClientRect();
  handle?.handlePointer({ x: event.clientX - rect.left, y: event.clientY - rect.top, kind });
};
hostElement.addEventListener('pointermove', pointer('move'));
hostElement.addEventListener('pointerdown', pointer('down'));
hostElement.addEventListener('pointerup', pointer('up'));

/* ------------------------------------------------------------- gamepad mapping */

const PAD_ACTIONS: ReadonlyArray<{ action: MinigameAction; read: (pad: Gamepad) => boolean }> = [
  { action: 'left', read: (pad) => (pad.buttons[14]?.pressed ?? false) || (pad.axes[0] ?? 0) < -0.55 },
  { action: 'right', read: (pad) => (pad.buttons[15]?.pressed ?? false) || (pad.axes[0] ?? 0) > 0.55 },
  { action: 'up', read: (pad) => (pad.buttons[12]?.pressed ?? false) || (pad.axes[1] ?? 0) < -0.55 },
  { action: 'down', read: (pad) => (pad.buttons[13]?.pressed ?? false) || (pad.axes[1] ?? 0) > 0.55 },
  { action: 'confirm', read: (pad) => pad.buttons[0]?.pressed ?? false },
  { action: 'back', read: (pad) => pad.buttons[1]?.pressed ?? false },
  { action: 'alt', read: (pad) => pad.buttons[2]?.pressed ?? false },
  { action: 'pause', read: (pad) => pad.buttons[9]?.pressed ?? false },
];

const padHeld: Record<string, boolean> = {};
function pollGamepad(): void {
  let pads: Array<Gamepad | null> = [];
  try {
    pads = typeof navigator.getGamepads === 'function' ? Array.from(navigator.getGamepads()) : [];
  } catch {
    pads = [];
  }
  const pad = pads.find((entry): entry is Gamepad => entry !== null && entry.connected) ?? null;
  for (const { action, read } of PAD_ACTIONS) {
    const down = pad ? read(pad) : false;
    const was = padHeld[action] === true;
    if (down && !was) handle?.handleAction(action, true);
    else if (!down && was) handle?.handleAction(action, false);
    padHeld[action] = down;
  }
  requestAnimationFrame(pollGamepad);
}

/* --------------------------------------------------------------------- debug api */

interface PreviewApi {
  buildInput(): MinigameInput;
  createRng: typeof createRng;
  logic: typeof logic;
  skins: typeof skins;
  computeMusicLayout: typeof computeMusicLayout;
}
(window as unknown as { __musicPreview?: PreviewApi }).__musicPreview = {
  buildInput,
  createRng,
  logic,
  skins,
  computeMusicLayout,
};

new ResizeObserver(() => handle?.resize(hostElement.clientWidth, hostElement.clientHeight)).observe(hostElement);
restartElement.addEventListener('click', start);
skinElement.addEventListener('change', start);
intensityElement.addEventListener('change', start);
difficultyElement.addEventListener('change', start);
start();
requestAnimationFrame(pollGamepad);
