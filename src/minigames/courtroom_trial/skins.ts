/** Which hearing this is. Every job and case the engine sends lands on one of five courts and one of four games. */
import { byCity } from '../../world/countries';
import type { City } from '../../world/historyTypes';
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput, MinigameVerdict } from '../types';

/** Cross-examine, build the case, find it on the page, or answer for yourself. */
export type Mode = 'defence' | 'prosecution' | 'tribunal' | 'hearing';

/** Twelve ordinary people, or in Berlin a bench: three judges with a lay judge at either end. */
export const hasJury = (city: City): boolean => byCity(city, { london: true, new_york: true, berlin: false });

export type CourtSkinId = 'criminal_defense' | 'prosecution_brief' | 'civil_regulatory' | 'prison_parole' | 'prison_appeal';
export interface CourtSkin {
  readonly id: CourtSkinId;
  readonly mode: Mode;
  readonly room: 'crown' | 'tribunal' | 'prison' | 'appeal';
  readonly attributes: readonly VisibleAttributeId[];
  readonly verdictWin: MinigameVerdict;
  readonly verdictLoss: MinigameVerdict;
  /** What to do, in a breath. */
  readonly hint: string;
}

export const COURT_SKINS: Readonly<Record<CourtSkinId, CourtSkin>> = {
  criminal_defense: { id: 'criminal_defense', mode: 'defence', room: 'crown', attributes: ['analytical', 'publicSpeaking', 'stressTolerance'], verdictWin: 'acquitted', verdictLoss: 'convicted', hint: 'Catch the lie. Hold up what disproves it.' },
  prosecution_brief: { id: 'prosecution_brief', mode: 'prosecution', room: 'crown', attributes: ['analytical', 'publicSpeaking', 'memory', 'stressTolerance'], verdictWin: 'convicted', verdictLoss: 'acquitted', hint: 'Pin the pictures up in the order it happened.' },
  civil_regulatory: { id: 'civil_regulatory', mode: 'tribunal', room: 'tribunal', attributes: ['analytical', 'empathy', 'publicSpeaking'], verdictWin: 'settled', verdictLoss: 'denied', hint: 'Find the spot on the page that proves them wrong.' },
  prison_parole: { id: 'prison_parole', mode: 'hearing', room: 'prison', attributes: ['empathy', 'publicSpeaking', 'stressTolerance'], verdictWin: 'paroled', verdictLoss: 'denied', hint: 'Look at who asked. Tell the truth in their photograph.' },
  prison_appeal: { id: 'prison_appeal', mode: 'hearing', room: 'appeal', attributes: ['analytical', 'publicSpeaking', 'memory', 'stressTolerance'], verdictWin: 'acquitted', verdictLoss: 'denied', hint: 'Look at who asked. Tell the truth in their photograph.' },
};

const RULES: readonly (readonly [RegExp, CourtSkinId])[] = [
  [/appeal|appellate|fresh_evidence|miscarriage|recant/, 'prison_appeal'],
  [/prosecut|(^|_)cps(_|$)|district_attorney|(^|_)da(_|$)/, 'prosecution_brief'],
  [/parole|prison|board|disciplinary|probation/, 'prison_parole'],
  [/civil|regulatory|enforcement|(^|_)fca(_|$)|(^|_)sec_|negligence|probate|contract|medical|scaffold|employment/, 'civil_regulatory'],
  [/criminal|crown|sdny|defen[cs]e|barrister|old_bailey/, 'criminal_defense'],
];
const match = (key: string): CourtSkinId | undefined => RULES.find(([r]) => r.test(key))?.[1];

/** The skin decides; the job only when the skin says nothing a court would recognise. */
export function resolveCourtSkin(input: MinigameInput): CourtSkin {
  return COURT_SKINS[match(input.skin.id.toLowerCase()) ?? match(input.skin.jobId.toLowerCase()) ?? 'civil_regulatory'];
}
/** At a real parole board the person in the chair is you; an advocate sits beside a client. */
export const speaksForSelf = (input: MinigameInput): boolean => input.skin.jobId === 'parole_board';
