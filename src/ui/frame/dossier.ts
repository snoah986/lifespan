/**
 * Depth, as data (docs/UI_DESIGN.md: "a lot of files and details"). Pure builders for a person's profile and a stat's
 * drill-down, so the panels only lay them out. Only visible attributes are ever returned (AGENTS.md invariant 6).
 */
import { lovesInWords } from '../../npc/loves';
import { feltMood } from '../../engine/stateWords';
import { VISIBLE_ATTRIBUTE_IDS, attributeLabel } from '../../engine/attributes';
import type { Day } from '../../engine/calendar';
import { yearOfDay } from '../../engine/calendar';
import { wholeMajor, type Money } from '../../engine/money';
import { ageOf, isAlive } from '../../engine/sim';
import type { GameState, LogEntry, MemoryEntry, Npc } from '../../engine/state';
import { bandsFor as bandsForScale, statWord, type Scale } from './words';

export function relationLabel(n: Npc): string {
  const f = n.sex === 'female';
  switch (n.relation) {
    case 'mother': return 'Mother';
    case 'father': return 'Father';
    case 'sibling': return f ? 'Sister' : 'Brother';
    case 'child': return f ? 'Daughter' : 'Son';
    case 'grandparent': return f ? 'Grandmother' : 'Grandfather';
    case 'grandchild': return f ? 'Granddaughter' : 'Grandson';
    case 'great_grandchild': return f ? 'Great-granddaughter' : 'Great-grandson';
    case 'descendant': return 'Family';
  }
  if (n.bond === 'spouse') return f ? 'Wife' : 'Husband';
  if (n.bond === 'partner') return 'Partner';
  if (n.bond === 'ex_partner') return 'Former partner';
  if (n.bond === 'friend') return 'Friend';
  if (n.isBoss) return 'Boss';
  if (n.context === 'work') return 'Colleague';
  if (n.context === 'school') return 'From school';
  if (n.context === 'neighbourhood') return 'Neighbour';
  return 'Acquaintance';
}

const MET: Record<string, string> = { family: 'Family', school: 'At school', work: 'Through work', neighbourhood: 'On the street', romance: 'Romance', other: 'By chance' };
const ARC: Record<string, string> = { ally: 'Ally', lieutenant: 'Lieutenant', informant: 'Informant', rival: 'Rival' };

export interface Fact {
  label: string;
  value: string;
  /** The exact number, for hover. */
  exact?: string;
  tone?: 'good' | 'bad' | 'warn' | 'neutral';
}

export interface Moment {
  day: Day;
  age: number;
  title: string;
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

export interface PersonDossier {
  id: string;
  name: string;
  relation: string;
  alive: boolean;
  age: number;
  line: string;
  facts: Fact[];
  impressions: Fact[];
  /** What seems to make them happy, once you know them. */
  loves: string[];
  /** What happened between you, newest first. */
  history: Moment[];
  /** Other people in the same family. */
  kin: string[];
}

function memoryMoment(m: MemoryEntry): Moment {
  return {
    day: m.day,
    age: m.playerAge,
    title: m.interaction.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()),
    text: `${m.domain.replace(/_/g, ' ')} · ${m.valence > 0 ? 'they remember it kindly' : m.valence < 0 ? 'they have not forgotten' : 'neither here nor there'}${m.resurfaced ? ` · came back ${m.resurfaced} time${m.resurfaced === 1 ? '' : 's'}` : ''}`,
    tone: m.valence > 0 ? 'good' : m.valence < 0 ? 'bad' : 'neutral',
  };
}

function logMoment(l: LogEntry): Moment {
  return { day: l.day, age: l.age, title: l.title, text: l.text, tone: 'neutral' };
}

