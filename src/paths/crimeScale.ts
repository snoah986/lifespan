/**
 * Crime at scale (the Crime tab's model): tier, heat stages, prep, delegation doctrine, factions, supply, safehouses,
 * OpSec, laundering capacity and the endgame. Kept pure and separate from crime.ts so the tab, the actions and the
 * tests read the same numbers.
 *
 * Nothing here rolls dice: the functions return odds, rates and thresholds; crime.ts applies them through the
 * seeded `events` stream.
 */
import type { PathState } from './types';
import type { Day } from '../engine/calendar';

export interface CrimeTier {
  index: number;
  label: string;
  /** Everyday phrase for the scale of the operation. */
  scale: string;
  crewCap: number;
  lieutenantCap: number;
  /** Squads a lieutenant can run at this tier (0 before lieutenants exist). */
  squadCap: number;
}

export const CRIME_TIERS: readonly CrimeTier[] = [
  { index: 0, label: 'Street', scale: 'you and a phone full of numbers', crewCap: 2, lieutenantCap: 0, squadCap: 0 },
  { index: 1, label: 'Crew', scale: 'a small crew with a van', crewCap: 4, lieutenantCap: 1, squadCap: 1 },
  { index: 2, label: 'Organised', scale: 'a firm with names people know', crewCap: 6, lieutenantCap: 2, squadCap: 2 },
  { index: 3, label: 'Syndicate', scale: 'cells working lanes across the city', crewCap: 10, lieutenantCap: 4, squadCap: 4 },
  { index: 4, label: 'Cartel', scale: 'blocks, borders and people who never meet you', crewCap: 16, lieutenantCap: 6, squadCap: 8 },
] as const;

/** Tier from rank, headcount and fronts; scale follows what you actually run, not just the title. */
export function crimeTier(path: PathState): CrimeTier {
  const headcount = (path.crew?.length ?? 0) + (path.crimeScale?.squads ?? 0) * 3 + (path.fronts?.length ?? 0);
  const score = Math.max(path.rank, Math.floor(headcount / 3), (path.crimeScale?.lieutenants ?? 0) > 0 ? 2 : 0);
  return CRIME_TIERS[Math.max(0, Math.min(CRIME_TIERS.length - 1, score))]!;
}

export interface HeatStage {
  index: number;
  label: string;
  /** What the player can expect next, in plain words. */
  pressure: string;
  /** Multiplier on the chance of a taskforce/raid event. */
  raidRisk: number;
}

export const HEAT_STAGES: readonly HeatStage[] = [
  { index: 0, label: 'On the radar', pressure: 'A name in a file. Nothing moves unless you make it move.', raidRisk: 0 },
  { index: 1, label: 'Surveillance and wiretaps', pressure: 'Phones are dull, the same car passes twice. Errors travel further.', raidRisk: 0.03 },
  { index: 2, label: 'Raids and charges', pressure: 'Doors come off hinges. Somebody in the crew is already talking.', raidRisk: 0.09 },
  { index: 3, label: 'Bail, trial and sentence', pressure: 'The case is in front of a judge. Everything you own is evidence.', raidRisk: 0.16 },
] as const;

/** Heat stage from the police-heat number, with a taskforce pushing everything up a notch. */
export function heatStage(path: PathState): HeatStage {
  const heat = path.heat + (path.crimeScale?.taskforce ? 12 : 0);
  const index = heat >= 85 ? 3 : heat >= 55 ? 2 : heat >= 25 ? 1 : 0;
  return HEAT_STAGES[index]!;
}

/** Prep beats: each one adds a little to the odds of a big score, up to a ceiling. */
export const PREP_BEATS = [
  { id: 'casing', label: 'Case the place', hint: 'Cameras, doors, who leaves when. Less surprise, better odds.' },
  { id: 'gear', label: 'Sort the gear', hint: 'Tools, masks, a clean set of plates. Costs money; saves a job.' },
  { id: 'getaway', label: 'Plan the way out', hint: 'Two routes, one driver who knows both. Less heat on the way home.' },
] as const;

export type PrepBeat = (typeof PREP_BEATS)[number]['id'];

export function prepLevel(path: PathState): number {
  const prep = path.prep;
  return (prep?.casing ?? 0) + (prep?.gear ?? 0) + (prep?.getaway ?? 0);
}

/** +4 percentage points per prep beat, capped at +12. */
export function prepBonus(path: PathState): number {
  return Math.min(0.12, prepLevel(path) * 0.04);
}

