/**
 * After the record stops (owner request: speculative future engine). Six slow forces move a little every year, pushed by
 * the laws in force, the wars, the firms and the mood this world actually has. At the turn of each decade the strongest
 * of them gives the decade its character, and the player is told in plain words what caused it. Two worlds nobody
 * touched still differ, because each world has its own luck.
 *
 * Deterministic: every roll comes from a stream keyed by the world's own seed and the year, so opening a page, or
 * missing one, never moves the future.
 */
import { givenName, surname as randomSurname } from '../data/names';
import { dayFromYmd, isoFromDay, yearOfDay, type Day } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { formatMoney, multiply, neg } from '../engine/money';
import { createRng, type RandomStream } from '../engine/rng';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import type { Card, CardChoice, GameState } from '../engine/state';
import { closeEmployment } from '../systems/workLife';
import { warCountry } from '../systems/war';
import { careerById } from '../data/careers';
import { byCity, cityName, cityProfile, countryProfile } from './countries';
import type { Axis, DecadeId, DecadeRecord, FutureLeader, FutureState } from './futureTypes';
import type { City, OfficeHolder } from './historyTypes';
import { holderOn } from './offices';
import { endFact, factsOf, firmRef, lifeKey, remember, universeOf } from './record';

/** The last year that belongs to the history books. */
export const LAST_KNOWN_YEAR = 2026;
export const AXES: readonly Axis[] = ['watch', 'water', 'machines', 'fairness', 'order', 'fear'];
const START: Record<Axis, number> = { watch: 45, water: 24, machines: 34, fairness: 44, order: 62, fear: 22 };
type Mods = GameState['policyModifiers'];

export const river = (city: City): string => byCity(city, { london: 'Thames', new_york: 'Hudson', berlin: 'Spree' });

/** Every life in one world shares its luck. */
const worldSeed = (s: GameState): string => s.universe?.seed ?? s.seed;
const roll = (s: GameState, key: string): RandomStream => createRng(`${worldSeed(s)}:future:${s.country}:${key}`, 'world');

// ---------------------------------------------------------------------------------------------------------------------
// What pushes the future

export interface Push { axis: Axis; by: number; why: string }
const LAW_PUSH: Record<string, readonly [Axis, number][]> = {
  'police:total': [['watch', 30], ['order', 6]], 'police:limited': [['watch', -22]],
  'press:licensed': [['watch', 12]], 'press:state': [['watch', 24], ['fairness', -6]],
  'power:total': [['watch', 22], ['fear', 10]], 'borders:closed': [['watch', 14], ['fear', 8]],
  'basic_income:yes': [['fairness', 26], ['order', 8]], 'lowest_pay:fair': [['fairness', 9]], 'lowest_pay:high': [['fairness', 17]],
  'income_tax:none': [['fairness', -24]], 'income_tax:low': [['fairness', -7]], 'income_tax:high': [['fairness', 11]], 'income_tax:crushing': [['fairness', 18]],
  'health_care:free': [['fairness', 9]], 'health_care:paid': [['fairness', -20], ['order', -8]],
  'university:free': [['fairness', 6]], 'university:paid': [['fairness', -7]],
  'rent:capped': [['fairness', 7]], 'rent:slashed': [['fairness', 13]], 'rent:free': [['fairness', -13]],
  'pension_age:late': [['order', -8]], 'service:men': [['fear', 8]], 'service:everyone': [['fear', 10]],
  'water:walls': [['water', -30]], 'water:retreat': [['water', -16]],
  'machines:open': [['machines', 28]], 'machines:shared': [['machines', 10], ['fairness', 16]], 'machines:slow': [['machines', -26]],
};
const LAW_NAME: Record<string, string> = {
  police: 'the police powers law', press: 'the law on newspapers', power: 'the emergency powers', borders: 'the closed borders', basic_income: 'the money paid to every adult',
  lowest_pay: 'the lowest-wage law', income_tax: 'the income tax law', health_care: 'the law on doctors', university: 'the law on universities', rent: 'the rent law',
  pension_age: 'the pension age', service: 'national service', water: 'the law on rising water', machines: 'the law on machines at work',
};
const REACH: Record<string, number> = { neighbourhood: 2, city: 6, national: 14, global: 26 };

/** Everything in this world that is moving the future today, strongest first. */
export function pushes(state: GameState): Push[] {
  const out: Push[] = [];
  for (const [id, entry] of Object.entries(state.statutes?.[state.country] ?? {})) {
    for (const [axis, by] of LAW_PUSH[`${id}:${entry.to}`] ?? []) out.push({ axis, by, why: LAW_NAME[id] ?? 'a law' });
  }
  if (state.politics?.regime) out.push({ axis: 'watch', by: 20, why: 'rule without a vote' }, { axis: 'fear', by: 12, why: 'rule without a vote' });
  const unrest = state.policyModifiers.unrestBp;
  if (Math.abs(unrest) >= 200) out.push({ axis: 'order', by: clamp(-unrest / 45, -34, 14), why: unrest > 0 ? 'the anger on the streets' : 'the quiet on the streets' });
  for (const war of state.world?.wars ?? []) if (war.endedDay === undefined) out.push({ axis: 'fear', by: 34, why: `the war with ${warCountry(war.targetId)?.name ?? 'an old enemy'}` }, { axis: 'order', by: -6, why: 'the war' });
  const tension = (state.world?.tension ?? 20) - 20;
  if (tension > 10) out.push({ axis: 'fear', by: tension / 3, why: 'bad blood between governments' });
  const tech = (state.business?.companies ?? []).filter((c) => c.sector === 'tech' && !c.folded && c.status !== 'exited');
  for (const c of tech) out.push({ axis: 'machines', by: REACH[c.scaleTier ?? 'neighbourhood'] ?? 2, why: c.name });
  // Firms from earlier lives still make what they made.
  const mine = new Set(tech.map((c) => firmRef(state, c.id)));
  for (const f of factsOf(state)) if (f.kind === 'business' && f.open && f.ref.startsWith('firm:') && f.text.includes('whole country') && !mine.has(f.ref) && f.lifeId !== lifeKey(state.player)) out.push({ axis: 'machines', by: 4, why: f.title });
  return out.sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
}

