/**
 * The royal family as people. The line of succession is worked out from living relatives, so a throne changes hands
 * only when somebody dies, abdicates or is removed. Also here: the monthly engagement, the monarch's permission to
 * marry, stepping back from duties, and what the family pays.
 *
 * All rolls use the `royalty` stream.
 */
import { log } from '../engine/events';
import { addMoney, ageOf, birthDayForAge, clamp, createNpc, fullName, isAlive, playerAge, type Sim } from '../engine/sim';
import { pace, tooSoon, YEAR } from '../engine/pace';
import { multiply, type Money } from '../engine/money';
import { dayFromYmd, formatDate, type Day } from '../engine/calendar';
import type { CourtState, GameState, Npc, Person, RoyalKin, RoyaltyState } from '../engine/state';
import { byCountry } from '../world/countries';
import { feedFame } from './fameLayer';

export const UK_HOUSE = 'Ashcombe';
/** Children born after this day inherit in order of birth. Before it, a brother goes ahead of an older sister. */
const EQUAL_SUCCESSION = dayFromYmd(2011, 10, 28);
const CORONATION_WAIT = 270;

// ---------------------------------------------------------------------------------------------------------------------
// The family tree and the line

export function kinPerson(s: GameState, id: string | undefined): Person | undefined {
  if (!id) return undefined;
  return id === s.player.id ? s.player : s.npcs[id];
}

const living = (s: GameState, id: string | undefined): boolean => {
  const p = kinPerson(s, id);
  return Boolean(p && p.deathDay === undefined);
};

function kinOf(p: Person, parentId?: string): RoyalKin {
  return { id: p.id, ...(parentId ? { parentId } : {}), birthDay: p.birthDay, sex: p.sex, name: fullName(p) };
}

function elderFirst(a: RoyalKin, b: RoyalKin): number {
  if (a.sex !== b.sex) {
    const boy = a.sex === 'male' ? a : b;
    if (boy.birthDay <= EQUAL_SUCCESSION) return a.sex === 'male' ? -1 : 1;
  }
  return a.birthDay - b.birthDay;
}

/** Everybody living with a claim, nearest first, whoever reigns now left out. */
export function successionLine(s: GameState): string[] {
  const court = s.royalty?.court;
  if (!court) return [];
  const out: string[] = [];
  const walk = (parentId: string | undefined): void => {
    for (const k of court.kin.filter((x) => x.parentId === parentId).sort(elderFirst)) {
      if (living(s, k.id) && k.id !== court.monarchId && !court.out.includes(k.id)) out.push(k.id);
      walk(k.id);
    }
  };
  walk(undefined);
  return out;
}

/** What this relative is to the player, in family words. */
export function relationWord(s: GameState, id: string): string {
  if (id === s.player.id) return 'you';
  const p = kinPerson(s, id);
  const npc = s.npcs[id];
  const f = p?.sex === 'female';
  if (npc?.bond === 'spouse') return f ? 'your wife' : 'your husband';
  switch (npc?.relation) {
    case 'mother': return 'your mother';
    case 'father': return 'your father';
    case 'sibling': return f ? 'your sister' : 'your brother';
    case 'grandparent': return f ? 'your grandmother' : 'your grandfather';
    case 'child': return f ? 'your daughter' : 'your son';
    case 'grandchild': return f ? 'your granddaughter' : 'your grandson';
    default:
  }
  const kin = s.royalty?.court?.kin ?? [];
  const at = (x: string | undefined) => kin.find((k) => k.id === x);
  const spouse = Object.values(s.npcs).find((n) => n.bond === 'spouse');
  const me = at(s.player.id);
  const them = at(id);
  if (!me) return spouse && at(spouse.id) && them ? `${spouse.firstName}’s ${at(spouse.id)?.parentId === id ? (f ? 'mother' : 'father') : them.parentId === at(spouse.id)?.parentId ? (f ? 'sister' : 'brother') : 'relative'}` : 'a relative';
  const mum = at(me.parentId);
  if (mum?.parentId === id) return f ? 'your grandmother' : 'your grandfather';
  if (them?.parentId && at(them.parentId)?.parentId === me.parentId && me.parentId) return f ? 'your niece' : 'your nephew';
  if (mum && them?.parentId && them.parentId === mum.parentId) return f ? 'your aunt' : 'your uncle';
  return 'your cousin';
}

