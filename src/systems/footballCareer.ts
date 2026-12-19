/**
 * Football career beats: what happens between matchdays once there is a club that pays (non-league and up).
 *
 * - Manager trust (0–100) decides the role: starter, rotation or bench. Bench players get fewer games.
 * - Dressing-room mood (0–100) nudges form and decides how a dressing room reacts to a transfer request.
 * - Contract talks, transfer bids, slumps, a rival for the shirt and being dropped arrive as one card at a time,
 *   with a cooling-off period, so a season is a story rather than a loop of identical matchdays.
 *
 * Pure: rolls use the `events` stream (and `npc` for the rival's name).
 */
import { beatRoll } from '../engine/depthState';
import { log, systemCard } from '../engine/events';
import { addMoney, birthDayForAge, clamp, createNpc, playerAge, type Sim } from '../engine/sim';
import { multiply } from '../engine/money';
import type { Card, FootballLife } from '../engine/state';
import { clubName, moveUp, nextRung, push, tierLabel, weeklyAverage, type FootballTier } from './football';
import type { Region } from '../world/countries';

export type Role = 'starter' | 'rotation' | 'bench';

/** Days between career beats. */
export const BEAT_GAP_DAYS = 150;

export const trustOf = (f: FootballLife): number => f.trust ?? 50;
export const moodOf = (f: FootballLife): number => f.mood ?? 60;

export function roleOf(f: FootballLife): Role {
  if (f.tier < 2) return 'starter';
  const trust = trustOf(f);
  if (f.contract?.minutes && trust >= 30) return trust >= 65 ? 'starter' : 'rotation';
  return trust >= 65 ? 'starter' : trust >= 40 ? 'rotation' : 'bench';
}

export function nudgeClub(f: FootballLife, d: { trust?: number; mood?: number }): void {
  if (d.trust) f.trust = clamp(trustOf(f) + d.trust, 0, 100);
  if (d.mood) f.mood = clamp(moodOf(f) + d.mood, 0, 100);
}

const PRO_CLUBS: Record<Region, readonly string[]> = {
  uk: ['Northbridge City', 'Thamesmead United', 'Kingsferry Rovers', 'Ashworth Albion', 'Wexley Athletic', 'Harbour Town'],
  us: ['Hudson FC', 'Brooklyn Harbor SC', 'Lakeshore United', 'Bay Union', 'Desert Rangers', 'Capital City SC'],
  de: ['SV Spreetal', 'FC Havelland 09', 'Union Moabit', 'Borussia Elbufer', 'Rot-Weiß Rheinau', 'TSV Isartal'],
};

function proClub(sim: Sim, not?: string): string {
  const list = PRO_CLUBS[sim.state.region].filter((c) => c !== not);
  return sim.rng.events.pick(list);
}

function beat(sim: Sim, kind: string, title: string, body: string, choices: Card['choices'], bidder?: string): Card {
  const card = systemCard(sim, kind, { title, body, category: 'career', interrupt: 'people', choices, significance: 3 });
  if (bidder) card.roles = { bidder };
  return card;
}

/** At most one beat per call, after a cooling-off period. Order: crises first, then opportunities. */
export function careerBeat(sim: Sim, f: FootballLife, days: number): Card | undefined {
  const age = playerAge(sim);
  if (f.tier < 2 || age < 16 || f.stopped || f.offer || f.matchday) return undefined;
  const s = sim.state;
  // A slump is counted every check, beat or no beat.
  f.slump = f.form < 35 ? (f.slump ?? 0) + 1 : 0;
  if (f.lastBeatDay !== undefined && s.day - f.lastBeatDay < BEAT_GAP_DAYS) return undefined;
  const odds = Math.min(1, days / 90) * 0.5;
  let card: Card | undefined;
  if (trustOf(f) < 30 && beatRoll(sim, 'fb_dropped', 0.7)) card = droppedCard(sim, f);
  else if ((f.slump ?? 0) >= 2) card = slumpCard(sim, f);
  else if (!f.contract || f.contract.until - s.day < 120) card = beatRoll(sim, 'fb_contract', odds * 1.5) ? contractCard(sim, f) : undefined;
  else if (f.buzz >= 50 && f.form >= 58 && beatRoll(sim, 'fb_transfer', odds)) card = transferCard(sim, f, 'form');
  else if (!f.rival && beatRoll(sim, 'fb_rival', odds * 0.5)) card = rivalCard(sim, f);
  if (card) f.lastBeatDay = s.day;
  return card;
}

