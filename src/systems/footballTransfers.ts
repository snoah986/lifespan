/**
 * Transfers: a rumour, a bid between two named clubs, the haggle over the fee, personal terms through the agent, a
 * medical that can fail, and the signing. Also loans, release clauses, and what happens when a contract runs out.
 *
 * Era rules (from the sport pack, docs/research/sport): until 1963 an English club could keep a player whose contract
 * had ended; until the Bosman ruling (15 December 1995) a club could still ask a fee for one; after it he walks. Windows
 * and loans open when they really did.
 *
 * One card at a time. Pure; rolls use `events` (and `npc` for the agent and the manager as people).
 */
import { dayFromYmd, ymdFromDay, yearOfDay } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { compare, formatMoney, fromMajor, multiply, toMajor, type Money } from '../engine/money';
import { addMoney, birthDayForAge, clamp, createNpc, playerAge, type Sim } from '../engine/sim';
import type { Card, CardChoice, FootballLife, Npc } from '../engine/state';
import type { Country } from '../world/historyTypes';
import type { SportPack } from '../contracts/sport';
import { clubById, competitionOf, footballPack, levelStandard } from './footballClubs';
import { ability, averageWage, ensureFootball, findClub, signContract, sportEvent, tierOf, wageAt, type Terms } from './footballCore';
import { FOOTBALL_RULES } from './footballCountries';
import { wageShare } from './footballPay';
import { nudgeClub, roleOf, trustOf } from './footballMatch';
import { becomePro, push, release } from './football';
import { pace, tooSoon } from '../engine/pace';
import type { AgentKind, FootballAgent, FootballCareer, FootballClub } from './footballTypes';

type TransferRule = SportPack['transferRules'][number];

/** Whether a club could still ask a fee for a player whose contract was up (until the Bosman ruling, in Europe). */
function feeAfterContract(sim: Sim, country: Country): boolean {
  const until = FOOTBALL_RULES[country].feeAfterContractUntil;
  return until !== undefined && sim.state.day < dayFromYmd(...until);
}

export function ruleFor(sim: Sim, mechanism: 'transfer' | 'loan' | 'free_agency', country: Country = sim.state.country): TransferRule | undefined {
  const y = yearOfDay(sim.state.day);
  return footballPack(sim)?.transferRules.find((r) => r.country === country && r.mechanism === mechanism && r.from <= y && (r.to === undefined || r.to >= y));
}

export function windowOpen(sim: Sim, mechanism: 'transfer' | 'loan' = 'transfer'): boolean {
  const rule = ruleFor(sim, mechanism);
  return Boolean(rule && (!rule.windowMonths.length || rule.windowMonths.includes(ymdFromDay(sim.state.day).month)));
}

// ---------------------------------------------------------------------------------------------------------------------
// People: the agent and the manager

export const AGENTS: Record<AgentKind, { label: string; line: string; cutBp: number; wage: number; noise: number }> = {
  shark: { label: 'All teeth', line: 'Gets you the most money and rings at midnight about it.', cutBp: 1000, wage: 1.14, noise: 1.5 },
  uncle: { label: 'Honest, slow', line: 'Played a bit, once. Cheap, kind, and always the last to hear.', cutBp: 300, wage: 1, noise: 0.8 },
  solicitor: { label: 'Reads the small print', line: 'A solicitor by training. Nothing is agreed until page forty.', cutBp: 500, wage: 1.07, noise: 0.9 },
  dreamer: { label: 'Big ideas', line: 'Has told three clubs you are available. You did not ask.', cutBp: 700, wage: 1.04, noise: 1.6 },
};

/** Agents were barred or simply unknown to most players before the 1970s. */
const agentsFrom = (country: Country): number => FOOTBALL_RULES[country].agentsFrom;

export function ensureAgent(sim: Sim, me: FootballCareer): FootballAgent | undefined {
  if (me.agent) return me.agent;
  if (yearOfDay(sim.state.day) < agentsFrom(sim.state.country)) return undefined;
  const rng = sim.rng.npc;
  const kind = rng.pick(Object.keys(AGENTS) as AgentKind[]);
  const npc = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(32, 58)), context: 'work', relationship: 15, occupation: 'football agent' });
  me.agent = { npcId: npc.id, kind, cutBp: AGENTS[kind].cutBp, since: sim.state.day };
  me.agentNpcId = npc.id;
  return me.agent;
}

/** How often each kind of agent finds you a club when asked, and how often they simply stop answering. */
const AGENT_REACH: Record<AgentKind, number> = { shark: 0.6, uncle: 0.35, solicitor: 0.45, dreamer: 0.7 };

export const personName = (n: Npc | undefined): string | undefined => (n ? `${n.firstName} ${n.surname}` : undefined);
const agentName = (sim: Sim, me: FootballCareer): string | undefined => personName(sim.state.npcs[me.agentNpcId ?? '']);

function sackAgent(sim: Sim, me: FootballCareer): string {
  const npc = sim.state.npcs[me.agent!.npcId];
  if (npc) {
    npc.relationship = clamp(npc.relationship - 35, -100, 100);
    npc.grudge = clamp(npc.grudge + 5, 0, 100);
  }
  (me.formerAgents ??= []).push(me.agent!.npcId);
  me.agent = undefined;
  me.agentNpcId = undefined;
  return `You let ${personName(npc) ?? 'your agent'} go. They take it professionally, which is to say they will remember.`;
}

/** Start a rumour with a club that would really want the player. */
function startRumour(sim: Sim, f: FootballLife, pushing: boolean, line: (club: string) => string): FootballClub | undefined {
  const me = f.me!;
  const to = suitor(sim, f, ability(sim, me) + 0.2);
  if (!to) return undefined;
  me.story = { stage: 'rumour', toClubId: to.id, loan: false, day: sim.state.day, pushing };
  sportEvent(sim, me, 'transfer_rumour', line(to.name), { clubId: to.id });
  return to;
}

