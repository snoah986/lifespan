/**
 * Lives that have their own page (DECISIONS #86): sport, spying, performing, crime, the crown, a company. The page keeps
 * the ranks and the ordinary work; this adds what the ordinary big jobs have, which is somebody at the door with
 * something only you can settle, and choices that reach outside the job. Doing well or badly moves the page's own
 * numbers (a manager's trust, a director's opinion, the public, the company's name), never a second set.
 * Words are in data/bigJobs.
 */
import type { Effect, Rung, Seat, SeatMatter } from '../data/bigJobs/types';
import { SEATS } from '../data/bigJobs/seats';
import { log } from '../engine/events';
import { pace, tooSoon, YEAR } from '../engine/pace';
import { clamp, playerAge, type Sim } from '../engine/sim';
import type { BusinessCompany, GameState, Npc, SeatId, SeatState } from '../engine/state';
import { leavePath, nudge, setRank } from '../paths/effects';
import { alive, fill, goes, notice, roll, touch, type PowerView } from './bigJobs';
import { leaveFootball } from './football';
import { nudgeClub } from './footballMatch';
import { feedFame } from './fameLayer';
import { fileIncident } from './investigation';
import { charge, feel, person, short } from './ordinary/kit';

type Said = { ok: boolean; text: string };
const no = (text: string): Said => ({ ok: false, text });
export const SEAT_IDS = Object.keys(SEATS) as SeatId[];

/** The company you run yourself, the biggest first. */
export const ownCompany = (s: GameState): BusinessCompany | undefined =>
  (s.business?.companies ?? []).filter((c) => c.status !== 'exited' && !c.ownerNpcId && c.equityPct > 0).sort((a, b) => b.staff - a.staff)[0];

/** Where somebody stands, from the page that keeps it. Undefined: this is not their life. Reads only. */
export function seatRung(sim: Sim, id: SeatId): Rung | undefined {
  const s = sim.state;
  const p = s.player;
  if (s.ended || playerAge(sim) < 16 || p.paths.crime.busy === 'prison') return undefined;
  const path = p.paths[id === 'spy' ? 'intelligence' : id === 'performer' ? 'fame' : 'crime'];
  switch (id) {
    case 'football': {
      const f = p.football;
      if (!f) return undefined;
      if (f.stopped) { const m = f.after?.manager; return m?.clubId ? (m.role === 'manager' ? 5 : undefined) : undefined; }
      if (!f.me?.contract || f.tier < 2) return undefined;
      return f.me.fullTime ? (f.tier >= 4 ? 4 : 3) : 1;
    }
    case 'sport': {
      const c = s.sport?.career;
      if (!c || c.stage === 'retired' || c.stage === 'grassroots' || c.management) return undefined;
      return c.stage !== 'professional' ? 0 : c.form >= 70 ? 3 : 2;
    }
    case 'spy': return path.active ? path.rank as Rung : undefined;
    case 'performer': return path.active && path.rank >= 1 && path.lane !== 'sports' ? path.rank as Rung : undefined;
    case 'crime': return path.active ? path.rank as Rung : undefined;
    case 'royal': {
      const r = s.royalty;
      if (!r?.active || r.disinherited || r.abdicatedDay !== undefined) return undefined;
      return r.rank === 'monarch' ? 4 : r.rank === 'heir' || r.rank === 'consort' ? 2 : 1;
    }
    case 'business': {
      const c = ownCompany(s);
      if (!c) return undefined;
      return c.public || c.staff >= 1000 ? 4 : c.staff >= 100 ? 3 : c.staff >= 24 ? 2 : c.staff >= 4 ? 1 : 0;
    }
  }
}
export interface SeatView { seat: Seat; rung: Rung; me: SeatState; matter?: SeatMatter }
/** Reads only: a page never writes to a save. */
export function seatView(sim: Sim, id: SeatId): SeatView | undefined {
  const rung = seatRung(sim, id);
  if (rung === undefined) return undefined;
  const seat = SEATS[id];
  const me = sim.state.seats?.[id] ?? { dirt: 0, seen: {} };
  const matter = seat.matters.find((m) => m.id === me.matter?.id);
  return { seat, rung, me, ...(matter ? { matter } : {}) };
}
function kept(sim: Sim, id: SeatId): SeatView | undefined {
  const v = seatView(sim, id);
  if (v) (sim.state.seats ??= {})[id] = v.me;
  return v;
}

