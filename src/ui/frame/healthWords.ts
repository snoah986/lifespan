/** Words for the Health and mind page (B-LP-03): no raw numbers for body or mind. */
import { statWord } from './words';

export function healthWord(value: number): string {
  return statWord('health', value, 'Health').word;
}

export function moodWord(value: number): string {
  return statWord('happiness', value, 'Mood').word;
}

export function stressWord(value: number): string {
  return statWord('stress', value, 'Stress').word;
}

export function fitnessWord(attribute: number): string {
  const word = statWord('attribute', attribute, 'Fitness').word;
  return word === 'very poor' ? 'far from fit' : word === 'poor' ? 'out of shape' : word === 'below average' ? 'getting there' : word === 'average' ? 'reasonably fit' : word === 'good' ? 'fit' : word === 'very good' ? 'very fit' : 'in serious shape';
}

/** Only said when there is something to be frightened of, or the mind has decided there is. */
export function paranoiaLine(value: number): string | undefined {
  if (value >= 75) return 'You sleep in your clothes, and never at the front of the house.';
  if (value >= 50) return 'You keep checking the street.';
  return undefined;
}
