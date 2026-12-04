/**
 * Shared HUD column maths for minigame canvases.
 *
 * Every game draws a left-hand title block and a right-hand readout in the same header row. These
 * helpers split that row into non-overlapping budgets so a long case id, company name or context
 * tag can never run under the meters, at compact (360×280) as well as standard (1280×720) sizes.
 * Pure: no DOM, no canvas.
 */

export interface HudColumns {
  /** True when the header is narrow enough that readouts should use short labels. */
  readonly compact: boolean;
  /** Pixels available to the left-hand block, measured from the header's inner left edge. */
  readonly leftLimit: number;
  /** Pixels available to the right-hand readout. */
  readonly rightLimit: number;
  /** Offset from the header's right edge to the readout's right edge (buttons live here). */
  readonly rightInset: number;
  /** Offset from the header's left edge where the right-hand readout begins. */
  readonly rightStart: number;
}

export interface HudColumnOptions {
  /** Space reserved at the right edge for buttons (default: inner padding only). */
  readonly rightInset?: number;
  /** Width below which readouts switch to short labels. */
  readonly compactAt?: number;
  /** Share of the available width given to the right-hand readout. */
  readonly rightShare?: number;
}

const MIN_LEFT = 48;
const MIN_RIGHT = 40;
const GUTTER = 8;
const EDGE = 11;

/**
 * Split a header into a left title budget and a right readout budget. The two budgets never meet:
 * `leftLimit + gutter <= rightStart` for every width.
 */
export function splitHudColumns(width: number, options: HudColumnOptions = {}): HudColumns {
  const w = Math.max(120, Number.isFinite(width) ? width : 1280);
  const rightInset = Math.min(Math.max(0, options.rightInset ?? EDGE), w * 0.5);
  const compact = w < (options.compactAt ?? 520);
  const share = options.rightShare ?? (compact ? 0.38 : 0.42);
  const available = Math.max(80, w - rightInset - EDGE);
  const rightLimit = Math.max(MIN_RIGHT, Math.min(available - MIN_LEFT - GUTTER, available * share));
  const rightStart = w - rightInset - rightLimit;
  const leftLimit = Math.max(MIN_LEFT, Math.min(rightStart - EDGE - GUTTER, available - rightLimit - EDGE - GUTTER));
  return { compact, leftLimit, rightLimit, rightInset, rightStart };
}

/** Trim a label to a character budget with an ellipsis (a canvas-free safety net for tags). */
export function fitChars(value: string, maxChars: number): string {
  const limit = Math.max(1, Math.floor(maxChars));
  if (value.length <= limit) return value;
  return `${value.slice(0, Math.max(1, limit - 1))}…`;
}

/** Join context tags, dropping empty ones, into one HUD line. */
export function tagLine(tags: ReadonlyArray<string | null | undefined | false>): string {
  return tags
    .filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0)
    .map((tag) => tag.trim())
    .join(' · ');
}
