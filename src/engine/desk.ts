/** Persistent correspondence shared by life events, work and household finances. */
import { yearOfDay, type Day } from './calendar';
import { newId, type Sim } from './sim';
import type { CorrespondenceKind } from './state';

export function correspondenceKind(sim: Sim, preEmail: CorrespondenceKind = 'letter'): CorrespondenceKind {
  return yearOfDay(sim.state.day) >= 1995 ? 'email' : preEmail;
}

export function addCorrespondence(
  sim: Sim,
  item: { kind: CorrespondenceKind; sender: string; subject: string; body: string; day?: Day },
): void {
  sim.state.inbox.push({ id: newId(sim, 'mail'), day: item.day ?? sim.state.day, ...item, read: false });
}

/** Mark one letter (or all letters) read or unread. The engine owns the flag; the UI only calls this. */
export function markInboxRead(sim: Sim, read: boolean, id?: string): void {
  for (const item of sim.state.inbox) if (id === undefined || item.id === id) item.read = read;
}

/** Number of unread letters, for the header and Desk badges from one place. */
export function unreadMailCount(sim: Sim): number {
  return sim.state.inbox.reduce((n, item) => n + (item.read ? 0 : 1), 0);
}

/** Keep a past moment, or let it go. Returns whether it is kept now. */
export function toggleKept(sim: Pick<Sim, 'state'>, id: string): boolean {
  const kept = sim.state.kept ?? [];
  const had = kept.includes(id);
  sim.state.kept = had ? kept.filter((k) => k !== id) : [...kept, id];
  return !had;
}
