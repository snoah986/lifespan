/**
 * Preview of The Room, in real time: `npx vite src/minigames/interrogation_vetting`, then for example
 * `/preview.html?skin=press_ambush_1980s&job=actor&year=1985&city=london&seconds=75`.
 * Add `&auto=1` to watch a careful player (`auto=masher` for a hopeless one), or `&still=1` to move time by hand with `drive.advance(ms)`.
 */
import { HarnessSession } from '../harness/session';
import { createBot, type BotObservation } from '../kit';
import { MinigameInputSchema, type MinigameAction } from '../types';
import interviewRoom from './index';

const q = new URLSearchParams(location.search); const get = (k: string, d: string): string => q.get(k) ?? d;
const year = Number(get('year', '1955'));
const input = MinigameInputSchema.parse({
  sessionId: get('id', 'preview'), archetype: 'interrogation_vetting', skin: { id: get('skin', 'police_interview_1950s'), jobId: get('job', 'solicitor'), label: 'Preview', palette: `${Math.floor(year / 10) * 10}s` },
  intensity: 'standard', difficulty: Number(get('difficulty', '0.5')), year, city: get('city', 'london'), attributes: { memory: 13, stressTolerance: 12, empathy: 13 }, mastery: 6, targetDurationSec: Number(get('seconds', '75')), params: {},
});
const host = document.querySelector<HTMLDivElement>('#host')!;
// The session stops the browser's clock when it mounts, so keep hold of the real one.
const realNow = performance.now.bind(performance); const realFrame = window.requestAnimationFrame.bind(window);
const session = new HarnessSession(() => interviewRoom, input, { seed: get('seed', 'a') });
await session.mount(host);
const bot = q.has('auto') || q.has('still') ? createBot(q.get('auto') === 'masher' ? 'masher' : 'sensible', { seed: get('seed', 'a') }) : null;
const step = (): void => { if (session.finished) return; if (bot) for (const m of bot.poll(session.clock.nowMs, (session.snapshot.debug ?? undefined) as BotObservation | undefined)) session.action(m.action, m.pressed); session.step(1000 / 60); };
Object.assign(window, { drive: { session, advance: (ms: number) => { for (let t = 0; t < ms; t += 1000 / 60) step(); return session.clock.nowMs; } } });

const KEYS: Record<string, MinigameAction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'confirm', Space: 'confirm', Escape: 'back', KeyX: 'alt', ShiftLeft: 'alt', KeyP: 'pause' };
for (const kind of ['keydown', 'keyup'] as const) addEventListener(kind, (e) => { const a = KEYS[e.code]; if (a && !e.repeat) { e.preventDefault(); session.action(a, kind === 'keydown'); } });
for (const [name, kind] of [['pointerdown', 'down'], ['pointermove', 'move'], ['pointerup', 'up']] as const) host.addEventListener(name, (e) => session.pointer(e.offsetX, e.offsetY, kind));
if (!q.has('still')) { let last = realNow(); const loop = (now: number): void => { for (let t = Math.min(100, now - last); t >= 1000 / 60 - 1; t -= 1000 / 60) { step(); last = now; } realFrame(loop); }; realFrame(loop); }
