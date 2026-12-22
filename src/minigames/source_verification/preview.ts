/**
 * Preview host for Source Verification.
 *
 * Translates keyboard, pointer and gamepad input into normalised actions; the module itself never
 * listens to input devices.
 *
 * Run with:  npx vite src/minigames/source_verification
 */
import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import sourceVerification from './index';

const host = document.querySelector<HTMLDivElement>('#host');
const skinSelect = document.querySelector<HTMLSelectElement>('#skin');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');
if (!host || !skinSelect || !intensitySelect || !difficultyInput || !restartButton || !resultLine || !liveScore) {
  throw new Error('Source Verification preview: markup is missing');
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
  press_desk_1950s: 'journalist',
  police_records_1960s: 'police_clerk',
  archive_room_1970s: 'archivist',
  audit_office_1980s: 'auditor',
  archive_records_1990s: 'records_officer',
  compliance_desk_2020s: 'compliance_officer',
};

const LABEL_FOR_SKIN: Record<string, string> = {
  press_desk_1950s: 'Fact-checker',
  police_records_1960s: 'Records clerk',
  archive_room_1970s: 'Archivist',
  audit_office_1980s: 'Auditor',
  archive_records_1990s: 'Records officer',
  compliance_desk_2020s: 'Compliance officer',
};

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

function buildInput(): MinigameInput {
  const skinId = skinElement.value;
  const intensity = intensityElement.value as Intensity;
  const decade = /(19|20)[0-9]{2}/.exec(skinId)?.[0] ?? '1950';
  const palette = `${decade}s`;
  sessionCounter += 1;
  return MinigameInputSchema.parse({
    sessionId: `preview-${sessionCounter}`,
    archetype: 'source_verification',
    skin: {
      id: skinId,
      jobId: JOB_FOR_SKIN[skinId] ?? 'journalist',
      label: LABEL_FOR_SKIN[skinId] ?? 'Fact-checker',
      palette,
    },
    intensity,
    difficulty: Number(difficultyElement.value) / 100,
    year: Number(decade),
    city: 'london',
    attributes: { analytical: 13, memory: 13, stressTolerance: 13, resilience: 13, mathAptitude: 13 },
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
  handle = sourceVerification.mount(hostElement, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · filed ${result.metrics.filed ?? 0} · evidence ${result.metrics.evidence ?? 0} · verdicts ${result.metrics.accuracy ?? 0}`;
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
  Backspace: 'back',
  Escape: 'back',
  x: 'alt',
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

/* Host-side gamepad mapping: d-pad left/right move, A locks, B steps back, Start pauses. */
const PAD_ACTIONS: Array<{ index: number; action: MinigameAction }> = [
  { index: 14, action: 'left' },
  { index: 15, action: 'right' },
  { index: 0, action: 'confirm' },
  { index: 1, action: 'back' },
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
