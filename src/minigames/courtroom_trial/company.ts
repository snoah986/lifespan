/** Everybody in the room, cast once at the start and kept. */
import type { City } from '../../world/historyTypes';
import { byCity } from '../../world/countries';
import { cast, counselOf, judgeOf, jurorsOf } from './cast';
import type { Part } from './caseTypes';
import type { Who } from './people';
import { hasJury } from './skins';
import type { Sim } from './sim';

/** Berlin has no jury: three judges and two lay judges sit in a row and decide together. */

export interface Company {
  readonly judge: Who; readonly deciders: readonly Who[]; readonly counsel: Who; readonly you: Who; readonly officer: Who; readonly clerk: Who; readonly gallery: readonly Who[];
  readonly parts: Readonly<Record<Part, Who>>; readonly witness: Readonly<Record<'a' | 'b', Who>>;
}
export function companyOf(sim: Sim): Company {
  const { year, city, skin } = sim.config; const c = sim.theCase; const seed = sim.seed; const crown = skin.room === 'crown';
  const x = c.mode === 'hearing' ? c.others.x : c.x ?? {}; const y = c.mode === 'hearing' ? c.others.y : {};
  const client = cast(seed + 3, year, city, { hat: 'none', ...c.client });
  const a = c.mode === 'hearing' ? cast(seed + 5, year, city) : cast(seed + 5, year, city, c.easy.look);
  const b = c.mode === 'prosecution' ? client : c.mode === 'hearing' ? cast(seed + 7, year, city) : cast(seed + 7, year, city, c.hard.look);
  const robed = crown || skin.room === 'appeal';
  const judge = judgeOf(seed + 11, year, city, crown ? 'crown' : skin.room === 'appeal' ? 'appeal' : 'plain');
  const bench = (n: number, kind: 'crown' | 'appeal' | 'plain'): Who[] => Array.from({ length: n }, (_, i) => judgeOf(seed + 211 + i * 71, year, city, kind));
  let deciders: Who[];
  if (skin.room === 'appeal') { const [l, r] = bench(2, 'appeal'); deciders = [l!, judge, r!]; }
  else if (skin.room !== 'crown') { const three = jurorsOf(seed + 17, year, city, 3); deciders = three.map((w, i) => ({ ...w, dress: w.female ? 'blouse' as const : i === 1 ? 'suit' as const : w.dress === 'coat' ? 'cardigan' as const : w.dress, hat: 'none' as const })); }
  else if (hasJury(city)) deciders = jurorsOf(seed + 17, year, city, 12);
  else { const [l, r] = bench(2, 'crown'); const lay = jurorsOf(seed + 19, year, city, 2); deciders = [lay[0]!, l!, judge, r!, lay[1]!]; }
  return {
    judge: skin.room === 'crown' || skin.room === 'appeal' ? judge : deciders[1]!, deciders, counsel: counselOf(seed + 23, year, city, robed), you: sim.config.self ? client : counselOf(seed + 29, year, city, robed),
    officer: cast(seed + 31, year, city, { female: false, age: 0.5, dress: 'police', hat: 'none', style: 'crop', specs: 0, build: 1.15 }), clerk: cast(seed + 37, year, city, { hat: 'none', dress: 'suit' }), gallery: jurorsOf(seed + 41, year, city, 5),
    parts: { a, b, c: client, x: cast(seed + 43, year, city, x), y: cast(seed + 47, year, city, y) }, witness: { a, b },
  };
}
