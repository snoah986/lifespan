/** The shell with a stand-in canvas: every room draws at every shape of screen, by mouse as well, and stays put when paused. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HarnessSession } from '../harness/session';
import type { MinigameInput } from '../types';
import orderJuggling from './index';
import { venueInput } from './testFixtures';
import { VENUE_IDS } from './venues';

let shapes: string[] = []; let bad = 0; let words: string[] = []; let recording = false;
const makeCtx = (): unknown => new Proxy({ globalAlpha: 1 } as Record<string, unknown>, {
  get(own, name) {
    if (name in own) return own[name as string];
    if (name === 'measureText') return (t: string) => ({ width: t.length * 9 });
    if (name === 'createLinearGradient' || name === 'createRadialGradient') return (...a: number[]) => { if (a.some((v) => !Number.isFinite(v))) bad++; return { addColorStop() {} }; };
    return (...a: unknown[]) => { if (a.some((v) => typeof v === 'number' && !Number.isFinite(v))) bad++; if (name === 'fillText') words.push(String(a[0])); if (recording) shapes.push(`${String(name)}${a.join()}`); };
  },
  set(own, name, value) { own[name as string] = value; return true; },
});
const was = globalThis.document;
beforeEach(() => {
  shapes = []; recording = false; words = []; bad = 0;
  (globalThis as { document: unknown }).document = { createElement: () => ({ style: {}, dataset: {}, setAttribute() {}, remove() {}, getContext: () => makeCtx(), width: 0, height: 0 }) };
});
afterEach(() => { (globalThis as { document: unknown }).document = was; });

async function mount(input: MinigameInput, width: number, height: number): Promise<HarnessSession> {
  const session = new HarnessSession(() => orderJuggling, input, { frameMs: 1000 / 30 });
  const host = { clientWidth: width, clientHeight: height, children: [], appendChild() {}, removeChild() {}, replaceChildren() {}, getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }) };
  await session.mount(host as unknown as HTMLElement);
  return session;
}

describe('on the screen', () => {
  it('draws every room through to the end at every shape of screen, never a broken number', async () => {
    const screens = [[1280, 720], [1920, 1080], [2560, 1600], [3840, 2160], [800, 1000]] as const;
    for (const [i, id] of VENUE_IDS.entries()) {
      const [w, h] = screens[i % 5]!; const session = await mount(venueInput(id, { targetDurationSec: 30, city: (['london', 'new_york', 'berlin'] as const)[i % 3]! }), w, h);
      for (let s = 0; s < 34; s++) { session.advance(1000); if (s % 7 === 2) for (const kind of ['down', 'up'] as const) session.pointer(w * 0.4, h * 0.5, kind); }
      expect(session.error, id).toBeNull();
      expect(session.finished, id).toBe(true);
      expect(bad, id).toBe(0);
      expect(words.some((t) => /undefined|NaN/.test(t)), id).toBe(false);
      session.destroy();
    }
  }, 120000);
  it('stands still while paused and picks up where it was', async () => {
    const session = await mount(venueInput('cafe'), 1280, 720);
    session.advance(4000);
    const before = session.snapshot.debug!.metrics;
    session.action('pause', true); session.action('pause', false);
    recording = true; shapes = []; session.step(100); const a = shapes.slice(); shapes = []; session.step(100);
    expect(a.length).toBeGreaterThan(200);
    expect(shapes.slice(-200)).toEqual(a.slice(-200));
    expect(session.snapshot.debug!.metrics).toEqual(before);
    session.destroy();
  });
});
