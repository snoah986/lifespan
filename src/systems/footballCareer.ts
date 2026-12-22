/**
 * What happens at a club between matchdays once it pays: contract talks, a slump, a rival for the shirt, being dropped.
 *
 * - Manager trust (0–100) decides the role: starter, rotation or bench. Bench players get fewer games.
 * - Dressing-room mood (0–100) nudges form.
 * - One card at a time, with a cooling-off period, so a season is a story rather than a loop.
 *
 * Transfers and expiring contracts live in footballTransfers.ts. Pure: rolls use `events` (`npc` for the rival).
 */
import { beatRoll } from '../engine/depthState';
import { systemCard } from '../engine/events';
import { formatMoney, multiply } from '../engine/money';
import { addMoney, birthDayForAge, clamp, createNpc, playerAge, type Sim } from '../engine/sim';
import type { Card, FootballLife } from '../engine/state';
import { adoptClub, clubById, clubByName, competitionOf, ladderOf, levelStandard } from './footballClubs';
import { ability, averageWage, ensureFootball, findClub, signContract, wageAt } from './footballCore';
import { nudgeClub, trustOf } from './footballMatch';
import { push } from './football';
import { AGENTS, completeMove, ensureAgent, personName, ruleFor, transferBlocked } from './footballTransfers';

export { moodOf, nudgeClub, roleOf, trustOf, type Role } from './footballMatch';

/** Days between career beats. */
export const BEAT_GAP_DAYS = 150;
/** Contract talks open this long before the end. */
const TALKS_DAYS = 200;

function beat(sim: Sim, kind: string, title: string, body: string, choices: Card['choices']): Card {
  return systemCard(sim, kind, { title, body, category: 'career', interrupt: 'people', choices, significance: 3 });
}

/** At most one beat per call, after a cooling-off period. Order: crises first, then opportunities. */
export function careerBeat(sim: Sim, f: FootballLife, days: number): Card | undefined {
  const age = playerAge(sim);
  if (f.tier < 2 || age < 16 || f.stopped || f.offer || f.matchday || f.me?.story) return undefined;
  const s = sim.state;
  const me = ensureFootball(sim, f);
  // A slump is counted every check, beat or no beat.
  f.slump = f.form < 35 ? (f.slump ?? 0) + 1 : 0;
  const c = me.contract;
  if (me.fullTime && c && !c.onLoanFrom && c.untilDay - s.day < TALKS_DAYS && c.untilDay > s.day && !(f.lastBeatDay !== undefined && s.day - f.lastBeatDay < 60)) {
    const club = clubById(s, f.clubId)!;
    const comp = competitionOf(sim, club);
    if (comp && age < 35 && ability(sim, me) > levelStandard(club.country, club.ladder, comp) - 1.5 && me.stance !== 'wants_out') {
      f.lastBeatDay = s.day;
      return contractCard(sim, f);
    }
  }
  if (f.lastBeatDay !== undefined && s.day - f.lastBeatDay < BEAT_GAP_DAYS) return undefined;
  const odds = Math.min(1, days / 90) * 0.5;
  let card: Card | undefined;
  if (trustOf(f) < 30 && beatRoll(sim, 'fb_dropped', 0.7)) card = droppedCard(sim, f);
  else if ((f.slump ?? 0) >= 2) card = slumpCard(sim, f);
  else if (me.fullTime && !f.rival && beatRoll(sim, 'fb_rival', odds * 0.4)) card = rivalCard(sim, f);
  if (card) f.lastBeatDay = s.day;
  return card;
}

function contractCard(sim: Sim, f: FootballLife): Card {
  const me = f.me!;
  const agent = ensureAgent(sim, me);
  const club = clubById(sim.state, f.clubId)!;
  const base = multiply(wageAt(sim, f, club), agent ? AGENTS[agent.kind].wage : 1);
  const wage = (x: number) => `${formatMoney(multiply(base, x), { date: sim.state.day, style: 'compact' })} a week`;
  const who = agent ? `${personName(sim.state.npcs[agent.npcId])} has three ways to play it.` : 'The chairman offers you a chair and three ways to play it.';
  return beat(sim, 'football_contract', `Contract talks: ${f.club}`, `${f.club} want you for longer. ${who}`, [
    { id: 'long_minutes', label: 'Long deal, guaranteed minutes', hint: `Four years, ${wage(0.93)}, and a shirt you can count on.`, tags: ['+Minutes', '+Manager trust', '-Wage'] },
    { id: 'short_wage', label: 'Short deal, bigger wage', hint: `One more year, ${wage(1.15)}.`, tags: ['+Wage', '-Security'] },
    { id: 'push_move', label: 'Let it run down', hint: 'Sign nothing. See who rings when it ends.', tags: ['+Transfer chance', '-Manager trust', '-Dressing room'] },
  ]);
}

