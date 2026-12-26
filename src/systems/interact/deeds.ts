/**
 * What a person can do to, for and about somebody else, or for themselves. One set of rules: a menu, a sentence somebody
 * typed and somebody in the world deciding for themselves all end up here (docs/LIVING_CITY.md). Where another system
 * already owns the thing (seeing a friend, asking for a rise, going to the pub), this calls it and adds nothing.
 */
import type { ActionOutcome } from '../../contracts/actions';
import { registerActionHandler, resolveAction, type ActionResolution } from '../../engine/actions';
import { systemCard } from '../../engine/events';
import { pace, tooSoon } from '../../engine/pace';
import { neg, type Money } from '../../engine/money';
import { createRng, type RandomStream } from '../../engine/rng';
import { addMoney, ageOf, clamp, fullName, isAlive, personSeed, playerAge, type Sim } from '../../engine/sim';
import type { AttributeId } from '../../engine/attributes';
import type { Card, Npc } from '../../engine/state';
import { arrest, inPrison } from '../../paths/paths';
import { careerById } from '../../data/careers';
import { applyForJob, jobMarket } from '../jobMarket';
import { careerMoveBlocker, careerPowerMove, quickGigsFor, takeQuickGig, type CareerMove, type QuickGig } from '../careerOverview';
import { isHaunt, visit, visitReason, visitWords } from '../city/haunts';
import { callInFavour, contactActionText, digForDirt, recordLeverage } from '../contacts';
import { partnerOf, proposeBlocker, proposeTo, ringCost } from '../dating';
import { fileIncident } from '../investigation';
import { lastSeen, spendTime, visitBlocker } from '../npcMemory';
import { bond, feel, him, his, he, knack, note, price, show, weeks } from '../ordinary/kit';
import { startStory } from '../ordinary/talk';
import { breakUp, divorce, doTogether, togetherBlocker } from '../partner';
import { closeEmployment } from '../workLife';
import type { DeedId, Manner, Step } from './types';

export const DEED_ACTION = 'deed';
export const DEED_CARD = 'deed_';

export interface DeedDef {
  id: DeedId;
  label: string;
  /** What it is, for the builder. */
  does: string;
  /** What has to be filled in before it can happen. */
  needs?: readonly ('who' | 'other' | 'what' | 'amount')[];
  group: 'talk' | 'help' | 'trouble' | 'love' | 'self' | 'work';
  manners?: readonly Manner[];
  from?: number;
  /** Ask before doing it. */
  stakes?: true;
  /** What could go wrong, plainly. */
  risk?: (sim: Sim, step: Step, n?: Npc) => string;
}

const ALL: readonly Manner[] = ['kindly', 'honestly', 'bluntly', 'jokingly'];
export const DEEDS: readonly DeedDef[] = [
  { id: 'talk', group: 'talk', label: 'Talk to them', does: 'Ask how things are, and listen to the answer.', needs: ['who'], manners: ALL },
  { id: 'visit', group: 'talk', label: 'Spend the afternoon with them', does: 'It takes hours out of the month, and it is what keeps people.', needs: ['who'] },
  { id: 'compliment', group: 'talk', label: 'Say something nice', does: 'Cheap, and nobody does it enough.', needs: ['who'], manners: ['honestly', 'jokingly', 'quietly'] },
  { id: 'advice', group: 'talk', label: 'Ask their advice', does: 'People like to be asked. Some of them are even right.', needs: ['who'] },
  { id: 'apologise', group: 'talk', label: 'Say sorry', does: 'It may take them a while to answer.', needs: ['who'], manners: ALL },
  { id: 'forgive', group: 'talk', label: 'Tell them it is forgotten', does: 'You put it down. They may pick theirs up.', needs: ['who'], manners: ['kindly', 'bluntly', 'jokingly'] },
  { id: 'confide', group: 'talk', label: 'Tell them a secret', does: 'It brings people closer. It also gives them something.', needs: ['who'], risk: (_s, _x, n) => `If ${n?.firstName ?? 'they'} cannot keep it, it will be all round the place.` },
  { id: 'promise', group: 'talk', label: 'Promise to come and see them', does: 'You have two months to do it. They will be counting.', needs: ['who'], risk: () => 'Break it, and it is worse than never having said it.' },
  { id: 'introduce', group: 'help', label: 'Introduce them to somebody', does: 'Two people you know meet because of you.', needs: ['who', 'other'] },
  { id: 'gift', group: 'help', label: 'Give them a present', does: 'You decide how much to spend.', needs: ['who', 'amount'] },
  { id: 'lend', group: 'help', label: 'Lend them money', does: 'Most people pay it back.', needs: ['who', 'amount'], risk: () => 'You might not see it again. You might not see them again.' },
  { id: 'borrow', group: 'help', label: 'Ask them for money', does: 'You will owe it back in six months.', needs: ['who', 'amount'], from: 16, risk: () => 'If you cannot pay it back in six months, they will remember it.' },
  { id: 'favour', group: 'help', label: 'Call in a favour', does: 'Only if they owe you one.', needs: ['who'], from: 16 },
  { id: 'warn', group: 'help', label: 'Warn them about somebody', does: 'They will be careful. The other one may hear who said it.', needs: ['who', 'other'] },
  { id: 'argue', group: 'trouble', label: 'Have it out with them', does: 'It clears the air, or it does not.', needs: ['who'], manners: ['honestly', 'bluntly', 'angrily'] },
  { id: 'insult', group: 'trouble', label: 'Insult them', does: 'It feels good for about a minute.', needs: ['who'], manners: ['bluntly', 'jokingly', 'angrily'] },
  { id: 'lie', group: 'trouble', label: 'Tell them a lie about yourself', does: 'You sound better than you are, for now.', needs: ['who'], from: 10, risk: () => 'If it comes out, they will wonder what else was a lie.' },
  { id: 'rumour', group: 'trouble', label: 'Spread a story about somebody', does: 'You tell one person. After that it is not yours.', needs: ['who', 'other'], from: 12, stakes: true, risk: () => 'Stories can be walked back to whoever began them.' },
  { id: 'dirt', group: 'trouble', label: 'Dig up something on them', does: 'You pay somebody to ask around.', needs: ['who'], from: 16, risk: (sim) => `It costs ${price(sim, 0.5)}, and they may hear you were asking.` },
  { id: 'spy', group: 'trouble', label: 'Follow them for a day', does: 'You find out where they really go.', needs: ['who'], from: 14, risk: () => 'If they see you, it will be hard to explain.' },
  { id: 'threaten', group: 'trouble', label: 'Threaten them', does: 'They may do as you say. They may go to the police.', needs: ['who'], manners: ['quietly', 'angrily'], from: 14, stakes: true, risk: () => 'It is a crime. If they report it, the police will come to you.' },
  { id: 'hit', group: 'trouble', label: 'Hit them', does: 'You both get hurt, one way or another.', needs: ['who'], from: 10, stakes: true, risk: () => 'It is a crime, you could be hurt, and somebody will probably see.' },
  { id: 'steal', group: 'trouble', label: 'Steal from them', does: 'A little money, when they are not looking.', needs: ['who'], from: 10, stakes: true, risk: () => 'It is a crime, and they know you.' },
  { id: 'cut_off', group: 'trouble', label: 'Cut them out of your life', does: 'No more calls, no more Christmas.', needs: ['who'], from: 14, stakes: true, risk: () => 'You can say sorry later. It will not be the same.' },
  { id: 'evening', group: 'love', label: 'Spend the evening together', does: 'You and whoever you are with. Once a month it counts.', needs: ['what'], from: 16 },
  { id: 'propose', group: 'love', label: 'Ask them to marry you', does: 'You will need a ring.', needs: ['who'], from: 18, stakes: true, risk: (sim) => `The ring is ${show(sim, ringCost(sim))}.` },
  { id: 'break_up', group: 'love', label: 'End it', does: 'You leave whoever you are with.', from: 14, stakes: true, risk: (sim) => (partnerOf(sim)?.bond === 'spouse' ? 'It means a divorce. The money gets split.' : 'There is no nice way.') },
  { id: 'place', group: 'self', label: 'Go somewhere', does: 'The café, the pub, the park, the library, the allotment or the pitch.', needs: ['what'] },
  { id: 'rest', group: 'self', label: 'Do nothing for a day', does: 'You are allowed.' },
  { id: 'exercise', group: 'self', label: 'Go for a run', does: 'Good for you. It does not feel like it.', from: 8 },
  { id: 'practise', group: 'self', label: 'Practise something', does: 'An hour a day for a month. Small steps, and they stay.', needs: ['what'], from: 6 },
  { id: 'give_away', group: 'self', label: 'Give money to charity', does: 'Nobody has to know.', needs: ['amount'], from: 10 },
  { id: 'job', group: 'work', label: 'Apply for a job', does: 'You need to be old enough and to have the right exams.', needs: ['what'] },
  { id: 'gig', group: 'work', label: 'Find a day’s work', does: 'Cash at the end of it.', needs: ['what'], from: 10 },
  { id: 'raise', group: 'work', label: 'Ask for a rise', does: 'Once a year. How you have been doing is most of the answer.' },
  { id: 'stay_late', group: 'work', label: 'Stay late at work', does: 'It gets noticed. So does your empty chair at home.' },
  { id: 'cover', group: 'work', label: 'Cover for somebody at work', does: 'They will owe you one.' },
  { id: 'quit', group: 'work', label: 'Quit your job', does: 'You walk out today.', stakes: true, risk: () => 'There is no pay after this, and no going back on Monday.' },
  { id: 'menu', group: 'self', label: 'Something from another page', does: '', needs: ['what'] },
  { id: 'page', group: 'self', label: 'Open a page', does: '', needs: ['what'] },
];
export const deedById = (id: string): DeedDef | undefined => DEEDS.find((d) => d.id === id);

