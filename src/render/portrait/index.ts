/**
 * Portraits as SVG strings, pure and deterministic (docs/UI_DESIGN.md, "Portraits"). This first version draws a
 * monogram disc in a family colour; the part-based ageing portrait replaces the body of `portraitSvg` in phase 3
 * without changing its signature.
 */

export interface PortraitInput {
  id: string;
  firstName: string;
  surname: string;
  sex: 'female' | 'male';
  age: number;
  year: number;
  familyKey?: string;
  dead?: boolean;
}

export function fnv(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function portraitSvg(p: PortraitInput): string {
  const hue = fnv(p.familyKey ?? p.surname) % 360;
  const initials = `${p.firstName[0] ?? ''}${p.surname[0] ?? ''}`.toUpperCase();
  const sat = p.dead ? 0 : 35;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><radialGradient id="g${fnv(p.id)}" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="hsl(${hue} ${sat}% 34%)"/><stop offset="1" stop-color="hsl(${hue} ${sat}% 16%)"/></radialGradient></defs><circle cx="50" cy="50" r="50" fill="url(#g${fnv(p.id)})"/><text x="50" y="50" dy="0.35em" text-anchor="middle" font-family="Newsreader Variable, Georgia, serif" font-size="38" fill="hsl(${hue} 30% 86%)">${esc(initials)}</text></svg>`;
}
