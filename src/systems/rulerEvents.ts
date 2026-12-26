/**
 * What lands on the desk of somebody who rules without a ballot. Every event is there for a reason the game can point
 * at (a law they signed, a war, an empty shop, a general people like better), and every answer moves something real:
 * the army, the crowd, the law book, the bank, or a person who will remember it.
 *
 * Also here: what happens to a ruler after they fall, and the last letter of somebody condemned by their own law.
 */
import { ymdFromDay } from '../engine/calendar';
import { newStreetState } from '../world/streetState';
import { crossBorder, log, systemCard } from '../engine/events';
import { createRng, type RandomStream } from '../engine/rng';
import { ageOf, clamp, fullName, isAlive, playerAge, type Sim } from '../engine/sim';
import type { Card, CardChoice, GameState, Npc, RulerState } from '../engine/state';
import { declareWar, politicsOf, type ResolvedPolitics } from '../paths/politics';
import { imprison, inPrison } from '../paths/paths';
import { assessMigration } from '../world/migration';
import { PLAYABLE_CITIES, cityName, countryOfCity, countryProfile } from '../world/countries';
import { decreeNow, endRule, ruledFor } from './lawmaking';
import { bond, cap, feel, give, he, him, his, person, price, short } from './ordinary/kit';
import { ruling, statuteById, statuteOf, statuteOption, type StatuteId } from './statutes';
import { movePlayerHome } from './homeRelocate';
import { warCountry } from './war';

export const RULER_CARD = 'rule_';

interface Ctx { sim: Sim; s: GameState; p: ResolvedPolitics; r: RulerState; general: Npc; deputy: Npc; who?: Npc; rng: RandomStream }
/** What an answer does, in the numbers the rest of the game reads. The tags on the button are made from this. */
interface Fx { army?: number; people?: number; streets?: number; ready?: number; tension?: number; money?: number; nerves?: number; rivals?: number }
interface Option { id: string; label: string; hint?: string; fx?: Fx; why?: string; tags?: string[]; say: string | ((x: Ctx) => string); run?: (x: Ctx) => string | void }
interface RulerEvent { id: string; years: number; weight?: number; when: (x: Ctx) => boolean; who?: (x: Ctx) => Npc | undefined; title: string | ((x: Ctx) => string); body: (x: Ctx) => string; options: (x: Ctx) => Option[] }

const clampBp = (n: number): number => clamp(n, -5000, 5000);
function move(x: Pick<Ctx, 'sim' | 's' | 'p'>, fx: Fx): void {
  const { sim, s, p } = x;
  if (fx.army) p.forces.loyalty = clamp(p.forces.loyalty + fx.army, 0, 100);
  if (fx.ready) p.forces.readiness = clamp(p.forces.readiness + fx.ready, 0, 100);
  if (fx.people) p.standing.approval = clamp(p.standing.approval + fx.people, 0, 100);
  if (fx.rivals) p.standing.rivals = Math.max(0, p.standing.rivals + fx.rivals);
  if (fx.streets) s.policyModifiers.unrestBp = clampBp(s.policyModifiers.unrestBp + fx.streets);
  if (fx.tension) (s.world ??= {}).tension = clamp((s.world.tension ?? 20) + fx.tension, 0, 100);
  if (fx.money) give(sim, fx.money);
  if (fx.nerves) feel(sim, { stress: fx.nerves });
}
const sign = (n: number): string => (n > 0 ? '+' : '−');
function tagsOf(sim: Sim, o: Option): string[] {
  const f = o.fx ?? {};
  return [
    ...(f.army ? [`${sign(f.army)}Army loyalty`] : []),
    ...(f.people ? [`${sign(f.people)}The public`] : []),
    ...(f.streets ? [f.streets > 0 ? 'More unrest' : 'Calmer streets'] : []),
    ...(f.ready ? [`${sign(f.ready)}Army strength`] : []),
    ...(f.tension ? [f.tension > 0 ? 'More trouble abroad' : 'Less trouble abroad'] : []),
    ...(f.rivals ? [f.rivals > 0 ? 'More rivals' : 'Fewer rivals'] : []),
    ...(f.money ? [`${sign(f.money)}${price(sim, Math.abs(f.money))}`] : []),
    ...(o.tags ?? []),
  ];
}

const law = (x: Ctx, id: StatuteId): string => statuteOf(x.s, id);
const atWar = (s: GameState) => (s.world?.wars ?? []).find((w) => w.endedDay === undefined);
const unrest = (x: Ctx): number => x.s.policyModifiers.unrestBp;
const country = (x: Pick<Ctx, 's'>): string => countryProfile(x.s.country).name;
const repeal = (x: Ctx, id: StatuteId): void => void decreeNow(x.sim, id, 'as_is');
const sanctioned = (s: GameState): boolean => (s.world?.sanctions?.length ?? 0) > 0;
const family = (x: Ctx, ...rel: Npc['relation'][]): Npc[] => Object.values(x.s.npcs).filter((n) => isAlive(n) && n.relation && rel.includes(n.relation));
const paper = (x: Pick<Ctx, 's'>, title: string, text: string): void => void (x.s.headlines ??= []).push({ day: x.s.day, kind: 'divergence', title, text });

/** The law on the books that angers people most. */
function worstLaw(x: Ctx): StatuteId | undefined {
  const book = x.s.statutes?.[x.s.country] ?? {};
  return (Object.entries(book) as [StatuteId, { to: string; by: string }][])
    .map(([id, e]) => ({ id, bp: statuteOption(id, e.to)?.mods?.unrestBp ?? 0 }))
    .filter((l) => l.bp > 0)
    .sort((a, b) => b.bp - a.bp)[0]?.id;
}

function appoint(sim: Sim, r: RulerState, seat: 'generalId' | 'deputyId'): Npc {
  const rng = createRng(`${sim.state.seed}:ruler:${seat}:${sim.state.day}`, 'npc');
  const n = person(sim, rng, { from: 44, to: 63, job: seat === 'generalId' ? 'General' : 'Chief of staff', liking: rng.int(5, 35), context: 'work' });
  r[seat] = n.id;
  return n;
}
const seated = (sim: Sim, r: RulerState, seat: 'generalId' | 'deputyId'): Npc => {
  const n = r[seat] ? sim.state.npcs[r[seat]!] : undefined;
  return n && isAlive(n) ? n : appoint(sim, r, seat);
};
const replace = (x: Ctx, seat: 'generalId' | 'deputyId'): Npc => appoint(x.sim, x.r, seat);

/** Somebody tries it. The army and the crowd decide, not the dice alone. */
function attempt(x: Ctx, edge: number): boolean {
  const odds = clamp(0.4 - x.p.forces.loyalty / 180 + Math.max(0, unrest(x)) / 14_000 - edge, 0.04, 0.7);
  if (!x.rng.chance(odds)) return false;
  paper(x, 'The radio plays music', `At six in the morning every station plays the same piece of music. By eight there is a new voice, and it is not yours.`);
  log(x.sim, { kind: 'milestone', title: 'You are overthrown', text: 'The guard on your own door is the one who asks you to come with him. He is very polite.', significance: 5, eventId: 'politics_overthrown' });
  endRule(x.sim, 'fallen');
  return true;
}
const FELL = 'At six in the morning the radio plays the same piece of music on every station. It is over before you have found your shoes.';

