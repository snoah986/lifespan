/**
 * Endgame: sell the story, settle the epitaph, and hand the firm to an heir. A memoir or docuseries cashes in on fame and
 * notoriety, and can reopen exactly the doors the player spent a life closing. The Legacy Title is the last line the
 * Chronicle prints above the estate.
 */
import { bookReopens } from './echoes/coldCases';
import { log } from '../engine/events';
import { addMoney, ageOf, clamp, isAlive, playerAge, type Sim } from '../engine/sim';
import { formatMoney, multiply, neg, zero, type Money } from '../engine/money';
import { playerGeneration, type Npc } from '../engine/state';
import { stashTotal } from './lifestyle';
import { willPreview } from './estate';
import { readFamily } from './family';

export type MemoirKind = 'memoir' | 'docuseries';

export const MEMOIR_KINDS: Record<MemoirKind, { label: string; hint: string }> = {
  memoir: { label: 'A tell-all memoir', hint: 'A ghostwriter, a publisher and a legal read that removes some names but not enough.' },
  docuseries: { label: 'A streaming docuseries', hint: 'Three episodes, licensed archive and a soundtrack. The story becomes shorthand.' },
};

const awe = (sim: Sim): Money => sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day);

export function memoirEligible(sim: Sim): string | undefined {
  const s = sim.state;
  const age = playerAge(sim);
  const fame = s.player.paths.fame;
  const crime = s.player.paths.crime;
  const prison = crime.prison?.monthsServed ?? 0;
  if (age < 55 && !s.player.retired && prison < 12 && (!fame.active || fame.rank < 2) && (!crime.active || crime.rank < 2)) {
    return 'Nobody is buying the story yet. Age, fame, a sentence or a criminal reputation gets a publisher interested.';
  }
  if ((s.memoir?.works.length ?? 0) >= 2) return 'You have said everything worth saying. Twice.';
  return undefined;
}

export function worksOf(sim: Sim): NonNullable<Sim['state']['memoir']>['works'] {
  return sim.state.memoir?.works ?? [];
}

export function releaseWork(sim: Sim, kind: MemoirKind): string {
  const blocker = memoirEligible(sim);
  if (blocker) return blocker;
  const s = sim.state;
  const fame = s.player.paths.fame;
  const crime = s.player.paths.crime;
  const clout = s.lifestyle?.clout ?? 0;
  const base = 4 + (fame.active ? fame.rank * 3 : 0) + (crime.active ? crime.rank * 2 : 0) + Math.floor(clout / 20);
  const fee = multiply(awe(sim), base * (kind === 'docuseries' ? 1.6 : 1));
  addMoney(sim, fee);
  s.memoir ??= { works: [] };
  const title = kind === 'memoir' ? 'The Whole Story' : 'The Life, In Three Parts';
  s.memoir.works.push({ kind, title, day: s.day, earned: fee });
  s.player.flags.push('told_all');
  let text = `${MEMOIR_KINDS[kind].label} is released. ${formatMoney(fee, { date: s.day })} arrives, and a version of your life that you do not entirely recognise becomes the official one.`;
  if ((s.player.flags.includes('criminal_record') || s.player.flags.includes('civil_suit') || (crime.convictions ?? 0) > 0) && sim.rng.events.chance(0.28)) {
    const damages = multiply(awe(sim), 20);
    addMoney(sim, neg(damages.units > s.player.money.units ? s.player.money : damages));
    s.player.flags.push('defamation_suit');
    text += ' A named associate sues for defamation. The settlement is private; the headline is not.';
  }
  if (((crime.convictions ?? 0) > 0 || crime.heat > 20) && sim.rng.events.chance(0.24)) {
    crime.heat = clamp(crime.heat + 20, 0, 100);
    const old = bookReopens(sim);
    if (old) {
      s.player.flags.push('cold_case_reopened');
      s.queue.push(old);
    }
    if (old) text += ' A cold-case unit reads the same chapter everyone else did. A detective calls your publisher.';
  }
  s.memoir.legacyTitle ??= legacyTitleFor(sim);
  log(sim, { kind: 'milestone', title: `${MEMOIR_KINDS[kind].label} released`, text, significance: 4, eventId: `memoir_${kind}` });
  return text;
}

