/**
 * Two bad minutes: three fast decisions about somebody you know (data/emergencies.ts). The rules know nothing of
 * seconds. A card carries how long it allows, the screen counts, and running out is simply the choice of doing nothing.
 */
import { EMERGENCIES, type Emergency } from '../../data/emergencies';
import { circle } from '../../npc/gossip';
import { ageOf, clamp, fullName, playerAge, type Sim } from '../../engine/sim';
import type { Card, Npc } from '../../engine/state';
import { byTheWater } from '../../world/future';
import { bond, deal, feel, note, ordOf, pick, rngOf, yearNow, yearly, type Chapter } from './kit';
import { mournLater, noticed, tell } from './lives';

/** Two minutes, over three decisions. */
export const SECONDS = 40;
export const LATE = 'late';
const REST = 3 * 365;

const byId = (id: string | undefined): Emergency | undefined => EMERGENCIES.find((e) => e.id === id);

function stepCard(sim: Sim, e: Emergency, n: Npc, at: number): Card {
  const step = e.steps[at]!;
  const card = deal(sim, `emergency:step:${e.id}:${at}`, tell(e.title, n), tell(step.line, n), [...step.ways.map((w) => pick(w.id, tell(w.label, n))), pick(LATE, 'Stand there')], { with_you: n.id });
  return { ...card, interrupt: 'danger', clock: { seconds: SECONDS, late: LATE, step: at + 1, of: e.steps.length } };
}

export function start(sim: Sim, id: string, npcId?: string): Card | undefined {
  const e = byId(id);
  const s = sim.state;
  const people = [...circle(sim).keys()].map((x) => s.npcs[x]!).filter((n) => ageOf(n, s.day) >= 18 && n.bond !== 'ex_partner' && !s.ordinary?.lives?.away[n.id]);
  const n = npcId ? s.npcs[npcId] : people.length ? rngOf(sim, `who:${id}`).pick(people) : undefined;
  if (!e || !n) return undefined;
  const o = ordOf(sim);
  o.emergency = { id, npcId: n.id, good: 0 };
  o.lastEmergency = s.day;
  (o.emergencies ??= []).push(id);
  return stepCard(sim, e, n, 0);
}

export const emergency: Chapter = {
  id: 'emergency',
  topic: () => undefined,
  chance(sim) {
    const o = ordOf(sim);
    const s = sim.state;
    if (playerAge(sim) < 16 || (o.lastEmergency !== undefined && s.day - o.lastEmergency < REST)) return undefined;
    const rng = rngOf(sim, 'emergency');
    if (!yearly(rng, 0.14)) return undefined;
    const open = EMERGENCIES.filter((e) => !o.emergencies?.includes(e.id) && (!e.river || byTheWater(s.city, s.player.neighbourhood)) && (e.to ?? 9999) >= yearNow(sim));
    return open.length ? start(sim, rng.pick(open).id) : undefined;
  },
  answer(sim, _what, choice, card) {
    const o = ordOf(sim);
    const run = o.emergency;
    const e = byId(run?.id);
    const n = run && sim.state.npcs[run.npcId];
    const at = Number(card.eventId.split(':').at(-1));
    const step = e?.steps[at];
    if (!run || !e || !n || !step) return { text: 'It was over before you could do anything.' };
    const way = step.ways.find((w) => w.id === choice);
    run.good += way?.good ?? -2;
    if (way?.hurt) feel(sim, { health: -way.hurt });
    feel(sim, { stress: 4 });
    const text = tell(way?.text ?? step.frozen, n);
    if (at + 1 < e.steps.length) return { text, cards: [stepCard(sim, e, n, at + 1)], now: true };
    delete o.emergency;
    const well = rngOf(sim, `emergency:${e.id}`).chance(clamp(0.08 + run.good * 0.115, 0.03, 0.96));
    const end = tell(well ? e.well : e.badly, n);
    bond(sim, n.id, { liking: well ? 25 : -4, favour: well ? 12 : 0 });
    noticed(sim, n.id, well ? 24 : 0);
    feel(sim, { happiness: well ? 8 : -10, stress: well ? 0 : 10 });
    if (!well && e.grave) { n.deathDay = sim.state.day; n.deathCause = 'of a heart attack'; n.tier = 'frozen'; mournLater(sim, n.id); }
    note(sim, well ? `You saved ${fullName(n)}` : tell(e.title, n), end, { weight: 4, people: [n.id] });
    return { text: `${text} ${end}` };
  },
};
