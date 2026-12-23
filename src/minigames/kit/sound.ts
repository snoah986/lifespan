/**
 * Kit sound — small code-made Web Audio sounds, a steady beat clock, and a sound board that reads
 * the game's existing mute and volume settings from `src/audio/audio.ts`.
 *
 * Everything is synthesised (oscillators and deterministic noise); there are no files and no
 * network. In a headless environment (no window or no AudioContext) every method is a safe no-op.
 * `pause()` suspends the audio context, so pausing the game really stops the sound.
 */
import { noiseSamples, readAudioSettings } from '../../audio/audio';

export type KitSound =
  | 'hit'
  | 'step'
  | 'engine'
  | 'crowd'
  | 'bell'
  | 'tick'
  | 'strings'
  | 'whistle'
  | 'pop'
  | 'thud'
  | 'swish'
  | 'coin'
  | 'sting'
  | 'boo'
  | 'click';

export const KIT_SOUND_NAMES: readonly KitSound[] = [
  'hit',
  'step',
  'engine',
  'crowd',
  'bell',
  'tick',
  'strings',
  'whistle',
  'pop',
  'thud',
  'swish',
  'coin',
  'sting',
  'boo',
  'click',
];

export interface SoundPlayOptions {
  /** Extra level 0..2 (default 1). */
  readonly volume?: number;
  /** Pitch multiplier (default 1). */
  readonly pitch?: number;
}

export interface SoundBoardOptions {
  /** Force headless silence (tests, previews of silent mode). */
  readonly headless?: boolean;
  /** Test hook: build the audio context from a stub. */
  readonly contextFactory?: () => AudioContext | null;
}

function freqOf(semitone: number): number {
  return 440 * Math.pow(2, semitone / 12);
}