const EVENTS: readonly RulerEvent[] = [
  {
    id: 'first_week', years: 99, weight: 20, when: (x) => x.s.day - x.r.since < 200,
    title: 'The first morning', body: (x) => `The desk is bigger than it looked on television. ${fullName(x.deputy)}, who will run your office, has put four folders on it, and says the country is waiting to find out what sort of thing this is going to be.`,
    options: () => [
      { id: 'cells', label: 'Open the prisons', hint: 'Let out everybody the last lot locked up for talking.', fx: { people: 7, army: -4, streets: -250 }, say: 'They come out blinking, with their belongings in paper bags. Several of them thank you. One of them does not, and is filmed.' },
      { id: 'parade', label: 'Hold a parade', hint: 'Tanks, a band, and the generals in the good seats.', fx: { army: 8, people: -1 }, say: 'Two hours of vehicles. The generals stand up straighter as each one goes past.' },
      { id: 'bread', label: 'Bread and fuel at half price', hint: 'It costs money the state does not have.', fx: { people: 8, streets: -300, tension: 2 }, run: (x) => { x.s.policyModifiers.incomeTaxBp = clampBp(x.s.policyModifiers.incomeTaxBp + 150); }, tags: ['Higher tax'], say: 'The queues are cheerful for a week. The bill goes on everybody’s tax, in small print.' },
    ],
  },
  {
    id: 'general', years: 4, weight: 3, when: (x) => x.p.forces.loyalty < 75,
    title: (x) => `People like General ${x.general.surname}`, body: (x) => `At the opening of a bridge, ${fullName(x.general)} gets a longer clap than you do. ${cap(he(x.general))} looks embarrassed about it, which is either a good sign or a very bad one. ${x.deputy.firstName} counted: eleven seconds longer.`,
    options: (x) => [
      { id: 'medal', label: `Give ${him(x.general)} a medal`, hint: 'Keep your friends close. It makes a bigger friend.', fx: { army: 6, rivals: 1 }, say: `You pin it on yourself. ${x.general.firstName} says it belongs to the whole army, and gets clapped for that as well.`, run: (y) => bond(y.sim, y.general.id, { liking: 12 }) },
      { id: 'border', label: `Send ${him(x.general)} to the far border`, hint: 'A long way from any radio station.', fx: { army: -5 }, say: `A cold posting with an important name. ${x.general.firstName} salutes, and ${his(x.general)} driver does not look at you.`, run: (y) => { bond(y.sim, y.general.id, { liking: -25, grudge: 5 }); replace(y, 'generalId'); } },
      { id: 'arrest', label: `Arrest ${him(x.general)}`, hint: 'Nobody will clap for a while.', fx: { army: -14, streets: 250, rivals: -1 }, say: `Two cars, at breakfast. ${x.general.firstName} asks if ${he(x.general)} can finish the egg. The barracks hear about the egg by lunchtime.`, run: (y) => { bond(y.sim, y.general.id, { liking: -70, grudge: 16 }); replace(y, 'generalId'); } },
    ],
  },
  {
    id: 'plot', years: 3, weight: 4, when: (x) => x.p.forces.loyalty < 55 || x.p.standing.rivals >= 3,
    title: 'A list of names', body: (x) => `A clerk who has never spoken to you before leaves an envelope with ${x.deputy.firstName}. Five names, a date and the number of a garage. Two of the names have eaten at your table.`,
    options: (x) => [
      { id: 'arrest', label: 'Arrest all five tonight', hint: 'It ends the plot, and tells everybody there was one.', fx: { rivals: -3, army: -4, streets: 150 }, say: 'Five doors, one minute past four. By breakfast there are five empty chairs in five offices, and nobody asks to have the desks.' },
      { id: 'wait', label: 'Let them get to the garage', hint: 'Catch everybody at once, or be wrong about who is loyal.', tags: ['You could lose everything'], say: (y) => (attempt(y, 0.12) ? FELL : 'Nineteen of them, in a garage, with a map. You know them all now, and so does the army, which likes being asked to help.'), run: (y) => { if (ruling(y.s)) move(y, { army: 9, rivals: -4 }); } },
      { id: 'buy', label: 'Pay them to want something else', hint: 'Embassies, mostly.', fx: { money: -60, rivals: -2 }, why: short(x.sim, 60), say: 'Five ambassadors to five warm places. They are delighted. They are also still alive, and good at garages.' },
    ],
  },
  {
    id: 'square', years: 2, weight: 5, when: (x) => unrest(x) > 900 || x.p.standing.approval < 32,
    title: 'The square is full', body: (x) => {
      const worst = worstLaw(x);
      return `Forty thousand people by the afternoon, and somebody has brought soup. ${worst ? `The placards are about one thing: ${statuteById(worst)!.title.toLowerCase()}.` : 'The placards say all sorts of things, and one of them is only your name with a line through it.'} You can hear them from the desk if you open the window. ${x.general.firstName} ${x.general.surname} wants to know what to do about it.`;
    },
    options: (x) => {
      const worst = worstLaw(x);
      return [
        { id: 'troops', label: 'Clear it', hint: 'Soldiers, tonight. People will be hurt.', fx: { streets: -900, people: -10, army: x.p.standing.approval < 30 ? -10 : -4, tension: 8, nerves: 6 }, say: 'It takes twenty minutes. In the morning there are shoes everywhere, and nobody comes back for them. Every newspaper outside the country has the same photograph.', run: (y) => paper(y, 'The square is cleared', 'The official figure is eleven hurt. The hospitals have been asked not to give their own.') },
        { id: 'talk', label: 'Go down and talk to them', hint: 'No glass, no lectern.', tags: ['Your own nerve'], say: (y) => {
          const good = y.rng.chance(clamp(0.3 + (y.s.player.attributes.publicSpeaking + y.s.player.attributes.charisma) / 50 + y.p.standing.approval / 300, 0.2, 0.9));
          move(y, good ? { people: 12, streets: -700, army: 3 } : { people: -5, streets: 300, army: -4 });
          return good ? 'You stand on a crate and answer questions until it is dark. Some of them go home. Some of them shake your hand first, and look surprised at themselves.' : 'You get as far as “friends”. The noise goes on for eleven minutes, and then somebody takes your arm and walks you back inside.';
        } },
        ...(worst ? [{ id: 'give', label: `Tear up the law on ${statuteById(worst)!.title.toLowerCase()}`, hint: 'They will know it worked.', fx: { people: 4, streets: -500 }, tags: ['The law goes'], say: 'You sign it at the window, where they can see you do it. The noise that comes up is not quite love, but it is not the other thing either.', run: (y: Ctx) => repeal(y, worst) }] : []),
        { id: 'wait', label: 'Let it rain on them', hint: 'Do nothing and check the forecast.', say: (y) => { const wet = y.rng.chance(0.5); move(y, wet ? { streets: -300 } : { streets: 450, people: -3 }); return wet ? 'It rains for three days. By the third there is only the soup.' : 'It is the driest week of the year. By Friday there are twice as many, and tents.'; } },
      ];
    },
  },
  {
    id: 'loan', years: 6, when: (x) => sanctioned(x.s) || (x.s.world?.tension ?? 20) > 30,
    title: 'A friend abroad', body: () => 'An envoy with beautiful shoes offers a loan the size of a hospital programme. In return: an airfield in the north, for ninety-nine years, and your vote on things you have not been told about yet.',
    options: () => [
      { id: 'take', label: 'Take it', hint: 'Lower taxes now. Their flag on your airfield.', fx: { tension: 9, people: -2, army: -4 }, tags: ['Lower tax'], say: 'The money comes in three days. The first of their planes comes in four.', run: (x) => { x.s.policyModifiers.incomeTaxBp = clampBp(x.s.policyModifiers.incomeTaxBp - 300); } },
      { id: 'skim', label: 'Take it, and keep some', hint: 'Part of a loan is always lost in the post.', fx: { money: 120, tension: 9, army: -4 }, tags: ['It can be found later'], say: 'Two of the crates go somewhere else. The envoy counts them leaving and says nothing, in a way you will remember.', run: (x) => { x.r.taken += 120; } },
      { id: 'no', label: 'Show him the door', hint: 'Do it where there are cameras.', fx: { people: 6, army: 3 }, say: 'You tell him the country is not for rent. It is the most popular thing you have said, and the treasury has it framed next to the overdraft.' },
    ],
  },
  {
    id: 'plea', years: 3, weight: 2, who: (x) => { const near = Object.values(x.s.npcs).filter((n) => isAlive(n) && (n.relation || n.bond === 'friend' || n.bond === 'spouse' || n.bond === 'partner') && ageOf(n, x.s.day) >= 16); return near.length ? x.rng.pick(near) : undefined; }, when: () => true,
    title: (x) => `${x.who!.firstName} asks you for something`, body: (x) => `${x.who!.firstName} does not ask for things, and has come all the way through three sets of guards to ask for this. Somebody ${he(x.who!)} knows was taken from work on Tuesday. ${cap(he(x.who!))} has brought a photograph, in case you needed to see a face.`,
    options: (x) => [
      { id: 'free', label: 'Have them home by tonight', hint: 'The police will notice who gets let out.', fx: { army: -2 }, tags: [`+${x.who!.firstName}`], say: `One telephone call. ${x.who!.firstName} cries, and thanks you, and then looks at the telephone for a bit too long.`, run: (y) => { bond(y.sim, y.who!.id, { liking: 14 }); } },
      { id: 'look', label: 'Say you will look into it', hint: 'You will not.', tags: [`−${x.who!.firstName}`], say: `${x.who!.firstName} nods as if ${he(x.who!)} believes you, and leaves the photograph on the desk. It is still there on Thursday.`, run: (y) => bond(y.sim, y.who!.id, { liking: -12 }) },
      { id: 'no', label: 'Tell the truth: no', hint: 'If you do it for one you do it for all of them.', fx: { army: 2, nerves: 5 }, tags: [`−${x.who!.firstName}`], say: `“I see,” says ${x.who!.firstName}, and puts ${his(x.who!)} coat back on. You were a person ${he(x.who!)} knew, and now you are a building.`, run: (y) => bond(y.sim, y.who!.id, { liking: -28, grudge: 2 }) },
    ],
  },
  {
    id: 'old_name', years: 9, weight: 2, who: (x) => Object.values(x.s.npcs).filter((n) => isAlive(n) && ageOf(n, x.s.day) >= 18 && n.id !== x.general.id && n.id !== x.deputy.id && (n.grudge >= 6 || n.relationship <= -30 || n.bond === 'ex_partner')).sort((a, b) => b.grudge - a.grudge || a.relationship - b.relationship)[0], when: () => true,
    title: 'A name you know', body: (x) => `The arrests come to you as a typed list, and you have stopped reading them. Then one of the names is ${fullName(x.who!)}. Nobody on the staff knows what that name is to you. It was only a broken curfew.`,
    options: (x) => [
      { id: 'free', label: 'Cross it out', hint: 'Say nothing to anybody.', tags: ['An old score, settled'], say: `${x.who!.firstName} is let out at a side door with no explanation. It takes ${him(x.who!)} about a week to work it out, and then ${he(x.who!)} has to live with that.`, run: (y) => { const n = y.who!; n.grudge = Math.max(0, n.grudge - 10); bond(y.sim, n.id, { liking: 25 }); feel(y.sim, { happiness: 3 }); } },
      { id: 'see', label: `Have ${him(x.who!)} brought up here`, hint: 'You want to be looked at.', tags: ['An old score, reopened'], say: `${x.who!.firstName} stands on the carpet with no laces in ${his(x.who!)} shoes. You had a speech ready. ${cap(he(x.who!))} says you have not changed, and you send ${him(x.who!)} home because you cannot think of what else to do.`, run: (y) => { bond(y.sim, y.who!.id, { liking: -5, grudge: 2 }); feel(y.sim, { stress: 6, happiness: -2 }); } },
      { id: 'leave', label: 'Leave it on the list', hint: 'You did not write it. You only read it.', fx: { nerves: 6 }, tags: [`${x.who!.firstName} will know`], say: 'You turn the page. It is an ordinary page, with eleven more names on it.', run: (y) => bond(y.sim, y.who!.id, { liking: -40, grudge: 12 }) },
    ],
  },
  {
    id: 'shops', years: 3, weight: 3, when: (x) => Boolean(atWar(x.s)) || sanctioned(x.s),
    title: 'Nothing on the shelves', body: (x) => `${atWar(x.s) ? 'The war has the lorries' : 'The sanctions have the ports'}, and the shops have tinned pears. A woman in a queue told a camera she has had pears for eleven days. It is the most watched thing in the country.`,
    options: () => [
      { id: 'army', label: 'Open the army’s stores', hint: 'Soldiers eat less this winter.', fx: { streets: -450, people: 5, army: -6, ready: -6 }, say: 'Trucks with the backs down, handing out tins. People are grateful. The soldiers doing the handing out have read the labels.' },
      { id: 'blame', label: 'Blame another country', hint: 'It is even partly true.', fx: { people: 3, tension: 8, streets: -100 }, say: 'You find somebody to blame, with a map. For a month everybody is angry in the right direction.' },
      { id: 'buy', label: 'Buy it on the black market', hint: 'Pay what the smugglers ask.', fx: { streets: -300, people: 2 }, tags: ['Higher tax'], say: 'The shelves fill up. Everybody knows where it came from and what it cost, and nobody mentions it at the till.', run: (x) => { x.s.policyModifiers.incomeTaxBp = clampBp(x.s.policyModifiers.incomeTaxBp + 200); } },
    ],
  },
  {
    id: 'impression', years: 8, when: (x) => law(x, 'press') !== 'state' || ruledFor(x.sim) >= 2,
    title: 'Somebody does your voice', body: (x) => `A comedian in a basement club does you, with the walk. It has been copied so many times that the picture is mostly snow. ${x.deputy.firstName} has watched it twice, for security reasons, and admits it is very good.`,
    options: () => [
      { id: 'laugh', label: 'Laugh, in public', hint: 'Do the walk back at them.', fx: { people: 7, army: -1 }, say: 'You do the walk at a hospital opening. The laugh is real. It is a strange sound, and you had forgotten you liked it.' },
      { id: 'arrest', label: 'Close the club', hint: 'And the comedian.', fx: { people: -6, streets: 150 }, say: 'The club becomes a shoe shop. Within a week everybody in the country can do the walk.' },
      { id: 'invite', label: 'Hire them', hint: 'New Year’s Eve, state television, approved script.', fx: { people: 2 }, say: 'They do nine minutes on the weather. Everybody at home sees what happened to them, and turns the sound down.' },
    ],
  },
  {
    id: 'statue', years: 99, when: (x) => ruledFor(x.sim) >= 1,
    title: 'Twelve metres of you', body: () => 'The sculptors’ union has a proposal, and a model the size of a wine bottle. In the model you are looking at the horizon. The real one would be twelve metres high, with a lift.',
    options: () => [
      { id: 'build', label: 'Build it', hint: 'Bronze, in the main square.', fx: { people: -4, army: 2, streets: 100 }, tags: ['Higher tax'], say: 'It goes up in the spring. Pigeons take to it at once. On clear days you can see it from the desk, looking at somewhere else.', run: (x) => { x.r.statue = true; x.s.policyModifiers.incomeTaxBp = clampBp(x.s.policyModifiers.incomeTaxBp + 60); } },
      { id: 'nurse', label: 'Make it a nurse', hint: 'Same bronze, different face.', fx: { people: 7 }, say: 'Twelve metres of nurse. She has a tired look that the sculptor got from his sister. People leave flowers.' },
      { id: 'no', label: 'Send the model back', fx: { people: 2 }, say: 'You keep the model, in a drawer, and take it out more often than you would like anybody to know.' },
    ],
  },
  {
    id: 'double', years: 99, when: (x) => ruledFor(x.sim) >= 1 && !x.r.double,
    title: 'A bus driver with your face', body: (x) => `Security has found somebody who looks exactly like you. They drive a bus. ${x.deputy.firstName} would like to pay them to sit in your car on certain days, and does not say what sort of days.`,
    options: () => [
      { id: 'hire', label: 'Hire them', hint: 'Somebody else sits in the car.', fx: { money: -15 }, tags: ['Safer'], say: 'The two of you meet once. They have your chin. They ask if there is a pension with it, and you say yes, and both of you think about that.', run: (x) => { x.r.double = true; } },
      { id: 'no', label: 'Let them drive their bus', say: 'You ask for the number of the route. You are not sure why.' },
    ],
  },
  {
    id: 'shot', years: 5, weight: 3, when: (x) => x.p.standing.approval < 38 || unrest(x) > 1500 || (x.p.regime?.purges ?? 0) >= 2,
    title: 'Three shots', body: (x) => (x.r.double ? 'Three shots at the motorcade, from a window with a geranium in it. The bus driver was in your car. They will live, and will not drive again.' : 'Three shots, from a window with a geranium in it. One goes through the door, one goes through the driver’s hat and one goes through you. You remember thinking that it was somebody dropping a tray.'),
    options: () => [
      { id: 'tv', label: 'Go on television tonight', hint: 'Let them see you standing up.', fx: { people: 10, army: 5, nerves: 8 }, say: 'You do it standing, for four minutes. Even people who had hoped for the other thing are impressed.' },
      { id: 'curfew', label: 'Close the city', hint: 'Soldiers on every corner until you know who.', fx: { streets: -500, people: -7, army: -3 }, tags: ['Martial law'], say: 'By midnight the only things moving are lorries. They find the rifle, and the geranium, and nobody at all.', run: (x) => { if (x.p.regime) x.p.regime.martialLaw = true; } },
      { id: 'quiet', label: 'Say it was a tyre', hint: 'Nobody gets ideas from a tyre.', fx: { people: -2, streets: 100, rivals: 1 }, say: 'The statement says it was a tyre. By evening there are jokes about tyres, and one or two people have had ideas.' },
    ],
  },
  {
    id: 'mothers', years: 3, weight: 5, when: (x) => ['men', 'everyone'].includes(law(x, 'service')) && Boolean(atWar(x.s)),
    title: 'The mothers', body: (x) => `They stand outside every Thursday, not shouting. Each one holds a photograph in uniform. Your law sent them and your war kept them, ${(atWar(x.s)?.casualties ?? 0).toLocaleString('en-GB')} so far. ${x.deputy.firstName} says that if you use the back gate you do not have to walk past.`,
    options: () => [
      { id: 'meet', label: 'Go out and read the names', hint: 'All of them.', fx: { people: 8, streets: -250, nerves: 10 }, say: 'It takes an hour and ten minutes. You mispronounce one, and she corrects you, and you say it again.' },
      { id: 'end', label: 'End the call-up', hint: 'The army loses its easiest soldiers.', fx: { army: -8, ready: -8, people: 6 }, tags: ['The law goes'], say: 'You sign it on a Thursday. They go home, and most of them take the photographs down and then put them up again.', run: (x) => repeal(x, 'service') },
      { id: 'move', label: 'Have them moved along', hint: 'Gently.', fx: { people: -9, streets: 400, army: -4 }, say: 'The soldiers doing it have mothers. It is done very slowly, and one of them is seen carrying a folding chair for her.' },
    ],
  },
  {
    id: 'students', years: 4, weight: 2, when: (x) => law(x, 'university') === 'paid' || law(x, 'press') !== 'as_is' || law(x, 'borders') === 'closed',
    title: 'The library is occupied', body: (x) => `Two hundred students have locked themselves in the university library with sleeping bags and a list. ${law(x, 'university') === 'paid' ? 'At the top of it is what a degree costs now.' : law(x, 'press') !== 'as_is' ? 'At the top of it are the newspapers.' : 'At the top of it is the border.'} They are also, according to the police, getting a lot of reading done.`,
    options: (x) => {
      const id: StatuteId = law(x, 'university') === 'paid' ? 'university' : law(x, 'press') !== 'as_is' ? 'press' : 'borders';
      return [
        { id: 'give', label: 'Give them the first thing on it', hint: `The law on ${statuteById(id)!.title.toLowerCase()} goes.`, fx: { people: 5, streets: -300 }, tags: ['The law goes'], say: 'They come out singing. They have put all the books back.', run: (y) => repeal(y, id) },
        { id: 'leave', label: 'Turn the heating off', hint: 'And wait.', fx: { streets: 120 }, say: 'It takes nine days. They leave a note thanking the librarian and nobody else.' },
        { id: 'clear', label: 'Send the police in', fx: { people: -6, streets: 350, tension: 3 }, say: 'It is over by dawn. A photograph of a boy holding an atlas over his head is in every paper abroad.' },
      ];
    },
  },
  {
    id: 'strike', years: 3, weight: 3, when: (x) => ['high', 'crushing'].includes(law(x, 'income_tax')) || law(x, 'pension_age') === 'late' || law(x, 'health_care') === 'paid',
    title: 'The trains stop', body: (x) => `The drivers went home at noon and did not say when they were coming back. ${law(x, 'pension_age') === 'late' ? 'They want to retire before they are seventy-two.' : law(x, 'health_care') === 'paid' ? 'One of them was sent a bill for a broken arm.' : 'They have been shown their payslips, and so has everybody else.'} The power workers are said to be thinking about it.`,
    options: (x) => {
      const id: StatuteId = law(x, 'pension_age') === 'late' ? 'pension_age' : law(x, 'health_care') === 'paid' ? 'health_care' : 'income_tax';
      return [
        { id: 'give', label: `Change the law on ${statuteById(id)!.title.toLowerCase()}`, fx: { people: 5, streets: -350 }, tags: ['The law goes'], say: 'The first train out has your name chalked on the side of it. It is not an insult. You ask twice.', run: (y) => repeal(y, id) },
        { id: 'army', label: 'Soldiers drive the trains', hint: 'Some of them have driven one before.', fx: { army: -5, streets: 200, people: -2 }, say: 'They run, mostly, and mostly in the right direction. The drivers watch from the bridges with their arms folded.' },
        { id: 'pay', label: 'Pay the drivers, only the drivers', fx: { streets: -200, people: -3 }, tags: ['Higher tax'], say: 'The trains go back. By the end of the month everybody else has worked out how it was done.', run: (y) => { y.s.policyModifiers.incomeTaxBp = clampBp(y.s.policyModifiers.incomeTaxBp + 120); } },
      ];
    },
  },
  {
    id: 'cellar', years: 99, weight: 3, when: (x) => law(x, 'drink') === 'banned',
    title: 'The cellar bar', body: (x) => `The police raid a cellar with a piano and forty bottles, and find their own chief at the piano. ${x.deputy.firstName} asks what you would like the report to say. There were also, it turns out, two judges.`,
    options: () => [
      { id: 'repeal', label: 'Give the country its drink back', fx: { people: 9, streets: -350 }, tags: ['The law goes'], say: 'Every pub opens at the same minute. People who have never spoken to each other sing. The hospitals ring to say thank you, in a tone.', run: (x) => repeal(x, 'drink') },
      { id: 'sack', label: 'Sack the lot of them', fx: { people: 3, army: -4, rivals: 1 }, say: 'You are praised for being fair. The new chief does not play the piano, or answer the telephone after six.' },
      { id: 'forget', label: 'It says they were raiding it', fx: { army: 3, people: -3 }, say: 'Everyone in the report is very grateful. Everyone not in it has heard about the piano.' },
    ],
  },
  {
    id: 'orchestra', years: 99, weight: 3, when: (x) => law(x, 'borders') === 'closed',
    title: 'The orchestra does not come back', body: () => 'You let the national orchestra out to play three nights abroad. Eleven of them came home, and one of those was only fetching her cat. The rest are asking to stay where they are, with their cellos.',
    options: () => [
      { id: 'open', label: 'Open the border', hint: 'If they can go, some of them will come back.', fx: { people: 7, streets: -400, tension: -5 }, tags: ['The law goes'], say: 'For a week the roads out are full. Then, more slowly, there are cars coming the other way.', run: (x) => repeal(x, 'borders') },
      { id: 'families', label: 'Question their families', fx: { people: -7, streets: 250, tension: 5 }, say: 'They ask an old man where his daughter is. He says she is in the second violins, and will not say anything else.' },
      { id: 'better', label: 'Announce that they were never very good', fx: { people: -1 }, say: 'State radio plays a brass band. Everybody can hear the difference.' },
    ],
  },
  {
    id: 'misprint', years: 99, weight: 2, when: (x) => law(x, 'press') === 'state',
    title: 'One missing letter', body: (x) => `The front page is written in this building and checked by nine people. This morning it called you “our immoral leader”. They had meant “immortal”, which was bad enough. It is on every doormat in ${country(x)}. The typesetter is downstairs, sitting very still.`,
    options: () => [
      { id: 'laugh', label: 'Say they nearly got it right', fx: { people: 8 }, say: 'You have him sent up, and tell him it is the first honest thing they have printed. He tells everybody. It is the only thing the paper has printed in a year that people cut out and keep.' },
      { id: 'editor', label: 'Sack the editor', fx: { people: -1 }, say: 'The new editor checks everything himself. The paper now comes out in the afternoon.' },
      { id: 'jail', label: 'It was not a mistake', hint: 'Somebody meant it.', fx: { people: -6, streets: 150 }, say: 'He gets two years for one letter. By the weekend it is chalked on walls, spelled correctly.' },
    ],
  },
  {
    id: 'accounts', years: 6, weight: 6, when: (x) => x.r.taken > 0,
    title: 'A photograph of a bank', body: () => 'A newspaper abroad has a photograph of a bank in the mountains and a photocopy of an account. The name on it is your middle name and your mother’s street. They would like a comment by six.',
    options: (x) => [
      { id: 'back', label: 'Pay it back, loudly', hint: 'All of it, on television, with a cheque.', fx: { people: 8, money: -x.r.taken }, why: short(x.sim, x.r.taken), say: 'You call it a misunderstanding by your bankers, and hand over a cheque the size of a door. It is the best acting you have done.', run: (y) => { y.r.taken = 0; } },
      { id: 'deny', label: 'Say it is a forgery', fx: { people: law(x, 'press') === 'state' ? -2 : -9, tension: 4 }, say: law(x, 'press') === 'state' ? 'Nobody here is allowed to print it, so everybody here has read it.' : 'Nobody believes you, and you find that you mind.' },
      { id: 'share', label: 'Cut the generals in', hint: 'They cannot shout about it if they have some.', fx: { army: 9, money: -30, people: -6 }, why: short(x.sim, 30), say: 'By Friday four generals have new cars. The colonels can count to four.' },
    ],
  },
  {
    id: 'gold', years: 5, when: (x) => ruledFor(x.sim) >= 1,
    title: 'The bank would like a signature', body: () => 'The governor of the central bank rings. There are ninety crates in the basement, and nobody has asked to see the paperwork since you took over. She says it in a flat voice, as if she has been told to and does not want to.',
    options: () => [
      { id: 'take', label: 'Have some of them moved', hint: 'It is a rainy country.', fx: { money: 260 }, tags: ['It can be found later'], say: 'A van, at night, with a bakery’s name on it. You sleep very well, and then after a few weeks you do not.', run: (x) => { x.r.taken += 260; } },
      { id: 'spend', label: 'Spend it on something people can see', hint: 'A bridge, a hospital, a school roof.', fx: { people: 7, streets: -200 }, say: 'You choose a hospital. It has your name on it, at first, and then somebody sensible has that taken down.' },
      { id: 'leave', label: 'Leave it where it is', fx: { army: 1 }, say: 'She says “thank you” before she can stop herself.' },
    ],
  },
  {
    id: 'flood', years: 7, when: (x) => ruledFor(x.sim) >= 1,
    title: 'The river comes up', body: (x) => `Three towns are under a metre of water, and there is a cow on a church roof. ${x.deputy.firstName} has a helicopter, a pair of boots in your size and a list of people who say it was the drains, and that they wrote to you about the drains.`,
    options: (x) => [
      { id: 'boots', label: 'Put the boots on', fx: { people: 9, streets: -150, nerves: 4 }, say: 'You carry sandbags for four hours, badly. A woman in a nightdress gives you tea and a piece of her mind, and you have earned both.' },
      { id: 'army', label: 'Send the army', fx: { people: 5, ready: -5, army: 3 }, say: 'They are magnificent. It turns out that what they had wanted all along was to be useful to somebody.' },
      { id: 'hush', label: 'Say it is under control', fx: law(x, 'press') === 'state' ? { people: -3 } : { people: -10, streets: 350 }, say: law(x, 'press') === 'state' ? 'The news shows a different river. In the three towns nobody has electricity to watch it with.' : 'By evening every channel has the cow.' },
    ],
  },
  {
    id: 'patrol', years: 5, weight: 2, who: () => undefined, when: (x) => !atWar(x.s) && (x.s.world?.tension ?? 20) > 25,
    title: 'Six men on the wrong side', body: (x) => `Six of your soldiers took a wrong turning in fog and are in a cell belonging to ${warCountry(foe(x))?.name}. ${x.general.firstName} ${x.general.surname} already has a plan open on your desk. It is held down at the corners with your own ashtrays.`,
    options: (x) => [
      { id: 'sorry', label: 'Ring them and say sorry', fx: { army: -5, tension: -6, people: 2 }, say: `It takes nine minutes. The six are home by the weekend with a football they were given. ${x.general.firstName} folds ${his(x.general)} map very slowly.` },
      { id: 'demand', label: 'Give them a day to hand them over', hint: 'And hope they do.', say: (y) => { const good = y.rng.chance(0.6); move(y, good ? { army: 6, people: 5, tension: 5 } : { army: -5, people: -4, tension: 8 }); return good ? 'They are at the bridge with an hour to spare. You find you have been holding a pencil so hard that it has broken.' : 'The day goes by. So does the next one. They come home in the end, in a swap, and everybody has seen you say “a day”.'; } },
      { id: 'war', label: 'Go and get them', hint: 'This is a war.', tags: ['Starts a war'], say: (y) => { const w = declareWar(y.sim, foe(y)); return w.ok ? `${w.text} The six are never mentioned again.` : w.text; } },
    ],
  },
  {
    id: 'letters', years: 99, weight: 2, when: (x) => law(x, 'police') === 'total', who: (x) => family(x, 'mother', 'father', 'sibling', 'child').find((n) => ageOf(n, x.s.day) >= 18) ?? Object.values(x.s.npcs).find((n) => isAlive(n) && (n.bond === 'spouse' || n.bond === 'partner')),
    title: 'The boxes in the corridor', body: (x) => `People have been writing in about their neighbours: a hundred boxes of it, sorted by street. Somebody has pulled one letter out for you, because it is about ${x.who!.firstName}. It is in handwriting you know.`,
    options: (x) => [
      { id: 'burn', label: 'Burn the boxes', hint: 'All hundred, in the yard.', fx: { people: 7, streets: -200, army: -2 }, say: 'It takes most of a day. People in the flats opposite come to the windows, and one of them starts to clap, and stops.' },
      { id: 'read', label: 'Read the letter', fx: { nerves: 9 }, tags: [`${x.who!.firstName}`], say: `It says that ${x.who!.firstName} says at parties that ${he(x.who!)} is ashamed of you. It is signed “a friend”, and it is spelled like one.`, run: (y) => bond(y.sim, y.who!.id, { liking: -10 }) },
      { id: 'use', label: 'Tell the police to get on with it', fx: { streets: -300, people: -8 }, say: 'The boxes go downstairs. The streets are quieter than they have ever been, in the way a house is when somebody is listening at a door.' },
    ],
  },
  {
    id: 'warrant', years: 3, weight: 5, when: (x) => law(x, 'death_penalty') !== 'as_is',
    title: 'It needs your signature', body: () => 'The first one under your law. A warehouseman, thirty-four, for a killing he says he did not do. The jury took a day. There is a space at the bottom for you, and somebody has put a small pencil cross to show you where.',
    options: () => [
      { id: 'sign', label: 'Sign it', fx: { people: 2, streets: -100, tension: 4, nerves: 14 }, say: 'You use the good pen and then you cannot use it again. Eight months later another man says that he did it. He has details.' },
      { id: 'life', label: 'Make it life in prison', fx: { people: -2, army: -1 }, say: 'You write “life” in the space. The clerk looks at it, and it takes you a second to see that it reads two ways.' },
      { id: 'repeal', label: 'Tear up the law', fx: { people: -1, tension: -5 }, tags: ['The law goes'], say: 'You put the pencil cross in the bin with the rest of it. That night you sleep, which you had not noticed you were not doing.', run: (x) => repeal(x, 'death_penalty') },
    ],
  },
  {
    id: 'ballot', years: 5, when: (x) => ruledFor(x.sim) >= 2,
    title: 'An election, perhaps', body: (x) => `${x.deputy.firstName} thinks you should hold a vote. Not a real one, ${he(x.deputy)} says, and then, seeing your face, says that it could also be a real one. ${x.p.standing.approval >= 50 ? 'You would probably win it.' : 'You would probably not enjoy it.'}`,
    options: () => [
      { id: 'fake', label: 'Win it with 98 per cent', fx: { people: -4, tension: 5, army: 4 }, say: 'Ninety-eight per cent, on a turnout of a hundred and one. The two per cent are said to be very worried.' },
      { id: 'real', label: 'Hold a real one', hint: 'Win and nobody can say you stole it. Lose and it is over.', tags: ['You could lose everything'], say: (y) => {
        const won = y.rng.chance(clamp(0.5 + (y.p.standing.approval - 48) / 55 - Math.max(0, unrest(y)) / 15_000, 0.05, 0.95));
        if (won) {
          move(y, { people: 12, streets: -900, army: 8, tension: -10, rivals: -2 });
          if (y.s.world?.sanctions) y.s.world.sanctions = y.s.world.sanctions.filter((z) => z.by !== 'United Nations');
          paper(y, 'A real count', 'The boxes were watched by foreigners in anoraks, who say it was fair and seem annoyed about it.');
          return 'You win it, properly, with people watching. The United Nations drops its sanctions. You walk around the desk twice and touch the back of the chair.';
        }
        paper(y, 'The voters say no', 'The ruler loses their own election, and to general surprise leaves.');
        endRule(y.sim, 'given');
        return 'You lose, by a lot, and you said you would go if you did. In the morning you carry one box to the car. Nobody comes after you for how you ruled. That was the bargain.';
      } },
      { id: 'no', label: 'Not this year', fx: { streets: 80 }, say: 'You say “not this year”, as you did last year, and the folder goes back in the cabinet with the others.' },
    ],
  },
  {
    id: 'heir', years: 8, weight: 3, when: (x) => playerAge(x.sim) >= 45, who: (x) => family(x, 'child').filter((n) => ageOf(n, x.s.day) >= 18).sort((a, b) => b.relationship - a.relationship)[0],
    title: 'Who comes next', body: (x) => `Your doctor has asked for a minute, and then for another one. It is nothing. But afterwards ${x.deputy.firstName} asks, carefully, what the plan is if one day it is not nothing. ${x.who!.firstName} is in the next room, and has gone quiet.`,
    options: (x) => [
      { id: 'child', label: `${x.who!.firstName}`, hint: 'If you die in this chair, your child sits in it.', fx: { army: -4, people: -2 }, tags: ['Keeps it in the family'], say: `${x.who!.firstName} says yes. It is only later that you notice ${he(x.who!)} did not say it to you.`, run: (y) => { y.r.heirId = y.who!.id; bond(y.sim, y.who!.id, { liking: 10 }); } },
      { id: 'deputy', label: `${fullName(x.deputy)}`, hint: 'Safe hands, and they now have something to wait for.', fx: { army: 5, rivals: 1 }, say: `${x.deputy.firstName} is so surprised that ${he(x.deputy)} has to sit down. From then on ${he(x.deputy)} asks after your health every day.`, run: (y) => { delete y.r.heirId; bond(y.sim, y.who!.id, { liking: -14 }); } },
      { id: 'nobody', label: 'You are not planning to die', fx: { rivals: 1 }, say: 'Everybody laughs, a moment too late. By evening there are three different plans, in three different offices.', run: (y) => { delete y.r.heirId; } },
    ],
  },
  {
    id: 'deputy', years: 7, when: (x) => ruledFor(x.sim) >= 2,
    title: (x) => `${x.deputy.firstName} would like to stop`, body: (x) => `${fullName(x.deputy)} has run your office since the beginning. ${cap(he(x.deputy))} has a letter in ${his(x.deputy)} hand, and says ${he(x.deputy)} would like to see ${his(x.deputy)} garden. ${cap(he(x.deputy))} knows where everything is. That is what you are both thinking about.`,
    options: (x) => [
      { id: 'go', label: `Let ${him(x.deputy)} go`, hint: 'With a clock, and everything in that head.', fx: { rivals: -1 }, say: `You give ${him(x.deputy)} a clock. ${cap(he(x.deputy))} sends you tomatoes in August, with no note.`, run: (y) => { bond(y.sim, y.deputy.id, { liking: 20 }); replace(y, 'deputyId'); } },
      { id: 'stay', label: 'Tear the letter up', fx: { nerves: 3 }, say: `${x.deputy.firstName} says “of course”, and goes back to ${his(x.deputy)} desk. There is a seed catalogue on it, and the next day there is not.`, run: (y) => bond(y.sim, y.deputy.id, { liking: -25, grudge: 4 }) },
      { id: 'watch', label: 'A house in the country, with a guard', hint: 'For safety.', fx: { rivals: 1, people: -1 }, say: `It is a nice house. ${x.deputy.firstName} can see the garden from the window, and the guard can see ${him(x.deputy)}.`, run: (y) => { bond(y.sim, y.deputy.id, { liking: -40, grudge: 9 }); replace(y, 'deputyId'); } },
    ],
  },
];