/** What can be practised, and the ability it is. Visible ones only. */
export const PRACTICE: readonly { id: AttributeId; label: string; words: RegExp }[] = [
  { id: 'publicSpeaking', label: 'Speaking in public', words: /speak|speech|public|debat/ },
  { id: 'languageAptitude', label: 'A language', words: /language|french|german|spanish|italian|polish|english|read|writ/ },
  { id: 'mathAptitude', label: 'Sums', words: /math|sums|number|count|chess/ },
  { id: 'coordination', label: 'Using your hands', words: /draw|paint|juggl|hands|guitar|piano|music|instrument|typing|driving/ },
  { id: 'strength', label: 'Lifting heavy things', words: /weight|lift|strength|strong|gym|box/ },
  { id: 'memory', label: 'Remembering things', words: /memor|remember|poem|cards/ },
  { id: 'creativity', label: 'Making things up', words: /creativ|story|stories|song|invent|poetry/ },
];
export const EVENINGS = [{ id: 'in', label: 'A night in' }, { id: 'out', label: 'A night out' }, { id: 'away', label: 'A weekend away' }, { id: 'family', label: 'See their family' }, { id: 'talk', label: 'Talk something through' }] as const;

const amountOf = (sim: Sim, step: Step): Money => ({ currency: sim.state.player.money.currency, units: BigInt(step.amount ?? '0') });
const MOVE: Partial<Record<DeedId, CareerMove>> = { raise: 'raise', stay_late: 'overtime', cover: 'cover' };