function contractCard(sim: Sim, f: FootballLife): Card {
  const renewing = Boolean(f.contract);
  return beat(sim, 'football_contract', renewing ? 'Contract talks' : 'Your first contract', `${f.club} want you on paper. Your agent has three ways to play it.`, [
    { id: 'long_minutes', label: 'Long deal, guaranteed minutes', hint: 'Three years. Less money, a shirt you can count on.', tags: ['+Minutes', '+Manager trust', '-Wage'] },
    { id: 'short_wage', label: 'Short deal, bigger wage', hint: 'One year. More money now, less security.', tags: ['+Wage', '-Security'] },
    { id: 'push_move', label: 'Hold out for a move', hint: 'Let it be known you want out. Bids may come; goodwill goes.', tags: ['+Transfer chance', '-Manager trust', '-Dressing room'] },
  ]);
}

function transferCard(sim: Sim, f: FootballLife, why: 'form' | 'request'): Card {
  const up = nextRung(sim, f.tier, playerAge(sim));
  const bidder = up !== undefined && up > f.tier ? clubName(sim, up) : proClub(sim, f.club);
  return beat(sim, 'football_transfer', 'A bigger club bids', `${bidder} have made an offer${why === 'request' ? ' since you made it known you would listen' : ''}. ${f.club} will let you go for the right fee.`, [
    { id: 'move', label: 'Take the move', hint: 'A bigger stage, more money, and a squad that does not know your name.', tags: ['Step up', '+Wage', 'Bench risk'] },
    { id: 'stay_hero', label: 'Stay and lead', hint: 'Turn it down publicly. The fans sing your name.', tags: ['+Manager trust', '+Dressing room', '-Scout buzz'] },
    { id: 'stay_raise', label: 'Stay, for a raise', hint: 'Use the bid to get paid. The manager remembers who asked.', tags: ['+Wage', '-Manager trust'] },
  ], bidder);
}

function slumpCard(sim: Sim, f: FootballLife): Card {
  return beat(sim, 'football_slump', 'A bad run', `Form ${Math.round(f.form)}. The ball bounces off you. The forums have opinions.`, [
    { id: 'extra_training', label: 'Extra sessions', hint: 'Stay behind every day until it comes back.', tags: ['+Form', '+Fatigue'] },
    { id: 'sports_psych', label: 'See a sports psychologist', hint: 'Two weeks’ pay. The head is a muscle too.', tags: ['+Form', '-Stress', 'Costs cash'] },
    { id: 'go_public', label: 'Talk to the press', hint: 'Say what you think about your service. Loudly.', tags: ['+Scout buzz', '-Manager trust', '+Press heat'] },
  ]);
}

function rivalCard(sim: Sim, f: FootballLife): Card {
  const npc = createNpc(sim, sim.rng.npc, { birthDay: birthDayForAge(sim, sim.rng.npc, Math.max(17, playerAge(sim) - 1)), context: 'work', bond: 'acquaintance', relationship: -10, occupation: 'a footballer' });
  f.rival = { name: `${npc.firstName} ${npc.surname}`, since: sim.state.day };
  const card = beat(sim, 'football_rival', 'Someone wants your shirt', `${npc.firstName} ${npc.surname} signs in the window, plays your position and has already told a journalist about it.`, [
    { id: 'outwork', label: 'Outwork them', hint: 'First in, last out.', tags: ['+Form', '+Fatigue', 'Keep the shirt'] },
    { id: 'clear_air', label: 'Clear the air', hint: 'A coffee and an honest chat. Rivals can be teammates.', tags: ['+Dressing room', 'Rivalry cools'] },
    { id: 'press_leak', label: 'Brief against them', hint: 'A quiet word to a reporter.', tags: ['-Rival', '-Dressing room', '+Press heat'] },
  ]);
  card.roles = { rival: npc.id };
  return card;
}

function droppedCard(sim: Sim, f: FootballLife): Card {
  return beat(sim, 'football_dropped', 'Dropped', `Your name is not on the teamsheet. Manager trust ${Math.round(trustOf(f))}/100.`, [
    { id: 'knuckle_down', label: 'Knuckle down', hint: 'Say nothing. Train harder. Wait.', tags: ['+Manager trust', 'Slow'] },
    { id: 'demand_answers', label: 'Knock on the manager’s door', hint: 'Ask why. It goes one way or the other.', tags: ['Trust ±10', 'Coin flip'] },
    { id: 'loan', label: 'Ask for a loan move', hint: 'Drop a level and play every week.', tags: ['-Level', '+Minutes', 'Fresh start'] },
  ]);
}

