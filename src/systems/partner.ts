/**
 * The person you share your life with. They have work of their own (partnerWork.ts), things they want by a certain date,
 * and the right to say no. How things are between you is pulled up and down by what is really going on: a week with no
 * room in it, a promise that lapsed, a new baby, a trip. Children come month by month, from the plan the two of you made.
 */
import { addYears, yearOfDay } from '../engine/calendar';
import { registerActionHandler, resolveAction } from '../engine/actions';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { bearChild, log } from '../engine/events';
import { addMoney, ageOf, birthDayForAge, clamp, createNpc, isAlive, playerAge, personSeed, type Sim } from '../engine/sim';
import { money, multiply, neg, type Money } from '../engine/money';
import { pace, tooSoon } from '../engine/pace';
import { createRng, type RandomStream } from '../engine/rng';
import type { Npc, PartnerState, PartnerWish, Person } from '../engine/state';
import { givenName } from '../data/names';
import { settleBusinessDivorce } from '../world/business';
import { neighbourhoodsOf } from '../world/countries';
import { inPrison } from '../paths/paths';
import { partnerOf } from './dating';
import { movePlayerHome } from './homeRelocate';
import { placeOf } from './homeState';
import { partnerJob } from './partnerWork';
import { youngCouple } from './teenLove';
import { weekView } from './week';

export interface Answer {
  ok: boolean;
  text: string;
}
const no = (text: string): Answer => ({ ok: false, text });
const yes = (text: string): Answer => ({ ok: true, text });

function price(sim: Sim, weeks: number): Money {
  const s = sim.state;
  return multiply(sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day), weeks);
}

const defaults = (): PartnerState => ({ living: 'separate', finances: 'separate', prenup: false, strain: 15 });

export interface FamilyNameIdeas { options: string[]; partnerSuggestion: string; partnerSuggestions: string[] }

/** Generate stable, era-appropriate options and two names from the partner without touching gameplay RNG. */
export function familyNameIdeas(sim: Sim, partner: Person, due: number): FamilyNameIdeas {
  const rng = createRng(`${sim.state.seed}:family-names:${personSeed(partner)}:${due}`, 'text');
  const year = yearOfDay(due);
  const partnerSuggestions = new Set<string>();
  for (let i = 0; i < 12 && partnerSuggestions.size < 2; i++) partnerSuggestions.add(givenName(sim.state.region, partner.sex, year, rng, partner.surname));
  const partnerSuggestion = [...partnerSuggestions][0]!;
  const options = new Set<string>(partnerSuggestions);
  for (const sex of ['female', 'male'] as const) {
    for (let i = 0; i < 3; i++) options.add(givenName(sim.state.region, sex, year, rng, partner.surname));
  }
  return { options: [...options], partnerSuggestion, partnerSuggestions: [...partnerSuggestions] };
}

/** Begin or restore a pregnancy record and give the couple stable name ideas without spending a shared RNG draw. */
export function expectBaby(sim: Sim, otherId: string, due: number): Answer {
  const partner = sim.state.npcs[otherId];
  if (!partner || !isAlive(partner) || partnerOf(sim)?.id !== otherId) return no('The other parent is not here.');
  const p = recordFor(sim, partner);
  if (p.expecting) return no('There is one on the way already.');
  p.expecting = { due, otherId };
  const ideas = familyNameIdeas(sim, partner, due);
  p.babyNaming = { ...ideas, due };
  delete p.nextTryNoticeDay;
  addCorrespondence(sim, {
    kind: correspondenceKind(sim), sender: partner.firstName, subject: 'A baby on the way',
    body: `${partner.firstName} has told you there is a baby on the way. You can talk over names before they arrive.`,
  });
  return yes('There is a baby on the way. You can talk over names before they arrive.');
}

export interface FamilyPlanningView {
  partnerId?: string;
  partnerName?: string;
  plan: 'trying' | 'wait' | 'done' | 'undecided';
  wants: string;
  fears: string[];
  expecting: boolean;
  nameOptions: string[];
  partnerSuggestions: string[];
  partnerSuggestion?: string;
  selectedName?: string;
  adoption?: { stage: 'checks' | 'approved'; dueInDays: number; childId?: string; childName?: string; nameOptions: string[]; partnerSuggestions: string[]; selectedName?: string };
}

/** Plain, screen-ready family summary. It reports known wishes and practical worries, never hidden traits. */
export function familyPlanningView(sim: Sim): FamilyPlanningView | undefined {
  const partner = partnerOf(sim);
  const p = partner ? partnerState(sim) : undefined;
  const adoption = sim.state.ordinary?.adoption;
  const adoptedNaming = sim.state.ordinary?.adopted.find((row) => row.naming && !row.naming.selected);
  const childWish = p?.wishes?.find((wish) => wish.kind === 'child');
  const plan = p?.plan ?? 'undecided';
  const wants = !partner
    ? 'You can build a family on your own, or wait until life changes.'
    : plan === 'trying' ? 'You both agreed to try.' : plan === 'done' ? 'You agreed your family is complete.' : plan === 'wait' ? 'You agreed to wait for now.' : childWish ? `${partner.firstName} asked to talk about having a child.` : 'You have not settled on a plan.';
  const fears: string[] = [];
  if (p && p.strain >= 55) fears.push('Things between you need attention first.');
  if (sim.state.player.money.units < 0n) fears.push('Money is tight.');
  if (p?.work?.status === 'full' && youngest(sim) < 5) fears.push('Work and childcare may be hard to balance.');
  return {
    ...(partner ? { partnerId: partner.id, partnerName: partner.firstName } : {}),
    plan,
    wants,
    fears,
    expecting: Boolean(p?.expecting),
    nameOptions: p?.babyNaming?.options ?? [],
    partnerSuggestions: p?.babyNaming?.partnerSuggestions ?? (p?.babyNaming ? [p.babyNaming.partnerSuggestion] : []),
    ...(p?.babyNaming ? { partnerSuggestion: p.babyNaming.partnerSuggestion, ...(p.babyNaming.selected ? { selectedName: p.babyNaming.selected } : {}) } : {}),
    ...(adoption ? {
      adoption: {
        stage: adoption.stage,
        dueInDays: Math.max(0, adoption.nextDay - sim.state.day),
        ...(adoptedNaming ? {
          childId: adoptedNaming.npcId,
          childName: sim.state.npcs[adoptedNaming.npcId]?.firstName,
          nameOptions: adoptedNaming.naming!.options,
          partnerSuggestions: adoptedNaming.naming!.partnerSuggestions,
          ...(adoptedNaming.naming!.selected ? { selectedName: adoptedNaming.naming!.selected } : {}),
        } : { nameOptions: [], partnerSuggestions: [] }),
      },
    } : {}),
  };
}

