/**
 * Preview of the Break-In, in real time: `npx vite src/minigames/heist_ops`, then for example
 * `/preview.html?venue=house&year=1964&city=new_york&seconds=90`.
 * Add `&auto=1` to watch a careful player (`auto=masher` for a hopeless one), or `&still=1` to move time by hand with `drive.advance(ms)`.
 */
import { HarnessSession } from '../harness/session';
import type { BotObservation } from '../kit';
import type { MinigameAction, MinigameInput } from '../types';
import heistOps from './index';
import type { VenueId } from './skins';
import { occasion, player } from './testFixtures';

const q = new URLSearchParams(location.search); const get = (k: string, d: string): string => q.get(k) ?? d;
const venue = get('venue', 'house') as VenueId; const usual = occasion(venue, { year: Number(get('year', '1964')) });
const input = { ...usual, sessionId: get('id', 'preview'), city: get('city', 'london') as MinigameInput['city'], difficulty: Number(get('difficulty', '0.5')), targetDurationSec: Number(get('seconds', String(usual.targetDurationSec))) };
const host = document.querySelector<HTMLDivElement>('#host')!;
// The session stops the browser's clock when it mounts, so keep hold of the real one.
const realNow = performance.now.bind(performance); const realFrame = window.requestAnimationFrame.bind(window);
const session = new HarnessSession(() => heistOps, input, { seed: get('seed', 'a') });
await session.mount(host);
const bot = q.has('auto') || q.has('still') ? player(q.get('auto') === 'masher' ? 'masher' : q.get('auto') === 'idle' ? 'idle' : 'practised', get('seed', 'a')) : null;
const step = (): void => { if (session.finished) return; if (bot) for (const m of bot.poll(session.clock.nowMs, (session.snapshot.debug ?? undefined) as BotObservation | undefined)) session.action(m.action, m.pressed); session.step(1000 / 60); };
Object.assign(window, { drive: { session, advance: (ms: number) => { for (let t = 0; t < ms; t += 1000 / 60) step(); return JSON.stringify(session.snapshot.debug?.status); } } });

const KEYS: Record<string, MinigameAction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'confirm', Space: 'confirm', Escape: 'back', KeyX: 'alt', ShiftLeft: 'alt', BracketRight: 'tab_next', BracketLeft: 'tab_prev', KeyP: 'pause' };
for (const kind of ['keydown', 'keyup'] as const) addEventListener(kind, (e) => { const a = KEYS[e.code]; if (a && !e.repeat) { e.preventDefault(); session.action(a, kind === 'keydown'); } });
for (const [name, kind] of [['pointerdown', 'down'], ['pointermove', 'move'], ['pointerup', 'up']] as const) host.addEventListener(name, (e) => session.pointer(e.offsetX, e.offsetY, kind));
if (!q.has('still')) { let last = realNow(); const loop = (now: number): void => { for (let t = Math.min(100, now - last); t >= 1000 / 60 - 1; t -= 1000 / 60) { step(); last = now; } realFrame(loop); }; realFrame(loop); }
