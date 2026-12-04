import { describe, expect, it } from 'vitest';
import heistOps from './index';
import { computeHeistLayout, nodeRect } from './game';
import { HEIST_SKINS } from './skins';

describe('heist module entry', () => {
  it('registers the module and archetype', () => {
    expect(heistOps.id).toBe('heist_ops');
    expect(heistOps.archetype).toBe('heist_ops');
    expect(typeof heistOps.mount).toBe('function');
    expect(typeof heistOps.autoResolve).toBe('function');
  });

  it('lays out map, side, four actions and crew slots, with nodes inside the map', () => {
    for (const [w, h] of [[1280, 720], [1024, 640], [360, 280]] as const) {
      const layout = computeHeistLayout(w, h);
      expect(layout.map.w).toBeGreaterThan(0);
      expect(layout.side.w).toBeGreaterThan(0);
      expect(layout.map.y + layout.map.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      expect(layout.actions).toHaveLength(4);
      expect(layout.crewSlots).toHaveLength(4);
      expect(layout.pauseButton.x).toBeGreaterThanOrEqual(layout.header.x);
      expect(layout.speedButton.x + layout.speedButton.w).toBeLessThanOrEqual(layout.header.x + layout.header.w + 0.01);
      for (const action of layout.actions) {
        expect(action.x).toBeGreaterThanOrEqual(layout.footer.x);
        expect(action.x + action.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
      }
      for (const node of HEIST_SKINS.syndicate_heist.nodes) {
        const rect = nodeRect(layout, { ...node, label: node.label, progress: 0, secured: false, collected: false, assignedCrewId: null });
        expect(rect.x).toBeGreaterThanOrEqual(layout.map.x);
        expect(rect.y).toBeGreaterThanOrEqual(layout.map.y);
        expect(rect.x + rect.w).toBeLessThanOrEqual(layout.map.x + layout.map.w + 0.01);
        expect(rect.y + rect.h).toBeLessThanOrEqual(layout.map.y + layout.map.h + 0.01);
      }
      expect(layout.fonts.tiny).toBeGreaterThan(0);
      expect(layout.fonts.title).toBeGreaterThan(layout.fonts.small);
    }
  });
});
