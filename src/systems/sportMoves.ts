/**
 * Moving on in rugby union, handball, basketball and boxing. Each sport moves people its own way:
 *
 * - Rugby (paid since 26 August 1995) and handball: a rumour, an approach, terms, a medical, a signing. No fee is quoted.
 * - Basketball: teams trade players, wanted or not. When the contract is up, free agency.
 * - Boxing: a professional belongs to a promoter, and promoters differ.
 * - Anybody unpaid moves by invitation, for the standard and the company.
 *
 * One card at a time. Pure: rolls come from the sport's own keyed stream, so nothing here shifts another roll.
 */
import { yearOfDay, type Day } from '../engine/calendar';
import { systemCard } from '../engine/events';
import { formatMoney, multiply, type Money } from '../engine/money';
import { YEAR, pace, tooSoon } from '../engine/pace';
import type { RandomStream } from '../engine/rng';
import { addMoney, birthDayForAge, clamp, createNpc, type Sim } from '../engine/sim';
import type { Card, CardChoice } from '../engine/state';
import type { SportCareerState } from '../contracts/sport';
import { AGENTS, personName, round } from './footballTransfers';
import { FOOTBALL_RULES } from './footballCountries';
import type { AgentKind } from './footballTypes';
import { averageSkill, clubNames, proWage, pushEvent, rngFor, type SportId } from './sportCareer';

export interface SportMove { day: Day; from: string; to: string; how: 'move' | 'trade' | 'free agent' | 'promoter' | 'invitation' }

export interface SportMarket {
  agent?: { npcId: string; kind: AgentKind; cutBp: number };
  /** Has asked to go. */
  wantsOut?: boolean;
  story?: { stage: 'rumour' | 'approach' | 'terms' | 'medical'; to: string; day: Day; pushing: boolean; wage?: Money; years?: number };
  /** The free-agency card for the contract that ended has been dealt. */
  freeDay?: Day;
  lastMoveDay?: Day;
  history: SportMove[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Clubs and promoters are not all alike

type Standing = 'top' | 'middle' | 'bottom';
/** Fixed by where a club sits in its list, so a club is the same club all game. */
export function standing(sportId: string, club: string | undefined): Standing {
  const i = (clubNames[sportId as SportId] ?? []).indexOf(club ?? '');
  return i < 0 ? 'middle' : (['top', 'middle', 'bottom'] as const)[i % 3]!;
}
const STANDINGS: Record<Standing, { word: string; win: number; wage: number }> = {
  top: { word: 'chasing titles', win: 0.05, wage: 0.94 },
  middle: { word: 'in the middle of the table', win: 0, wage: 1 },
  bottom: { word: 'rebuilding, and paying for it', win: -0.05, wage: 1.14 },
};
export const clubEdge = (c: SportCareerState): number => (TEAM.has(c.sportId) ? STANDINGS[standing(c.sportId, c.clubs[0]?.name)].win : 0);
const TEAM: ReadonlySet<string> = new Set(['rugby_union', 'handball', 'basketball']);

export const PROMOTERS: Readonly<Record<string, { line: string; purse: number; win: number }>> = {
  'Marlow & Pike Promotions': { line: 'Fair purses, fair fights, paid on the Friday.', purse: 1, win: 0 },
  'Northstar Ring Promotions': { line: 'Big halls, big purses, and opponents nobody else will take.', purse: 1.35, win: -0.07 },
  'Gannet Street Boxing': { line: 'Small halls and careful matches. They have never lost a boxer, or made one rich.', purse: 0.8, win: 0.06 },
};
export const promoterOf = (c: SportCareerState) => (c.discipline?.kind === 'boxing' && c.discipline.phase === 'professional' ? PROMOTERS[c.discipline.promoterName ?? ''] : undefined);

// ---------------------------------------------------------------------------------------------------------------------
// State, people, money

export const marketOf = (sim: Sim): SportMarket => (sim.state.sportMarket ??= { history: [] });
const moveRng = (sim: Sim, c: SportCareerState, what: string): RandomStream => rngFor(sim, c.sportId, `market:${what}:${sim.state.day}`);
const pay = (sim: Sim, m: Money) => formatMoney(m, { date: sim.state.day });
const paidTeam = (c: SportCareerState): boolean => TEAM.has(c.sportId) && c.career?.stage === 'professional' && Boolean(c.contract);

function agentOf(sim: Sim, c: SportCareerState): SportMarket['agent'] {
  const m = marketOf(sim);
  if (m.agent || !paidTeam(c) || yearOfDay(sim.state.day) < FOOTBALL_RULES[sim.state.country].agentsFrom) return m.agent;
  const rng = moveRng(sim, c, 'agent');
  const kind = rng.pick(Object.keys(AGENTS) as AgentKind[]);
  const npc = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(32, 58)), context: 'work', relationship: 15, occupation: 'sports agent' });
  c.agentNpcId = npc.id;
  return (m.agent = { npcId: npc.id, kind, cutBp: AGENTS[kind].cutBp });
}
const agentName = (sim: Sim): string | undefined => personName(sim.state.npcs[marketOf(sim).agent?.npcId ?? '']);