/** Why it cannot be done today. Looks, and changes nothing. */
export function deedBlocker(sim: Sim, step: Step): string | undefined {
  const s = sim.state;
  const d = deedById(step.deed);
  if (!d) return 'That is not something you can do.';
  if (s.ended) return 'It is too late for that.';
  const age = playerAge(sim);
  if (age < 5) return 'You are too small. You can cry, and somebody will come.';
  if (d.from && age < d.from) return `You are too young for that. Wait until you are ${d.from}.`;
  if (inPrison(sim) && !['practise', 'exercise', 'rest', 'apologise', 'forgive', 'page', 'menu'].includes(d.id)) return 'Not from in here.';
  const n = step.who ? s.npcs[step.who] : undefined;
  if (d.needs?.includes('who')) {
    if (!n) return 'Who do you mean?';
    if (!isAlive(n)) return `${n.firstName} died. You can only go and stand there.`;
  }
  if (d.needs?.includes('other')) {
    const o = step.other ? s.npcs[step.other] : undefined;
    if (!o || !isAlive(o)) return 'There is somebody else in this. Who?';
    if (o.id === n?.id) return 'That needs two different people.';
  }
  if (d.needs?.includes('amount')) {
    if (!step.amount || BigInt(step.amount) <= 0n) return 'How much?';
    if (d.id !== 'borrow' && s.player.money.units < BigInt(step.amount)) return s.player.money.units < 0n ? `You are ${show(sim, neg(s.player.money))} in debt already.` : `You have ${show(sim, s.player.money)}.`;
  }
  if (d.needs?.includes('what') && !step.what) return d.id === 'job' ? 'Which job?' : d.id === 'place' ? 'Where?' : d.id === 'practise' ? 'Practise what?' : 'Which one?';
  const again = n && !['visit', 'dirt', 'favour', 'propose', 'gift', 'cut_off'].includes(d.id) ? tooSoon(sim, `deed:${d.id}:${n.id}`) : undefined;
  if (again) return `You have done that with ${n!.firstName} this month. Leave it a while.`;
  const minor = n && ageOf(n, s.day) < 16;
  switch (d.id) {
    case 'visit': return visitBlocker(sim, n!);
    case 'forgive': return n!.grudge > 0 || n!.nemesis || n!.relationship < 0 ? undefined : 'There is nothing to forgive. Say it anyway, and they will wonder what they did.';
    case 'apologise': return n!.relationship < 60 || n!.grudge > 0 ? undefined : `${n!.firstName} has no idea what you are sorry for.`;
    case 'borrow': return minor ? 'You are not taking money off a child.' : n!.relationship < 5 ? `${n!.firstName} does not know you well enough for that.` : s.debtsOwed?.some((x) => x.npcId === n!.id && !x.settled) ? `You still owe ${n!.firstName} from last time.` : BigInt(step.amount!) > weeks(sim, 12).units ? `Nobody you know has that much to spare. Try under ${price(sim, 12)}.` : undefined;
    case 'hit': return minor && age >= 16 ? 'No. That is a child.' : undefined;
    case 'threaten': return minor && age >= 16 ? 'No. That is a child.' : undefined;
    case 'propose': return proposeBlocker(sim, n!.id);
    case 'break_up': return partnerOf(sim) ? undefined : 'You are not with anybody.';
    case 'evening': return togetherBlocker(sim, step.what as 'in');
    case 'cut_off': return n!.relation === 'child' && ageOf(n!, s.day) < 18 ? 'They are your child, and they live with you.' : tooSoon(sim, `deed:cut_off:${n!.id}`, 365);
    case 'place': return isHaunt(step.what as 'pub') ? visitReason(sim, step.what as 'pub') : 'There is not one near you.';
    case 'rest': case 'exercise': return tooSoon(sim, `deed:${d.id}`);
    case 'practise': return tooSoon(sim, 'deed:practise') ? 'You are already practising something this month.' : undefined;
    case 'raise': case 'stay_late': case 'cover': return careerMoveBlocker(sim, MOVE[d.id]!);
    case 'quit': return s.player.job ? undefined : 'You do not have a job to quit.';
    case 'job': {
      const market = jobMarket(sim);
      const v = market.vacancies.find((x) => x.career.id === step.what);
      const lacks = v?.requirements.find((r) => r.hard && !r.met);
      return market.closedReason ?? (!v ? 'Nobody is hiring for that.' : v.current ? 'That is your job already.' : lacks ? `They want this first: ${lacks.label.toLowerCase()}. ${lacks.detail}` : market.waitDays > 0 ? 'You have applied for something this month. Wait to hear.' : v.eligible ? undefined : 'They will not take you yet.');
    }
    case 'gig': return s.player.job ? 'You already have a job.' : quickGigsFor(sim).some((g) => g.id === step.what) ? undefined : 'There is nothing like that for somebody your age.';
    default: return undefined;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// How it goes

/** Everybody takes things their own way. Fixed for life, and only ever learned by trying. */
const likes = (sim: Sim, n: Npc): Manner => createRng(`${sim.state.seed}:manner:${personSeed(n)}`, 'npc').pick(['kindly', 'honestly', 'bluntly', 'jokingly'] as const);
/** 0…1: how well it lands, before luck. */
function landing(sim: Sim, n: Npc, manner: Manner | undefined, ability: AttributeId): number {
  const right = manner && manner === likes(sim, n) ? 0.18 : manner === 'angrily' ? -0.15 : 0;
  return clamp(0.5 + n.relationship / 220 - Math.min(20, n.grudge) / 50 + knack(sim, ability) * 0.18 + right, 0.05, 0.95);
}
const ok = (text: string, outcome = 'done', extra: Partial<ActionOutcome> = {}): ActionOutcome => ({ ok: true, outcome, text, ...extra });
const later = (what: string, n: Npc, afterDays: number, inputs: Record<string, string | number> = {}): NonNullable<ActionOutcome['followUps']>[number] => ({
  afterDays, request: { system: 'life', kind: 'deed_later', actor: { type: 'npc', npcId: n.id }, origin: 'follow_up', stream: 'npc', inputs: { what, npcId: n.id, ...inputs }, refs: { npcIds: [n.id] } },
});
const crime = (sim: Sim, n: Npc, o: { kind: 'violence' | 'theft'; severity: number; summary: string; seen: boolean; saw: string }) => fileIncident(sim, {
  kind: o.kind, place: { where: sim.state.city, neighbourhood: sim.state.player.neighbourhood, country: sim.state.country }, offenderIds: [sim.state.player.id], victimIds: [n.id], witnessIds: o.seen ? [n.id] : [],
  evidence: o.seen ? [{ kind: 'witness', strength: 45 + o.severity * 8, heldBy: n.id, note: o.saw }] : [], severity: o.severity, summary: o.summary,
}, { actionId: `deed_${o.kind}`, status: 'unreported' });

const LISTEN = [
  (n: Npc) => `${n.firstName} tells you about ${his(n)} week, all of it, in order. You are glad you asked.`,
  (n: Npc) => `You ask how ${he(n)} is. ${n.firstName} says fine, and then, ten minutes later, tells you.`,
  (n: Npc) => `${n.firstName} does an impression of somebody you both know. It is cruel and completely right.`,
  (n: Npc) => `You talk about the roof, the weather and the price of things. Somehow it is a good talk.`,
];
const FLAT = [
  (n: Npc) => `${n.firstName} looks over your shoulder the whole time.`,
  (n: Npc) => `It is four sentences long, and three of them are yours.`,
  (n: Npc) => `${n.firstName} says ${he(n)} has to be somewhere. ${he(n) === 'he' ? 'He' : 'She'} does not say where.`,
];
const ADVICE = ['Never lend money to somebody with a boat.', 'If you have to ask whether it is too much salt, it is.', 'Sleep on it. If you cannot sleep, that is the answer.', 'Buy the good shoes.', 'Say yes to the funeral and no to the committee.', 'Ring your mother.', 'The one who is shouting is the one who is frightened.', 'Leave ten minutes before you think you should.'];

function run(sim: Sim, step: Step, rng: RandomStream): ActionOutcome {
  const s = sim.state;
  const p = s.player;
  const n = step.who ? s.npcs[step.who]! : undefined!;
  const other = step.other ? s.npcs[step.other]! : undefined!;
  const told = (weight: number, title: string, text: string, people = [n?.id, other?.id].filter((x): x is string => Boolean(x))) => { note(sim, title, text, { weight, people }); return text; };
  if (n && !['visit', 'dirt', 'favour', 'propose', 'gift', 'cut_off'].includes(step.deed)) pace(sim, `deed:${step.deed}:${n.id}`);
  if (n) n.lastMemoryDay = s.day;
  const cold = n && n.relationship < 0;
  switch (step.deed) {
    case 'talk': {
      const good = rng.chance(landing(sim, n, step.manner, 'empathy') + 0.12);
      bond(sim, n.id, { liking: good ? 3 : -1 });
      if (good) feel(sim, { stress: -1, happiness: 1 });
      return ok(told(1, `A talk with ${n.firstName}`, rng.pick(good ? LISTEN : FLAT)(n)), good ? 'warm' : 'flat');
    }
    case 'visit': return ok(told(2, `An afternoon with ${n.firstName}`, spendTime(sim, n.id)));
    case 'compliment': {
      const good = rng.chance(landing(sim, n, step.manner, 'charisma') + 0.2);
      bond(sim, n.id, { liking: good ? 4 : -2 });
      return ok(told(1, `Something nice to ${n.firstName}`, good ? `${n.firstName} says “get away with you”, and is pleased about it until at least Thursday.` : `${n.firstName} asks what you want.`), good ? 'warm' : 'flat');
    }
    case 'advice': {
      bond(sim, n.id, { liking: cold ? 1 : 3 });
      feel(sim, { stress: -1 });
      return ok(told(1, `${n.firstName}’s advice`, `You explain it badly. ${n.firstName} listens, then says: “${rng.pick(ADVICE)}” You are not sure it was about the same thing.`));
    }
    case 'apologise': {
      const wait = rng.int(6, 34);
      const odds = Math.round(clamp(landing(sim, n, step.manner, 'empathy') + (step.manner === 'jokingly' ? -0.1 : 0.12), 0.05, 0.95) * 100);
      return ok(told(2, `Sorry, to ${n.firstName}`, step.manner === 'jokingly' ? `You say it as a joke, so that you can take it back. ${n.firstName} does not laugh, but ${he(n)} does not leave.` : `You say it, and you do not say “but”. ${n.firstName} says ${he(n)} will think about it.`), 'said', { followUps: [later('answer', n, wait, { odds })] });
    }
    case 'forgive': {
      const both = rng.chance(landing(sim, n, step.manner, 'empathy') + 0.15);
      feel(sim, { stress: -5, happiness: 2 });
      bond(sim, n.id, { liking: both ? 14 : 4, grudge: both ? -6 : -2 });
      if (both && n.grudge < 5) n.nemesis = false;
      return ok(told(3, `You and ${n.firstName}`, both ? `You tell ${n.firstName} it is forgotten. ${he(n) === 'he' ? 'He' : 'She'} says it was ${his(n)} fault as well, which you had been waiting years to hear.` : `You tell ${n.firstName} it is forgotten. ${he(n) === 'he' ? 'He' : 'She'} says, “What is?” You feel lighter anyway.`), both ? 'made_up' : 'one_sided');
    }
    case 'confide': {
      const keeps = rng.chance(clamp(0.45 + n.relationship / 200 - Math.min(20, n.grudge) / 40, 0.05, 0.95));
      bond(sim, n.id, { liking: 8 });
      feel(sim, { stress: -4 });
      if (!keeps) startStory(sim, { kind: 'debts', aboutId: 'you', truth: false, first: [n.id] });
      return ok(told(2, `Something you told ${n.firstName}`, `You tell ${n.firstName} a thing you have never said out loud. ${he(n) === 'he' ? 'He' : 'She'} says nothing for a bit, and then puts the kettle on.`), keeps ? 'kept' : 'told');
    }
    case 'promise': return ok(told(2, `A promise to ${n.firstName}`, `You say you will come and see ${him(n)}, properly, soon. ${n.firstName} says that would be nice, in the voice of somebody who has heard it before.`), 'promised', { followUps: [later('promise', n, 60, { made: s.day })] });
    case 'introduce': {
      const click = rng.chance(0.5 + knack(sim, 'networking') * 0.2 + (n.relationship + other.relationship) / 500);
      bond(sim, n.id, { liking: click ? 5 : -2, favour: click ? 1 : 0 });
      bond(sim, other.id, { liking: click ? 5 : -2, favour: click ? 1 : 0 });
      return ok(told(2, `${n.firstName}, meet ${other.firstName}`, click ? `They get on so well that you go home early and nobody notices. They both owe you one.` : `They find out in four minutes that they went for the same job. You hold all three drinks.`), click ? 'click' : 'clash');
    }
    case 'gift': {
      const m = amountOf(sim, step);
      addMoney(sim, neg(m));
      const w = Number(m.units) / Math.max(1, Number(weeks(sim, 1).units));
      const soon = tooSoon(sim, `deed:gift:${n.id}`, 120);
      pace(sim, `deed:gift:${n.id}`, 120);
      const liking = soon ? 1 : clamp(Math.round(3 + Math.sqrt(w) * 8), 2, 16);
      bond(sim, n.id, { liking, ...(w >= 2 && !soon ? { favour: 1 } : {}) });
      return ok(told(w >= 2 ? 3 : 1, `A present for ${n.firstName}`, soon ? `${n.firstName} says you must stop. ${he(n) === 'he' ? 'He' : 'She'} may mean it.` : w >= 6 ? `${n.firstName} opens it, closes it, and asks whether you are dying.` : w >= 0.4 ? `${n.firstName} says you should not have. You should have. You can tell.` : `It is small and exactly right. ${n.firstName} puts it where people will see it.`));
    }
    case 'lend': {
      const m = amountOf(sim, step);
      addMoney(sim, neg(m));
      bond(sim, n.id, { liking: 5, favour: 1 });
      const pays = Math.round(clamp(0.55 + n.relationship / 250 - Math.min(20, n.grudge) / 40, 0.1, 0.95) * 100);
      return ok(told(2, `A loan to ${n.firstName}`, `You lend ${n.firstName} ${show(sim, m)}. ${he(n) === 'he' ? 'He' : 'She'} says the end of the month, and neither of you asks which.`), 'lent', { followUps: [later('repay', n, rng.int(70, 200), { units: m.units.toString(), odds: pays })] });
    }
    case 'borrow': {
      const m = amountOf(sim, step);
      const w = Number(m.units) / Math.max(1, Number(weeks(sim, 1).units));
      if (!rng.chance(clamp(0.25 + n.relationship / 110 - w * 0.06 + (n.favour > 0 ? 0.15 : 0), 0.02, 0.95))) {
        bond(sim, n.id, { liking: -3 });
        return ok(told(2, `Asking ${n.firstName} for money`, `${n.firstName} says ${he(n)} would if ${he(n)} could, and starts to tell you why ${he(n)} cannot. You wish ${he(n)} would stop.`), 'refused');
      }
      addMoney(sim, m);
      (s.debtsOwed ??= []).push({ npcId: n.id, units: m.units.toString(), currency: m.currency, due: s.day + 180 });
      return ok(told(2, `Money from ${n.firstName}`, `${n.firstName} counts out ${show(sim, m)} on the kitchen table and says there is no rush. There is a small rush.`), 'borrowed', { followUps: [later('debt', n, 180)] });
    }
    case 'favour': return ok(contactActionText(callInFavour(sim, n.id)));
    case 'dirt': return ok(contactActionText(digForDirt(sim, n.id)));
    case 'warn': {
      const heard = rng.chance(0.25);
      bond(sim, n.id, { liking: 4 });
      if (heard) bond(sim, other.id, { liking: -12, grudge: 3 });
      return ok(told(2, `A word with ${n.firstName} about ${other.firstName}`, heard ? `${n.firstName} thanks you. By the weekend ${other.firstName} knows exactly who said it.` : `${n.firstName} thanks you, and says ${he(n)} had wondered.`), heard ? 'heard' : 'quiet');
    }
    case 'argue': {
      const clears = rng.chance(landing(sim, n, step.manner, 'assertiveness'));
      feel(sim, { stress: clears ? -3 : 5 });
      bond(sim, n.id, clears ? { liking: 6, grudge: -3 } : { liking: -9, grudge: 2 });
      return ok(told(3, `Having it out with ${n.firstName}`, clears ? `You say it, ${he(n)} says it back, and by the end you are both quite hoarse and rather hungry. You go for chips.` : `${n.firstName} brings up something from years ago. So do you. A door gets it.`), clears ? 'cleared' : 'worse');
    }
    case 'insult': {
      const funny = step.manner === 'jokingly' && rng.chance(landing(sim, n, 'jokingly', 'charisma'));
      bond(sim, n.id, funny ? { liking: 3 } : { liking: -14, grudge: 3 });
      feel(sim, { happiness: 1, stress: funny ? 0 : 2 });
      return ok(told(2, `What you said to ${n.firstName}`, funny ? `${n.firstName} laughs so much that ${he(n)} repeats it to other people, with your name on it.` : `The room goes quiet. ${n.firstName} says, “Right,” and picks up ${his(n)} coat.`), funny ? 'funny' : 'hurt');
    }
    case 'lie': {
      bond(sim, n.id, { liking: 6 });
      return ok(told(1, `What you told ${n.firstName}`, `You tell ${n.firstName} about something you did. You did not do it. ${he(n) === 'he' ? 'He' : 'She'} is very impressed, and wants to know more.`), 'believed', { followUps: [later('lie', n, rng.int(50, 260))] });
    }
    case 'rumour': {
      startStory(sim, { kind: rng.pick(['drink', 'debts', 'theft'] as const), aboutId: other.id, truth: false, first: [n.id] });
      const back = rng.chance(0.3 - knack(sim, 'charisma') * 0.08);
      return ok(told(2, `A story about ${other.firstName}`, `You mention something to ${n.firstName}, and say you probably should not have. ${he(n) === 'he' ? 'He' : 'She'} promises not to tell a soul, and looks at the clock.`), 'told', back ? { followUps: [later('traced', other, rng.int(25, 90))] } : {});
    }
    case 'spy': {
      if (rng.chance(0.28 - knack(sim, 'stressTolerance') * 0.08)) {
        bond(sim, n.id, { liking: -15, grudge: 3 });
        return ok(told(3, `Following ${n.firstName}`, `At the second corner ${n.firstName} turns round and waits for you to catch up. “Well?” ${he(n)} says.`), 'seen');
      }
      const found = rng.chance(0.4) && ageOf(n, s.day) >= 18;
      if (found) recordLeverage(sim, n.id, 'secret', 2, 'Where they go on Thursdays', 'dug_up');
      return ok(told(2, `Following ${n.firstName}`, found ? `${n.firstName} does not go where ${he(n)} says ${he(n)} goes. You stand across the road and write down the time.` : `${n.firstName} buys fish, talks to a dog and goes home. You are cold, and slightly ashamed.`), found ? 'found' : 'nothing');
    }
    case 'threaten': {
      const works = rng.chance(clamp(0.45 + knack(sim, 'assertiveness') * 0.25, 0.1, 0.85));
      const tells = rng.chance(works ? 0.25 : 0.55);
      bond(sim, n.id, { liking: -30, grudge: 6, ...(works ? { favour: 1 } : {}) });
      feel(sim, { stress: 5 });
      crime(sim, n, { kind: 'violence', severity: 2, seen: true, summary: `${n.firstName} ${n.surname} says ${p.firstName} threatened ${him(n)}.`, saw: `${n.firstName} says exactly what was said, and where.` });
      return ok(told(3, `A threat to ${n.firstName}`, works ? `You do not raise your voice. ${n.firstName} agrees with you, twice, and does not look at you.` : `${n.firstName} asks whether that was a threat. You say it was. It sounded better in your head.`), works ? 'worked' : 'failed', tells ? { followUps: [later('police', n, rng.int(3, 21))] } : {});
    }
    case 'hit': {
      const wins = rng.chance(clamp(0.5 + knack(sim, 'strength') * 0.3, 0.1, 0.9));
      bond(sim, n.id, { liking: -40, grudge: 8 });
      feel(sim, { health: wins ? -3 : -10, stress: 8 });
      crime(sim, n, { kind: 'violence', severity: 3, seen: true, summary: `${p.firstName} hit ${n.firstName} ${n.surname}.`, saw: `${n.firstName} has a photograph of the eye, taken the same night.` });
      const tells = rng.chance(playerAge(sim) < 14 ? 0.1 : wins ? 0.6 : 0.3);
      return ok(told(4, `You hit ${n.firstName}`, wins ? `It is over in a second and lasts all year. ${n.firstName} sits down on the pavement. Nobody claps.` : `You hit ${n.firstName}. Then ${n.firstName} hits you, and ${he(n)} has clearly done this before.`), wins ? 'won' : 'lost', tells ? { followUps: [later('police', n, rng.int(1, 9))] } : {});
    }
    case 'steal': {
      const w = 0.1 + rng.next() * 0.5;
      const seen = rng.chance(0.42 - knack(sim, 'coordination') * 0.15);
      if (!seen) addMoney(sim, weeks(sim, w));
      bond(sim, n.id, seen ? { liking: -35, grudge: 6 } : {});
      feel(sim, { stress: 6 });
      crime(sim, n, { kind: 'theft', severity: 2, seen, summary: `Money went from ${n.firstName} ${n.surname}’s house.`, saw: `${n.firstName} came back into the room.` });
      return ok(told(3, `Money from ${n.firstName}`, seen ? `${n.firstName} comes back for ${his(n)} glasses, and you have your hand in ${his(n)} coat. There is no sentence for it.` : `${show(sim, weeks(sim, w))}, out of a jar in the kitchen. ${n.firstName} makes you a sandwich to take home.`), seen ? 'caught' : 'away', seen && rng.chance(0.45) ? { followUps: [later('police', n, rng.int(2, 14))] } : {});
    }
    case 'cut_off': {
      pace(sim, `deed:cut_off:${n.id}`, 365);
      const sad = n.relationship >= 30;
      n.relationship = clamp(Math.min(n.relationship - 45, -10), -100, 100);
      bond(sim, n.id, { grudge: 4 });
      if (n.bond === 'friend') n.bond = 'acquaintance';
      feel(sim, sad ? { happiness: -6, stress: 3 } : { stress: -4 });
      return ok(told(4, `You and ${n.firstName}`, sad ? `You stop answering. ${n.firstName} rings for a month, then at Christmas, and then does not.` : `You stop answering ${n.firstName}. The quiet is wonderful.`), 'cut_off');
    }
    case 'evening': { const r = doTogether(sim, step.what as 'in'); return { ok: r.ok, outcome: r.ok ? 'evening' : 'blocked', text: r.text }; }
    case 'propose': return ok(proposeTo(sim, n.id), 'asked');
    case 'break_up': { const r = partnerOf(sim)?.bond === 'spouse' ? divorce(sim) : breakUp(sim); return { ok: r.ok, outcome: r.ok ? 'ended' : 'blocked', text: r.text }; }
    case 'place': return ok(told(1, 'Out', visit(sim, step.what as 'pub')));
    case 'rest': pace(sim, 'deed:rest'); feel(sim, { stress: -6, happiness: 1 }); return ok(told(1, 'A day off', rng.pick(['You lie on the floor and look at the ceiling. There is a face in the damp. It looks well.', 'You stay in bed until it stops being lazy and becomes a decision.', 'Nothing happens, all day, on purpose.'])));
    case 'exercise': pace(sim, 'deed:exercise'); feel(sim, { health: 1.2, stress: -3, happiness: 1 }); p.attributes.fitness = clamp(p.attributes.fitness + 0.15, 0, 20); return ok(told(1, 'A run', rng.pick(['You go twice round the block and are overtaken by somebody’s grandmother.', 'It hurts, and then it stops hurting, and then you are home.', 'It rains the whole way. You feel like a film.'])));
    case 'practise': {
      const it = PRACTICE.find((x) => x.id === step.what) ?? PRACTICE[0]!;
      pace(sim, 'deed:practise');
      p.attributes[it.id] = clamp(p.attributes[it.id] + 0.2, 0, 20);
      feel(sim, { stress: 1 });
      return ok(told(1, it.label, 'An hour every day for a month. You are still not good. You are less bad, and you can prove it.'), 'practised');
    }
    case 'give_away': {
      const m = amountOf(sim, step);
      addMoney(sim, neg(m));
      feel(sim, { happiness: clamp(2 + Number(m.units) / Math.max(1, Number(weeks(sim, 1).units)) * 2, 2, 8) });
      return ok(told(2, 'Money given away', `You give ${show(sim, m)} to people you will never meet. A letter comes with a drawing of a goat.`));
    }
    case 'job': { const v = jobMarket(sim).vacancies.find((x) => x.career.id === step.what)!; return ok(applyForJob(sim, v.career.id, v.level) ?? 'The post has gone.', 'applied'); }
    case 'gig': return ok(takeQuickGig(sim, step.what as QuickGig['id']));
    case 'raise': case 'stay_late': case 'cover': return ok(careerPowerMove(sim, MOVE[step.deed]!));
    case 'quit': {
      const title = careerById(p.job!.careerId)?.titles[p.job!.level].toLowerCase() ?? 'worker';
      closeEmployment(sim, 'resigned');
      p.job = undefined;
      feel(sim, { stress: -8 });
      return ok(told(4, 'You quit', `You say it before you have quite decided to. You were a ${title} at nine o’clock, and by ten you are somebody carrying a plant.`.replace(/\ba ([aeiou])/, 'an $1'), []), 'quit');
    }
    default: return { ok: false, outcome: 'unknown', text: 'Nothing comes of it.' };
  }
}

const stepOf = (x: Record<string, string | number | boolean>): Step => ({
  deed: String(x.deed) as DeedId, ...(x.who ? { who: String(x.who) } : {}), ...(x.other ? { other: String(x.other) } : {}), ...(x.what ? { what: String(x.what) } : {}), ...(x.manner ? { manner: String(x.manner) as Manner } : {}), ...(x.amount ? { amount: String(x.amount) } : {}),
});

registerActionHandler('life', DEED_ACTION, (sim, request, rng) => {
  const step = stepOf(request.inputs);
  // Something put off until later is checked again on the day: people move, die and run out of money.
  const why = deedBlocker(sim, step);
  const wasPlanned = request.origin === 'follow_up' || Boolean(request.inputs.planned);
  if (why) return { ok: false, outcome: 'blocked', text: why, ...(wasPlanned ? { inbox: { title: `You meant to: ${(deedById(step.deed)?.label ?? 'do something').toLowerCase()}`, text: `It did not happen. ${why}`, tone: 'warning' as const, importance: 2 } } : {}) };
  const out = run(sim, step, rng);
  return wasPlanned && out.text ? { ...out, inbox: { title: deedById(step.deed)!.label, text: out.text, tone: 'neutral' as const, importance: 2 } } : out;
});

/** Do it now, or put it in the diary. */
export function doDeed(sim: Sim, step: Step): ActionResolution {
  const { days, ...rest } = step;
  return resolveAction(sim, {
    system: 'life', kind: DEED_ACTION, actor: { type: 'player' }, origin: 'player_choice', stream: 'npc',
    inputs: { ...rest, ...(days ? { planned: true } : {}) } as Record<string, string | boolean>,
    ...(days ? { day: sim.state.day + days } : {}), refs: { npcIds: [step.who, step.other].filter((x): x is string => Boolean(x)) },
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// What comes of it later

registerActionHandler('life', 'deed_later', (sim, request, rng) => {
  const s = sim.state;
  const n = s.npcs[String(request.inputs.npcId)];
  const silent: ActionOutcome = { ok: true, outcome: 'nothing', text: '' };
  if (!n || !isAlive(n) || s.ended) return silent;
  const chance = Number(request.inputs.odds ?? 50) / 100;
  const post = (title: string, text: string, tone: 'good' | 'bad' | 'neutral', outcome: string): ActionOutcome => { note(sim, title, text, { weight: 3, people: [n.id] }); return { ok: true, outcome, text, inbox: { title, text, tone, importance: 3 }, refs: { npcIds: [n.id] } }; };
  switch (String(request.inputs.what)) {
    case 'answer':
      if (rng.chance(chance)) { bond(sim, n.id, { liking: 12, grudge: -5 }); if (n.grudge < 5) n.nemesis = false; feel(sim, { stress: -3, happiness: 3 }); return post(`${n.firstName} has thought about it`, `${n.firstName} rings. ${he(n) === 'he' ? 'He' : 'She'} says it is all right, and then talks for an hour about something else.`, 'good', 'forgiven'); }
      bond(sim, n.id, { liking: 2 });
      return post(`${n.firstName} has thought about it`, `A short letter: thank you for saying it, and no.`, 'bad', 'not_forgiven');
    case 'promise':
      if (lastSeen(sim, n) > Number(request.inputs.made) + 1 && s.paced?.[`visit:${n.id}`] !== undefined && s.paced[`visit:${n.id}`]! > Number(request.inputs.made)) { bond(sim, n.id, { liking: 6 }); return post(`You kept a promise to ${n.firstName}`, `You said you would come, and you came. ${n.firstName} has told people.`, 'good', 'kept'); }
      bond(sim, n.id, { liking: -9, grudge: 1 });
      return post(`You said you would see ${n.firstName}`, `Two months. ${n.firstName} does not mention it, and you can hear ${him(n)} not mentioning it.`, 'bad', 'broken');
    case 'repay': {
      const m: Money = { currency: s.player.money.currency, units: BigInt(String(request.inputs.units)) };
      if (rng.chance(chance)) { addMoney(sim, m); bond(sim, n.id, { liking: 3 }); return post(`${n.firstName} pays you back`, `${show(sim, m)} in an envelope, with a biscuit taped to it.`, 'good', 'repaid'); }
      bond(sim, n.id, { liking: -8, favour: 1 });
      return post(`${n.firstName} and the money`, `${n.firstName} has started crossing the road. It is ${show(sim, m)}, and that is apparently what the two of you cost.`, 'bad', 'not_repaid');
    }
    case 'debt': {
      const d = s.debtsOwed?.find((x) => x.npcId === n.id && !x.settled);
      if (!d) return silent;
      d.settled = true;
      const m: Money = { currency: d.currency, units: BigInt(d.units) };
      if (s.player.money.currency === m.currency && s.player.money.units >= m.units) { addMoney(sim, neg(m)); bond(sim, n.id, { liking: 4 }); return post(`You pay ${n.firstName} back`, `${show(sim, m)}, to the day. ${n.firstName} says there was no rush, and counts it.`, 'good', 'paid'); }
      bond(sim, n.id, { liking: -22, grudge: 5 });
      return post(`You owe ${n.firstName} money`, `The six months are up and you do not have it. ${n.firstName} says it is fine. It is not the kind of fine that is fine.`, 'bad', 'unpaid');
    }
    case 'lie':
      if (!rng.chance(0.4)) return silent;
      bond(sim, n.id, { liking: -16, grudge: 2 });
      return post(`${n.firstName} has found out`, `${n.firstName} met somebody who was there. You were not there. ${he(n) === 'he' ? 'He' : 'She'} is not angry; ${he(n)} is going back over everything else you ever said.`, 'bad', 'found_out');
    case 'traced':
      bond(sim, n.id, { liking: -28, grudge: 6 });
      return post(`${n.firstName} knows it was you`, `${n.firstName} went from person to person asking who told them. It took a week. The last name was yours.`, 'bad', 'traced');
    case 'police': {
      const inc = [...(s.incidents ?? [])].reverse().find((x) => x.victimIds.includes(n.id) && x.offenderIds.includes(s.player.id) && x.status === 'unreported');
      if (!inc) return silent;
      inc.status = 'reported';
      const card = systemCard(sim, `${DEED_CARD}police`, {
        title: 'Two officers at the door', body: `${fullName(n)} has made a statement. ${inc.summary} They would like to hear it from you, and one of them has already sat down.`, category: 'danger', interrupt: 'danger', significance: 4, roles: { them: n.id },
        choices: [
          { id: `admit:${inc.id}`, label: 'Tell them the truth', hint: inc.severity <= 2 ? 'They may let you off with a warning.' : 'A fine, most likely. It goes on file.' },
          { id: `deny:${inc.id}`, label: 'Say it never happened', hint: `They may believe you. If not, it goes to court.` },
          { id: `sorry:${inc.id}`, label: `Ask to talk to ${n.firstName} first`, hint: `${n.firstName} could drop it. ${n.firstName} could also say no.` },
        ],
      });
      s.queue.push(card);
      return { ok: true, outcome: 'police', text: 'The police are at the door.', refs: { npcIds: [n.id], incidentIds: [inc.id] } };
    }
    default: return silent;
  }
});

/** The doorstep. */
export function resolveDeedCard(sim: Sim, card: Card, choice: string): { text: string; cards?: Card[] } {
  const s = sim.state;
  if (card.eventId === `${DEED_CARD}asked`) return answerAsk(sim, card, choice);
  const [how, id] = choice.split(':');
  const inc = s.incidents?.find((x) => x.id === id);
  const n = card.roles.them ? s.npcs[card.roles.them] : undefined;
  if (!inc || !n) return { text: 'They look at their notebook, and then at each other, and go.' };
  const rng = createRng(`${s.seed}:deed-police:${inc.id}`, 'events');
  const say = (text: string, cards?: Card[]) => { note(sim, card.title, text, { weight: 4, people: [n.id], threads: [inc.id] }); return { text, ...(cards ? { cards } : {}) }; };
  if (how === 'admit') {
    inc.status = 'closed';
    if (inc.severity <= 2 || playerAge(sim) < 18) { feel(sim, { stress: 4 }); return say(playerAge(sim) < 18 ? 'They talk to you for twenty minutes with your family standing in the doorway, which is the worst part. No further action, this time.' : 'They give you a warning, in the voice of somebody reading a menu. You sign it. That is the end of it, this time.'); }
    addMoney(sim, neg(weeks(sim, 1.5)));
    if (!s.player.flags.includes('police_caution')) s.player.flags.push('police_caution');
    return say(`You tell them. They seem almost disappointed. It is ${price(sim, 1.5)}, and a line on a computer with your name at the front of it.`);
  }
  if (how === 'sorry') {
    if (rng.chance(clamp(0.3 + n.relationship / 200 + knack(sim, 'empathy') * 0.25, 0.05, 0.8))) { inc.status = 'closed'; bond(sim, n.id, { liking: 8, grudge: -2 }); return say(`You stand on ${n.firstName}’s step for a long time before you knock. In the end ${he(n)} rings them and says ${he(n)} was mistaken. ${he(n) === 'he' ? 'He' : 'She'} was not mistaken.`); }
    return say(`${n.firstName} does not open the door. You can see ${him(n)} not opening it.`, [arrest(sim)]);
  }
  if (rng.chance(clamp(0.38 + knack(sim, 'charisma') * 0.15 - inc.severity * 0.05, 0.05, 0.8))) { inc.evidence = inc.evidence.map((e) => ({ ...e, strength: 10 })); inc.status = 'investigating'; return say('You say you were at home. They write “at home”. It is one person’s word against another’s, and they have a burglary to get to.'); }
  return say('You say it never happened. They read you the part with the time and the place in it, and ask you to get your coat.', [arrest(sim)]);
}

// ---------------------------------------------------------------------------------------------------------------------
// And they do it too

const ASK = `${DEED_CARD}asked`;
/**
 * People act on you by the same rules: they lend, ask, apologise, make trouble. About one a year, always somebody with a
 * reason, never more than one waiting.
 */
export function othersAct(sim: Sim): Card[] {
  const s = sim.state;
  if (playerAge(sim) < 16 || s.ended || s.queue.length > 1 || inPrison(sim) || tooSoon(sim, 'others_act', 240)) return [];
  const rng = createRng(`${s.seed}:others:${s.day}`, 'npc');
  if (!rng.chance(0.12)) return [];
  const people = Object.values(s.npcs).filter((n) => isAlive(n) && ageOf(n, s.day) >= 16 && (n.relation || n.bond !== 'acquaintance' || Math.abs(n.relationship) >= 20)).sort((a, b) => a.id.localeCompare(b.id));
  if (!people.length) return [];
  const n = rng.pick(people);
  const ask = (title: string, body: string, choices: Card['choices']): Card[] => { pace(sim, 'others_act', 240); const c = systemCard(sim, ASK, { title, body, choices, category: 'relationship', interrupt: 'people', significance: 3, roles: { them: n.id } }); return [c]; };
  if (n.relationship >= 25 && rng.chance(0.5)) {
    const w = rng.pick([0.5, 1, 2]);
    const cannot = s.player.money.units < weeks(sim, w).units;
    return ask(`${n.firstName} needs money`, `${n.firstName} comes round and talks about everything else for forty minutes. Then ${he(n)} asks whether you could manage ${price(sim, w)}, just until things settle down.`, [
      { id: `lend:${w}`, label: 'Lend it', hint: cannot ? 'You do not have it.' : 'Most people pay it back.', ...(cannot ? { disabled: true } : {}) },
      { id: `give:${w}`, label: 'Give it, and say not to pay it back', hint: cannot ? 'You do not have it.' : 'It costs the same. It lands differently.', ...(cannot ? { disabled: true } : {}) },
      { id: 'no', label: 'Say you cannot', hint: 'It will be a bit quiet for a while.' },
    ]);
  }
  if (n.grudge >= 5 || n.relationship <= -30) return ask(`${n.firstName} wants a word`, `${n.firstName} is waiting by your door. ${he(n) === 'he' ? 'He' : 'She'} has clearly been practising: there are things you did, and ${he(n)} has them in order.`, [
    { id: 'listen', label: 'Hear it all, and say sorry', hint: 'It is not pleasant. It can end it.' }, { id: 'back', label: 'Give it back', hint: 'You have a list too.' }, { id: 'shut', label: 'Shut the door', hint: 'It will still be there.' },
  ]);
  if (n.relationship >= 10) return ask(`${n.firstName} has an idea`, `${n.firstName} thinks you should both go somewhere on Saturday. ${he(n) === 'he' ? 'He' : 'She'} is vague about where, and very clear about shoes.`, [
    { id: 'go', label: 'Go', hint: 'You will need the right shoes.' }, { id: 'later', label: 'Say another time', hint: 'There is usually another time.' },
  ]);
  return [];
}

function answerAsk(sim: Sim, card: Card, choice: string): { text: string } {
  const s = sim.state;
  const n = card.roles.them ? s.npcs[card.roles.them] : undefined;
  if (!n) return { text: 'They have gone by the time you decide.' };
  const [how, w] = choice.split(':');
  const m = weeks(sim, Number(w ?? 1));
  const say = (text: string) => { note(sim, card.title, text, { weight: 3, people: [n.id] }); return { text }; };
  switch (how) {
    case 'lend': return { text: doDeed(sim, { deed: 'lend', who: n.id, amount: m.units.toString() }).outcome?.text || 'You lend it.' };
    case 'give': addMoney(sim, neg(m)); bond(sim, n.id, { liking: 12, favour: 2 }); feel(sim, { happiness: 3 }); return say(`You say you do not want it back. ${n.firstName} looks at the table for a while. It will come up again, years from now, when you need it to.`);
    case 'no': bond(sim, n.id, { liking: -5 }); return say(`${n.firstName} says of course, forget ${he(n)} asked. You both try to.`);
    case 'listen': bond(sim, n.id, { liking: 14, grudge: -6 }); feel(sim, { stress: 3 }); if (n.grudge < 5) n.nemesis = false; return say(`It takes twenty minutes, and about half of it is fair. At the end ${n.firstName} does not know what to do with ${his(n)} hands, and shakes yours.`);
    case 'back': bond(sim, n.id, { liking: -10, grudge: 2 }); feel(sim, { stress: 4, happiness: 1 }); return say('Yours is longer. The neighbours open a window to hear it better.');
    case 'shut': bond(sim, n.id, { grudge: 1 }); return say(`${n.firstName} says the rest of it through the letterbox.`);
    case 'go': bond(sim, n.id, { liking: 8 }); feel(sim, { happiness: 5, stress: -4 }); return say('It is a hill. There was no need to be mysterious about a hill. You laugh the whole way down.');
    default: return say(`${n.firstName} says no problem, and goes by ${him(n)}self, and sends a picture.`);
  }
}