/** Who the fog led them to: a neighbour on the list, the same one all the way through the card. */
function foe(x: Pick<Ctx, 's'>): string {
  const pool = ['argentina', 'balkan_state', 'gulf_state', 'continental_power'];
  return pool[Math.floor(x.s.day / 400) % pool.length]!;
}

export const RULER_EVENT_IDS: readonly string[] = EVENTS.map((e) => e.id);
const DAYS = 365;

function context(sim: Sim, r: RulerState, key: string, who?: Npc): Ctx {
  return { sim, s: sim.state, p: politicsOf(sim), r, general: seated(sim, r, 'generalId'), deputy: seated(sim, r, 'deputyId'), rng: createRng(`${sim.state.seed}:ruler:${key}:${sim.state.day}`, 'events'), ...(who ? { who } : {}) };
}
const text = (x: Ctx, t: string | ((x: Ctx) => string)): string => (typeof t === 'string' ? t : t(x));

function cardFor(x: Ctx, e: RulerEvent): Card {
  const choices: CardChoice[] = e.options(x).map((o) => {
    const tags = tagsOf(x.sim, o);
    return { id: o.id, label: o.label, ...(o.why ? { hint: o.why, disabled: true } : o.hint ? { hint: o.hint } : {}), ...(tags.length && !o.why ? { tags } : {}) };
  });
  const roles: Record<string, string> = { ...(x.who ? { who: x.who.id } : {}), ...(['general', 'square', 'patrol'].includes(e.id) ? { general: x.general.id } : {}), ...(['deputy', 'first_week'].includes(e.id) ? { deputy: x.deputy.id } : {}) };
  return systemCard(x.sim, `${RULER_CARD}${e.id}`, { title: text(x, e.title), body: e.body(x), choices, category: 'politics', interrupt: 'danger', significance: 4, roles });
}

