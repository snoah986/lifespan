/**
 * The player in a match: how they play, what the score becomes, and what it does to form, trust and the scouts.
 *
 * Every match the player's club plays goes through `ownMatch`, whether it is played out quietly between steps or
 * decided on a matchday card, so appearances and goals always add up to the results in the table.
 *
 * Pure. Rolls come from the match's own keyed stream.
 */
import { clamp, type Sim } from '../engine/sim';
import type { FootballLife } from '../engine/state';
import type { RandomStream } from '../engine/rng';
import { bell } from './footballClubs';
import { ability, sportEvent, standard } from './footballCore';
import { poisson, type MatchSetting, type OwnMatchFn } from './footballSeason';
import type { MatchComp, OwnMatch } from './footballTypes';

export type Role = 'starter' | 'rotation' | 'bench';

export const trustOf = (f: FootballLife): number => f.trust ?? 50;
export const moodOf = (f: FootballLife): number => f.mood ?? 60;

export function roleOf(f: FootballLife): Role {
  if (f.tier < 2) return 'starter';
  const trust = trustOf(f);
  if (f.contract?.minutes && trust >= 30) return trust >= 60 ? 'starter' : 'rotation';
  return trust >= 60 ? 'starter' : trust >= 35 ? 'rotation' : 'bench';
}

export function nudgeClub(f: FootballLife, d: { trust?: number; mood?: number }): void {
  if (d.trust) f.trust = clamp(trustOf(f) + d.trust, 0, 100);
  if (d.mood) f.mood = clamp(moodOf(f) + d.mood, 0, 100);
}

/** Match rating out of 10: ability against the level, form, tired legs, attitude and the day itself. */
export function rate(sim: Sim, f: FootballLife, rng: RandomStream, swing = 1): number {
  const me = f.me!;
  const gap = clamp(ability(sim, me) - standard(sim, f), -5, 5);
  const attitude = me.attitude === 'graft' ? 0.1 : me.attitude === 'coast' ? -0.15 : 0;
  return clamp(6.5 + gap * 0.42 + (f.form - 50) / 45 - f.fatigue / 140 + attitude + bell(rng) * 0.8 * swing, 3, 10);
}

/** Chance that a goal the team scores is the player's, and that they set one up. */
const SHARE: Record<string, [number, number]> = { forward: [0.34, 0.12], winger: [0.18, 0.22], midfielder: [0.12, 0.2], defender: [0.04, 0.06] };

function split(f: FootballLife, rng: RandomStream, teamGoals: number, rating: number): { goals: number; assists: number } {
  const [g, a] = SHARE[f.me!.positionId] ?? SHARE.forward!;
  const lift = Math.exp((rating - 6.6) * 0.3);
  let goals = 0;
  let assists = 0;
  for (let i = 0; i < teamGoals; i++) {
    const x = rng.next();
    if (x < clamp(g * lift, 0, 0.75)) goals++;
    else if (x < clamp((g + a) * lift, 0, 0.92)) assists++;
  }
  return { goals, assists };
}

export interface Approach {
  swing?: number;
  bonus?: number;
  /** Rating is set, whatever the day brought (came off early). */
  fixed?: number;
  /** Multipliers on what each side is expected to score from here. */
  attack?: number;
  risk?: number;
  /** The score when the choice was made, and the share of the match still to play. */
  from?: [number, number];
  left?: number;
  /** Goals and assists from key moments played by hand or resolved from skill. */
  moments?: { goals: number; assists: number };
}

/** Whether the player gets on: the teamsheet, unless a contract or the level says otherwise. */
const PLAYS: Record<Role, number> = { starter: 0.97, rotation: 0.72, bench: 0.38 };

