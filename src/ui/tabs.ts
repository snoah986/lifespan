/**
 * Sub-tab definitions for the Career and Crime workspaces. Kept apart from the components so navigation (labels,
 * ordering and which action belongs where) can be tested without a DOM.
 */
import type { PathId } from '../paths/types';

export type CareerTab = 'overview' | 'notable' | 'market' | 'forces' | 'receipts';

export const CAREER_TABS: readonly { id: CareerTab; label: string; hint: string }[] = [
  { id: 'overview', label: 'Overview', hint: 'Your job, the meters that move it and the plays you can make this month.' },
  { id: 'notable', label: 'Notable careers', hint: 'Scout trials, selection boards, pitches and the rooms that make a name.' },
  { id: 'market', label: 'Job Market', hint: 'What is hiring, what it pays and what your education opened.' },
  { id: 'forces', label: 'Armed Forces & Intelligence', hint: 'Rank, deployments, clearance, medals and crossover.' },
  { id: 'receipts', label: 'Receipts & Reputation', hint: 'The record a boss or an interview actually reads.' },
] as const;

/** Sub-tabs that host an upper-tier path's actions (the other two are crime and fame, with their own tabs). */
export const CAREER_PATH_TABS: Record<'forces', readonly PathId[]> = {
  forces: ['military', 'intelligence'],
};

export function careerTabLabel(id: CareerTab): string {
  return CAREER_TABS.find((tab) => tab.id === id)?.label ?? 'Overview';
}

export type CrimeTab = 'scores' | 'crew' | 'supply' | 'heat' | 'laundry';

export const CRIME_TABS: readonly { id: CrimeTab; label: string; hint: string }[] = [
  { id: 'scores', label: 'Scores & Ops', hint: 'Street hustles, prep and the call you make mid-score.' },
  { id: 'crew', label: 'Crew & Turf', hint: 'Named people, fair cuts, lieutenants and the factions around you.' },
  { id: 'supply', label: 'Supply & OpSec', hint: 'Routes, quality, safehouses, phones and sweeps.' },
  { id: 'heat', label: 'Heat & Stash', hint: 'Police heat, leverage, laundering and how it ends.' },
  { id: 'laundry', label: 'Stash & Wash', hint: 'Hidden cash, laundering, exile and leverage — moved here from Lifestyle.' },
] as const;

/** Which Crime sub-tab an action's group belongs to. Unknown and entry actions go to Scores. */
export function crimeTabForGroup(group: string | undefined): CrimeTab {
  switch (group) {
    case 'Crew and contacts':
    case 'Crew and turf':
      return 'crew';
    case 'Supply and opsec':
      return 'supply';
    case 'Money':
    case 'Heat and stash':
    case 'Legal & escape routes':
      return 'heat';
    default:
      return 'scores';
  }
}

export function crimeTabLabel(id: CrimeTab): string {
  return CRIME_TABS.find((tab) => tab.id === id)?.label ?? 'Scores & Ops';
}