function add(court: CourtState, p: Person, parentId?: string): void {
  if (!court.kin.some((k) => k.id === p.id)) court.kin.push(kinOf(p, parentId));
}

/** Bring the tree up to date with children born since. Needs no rolls, so it can also run when an heir takes over. */
export function syncKin(s: GameState): void {
  const court = s.royalty?.court;
  if (!court) return;
  const me = court.kin.some((k) => k.id === s.player.id);
  const spouse = Object.values(s.npcs).find((n) => court.kin.some((k) => k.id === n.id) && n.bond === 'spouse');
  const through = me ? s.player.id : spouse?.id;
  for (const n of Object.values(s.npcs)) {
    if (n.relation === 'child' && through) add(court, n, through);
  }
  for (const m of s.legacy) {
    const n = s.npcs[m.id];
    if (n && m.parentId && ['child', 'grandchild', 'great_grandchild', 'descendant'].includes(m.relation) && court.kin.some((k) => k.id === m.parentId)) add(court, n, m.parentId);
  }
}

/** Copy what the tree says into the fields events and other pages read. */
export function syncLine(s: GameState): void {
  const r = s.royalty;
  if (!r?.court) return;
  const ids = successionLine(s);
  r.line = ids.slice(0, 12).map((id, i) => ({ id, name: id === s.player.id ? fullName(s.player) : fullName(kinPerson(s, id)!), relation: relationWord(s, id), rank: i + 1 }));
  const mine = ids.indexOf(s.player.id);
  r.successionRank = mine < 0 ? undefined : mine + 1;
  r.disinherited = r.court.out.includes(s.player.id);
  if (r.court.monarchId === s.player.id) r.rank = 'monarch';
  else if (r.marriedIn) r.rank = 'consort';
  else r.rank = mine < 0 ? 'royal' : 'heir';
  r.title = playerTitle(s);
}

export function sovereignWord(p: Person): string {
  return p.sex === 'female' ? 'Queen' : 'King';
}

/** "the Queen" by name, for sentences. */
export function monarchName(s: GameState): string {
  const p = kinPerson(s, s.royalty?.court?.monarchId);
  return p ? `${sovereignWord(p)} ${p.firstName}` : 'the crown';
}

function playerTitle(s: GameState): string {
  const r = s.royalty!;
  const court = r.court!;
  const f = s.player.sex === 'female';
  if (court.monarchId === s.player.id) return sovereignWord(s.player);
  if (r.abdicatedDay !== undefined) return `Former ${sovereignWord(s.player)}`;
  if (r.marriedIn) {
    const spouse = Object.values(s.npcs).find((n) => n.bond === 'spouse');
    if (spouse && spouse.id === court.monarchId) return f ? 'Queen' : 'Prince';
    return f ? 'Princess' : 'Prince';
  }
  const parent = court.kin.find((k) => k.id === s.player.id)?.parentId;
  const grand = court.kin.find((k) => k.id === parent)?.parentId;
  const near = [parent, grand].some((id) => id && court.reigned.includes(id));
  return near ? (f ? 'Princess' : 'Prince') : f ? 'Lady' : 'Lord';
}

// ---------------------------------------------------------------------------------------------------------------------
// Founding a court

function relative(sim: Sim, house: string, birthDay: Day, occupation?: string, parents?: readonly Person[]): Npc {
  return createNpc(sim, sim.rng.royalty, {
    birthDay, surname: house, bond: 'family', context: 'family', relationship: sim.rng.royalty.int(10, 40),
    ...(parents ? { parents } : {}), ...(occupation ? { occupation } : {}),
  });
}

const emptyCourt = (): CourtState => ({ kin: [], reigned: [], out: [], papers: [] });

function crownFirst(sim: Sim, court: CourtState, id: string): void {
  court.monarchId = id;
  court.reigned.push(id);
  const npc = sim.state.npcs[id];
  if (npc) npc.occupation = 'monarch';
}

