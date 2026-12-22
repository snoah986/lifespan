/**
 * Manual sound sheet for src/audio (not imported by the game). Lists every cue and era bed, plays them through the
 * same API the game uses, and mirrors the shared mute/volume settings.
 */
import {
  ERA_SAMPLE_YEARS,
  SFX_NAMES,
  SFX_NOTES,
  eraMusicNotes,
  eraMusicProfile,
  eraMusicStepMs,
  playSfx,
  readAudioSettings,
  startMusicBed,
  stopMusicBed,
  syncMusicBed,
  writeAudioSettings,
  type SfxName,
} from './audio';

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Sound sheet markup is missing ${selector}`);
  return element;
}

const cueGrid = required<HTMLElement>('#cue-grid');
const eraGrid = required<HTMLElement>('#era-grid');
const statusEl = required<HTMLElement>('#status');
const bedStatusEl = required<HTMLElement>('#bed-status');
const muteInput = required<HTMLInputElement>('#mute');
const volumeInput = required<HTMLInputElement>('#volume');
const volumeValue = required<HTMLElement>('#volume-value');
const supportEl = required<HTMLElement>('#support');
const cueNote = required<HTMLElement>('#cue-note');
const eraNote = required<HTMLElement>('#era-note');
const stopBedButton = required<HTMLButtonElement>('#stop-bed');

const cueButtons = new Map<SfxName, HTMLButtonElement>();
const eraButtons = new Map<number, HTMLButtonElement>();
let activeEra: number | undefined;

const hasWebAudio =
  typeof window !== 'undefined' &&
  ('AudioContext' in window || 'webkitAudioContext' in window);
supportEl.textContent = hasWebAudio ? 'Web Audio available in this browser' : 'Web Audio unavailable here: controls still update';

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function setBedStatus(text: string): void {
  bedStatusEl.textContent = text;
}

function paintBedStatus(): void {
  if (activeEra === undefined) {
    setBedStatus('Stopped');
    return;
  }
  const profile = eraMusicProfile(activeEra);
  const s = readAudioSettings();
  if (s.muted || s.volume <= 0) {
    setBedStatus(`${profile.eraLabel} · ${profile.label} · paused (${s.muted ? 'muted' : 'volume 0'})`);
    return;
  }
  setBedStatus(`${profile.eraLabel} · ${profile.label} · ${profile.bpm} bpm · ${eraMusicStepMs(activeEra)} ms steps`);
}

function paintSettings(): void {
  const s = readAudioSettings();
  muteInput.checked = s.muted;
  volumeInput.value = String(Math.round(s.volume * 100));
  volumeInput.disabled = s.muted;
  volumeValue.textContent = s.muted ? 'Muted' : `${Math.round(s.volume * 100)}%`;
  paintBedStatus();
}

function paintEraButtons(): void {
  for (const [year, button] of eraButtons) {
    const on = year === activeEra;
    button.classList.toggle('playing', on);
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

function playCue(name: SfxName): void {
  const spec = SFX_NOTES[name];
  for (const button of cueButtons.values()) button.classList.remove('playing');
  const button = cueButtons.get(name);
  if (button) {
    button.classList.add('playing');
    window.setTimeout(() => button.classList.remove('playing'), 450);
  }
  playSfx(name);
  setStatus(`${spec.label} — ${spec.notes.length} note${spec.notes.length === 1 ? '' : 's'} · ${spec.ms} ms · ${spec.wave}${spec.noise ? ' · noise layer' : ''}`);
}

function startBed(year: number): void {
  const profile = eraMusicProfile(year);
  activeEra = year;
  paintEraButtons();
  startMusicBed(year);
  paintBedStatus();
}

function stopBed(): void {
  stopMusicBed();
  activeEra = undefined;
  paintEraButtons();
  paintBedStatus();
}

SFX_NAMES.forEach((name) => {
  const spec = SFX_NOTES[name];
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cue';
  button.dataset.sfx = name;
  button.setAttribute('aria-pressed', 'false');
  const title = document.createElement('span');
  title.className = 'name';
  title.textContent = spec.label;
  const meta = document.createElement('span');
  meta.className = 'meta';
  meta.textContent = `${name} · ${spec.notes.length} note${spec.notes.length === 1 ? '' : 's'} · ${spec.ms} ms · ${spec.wave}`;
  button.append(title, meta);
  button.addEventListener('click', () => playCue(name));
  cueGrid.append(button);
  cueButtons.set(name, button);
});
cueNote.textContent = `${SFX_NAMES.length} cues · made in code`;

ERA_SAMPLE_YEARS.forEach((year) => {
  const profile = eraMusicProfile(year);
  const notes = eraMusicNotes(year);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'era';
  button.dataset.year = String(year);
  button.setAttribute('aria-pressed', 'false');
  const title = document.createElement('span');
  title.className = 'name';
  title.textContent = `${profile.eraLabel} · ${profile.label}`;
  const meta = document.createElement('span');
  meta.className = 'meta';
  meta.textContent = `${year} · ${profile.bpm} bpm · scale ${notes.join(' ')} · ${profile.texture}`;
  button.append(title, meta);
  button.addEventListener('click', () => startBed(year));
  eraGrid.append(button);
  eraButtons.set(year, button);
});
eraNote.textContent = `${ERA_SAMPLE_YEARS.length} beds · 1950s to 2020s`;

muteInput.addEventListener('change', () => {
  const current = readAudioSettings();
  writeAudioSettings({ ...current, muted: muteInput.checked });
  paintSettings();
  if (activeEra !== undefined) syncMusicBed(activeEra);
});

volumeInput.addEventListener('input', () => {
  const current = readAudioSettings();
  writeAudioSettings({ ...current, volume: Number(volumeInput.value) / 100 });
  paintSettings();
  if (activeEra !== undefined) syncMusicBed(activeEra);
});

stopBedButton.addEventListener('click', () => stopBed());

/** Gamepad navigation for the sound sheet: d-pad moves focus, A presses, B stops the bed. */
function setupGamepadNav(): void {
  const previous = new Map<number, boolean>();
  const edge = (pad: Gamepad, index: number): boolean => {
    const now = Boolean(pad.buttons[index]?.pressed);
    const was = previous.get(index) ?? false;
    previous.set(index, now);
    return now && !was;
  };
  const padList = (): HTMLElement[] => [
    ...Array.from(cueGrid.querySelectorAll<HTMLButtonElement>('button.cue')),
    ...Array.from(eraGrid.querySelectorAll<HTMLButtonElement>('button.era')),
    stopBedButton,
  ];
  const timer = window.setInterval(() => {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    let pad: Gamepad | null = null;
    for (const candidate of navigator.getGamepads()) {
      if (candidate && candidate.connected) {
        pad = candidate;
        break;
      }
    }
    if (!pad) return;
    const pressed = new Set<number>();
    for (const index of [0, 1, 12, 13, 14, 15]) {
      if (edge(pad, index)) pressed.add(index);
    }
    if (pressed.size === 0) return;
    const items = padList();
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    const move = (delta: number) => {
      const next = current < 0 ? (delta > 0 ? 0 : items.length - 1) : (current + delta + items.length) % items.length;
      items[next]?.focus();
    };
    if (pressed.has(14) || pressed.has(12)) move(-1);
    if (pressed.has(15) || pressed.has(13)) move(1);
    if (pressed.has(0)) items[current]?.click();
    if (pressed.has(1)) stopBed();
  }, 60);
  window.addEventListener('pagehide', () => window.clearInterval(timer));
}

setupGamepadNav();
paintSettings();
paintEraButtons();