export function clearPrep(path: PathState): void {
  path.prep = { casing: 0, gear: 0, getaway: 0 };
}

export type DoctrineId = 'tight' | 'balanced' | 'hands_off';

export const DOCTRINES: Record<DoctrineId, { label: string; hint: string; income: number; loyalty: number; control: number }> = {
  tight: { label: 'Tight grip', hint: 'You sign off everything. Less skim, less initiative, more control.', income: 0.92, loyalty: -1, control: 12 },
  balanced: { label: 'Balanced autonomy', hint: 'Lieutenants run the day-to-day; you set the lines.', income: 1, loyalty: 1, control: 4 },
  hands_off: { label: 'Hands-off, high cut', hint: 'They run it all and pay you. More money, less loyalty, less control.', income: 1.14, loyalty: -2, control: -6 },
};

export function doctrineOf(path: PathState): DoctrineId {
  return path.crimeScale?.doctrine ?? 'balanced';
}

export function doctrineEffect(path: PathState): (typeof DOCTRINES)[DoctrineId] {
  return DOCTRINES[doctrineOf(path)];
}

/** How many lieutenants this tier allows and how many squads they can command. */
export function delegationCapacity(path: PathState): { lieutenants: number; squads: number } {
  const tier = crimeTier(path);
  return { lieutenants: tier.lieutenantCap, squads: tier.squadCap };
}

/** A lieutenant's squad output per month, in weeks of average earnings (before doctrine). */
export function squadYield(path: PathState): number {
  const scale = path.crimeScale;
  return Math.max(0, (scale?.squads ?? 0) * (0.6 + (scale?.turf ?? 0) / 100));
}

export interface FactionDef {
  id: string;
  name: string;
  strength: string;
  want: string;
}

/** Three slots for rivals. The names and words here are only what an old save shows until its first month passes: from then
 * on each slot is a real crew of the city, with its own name and ground (paths/street.ts `syncRivals`). */
export const FACTIONS: readonly FactionDef[] = [
  { id: 'kestrels', name: 'The Kestrels', strength: 'Fast street crews and a fleet of scooters', want: 'The corner trade and quick money' },
  { id: 'docks', name: 'Dockside Union', strength: 'Containers, cranes and customs paperwork', want: 'The import lanes and a quiet port' },
  { id: 'brass', name: 'The Brass', strength: 'Bent coppers and court clerks', want: 'A cut and no headlines' },
] as const;

export interface FactionView extends FactionDef {
  relation: number;
  stance: 'hostile' | 'wary' | 'neutral' | 'friendly' | 'allied';
  diplomacy: 'allied' | 'truce' | 'cold_war' | 'open_war' | 'neutral';
  pactUntil?: Day;
}

export function factionStance(relation: number): FactionView['stance'] {
  return relation <= -50 ? 'hostile' : relation < -10 ? 'wary' : relation < 20 ? 'neutral' : relation < 50 ? 'friendly' : 'allied';
}

export function factionDiplomacy(path: PathState, factionId: string, day: Day): FactionView['diplomacy'] {
  const relation = path.crimeScale?.factions[factionId] ?? 0;
  const pact = path.crimeScale?.factionPacts?.[factionId];
  if (pact && pact.until > day) return pact.kind === 'alliance' ? 'allied' : 'truce';
  if (relation <= -60) return 'open_war';
  if (relation < 0) return 'cold_war';
  if (relation >= 60) return 'allied';
  return 'neutral';
}

export function factionsOf(path: PathState, day: Day = 0): FactionView[] {
  const relations = path.crimeScale?.factions ?? {};
  const rivals = path.crimeScale?.rivals;
  return FACTIONS.filter((f) => !rivals || rivals[f.id]).map((slot) => {
    const r = rivals?.[slot.id];
    const f = r ? { id: slot.id, name: r.name, strength: `${r.people} people who matter, on ${r.ground}`, want: 'To be left alone on their own ground' } : slot;
    const relation = relations[f.id] ?? 0;
    const pact = path.crimeScale?.factionPacts?.[f.id];
    const activePact = pact && pact.until > day ? pact : undefined;
    return { ...f, relation, stance: factionStance(relation), diplomacy: factionDiplomacy(path, f.id, day), ...(activePact ? { pactUntil: activePact.until } : {}) };
  });
}