const offerWage = (sim: Sim, c: SportCareerState, club: string): Money =>
  round(sim, multiply(proWage(sim, c), STANDINGS[standing(c.sportId, club)].wage * (marketOf(sim).agent ? AGENTS[marketOf(sim).agent!.kind].wage : 1)));

/** Clubs other than this one, shuffled, a different standing first where there is one. */
function suitors(c: SportCareerState, rng: RandomStream, count: number): string[] {
  const pool = clubNames[c.sportId as SportId].filter((n) => n !== c.clubs[0]?.name);
  const out: string[] = [];
  while (out.length < count && pool.length) {
    const seen = new Set(out.map((n) => standing(c.sportId, n)));
    const fresh = pool.filter((n) => !seen.has(standing(c.sportId, n)));
    const next = rng.pick(fresh.length ? fresh : pool);
    out.push(next);
    pool.splice(pool.indexOf(next), 1);
  }
  return out;
}

function record(sim: Sim, to: string, from: string, how: SportMove['how']): void {
  const m = marketOf(sim);
  m.history.push({ day: sim.state.day, from, to, how });
  if (m.history.length > 20) m.history.shift();
  m.lastMoveDay = sim.state.day;
  m.story = undefined;
  m.wantsOut = undefined;
}

/** Pull on the other shirt. */
function moveTo(sim: Sim, c: SportCareerState, to: string, how: SportMove['how'], terms?: { wage: Money; years: number }): string {
  const club = c.clubs[0]!;
  const from = club.name;
  club.name = to;
  club.id = `${c.sportId}_${to.toLowerCase().replace(/[^a-z]+/g, '_')}`;
  if (terms) {
    c.contract = { clubId: club.id, role: 'first_team', weeklyWage: terms.wage, fromDay: sim.state.day, untilDay: sim.state.day + 365 * terms.years };
    addMoney(sim, multiply(terms.wage, 4 * (1 - (marketOf(sim).agent?.cutBp ?? 0) / 10_000)));
  } else if (c.contract) c.contract = { ...c.contract, clubId: club.id };
  const d = c.discipline;
  if (d?.kind === 'rugby_union' || d?.kind === 'handball') d.clubMoves++;
  if (d?.kind === 'basketball') { if (how === 'trade') d.trades++; else d.freeAgencyMoves++; }
  record(sim, to, from, how);
  const line = how === 'trade' ? `Traded from ${from} to ${to}.` : how === 'free agent' ? `Left ${from} and signed for ${to}.` : `Moved from ${from} to ${to}.`;
  pushEvent(c, sim.state.day, 'transfer', line);
  return line;
}

// ---------------------------------------------------------------------------------------------------------------------
// Cards

const card = (sim: Sim, id: string, title: string, body: string, choices: CardChoice[]): Card =>
  systemCard(sim, id, { title, body, category: 'career', interrupt: 'people', choices, significance: 3 });

const about = (c: SportCareerState, club: string) => `${STANDINGS[standing(c.sportId, club)].word.replace(/^./, (x) => x.toUpperCase())}.`;