/** One year of drift. Pure: the same state and year always give the same answer. */
export function driftAxes(state: GameState, axes: Record<Axis, number>, year: number): Record<Axis, number> {
  const rng = roll(state, `year:${year}`);
  const luck = roll(state, `luck:${Math.floor(year / 10)}`);
  const active = pushes(state);
  const next = { ...axes };
  for (const axis of AXES) {
    const leaning = (luck.next() - 0.5) * 46;
    const pushed = active.filter((p) => p.axis === axis).reduce((n, p) => n + p.by, 0);
    // The sea does not wait to be voted on, and nobody un-invents a machine.
    const slow = axis === 'water' ? (year - LAST_KNOWN_YEAR) * 0.9 : axis === 'machines' ? (year - LAST_KNOWN_YEAR) * 0.7 : 0;
    const aim = clamp(START[axis] + leaning + pushed + slow, 0, 100);
    next[axis] = clamp(Math.round((axes[axis] + (aim - axes[axis]) * 0.16 + (rng.next() - 0.5) * 4) * 10) / 10, 0, 100);
  }
  return next;
}

// ---------------------------------------------------------------------------------------------------------------------
// What a decade can be

interface Scene { city: City; place: string; river: string; country: string; area: string; name: string }
interface Pick2 { id: string; label: string; hint: string; result: string; /** Weeks of average pay, minus to pay. */ pay?: number; happy?: number; stress?: number; health?: number; push?: [Axis, number]; loseJob?: boolean; flag?: string }
interface Happening { id: string; title: string; text: (s: Scene) => string; needs?: (sim: Sim) => boolean; choices?: Pick2[] }
interface Decade {
  id: DecadeId;
  name: string;
  headline: (s: Scene) => string;
  text: (s: Scene) => string;
  score: (a: Record<Axis, number>) => number;
  /** Which forces brought it about, for the "because of" line. */
  led: readonly { axis: Axis; up: boolean }[];
  mods: Partial<Mods>;
  happenings: readonly Happening[];
}

const grown = (sim: Sim): boolean => playerAge(sim) >= 18;
const working = (sim: Sim): boolean => Boolean(sim.state.player.job) && grown(sim);
const RIVERSIDE: Record<City, readonly string[]> = {
  london: ['Bermondsey', 'Poplar', 'Battersea', 'Deptford', 'Stepney', 'Chelsea', 'Richmond', 'Barnes', 'Fulham', 'Greenwich', 'Wapping', 'Rotherhithe'],
  new_york: ['Red Hook', 'Chelsea', 'Tribeca', 'Lower East Side', 'Coney Island', 'Battery Park', 'East Harlem', 'Long Island City', 'Brooklyn Heights'],
  berlin: ['Kreuzberg', 'Friedrichshain', 'Mitte', 'Moabit', 'Köpenick', 'Charlottenburg'],
};
export const byTheWater = (city: City, area: string): boolean => RIVERSIDE[city].includes(area);
const nearWater = (sim: Sim): boolean => grown(sim) && byTheWater(sim.state.city, sim.state.player.neighbourhood);

/** Work a machine can be taught, and work it cannot. */
const TAUGHT = new Set(['factory_worker', 'shop_assistant', 'office_clerk', 'bus_driver', 'analyst', 'programmer', 'estate_agent', 'courier', 'taxi_driver', 'postal_worker', 'call_centre', 'bank_teller', 'translator', 'warehouse_worker', 'accountant', 'train_driver']);

