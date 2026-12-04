import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import {
  CONSISTENCY_DANGER,
  LEDGER_DANGER,
  SUSPICION_DANGER,
  availableStances,
  bluffRead,
  boldBluffChance,
  calculatedBluffChance,
  createInterrogationState,
  executeStance,
  leverageTag,
  subjectComposure,
  subjectTell,
  summarizeInterrogation,
} from './logic';
import { computeInterrogationLayout } from './game';
import { INTERROGATION_SKINS, stanceLabel, type InterrogationSkinId } from './skins';
import { sampleInput, seeded } from './testFixtures';

function state(id: InterrogationSkinId = 'police_interview') {
  return createInterrogationState(sampleInput(), INTERROGATION_SKINS[id], seeded(1));
}

function roll(value: number): RandomStream {
  return { next: () => value } as unknown as RandomStream;
}

describe('interrogation readability', () => {
  it('reads composure as the inverse of stress', () => {
    const ig = state();
    ig.stress = 30;
    expect(subjectComposure(ig)).toBe(70);
    ig.stress = 0;
    expect(subjectComposure(ig)).toBe(100);
    ig.stress = 140;
    expect(subjectComposure(ig)).toBe(0);
  });

  it('gives the subject a steady, guarded or sweating tell', () => {
    const ig = state();
    ig.stress = 20;
    ig.suspicion = 20;
    expect(subjectTell(ig)).toMatchObject({ tone: 'steady', label: 'STEADY' });
    ig.stress = 50;
    expect(subjectTell(ig).tone).toBe('guarded');
    ig.stress = 70;
    expect(subjectTell(ig).tone).toBe('sweating');
    ig.stress = 20;
    ig.suspicion = 70;
    expect(subjectTell(ig).tone).toBe('sweating');
    expect(subjectTell(ig).composure).toBe(80);
  });

  it('quotes bluff odds that the resolution actually rolls', () => {
    const ig = state();
    const prompt = ig.activePrompt!;
    const chance = calculatedBluffChance(ig, prompt);
    expect(chance).toBeGreaterThan(0);
    expect(chance).toBeLessThan(1);

    const win = state();
    const won = calculatedBluffChance(win, win.activePrompt!);
    const landedBefore = win.stats.bluffsLanded;
    executeStance(win, 'calculated_bluff', roll(Math.max(0, won - 0.0001)));
    expect(win.stats.bluffsLanded).toBe(landedBefore + 1);

    const loss = state();
    const lost = calculatedBluffChance(loss, loss.activePrompt!);
    const caughtBefore = loss.stats.bluffsCaught;
    executeStance(loss, 'calculated_bluff', roll(Math.min(0.9999, lost + 0.0001)));
    expect(loss.stats.bluffsCaught).toBe(caughtBefore + 1);
  });

  it('slashes the odds when the room holds hard proof and rewards a fresh window', () => {
    const ig = state();
    const prompt = ig.activePrompt!;
    const open = calculatedBluffChance(ig, prompt);
    const withProof = calculatedBluffChance(ig, { ...prompt, hasProof: true });
    expect(open).toBeGreaterThan(withProof);
    expect(withProof).toBeLessThan(0.15);

    const stale = state();
    stale.activePrompt!.patienceMs = 0;
    expect(calculatedBluffChance(ig, prompt)).toBeGreaterThan(calculatedBluffChance(stale, stale.activePrompt!));

    const bold = boldBluffChance(ig, prompt);
    expect(bold).toBeGreaterThanOrEqual(0);
    expect(boldBluffChance(ig, { ...prompt, hasProof: true })).toBeLessThan(bold);
  });

  it('turns a chance into a plain read', () => {
    expect(bluffRead(0.7)).toBe('strong');
    expect(bluffRead(0.4)).toBe('even');
    expect(bluffRead(0.1)).toBe('thin');
    expect(bluffRead(0.7, true)).toBe('suicidal');
    expect(bluffRead(0.1, true)).toBe('suicidal');
  });

  it('spells out the leverage in the room', () => {
    const ig = state();
    const tag = leverageTag(ig, ig.activePrompt);
    expect(tag).toContain(ig.activePrompt!.hasProof ? 'PROOF' : 'NO PROOF');
    expect(tag).toContain('LEDGER CLEAN');
    ig.quidProQuo = LEDGER_DANGER + 5;
    expect(leverageTag(ig, null)).toContain('LEDGER HOT');

    const lobby = state('backroom_lobby');
    expect(leverageTag(lobby, null)).toContain('CLAUSES');
    expect(summarizeInterrogation(lobby).metrics.quidProQuo).toBe(0);
  });

  it('keeps the danger thresholds in a readable order', () => {
    expect(CONSISTENCY_DANGER).toBeGreaterThan(0);
    expect(CONSISTENCY_DANGER).toBeLessThan(SUSPICION_DANGER);
    expect(SUSPICION_DANGER).toBeLessThan(100);
    expect(LEDGER_DANGER).toBeGreaterThan(0);
    expect(LEDGER_DANGER).toBeLessThan(100);
  });

  it('keeps six labelled stances and the speed chip inside the canvas from 360px to 4K', () => {
    expect(availableStances()).toHaveLength(6);
    for (const stance of availableStances()) expect(stanceLabel(stance).length).toBeGreaterThan(0);
    for (const [w, h] of [[360, 280], [1280, 720], [1920, 1080], [3840, 2160]] as const) {
      const layout = computeInterrogationLayout(w, h);
      expect(layout.actions).toHaveLength(6);
      expect(layout.room.y + layout.room.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      expect(layout.side.y + layout.side.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      for (const action of layout.actions) {
        expect(action.x).toBeGreaterThanOrEqual(layout.footer.x);
        expect(action.x + action.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
        expect(action.w).toBeGreaterThan(layout.fonts.tiny * 3);
      }
      expect(layout.actions.at(-1)!.x + layout.actions.at(-1)!.w).toBeLessThanOrEqual(layout.speedButton.x + 0.01);
      expect(layout.speedButton.x + layout.speedButton.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
    }
  });
});
