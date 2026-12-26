/**
 * The complete file (docs/UI_DESIGN.md, Chronicle): pure helpers that arrange a finished life into its parts — a face
 * at each age, the cast ranked by how much they mattered, the lines of the life by birthday, and the timeline by decade.
 * The Chronicle is the one screen allowed to show hidden traits; nothing here adds any.
 */
import { yearOfDay } from '../../engine/calendar';
import type { AnnalSnapshot } from '../../engine/annals';
import { toMajor } from '../../engine/money';
import { ageOf } from '../../engine/sim';
import type { GameState, Npc } from '../../engine/state';
import type { Chronicle } from '../../engine/chronicle';
import type { PortraitSubject } from './Portrait';
import { relationLabel } from './dossier';

const FACE_AGES = [1, 6, 16, 25, 40, 60, 80];

/** The player's face at the ages they lived through, ending on the last one. */
export function facesThroughLife(s: GameState): { age: number; year: number; who: PortraitSubject }[] {
  const p = s.player;
  const last = ageOf(p, p.deathDay ?? s.day);
  const born = yearOfDay(p.birthDay);
  const ages = [...FACE_AGES.filter((a) => a < last - 2), last];
  return ages.map((age) => {
    const final = age === last;
    const year = final ? yearOfDay(p.deathDay ?? s.day) : born + age;
    return { age, year, who: { id: p.id, firstName: p.firstName, surname: p.surname, sex: p.sex, age, year, familyKey: p.surname, dead: final && p.deathDay !== undefined } };
  });
}

/**
 * Hidden traits are tendencies, not grades: "Paranoia: very poor" reads backwards. Say how strongly the trait ran
 * instead (1–20 scale), with the number one hover away.
 */
export function traitWord(value: number): { word: string; fill: number } {
  const bands: [number, string][] = [[3, 'barely there'], [7, 'faint'], [12, 'middling'], [16, 'marked'], [19, 'strong'], [21, 'defining']];
  const word = bands.find(([max]) => value < max)?.[1] ?? 'defining';
  return { word, fill: Math.max(0, Math.min(100, (value / 20) * 100)) };
}

/** Everyone in the life, family first, then by how strongly they felt (either way) and how long they were known. */
export function chronicleCast(s: GameState): { npc: Npc; relation: string; weight: number; family: boolean }[] {
  const memories = new Map<string, number>();
  for (const m of s.memory ?? []) memories.set(m.npcId, (memories.get(m.npcId) ?? 0) + 1 + m.severity);
  return Object.values(s.npcs)
    .map((npc) => {
      const family = npc.relation !== undefined;
      const weight = (family ? 400 : 0) + Math.abs(npc.relationship) + (npc.nemesis ? 150 : 0) + (memories.get(npc.id) ?? 0) * 4;
      return { npc, relation: relationLabel(npc), weight, family };
    })
    .sort((a, b) => Number(b.family) - Number(a.family) || b.weight - a.weight || a.npc.id.localeCompare(b.npc.id));
}

export interface LifeLine {
  key: string;
  label: string;
  points: { age: number; value: number }[];
  peak: { age: number; value: number };
  format: (v: number) => string;
}

/** The lines of a life, one point per birthday. Lines that never moved are left out. */
export function lifeLines(series: AnnalSnapshot[]): LifeLine[] {
  if (series.length < 2) return [];
  const money = (v: number) => (Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}m` : Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v)));
  const plain = (v: number) => String(Math.round(v));
  const defs: { key: string; label: string; pick: (a: AnnalSnapshot) => number; format: (v: number) => string }[] = [
    { key: 'estate', label: 'What they were worth', pick: (a) => toMajor(a.estate), format: money },
    { key: 'health', label: 'Health', pick: (a) => a.health, format: plain },
    { key: 'happiness', label: 'Happiness', pick: (a) => a.happiness, format: plain },
    { key: 'stress', label: 'Stress', pick: (a) => a.stress, format: plain },
    { key: 'reputation', label: 'Reputation', pick: (a) => a.reputation, format: plain },
    { key: 'allies', label: 'People on their side', pick: (a) => a.allies, format: plain },
    { key: 'fanbase', label: 'Fans', pick: (a) => a.fanbase, format: money },
    { key: 'heat', label: 'Police heat', pick: (a) => a.heat, format: plain },
    { key: 'influence', label: 'Influence', pick: (a) => a.influence, format: plain },
  ];
  const out: LifeLine[] = [];
  for (const d of defs) {
    const points = series.map((a) => ({ age: a.age, value: d.pick(a) }));
    const values = points.map((p) => p.value);
    if (Math.max(...values) === Math.min(...values)) continue;
    const peak = points.reduce((best, p) => (p.value > best.value ? p : best), points[0]!);
    out.push({ key: d.key, label: d.label, points, peak, format: d.format });
  }
  return out;
}

/** The timeline grouped into decades of age: childhood, the twenties and so on. */
export function timelineByDecade(timeline: Chronicle['timeline']): { label: string; entries: Chronicle['timeline'] }[] {
  const groups = new Map<number, Chronicle['timeline']>();
  for (const t of timeline) {
    const d = Math.floor(t.age / 10) * 10;
    groups.set(d, [...(groups.get(d) ?? []), t]);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([d, entries]) => ({ label: d === 0 ? 'Childhood' : d === 10 ? 'The teens' : `The ${d}s`, entries }));
}
