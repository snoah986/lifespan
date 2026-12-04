/**
 * Browser UI for the shared minigame harness.
 *
 * The page never starts a real animation loop: it mounts one module under a `HarnessSession`, then
 * moves the session's manual clock with the step buttons. Switching game/skin/intensity/duration
 * rebuilds the input, so the same board can be compared across the whole catalogue.
 */
import type { Intensity, MinigameAction, MinigameResult } from '../types';
import {
  HARNESS_GAMES,
  HARNESS_INTENSITIES,
  TARGET_DURATIONS,
  buildHarnessInput,
  findHarnessGame,
  findHarnessSkin,
  type HarnessGame,
} from './catalog';
import { HarnessSession } from './session';
import { moduleLoader } from './registry';

function must<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Minigame harness: missing #${id}`);
  return element as T;
}

const elements = {
  game: must<HTMLSelectElement>('game'),
  skin: must<HTMLSelectElement>('skin'),
  intensity: must<HTMLSelectElement>('intensity'),
  duration: must<HTMLSelectElement>('duration'),
  difficulty: must<HTMLInputElement>('difficulty'),
  difficultyValue: must<HTMLSpanElement>('difficultyValue'),
  seed: must<HTMLInputElement>('seed'),
  start: must<HTMLButtonElement>('start'),
  reset: must<HTMLButtonElement>('reset'),
  pause: must<HTMLButtonElement>('pause'),
  step100: must<HTMLButtonElement>('step100'),
  step1000: must<HTMLButtonElement>('step1000'),
  step5000: must<HTMLButtonElement>('step5000'),
  advance10s: must<HTMLButtonElement>('advance10s'),
  auto: must<HTMLButtonElement>('auto'),
  host: must<HTMLDivElement>('host'),
  status: must<HTMLDivElement>('status'),
  moduleMeta: must<HTMLParagraphElement>('moduleMeta'),
  clock: must<HTMLParagraphElement>('clock'),
  progress: must<HTMLParagraphElement>('progress'),
  liveScore: must<HTMLParagraphElement>('liveScore'),
  liveMetrics: must<HTMLDivElement>('liveMetrics'),
  manualResult: must<HTMLPreElement>('manualResult'),
  autoResult: must<HTMLPreElement>('autoResult'),
  autoScore: must<HTMLSpanElement>('autoScore'),
  metrics: must<HTMLDivElement>('metrics'),
  incidents: must<HTMLDivElement>('incidents'),
};

let session: HarnessSession | null = null;
let note = 'Choose a game and mount a session.';

function currentGame(): HarnessGame {
  return findHarnessGame(elements.game.value) ?? HARNESS_GAMES[0]!;
}

function currentSkinId(): string {
  const game = currentGame();
  return elements.skin.value || game.skins[0]!.id;
}

function setNote(text: string): void {
  note = text;
  render();
}

function populateGames(): void {
  elements.game.replaceChildren(
    ...HARNESS_GAMES.map((game) => {
      const option = document.createElement('option');
      option.value = game.archetype;
      option.textContent = `${game.name} · ${game.archetype}`;
      return option;
    }),
  );
  elements.game.value = HARNESS_GAMES[0]!.archetype;
  populateSkins();
}

function populateSkins(): void {
  const game = currentGame();
  elements.skin.replaceChildren(
    ...game.skins.map((skin) => {
      const option = document.createElement('option');
      option.value = skin.id;
      option.textContent = `${skin.label} · ${skin.id}`;
      return option;
    }),
  );
  renderModule();
}

function renderModule(): void {
  const game = currentGame();
  const skin = findHarnessSkin(game, currentSkinId());
  elements.moduleMeta.textContent = `${game.name} (id ${game.moduleId} / ${game.archetype}) — ${game.blurb} Skin: ${skin.label}, ${skin.jobId}, ${skin.year}.`;
}

function difficulty(): number {
  return Number(elements.difficulty.value) / 100;
}

function selectedIntensity(): Intensity {
  const value = elements.intensity.value;
  return (HARNESS_INTENSITIES as readonly string[]).includes(value)
    ? (value as Intensity)
    : 'standard';
}

