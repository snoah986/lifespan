/** What a street keyboard shortcut does, decided from the key and what has focus. Pure so it can be tested. */
export interface KeyLike { key: string; ctrlKey?: boolean; metaKey?: boolean; repeat?: boolean }
export interface KeyContext {
  /** Out of sight behind a page or question. */
  hidden: boolean;
  phoneOut: boolean;
  chartOpen: boolean;
  /** Focus is in a text field, so letters belong to the field, not to shortcuts. */
  typing: boolean;
}
export type StreetKeyAction = 'close-map' | 'close-phone' | 'toggle-pause' | 'phone' | 'toggle-map' | 'toggle-mini-map' | 'none';

export function streetKey(e: KeyLike, at: KeyContext): StreetKeyAction {
  if (at.hidden) return 'none';
  // Escape always backs out of the top thing first, even while typing in the map search.
  if (e.key === 'Escape') return at.chartOpen ? 'close-map' : at.phoneOut ? 'close-phone' : 'toggle-pause';
  if (e.repeat || e.ctrlKey || e.metaKey || at.typing) return 'none';
  const k = e.key.toLowerCase();
  if (k === 'p') return at.chartOpen ? 'none' : 'phone';
  if (k === 'm') return at.phoneOut ? 'none' : 'toggle-map';
  if (k === 'v') return at.chartOpen ? 'none' : 'toggle-mini-map';
  return 'none';
}
