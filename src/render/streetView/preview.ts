/**
 * Standalone preview host for the London street view.
 *
 * The host translates keyboard, pointer and gamepad into StreetViewActions and feeds new
 * view-models in. The renderer itself never listens to input devices.
 *
 * Run with:  npx vite src/render/streetView
 */
import type {
  Era,
  Season,
  StreetViewAction,
  StreetViewHandle,
  StreetViewProps,
  Weather,
} from '../../contracts/render';
import { createRng } from '../../engine/rng';
import streetView, { DEFAULT_LOCATIONS } from './index';

const host = document.querySelector<HTMLDivElement>('#host');
const eraSelect = document.querySelector<HTMLSelectElement>('#era');
const citySelect = document.querySelector<HTMLSelectElement>('#city');
const seasonSelect = document.querySelector<HTMLSelectElement>('#season');
const weatherSelect = document.querySelector<HTMLSelectElement>('#weather');
const wealthInput = document.querySelector<HTMLInputElement>('#wealth');
const decayInput = document.querySelector<HTMLInputElement>('#decay');
const conditionInput = document.querySelector<HTMLInputElement>('#condition');
const curtainsInput = document.querySelector<HTMLInputElement>('#curtains');
const focusOutput = document.querySelector<HTMLElement>('#focus');
const selectedOutput = document.querySelector<HTMLElement>('#selected');

if (
  !host ||
  !eraSelect ||
  !citySelect ||
  !seasonSelect ||
  !weatherSelect ||
  !wealthInput ||
  !decayInput ||
  !conditionInput ||
  !curtainsInput ||
  !focusOutput ||
  !selectedOutput
) {
  throw new Error('Street view preview: markup is missing');
}

const hostElement: HTMLDivElement = host;
const eraElement: HTMLSelectElement = eraSelect;
const cityElement: HTMLSelectElement = citySelect;
const seasonElement: HTMLSelectElement = seasonSelect;
const weatherElement: HTMLSelectElement = weatherSelect;
const wealthElement: HTMLInputElement = wealthInput;
const decayElement: HTMLInputElement = decayInput;
const conditionElement: HTMLInputElement = conditionInput;
const curtainsElement: HTMLInputElement = curtainsInput;
const focusElement: HTMLElement = focusOutput;
const selectedElement: HTMLElement = selectedOutput;

let instance: StreetViewHandle | null = null;

/** Representative year per era, so shops and neon follow the chosen decade. */
const ERA_YEARS: Record<Era, number> = {
  '1940s': 1948,
  '1950s': 1955,
  '1960s': 1965,
  '1970s': 1975,
  '1980s': 1985,
  '1990s': 1995,
  '2000s': 2005,
  '2010s': 2015,
  '2020s': 2025,
  future: 2035,
};

function currentProps(): StreetViewProps {
  const curtains = curtainsElement.checked ? 'open' : 'closed';
  const era = eraElement.value as Era;
  const city = cityElement.value as StreetViewProps['neighbourhood']['city'];
  const names: Record<string, string> = {
    london: 'Shepherd’s Bush',
    new_york: 'Brooklyn',
    berlin: 'Kreuzberg',
  };
  return {
    era,
    season: seasonElement.value as Season,
    weather: weatherElement.value as Weather,
    year: ERA_YEARS[era] ?? 1974,
    neighbourhood: {
      name: names[city] ?? 'Shepherd’s Bush',
      wealth: Number(wealthElement.value) / 100,
      decay: Number(decayElement.value) / 100,
      city,
    },
    home: { locationId: 'home', condition: Number(conditionElement.value) / 100 },
    neighbours: [
      { locationId: 'neighbour_a', curtains, waving: curtains === 'open' },
      { locationId: 'neighbour_b', curtains: 'open', waving: false },
    ],
    locations: DEFAULT_LOCATIONS,
  };
}

function refresh(): void {
  instance?.update(currentProps());
}

function mount(): void {
  instance?.destroy();
  instance = streetView.mount(hostElement, currentProps(), {
    rng: createRng('street-view-preview', 'world'),
    onFocusChange: (location) => {
      focusElement.textContent = location ? location.name : '—';
    },
    onSelectLocation: (location) => {
      selectedElement.textContent = location.name;
    },
  });
}

/* ---------------------------------------------------------------- keyboard */

const KEY_ACTIONS: Record<string, StreetViewAction> = {
  ArrowRight: 'focus_next',
  ArrowLeft: 'focus_prev',
  Enter: 'select',
  Space: 'select',
  KeyD: 'pan_right',
  KeyA: 'pan_left',
};

window.addEventListener('keydown', (event) => {
  const action = KEY_ACTIONS[event.code];
  if (!action || event.repeat) return;
  event.preventDefault();
  instance?.handleAction(action, true);
});

/* ----------------------------------------------------------------- pointer */

hostElement.addEventListener('pointermove', (event) => {
  const rect = hostElement.getBoundingClientRect();
  instance?.handlePointer({
    kind: 'move',
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  });
});

hostElement.addEventListener('pointerdown', (event) => {
  const rect = hostElement.getBoundingClientRect();
  instance?.handlePointer({
    kind: 'down',
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  });
});

/* ----------------------------------------------------------------- gamepad */

const GAMEPAD_ACTIONS: ReadonlyArray<readonly [number, StreetViewAction]> = [
  [14, 'focus_prev'],
  [15, 'focus_next'],
  [0, 'select'],
  [4, 'pan_left'],
  [5, 'pan_right'],
];

const padHeld = new Map<number, boolean>();

function pollGamepads(): void {
  const pads = navigator.getGamepads?.() ?? [];
  const pad = Array.from(pads).find((candidate) => candidate?.connected) ?? null;
  if (pad) {
    for (const [index, action] of GAMEPAD_ACTIONS) {
      const pressed = Boolean(pad.buttons[index]?.pressed);
      if (pressed && !padHeld.get(index)) instance?.handleAction(action, true);
      padHeld.set(index, pressed);
    }
  }
  requestAnimationFrame(pollGamepads);
}

requestAnimationFrame(pollGamepads);

/* ---------------------------------------------------------------- controls */

eraElement.addEventListener('change', refresh);
cityElement.addEventListener('change', refresh);
seasonElement.addEventListener('change', refresh);
weatherElement.addEventListener('change', refresh);
wealthElement.addEventListener('input', refresh);
decayElement.addEventListener('input', refresh);
conditionElement.addEventListener('input', refresh);
curtainsElement.addEventListener('change', refresh);

mount();
