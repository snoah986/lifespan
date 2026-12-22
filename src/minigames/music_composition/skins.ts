/**
 * Music Composition — job skins.
 *
 * One set of rules, six musical jobs from the 1950s to the 2020s: a dance hall band, a beat group,
 * a 1970s tape room, a one-room synth studio, a 2000s producer's room and a bedroom laptop setup.
 * A skin supplies the room name, the part names, the tune titles, three visible attributes and an
 * era palette. It never changes the rules.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type MusicSkinId = 'dance_hall' | 'beat_group' | 'session' | 'synth_studio' | 'studio_demo' | 'bedroom';

export interface MusicPalette {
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
  readonly band: string;
}

export interface MusicSkin {
  readonly id: MusicSkinId;
  /** Sign over the room. */
  readonly venue: string;
  /** What the player is arranging for, shown in the toolbar and brief. */
  readonly instrument: string;
  /** Names of the four parts of one tune (opening, two middle parts, ending). */
  readonly sectionNames: readonly [string, string, string, string];
  readonly tuneTitles: readonly string[];
  /** Visible attributes this session exercises. */
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: MusicPalette;
}

const FIFTIES: MusicPalette = {
  bg: '#efe4c8',
  bgDeep: '#ddceac',
  panel: '#e7dcc0',
  card: '#f7f0dd',
  cardAlt: '#eadfc6',
  ink: '#1b1710',
  text: '#241f16',
  dim: '#6f6553',
  accent: '#9a6b2f',
  accentSoft: '#c99a52',
  good: '#3f7d4d',
  warn: '#b9791f',
  bad: '#a93b2c',
  line: '#c2b394',
  band: '#d9c79f',
};

const SIXTIES: MusicPalette = {
  bg: '#dfe9e2',
  bgDeep: '#c6d6cd',
  panel: '#d6e3db',
  card: '#f4f8f5',
  cardAlt: '#e4ede7',
  ink: '#101a15',
  text: '#16231d',
  dim: '#5a6e64',
  accent: '#1f7a6b',
  accentSoft: '#4fb3a1',
  good: '#2f7d4a',
  warn: '#b0761c',
  bad: '#a8392e',
  line: '#a9bdb3',
  band: '#bcd6cb',
};

const SEVENTIES: MusicPalette = {
  bg: '#efe0c2',
  bgDeep: '#dcc59a',
  panel: '#e6d3ae',
  card: '#faf1dd',
  cardAlt: '#ead9b8',
  ink: '#20140a',
  text: '#2a1c0e',
  dim: '#735b3a',
  accent: '#b85c1e',
  accentSoft: '#e08c3f',
  good: '#3d7a45',
  warn: '#b57916',
  bad: '#ab3a24',
  line: '#c9b085',
  band: '#e0c48a',
};

const EIGHTIES: MusicPalette = {
  bg: '#241a33',
  bgDeep: '#160f21',
  panel: '#332548',
  card: '#3e2e57',
  cardAlt: '#2e2142',
  ink: '#120c1a',
  text: '#f4ecfb',
  dim: '#bda9d0',
  accent: '#f06aa8',
  accentSoft: '#ff9dd0',
  good: '#58c78a',
  warn: '#e9c04a',
  bad: '#f0605a',
  line: '#54407a',
  band: '#4b3768',
};

const TWO_THOUSANDS: MusicPalette = {
  bg: '#e8edf1',
  bgDeep: '#cfd8e0',
  panel: '#dde5eb',
  card: '#f7fafc',
  cardAlt: '#e7eef3',
  ink: '#0e161e',
  text: '#15202b',
  dim: '#5d6e7d',
  accent: '#2b7bb0',
  accentSoft: '#63aede',
  good: '#2f8556',
  warn: '#b07a1c',
  bad: '#b03a34',
  line: '#b4c2ce',
  band: '#c3d6e6',
};

const TWENTIES: MusicPalette = {
  bg: '#141a25',
  bgDeep: '#0b0f16',
  panel: '#212a3a',
  card: '#2b3649',
  cardAlt: '#1d2635',
  ink: '#080c12',
  text: '#eef4fb',
  dim: '#9fb0c7',
  accent: '#56d6b4',
  accentSoft: '#8df0d5',
  good: '#58d68d',
  warn: '#f0c756',
  bad: '#f06a6a',
  line: '#3d4c64',
  band: '#31445c',
};

const DANCE_HALL: MusicSkin = {
  id: 'dance_hall',
  venue: 'THE PALAIS DANCE HALL · 1955',
  instrument: 'Dance band',
  sectionNames: ['Opening', 'Verse', 'Chorus', 'Ending'],
  tuneTitles: [
    'Last Bus to Brixton',
    'Half a Crown Waltz',
    'The Saturday Hop',
    'Rain on the Promenade',
    'Tea for the Band',
    'A Kiss at the Door',
  ],
  attributes: ['coordination', 'memory', 'charisma'],
  palette: FIFTIES,
};