/** Raise one event by name, if it applies here and now. Also how the tests look at each of them. */
export function raise(sim: Sim, id: string): Card | undefined {
  const r = sim.state.ruler;
  const e = EVENTS.find((x) => x.id === id);
  if (!r || !e || !ruling(sim.state)) return undefined;
  const x = context(sim, r, id);
  if (!e.when(x)) return undefined;
  if (e.who && e.id !== 'patrol') {
    const who = e.who(x);
    if (!who) return undefined;
    x.who = who;
  }
  r.seen[id] = sim.state.day;
  return cardFor(x, e);
}

export function rulerMonthly(sim: Sim): Card[] {
  const s = sim.state;
  if (s.ended) return [];
  if (s.ruler?.condemned) return [condemnedCard(sim, s.ruler.condemned.offence)];
  if (s.ruler?.fallen && !ruling(s)) return inPrison(sim) ? [] : [fallenCard(sim)];
  if (!ruling(s) || playerAge(sim) < 18) return [];
  const since = s.politics!.regime!.since;
  // A new reign starts a new book. Rulers from before there was one start it today.
  if (!s.ruler || s.ruler.since !== since) s.ruler = { since, nextDay: s.day, seen: {}, taken: s.ruler?.taken ?? 0 };
  const r = s.ruler;
  if (s.politics?.campaign) s.politics.campaign = undefined;
  if (s.day < r.nextDay || s.queue.some((c) => c.eventId.startsWith(RULER_CARD) && !c.outcome)) return [];
  const x = context(sim, r, 'month');
  const open = EVENTS.filter((e) => (r.seen[e.id] === undefined || s.day - r.seen[e.id]! >= e.years * DAYS) && e.when(x) && (!e.who || e.id === 'patrol' || e.who(x)));
  r.nextDay = s.day + x.rng.int(45, 120);
  if (!open.length) return [];
  const total = open.reduce((n, e) => n + (e.weight ?? 1), 0);
  let at = x.rng.next() * total;
  const e = open.find((o) => (at -= o.weight ?? 1) < 0) ?? open[0]!;
  const card = raise(sim, e.id);
  return card ? [card] : [];
}

