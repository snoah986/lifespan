/**
 * The minigame standard, measured (docs/MINIGAME_STANDARD.md).
 *
 * Plays a real, mounted game with no screen: a recording canvas notes every shape and word drawn, a hand-cranked clock
 * moves time, and test players press the buttons a person could. What a machine cannot judge (does it fit the job, is
 * it fun) is the scorecard in the document; everything here is a yes or no.
 */
import { createBot, type Bot, type BotObservation, type BotOptions } from '../kit/bot';
import { MINIGAME_ACTIONS, MinigameResultSchema, type MinigameAction, type MinigameInput, type MinigameModule, type MinigameResult } from '../types';
import { HIDDEN_ATTRIBUTE_IDS } from '../../engine/attributes';
import { HarnessSession } from './session';

// ---------------------------------------------------------------------------------------------------------------------
// A canvas that remembers

export interface Picture { shapes: string[]; words: string[]; colours: Set<string> }
const empty = (): Picture => ({ shapes: [], words: [], colours: new Set() });
const SHAPES = new Set(['fillRect', 'strokeRect', 'rect', 'roundRect', 'arc', 'ellipse', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'translate', 'rotate', 'setTransform', 'transform', 'drawImage']);

const NOTHING = (): undefined => undefined;

class RecordingCanvas {
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  width = 1280;
  height = 720;
  parentNode: RecordingHost | null = null;
  tagName = 'CANVAS';
  private readonly context: CanvasRenderingContext2D;
  constructor(private readonly page: RecordingPage) {
    const gradient = { addColorStop: (_: number, c: string) => { page.picture.colours.add(c); } };
    const store: Record<string, unknown> = { font: '16px sans-serif' };
    // Only the first use of a name goes through the proxy; after that it is an ordinary property, which is far quicker.
    const settle = (on: unknown, prop: string, value: unknown): unknown => { Object.defineProperty(on, prop, { value, writable: true, configurable: true, enumerable: true }); return value; };
    const context = Object.create(new Proxy(store, {
      get: (target, prop, ctx: { font?: unknown }) => {
        if (typeof prop !== 'string') return undefined;
        if (prop === 'canvas') return this;
        if (prop in target) return target[prop];
        if (prop.startsWith('create')) return () => gradient;
        if (prop === 'measureText') return (t: string) => ({ width: String(t).length * Number(/(\d+(?:\.\d+)?)px/.exec(String(ctx.font))?.[1] ?? 12) * 0.55 });
        if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
        if (prop === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
        if (prop === 'getLineDash') return () => [];
        const kind = prop === 'fillText' ? 1 : SHAPES.has(prop) ? 2 : 0;
        const spin = prop === 'rotate' ? 50 : 1;
        const method = kind === 0 ? NOTHING : (...args: unknown[]) => {
          if (!page.recording) return undefined;
          if (kind === 1) page.picture.words.push(String(args[0] ?? ''));
          else page.picture.shapes.push(`${prop} ${args.map((x) => (typeof x === 'number' ? Math.round(x * spin) : '')).join(' ')}`);
          return undefined;
        };
        return settle(ctx, prop, method);
      },
      set: (_target, prop, value, ctx) => { settle(ctx, prop as string, value); return true; },
    })) as Record<string, unknown>;
    for (const prop of ['fillStyle', 'strokeStyle']) {
      let now: unknown = '#000000';
      Object.defineProperty(context, prop, { get: () => now, set: (value: unknown) => { now = value; if (page.recording && typeof value === 'string') page.picture.colours.add(value); } });
    }
    this.context = context as unknown as CanvasRenderingContext2D;
  }
  getContext(kind: string): CanvasRenderingContext2D | null { return kind === '2d' ? this.context : null; }
  setAttribute(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
  remove(): void { this.parentNode?.removeChild(this); }
  getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 }; }
}
class RecordingHost {
  children: unknown[] = [];
  clientWidth = 1280;
  clientHeight = 720;
  style: Record<string, string> = {};
  appendChild<T>(child: T): T { (child as { parentNode?: RecordingHost }).parentNode = this; this.children.push(child); return child; }
  removeChild<T>(child: T): T { this.children = this.children.filter((c) => c !== child); return child; }
  replaceChild<T>(next: T, old: unknown): T { this.children = this.children.map((c) => (c === old ? next : c)); (next as { parentNode?: RecordingHost }).parentNode = this; return next; }
  replaceChildren(): void { this.children = []; }
  getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 }; }
  focus(): void {}
}
/** The page a game is mounted into, and what it has drawn in the current frame. */
class RecordingPage {
  picture = empty();
  /** Most frames only need to be played, not looked at. */
  recording = true;
  readonly host = new RecordingHost();
  /** Things put on the page that are not a canvas: a game built from page furniture is a form. */
  get elements(): number { return this.host.children.filter((c) => !(c instanceof RecordingCanvas)).length; }
  private readonly saved = new Map<string, PropertyDescriptor | undefined>();
  open(): void {
    const put = (key: string, value: unknown) => { this.saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value }); };
    put('document', { createElement: (tag: string) => { if (tag === 'canvas') return new RecordingCanvas(this); return { style: {}, textContent: '', dataset: {}, appendChild() {}, setAttribute() {} }; } });
    put('devicePixelRatio', 1);
    if (!('CanvasRenderingContext2D' in globalThis)) put('CanvasRenderingContext2D', class {});
  }
  close(): void {
    for (const [key, was] of this.saved) { if (was) Object.defineProperty(globalThis, key, was); else delete (globalThis as Record<string, unknown>)[key]; }
    this.saved.clear();
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Playing

export type Player = 'idle' | 'masher' | 'sensible' | 'practised' | MinigameAction;
const FRAME = 1000 / 30;

export interface Played { result: MinigameResult | null; endedAtMs: number; error?: string; elements: number; warned: boolean; hiddenShown: boolean; words: number[]; badWords: string[] }
export type Press = { atMs: number; action: MinigameAction };

/** Things a player should never read: ids, codes, and values that never arrived. */
const CODE = /\b[A-Z]{2,}-\d{3,}|\b[a-z]{2,}_[a-z0-9_]{2,}|\bundefined\b|\bNaN\b|\[object/;

function makeBot(who: Player, seed: string): Bot {
  if (who === 'idle' || who === 'masher' || who === 'sensible') return createBot(who, { seed });
  if (who === 'practised') return createBot('sensible', { seed, reactionMinMs: 160, reactionMaxMs: 240, errorRate: 0.05 });
  return createBot('one_button', { seed, action: who } as BotOptions);
}

async function open(module: MinigameModule<HTMLElement>, input: MinigameInput, seed: string) {
  const page = new RecordingPage();
  page.open();
  const session = new HarnessSession(() => module, input, { seed });
  try {
    await session.mount(page.host as unknown as HTMLElement);
    // Some renderers start on a promise (WebGL first, plain canvas after); let it settle before time moves.
    for (let i = 0; i < 100 && session.clock.pendingFrames === 0; i++) await new Promise((done) => setTimeout(done, i < 5 ? 0 : 10));
  } catch (e) { page.close(); throw e; }
  return {
    page, session,
    frame(look = true) { page.recording = look; if (look) page.picture = empty(); session.step(FRAME); },
    close() { session.destroy(); page.close(); },
  };
}

export async function play(module: MinigameModule<HTMLElement>, input: MinigameInput, who: Player, seed = 'a'): Promise<Played> {
  const out: Played = { result: null, endedAtMs: 0, elements: 0, warned: false, hiddenShown: false, words: [], badWords: [] };
  let g: Awaited<ReturnType<typeof open>>;
  try { g = await open(module, input, `standard-${seed}`); } catch (e) { return { ...out, error: String(e) }; }
  try {
    const bot = makeBot(who, seed);
    const limit = input.targetDurationSec * 1000 * 2;
    for (let frame = 0; !g.session.finished && g.session.clock.nowMs < limit; frame++) {
      const debug = g.session.snapshot.debug as (BotObservation & { metrics: Record<string, number> }) | null;
      if (debug?.warnings || debug?.desired) out.warned = true;
      if (debug && Object.keys(debug.metrics).some((k) => (HIDDEN_ATTRIBUTE_IDS as readonly string[]).includes(k))) out.hiddenShown = true;
      for (const move of bot.poll(g.session.clock.nowMs, debug ?? undefined)) g.session.action(move.action, move.pressed);
      const look = frame % 15 === 0;
      g.frame(look);
      if (!look) continue;
      const text = g.page.picture.words;
      if (g.session.clock.nowMs > 7000) out.words.push(text.join(' ').split(/\s+/).filter((w) => /[a-z]{2,}/i.test(w)).length);
      for (const w of text) if (CODE.test(w) && out.badWords.length < 3 && !out.badWords.includes(w)) out.badWords.push(w);
    }
    out.result = g.session.result;
    out.endedAtMs = g.session.clock.nowMs;
    out.elements = g.page.elements;
  } catch (e) { out.error = String(e); } finally { g.close(); }
  return out;
}

/** The pictures drawn at each of these times, with these presses made on the way. */
async function pictures(module: MinigameModule<HTMLElement>, input: MinigameInput, atMs: number[], presses: Press[] = [], pauseAt?: number): Promise<Picture[]> {
  const g = await open(module, input, 'standard-look');
  const shots: Picture[] = [];
  try {
    const todo = [...presses];
    const letGo: Press[] = [];
    for (const until of atMs) {
      while (g.session.clock.nowMs < until - 1) {
        const now = g.session.clock.nowMs;
        for (const p of todo.filter((x) => x.atMs <= now)) { todo.splice(todo.indexOf(p), 1); g.session.action(p.action, true); letGo.push({ ...p, atMs: now + 90 }); }
        for (const p of letGo.filter((x) => x.atMs <= now)) { letGo.splice(letGo.indexOf(p), 1); g.session.action(p.action, false); }
        if (pauseAt !== undefined && now >= pauseAt && !g.session.paused) g.session.pause();
        g.frame(g.session.clock.nowMs + FRAME >= until - 1);
      }
      shots.push(g.page.picture);
    }
  } finally { g.close(); }
  return shots;
}

/** How many shapes are in one picture and not the other. */
export function moved(a: Picture, b: Picture): number {
  const left = new Map<string, number>();
  for (const s of a.shapes) left.set(s, (left.get(s) ?? 0) + 1);
  let n = 0;
  for (const s of b.shapes) { const k = left.get(s) ?? 0; if (k > 0) left.set(s, k - 1); else n++; }
  return n;
}

// ---------------------------------------------------------------------------------------------------------------------
// The standard

export const RULES = {
  opens: 'Opens and finishes cleanly for every job it is used for',
  alive: 'The scene moves before you touch anything',
  answers: 'The first press shows on screen at once',
  not_waiting: 'Doing nothing loses',
  not_one_button: 'Pressing one button over and over loses',
  not_mashing: 'Random mashing loses',
  skill: 'A careful player does well, a practised one does better',
  length: 'Lasts as long as it said it would',
  fair: 'The same start and the same presses give the same result',
  pause: 'Pausing stops everything',
  few_words: 'It is a game, not a page: few words, no codes, no form',
  its_year: 'It looks different in another decade',
  honest: 'The result is valid, and hidden traits stay hidden',
} as const;
export type Rule = keyof typeof RULES;
export interface Finding { rule: Rule; pass: boolean; why: string }

export const LIMITS = { loser: 0.35, sensibleLow: 0.45, sensibleHigh: 0.9, practisedGain: 0.02, words: 30, length: 0.1, aliveShapes: 12, answerShapes: 6, answerMs: 170 } as const;
const BUTTONS: readonly MinigameAction[] = MINIGAME_ACTIONS.filter((a) => a !== 'pause' && a !== 'back');
const two = (n: number) => n.toFixed(2);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Hold one game to the standard. `inputFor(skin, seconds)` builds what the engine would send. */
export async function judge(module: MinigameModule<HTMLElement>, inputs: { all: MinigameInput[]; otherDecade: MinigameInput; moment?: boolean }): Promise<Finding[]> {
  const out: Finding[] = [];
  const say = (rule: Rule, pass: boolean, why: string) => out.push({ rule, pass, why });
  const main = inputs.all[0]!;
  const at = (seconds: number, base = main): MinigameInput => ({ ...base, targetDurationSec: seconds });

  const idles: { input: MinigameInput; run: Played }[] = [];
  for (const input of inputs.all) idles.push({ input, run: await play(module, at(30, input), 'idle') });
  const broken = idles.find((x) => x.run.error || !x.run.result);
  say('opens', !broken, broken ? `${broken.input.skin.id}: ${broken.run.error ?? 'still going after twice the time it was given'}` : `${idles.length} kinds opened and finished`);
  if (idles[0]!.run.error) return [...out, ...(Object.keys(RULES) as Rule[]).filter((r) => r !== 'opens').map((rule) => ({ rule, pass: false, why: 'it did not open' }))];

  // Alive, and answering.
  const looks = await pictures(module, at(30), [1000, 1500, 2000, 2500, 3000]);
  const moves = looks.slice(1).map((p, i) => moved(looks[i]!, p));
  const still = moves.sort((a, b) => a - b)[1]!;
  say('alive', still >= LIMITS.aliveShapes, `${still} shapes move in half a second (needs ${LIMITS.aliveShapes})`);
  const untouched = (await pictures(module, at(30), [2000 + LIMITS.answerMs]))[0]!;
  let answered = 0;
  for (const action of ['confirm', 'up', 'down', 'left', 'right', 'alt'] as const) {
    const [p] = await pictures(module, at(30), [2000 + LIMITS.answerMs], [{ atMs: 1990, action }]);
    answered = Math.max(answered, moved(untouched, p!));
  }
  say('answers', answered >= LIMITS.answerShapes, `${answered} shapes react within ${LIMITS.answerMs} ms (needs ${LIMITS.answerShapes})`);

  // Ways of not playing.
  const idleWorst = idles.reduce((m, x) => ((x.run.result?.score ?? 0) > (m.run.result?.score ?? 0) ? x : m));
  say('not_waiting', (idleWorst.run.result?.score ?? 1) < LIMITS.loser, `best score for waiting ${two(idleWorst.run.result?.score ?? 0)} (must stay under ${LIMITS.loser})`);
  let one = { action: 'confirm' as MinigameAction, score: 0 };
  const lengths: { asked: number; got: number }[] = [];
  for (const action of BUTTONS) {
    const run = await play(module, at(30), action);
    if (action === 'confirm') lengths.push({ asked: 30, got: run.endedAtMs / 1000 });
    if ((run.result?.score ?? 0) > one.score) one = { action, score: run.result?.score ?? 0 };
  }
  say('not_one_button', one.score < LIMITS.loser, `best is ${one.action}: ${two(one.score)} (must stay under ${LIMITS.loser})`);
  const mash: Played[] = [];
  for (const seed of ['m1', 'm2', 'm3', 'm4', 'm5']) mash.push(await play(module, at(30), 'masher', seed));
  const mashed = mean(mash.map((r) => r.result?.score ?? 0));
  say('not_mashing', mashed < LIMITS.loser, `average ${two(mashed)} over ${mash.length} goes (must stay under ${LIMITS.loser})`);

  // Ways of playing.
  if (!mash.some((r) => r.warned)) say('skill', false, 'it gives the test players no warnings to read, so nobody can show it rewards skill');
  else {
    const careful: number[] = []; const good: number[] = [];
    for (const seed of ['p1', 'p2', 'p3', 'p4']) { careful.push((await play(module, at(30), 'sensible', seed)).result?.score ?? 0); good.push((await play(module, at(30), 'practised', seed)).result?.score ?? 0); }
    const c = mean(careful); const p = mean(good);
    say('skill', c >= LIMITS.sensibleLow && c <= LIMITS.sensibleHigh && p >= c + LIMITS.practisedGain && c > mashed + 0.15, `careful ${two(c)}, practised ${two(p)}, mashing ${two(mashed)}`);
  }

  // Length, fairness, pause.
  for (const seconds of [30, 75]) { const run = seconds === 30 ? idles[0]!.run : await play(module, at(seconds), 'idle'); lengths.push({ asked: seconds, got: run.endedAtMs / 1000 }); }
  for (const r of mash) lengths.push({ asked: 30, got: r.endedAtMs / 1000 });
  const off = lengths.reduce((m, l) => ((inputs.moment ? l.got > m.got : Math.abs(l.got / l.asked - 1) > Math.abs(m.got / m.asked - 1)) ? l : m));
  // The last picture is held for a second and a half after the clock.
  const late = off.got > off.asked * (1 + LIMITS.length) + 1.6; const early = off.got < off.asked * (1 - LIMITS.length);
  // One chance in a bigger match is over when it is taken; it may only not drag on.
  if (inputs.moment) say('length', !late, late ? `asked for ${off.asked} s, took ${off.got.toFixed(1)} s` : 'over when the chance is taken');
  else say('length', !late && !early, `asked for ${off.asked} s, took ${off.got.toFixed(1)} s`);
  const again = await play(module, at(30), 'masher', 'm1');
  say('fair', JSON.stringify(again.result) === JSON.stringify(mash[0]!.result), 'played twice with the same presses');
  const [before, after] = await pictures(module, at(30), [2200, 4200], [], 2000);
  const drift = moved(before!, after!);
  say('pause', drift === 0, drift ? `${drift} shapes still move while paused` : 'nothing moves while paused');

  // What is on the screen.
  const words = Math.max(...idles.map((x) => { const w = [...x.run.words].sort((a, b) => a - b); return w[Math.floor(w.length / 2)] ?? 0; }));
  const bad = idles.flatMap((x) => x.run.badWords)[0];
  const furniture = Math.max(...idles.map((x) => x.run.elements));
  say('few_words', words <= LIMITS.words && !bad && furniture === 0, bad ? `shows “${bad.slice(0, 60)}”` : furniture ? `${furniture} page elements instead of a drawn scene` : `${words} words on screen (at most ${LIMITS.words})`);
  const [then] = await pictures(module, at(30), [1500]);
  const [other] = await pictures(module, { ...inputs.otherDecade, targetDurationSec: 30 }, [1500]);
  const fresh = [...other!.colours].filter((c) => !then!.colours.has(c)).length;
  say('its_year', fresh >= 3 || moved(then!, other!) >= 40, `${fresh} new colours and ${moved(then!, other!)} new shapes in ${inputs.otherDecade.year} against ${main.year}`);
  const results = [...idles.map((x) => x.run), ...mash];
  const invalid = results.find((r) => r.result && !MinigameResultSchema.safeParse(r.result).success);
  say('honest', !invalid && !results.some((r) => r.hiddenShown), invalid ? 'a result does not match the contract' : 'every result matches the contract');
  return out;
}
