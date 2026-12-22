import { describe, expect, it } from 'vitest';
import {
  ERA_SAMPLE_YEARS,
  SFX_NAMES,
  SFX_NOTES,
  clampVolume,
  eraMusicBar,
  eraMusicBarMs,
  eraMusicNotes,
  eraMusicPattern,
  eraMusicProfile,
  eraMusicStepMs,
  isSfxName,
  noiseSamples,
  playSfx,
  startMusicBed,
  stopMusicBed,
  syncMusicBed,
} from './audio';

describe('sound (B-S-01)', () => {
  it('defines a cue for every sound event', () => {
    for (const name of ['card', 'choice', 'moneyIn', 'moneyOut', 'death'] as const) {
      expect(SFX_NOTES[name].notes.length).toBeGreaterThan(0);
      expect(SFX_NOTES[name].ms).toBeGreaterThan(0);
    }
  });

  it('gives each era its own music bed', () => {
    expect(eraMusicNotes(1955)).not.toEqual(eraMusicNotes(1985));
    expect(eraMusicNotes(1985)).not.toEqual(eraMusicNotes(2020));
    expect(eraMusicNotes(2020).length).toBeGreaterThan(2);
  });

  it('clamps volume to 0..1', () => {
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(Number.NaN)).toBe(0.5);
  });
});

describe('sound palette', () => {
  it('keeps every original cue exactly as it was', () => {
    expect(SFX_NOTES.card).toMatchObject({ notes: [0, 4], ms: 180, wave: 'triangle' });
    expect(SFX_NOTES.choice).toMatchObject({ notes: [7], ms: 120, wave: 'sine' });
    expect(SFX_NOTES.moneyIn).toMatchObject({ notes: [4, 7, 12], ms: 220, wave: 'sine' });
    expect(SFX_NOTES.moneyOut).toMatchObject({ notes: [-5, -9], ms: 220, wave: 'triangle' });
    expect(SFX_NOTES.death).toMatchObject({ notes: [-12, -17, -24], ms: 700, wave: 'sine' });
  });

  it('lists every cue once and keeps the original five first', () => {
    expect(new Set(SFX_NAMES).size).toBe(SFX_NAMES.length);
    expect(SFX_NAMES.slice(0, 5)).toEqual(['card', 'choice', 'moneyIn', 'moneyOut', 'death']);
    expect([...SFX_NAMES].sort()).toEqual(Object.keys(SFX_NOTES).sort());
    expect(SFX_NAMES.length).toBeGreaterThanOrEqual(12);
  });

  it('gives every cue a playable spec and a readable label', () => {
    const waves = ['sine', 'triangle', 'square', 'sawtooth'];
    for (const name of SFX_NAMES) {
      const spec = SFX_NOTES[name];
      expect(spec.label.length).toBeGreaterThan(0);
      expect(spec.notes.length).toBeGreaterThan(0);
      for (const note of spec.notes) expect(Number.isFinite(note)).toBe(true);
      expect(spec.ms).toBeGreaterThan(0);
      expect(waves).toContain(spec.wave);
      if (spec.noise !== undefined) {
        expect(spec.noise).toBeGreaterThan(0);
        expect(spec.noise).toBeLessThanOrEqual(1);
      }
      if (spec.gain !== undefined) expect(spec.gain).toBeGreaterThan(0);
      if (spec.step !== undefined) expect(spec.step).toBeGreaterThan(0);
      if (spec.attack !== undefined) expect(spec.attack).toBeGreaterThanOrEqual(0);
    }
  });

  it('recognises only real cue names', () => {
    for (const name of SFX_NAMES) expect(isSfxName(name)).toBe(true);
    expect(isSfxName('')).toBe(false);
    expect(isSfxName('nope')).toBe(false);
    expect(isSfxName('toString')).toBe(false);
  });

  it('keeps every effect short and quiet enough to use in play', () => {
    for (const name of SFX_NAMES) {
      expect(SFX_NOTES[name].ms).toBeLessThanOrEqual(800);
    }
    // New cues are deliberately softer than the death sting.
    for (const name of SFX_NAMES.filter((n) => !['card', 'choice', 'moneyIn', 'moneyOut', 'death'].includes(n))) {
      expect(SFX_NOTES[name].notes.length).toBeLessThanOrEqual(5);
    }
  });
});

