/**
 * Gossip as a thing that travels. A story is known by particular people, each of whom heard it from somebody, on a day,
 * in some version. Once a month everybody who knows one may pass it on to somebody they really see: family to family,
 * colleague to colleague, neighbour over the fence. Each telling may make it better. The way back to whoever began it is
 * kept, so it can be walked.
 *
 * Nobody's tongue is ever shown as a number; the player learns who talks by being talked about.
 */
import type { Day } from '../engine/calendar';
import { createRng, type RandomStream } from '../engine/rng';
import { ageOf, clamp, isAlive, personSeed, playerAge, type Sim } from '../engine/sim';
import type { Npc } from '../engine/state';
import { peopleAtWork } from '../systems/career';
import { neighboursOf } from '../systems/homeLife';

/** The player, as one of the people who can know, tell and be told about. */
export const YOU = 'you';

export type StoryKind =
  | 'affair' | 'police' | 'sacked' | 'debts' | 'money' | 'cult' | 'drink' | 'ill' | 'theft'
  | 'fancies' | 'copied' | 'family' | 'yours' | 'trap';

export interface Heard {
  id: string;
  /** Who told them; nobody, when they saw it for themselves or made it up. */
  from?: string;
  day: Day;
  /** 0 as it was, 1 improved, 2 out of hand. For a trap, which of the three they were told. */
  v: number;
  believes: boolean;
  /** What hearing it did to how they see the player, so that clearing it up can undo it. */
  moved?: number;
}
export interface Story {
  id: string;
  kind: StoryKind;
  aboutId: string;
  otherId?: string;
  day: Day;
  truth: boolean;
  /** 0–1: how much anybody still wants to tell it. */
  heat: number;
  heard: Heard[];
  /** Whom you have worked out had it, and from whom, walking back. */
  traced?: string[];
  /** The player has found out whether it is so. */
  checked?: boolean;
  /** The family secret this is really about. */
  secretId?: string;
  /** What each of three people was told. */
  places?: string[];
  /** Who brought your own secret back to you. */
  backFrom?: string;
  answered?: 'denied' | 'owned';
}
export interface GossipState {
  stories: Story[];
  /** Things that have already been made into a story once. */
  seeded: string[];
  /** People you have caught passing things on. */
  talkers: string[];
}
export const freshGossip = (): GossipState => ({ stories: [], seeded: [], talkers: [] });

/** Loves a story (1) or takes it to the grave (0). Fixed for life, and never shown. */
export const tongueOf = (sim: Sim, n: Npc): number => createRng(`${sim.state.seed}:tongue:${personSeed(n)}`, 'npc').next();

type Ring = 'family' | 'work' | 'street' | 'school' | 'friends' | 'home';
/** The people whose talk reaches you, and where each one is met. Somebody you met once and never again is not in it. */
export function circle(sim: Sim): Map<string, Set<Ring>> {
  const s = sim.state;
  const rings = new Map<string, Set<Ring>>();
  const put = (n: Npc, ring: Ring) => { if (isAlive(n) && ageOf(n, s.day) >= 9) (rings.get(n.id) ?? rings.set(n.id, new Set()).get(n.id)!).add(ring); };
  if (s.player.job) for (const n of peopleAtWork(sim)) put(n, 'work');
  for (const n of neighboursOf(s)) put(n.npc, 'street');
  const atSchool = playerAge(sim) < 18;
  for (const n of Object.values(s.npcs)) {
    if (n.relation || n.bond === 'family') put(n, 'family');
    if (n.bond === 'spouse' || n.bond === 'partner') { put(n, 'home'); put(n, 'family'); put(n, 'friends'); }
    if (n.bond === 'friend' || (n.relationship >= 35 && !n.relation)) put(n, 'friends');
    if (atSchool && n.context === 'school') put(n, 'school');
  }
  return rings;
}

const TIE: Record<Ring, number> = { family: 0.5, work: 0.55, street: 0.5, school: 0.6, friends: 0.3, home: 0.5 };
/** How likely two people are to be talking in a given month. */
export function tie(sim: Sim, rings: Map<string, Set<Ring>>, a: string, b: string): number {
  const x = rings.get(a); const y = rings.get(b);
  if (!x || !y) return 0;
  let best = 0;
  for (const ring of x) if (y.has(ring)) best = Math.max(best, TIE[ring]);
  if (best) return best;
  // The person you live with meets the neighbours, and everybody's cousin works with somebody.
  if ((x.has('home') && y.has('street')) || (y.has('home') && x.has('street'))) return 0.25;
  const [first, second] = [a, b].sort();
  return createRng(`${sim.state.seed}:smallworld:${first}:${second}`, 'npc').chance(0.06) ? 0.2 : 0;
}

