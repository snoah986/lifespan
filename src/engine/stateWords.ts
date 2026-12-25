/** One source for mood and age wording, so the screen cannot show two faces at once. */
import type { Player } from './state';

export type MoodTone = 'good' | 'ok' | 'bad';

export interface MoodWord {
  word: string;
  tone: MoodTone;
}

/** One mood word from happiness and stress together: no "thriving" while stress is in crisis. */
export function moodWord(player: Pick<Player, 'happiness' | 'stress'>): MoodWord {
  if (player.stress >= 80) return { word: 'in crisis', tone: 'bad' };
  if (player.stress >= 60) return { word: 'strained', tone: 'bad' };
  if (player.happiness >= 85 && player.stress < 40) return { word: 'thriving', tone: 'good' };
  if (player.happiness >= 70) return { word: 'happy', tone: 'good' };
  if (player.happiness >= 45) return { word: 'steady', tone: 'ok' };
  if (player.happiness >= 25) return { word: 'low', tone: 'bad' };
  return { word: 'miserable', tone: 'bad' };
}

/** Mood as it is said on screen: real strain takes the shine off, so nobody reads as elated and in crisis at once. */
export function feltMood(player: Pick<Player, 'happiness' | 'stress'>): number {
  return player.stress < 70 ? player.happiness : Math.min(player.happiness, Math.round(84 - (player.stress - 70) * 1.8));
}

/** Age word for labels: a 4-year-old is a child, not an infant; first steps belong to age 0-1. */
export function ageWord(age: number): string {
  if (age <= 1) return 'Baby';
  if (age <= 3) return 'Toddler';
  if (age <= 12) return 'Child';
  if (age <= 17) return 'Teenager';
  if (age <= 64) return 'Adult';
  return 'Older adult';
}