describe('generated noise layer', () => {
  it('is deterministic, bounded and non-silent', () => {
    const a = noiseSamples(256);
    const b = noiseSamples(256);
    expect(a.length).toBe(256);
    expect([...a]).toEqual([...b]);
    expect([...a].some((v) => v !== 0)).toBe(true);
    for (const v of a) {
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('gives different seeds different noise and tolerates empty input', () => {
    expect([...noiseSamples(64, 1)]).not.toEqual([...noiseSamples(64, 2)]);
    expect(noiseSamples(0).length).toBe(0);
    expect(noiseSamples(-5).length).toBe(0);
  });
});

describe('era music beds', () => {
  it('keeps the original era scale boundaries', () => {
    expect(eraMusicNotes(1945)).toEqual([0, 3, 7, 10]);
    expect(eraMusicNotes(1969)).toEqual([0, 3, 7, 10]);
    expect(eraMusicNotes(1970)).toEqual([0, 2, 5, 7]);
    expect(eraMusicNotes(1989)).toEqual([0, 2, 5, 7]);
    expect(eraMusicNotes(1990)).toEqual([-3, 0, 4, 7]);
    expect(eraMusicNotes(2009)).toEqual([-3, 0, 4, 7]);
    expect(eraMusicNotes(2010)).toEqual([-5, 0, 2, 7]);
    expect(eraMusicNotes(2040)).toEqual([-5, 0, 2, 7]);
  });

  it('has a distinct profile for every sampled decade from the 1950s to the 2020s', () => {
    const profiles = ERA_SAMPLE_YEARS.map((year) => eraMusicProfile(year));
    expect(profiles.length).toBe(8);
    expect(new Set(profiles.map((p) => p.id)).size).toBe(profiles.length);
    expect(new Set(profiles.map((p) => p.eraLabel)).size).toBe(profiles.length);
    expect(profiles[0]?.eraLabel).toBe('1950s');
    expect(profiles[profiles.length - 1]?.eraLabel).toBe('2020s');
    for (const p of profiles) {
      expect(p.label.length).toBeGreaterThan(0);
      expect(p.bpm).toBeGreaterThanOrEqual(60);
      expect(p.bpm).toBeLessThanOrEqual(140);
      expect(p.leadPattern.length).toBe(8);
      expect(p.bassPattern.length).toBe(8);
      expect(p.leadPattern.some((d) => d !== null)).toBe(true);
      expect(p.bassPattern.some((d) => d !== null)).toBe(true);
      expect(p.swing).toBeGreaterThanOrEqual(0);
      expect(p.swing).toBeLessThan(0.5);
    }
  });

  it('selects the right profile at each boundary and stays stable', () => {
    expect(eraMusicProfile(1959).id).toBe('dance_hall');
    expect(eraMusicProfile(1960).id).toBe('beat_group');
    expect(eraMusicProfile(1979).id).toBe('glitter_pop');
    expect(eraMusicProfile(1980).id).toBe('synth_pop');
    expect(eraMusicProfile(1989).id).toBe('synth_pop');
    expect(eraMusicProfile(1990).id).toBe('club_night');
    expect(eraMusicProfile(1999).id).toBe('club_night');
    expect(eraMusicProfile(2000).id).toBe('digital_pop');
    expect(eraMusicProfile(2009).id).toBe('digital_pop');
    expect(eraMusicProfile(2010).id).toBe('streaming_pop');
    expect(eraMusicProfile(2025).id).toBe('streaming_pop');
    expect(eraMusicProfile(2026).id).toBe('future_drift');
    expect(eraMusicProfile(1985)).toEqual(eraMusicProfile(1985));
  });

  it('resolves each era into a lead line that differs by decade', () => {
    const patterns = ERA_SAMPLE_YEARS.map((year) => eraMusicPattern(year));
    for (const [index, pattern] of patterns.entries()) {
      const year = ERA_SAMPLE_YEARS[index]!;
      const notes = eraMusicNotes(year);
      const profile = eraMusicProfile(year);
      expect(pattern.length).toBe(profile.leadPattern.length);
      expect(pattern).toEqual(
        profile.leadPattern.map((degree) => (degree === null ? null : (notes[degree % notes.length] ?? 0) - 12)),
      );
    }
    expect(patterns[0]).not.toEqual(patterns[patterns.length - 1]);
    expect(new Set(patterns.map((p) => JSON.stringify(p))).size).toBeGreaterThanOrEqual(6);
  });

  it('keeps tempos and bar lengths sensible and ordered by bpm', () => {
    for (const year of ERA_SAMPLE_YEARS) {
      const stepMs = eraMusicStepMs(year);
      expect(Number.isInteger(stepMs)).toBe(true);
      expect(stepMs).toBeGreaterThanOrEqual(150);
      expect(stepMs).toBeLessThanOrEqual(500);
      expect(eraMusicBarMs(year)).toBe(stepMs * 8);
    }
    // Faster tempo means a shorter step.
    expect(eraMusicStepMs(1995)).toBeLessThan(eraMusicStepMs(2030));
    expect(eraMusicStepMs(1965)).toBeLessThan(eraMusicStepMs(1955));
  });

  it('builds one schedulable bar per era with lead, bass and optional hats', () => {
    for (const year of ERA_SAMPLE_YEARS) {
      const profile = eraMusicProfile(year);
      const barMs = eraMusicBarMs(year);
      const bar = eraMusicBar(year);
      const lead = bar.filter((s) => s.role === 'lead');
      const bass = bar.filter((s) => s.role === 'bass');
      const hats = bar.filter((s) => s.role === 'hat');
      expect(lead.length).toBe(profile.leadPattern.filter((d) => d !== null).length);
      expect(bass.length).toBe(profile.bassPattern.filter((d) => d !== null).length);
      expect(bass.some((s) => s.step === 0)).toBe(true);
      if (profile.noiseHat) {
        expect(hats.length).toBe(4);
        expect(hats.every((s) => s.semitone === null)).toBe(true);
      } else {
        expect(hats.length).toBe(0);
      }
      for (const step of bar) {
        expect(step.atMs).toBeGreaterThanOrEqual(0);
        expect(step.atMs).toBeLessThan(barMs);
        expect(step.durationMs).toBeGreaterThan(0);
        expect(step.velocity).toBeGreaterThan(0);
        expect(step.velocity).toBeLessThanOrEqual(1);
        if (step.role !== 'hat') {
          expect(step.semitone).not.toBeNull();
          expect(Number.isFinite(step.semitone)).toBe(true);
        }
      }
      const times = bar.map((s) => s.atMs);
      expect([...times].sort((a, b) => a - b)).toEqual(times);
    }
    // The 1990s club bed has hats; the 1950s dance band does not.
    expect(eraMusicBar(1995).some((s) => s.role === 'hat')).toBe(true);
    expect(eraMusicBar(1955).some((s) => s.role === 'hat')).toBe(false);
  });

  it('does not throw when there is no browser audio context', () => {
    expect(() => playSfx('card')).not.toThrow();
    expect(() => playSfx('commit')).not.toThrow();
    expect(() => startMusicBed(1985)).not.toThrow();
    expect(() => syncMusicBed(1985)).not.toThrow();
    expect(() => stopMusicBed()).not.toThrow();
    expect(() => stopMusicBed()).not.toThrow();
  });
});
