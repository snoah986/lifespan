/**
 * Low-level path state changes shared by content effects (`path` / `life_path`) and the path systems. No cards and no
 * log lines here (the caller tells the story), so the content resolver can use it without an import cycle.
 */
import { serviceEraBlocker } from './serviceRules';
import { recordCrimeCase } from '../engine/justiceLedger';
import { money } from '../engine/money';
import { ageRuleReason } from '../engine/ageRules';
import { clamp, playerAge, type Sim } from '../engine/sim';
import { MAX_RANK, emptyPath, type PathId, type PathState } from './types';

/** Why the player can't take up a path right now (undefined = they can). Shared by actions and content effects. */
export function joinBlocker(sim: Sim, id: PathId, track: 'enlisted' | 'officer' = 'enlisted'): string | undefined {
  const s = sim.state;
  const p = s.player;
  const age = playerAge(sim);
  const paths = p.paths;
  if (paths[id].active) return 'Already on this path.';
  if (paths.crime.busy === 'prison') return 'Not from a prison cell.';
  const convicted = (paths.crime.convictions ?? 0) > 0;
  switch (id) {
    case 'crime':
      if (ageRuleReason(sim, 'crime')) return 'Too young, even for this.';
      if (paths.intelligence.active) return 'Not while holding a security clearance.';
      return undefined;
    case 'fame':
      if (age < 14) return 'Too young to be taken seriously.';
      return undefined;
    case 'military':
      {
        const era = serviceEraBlocker(p.sex, sim.state.region, sim.state.day, track);
        if (era) return era;
      }
      if (paths.military.disability) return 'Medically discharged; the forces will not take you back.';
      if (paths.intelligence.active) return 'Already in government service.';
      if (p.health < 45) return 'Would not pass the medical.';
      if (track === 'officer') {
        if (age < 18 || age > 29) return 'Officer entry is for ages 18 to 29.';
        if (p.education.level < 2) return 'Officer selection wants A-levels or a degree.';
        if (convicted) return 'A criminal record rules out a commission.';
        return undefined;
      }
      if (age < 16 || age > 33) return 'Recruiting takes ages 16 to 33.';
      if ((paths.crime.convictions ?? 0) > 1) return 'Too many convictions for the recruiting office.';
      return undefined;
    case 'intelligence': {
      if (paths.intelligence.burned) return 'Your cover was blown; the service will not have you back.';
      if (paths.intelligence.joinedDay !== undefined) return 'The service does not rehire.';
      if (age < 21 || age > 40) return 'The service recruits between 21 and 40.';
      if (convicted || paths.crime.active) return 'Vetting would not survive a criminal record.';
      if ((paths.fame.rank ?? 0) >= 3) return 'Far too recognisable.';
      const served = paths.military.peakRank >= 2 || (paths.military.track === 'officer' && paths.military.joinedDay !== undefined);
      if (p.education.level < 3 && !served) return 'Needs a degree, or a decent service record.';
      return undefined;
    }
  }
}

/** Put the player on a path. Returns false when they can't join (see `joinBlocker`). */
export function joinPath(sim: Sim, id: PathId, track: 'enlisted' | 'officer' = 'enlisted'): boolean {
  if (joinBlocker(sim, id, track)) return false;
  const s = sim.state;
  const p = s.player;
  const before = p.paths[id];
  const next: PathState = {
    ...emptyPath(),
    ...before,
    active: true,
    busy: undefined,
    busyUntil: undefined,
    joinedDay: before.joinedDay ?? s.day,
    leftDay: undefined,
    rankSince: s.day,
  };
  switch (id) {
    case 'crime':
      next.stash ??= money(p.money.currency, 0n);
      break;
    case 'fame':
      next.reputation ??= 50;
      break;
    case 'military':
      // A fresh enlistment (or a commission after the ranks) starts at the bottom of the chosen ladder.
      if (before.track !== track || before.leftDay !== undefined) {
        next.rank = 0;
        next.standing = 0;
      }
      next.track = track;
      next.heat = 0;
      p.job = undefined;
      break;
    case 'intelligence':
      next.clearance = 0;
      next.heat = 0;
      p.job = undefined;
      break;
  }
  p.paths[id] = next;
  return true;
}

/** Leave a path. Keeps the record (rank, peak, counts) for the Chronicle and for comeback arcs. */
export function leavePath(sim: Sim, id: PathId): void {
  const path = sim.state.player.paths[id];
  if (!path.active) return;
  path.active = false;
  path.leftDay = sim.state.day;
  if (path.busy !== 'prison') {
    path.busy = undefined;
    path.busyUntil = undefined;
  }
  path.conscript = undefined;
  path.serviceUntil = undefined;
  if (id === 'military' || id === 'intelligence') {
    const u = sim.state.uniform;
    if (u) {
      u.left = sim.state.day;
      const tour = u.tours.at(-1);
      if (tour && tour.to === undefined) tour.to = sim.state.day;
    }
  }
}

export function setRank(sim: Sim, id: PathId, rank: number): void {
  const path = sim.state.player.paths[id];
  path.rank = clamp(rank, 0, MAX_RANK);
  path.peakRank = Math.max(path.peakRank, path.rank);
  path.rankSince = sim.state.day;
}

export function nudge(path: PathState, change: { standing?: number; heat?: number; reputation?: number }): void {
  if (change.standing) path.standing = clamp(path.standing + change.standing, 0, 100);
  if (change.heat) path.heat = clamp(path.heat + change.heat, 0, 100);
  if (change.reputation) path.reputation = clamp((path.reputation ?? 50) + change.reputation, 0, 100);
}

export interface PathEffectSpec {
  path: PathId;
  join?: boolean;
  track?: 'enlisted' | 'officer';
  leave?: boolean;
  standing?: number;
  heat?: number;
  reputation?: number;
  conviction?: boolean;
  flag?: string;
}

/** A conviction a card handed down goes in the same dated ledger as any other, so it can be declared and, in time, spent. */
export function fileConviction(sim: Sim, crimeType: string): void {
  const p = sim.state.player;
  const item = recordCrimeCase(sim, { crimeType });
  item.status = 'convicted';
  item.youth = playerAge(sim) < 18;
  item.recordIds = [`record_${item.caseId}`];
  if (!p.flags.includes('criminal_record')) p.flags.push('criminal_record');
}

/** Apply a content effect. Standing / heat / reputation only move on a path the player is on (or just joined). */
export function applyPathEffect(sim: Sim, fx: PathEffectSpec): void {
  const p = sim.state.player;
  if (fx.join) joinPath(sim, fx.path, fx.track);
  const path = p.paths[fx.path];
  if (path.active) nudge(path, fx);
  if (fx.conviction) {
    const crime = p.paths.crime;
    crime.convictions = (crime.convictions ?? 0) + 1;
    crime.heat = Math.max(0, crime.heat - 20);
    fileConviction(sim, 'court_conviction');
  }
  if (fx.leave) leavePath(sim, fx.path);
  if (fx.flag && !p.flags.includes(fx.flag)) p.flags.push(fx.flag);
}

/** The legacy `life_path` effect (a ±10 nudge on a 0–100 counter), mapped onto the path systems. */
export function applyLegacyLifePath(sim: Sim, fx: { path: PathId; delta: number; flag?: string }): void {
  if (fx.delta > 0) applyPathEffect(sim, { path: fx.path, join: true, standing: fx.delta * 2, flag: fx.flag });
  else applyPathEffect(sim, { path: fx.path, flag: fx.flag });
}
