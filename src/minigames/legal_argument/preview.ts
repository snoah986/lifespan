/**
 * Preview host for Legal Argument.
 *
 * Like the game's own MinigameHost, this file translates keyboard, pointer and gamepad input into
 * the contract's normalised actions; the module itself never listens to input devices.
 *
 * Run with:  npx vite src/minigames/legal_argument
 */
import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import legalArgument from './index';
import { computeLegalLayout } from './game';

const host = document.querySelector<HTMLDivElement>('#host');
const skinSelect = document.querySelector<HTMLSelectElement>('#skin');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');
if (!host || !skinSelect || !intensitySelect || !difficultyInput || !restartButton || !resultLine || !liveScore) {
  throw new Error('Legal Argument preview: markup is missing');
}

const hostElement = host;
const skinElement = skinSelect;
const intensityElement = intensitySelect;
const difficultyElement = difficultyInput;
const restartElement = restartButton;
const resultElement = resultLine;
const liveElement = liveScore;
let handle: MinigameHandle | null = null;
let runNumber = 0;

const SKIN_META: Record<string, { jobId: string; label: string }> = {
  magistrates_1950s: { jobId: 'solicitor', label: 'Duty solicitor' },
  legal_aid_1970s: { jobId: 'solicitor', label: 'Legal aid solicitor' },
  commercial_1980s: { jobId: 'barrister', label: 'Commercial counsel' },
  tribunal_2000s: { jobId: 'solicitor', label: 'Employment lawyer' },
  digital_2020s: { jobId: 'solicitor', label: 'Data lawyer' },
};

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

function buildInput(): MinigameInput {
  const skinId = skinElement.value;
  const meta = SKIN_META[skinId] ?? { jobId: 'solicitor', label: 'Solicitor' };
  const intensity = intensityElement.value as Intensity;
  const decade = /(19|20)[0-9]{2}/.exec(skinId)?.[0] ?? '1970';
  const palette = `${decade}s`;
  return MinigameInputSchema.parse({
    sessionId: `preview-${skinId}-${intensity}-${Math.round(Number(difficultyElement.value))}-${runNumber}`,
    archetype: 'legal_argument',
    skin: { id: skinId, jobId: meta.jobId, label: meta.label, palette },
    intensity,
    difficulty: Number(difficultyElement.value) / 100,
    year: Number(decade),
    city: 'london',
    attributes: { analytical: 14, publicSpeaking: 14, languageAptitude: 13 },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
}

const padPrev = new Set<number>();

function start(): void {
  runNumber += 1;
  padPrev.clear();
  handle?.destroy();
  hostElement.replaceChildren();
  resultElement.textContent = 'playing';
  liveElement.textContent = '0%';
  const input = buildInput();
  handle = legalArgument.mount(hostElement, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · both ${result.metrics.bothMatched ?? 0}/${result.metrics.roundsPlanned ?? 0} · missed ${result.metrics.missed ?? 0}`;
    },
    onAbandon: () => {
      resultElement.textContent = 'left the court';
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
  if (event.key === 'Tab') {
    event.preventDefault();
    if (!event.repeat) handle?.handleAction(event.shiftKey ? 'tab_prev' : 'tab_next', true);
    return;
  }
  const action = KEYS[event.key] ?? KEYS[event.key.toLowerCase()];
  if (!action) return;
  event.preventDefault();
  if (!event.repeat) handle?.handleAction(action, true);
});
window.addEventListener('keyup', (event) => {
  if (event.key === 'Tab') {
    event.preventDefault();
    handle?.handleAction(event.shiftKey ? 'tab_prev' : 'tab_next', false);
    return;
  }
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

/** Standard-mapping gamepad buttons, polled like the real host does. */
const PAD_MAP: Readonly<Record<number, MinigameAction>> = {
  0: 'confirm',
  1: 'back',
  2: 'alt',
  9: 'pause',
  12: 'up',
  13: 'down',
  14: 'left',
  15: 'right',
};

function pollGamepad(): void {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
  let pads: ArrayLike<Gamepad | null>;
  try {
    pads = navigator.getGamepads();
  } catch {
    return;
  }
  const pad = pads && pads[0];
  if (!pad) {
    padPrev.clear();
    return;
  }
  const buttons = pad.buttons ?? [];
  for (const key of Object.keys(PAD_MAP)) {
    const index = Number(key);
    const action = PAD_MAP[index];
    if (!action) continue;
    const pressed = Boolean(buttons[index]?.pressed);
    const was = padPrev.has(index);
    if (pressed === was) continue;
    if (pressed) {
      padPrev.add(index);
      handle?.handleAction(action, true);
    } else {
      padPrev.delete(index);
      handle?.handleAction(action, false);
    }
  }
}
window.setInterval(pollGamepad, 40);

interface PreviewHook {
  getHandle: () => MinigameHandle | null;
  layout: () => ReturnType<typeof computeLegalLayout>;
  status: () => { result: string; live: string };
}

(window as unknown as { __legalPreview?: PreviewHook }).__legalPreview = {
  getHandle: () => handle,
  layout: () => computeLegalLayout(hostElement.clientWidth, hostElement.clientHeight),
  status: () => ({ result: resultElement.textContent ?? '', live: liveElement.textContent ?? '' }),
};

new ResizeObserver(() => handle?.resize(hostElement.clientWidth, hostElement.clientHeight)).observe(hostElement);
restartElement.addEventListener('click', start);
skinElement.addEventListener('change', start);
intensityElement.addEventListener('change', start);
start();
