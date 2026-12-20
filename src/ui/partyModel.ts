/**
 * Party and ruler screen model (B-WS-06, docs/WORLD_SYSTEMS.md §7): turn the player's own party, the coup road and
 * the authoritarian ruler's pressures from systems/politicsParty.ts into plain-word views for the screen. Reads the
 * state those systems wrote; every rule lives in systems/politicsParty.ts and paths/politics.ts.
 */
import { yearOfDay } from '../engine/calendar';
import { playerAge, type Sim } from '../engine/sim';
import type { AuthoritarianState, GameState, PartyAxes, PartyIdeology } from '../engine/state';
import { canAttemptCoup, coupReadiness } from '../paths/politics';
import {
  AUTHORITARIAN_CONTROLS,
  PARTY_IDEOLOGIES,
  authoritarianState,
  type AuthoritarianControl,
} from '../systems/politicsParty';

export type PartyFocus = 'members' | 'funds' | 'press' | 'seats';

/** The four platform axes in plain words: −2 sits at the low phrase, +2 at the high phrase. */
export const PARTY_AXES: readonly { id: keyof PartyAxes; label: string; low: string; high: string }[] = [
  { id: 'economy', label: 'Economy', low: 'State-led', high: 'Market-led' },
  { id: 'state', label: 'State power', low: 'Power kept local', high: 'Strong central state' },
  { id: 'nation', label: 'Nation', low: 'Internationalist', high: 'Nation first' },
  { id: 'liberty', label: 'Liberty', low: 'Order first', high: 'Civil liberties' },
];

export function axisWord(axis: { low: string; high: string }, value: number): string {
  if (value <= -1) return axis.low;
  if (value >= 1) return axis.high;
  return 'Balanced';
}

export function axisLines(axes: PartyAxes): { label: string; word: string }[] {
  return PARTY_AXES.map((axis) => ({ label: axis.label, word: axisWord(axis, axes[axis.id]) }));
}

export function membersWord(members: number): string {
  if (members >= 2000) return 'A mass movement';
  if (members >= 500) return 'A large party';
  if (members >= 100) return 'A growing party';
  return 'A small party';
}

export function pressWord(press: number): string {
  if (press >= 60) return 'Heavy coverage';
  if (press >= 30) return 'Regular coverage';
  if (press >= 5) return 'Some coverage';
  return 'Little coverage';
}

export interface IdeologyView {
  id: PartyIdeology;
  label: string;
  note: string;
}

/** Every honest ideology label, including far right and fascist, with the engine's own one-line note. */
export function ideologyOptions(): IdeologyView[] {
  return PARTY_IDEOLOGIES.map((entry) => ({ id: entry.id, label: entry.label, note: entry.note }));
}

export function foundingReason(sim: Sim): string | undefined {
  const s = sim.state;
  if (playerAge(sim) < 18) return 'You must be 18 to found a party.';
  if (s.politics?.party) return `You already lead ${s.politics.party.name}.`;
  return undefined;
}

export interface PartyView {
  name: string;
  label: string;
  note: string;
  foundedYear: number;
  members: number;
  membersWord: string;
  pressWord: string;
  seats: number;
  fundsWeeks: number;
  axes: { label: string; word: string }[];
}

export function partyView(s: GameState): PartyView | undefined {
  const party = s.politics?.party;
  if (!party) return undefined;
  const ideology = PARTY_IDEOLOGIES.find((entry) => entry.id === party.ideology);
  return {
    name: party.name,
    label: party.label,
    note: ideology?.note ?? '',
    foundedYear: yearOfDay(party.foundedDay),
    members: party.members,
    membersWord: membersWord(party.members),
    pressWord: pressWord(party.press),
    seats: party.seats,
    fundsWeeks: party.fundsWeeks,
    axes: axisLines(party.axes),
  };
}

export interface GrowthOptionView {
  id: PartyFocus;
  label: string;
  hint: string;
  reason?: string;
}

/** Party work: members, funds, press and local seats, with the engine's own readiness rules as lock reasons. */
export function growthOptions(s: GameState): GrowthOptionView[] {
  const party = s.politics?.party;
  const none = party ? undefined : 'You do not lead a party.';
  const members = party?.members ?? 0;
  const press = party?.press ?? 0;
  const funds = party?.fundsWeeks ?? 0;
  const seatsReason =
    none ??
    (members < 100
      ? 'You need at least 100 members first.'
      : press < 5
        ? 'You need some press attention first.'
        : funds < 1
          ? 'A local seat campaign needs one week of funds.'
          : undefined);
  return [
    { id: 'members', label: 'Recruit members', hint: 'Charisma and a good name bring people in.', ...(none ? { reason: none } : {}) },
    { id: 'funds', label: 'Build the fund', hint: 'Costs half a week of income and adds three weeks of funds.', ...(none ? { reason: none } : {}) },
    { id: 'press', label: 'Get press', hint: 'More press means more votes and a louder name.', ...(none ? { reason: none } : {}) },
    { id: 'seats', label: 'Contest a local seat', hint: 'Wins one seat. Needs 100 members, some press and a week of funds.', ...(seatsReason ? { reason: seatsReason } : {}) },
  ];
}

export function electionReason(sim: Sim): string | undefined {
  const s = sim.state;
  if (!s.politics?.party) return 'You do not lead a party.';
  if (playerAge(sim) < 18) return 'You must be 18 to stand for office.';
  if (s.politics.office) return 'You already hold office. Stand for something higher through your party or resign first.';
  return undefined;
}

export function readinessWord(readiness: number): string {
  if (readiness >= 70) return 'Ready';
  if (readiness >= 45) return 'Possible';
  if (readiness >= 25) return 'Early';
  return 'Not yet';
}