export const DECADES: readonly Decade[] = [
  {
    id: 'watched', name: 'The watched years', led: [{ axis: 'watch', up: true }, { axis: 'fear', up: true }],
    score: (a) => a.watch - 47 + Math.max(0, a.fear - 40) * 0.3,
    headline: () => 'Smile. It is for your safety.',
    text: (s) => `There is a camera on every lamp post in ${s.place} now, and it knows your walk. Nobody remembers agreeing to it. Crime is down. So is conversation.`,
    mods: { policeHeatBp: 1200, unrestBp: 150, marketBp: 60 },
    happenings: [
      { id: 'walk', title: 'The cameras learn how people walk', text: (s) => `A hood is no use any more. ${s.place} can pick a person out of a crowd by the way they put their feet down.` },
      { id: 'score', title: 'A number for everybody', text: () => 'It covers bills paid, trains caught and things said. Landlords ask for it before they ask your name.', choices: [
        { id: 'play', label: 'Keep your number high', hint: 'Doors open. You mind what you say.', result: 'You post nothing, thank everybody and pay on the day. The number is excellent. You have not made a joke since March.', pay: 2, happy: -4, stress: 4, push: ['watch', 1.5], flag: 'good_number' },
        { id: 'ignore', label: 'Take no notice of it', hint: 'Some things get slower and dearer.', result: 'It drops, and things get slower. The boiler man wants paying up front. You sleep well.', pay: -1, happy: 3 },
        { id: 'fight', label: 'Join the case against it', hint: 'It may do some good. Your name goes on it.', result: 'Two hundred of you sign. The judge reads every name aloud, which is either a courtesy or a warning.', pay: -1, stress: 6, happy: 5, push: ['watch', -5], flag: 'signed_against_the_number' },
      ] },
      { id: 'knock', title: 'Two polite people at the door', needs: grown, text: (s) => `They have a tablet with a sentence on it. You said it in a kitchen, to a friend. They would like to know what you meant, ${s.name}.`, choices: [
        { id: 'sorry', label: 'Say it was a joke', hint: 'They write that down.', result: 'They nod, and type for longer than you spoke. You go over the guest list in your head for a month.', stress: 9, happy: -4 },
        { id: 'stand', label: 'Say you meant it', hint: 'It is not against the law. Yet.', result: 'The younger one almost smiles. Nothing happens. Nothing goes on not happening for years.', stress: 12, happy: 4, push: ['watch', -1.5], flag: 'said_it_and_meant_it' },
        { id: 'friend', label: 'Say it was your friend', hint: 'They leave. So does the friend.', result: 'They thank you and go. You never do find out what became of the friendship, except that it is over.', stress: 3, happy: -10, push: ['watch', 1.5], flag: 'gave_a_friend_up' },
      ] },
      { id: 'dark', title: 'A pub with no signal', text: (s) => `Lead in the walls and a bucket for your phone. You need a friend to tell you where it is, and there is a queue every night. ${s.place} has not talked this much in years.` },
      { id: 'leak', title: 'Who has been watching the watchers', text: () => 'A clerk leaves a drive on a train. It has everybody on it, including the minister, and the minister has been to some interesting places.' },
    ],
  },
  {
    id: 'flooded', name: 'The high water', led: [{ axis: 'water', up: true }],
    score: (a) => a.water - 50,
    headline: (s) => `The ${s.river} comes up the stairs`,
    text: (s) => `Twice a winter now the ${s.river} is in people’s kitchens. There are boats tied to street signs in ${s.place}, and an app that tells you which way round is dry.`,
    mods: { housingCostBp: 500, housingAccessBp: -500, businessCostBp: 350, healthBp: -300, unrestBp: 200 },
    happenings: [
      { id: 'home', title: 'Water in the hall', needs: nearWater, text: (s) => `It comes under the door at four in the morning, brown and quite polite. Most of ${s.area} is standing on its stairs in a dressing gown.`, choices: [
        { id: 'bags', label: 'Sandbags, buckets and the neighbours', hint: 'Hard work. You keep most of it.', result: 'By noon you know the name of everybody in the street. The sofa is finished. The street is not.', pay: -2, happy: 3, stress: 8, health: -3, flag: 'the_night_of_the_flood' },
        { id: 'pay', label: 'Pay for a proper flood door', hint: 'Costs a lot now. Costs less next time.', result: 'It is ugly and it works. The next one stops at the step and looks at you.', pay: -9, stress: 3, push: ['water', -1.5] },
        { id: 'insure', label: 'Ring the insurance', hint: 'You have been paying them for years.', result: 'They are very sorry to hear it. There is a map, and you are on the wrong side of a line on it that was drawn last month.', pay: -5, happy: -6, stress: 9 },
      ] },
      { id: 'tube', title: 'Pumps in the tunnels', text: (s) => byCity(s.city, { london: 'Four Tube stations shut for good. The platforms are under a metre of clear green water, and someone has put fish in.', new_york: 'Six subway stations shut for good. The platforms are under three feet of clear green water, and someone has put fish in.', berlin: 'Three U-Bahn stations shut for good. The platforms are under a metre of clear green water, and someone has put fish in.' }) },
      { id: 'move', title: 'People moving uphill', text: (s) => `Nobody says the word refugee about somebody from three miles away. The hills around ${s.place} have never been so popular, or so full of opinions.` },
      { id: 'boat', title: 'The boat bus', text: (s) => `It started as an emergency. Now the number 9 goes by water and children ask for it. ${s.place} is good at getting used to things.` },
      { id: 'wall', title: 'The vote on the wall', needs: grown, text: (s) => `A wall along the ${s.river} would cost every household a month’s money and take the view. There is a meeting in the school hall, and it is standing room only.`, choices: [
        { id: 'for', label: 'Speak for the wall', hint: 'It helps. It costs.', result: 'You say the view is not much use from underneath. It passes by eleven votes.', pay: -4, push: ['water', -7], flag: 'spoke_for_the_wall' },
        { id: 'against', label: 'Speak against it', hint: 'Keep your money, and the river.', result: 'You say you did not come to live by a river to look at a wall. People clap. The river takes no position.', happy: 2, push: ['water', 3] },
        { id: 'listen', label: 'Sit at the back', hint: 'Somebody else can decide.', result: 'It is put off until the spring, when it will be wetter.', stress: 2 },
      ] },
    ],
  },
  {
    id: 'rebuilt', name: 'The new riverbank', led: [{ axis: 'water', up: false }, { axis: 'fairness', up: true }],
    score: (a) => (a.water < 46 ? (a.fairness - 46) * 0.5 + (a.order - 56) * 0.3 + (46 - a.water) * 0.15 : -20),
    headline: (s) => `The ${s.river} gets its marshes back`,
    text: (s) => `Reeds where the car parks were, houses on stilts, and barriers that open like hands. The water comes up and goes down again, and ${s.place} has stopped being surprised by it.`,
    mods: { healthBp: 500, housingAccessBp: 200, employmentAccessBp: 250, unrestBp: -250 },
    happenings: [
      { id: 'heron', title: 'Herons on the high street', text: () => 'They stand outside the bank as if they are waiting for it to open. Children are late for school and nobody minds.' },
      { id: 'jobs', title: 'They need hands for the river', needs: grown, text: (s) => `Planting, digging and pouring concrete into the ${s.river}. It is a season’s work, it pays properly, and you would be able to point at it afterwards.`, choices: [
        { id: 'go', label: 'Sign on at weekends', hint: 'Good money, sore back.', result: 'You put in eleven hundred reeds. One day you will bore somebody with exactly which ones.', pay: 6, health: 2, happy: 6, stress: 2, push: ['water', -2], flag: 'planted_the_reeds' },
        { id: 'give', label: 'Give them some money', hint: 'It buys a tree with your name on.', result: 'There is a small metal label. It spells your name nearly right.', pay: -2, happy: 4, push: ['water', -1] },
        { id: 'no', label: 'Leave them to it', hint: 'You have enough to do.', result: 'They manage. You cycle past it a year later and feel something, and it is mostly envy.', happy: -1 },
      ] },
      { id: 'swim', title: 'The river is clean enough to swim in', text: (s) => `The mayor goes in first, in front of every camera in ${s.place}, and comes out the colour of a boiled ham. After that you cannot keep people out.` },
      { id: 'stilts', title: 'Houses with legs', text: () => 'The first street on stilts is full in a week. The postman puts in for a rise, on the grounds of stairs.' },
      { id: 'copy', title: 'Visitors with notebooks', text: (s) => `Engineers come from cities that are still under water to see how ${s.place} did it. They are told the truth, which is meetings.` },
    ],
  },
  {
    id: 'boom', name: 'The easy money', led: [{ axis: 'machines', up: true }, { axis: 'fairness', up: true }],
    score: (a) => (a.fairness >= 42 ? a.machines - 48 + (a.fairness - 42) * 0.3 : -20),
    headline: () => 'The machines are working. So take Friday off.',
    text: (s) => `The dull half of most jobs is done by something that does not get bored. Pay is up, the week is four days long, and ${s.place} has more cafés than it has things to discuss in them.`,
    mods: { wageBp: 700, marketBp: 500, employmentAccessBp: 200, businessCostBp: -300, unrestBp: -150 },
    happenings: [
      { id: 'friday', title: 'Fridays are gone', text: () => 'Nobody announced it. People simply stopped coming in, the work was already done, and by the summer it was the law.' },
      { id: 'offer', title: 'A machine that does your job', needs: (sim) => working(sim) && TAUGHT.has(sim.state.player.job!.careerId), text: () => 'It learned by watching you for a month. They are not letting you go. They want you to look after six of them.', choices: [
        { id: 'learn', label: 'Learn to run them', hint: 'More money. Less of what you knew.', result: 'You are good at it. They break in exactly the ways people do, only without the excuses.', pay: 8, stress: 5, flag: 'runs_the_machines' },
        { id: 'leave', label: 'Take the money and go', hint: 'You lose the job, with half a year’s pay.', result: 'They shake your hand. It is a real hand, which is thoughtful.', pay: 26, happy: 2, loseJob: true },
        { id: 'keep', label: 'Ask to carry on as you are', hint: 'They can say yes, for now.', result: 'They say yes. People come over to watch you do it by hand, like a blacksmith at a fair.', happy: 1, stress: 3 },
      ] },
      { id: 'craft', title: 'Made by a person', text: () => 'It is on the label now, and it costs four times as much. The wobbly ones sell first.' },
      { id: 'invest', title: 'Everybody’s brother-in-law owns a robot', needs: grown, text: () => 'You buy one, it goes out to work, and it sends the money home. That is the whole of the brochure.', choices: [
        { id: 'buy', label: 'Buy a share in one', hint: 'It could do very well, or very badly.', result: 'It delivers parcels in all weathers and never once asks how you are. The money arrives on Thursdays.', pay: 5, push: ['machines', 1] },
        { id: 'laugh', label: 'Keep your money', hint: 'You have met your brother-in-law.', result: 'His is stolen in June. He describes it to the police with real grief.', happy: 3 },
      ] },
      { id: 'bored', title: 'The trouble with Tuesdays', text: () => 'Doctors have a word for it. It is what happens when a person has nothing they must do until Thursday. Choirs are full.' },
    ],
  },
  {
    id: 'idle', name: 'The idle years', led: [{ axis: 'machines', up: true }, { axis: 'fairness', up: false }],
    score: (a) => (a.fairness < 46 ? a.machines - 46 + (46 - a.fairness) * 0.5 : -20),
    headline: () => 'Record profits. Nobody in the building.',
    text: (s) => `The machines took the work and somebody else took the money. In ${s.place} there are lights on in empty offices, and long afternoons outside the job centre.`,
    mods: { wageBp: -500, employmentAccessBp: -1100, marketBp: 500, unrestBp: 450, housingAccessBp: -300 },
    happenings: [
      { id: 'replaced', title: 'They have something cheaper', needs: (sim) => working(sim) && TAUGHT.has(sim.state.player.job!.careerId), text: () => 'It is the size of a filing cabinet and it does not eat lunch. They would like you to train it before you go.', choices: [
        { id: 'train', label: 'Train it, and take the money', hint: 'You lose the job, with three months’ pay.', result: 'You teach it everything except the one trick with the third drawer. They ring in August. You let it ring.', pay: 14, happy: -6, stress: 8, loseJob: true },
        { id: 'refuse', label: 'Refuse, and get everybody to refuse', hint: 'It could save the job. It will not be pleasant.', result: 'Forty of you sit down on the floor. It takes nine days. The machine goes to another branch, where the floor is colder.', pay: -2, happy: 7, stress: 12, push: ['fairness', 3], flag: 'sat_down_on_the_floor' },
        { id: 'offer', label: 'Offer to do it for less', hint: 'You keep the job. You remember it.', result: 'They accept so quickly that you know you went too low.', pay: -7, happy: -9, stress: 6 },
      ] },
      { id: 'queue', title: 'Four hundred people, one job', text: (s) => `It was for a night porter. Eleven had degrees and one had been the last night porter. ${s.place} printed the photograph for a week.` },
      { id: 'gate', title: 'The street with its own weather', text: () => 'It has a gate, a guard, and a machine that keeps the rain off. You can see it from the bus.' },
      { id: 'smash', title: 'The night they broke the machines', needs: grown, text: (s) => `Hundreds of people with hammers, walking quite slowly towards a warehouse on the edge of ${s.place}. Somebody holds one out to you.`, choices: [
        { id: 'swing', label: 'Take the hammer', hint: 'It is a crime. It is also a Tuesday.', result: 'It is louder than you expected and it feels wonderful, and then there are blue lights and you are somebody who runs.', happy: 5, stress: 11, push: ['machines', -4], flag: 'broke_the_machines' },
        { id: 'talk', label: 'Try to talk them down', hint: 'Someone might listen.', result: 'About thirty of them listen. The rest say something about history, and they may be right.', stress: 6, push: ['order', 2], flag: 'talked_them_down' },
        { id: 'home', label: 'Go home', hint: 'You did not see anything.', result: 'You hear it from the kitchen. By morning there is a new warehouse going up, with a thicker door.', stress: 3 },
      ] },
      { id: 'soup', title: 'Robots serve the soup', text: () => 'The company that makes them has given eleven to the food bank. There is a plaque. The soup is very good.' },
    ],
  },
  {
    id: 'fair', name: 'The levelling', led: [{ axis: 'fairness', up: true }, { axis: 'order', up: true }],
    score: (a) => a.fairness - 48 + Math.max(0, a.order - 55) * 0.2,
    headline: () => 'Nobody is rich. Nobody is cold.',
    text: (s) => `The big houses are flats, the flats are warm, and the schools in ${s.place} are the same on both sides of the railway. The people who left over the tax write to say how nice the weather is.`,
    mods: { welfareBp: 900, healthBp: 700, incomeTaxBp: 300, marketBp: -250, unrestBp: -400 },
    happenings: [
      { id: 'rich', title: 'The last butler', text: () => 'He retires at sixty with a clock and a pension, and says on the evening news that he always hated soup.' },
      { id: 'teeth', title: 'Everybody has teeth', text: () => 'It turns out you could tell who was poor by looking, and now you cannot. The dentists have asked for a statue.' },
      { id: 'share', title: 'The street buys the corner shop', needs: grown, text: (s) => `The owner is selling up. If forty households in ${s.area} put in a week’s money each, it belongs to all of you, and so do the arguments.`, choices: [
        { id: 'in', label: 'Put your money in', hint: 'You might even see it again.', result: 'You own a fortieth of a shop. You have strong views about the biscuits, and a vote.', pay: 0.5, happy: 6, push: ['fairness', 2], flag: 'part_of_the_shop' },
        { id: 'run', label: 'Offer to run it', hint: 'Evenings and weekends, for nothing.', result: 'You know everybody’s business inside a month, and what they drink. You have never been so tired or so popular.', happy: 9, stress: 7, push: ['fairness', 3], flag: 'ran_the_shop' },
        { id: 'out', label: 'Stay out of it', hint: 'You have seen committees.', result: 'It opens without you. You still get your milk there. They are very nice about it, every single time.', happy: -2 },
      ] },
      { id: 'dull', title: 'Complaints about how dull it is', text: () => 'A famous painter leaves the country in protest at being comfortable. He is back by Christmas, about his knee.' },
      { id: 'gone', title: 'A bank moves abroad', text: (s) => `It takes four thousand jobs and a very ugly building’s worth of rent. ${s.place} turns the building into a school, and the children say it is haunted by lunches.` },
    ],
  },
  {
    id: 'angry', name: 'The loud years', led: [{ axis: 'order', up: false }],
    score: (a) => 55 - a.order + Math.max(0, 40 - a.fairness) * 0.3,
    headline: (s) => `${s.place} is out on the street again`,
    text: (s) => `There is a march every Saturday and by now most of them have forgotten which one they are on. Shops in ${s.place} order their boards by the dozen.`,
    mods: { unrestBp: 500, businessCostBp: 400, marketBp: -350, policeHeatBp: 400 },
    happenings: [
      { id: 'march', title: 'They are coming down your road', text: (s) => `You can hear it before you can see it. Half of ${s.area} is on the pavement, deciding.`, needs: (sim) => playerAge(sim) >= 14, choices: [
        { id: 'join', label: 'Walk with them', hint: 'You will be in the photographs.', result: 'You do not agree with all of it. You had not known how good it feels to be a noise.', happy: 6, stress: 4, push: ['order', -1.5], flag: 'walked_with_them' },
        { id: 'tea', label: 'Put the kettle on for them', hint: 'Everybody likes tea.', result: 'You get through sixty cups. A policeman has three. For ten minutes it is quite a nice party.', pay: -0.5, happy: 5, push: ['order', 2], flag: 'made_the_tea' },
        { id: 'shut', label: 'Draw the curtains', hint: 'It will pass.', result: 'It passes. So does a bin, at about head height.', stress: 4 },
      ] },
      { id: 'strike', title: 'Nothing runs on Mondays', text: () => 'First the trains, then the bins, then the people who announce that the trains are not running.' },
      { id: 'fire', title: 'A town hall burns', text: (s) => `Nobody was in it. The records were. For a week nobody in ${s.place} can prove that they are married.` },
      { id: 'window', title: 'A brick with a note on it', needs: grown, text: () => 'It comes through your front window at two in the morning. The note is for the house next door.', choices: [
        { id: 'round', label: 'Take it round to them', hint: 'They ought to know.', result: 'They read it twice, and thank you, and ask you in. You learn a good deal about next door.', pay: -1, stress: 3, happy: 3 },
        { id: 'police', label: 'Ring the police', hint: 'There is a queue.', result: 'You are number four hundred and six. They come on Thursday, and take the brick.', pay: -1, stress: 5 },
        { id: 'bin', label: 'Sweep up, and say nothing', hint: 'Everybody has enough to worry about.', result: 'You sweep up. You think about it every time you see them, which is every day.', pay: -1, stress: 7 },
      ] },
      { id: 'song', title: 'The song from the marches', text: () => 'It gets to number one, and the singer gets a house, and the marchers sing it outside the house.' },
    ],
  },
  {
    id: 'wartime', name: 'The war years', led: [{ axis: 'fear', up: true }],
    score: (a) => a.fear - 34,
    headline: () => 'Check your cellar',
    text: (s) => `The leaflets say to keep three days of water and a radio that winds up. There are soldiers at the stations in ${s.place}, very young, holding their guns like somebody else’s baby.`,
    mods: { businessCostBp: 500, incomeTaxBp: 300, employmentAccessBp: 400, marketBp: -450, unrestBp: 250 },
    happenings: [
      { id: 'siren', title: 'They test the sirens', text: () => 'Wednesday at noon. The old people stop dead in the street. The young ones film it, then see the old people, and stop.' },
      { id: 'power', title: 'The lights go out for nine hours', text: (s) => `Nobody says who did it. ${s.place} has not seen the stars for a hundred and fifty years, and half of it goes outside to look.` },
      { id: 'call', title: 'They want people for the night watch', needs: (sim) => playerAge(sim) >= 16, text: (s) => `One night a week on a roof in ${s.area} with a flask and a radio. You look for lights where there should not be any.`, choices: [
        { id: 'yes', label: 'Take a night', hint: 'Tiring. Somebody has to.', result: 'Nothing ever comes. You see fifty sunrises over the place where you live, and would not swap one.', health: -2, happy: 6, stress: 3, push: ['order', 1.5], flag: 'stood_the_watch' },
        { id: 'cook', label: 'Cook for the ones who do', hint: 'Your kitchen, their boots.', result: 'You learn who takes sugar. One of them does not come back from a different job, and his cup stays on the hook.', pay: -1, happy: 3, stress: 3 },
        { id: 'no', label: 'Say you cannot', hint: 'They will write that down.', result: 'They write it down. It is only a list. You think about the list.', stress: 5, happy: -2 },
      ] },
      { id: 'bread', title: 'Bread is on a card again', text: () => 'A grandmother is on television, showing people how to make a cake out of carrots. She says she had it from her grandmother, who hated it.' },
      { id: 'cellar', title: 'Space in the cellar', needs: grown, text: () => 'There is room for eight under your building, and eleven people live in it. Someone has to say so out loud.', choices: [
        { id: 'squeeze', label: 'Everybody comes in', hint: 'It will be tight.', result: 'Eleven people, one bucket, and a dog nobody mentioned. You sing, for some reason. It is never used again.', happy: 5, stress: 4, flag: 'eleven_in_the_cellar' },
        { id: 'draw', label: 'Draw lots', hint: 'It is fair. It is horrible.', result: 'You win a place. You wish they had not made you put your hand in the hat.', stress: 9, happy: -5 },
        { id: 'first', label: 'Say whoever pays most rent', hint: 'You will be remembered for it.', result: 'There is a silence with a good deal in it. You are quite right, by the lease.', happy: -8, stress: 4, flag: 'the_one_with_the_lease' },
      ] },
    ],
  },
  {
    id: 'ordinary', name: 'The quiet years', led: [],
    score: () => 1.5,
    headline: () => 'Nothing much happens, to general relief',
    text: (s) => `The experts had promised the end of the world or the end of work, and ${s.place} got neither. The buses are electric. They are still late.`,
    mods: { unrestBp: -100 },
    happenings: [
      { id: 'moon', title: 'Somebody opens a hotel on the Moon', text: () => 'It has six rooms, and the reviews are mostly about the food.' },
      { id: 'cars', title: 'The last petrol station shuts', text: (s) => `It is in ${s.area}, or it was. Somebody leaves flowers on the pump, and somebody else takes the pump.` },
      { id: 'whale', title: 'They work out what the whales are saying', text: () => 'It is mostly about where the food is, and who is late. Everybody is a little disappointed, and then a little pleased.' },
      { id: 'name', title: 'An old fashion comes back', text: () => 'Paper letters. The shops cannot get the envelopes. Teenagers write to each other in a hand like spilt string.' },
      { id: 'cure', title: 'A jab for something awful', needs: grown, text: () => 'It used to take one family in four. Now it takes a sore arm. They want volunteers for the last trial.', choices: [
        { id: 'yes', label: 'Roll your sleeve up', hint: 'A little risky. It matters.', result: 'You feel dreadful for two days and rather grand for twenty years.', pay: 1, health: 3, happy: 6, flag: 'in_the_trial' },
        { id: 'wait', label: 'Wait for the proper one', hint: 'Let somebody else go first.', result: 'Somebody else goes first. It works. You get yours in a shopping centre, with a sticker.', health: 2 },
      ] },
    ],
  },
];
export const decadeById = (id: DecadeId): Decade => DECADES.find((d) => d.id === id)!;

