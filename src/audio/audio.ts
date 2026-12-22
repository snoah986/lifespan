/**
 * Sound (B-S-01): a tiny synthesised SFX player and procedural era music, so the game needs no downloaded assets or
 * licences. Every cue and every music bed is built in code with Web Audio (oscillators and short noise buffers);
 * there are no audio files and no network.
 * Settings live in localStorage and are shared by the start-page and in-game Settings screens.
 */
import { useCallback, useEffect, useState } from 'react';

export type SfxName =
  | 'card'
  | 'choice'
  | 'moneyIn'
  | 'moneyOut'
  | 'death'
  | 'correct'
  | 'wrong'
  | 'tick'
  | 'commit'
  | 'win'
  | 'lose'
  | 'start'
  | 'pause'
  | 'notify'
  | 'coin'
  | 'pageTurn'
  | 'warning'
  | 'unlock';

export interface SfxSpec {
  /** Semitone offsets from A4 (440 Hz). */
  notes: number[];
  /** Length of one note in milliseconds. */
  ms: number;
  wave: OscillatorType;
  /** Human name shown in the sound sheet. */
  label: string;
  /** Optional noise layer (0–1, relative to the tone level); generated in code, never sampled from a file. */
  noise?: number;
  /** Overall level multiplier; defaults to 1. */
  gain?: number;
  /** Onset spacing between notes as a fraction of `ms`; defaults to 0.6. */
  step?: number;
  /** Attack time in seconds; defaults to 0.015. */
  attack?: number;
  /** Optional starting pitch (semitone offset) for a short slide into the first note. */
  slideFrom?: number;
}

export interface AudioSettings {
  muted: boolean;
  volume: number;
}

const KEY = 'lifespan-audio-settings';
const DEFAULTS: AudioSettings = { muted: false, volume: 0.5 };

export function clampVolume(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, Math.round(v * 100) / 100)) : 0.5;
}

export function readAudioSettings(): AudioSettings {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const p = JSON.parse(raw) as Partial<AudioSettings>;
    return { muted: p.muted === true, volume: p.volume === undefined ? 0.5 : clampVolume(Number(p.volume)) };
  } catch {
    return { ...DEFAULTS };
  }
}

const listeners = new Set<(s: AudioSettings) => void>();
export function writeAudioSettings(s: AudioSettings): void {
  const clean = { muted: s.muted, volume: clampVolume(s.volume) };
  try {
    localStorage.setItem(KEY, JSON.stringify(clean));
  } catch {
    // storage unavailable: the setting still applies for this session
  }
  for (const l of listeners) l(clean);
}

export function useAudioSettings(): [AudioSettings, (s: AudioSettings) => void] {
  const [s, set] = useState(readAudioSettings);
  useEffect(() => {
    listeners.add(set);
    return () => void listeners.delete(set);
  }, []);
  return [s, writeAudioSettings];
}

/**
 * Semitone offsets from A4 (440 Hz) for each effect; pure so the sound palette is testable.
 * The first five cues keep the exact notes, length and wave they had before the palette was widened.
 */
export const SFX_NOTES: Record<SfxName, SfxSpec> = {
  card: { notes: [0, 4], ms: 180, wave: 'triangle', label: 'Card' },
  choice: { notes: [7], ms: 120, wave: 'sine', label: 'Choice' },
  moneyIn: { notes: [4, 7, 12], ms: 220, wave: 'sine', label: 'Money in' },
  moneyOut: { notes: [-5, -9], ms: 220, wave: 'triangle', label: 'Money out' },
  death: { notes: [-12, -17, -24], ms: 700, wave: 'sine', label: 'Death' },
  correct: { notes: [0, 4, 7], ms: 160, wave: 'sine', label: 'Correct', step: 0.45 },
  wrong: { notes: [-2, -5], ms: 200, wave: 'triangle', label: 'Wrong', step: 0.5, noise: 0.08 },
  tick: { notes: [12], ms: 45, wave: 'square', label: 'Tick', gain: 0.35, attack: 0.004 },
  commit: { notes: [0, 7, 12], ms: 140, wave: 'triangle', label: 'Commit', step: 0.35 },
  win: { notes: [0, 4, 7, 12, 16], ms: 160, wave: 'triangle', label: 'Win', step: 0.45 },
  lose: { notes: [0, -5, -8, -12], ms: 260, wave: 'sine', label: 'Lose', step: 0.7 },
  start: { notes: [7, 12], ms: 180, wave: 'sine', label: 'Start', step: 0.5 },
  pause: { notes: [4, 0], ms: 160, wave: 'sine', label: 'Pause', step: 0.4 },
  notify: { notes: [9, 12], ms: 150, wave: 'sine', label: 'Notify', step: 0.7 },
  coin: { notes: [12, 17], ms: 130, wave: 'square', label: 'Coin', gain: 0.4, step: 0.3 },
  pageTurn: { notes: [-7, -2], ms: 110, wave: 'triangle', label: 'Page turn', gain: 0.6, attack: 0.02, noise: 0.22 },
  warning: { notes: [-5, -5, -5], ms: 140, wave: 'sawtooth', label: 'Warning', gain: 0.35, step: 0.75 },
  unlock: { notes: [-12, 0, 7], ms: 130, wave: 'triangle', label: 'Unlock', step: 0.28 },
};

