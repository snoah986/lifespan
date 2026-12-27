/** What is in your pocket when you leave the house: a phone you can use on the pavement, or nothing. */
import type { Sim } from '../../engine/sim';
import { deviceById } from '../goods';

export type PocketPhone = { name: string; kind: 'mobile' | 'smartphone'; online: boolean; apps: boolean };

/** A pocket phone that works. The one in the hall stays in the hall, and a pager only bleeps. */
export function pocketPhone(sim: Sim): PocketPhone | undefined {
  const phone = sim.state.phone;
  const d = deviceById(sim, phone?.deviceId);
  if (!phone || !d || phone.condition <= 0 || (d.kind !== 'mobile' && d.kind !== 'smartphone')) return undefined;
  return { name: d.name, kind: d.kind, online: d.capabilities.includes('internet'), apps: d.capabilities.includes('apps') };
}

/** What each sort of phone opens. A page only shows if this life has reached it. */
const CALLS = ['people'] as const;
const ONLINE = ['world', 'social', 'market'] as const;
const APPS = ['family', 'desk', 'map', 'health', 'shop'] as const;
export type PocketPage = (typeof CALLS)[number] | (typeof ONLINE)[number] | (typeof APPS)[number];

export const pocketPages = (p: PocketPhone, reached: ReadonlySet<string>): PocketPage[] =>
  [...CALLS, ...(p.online ? ONLINE : []), ...(p.apps ? APPS : [])].filter((x) => reached.has(x));
