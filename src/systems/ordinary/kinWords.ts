/** What illnesses are called in a year and a country, and how a relative's health is put. Words only, never a number. */
import { yearOfDay } from '../../engine/calendar';
import { ageOf, type Sim } from '../../engine/sim';
import type { GameState } from '../../engine/state';
import { illOfCause, knownIlls, learn, personOf, settleKin, unsaidIll, type Ill, type KinState } from '../../npc/heredity';
import { byRegion } from '../../world/countries';

const WORD: Record<Ill, (y: number, us: boolean) => string> = {
  heart: () => 'heart disease', pressure: () => 'high blood pressure', diabetes: () => 'diabetes', breast: () => 'breast cancer', ovary: () => 'ovarian cancer',
  bowel: (_y, us) => (us ? 'colon cancer' : 'bowel cancer'), dementia: () => 'dementia', depression: (y) => (y < 1965 ? 'nerves' : 'depression'), glaucoma: () => 'glaucoma', huntington: () => 'Huntington’s', cystic: () => 'cystic fibrosis',
};
export const illWord = (s: GameState, c: Ill): string => WORD[c](yearOfDay(s.day), byRegion(s.region, { uk: false, us: true, de: false }));
export const ILL_WORD = (c: Ill, sim: Sim): string => illWord(sim.state, c);
export const list = (items: readonly string[]): string => (items.length < 2 ? items[0] ?? '' : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const upper = (t: string): string => t.replace(/^./, (c) => c.toUpperCase());

/** How they died, as the family tells it. */
export function deathSaid(s: GameState, k: KinState, id: string): string {
  const p = personOf(s, k, id);
  if (!p || p.deathDay === undefined) return '';
  const c = illOfCause(p.deathCause);
  const quiet = c && k.people[id]?.ill[c]?.hush && !(k.known[id] ?? []).includes(c);
  return `in ${yearOfDay(p.deathDay)}, at ${ageOf({ ...p } as never, p.deathDay)}${quiet ? ', after “a long illness”' : p.deathCause ? `, ${p.deathCause}` : ''}`;
}
const CANCER: readonly Ill[] = ['breast', 'ovary', 'bowel'];
export function illLine(s: GameState, k: KinState, id: string, only?: readonly Ill[]): string {
  const rec = k.people[id];
  const end = personOf(s, k, id)?.deathDay;
  const died = end === undefined ? undefined : yearOfDay(end);
  return (only ?? knownIlls(s, k, id)).filter((c) => rec?.ill[c]).map((c) => (c === 'cystic' ? `${upper(illWord(s, c))}, from birth.` : `${upper(illWord(s, c))}, ${CANCER.includes(c) || died === yearOfDay(rec!.ill[c]!.since) ? 'in' : 'since'} ${yearOfDay(rec!.ill[c]!.since)}.`)).join(' ');
}
/** One relative, in a line. */
export function kinLine(s: GameState, k: KinState, id: string): string {
  const p = personOf(s, k, id);
  if (!p) return '';
  const known = k.known[id] ?? [];
  const gene = known.includes('gene') ? ` Had a test, and it said yes to ${list((k.people[id]?.tested ?? []).map((t) => illWord(s, ({ hd: 'huntington', brca: 'breast', lynch: 'bowel', cf: 'cystic' } as const)[t])))}.` : '';
  if (id.startsWith('v:') && !known.length && k.people[s.player.id]?.parents.includes(id)) return `Nobody has said who ${p.sex === 'female' ? 'she' : 'he'} was.`;
  if (id.startsWith('v:') && !known.length) return p.deathDay !== undefined && p.deathDay <= s.player.birthDay ? 'Gone before you were born. Nobody has said what of.' : 'You have never been told.';
  const ills = knownIlls(s, k, id);
  if (p.deathDay !== undefined && p.deathDay <= s.day) {
    const c = illOfCause(p.deathCause);
    const others = illLine(s, k, id, ills.filter((x) => x !== c));
    return `${id.startsWith('v:') && !known.includes('story') ? 'Died before you could ask.' : `Died ${deathSaid(s, k, id)}.`}${others ? ` ${others}` : ''}${gene}`;
  }
  const talk = s.ordinary?.gossip?.stories.some((st) => st.kind === 'ill' && st.aboutId === id && st.heard.some((h) => h.id === 'you'));
  const said = talk && unsaidIll(s, id) ? 'People say there is something. Nobody has said so to you.' : '';
  if (ills.length) return `${illLine(s, k, id, ills)}${gene}${said ? ` ${said}` : ''}`;
  return said || `Well, as far as anybody has said.${gene}`;
}

/** A story about somebody's health has been looked into, and is so. */
export function learnFromTalk(sim: Sim, id: string): Ill | undefined {
  const c = unsaidIll(sim.state, id);
  if (c) learn(settleKin(sim), id, c);
  return c;
}