function rumourCard(sim: Sim, c: SportCareerState, to: string): Card {
  const who = agentName(sim);
  return card(sim, 'sport_rumour', `Word is: ${to}`, `Somebody from ${to} has been to your last three games and written things down. They are ${STANDINGS[standing(c.sportId, to)].word}. ${who ? `${who} says it is the first they have heard, and asks what you would want.` : 'Your coach has started standing next to you.'}`, [
    { id: 'interested', label: 'Let them know you would listen', hint: 'It gets back to them. It gets back to your coach as well.', tags: ['+Move', '-Form'] },
    { id: 'quiet', label: 'Say nothing', hint: 'And see.', tags: ['No promises'] },
    { id: 'stay', label: 'Say you are happy where you are', hint: 'They will watch somebody else.', tags: ['+Form', 'Rumour dies'] },
  ]);
}

function approachCard(sim: Sim, c: SportCareerState, to: string): Card {
  const mine = c.clubs[0]!.name;
  return card(sim, 'sport_approach', `${to} make their move`, `${to} have asked ${mine} to let you go. ${mine} have asked you what you think, which is either good manners or a trap.`, [
    { id: 'push', label: 'Say that you want to go', hint: 'Hard to say to their faces. Harder for them to say no to.', tags: ['+Move', '-Form if it fails'] },
    { id: 'new_deal', label: `Ask what ${mine} would pay to keep you`, hint: 'They may find some money. They may find the door.', tags: ['+Wage', 'Or you go'] },
    { id: 'leave_it', label: 'Leave it to the clubs', hint: 'You train. They argue.', tags: ['Clubs decide'] },
    { id: 'block', label: 'Turn it down', hint: 'The crowd will hear about it, and be loud on Saturday.', tags: ['+Form'] },
  ]);
}

function termsCard(sim: Sim, c: SportCareerState, to: string, lead: string): Card {
  const agent = agentOf(sim, c);
  const base = offerWage(sim, c, to);
  const m = marketOf(sim);
  m.story = { ...m.story!, stage: 'terms', to, wage: base };
  return card(sim, 'sport_terms', `Terms: ${to}`, `${lead} ${agent ? `${agentName(sim)} reads it twice (${agent.cutBp / 100}% of it is theirs).` : 'Nobody has brought a pen. Somebody goes to find a pen.'}`, [
    { id: 'terms_money', label: 'One year, best money', hint: `${pay(sim, round(sim, multiply(base, 1.15)))} a week, and all of this again next summer.`, tags: ['+Wage', '-Security'] },
    { id: 'terms_long', label: 'Three years, and settle', hint: `${pay(sim, round(sim, multiply(base, 0.95)))} a week. You could buy a sofa.`, tags: ['+Security'] },
    { id: 'terms_walk', label: 'Walk away', hint: `You stay at ${c.clubs[0]!.name}.`, tags: ['Deal ends'] },
  ]);
}

const medicalRisk = (c: SportCareerState): number => clamp(0.03 + (c.career!.injury?.longTermDamage ?? 0) / 250 + (c.career!.injury?.weeksRemaining ? 0.3 : 0) + Math.max(0, c.career!.trainingLoad - 60) / 400, 0, 0.6);

function medicalCard(sim: Sim, c: SportCareerState, to: string): Card {
  marketOf(sim).story!.stage = 'medical';
  const hurt = c.career!.injury?.weeksRemaining;
  return card(sim, 'sport_medical', `Medical at ${to}`, `A doctor bends everything that bends and writes down what clicks. ${hurt ? 'You have not finished healing, and you both know it.' : c.career!.trainingLoad > 60 ? 'You have been training hard, and your legs say so.' : 'You feel well. You feel suspiciously well.'}`, [
    { id: 'declare', label: 'Tell them everything', hint: `Roughly ${Math.round(medicalRisk(c) * 100)}% chance they call it off.`, tags: ['Honest'] },
    { id: 'say_fine', label: 'Say you feel fine', hint: 'Better odds today. If something is wrong, you start by sitting out.', tags: ['-Fail risk', '+Injury risk'] },
  ]);
}

function tradeCard(sim: Sim, c: SportCareerState, to: string): Card {
  const mine = c.clubs[0]!.name;
  const asked = marketOf(sim).wantsOut;
  marketOf(sim).story = { stage: 'approach', to, day: sim.state.day, pushing: Boolean(asked) };
  return card(sim, 'sport_trade', `Traded to ${to}`, `The general manager rings at dinner time. ${mine} have agreed to send you to ${to}, who are ${STANDINGS[standing(c.sportId, to)].word}, for two players and a favour to be named later. ${asked ? 'You did ask.' : 'You did not ask. It turns out that nobody has to.'}`, [
    { id: 'trade_go', label: 'Pack a bag', hint: 'Your contract goes with you. So does your reputation.', tags: ['New team'] },
    { id: 'trade_steer', label: 'Ask them to find somewhere better', hint: 'They can only trade you once. They might as well trade you well.', tags: ['Maybe a better team'] },
    { id: 'trade_refuse', label: 'Say you will not report', hint: 'It works for stars.', tags: ['Risky'] },
  ]);
}

