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
