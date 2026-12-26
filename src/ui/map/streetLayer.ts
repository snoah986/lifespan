/**
 * The map's "Turf & heat" facts for one district, read from the crews and cells the simulation keeps
 * (GameState.crimeWorld): who holds which streets, where it is contested, and what happened there lately.
 */
import type { Sim } from '../../engine/sim';
import { cellsOf, crewById, crewTitle } from '../../world/crews';
import { currentTie } from '../../world/streets';

export interface DistrictStreets {
  held: boolean;
  contested: boolean;
  /** The player's own crew (or their syndicate's own crew) holds streets here. */
  yours: boolean;
  /** Short text for the map pin: the crew's name. */
  pin?: string;
  words?: string;
  lines: string[];
}

export function districtStreets(sim: Sim, district: string): DistrictStreets {
  const s = sim.state;
  const mine = currentTie(s.streets)?.crewId;
  const cells = cellsOf(sim.content, s.city).filter((c) => c.district === district);
  const state = new Map((s.crimeWorld?.cells ?? []).map((c) => [c.cellId, c]));
  const lines: string[] = [];
  const names: string[] = [];
  let contested = false;
  let yours = false;
  for (const cell of cells) {
    const now = state.get(cell.id);
    const crew = crewById(sim, now?.ownerCrewId);
    if (now?.contested) contested = true;
    if (!crew || crew.foldedDay !== undefined) continue;
    const title = crewTitle(crew);
    if (crew.id === mine) yours = true;
    if (!names.includes(title)) names.push(title);
    const label = cell.label === district ? 'The middle of it' : cell.label;
    const worst = [...crew.beefs].sort((a, b) => b.heat - a.heat)[0];
    const them = worst && worst.heat >= 45 ? crewById(sim, worst.crewId) : undefined;
    lines.push(`${label}: ${crew.id === mine ? 'your crew' : title}${now?.contested ? ', and somebody else wants it' : ''}${them ? `. At war with ${them.name}` : ''}.`);
  }
  const news = (s.streets?.news ?? []).filter((n) => n.district === district && s.day - n.day < 2 * 365).slice(-2).reverse();
  for (const n of news) lines.push(n.text);
  return {
    held: names.length > 0, contested, yours, lines,
    ...(names.length ? { pin: yours ? 'yours' : names[0]!, words: names.join(', ') } : s.crimeWorld && cells.length ? { words: 'nobody' } : {}),
  };
}