const sceneOf = (sim: Sim): Scene => {
  const s = sim.state;
  return { city: s.city, place: cityName(s.city), river: river(s.city), country: countryProfile(s.country).name, area: s.player.neighbourhood, name: s.player.firstName };
};

/** Lay a set of policy changes on, and say what really moved, so the same amount comes off again. */
function lay(state: GameState, mods: Partial<Mods>, sign: 1 | -1): Partial<Mods> {
  const moved: Partial<Mods> = {};
  for (const [key, bp] of Object.entries(mods) as [keyof Mods, number][]) {
    const before = state.policyModifiers[key];
    state.policyModifiers[key] = clamp(before + bp * sign, -5000, 5000);
    moved[key] = state.policyModifiers[key] - before;
  }
  return moved;
}

const AXIS_WHY: Record<Axis, readonly [string, string]> = {
  watch: ['years of wanting to be safe', 'years of wanting to be left alone'], water: ['a sea nobody did much about', 'work done on the river in time'],
  machines: ['machines getting cheaper than people', 'people keeping the machines out'], fairness: ['money being shared out', 'money going to the top'],
  order: ['a long calm', 'a long bad temper'], fear: ['fear of a war', 'a long peace'],
};

/** Pick what the coming decade is, with the real reasons. */
export function chooseDecade(state: GameState, axes: Record<Axis, number>, from: number): DecadeRecord {
  const rng = roll(state, `decade:${from}`);
  const last = state.universe?.future?.decade?.id;
  const best = DECADES.map((d) => ({ d, score: d.score(axes) + rng.next() * 7 - (d.id === last ? 7 : 0) })).sort((a, b) => b.score - a.score)[0]!.d;
  const active = pushes(state);
  const causes: string[] = [];
  for (const lead of best.led) {
    const reason = active.find((p) => p.axis === lead.axis && p.by > 0 === lead.up && Math.abs(p.by) >= 4);
    const why = reason?.why ?? AXIS_WHY[lead.axis][lead.up ? 0 : 1];
    if (!causes.includes(why)) causes.push(why);
  }
  return { from, id: best.id, causes };
}

