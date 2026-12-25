/**
 * The thread (docs/CASES_REDESIGN.md, step one). Big moments keep the ids of the real incidents and case files they
 * belong to, so "How did this happen?" can be read back from what the simulation did. Nothing here is guessed: a step
 * is shown only when a saved id, a saved memory or the same crime's file leads to it.
 */
import type { Incident } from '../../contracts/incidents';
import { log } from '../../engine/events';
import { fullName, playerAge, type Sim } from '../../engine/sim';
import type { AncestorEvent, GameState, JusticeCase, LogEntry } from '../../engine/state';

export type StepKind = 'moment' | 'crime' | 'memory' | 'proof' | 'verdict' | 'news' | 'family' | 'hidden';

export interface ThreadStep {
  day: number;
  kind: StepKind;
  title: string;
  text: string;
  npcIds: string[];
  /** Other matters on the same file, too many to tell one by one. */
  more?: number;
}

export interface Thread {
  /** What led here, oldest first. */
  before: ThreadStep[];
  /** What it led to, oldest first. */
  after: ThreadStep[];
}

const MAX_STEPS = 8;
const MAX_CRIMES = 3;

function latest(entries: readonly LogEntry[], test: (l: LogEntry) => boolean): LogEntry | undefined {
  for (let i = entries.length - 1; i >= 0; i--) if (test(entries[i]!)) return entries[i];
  return undefined;
}

/** Attach incidents and case files to an entry, without repeats. */
function attach(entry: LogEntry, ids: readonly string[]): void {
  if (ids.length) entry.threads = [...new Set([...(entry.threads ?? []), ...ids])];
}

/** Ids of the file and incidents a charge rests on. */
export const threadsOf = (basis: { item?: JusticeCase; incidents: Incident[] }): string[] => [...(basis.item ? [basis.item.caseId] : []), ...basis.incidents.map((x) => x.id)];

/** Tie an entry written today to what it is about. */
export function tie(sim: Sim, title: string, ids: readonly string[]): void {
  const entry = latest(sim.state.log, (l) => l.day === sim.state.day && l.title === title);
  if (entry) attach(entry, ids);
}

/** Run one decision. Whatever it put on file belongs to whatever it wrote in the life story. */
export function threaded<T>(sim: Sim, act: () => T): T {
  const s = sim.state;
  const before = { log: s.log.length, incidents: s.incidents?.length ?? 0, cases: s.justiceLedger?.length ?? 0 };
  const out = act();
  const now = sim.state;
  const ids = [...(now.justiceLedger ?? []).slice(before.cases).map((c) => c.caseId), ...(now.incidents ?? []).slice(before.incidents).map((x) => x.id)];
  if (ids.length) for (const entry of now.log.slice(before.log)) if (entry.kind !== 'history') attach(entry, ids);
  return out;
}

/** Write the verdict on the player into the life story, tied to the file it closed. */
export function logVerdict(sim: Sim, o: { offence: string; guilty: boolean; text: string; threads: string[] }): void {
  log(sim, {
    kind: 'milestone', title: o.guilty ? `Convicted of ${o.offence}` : `Cleared of ${o.offence}`, text: o.text,
    significance: o.guilty ? 5 : 4, eventId: 'path_verdict', threads: o.threads,
  });
}

/** The file behind the last conviction, for what follows from it: release, recall, an appeal. */
export const lastConviction = (sim: Sim): string[] => latest(sim.state.log, (l) => l.eventId === 'path_verdict' && l.title.startsWith('Convicted'))?.threads ?? [];

// ---------------------------------------------------------------------------------------------------------------------
// Reading it back

type Moment = Pick<LogEntry, 'day' | 'title' | 'text' | 'npcIds' | 'threads' | 'outcome' | 'eventId' | 'significance'>;

const known = (state: GameState, ids: readonly string[] = []): string[] => ids.filter((id) => state.npcs[id]);
const key = (e: { day: number; title: string }): string => `${e.day}:${e.title}`;
const asStep = (state: GameState, e: Moment): ThreadStep => ({ day: e.day, kind: e.eventId === 'path_verdict' ? 'verdict' : 'moment', title: e.title, text: e.outcome ?? e.text, npcIds: known(state, e.npcIds) });
const share = (a: readonly string[] = [], b: readonly string[] = []): boolean => a.some((id) => b.includes(id));
const sentence = (t: string): string => `${t.charAt(0).toUpperCase()}${t.slice(1)}${/[.!?…”]$/.test(t) ? '' : '.'}`;