/** Every cue name in the order shown by the sound sheet; the original five stay first. */
export const SFX_NAMES: readonly SfxName[] = [
  'card',
  'choice',
  'moneyIn',
  'moneyOut',
  'death',
  'correct',
  'wrong',
  'tick',
  'commit',
  'win',
  'lose',
  'start',
  'pause',
  'notify',
  'coin',
  'pageTurn',
  'warning',
  'unlock',
];

export function isSfxName(value: string): value is SfxName {
  return (SFX_NAMES as readonly string[]).includes(value);
}

/** Triangle and sine keep their original level; square and sawtooth are cut down so they sit under reading. */
const WAVE_GAIN: Record<OscillatorType, number> = {
  sine: 1,
  triangle: 1,
  square: 0.45,
  sawtooth: 0.5,
  custom: 1,
};

/**
 * One pentatonic bed per era band; low enough to sit under reading. The band edges are fixed by the
 * original music bed (before 1970, 1970s, 1980s, 1990s, 2000s onward), and the richer profile below
 * selects its notes from this scale.
 */
export function eraMusicNotes(year: number): number[] {
  if (year < 1970) return [0, 3, 7, 10];
  if (year < 1990) return [0, 2, 5, 7];
  if (year < 2010) return [-3, 0, 4, 7];
  return [-5, 0, 2, 7];
}

export type EraId =
  | 'dance_hall'
  | 'beat_group'
  | 'glitter_pop'
  | 'synth_pop'
  | 'club_night'
  | 'digital_pop'
  | 'streaming_pop'
  | 'future_drift';

export type MusicTexture = 'brass' | 'pluck' | 'pulse' | 'synth' | 'club' | 'digital' | 'haze' | 'drift';

export interface EraMusicProfile {
  readonly id: EraId;
  readonly label: string;
  readonly eraLabel: string;
  /** Tempo in quarter-note beats per minute. */
  readonly bpm: number;
  readonly wave: OscillatorType;
  readonly texture: MusicTexture;
  /** Eight eighth-note steps; each value is a degree into `eraMusicNotes(year)`, or null for a rest. */
  readonly leadPattern: readonly (number | null)[];
  /** Eight eighth-note steps; each value is a bass semitone offset from A4, or null for a rest. */
  readonly bassPattern: readonly (number | null)[];
  /** A quiet generated noise tick on every second step. */
  readonly noiseHat: boolean;
  /** Delay of the off-beat eighth note as a fraction of the step; 0 is straight. */
  readonly swing: number;
}

const DANCE_HALL: EraMusicProfile = {
  id: 'dance_hall',
  label: 'Dance hall band',
  eraLabel: '1950s',
  bpm: 96,
  wave: 'triangle',
  texture: 'brass',
  leadPattern: [0, 2, 4, 2, 5, 4, 2, null],
  bassPattern: [0, null, 7, null, 5, null, 7, null],
  noiseHat: false,
  swing: 0.12,
};

const BEAT_GROUP: EraMusicProfile = {
  id: 'beat_group',
  label: 'Beat group',
  eraLabel: '1960s',
  bpm: 112,
  wave: 'triangle',
  texture: 'pluck',
  leadPattern: [0, 1, 2, 3, 2, 1, 0, null],
  bassPattern: [0, null, 7, null, 5, null, 7, null],
  noiseHat: false,
  swing: 0,
};