export function resolveRuler(sim: Sim, card: Card, choice: string): string {
  const id = card.eventId.slice(RULER_CARD.length);
  if (id === 'condemned') return answerSentence(sim, choice);
  if (id === 'fallen') return answerFall(sim, choice);
  const e = EVENTS.find((o) => o.id === id);
  const r = sim.state.ruler;
  // Between the card and the answer the chair can change hands.
  if (!e || !r || !ruling(sim.state)) return 'It is not your desk any more.';
  const x = context(sim, r, `${id}:${choice}`, card.roles.who ? sim.state.npcs[card.roles.who] : undefined);
  if (e.id === 'shot' && !r.double) feel(sim, { health: -22, stress: 12 });
  if (e.id === 'shot') r.double = false;
  const option = e.options(x).find((o) => o.id === choice);
  if (!option) return '';
  const said = text(x, option.say);
  if (option.fx) move(x, option.fx);
  const more = option.run?.(x);
  return more ? `${said} ${more}` : said;
}

// ---------------------------------------------------------------------------------------------------------------------
// After the fall

const away = (sim: Sim) => PLAYABLE_CITIES.filter((c) => countryOfCity(c) !== sim.state.country).find((c) => assessMigration(sim, countryOfCity(c), true).eligible);
const PLANE = 0.6;

