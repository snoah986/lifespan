import { describe, expect, it } from 'vitest';
import { MinigameInputSchema, MinigameResultSchema } from '../types';
import { autoResolve } from './autoResolve';
import { computeSwipeLayout } from './game';
import { GOAL_HALF, aimedPath, buildSwipeResult, createSwipe, pathLength, stepSwipe, strike, succeeded, type Point, type SwipeState } from './logic';
import { momentOdds } from './odds';
import { context, sampleInput, seeded } from './testFixtures';

const run = (s: SwipeState) => { for (let i = 0; i < 2000 && s.phase !== 'over'; i++) stepSwipe(s, 1 / 60); return s; };
/** A tidy human: straight at a corner away from the keeper, or bent round a wall; or in front of the free runner. */
function play(skill: number, kind: Parameters<typeof context>[0], seed: number, power = 0.7): SwipeState {
  const s = createSwipe(sampleInput({ skills: { finishing: skill }, ...kind }), seeded(seed));
  stepSwipe(s, 0.25); stepSwipe(s, 0.25);
  const side = Math.sign(s.ball.x) || 1;
  if (s.shot) {
    // Far corner with a little bend; a free kick goes round the near side of the wall and comes back in.
    const wall = s.ctx.kind === 'free_kick';
    s.aim = { x: side * (wall ? 2.6 : -2.9), y: 0 };
    s.bend = side * (wall ? -0.6 : -0.3);
  } else {
    const lead = s.ctx.kind === 'pass' ? 2.7 : 1;
    s.aim = { x: s.mates[0]!.x + s.mates[0]!.vx * lead, y: s.mates[0]!.y + s.mates[0]!.vy * lead };
  }
  expect(strike(s, aimedPath(s), power, seeded(`k${seed}`))).toBe(true);
  return run(s);
}
const rate = (skill: number, kind: Parameters<typeof context>[0], power?: number) => {
  let n = 0;
  for (let i = 0; i < 300; i++) if (succeeded(play(skill, kind, i, power))) n++;
  return n / 300;
};
const KINDS: Record<string, Parameters<typeof context>[0]> = {
  penalty: { kind: 'penalty', defenders: 0 }, free_kick: { kind: 'free_kick', defenders: 4 }, one: { kind: 'shot', defenders: 1 }, edge: { kind: 'shot', defenders: 3 },
  pass: { kind: 'pass', defenders: 3, keeper: false }, cross: { kind: 'cross', defenders: 3, keeper: true },
};

describe('swipe moment: rules', () => {
  it('the same drawing goes in more often from a better player, and never always', () => {
    for (const [name, kind] of Object.entries(KINDS)) {
      const poor = rate(4, kind);
      const good = rate(18, kind);
      expect(good, name).toBeGreaterThan(poor + 0.08);
      expect(good, name).toBeLessThan(0.97);
      expect(good, name).toBeGreaterThan(0.15);
    }
  });

  it('a kick straight at the keeper is saved, and a wild one goes over', () => {
    let saved = 0;
    let over = 0;
    for (let i = 0; i < 80; i++) {
      const s = createSwipe(sampleInput({ kind: 'shot', defenders: 0 }), seeded(i));
      s.aim = { x: s.keeper!.x, y: 0 };
      strike(s, aimedPath(s), 0.3, seeded(i));
      if (run(s).end === 'saved') saved++;
      if (play(5, KINDS.edge, i, 1).end === 'over_bar') over++;
    }
    expect(saved).toBeGreaterThan(55);
    expect(over).toBeGreaterThan(5);
  });

  it('the wall stops a straight free kick and a bend can go round it', () => {
    let blocked = 0;
    for (let i = 0; i < 40; i++) {
      const s = createSwipe(sampleInput(KINDS.free_kick), seeded(i));
      const mid = s.defenders.reduce((n, d) => ({ x: n.x + d.x / s.defenders.length, y: n.y + d.y / s.defenders.length }), { x: 0, y: 0 });
      strike(s, [mid, { x: mid.x * 2 - s.ball.x, y: mid.y * 2 - s.ball.y }], 0.5, seeded(i));
      if (run(s).end === 'blocked') blocked++;
    }
    expect(blocked).toBeGreaterThan(30);
  });

  it('too little skill straightens a drawn curve; more skill keeps more of it', () => {
    const bow = (skill: number) => {
      const s = createSwipe(sampleInput({ skills: { finishing: skill } }), seeded(1));
      const pts: Point[] = [{ x: s.ball.x + 8, y: s.ball.y - 8 }, { x: s.ball.x + 8, y: 6 }, { x: 0, y: 0 }];
      strike(s, pts, 0.5, seeded(1));
      return pathLength(s.flight!.path);
    };
    expect(bow(18)).toBeGreaterThan(bow(3));
  });

  it('waiting loses the ball; a tap is not a kick', () => {
    const s = createSwipe(sampleInput(), seeded(2));
    expect(strike(s, [s.ball], 0.5, seeded(1))).toBe(false);
    expect(run(s).end).toBe('too_slow');
  });

  it('is deterministic whatever the frame rate asks for in between', () => {
    const at = () => buildSwipeResult(play(12, KINDS.edge, 5), sampleInput(), 1000);
    expect(at()).toEqual(at());
    expect(() => MinigameResultSchema.parse(at())).not.toThrow();
  });
});

describe('swipe moment: contract', () => {
  it('auto result follows ability, is capped and reports the shared metrics', () => {
    const hits = (skill: number) => Array.from({ length: 400 }, (_, i) => autoResolve(sampleInput({ skills: { finishing: skill } }), seeded(i))).filter((r) => r.metrics.outcome === 1).length;
    expect(hits(18)).toBeGreaterThan(hits(4));
    const r = MinigameResultSchema.parse(autoResolve(sampleInput(), seeded(1)));
    expect(Object.keys(r.metrics).sort()).toEqual(['accuracy', 'outcome', 'power', 'ratingDelta']);
  });

  it('ability alone does better with more ability and worse under pressure', () => {
    expect(momentOdds(context({ skills: { finishing: 17 } }))).toBeGreaterThan(momentOdds(context({ skills: { finishing: 6 } })));
    expect(momentOdds(context({ pressure: 1 }))).toBeLessThan(momentOdds(context({ pressure: 0 })));
  });

  it('a pass to feet in front of the back line keeps the ball but is not a chance', () => {
    const s = createSwipe(sampleInput(KINDS.pass), seeded(3));
    s.defenders = [{ x: 15, y: 12 }];
    s.aim = { x: s.mates[0]!.x, y: s.mates[0]!.y };
    strike(s, aimedPath(s), 0.5, seeded(3));
    expect(run(s).end).toBe('safe');
  });

  it('refuses hidden traits in its input', () => {
    expect(() => MinigameInputSchema.parse({ ...sampleInput(), attributes: { karma: 10 } })).toThrow();
  });

  it('keeps the pitch on screen from a small window to 4K', () => {
    for (const [w, h] of [[640, 400], [1280, 800], [1920, 1080], [2560, 1600], [3840, 2160]] as const) {
      const l = computeSwipeLayout(w, h);
      expect(l.pitch.x).toBeGreaterThanOrEqual(0);
      expect(l.pitch.y + l.pitch.h).toBeLessThanOrEqual(h);
      expect(l.scale).toBeGreaterThan(5);
    }
  });
});