/** Now and then the agent does something without being asked. What, depends on who they are. */
function agentCard(sim: Sim, f: FootballLife): Card {
  const me = f.me!;
  const who = agentName(sim, me)!;
  const [title, body, back, hint] = {
    shark: ['Your agent has been talking', `${who} has told a newspaper that you are "underpaid and open-minded". You read it in the canteen, along with everybody else.`, 'Let them carry on', 'Someone will ring. The manager will have read it too.'],
    dreamer: ['Three clubs who may not know it', `${who} has told three clubs that you are available, and has told you that three clubs are interested. These may be the same fact.`, 'See who bites', 'Someone may ring. The manager has certainly heard.'],
    uncle: ['A message from last week', `${who} rings to say a club rang. Last Tuesday. They were very keen, last Tuesday.`, 'Tell them not to worry', 'They mean well. That was always the point of them.'],
    solicitor: ['Page thirty-one', `${who} has read your contract again, for pleasure, and found an appearance bonus that nobody has paid you.`, 'Send the letter', 'Two weeks’ money, and a cool nod from the club secretary.'],
  }[me.agent!.kind] as [string, string, string, string];
  return card(sim, 'football_agent', title, body, [
    { id: 'agent_back', label: back, hint, tags: ['+Agent'] },
    { id: 'agent_stop', label: 'Tell them to ask you first', hint: 'They will say yes. They always say yes.', tags: ['+Manager trust', '-Agent'] },
    { id: 'agent_sack', label: 'Sack them', hint: 'They keep your number. And a grudge.', tags: ['No agent'] },
  ]);
}

function newManager(sim: Sim, me: FootballCareer): void {
  const rng = sim.rng.npc;
  const npc = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(38, 62)), context: 'work', relationship: 5, occupation: 'football manager' });
  me.managerNpcId = npc.id;
}

// ---------------------------------------------------------------------------------------------------------------------
// Money

/** Two significant figures, as fees are quoted. */
function quoted(sim: Sim, m: Money): Money {
  const major = Math.max(1, toMajor(m, sim.state.day));
  const step = Math.pow(10, Math.max(0, Math.floor(Math.log10(major)) - 1));
  return fromMajor(m.currency, Math.round(major / step) * step, sim.state.day);
}

/** What the player would fetch: the going rate for the level, age, ability and years left on the contract. */
export function valuation(sim: Sim, f: FootballLife, buyer?: FootballClub): Money {
  const s = sim.state;
  const me = f.me!;
  const club = buyer ?? clubById(s, f.clubId)!;
  const comp = competitionOf(sim, club);
  const age = playerAge(sim);
  const share = comp?.level === 'professional' ? wageShare(club.country, club.ladder, comp.tier, yearOfDay(s.day)) : 0.2;
  const gap = comp ? ability(sim, me) - levelStandard(club.country, club.ladder, comp) : 0;
  const yearsLeft = me.contract ? Math.max(0, (me.contract.untilDay - s.day) / 365) : 0;
  const women = club.ladder === 'women' ? 0.08 : 1;
  const years = (share * 9 + 1) * (age <= 23 ? 1.3 : age <= 28 ? 1 : age <= 31 ? 0.6 : 0.25) * clamp(0.4 + yearsLeft * 0.25, 0.4, 1.2) * Math.exp(clamp(gap, -3, 3) * 0.35) * women;
  return quoted(sim, multiply(averageWage(sim), years * 52));
}

const pay = (sim: Sim, m: Money) => formatMoney(m, { date: sim.state.day });

// ---------------------------------------------------------------------------------------------------------------------
// The story, a card at a time

function card(sim: Sim, id: string, title: string, body: string, choices: CardChoice[]): Card {
  return systemCard(sim, id, { title, body, category: 'career', interrupt: 'people', choices, significance: 3 });
}

const division = (sim: Sim, club: FootballClub): string => competitionOf(sim, club)?.name ?? 'outside the leagues';

/** Move any transfer business along by a step. At most one card. */
export function transferTick(sim: Sim, f: FootballLife, days: number): Card | undefined {
  const me = f.me!;
  const s = sim.state;
  if (f.tier < 2 || f.tier === 3 || playerAge(sim) < 18 || f.offer || f.matchday || !me.contract || me.contract.onLoanFrom) return undefined;
  const story = me.story;
  if (story) {
    const club = clubById(s, story.toClubId);
    if (!club) {
      me.story = undefined;
      return undefined;
    }
    if (s.day - story.day > 270) {
      me.story = undefined;
      sportEvent(sim, me, 'transfer_rumour', `${club.name} went cold.`, { clubId: club.id });
      return undefined;
    }
    if (story.stage === 'rumour' && story.scoutDay === undefined && s.day - story.day >= 7 && me.fullTime) {
      story.scoutDay = s.day;
      return scoutCard(sim, f, club);
    }
    if (story.stage === 'rumour' && s.day - story.day >= 14 && windowOpen(sim)) {
      // What they saw counts: the ratings since the scout first came, and how the player took it.
      const seen = (f.season?.matches ?? []).filter((x) => x.rating !== undefined && x.day >= (story.scoutDay ?? story.day));
      const played = seen.length ? (seen.reduce((t, x) => t + x.rating!, 0) / seen.length - 6.6) * 0.2 : 0;
      if (!sim.rng.events.chance(clamp((story.pushing ? 0.9 : 0.7) + played + (story.impressed ?? 0), 0.15, 0.97))) {
        me.story = undefined;
        sportEvent(sim, me, 'transfer_rumour', `${club.name} bought somebody else.`, { clubId: club.id });
        return undefined;
      }
      return bidCard(sim, f, club);
    }
    return undefined;
  }
  if (me.lastMoveDay !== undefined && s.day - me.lastMoveDay < 300) return undefined;
  const club = clubById(s, f.clubId)!;
  const comp = competitionOf(sim, club);
  if (!comp) return undefined;
  const level = ability(sim, me);
  const gap = level - levelStandard(club.country, club.ladder, comp);
  const age = playerAge(sim);
  const perYear = (rate: number) => 1 - Math.exp((-rate * days) / 365);
  // Young and unused: a season somewhere smaller.
  if (f.tier === 4 && windowOpen(sim, 'loan') && (me.stance === 'wants_loan' || (age <= 22 && roleOf(f) === 'bench')) && sim.rng.events.chance(perYear(me.stance === 'wants_loan' ? 6 : 1.2))) {
    const to = findClub(sim, 4, { key: 'loan', not: club.id, at: Math.min(level, levelStandard(club.country, club.ladder, comp) - 1.2) }) ?? findClub(sim, 2, { key: 'loan', not: club.id, at: level });
    if (to && (competitionOf(sim, to)?.tier ?? 0) > comp.tier) return loanCard(sim, f, to);
  }
  if (me.agent && me.fullTime && !tooSoon(sim, 'football_agent_beat', 300) && sim.rng.events.chance(perYear(0.35))) {
    pace(sim, 'football_agent_beat', 300);
    return agentCard(sim, f);
  }
  const agent = me.agent ? AGENTS[me.agent.kind].noise : 1;
  let rate = gap > 0.5 && f.form >= 48 ? 0.55 + Math.min(0.5, gap * 0.25) : gap < -1.2 ? 0.35 : 0.12;
  if (me.stance === 'wants_out') rate = Math.max(rate, 1.1) * 1.4;
  if (onStrike(sim, me)) rate *= 1.6;
  if (me.stance === 'staying') rate *= 0.3;
  if (f.tier === 2) rate *= age <= 28 ? 0.35 : 0.1;
  if (age >= 32) rate *= 0.6;
  if (!sim.rng.events.chance(perYear(rate * agent))) return undefined;
  const to = startRumour(sim, f, me.stance === 'wants_out', (name) => `${name} are said to be watching you.`);
  return to && rumourCard(sim, f, to);
}