function freeCard(sim: Sim, c: SportCareerState): Card {
  const m = marketOf(sim);
  m.freeDay = sim.state.day;
  m.story = undefined;
  agentOf(sim, c);
  const mine = c.clubs[0]!.name;
  const good = averageSkill(c) >= 10 || c.career!.form >= 60;
  const clubs = suitors(c, moveRng(sim, c, 'free'), good ? 3 : 1);
  return card(sim, 'sport_free', c.sportId === 'basketball' ? 'Free agency' : 'Out of contract', `Your contract at ${mine} has ended. ${c.sportId === 'basketball' ? 'At midnight the telephone starts.' : 'You hand back the car park pass, in case.'} ${agentName(sim) ? `${agentName(sim)} has a list.` : 'You have a list of your own.'}`, [
    ...clubs.map((to) => ({ id: `club:${to}`, label: `Sign for ${to}`, hint: `${about(c, to)} Two years, ${pay(sim, offerWage(sim, c, to))} a week.`, tags: ['Moves club'] })),
    { id: 'renew', label: `Stay at ${mine}`, hint: `The same peg, and people who know your name. Two years, ${pay(sim, offerWage(sim, c, mine))} a week.`, tags: ['+Form'] },
  ]);
}

function inviteCard(sim: Sim, c: SportCareerState): Card {
  const clubs = suitors(c, moveRng(sim, c, 'invite'), 2);
  const gym = c.sportId === 'boxing';
  return card(sim, 'sport_invite', gym ? 'Another gym' : 'Another club', gym ? 'Two trainers have said that you would be welcome. One of them had been watching from the stairs.' : 'There is no money in it, officially. Two clubs would like you all the same, and one of them does a very good tea.', [
    ...clubs.map((to) => ({ id: `club:${to}`, label: `Join ${to}`, hint: TEAM.has(c.sportId) ? about(c, to) : 'New ring, new sparring partners, same skipping rope.', tags: ['No wage'] })),
    { id: 'stay', label: `Stay at ${c.clubs[0]!.name}`, hint: 'They know how you take your tea.', tags: [] },
  ]);
}

function promoterCard(sim: Sim, c: SportCareerState, lead: string): Card {
  const now = c.discipline?.kind === 'boxing' ? c.discipline.promoterName : undefined;
  return card(sim, 'sport_promoter', 'Who makes your fights', lead, [
    ...Object.entries(PROMOTERS).filter(([name]) => name !== now).map(([name, p]) => ({ id: `promoter:${name}`, label: `Sign with ${name}`, hint: p.line, tags: [p.purse > 1 ? '+Purses' : p.purse < 1 ? '-Purses' : 'Steady', ...(p.win < 0 ? ['Harder fights'] : p.win > 0 ? ['Kinder fights'] : [])] })),
    { id: 'stay', label: `Stay with ${now ?? 'who you have'}`, hint: PROMOTERS[now ?? '']?.line ?? 'Better the handshake you know.', tags: [] },
  ]);
}

export const SPORT_MOVE_CARDS: ReadonlySet<string> = new Set(['sport_rumour', 'sport_approach', 'sport_terms', 'sport_medical', 'sport_trade', 'sport_free', 'sport_invite', 'sport_promoter']);

// ---------------------------------------------------------------------------------------------------------------------
// Asking to move, and the month's business

/** Why "ask to move" cannot be used now (undefined = it can). */
export function moveBlocked(sim: Sim): string | undefined {
  const c = sim.state.sport;
  if (!c?.career || c.sportId === 'athletics') return 'Athletics has no clubs buying you. Choose your training group and enter meets.';
  if (c.career.stage === 'retired') return 'You need to be competing before you can move.';
  const m = sim.state.sportMarket;
  if (m?.story) return 'A move is already being talked about.';
  if (m?.wantsOut) return 'They know. Something will come, or it will not.';
  return tooSoon(sim, `sport_${c.sportId}_move`, YEAR);
}

