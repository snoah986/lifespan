/**
 * Preview host for Negotiation.
 *
 * Translates keyboard and pointer events into the contract's normalised actions; the module never
 * listens to input devices itself.
 *
 * Run with:  npx vite src/minigames/negotiation
 */
import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import negotiation from './index';

const host = document.querySelector<HTMLDivElement>('#host');
const skinSelect = document.querySelector<HTMLSelectElement>('#skin');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');
if (!host || !skinSelect || !intensitySelect || !difficultyInput || !restartButton || !resultLine || !liveScore) {
  throw new Error('Negotiation preview: markup is missing');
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
  classroom_1950s: 'teacher',
  union_1970s: 'docker',
  deal_1980s: 'estate_agent',
  diplomacy_1960s: 'diplomat',
};

const LABEL_FOR_SKIN: Record<string, string> = {
  classroom_1950s: 'Teacher',
  union_1970s: 'Docker',
  deal_1980s: 'Estate agent',
  diplomacy_1960s: 'Diplomat',
};

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

function buildInput(): MinigameInput {
  const skinId = skinElement.value;
  const intensity = intensityElement.value as Intensity;
  const decade = /(19|20)[0-9]{2}/.exec(skinId)?.[0] ?? '1950';
  return MinigameInputSchema.parse({
    sessionId: `preview-${Date.now()}`,
    archetype: 'negotiation',
    skin: {
      id: skinId,
      jobId: JOB_FOR_SKIN[skinId] ?? 'teacher',
      label: LABEL_FOR_SKIN[skinId] ?? 'Teacher',
      palette: `${decade}s`,
    },
    intensity,
    difficulty: Number(difficultyElement.value) / 100,
    year: Number(decade),
    city: 'london',
    attributes: {
      charisma: 14,
      empathy: 13,
      publicSpeaking: 14,
      intelligence: 12,
    },
    mastery: 3,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
}

function start(): void {
  handle?.destroy();
  hostElement.replaceChildren();
  resultElement.textContent = 'talking';
  liveElement.textContent = '0%';
  const input = buildInput();
  handle = negotiation.mount(hostElement, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      const verdict = result.metrics.accepted ? 'agreed' : 'no deal';
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · ${verdict} · package ${Math.round(
        (result.metrics.quality ?? 0) * 100,
      )}%`;
    },
    onAbandon: () => {
      resultElement.textContent = 'left the table';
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
  if (event.key === 'Tab') {
    event.preventDefault();
    if (!event.repeat) handle?.handleAction('tab_next', true);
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
    handle?.handleAction('tab_next', false);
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

new ResizeObserver(() => handle?.resize(hostElement.clientWidth, hostElement.clientHeight)).observe(hostElement);
restartElement.addEventListener('click', start);
skinElement.addEventListener('change', start);
intensityElement.addEventListener('change', start);
start();