/** Any ordinary first name will do, not only the ones suggested. */
const nameable = (options: readonly string[], name: string): boolean => options.includes(name) || /^\p{Lu}[\p{L}\p{M}]*(?:[ '’-]\p{L}[\p{L}\p{M}]*){0,2}$/u.test(name) && name.length >= 2 && name.length <= 20;

/** Choose a name while a baby is expected, or for a child who has just come home. */
export function chooseBabyName(sim: Sim, firstName: string, childId?: string): Answer {
  if (childId) {
    const row = sim.state.ordinary?.adopted.find((item) => item.npcId === childId);
    const child = sim.state.npcs[childId];
    if (!row?.naming || !child || !nameable(row.naming.options, firstName)) return no('That is not a name a registrar would write down.');
    if (row.naming.selected) return no('You have already chosen a name.');
    const reaction = nameReaction(sim, firstName, row.naming.partnerSuggestions, sim.state.day);
    row.naming.selected = firstName;
    child.firstName = firstName;
    const legacy = sim.state.legacy.find((item) => item.id === child.id);
    if (legacy) legacy.name = `${child.firstName} ${child.surname}`;
    const line = [...sim.state.log].reverse().find((item) => item.npcIds?.includes(child.id) && item.title.endsWith('came home'));
    if (line) { line.title = `${child.firstName} came home`; line.text = `${child.firstName} ${child.surname} came home. There is a new name on the family record.`; }
    addCorrespondence(sim, { kind: correspondenceKind(sim), sender: partnerOf(sim)?.firstName ?? 'Mrs Fenn', subject: 'A name for the new arrival', body: reaction.text });
    return reaction;
  }
  const p = partnerState(sim);
  if (!p?.expecting || !p.babyNaming) return no('There is no baby waiting for a name.');
  if (p.babyNaming.selected) return no('You have already chosen a name.');
  if (!nameable(p.babyNaming.options, firstName)) return no('That is not a name a registrar would write down.');
  const reaction = nameReaction(sim, firstName, p.babyNaming.partnerSuggestions ?? [p.babyNaming.partnerSuggestion], sim.state.day);
  p.babyNaming.selected = firstName;
  return reaction;
}

function nameReaction(sim: Sim, firstName: string, suggestions: string[], day: number): Answer {
  const partner = partnerOf(sim);
  if (!partner) return yes(`${firstName} is the name you have chosen.`);
  if (suggestions.includes(firstName)) {
    partner.relationship = clamp(partner.relationship + 2, -100, 100);
    return yes(`${firstName} is the name you have chosen. ${partner.firstName} smiles; it was one of their suggestions.`);
  }
  const rng = createRng(`${sim.state.seed}:family-name-reaction:${personSeed(partner)}:${day}:${firstName}`, 'text');
  if (rng.chance(0.45)) {
    partner.relationship = clamp(partner.relationship - 2, -100, 100);
    const p = partnerState(sim);
    if (p) p.strain = clamp(p.strain + 1, 0, 100);
    return yes(`${firstName} is the name you choose. ${partner.firstName} admits they are not keen, but agrees.`);
  }
  partner.relationship = clamp(partner.relationship + 1, -100, 100);
  return yes(`${firstName} is the name you choose. ${partner.firstName} comes round to it.`);
}

/** Page-facing family-plan choice routed through the shared action flow. */
export function resolveFamilyPlan(sim: Sim, plan: FamilyPlan): string {
  const result = resolveAction(sim, { system: 'life', kind: 'family_plan', actor: { type: 'player' }, origin: 'player_choice', inputs: { plan }, stream: 'events' });
  return result.outcome?.text ?? '';
}

/** Page-facing name choice routed through the shared action flow. */
export function resolveBabyName(sim: Sim, firstName: string, childId?: string): string {
  const result = resolveAction(sim, { system: 'life', kind: 'family_name', actor: { type: 'player' }, origin: 'player_choice', inputs: { firstName, ...(childId ? { childId } : {}) }, stream: 'events' });
  return result.outcome?.text ?? '';
}

registerActionHandler('life', 'family_plan', (sim, request) => {
  const plan = request.inputs.plan;
  if (plan !== 'trying' && plan !== 'wait' && plan !== 'done') return { ok: false, outcome: 'invalid_plan', text: 'Choose try, wait or stop trying.' };
  const result = planFamily(sim, plan);
  const partner = partnerOf(sim);
  return { ok: result.ok, outcome: result.ok ? 'plan_set' : 'plan_blocked', text: result.text, ...(partner ? { refs: { npcIds: [partner.id] } } : {}), inbox: { title: 'Family plan', text: result.text, tone: result.ok ? 'neutral' : 'warning', importance: 2 } };
});

registerActionHandler('life', 'family_name', (sim, request) => {
  const firstName = String(request.inputs.firstName ?? '');
  const childId = typeof request.inputs.childId === 'string' ? request.inputs.childId : undefined;
  const result = chooseBabyName(sim, firstName, childId);
  const partner = partnerOf(sim);
  const npcIds = [partner?.id, childId].filter((id): id is string => Boolean(id));
  return { ok: result.ok, outcome: result.ok ? 'name_chosen' : 'name_blocked', text: result.text, ...(npcIds.length ? { refs: { npcIds } } : {}), inbox: { title: childId ? 'A name for your child' : 'A name for the baby', text: result.text, tone: result.ok ? 'good' : 'warning', importance: 2 } };
});

/** The record of this couple. A new partner starts clean; a baby already on the way is not forgotten. */
function recordFor(sim: Sim, partner: Npc): PartnerState {
  const s = sim.state;
  const old = s.partner;
  if (!old || (old.npcId !== undefined && old.npcId !== partner.id)) s.partner = { ...defaults(), ...(old?.expecting ? { expecting: old.expecting } : {}) };
  const p = s.partner!;
  p.npcId = partner.id;
  if (partner.bond === 'spouse') p.living = 'together';
  p.work ??= partnerJob(sim, partner);
  return p;
}

export function partnerState(sim: Sim): PartnerState | undefined {
  const partner = partnerOf(sim);
  return partner ? recordFor(sim, partner) : undefined;
}

/** The same record for looking only: nothing is written. */
export function partnerView(sim: Sim): PartnerState | undefined {
  const partner = partnerOf(sim);
  if (!partner) return undefined;
  const p = sim.state.partner;
  const mine = p && (p.npcId === undefined || p.npcId === partner.id) ? p : defaults();
  return { ...mine, living: partner.bond === 'spouse' ? 'together' : mine.living, work: partnerJob(sim, partner) };
}

const kids = (sim: Sim): Npc[] => Object.values(sim.state.npcs).filter((n) => n.relation === 'child' && isAlive(n));
const youngest = (sim: Sim): number => Math.min(99, ...kids(sim).map((k) => ageOf(k, sim.state.day)));

// ---------------------------------------------------------------------------------------------------------------------
// How things are

interface Pressure {
  weight: number;
  why: string;
}

/** What is pulling on the two of you, heaviest first. */
function pressures(sim: Sim, partner: Npc, p: PartnerState): Pressure[] {
  const s = sim.state;
  const out: Pressure[] = [];
  const last = Math.max(p.evenings?.at(-1) ?? 0, p.since ?? 0);
  if (weekView(sim).over) out.push({ weight: 25, why: 'You are never home, and the dinners have stopped being kept warm.' });
  if (p.brokenDay !== undefined && s.day - p.brokenDay < 540) out.push({ weight: 20, why: `You let something go by that ${partner.firstName} had asked for.` });
  if (s.day - last > 180) out.push({ weight: 15, why: 'It is a long time since the two of you did anything on purpose.' });
  if (p.affair) out.push({ weight: 18, why: 'You are somewhere else, even when you are home.' });
  if (partner.relationship < 40) out.push({ weight: 20, why: 'The warmth went out of it a while ago.' });
  if (youngest(sim) < 2) out.push({ weight: 10, why: 'Nobody in the house is sleeping.' });
  return out.sort((a, b) => b.weight - a.weight);
}

/** One sentence on how things are, with the reason. */
export function howThingsAre(sim: Sim): string {
  const partner = partnerOf(sim);
  const p = partnerView(sim);
  if (!partner || !p) return '';
  const why = pressures(sim, partner, p)[0]?.why;
  if (p.strain > 70) return `It is close to the end. ${why ?? 'You are polite to each other, which is worse.'}`;
  if (p.strain > 45) return `Things are difficult. ${why ?? 'Most conversations end one sentence early.'}`;
  if (p.strain > 25) return why ?? 'You rub along. Most weeks are ordinary, and most of those are good.';
  return partner.relationship >= 70 ? 'You are happy together, and other people have noticed.' : 'Things are easy between you.';
}

// ---------------------------------------------------------------------------------------------------------------------
// Things to do together, once a month

export type Together = 'in' | 'out' | 'away' | 'family' | 'talk';

export const TOGETHER: Record<Together, { label: string; hint: string; weeks: number; affection: number; ease: number; text: string }> = {
  in: { label: 'A night in', hint: 'Something in the oven and nobody at the door.', weeks: 0, affection: 3, ease: 5, text: 'You cook, badly, together. It is the best evening of the month.' },
  out: { label: 'A night out', hint: 'A table, a film, the walk home.', weeks: 0.25, affection: 4, ease: 7, text: 'A table, a film neither of you wanted to see, and the walk home.' },
  away: { label: 'A weekend away', hint: 'Somewhere with no diary.', weeks: 2, affection: 7, ease: 14, text: 'Two nights somewhere with no diary. You remember what you talked about before all this.' },
  family: { label: 'See their family', hint: 'Lunch, questions, a second helping.', weeks: 0.05, affection: 5, ease: 3, text: 'Lunch goes on until it is dark. You are asked the same question by three different people.' },
  talk: { label: 'Talk something through', hint: 'The conversation you have both been walking around.', weeks: 0, affection: 1, ease: 9, text: 'You say it, and then they say it. Nobody wins, which turns out to be the point.' },
};

export const togetherPrice = (sim: Sim, kind: Together): Money => price(sim, TOGETHER[kind].weeks);

export function togetherBlocker(sim: Sim, kind: Together): string | undefined {
  if (!partnerOf(sim)) return 'No partner.';
  return tooSoon(sim, 'partner_month') ? 'You have had your evening this month.' : sim.state.player.money.units < togetherPrice(sim, kind).units ? 'You cannot afford that this month.' : undefined;
}

export function doTogether(sim: Sim, kind: Together): Answer {
  const why = togetherBlocker(sim, kind);
  if (why) return no(why);
  const s = sim.state;
  const partner = partnerOf(sim)!;
  const p = recordFor(sim, partner);
  const t = TOGETHER[kind];
  pace(sim, 'partner_month');
  addMoney(sim, neg(togetherPrice(sim, kind)));
  partner.relationship = clamp(partner.relationship + t.affection, -100, 100);
  partner.lastMemoryDay = s.day;
  p.strain = clamp(p.strain - t.ease, 0, 100);
  p.evenings = [...(p.evenings ?? []), s.day].slice(-24);
  if (kind === 'away') p.lastTripDay = s.day;
  s.player.happiness = clamp(s.player.happiness + (kind === 'away' ? 4 : 2), 0, 100);
  settleWishes(sim, partner, p);
  return yes(t.text);
}

// ---------------------------------------------------------------------------------------------------------------------
// What they want

const FRIENDS_WANT: Record<PartnerWish['kind'], (sim: Sim, partner: Npc, w: PartnerWish) => string> = {
  child: () => 'wants to have a child with you.',
  near_family: (_s, _n, w) => `wants to live in ${w.area}, near their family.`,
  work: () => 'wants to go back to work.',
  marry: () => 'would like to be married.',
  time: () => 'wants three evenings with you, and no work talk in any of them.',
  away: () => 'wants to get away, only the two of you.',
};

export const wishText = (sim: Sim, partner: Npc, w: PartnerWish): string => `${partner.firstName} ${FRIENDS_WANT[w.kind](sim, partner, w)}`;

function granted(sim: Sim, p: PartnerState, w: PartnerWish): boolean {
  const s = sim.state;
  switch (w.kind) {
    case 'child': return p.expecting !== undefined || kids(sim).some((k) => k.birthDay > w.asked);
    case 'near_family': return s.player.neighbourhood === w.area;
    case 'work': return p.work?.status === 'full' || p.work?.status === 'part';
    case 'marry': return partnerOf(sim)?.bond === 'spouse';
    case 'time': return (p.evenings ?? []).filter((d) => d >= w.asked).length >= 3;
    case 'away': return (p.lastTripDay ?? -1) >= w.asked;
  }
}

/** Tick off what has come true. */
function settleWishes(sim: Sim, partner: Npc, p: PartnerState): void {
  for (const w of [...(p.wishes ?? [])]) {
    if (!granted(sim, p, w)) continue;
    p.wishes = p.wishes!.filter((x) => x !== w);
    partner.relationship = clamp(partner.relationship + 7, -100, 100);
    p.strain = clamp(p.strain - 10, 0, 100);
    log(sim, { kind: 'system', title: `${partner.firstName} got what they asked for`, text: `They do not mention it. They hum in the kitchen for a week.`, significance: 2, npcIds: [partner.id], eventId: 'partner_wish' });
  }
}

/** Say no to it plainly. It costs less than letting the date go by. */
export function refuseWish(sim: Sim, kind: PartnerWish['kind']): Answer {
  const partner = partnerOf(sim);
  const p = partnerState(sim);
  if (!partner || !p?.wishes?.some((w) => w.kind === kind)) return no('They have not asked for that.');
  p.wishes = p.wishes.filter((w) => w.kind !== kind);
  partner.relationship = clamp(partner.relationship - (kind === 'child' ? 9 : 4), -100, 100);
  p.strain = clamp(p.strain + (kind === 'child' ? 12 : 5), 0, 100);
  return yes(`You say no, and you say why. ${partner.firstName} thanks you for that, a day later.`);
}

function newWish(sim: Sim, partner: Npc, p: PartnerState, rng: RandomStream): void {
  const s = sim.state;
  if (inPrison(sim) || (p.wishes?.length ?? 0) >= 2 || !rng.chance(0.07)) return;
  const open: PartnerWish[] = [];
  const ask = (kind: PartnerWish['kind'], days: number, area?: string) => {
    if (!p.wishes?.some((w) => w.kind === kind)) open.push({ kind, asked: s.day, by: s.day + days, ...(area ? { area } : {}) });
  };
  const together = s.day - (p.since ?? partner.metDay);
  if (couldConceive(sim, partner) && p.plan === undefined && !p.expecting && kids(sim).length < 2 && ageOf(partner, s.day) >= 25 && together > 400) ask('child', 900);
  if (p.work?.status === 'home' && youngest(sim) > 3) ask('work', 300);
  if (partner.bond === 'partner' && together > 900) ask('marry', 540);
  if (p.living === 'together' && together > 1200) {
    const area = createRng(`${s.seed}:kin:${personSeed(partner)}:${s.city}`, 'npc').pick(Object.values(neighbourhoodsOf(s.city, yearOfDay(s.day))).flat());
    if (area !== s.player.neighbourhood && !s.player.flags.includes(`moved_for_${partner.id}`)) ask('near_family', 1000, area);
  }
  ask('time', 150);
  if (s.day - (p.lastTripDay ?? 0) > 400) ask('away', 240);
  if (open.length === 0) return;
  const wish = rng.pick(open);
  p.wishes = [...(p.wishes ?? []), wish];
  log(sim, { kind: 'system', title: `Something ${partner.firstName} wants`, text: `${wishText(sim, partner, wish)} It is said lightly, while looking at something else.`, significance: 2, npcIds: [partner.id], eventId: 'partner_wish' });
}

// ---------------------------------------------------------------------------------------------------------------------
// The big conversations, which they can refuse

export function moveIn(sim: Sim): Answer {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner) return no('You are not seeing anybody.');
  if (youngCouple(sim) || playerAge(sim) < 18) return no('Not until you are both 18.');
  const p = recordFor(sim, partner);
  if (p.living === 'together') return no('You already live together.');
  if (partner.relationship < 50) return no(`${partner.firstName} likes having somewhere to go home to. Not yet.`);
  p.living = 'together';
  const place = placeOf(s).status;
  let where = `${partner.firstName} arrives with four boxes and a plant that will outlive both of you.`;
  if (place === 'family' || place === 'relative' || place === 'room' || place === 'care') {
    const moved = movePlayerHome(sim, { why: `You and ${partner.firstName} take a place together.` });
    if (!moved.ok) {
      p.living = 'separate';
      return no(moved.message);
    }
    where = moved.message;
  } else log(sim, { kind: 'milestone', title: 'Moved in', text: `You and ${partner.firstName} share an address.`, significance: 3, npcIds: [partner.id], eventId: 'partner_move_in' });
  partner.relationship = clamp(partner.relationship + 5, -100, 100);
  s.player.happiness = clamp(s.player.happiness + 5, 0, 100);
  return yes(where);
}

export function setFinances(sim: Sim, mode: 'joint' | 'separate'): Answer {
  const partner = partnerOf(sim);
  const p = partnerState(sim);
  if (!partner || !p) return no('No partner.');
  if (mode === p.finances) return no(mode === 'joint' ? 'You already share an account.' : 'You already keep your own accounts.');
  if (mode === 'joint' && (p.living !== 'together' || partner.relationship < 55)) return no(`${partner.firstName} would rather keep their own account for now.`);
  p.finances = mode;
  p.strain = clamp(p.strain + (mode === 'joint' ? -2 : 5), 0, 100);
  return yes(mode === 'joint' ? 'One account, two names, and every purchase visible to both.' : 'You go back to two accounts. The bank asks if everything is all right.');
}

export function setPrenup(sim: Sim, on: boolean): Answer {
  const partner = partnerOf(sim);
  const p = partnerState(sim);
  if (!partner || !p) return no('No partner.');
  if (partner.bond === 'spouse') return no('A prenup is signed before the marriage, not after.');
  if (on && partner.relationship < 45) return no(`${partner.firstName} reads the first page and hands it back.`);
  p.prenup = on;
  partner.relationship = clamp(partner.relationship + (on ? -3 : 2), -100, 100);
  return yes(on ? 'The prenup is signed. The conversation cost more than the lawyer.' : 'You tear it up. That is a decision, not a gesture.');
}

/** Ask them to work full time, part time or not at all. It is their job, so it is their answer. */
export function askWork(sim: Sim, status: 'full' | 'part' | 'home'): Answer {
  const partner = partnerOf(sim);
  const p = partnerState(sim);
  if (!partner || !p) return no('No partner.');
  if (p.work!.status === 'retired') return no(`${partner.firstName} has done their years.`);
  if (p.work!.status === status) return no('That is how things are already.');
  const soon = pace(sim, 'partner_talk', 90);
  if (soon) return no(soon);
  const small = youngest(sim) < 5;
  const keen = p.wishes?.some((w) => w.kind === 'work');
  const agree = status === 'full' ? keen || (partner.relationship >= 45 && !small) : status === 'part' ? partner.relationship >= 50 || small : partner.relationship >= 60 && (small || partner.attributes.ambition < 9);
  if (!agree) {
    p.strain = clamp(p.strain + 5, 0, 100);
    return no(status === 'full' ? `“And who is here at half past three?” says ${partner.firstName}. The answer is no.` : `“I like my job,” says ${partner.firstName}. “You could give up yours.” The answer is no.`);
  }
  p.work = { ...p.work!, status };
  partner.relationship = clamp(partner.relationship + (keen && status !== 'home' ? 3 : -2), -100, 100);
  settleWishes(sim, partner, p);
  const text = status === 'full' ? `${partner.firstName} goes full time. There is a new coat, and a list on the fridge.` : status === 'part' ? `${partner.firstName} goes down to three days a week.` : `${partner.firstName} gives in their notice. The leaving card says things nobody had said before.`;
  log(sim, { kind: 'system', title: `${partner.firstName}’s work`, text, significance: 2, npcIds: [partner.id], eventId: 'partner_work' });
  return yes(text);
}

// ---------------------------------------------------------------------------------------------------------------------
// Children

function motherOf(sim: Sim, partner: Npc): Person | undefined {
  return partner.sex === sim.state.player.sex ? undefined : partner.sex === 'female' ? partner : sim.state.player;
}

function couldConceive(sim: Sim, partner: Npc): boolean {
  const mother = motherOf(sim, partner);
  if (!mother) return false;
  const age = ageOf(mother, sim.state.day);
  return age >= 18 && age < 45;
}

/** Chance of a pregnancy in one month of trying, by the mother's age. */
export function monthlyChance(motherAge: number): number {
  return motherAge < 18 || motherAge >= 45 ? 0 : motherAge < 30 ? 0.17 : motherAge < 35 ? 0.13 : motherAge < 40 ? 0.08 : 0.025;
}

/** Whether there is still a question to ask: a couple who could have a child, and are not too old for it. */
export const childrenOpen = (sim: Sim): boolean => {
  const partner = partnerOf(sim);
  return Boolean(partner && !inPrison(sim) && couldConceive(sim, partner));
};

export type FamilyPlan = 'trying' | 'wait' | 'done';

export function planFamily(sim: Sim, plan: FamilyPlan): Answer {
  const partner = partnerOf(sim);
  if (!partner) return no('No partner.');
  if (playerAge(sim) < 18 || youngCouple(sim)) return no('Not yet.');
  const p = recordFor(sim, partner);
  if (p.plan === plan) return no('That is what you both agreed.');
  if (plan === 'trying') {
    if (p.expecting) return no('There is one on the way already.');
    if (!couldConceive(sim, partner)) return no(motherOf(sim, partner) ? 'It is too late for that now. You both knew, and you both say it anyway.' : 'It would take somebody else’s help. That is a longer road.');
    if (partner.relationship < 45) return no(`“With things as they are?” says ${partner.firstName}. The answer is no.`);
    if (kids(sim).length >= 3 && partner.relationship < 75) return no(`${partner.firstName} looks at the shoes in the hall. The answer is no.`);
    p.plan = plan;
    p.nextTryNoticeDay = sim.state.day + createRng(`${sim.state.seed}:family-notice-start:${partner.id}:${sim.state.day}`, 'text').int(150, 210);
    partner.relationship = clamp(partner.relationship + 3, -100, 100);
    return yes('You agree to try. Nobody tells their mother.');
  }
  p.plan = plan;
  delete p.nextTryNoticeDay;
  const wanted = p.wishes?.some((w) => w.kind === 'child');
  if (wanted) {
    refuseWish(sim, 'child');
    return yes(`${partner.firstName} had hoped for something else. They say it is fine, and fold the same towel twice.`);
  }
  return yes(plan === 'wait' ? 'Not yet. You will know when, you tell each other.' : 'You decide the family is what it is. It is a relief to stop being asked.');
}

function childrenTick(sim: Sim, partner: Npc | undefined): void {
  const s = sim.state;
  const expecting = s.partner?.expecting;
  if (expecting) {
    const mother = s.player.sex === 'female' ? s.player : s.npcs[expecting.otherId];
    if (!mother || ('deathDay' in mother && mother.deathDay !== undefined)) {
      delete s.partner!.expecting;
      delete s.partner!.babyNaming;
      delete s.partner!.nextTryNoticeDay;
    }
    else if (s.day >= expecting.due) {
      const selectedName = s.partner?.babyNaming?.selected;
      const child = bearChild(sim, expecting.otherId);
      if (selectedName) {
        child.firstName = selectedName;
        const legacy = s.legacy.find((row) => row.id === child.id);
        if (legacy) legacy.name = `${child.firstName} ${child.surname}`;
        const entry = [...s.log].reverse().find((row) => row.npcIds?.includes(child.id) && row.title === 'A child is born');
        if (entry) entry.text = `${child.firstName} ${child.surname} was born.`;
        const notice = [...s.inbox].reverse().find((row) => row.subject === 'A new arrival' && row.body.includes(child.surname));
        if (notice) notice.body = `The birth of ${child.firstName} ${child.surname} has been entered in the family record.`;
      }
      delete s.partner?.babyNaming;
    }
    return;
  }
  const p = s.partner;
  if (!partner || !p?.plan || inPrison(sim) || !couldConceive(sim, partner)) return;
  const trying = monthlyChance(ageOf(motherOf(sim, partner)!, s.day));
  // Plans fail: more often before the pill reached everybody.
  const chance = p.plan === 'trying' ? trying : trying * (yearOfDay(s.day) < 1967 ? 0.05 : 0.012) * (p.plan === 'done' ? 0.5 : 1);
  if (!createRng(`${s.seed}:conceive:${s.day}`, 'npc').chance(chance)) {
    if (p.plan === 'trying') {
      if (p.nextTryNoticeDay === undefined) p.nextTryNoticeDay = s.day + createRng(`${s.seed}:family-notice-start:${partner.id}:${s.day}`, 'text').int(150, 210);
      if (s.day >= p.nextTryNoticeDay) {
        addCorrespondence(sim, {
          kind: correspondenceKind(sim), sender: partner.firstName, subject: 'Not this month',
          body: `It has not happened this month. ${partner.firstName} says you can keep trying, or talk about waiting.`,
        });
        p.nextTryNoticeDay = s.day + createRng(`${s.seed}:family-notice-next:${partner.id}:${p.nextTryNoticeDay}`, 'text').int(150, 210);
      }
    }
    return;
  }
  expectBaby(sim, partner.id, s.day + 250);
  const surprise = p.plan !== 'trying';
  if (!surprise) p.plan = 'wait';
  log(sim, { kind: 'milestone', title: 'A baby on the way', text: `${surprise ? 'It was not the plan. ' : ''}${s.player.sex === 'female' ? `You tell ${partner.firstName} in the kitchen, holding the edge of the sink.` : `${partner.firstName} tells you in the kitchen, holding the edge of the sink.`}`, significance: 4, npcIds: [partner.id], eventId: 'partner_expecting' });
}

// ---------------------------------------------------------------------------------------------------------------------
// When it strains

export function counseling(sim: Sim): Answer {
  const partner = partnerOf(sim);
  const p = partnerState(sim);
  if (!partner || !p) return no('No partner.');
  const soon = tooSoon(sim, 'partner_counsel', 90);
  if (soon) return no(soon);
  const cost = price(sim, 1);
  if (sim.state.player.money.units < cost.units) return no('You cannot afford a course of it.');
  if (partner.relationship < 5) return no(`${partner.firstName} says it is a bit late to pay somebody to listen.`);
  pace(sim, 'partner_counsel', 90);
  addMoney(sim, neg(cost));
  p.strain = clamp(p.strain - 18, 0, 100);
  partner.relationship = clamp(partner.relationship + 6, -100, 100);
  p.lastCounselDay = sim.state.day;
  return yes('An hour a week in a room with a plant. It helps, which is not the same as fixing it.');
}

/** Somebody you already know, if there is anybody, or somebody new. */
export function startAffair(sim: Sim): Answer {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner || youngCouple(sim) || playerAge(sim) < 18) return no('No.');
  const p = recordFor(sim, partner);
  if (p.affair) return no('There is one already.');
  const soon = pace(sim, 'partner_affair', 365);
  if (soon) return no(soon);
  const age = playerAge(sim);
  const rng = createRng(`${s.seed}:affair:${s.day}`, 'npc');
  const known = Object.values(s.npcs).filter((n) => isAlive(n) && !n.relation && n.id !== partner.id && n.sex === partner.sex && n.relationship >= 10 && ageOf(n, s.day) >= 21 && Math.abs(ageOf(n, s.day) - age) <= 12);
  const other = known.length ? rng.pick(known) : createNpc(sim, rng, { sex: partner.sex, birthDay: birthDayForAge(sim, rng, Math.max(21, age + rng.int(-5, 5))), context: 'romance', relationship: 40 });
  other.relationship = Math.max(other.relationship, 40);
  p.affair = { npcId: other.id, since: s.day };
  log(sim, { kind: 'system', title: `You and ${other.firstName}`, text: `It starts with a lift home from ${other.firstName} ${other.surname}. You sit in the parked car for a long time.`, significance: 3, npcIds: [other.id], eventId: 'affair_begins' });
  return yes(`It starts with a lift home from ${other.firstName} ${other.surname}. Now there is something you do not say.`);
}