/**
 * Build the family round somebody who already has a place in it: a parent who reigns, a brother or sister of theirs
 * with children, and everyone the player already calls family.
 */
export function foundCourt(sim: Sim): void {
  const s = sim.state;
  const r = s.royalty;
  if (!r?.active || r.court) return;
  const court = (r.court = emptyCourt());
  const rng = sim.rng.royalty;
  if (r.marriedIn) {
    const spouse = Object.values(s.npcs).find((n) => n.bond === 'spouse') ?? Object.values(s.npcs).find((n) => n.socialStatus === 'royalty');
    if (spouse) houseAround(sim, court, spouse, r.house);
  } else if (r.powers === 'ruling' && r.rank === 'monarch') {
    court.selfMade = true;
    add(court, s.player);
    crownFirst(sim, court, s.player.id);
  } else {
    const parent = Object.values(s.npcs).find((n) => n.relation === 'father') ?? Object.values(s.npcs).find((n) => n.relation === 'mother');
    if (parent) {
      for (const n of Object.values(s.npcs)) if (n.id === parent.id || n.relation === 'sibling') n.surname = r.house;
      parent.occupation = 'working royal';
      const old = Object.values(s.npcs).find((n) => n.relation === 'grandparent' && isAlive(n));
      if (old && r.rank !== 'monarch') {
        old.surname = r.house;
        old.birthDay = parent.birthDay - rng.int(22 * 365, 31 * 365);
      }
      houseAround(sim, court, parent, r.house, old);
      for (const n of Object.values(s.npcs)) if (n.relation === 'sibling') add(court, n, parent.id);
      add(court, s.player, parent.id);
      if (r.rank === 'monarch') {
        if (court.monarchId) court.out.push(court.monarchId);
        crownFirst(sim, court, s.player.id);
      } else if (!court.monarchId) crownFirst(sim, court, successionLine(s)[0] ?? s.player.id);
    }
  }
  syncKin(s);
  syncLine(s);
}

