import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import {
  HEIST_OPS_ID,
  abortOrExtract,
  assignOrTake,
  buildHeistResult,
  createHeistConfig,
  createHeistState,
  executeHeistAction,
  heistScore,
  requiredObjectives,
  selectHeistCrew,
  selectHeistNode,
  summarizeHeist,
  tickHeist,
  toggleSpeed,
  useSpecial,
} from './logic';
import { HEIST_SKINS, type HeistSkinId } from './skins';
import { sampleInput } from './testFixtures';

function state(id: HeistSkinId = 'syndicate_heist', duration = 100) {
  return createHeistState(sampleInput({ targetDurationSec: duration }), HEIST_SKINS[id]);
}

describe('heist ops logic', () => {
  it('uses world context and deterministic fallbacks', () => {
    const linked = state('detective_case');
    expect(linked.context.caseId).toBe('CASE-WORLD-0042');
    expect(linked.context.suspectId).toBe('suspect_hale');
    expect(linked.context.witnessIds).toEqual(['witness_reed', 'witness_voss']);
    expect(linked.context.forensicClues).toEqual(['cctv clock drift', 'partial fingerprint']);
    expect(linked.caseFile.evidenceStrength).toBe(0);
    expect(linked.crew[0]!.name).toBe('Mara Voss');

    const fallback = createHeistState(sampleInput({ context: undefined, sessionId: 'fallback' }), HEIST_SKINS.street_hustle);
    expect(fallback.context.caseId).toMatch(/^CASE-\d{4}-/);
    expect(fallback.context.suspectId).toMatch(/^suspect_/);
    expect(fallback.context.witnessIds.length).toBeGreaterThan(0);
    expect(fallback.context.forensicClues.length).toBeGreaterThan(0);
    expect(fallback.context.stolenAmount).toBeGreaterThan(0);
  });

  it('clamps routine and high-stakes durations and enables speed only on long ops', () => {
    const street = createHeistConfig(sampleInput({ targetDurationSec: 150 }), HEIST_SKINS.street_hustle);
    const syndicate = createHeistConfig(sampleInput({ targetDurationSec: 30 }), HEIST_SKINS.syndicate_heist);
    expect(street.sessionSeconds).toBe(45);
    expect(street.speedEnabled).toBe(false);
    expect(syndicate.sessionSeconds).toBe(90);
    expect(syndicate.speedEnabled).toBe(true);
  });

  it('assigns a matched specialist, secures the node and takes the evidence', () => {
    const heist = state('syndicate_heist');
    selectHeistNode(heist, 0);
    selectHeistCrew(heist, 1);
    expect(assignOrTake(heist).ok).toBe(true);
    for (let index = 0; index < 100 && !heist.nodes[0]!.secured; index++) tickHeist(heist, 100);
    expect(heist.nodes[0]!.secured).toBe(true);
    expect(heist.stats.secured).toBe(1);
    const before = heist.evidence;
    expect(assignOrTake(heist).ok).toBe(true);
    expect(heist.nodes[0]!.collected).toBe(true);
    expect(heist.evidence).toBeGreaterThan(before);
    expect(heist.stats.collected).toBe(1);
  });

  it('runs the street snatch and the laundering bribe/cool specials', () => {
    const street = state('street_hustle', 35);
    street.selectedNode = 0;
    expect(useSpecial(street).ok).toBe(true);
    expect(street.nodes[0]!.progress).toBeGreaterThan(0);
    expect(street.stats.specials).toBe(1);

    const launder = state('turf_launder', 75);
    launder.heat = 70;
    launder.trace = 70;
    const heat = launder.heat;
    const trace = launder.trace;
    expect(useSpecial(launder).ok).toBe(true);
    expect(launder.heat).toBeLessThan(heat);
    expect(launder.trace).toBeLessThan(trace);
    expect(launder.stats.bribes).toBe(1);
  });

  it('files a warrant only once the detective has enough evidence', () => {
    const detective = state('detective_case');
    expect(useSpecial(detective).ok).toBe(true);
    expect(detective.finished).toBe(false);
    detective.evidence = detective.skin.caseThreshold;
    expect(useSpecial(detective).ok).toBe(true);
    expect(detective.finished).toBe(true);
    expect(detective.reason).toBe('success');
    expect(detective.caseFile.arrestable).toBe(true);
    expect(detective.stats.warrants).toBe(1);
  });

  it('extracts successfully when the required objectives are already taken', () => {
    const street = state('street_hustle', 35);
    street.stats.collected = requiredObjectives(street);
    expect(abortOrExtract(street).ok).toBe(true);
    expect(street.reason).toBe('success');
    expect(street.skin.winLabel).toBe('CLEAN GETAWAY');
  });

  it('requires the loading bay before a syndicate extraction', () => {
    const syndicate = state('syndicate_heist');
    syndicate.stats.collected = requiredObjectives(syndicate);
    expect(abortOrExtract(syndicate).ok).toBe(false);
    syndicate.nodes.find((node) => node.id === 'exit')!.secured = true;
    expect(abortOrExtract(syndicate).ok).toBe(true);
    expect(syndicate.reason).toBe('success');
  });

  it('busts when the response clock runs out and supports speed toggling', () => {
    const heist = state('syndicate_heist');
    expect(toggleSpeed(heist).ok).toBe(true);
    expect(heist.speed).toBe(2);
    heist.responseMs = 0;
    expect(tickHeist(heist, 16).reason).toBe('busted');
    expect(heist.finished).toBe(true);
  });

  it('executes all four actions and ends with a valid result', () => {
    const heist = state('syndicate_heist');
    heist.selectedNode = 0;
    heist.selectedCrew = 1;
    expect(executeHeistAction(heist, 'assign').ok).toBe(true);
    expect(executeHeistAction(heist, 'special').ok).toBe(true);
    expect(executeHeistAction(heist, 'speed').ok).toBe(true);
    heist.stats.collected = requiredObjectives(heist);
    heist.nodes.find((node) => node.id === 'exit')!.secured = true;
    expect(executeHeistAction(heist, 'abort').ok).toBe(true);
    const built = buildHeistResult(heist, sampleInput(), 12_000, false);
    expect(MinigameResultSchema.safeParse(built).success).toBe(true);
    expect(built.score).toBeGreaterThanOrEqual(0);
    expect(built.score).toBeLessThanOrEqual(1);
    expect(built.metrics.caseOpened).toBeDefined();
    expect(HEIST_OPS_ID).toBe('heist_ops');
  });

  it('keeps score bounded and caps auto-resolved results', () => {
    const heist = state('syndicate_heist');
    heist.loot = 99_999;
    heist.heat = 0;
    heist.noise = 0;
    heist.responseMs = heist.config.responseSeconds * 1000;
    heist.stats.collected = requiredObjectives(heist);
    heist.reason = 'success';
    expect(heistScore(heist)).toBeLessThanOrEqual(1);
    expect(heistScore(heist)).toBeGreaterThan(0.4);
    const summary = summarizeHeist(heist);
    expect(summary.metrics.sessionSeconds).toBe(100);
    const auto = buildHeistResult(heist, sampleInput(), 1000, true);
    expect(auto.score).toBeLessThanOrEqual(0.7);
    expect(auto.attributeGains).toEqual({});
  });
});