function fallenCard(sim: Sim): Card {
  const s = sim.state;
  const r = s.ruler!;
  const f = r.fallen!;
  const general = r.generalId ? s.npcs[r.generalId] : undefined;
  const friend = general && isAlive(general) && general.relationship >= 25 ? general : undefined;
  const city = away(sim);
  return systemCard(sim, `${RULER_CARD}fallen`, {
    title: 'After you',
    body: `They keep you in your own guest room, which you had never seen. ${r.statue ? 'Outside, a crowd is pulling on a rope, and at about four o’clock twelve metres of you comes down on its face. ' : ''}A young officer explains that there are three ways this can go, and that ${f.treason ? 'one of them is your own law on treason, which was still in force on the night you fell' : 'nobody has been told yet which it will be'}.`,
    choices: [
      { id: 'plane', label: city ? `Get on the plane to ${cityName(city)}` : 'Get on the plane', hint: city ? 'You leave everything you cannot carry. They keep most of your money.' : 'Nobody will take you in.', tags: ['You leave the country', '−60% of your money'], ...(city ? {} : { disabled: true }) },
      { id: 'trial', label: 'Stay and stand trial', hint: f.treason ? 'If they find you guilty, the sentence is death.' : 'If they find you guilty, it is years.', tags: ['You could walk out'] },
      { id: 'quiet', label: friend ? `Let ${friend.firstName} ${friend.surname} vouch for you` : 'Ask the army to vouch for you', hint: friend ? 'A small house, a guard, and no more speeches.' : 'There is nobody left in it who likes you enough.', tags: ['You keep a third of your money'], ...(friend ? {} : { disabled: true }) },
    ],
    category: 'politics', interrupt: 'danger', significance: 5,
  });
}

