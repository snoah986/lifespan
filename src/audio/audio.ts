/**
 * Sound (B-S-01): a tiny synthesised SFX player and era music bed, so the game needs no downloaded assets or licences.
 * Settings live in localStorage and are shared by the start-page and in-game Settings screens.
 */
import { useCallback, useEffect, useState } from 'react';

export type SfxName = 'card' | 'choice' | 'moneyIn' | 'moneyOut' | 'death';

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

/** Semitone offsets from A4 (440 Hz) for each effect; pure so the sound palette is testable. */
export const SFX_NOTES: Record<SfxName, { notes: number[]; ms: number; wave: OscillatorType }> = {
  card: { notes: [0, 4], ms: 180, wave: 'triangle' },
  choice: { notes: [7], ms: 120, wave: 'sine' },
  moneyIn: { notes: [4, 7, 12], ms: 220, wave: 'sine' },
  moneyOut: { notes: [-5, -9], ms: 220, wave: 'triangle' },
  death: { notes: [-12, -17, -24], ms: 700, wave: 'sine' },
};

/** One pentatonic bed per era band; low enough to sit under reading. */
export function eraMusicNotes(year: number): number[] {
  if (year < 1970) return [0, 3, 7, 10];
  if (year < 1990) return [0, 2, 5, 7];
  if (year < 2010) return [-3, 0, 4, 7];
  return [-5, 0, 2, 7];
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

export function playSfx(name: SfxName): void {
  const settings = readAudioSettings();
  if (settings.muted || settings.volume <= 0) return;
  const ac = context();
  if (!ac) return;
  const spec = SFX_NOTES[name];
  try {
    if (ac.state === 'suspended') void ac.resume();
    const now = ac.currentTime;
    spec.notes.forEach((note, i) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = spec.wave;
      osc.frequency.value = freq(note);
      const start = now + (spec.ms / 1000) * i * 0.6;
      const len = spec.ms / 1000;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.18 * settings.volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + len);
      osc.connect(gain).connect(ac.destination);
      osc.start(start);
      osc.stop(start + len + 0.02);
    });
  } catch {
    // audio is optional; never break play
  }
}

let bedTimer: number | undefined;
export function startMusicBed(year: number): void {
  stopMusicBed();
  const settings = readAudioSettings();
  if (settings.muted || settings.volume <= 0) return;
  const ac = context();
  if (!ac) return;
  const notes = eraMusicNotes(year);
  let step = 0;
  const play = () => {
    const s = readAudioSettings();
    if (s.muted || s.volume <= 0) return;
    try {
      if (ac.state === 'suspended') void ac.resume();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      const start = ac.currentTime;
      osc.type = 'sine';
      osc.frequency.value = freq(notes[step % notes.length]! - 24);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.045 * s.volume, start + 0.8);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 3.4);
      osc.connect(gain).connect(ac.destination);
      osc.start(start);
      osc.stop(start + 3.5);
      step += 1;
    } catch {
      // ignore
    }
  };
  play();
  bedTimer = window.setInterval(play, 3200);
}

export function stopMusicBed(): void {
  if (bedTimer !== undefined && typeof window !== 'undefined') window.clearInterval(bedTimer);
  bedTimer = undefined;
}

/** Re-read a setting change into a running bed. */
export function syncMusicBed(year: number): void {
  const s = readAudioSettings();
  if (s.muted || s.volume <= 0) stopMusicBed();
  else if (bedTimer === undefined) startMusicBed(year);
}

export function useCallbackSfx(): (name: SfxName) => void {
  return useCallback((name: SfxName) => playSfx(name), []);
}