/** What the player did, or had done to them, in the words of the file. */
function crimeStep(state: GameState, x: Incident, everything: boolean): ThreadStep {
  const me = state.player.id;
  const elder = (state.ancestors ?? []).find((a) => x.offenderIds.includes(a.id));
  const title = x.offenderIds.includes(me) ? 'What you did' : elder ? `What ${elder.name} did` : x.victimIds.includes(me) ? 'What was done to you' : x.witnessIds.includes(me) ? 'What you saw' : 'What happened';
  // The living only know who did it once a court has said so.
  const named = x.victimIds.includes(me) && (everything || ['tried', 'closed'].includes(x.status)) ? known(state, x.offenderIds) : [];
  return { day: x.day, kind: 'crime', title, text: x.summary, npcIds: [...new Set([...known(state, x.victimIds), ...named])] };
}

const OPENED: readonly Incident['status'][] = ['charged', 'tried', 'closed'];

/** What was held against them. The accused hears it when charged; anything else stays buried until after death. */
function proofStep(state: GameState, list: Incident[], until: number, everything: boolean): ThreadStep | undefined {
  const me = state.player.id;
  const mine = list.filter((x) => x.offenderIds.includes(me) && x.evidence.length > 0);
  // Heard at the charge, or never.
  const charge = state.log.find((l) => l.eventId === 'path_arrest' && l.day <= until && mine.some((x) => l.threads?.includes(x.id)));
  const heard = charge !== undefined || mine.some((x) => OPENED.includes(x.status) && x.day < until);
  const from = heard || everything ? mine : [];
  if (!from.length) return undefined;
  const notes = [...new Set(from.flatMap((x) => [...x.evidence].sort((a, b) => b.strength - a.strength).map((e) => sentence(e.note))))];
  return {
    day: Math.min(until, charge?.day ?? Math.max(...from.map((x) => x.day))), kind: heard ? 'proof' : 'hidden', title: heard ? 'What they had' : 'What was on file all along',
    text: notes.slice(0, 3).join(' '), npcIds: [...new Set(from.flatMap((x) => known(state, x.witnessIds)))],
  };
}

const ancestorStep = (state: GameState, name: string, e: AncestorEvent): ThreadStep => ({ day: e.day, kind: 'family', title: `${name}: ${e.title}`, text: e.text, npcIds: known(state, e.npcIds) });

