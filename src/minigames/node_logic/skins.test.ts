import { describe, expect, it } from 'vitest';
import { NODE_SKIN_IDS, NODE_SKINS, resolveNodeSkin } from './skins';
import { sampleInput } from './testFixtures';

describe('node logic skins', () => {
  it('offers at least four workplaces with their own venue and load names', () => {
    expect(NODE_SKIN_IDS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(NODE_SKIN_IDS.map((id) => NODE_SKINS[id].venue)).size).toBe(NODE_SKIN_IDS.length);
    for (const id of NODE_SKIN_IDS) {
      const skin = NODE_SKINS[id];
      expect(skin.loadNames.length).toBeGreaterThanOrEqual(5);
      expect(skin.attributes).toHaveLength(3);
      expect(skin.palette.bg).not.toBe(skin.palette.text);
      expect(skin.palette.accent).not.toBe(skin.palette.bad);
    }
  });

  it('resolves career skins to a workplace and a decade palette', () => {
    const workshop = resolveNodeSkin(
      sampleInput({
        skin: { id: 'electrician_workshop_1950s', jobId: 'electrician', label: 'Electrician', palette: '1950s' },
      }),
    );
    expect(workshop.id).toBe('workshop');
    expect(workshop.venue).toContain('WORKSHOP');
    expect(workshop.palette.bg).toBe('#efe4c8');

    const theatre = resolveNodeSkin(
      sampleInput({
        skin: { id: 'theatre_electrics_1960s', jobId: 'theatre_electrician', label: 'Theatre electrician', palette: '1960s' },
      }),
    );
    expect(theatre.id).toBe('workshop');
    expect(theatre.palette.bg).toBe('#efe4c8');

    const power = resolveNodeSkin(
      sampleInput({
        skin: { id: 'substation_engineer_1970s', jobId: 'power_engineer', label: 'Power engineer', palette: '1970s' },
      }),
    );
    expect(power.id).toBe('power');
    expect(power.palette.bg).toBe('#2f2115');

    const factory = resolveNodeSkin(
      sampleInput({
        skin: {
          id: 'mill_maintenance_1980s',
          jobId: 'maintenance_electrician',
          label: 'Maintenance electrician',
          palette: '1980s',
        },
      }),
    );
    expect(factory.id).toBe('factory');
    expect(factory.palette.bg).toBe('#2f2115');

    const site = resolveNodeSkin(
      sampleInput({
        skin: { id: 'site_electrician_2000s', jobId: 'site_electrician', label: 'Site electrician', palette: '2000s' },
      }),
    );
    expect(site.id).toBe('factory');
    expect(site.palette.bg).toBe('#1e2b2d');

    const rack = resolveNodeSkin(
      sampleInput({
        skin: { id: 'server_floor_2020s', jobId: 'data_centre_engineer', label: 'Data centre engineer', palette: '2020s' },
      }),
    );
    expect(rack.id).toBe('data_centre');
    expect(rack.palette.bg).toBe('#232a31');
  });

  it('keeps the same workplace when a different era uses the same job', () => {
    const early = resolveNodeSkin(
      sampleInput({ skin: { id: 'substation_engineer_1970s', jobId: 'power_engineer', label: 'Power engineer', palette: '1970s' } }),
    );
    const late = resolveNodeSkin(
      sampleInput({ skin: { id: 'substation_engineer_2020s', jobId: 'power_engineer', label: 'Power engineer', palette: '2020s' } }),
    );
    expect(late.id).toBe(early.id);
    expect(late.venue).toBe(early.venue);
    expect(late.palette.bg).not.toBe(early.palette.bg);
  });
});