export const knows = (st: Story, id: string): Heard | undefined => st.heard.find((h) => h.id === id);

/** One person tells another. The version may improve on the way. */
export function tell(sim: Sim, st: Story, from: string | undefined, to: string, rng: RandomStream): Heard | undefined {
  if (knows(st, to) || (to === st.aboutId && to !== YOU)) return undefined;
  const source = from ? knows(st, from) : undefined;
  const teller = from && from !== YOU ? sim.state.npcs[from] : undefined;
  let v = source?.v ?? 0;
  if (st.kind !== 'trap' && teller && v < 2 && rng.chance(0.2 + tongueOf(sim, teller) * 0.45)) v++;
  const n = sim.state.npcs[to];
  const fond = n && st.aboutId === YOU ? clamp(n.relationship / 100, -0.6, 0.9) : 0;
  const wild = st.kind === 'trap' ? 0 : v;
  const believes = rng.chance(clamp(0.92 - wild * 0.24 - fond * 0.45 - (st.answered === 'denied' ? 0.3 : 0), 0.06, 0.97));
  const heard: Heard = { id: to, ...(from ? { from } : {}), day: sim.state.day, v, believes };
  st.heard.push(heard);
  return heard;
}

/**
 * A month of talk. `told` is called for each person who has just heard; the player hears only what `reaches` allows, since
 * people are slower to tell you what is said about you.
 */
export function spread(sim: Sim, g: GossipState, rng: RandomStream, told: (st: Story, h: Heard) => void): void {
  const rings = circle(sim);
  const ids = [...rings.keys()];
  for (const st of g.stories) {
    if (st.heat <= 0.08) continue;
    // Only those who knew at the start of the month can have told anybody by the end of it.
    for (const h of [...st.heard]) {
      if (h.id === YOU) continue;
      const n = sim.state.npcs[h.id];
      if (!n || !isAlive(n) || !rings.has(h.id)) continue;
      const loyal = st.aboutId === YOU ? clamp(1 - n.relationship / 115, 0.12, 1.4) : 1;
      const lover = st.otherId === h.id ? 0.1 : 1;
      const doubt = h.believes ? 1 : 0.35;
      const urge = st.heat * (0.12 + tongueOf(sim, n) * 0.9) * loyal * lover * doubt;
      for (let i = 0; i < 2; i++) {
        const to = ids.length ? rng.pick(ids) : undefined;
        if (!to || to === h.id || to === st.aboutId || to === st.otherId || knows(st, to)) continue;
        if (!rng.chance(clamp(urge * tie(sim, rings, h.id, to) * 1.6, 0, 0.9))) continue;
        const heard = tell(sim, st, h.id, to, rng);
        if (heard) told(st, heard);
      }
    }
    st.heat *= st.answered === 'owned' ? 0.72 : 0.9;
  }
}

/** From one person back to whoever began it. */
export function trail(st: Story, id: string): string[] {
  const out = [id];
  for (let at = knows(st, id); at?.from && !out.includes(at.from); at = knows(st, at.from)) out.push(at.from);
  return out;
}

/** When the next generation takes over: stories about the parent stay stories, and what the heir had heard is known. */
export function inheritGossip(old: GossipState | undefined, parentId: string, heirId: string): GossipState | undefined {
  if (!old) return undefined;
  const swap = (id: string): string => (id === YOU ? parentId : id === heirId ? YOU : id);
  const stories = old.stories.filter((st) => st.kind !== 'trap' && st.kind !== 'yours').map((st) => {
    const { traced: _t, checked: _c, answered: _a, backFrom: _b, ...rest } = st;
    return { ...rest, aboutId: swap(st.aboutId), ...(st.otherId ? { otherId: swap(st.otherId) } : {}), heard: st.heard.map(({ moved: _m, ...h }) => ({ ...h, id: swap(h.id), ...(h.from ? { from: swap(h.from) } : {}) })) };
  });
  return { ...freshGossip(), stories };
}