const GLITTER_POP: EraMusicProfile = {
  id: 'glitter_pop',
  label: 'Glitter pop',
  eraLabel: '1970s',
  bpm: 108,
  wave: 'square',
  texture: 'pulse',
  leadPattern: [4, 2, 4, 5, 4, 2, 0, null],
  bassPattern: [0, null, 0, null, 5, null, 7, null],
  noiseHat: false,
  swing: 0,
};

const SYNTH_POP: EraMusicProfile = {
  id: 'synth_pop',
  label: 'Synth pop',
  eraLabel: '1980s',
  bpm: 104,
  wave: 'sawtooth',
  texture: 'synth',
  leadPattern: [0, 2, 4, null, 5, 4, 2, null],
  bassPattern: [0, null, 7, null, -5, null, 7, null],
  noiseHat: true,
  swing: 0,
};

const CLUB_NIGHT: EraMusicProfile = {
  id: 'club_night',
  label: 'Club night',
  eraLabel: '1990s',
  bpm: 124,
  wave: 'square',
  texture: 'club',
  leadPattern: [2, 2, 4, 2, 5, 4, 2, 0],
  bassPattern: [0, 0, 7, 0, 5, 5, 7, 7],
  noiseHat: true,
  swing: 0,
};

const DIGITAL_POP: EraMusicProfile = {
  id: 'digital_pop',
  label: 'Digital pop',
  eraLabel: '2000s',
  bpm: 116,
  wave: 'triangle',
  texture: 'digital',
  leadPattern: [0, 4, 2, 5, 4, 2, 0, null],
  bassPattern: [0, null, 7, null, 5, null, 7, null],
  noiseHat: true,
  swing: 0,
};

const STREAMING_POP: EraMusicProfile = {
  id: 'streaming_pop',
  label: 'Streaming pop',
  eraLabel: '2010s',
  bpm: 92,
  wave: 'sine',
  texture: 'haze',
  leadPattern: [0, null, 2, 4, null, 2, 5, null],
  bassPattern: [0, null, null, null, 7, null, null, null],
  noiseHat: false,
  swing: 0.08,
};

const FUTURE_DRIFT: EraMusicProfile = {
  id: 'future_drift',
  label: 'Future drift',
  eraLabel: '2020s',
  bpm: 84,
  wave: 'sine',
  texture: 'drift',
  leadPattern: [4, null, 2, null, 0, null, 2, null],
  bassPattern: [0, null, null, null, -5, null, null, null],
  noiseHat: false,
  swing: 0,
};

/** One representative year for each era bed, 1950s to 2020s; used by the sound sheet and tests. */
export const ERA_SAMPLE_YEARS: readonly number[] = [1955, 1965, 1975, 1985, 1995, 2005, 2018, 2030];

/** The music profile for a year, from the dance hall to the streaming era. */
export function eraMusicProfile(year: number): EraMusicProfile {
  if (year < 1960) return DANCE_HALL;
  if (year < 1970) return BEAT_GROUP;
  if (year < 1980) return GLITTER_POP;
  if (year < 1990) return SYNTH_POP;
  if (year < 2000) return CLUB_NIGHT;
  if (year < 2010) return DIGITAL_POP;
  if (year < 2026) return STREAMING_POP;
  return FUTURE_DRIFT;
}

/** One eighth-note step in milliseconds for the year's music bed. */
export function eraMusicStepMs(year: number): number {
  return Math.round(30000 / eraMusicProfile(year).bpm);
}

/** Length of one eight-step bar in milliseconds. */
export function eraMusicBarMs(year: number): number {
  return eraMusicStepMs(year) * eraMusicProfile(year).leadPattern.length;
}

/** The lead line in semitones relative to A4, with null for rests; pure and deterministic for a year. */
export function eraMusicPattern(year: number): (number | null)[] {
  const notes = eraMusicNotes(year);
  const profile = eraMusicProfile(year);
  return profile.leadPattern.map((degree) => {
    if (degree === null) return null;
    const note = notes[degree % notes.length];
    return note === undefined ? null : note - 12;
  });
}

export type EraRole = 'lead' | 'bass' | 'hat';