/** Every step that leads to a moment, and every one that came of it. `everything` is for after a death. */
export function threadFor(state: GameState, moment: LogEntry, everything = false): Thread {
  const before = new Map<string, ThreadStep>();
  const after = new Map<string, ThreadStep>();
  const incidents = new Map((state.incidents ?? []).map((x) => [x.id, x]));
  const memories = new Map(state.memory.map((m) => [m.id, m]));
  const elders = new Map((state.ancestors ?? []).flatMap((a) => a.events.map((e) => [e.id, { name: a.name, e }] as const)));
  const seen = new Set([key(moment)]);
  const at = state.log.indexOf(moment);
  const earlier = (e: LogEntry, i: number): boolean => e.day < moment.day || (e.day === moment.day && (at < 0 || i < at));

  const crimes = new Map<string, { step: ThreadStep; x: Incident }>();
  const filed: Incident[] = [];
  const follow = (threads: readonly string[] = []): void => {
    if (!threads.length) return;
    for (const { name, e } of elders.values()) if (share(e.threads, threads)) before.set(e.id, ancestorStep(state, name, e));
    // The crimes first, each in the life story's own words where it has any.
    for (const id of threads) {
      const x = incidents.get(id);
      if (!x || x.day > moment.day || crimes.has(id)) continue;
      // Filed by the arrest itself: evidence, but not another crime.
      if (x.actionId === 'arrest') { filed.push(x); continue; }
      const that = state.log.filter((l) => l.day === x.day && l.threads?.includes(id) && l.eventId !== 'path_arrest' && l.eventId !== 'path_verdict');
      const written = that.find((l) => l.eventId === 'path_crime') ?? that[0];
      // Whatever else that day wrote is the same event told twice.
      for (const l of that) if (l !== written) seen.add(key(l));
      if (written && seen.has(key(written))) continue;
      if (written) seen.add(key(written));
      if (written || x.day < moment.day) crimes.set(id, { x, step: written ? { ...asStep(state, written), kind: 'crime' } : crimeStep(state, x, everything) });
    }
    state.log.forEach((e, i) => {
      if (!share(e.threads, threads) || seen.has(key(e))) return;
      seen.add(key(e));
      if (earlier(e, i)) { before.set(key(e), asStep(state, e)); back(e); } else after.set(key(e), asStep(state, e));
    });
  };

  const back = (e: LogEntry): void => {
    for (const id of e.causes ?? []) {
      if (before.has(id)) continue;
      const elder = elders.get(id);
      if (elder) { before.set(id, ancestorStep(state, elder.name, elder.e)); follow(elder.e.threads); continue; }
      const m = memories.get(id);
      if (!m || m.day > moment.day) continue;
      const root = state.log.find((l) => l.day === m.day && (m.eventId ? l.eventId === m.eventId : false) && l.npcIds?.includes(m.npcId));
      const n = state.npcs[m.npcId];
      if (root && !seen.has(key(root))) { seen.add(key(root)); before.set(id, asStep(state, root)); follow(root.threads); }
      else if (n && !root) before.set(id, { day: m.day, kind: 'memory', title: `What ${n.firstName} remembers`, text: sentence(m.interaction.replace(/_/g, ' ')), npcIds: [n.id] });
      // The crime this person remembers.
      for (const x of incidents.values()) if (x.day === m.day && (x.victimIds.includes(m.npcId) || x.witnessIds.includes(m.npcId))) follow([x.id]);
    }
  };

  back(moment);
  follow(moment.threads);

  // A long file is told by its worst few, with the rest counted.
  const weight = (x: Incident): number => x.severity * 100 + x.evidence.reduce((n, e) => n + e.strength, 0);
  const all = [...crimes.values()].sort((a, b) => weight(b.x) - weight(a.x) || b.x.day - a.x.day);
  const worst = all.slice(0, MAX_CRIMES);
  worst.forEach(({ step, x }, i) => before.set(x.id, i === 0 && all.length > worst.length ? { ...step, more: all.length - worst.length } : step));
  const proof = proofStep(state, [...worst.map((c) => c.x), ...filed], moment.day, everything);
  if (proof) before.set('proof', proof);

  // Things that came back because of this moment.
  const own = new Set(state.memory.filter((m) => m.day === moment.day && moment.eventId !== undefined && m.eventId === moment.eventId).map((m) => m.id));
  for (const e of state.log) if (e.causes?.some((id) => own.has(id)) && !seen.has(key(e)) && e.day > moment.day) { seen.add(key(e)); after.set(key(e), asStep(state, e)); }

  // What the papers made of it. Only stories somebody actually ran.
  for (const story of state.publicLife?.stories ?? []) {
    const line = story.coverage[0];
    if (!line) continue;
    const ours = (moment.threads ?? []).some((id) => story.about.startsWith(`case:${id}:`)) || story.about === `log:${moment.day}:${moment.eventId}:${moment.title}`;
    if (!ours) continue;
    const step: ThreadStep = { day: story.day, kind: 'news', title: 'In the news', text: `“${line.headline}”`, npcIds: [] };
    (story.day < moment.day ? before : after).set(story.id, step);
  }

  const rank: Record<StepKind, number> = { family: 0, crime: 1, memory: 2, moment: 3, proof: 4, hidden: 4, verdict: 5, news: 6 };
  const order = (a: ThreadStep, b: ThreadStep): number => a.day - b.day || rank[a.kind] - rank[b.kind];
  return { before: [...before.values()].sort(order).slice(-MAX_STEPS), after: [...after.values()].sort(order).slice(0, MAX_STEPS) };
}

export const hasThread = (t: Thread): boolean => t.before.length + t.after.length > 0;

/** The longest true chains in a finished life, one for each chain, newest ending first. */
export function longestThreads(state: GameState, limit = 5): { moment: LogEntry; thread: Thread }[] {
  const used = new Set<string>();
  return state.log
    .filter((l) => l.significance >= 3 && ((l.causes?.length ?? 0) > 0 || (l.threads?.length ?? 0) > 0))
    .map((moment) => ({ moment, thread: threadFor(state, moment, true) }))
    .filter((x) => x.thread.before.length > 0)
    .sort((a, b) => b.thread.before.length - a.thread.before.length || b.moment.day - a.moment.day)
    .filter(({ moment, thread }) => {
      const keys = [key(moment), ...(moment.threads ?? []), ...thread.before.map(key)];
      if (keys.some((k) => used.has(k))) return false;
      keys.forEach((k) => used.add(k));
      return true;
    })
    .slice(0, limit);
}

export const threadAge = (state: GameState, day: number): number | undefined => (day >= state.player.birthDay ? Math.floor((day - state.player.birthDay) / 365.25) : undefined);
export const namesIn = (state: GameState, ids: readonly string[]): string[] => ids.flatMap((id) => (state.npcs[id] ? [fullName(state.npcs[id]!)] : []));
