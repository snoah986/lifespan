import { describe, expect, it } from 'vitest';
import {
  BUST_EXPRESSIONS,
  Figure,
  HAIR_STYLES,
  OUTFIT_NAMES,
  POSE_NAMES,
  blendAngles,
  clothesFor,
  defaultLook,
  drawBust,
  drawPerson,
  lookFor,
  poseAngles,
} from './people';
import { makeFakeCtx } from './testCtx';

function finiteAngles(angles: ReturnType<typeof poseAngles>): boolean {
  const values = [
    angles.lean,
    angles.crouch,
    angles.bob,
    angles.tilt,
    angles.headTilt,
    angles.mouthOpen,
    ...angles.armBack,
    ...angles.armFront,
    ...angles.legBack,
    ...angles.legFront,
  ];
  return values.every((value) => Number.isFinite(value));
}

describe('kit looks', () => {
  it('builds the same person for the same seed and different people for different seeds', () => {
    const a = defaultLook(12, { year: 1975, age: 0.4 });
    const b = defaultLook(12, { year: 1975, age: 0.4 });
    expect(a).toEqual(b);
    const looks = Array.from({ length: 16 }, (_, i) => defaultLook(i + 1, { year: 1985, age: 0.3 }));
    expect(new Set(looks.map((look) => look.skin)).size).toBeGreaterThan(2);
    expect(new Set(looks.map((look) => look.outfit)).size).toBeGreaterThan(2);
    expect(new Set(looks.map((look) => look.hairStyle)).size).toBeGreaterThan(2);
    expect(looks.every((look) => look.build > 0.8 && look.build < 1.2)).toBe(true);
    expect(looks.every((look) => look.height >= 0.94 && look.height <= 1.06)).toBe(true);
    expect(looks.every((look) => OUTFIT_NAMES.includes(look.outfit))).toBe(true);
    expect(looks.every((look) => HAIR_STYLES.includes(look.hairStyle))).toBe(true);
  });

  it('honours explicit options and named roles', () => {
    const look = defaultLook(3, { year: 1955, age: 0.8, outfit: 'doctor', skinIndex: 5, build: 1.05, hairStyle: 'bald' });
    expect(look.outfit).toBe('doctor');
    expect(look.tone).toBe('deep');
    expect(look.build).toBe(1.05);
    expect(look.hairStyle).toBe('bald');
    expect(look.age).toBe(0.8);
    const referee = lookFor(1970, 'referee', { outfit: 'uniform' });
    expect(referee).toEqual(lookFor(1970, 'referee', { outfit: 'uniform' }));
    expect(referee.outfit).toBe('uniform');
  });

  it('gives each decade its own clothes', () => {
    const fifties = clothesFor(1955);
    const twenties = clothesFor(2025);
    expect(fifties.outfits).toContain('suit');
    expect(twenties.outfits.length).toBeGreaterThan(3);
    expect(fifties.tops).not.toEqual(twenties.tops);
    expect(fifties.tops.length).toBeGreaterThan(2);
  });
});

describe('kit poses', () => {
  it('has finite joint angles for every pose and phase', () => {
    for (const pose of POSE_NAMES) {
      for (const phase of [0, 0.25, 0.5, 0.75]) {
        for (const time of [0, 0.7, 2.4]) {
          const angles = poseAngles(pose, phase, time);
          expect(finiteAngles(angles), `${pose} ${phase} ${time}`).toBe(true);
        }
      }
    }
    expect(POSE_NAMES).toHaveLength(14);
  });

  it('makes distinct poses: walk cycles, falls rotate, punches reach forward', () => {
    const idle = poseAngles('idle');
    const walkA = poseAngles('walk', 0.25);
    const walkB = poseAngles('walk', 0.75);
    expect(walkA.legFront[0]).toBeGreaterThan(0);
    expect(walkB.legFront[0]).toBeLessThan(0);
    expect(poseAngles('fall').tilt).not.toBe(0);
    expect(poseAngles('punch').armFront[0]).toBeGreaterThan(1.2);
    expect(poseAngles('cheer').armFront[0]).toBeGreaterThan(2);
    expect(poseAngles('duck').crouch).toBeGreaterThan(0.3);
    expect(poseAngles('sit').crouch).toBeGreaterThan(0.4);
    expect(idle.tilt).toBe(0);
  });

  it('blends poses linearly', () => {
    const a = poseAngles('idle');
    const b = poseAngles('punch');
    const mid = blendAngles(a, b, 0.5);
    expect(mid.armFront[0]).toBeCloseTo((a.armFront[0] + b.armFront[0]) / 2, 6);
    expect(mid.lean).toBeCloseTo((a.lean + b.lean) / 2, 6);
    expect(blendAngles(a, b, 0)).toEqual(a);
    expect(blendAngles(a, b, 1)).toEqual(b);
  });
});