export interface EraMusicStep {
  readonly step: number;
  readonly role: EraRole;
  /** Offset from the start of the bar in milliseconds. */
  readonly atMs: number;
  /** How long the note rings, in milliseconds. */
  readonly durationMs: number;
  /** Semitone offset from A4 for lead and bass; null for the noise hat. */
  readonly semitone: number | null;
  /** Relative level 0–1. */
  readonly velocity: number;
}

/** One bar of the era bed, resolved to scheduled events. Pure so tests can inspect it. */
export function eraMusicBar(year: number): EraMusicStep[] {
  const profile = eraMusicProfile(year);
  const notes = eraMusicNotes(year);
  const stepMs = eraMusicStepMs(year);
  const steps: EraMusicStep[] = [];
  const offset = (index: number) => index * stepMs + (index % 2 === 1 ? stepMs * profile.swing : 0);

  profile.leadPattern.forEach((degree, index) => {
    if (degree === null) return;
    const note = notes[degree % notes.length];
    if (note === undefined) return;
    steps.push({
      step: index,
      role: 'lead',
      atMs: Math.round(offset(index)),
      durationMs: Math.round(stepMs * 1.5),
      semitone: note - 12,
      velocity: index % 4 === 0 ? 0.9 : 0.7,
    });
  });

  profile.bassPattern.forEach((offsetSemitone, index) => {
    if (offsetSemitone === null) return;
    steps.push({
      step: index,
      role: 'bass',
      atMs: Math.round(offset(index)),
      durationMs: Math.round(stepMs * 3),
      semitone: offsetSemitone - 24,
      velocity: 1,
    });
  });

  if (profile.noiseHat) {
    for (let index = 1; index < profile.leadPattern.length; index += 2) {
      steps.push({
        step: index,
        role: 'hat',
        atMs: Math.round(offset(index)),
        durationMs: 45,
        semitone: null,
        velocity: 0.6,
      });
    }
  }

  return steps.sort((a, b) => a.atMs - b.atMs || a.step - b.step);
}

/** Deterministic white noise in −1..1, generated in code for breath and page-turn layers. */
export function noiseSamples(length: number, seed = 0x5eed): Float32Array {
  const count = Math.max(0, Math.floor(length));
  const out = new Float32Array(count);
  let state = (seed >>> 0) || 1;
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out[i] = state / 2147483648 - 1;
  }
  return out;
}

function freq(semitone: number): number {
  return 440 * Math.pow(2, semitone / 12);
}

let ctx: AudioContext | undefined;
function context(): AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return undefined;
  try {
    ctx = new Ctor();
    return ctx;
  } catch {
    return undefined;
  }
}

type RegisterSource = (source: AudioScheduledSourceNode) => void;

function scheduleNoise(
  ac: AudioContext,
  start: number,
  lengthSec: number,
  level: number,
  filterType: BiquadFilterType,
  frequency: number,
  seed: number,
  register?: RegisterSource,
): void {
  const length = Math.max(1, Math.floor(ac.sampleRate * Math.max(0.005, lengthSec)));
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  buffer.getChannelData(0).set(noiseSamples(length, seed));
  const source = ac.createBufferSource();
  source.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = frequency;
  filter.Q.value = 0.7;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(level, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length / ac.sampleRate);
  source.connect(filter).connect(gain).connect(ac.destination);
  register?.(source);
  source.start(start);
  source.stop(start + length / ac.sampleRate + 0.02);
}

export function playSfx(name: SfxName): void {
  const settings = readAudioSettings();
  if (settings.muted || settings.volume <= 0) return;
  const ac = context();
  if (!ac) return;
  const spec = SFX_NOTES[name];
  if (!spec) return;
  try {
    if (ac.state === 'suspended') void ac.resume();
    const now = ac.currentTime;
    const step = spec.step ?? 0.6;
    const attack = spec.attack ?? 0.015;
    const level = 0.18 * settings.volume * (spec.gain ?? 1) * (WAVE_GAIN[spec.wave] ?? 1);
    const len = spec.ms / 1000;
    spec.notes.forEach((note, i) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = spec.wave;
      const start = now + len * i * step;
      if (spec.slideFrom !== undefined) {
        osc.frequency.setValueAtTime(freq(spec.slideFrom), start);
        osc.frequency.exponentialRampToValueAtTime(freq(note), start + Math.min(0.05, len * 0.3));
      } else {
        osc.frequency.value = freq(note);
      }
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level, start + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + len);
      osc.connect(gain).connect(ac.destination);
      osc.start(start);
      osc.stop(start + len + 0.02);
    });
    if (spec.noise && spec.noise > 0) {
      scheduleNoise(ac, now, Math.min(0.22, len), 0.18 * settings.volume * (spec.gain ?? 1) * spec.noise, 'bandpass', 1400, 0x5eed);
    }
  } catch {
    // audio is optional; never break play
  }
}

