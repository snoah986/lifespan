/** What is left of being known, for the Chronicle: how far the name went, what was printed, the apps and the money. */
import { yearOfDay } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import type { GameState } from '../engine/state';

const FAR = { street: 0, city: 1, national: 2, international: 3 } as const;

export function fameRecord(state: GameState): string[] {
  const life = state.publicLife;
  if (!life) return [];
  const out: string[] = [];
  const { city, national, international } = life.peak;
  const how = international >= 30 ? 'At the height of it, strangers in other countries knew the name.'
    : national >= 60 ? 'At the height of it, nearly everyone in the country knew the name.'
      : national >= 25 ? 'For a time, the name meant something across the country.'
        : national >= 10 ? 'The name was known here and there across the country.'
          : city >= 15 ? 'The name was known in the city and not much beyond it.' : '';
  if (how && life.knownDay !== undefined) out.push(`${how} It began in ${yearOfDay(life.knownDay)}.`);
  const printed = life.stories.filter((x) => x.coverage.length > 0);
  const best = [...printed].sort((a, b) => FAR[b.area] - FAR[a.area] || b.coverage.length - a.coverage.length || a.day - b.day).slice(0, 6).sort((a, b) => a.day - b.day);
  for (const x of best) out.push(`${yearOfDay(x.day)}: “${x.coverage[0]!.headline}”`);
  const rows = (state.press?.scandals ?? []).length;
  if (rows) out.push(rows === 1 ? 'There was one scandal.' : `There were ${rows} scandals.`);
  const accounts = (state.social?.accounts ?? []).filter((a) => a.posts.length > 0);
  if (accounts.length) {
    const posts = accounts.reduce((n, a) => n + a.posts.length, 0);
    out.push(`${posts} ${posts === 1 ? 'post survives' : 'posts survive'} from ${accounts.length === 1 ? 'one account' : `${accounts.length} accounts`}. The last one says: “${accounts.flatMap((a) => a.posts).sort((a, b) => b.day - a.day)[0]!.caption}”`);
  }
  if (life.earned && life.earned.units > 0n) out.push(`Brands and apps paid ${formatMoney(life.earned, { date: state.day })} for the use of the face.`);
  return out;
}