/** Ask to move. A paid player waits for a club to bite; everyone else has their choices put in front of them. */
export function askToMove(sim: Sim): { text: string; card?: Card } {
  const why = moveBlocked(sim);
  if (why) return { text: why };
  const c = sim.state.sport!;
  pace(sim, `sport_${c.sportId}_move`, YEAR);
  if (!paidTeam(c)) {
    if (promoterOf(c)) return { text: 'You let it be known that you might listen to a new promoter.', card: promoterCard(sim, c, 'Boxing is a small world with a lot of telephones in it. By the evening there are two men in the corridor, not looking at each other.') };
    return { text: 'You ask around.', card: inviteCard(sim, c) };
  }
  marketOf(sim).wantsOut = true;
  c.career!.form = clamp(c.career!.form - 3, 0, 100);
  agentOf(sim, c);
  return { text: c.sportId === 'basketball' ? 'You ask for a trade. They thank you for being honest and put you on the second bus.' : `You tell ${c.clubs[0]!.name} that you would like to go. They would like you to run up a hill.` };
}

export function sackSportAgent(sim: Sim): string | undefined {
  const m = sim.state.sportMarket;
  const npc = m?.agent && sim.state.npcs[m.agent.npcId];
  if (!m?.agent) return undefined;
  if (npc) {
    npc.relationship = clamp(npc.relationship - 35, -100, 100);
    npc.grudge = clamp(npc.grudge + 5, 0, 100);
  }
  m.agent = undefined;
  if (sim.state.sport) sim.state.sport.agentNpcId = undefined;
  return `You let ${personName(npc) ?? 'your agent'} go. They take it professionally, which is to say they will remember.`;
}

/** One month of the market. At most one card. */
export function tickMoves(sim: Sim): Card | undefined {
  const c = sim.state.sport;
  const p = c?.career;
  if (!c || !p || c.sportId === 'football' || c.sportId === 'athletics') return undefined;
  const m = marketOf(sim);
  if (p.stage === 'retired') {
    m.story = m.wantsOut = m.freeDay = undefined;
    return undefined;
  }
  const s = sim.state;
  if (s.queue.some((q) => SPORT_MOVE_CARDS.has(q.eventId))) return undefined;
  const rng = moveRng(sim, c, 'month');
  if (!paidTeam(c)) {
    m.story = m.wantsOut = undefined;
    const b = c.discipline;
    if (promoterOf(c) && b?.kind === 'boxing' && (b.ranking ?? 100) <= 60 && !tooSoon(sim, 'sport_boxing_poach', YEAR * 2) && rng.chance(0.1)) {
      pace(sim, 'sport_boxing_poach', YEAR * 2);
      return promoterCard(sim, c, `You are ranked ${b.ranking}, and that is a number people telephone about. Two of them would like to talk about your future, and to be photographed doing it.`);
    }
    return undefined;
  }
  if (s.day >= c.contract!.untilDay) {
    if (m.freeDay === undefined || m.freeDay < c.contract!.fromDay) return freeCard(sim, c);
    // The card went unanswered: the club simply carries on.
    renew(sim, c);
    return undefined;
  }
  const story = m.story;
  if (story) {
    if (s.day - story.day < 21) return undefined;
    if (story.stage !== 'rumour' || !rng.chance(story.pushing ? 0.85 : 0.6)) {
      pushEvent(c, s.day, 'transfer_rumour', `${story.to} went another way.`);
      m.story = undefined;
      return undefined;
    }
    story.stage = 'approach';
    return approachCard(sim, c, story.to);
  }
  if (!m.wantsOut && m.lastMoveDay !== undefined && s.day - m.lastMoveDay < 300) return undefined;
  const hot = p.form >= 58 && averageSkill(c) >= 9;
  if (c.sportId === 'basketball') {
    if (!rng.chance(m.wantsOut ? 0.3 : hot ? 0.01 : 0.02)) return undefined;
    return tradeCard(sim, c, suitors(c, rng, 1)[0]!);
  }
  if (!rng.chance(m.wantsOut ? 0.35 : hot ? 0.04 : 0.008)) return undefined;
  const to = suitors(c, rng, 1)[0]!;
  m.story = { stage: 'rumour', to, day: s.day, pushing: Boolean(m.wantsOut) };
  pushEvent(c, s.day, 'transfer_rumour', `${to} are said to be watching you.`);
  agentOf(sim, c);
  return rumourCard(sim, c, to);
}