/** What people think of you, put where the page itself keeps it. */
function standing(sim: Sim, id: SeatId, d: number): void {
  const s = sim.state;
  const p = s.player;
  switch (id) {
    case 'football': {
      const f = p.football;
      const m = f?.after?.manager;
      if (f?.stopped) { if (m) m.board = clamp(m.board + d, 0, 100); } else if (f) nudgeClub(f, { trust: d, mood: d / 2 });
      return;
    }
    case 'sport': { const c = s.sport?.career; if (c) c.form = Math.round(clamp(c.form + d, 0, 100)); return; }
    case 'spy': nudge(p.paths.intelligence, { standing: d }); return;
    case 'performer': {
      const f = p.paths.fame;
      nudge(f, { standing: d / 2, reputation: d });
      f.love = clamp((f.love ?? 50) + d / 2, 0, 100);
      return;
    }
    case 'crime': nudge(p.paths.crime, { standing: d }); return;
    case 'royal': { const r = s.royalty; if (r) r.publicApproval = clamp(r.publicApproval + d, 0, 100); return; }
    case 'business': { const c = ownCompany(s); if (c) { c.reputation = Math.round(clamp(c.reputation + d, 0, 100)); c.staffMorale = Math.round(clamp(c.staffMorale + d / 2, 0, 100)); } }
  }
}

function apply(sim: Sim, id: SeatId, v: SeatView, e: Effect, n: Npc | undefined, title: string): string {
  if (e.name) standing(sim, id, e.name);
  v.me.dirt = clamp(v.me.dirt + (e.dirt ?? 0), 0, 100);
  touch(sim, e, n);
  const text = fill(e.text, n);
  if (e.news) feedFame(sim, { tag: e.news === 'good' ? 'good_cause' : 'scandal', title, detail: text, about: `seat:${id}:${sim.state.day}`, scale: 0.4 + v.rung * 0.1 });
  return text;
}

export function settleSeat(sim: Sim, id: SeatId, wayId: string): Said {
  const v = kept(sim, id);
  const m = v?.matter;
  const way = m?.ways.find((w) => w.id === wayId);
  if (!v || !m || !way) return no('That has been dealt with.');
  const n = alive(sim, v.me.matter!.npcId);
  const good = goes(sim, v.seat, `seat:${id}:${m.id}`, way.odds);
  delete v.me.matter;
  const text = apply(sim, id, v, good ? way.good : way.bad ?? way.good, n, m.title);
  log(sim, { kind: 'milestone', title: m.title, text, significance: v.rung >= 3 ? 4 : 3, eventId: 'seat', npcIds: n ? [n.id] : [] });
  return { ok: true, text };
}

export function seatPowers(sim: Sim, id: SeatId): PowerView[] {
  const v = seatView(sim, id);
  if (!v) return [];
  return v.seat.powers.filter((p) => p.to === undefined || v.rung <= p.to).map((p) => {
    const later = v.rung < p.from ? v.seat.later[p.from] ?? 'Not yet.' : undefined;
    const reason = later ?? (p.cost ? short(sim, p.cost) : undefined) ?? tooSoon(sim, `seat_${id}_${p.id}`, p.days);
    return { id: p.id, group: p.group, label: p.label, hint: p.hint, ...(reason ? { reason } : {}) };
  });
}
export function useSeatPower(sim: Sim, id: SeatId, powerId: string): Said {
  const view = seatPowers(sim, id).find((p) => p.id === powerId);
  const v = view && kept(sim, id);
  if (!view || !v) return no('That is not open to you.');
  if (view.reason) return no(view.reason);
  const p = v.seat.powers.find((x) => x.id === powerId)!;
  pace(sim, `seat_${id}_${powerId}`, 0); // how long it must rest was checked above
  if (p.cost) charge(sim, p.cost);
  const good = goes(sim, v.seat, `seat:${id}:do:${powerId}`, p.odds);
  const text = apply(sim, id, v, good ? p.good : p.bad ?? p.good, undefined, p.label);
  if (p.group !== 'climb') log(sim, { kind: 'milestone', title: p.label, text, significance: p.group === 'country' ? 4 : 2, eventId: 'seat' });
  return { ok: true, text };
}

