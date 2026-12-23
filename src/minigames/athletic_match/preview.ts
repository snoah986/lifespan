/**
 * Preview host for match play (athletic_match).
 *
 * The page owns all listeners and translates keyboard, gamepad and pointer input into normalised
 * actions; the module itself never listens to devices. Sport, event, skin, intensity, difficulty
 * and form build the input's params.
 *
 * Run with:  npx vite src/minigames/athletic_match --host 127.0.0.1 --port 5211 --strictPort
 */
import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import athleticMatch from './index';

function must<T extends HTMLElement>(id: string): T {
  const element = document.querySelector<T>(`#${id}`);
  if (!element) throw new Error(`Match play preview: missing #${id}`);
  return element;
}

const host = must<HTMLDivElement>('host');
const sportSelect = must<HTMLSelectElement>('sport');
const eventSelect = must<HTMLSelectElement>('event');
const skinSelect = must<HTMLSelectElement>('skin');
const intensitySelect = must<HTMLSelectElement>('intensity');
const difficultyInput = must<HTMLInputElement>('difficulty');
const difficultyValue = must<HTMLSpanElement>('difficultyValue');
const formInput = must<HTMLInputElement>('form');
const formValue = must<HTMLSpanElement>('formValue');
const restartButton = must<HTMLButtonElement>('restart');
const resultLine = must<HTMLSpanElement>('result');
const liveScore = must<HTMLSpanElement>('live');

const JOB_FOR_SKIN: Record<string, string> = {
  sprint_track_1950s: 'athlete',
  boxing_ring_1960s: 'boxer',
  field_event_1970s: 'athlete',
  distance_race_1980s: 'runner',
  sprint_meet_2000s: 'athlete',
  boxing_night_2020s: 'boxer',
};

const LABEL_FOR_SKIN: Record<string, string> = {
  sprint_track_1950s: 'Sprinter',
  boxing_ring_1960s: 'Boxer',
  field_event_1970s: 'Field athlete',
  distance_race_1980s: 'Distance runner',
  sprint_meet_2000s: 'Track sprinter',
  boxing_night_2020s: 'Boxing bout',
};

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

let handle: MinigameHandle | null = null;
let sessionCounter = 0;

function buildInput(): MinigameInput {
  const skinId = skinSelect.value;
  const intensity = intensitySelect.value as Intensity;
  const decade = /(19|20)[0-9]{2}/.exec(skinId)?.[0] ?? '1950';
  const palette = `${decade}s`;
  sessionCounter += 1;
  const sportId = sportSelect.value;
  const params: Record<string, unknown> = {
    sportId,
    event: eventSelect.value,
    form: Number(formInput.value),
  };
  return MinigameInputSchema.parse({
    sessionId: `preview-${sessionCounter}`,
    archetype: 'athletic_match',
    skin: { id: skinId, jobId: JOB_FOR_SKIN[skinId] ?? 'athlete', label: LABEL_FOR_SKIN[skinId] ?? 'Event', palette },
    intensity,
    difficulty: Number(difficultyInput.value) / 100,
    year: Number(decade),
    city: 'london',
    attributes: { fitness: 13, stamina: 13, coordination: 13, resilience: 13, strength: 13 },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensity],
    params,
  });
}

function start(): void {
  handle?.destroy();
  host.replaceChildren();
  resultLine.textContent = 'playing';
  liveScore.textContent = '0%';
  const input = buildInput();
  handle = athleticMatch.mount(host, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      const incidents = result.incidents.length ? ` · ${result.incidents.join(', ')}` : '';
      resultLine.textContent = `${result.score.toFixed(2)} · ${result.grade} · ${result.metrics.mark ?? result.metrics.scored ?? result.metrics.rounds ?? ''}${incidents}`;
    },
    onAbandon: () => {
      resultLine.textContent = 'left the match';
    },
    onProgress: (p) => {
      liveScore.textContent = `${Math.round(p * 100)}%`;
    },
  });
  handle.resize(host.clientWidth || 1280, host.clientHeight || 720);
  host.focus({ preventScroll: true });
}

/* ------------------------------------------------------------------ keyboard */

const KEY_ACTIONS: Record<string, MinigameAction> = {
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
  shift: 'alt',
  x: 'alt',
  escape: 'back',
  backspace: 'back',
  p: 'pause',
  '[': 'tab_prev',
  ']': 'tab_next',
};

function actionForKey(key: string): MinigameAction | null {
  return KEY_ACTIONS[key.toLowerCase()] ?? null;
}

function isFormField(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(target.tagName);
}

window.addEventListener('keydown', (event) => {
  if (isFormField(event.target)) return;
  const action = actionForKey(event.key);
  if (!action) return;
  event.preventDefault();
  if (event.repeat) return;
  handle?.handleAction(action, true);
});
window.addEventListener('keyup', (event) => {
  if (isFormField(event.target)) return;
  const action = actionForKey(event.key);
  if (!action) return;
  event.preventDefault();
  handle?.handleAction(action, false);
});

/* ------------------------------------------------------------------ pointer */

const sendPointer = (kind: 'move' | 'down' | 'up') => (event: PointerEvent) => {
  const rect = host.getBoundingClientRect();
  handle?.handlePointer({ x: event.clientX - rect.left, y: event.clientY - rect.top, kind });
};
host.addEventListener('pointermove', sendPointer('move'));
host.addEventListener('pointerdown', sendPointer('down'));
host.addEventListener('pointerup', sendPointer('up'));
host.addEventListener('pointercancel', sendPointer('up'));
host.addEventListener('pointerdown', () => host.focus({ preventScroll: true }));

/* ------------------------------------------------------------------ gamepad */

type PadState = Record<string, boolean>;
const padDown: PadState = {};
const PAD_BUTTONS: Array<{ index: number; action: MinigameAction }> = [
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

function sendPad(action: MinigameAction, pressed: boolean): void {
  handle?.handleAction(action, pressed);
}

function setPadAction(action: MinigameAction, on: boolean): void {
  if (Boolean(padDown[action]) === on) return;
  padDown[action] = on;
  sendPad(action, on);
}

function pollGamepad(): void {
  const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
  const pad = pads.find((candidate): candidate is Gamepad => candidate !== null);
  if (pad) {
    for (const { index, action } of PAD_BUTTONS) {
      if (index >= 12) continue; // directions come from stick + d-pad below
      setPadAction(action, Boolean(pad.buttons[index]?.pressed));
    }
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    setPadAction('left', Boolean(pad.buttons[14]?.pressed) || ax < -0.45);
    setPadAction('right', Boolean(pad.buttons[15]?.pressed) || ax > 0.45);
    setPadAction('up', Boolean(pad.buttons[12]?.pressed) || ay < -0.5);
    setPadAction('down', Boolean(pad.buttons[13]?.pressed) || ay > 0.5);
  }
  requestAnimationFrame(pollGamepad);
}
requestAnimationFrame(pollGamepad);

/* ------------------------------------------------------------------ UI */

function refreshLabels(): void {
  difficultyValue.textContent = difficultyInput.value;
  formValue.textContent = formInput.value;
}

difficultyInput.addEventListener('input', refreshLabels);
formInput.addEventListener('input', refreshLabels);
restartButton.addEventListener('click', start);
sportSelect.addEventListener('change', start);
eventSelect.addEventListener('change', start);
skinSelect.addEventListener('change', start);
intensitySelect.addEventListener('change', start);

new ResizeObserver(() => handle?.resize(host.clientWidth || 1280, host.clientHeight || 720)).observe(host);

refreshLabels();
start();
