/** Words for the Health and mind page (B-LP-03): no raw numbers for body, mind, paranoia or addiction. */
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

export function paranoiaWord(value: number): string {
  if (value >= 75) return 'watching every shadow';
  if (value >= 50) return 'on edge';
  if (value >= 25) return 'uneasy';
  return 'at ease';
}

export function addictionWord(value: number): string {
  if (value >= 75) return 'dependent on it';
  if (value >= 45) return 'heavy use';
  if (value >= 20) return 'creeping into the week';
  return 'nothing to answer for';
}

export function viceRiskWord(risk: number): string {
  if (risk >= 0.15) return 'a real risk of trouble';
  if (risk >= 0.08) return 'a fair chance of trouble';
  return 'a small chance of trouble';
}