/** What the page's own life loses when it comes out. */
function lose(sim: Sim, id: SeatId, out: boolean): string {
  const s = sim.state;
  const p = s.player;
  switch (id) {
    case 'football': case 'sport':
      if (!out) return 'You are fined, and everybody you play against has something to say to you about it.';
      if (id === 'football' && !p.football?.stopped) { leaveFootball(sim, 'Banned from the game.'); return 'You are banned. They ask for your boots back, and then look at them, and say that you can keep them.'; }
      if (id === 'football') { p.football!.after!.manager!.board = 0; return 'The board meets without you.'; }
      if (s.sport?.career) { s.sport.career.stage = 'retired'; s.sport.career.retirementReason = 'Banned from the sport.'; delete s.sport.contract; }
      return 'You are banned, for life. They take your name off the board by the door, and you can still read where it was.';
    case 'spy':
      if (!out) { setRank(sim, 'intelligence', p.paths.intelligence.rank - 1); return 'They move you down a floor, and take the telephone off your desk.'; }
      p.paths.intelligence.burned = true;
      leavePath(sim, 'intelligence');
      return 'You hand in your pass. The man at the door has known you for years, and asks you to sign for it.';
    case 'performer': {
      const f = p.paths.fame;
      f.scandals = (f.scandals ?? 0) + 1;
      if (out && f.rank > 1) { setRank(sim, 'fame', f.rank - 1); f.fallen = true; }
      return out ? 'Your name comes down from the front of a theatre, one letter at a time.' : 'Your agent tells you to go somewhere hot, and to not wave.';
    }
    case 'crime': p.paths.crime.heat = clamp(p.paths.crime.heat + (out ? 35 : 20), 0, 100); return 'There is a van at the end of your road, and it has not sold anybody any flowers.';
    case 'royal': { const r = s.royalty!; r.scandals += 1; r.republicanPressure = clamp(r.republicanPressure + (out ? 14 : 7), 0, 100); r.legitimacy = clamp(r.legitimacy - (out ? 12 : 5), 0, 100); return 'There are people at the gates who have not come to see the guard change.'; }
    case 'business': { const c = ownCompany(s); if (c) c.auditHeat = Math.round(clamp(c.auditHeat + (out ? 45 : 25), 0, 100)); return 'Four people in plain coats would like to use your meeting room, for some months.'; }
  }
}
function fall(sim: Sim, id: SeatId, v: SeatView): void {
  const s = sim.state;
  const [kind, summary] = v.seat.crime;
  const out = v.me.dirt >= 60;
  fileIncident(sim, { kind, place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [s.player.id], severity: out ? 4 : 3, summary, evidence: [{ kind: 'document', strength: Math.round(20 + v.me.dirt * 0.4), heldBy: 'the police', note: 'Dates, sums and initials, and the initials are yours.' }] });
  feel(sim, { stress: 20, happiness: -16 });
  feedFame(sim, { tag: 'scandal', title: 'It has come out', about: `seat:fall:${id}:${s.day}`, scale: 0.5 + v.rung * 0.15 });
  standing(sim, id, -25);
  v.me.dirt = Math.round(v.me.dirt * 0.4);
  delete v.me.matter;
  const text = `${v.seat.fall} ${lose(sim, id, out)}`;
  notice(sim, 'It has come out', text, 'bad');
  log(sim, { kind: 'milestone', title: 'It has come out', text, significance: 5, eventId: 'seat_fall' });
}

export function seatsMonthly(sim: Sim): void {
  const s = sim.state;
  // One new visitor a month at most, however many lives somebody is leading.
  let came = false;
  for (const id of SEAT_IDS) {
    if (seatRung(sim, id) === undefined) continue;
    const v = kept(sim, id)!;
    const { me } = v;
    const rng = roll(sim, `seat:${id}`);
    me.dirt = Math.max(0, me.dirt - 0.25);
    if (me.dirt >= 30 && rng.chance((me.dirt - 25) / 1100)) { fall(sim, id, v); continue; }
    if (me.matter) {
      if (!alive(sim, me.matter.npcId) || s.day - me.matter.day > 100) {
        delete me.matter;
        standing(sim, id, -3);
        if (v.matter) notice(sim, v.matter.title, 'You left it, and somebody else dealt with it. They mentioned that they had.', 'warning');
      }
      continue;
    }
    if (came || !rng.chance(0.14)) continue;
    const lane = s.player.paths.fame.lane;
    const open = v.seat.matters.filter((m) => v.rung >= m.from && v.rung <= m.to && s.day - (me.seen[m.id] ?? -1e6) > 7 * YEAR && (!m.lanes || (lane !== undefined && m.lanes.includes(lane))));
    if (!open.length) continue;
    const m = rng.pick(open);
    const n = person(sim, rng, { from: m.ages[0], to: m.ages[1], job: m.who, context: 'other', ...(m.sex ? { sex: m.sex } : {}) });
    me.matter = { id: m.id, npcId: n.id, day: s.day };
    me.seen[m.id] = s.day;
    came = true;
    notice(sim, m.title, `${fill(m.body, n)} It is waiting for you on your ${PAGE[id]} page.`, 'neutral');
  }
}
const PAGE: Record<SeatId, string> = { football: 'football', sport: 'sport', spy: 'service', performer: 'fame', crime: 'crime', royal: 'royal family', business: 'business' };
