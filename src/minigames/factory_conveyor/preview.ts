/**
 * Preview host for the Factory Conveyor.
 *
 * This file is the *host*: it translates real keyboard, pointer and gamepad state into the
 * module's normalised actions. The module itself never listens to input devices.
 *
 * Run with:  npx vite src/minigames/factory_conveyor
 */
import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import factoryConveyor from './index';

const host = document.querySelector<HTMLDivElement>('#host');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const eraSelect = document.querySelector<HTMLSelectElement>('#era');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');

if (
  !host ||
  !intensitySelect ||
  !eraSelect ||
  !difficultyInput ||
  !restartButton ||
  !resultLine ||
  !liveScore
) {
  throw new Error('Factory Conveyor preview: markup is missing');
}

const hostElement = host;
const intensityElement = intensitySelect;
const eraElement = eraSelect;
const difficultyElement = difficultyInput;
const resultElement = resultLine;
const liveElement = liveScore;

let instance: MinigameHandle | null = null;
let shift = 0;

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

function sampleInput(): MinigameInput {
  const palette = eraElement.value;
  const intensity = intensityElement.value as Intensity;
  const year = Number.parseInt(palette, 10) || 1985;
  return MinigameInputSchema.parse({
    sessionId: 'factory-conveyor-preview',
    archetype: 'conveyor_rhythm',
    skin: { id: `conveyor_factory_${palette}`, jobId: 'factory_worker', label: 'Line operative', palette },
    intensity,
    difficulty: Number(difficultyElement.value) / 100,
    year: year + 5,
    city: 'london',
    attributes: { coordination: 14, stamina: 12, stressTolerance: 10 },
    targetDurationSec: TARGET_SECONDS[intensity],
  });
}

function startShift(): void {
  instance?.destroy();
  instance = null;
  shift += 1;
  resultElement.textContent = 'running…';
  liveElement.textContent = '0%';

  instance = factoryConveyor.mount(hostElement, sampleInput(), {
    rng: createRng(`preview-${shift}`, 'minigame'),
    onProgress: (progress) => {
      liveElement.textContent = `${Math.round(progress * 100)}%`;
    },
    onAbandon: () => {
      resultElement.textContent = 'walked off';
    },
    onFinish: (result) => {
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · ${
        result.metrics.itemsSorted ?? 0
      } sorted · ${result.metrics.mistakes ?? 0} mistakes`;
    },
  });
}

/* ---------------------------------------------------------------- keyboard */

// Same mapping as the game's host (src/ui/MinigameHost.tsx).
const KEY_ACTIONS: Record<string, MinigameAction> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Enter: 'confirm',
  Space: 'confirm',
  Escape: 'back',
  Backspace: 'back',
  ShiftLeft: 'alt',
  ShiftRight: 'alt',
  KeyX: 'alt',
  KeyP: 'pause',
};

window.addEventListener('keydown', (event) => {
  const action = KEY_ACTIONS[event.code];
  if (!action || event.repeat) return;
  event.preventDefault();
  instance?.handleAction(action, true);
});

window.addEventListener('keyup', (event) => {
  const action = KEY_ACTIONS[event.code];
  if (action) instance?.handleAction(action, false);
});

/* ----------------------------------------------------------------- pointer */

hostElement.addEventListener('pointerdown', (event) => {
  const rect = hostElement.getBoundingClientRect();
  instance?.handlePointer({
    kind: 'down',
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  });
});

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
      if (pressed !== Boolean(padHeld.get(index))) instance?.handleAction(action, pressed);
      padHeld.set(index, pressed);
    }
  }
  requestAnimationFrame(pollGamepads);
}

requestAnimationFrame(pollGamepads);

/* ----------------------------------------------------------------- controls */

restartButton.addEventListener('click', startShift);
intensityElement.addEventListener('change', startShift);
eraElement.addEventListener('change', startShift);
difficultyElement.addEventListener('change', startShift);

startShift();
