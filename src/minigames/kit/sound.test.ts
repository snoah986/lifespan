import { afterEach, describe, expect, it } from 'vitest';
import { BeatClock, KIT_SOUND_NAMES, SoundBoard } from './sound';

interface FakeAudio {
  readonly ac: AudioContext;
  readonly counts: { oscillators: number; gains: number; buffers: number; sources: number; filters: number; suspended: number; resumed: number; closed: number };
}

function fakeAudio(): FakeAudio {
  const counts = { oscillators: 0, gains: 0, buffers: 0, sources: 0, filters: 0, suspended: 0, resumed: 0, closed: 0 };
  const param = () => ({ value: 0, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined });
  const ac = {
    currentTime: 0,
    sampleRate: 44100,
    state: 'running',
    destination: { connect: () => undefined },
    createGain: () => {
      counts.gains += 1;
      return { gain: param(), connect: () => undefined };
    },
    createOscillator: () => {
      counts.oscillators += 1;
      return { type: 'sine', frequency: param(), connect: () => undefined, start: () => undefined, stop: () => undefined };
    },
    createBiquadFilter: () => {
      counts.filters += 1;
      return { type: 'lowpass', frequency: param(), Q: param(), connect: () => undefined };
    },
    createBuffer: (_channels: number, length: number) => {
      counts.buffers += 1;
      return { getChannelData: () => new Float32Array(length) };
    },
    createBufferSource: () => {
      counts.sources += 1;
      return { buffer: null, loop: false, connect: () => undefined, start: () => undefined, stop: () => undefined };
    },
    suspend: () => {
      counts.suspended += 1;
      return Promise.resolve();
    },
    resume: () => {
      counts.resumed += 1;
      return Promise.resolve();
    },
    close: () => {
      counts.closed += 1;
      return Promise.resolve();
    },
  };
  return { ac: ac as unknown as AudioContext, counts };
}

const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

afterEach(() => {
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else delete (globalThis as Record<string, unknown>).localStorage;
});

describe('beat clock', () => {
  it('counts beats and reports phase', () => {
    const clock = new BeatClock(120);
    expect(clock.beatMs).toBe(500);
    let info = clock.update(0.25);
    expect(info.beat).toBe(0);
    expect(info.phase).toBeCloseTo(0.5, 5);
    expect(info.onBeat).toBe(false);
    info = clock.update(0.25);
    expect(info.beat).toBe(1);
    expect(info.onBeat).toBe(true);
    expect(info.count).toBe(1);
    info = clock.update(1.0);
    expect(info.beat).toBe(3);
    expect(info.count).toBe(3);
    clock.reset();
    expect(clock.elapsedMs).toBe(0);
    expect(clock.count).toBe(0);
  });

  it('scales with tempo and clamps extreme bpms', () => {
    expect(new BeatClock(60).beatMs).toBe(1000);
    expect(new BeatClock(5).bpm).toBe(20);
    expect(new BeatClock(999).bpm).toBe(300);
  });
});

describe('sound board', () => {
  it('is silent and never throws in a headless environment', () => {
    const board = new SoundBoard({ headless: true });
    expect(board.isSilent).toBe(true);
    expect(() => {
      for (const name of KIT_SOUND_NAMES) board.play(name);
      board.setEngine(0.8);
      board.setCrowd(0.6);
      board.setStrings(true, 2);
      board.pause();
      board.resume();
      board.dispose();
      board.dispose();
    }).not.toThrow();
    expect(board.voiceCount).toBe(0);
  });

  it('schedules voices through an audio context for every sound', () => {
    const fake = fakeAudio();
    const board = new SoundBoard({ contextFactory: () => fake.ac });
    expect(board.isSilent).toBe(false);
    for (const name of KIT_SOUND_NAMES) board.play(name);
    expect(board.voiceCount).toBeGreaterThan(15);
    expect(fake.counts.oscillators).toBeGreaterThan(5);
    expect(fake.counts.buffers).toBeGreaterThan(0);

    const before = board.voiceCount;
    board.setCrowd(0.9);
    board.setEngine(0.7);
    board.setStrings(true, 3);
    expect(fake.counts.sources).toBeGreaterThan(0);
    expect(board.voiceCount).toBeGreaterThan(before);
  });

  it('pauses by suspending the context and ignores play while paused', () => {
    const fake = fakeAudio();
    const board = new SoundBoard({ contextFactory: () => fake.ac });
    board.play('hit');
    const voices = board.voiceCount;
    board.pause();
    expect(board.isPaused).toBe(true);
    expect(fake.counts.suspended).toBe(1);
    board.play('hit');
    expect(board.voiceCount).toBe(voices);
    board.resume();
    expect(board.isPaused).toBe(false);
    expect(fake.counts.resumed).toBe(1);
    board.play('hit');
    expect(board.voiceCount).toBeGreaterThan(voices);
  });

  it('respects the shared mute setting', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: () => JSON.stringify({ muted: true, volume: 0.5 }), setItem: () => undefined },
    });
    const fake = fakeAudio();
    const board = new SoundBoard({ contextFactory: () => fake.ac });
    board.play('hit');
    board.play('bell');
    expect(board.voiceCount).toBe(0);
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: () => JSON.stringify({ muted: false, volume: 0.8 }), setItem: () => undefined },
    });
    board.play('hit');
    expect(board.voiceCount).toBeGreaterThan(0);
  });

  it('disposes loops and closes the context once', () => {
    const fake = fakeAudio();
    const board = new SoundBoard({ contextFactory: () => fake.ac });
    board.setCrowd(0.5);
    board.setEngine(0.5);
    board.dispose();
    expect(fake.counts.closed).toBe(1);
    board.dispose();
    expect(fake.counts.closed).toBe(1);
    board.play('hit');
    expect(board.isSilent).toBe(true);
  });
});