function renew(sim: Sim, c: SportCareerState): void {
  c.contract = { ...c.contract!, weeklyWage: offerWage(sim, c, c.clubs[0]!.name), fromDay: sim.state.day, untilDay: sim.state.day + 365 * 2 };
  marketOf(sim).freeDay = undefined;
  marketOf(sim).wantsOut = undefined;
  pushEvent(c, sim.state.day, 'signing', `Signed a new two-year deal with ${c.clubs[0]!.name}.`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Answers

export function resolveSportMove(sim: Sim, asked: Card, choiceId: string): { text: string; cards: Card[] } {
  const c = sim.state.sport;
  if (!c?.career || c.career.stage === 'retired') return { text: 'That part of your life is over.', cards: [] };
  const m = marketOf(sim);
  const p = c.career;
  const mine = c.clubs[0]!.name;
  const rng = moveRng(sim, c, `answer:${asked.eventId}`);
  const form = (d: number) => { p.form = clamp(p.form + d, 0, 100); };
  const said = (text: string, ...cards: Card[]) => ({ text, cards });

  if (asked.eventId === 'sport_invite') {
    if (!choiceId.startsWith('club:')) return said('You stay. Somebody hands you a towel, as though you had never thought about it.');
    return said(`${moveTo(sim, c, choiceId.slice(5), 'invitation')} They have already spelled your name wrong on the list.`);
  }
  if (asked.eventId === 'sport_promoter') {
    const name = choiceId.replace(/^promoter:/, '');
    if (c.discipline?.kind !== 'boxing' || !PROMOTERS[name]) return said('You stay where you are. The two men in the corridor leave together, which is interesting.');
    record(sim, name, c.discipline.promoterName ?? 'nobody', 'promoter');
    c.discipline.promoterName = name;
    pushEvent(c, sim.state.day, 'signing', `Signed with ${name}.`);
    return said(`${name} have you now. ${PROMOTERS[name].line}`);
  }
  if (asked.eventId === 'sport_free') {
    m.freeDay = undefined;
    if (!choiceId.startsWith('club:')) {
      renew(sim, c);
      form(4);
      return said(`Two more years at ${mine}. You get the same peg, and find that you are glad.`);
    }
    const to = choiceId.slice(5);
    return said(`${moveTo(sim, c, to, 'free agent', { wage: offerWage(sim, c, to), years: 2 })} You learn forty names in a week and use eleven of them.`);
  }

  const story = m.story;
  if (!story || !paidTeam(c)) return said('By then it is all off.');
  const to = story.to;
  switch (asked.eventId) {
    case 'sport_rumour':
      if (choiceId === 'stay') {
        m.story = m.wantsOut = undefined;
        form(4);
        return said('You say it, and mean most of it. The crowd are very good to you on Saturday.');
      }
      if (choiceId === 'interested') {
        story.pushing = true;
        form(-3);
        return said('It gets back to them. It gets back to everybody. You are asked to stay behind and collect the cones.');
      }
      return said('You say nothing, and people hear all sorts of things in it.');
    case 'sport_approach': {
      if (choiceId === 'block') {
        m.story = m.wantsOut = undefined;
        form(6);
        return said(`You turn ${to} down. Somebody has painted your name on a bed sheet by the weekend.`);
      }
      if (choiceId === 'new_deal') {
        if (rng.chance(clamp(0.35 + (p.form - 50) / 120, 0.1, 0.8))) {
          m.story = m.wantsOut = undefined;
          c.contract = { ...c.contract!, weeklyWage: round(sim, multiply(c.contract!.weeklyWage, 1.15)), fromDay: sim.state.day, untilDay: sim.state.day + 365 * 3 };
          pushEvent(c, sim.state.day, 'signing', `Signed a better deal to stay at ${mine}.`);
          return said(`They find some money. Nobody says where. ${pay(sim, c.contract.weeklyWage)} a week, for three years.`);
        }
        return said(`${mine} wish you all the best with ${to}, which was not the question.`, termsCard(sim, c, to, 'Your bluff has been called.'));
      }
      const pushing = choiceId === 'push';
      if (!rng.chance(pushing || story.pushing ? 0.8 : 0.55)) {
        m.story = undefined;
        form(pushing ? -6 : -1);
        return said(`${mine} say no. ${pushing ? 'You are at training on Monday beside people who know that you asked.' : 'You are at training on Monday, as though nothing had happened, and nothing has.'}`);
      }
      return said(`${mine} let you talk to them.`, termsCard(sim, c, to, `${to} have a room, a contract and a plate of biscuits.`));
    }
    case 'sport_terms': {
      if (choiceId === 'terms_walk') {
        m.story = undefined;
        return said('You leave the biscuits, and the contract. You take the pen, by accident.');
      }
      const short = choiceId === 'terms_money';
      story.wage = round(sim, multiply(story.wage ?? offerWage(sim, c, to), short ? 1.15 : 0.95));
      story.years = short ? 1 : 3;
      return said(`${pay(sim, story.wage)} a week, for ${short ? 'one year' : 'three years'}. Subject to a medical.`, medicalCard(sim, c, to));
    }
    case 'sport_medical': {
      const fine = choiceId === 'say_fine';
      if (rng.chance(medicalRisk(c) * (fine ? 0.5 : 1))) {
        m.story = undefined;
        m.lastMoveDay = sim.state.day;
        pushEvent(c, sim.state.day, 'transfer_rumour', `The move to ${to} fell through at the medical.`);
        return said(`The doctor goes out to make a telephone call and is a long time about it. ${to} withdraw. You are still a ${mine} player.`);
      }
      if (fine && (p.injury?.weeksRemaining ?? 0) > 0) p.injury!.weeksRemaining += 4;
      return said(`${moveTo(sim, c, to, 'move', { wage: story.wage ?? offerWage(sim, c, to), years: story.years ?? 2 })} You hold the shirt up, and it is a size too big, and you say that it is fine.`);
    }
    case 'sport_trade': {
      if (choiceId === 'trade_steer') {
        const better = clubNames[c.sportId as SportId].filter((n) => n !== mine && n !== to && standing(c.sportId, n) === 'top');
        if (better.length && rng.chance(0.4)) return said(`It takes three more telephone calls. ${moveTo(sim, c, rng.pick(better), 'trade')} They are chasing titles, and now so are you.`);
        form(-2);
        return said(`They ask around, for politeness. ${moveTo(sim, c, to, 'trade')}`);
      }
      if (choiceId === 'trade_refuse') {
        if (rng.chance(averageSkill(c) >= 14 ? 0.6 : 0.12)) {
          m.story = m.wantsOut = undefined;
          return said(`They look at the numbers, and at you, and call it off. ${mine} say that it was never close.`);
        }
        form(-10);
        return said(`They fine you by the day until you come. ${moveTo(sim, c, to, 'trade')} The new coach has heard all about you.`);
      }
      return said(`${moveTo(sim, c, to, 'trade')} You are on the bench by Thursday and on the floor by Friday.`);
    }
  }
  return said('');
}

/** What the page shows about moving. */
export function marketView(sim: Sim, c: SportCareerState) {
  const m = sim.state.sportMarket;
  const team = TEAM.has(c.sportId);
  const promoter = promoterOf(c);
  const agent = m?.agent;
  return {
    club: team ? `${c.clubs[0]?.name ?? 'Your club'} are ${STANDINGS[standing(c.sportId, c.clubs[0]?.name)].word}.` : promoter ? promoter.line : undefined,
    contract: c.contract && c.career?.stage === 'professional' ? `${pay(sim, c.contract.weeklyWage)} a week until ${yearOfDay(c.contract.untilDay)}.` : undefined,
    story: m?.story ? `${m.story.to} ${m.story.stage === 'rumour' ? 'are said to be watching you.' : 'want you.'}` : m?.wantsOut ? 'You have asked to go.' : undefined,
    agent: agent ? { npcId: agent.npcId, name: personName(sim.state.npcs[agent.npcId]) ?? 'Your agent', line: AGENTS[agent.kind].line, cut: `${agent.cutBp / 100}%` } : undefined,
    blocked: moveBlocked(sim),
    history: [...(m?.history ?? [])].reverse().map((h) => ({ ...h, year: yearOfDay(h.day) })),
  };
}