export const causeLine = (d: Pick<DecadeRecord, 'causes'>): string => (d.causes.length ? `It came from ${d.causes.join(', and ')}.` : 'Nobody in particular is to blame.');

const paper = (s: GameState, day: Day, title: string, text: string): void => { (s.headlines ??= []).push({ day, kind: 'divergence', title, text }); };

function openDecade(sim: Sim, f: FutureState, from: number): void {
  const s = sim.state;
  if (f.decade) {
    lay(s, f.decade.applied, -1);
    f.past.push({ from: f.decade.from, id: f.decade.id, causes: f.decade.causes });
    endFact(s, `future:${f.decade.from}`, dayFromYmd(from));
  }
  const chosen = chooseDecade(s, f.axes, from);
  const goesOn = f.past.at(-1)?.id === chosen.id;
  const def = decadeById(chosen.id);
  const at = sceneOf(sim);
  f.decade = { ...chosen, applied: lay(s, def.mods, 1) };
  const day = Math.min(s.day, dayFromYmd(from, 1, 2));
  paper(s, day, def.headline(at), def.text(at));
  remember(s, { ref: `future:${from}`, kind: 'future', day, city: s.city, title: goesOn ? `${def.name}, for another ten years` : def.name, open: true, text: `${def.text(at)} ${causeLine(chosen)}` });
  log(sim, { kind: 'history', title: goesOn ? `${def.name}, for another ten years` : def.headline(at), text: `${goesOn ? 'Nothing has changed its mind.' : def.text(at)} ${causeLine(chosen)}`, eventId: `future_decade_${from}`, significance: 4 });
}

