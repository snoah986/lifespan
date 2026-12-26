/**
 * The band, made of numbers. It plays through the kit's sound board (one audio context, the game's own volume and mute,
 * silent when headless, stopped when paused) and adds instruments to it: a string, a bass, a kit, a choir of strangers.
 * Every tune is written by the seed; whatever you play fits the key, because the band only knows five notes of it.
 */
import { noiseSamples, readAudioSettings } from '../../audio/audio';
import { SoundBoard } from '../kit/sound';

const FIVE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21] as const; const MINOR = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22] as const;
const CHANGES = [[0, 9, 5, 7], [0, 5, 7, 5], [0, 7, 9, 5], [0, 5, 0, 7]] as const;
export type Kit = 'brushes' | 'rock' | 'machine';

export class Band {
  readonly board: SoundBoard;
  private ac: AudioContext | null = null; private out: GainNode | null = null; private noise: AudioBuffer | null = null;
  private readonly root: number; private readonly scale: readonly number[]; private readonly changes: readonly number[]; private readonly voice: OscillatorType; private readonly kit: Kit; private readonly fuzz: number;
  constructor(seed: number, year: number) {
    this.board = new SoundBoard(typeof window === 'undefined' ? {} : { contextFactory: () => this.open() });
    this.root = 164.8 * 2 ** ((seed % 7) / 12); this.scale = seed % 3 === 0 ? MINOR : FIVE; this.changes = CHANGES[seed % CHANGES.length]!;
    this.voice = year < 1960 ? 'triangle' : year < 1978 ? 'sawtooth' : year < 1992 ? 'square' : year < 2008 ? 'sawtooth' : 'square'; this.kit = year < 1962 ? 'brushes' : year > 1980 && year < 1992 ? 'machine' : year > 2008 ? 'machine' : 'rock'; this.fuzz = year < 1964 ? 900 : year < 1978 ? 1700 : 2400;
  }
  private open(): AudioContext | null {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }; const Ctor = w.AudioContext ?? w.webkitAudioContext; if (!Ctor) return null;
    try { const ac = new Ctor(); this.ac = ac; this.out = ac.createGain(); this.out.connect(ac.destination); return ac; } catch { return null; }
  }
  /** The context is the board's. If it is muted, so are we. */
  private ready(): { ac: AudioContext; out: GainNode } | null {
    if (this.board.isPaused || this.board.isSilent) return null; const { ac, out } = this; if (!ac || !out) return null;
    const s = readAudioSettings(); const v = s.muted ? 0 : s.volume; out.gain.value = v * v; return v > 0 ? { ac, out } : null;
  }
  private pluck(hz: number, secs: number, level: number, type: OscillatorType, cutoff: number, slide = 0, attack = 0.005): void {
    const r = this.ready(); if (!r) return; const { ac, out } = r; const t = ac.currentTime;
    try {
      const o = ac.createOscillator(); const f = ac.createBiquadFilter(); const g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(hz * (1 + slide), t); if (slide) o.frequency.exponentialRampToValueAtTime(hz, t + 0.09);
      f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(Math.max(180, cutoff * 0.3), t + secs);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + secs); o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + secs + 0.05);
    } catch { /* sound is a kindness, not a need */ }
  }
  private hiss(freq: number, secs: number, level: number, type: BiquadFilterType = 'highpass'): void {
    const r = this.ready(); if (!r) return; const { ac, out } = r; const t = ac.currentTime;
    try {
      if (!this.noise) { const n = ac.sampleRate; this.noise = ac.createBuffer(1, n, n); this.noise.getChannelData(0).set(noiseSamples(n, 0x7a11)); }
      const s = ac.createBufferSource(); s.buffer = this.noise; const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = ac.createGain(); g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0001, t + secs); s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + secs + 0.02);
    } catch { /* as above */ }
  }
  private hz(degree: number, octave = 0): number { const k = ((degree % 10) + 10) % 10; return this.root * 2 ** (this.scale[k]! / 12 + octave); }

  /** Your note. */
  note(degree: number, clean: boolean): void { const f = this.hz(degree, 1); this.pluck(f, clean ? 0.55 : 0.28, 0.13, this.voice, this.fuzz * (clean ? 1.6 : 0.8)); this.pluck(f * 2.003, 0.3, 0.035, 'triangle', 4200); }
  /** The one you did not mean. */
  clang(slot: number): void { this.pluck(this.root * (1.06 + slot * 0.13), 0.34, 0.12, 'sawtooth', 1500, 0.35); this.pluck(this.root * 1.41, 0.24, 0.07, 'square', 1200, -0.2); }
  chord(level = 1): void { for (const d of [0, 2, 3, 5]) this.pluck(this.hz(d, d > 2 ? 0 : 1), 1.7, 0.075 * level, this.voice, this.fuzz * 1.4); this.pluck(this.root / 2, 1.4, 0.2 * level, 'triangle', 500); this.kick(); this.hiss(5200, 1.1, 0.07 * level); }
  /** The room, singing it with you. */
  choir(degree: number, level: number): void { if (level <= 0) return; const f = this.hz(degree, 0); for (const d of [0.992, 1, 1.009, 2.004]) this.pluck(f * d, 0.62, 0.05 * level, 'sawtooth', 900, 0, 0.06); }
  clap(level = 1): void { this.hiss(1500, 0.09, 0.16 * level, 'bandpass'); this.hiss(2300, 0.05, 0.1 * level, 'bandpass'); }
  kick(): void { this.pluck(52, 0.22, 0.42, 'sine', 300, 1.6); }
  private snare(): void { if (this.kit === 'brushes') this.hiss(3200, 0.12, 0.05); else { this.hiss(1800, this.kit === 'machine' ? 0.22 : 0.14, 0.12, 'bandpass'); this.pluck(190, 0.1, 0.1, 'triangle', 900); } }
  /** One beat of the backing. */
  beat(n: number, full: boolean): void {
    const b = ((n % 4) + 4) % 4; const root = this.changes[Math.floor(n / 4) % 4]! - 12; if (b === 0 || (b === 2 && this.kit !== 'brushes')) this.kick(); if (b % 2 === 1) this.snare(); this.hiss(7600, 0.04, 0.035);
    if (full) { this.pluck(this.root * 2 ** ((root + (b === 3 ? 7 : 0)) / 12), 0.42, 0.24, 'triangle', 620); if (b === 0) for (const k of [0, 7, 12]) this.pluck(this.root * 2 ** ((root + 12 + k) / 12), 1.5, 0.022, 'sawtooth', 700, 0, 0.12); }
  }
  /** A low drum and nothing else. */
  drum(accent: boolean): void { this.pluck(accent ? 78 : 96, 0.3, accent ? 0.4 : 0.22, 'sine', 420, 0.5); this.hiss(500, 0.08, 0.06, 'lowpass'); }
  /** Laughter is noise with a rhythm to it. */
  laugh(level: number): void { for (let i = 0; i < 3; i++) this.hiss(700 + i * 260, 0.1 + i * 0.05, 0.05 * level, 'bandpass'); this.pluck(300, 0.12, 0.02 * level, 'sawtooth', 900, 0.4); }
  murmur(pitch: number): void { this.pluck(118 * pitch, 0.11, 0.075, 'sawtooth', 620, 0.12, 0.02); }
  pause(): void { this.board.pause(); }
  resume(): void { this.board.resume(); }
  dispose(): void { this.board.dispose(); this.ac = null; this.out = null; this.noise = null; }
}