export function endAffair(sim: Sim): Answer {
  const p = partnerState(sim);
  const other = p?.affair && sim.state.npcs[p.affair.npcId];
  if (!p?.affair) return no('There is nothing to end.');
  delete p.affair;
  if (other && isAlive(other)) {
    other.relationship = clamp(other.relationship - 30, -100, 100);
    other.grudge = clamp(other.grudge + 4, 0, 20);
  }
  return yes(`You end it with ${other?.firstName ?? 'them'}, in a car park. Nobody at home knows there was anything to end.`);
}

const inPublicEye = (sim: Sim): boolean => sim.state.player.paths.fame.active || Boolean(sim.state.politics?.office) || Boolean(sim.state.royalty?.active);

/** They find out: from somebody who had heard (npc/gossip.ts), from you, or from a receipt. Saying it yourself costs less. */
export function affairOut(sim: Sim, tellerId?: string, confessed = false): void {
  const s = sim.state;
  const partner = partnerOf(sim);
  const p = partnerState(sim);
  if (!partner || !p?.affair) return;
  const other = s.npcs[p.affair.npcId];
  const teller = tellerId ? s.npcs[tellerId] : undefined;
  delete p.affair;
  partner.relationship = clamp(partner.relationship - (confessed ? 24 : 35), -100, 100);
  partner.grudge = clamp(partner.grudge + (confessed ? 4 : 8), 0, 20);
  p.strain = clamp(p.strain + (confessed ? 30 : 40), 0, 100);
  if (!s.player.flags.includes('partner_scandal')) s.player.flags.push('partner_scandal');
  const how = confessed ? 'You told them yourself' : teller ? `${teller.firstName} ${teller.surname} told them` : 'They found a receipt';
  log(sim, { kind: 'milestone', title: `${partner.firstName} knows`, text: `${how}. ${partner.firstName} says ${other ? `${other.firstName}’s name` : 'the name'} once, to see what your face does.`, significance: 5, npcIds: [partner.id, ...(other ? [other.id] : []), ...(teller ? [teller.id] : [])], eventId: 'affair_found_out' });
  if (inPublicEye(sim)) {
    s.player.paths.fame.heat = clamp(s.player.paths.fame.heat + 15, 0, 100);
    (s.headlines ??= []).push({ day: s.day, kind: 'divergence', title: 'A story about the marriage', text: `${s.player.firstName} ${s.player.surname} is photographed somewhere they should not have been.` });
  }
}