/** The final epitaph, set from the life actually lived. */
export function legacyTitleFor(sim: Sim): string {
  const s = sim.state;
  const crime = s.player.paths.crime;
  const fame = s.player.paths.fame;
  const weeks = awe(sim).units <= 0n ? 0 : Number(s.player.money.units) / Number(awe(sim).units);
  if (s.player.office || s.player.flags.includes('went_legit')) return 'The One Who Got Out';
  if (crime.active && crime.rank >= 4) return 'The Untouchable';
  if (fame.active && fame.rank >= 4) return 'The Name in Lights';
  if (weeks >= 250) return 'The Quiet Fortune';
  if (crime.active && crime.rank >= 2) return 'The Local Firm';
  if (fame.active && fame.rank >= 2) return 'The Storyteller';
  if ((s.player.schooling?.youthTrack) === 'trades') return 'The Builder';
  return 'The Survivor';
}

export function sealLegacy(sim: Sim): void {
  const s = sim.state;
  s.memoir ??= { works: [] };
  const title = s.memoir.legacyTitle ?? legacyTitleFor(sim);
  s.memoir.legacyTitle = title;
  const founder = s.legacy.find((member) => member.id === s.player.id);
  if (founder) founder.title = title;
  s.player.flags.push(`legacy_title_${title.toLowerCase().replace(/[^a-z]+/g, '_')}`);
}

export interface HeirSummary {
  child?: Npc;
  name?: string;
  age?: number;
  path?: string;
  ready: boolean;
  groomed: boolean;
  note: string;
}

export function heirSummary(sim: Sim): HeirSummary {
  const s = sim.state;
  const chosen = s.memoir?.heirId ? s.npcs[s.memoir.heirId] : undefined;
  const children = Object.values(s.npcs).filter((npc) => npc.relation === 'child' && isAlive(npc));
  const child = chosen && isAlive(chosen) ? chosen : [...children].sort((a, b) => b.relationship - a.relationship)[0];
  if (!child) return { ready: false, groomed: false, note: 'No living child to carry the name. The estate will go to whoever the will names.' };
  const age = ageOf(child, s.day);
  return {
    child,
    name: `${child.firstName} ${child.surname}`,
    age,
    path: child.lifePath,
    ready: age >= 16,
    groomed: Boolean(s.memoir?.groomed && s.memoir.heirId === child.id),
    note: age >= 16
      ? `${child.firstName} is old enough to take the name, the assets and the enemies that come with them.`
      : `${child.firstName} is ${age}. Groom them now; the hand-off needs an adult.`,
  };
}

export function groomHeir(sim: Sim, childId?: string): string {
  const summary = heirSummary(sim);
  const child = childId ? sim.state.npcs[childId] : summary.child;
  if (!child || child.relation !== 'child' || !isAlive(child)) return 'That child cannot inherit.';
  if (ageOf(child, sim.state.day) < 12) return `${child.firstName} is too young to be taken into the business of being you.`;
  const s = sim.state;
  s.memoir ??= { works: [] };
  s.memoir.heirId = child.id;
  s.memoir.groomed = true;
  child.relationship = clamp(child.relationship + 10, -100, 100);
  child.loyalty = clamp((child.loyalty ?? 50) + 10, 0, 100);
  child.attributes.intelligence = clamp(child.attributes.intelligence + 1, 1, 20);
  child.attributes.resilience = clamp(child.attributes.resilience + 1, 1, 20);
  child.lifePath ??= 'academic';
  s.player.flags.push('heir_groomed');
  log(sim, { kind: 'milestone', title: `${child.firstName} is the heir`, text: 'The name is said out loud in a room with the door closed. From now on the estate, the debts and the enemies have a successor.', significance: 4, npcIds: [child.id], eventId: 'heir_groomed' });
  return `${child.firstName} is groomed to take over: the will, the assets, the name and the people who will come looking.`;
}

