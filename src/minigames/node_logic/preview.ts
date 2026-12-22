/**
 * Preview host for Node Logic.
 *
 * Like the game's own MinigameHost, this file translates real keyboard, pointer and gamepad input
 * into the contract's normalised actions; the module itself never listens to input devices.
 *
 * Run with:  npx vite src/minigames/node_logic
 */
import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import nodeLogic from './index';

const host = document.querySelector<HTMLDivElement>('#host');
const skinSelect = document.querySelector<HTMLSelectElement>('#skin');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');
if (!host || !skinSelect || !intensitySelect || !difficultyInput || !restartButton || !resultLine || !liveScore) {
  throw new Error('Node Logic preview: markup is missing');
}

const hostElement = host;
const skinElement = skinSelect;
const intensityElement = intensitySelect;
const difficultyElement = difficultyInput;
const restartElement = restartButton;
const resultElement = resultLine;
const liveElement = liveScore;
let handle: MinigameHandle | null = null;

const SKINS: Record<string, { jobId: string; label: string }> = {
  electrician_workshop_1950s: { jobId: 'electrician', label: "Electrician's mate" },
  theatre_electrics_1960s: { jobId: 'theatre_electrician', label: 'Theatre electrician' },
  substation_engineer_1970s: { jobId: 'power_engineer', label: 'Power engineer' },
  mill_maintenance_1980s: { jobId: 'maintenance_electrician', label: 'Maintenance electrician' },
  site_electrician_2000s: { jobId: 'site_electrician', label: 'Site electrician' },
  server_floor_2020s: { jobId: 'data_centre_engineer', label: 'Data centre engineer' },
};

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

function buildInput(): MinigameInput {
  const skinId = skinElement.value;
  const intensity = intensityElement.value as Intensity;
  const year = Number(/(19|20)[0-9]{2}/.exec(skinId)?.[0] ?? '1980');
  const palette = `${Math.floor(year / 10) * 10}s`;
  const meta = SKINS[skinId] ?? { jobId: 'electrician', label: 'Electrician' };
  return MinigameInputSchema.parse({
    // Fixed session id keeps previews repeatable for debugging and screenshot runs.
    sessionId: 'preview-node-logic',
    archetype: 'node_logic',
    skin: { id: skinId, jobId: meta.jobId, label: meta.label, palette },
    intensity,
    difficulty: Number(difficultyElement.value) / 100,
    year,
    city: 'london',
    attributes: { analytical: 13, coordination: 13, resilience: 13, stressTolerance: 13, memory: 13, stamina: 13 },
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
  handle = nodeLogic.mount(hostElement, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · boards ${result.metrics.boardsSolved ?? 0}/${result.metrics.boardsExpected ?? 0} · trips ${result.metrics.overloads ?? 0}`;
    },
    onAbandon: () => {
      resultElement.textContent = 'walked off the shift';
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

/* ----------------------------------------------------------------- gamepad */

const GAMEPAD_BUTTONS: ReadonlyArray<readonly [number, MinigameAction]> = [
  [0, 'confirm'], // A
  [1, 'back'], // B
  [2, 'alt'], // X
  [12, 'up'], // D-pad
  [13, 'down'],
  [14, 'left'],
  [15, 'right'],
  [9, 'pause'], // Start
];

const padHeld = new Map<number, boolean>();

function pollGamepads(): void {
  const pads = navigator.getGamepads?.() ?? [];
  const pad = Array.from(pads).find((candidate) => candidate?.connected) ?? null;
  if (pad) {
    for (const [index, action] of GAMEPAD_BUTTONS) {
      const pressed = Boolean(pad.buttons[index]?.pressed);
      if (pressed !== Boolean(padHeld.get(index))) handle?.handleAction(action, pressed);
      padHeld.set(index, pressed);
    }
  }
  requestAnimationFrame(pollGamepads);
}

requestAnimationFrame(pollGamepads);

new ResizeObserver(() => handle?.resize(hostElement.clientWidth, hostElement.clientHeight)).observe(hostElement);
restartElement.addEventListener('click', start);
skinElement.addEventListener('change', start);
intensityElement.addEventListener('change', start);
start();