const onStrike = (sim: Sim, me: FootballCareer): boolean => me.struckDay !== undefined && sim.state.day - me.struckDay < 180;

/** A club that would want this player: professional if good enough, otherwise another part-time side. */
function suitor(sim: Sim, f: FootballLife, level: number): FootballClub | undefined {
  const pro = findClub(sim, 4, { key: 'suitor', not: f.clubId, at: level });
  const comp = competitionOf(sim, pro);
  if (pro && comp && level >= levelStandard(pro.country, pro.ladder, comp) - 0.9) return pro;
  return f.tier === 2 ? findClub(sim, 2, { key: 'suitor', not: f.clubId, at: level }) : pro;
}

function rumourCard(sim: Sim, f: FootballLife, club: FootballClub): Card {
  const agent = agentName(sim, f.me!);
  return card(sim, 'football_rumour', `Rumour: ${club.name}`, `The back page says ${club.name} (${division(sim, club)}) have had you watched three times. ${agent ? `${agent} says it did not come from them, in the voice of somebody it came from.` : `Nobody at ${f.club} mentions it, which is how you know they have read it.`}`, [
    { id: 'interested', label: 'Let them know you would listen', hint: `It gets back to ${club.name}. It also gets back to ${f.club}.`, tags: ['+Transfer chance', '-Manager trust'] },
    { id: 'quiet', label: 'Say nothing', hint: 'Let the clubs talk, or not.', tags: ['No promises'] },
    { id: 'stay', label: 'Say you are happy here', hint: 'Out loud, to a microphone.', tags: ['+Manager trust', '+Dressing room', 'Rumour dies'] },
  ]);
}

function scoutCard(sim: Sim, f: FootballLife, to: FootballClub): Card {
  return card(sim, 'football_scouted', 'A man in row F', `${to.name} have sent a scout. He has a flask, a folding map of the motorway, and your name on a sheet of paper with boxes beside it. ${f.club} have put him behind a pillar.`, [
    { id: 'normal', label: 'Play your usual game', hint: 'It is what he came to see. What you do on the pitch from now on counts.', tags: ['Form decides'] },
    { id: 'show', label: 'Give him something to write down', hint: 'Shoot from everywhere. It looks like talent or like loneliness.', tags: ['Risky', '-Manager trust'] },
    { id: 'hide', label: 'Have a quiet afternoon', hint: 'Pass sideways. He may write "tidy", and go home.', tags: ['-Move'] },
  ]);
}

function bidCard(sim: Sim, f: FootballLife, club: FootballClub): Card {
  const me = f.me!;
  const worth = valuation(sim, f);
  const fee = quoted(sim, multiply(valuation(sim, f, club), 0.7 + sim.rng.events.next() * 0.45));
  me.story = { ...me.story!, stage: 'bid', fee };
  const clause = me.contract?.releaseClause;
  const met = clause && compare(fee, clause) >= 0;
  return card(sim, 'football_bid', `${club.name} bid ${pay(sim, fee)}`, `${club.name}, ${division(sim, club)}, have put ${pay(sim, fee)} in writing. ${met ? `Your release clause is ${pay(sim, clause)}: ${f.club} cannot refuse.` : `${f.club} think you are worth ${pay(sim, worth)}.`}`, [
    { id: 'push', label: 'Push for the move', hint: 'Tell the manager you want it.', tags: ['+Transfer chance', '-Manager trust', '-Dressing room'] },
    ...(me.fullTime && !capped(sim, clubById(sim.state, f.clubId)!) ? [{ id: 'new_deal', label: `Use it to get more out of ${f.club}`, hint: 'Leave the bid on the manager’s desk, next to your contract. He may call your bluff.', tags: ['+Wage', 'Or you go'] }] : []),
    { id: 'leave_it', label: 'Leave it to the clubs', hint: 'They haggle. You train.', tags: ['Clubs decide'] },
    { id: 'block', label: 'Block it', hint: `You are not going anywhere. ${f.club} will remember it kindly.`, tags: ['+Manager trust', 'Bid ends'] },
  ]);
}

const capped = (sim: Sim, club: FootballClub): boolean => yearOfDay(sim.state.day) < FOOTBALL_RULES[club.country].maximumWageUntil;

