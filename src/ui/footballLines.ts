/**
 * Last matches shown on the football screens (B-PT-06): only real match lines, not the engine's summary lines
 * such as "4 games · best 10.0".
 */
const SUMMARY_LINE = /\bgames?\s*·\s*best\b/i;

export function matchLines(recent: readonly string[], limit = 4): string[] {
  return recent.filter((line) => line.trim().length > 0 && !SUMMARY_LINE.test(line)).slice(-limit).reverse();
}
