/**
 * Preview host for Code Puzzle.
 *
 * Translates keyboard, pointer and gamepad input into normalised actions; the module itself never
 * listens to input devices. A small read-only bridge (`window.__codePuzzlePreview`) exposes the
 * board a player sees so the scripted screenshot driver can play like a careful player.
 *
 * Run with:  npx vite src/minigames/code_puzzle
 */
import { createRng } from '../../engine/rng';
import {
  MinigameInputSchema,
  type Intensity,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
} from '../types';
import codePuzzle from './index';
import type { CodePreviewState } from './game';

const host = document.querySelector<HTMLDivElement>('#host');
const skinSelect = document.querySelector<HTMLSelectElement>('#skin');
const intensitySelect = document.querySelector<HTMLSelectElement>('#intensity');
const difficultyInput = document.querySelector<HTMLInputElement>('#difficulty');
const restartButton = document.querySelector<HTMLButtonElement>('#restart');
const resultLine = document.querySelector<HTMLSpanElement>('#result');
const liveScore = document.querySelector<HTMLSpanElement>('#live');
if (!host || !skinSelect || !intensitySelect || !difficultyInput || !restartButton || !resultLine || !liveScore) {
  throw new Error('Code Puzzle preview: markup is missing');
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

type PreviewHandle = MinigameHandle & { previewState?: () => CodePreviewState };

const JOB_FOR_SKIN: Record<string, string> = {
  punch_room_1950s: 'key_punch_operator',
  mainframe_terminal_1960s: 'computer_operator',
  micro_desk_1980s: 'programmer',
  office_pc_1990s: 'it_support',
  web_studio_2000s: 'web_developer',
  laptop_2020s: 'software_engineer',
};

const LABEL_FOR_SKIN: Record<string, string> = {
  punch_room_1950s: 'Card punch operator',
  mainframe_terminal_1960s: 'Mainframe operator',
  micro_desk_1980s: 'Home computer programmer',
  office_pc_1990s: 'Office IT support',
  web_studio_2000s: 'Web developer',
  laptop_2020s: 'Software engineer',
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
    archetype: 'code_puzzle',
    skin: {
      id: skinId,
      jobId: JOB_FOR_SKIN[skinId] ?? 'programmer',
      label: LABEL_FOR_SKIN[skinId] ?? 'Programmer',
      palette,
    },
    intensity,
    difficulty: Number(difficultyElement.value) / 100,
    year: Number(decade),
    city: 'london',
    attributes: { analytical: 13, memory: 13, resilience: 13, mathAptitude: 13 },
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
  handle = codePuzzle.mount(hostElement, input, {
    rng: createRng(`preview-${input.sessionId}`, 'minigame'),
    onFinish: (result) => {
      resultElement.textContent = `${result.score.toFixed(2)} · ${result.grade} · solved ${result.metrics.puzzlesSolved ?? 0}/${result.metrics.expectedPuzzles ?? 0} · runs ${result.metrics.testRuns ?? 0}`;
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
  p: 'pause',
  Escape: 'pause',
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

/* Host-side gamepad mapping: d-pad moves and picks, A runs, X skips, Start pauses. */
const PAD_ACTIONS: Array<{ index: number; action: MinigameAction }> = [
  { index: 12, action: 'up' },
  { index: 13, action: 'down' },
  { index: 14, action: 'left' },
  { index: 15, action: 'right' },
  { index: 0, action: 'confirm' },
  { index: 2, action: 'alt' },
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

/* Read-only bridge for the scripted QA driver: the same board a player reads on the canvas. */
interface PreviewBridge {
  state(): (CodePreviewState & { canvas: { left: number; top: number; width: number; height: number } | null }) | null;
  status(): { live: string; result: string };
}

(window as unknown as { __codePuzzlePreview?: PreviewBridge }).__codePuzzlePreview = {
  state: () => {
    const current = handle as PreviewHandle | null;
    const state = current?.previewState?.();
    if (!state) return null;
    const canvas = hostElement.querySelector('canvas');
    const rect = canvas ? canvas.getBoundingClientRect() : null;
    return {
      ...state,
      canvas: rect
        ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
        : null,
    };
  },
  status: () => ({
    live: liveElement.textContent ?? '',
    result: resultElement.textContent ?? '',
  }),
};

new ResizeObserver(() => handle?.resize(hostElement.clientWidth, hostElement.clientHeight)).observe(hostElement);
restartElement.addEventListener('click', start);
skinElement.addEventListener('change', start);
intensityElement.addEventListener('change', start);
start();