/** Mostly it is people who tell; now and then it is a receipt. */
function affairTick(sim: Sim, p: PartnerState, rng: RandomStream): void {
  if (p.affair && rng.chance(0.03)) affairOut(sim);
}

/** What you keep of the money when a shared home is divided. */
export function keepShare(sim: Sim): number {
  const p = partnerView(sim);
  return p?.prenup ? 0.65 : p?.finances === 'joint' ? 0.45 : 0.55;
}

function part(sim: Sim, partner: Npc, theyLeft: boolean): Answer {
  const s = sim.state;
  const married = partner.bond === 'spouse';
  const shared = married || partnerView(sim)?.living === 'together';
  const keep = keepShare(sim);
  if (shared) s.player.money = money(s.player.money.currency, (s.player.money.units * BigInt(Math.round(keep * 100))) / 100n);
  // The settlement reaches the companies too: a prenup protects more of the stake, joint money less.
  if (shared) settleBusinessDivorce(sim, partner.id, s.partner?.prenup ? 0.15 : s.partner?.finances === 'joint' ? 0.4 : 0.25);
  // As in law, the end of it takes them out of the will.
  const will = s.player.will;
  if (will) {
    will.beneficiaries = will.beneficiaries.filter((id) => id !== partner.id);
    if (will.shares) delete will.shares[partner.id];
  }
  partner.bond = 'ex_partner';
  partner.relationship = clamp(partner.relationship - (shared ? 30 : 25), -100, 100);
  s.partner = { ...defaults(), ...(s.partner?.expecting ? { expecting: s.partner.expecting } : {}) };
  if (!s.partner.expecting) delete s.partner;
  if (married) s.player.flags.push('divorced');
  s.player.happiness = clamp(s.player.happiness - (theyLeft ? 12 : shared ? 8 : 5), 0, 100);
  const settled = shared ? ` You keep ${Math.round(keep * 100)}% of the money.` : '';
  const text = theyLeft ? `${partner.firstName} leaves on a weekday, with a suitcase that was already packed.${settled}` : shared ? `It ends with signatures and a van.${settled}` : 'Nobody shouted. That was the sad part.';
  log(sim, { kind: 'milestone', title: married ? 'Divorce' : `The end of you and ${partner.firstName}`, text, significance: married ? 5 : 3, npcIds: [partner.id], eventId: married ? 'partner_divorce' : 'partner_break_up' });
  if (married && inPublicEye(sim)) (s.headlines ??= []).push({ day: s.day, kind: 'divergence', title: 'The marriage ends', text: 'A short statement asks for privacy. The settlement is not in it.' });
  return yes(shared ? text : `You end it with ${partner.firstName}. A jumper comes back in a carrier bag.`);
}

