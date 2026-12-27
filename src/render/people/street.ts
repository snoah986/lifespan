/** The people in your life, put on the pavement one after another so that the street never stops to wait for them. */
import type { PortraitInput } from '../portrait';
import { loadBody } from './body';
import { Person } from './person';
import { specOf } from './spec';

/** Younger than this, nobody is out on their own two feet. */
export const WALKS = 3;

/** Makes each of them in turn. `ready` takes them over, and has to dispose of them; `gone` stops the rest. */
export async function embody(who: readonly PortraitInput[], detail: number, ready: (i: number, p: Person) => void, gone: () => boolean): Promise<void> {
  const body = await loadBody();
  for (const [i, w] of who.entries()) {
    if (w.age < WALKS) continue;
    await new Promise((r) => setTimeout(r, i ? 160 : 0));
    if (gone()) return;
    ready(i, new Person(body, specOf(w), detail));
  }
}