function takeAway(sim: Sim, share: number): void {
  const m = sim.state.player.money;
  if (m.units > 0n) sim.state.player.money = { ...m, units: m.units - (m.units * BigInt(Math.round(share * 100))) / 100n };
}

function answerFall(sim: Sim, choice: string): string {
  const s = sim.state;
  const r = s.ruler!;
  const f = r.fallen;
  if (!f) return '';
  const rng = createRng(`${s.seed}:ruler:fall:${s.day}`, 'events');
  if (choice === 'plane') {
    const city = away(sim);
    if (city) {
      takeAway(sim, PLANE);
      const from = countryProfile(s.country).name;
      const landed = crossBorder(sim, city, true);
      delete r.fallen;
      if (landed) {
        movePlayerHome(sim, { why: `You land in ${cityName(city)} with two suitcases.` });
        if (!s.player.flags.includes('political_exile')) s.player.flags.push('political_exile');
        return `Two suitcases, and a seat by the window. You watch ${from} until there is cloud over it. In ${cityName(city)} nobody at the airport looks up.`;
      }
    }
  }
  delete r.fallen;
  if (choice === 'quiet') {
    takeAway(sim, 0.67);
    s.player.happiness = clamp(s.player.happiness - 10, 0, 100);
    return 'The word is given and it holds. A small house, a guard who likes chess, and a street that has agreed not to know who you are.';
  }
  const cleared = rng.chance(clamp(0.28 - f.purges * 0.05 + s.player.attributes.publicSpeaking / 90, 0.05, 0.5));
  if (cleared) return 'It lasts nine weeks. You defend yourself, and you are good at it, and in the end there is one juror who will not. You walk out through the front door, and nobody claps, and nobody stops you.';
  if (f.treason) {
    r.condemned = { day: s.day, offence: 'treason' };
    imprison(sim, 240);
    return 'Guilty. The judge reads the sentence from a page, and you know the wording, because you approved it.';
  }
  const years = Math.min(20, 6 + f.purges * 2);
  imprison(sim, years * 12);
  return `Guilty. ${years} years. One of the witnesses is a woman with a photograph, and she does not look at you while she is speaking.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Condemned

function condemnedCard(sim: Sim, offence: string): Card {
  const near = Object.values(sim.state.npcs).filter((n) => isAlive(n) && (n.relation || n.bond === 'spouse' || n.bond === 'friend')).sort((a, b) => b.relationship - a.relationship)[0];
  return systemCard(sim, `${RULER_CARD}condemned`, {
    title: 'The sentence is death',
    body: `It was for ${offence}, and the law says there is only one sentence for that now. You have one letter left to write. ${near ? `${near.firstName} is outside, and has been told ten minutes.` : 'Nobody is outside.'} The paper has lines on it, like a school’s.`,
    choices: [
      { id: 'appeal', label: 'Appeal to the high court', hint: 'They may find something wrong with the trial.', tags: ['About two in five'] },
      { id: 'mercy', label: 'Ask for mercy', hint: 'Say that you did it, and that you are sorry. It works better for people with somebody to speak for them.', tags: [near && near.relationship >= 40 ? 'About one in two' : 'About one in four'] },
      { id: 'write', label: near ? `Write to ${near.firstName}` : 'Write to nobody', hint: 'And leave it there.', tags: ['This ends your life'] },
    ],
    category: 'politics', interrupt: 'danger', significance: 5, roles: near ? { near: near.id } : {},
  });
}

function answerSentence(sim: Sim, choice: string): string {
  const s = sim.state;
  const r = s.ruler!;
  const near = Object.values(s.npcs).some((n) => isAlive(n) && (n.relation || n.bond === 'spouse' || n.bond === 'friend') && n.relationship >= 40);
  delete r.condemned;
  const rng = createRng(`${s.seed}:condemned:${s.day}`, 'events');
  const spared = choice === 'appeal' ? rng.chance(0.4) : choice === 'mercy' ? rng.chance(near ? 0.5 : 0.25) : false;
  if (spared) {
    const c = s.player.paths.crime;
    c.busyUntil = Math.max(c.busyUntil ?? 0, s.day + 18 * DAYS);
    return choice === 'appeal' ? 'Three judges, and two of them find a page missing. It becomes eighteen years, and you laugh when they tell you, which alarms the guard.' : 'Somebody in an office reads your letter twice. It becomes eighteen years. You never find out who it was.';
  }
  (s.streets ??= newStreetState(s.city, ymdFromDay(s.day).year, ymdFromDay(s.day).year * 12 + ymdFromDay(s.day).month - 1)).fatal = 'on the order of the court';
  return choice === 'write' ? 'You write it, and it is short, and you say the thing you had been meaning to say. Then you ask what time it is.' : 'The answer is no, on one line, with a stamp. They let you keep the pencil.';
}