function termsCard(sim: Sim, f: FootballLife, club: FootballClub, lead: string): Card {
  const me = f.me!;
  const agent = ensureAgent(sim, me);
  const mult = agent ? AGENTS[agent.kind].wage : 1;
  const maxed = capped(sim, club);
  const base = multiply(wageAt(sim, { ...f, tier: tierOf(competitionOf(sim, club)) }, club), maxed ? 1 : mult);
  me.story = { ...(me.story ?? { toClubId: club.id, loan: false, day: sim.state.day, pushing: false }), stage: 'terms', wage: base };
  const clause = yearOfDay(sim.state.day) >= 1996 && me.story.fee;
  const who = agentName(sim, me);
  const wage = (x: number) => `${pay(sim, round(sim, multiply(base, maxed ? 1 : x)))} a week`;
  return card(sim, 'football_terms', `Terms: ${club.name}`, `${lead} ${who ? `${who} has the papers (${(agent!.cutBp / 100).toFixed(0)}% of it is theirs).` : 'A club secretary slides the papers across.'}${maxed ? ' The maximum wage is the maximum wage, for everybody.' : ''}`, [
    { id: 'terms_money', label: 'Short deal, best money', hint: `Two years, ${wage(1.18)}.`, tags: ['+Wage', '-Security'] },
    { id: 'terms_long', label: 'Long deal, games promised', hint: `Four years, ${wage(0.95)}, and your name on the teamsheet.`, tags: ['+Security', '+Minutes'] },
    ...(clause ? [{ id: 'terms_clause', label: 'Ask for a release clause', hint: `Three years, ${wage(1)}. A bid of ${pay(sim, quoted(sim, multiply(clause, 1.6)))} and nobody can stop you leaving.`, tags: ['Release clause'] }] : []),
    { id: 'terms_walk', label: 'Walk away', hint: `You stay at ${f.club}.`, tags: ['Deal ends'] },
  ]);
}
export const round = (sim: Sim, m: Money) => fromMajor(m.currency, Math.max(1, Math.round(toMajor(m, sim.state.day))), sim.state.day);

const recentInjuries = (sim: Sim, me: FootballCareer) => me.events.filter((e) => e.kind === 'injury' && sim.state.day - e.day < 730).length;
const medicalRisk = (sim: Sim, f: FootballLife) => clamp(0.03 + recentInjuries(sim, f.me!) * 0.07 + (f.outDays > 0 ? 0.2 : 0) + (playerAge(sim) >= 31 ? 0.05 : 0), 0, 0.6);

function medicalCard(sim: Sim, f: FootballLife, club: FootballClub): Card {
  const n = recentInjuries(sim, f.me!);
  f.me!.story = { ...f.me!.story!, stage: 'medical' };
  return card(sim, 'football_medical', `Medical at ${club.name}`, `A cold room, a treadmill and a doctor who does not look up. ${n ? `Your notes list ${n === 1 ? 'one injury' : `${n} injuries`} in two years.` : 'Your notes are clean.'}${f.outDays > 0 ? ' You are limping.' : ''}`, [
    { id: 'declare', label: 'Tell the doctor about every ache', hint: `Roughly ${Math.round(medicalRisk(sim, f) * 100)}% chance they call it off.`, tags: ['Honest', '+Manager trust'] },
    { id: 'say_fine', label: 'Say you feel fine', hint: 'Better odds today. If something is wrong, it is wrong on their pitch.', tags: ['-Fail risk', '+Knock risk'] },
  ]);
}

function unveilCard(sim: Sim, f: FootballLife): Card {
  return card(sim, 'football_unveil', `Unveiled at ${f.club}`, 'A table, a microphone, a scarf held up like a caught fish. Forty people want to know how you feel.', [
    { id: 'unveil_modest', label: 'Say you are here to work', hint: 'The manager, at the back, nods once.', tags: ['+Manager trust'] },
    { id: 'unveil_fans', label: 'Say you supported them as a child', hint: 'It would help if you could name anybody who played for them.', tags: ['+Dressing room', 'Risky'] },
    { id: 'unveil_number', label: 'Ask for the famous shirt number', hint: 'Somebody is already wearing it. He is in the second row.', tags: ['+Buzz', '-Dressing room'] },
  ]);
}

function loanCard(sim: Sim, f: FootballLife, club: FootballClub): Card {
  const me = f.me!;
  me.story = { stage: 'terms', toClubId: club.id, loan: true, day: sim.state.day, pushing: false };
  return card(sim, 'football_loan', `Loan: ${club.name}`, `${club.name} (${division(sim, club)}) will take you until the end of the season. ${f.club} go on paying you.`, [
    { id: 'loan_go', label: 'Go', hint: 'A smaller ground and your name on the teamsheet every week.', tags: ['-Level', '+Minutes'] },
    { id: 'loan_stay', label: 'Stay and fight for a place', hint: 'Train harder than whoever has it.', tags: ['+Manager trust'] },
  ]);
}

// ---------------------------------------------------------------------------------------------------------------------
// Moving

export interface Move {
  club: FootballClub;
  kind: 'transfer' | 'free' | 'loan';
  fee?: Money;
  addOns?: Money;
  sellOnBp?: number;
  terms: Terms;
}