// ---------------------------------------------------------------------------------------------------------------------
// Who is in charge once the lists of real people run out

const TERM: Record<string, { first: number; every: number; month: number }> = {
  uk_prime_minister: { first: 2029, every: 5, month: 7 }, us_president: { first: 2029, every: 4, month: 1 }, de_chancellor: { first: 2029, every: 4, month: 5 },
  london_mayor: { first: 2028, every: 4, month: 5 }, nyc_mayor: { first: 2030, every: 4, month: 1 }, berlin_mayor: { first: 2026, every: 5, month: 11 },
};
function elections(sim: Sim, f: FutureState, year: number): void {
  const s = sim.state;
  for (const [i, leader] of [countryProfile(s.country).leader, cityProfile(s.city).leader].entries()) {
    const term = leader && TERM[leader.office];
    if (!leader || !term || year < term.first) continue;
    const rng = roll(s, `vote:${leader.office}:${year}`);
    const known = f.leaders.filter((x) => x.office === leader.office).at(-1);
    const due = (year - term.first) % term.every === 0 || !known;
    if (!due) continue;
    const day = dayFromYmd(year, term.month, 6);
    const parties = [...new Set(sim.content.offices.find((p) => p.office === leader.office)?.holders.slice(-8).map((h) => h.party) ?? ['Independent'])];
    const old = known?.party ?? holderOn(sim.content.offices, leader.office, isoFromDay(day - 1))?.party;
    // Most governments get a second go. An angry country throws them out.
    const again = known && known.from > day - 9 * 366 && rng.chance(f.axes.order > 45 ? 0.5 : 0.25);
    if (again) continue;
    const others = parties.filter((p) => p !== old);
    const party = others.length && rng.chance(0.62) ? rng.pick(others) : old ?? parties[0]!;
    const sex = rng.chance(0.5) ? 'female' as const : 'male' as const;
    const last = randomSurname(s.region, rng);
    const name = `${givenName(s.region, sex, year - rng.int(44, 62), rng, last)} ${last}`;
    if (known) known.to = day;
    const next: FutureLeader = { office: leader.office, name, party, from: day };
    f.leaders.push(next);
    const mine = s.player.office?.office === leader.office || (i === 0 && s.politics?.regime);
    if (day <= s.day && !mine) paper(s, day, `${name} is ${leader.title}`, `${party} ${party === old ? 'hold on' : 'are back in'}. ${name} promises change, in a voice that suggests a moderate amount.`);
    remember(s, { ref: `leader:${leader.office}:${year}`, kind: 'leader', day, ...(i ? { city: s.city } : {}), title: `${name}, ${leader.title}`, text: `${party}, from ${year}.` });
  }
}