export interface HeirPacket {
  heirId?: string;
  name?: string;
  title: string;
  /** The share the will actually pays out. */
  cash: Money;
  /** Hidden cash the heir knows where to find. */
  stash: Money;
  properties: { kind: string; value: Money }[];
  rivals: { id: string; name: string; grudge: number }[];
  groomed: boolean;
  /** Standing of the family name, 0–100 (systems/family.ts). */
  familyReputation: number;
  /** Family tags and scandals carried by the name across generations. */
  familyTags: string[];
  /** Unpaid family debt the heir takes on. */
  debts: Money;
  /** Living people who owe the family a favour. */
  favours: { id: string; name: string; favour: number }[];
}

/** What the chosen heir takes on, before or after the will is settled. */
export function heirPreview(sim: Sim): HeirPacket {
  const s = sim.state;
  const summary = heirSummary(sim);
  const title = s.memoir?.legacyTitle ?? legacyTitleFor(sim);
  const child = summary.child;
  const row = child ? willPreview(sim).rows.find((entry) => entry.id === child.id) : undefined;
  const cash = child?.inheritance ?? row?.amount ?? zero(s.player.money.currency);
  const properties = (s.property?.owned ?? []).map((property) => ({ kind: property.kind, value: property.value }));
  const rivals = Object.values(s.npcs)
    .filter((npc) => npc.deathDay === undefined && npc.id !== child?.id && (npc.nemesis || npc.grudge > 0))
    .map((npc) => ({ id: npc.id, name: `${npc.firstName} ${npc.surname}`, grudge: npc.grudge }));
  const favours = Object.values(s.npcs)
    .filter((npc) => npc.deathDay === undefined && npc.id !== child?.id && npc.favour > 0)
    .map((npc) => ({ id: npc.id, name: `${npc.firstName} ${npc.surname}`, favour: npc.favour }))
    .sort((a, b) => b.favour - a.favour)
    .slice(0, 12);
  const family = readFamily(s);
  return {
    ...(child ? { heirId: child.id, name: `${child.firstName} ${child.surname}` } : {}),
    title,
    cash,
    stash: stashTotal(sim),
    properties,
    rivals,
    groomed: summary.groomed,
    familyReputation: family.reputation,
    familyTags: family.tags,
    debts: family.debt,
    favours,
  };
}

export function heirCarryover(sim: Sim): HeirPacket {
  return heirPreview(sim);
}

/** Write the groomed heir's packet onto the legacy record once the estate has paid out. */
export function transferHeir(sim: Sim): HeirPacket | undefined {
  const s = sim.state;
  if (!s.memoir?.groomed || !s.memoir.heirId) return undefined;
  const packet = heirPreview(sim);
  if (!packet.heirId) return undefined;
  const person = s.npcs[packet.heirId];
  if (!person) return undefined;
  let record = s.legacy.find((member) => member.id === packet.heirId);
  if (!record) {
    record = { id: person.id, name: `${person.firstName} ${person.surname}`, relation: 'child', generation: playerGeneration(s) + 1, birthDay: person.birthDay, parentId: s.player.id };
    s.legacy.push(record);
  }
  record.willSplit = packet.cash;
  record.stash = packet.stash;
  record.properties = packet.properties;
  record.rivals = packet.rivals;
  record.inheritedTitle = packet.title;
  record.familyStanding = packet.familyReputation;
  record.familyTags = packet.familyTags;
  record.familyDebt = packet.debts;
  return packet;
}

export const memoirMath = { multiply, neg };
