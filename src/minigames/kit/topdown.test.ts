import { describe, expect, it } from 'vitest';
import { defaultLook } from './people';
import { pickPalette } from './palette';
import { makeFakeCtx } from './testCtx';
import {
  angleDelta,
  blocksMovement,
  blocksSight,
  collideCircle,
  conePolygon,
  distance,
  drawDoor,
  drawLightCone,
  drawTopdownFloor,
  drawTopdownPerson,
  drawWalls,
  easeAngle,
  hasLineOfSight,
  inLightCone,
  moveWithCollision,
  segmentBlocked,
  segmentIntersectsRect,
  topdownPalette,
  type LightCone,
  type Wall,
} from './topdown';

const wall: Wall = { x: 100, y: 0, w: 20, h: 200, kind: 'wall' };

describe('topdown sight', () => {
  it('blocks line of sight through walls and lets it through open gaps', () => {
    expect(hasLineOfSight({ x: 0, y: 50 }, { x: 200, y: 50 }, [wall])).toBe(false);
    expect(hasLineOfSight({ x: 0, y: 250 }, { x: 200, y: 250 }, [wall])).toBe(true);
    expect(segmentBlocked({ x: 0, y: 50 }, { x: 200, y: 50 }, [wall])).toBe(true);
    expect(segmentBlocked({ x: 0, y: 250 }, { x: 200, y: 250 }, [wall])).toBe(false);
  });

  it('treats doors, low walls and glass correctly', () => {
    const closed: Wall = { x: 100, y: 0, w: 20, h: 200, kind: 'door', open: 0 };
    const open: Wall = { x: 100, y: 0, w: 20, h: 200, kind: 'door', open: 0.8 };
    const low: Wall = { x: 100, y: 0, w: 20, h: 200, kind: 'low' };
    const glass: Wall = { x: 100, y: 0, w: 20, h: 200, kind: 'glass' };
    expect(blocksSight(closed)).toBe(true);
    expect(blocksSight(open)).toBe(false);
    expect(hasLineOfSight({ x: 0, y: 50 }, { x: 200, y: 50 }, [closed])).toBe(false);
    expect(hasLineOfSight({ x: 0, y: 50 }, { x: 200, y: 50 }, [open])).toBe(true);
    expect(hasLineOfSight({ x: 0, y: 50 }, { x: 200, y: 50 }, [low])).toBe(true);
    expect(hasLineOfSight({ x: 0, y: 50 }, { x: 200, y: 50 }, [glass])).toBe(true);
    expect(blocksMovement(closed)).toBe(true);
    expect(blocksMovement(open)).toBe(false);
    expect(blocksMovement(low)).toBe(true);
  });

  it('tests segments against rectangles', () => {
    expect(segmentIntersectsRect(0, 0, 200, 0, { x: 50, y: -10, w: 20, h: 20 })).toBe(true);
    expect(segmentIntersectsRect(0, 0, 200, 0, { x: 50, y: 30, w: 20, h: 20 })).toBe(false);
  });
});

describe('topdown light cones', () => {
  const cone: LightCone = { x: 0, y: 0, facing: 0, spread: Math.PI / 2, range: 100 };

  it('finds whether a point is inside the cone', () => {
    expect(inLightCone(50, 0, cone)).toBe(true);
    expect(inLightCone(50, 20, cone)).toBe(true);
    expect(inLightCone(0, 50, cone)).toBe(false);
    expect(inLightCone(150, 0, cone)).toBe(false);
    expect(inLightCone(-20, 0, cone)).toBe(false);
    expect(inLightCone(0, 0, cone)).toBe(true);
  });

  it('builds a wedge polygon and draws a cone with occluders', () => {
    const polygon = conePolygon(cone, 12);
    expect(polygon).toHaveLength(14);
    expect(polygon[0]).toEqual({ x: 0, y: 0 });
    const fake = makeFakeCtx();
    fake.ctx.globalCompositeOperation = 'source-over';
    expect(() => drawLightCone(fake.ctx, cone, [{ x: 40, y: -20, w: 20, h: 40, kind: 'wall' }])).not.toThrow();
    expect(fake.ops).toContain('createRadialGradient');
    expect(fake.ops).toContain('arc');
  });
});

