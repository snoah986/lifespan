import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import livePerformance from './index';

const host = document.querySelector<HTMLDivElement>('#host');
const skinSelect = document.querySelector<HTMLSelectElement>('#skin');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');
if (!host || !skinSelect || !intensitySelect || !difficultyInput || !restartButton || !resultLine || !liveScore) {
  throw new Error('Live Performance preview: markup is missing');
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
  concert_tour_1980s: 'musician',
  film_shoot_1960s: 'actor',
  championship_final_1980s: 'athlete',
  talk_show_2000s: 'host',
  election_debate_2010s: 'candidate',
};

const LABEL_FOR_SKIN: Record<string, string> = {
  concert_tour_1980s: 'Headliner',
  film_shoot_1960s: 'Lead actor',
  championship_final_1980s: 'Playmaker',
  talk_show_2000s: 'Host',
  election_debate_2010s: 'Candidate',
};

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

function buildInput(): MinigameInput {
  const skinId = skinElement.value;
  const intensity = intensityElement.value as Intensity;
  const decade = /(19|20)[0-9]{2}/.exec(skinId)?.[0] ?? '1980';
  const palette = `${decade}s`;
  return MinigameInputSchema.parse({
    sessionId: `preview-${Date.now()}`,
    archetype: 'live_performance',
    skin: {
      id: skinId,
      jobId: JOB_FOR_SKIN[skinId] ?? 'musician',
      label: LABEL_FOR_SKIN[skinId] ?? 'Performer',
      palette,
    },
    intensity,
    difficulty: Number(difficultyElement.value) / 100,
    year: Number(decade),
    city: 'london',
    attributes: {
      charisma: 15,
      coordination: 13,
      stamina: 14,
      stressTolerance: 13,
      publicSpeaking: 13,
      empathy: 12,
      memory: 12,
      analytical: 12,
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
  handle = livePerformance.mount(hostElement, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · crowd ${result.metrics.crowd ?? 0} · finale ${result.metrics.finale ?? 0}`;
    },
    onAbandon: () => {
      resultElement.textContent = 'left the stage';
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
  Escape: 'back',
  p: 'pause',
};

window.addEventListener('keydown', (event) => {
  const action = KEYS[event.key] ?? KEYS[event.key.toLowerCase()];
  if (!action) return;
  event.preventDefault();
  if (!event.repeat || action === 'pause') handle?.handleAction(action, true);
});
window.addEventListener('keyup', (event) => {
  const action = KEYS[event.key] ?? KEYS[event.key.toLowerCase()];
  if (!action || action === 'pause') return;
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
difficultyElement.addEventListener('change', start);
start();