export interface CoupView {
  readiness: number;
  readinessWord: string;
  canAttempt: boolean;
  reason?: string;
  hint: string;
}

/** The coup road: how ready the coup is and why it cannot be tried yet. */
export function coupView(sim: Sim): CoupView {
  const s = sim.state;
  const p = s.politics;
  const readiness = coupReadiness(sim);
  let reason: string | undefined;
  if (!p?.party) reason = 'You need a party behind you to attempt a coup.';
  else if (p.regime) reason = 'You already rule without a ballot.';
  else if (!canAttemptCoup(sim)) {
    reason = 'You have neither the office nor the muscle to try it. Build the party (200 members, or 100 for a fascist party) or win an office first.';
  }
  return {
    readiness,
    readinessWord: readinessWord(readiness),
    canAttempt: !reason,
    ...(reason ? { reason } : {}),
    hint: 'A coup is tried once and answered at once: power, prison or exile. Party strength, the army and the street decide.',
  };
}

export function unrestWord(value: number): string {
  if (value >= 70) return 'Widespread unrest';
  if (value >= 45) return 'Restless';
  if (value >= 20) return 'Quiet';
  return 'Calm';
}

export function eliteSplitWord(value: number): string {
  if (value >= 60) return 'Open split';
  if (value >= 35) return 'Splits forming';
  if (value >= 15) return 'Murmurs';
  return 'United';
}

export function armyLoyaltyWord(value: number): string {
  if (value >= 70) return 'Loyal';
  if (value >= 45) return 'Wavering';
  if (value >= 25) return 'Doubtful';
  return 'Against you';
}

export function economyWord(value: number): string {
  if (value >= 60) return 'Strong';
  if (value >= 35) return 'Fragile';
  return 'Failing';
}

export function foreignPressureWord(value: number): string {
  if (value >= 60) return 'Hostile';
  if (value >= 35) return 'High';
  if (value >= 15) return 'Watchful';
  return 'Low';
}

export function riskWord(value: number): string {
  if (value >= 60) return 'Critical';
  if (value >= 35) return 'High';
  if (value >= 15) return 'Rising';
  return 'Low';
}

export interface PressureView {
  id: keyof AuthoritarianState['pressures'];
  label: string;
  value: number;
  word: string;
  tone: 'good' | 'bad' | 'accent';
}

export interface ControlView {
  id: AuthoritarianControl;
  action: string;
  hint: string;
  value: number;
}

export const CONTROL_WORDS: Record<AuthoritarianControl, { action: string; hint: string }> = {
  decrees: { action: 'Rule by decree', hint: 'Government without a vote. Each step adds 20 to decrees, up to 100.' },
  press: { action: 'Tighten the press', hint: 'Censor the press and silence critics. Each step adds 20, up to 100.' },
  courts: { action: 'Control the courts', hint: 'Judges who do as they are told. Each step adds 20, up to 100.' },
  police: { action: 'Build a political police', hint: 'A loyal police force and a grip on the street. Each step adds 20, up to 100.' },
};

export interface RulerView {
  risk: number;
  riskWord: string;
  tone: 'good' | 'bad' | 'accent';
  pressures: PressureView[];
  controls: ControlView[];
  sinceYear?: number;
}

function pressureTone(value: number, highIsGood: boolean): 'good' | 'bad' | 'accent' {
  if (highIsGood) return value >= 45 ? 'good' : value < 25 ? 'bad' : 'accent';
  return value >= 45 ? 'bad' : value < 20 ? 'good' : 'accent';
}

/** The ruler's visible pressures and controls, or undefined when nobody rules without a ballot. */
export function rulerView(sim: Sim): RulerView | undefined {
  const auth = authoritarianState(sim);
  if (!auth) return undefined;
  const pr = auth.pressures;
  return {
    risk: auth.risk,
    riskWord: riskWord(auth.risk),
    tone: auth.risk >= 60 ? 'bad' : auth.risk >= 35 ? 'accent' : 'good',
    pressures: [
      { id: 'unrest', label: 'Street unrest', value: pr.unrest, word: unrestWord(pr.unrest), tone: pressureTone(pr.unrest, false) },
      { id: 'eliteSplit', label: 'Elite split', value: pr.eliteSplit, word: eliteSplitWord(pr.eliteSplit), tone: pressureTone(pr.eliteSplit, false) },
      { id: 'armyLoyalty', label: 'Army loyalty', value: pr.armyLoyalty, word: armyLoyaltyWord(pr.armyLoyalty), tone: pressureTone(pr.armyLoyalty, true) },
      { id: 'economy', label: 'Economy', value: pr.economy, word: economyWord(pr.economy), tone: pressureTone(pr.economy, true) },
      { id: 'foreignPressure', label: 'Foreign pressure', value: pr.foreignPressure, word: foreignPressureWord(pr.foreignPressure), tone: pressureTone(pr.foreignPressure, false) },
    ],
    controls: AUTHORITARIAN_CONTROLS.map((id) => ({ id, ...CONTROL_WORDS[id], value: auth.controls[id] })),
    ...(sim.state.politics?.authoritarian?.since !== undefined ? { sinceYear: yearOfDay(sim.state.politics.authoritarian.since) } : {}),
  };
}

/** A one-line status for the Politics header: your party, or none yet. */
export function partyStatus(s: GameState): { hasParty: boolean; name: string; ruling: boolean } {
  const party = s.politics?.party;
  return { hasParty: Boolean(party), name: party?.name ?? '', ruling: Boolean(s.politics?.regime) };
}