/** Resolve a career-beat card. */
export function resolveCareerBeat(sim: Sim, card: Card, choiceId: string): { text: string; cards: Card[] } {
  const f = sim.state.player.football;
  if (!f || f.stopped) return { text: 'Football is behind you now.', cards: [] };
  const s = sim.state;
  const rng = sim.rng.events;
  const week = weeklyAverage(sim);
  switch (card.eventId) {
    case 'football_contract': {
      if (choiceId === 'long_minutes') {
        f.contract = { until: s.day + 3 * 365, wageMult: 0.9, minutes: true };
        nudgeClub(f, { trust: 8 });
        push(f, 'Signed: 3 years, minutes promised');
        return { text: 'Three years and a promise of games. Your agent sighs at the number; your mum frames the photo.', cards: [] };
      }
      if (choiceId === 'short_wage') {
        f.contract = { until: s.day + 365, wageMult: 1.3, minutes: false };
        nudgeClub(f, { trust: -3 });
        addMoney(sim, multiply(week, f.tier === 4 ? 12 : 2));
        push(f, 'Signed: 1 year, top wage');
        return { text: 'One year, the best money in the building, and a signing-on fee. Next summer is somebody else’s problem.', cards: [] };
      }
      f.contract = { until: s.day + 180, wageMult: 1, minutes: false };
      nudgeClub(f, { trust: -12, mood: -6 });
      f.buzz = clamp(f.buzz + 10, 0, 100);
      push(f, 'Asked for a move');
      log(sim, { kind: 'event', title: 'Transfer request', text: `Let it be known at ${f.club} that you want out.`, significance: 2, eventId: 'football_transfer_request' });
      return { text: 'Word gets round by lunch. The kit man stops saying good morning.', cards: rng.chance(0.55) ? [transferCard(sim, f, 'request')] : [] };
    }
    case 'football_transfer': {
      const bidder = card.roles.bidder ?? proClub(sim, f.club);
      if (choiceId === 'move') {
        const up = nextRung(sim, f.tier, playerAge(sim));
        let text: string;
        if (up !== undefined && up > f.tier) text = moveUp(sim, f, up as FootballTier, bidder);
        else {
          f.club = bidder;
          addMoney(sim, multiply(week, f.tier === 4 ? 20 : 3));
          log(sim, { kind: 'milestone', title: `Transfer: ${bidder}`, text: `Signed for ${bidder}.`, significance: 3, eventId: 'football_transfer' });
          text = `You sign for ${bidder}. New city, new shirt, a signing-on fee.`;
        }
        f.trust = 40;
        f.mood = 50;
        f.rival = undefined;
        f.contract = { until: s.day + 2 * 365, wageMult: 1.15, minutes: false };
        push(f, `Transfer: ${bidder}`);
        if (s.player.paths.fame.active) s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) + 2, 0, 100);
        return { text: `${text} Nobody in the dressing room knows your name yet: you start on the bench.`, cards: [] };
      }
      if (choiceId === 'stay_hero') {
        nudgeClub(f, { trust: 10, mood: 8 });
        f.buzz = Math.round(f.buzz * 0.6);
        push(f, `Turned down ${bidder}`);
        return { text: 'You turn it down on camera. The fans make a banner. The scouts find someone else to watch.', cards: [] };
      }
      nudgeClub(f, { trust: -5 });
      f.contract = { until: Math.max(f.contract?.until ?? s.day, s.day + 2 * 365), wageMult: (f.contract?.wageMult ?? 1) + 0.2, minutes: f.contract?.minutes ?? false };
      push(f, 'Stayed, for a raise');
      return { text: 'The bid becomes a pay rise. The manager signs off on it with the face of a man who will remember.', cards: [] };
    }
    case 'football_slump': {
      f.slump = 0;
      if (choiceId === 'extra_training') {
        f.form = clamp(f.form + 10, 0, 100);
        f.fatigue = clamp(f.fatigue + 15, 0, 100);
        return { text: 'Two hundred shots a day after training. It starts going in again, and your legs hate you.', cards: [] };
      }
      if (choiceId === 'sports_psych') {
        addMoney(sim, multiply(week, -2));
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
      if (choiceId === 'demand_answers') {
        const won = rng.chance(0.5);
        nudgeClub(f, { trust: won ? 10 : -10, mood: won ? 2 : -4 });
        return { text: won ? 'You say your piece. He respects it. You start on Saturday.' : 'You say your piece. He does not enjoy it. You are not on the bench either.', cards: [] };
      }
      const down = Math.max(2, f.tier - 1) as FootballTier;
      const loanClub = clubName(sim, down);
      f.trust = 70;
      f.mood = 60;
      push(f, `Loan: ${loanClub}`);
      if (down < f.tier) f.tier = down;
      f.club = loanClub;
      return { text: `A season at ${loanClub}, ${tierLabel(sim, f.tier).toLowerCase()}. You play every week.`, cards: [] };
    }
  }
  return { text: '', cards: [] };
}

export const CAREER_BEAT_IDS = ['football_contract', 'football_transfer', 'football_slump', 'football_rival', 'football_dropped'] as const;