function houseAround(sim: Sim, court: CourtState, anchor: Npc, house: string, elder?: Npc): void {
  const s = sim.state;
  const rng = sim.rng.royalty;
  const age = ageOf(anchor, s.day);
  // Somebody reigns. Usually the anchor's parent; if they would be past ninety, the crown has already come down.
  const gap = rng.int(22, 31);
  let rootId = 'house_founder';
  if (elder) {
    add(court, elder);
    rootId = elder.id;
    crownFirst(sim, court, elder.id);
  } else if (age + gap <= 90) {
    const monarch = relative(sim, house, birthDayForAge(sim, rng, age + gap), 'monarch');
    add(court, monarch);
    rootId = monarch.id;
    crownFirst(sim, court, monarch.id);
  } else {
    court.kin.push({ id: rootId, birthDay: anchor.birthDay - gap * 365, sex: 'male', name: `The late King` });
    court.reigned.push(rootId);
  }
  add(court, anchor, rootId);
  const root = kinPerson(s, rootId);
  // One or two brothers and sisters of the anchor, sometimes older, sometimes with children of their own.
  for (let i = 0, n = rng.int(1, 2); i < n; i++) {
    const old = clamp(age + rng.int(-7, 6), 1, age + gap - 18);
    const sib = relative(sim, house, birthDayForAge(sim, rng, old), old >= 21 ? 'working royal' : undefined, root ? [root] : undefined);
    add(court, sib, rootId);
    if (old >= 27) for (let c = 0, k = rng.int(0, 2); c < k; c++) {
      const child = relative(sim, house, birthDayForAge(sim, rng, rng.int(0, old - 24)), undefined, [sib]);
      add(court, child, sib.id);
    }
  }
  if (!court.monarchId) {
    const first = successionLine(s)[0] ?? anchor.id;
    crownFirst(sim, court, first);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The crown changes hands

export function paper(sim: Sim, text: string): void {
  const court = sim.state.royalty?.court;
  if (!court) return;
  court.papers = [{ day: sim.state.day, text }, ...court.papers].slice(0, 6);
}

/** Someone takes the throne: the next in line, unless an id is given. False when nobody is left to take it. */
export function accede(sim: Sim, how: 'death' | 'abdication' | 'removed'): boolean {
  const s = sim.state;
  const r = s.royalty;
  const court = r?.court;
  if (!r || !court) return false;
  const before = kinPerson(s, court.monarchId);
  let next = successionLine(s)[0];
  if (!next && !court.selfMade) {
    // A house this old always has a cousin somewhere.
    const cousin = relative(sim, r.house, birthDayForAge(sim, sim.rng.royalty, sim.rng.royalty.int(28, 55)), 'working royal');
    add(court, cousin);
    next = cousin.id;
  }
  if (!next) {
    r.active = false;
    log(sim, { kind: 'milestone', title: 'The end of the house', text: 'There is nobody left to wear it. The crown goes into a glass case and the country gets on with its week.', significance: 5, eventId: 'royal_end' });
    return false;
  }
  crownFirst(sim, court, next);
  court.coronationDue = s.day + CORONATION_WAIT + sim.rng.royalty.int(0, 60);
  const mine = next === s.player.id;
  const heir = kinPerson(s, next)!;
  const title = `${sovereignWord(heir)} ${heir.firstName}`;
  const what = !before ? 'The throne is empty.' : how === 'death' ? `${sovereignWord(before)} ${before.firstName} has died.` : how === 'abdication' ? `${sovereignWord(before)} ${before.firstName} has given up the throne.` : `${sovereignWord(before)} ${before.firstName} has been removed.`;
  if (mine) {
    r.publicApproval = clamp(r.publicApproval + 5, 0, 100);
    court.steppedBack = undefined;
    court.consent = undefined;
    r.regency = undefined;
    if (playerAge(sim) < 18) {
      const regent = successionLine(s).map((id) => kinPerson(s, id)!).find((p) => ageOf(p, s.day) >= 21);
      r.regency = { untilDay: s.player.birthDay + Math.ceil(18 * 365.25), regent: regent ? fullName(regent) : 'a council' };
    }
  }
  syncLine(s);
  const text = mine
    ? `${what} You are ${title} from this moment; nobody asks. ${r.regency ? `${r.regency.regent} will act for you until you are eighteen. ` : ''}The coronation is set for ${formatDate(court.coronationDue, s.region)}.`
    : `${what} ${fullName(heir)}, ${relationWord(s, next)}, is now ${title}.${r.successionRank ? (r.successionRank === 1 ? ' You are next.' : ` You are number ${r.successionRank} in line.`) : ''}`;
  (s.headlines ??= []).push({ day: s.day, kind: 'divergence', title: mine ? `Long live the ${sovereignWord(heir)}` : title, text });
  log(sim, { kind: 'milestone', title: mine ? 'The crown comes to you' : 'A new reign', text, significance: mine ? 5 : 4, eventId: 'royal_accession' });
  paper(sim, `${what} ${title} succeeds.`);
  if (mine) feedFame(sim, { tag: 'royal_event', title: `${title} succeeds to the throne`, scale: 2 });
  return true;
}

/** Take somebody out of the line, or off the throne. */
export function putOut(sim: Sim, id: string): void {
  const court = sim.state.royalty?.court;
  if (!court) return;
  if (!court.out.includes(id)) court.out.push(id);
  syncLine(sim.state);
}

// ---------------------------------------------------------------------------------------------------------------------
// Working life: engagements, pay, stepping back

/** A full-time member of the family: has engagements, is paid for them, and cannot also have an ordinary job. */
export function worksForTheCrown(s: GameState): boolean {
  const r = s.royalty;
  return Boolean(r?.active && r.court && r.court.steppedBack === undefined && r.abdicatedDay === undefined);
}

export function royalJobBlocker(s: GameState): string | undefined {
  return worksForTheCrown(s) ? 'Working members of the royal family do not take other jobs. You can step back from duties on the Crown page.' : undefined;
}

const CAUSES = {
  UK: [
    ['Open a children’s ward', 'Leeds'], ['Meet lifeboat crews', 'Whitby'], ['Visit a school for the deaf', 'Exeter'], ['Launch a ferry', 'Greenock'],
    ['Plant a tree in a new park', 'Milton Keynes'], ['Open a miners’ welfare hall', 'Barnsley'], ['Hand out prizes at a county show', 'Carmarthen'], ['Visit a hospice', 'Norwich'],
    ['See a flood defence finished', 'Carlisle'], ['Meet bus drivers at the depot', 'Peckham'], ['Open a library', 'Derry'], ['Watch a youth orchestra', 'Dundee'],
    ['Visit a food market', 'Leicester'], ['Lay a wreath at a memorial', 'Coventry'],
  ],
  US: [['Open a clinic', 'the Bronx'], ['Meet firefighters', 'Staten Island'], ['Visit a school', 'Newark'], ['Open a bridge', 'Albany'], ['Lay a wreath at a memorial', 'Brooklyn']],
  DE: [['Open a clinic', 'Neukölln'], ['Meet rail workers', 'Lichtenberg'], ['Visit a school', 'Potsdam'], ['Open a bridge', 'Spandau'], ['Lay a wreath at a memorial', 'Mitte']],
} as const;

const CHILD_CAUSES = [
  ['The first-day-of-term photograph', 'the school gate'], ['The family on the balcony', 'London'], ['The Christmas walk to church', 'the country house'],
  ['Presenting flowers', 'a flower show'], ['Watching the parade from a carriage', 'London'],
] as const;

export type EngagementWay = 'stay' | 'quick' | 'own' | 'skip' | 'smile' | 'hide' | 'face';
export const ENGAGEMENT_WAYS: readonly { id: EngagementWay; child: boolean; label: string; hint: string }[] = [
  { id: 'stay', child: false, label: 'Stay and talk to people', hint: 'A long day. The best sort of newspaper story is a dull, kind one.' },
  { id: 'quick', child: false, label: 'Do it and go', hint: 'Ribbon, plaque, car. Nobody minds and nobody remembers.' },
  { id: 'own', child: false, label: 'Say what you really think', hint: 'It could be the best thing you do this year, or the worst.' },
  { id: 'skip', child: false, label: 'Cry off with a cold', hint: 'You get the day. Someone in the crowd made a banner.' },
  { id: 'smile', child: true, label: 'Smile for the cameras', hint: 'Everyone says well done. Your face aches.' },
  { id: 'hide', child: true, label: 'Hide behind a grown-up', hint: 'They get one ear and a shoe.' },
  { id: 'face', child: true, label: 'Pull a face', hint: 'It will be on mugs by Friday.' },
];

function nextEngagement(sim: Sim): void {
  const s = sim.state;
  const r = s.royalty!;
  const court = r.court!;
  const child = playerAge(sim) < 18;
  const rng = sim.rng.royalty;
  // Children are kept out of it most months.
  if (playerAge(sim) < 4 || (child && !rng.chance(0.3))) { court.diary = undefined; return; }
  const pool = (child ? CHILD_CAUSES : CAUSES[r.country]).filter(([title]) => title !== court.diary?.title);
  const [title, place] = rng.pick(pool);
  court.diary = { id: `eng_${s.day}`, title, place, child };
}

export function doEngagement(sim: Sim, way: EngagementWay): { ok: boolean; text: string } {
  const s = sim.state;
  const r = s.royalty;
  const court = r?.court;
  const e = court?.diary;
  const def = ENGAGEMENT_WAYS.find((w) => w.id === way);
  if (!r || !court || !e || e.done || !def || def.child !== e.child) return { ok: false, text: 'There is nothing in the diary.' };
  const p = s.player;
  const boss = court.monarchId === p.id ? undefined : s.npcs[court.monarchId ?? ''];
  const like = (n: number) => { r.publicApproval = clamp(r.publicApproval + n, 0, 100); };
  const mood = (happy: number, stress: number) => { p.happiness = clamp(p.happiness + happy, 0, 100); p.stress = clamp(p.stress + stress, 0, 100); };
  const thinks = (n: number) => { if (boss) boss.relationship = clamp(boss.relationship + n, -100, 100); };
  let text: string;
  let story: string | undefined;
  switch (way) {
    case 'stay': like(2); mood(1, 4); thinks(2); r.legitimacy = clamp(r.legitimacy + 1, 0, 100);
      text = 'You run an hour and a half late and speak to everybody behind the barrier, including a dog.'; story = `${r.title} ${p.firstName} stays late in ${e.place}.`; break;
    case 'quick': like(0.5); mood(0, 1); text = 'A ribbon, a plaque, a building that smells of paint. You are home for tea.'; break;
    case 'own': {
      const good = sim.rng.royalty.chance(0.35 + p.attributes.charisma / 60);
      like(good ? 6 : -6); mood(good ? 4 : -3, 3); thinks(good ? -1 : -6);
      r.republicanPressure = clamp(r.republicanPressure + (good ? -3 : 4), 0, 100);
      if (!good) r.scandals = clamp(r.scandals + 3, 0, 99);
      text = good ? 'You leave the speech in your pocket and say four true sentences. The room goes quiet, and then it does not.' : 'You leave the speech in your pocket. By the car you already know which sentence they will print.';
      story = good ? `${p.firstName} drops the script in ${e.place}, and people like it.` : `Palace “clarifies” what ${p.firstName} said in ${e.place}.`;
      break;
    }
    case 'skip': like(-1.5); mood(2, -4); thinks(-3); text = 'You send your regrets and a signed photograph.'; story = `${p.firstName} misses ${e.place}. A cold, says the palace.`; break;
    case 'smile': like(1.5); mood(-1, 2); thinks(2); text = 'You smile until somebody says you can stop.'; story = `Young ${p.firstName} charms the cameras.`; break;
    case 'hide': like(0.5); mood(1, 0); text = 'You find the back of a coat and stay there.'; story = `Shy ${p.firstName} is spotted, nearly.`; break;
    default: like(2); mood(3, 0); thinks(-2); text = 'It is a very good face. A grown-up says your full name.'; story = `THAT face: ${p.firstName} steals the day.`; break;
  }
  e.done = text;
  if (story) paper(sim, story);
  log(sim, { kind: 'system', title: `${e.title}, ${e.place}`, text, significance: 2, eventId: 'royal_duty' });
  return { ok: true, text };
}

/** What the family pays in a year, after staff and travel. Nothing for children or anyone who has stepped back. */
export function royalAllowance(sim: Sim): Money | undefined {
  const s = sim.state;
  const r = s.royalty;
  if (!worksForTheCrown(s) || !r || playerAge(sim) < 18) return undefined;
  const times = r.rank === 'monarch' ? 12 : (r.successionRank ?? 99) <= 2 ? 6 : 3;
  return multiply(sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day), 52 * times);
}

export function stepBackBlocker(sim: Sim): string | undefined {
  const r = sim.state.royalty;
  if (!r?.court) return 'There is no royal life to step back from.';
  if (r.rank === 'monarch') return 'A monarch cannot step back. They can only abdicate.';
  if (playerAge(sim) < 18) return 'You can decide that when you are eighteen.';
  return undefined;
}

export function stepBack(sim: Sim): string {
  const why = stepBackBlocker(sim);
  if (why) return why;
  const s = sim.state;
  const r = s.royalty!;
  const court = r.court!;
  if (court.steppedBack !== undefined) return 'You already have.';
  court.steppedBack = s.day;
  court.diary = undefined;
  r.publicApproval = clamp(r.publicApproval - 4, 0, 100);
  s.player.stress = clamp(s.player.stress - 10, 0, 100);
  const boss = s.npcs[court.monarchId ?? ''];
  if (boss) boss.relationship = clamp(boss.relationship - 15, -100, 100);
  pace(sim, 'royal_return', YEAR);
  log(sim, { kind: 'milestone', title: 'Stepped back', text: 'You stop working for the family. No engagements, no allowance, and for the first time in your life, a job advert that applies to you.', significance: 4, eventId: 'royal_step_back' });
  paper(sim, `${s.player.firstName} steps back from royal duties.`);
  return 'It is done in four sentences on headed paper. You keep your place in the line and lose the car.';
}

export function returnToDuties(sim: Sim): string {
  const s = sim.state;
  const court = s.royalty?.court;
  if (!court || court.steppedBack === undefined) return 'You never left.';
  const soon = tooSoon(sim, 'royal_return', YEAR);
  if (soon) return soon;
  if (s.player.job) return 'You would have to leave your job first.';
  pace(sim, 'royal_return', YEAR);
  const boss = s.npcs[court.monarchId ?? ''];
  if (boss && boss.relationship < 0) return `${monarchName(s)} hears you out and says it is too soon.`;
  court.steppedBack = undefined;
  log(sim, { kind: 'milestone', title: 'Back to duties', text: 'Your name goes back in the diary, in pencil.', significance: 3, eventId: 'royal_return' });
  return 'The family has you back. The first engagement is a sewage works.';
}

// ---------------------------------------------------------------------------------------------------------------------
// Marriage

/** Why a wedding would need the monarch first (undefined = go ahead). */
export function royalMatchBlocker(sim: Sim, npcId: string): string | undefined {
  const s = sim.state;
  const r = s.royalty;
  if (!r?.active || !r.court || r.marriedIn || !r.successionRank) return undefined;
  if (r.court.consent?.npcId === npcId && r.court.consent.given) return undefined;
  return `You are in line to the throne, so ${monarchName(s)} has to agree first. Ask on the Crown page.`;
}

export function askConsent(sim: Sim, npcId: string): string {
  const s = sim.state;
  const court = s.royalty?.court;
  const npc = s.npcs[npcId];
  if (!court || !npc || !royalMatchBlocker(sim, npcId)) return 'You do not need anybody’s permission.';
  const soon = tooSoon(sim, `royal_consent_${npcId}`, YEAR);
  if (soon) return `${monarchName(s)} has given an answer. Ask again next year.`;
  pace(sim, `royal_consent_${npcId}`, YEAR);
  const boss = s.npcs[court.monarchId ?? ''];
  const given = sim.rng.royalty.chance(clamp(0.55 + (boss?.relationship ?? 0) / 200 - s.royalty!.scandals / 60, 0.1, 0.95));
  court.consent = { npcId, given };
  if (given) return `${monarchName(s)} asks two questions about ${npc.firstName}, both about dogs, and says yes.`;
  if (boss) boss.relationship = clamp(boss.relationship - 3, -100, 100);
  return `${monarchName(s)} looks out of the window for some time and says no. You can ask again in a year, or give up your place in the line.`;
}

export function renounce(sim: Sim): string {
  const s = sim.state;
  const r = s.royalty;
  if (!r?.court || !r.successionRank) return 'You have no place in the line to give up.';
  if (playerAge(sim) < 18) return 'You can decide that when you are eighteen.';
  putOut(sim, s.player.id);
  log(sim, { kind: 'milestone', title: 'Out of the line', text: 'You sign away your claim. Your children keep theirs. Nobody will ever need your death to be timely again.', significance: 5, eventId: 'royal_renounce' });
  paper(sim, `${s.player.firstName} gives up a place in the succession.`);
  return 'Three signatures and a witness. You are still family. You are no longer next.';
}

// ---------------------------------------------------------------------------------------------------------------------
// Time

/** Each month at court. */
export function courtMonthly(sim: Sim): void {
  const s = sim.state;
  const r = s.royalty;
  if (!r?.active) return;
  if (!r.court) foundCourt(sim);
  const court = r.court;
  if (!court) return;
  syncKin(s);
  if (r.marriedIn) {
    const spouse = Object.values(s.npcs).find((n) => court.kin.some((k) => k.id === n.id) && n.bond === 'spouse');
    if (!spouse) {
      r.active = false;
      log(sim, { kind: 'milestone', title: 'Out of the house', text: 'The marriage is over, and with it the title, the diary and the man who carried the umbrella.', significance: 4, eventId: 'royal_out' });
      return;
    }
  }
  if (!living(s, court.monarchId)) accede(sim, 'death');
  if (!r.active) return;
  if (court.coronationDue !== undefined && s.day >= court.coronationDue) {
    court.coronationDue = undefined;
    r.legitimacy = clamp(r.legitimacy + 6, 0, 100);
    if (court.monarchId === s.player.id) {
      r.coronationDay = s.day;
      log(sim, { kind: 'milestone', title: 'Coronation', text: 'The oath, the anthem and the weight of a very old object. It is heavier than it looks, and it looks heavy.', significance: 5, eventId: 'royal_coronation' });
      feedFame(sim, { tag: 'royal_event', title: `The coronation of ${monarchName(s)}`, scale: 2 });
    } else {
      log(sim, { kind: 'system', title: 'Coronation', text: `${monarchName(s)} is crowned. You have a good seat and a terrible chair.`, significance: 3, eventId: 'royal_coronation' });
    }
    paper(sim, `${monarchName(s)} is crowned.`);
  }
  if (worksForTheCrown(s)) nextEngagement(sim);
  const year = royalAllowance(sim);
  if (year) addMoney(sim, multiply(year, 1 / 12));
  if (playerAge(sim) < 12 && !r.marriedIn && !court.nannyId) {
    const nanny = createNpc(sim, sim.rng.royalty, { sex: 'female', birthDay: birthDayForAge(sim, sim.rng.royalty, sim.rng.royalty.int(28, 58)), bond: 'friend', context: 'family', relationship: 55, occupation: 'nanny' });
    court.nannyId = nanny.id;
  }
  syncLine(s);
}

/** Once a year the wider family grows. */
export function courtYearly(sim: Sim): void {
  const s = sim.state;
  const r = s.royalty;
  const court = r?.court;
  if (!r?.active || !court || court.selfMade) return;
  const cap = court.kin.filter((k) => living(s, k.id)).length;
  if (cap >= 16) return;
  for (const k of [...court.kin]) {
    if (k.id === s.player.id || !living(s, k.id)) continue;
    const p = s.npcs[k.id]!;
    if (p.relation === 'child' || p.relation === 'grandchild' || p.bond === 'spouse') continue;
    const age = ageOf(p, s.day);
    if (age < 25 || age > 38 || court.kin.filter((x) => x.parentId === k.id).length >= 2 || !sim.rng.royalty.chance(0.1)) continue;
    const baby = relative(sim, r.house, s.day - sim.rng.royalty.int(0, 300), undefined, [p]);
    add(court, baby, k.id);
    log(sim, { kind: 'system', title: 'A royal baby', text: `${p.firstName}, ${relationWord(s, k.id)}, has a ${baby.sex === 'female' ? 'girl' : 'boy'}: ${baby.firstName}.`, significance: 2, npcIds: [baby.id], eventId: 'royal_baby' });
    break;
  }
  syncLine(s);
}

/** The family carries on when a new generation takes over the save. Called before the heir becomes the player. */
export function handOverCourt(next: GameState, heirId: string): void {
  const r = next.royalty;
  if (!r?.active || !r.court) return;
  syncKin(next);
  if (!r.court.kin.some((k) => k.id === heirId)) { r.active = false; return; }
  Object.assign(r, { marriedIn: false, regency: undefined, autocracy: undefined, abdicatedDay: undefined, scandals: 0, rank: 'heir', powers: 'ceremonial' } satisfies Partial<RoyaltyState>);
  r.court.consent = undefined;
  r.court.steppedBack = undefined;
  r.court.nannyId = undefined;
  r.court.diary = undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// Words for the page

export function monarchHealthWord(p: Person, day: Day): string {
  const age = ageOf(p, day);
  if (p.health < 25) return 'very ill';
  if (p.health < 45) return age >= 70 ? 'frail, and seen less each year' : 'not well';
  if (age >= 80) return 'old, but still opening the post';
  return p.health < 65 ? 'tired' : 'in good health';
}

export function publicMood(r: RoyaltyState, s: GameState): string {
  const who = r.publicApproval >= 70 ? 'People like you. Strangers wave as if they know you.' : r.publicApproval >= 50 ? 'People mostly like you, when they think of you.' : r.publicApproval >= 30 ? 'The public has gone cool on you.' : 'You are not popular. The boos have started to carry.';
  const crown = r.republicanPressure >= 65 ? byCountry(s.country, { UK: 'There are marches against the monarchy most weekends.', US: 'There are marches against the throne most weekends.', DE: 'There are marches against the throne most weekends.' })
    : r.republicanPressure >= 40 ? 'Columnists ask, in public, what the family is for.' : 'Nobody serious is asking to get rid of the crown.';
  return `${who} ${crown}`;
}
