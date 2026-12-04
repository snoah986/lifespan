/**
 * Preview host for Crisis Control.
 *
 * Translates keyboard and pointer events into the contract's normalised actions; the module never
 * listens to input devices itself.
 *
 * Run with:  npx vite src/minigames/crisis_control
 */
import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import crisisControl from './index';

const host = document.querySelector<HTMLDivElement>('#host');
const skinSelect = document.querySelector<HTMLSelectElement>('#skin');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');
if (!host || !skinSelect || !intensitySelect || !difficultyInput || !restartButton || !resultLine || !liveScore) {
  throw new Error('Crisis Control preview: markup is missing');
}

const hostElement = host;
const skinElement = skinSelect;
const intensityElement = intensitySelect;
const difficultyElement = difficultyInput;
const restartElement = restartButton;
const resultElement = resultLine;
const liveElement = liveScore;
let handle: MinigameHandle | null = null;

const JOB_FOR_SKIN: Record<string, string> = {
  crime_1950s: 'gangster',
  fame_1960s: 'actor',
  military_1970s: 'officer',
  executive_1980s: 'executive',
};

const LABEL_FOR_SKIN: Record<string, string> = {
  crime_1950s: 'Gangster',
  fame_1960s: 'Actor',
  military_1970s: 'Officer',
  executive_1980s: 'Executive',
};

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

function buildInput(): MinigameInput {
  const skinId = skinElement.value;
  const intensity = intensityElement.value as Intensity;
  const decade = /(19|20)[0-9]{2}/.exec(skinId)?.[0] ?? '1950';
  return MinigameInputSchema.parse({
    sessionId: `preview-${Date.now()}`,
    archetype: 'crisis_control',
    skin: {
      id: skinId,
      jobId: JOB_FOR_SKIN[skinId] ?? 'officer',
      label: LABEL_FOR_SKIN[skinId] ?? 'Officer',
      palette: `${decade}s`,
    },
    intensity,
    difficulty: Number(difficultyElement.value) / 100,
    year: Number(decade),
    city: 'london',
    attributes: {
      coordination: 14,
      stressTolerance: 14,
      charisma: 12,
      analytical: 13,
      resilience: 13,
    },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
}

function start(): void {
  handle?.destroy();
  hostElement.replaceChildren();
  resultElement.textContent = 'holding';
  liveElement.textContent = '0%';
  const input = buildInput();
  handle = crisisControl.mount(hostElement, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      const verdict = result.metrics.held ? 'held' : 'lost the room';
      const contained = result.metrics.contained ?? 0;
      const breaches = result.metrics.breaches ?? 0;
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · ${verdict} · ${contained} contained / ${breaches} breached`;
    },
    onAbandon: () => {
      resultElement.textContent = 'left the board';
    },
    onProgress: (progress) => {
      liveElement.textContent = `${Math.round(progress * 100)}%`;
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

new ResizeObserver(() => handle?.resize(hostElement.clientWidth, hostElement.clientHeight)).observe(hostElement);
restartElement.addEventListener('click', start);
skinElement.addEventListener('change', start);
intensityElement.addEventListener('change', start);
start();
