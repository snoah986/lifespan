/**
 * Live Performance — venue books.
 *
 * The crowd is the same in every room: hype, composure, stamina and a timing window. The skins
 * change what the cue is called, who is watching and what a showstopper looks like.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type LiveSkinId = 'concert_tour' | 'film_set' | 'championship_match' | 'live_broadcast';

export interface PerformanceCue {
  readonly id: string;
  readonly label: string;
  /** The reliable, lower-variance version of the moment. */
  readonly safeLabel: string;
  /** The high-variance version: more hype, more composure and stamina at risk. */
  readonly showstopperLabel: string;
  readonly kind: string;
}

export interface LivePalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly panelAlt: string;
  readonly stage: string;
  readonly stageLight: string;
  readonly text: string;
  readonly dim: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly good: string;
  readonly bad: string;
  readonly warn: string;
  readonly line: string;
  readonly grid: string;
}

export interface LiveSkin {
  readonly id: LiveSkinId;
  readonly venue: string;
  readonly role: string;
  readonly formatLabel: string;
  readonly stageLabel: string;
  readonly winLabel: string;
  readonly lossLabel: string;
  readonly attributes: readonly VisibleAttributeId[];
  readonly cues: readonly PerformanceCue[];
  readonly palette: LivePalette;
}

const CONCERT_PALETTE: LivePalette = {
  bg: '#140f1d',
  bgDeep: '#0b0811',
  panel: '#241a32',
  panelAlt: '#332344',
  stage: '#2b1838',
  stageLight: '#8d4fd1',
  text: '#f4e9ff',
  dim: '#b8a6cc',
  accent: '#e05fa8',
  accentSoft: '#f59ccb',
  good: '#75c69a',
  bad: '#d45a5a',
  warn: '#e0b354',
  line: '#453257',
  grid: '#2d213b',
};

const FILM_PALETTE: LivePalette = {
  bg: '#17130e',
  bgDeep: '#0d0a07',
  panel: '#292219',
  panelAlt: '#392f22',
  stage: '#33271a',
  stageLight: '#b9843f',
  text: '#f4eddf',
  dim: '#b6a58d',
  accent: '#d9a14a',
  accentSoft: '#f0cb88',
  good: '#84b483',
  bad: '#cc6153',
  warn: '#d3ad54',
  line: '#4a3a28',
  grid: '#322a1e',
};

const SPORT_PALETTE: LivePalette = {
  bg: '#101812',
  bgDeep: '#08100a',
  panel: '#1b2a20',
  panelAlt: '#26392d',
  stage: '#193723',
  stageLight: '#5cae72',
  text: '#eaf4e8',
  dim: '#9db6a0',
  accent: '#d8b84a',
  accentSoft: '#f0dc8c',
  good: '#6ccb8a',
  bad: '#d45c54',
  warn: '#d9ae4d',
  line: '#344c3a',
  grid: '#263b2c',
};

const BROADCAST_PALETTE: LivePalette = {
  bg: '#0e1319',
  bgDeep: '#080b0f',
  panel: '#1a242e',
  panelAlt: '#263340',
  stage: '#142936',
  stageLight: '#3b8ab0',
  text: '#eaf3f7',
  dim: '#94aab8',
  accent: '#4eb4d0',
  accentSoft: '#9adceb',
  good: '#71bd91',
  bad: '#d45f5a',
  warn: '#d7b050',
  line: '#344754',
  grid: '#22313c',
};

const CONCERT: LiveSkin = {
  id: 'concert_tour',
  venue: 'WEMBLEY ARENA · WORLD TOUR',
  role: 'headliner',
  formatLabel: 'LIVE SET',
  stageLabel: 'THE STAGE',
  winLabel: 'STANDING OVATION',
  lossLabel: 'BOOED OFF',
  attributes: ['charisma', 'coordination', 'stamina', 'stressTolerance'],
  cues: [
    { id: 'verse', label: 'Verse two', safeLabel: 'Hold the groove', showstopperLabel: 'Go for the high note', kind: 'vocal' },
    { id: 'chorus', label: 'Chorus lift', safeLabel: 'Let the crowd carry it', showstopperLabel: 'Take it up an octave', kind: 'vocal' },
    { id: 'break', label: 'Guitar break', safeLabel: 'Play the written solo', showstopperLabel: 'Improvise into the crowd', kind: 'instrument' },
    { id: 'singalong', label: 'Crowd singalong', safeLabel: 'Point the mic outward', showstopperLabel: 'Stage-dive the front row', kind: 'crowd' },
    { id: 'ballad', label: 'Ballad', safeLabel: 'Sit with the silence', showstopperLabel: 'Belt the final line', kind: 'vocal' },
    { id: 'encore', label: 'Encore', safeLabel: 'One more, clean', showstopperLabel: 'Bring the whole crew out', kind: 'finale' },
  ],
  palette: CONCERT_PALETTE,
};

