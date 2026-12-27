import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import marketTerminal from './index';

const host = document.querySelector<HTMLDivElement>('#host');
const skinSelect = document.querySelector<HTMLSelectElement>('#skin');
const dealSelect = document.querySelector<HTMLSelectElement>('#deal');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');
if (!host || !skinSelect || !dealSelect || !intensitySelect || !difficultyInput || !restartButton || !resultLine || !liveScore) {
  throw new Error('Market Terminal preview: markup is missing');
}

const hostElement = host;
const skinElement = skinSelect;
const dealElement = dealSelect;
const intensityElement = intensitySelect;
const difficultyElement = difficultyInput;
const restartElement = restartButton;
const resultElement = resultLine;
const liveElement = liveScore;
let handle: MinigameHandle | null = null;

const JOB_FOR_SKIN: Record<string, string> = {
  equities_desk_1980s: 'equity_trader',
  venture_deal_2010s: 'private_equity_scout',
  memecoin_desk_2020s: 'degen_trader',
};

const TARGET_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

function buildInput(): MinigameInput {
  const skinId = skinElement.value;
  const decade = /(19|20)[0-9]{2}/.exec(skinId)?.[0] ?? '1980';
  const deal = dealElement.value;
  const params = deal === 'trade' ? {} : { deal };
  return MinigameInputSchema.parse({
    sessionId: `preview-${Date.now()}`,
    archetype: 'market_terminal',
    skin: { id: skinId, jobId: JOB_FOR_SKIN[skinId] ?? 'equity_trader', label: skinId, palette: `${decade}s` },
    intensity: intensityElement.value as Intensity,
    difficulty: Number(difficultyElement.value) / 100,
    year: Number(decade),
    city: 'london',
    attributes: { analytical: 14, stressTolerance: 13, memory: 13, charisma: 13, coordination: 13 },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensityElement.value as Intensity],
    params,
  });
}

function start(): void {
  handle?.destroy();
  hostElement.replaceChildren();
  resultElement.textContent = 'riding';
  liveElement.textContent = '0%';
  const input = buildInput();
  handle = marketTerminal.mount(hostElement, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · ${result.metrics.returnPct ?? 0}%`;
    },
    onAbandon: () => { resultElement.textContent = 'left the floor'; },
    onProgress: (p) => { liveElement.textContent = `${Math.round(p * 100)}%`; },
  });
  handle.resize(hostElement.clientWidth, hostElement.clientHeight);
}

const KEYS: Record<string, MinigameAction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'confirm',
  ' ': 'confirm',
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
dealElement.addEventListener('change', start);
intensityElement.addEventListener('change', start);
start();