function clampLevel(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

/* ------------------------------------------------------------------ beat clock */

/** A steady beat clock in simulated time. `update(dtSec)` reports beats and the phase 0..1. */
export class BeatClock {
  bpm: number;
  elapsedMs = 0;
  /** Number of beats started so far. */
  count = 0;

  constructor(bpm = 120) {
    this.bpm = Math.max(20, Math.min(300, Number.isFinite(bpm) ? bpm : 120));
  }

  get beatMs(): number {
    return 60000 / this.bpm;
  }

  reset(): void {
    this.elapsedMs = 0;
    this.count = 0;
  }

  /** Advance by dtSec and report the current beat index, phase and whether a beat just landed. */
  update(dtSec: number): { beat: number; phase: number; onBeat: boolean; count: number; beatMs: number } {
    const dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
    const beatMs = this.beatMs;
    const before = Math.floor(this.elapsedMs / beatMs + 1e-9);
    this.elapsedMs += dt * 1000;
    const after = Math.floor(this.elapsedMs / beatMs + 1e-9);
    const onBeat = after > before;
    if (onBeat) this.count += after - before;
    return {
      beat: after,
      phase: (this.elapsedMs % beatMs) / beatMs,
      onBeat,
      count: this.count,
      beatMs,
    };
  }
}

/* ------------------------------------------------------------------ sound board */

interface LoopVoice {
  gain: GainNode;
  filter?: BiquadFilterNode;
  osc?: OscillatorNode;
  source?: AudioBufferSourceNode;
}

export class SoundBoard {
  private readonly forcedHeadless: boolean;
  private readonly contextFactory: (() => AudioContext | null) | undefined;
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private paused = false;
  private disposed = false;
  private voicesCreated = 0;

  private engineVoice: LoopVoice | null = null;
  private crowdVoice: LoopVoice | null = null;
  private stringsVoice: LoopVoice | null = null;
  private engineLevel = 0;
  private crowdLevel = 0;
  private stringsOn = false;
  private stringsChord = 0;

  constructor(options: SoundBoardOptions = {}) {
    this.forcedHeadless = options.headless === true;
    this.contextFactory = options.contextFactory;
  }

  /** True when there is no usable audio context (Node tests, muted host, missing Web Audio). */
  get isSilent(): boolean {
    if (this.forcedHeadless || this.disposed) return true;
    if (this.contextFactory) return false;
    if (typeof window === 'undefined') return true;
    const w = window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown };
    return typeof (w.AudioContext ?? w.webkitAudioContext) !== 'function';
  }

  /** Voices scheduled so far; helps tests confirm that sound actually ran. */
  get voiceCount(): number {
    return this.voicesCreated;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  private level(): number {
    const settings = readAudioSettings();
    if (settings.muted || settings.volume <= 0) return 0;
    return settings.volume;
  }

  private ensure(): AudioContext | null {
    if (this.forcedHeadless || this.disposed) return null;
    if (this.ac) {
      const vol = this.level();
      if (this.master) {
        try {
          this.master.gain.value = vol;
        } catch {
          // stub node
        }
      }
      return vol > 0 ? this.ac : null;
    }
    let ac: AudioContext | null = null;
    try {
      if (this.contextFactory) ac = this.contextFactory();
      else if (typeof window !== 'undefined') {
        const w = window as unknown as {
          AudioContext?: typeof AudioContext;
          webkitAudioContext?: typeof AudioContext;
        };
        const Ctor = w.AudioContext ?? w.webkitAudioContext;
        if (Ctor) ac = new Ctor();
      }
    } catch {
      ac = null;
    }
    if (!ac) return null;
    this.ac = ac;
    try {
      const master = ac.createGain();
      master.gain.value = this.level();
      master.connect(ac.destination);
      this.master = master;
    } catch {
      this.master = null;
    }
    if (this.paused && typeof ac.suspend === 'function') {
      try {
        void ac.suspend();
      } catch {
        // ignore
      }
    }
    return this.master ? ac : null;
  }

  private destination(): AudioNode | null {
    return this.master;
  }

  private tone(
    ac: AudioContext,
    type: OscillatorType,
    f0: number,
    f1: number,
    startOffset: number,
    durationSec: number,
    level: number,
    attackSec = 0.008,
  ): void {
    const dest = this.destination();
    if (!dest) return;
    try {
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      const start = now + startOffset;
      osc.frequency.setValueAtTime(Math.max(20, f0), start);
      if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + durationSec);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level, start + Math.min(attackSec, durationSec * 0.5));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(start);
      osc.stop(start + durationSec + 0.03);
      this.voicesCreated += 1;
    } catch {
      // audio is optional
    }
  }

  private noiseBurst(
    ac: AudioContext,
    filterType: BiquadFilterType,
    filterFreq: number,
    startOffset: number,
    durationSec: number,
    level: number,
    seed: number,
    q = 0.8,
  ): void {
    const dest = this.destination();
    if (!dest) return;
    try {
      const now = ac.currentTime;
      const length = Math.max(1, Math.floor(ac.sampleRate * Math.max(0.01, durationSec)));
      const buffer = ac.createBuffer(1, length, ac.sampleRate);
      try {
        buffer.getChannelData(0).set(noiseSamples(length, seed));
      } catch {
        // stub buffer
      }
      const source = ac.createBufferSource();
      source.buffer = buffer;
      const filter = ac.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = filterFreq;
      filter.Q.value = q;
      const gain = ac.createGain();
      const start = now + startOffset;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      source.start(start);
      source.stop(start + durationSec + 0.02);
      this.voicesCreated += 1;
    } catch {
      // audio is optional
    }
  }

  /** Play one short code-made sound. Silent when muted, paused, disposed or headless. */
  play(name: KitSound, options: SoundPlayOptions = {}): void {
    if (this.paused) return;
    const ac = this.ensure();
    if (!ac) return;
    const volume = this.level() * Math.max(0, Math.min(2, options.volume ?? 1));
    if (volume <= 0) return;
    const pitch = Math.max(0.35, Math.min(3, options.pitch ?? 1));
    const v = 0.16 * volume;

    switch (name) {
      case 'hit':
        this.tone(ac, 'sine', 150 * pitch, 55 * pitch, 0, 0.12, v * 1.5);
        this.noiseBurst(ac, 'bandpass', 900 * pitch, 0, 0.09, v * 1.1, 0x11);
        break;
      case 'step':
        this.noiseBurst(ac, 'highpass', 1600 * pitch, 0, 0.035, v * 0.5, 0x21);
        this.tone(ac, 'sine', 105 * pitch, 70 * pitch, 0, 0.05, v * 0.7);
        break;
      case 'engine':
        this.setEngine(0.6);
        break;
      case 'crowd':
        this.setCrowd(0.8);
        break;
      case 'bell':
        this.tone(ac, 'sine', 660 * pitch, 660 * pitch, 0, 0.85, v);
        this.tone(ac, 'sine', 1320 * pitch, 1320 * pitch, 0, 0.6, v * 0.45);
        this.tone(ac, 'triangle', 1980 * pitch, 1975 * pitch, 0, 0.35, v * 0.2);
        break;
      case 'tick':
        this.tone(ac, 'square', 1180 * pitch, 1180 * pitch, 0, 0.028, v * 0.55, 0.003);
        break;
      case 'strings':
        this.setStrings(!this.stringsOn, this.stringsChord);
        break;
      case 'whistle':
        this.tone(ac, 'sine', 1750 * pitch, 2150 * pitch, 0, 0.26, v * 0.7, 0.015);
        this.tone(ac, 'sine', 1770 * pitch, 2170 * pitch, 0.02, 0.22, v * 0.35, 0.015);
        break;
      case 'pop':
        this.tone(ac, 'sine', 480 * pitch, 880 * pitch, 0, 0.06, v * 0.8, 0.004);
        break;
      case 'thud':
        this.tone(ac, 'sine', 95 * pitch, 38 * pitch, 0, 0.18, v * 1.5);
        this.noiseBurst(ac, 'lowpass', 320, 0, 0.1, v * 0.8, 0x31);
        break;
      case 'swish':
        this.noiseBurst(ac, 'bandpass', 2400 * pitch, 0, 0.13, v * 0.8, 0x41, 1.4);
        this.tone(ac, 'sine', 500 * pitch, 1400 * pitch, 0.01, 0.11, v * 0.25);
        break;
      case 'coin':
        this.tone(ac, 'square', 1318 * pitch, 1318 * pitch, 0, 0.06, v * 0.45, 0.003);
        this.tone(ac, 'square', 1760 * pitch, 1760 * pitch, 0.065, 0.11, v * 0.45, 0.003);
        break;
      case 'sting':
        [0, 4, 7, 12].forEach((semitone, index) => {
          this.tone(ac, 'triangle', 330 * pitch * freqOf(semitone) / freqOf(0), 330 * pitch * freqOf(semitone) / freqOf(0), index * 0.085, 0.16, v * 0.8);
        });
        break;
      case 'boo':
        this.tone(ac, 'sawtooth', 160 * pitch, 95 * pitch, 0, 0.45, v * 0.5);
        this.noiseBurst(ac, 'bandpass', 420, 0.02, 0.4, v * 0.4, 0x51, 0.6);
        break;
      case 'click':
        this.tone(ac, 'square', 820 * pitch, 820 * pitch, 0, 0.016, v * 0.4, 0.002);
        break;
    }
  }

  /* ---------------------------------------------------------------- loops */

  /** Engine loop: level 0..1 sets gain and pitch. Call every so often with the current speed. */
  setEngine(level: number, on = true): void {
    const lvl = on ? clampLevel(level) : 0;
    this.engineLevel = lvl;
    if (lvl <= 0) {
      this.stopEngine();
      return;
    }
    if (this.paused) return;
    const ac = this.ensure();
    if (!ac) return;
    const dest = this.destination();
    if (!dest) return;
    try {
      if (!this.engineVoice) {
        const osc = ac.createOscillator();
        const filter = ac.createBiquadFilter();
        const gain = ac.createGain();
        osc.type = 'sawtooth';
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        gain.gain.value = 0;
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        osc.start();
        this.engineVoice = { gain, filter, osc };
        this.voicesCreated += 1;
      }
      const vol = this.level();
      const now = ac.currentTime;
      const freq = 44 + lvl * 96;
      const voice = this.engineVoice;
      if (voice.osc) {
        voice.osc.frequency.setValueAtTime(freq, now);
      }
      if (voice.filter) voice.filter.frequency.setValueAtTime(320 + lvl * 520, now);
      voice.gain.gain.setValueAtTime(0.055 * lvl * vol, now);
    } catch {
      // ignore
    }
  }

  stopEngine(): void {
    const voice = this.engineVoice;
    this.engineVoice = null;
    if (!voice) return;
    try {
      voice.gain.gain.value = 0;
      if (voice.osc) voice.osc.stop();
      if (voice.source) voice.source.stop();
    } catch {
      // already stopped
    }
  }

  /** Crowd loop: 0 quiet, 0.4 murmur, 1 roar. Call whenever the mood changes. */
  setCrowd(level: number): void {
    const lvl = clampLevel(level);
    this.crowdLevel = lvl;
    if (lvl <= 0) {
      this.stopCrowd();
      return;
    }
    if (this.paused) return;
    const ac = this.ensure();
    if (!ac) return;
    const dest = this.destination();
    if (!dest) return;
    try {
      if (!this.crowdVoice) {
        const seconds = 2;
        const length = Math.max(1, Math.floor(ac.sampleRate * seconds));
        const buffer = ac.createBuffer(1, length, ac.sampleRate);
        try {
          buffer.getChannelData(0).set(noiseSamples(length, 0xc0ffee));
        } catch {
          // stub buffer
        }
        const source = ac.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const filter = ac.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 480;
        filter.Q.value = 0.6;
        const gain = ac.createGain();
        gain.gain.value = 0;
        source.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        source.start();
        this.crowdVoice = { gain, filter, source };
        this.voicesCreated += 1;
      }
      const vol = this.level();
      const now = ac.currentTime;
      const voice = this.crowdVoice;
      if (voice.filter) voice.filter.frequency.setValueAtTime(380 + lvl * 620, now);
      voice.gain.gain.setValueAtTime(0.03 * lvl * vol, now);
    } catch {
      // ignore
    }
  }

  stopCrowd(): void {
    const voice = this.crowdVoice;
    this.crowdVoice = null;
    if (!voice) return;
    try {
      voice.gain.gain.value = 0;
      if (voice.source) voice.source.stop();
    } catch {
      // already stopped
    }
  }

  /** Sustained string chord; off by default. `chord` transposes it in semitones. */
  setStrings(on: boolean, chord = 0): void {
    this.stringsOn = Boolean(on);
    this.stringsChord = Math.max(-12, Math.min(12, Number.isFinite(chord) ? chord : 0));
    if (!this.stringsOn) {
      this.stopStrings();
      return;
    }
    if (this.paused) return;
    const ac = this.ensure();
    if (!ac) return;
    const dest = this.destination();
    if (!dest) return;
    try {
      if (!this.stringsVoice) {
        const gain = ac.createGain();
        const filter = ac.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1100;
        gain.gain.value = 0;
        filter.connect(gain);
        gain.connect(dest);
        this.stringsVoice = { gain, filter };
      }
      const voice = this.stringsVoice;
      // three detuned oscillators for a soft string pad
      const base = 196 * Math.pow(2, this.stringsChord / 12);
      const now = ac.currentTime;
      const vol = this.level();
      for (const [i, ratio] of [1, 1.26, 1.5].entries()) {
        const osc = ac.createOscillator();
        osc.type = i === 1 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(base * ratio, now);
        try {
          osc.connect(voice.filter ?? voice.gain);
          osc.start();
        } catch {
          // ignore
        }
        this.voicesCreated += 1;
      }
      voice.gain.gain.setValueAtTime(0.028 * vol, now);
    } catch {
      // ignore
    }
  }

  stopStrings(): void {
    const voice = this.stringsVoice;
    this.stringsVoice = null;
    if (!voice) return;
    try {
      voice.gain.gain.value = 0;
    } catch {
      // ignore
    }
  }

  /* ---------------------------------------------------------------- pause / dispose */

  /** Pause: stops all sound by suspending the context and muting loops. */
  pause(): void {
    this.paused = true;
    if (this.ac && typeof this.ac.suspend === 'function') {
      try {
        const maybe = this.ac.suspend();
        if (maybe && typeof (maybe as Promise<void>).catch === 'function') (maybe as Promise<void>).catch(() => undefined);
      } catch {
        // ignore
      }
    }
  }

  /** Resume after a pause; restores the loops that were on. */
  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    if (this.ac && typeof this.ac.resume === 'function') {
      try {
        const maybe = this.ac.resume();
        if (maybe && typeof (maybe as Promise<void>).catch === 'function') (maybe as Promise<void>).catch(() => undefined);
      } catch {
        // ignore
      }
    }
    if (this.engineLevel > 0) this.setEngine(this.engineLevel, true);
    if (this.crowdLevel > 0) this.setCrowd(this.crowdLevel);
  }

  /** Stop loops and close the audio context. Safe to call more than once. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopEngine();
    this.stopCrowd();
    this.stopStrings();
    const ac = this.ac;
    this.ac = null;
    this.master = null;
    if (ac && typeof ac.close === 'function') {
      try {
        const maybe = ac.close();
        if (maybe && typeof (maybe as Promise<void>).catch === 'function') (maybe as Promise<void>).catch(() => undefined);
      } catch {
        // ignore
      }
    }
  }
}

/** Shortcut: play a one-shot without keeping a board (creates and disposes one). */
export function playSound(name: KitSound, options: SoundPlayOptions = {}): void {
  const board = new SoundBoard();
  board.play(name, options);
  // one-shots are scheduled on the shared context; disposing would cut them off, so only release loops.
  board.stopEngine();
  board.stopCrowd();
  board.stopStrings();
}