function slumpCard(sim: Sim, f: FootballLife): Card {
  return beat(sim, 'football_slump', 'A bad run', 'Nothing comes off. The ball bounces off you, and the people behind the dugout have opinions.', [
    { id: 'extra_training', label: 'Extra sessions', hint: 'Stay behind every day until it comes back.', tags: ['+Form', '+Fatigue'] },
    { id: 'sports_psych', label: 'Talk to somebody', hint: 'Two weeks’ pay. The head is a muscle too.', tags: ['+Form', '-Stress', 'Costs cash'] },
    { id: 'go_public', label: 'Talk to the press', hint: 'Say what you think about your service. Loudly.', tags: ['+Scout buzz', '-Manager trust', '+Press heat'] },
  ]);
}

function rivalCard(sim: Sim, f: FootballLife): Card {
  const npc = createNpc(sim, sim.rng.npc, { birthDay: birthDayForAge(sim, sim.rng.npc, Math.max(17, playerAge(sim) - 1)), context: 'work', bond: 'acquaintance', relationship: -10, occupation: 'a footballer' });
  f.rival = { name: `${npc.firstName} ${npc.surname}`, since: sim.state.day };
  const card = beat(sim, 'football_rival', 'Someone wants your shirt', `${npc.firstName} ${npc.surname} signs for ${f.club}, plays your position and has already told a journalist about it.`, [
    { id: 'outwork', label: 'Outwork them', hint: 'First in, last out.', tags: ['+Form', '+Fatigue', 'Keep the shirt'] },
    { id: 'clear_air', label: 'Clear the air', hint: 'A coffee and an honest chat. Rivals can be teammates.', tags: ['+Dressing room', 'Rivalry cools'] },
    { id: 'press_leak', label: 'Brief against them', hint: 'A quiet word to a reporter.', tags: ['-Rival', '-Dressing room', '+Press heat'] },
  ]);
  card.roles = { rival: npc.id };
  return card;
}

function droppedCard(sim: Sim, f: FootballLife): Card {
  const loans = f.tier === 4 && ruleFor(sim, 'loan') && !f.me?.contract?.onLoanFrom;
  return beat(sim, 'football_dropped', 'Dropped', 'Your name is not on the teamsheet. The manager looks at the wall behind you when he says so.', [
    { id: 'knuckle_down', label: 'Knuckle down', hint: 'Say nothing. Train harder. Wait.', tags: ['+Manager trust', 'Slow'] },
    { id: 'demand_answers', label: 'Knock on the manager’s door', hint: 'Ask why. It goes one way or the other.', tags: ['Trust ±10', 'Coin flip'] },
    ...(loans ? [{ id: 'loan', label: 'Ask for a loan move', hint: 'Drop a level and play every week.', tags: ['-Level', '+Minutes', 'Fresh start'] }] : []),
  ]);
}