function selectedDuration(): number {
  const value = Number(elements.duration.value);
  return (TARGET_DURATIONS as readonly number[]).includes(value) ? value : 75;
}

function destroySession(): void {
  session?.destroy();
  session = null;
}

async function mount(): Promise<void> {
  const game = currentGame();
  const input = buildHarnessInput(game, currentSkinId(), {
    intensity: selectedIntensity(),
    difficulty: difficulty(),
    targetDurationSec: selectedDuration(),
  });

  destroySession();
  elements.host.replaceChildren();
  note = `Importing ${game.moduleId} with the manual clock installed…`;
  render();

  const next = new HarnessSession(moduleLoader(game.moduleId), input, {
    seed: elements.seed.value.trim() || input.sessionId,
    onUpdate: render,
  });
  session = next;
  try {
    await next.mount(elements.host);
    next.resize(elements.host.clientWidth || 960, elements.host.clientHeight || 540);
    note = `Mounted ${game.name}: ${input.skin.label}, ${input.intensity}, difficulty ${Math.round(
      input.difficulty * 100,
    )}%, ${input.targetDurationSec}s. sessionId ${input.sessionId}`;
    elements.host.focus({ preventScroll: true });
  } catch (error) {
    note = `Mount failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  render();
}

function formatResult(result: MinigameResult | null, label: string): string {
  if (!result) return 'not finished';
  return [
    `${label} score ${result.score.toFixed(3)} · ${result.grade}`,
    `completed ${result.completed} · auto ${result.autoResolved} · ${result.durationMs}ms`,
    result.incidents.length ? `incidents: ${result.incidents.join(', ')}` : 'incidents: —',
  ].join('\n');
}

function renderMetricTable(container: HTMLElement, metrics: Record<string, number> | null): void {
  if (!metrics || Object.keys(metrics).length === 0) {
    container.replaceChildren(Object.assign(document.createElement('p'), { textContent: '—' }));
    return;
  }
  const rows = Object.entries(metrics).map(([key, value]) => {
    const row = document.createElement('div');
    const name = document.createElement('span');
    name.textContent = key;
    const amount = document.createElement('span');
    amount.textContent = Number.isInteger(value) ? String(value) : value.toFixed(3);
    row.append(name, amount);
    return row;
  });
  container.replaceChildren(...rows);
}

function renderIncidents(result: MinigameResult | null): void {
  const incidents = result?.incidents ?? [];
  elements.incidents.textContent = incidents.length ? incidents.join(' · ') : '—';
}

function render(): void {
  elements.difficultyValue.textContent = String(Math.round(difficulty() * 100));
  elements.status.textContent = note;

  const snapshot = session?.snapshot;
  elements.clock.textContent = snapshot ? `${(snapshot.elapsedMs / 1000).toFixed(2)}s` : '0.00s';
  elements.progress.textContent = snapshot
    ? `progress ${(snapshot.progress * 100).toFixed(0)}% · ${snapshot.pendingFrames} queued frame${snapshot.pendingFrames === 1 ? '' : 's'}${snapshot.paused ? ' · paused' : ''}`
    : 'progress 0%';

  const manual = snapshot?.result ?? null;
  const auto = snapshot?.autoResult ?? null;
  elements.manualResult.textContent = formatResult(manual, 'manual');
  elements.autoResult.textContent = formatResult(auto, 'auto');
  elements.autoScore.textContent =
    manual && auto
      ? `(${auto.score.toFixed(3)} vs manual ${manual.score.toFixed(3)})`
      : auto
        ? `(${auto.score.toFixed(3)})`
        : '';
  elements.pause.textContent = snapshot?.paused ? 'Resume' : 'Pause';
  const debug = snapshot?.debug ?? null;
  elements.liveScore.textContent = debug
    ? `live score ${debug.score.toFixed(3)}${debug.status ? ` · ${debug.status}` : ''}`
    : '—';
  renderMetricTable(elements.liveMetrics, debug?.metrics ?? null);
  renderMetricTable(elements.metrics, (manual ?? auto)?.metrics ?? null);
  renderIncidents(manual ?? auto);
}

function togglePause(): void {
  if (!session) {
    setNote('Mount a session before pausing.');
    return;
  }
  if (session.snapshot.paused) {
    session.resume();
    setNote('Resumed.');
  } else {
    session.pause();
    setNote('Paused — the manual clock only moves when you step.');
  }
}

function stepBy(ms: number): void {
  if (!session) {
    setNote('Mount a session before stepping time.');
    return;
  }
  session.step(ms);
  const snapshot = session.snapshot;
  note = snapshot.finished
    ? `Finished after ${(snapshot.elapsedMs / 1000).toFixed(2)}s — see the manual result.`
    : `Stepped +${ms}ms; clock ${(snapshot.elapsedMs / 1000).toFixed(2)}s, ${snapshot.pendingFrames} frame(s) queued.`;
  render();
}

function advance(ms: number): void {
  if (!session) {
    setNote('Mount a session before advancing time.');
    return;
  }
  session.advance(ms, 100);
  const snapshot = session.snapshot;
  note = snapshot.finished
    ? `Finished during the ${ms / 1000}s advance — see the manual result.`
    : `Advanced ${ms / 1000}s in 100ms frames; clock ${(snapshot.elapsedMs / 1000).toFixed(2)}s.`;
  render();
}

async function runAuto(): Promise<void> {
  if (!session) {
    setNote('Mount a session before auto-resolving.');
    return;
  }
  const result = await session.autoResolve();
  note = result
    ? `Auto-resolve: ${result.score.toFixed(3)} (${result.grade}), capped at 0.700 by contract.`
    : 'Auto-resolve returned nothing.';
  render();
}

const KEY_MAP: Record<string, MinigameAction> = {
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
  x: 'alt',
};

function isFormField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(target.tagName);
}

function bindInput(): void {
  window.addEventListener('keydown', (event) => {
    if (isFormField(event.target)) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      if (session && !event.repeat) session.action(event.shiftKey ? 'tab_prev' : 'tab_next', true);
      return;
    }
    if (event.key.toLowerCase() === 'p' && !event.repeat) {
      event.preventDefault();
      togglePause();
      return;
    }
    const action = KEY_MAP[event.key] ?? KEY_MAP[event.key.toLowerCase()];
    if (!action || !session) return;
    event.preventDefault();
    if (!event.repeat) session.action(action, true);
  });
  window.addEventListener('keyup', (event) => {
    if (isFormField(event.target)) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      session?.action(event.shiftKey ? 'tab_prev' : 'tab_next', false);
      return;
    }
    const action = KEY_MAP[event.key] ?? KEY_MAP[event.key.toLowerCase()];
    if (!action || !session) return;
    event.preventDefault();
    session.action(action, false);
  });

  const sendPointer = (kind: 'move' | 'down' | 'up') => (event: PointerEvent) => {
    if (!session) return;
    const rect = elements.host.getBoundingClientRect();
    session.pointer(event.clientX - rect.left, event.clientY - rect.top, kind);
    if (kind === 'down') {
      note = `Pointer down at ${Math.round(event.clientX - rect.left)}, ${Math.round(
        event.clientY - rect.top,
      )}.`;
      render();
    }
  };
  elements.host.addEventListener('pointermove', sendPointer('move'));
  elements.host.addEventListener('pointerdown', sendPointer('down'));
  elements.host.addEventListener('pointerup', sendPointer('up'));
}

export function startHarness(): void {
  populateGames();
  bindInput();

  elements.game.addEventListener('change', () => {
    populateSkins();
    render();
  });
  elements.skin.addEventListener('change', render);
  elements.intensity.addEventListener('change', render);
  elements.duration.addEventListener('change', render);
  elements.difficulty.addEventListener('input', render);
  elements.seed.addEventListener('input', render);

  elements.start.addEventListener('click', () => void mount());
  elements.reset.addEventListener('click', () => {
    destroySession();
    elements.host.replaceChildren();
    setNote('Reset. The stage is clear and the manual clock is removed.');
  });
  elements.pause.addEventListener('click', togglePause);
  elements.step100.addEventListener('click', () => stepBy(100));
  elements.step1000.addEventListener('click', () => stepBy(1000));
  elements.step5000.addEventListener('click', () => stepBy(5000));
  elements.advance10s.addEventListener('click', () => advance(10_000));
  elements.auto.addEventListener('click', () => void runAuto());

  render();
}