interface BedRuntime {
  readonly timer: number;
  readonly profileId: EraId;
  readonly nodes: Set<AudioScheduledSourceNode>;
}

let bed: BedRuntime | undefined;

function playEraBar(year: number, ac: AudioContext): void {
  const s = readAudioSettings();
  if (s.muted || s.volume <= 0) return;
  try {
    if (ac.state === 'suspended') void ac.resume();
    const now = ac.currentTime;
    const profile = eraMusicProfile(year);
    const notes = eraMusicNotes(year);
    const stepMs = eraMusicStepMs(year);
    const barSec = (stepMs * profile.leadPattern.length) / 1000;
    const register: RegisterSource = (source) => {
      bed?.nodes.add(source);
      source.onended = () => {
        bed?.nodes.delete(source);
      };
    };

    // A soft root pad under the bar keeps the old bed's quiet, steady character.
    const root = notes[0] ?? 0;
    const pad = ac.createOscillator();
    const padGain = ac.createGain();
    pad.type = 'sine';
    pad.frequency.value = freq(root - 24);
    padGain.gain.setValueAtTime(0, now);
    padGain.gain.linearRampToValueAtTime(0.035 * s.volume, now + 0.8);
    padGain.gain.exponentialRampToValueAtTime(0.0001, now + barSec + 0.9);
    pad.connect(padGain).connect(ac.destination);
    register(pad);
    pad.start(now);
    pad.stop(now + barSec + 0.9);

    for (const step of eraMusicBar(year)) {
      const start = now + step.atMs / 1000;
      if (step.role === 'hat') {
        scheduleNoise(ac, start, step.durationMs / 1000, 0.014 * s.volume, 'highpass', 5200, 0xbeef, register);
        continue;
      }
      if (step.semitone === null) continue;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = step.role === 'bass' ? 'triangle' : profile.wave;
      osc.frequency.value = freq(step.semitone);
      const len = step.durationMs / 1000;
      const waveGain = step.role === 'bass' ? 1 : (WAVE_GAIN[profile.wave] ?? 1);
      const level = (step.role === 'bass' ? 0.055 : 0.06) * s.volume * waveGain * step.velocity;
      const attack = step.role === 'bass' ? 0.04 : 0.02;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level, start + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + len);
      osc.connect(gain).connect(ac.destination);
      register(osc);
      osc.start(start);
      osc.stop(start + len + 0.03);
    }
  } catch {
    // audio is optional; never break play
  }
}

export function startMusicBed(year: number): void {
  stopMusicBed();
  const settings = readAudioSettings();
  if (settings.muted || settings.volume <= 0) return;
  const ac = context();
  if (!ac) return;
  const profile = eraMusicProfile(year);
  const barMs = Math.max(600, eraMusicBarMs(year));
  const runtime: BedRuntime = {
    timer: window.setInterval(() => playEraBar(year, ac), barMs),
    profileId: profile.id,
    nodes: new Set(),
  };
  bed = runtime;
  playEraBar(year, ac);
}

export function stopMusicBed(): void {
  const current = bed;
  bed = undefined;
  if (!current) return;
  if (typeof window !== 'undefined') window.clearInterval(current.timer);
  for (const node of current.nodes) {
    try {
      node.stop();
    } catch {
      // already finished
    }
  }
  current.nodes.clear();
}

/** Re-read a setting change into a running bed; a new era band swaps the bed over. */
export function syncMusicBed(year: number): void {
  const s = readAudioSettings();
  if (s.muted || s.volume <= 0) {
    stopMusicBed();
    return;
  }
  if (!bed || bed.profileId !== eraMusicProfile(year).id) startMusicBed(year);
}

export function useCallbackSfx(): (name: SfxName) => void {
  return useCallback((name: SfxName) => playSfx(name), []);
}