/** What a rival slot is called: the crew's own name. */
export function rivalName(path: PathState, id: string): string {
  return path.crimeScale?.rivals?.[id]?.name ?? FACTIONS.find((f) => f.id === id)?.name ?? 'a rival firm';
}

/** Two factions with a warm relationship form a coalition that closes the lanes to everyone else. */
export function coalition(factions: FactionView[]): string | undefined {
  const allied = factions.filter((f) => f.relation >= 30);
  return allied.length >= 2 ? `${allied.map((f) => f.name).join(' and ')} are talking.` : undefined;
}

/** A faction will trade if it is not hostile. */
export function canTrade(faction: FactionView): boolean {
  return faction.relation > -10;
}

/** Poaching a lieutenant works best from a faction that trusts you and against one that does not. */
export function poachOdds(target: FactionView, path: PathState): number {
  const base = 0.2 + target.relation / 400 + (path.crimeScale?.turf ?? 0) / 400;
  return Math.max(0.05, Math.min(0.7, base));
}

export type SupplyRoute = 'local' | 'import';

export const SUPPLY_ROUTES: Record<SupplyRoute, { label: string; hint: string; margin: number; heat: number; minTier: number }> = {
  local: { label: 'Local sourcing', hint: 'Cheap and small. No customs, no cranes, no headlines.', margin: 0.75, heat: 3, minTier: 0 },
  import: { label: 'Import route', hint: 'A container through the docks. Big margin, big interest from customs.', margin: 1.35, heat: 12, minTier: 2 },
};

/** Cutting the product raises margin and lowers quality; quality keeps the repeat custom. */
export function supplyEconomics(route: SupplyRoute, quality: number): { margin: number; blowback: number; quality: number } {
  const cut = 0.55 + (100 - Math.max(0, Math.min(100, quality))) / 140;
  const base = SUPPLY_ROUTES[route];
  return { margin: base.margin * (1 + (cut - 0.7) * 0.8), blowback: Math.max(0, (70 - quality) / 100), quality };
}

export interface OpsecState {
  burners: number;
  encryption: number;
  sweeps: number;
}

export function opsecOf(path: PathState): OpsecState {
  return path.crimeScale?.opsec ?? { burners: 0, encryption: 0, sweeps: 0 };
}

/** Fill in the scale block on a path that has never used it, so actions can write to it safely. */
export function ensureScale(path: PathState): NonNullable<PathState['crimeScale']> {
  const scale = (path.crimeScale ??= {
    doctrine: 'balanced',
    lieutenants: 0,
    squads: 0,
    turf: 20,
    safehouses: 0,
    opsec: { burners: 0, encryption: 0, sweeps: 0 },
    supply: { route: 'local', quality: 70 },
    factions: {},
    factionPacts: {},
  });
  scale.factionPacts ??= {};
  return scale;
}

/** 0–1 protection from evidence-led raids; OpSec decays a little every month when it is not maintained. */
export function opsecProtection(path: PathState): number {
  const o = opsecOf(path);
  return Math.min(0.7, o.burners * 0.05 + o.encryption * 0.08 + o.sweeps * 0.04 + (path.crimeScale?.safehouses ?? 0) * 0.04);
}

export function safehouseCapacity(path: PathState): number {
  return path.crimeScale?.safehouses ?? 0;
}

/** Heat pressure after OpSec: the raid chance is reduced by the protection, never below zero. */
export function taskforceRisk(path: PathState): number {
  const stage = heatStage(path);
  const exposure = path.crimeScale?.taskforce ? 1.6 : 1;
  return Math.max(0, stage.raidRisk * exposure * (1 - opsecProtection(path)));
}

export interface CorruptionOffer {
  id: 'port' | 'detective' | 'politician';
  label: string;
  costWeeks: number;
  minTier: number;
  maxHeat: number;
  /** What it buys. */
  effect: string;
  /** Chance it sticks, before taskforce/leaks. */
  odds: number;
}

export const CORRUPTION_OFFERS: readonly CorruptionOffer[] = [
  { id: 'port', label: 'A port or border official', costWeeks: 24, minTier: 2, maxHeat: 70, effect: 'Import routes move with fewer inspections.', odds: 0.6 },
  { id: 'detective', label: 'A detective on the taskforce', costWeeks: 40, minTier: 3, maxHeat: 85, effect: 'Wiretaps are late, warrants get lost.', odds: 0.4 },
  { id: 'politician', label: 'A compromised councillor', costWeeks: 60, minTier: 4, maxHeat: 95, effect: 'Licensing, planning and a friendly word with the police board.', odds: 0.3 },
] as const;