export function personDossier(s: GameState, id: string): PersonDossier | undefined {
  const n = s.npcs[id];
  if (!n) return undefined;
  const alive = isAlive(n);
  const age = ageOf(n, s.day);
  const op = statWord('opinion', n.relationship, 'Opinion of you');
  const facts: Fact[] = [
    { label: 'Thinks of you', value: op.word, exact: op.exact, tone: op.tone },
    { label: 'Met', value: `${MET[n.context] ?? 'By chance'}, ${yearOfDay(n.metDay)}` },
  ];
  if (n.occupation) facts.push({ label: 'Work', value: n.occupation });
  if (n.favour > 0) facts.push({ label: 'Owes you', value: n.favour >= 10 ? 'a great deal' : n.favour >= 4 ? 'a favour or two' : 'a small one', exact: `Favour ${n.favour}`, tone: 'good' });
  if (n.grudge > 0) facts.push({ label: 'Holds against you', value: n.grudge >= 10 ? 'a serious grudge' : n.grudge >= 4 ? 'a grudge' : 'a slight', exact: `Grudge ${n.grudge}`, tone: 'bad' });
  if (n.nemesis) facts.push({ label: 'Standing', value: 'Your nemesis', tone: 'bad' });
  if (n.arc) facts.push({ label: 'Role in your life', value: ARC[n.arc] ?? n.arc });
  if (n.loyalty !== undefined) {
    const w = statWord('level', n.loyalty, 'Loyalty');
    facts.push({ label: 'Loyalty', value: w.word, exact: w.exact, tone: w.tone });
  }
  if (!alive) facts.push({ label: 'Died', value: `${yearOfDay(n.deathDay!)}${n.deathCause ? `, ${n.deathCause}` : ''}` });
  const impressions: Fact[] = alive
    ? VISIBLE_ATTRIBUTE_IDS.filter((a) => ['intelligence', 'appearance', 'charisma', 'humour', 'ambition', 'empathy', 'fitness'].includes(a)).map((a) => {
        const w = statWord('attribute', n.attributes[a], attributeLabel(a));
        return { label: attributeLabel(a), value: w.word, exact: w.exact, tone: w.tone };
      })
    : [];
  const history = [
    ...s.memory.filter((m) => m.npcId === id).map(memoryMoment),
    ...s.log.filter((l) => l.npcIds?.includes(id)).map(logMoment),
  ].sort((a, b) => b.day - a.day);
  const kin = n.relation
    ? Object.values(s.npcs)
        .filter((o) => o.id !== id && o.relation && o.surname === n.surname)
        .map((o) => o.id)
    : [];
  return {
    id,
    name: `${n.firstName} ${n.surname}`,
    relation: relationLabel(n),
    alive,
    age,
    line: `${relationLabel(n)} · ${alive ? `${age}` : `died at ${age}`}${n.occupation ? ` · ${n.occupation}` : ''}`,
    facts,
    impressions,
    loves: alive ? lovesInWords(s, n) : [],
    history,
    kin,
  };
}

/** A number a player can drill into: the life-long stats the annals record. */
export type StatKey = 'health' | 'happiness' | 'stress' | 'money' | 'estate' | 'allies' | 'rivals' | 'heat' | 'reputation';

export interface StatDrill {
  key: StatKey;
  label: string;
  now: string;
  exact: string;
  /** The word bands, low to high, with the current one marked. */
  bands: { from: number; word: string; current: boolean; tone: string }[];
  /** One point per birthday. */
  series: { age: number; value: number }[];
  /** How it moved over the last few years, in words. */
  trend: string;
  unit: 'score' | 'money' | 'count';
}

const STAT_LABEL: Record<StatKey, string> = { health: 'Health', happiness: 'Mood', stress: 'Stress', money: 'Cash in hand', estate: 'Worth', allies: 'Allies', rivals: 'Rivals', heat: 'Police heat', reputation: 'Reputation' };
const STAT_SCALE: Partial<Record<StatKey, Scale>> = { health: 'health', happiness: 'happiness', stress: 'stress', heat: 'heat', reputation: 'level' };

/** Money as a plain number of whole major units (pounds, dollars, marks), for the chart only (never displayed as money). */
function wholeUnits(m: Money): number {
  return Number(wholeMajor(m));
}

export function statDrill(s: GameState, key: StatKey, current: number, nowText?: string): StatDrill {
  const annals = s.annals ?? [];
  const pick = (a: (typeof annals)[number]): number => {
    switch (key) {
      case 'money': return wholeUnits(a.cash);
      case 'estate': return wholeUnits(a.estate);
      case 'allies': return a.allies;
      case 'rivals': return a.rivals;
      case 'heat': return a.heat;
      case 'reputation': return a.reputation;
      default: return a[key];
    }
  };
  const series = annals.map((a) => ({ age: a.age, value: pick(a) }));
  const scale = STAT_SCALE[key];
  const w = scale ? statWord(scale, key === 'happiness' ? feltMood({ happiness: current, stress: s.player.stress }) : current, STAT_LABEL[key]) : undefined;
  const lowGood = key === 'stress' || key === 'heat' || key === 'rivals';
  let trend = 'Not enough years yet to call it.';
  if (series.length >= 2) {
    const back = series[Math.max(0, series.length - 6)]!;
    const d = current - back.value;
    const span = Math.max(1, series[series.length - 1]!.age - back.age);
    const rel = Math.abs(d) / Math.max(1, Math.abs(back.value), scale ? 100 : 1);
    trend = rel < 0.05 ? `Steady over the last ${span} year${span === 1 ? '' : 's'}.` : `${(d > 0) !== lowGood ? 'Better' : 'Worse'} than ${span} year${span === 1 ? '' : 's'} ago${rel > 0.4 ? ', and by a long way' : ''}.`;
  }
  return {
    key,
    label: STAT_LABEL[key],
    now: nowText ?? w?.word ?? String(current),
    exact: w?.exact ?? `${STAT_LABEL[key]} ${current}`,
    bands: scale ? statBands(scale, current) : [],
    series,
    trend,
    unit: key === 'money' || key === 'estate' ? 'money' : scale ? 'score' : 'count',
  };
}

function statBands(scale: Scale, value: number) {
  const w = statWord(scale, value);
  return bandsForScale(scale).map((b) => ({ from: b.from, word: b.word, tone: b.tone, current: b.word === w.word }));
}