/** Resolve a career-beat card. */
export function resolveCareerBeat(sim: Sim, card: Card, choiceId: string): { text: string; cards: Card[] } {
  const f = sim.state.player.football;
  if (!f || f.stopped) return { text: 'Football is behind you now.', cards: [] };
  const me = ensureFootball(sim, f);
  const s = sim.state;
  const rng = sim.rng.events;
  switch (card.eventId) {
    case 'football_contract': {
      const agent = me.agent ? AGENTS[me.agent.kind].wage : 1;
      if (choiceId === 'long_minutes') {
        signContract(sim, f, { years: 4, mult: 0.93 * agent, minutes: true });
        nudgeClub(f, { trust: 8 });
        push(f, 'Signed: 4 years, minutes promised');
        return { text: `${formatMoney(me.contract!.weeklyWage, { date: s.day })} a week for four years, and a promise of games. Somebody at home frames the photo.`, cards: [] };
      }
      if (choiceId === 'short_wage') {
        signContract(sim, f, { years: 1, mult: 1.15 * agent });
        nudgeClub(f, { trust: -3 });
        push(f, 'Signed: 1 year, top wage');
        return { text: `One year at ${formatMoney(me.contract!.weeklyWage, { date: s.day })} a week. Next summer is somebody else’s problem.`, cards: [] };
      }
      nudgeClub(f, { trust: -8, mood: -4 });
      push(f, 'Letting the contract run down');
      return { text: 'You sign nothing. The kit man stops saying good morning.', cards: [] };
    }
    case 'football_transfer': {
      // A bid card from a save made before the clubs had names of their own.
      const name = card.roles.bidder;
      const to = (name ? clubByName(s, s.country, name) ?? adoptClub(sim, s.country, ladderOf(sim), name, { level: 2 }) : undefined) ?? findClub(sim, 4, { key: 'old-bid', not: f.clubId });
      if (choiceId === 'move' && to && competitionOf(sim, to)) return { text: completeMove(sim, f, { club: to, kind: 'transfer', terms: { years: 2 } }), cards: [] };
      nudgeClub(f, { trust: choiceId === 'stay_hero' ? 10 : -5 });
      return { text: 'You stay. The bidders find somebody else to watch.', cards: [] };
    }
    case 'football_slump': {
      f.slump = 0;
      if (choiceId === 'extra_training') {
        f.form = clamp(f.form + 10, 0, 100);
        f.fatigue = clamp(f.fatigue + 15, 0, 100);
        return { text: 'Two hundred shots a day after training. It starts going in again, and your legs hate you.', cards: [] };
      }
      if (choiceId === 'sports_psych') {
        addMoney(sim, multiply(me.fullTime && me.contract ? me.contract.weeklyWage : averageWage(sim), me.fullTime ? -2 : -0.5));
        f.form = clamp(f.form + 6, 0, 100);
        s.player.stress = clamp(s.player.stress - 10, 0, 100);
        return { text: 'Six sessions in a quiet room. You stop replaying the misses at three in the morning.', cards: [] };
      }
      f.buzz = clamp(f.buzz + 8, 0, 100);
      nudgeClub(f, { trust: -8 });
      if (s.player.paths.fame.active) s.player.paths.fame.heat = clamp(s.player.paths.fame.heat + 4, 0, 100);
      return { text: 'The interview runs on the back page. Other clubs read it. So does your manager.', cards: [] };
    }
    case 'football_rival': {
      const rivalId = card.roles.rival;
      const npc = rivalId ? s.npcs[rivalId] : undefined;
      if (choiceId === 'outwork') {
        f.form = clamp(f.form + 6, 0, 100);
        f.fatigue = clamp(f.fatigue + 10, 0, 100);
        nudgeClub(f, { trust: 3 });
        return { text: 'You are first in every morning. The shirt stays yours, for now.', cards: [] };
      }
      if (choiceId === 'clear_air') {
        nudgeClub(f, { mood: 6 });
        if (npc) npc.relationship = clamp(npc.relationship + 30, -100, 100);
        f.rival = undefined;
        return { text: 'A coffee turns into a long chat about mothers and hamstrings. Competition, not war.', cards: [] };
      }
      nudgeClub(f, { mood: -8 });
      if (npc) {
        npc.relationship = clamp(npc.relationship - 30, -100, 100);
        npc.grudge = clamp(npc.grudge + 6, 0, 20);
      }
      if (s.player.paths.fame.active) s.player.paths.fame.heat = clamp(s.player.paths.fame.heat + 3, 0, 100);
      return { text: 'A story appears about their attitude. Everyone knows where it came from. They will remember.', cards: [] };
    }
    case 'football_dropped': {
      if (choiceId === 'knuckle_down') {
        nudgeClub(f, { trust: 8 });
        return { text: 'Head down, mouth shut, best in training. The manager notices, slowly.', cards: [] };
      }
      if (choiceId === 'loan') {
        me.stance = 'wants_loan';
        me.stanceDay = s.day;
        return { text: transferBlocked(sim, 'commit') ? 'You ask. He nods at the wall.' : 'He says he will make some calls. For once it sounds true.', cards: [] };
      }
      const won = rng.chance(0.5);
      nudgeClub(f, { trust: won ? 10 : -10, mood: won ? 2 : -4 });
      return { text: won ? 'You say your piece. He respects it. You start on Saturday.' : 'You say your piece. He does not enjoy it. You are not on the bench either.', cards: [] };
    }
  }
  return { text: '', cards: [] };
}

export const CAREER_BEAT_IDS = ['football_contract', 'football_transfer', 'football_slump', 'football_rival', 'football_dropped'] as const;