describe('topdown movement', () => {
  it('pushes circles out of walls and keeps them in bounds', () => {
    const pushed = collideCircle({ x: 95, y: 50 }, 10, [wall]);
    expect(pushed.x).toBeCloseTo(90, 6);
    expect(pushed.y).toBeCloseTo(50, 6);
    const inside = collideCircle({ x: 110, y: 100 }, 8, [wall]);
    expect(inside.x <= 100 - 8 + 1e-6 || inside.x >= 120 + 8 - 1e-6 || inside.y <= -8 + 1e-6 || inside.y >= 200 + 8 - 1e-6).toBe(true);
    const bounded = collideCircle({ x: 5, y: 5 }, 10, [], { w: 200, h: 100 });
    expect(bounded).toEqual({ x: 10, y: 10 });
    const clamped = collideCircle({ x: 500, y: 500 }, 10, [], { w: 200, h: 100 });
    expect(clamped).toEqual({ x: 190, y: 90 });
  });

  it('stops at walls and slides along them', () => {
    const stopped = moveWithCollision({ x: 80, y: 50 }, 40, 0, 10, [wall]);
    expect(stopped.x).toBeCloseTo(90, 5);
    const slide = moveWithCollision({ x: 80, y: 50 }, 20, 30, 10, [wall]);
    expect(slide.x).toBeCloseTo(90, 5);
    expect(slide.y).toBeCloseTo(80, 5);
    const free = moveWithCollision({ x: 20, y: 20 }, 5, 5, 10, [wall], { w: 400, h: 400 });
    expect(free).toEqual({ x: 25, y: 25 });
  });

  it('eases angles and measures distances', () => {
    expect(angleDelta(0.1, 2 * Math.PI - 0.1)).toBeCloseTo(-0.2, 6);
    expect(angleDelta(0, 1)).toBeCloseTo(1, 6);
    const eased = easeAngle(0, 1, 10, 0.1);
    expect(eased).toBeGreaterThan(0);
    expect(eased).toBeLessThan(1);
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});

describe('topdown drawing', () => {
  it('draws people, floors, walls, doors and a palette without crashing', () => {
    const palette = topdownPalette(pickPalette(1985, 'london'));
    const fake = makeFakeCtx();
    drawTopdownFloor(fake.ctx, 0, 0, 400, 300, palette, 64);
    const walls: Wall[] = [
      { x: 20, y: 20, w: 200, h: 16, kind: 'wall' },
      { x: 20, y: 60, w: 120, h: 20, kind: 'counter' },
      { x: 180, y: 60, w: 100, h: 20, kind: 'shelf' },
      { x: 20, y: 100, w: 60, h: 12, kind: 'low' },
      { x: 120, y: 100, w: 40, h: 12, kind: 'glass' },
      { x: 240, y: 100, w: 60, h: 16, kind: 'door', open: 0.4, horizontal: true },
      { x: 300, y: 100, w: 16, h: 60, kind: 'door', open: 0.9, horizontal: false },
    ];
    expect(() => drawWalls(fake.ctx, walls, palette)).not.toThrow();
    expect(() => drawDoor(fake.ctx, walls[5]!, palette)).not.toThrow();
    for (const alert of ['none', 'curious', 'sure'] as const) {
      drawTopdownPerson(fake.ctx, {
        x: 100,
        y: 100,
        facing: 0.5,
        moving: true,
        phase: 0.3,
        look: defaultLook(5, { year: 1985 }),
        radius: 16,
        alert,
      });
    }
    expect(fake.ops.length).toBeGreaterThan(50);
    expect(fake.ops).toContain('rotate');
  });
});