/** End it with somebody you are neither married to nor living with. No lawyers, no split. */
export function breakUp(sim: Sim): Answer {
  const partner = partnerOf(sim);
  if (!partner) return no('No partner.');
  if (partnerView(sim)!.living === 'together') return no('You share a home. That takes a divorce or a split.');
  return part(sim, partner, false);
}

export function divorce(sim: Sim): Answer {
  const partner = partnerOf(sim);
  if (!partner || partnerView(sim)!.living !== 'together') return no('There is nothing to divide. You can simply end it.');
  return part(sim, partner, false);
}

// ---------------------------------------------------------------------------------------------------------------------

/** A month of shared life. */
export function partnerMonthly(sim: Sim): void {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner || youngCouple(sim)) return childrenTick(sim, undefined);
  const p = recordFor(sim, partner);
  p.work = partnerJob(sim, partner);
  partner.occupation ??= p.work.title;
  const rng = createRng(`${s.seed}:partner:${personSeed(partner)}:${s.day}`, 'npc');
  childrenTick(sim, partner);
  settleWishes(sim, partner, p);
  // Nobody can move house or go away for a weekend from a cell. What was asked for waits until they are out.
  if (inPrison(sim)) for (const w of p.wishes ?? []) w.by = Math.max(w.by, s.day + 90);
  for (const w of (p.wishes ?? []).filter((x) => x.by < s.day)) {
    p.wishes = p.wishes!.filter((x) => x !== w);
    p.brokenDay = s.day;
    const small = w.kind === 'time' || w.kind === 'away';
    p.strain = clamp(p.strain + (small ? 5 : 10), 0, 100);
    partner.relationship = clamp(partner.relationship - (small ? 3 : 7), -100, 100);
    log(sim, { kind: 'system', title: `${partner.firstName} has stopped asking`, text: `${wishText(sim, partner, w)} The date they had in mind has gone by.`, significance: 3, npcIds: [partner.id], eventId: 'partner_wish_lapsed' });
  }
  newWish(sim, partner, p, rng);
  affairTick(sim, p, rng);

  // Strain moves a little each month towards what the life around it deserves.
  const pull = 15 + pressures(sim, partner, p).reduce((sum, x) => sum + x.weight, 0) - (s.day - (p.lastTripDay ?? -999) < 180 ? 10 : 0) - (s.day - (p.lastCounselDay ?? -999) < 365 ? 8 : 0);
  p.strain = clamp(p.strain + clamp(pull - p.strain, -2, 2), 0, 100);
  // Ordinary months mend small things.
  if (p.strain < 45 && partner.relationship < 60) partner.relationship += 1;
  if (p.strain > 75 && rng.chance(0.06)) {
    part(sim, partner, true);
  } else if (p.strain > 50 && rng.chance(0.08)) {
    partner.relationship = clamp(partner.relationship - 3, -100, 100);
    log(sim, { kind: 'system', title: '“We need to talk”', text: `${partner.firstName} says it from the doorway. ${pressures(sim, partner, p)[0]?.why ?? ''}`.trim(), significance: 3, npcIds: [partner.id], eventId: 'partner_talk' });
  }
}

/** How long the two of you have been together, in whole years. */
export function yearsTogether(sim: Sim): number {
  const partner = partnerOf(sim);
  if (!partner) return 0;
  const from = sim.state.partner?.since ?? partner.metDay;
  let n = 0;
  while (addYears(from, n + 1) <= sim.state.day) n += 1;
  return n;
}