/** The function that plays our match. `available` false: hurt, so the team goes without. */
export function ownMatch(sim: Sim, f: FootballLife, available: boolean, how: Approach = {}): OwnMatchFn {
  return (at) => {
    const rng = at.rng;
    const picked = rng.chance(PLAYS[roleOf(f)]);
    const [gf0, ga0] = how.from ?? [0, 0];
    const left = how.left ?? 1;
    // A matchday card means the manager has already picked you.
    if (!available || (!picked && !how.from)) return { gf: gf0 + poisson(rng, at.expectFor * left), ga: ga0 + poisson(rng, at.expectAgainst * left) };
    const rating = how.fixed ?? clamp(rate(sim, f, rng, how.swing) + (how.bonus ?? 0), 3, 10);
    const extra = how.moments ?? { goals: 0, assists: 0 };
    const open = how.moments ? 0.6 : 1;
    const later = poisson(rng, at.expectFor * left * open * (how.attack ?? 1) * Math.exp((rating - 6.5) * 0.09));
    const against = poisson(rng, at.expectAgainst * left * (how.risk ?? 1) * Math.exp(-(rating - 6.5) * 0.05));
    const mine = how.fixed ? { goals: 0, assists: 0 } : split(f, rng, later, rating);
    const goals = mine.goals + extra.goals;
    const assists = mine.assists + extra.assists;
    const final = clamp(rating + (how.moments ? extra.goals * 0.5 + extra.assists * 0.3 : goals > 1 ? 0.3 : 0), 3, 10);
    return { gf: gf0 + later + extra.goals + extra.assists, ga: ga0 + against, rating: Math.round(final * 10) / 10, goals, assists };
  };
}

/** Everything a finished match changes about the player. `weight` is how closely it was watched. */
export function afterMatch(sim: Sim, f: FootballLife, m: OwnMatch, weight: { form: number; buzz: number; trust: number }): void {
  if (m.rating === undefined) return;
  const me = f.me!;
  const debut = f.season?.kind === 'league' && !me.events.some((e) => e.kind === 'debut' && e.clubId === f.clubId);
  f.apps++;
  f.goals += m.goals ?? 0;
  f.form = clamp(f.form + (m.rating - 6.4) * weight.form, 0, 100);
  f.buzz = clamp(f.buzz + Math.max(0, m.rating - 6.7) * weight.buzz, 0, 100);
  if (m.rating >= 8) f.standouts++;
  if (f.tier >= 2) nudgeClub(f, { trust: (m.rating - 6.35) * weight.trust, mood: m.won ? 0.4 : m.gf === m.ga ? 0 : -0.4 });
  const score = scoreLine(m);
  if (debut) sportEvent(sim, me, 'debut', `First game for ${f.club}: ${score}.`, { day: m.day, clubId: f.clubId, value: Math.round(m.rating * 10) });
  if ((m.goals ?? 0) >= 3) sportEvent(sim, me, 'goal', `${m.goals === 3 ? 'A hat-trick' : `${m.goals} goals`} against ${m.opponent}: ${score}.`, { day: m.day, clubId: f.clubId, value: m.goals });
  else if (m.rating >= 8.8 && f.tier >= 2) sportEvent(sim, me, 'rating', `Best player on the pitch against ${m.opponent}: ${score}.`, { day: m.day, clubId: f.clubId, value: Math.round(m.rating * 10) });
  if (m.note?.includes('winners')) {
    sportEvent(sim, me, 'trophy', `Won the ${f.season?.kind === 'league' ? cupTitle(f) : 'cup'} with ${f.club}, ${score} against ${m.opponent}.`, { day: m.day, clubId: f.clubId });
  }
}
const cupTitle = (f: FootballLife) => (f.clubId?.startsWith('de') ? 'Pokal' : f.clubId?.startsWith('us') ? 'Open Cup' : 'National Cup');

/** "won 2–1", "lost 0–3", "drew 1–1". */
export function scoreLine(m: Pick<OwnMatch, 'gf' | 'ga'>): string {
  const word = m.gf > m.ga ? 'won' : m.gf < m.ga ? 'lost' : 'drew';
  return `${word} ${m.gf}–${m.ga}`;
}

export const COMP_WORD: Record<MatchComp, string> = { league: 'League', cup: 'Cup', school: 'School' };

/** The score a card opens on: what has happened by the time the choice is made. */
export function openingScore(at: MatchSetting, minutesGone: number): [number, number] {
  const share = minutesGone / 90;
  return [poisson(at.rng, at.expectFor * share), poisson(at.rng, at.expectAgainst * share)];
}