/** Sign for another club. The league table so far stands; the contract, the wage and the shirt change. */
export function completeMove(sim: Sim, f: FootballLife, move: Move): string {
  const s = sim.state;
  const me = f.me!;
  const from = f.club;
  const parent = f.clubId;
  const before = me.contract;
  const level = competitionOf(sim, move.club);
  f.clubId = move.club.id;
  f.tier = tierOf(level);
  ensureFootball(sim, f);
  if (move.kind === 'loan' && before) {
    me.contract = { ...before, clubId: move.club.id, onLoanFrom: parent! };
    me.parentClubId = parent;
    f.trust = 68;
    f.mood = 60;
  } else {
    signContract(sim, f, move.terms);
    f.trust = move.terms.minutes ? 62 : 48;
    f.mood = 50;
    if (f.tier === 4) newManager(sim, me);
    const agent = me.agent && me.fullTime ? 1 - me.agent.cutBp / 10_000 : 1;
    addMoney(sim, multiply(me.contract!.weeklyWage, (me.fullTime ? 6 : 2) * agent));
  }
  f.rival = undefined;
  me.story = undefined;
  me.stance = undefined;
  me.struckDay = undefined;
  me.lastMoveDay = s.day;
  // Whoever sold him last may be owed a share of this.
  const last = me.transfers.filter((t) => t.kind !== 'loan').at(-1);
  const share = move.kind === 'transfer' && move.fee && last?.sellOnBp ? ` ${last.from} are owed ${last.sellOnBp / 100}% of it.` : '';
  me.transfers.push({ day: s.day, from, to: f.club, kind: move.kind, ...(move.fee ? { fee: move.fee } : {}), ...(move.addOns ? { addOns: move.addOns } : {}), ...(move.sellOnBp ? { sellOnBp: move.sellOnBp } : {}) });
  if (me.transfers.length > 30) me.transfers.shift();
  const line = move.kind === 'loan' ? `On loan to ${f.club} until the end of the season.` : move.fee ? `${from} to ${f.club} for ${pay(sim, move.fee)}.${share}` : `${from} to ${f.club} on a free.`;
  sportEvent(sim, me, move.kind === 'loan' ? 'loan' : 'transfer', line, { clubId: f.clubId });
  log(sim, { kind: 'milestone', title: move.kind === 'loan' ? `Loan: ${f.club}` : `Transfer: ${f.club}`, text: line, significance: 3, eventId: 'football_transfer' });
  push(f, line);
  const fame = s.player.paths.fame;
  if (fame.active) fame.reputation = clamp((fame.reputation ?? 50) + 2, 0, 100);
  if (move.kind !== 'loan' && f.tier === 4) becomePro(sim, f);
  return line;
}

