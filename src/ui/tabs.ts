/**
 * Sub-tab definitions for the Career workspace. Kept apart from the components so navigation (labels,
 * ordering and which action belongs where) can be tested without a DOM.
 */
import type { PathId } from '../paths/types';

export type CareerTab = 'overview' | 'forces' | 'receipts';

export const CAREER_TABS: readonly { id: CareerTab; label: string; hint: string }[] = [
  { id: 'overview', label: 'Overview', hint: 'Your job, the meters that move it and the plays you can make this month.' },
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