/** Which leverage is on offer at this tier and heat, and how likely it is to survive scrutiny. */
export function corruptionOffers(path: PathState): (CorruptionOffer & { available: boolean; reason?: string; realOdds: number })[] {
  const tier = crimeTier(path);
  const heat = path.heat;
  const penalty = (path.crimeScale?.taskforce ? 0.2 : 0) + heat / 400;
  return CORRUPTION_OFFERS.map((offer) => {
    const reason = tier.index < offer.minTier
      ? `${CRIME_TIERS[offer.minTier]!.label} scale needed.`
      : heat > offer.maxHeat
        ? 'Too hot: nobody senior will take the meeting.'
        : undefined;
    return { ...offer, available: reason === undefined, ...(reason ? { reason } : {}), realOdds: Math.max(0.05, offer.odds - penalty) };
  });
}

/** Local bribes only work while the street is still lukewarm. */
export function localBribeAvailable(path: PathState): boolean {
  return path.heat < 55 && !path.crimeScale?.taskforce;
}

/** How much dirty cash a month's fronts and businesses can clean, as a fraction of the stash. */
export function launderingRate(path: PathState): number {
  const fronts = path.fronts?.length ?? 0;
  const companies = path.cleanBusinesses ?? 0;
  const doctrine = doctrineEffect(path).income;
  return Math.min(0.85, fronts * 0.18 + companies * 0.1) * doctrine;
}

/** The share of the stash that can be cleaned this month. Zero with no front and no clean business. */
export function launderable(path: PathState, stashUnits: bigint): bigint {
  const rate = launderingRate(path);
  if (rate <= 0) return 0n;
  return BigInt(Math.floor(Number(stashUnits) * rate));
}

/** Taskforces form on their own when heat stays high; OpSec and a low profile push them back. */
export function taskforceForms(path: PathState, roll: number): boolean {
  if (path.crimeScale?.taskforce) return path.heat < 45 && roll > 0.8;
  return path.heat >= 70 && roll < 0.12 + path.heat / 600 && opsecProtection(path) < 0.25;
}

export type EndgameId = 'legit' | 'exile' | 'evidence' | 'coup' | 'succession';

export interface EndgameOption {
  id: EndgameId;
  label: string;
  hint: string;
  minTier: number;
  minHeat?: number;
  /** What it does to the rest of the life. */
  effect: string;
}

export const ENDGAME_OPTIONS: readonly EndgameOption[] = [
  { id: 'legit', label: 'Go legit', hint: 'Sell up, keep the clean businesses and walk into daylight.', minTier: 2, effect: 'Crime ends. Business and career keep going; the record stays.' },
  { id: 'exile', label: 'Lay low abroad', hint: 'Leave the city, the crew and the name behind.', minTier: 0, effect: 'Crew and fronts are lost. Heat resets; the money comes with you.' },
  { id: 'evidence', label: "Turn state's evidence", hint: 'Trade names for protection. Nobody in the life will speak to you again.', minTier: 1, minHeat: 40, effect: 'Cases close, heat falls, crew and factions turn hostile.' },
  { id: 'coup', label: 'Let the lieutenants take over', hint: 'Hand the firm to the inner circle — if they still trust you.', minTier: 3, effect: 'A lieutenant inherits the operation. You keep a cut or nothing.' },
  { id: 'succession', label: 'Name a successor', hint: 'Retire at the top and leave the machine to someone younger.', minTier: 3, effect: 'Legacy recorded. Business and fame ripples; the firm continues.' },
] as const;

export function endgameOptions(path: PathState): (EndgameOption & { available: boolean; reason?: string })[] {
  const tier = crimeTier(path);
  return ENDGAME_OPTIONS.map((option) => {
    const reason = tier.index < option.minTier
      ? `${CRIME_TIERS[option.minTier]!.label} scale needed.`
      : option.minHeat !== undefined && path.heat < option.minHeat
        ? 'Not enough is known about you yet to trade it.'
        : undefined;
    return { ...option, available: reason === undefined, ...(reason ? { reason } : {}) };
  });
}

/** Standings used by the tab's top strip. */
export function dirtyToCleanLabel(dirty: number, clean: number): string {
  if (dirty <= 0) return 'All clean';
  const total = dirty + clean;
  const share = total > 0 ? Math.round((dirty / total) * 100) : 0;
  return `${share}% dirty`;
}
