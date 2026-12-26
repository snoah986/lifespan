/** How the player likes to drive. Belongs to the person at the keyboard, not to a life. */
import type { Gearbox } from '../../render/city3d/drive';

const KEY = 'lifespan-gearbox';
export const GEARBOXES: readonly { id: Gearbox; label: string; line: string }[] = [
  { id: 'automatic', label: 'Automatic', line: 'It changes gear for you.' },
  { id: 'manual', label: 'Manual', line: 'R to change up, Q to change down.' },
  { id: 'clutch', label: 'Manual with clutch', line: 'Hold Shift for the clutch, then R or Q. Let it go gently on the gas, or it stalls.' },
];
export function readGearbox(): Gearbox {
  try { const v = localStorage.getItem(KEY); return GEARBOXES.find((g) => g.id === v)?.id ?? 'automatic'; } catch { return 'automatic'; }
}
export function writeGearbox(g: Gearbox): void { try { localStorage.setItem(KEY, g); } catch { /* It still holds for this drive. */ } }
