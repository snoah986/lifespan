/**
 * Preview host for the Factory Conveyor.
 *
 * This file is the *host*: it translates real keyboard, pointer and gamepad state into the
 * module's normalised actions. The module itself never listens to input devices.
 *
 * Run with:  npx vite src/minigames/factory_conveyor
 */
import type {
  MinigameAction,
  MinigameInput,
  MinigameInstance,
  MinigameIntensity,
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

/** Small deterministic PRNG so the preview is reproducible (no Math.random). */
function seeded(initial: number): () => number {
  let a = initial >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let instance: MinigameInstance | null = null;
let shift = 0;

function sampleInput(): MinigameInput {
  const palette = eraElement.value;
  return {
    sessionId: 'factory-conveyor-preview',
    archetype: 'conveyor_rhythm',
    difficulty: Number(difficultyElement.value) / 100,
    intensity: intensityElement.value as MinigameIntensity,
    skin: { palette, region: 'uk' },
    visibleStats: { coordination: 14, stamina: 12, stressTolerance: 10 },
    year: Number.parseInt(palette, 10) || 1985,
  };
}

function startShift(): void {
  instance?.destroy();
  instance = null;
  shift += 1;
  resultElement.textContent = 'running…';
  liveElement.textContent = '0.00';

  instance = factoryConveyor.mount(hostElement, sampleInput(), {
    rng: seeded(0xc0ffee + shift),
    onScoreChange: (score) => {
      liveElement.textContent = score.toFixed(2);
    },
    onFinish: (result) => {
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · ${
        result.metrics.itemsSorted ?? 0
      } sorted · ${result.metrics.mistakes ?? 0} mistakes`;
    },
  });
}

/* ---------------------------------------------------------------- keyboard */

const KEY_ACTIONS: Record<string, MinigameAction> = {
  ArrowRight: 'accept',
  KeyD: 'accept',
  Enter: 'accept',
  Space: 'accept',
  ArrowLeft: 'reject',
  KeyA: 'reject',
  Backspace: 'reject',
  KeyX: 'pass',
  KeyS: 'pass',
  Escape: 'pause',
  KeyP: 'pause',
};

window.addEventListener('keydown', (event) => {
  const action = KEY_ACTIONS[event.code];
  if (!action || event.repeat) return;
  event.preventDefault();
  instance?.handleAction(action);
});

/* ----------------------------------------------------------------- pointer */

hostElement.addEventListener('pointerdown', (event) => {
  const rect = hostElement.getBoundingClientRect();
  instance?.handlePointer({
    type: 'down',
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
    button: event.button,
  });
});

/* ----------------------------------------------------------------- gamepad */

const GAMEPAD_BUTTONS: ReadonlyArray<readonly [number, MinigameAction]> = [
  [0, 'accept'], // A / cross
  [1, 'reject'], // B / circle
  [2, 'pass'], // X / square
  [12, 'pass'], // D-pad up
  [14, 'reject'], // D-pad left
  [15, 'accept'], // D-pad right
  [9, 'pause'], // Start
];

const padHeld = new Map<number, boolean>();

function pollGamepads(): void {
  const pads = navigator.getGamepads?.() ?? [];
  const pad = Array.from(pads).find((candidate) => candidate?.connected) ?? null;
  if (pad) {
    for (const [index, action] of GAMEPAD_BUTTONS) {
      const pressed = Boolean(pad.buttons[index]?.pressed);
      if (pressed && !padHeld.get(index)) instance?.handleAction(action);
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