/** The season is over: a loan goes back where it came from. */
export function loanEnds(sim: Sim, f: FootballLife): Card | undefined {
  const me = f.me!;
  const parent = clubById(sim.state, me.parentClubId);
  if (!me.contract?.onLoanFrom || !parent) return undefined;
  const from = f.club;
  f.clubId = parent.id;
  f.tier = tierOf(competitionOf(sim, parent));
  f.club = parent.name;
  f.trust = clamp(45 + (f.form - 50) * 0.5, 30, 65);
  me.contract = { ...me.contract, clubId: parent.id, onLoanFrom: undefined };
  me.parentClubId = undefined;
  me.stance = undefined;
  sportEvent(sim, me, 'loan', `Back at ${parent.name} after a season at ${from}.`, { clubId: parent.id });
  log(sim, { kind: 'event', title: `Back at ${parent.name}`, text: `The loan at ${from} is over. Your peg has somebody else’s coat on it.`, significance: 2, eventId: 'football_loan_back' });
  return undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// When the contract runs out

export function contractExpires(sim: Sim, f: FootballLife): Card | undefined {
  const me = f.me!;
  const s = sim.state;
  const c = me.contract;
  if (f.tier < 2 || f.offer || f.matchday || (c && c.untilDay > s.day) || c?.onLoanFrom) return undefined;
  // Youth terms and part-time football run on from year to year.
  if (f.tier === 3 || playerAge(sim) < 18) {
    if (f.tier === 2 || playerAge(sim) >= 12) signContract(sim, f, { years: 1 });
    return undefined;
  }
  const club = clubById(s, f.clubId)!;
  const comp = competitionOf(sim, club);
  const gap = comp ? ability(sim, me) - levelStandard(club.country, club.ladder, comp) : 0;
  const wanted = gap > -1.5 && playerAge(sim) < 36;
  if (!c || !me.fullTime) {
    if (c && gap < -2.4 && sim.rng.events.chance(0.5)) return release(sim, f, 'The committee thanks you for your service.');
    signContract(sim, f, { years: 1 });
    return undefined;
  }
  const year = yearOfDay(s.day);
  if (year < FOOTBALL_RULES[club.country].retainedUntil && wanted) {
    signContract(sim, f, { years: 1 });
    log(sim, { kind: 'event', title: 'Retained', text: `${club.name} have put you on the retained list for another year. You were not asked. Nobody is.`, significance: 2, eventId: 'football_retained' });
    return undefined;
  }
  me.story = undefined;
  const feeDue = feeAfterContract(sim, club.country);
  const suitors: FootballClub[] = [];
  for (const shift of [0.6, 0, -0.9]) {
    const to = suitor(sim, f, ability(sim, me) + shift);
    // Before Bosman the fee frightens most of them off.
    if (to && !suitors.includes(to) && (!feeDue || sim.rng.events.chance(0.55))) suitors.push(to);
  }
  if (!suitors.length && !wanted) return release(sim, f, 'The contract is up and there is no new one.');
  if (!suitors.length) {
    signContract(sim, f, { years: 1, mult: 0.95 });
    return undefined;
  }
  const lead = feeDue
    ? `Your contract at ${club.name} has ended, but until the courts say otherwise they can still ask a fee for you.`
    : `Your contract at ${club.name} has ended. You belong to nobody, and nobody is owed a penny for you.`;
  return card(sim, 'football_free', feeDue ? 'Out of contract' : 'Free agent', lead, [
    ...suitors.map((to) => ({ id: `club:${to.id}`, label: `Sign for ${to.name}`, hint: `${division(sim, to)}. Two years, ${pay(sim, wageAt(sim, { ...f, tier: tierOf(competitionOf(sim, to)) }, to))} a week.`, tags: feeDue ? ['Fee agreed'] : ['Free transfer'] })),
    ...(wanted ? [{ id: 'renew', label: `Stay at ${club.name}`, hint: `Two more years, ${pay(sim, wageAt(sim, f, club))} a week.`, tags: ['+Manager trust'] }] : [{ id: 'finish', label: 'Call it a day', hint: 'Nobody can take the games away.', tags: ['Football ends'] }]),
  ]);
}

// ---------------------------------------------------------------------------------------------------------------------
// Answers

export const TRANSFER_CARD_IDS = ['football_rumour', 'football_bid', 'football_terms', 'football_medical', 'football_loan', 'football_free', 'football_agent', 'football_unveil', 'football_scouted'] as const;

const extras = (sim: Sim, x: { addOns?: Money; sellOnBp?: number }): string => (x.addOns && x.sellOnBp ? `, ${pay(sim, x.addOns)} more if you play enough games, and ${x.sellOnBp / 100}% of whatever you fetch next` : '');

function resolveAgent(sim: Sim, f: FootballLife, choiceId: string): string {
  const me = f.me!;
  if (!me.agent) return 'They have already gone.';
  const npc = sim.state.npcs[me.agent.npcId];
  const warm = (d: number) => { if (npc) npc.relationship = clamp(npc.relationship + d, -100, 100); };
  if (choiceId === 'agent_sack') return sackAgent(sim, me);
  if (choiceId === 'agent_stop') {
    warm(-8);
    nudgeClub(f, { trust: 4 });
    return 'They say yes at once, which you have learned not to take as an answer.';
  }
  warm(6);
  if (me.agent.kind === 'uncle') return 'They are so relieved that they forget to say which club it was.';
  if (me.agent.kind === 'solicitor') {
    addMoney(sim, multiply(me.contract!.weeklyWage, 2));
    nudgeClub(f, { trust: -2 });
    return 'It is paid within the week. The club secretary has put a stamp on it upside down.';
  }
  nudgeClub(f, { trust: -8 });
  const to = startRumour(sim, f, true, (name) => `${name} are "aware of the situation", says somebody close to your agent.`);
  return to ? `By the weekend ${to.name} have rung. So has the manager, who would like a word.` : 'Nobody rings. The manager does, though.';
}

export function resolveTransferChoice(sim: Sim, c: Card, choiceId: string): { text: string; cards: Card[] } {
  const f = sim.state.player.football;
  const me = f?.me;
  if (!f || !me || f.stopped) return { text: 'Football is behind you now.', cards: [] };
  const story = me.story;
  const rng = sim.rng.events;
  const club = clubById(sim.state, story?.toClubId);
  if (c.eventId === 'football_free') {
    const to = clubById(sim.state, choiceId.replace(/^club:/, ''));
    if (choiceId === 'renew') {
      signContract(sim, f, { years: 2 });
      nudgeClub(f, { trust: 6 });
      return { text: `Two more years at ${f.club}. The groundsman seems pleased.`, cards: [] };
    }
    if (!to) return { text: '', cards: [release(sim, f, 'The contract is up.')] };
    const feeDue = feeAfterContract(sim, to.country);
    const line = completeMove(sim, f, { club: to, kind: feeDue ? 'transfer' : 'free', ...(feeDue ? { fee: quoted(sim, multiply(valuation(sim, f, to), 0.6)) } : {}), terms: { years: 2 } });
    return { text: `${line} New shirt, same boots.`, cards: [] };
  }
  if (c.eventId === 'football_agent') return { text: resolveAgent(sim, f, choiceId), cards: [] };
  if (c.eventId === 'football_unveil') {
    if (choiceId === 'unveil_modest') {
      nudgeClub(f, { trust: 5 });
      return { text: 'It is the dullest quote of the day, and the manager cuts it out.', cards: [] };
    }
    if (choiceId === 'unveil_number') {
      nudgeClub(f, { mood: -8 });
      f.buzz = clamp(f.buzz + 12, 0, 100);
      return { text: 'You get it. He gets another one. It is a long, quiet bus ride to the first match.', cards: [] };
    }
    const lands = rng.chance(0.6);
    nudgeClub(f, { mood: lands ? 9 : -6 });
    return { text: lands ? 'You name the whole of a cup side from when you were nine. The room warms up like a kettle.' : 'Somebody asks who your favourite was. There is a pause that people will be doing impressions of by Friday.', cards: [] };
  }
  if (!story || !club) return { text: 'By then the deal is dead.', cards: [] };
  if (c.eventId === 'football_scouted') {
    if (choiceId === 'hide') {
      story.impressed = -0.35;
      return { text: 'You pass it sideways for ninety minutes. He finishes the flask by half-time.', cards: [] };
    }
    if (choiceId !== 'show') return { text: 'You try to forget that he is there, which is easier with the pillar.', cards: [] };
    nudgeClub(f, { trust: -3 });
    const good = rng.chance(clamp(0.5 + (f.form - 50) / 120, 0.2, 0.8));
    story.impressed = good ? 0.2 : -0.2;
    return { text: good ? 'One of them goes in from thirty yards. He writes for so long that he misses the restart.' : 'You shoot from the halfway line. It lands in the car park, near his car.', cards: [] };
  }
  switch (c.eventId) {
    case 'football_rumour': {
      if (choiceId === 'stay') {
        me.story = undefined;
        nudgeClub(f, { trust: 5, mood: 4 });
        return { text: `You say it to camera. ${club.name} go and watch somebody else.`, cards: [] };
      }
      if (choiceId === 'interested') {
        story.pushing = true;
        nudgeClub(f, { trust: -5 });
        return { text: 'Word gets round by lunch. The kit man stops saying good morning.', cards: [] };
      }
      return { text: `You say nothing, and it is reported as "refused to rule out".`, cards: [] };
    }
    case 'football_bid': {
      const clause = me.contract?.releaseClause;
      let fee = story.fee ?? valuation(sim, f, club);
      if (choiceId === 'block') {
        me.story = undefined;
        nudgeClub(f, { trust: 8, mood: 5 });
        sportEvent(sim, me, 'transfer_rumour', `You turned down ${club.name}.`, { clubId: club.id });
        return { text: `You tell ${club.name} no. ${f.club} sell a few more scarves on the strength of it.`, cards: [] };
      }
      const pushing = choiceId === 'push';
      if (pushing) nudgeClub(f, { trust: -8, mood: -4 });
      if (choiceId === 'new_deal') {
        const mine = clubById(sim.state, f.clubId)!;
        const now = me.contract!.weeklyWage;
        if (rng.chance(clamp(0.35 + (trustOf(f) - 50) / 100 + (f.form - 50) / 150, 0.1, 0.85))) {
          const agent = me.agent ? AGENTS[me.agent.kind].wage : 1;
          const going = multiply(wageAt(sim, f, mine), 1.08 * agent);
          const raised = multiply(now, 1.12);
          me.story = undefined;
          signContract(sim, f, { years: 3, wage: round(sim, compare(going, raised) > 0 ? going : raised) });
          sportEvent(sim, me, 'signing', `Signed a better deal at ${f.club}, and ${club.name} went away.`, { clubId: f.clubId });
          return { text: `The manager looks at the bid, and at you, and picks up a pen. ${pay(sim, me.contract!.weeklyWage)} a week for three years. ${club.name} feel used, and they are right.`, cards: [] };
        }
        nudgeClub(f, { trust: -10 });
        story.fee = fee;
        return { text: `"Go on, then," says the manager. ${f.club} accept ${pay(sim, fee)} before you have sat down.`, cards: [termsCard(sim, f, club, 'Your bluff has been called.')] };
      }
      if (!clause || compare(fee, clause) < 0) {
        const worth = valuation(sim, f);
        const ratio = Number(fee.units) / Math.max(1, Number(worth.units));
        const yes = clamp(0.2 + (ratio - 0.7) * 0.9 + (pushing ? 0.25 : 0) + (me.stance === 'wants_out' ? 0.15 : 0) + (trustOf(f) < 40 ? 0.15 : 0) + (onStrike(sim, me) ? 0.25 : 0), 0.05, 0.95);
        if (!rng.chance(yes)) {
          // One round of haggling.
          const raised = quoted(sim, multiply(fee, 1.2));
          if (!rng.chance(yes + 0.2)) {
            me.story = undefined;
            nudgeClub(f, { mood: pushing ? -4 : 0 });
            return { text: `${f.club} say no. ${club.name} go to ${pay(sim, raised)} and ${f.club} say no again. ${pushing ? 'You are back in training on Monday, next to the manager you asked to leave.' : 'You are back in training on Monday.'}`, cards: [] };
          }
          // They meet in the middle: a little more now, and a promise or two.
          if (yearOfDay(sim.state.day) >= 1985 && rng.chance(0.6)) {
            fee = quoted(sim, multiply(fee, 1.05));
            story.addOns = quoted(sim, multiply(fee, 0.2));
            story.sellOnBp = rng.pick([1000, 1500, 2000]);
          } else fee = raised;
        }
      }
      story.fee = fee;
      return { text: `${f.club} and ${club.name} shake hands on ${pay(sim, fee)}${extras(sim, story)}. Now it is down to you.`, cards: [termsCard(sim, f, club, `The fee is agreed: ${pay(sim, fee)}.`)] };
    }
    case 'football_terms': {
      if (choiceId === 'terms_walk') {
        me.story = undefined;
        nudgeClub(f, { trust: 2 });
        return { text: `You hand the pen back. ${club.name} are polite about it for almost a minute.`, cards: [] };
      }
      const x = capped(sim, club) ? 1 : choiceId === 'terms_money' ? 1.18 : choiceId === 'terms_long' ? 0.95 : 1;
      story.wage = round(sim, multiply(story.wage ?? wageAt(sim, f, club), x));
      story.years = choiceId === 'terms_money' ? 2 : choiceId === 'terms_long' ? 4 : 3;
      story.minutes = choiceId === 'terms_long';
      if (choiceId === 'terms_clause' && story.fee) story.releaseClause = quoted(sim, multiply(story.fee, 1.6));
      return { text: `${pay(sim, story.wage)} a week, ${story.years} years. Subject to a medical.`, cards: [medicalCard(sim, f, club)] };
    }
    case 'football_medical': {
      const fine = choiceId === 'say_fine';
      if (rng.chance(medicalRisk(sim, f) * (fine ? 0.5 : 1))) {
        me.story = undefined;
        me.lastMoveDay = sim.state.day;
        sportEvent(sim, me, 'transfer_rumour', `The move to ${club.name} fell through at the medical.`, { clubId: club.id });
        log(sim, { kind: 'event', title: 'Failed the medical', text: `${club.name} looked at the scan and withdrew. You are still a ${f.club} player.`, significance: 3, eventId: 'football_medical_failed' });
        return { text: `The doctor finally looks up. ${club.name} withdraw. You drive back to ${f.club} with the radio off.`, cards: [] };
      }
      if (fine && f.outDays > 0) f.outDays += 14;
      const line = completeMove(sim, f, {
        club, kind: 'transfer', fee: story.fee, addOns: story.addOns, sellOnBp: story.sellOnBp,
        terms: { years: story.years ?? 2, wage: story.wage, minutes: story.minutes, releaseClause: story.releaseClause },
      });
      if (!fine) nudgeClub(f, { trust: 3 });
      return { text: `${line} You hold the shirt up for the photographer with the number the wrong way round.`, cards: f.tier === 4 ? [unveilCard(sim, f)] : [] };
    }
    case 'football_loan': {
      if (choiceId === 'loan_go') return { text: `${completeMove(sim, f, { club, kind: 'loan', terms: { years: 1 } })} They play you every week.`, cards: [] };
      me.story = undefined;
      me.stance = undefined;
      nudgeClub(f, { trust: 7 });
      return { text: 'You stay. You are first in every morning for a month, and somebody notices.', cards: [] };
    }
  }
  return { text: '', cards: [] };
}

// ---------------------------------------------------------------------------------------------------------------------
// The Transfers tab

export type TransferAsk = 'request_transfer' | 'request_loan' | 'commit' | 'strike' | 'leak' | 'find_club' | 'hire_agent' | 'sack_agent';

/** Why a button on the Transfers tab cannot be used (undefined = it can). */
export function transferBlocked(sim: Sim, ask: TransferAsk): string | undefined {
  const f = sim.state.player.football;
  const me = f?.me;
  if (!f || f.stopped || !me?.contract || f.tier < 2 || f.tier === 3) return 'You need a senior contract first.';
  if (ask === 'sack_agent') return me.agent ? undefined : yearOfDay(sim.state.day) < agentsFrom(sim.state.country) ? 'Players do not have agents yet. They have fathers.' : 'You have no agent. One finds you when there is a contract to argue about.';
  if (ask === 'hire_agent') return me.agent ? 'You have one already.' : yearOfDay(sim.state.day) < agentsFrom(sim.state.country) ? 'Players do not have agents yet. They have fathers.' : me.fullTime ? tooSoon(sim, 'football_hire_agent', 90) && 'Word gets round when you sack one. Give it a few months.' : 'Agents are for full-time players. There is nothing here to take ten per cent of.';
  if (me.contract.onLoanFrom) return 'You are on loan until the end of the season.';
  if (ask === 'strike') {
    if (!me.fullTime) return 'You have to be paid before you can refuse to turn up.';
    if (me.stance !== 'wants_out') return 'Ask to leave first. This is what comes after.';
    if (me.struckDay !== undefined && sim.state.day - me.struckDay < 365) return 'You have played that card this year.';
    return undefined;
  }
  if (me.story) return 'A move is already being talked about.';
  if (ask === 'request_transfer' && me.stance === 'wants_out') return 'They know.';
  if (ask === 'commit' && me.stance === 'staying') return 'You have said so already.';
  if (ask === 'request_loan') {
    if (!me.fullTime) return 'Loans are for full-time players.';
    if (!ruleFor(sim, 'loan')) return 'There is no such thing as a loan yet. You stay, or you are sold.';
    if (me.stance === 'wants_loan') return 'They are asking around.';
    if (playerAge(sim) > 30) return 'Nobody borrows a player your age.';
  }
  if (ask === 'leak') return me.fullTime ? tooSoon(sim, 'football_leak', 180) && 'You have had your anonymous source for now.' : 'The paper does not need a source for part-time football.';
  if (ask === 'find_club') return !me.agent ? 'You have no agent to ask.' : tooSoon(sim, 'football_find_club', 120) && 'They say they are on it. They said that last time as well.';
  if (me.stanceDay !== undefined && sim.state.day - me.stanceDay < 60) return 'You made a statement two months ago. Let it settle.';
  return undefined;
}

export function askTransfer(sim: Sim, ask: TransferAsk): string | undefined {
  if (transferBlocked(sim, ask)) return undefined;
  const f = sim.state.player.football!;
  const me = f.me!;
  const day = sim.state.day;
  switch (ask) {
    case 'request_transfer':
      me.stance = 'wants_out';
      me.stanceDay = day;
      nudgeClub(f, { trust: -12, mood: -6 });
      log(sim, { kind: 'event', title: 'Transfer request', text: `Put it in writing: you want to leave ${f.club}.`, significance: 2, eventId: 'football_transfer_request' });
      return `The letter is on the chairman’s desk by noon. ${windowOpen(sim) ? 'Clubs are buying now.' : 'Nobody can buy until the window opens.'}`;
    case 'request_loan':
      me.stance = 'wants_loan';
      me.stanceDay = day;
      nudgeClub(f, { trust: -2 });
      return 'You ask for games somewhere, anywhere. The manager says he will make some calls.';
    case 'commit':
      me.stance = 'staying';
      me.stanceDay = day;
      nudgeClub(f, { trust: 6, mood: 4 });
      return `You tell the local paper you are staying at ${f.club}. They print it next to the bus times.`;
    case 'strike': {
      me.struckDay = day;
      if (me.story) me.story.pushing = true;
      nudgeClub(f, { trust: -25, mood: -12 });
      addMoney(sim, multiply(me.contract!.weeklyWage, -2));
      const fame = sim.state.player.paths.fame;
      if (fame.active) fame.reputation = clamp((fame.reputation ?? 50) - 6, 0, 100);
      sportEvent(sim, me, 'transfer_rumour', `You have stopped turning up for training at ${f.club}.`, { clubId: f.clubId });
      log(sim, { kind: 'event', title: 'On strike', text: `Stayed at home to force a move from ${f.club}. Fined two weeks’ wages.`, significance: 3, eventId: 'football_strike' });
      return 'You stay in bed. It is front page by noon. They fine you two weeks’ wages, and somebody has written something on your parking space.';
    }
    case 'leak': {
      pace(sim, 'football_leak', 180);
      if (!sim.rng.events.chance(0.6)) {
        nudgeClub(f, { trust: -12 });
        return 'The story quotes "a friend of the player" using a word that only you use. The manager underlines it for you.';
      }
      const to = startRumour(sim, f, false, (name) => `${name} want you, according to "a friend of the player".`);
      nudgeClub(f, { trust: -2 });
      return to ? `By the morning ${to.name} are interested, or at least it says that they are, which is how it starts.` : 'It runs on page nineteen, under a caravan. Nobody rings.';
    }
    case 'find_club': {
      pace(sim, 'football_find_club', 120);
      const npc = sim.state.npcs[me.agent!.npcId];
      const who = personName(npc) ?? 'Your agent';
      if (!sim.rng.events.chance(clamp(AGENT_REACH[me.agent!.kind] + (npc?.relationship ?? 0) / 400, 0.1, 0.9))) return `${who} says "leave it with me", and then does not pick up the telephone for a month.`;
      const to = startRumour(sim, f, true, (name) => `${name} have been talking to your agent.`);
      nudgeClub(f, { trust: -3 });
      return to ? `${who} rings at midnight. ${to.name} would like to know if you are happy.${windowOpen(sim) ? '' : ' They cannot buy until the window opens.'}` : `${who} has tried everyone. Everyone was very nice about it.`;
    }
    case 'hire_agent': {
      const agent = ensureAgent(sim, me);
      return agent ? `${agentName(sim, me)} takes you on over a very long lunch. ${AGENTS[agent.kind].line}` : undefined;
    }
    case 'sack_agent': {
      pace(sim, 'football_hire_agent', 90);
      return sackAgent(sim, me);
    }
  }
}
