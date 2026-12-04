import { describe, expect, it } from 'vitest';
import {
  WATCH_EXPOSURE,
  assignOrTake,
  createHeistState,
  heistSightlines,
  nodeBounty,
  nodeExposure,
  nodeRiskBand,
  noiseTelegraph,
  pushChance,
  selectHeistCrew,
  selectHeistNode,
  summarizeHeist,
  tickHeist,
  type HeistNodeState,
} from './logic';
import { computeHeistLayout, nodeRect } from './game';
import { HEIST_SKINS, type HeistSkinId } from './skins';
import { sampleInput } from './testFixtures';

const SKIN_IDS: readonly HeistSkinId[] = ['street_hustle', 'syndicate_heist', 'turf_launder', 'detective_case'];

function state(id: HeistSkinId = 'syndicate_heist', duration = 100) {
  return createHeistState(sampleInput({ targetDurationSec: duration }), HEIST_SKINS[id]);
}

function probe(node: HeistNodeState, x: number, y: number): HeistNodeState {
  return {
    ...node,
    id: 'probe',
    label: 'Probe',
    x,
    y,
    progress: 0,
    secured: false,
    collected: false,
    assignedCrewId: null,
  };
}

describe('heist ops readability', () => {
  it('gives every skin one watchful node and a cone that follows it', () => {
    for (const id of SKIN_IDS) {
      const heist = state(id);
      const lines = heistSightlines(heist);
      expect(lines).toHaveLength(1);
      const line = lines[0]!;
      expect(line.nodeId.length).toBeGreaterThan(0);
      expect(line.range).toBeGreaterThan(0);
      expect(line.spread).toBeGreaterThan(0);
      expect(Math.abs(line.heading)).toBeLessThanOrEqual(Math.PI);
      expect(heist.nodes.some((node) => node.kind === 'sightline' || node.kind === 'security' || node.kind === 'surveillance' || node.kind === 'audit')).toBe(true);
    }
  });

  it('falls off along the cone and ignores anything behind the watcher', () => {
    const heist = state('street_hustle', 45);
    const line = heistSightlines(heist)[0]!;
    const base = heist.nodes[0]!;
    const cos = Math.cos(line.heading);
    const sin = Math.sin(line.heading);
    const near = probe(base, line.x + cos * 0.08, line.y + sin * 0.08);
    const far = probe(base, line.x + cos * 0.4, line.y + sin * 0.4);
    const behind = probe(base, line.x - cos * 0.2, line.y - sin * 0.2);
    const nearExposure = nodeExposure(heist, near);
    const farExposure = nodeExposure(heist, far);
    expect(nearExposure).toBeGreaterThan(farExposure);
    expect(farExposure).toBeGreaterThan(0);
    expect(nearExposure).toBeLessThanOrEqual(1);
    expect(nodeExposure(heist, behind)).toBe(0);
  });

  it('charges more noise and lowers the push odds on a watched node', () => {
    const watched = state('street_hustle', 45);
    const open = state('street_hustle', 45);
    // The courier van is inside the patrol cone; the control copy is moved into the open.
    open.nodes[1] = { ...open.nodes[1]!, x: 0.04, y: 0.04 };
    for (const heist of [watched, open]) {
      selectHeistNode(heist, 1);
      selectHeistCrew(heist, 0);
      expect(assignOrTake(heist).ok).toBe(true);
    }
    expect(nodeExposure(watched, watched.nodes[1]!)).toBeGreaterThanOrEqual(WATCH_EXPOSURE);
    expect(nodeExposure(open, open.nodes[1]!)).toBe(0);
    expect(pushChance(watched, watched.nodes[1]!)).toBeLessThan(pushChance(open, open.nodes[1]!));

    for (let index = 0; index < 10; index += 1) {
      tickHeist(watched, 120);
      tickHeist(open, 120);
    }
    expect(watched.noise).toBeGreaterThan(open.noise);
    expect(watched.heat).toBeGreaterThan(open.heat);
  });

  it('telegraphs the noise spike before it lands', () => {
    const heist = state();
    heist.noise = 40;
    expect(noiseTelegraph(heist)).toEqual({ level: 40, headroom: 60, imminent: false, alarm: false });
    heist.noise = 85;
    expect(noiseTelegraph(heist).imminent).toBe(true);
    expect(noiseTelegraph(heist).headroom).toBe(15);
    heist.alarm = true;
    expect(noiseTelegraph(heist).alarm).toBe(true);
    expect(noiseTelegraph(heist).imminent).toBe(true);
  });

  it('reads risk and reward straight off the node card data', () => {
    const vaultTemplate = HEIST_SKINS.syndicate_heist.nodes.find((node) => node.id === 'vault')!;
    expect(nodeRiskBand(vaultTemplate)).toBe('high');
    expect(nodeRiskBand(HEIST_SKINS.street_hustle.nodes[0]!)).toBe('low');

    const syndicate = state('syndicate_heist');
    const vault = syndicate.nodes.find((node) => node.id === 'vault')!;
    expect(nodeBounty(syndicate, vault)).toMatch(/^£/);

    const detective = state('detective_case');
    expect(nodeBounty(detective, detective.nodes[0]!)).toMatch(/EV$/);

    const street = state('street_hustle', 45);
    expect(nodeBounty(street, street.nodes.find((node) => node.id === 'patrol')!)).toBe('NO HAUL');
  });

  it('reports the watch count and cone count in the result metrics', () => {
    const heist = state('street_hustle', 45);
    const summary = summarizeHeist(heist);
    expect(summary.metrics.sightlines).toBe(1);
    expect(summary.metrics.watched).toBeGreaterThanOrEqual(1);
    expect(summary.metrics.watched).toBeLessThanOrEqual(heist.nodes.length);
  });

  it('keeps every node and all five actions inside their panels from 360px to 4K', () => {
    for (const [w, h] of [[360, 280], [1280, 720], [1920, 1080], [3840, 2160]] as const) {
      const layout = computeHeistLayout(w, h);
      expect(layout.actions).toHaveLength(5);
      expect(layout.map.w).toBeGreaterThan(0);
      expect(layout.side.w).toBeGreaterThan(0);
      expect(layout.map.y + layout.map.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      for (const skinId of SKIN_IDS) {
        for (const node of HEIST_SKINS[skinId].nodes) {
          const rect = nodeRect(layout, {
            ...node,
            label: node.label,
            progress: 0,
            secured: false,
            collected: false,
            assignedCrewId: null,
          });
          expect(rect.x).toBeGreaterThanOrEqual(layout.map.x);
          expect(rect.y).toBeGreaterThanOrEqual(layout.map.y);
          expect(rect.x + rect.w).toBeLessThanOrEqual(layout.map.x + layout.map.w + 0.01);
          expect(rect.y + rect.h).toBeLessThanOrEqual(layout.map.y + layout.map.h + 0.01);
          expect(rect.w).toBeGreaterThanOrEqual(74);
          expect(rect.h).toBeGreaterThanOrEqual(48);
        }
      }
      for (let index = 1; index < layout.actions.length; index += 1) {
        const previous = layout.actions[index - 1]!;
        const current = layout.actions[index]!;
        expect(current.x).toBeGreaterThanOrEqual(previous.x + previous.w - 0.01);
      }
      // Crew slots stay inside the side panel and never overlap each other, even stacked 2×2.
      expect(layout.crewSlots).toHaveLength(4);
      for (const slot of layout.crewSlots) {
        expect(slot.x).toBeGreaterThanOrEqual(layout.side.x);
        expect(slot.y).toBeGreaterThanOrEqual(layout.side.y);
        expect(slot.x + slot.w).toBeLessThanOrEqual(layout.side.x + layout.side.w + 0.01);
        expect(slot.y + slot.h).toBeLessThanOrEqual(layout.side.y + layout.side.h + 0.01);
        expect(slot.w).toBeGreaterThan(30);
      }
      for (let a = 0; a < layout.crewSlots.length; a += 1) {
        for (let b = a + 1; b < layout.crewSlots.length; b += 1) {
          const first = layout.crewSlots[a]!;
          const second = layout.crewSlots[b]!;
          const overlapX = Math.min(first.x + first.w, second.x + second.w) - Math.max(first.x, second.x);
          const overlapY = Math.min(first.y + first.h, second.y + second.h) - Math.max(first.y, second.y);
          expect(overlapX <= 0 || overlapY <= 0).toBe(true);
        }
      }
      const last = layout.actions[layout.actions.length - 1]!;
      expect(last.x + last.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
    }
  });
});
