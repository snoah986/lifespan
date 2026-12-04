import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import {
  createHeistState,
  escapeNode,
  executeHeistAction,
  heistSightlines,
  isNodeLocked,
  lockingNode,
  nodeBounty,
  requiredObjectives,
  summarizeHeist,
  type HeistState,
} from './logic';
import { HEIST_SKINS, type HeistSkinId } from './skins';
import { sampleInput } from './testFixtures';

/** Any roll works: prison tests use assign/special, never the push gamble. */
const rng = { next: () => 0.5 } as unknown as RandomStream;

function state(id: Extract<HeistSkinId, 'prison_break' | 'yard_contraband'>): HeistState {
  return createHeistState(sampleInput({ targetDurationSec: 90 }), HEIST_SKINS[id]);
}

function indexOf(heist: HeistState, nodeId: string): number {
  return heist.nodes.findIndex((node) => node.id === nodeId);
}

/** Assign a crew, then push once from one point short so the node secures. */
function secure(heist: HeistState, nodeId: string, crewIndex: number): void {
  const index = indexOf(heist, nodeId);
  heist.selectedNode = index;
  heist.selectedCrew = crewIndex;
  executeHeistAction(heist, 'assign', rng);
  heist.nodes[index]!.progress = heist.nodes[index]!.required - 1;
  executeHeistAction(heist, 'assign', rng);
}

describe('prison break', () => {
  it('gives the block a tower and a long searchlight cone', () => {
    for (const id of ['prison_break', 'yard_contraband'] as const) {
      const lines = heistSightlines(state(id));
      expect(lines).toHaveLength(2);
      const tower = lines.find((line) => line.nodeId === 'tower' || line.nodeId === 'tower_nw')!;
      const light = lines.find((line) => line.nodeId === 'searchlight')!;
      expect(light.range).toBeGreaterThan(tower.range);
      expect(light.spread).toBeLessThan(tower.spread);
    }
  });

  it('seals the tunnel behind the cell lock until the lock is picked', () => {
    const heist = state('prison_break');
    const tunnel = heist.nodes[indexOf(heist, 'tunnel')]!;
    expect(isNodeLocked(heist, tunnel)).toBe(true);
    expect(lockingNode(heist, tunnel)?.label).toBe('Cellblock lock');

    heist.selectedNode = indexOf(heist, 'tunnel');
    heist.selectedCrew = 1;
    const blocked = executeHeistAction(heist, 'assign', rng);
    expect(blocked.ok).toBe(false);
    expect(blocked.message).toContain('sealed');
    const blockedSpecial = executeHeistAction(heist, 'special', rng);
    expect(blockedSpecial.ok).toBe(false);

    const heat = heist.heat;
    const noise = heist.noise;
    secure(heist, 'cell_lock', 0);
    expect(heist.nodes[indexOf(heist, 'cell_lock')]!.secured).toBe(true);
    expect(isNodeLocked(heist, tunnel)).toBe(false);
    // Picking the lock cools the block: the push adds 1.5 heat and the lock takes off 7.
    expect(heist.heat).toBeCloseTo(Math.max(0, heat + 1.5 - 7), 5);
    expect(heist.noise).toBeCloseTo(Math.max(0, noise + 3.5 - 6), 5);
  });

  it('pays contraband in loot and charges it back in heat', () => {
    const heist = state('prison_break');
    const canteenIndex = indexOf(heist, 'canteen');
    const canteen = heist.nodes[canteenIndex]!;
    expect(nodeBounty(heist, canteen)).toContain('+HEAT');

    const heat = heist.heat;
    secure(heist, 'canteen', 3);
    expect(heist.heat).toBeGreaterThan(heat);

    const heatBeforeCollect = heist.heat;
    heist.selectedNode = canteenIndex;
    heist.selectedCrew = 3;
    const taken = executeHeistAction(heist, 'assign', rng);
    expect(taken.ok).toBe(true);
    expect(canteen.collected).toBe(true);
    expect(heist.loot).toBe(2800);
    expect(heist.stats.contraband).toBe(1);
    expect(heist.heat).toBeGreaterThan(heatBeforeCollect);
    expect(summarizeHeist(heist).metrics.contraband).toBe(1);
  });

  it('will not let the crew run before the wall gate is open', () => {
    const heist = state('prison_break');
    const early = executeHeistAction(heist, 'abort', rng);
    expect(early.ok).toBe(false);
    expect(early.message).toContain('not open');

    const gate = escapeNode(heist)!;
    expect(gate.id).toBe('wall_gate');
    gate.secured = true;
    heist.stats.collected = requiredObjectives(heist);
    const run = executeHeistAction(heist, 'abort', rng);
    expect(run.ok).toBe(true);
    expect(heist.reason).toBe('success');
  });

  it('reports the guard posts and the sealed node in the summary', () => {
    const heist = state('prison_break');
    const metrics = summarizeHeist(heist).metrics;
    expect(metrics.guardPosts).toBe(2);
    expect(metrics.locked).toBe(1);
    expect(metrics.contraband).toBe(0);
    expect(summarizeHeist(state('yard_contraband')).metrics.locked).toBe(0);
  });
});

describe('yard contraband', () => {
  it('pays a screw to cool the yard and shrink the stash', () => {
    const heist = state('yard_contraband');
    heist.heat = 40;
    const bribes = heist.stats.bribes;
    const out = executeHeistAction(heist, 'special', rng);
    expect(out.ok).toBe(true);
    expect(heist.stats.bribes).toBe(bribes + 1);
    expect(heist.heat).toBeCloseTo(28, 5);
    expect(out.message).toContain('screw');
  });

  it('needs the delivery dock before the run counts', () => {
    const heist = state('yard_contraband');
    expect(escapeNode(heist)?.id).toBe('delivery');
    const early = executeHeistAction(heist, 'abort', rng);
    expect(early.ok).toBe(false);
    const dock = escapeNode(heist)!;
    dock.secured = true;
    heist.stats.collected = requiredObjectives(heist);
    expect(executeHeistAction(heist, 'abort', rng).ok).toBe(true);
    expect(heist.reason).toBe('success');
  });
});