const BEAT_GROUP: MusicSkin = {
  id: 'beat_group',
  venue: 'THE CELLAR CLUB · 1964',
  instrument: 'Electric guitars',
  sectionNames: ['Intro', 'Verse', 'Chorus', 'Coda'],
  tuneTitles: [
    'Cellar Stomp',
    'Four in a Van',
    'She Left on the Ferry',
    'Louder Than the Drums',
    'Saturday Night at the Cellar',
    'Three Chords and a Coat',
  ],
  attributes: ['charisma', 'memory', 'resilience'],
  palette: SIXTIES,
};

const SESSION: MusicSkin = {
  id: 'session',
  venue: 'TAPE ROOM B · 1973',
  instrument: 'Studio band',
  sectionNames: ['Count-in', 'Head', 'Solo section', 'Outro'],
  tuneTitles: [
    'Take 3, Keep It',
    'Reel Two, Bar Nine',
    'The Long Fade',
    'Session Fee Shuffle',
    'Coffee and Four Bars',
    'Half-Time Shuffle',
  ],
  attributes: ['coordination', 'analytical', 'stamina'],
  palette: SEVENTIES,
};

const SYNTH_STUDIO: MusicSkin = {
  id: 'synth_studio',
  venue: 'ONE-ROOM SYNTH STUDIO · 1986',
  instrument: 'Synths and drum machine',
  sectionNames: ['Sequence', 'Verse', 'Chorus', 'Fade-out'],
  tuneTitles: [
    'Neon on the Bypass',
    'Cassette Single',
    'Midnight Arcade',
    'Top of the Charts',
    'Laser Light Romance',
    'Sixteen-Step Sequence',
  ],
  attributes: ['analytical', 'coordination', 'memory'],
  palette: EIGHTIES,
};

const STUDIO_DEMO: MusicSkin = {
  id: 'studio_demo',
  venue: "PRODUCER'S ROOM · 2003",
  instrument: 'Studio mix',
  sectionNames: ['Demo intro', 'Verse', 'Chorus', 'Tag'],
  tuneTitles: [
    'Demo 03 (Final)',
    'Pitch for the Label',
    'B-Side at Best',
    'Three Minutes Flat',
    'Recycle the Chorus',
    'Radio Edit',
  ],
  attributes: ['charisma', 'analytical', 'resilience'],
  palette: TWO_THOUSANDS,
};

const BEDROOM: MusicSkin = {
  id: 'bedroom',
  venue: 'BEDROOM LAPTOP · 2023',
  instrument: 'Laptop track',
  sectionNames: ['Intro loop', 'Verse', 'Hook', 'Drop'],
  tuneTitles: [
    'Voice Note 14',
    'One-Bar Loop',
    'Release Day Friday',
    'Playlist Filler',
    'Phone Recording',
    'The Algorithm Likes It',
  ],
  attributes: ['analytical', 'resilience', 'coordination'],
  palette: TWENTIES,
};

export const MUSIC_SKIN_IDS = [
  'dance_hall',
  'beat_group',
  'session',
  'synth_studio',
  'studio_demo',
  'bedroom',
] as const;

export const MUSIC_SKINS: Readonly<Record<MusicSkinId, MusicSkin>> = {
  dance_hall: DANCE_HALL,
  beat_group: BEAT_GROUP,
  session: SESSION,
  synth_studio: SYNTH_STUDIO,
  studio_demo: STUDIO_DEMO,
  bedroom: BEDROOM,
};

function paletteForYear(year: number): MusicPalette {
  if (year < 1960) return FIFTIES;
  if (year < 1970) return SIXTIES;
  if (year < 1980) return SEVENTIES;
  if (year < 1990) return EIGHTIES;
  if (year < 2020) return TWO_THOUSANDS;
  return TWENTIES;
}

/** Skin id/job id → the room the session happens in; decade → the palette. */
export function resolveMusicSkin(input: MinigameInput): MusicSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  let skin: MusicSkin;
  if (/bedroom|laptop|\bdaw\b|2020|stream/.test(key)) skin = BEDROOM;
  else if (/demo|producer|label|2000|2010/.test(key)) skin = STUDIO_DEMO;
  else if (/synth|1980|electro|arcade|new.?wave/.test(key)) skin = SYNTH_STUDIO;
  else if (/session|1970|tape|reel|funk|disco/.test(key)) skin = SESSION;
  else if (/beat|1960|cellar|garage|group|guitar/.test(key)) skin = BEAT_GROUP;
  else skin = DANCE_HALL;

  const decade = /(19|20)\d{2}/.exec(input.skin.palette);
  const year = decade ? Number.parseInt(decade[0], 10) : input.year;
  return { ...skin, palette: paletteForYear(year) };
}