/** Who holds an office on a day: the record while it lasts, then whoever this world elected. */
export function leaderAt(sim: Pick<Sim, 'state' | 'content'>, office: string, day: Day): OfficeHolder | undefined {
  const made = sim.state.universe?.future?.leaders.filter((l) => l.office === office && l.from <= day).at(-1);
  if (made && (made.to === undefined || made.to > day)) return { name: made.name, party: made.party, from: isoFromDay(made.from) } as OfficeHolder;
  return holderOn(sim.content.offices, office, isoFromDay(day));
}

// ---------------------------------------------------------------------------------------------------------------------
// The clock

const fresh = (): FutureState => ({ year: LAST_KNOWN_YEAR, axes: { ...START }, past: [], leaders: [], used: [] });

/** Bring the future up to a year without anybody living it (the gap between two lives). */
export function advanceFuture(sim: Sim, to: number): number[] {
  if (to <= LAST_KNOWN_YEAR) return [];
  const f = (universeOf(sim.state).future ??= fresh());
  const lived: number[] = [];
  while (f.year < to) {
    f.year++;
    f.axes = driftAxes(sim.state, f.axes, f.year);
    if (f.year % 10 === 0) openDecade(sim, f, f.year);
    elections(sim, f, f.year);
    oldFirms(sim.state, f.year);
    lived.push(f.year);
  }
  return lived;
}

