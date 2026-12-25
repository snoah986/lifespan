/**
 * Preview of the show, in real time: `npx vite src/minigames/live_performance`, then for example
 * `/preview.html?place=club&year=1994&city=new_york&seconds=60`. Places are in skins.ts.
 * Add `&auto=1` to watch a careful player, or `&still=1` to move time by hand with `drive.advance(ms)`.
 */
import { HarnessSession } from '../harness/session';
import { createBot, type BotObservation } from '../kit';
import type { MinigameAction, MinigameInput } from '../types';
import livePerformance from './index';
import type { PlaceId } from './skins';
import { occasion } from './testFixtures';

const q = new URLSearchParams(location.search); const get = (k: string, d: string): string => q.get(k) ?? d;
const base = occasion(get('place', 'stadium') as PlaceId); const year = Number(get('year', String(base.year)));
const input: MinigameInput = { ...base, year, city: get('city', 'london') as MinigameInput['city'], difficulty: Number(get('difficulty', '0.5')), targetDurationSec: Number(get('seconds', '60')), context: { reputation: Number(get('rep', '60')), clout: 50, policyPlanks: get('planks', 'housing,health,transport').split(','), city: 'london', year } };
const host = document.querySelector<HTMLDivElement>('#host')!;
// The session stops the browser's clock when it mounts, so keep hold of the real one.
const realNow = performance.now.bind(performance); const realFrame = window.requestAnimationFrame.bind(window);
const session = new HarnessSession(() => livePerformance, input, { seed: get('seed', 'a') });
await session.mount(host);
const who = get('bot', 'sensible'); const seed = get('seed', 'a');
const bot = q.has('auto') || q.has('still') ? (who === 'practised' ? createBot('sensible', { seed, reactionMinMs: 160, reactionMaxMs: 240, errorRate: 0.05 }) : createBot(who as 'sensible', { seed })) : null;
const step = (): void => { if (session.finished) return; if (bot) for (const m of bot.poll(session.clock.nowMs, (session.snapshot.debug ?? undefined) as BotObservation | undefined)) session.action(m.action, m.pressed); session.step(1000 / 60); };
Object.assign(window, { drive: { session, advance: (ms: number) => { for (let t = 0; t < ms; t += 1000 / 60) step(); return session.clock.nowMs; } } });

const KEYS: Record<string, MinigameAction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'confirm', Space: 'confirm', Escape: 'back', KeyX: 'alt', ShiftLeft: 'alt', KeyP: 'pause' };
for (const kind of ['keydown', 'keyup'] as const) addEventListener(kind, (e) => { const a = KEYS[e.code]; if (a && !e.repeat) { e.preventDefault(); session.action(a, kind === 'keydown'); } });
for (const [name, kind] of [['pointerdown', 'down'], ['pointermove', 'move'], ['pointerup', 'up']] as const) host.addEventListener(name, (e) => session.pointer(e.offsetX, e.offsetY, kind));
addEventListener('resize', () => session.resize(innerWidth, innerHeight));
if (!q.has('still')) { let last = realNow(); const loop = (now: number): void => { for (let t = Math.min(100, now - last); t >= 1000 / 60 - 1; t -= 1000 / 60) { step(); last = now; } realFrame(loop); }; realFrame(loop); }
