/**
 * Preview host for Evidence Builder.
 *
 * Like the game's own MinigameHost, this file translates keyboard and pointer events into the
 * contract's normalised actions; the module never listens to input devices itself.
 *
 * Run with:  npx vite src/minigames/evidence_builder
 */
import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import evidenceBuilder from './index';

const host = document.querySelector<HTMLDivElement>('#host');
const skinSelect = document.querySelector<HTMLSelectElement>('#skin');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');
if (!host || !skinSelect || !intensitySelect || !difficultyInput || !restartButton || !resultLine || !liveScore) {
  throw new Error('Evidence Builder preview: markup is missing');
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
  office_ledgers_1950s: 'office_clerk',
  police_caseboard_1950s: 'detective',
  court_brief_1950s: 'barrister',
  newsroom_factcheck_1950s: 'journalist',
};

const LABEL_FOR_SKIN: Record<string, string> = {
  office_ledgers_1950s: 'Office clerk',
  police_caseboard_1950s: 'Detective',
  court_brief_1950s: 'Barrister',
  newsroom_factcheck_1950s: 'Reporter',
};

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

function buildInput(): MinigameInput {
  const skinId = skinElement.value;
  const intensity = intensityElement.value as Intensity;
  const decade = /(19|20)[0-9]{2}/.exec(skinId)?.[0] ?? '1950';
  const palette = `${decade}s`;
  return MinigameInputSchema.parse({
    sessionId: `preview-${Date.now()}`,
    archetype: 'evidence_builder',
    skin: {
      id: skinId,
      jobId: JOB_FOR_SKIN[skinId] ?? 'office_clerk',
      label: LABEL_FOR_SKIN[skinId] ?? 'Desk',
      palette,
    },
    intensity,
    difficulty: Number(difficultyElement.value) / 100,
    year: Number(decade),
    city: 'london',
    attributes: {
      analytical: 14,
      memory: 13,
      mathAptitude: 13,
      languageAptitude: 14,
      empathy: 13,
    },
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
  handle = evidenceBuilder.mount(hostElement, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · found ${result.metrics.contradictionsFound ?? 0}/${result.metrics.contradictionsExpected ?? 0} · evidence ${result.metrics.evidenceMarked ?? 0}`;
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

new ResizeObserver(() => handle?.resize(hostElement.clientWidth, hostElement.clientHeight)).observe(hostElement);
restartElement.addEventListener('click', start);
skinElement.addEventListener('change', start);
intensityElement.addEventListener('change', start);
start();
