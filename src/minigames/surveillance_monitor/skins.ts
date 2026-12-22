/**
 * Surveillance Monitor — job skins.
 *
 * One watch-room simulation, five posts: security CCTV, a factory line, a railway signal box,
 * a customs checkpoint and a network operations desk. Each skin carries four feed names, event
 * wording (real incidents and routine activity), attributes, a plain instruction sentence and
 * a decade palette.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type SurveillanceSkinId = 'cctv' | 'factory' | 'transit' | 'checkpoint' | 'network';

export interface SurveillancePalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly card: string;
  readonly cardAlt: string;
  readonly ink: string;
  readonly text: string;
  readonly dim: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly good: string;
  readonly warn: string;
  readonly bad: string;
  readonly line: string;
}

export interface MonitorTemplate {
  readonly label: string;
  readonly detail: string;
}

export interface SurveillanceSkin {
  readonly id: SurveillanceSkinId;
  readonly venue: string;
  readonly hint: string;
  readonly feeds: readonly [string, string, string, string];
  readonly incidents: readonly MonitorTemplate[];
  readonly noise: readonly MonitorTemplate[];
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: SurveillancePalette;
}

const POSTWAR: SurveillancePalette = {
  bg: '#e9e0c6', bgDeep: '#d6c9a6', panel: '#e1d6b8', card: '#f4edda', cardAlt: '#e7dcc2',
  ink: '#1b1710', text: '#241f16', dim: '#6f6553', accent: '#9a6b2f', accentSoft: '#c99a52',
  good: '#3f7d4d', warn: '#b9791f', bad: '#a93b2c', line: '#c2b394',
};

const SIXTIES: SurveillancePalette = {
  bg: '#dfe4d8', bgDeep: '#c6d0be', panel: '#eef2e8', card: '#f7faf2', cardAlt: '#dde5d3',
  ink: '#141c14', text: '#1f2a1f', dim: '#5c6b5c', accent: '#3d6b52', accentSoft: '#6fa47f',
  good: '#2f7a45', warn: '#b2852a', bad: '#a34334', line: '#aebca6',
};

const SEVENTIES: SurveillancePalette = {
  bg: '#3a2414', bgDeep: '#27170c', panel: '#52331b', card: '#6b4425', cardAlt: '#4c2e18',
  ink: '#160d06', text: '#f6e6ca', dim: '#c9a989', accent: '#e39032', accentSoft: '#ffc46b',
  good: '#70b061', warn: '#e6a52a', bad: '#d94f3c', line: '#7a5229',
};

const EIGHTIES: SurveillancePalette = {
  bg: '#1f1f2e', bgDeep: '#14141f', panel: '#2e2e44', card: '#3a3a56', cardAlt: '#282840',
  ink: '#0b0b13', text: '#eceaf7', dim: '#a5a3c2', accent: '#e04f9b', accentSoft: '#ff8ac9',
  good: '#57c58f', warn: '#f0c23a', bad: '#f05454', line: '#48486b',
};

const NINETIES: SurveillancePalette = {
  bg: '#1c2f33', bgDeep: '#111f22', panel: '#284247', card: '#325259', cardAlt: '#23393e',
  ink: '#0a1416', text: '#e4f1f2', dim: '#98b7ba', accent: '#22a6a6', accentSoft: '#63d6d2',
  good: '#5cc27e', warn: '#e0b84a', bad: '#e26054', line: '#3f5f65',
};

const MODERN: SurveillancePalette = {
  bg: '#232a31', bgDeep: '#171c21', panel: '#313a43', card: '#3a454f', cardAlt: '#2c353d',
  ink: '#0d1114', text: '#e8eff5', dim: '#9aa9b6', accent: '#2f8fd1', accentSoft: '#79c6ff',
  good: '#4cc46a', warn: '#e5c33a', bad: '#e2483d', line: '#4a5661',
};

const CCTV: SurveillanceSkin = {
  id: 'cctv',
  venue: 'THE WATCH ROOM',
  hint: 'Watch the feeds, flag real incidents and dismiss routine activity before the event times out.',
  feeds: ['GATE 3', 'LOADING BAY', 'CAR PARK', 'STAFF DOOR'],
  incidents: [
    { label: 'Door held open', detail: 'Propped with tape; no badge swipe logged.' },
    { label: 'Tailgate at barrier', detail: 'Two people enter on one pass.' },
    { label: 'Unmarked van', detail: 'Parked by the shutter after hours.' },
    { label: 'Camera tampered', detail: 'Lens turned toward the wall.' },
    { label: 'Person in compound', detail: 'Walking the yard outside the rota.' },
    { label: 'Repeated alarm', detail: 'Same window contact trips three times.' },
  ],
  noise: [
    { label: 'Cleaner on round', detail: 'Hi-vis tabard; clocked in at 22:00.' },
    { label: 'Fox by the bins', detail: 'Low shape, four legs, moves fast.' },
    { label: 'Booked delivery', detail: 'Driver has paperwork for the slot.' },
    { label: 'Swinging lamp', detail: 'Wind moves an exterior lamp.' },
    { label: 'Manager on late round', detail: 'Badge swipe matches the rota.' },
    { label: 'Cat on the fence', detail: 'Small shape, pauses, then jumps down.' },
  ],
  attributes: ['analytical', 'memory', 'stressTolerance'],
  palette: EIGHTIES,
};

const FACTORY: SurveillanceSkin = {
  id: 'factory',
  venue: 'THE LINE MONITOR',
  hint: 'Watch the boards, flag real faults and dismiss routine stops before each reading clears.',
  feeds: ['PRESS LINE', 'PAINT SHOP', 'PACKING', 'BOILER HOUSE'],
  incidents: [
    { label: 'Guard missing', detail: 'Press runs with the safety gate open.' },
    { label: 'Oil leak', detail: 'Fresh pool under the main ram.' },
    { label: 'Belt slipping', detail: 'Conveyor stutters under load.' },
    { label: 'Pressure climbing', detail: 'Boiler gauge past the red mark.' },
    { label: 'Smell of scorching', detail: 'Insulation on the number two motor.' },
    { label: 'Stack blocked', detail: 'Crates piling past the walkway.' },
  ],
  noise: [
    { label: 'Tea break hooter', detail: 'Half past ten; line stops as booked.' },
    { label: 'Steam puff', detail: 'Release valve vents on schedule.' },
    { label: 'Trolley passing', detail: 'Porter moving empty crates.' },
    { label: 'Rag on the guard', detail: 'Cleaning cloth left to dry.' },
    { label: 'Gauge flutter', detail: 'Needle taps once at start-up.' },
    { label: 'Floor sweeper', detail: 'Night cleaner on the aisle.' },
  ],
  attributes: ['analytical', 'memory', 'resilience'],
  palette: POSTWAR,
};

const TRANSIT: SurveillanceSkin = {
  id: 'transit',
  venue: 'THE SIGNAL BOX',
  hint: 'Watch the boards, flag real dangers and dismiss routine movements before the lamp clears.',
  feeds: ['EAST JUNCTION', 'PLATFORM 2', 'LEVEL CROSSING', 'SIDING'],
  incidents: [
    { label: 'Signal passed at danger', detail: 'Local train crosses the red arm.' },
    { label: 'Barrier stuck up', detail: 'Crossing stays open with a train due.' },
    { label: 'Track circuit fault', detail: 'Section shows clear, then red.' },
    { label: 'Points not locked', detail: 'Lever will not set home.' },
    { label: 'Person on ballast', detail: 'Figure walking along the down line.' },
    { label: 'Freight overruns', detail: 'Goods train rolls past the stop board.' },
  ],
  noise: [
    { label: 'Lamp test', detail: 'Circuit checked on the morning round.' },
    { label: 'Signal sway', detail: 'Wind rocks the distant bracket.' },
    { label: 'Porter with trolley', detail: 'Crossing used with the barriers down.' },
    { label: 'Platform sweep', detail: 'Cleaner on the up platform.' },
    { label: 'Warning bell test', detail: 'Bell rings once for the clock check.' },
    { label: 'Empty stock move', detail: 'Carriages shunting inside the siding.' },
  ],
  attributes: ['analytical', 'coordination', 'stressTolerance'],
  palette: SIXTIES,
};

const CHECKPOINT: SurveillanceSkin = {
  id: 'checkpoint',
  venue: 'THE CUSTOMS DESK',
  hint: 'Watch the lanes, flag real breaches and dismiss routine traffic before the entry clears.',
  feeds: ['LANE 1', 'LANE 2', 'FREIGHT SHED', 'WALKERS'],
  incidents: [
    { label: 'Passport mismatch', detail: 'Photo does not match the traveller.' },
    { label: 'Sealed box cut', detail: 'Tape broken on a bonded crate.' },
    { label: 'Declared load light', detail: 'Manifest weight short by forty kilos.' },
    { label: 'Driver unlisted', detail: 'Not on the haulier roster.' },
    { label: 'Solvent smell', detail: 'Sharp odour from the tank vent.' },
    { label: 'Walkers avoid gate', detail: 'Two figures cut across the freight apron.' },
  ],
  noise: [
    { label: 'Diplomatic pouch', detail: 'Sealed and listed on the manifest.' },
    { label: 'Sniffer dog on break', detail: 'Handler walks the spaniel by the shed.' },
    { label: 'Reefer unit humming', detail: 'Fridge trailer cycles as normal.' },
    { label: 'Late coach', detail: 'Delayed ferry passengers coming through.' },
    { label: 'Pallet rewrap', detail: 'Warehouse replacing torn shrink wrap.' },
    { label: 'Staff changeover', detail: 'Next shift enters by the side door.' },
  ],
  attributes: ['analytical', 'memory', 'stressTolerance'],
  palette: NINETIES,
};

const NETWORK: SurveillanceSkin = {
  id: 'network',
  venue: 'THE NETWORK DESK',
  hint: 'Watch the dashboards, flag real incidents and dismiss routine traffic before the panel clears.',
  feeds: ['CORE ROUTER', 'MAIL GATEWAY', 'PAYMENT API', 'OFFICE LAN'],
  incidents: [
    { label: 'Login spike', detail: 'Two hundred failed admin logins in a minute.' },
    { label: 'Outbound flood', detail: 'Server sends data to an unknown host.' },
    { label: 'Certificate expired', detail: 'Payment gateway rejects every handshake.' },
    { label: 'Queue backing up', detail: 'Mail spool past ten thousand messages.' },
    { label: 'Unknown device', detail: 'Rogue switch answers on the office VLAN.' },
    { label: 'Disk at full', detail: 'Audit volume has no free blocks.' },
  ],
  noise: [
    { label: 'Nightly backup', detail: 'Tape job starts at 02:00 as scheduled.' },
    { label: 'Patch reboot', detail: 'One server restarts inside the window.' },
    { label: 'Printer spool', detail: 'Floor three clears a print queue.' },
    { label: 'Uptime probe', detail: 'Health check times out once, then recovers.' },
    { label: 'Build traffic', detail: 'Developers push to the test branch.' },
    { label: 'Canteen card reader', detail: 'Lunch queue swipes in bursts.' },
  ],
  attributes: ['analytical', 'memory', 'coordination'],
  palette: MODERN,
};

export const SURVEILLANCE_SKINS: Readonly<Record<SurveillanceSkinId, SurveillanceSkin>> = {
  cctv: CCTV,
  factory: FACTORY,
  transit: TRANSIT,
  checkpoint: CHECKPOINT,
  network: NETWORK,
};

export function resolveSurveillanceSkin(input: MinigameInput): SurveillanceSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  let skin: SurveillanceSkin;
  if (/factory|foreman|line|manufactur|plant|mill/.test(key)) skin = FACTORY;
  else if (/rail|signal|transit|train|station|transport|airport|air traffic/.test(key)) skin = TRANSIT;
  else if (/customs|border|checkpoint|immigration|passport|freight/.test(key)) skin = CHECKPOINT;
  else if (/network|cyber|soc|noc|operations|server|technician/.test(key)) skin = NETWORK;
  else if (/cctv|security|guard|watch|surveillance|desk/.test(key)) skin = CCTV;
  else skin = CCTV;

  const decade = /(19|20)\d{2}/.exec(input.skin.palette);
  const year = decade ? Number.parseInt(decade[0], 10) : input.year;
  const palette =
    year <= 1959
      ? POSTWAR
      : year <= 1969
        ? SIXTIES
        : year <= 1979
          ? SEVENTIES
          : year <= 1989
            ? EIGHTIES
            : year <= 1999
              ? NINETIES
              : MODERN;

  return { ...skin, palette };
}
