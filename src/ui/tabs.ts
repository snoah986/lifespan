/**
 * Sub-tab definitions for the Career workspace. Kept apart from the components so navigation (labels,
 * ordering and which action belongs where) can be tested without a DOM.
 */

export type CareerTab = 'overview' | 'receipts';

export const CAREER_TABS: readonly { id: CareerTab; label: string; hint: string }[] = [
  { id: 'overview', label: 'Overview', hint: 'Your job, the meters that move it and the plays you can make this month.' },
  { id: 'receipts', label: 'Receipts & Reputation', hint: 'The record a boss or an interview actually reads.' },
] as const;

export function careerTabLabel(id: CareerTab): string {
  return CAREER_TABS.find((tab) => tab.id === id)?.label ?? 'Overview';
}
