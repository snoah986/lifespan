/**
 * The place a big job happens in, for the scene painted behind every page. `rank` grows from 0 (the bottom of the job)
 * to 4 (the top), and the picture grows with it. Pure: the drawing is ui/frame/JobScene.tsx.
 */
import { rungOf } from '../data/bigJobs';
import { careerById } from '../data/careers';
import type { GameState } from '../engine/state';
import { footballIsMain } from './footballPay';
import { stepOf } from './lawLadder';
import { worksForTheCrown } from './court';

export type SceneId = 'court' | 'parliament' | 'palace' | 'throne' | 'pitch' | 'arena' | 'hospital' | 'school' | 'newsroom' | 'trading' | 'stage' | 'army' | 'spies' | 'boardroom' | 'station' | 'laboratory';
export type SceneRank = 0 | 1 | 2 | 3 | 4;
export interface JobScene { id: SceneId; rank: SceneRank; /** Seen from the judge's chair. */ bench?: boolean }

const rank = (n: number): SceneRank => Math.max(0, Math.min(4, Math.round(n))) as SceneRank;
const BY_CAREER: Readonly<Record<string, SceneId>> = {
  lawyer: 'court', doctor: 'hospital', nurse: 'hospital', teacher: 'school', journalist: 'newsroom', analyst: 'trading', producer: 'stage', athlete: 'arena', coach: 'arena',
  bank_teller: 'trading', police_officer: 'station', scientist: 'laboratory', midwife: 'hospital', paramedic: 'hospital', dentist: 'hospital', pharmacist: 'hospital', accountant: 'boardroom',
};
/** Whatever is not named here is a cabinet seat. */
const SEAT_RANK: Readonly<Record<string, SceneRank>> = {
  uk_councillor: 0, us_council: 0, de_bvv: 0, us_state_rep: 1, de_mda: 1, uk_mp: 2, us_congress: 2, us_mayor: 2, de_mdb: 2, us_senator: 3, us_governor: 3, de_governing_mayor: 3, uk_pm: 4, us_president: 4, de_chancellor: 4,
};

/** The scene of the life's main work, or undefined when it has none. The biggest job wins. */
export function jobSceneOf(s: GameState): JobScene | undefined {
  const p = s.player;
  if (s.ended || p.paths.crime.busy === 'prison') return undefined;
  if (s.politics?.regime) return { id: 'palace', rank: 4 };
  const seat = s.politics?.office?.officeId;
  if (seat && SEAT_RANK[seat] !== 0) return { id: 'parliament', rank: SEAT_RANK[seat] ?? 3 };
  if (s.law?.active) { const step = stepOf(s.law); return { id: 'court', rank: rank(step >= 6 ? step - 5 : step), ...(step >= 6 ? { bench: true } : {}) }; }
  const f = p.football;
  if (f && !f.stopped && footballIsMain(s)) return { id: 'pitch', rank: rank(f.tier) };
  if (f?.stopped && f.after?.manager?.contract) return { id: 'pitch', rank: f.after.manager.role === 'manager' ? 4 : 1 };
  if (p.paths.intelligence.active) return { id: 'spies', rank: rank(p.paths.intelligence.rank) };
  if (p.paths.military.active) return { id: 'army', rank: rank(p.paths.military.rank) };
  if (s.sport?.isMainCareer && s.sport.career?.stage !== 'retired') return { id: 'arena', rank: s.sport.career?.stage === 'professional' ? 3 : 1 };
  if (worksForTheCrown(s)) return { id: 'throne', rank: 4 };
  if (s.studio?.active) return { id: 'stage', rank: 3 };
  const rung = rungOf(s);
  const scene = p.job && BY_CAREER[p.job.careerId];
  if (scene && careerById(p.job!.careerId)) return { id: scene, rank: rank(rung === undefined ? p.job!.level * 2 : rung * 2 / 3) };
  if (p.paths.fame.active && p.paths.fame.rank >= 1) return { id: 'stage', rank: rank(p.paths.fame.rank) };
  const firms = (s.business?.companies ?? []).filter((c) => c.playerManaged && c.status === 'operating');
  if (s.venture?.active || firms.length) return { id: 'boardroom', rank: rank(firms.length + (firms.some((c) => c.public) ? 2 : 0)) };
  if (seat) return { id: 'parliament', rank: 0 };
  return undefined;
}