/** Firms started in earlier lives carry on without them, until one year they do not. */
function oldFirms(s: GameState, year: number): void {
  const mine = new Set((s.business?.companies ?? []).map((c) => firmRef(s, c.id)));
  for (const f of s.universe?.facts ?? []) {
    if (f.kind !== 'business' || !f.open || mine.has(f.ref)) continue;
    if (!roll(s, `firm:${f.ref}:${f.day}:${year}`).chance(0.035)) continue;
    f.text = `${f.text.split(/(?<=\.) /)[0]} It shut in ${year}, and the sign stayed up a good while longer.`;
    endFact(s, f.ref, Math.min(s.day, dayFromYmd(year, 3, 1)));
  }
}

const FUTURE_CARD = 'future_';
/** Each birthday after 2026: the years that have passed, and something that happened in this one. */
export function tickFuture(sim: Sim): Card[] {
  const s = sim.state;
  const year = yearOfDay(s.day);
  if (!advanceFuture(sim, year).length) return [];
  const f = s.universe!.future!;
  // The first years after the record have no decade of their own yet: they are quiet, or they lean somewhere.
  const def = decadeById(f.decade?.id ?? 'ordinary');
  const key = (h: Happening) => `${f.decade?.from ?? 2020}:${def.id}:${h.id}`;
  const rng = roll(s, `happening:${lifeKey(s.player)}:${year}`);
  const open = def.happenings.filter((h) => !f.used.includes(key(h)) && (!h.needs || h.needs(sim)) && !f.used.some((u) => u.endsWith(`:${def.id}:${h.id}`) && year - Number(u.split(':')[0]) < 25));
  if (!open.length || !rng.chance(0.62)) return [];
  // The ones that are about you come before the ones you only read about.
  const h = open.find((x) => x.choices && x.needs && rng.chance(0.5)) ?? rng.pick(open);
  f.used.push(key(h));
  const at = sceneOf(sim);
  if (!h.choices || playerAge(sim) < 12) {
    paper(s, s.day, h.title, h.text(at));
    log(sim, { kind: 'history', title: h.title, text: h.text(at), eventId: `${FUTURE_CARD}${def.id}:${h.id}`, significance: 2 });
    return [];
  }
  const card = systemCard(sim, 'future', {
    title: h.title, body: h.text(at), category: 'world', interrupt: 'history', significance: 3,
    choices: h.choices.map((c): CardChoice => ({ id: c.id, label: c.label, hint: `${c.hint}${priceHint(sim, c.pay)}` })),
  });
  card.eventId = `${FUTURE_CARD}${def.id}:${h.id}`;
  return [card];
}

const weeks = (sim: Sim, n: number) => multiply(sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day), n);
const priceHint = (sim: Sim, pay: number | undefined): string => (pay !== undefined && pay <= -1 ? ` About ${formatMoney(weeks(sim, -pay), { date: sim.state.day })}.` : '');

export function resolveFuture(sim: Sim, card: Card, choiceId: string): string | undefined {
  if (!card.eventId.startsWith(FUTURE_CARD)) return undefined;
  const [decade, id] = card.eventId.slice(FUTURE_CARD.length).split(':');
  const c = DECADES.find((d) => d.id === decade)?.happenings.find((h) => h.id === id)?.choices?.find((x) => x.id === choiceId);
  if (!c) return undefined;
  const s = sim.state;
  const p = s.player;
  if (c.pay) addMoney(sim, c.pay < 0 ? neg(weeks(sim, -c.pay)) : weeks(sim, c.pay));
  p.happiness = clamp(p.happiness + (c.happy ?? 0), 0, 100);
  p.stress = clamp(p.stress + (c.stress ?? 0), 0, 100);
  p.health = clamp(p.health + (c.health ?? 0), 1, 100);
  const f = s.universe?.future;
  if (f && c.push) f.axes[c.push[0]] = clamp(f.axes[c.push[0]] + c.push[1], 0, 100);
  if (c.loseJob && p.job) {
    const was = careerById(p.job.careerId)?.titles[p.job.level] ?? 'worker';
    closeEmployment(sim, 'laid_off');
    p.job = undefined;
    log(sim, { kind: 'milestone', title: 'Your job went to a machine', text: `You were a ${was.toLowerCase()}. It is not a thing people are, much, any more.`.replace(/\ba ([aeiou])/g, 'an $1'), significance: 4 });
  }
  if (c.flag && !p.flags.includes(c.flag)) p.flags.push(c.flag);
  log(sim, { kind: 'milestone', title: card.title, text: c.result, eventId: card.eventId, significance: 3 });
  return c.result;
}

/** What the street should look like, for whoever is drawing it. Nothing before 2030. */
export interface StreetMood { cameras: boolean; water: boolean; reeds: boolean; machines: boolean; boarded: boolean; soldiers: boolean; tidy: boolean }
export function streetMood(state: Pick<GameState, 'universe'>): StreetMood {
  const id = state.universe?.future?.decade?.id;
  return { cameras: id === 'watched', water: id === 'flooded', reeds: id === 'rebuilt', machines: id === 'boom' || id === 'idle', boarded: id === 'angry' || id === 'idle', soldiers: id === 'wartime', tidy: id === 'fair' || id === 'rebuilt' || id === 'boom' };
}
