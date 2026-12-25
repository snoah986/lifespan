/** The shell with a stand-in canvas: every court draws at every shape of screen, plays by mouse alone, and stops when paused. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HarnessSession } from '../harness/session';
import type { MinigameHandle, MinigameInput } from '../types';
import courtroomTrial, { COURTROOM_TRIAL_ID } from './index';
import type { CourtroomTrialGame } from './game';
import { PAGE, cardAt, deciderAt, tableSlot, thoughtAt, witnessAt, JUROR } from './layout';
import { lookingUp, nextDue, type Sim } from './sim';
import type { ProsecutionCase } from './caseTypes';
import { COURTS, courtInput } from './testFixtures';

let shapes: string[] = []; let bad = 0; let words: string[] = []; let recording = false; let keep: CourtroomTrialGame | null = null;
const makeCtx = (): unknown => new Proxy({ globalAlpha: 1 } as Record<string, unknown>, {
  get(own, name) {
    if (name in own) return own[name as string];
    if (name === 'measureText') return (t: string) => ({ width: t.length * 9 });
    return (...a: unknown[]) => { if (a.some((v) => typeof v === 'number' && !Number.isFinite(v))) bad++; if (name === 'fillText') words.push(String(a[0])); if (recording) shapes.push(`${String(name)}${a.join()}`); };
  },
  set(own, name, value) { own[name as string] = value; return true; },
});
const was = globalThis.document;
beforeEach(() => { shapes = []; recording = false; words = []; bad = 0; keep = null; (globalThis as { document: unknown }).document = { createElement: () => ({ style: {}, dataset: {}, setAttribute() {}, remove() {}, getContext: () => makeCtx(), width: 0, height: 0 }) }; });
afterEach(() => { (globalThis as { document: unknown }).document = was; });

async function mount(input: MinigameInput, width: number, height: number): Promise<HarnessSession> {
  const module = { ...courtroomTrial, mount: (...a: Parameters<typeof courtroomTrial.mount>): MinigameHandle => { const h = courtroomTrial.mount(...a); keep = h as CourtroomTrialGame; return h; } };
  const session = new HarnessSession(() => module, input, { frameMs: 1000 / 30 }); const host = { clientWidth: width, clientHeight: height, children: [], appendChild() {}, removeChild() {}, replaceChildren() {}, getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }) };
  await session.mount(host as unknown as HTMLElement); return session;
}
/** Where a person with a mouse and their wits about them would click now, in the 1600 by 900 room. */
function wouldClick(s: Sim): readonly [number, number] | null {
  const p = s.play; const x = s.exchange;
  if (x) return x.trap && x.state === 'open' && x.t > 250 ? (s.config.mode === 'hearing' ? [1450, 850] : [witnessAt(s).x, witnessAt(s).y]) : null;
  if (p.kind === 'cross' && p.mode === 'talk') { if (p.line !== p.lie || p.lineMs < 550) return null; if (p.paper) { const q = p.paper.spots[p.clue]!; return [PAGE.x + q.x * PAGE.r, PAGE.y + q.y * PAGE.r]; } const at = tableSlot(s.table.indexOf(p.clue), s.table.length); return [at.x, at.y + 30]; }
  if (p.kind === 'order' && p.mode === 'look') { const at = tableSlot(s.table.indexOf(nextDue(s.theCase as ProsecutionCase, p)), s.table.length); return [at.x, at.y]; }
  if (p.kind === 'ask' && p.mode === 'think') { const at = p.eyes === p.asker ? thoughtAt(p.honest) : deciderAt(s, p.asker); return [at.x, at.y]; }
  if (p.kind === 'closing' && p.mode === 'plead') { if (p.choice !== p.wants) { const at = cardAt(p.wants, p.cards.length); return [at.x, at.y]; } return lookingUp(p) ? [JUROR.x, JUROR.y] : null; }
  return null;
}

describe('on the screen', () => {
  it('is the module the careers data points at', () => { expect(courtroomTrial.id).toBe(COURTROOM_TRIAL_ID); expect(courtroomTrial.id).toBe('courtroom_trial'); expect(courtroomTrial.archetype).toBe('courtroom_trial'); });
  it('draws every court in every city to the end, at every shape of screen, never a broken number', async () => {
    const screens = [[1280, 720], [1920, 1080], [2560, 1600], [3840, 2160], [800, 1000]] as const; let k = 0;
    for (let i = 0; i < COURTS.length; i++) for (const city of ['london', 'new_york', 'berlin'] as const) {
      const [w, h] = screens[k++ % 5]!; const session = await mount(courtInput(i, { targetDurationSec: 30, city, year: [1950, 1984, 2024][k % 3]!, sessionId: `s${k}` }), w, h);
      for (let s = 0; s < 34; s++) { session.advance(1000); if (s % 5 === 2) for (const kind of ['down', 'up'] as const) session.pointer(w * 0.5, h * 0.55, kind); }
      const what = `${COURTS[i]!.id} ${city}`; expect(session.error, what).toBeNull(); expect(session.finished, what).toBe(true); expect(bad, what).toBe(0); expect(words.some((t) => /undefined|NaN|_/.test(t)), what).toBe(false); session.destroy();
    }
  }, 120000);
  it('can be won with nothing but a mouse', async () => {
    for (let i = 0; i < COURTS.length; i++) {
      const session = await mount(courtInput(i, { targetDurationSec: 45 }), 1920, 1080); let rest = 0;
      for (let f = 0; f < 47 * 30 && !session.finished; f++) { session.step(1000 / 30); if (--rest > 0) continue; const at = wouldClick(keep!.sim); if (at) { for (const kind of ['down', 'up'] as const) session.pointer(at[0] * 1.2, at[1] * 1.2, kind); rest = 9; } }
      for (let f = 0; f < 90 && !session.finished; f++) session.step(1000 / 30);
      expect(session.finished, COURTS[i]!.id).toBe(true); expect(session.result!.metrics.won, `${COURTS[i]!.id} ${session.result!.score}`).toBe(1); session.destroy();
    }
  }, 120000);
  it('stands still while paused and picks up where it was', async () => {
    const session = await mount(courtInput(0), 1280, 720); session.advance(4000); const before = session.snapshot.debug!.metrics;
    session.action('pause', true); session.action('pause', false); recording = true; shapes = []; session.step(100); const a = shapes.slice(); shapes = []; session.step(100);
    expect(a.length).toBeGreaterThan(200); expect(shapes).toEqual(a); expect(session.snapshot.debug!.metrics).toEqual(before);
    session.action('pause', true); session.action('pause', false); shapes = []; session.step(100); session.step(100); expect(shapes.slice(0, a.length)).not.toEqual(a); session.destroy();
  });
});