const FILM: LiveSkin = {
  id: 'film_set',
  venue: 'PINE WOOD STUDIOS · SET 4',
  role: 'lead actor',
  formatLabel: 'TAKE 14',
  stageLabel: 'THE SET',
  winLabel: 'PRINT IT',
  lossLabel: 'CUT',
  attributes: ['charisma', 'empathy', 'memory', 'stressTolerance'],
  cues: [
    { id: 'closeup', label: 'Close-up', safeLabel: 'Play it still', showstopperLabel: 'Let the tears come', kind: 'emotion' },
    { id: 'longtake', label: 'Long take', safeLabel: 'Hit the marks', showstopperLabel: 'Improvise the whole walk', kind: 'blocking' },
    { id: 'monologue', label: 'Emotional monologue', safeLabel: 'Keep it controlled', showstopperLabel: 'Take the big swing', kind: 'dialogue' },
    { id: 'stunt', label: 'Stunt beat', safeLabel: 'Use the double', showstopperLabel: 'Do the fall yourself', kind: 'stunt' },
    { id: 'pickup', label: 'Pickup line', safeLabel: 'Match the previous take', showstopperLabel: 'Change the line', kind: 'dialogue' },
    { id: 'wrap', label: 'Final take', safeLabel: 'Land the scene', showstopperLabel: 'Give them the reel', kind: 'finale' },
  ],
  palette: FILM_PALETTE,
};

const MATCH: LiveSkin = {
  id: 'championship_match',
  venue: 'NORTHGATE STADIUM · FINAL',
  role: 'playmaker',
  formatLabel: 'SECOND HALF',
  stageLabel: 'THE PITCH',
  winLabel: 'CHAMPIONS',
  lossLabel: 'RUNNERS-UP',
  attributes: ['coordination', 'stamina', 'resilience', 'stressTolerance'],
  cues: [
    { id: 'setpiece', label: 'Set piece', safeLabel: 'Take the percentage', showstopperLabel: 'Go for the top corner', kind: 'shot' },
    { id: 'breakaway', label: 'Breakaway', safeLabel: 'Hold possession', showstopperLabel: 'Take them on alone', kind: 'run' },
    { id: 'penalty', label: 'Penalty', safeLabel: 'Place it low', showstopperLabel: 'Panenka', kind: 'shot' },
    { id: 'rally', label: 'Final rally', safeLabel: 'Keep the ball alive', showstopperLabel: 'Go for the winner', kind: 'rally' },
    { id: 'lastshot', label: 'Last-minute shot', safeLabel: 'Work the angle', showstopperLabel: 'Shoot from range', kind: 'shot' },
    { id: 'whistle', label: 'Final whistle', safeLabel: 'See it out', showstopperLabel: 'One last surge', kind: 'finale' },
  ],
  palette: SPORT_PALETTE,
};

const BROADCAST: LiveSkin = {
  id: 'live_broadcast',
  venue: 'CHANNEL 7 · LIVE',
  role: 'host',
  formatLabel: 'ON AIR',
  stageLabel: 'THE DESK',
  winLabel: 'MUST-WATCH',
  lossLabel: 'DEAD AIR',
  attributes: ['publicSpeaking', 'charisma', 'memory', 'stressTolerance'],
  cues: [
    { id: 'monologue', label: 'Opening monologue', safeLabel: 'Read the room', showstopperLabel: 'Riff and go viral', kind: 'talk' },
    { id: 'guest', label: 'Guest question', safeLabel: 'Stay on the card', showstopperLabel: 'Push the follow-up', kind: 'interview' },
    { id: 'breaking', label: 'Breaking news', safeLabel: 'Read the script', showstopperLabel: 'Ad-lib the analysis', kind: 'news' },
    { id: 'audience', label: 'Audience Q&A', safeLabel: 'Take the safe question', showstopperLabel: 'Take the hostile one', kind: 'crowd' },
    { id: 'debate', label: 'Panel debate', safeLabel: 'Keep the peace', showstopperLabel: 'Call out the panel', kind: 'debate' },
    { id: 'signoff', label: 'Sign-off', safeLabel: 'Close clean', showstopperLabel: 'Leave them wanting more', kind: 'finale' },
  ],
  palette: BROADCAST_PALETTE,
};

export const LIVE_SKINS: Readonly<Record<LiveSkinId, LiveSkin>> = {
  concert_tour: CONCERT,
  film_set: FILM,
  championship_match: MATCH,
  live_broadcast: BROADCAST,
};

export function resolveLiveSkin(input: MinigameInput): LiveSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/broadcast|talk_show|livestream|host|anchor|debate|channel|radio/.test(key)) return BROADCAST;
  if (/film|studio|actor|actress|shoot|cinema|director/.test(key)) return FILM;
  if (/championship|match|sport|athlet|final|varsity|league|cup|striker/.test(key)) return MATCH;
  if (/concert|tour|music|band|gig|singer|rapper|album|stage/.test(key)) return CONCERT;
  return CONCERT;
}
