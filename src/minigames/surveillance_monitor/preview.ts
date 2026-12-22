/**
 * Preview host for Surveillance Monitor.
 *
 * Translates keyboard, pointer and gamepad input into normalised actions; the module itself never
 * listens to input devices.
 *
 * Run with:  npx vite src/minigames/surveillance_monitor
 */
import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import surveillanceMonitor from './index';

const host = document.querySelector<HTMLDivElement>('#host');
const skinSelect = document.querySelector<HTMLSelectElement>('#skin');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');
if (!host || !skinSelect || !intensitySelect || !difficultyInput || !restartButton || !resultLine || !liveScore) {
  throw new Error('Surveillance Monitor preview: markup is missing');
}

const hostElement = host;
const skinElement = skinSelect;
const intensityElement = intensitySelect;
const difficultyElement = difficultyInput;
const restartElement = restartButton;
const resultElement = resultLine;
const liveElement = liveScore;
let handle: MinigameHandle | null = null;
let sessionCounter = 0;

const JOB_FOR_SKIN: Record<string, string> = {
  factory_line_1950s: 'foreman',
  signal_box_1960s: 'signal_operator',
  cctv_room_1980s: 'security_guard',
  customs_desk_1990s: 'customs_officer',
  network_ops_2000s: 'operations_analyst',
  security_desk_2020s: 'security_officer',
};

const LABEL_FOR_SKIN: Record<string, string> = {
  factory_line_1950s: 'Line foreman',
  signal_box_1960s: 'Signal operator',
  cctv_room_1980s: 'Security guard',
  customs_desk_1990s: 'Customs officer',
  network_ops_2000s: 'Operations analyst',
  security_desk_2020s: 'Security officer',
};

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

function buildInput(): MinigameInput {
  const skinId = skinElement.value;
  const intensity = intensityElement.value as Intensity;
  const decade = /(19|20)[0-9]{2}/.exec(skinId)?.[0] ?? '1980';
  const palette = `${decade}s`;
  sessionCounter += 1;
  return MinigameInputSchema.parse({
    sessionId: `preview-${sessionCounter}`,
    archetype: 'surveillance_monitor',
    skin: { id: skinId, jobId: JOB_FOR_SKIN[skinId] ?? 'security_guard', label: LABEL_FOR_SKIN[skinId] ?? 'Watch', palette },
    intensity,
    difficulty: Number(difficultyElement.value) / 100,
    year: Number(decade),
    city: 'london',
    attributes: { analytical: 13, memory: 13, stressTolerance: 13, coordination: 12, resilience: 12 },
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
  handle = surveillanceMonitor.mount(hostElement, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · caught ${result.metrics.caught ?? 0} · missed ${result.metrics.missed ?? 0} · false ${result.metrics.falseAlarms ?? 0}`;
    },
    onAbandon: () => {
      resultElement.textContent = 'left the desk';
    },
    onProgress: (p) => {
      liveElement.textContent = `${Math.round(p * 100)}%`;
    },
  });
  handle.resize(hostElement.clientWidth, hostElement.clientHeight);
}

const KEYS: Record<string, MinigameAction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  a: 'left',
  d: 'right',
  Enter: 'confirm',
  ' ': 'confirm',
  x: 'alt',
  Escape: 'back',
  p: 'pause',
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

/* Host-side gamepad mapping: d-pad left/right pick feeds, A flags, X dismisses, Start pauses. */
const PAD_ACTIONS: Array<{ index: number; action: MinigameAction }> = [
  { index: 14, action: 'left' },
  { index: 15, action: 'right' },
  { index: 0, action: 'confirm' },
  { index: 2, action: 'alt' },
  { index: 9, action: 'pause' },
];
const padOnce: Record<string, boolean> = {};

function pollGamepad(): void {
  const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
  const pad = pads.find((candidate) => candidate !== null);
  if (pad) {
    for (const { index, action } of PAD_ACTIONS) {
      const pressed = Boolean(pad.buttons[index]?.pressed);
      const key = `${pad.index}-${index}`;
      if (pressed !== Boolean(padOnce[key])) {
        padOnce[key] = pressed;
        handle?.handleAction(action, pressed);
      }
    }
  }
  requestAnimationFrame(pollGamepad);
}
requestAnimationFrame(pollGamepad);

new ResizeObserver(() => handle?.resize(hostElement.clientWidth, hostElement.clientHeight)).observe(hostElement);
restartElement.addEventListener('click', start);
skinElement.addEventListener('change', start);
intensityElement.addEventListener('change', start);
start();