describe('drawing people', () => {
  it('draws a person in every pose without crashing', () => {
    for (const pose of POSE_NAMES) {
      const fake = makeFakeCtx();
      drawPerson(fake.ctx, { x: 200, y: 300, scale: 160, pose, phase: 0.3, time: 1.2, year: 1972, lookSeed: 5, carryColor: '#c94' });
      expect(fake.ops.length, pose).toBeGreaterThan(20);
    }
  });

  it('draws every decade and outfit with distinct results', () => {
    for (const year of [1952, 1965, 1975, 1985, 1995, 2005, 2015, 2025]) {
      for (const outfit of OUTFIT_NAMES) {
        const fake = makeFakeCtx();
        const look = defaultLook(9, { year, age: 0.3, outfit, hairStyle: 'long' });
        drawPerson(fake.ctx, { x: 100, y: 200, look, pose: 'walk', phase: 0.4, facing: -1 });
        expect(fake.ops.length, `${year} ${outfit}`).toBeGreaterThan(20);
      }
    }
    const a = makeFakeCtx();
    const b = makeFakeCtx();
    drawPerson(a.ctx, { x: 100, y: 200, look: defaultLook(1, { year: 1955, outfit: 'suit' }), pose: 'idle' });
    drawPerson(b.ctx, { x: 100, y: 200, look: defaultLook(1, { year: 2025, outfit: 'hoodie' }), pose: 'idle' });
    expect(a.calls.filter((c) => c.name === 'arc').length).toBeGreaterThan(0);
    expect(JSON.stringify(a.calls)).not.toBe(JSON.stringify(b.calls));
  });

  it('animates a figure and blends when its pose changes', () => {
    const figure = new Figure({ x: 0, y: 0, pose: 'idle', look: defaultLook(2) });
    const before = figure.currentAngles;
    figure.setPose('punch');
    for (let i = 0; i < 30; i++) figure.update(1 / 120);
    const target = poseAngles('punch', figure.phase, figure.time);
    expect(figure.currentAngles.armFront[0]).toBeGreaterThan(before.armFront[0]);
    expect(Math.abs(figure.currentAngles.armFront[0] - target.armFront[0])).toBeLessThan(0.05);
    const fake = makeFakeCtx();
    expect(() => figure.draw(fake.ctx)).not.toThrow();
    expect(fake.ops.length).toBeGreaterThan(10);
  });

  it('draws a bust for every expression, blink, gaze, speech and sweat level', () => {
    for (const expression of BUST_EXPRESSIONS) {
      for (const blink of [0, 0.5, 1]) {
        const fake = makeFakeCtx();
        drawBust(fake.ctx, {
          x: 400,
          y: 300,
          radius: 110,
          look: defaultLook(4, { year: 1985, age: 0.7, outfit: 'suit' }),
          expression,
          blink,
          lookAt: { x: 0.5, y: -0.3 },
          mouthOpen: 0.6,
          sweat: 0.8,
        });
        expect(fake.ops.length, `${expression} ${blink}`).toBeGreaterThan(25);
      }
    }
    const a = makeFakeCtx();
    const b = makeFakeCtx();
    drawBust(a.ctx, { x: 200, y: 200, radius: 90, look: defaultLook(8, { year: 2000, outfit: 'casual' }), expression: 'happy', tilt: 0.1 });
    drawBust(b.ctx, { x: 200, y: 200, radius: 90, look: defaultLook(8, { year: 2000, outfit: 'casual' }), expression: 'angry' });
    expect(JSON.stringify(a.calls)).not.toBe(JSON.stringify(b.calls));
    // every garment and hair style renders
    for (const outfit of OUTFIT_NAMES) {
      const fake = makeFakeCtx();
      drawBust(fake.ctx, { x: 0, y: 0, radius: 60, look: defaultLook(1, { year: 1965, outfit }), expression: 'neutral' });
      expect(fake.ops.length).toBeGreaterThan(10);
    }
    for (const hairStyle of HAIR_STYLES) {
      const fake = makeFakeCtx();
      drawBust(fake.ctx, { x: 0, y: 0, radius: 60, look: defaultLook(1, { year: 1965, hairStyle }), expression: 'neutral' });
      expect(fake.ops.length).toBeGreaterThan(10);
    }
  });
});
