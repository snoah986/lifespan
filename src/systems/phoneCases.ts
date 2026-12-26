/** The phone can be lost, looked at or accessed. This layer records only events backed by saved messages or a real case. */
import { log, systemCard } from '../engine/events';
import { registerActionHandler, resolveAction } from '../engine/actions';
import { newId, clamp, playerAge, type Sim } from '../engine/sim';
import { yearOfDay } from '../engine/calendar';
import type { ActionOutcome } from '../contracts/actions';
import type { Card, PhoneCaseRecord } from '../engine/state';
import { feedFame, isKnown, publicLife, sideRng } from './fameLayer';

const privateDataExists = (sim: Pick<Sim, 'state'>): boolean =>
  Boolean(sim.state.social?.dms.length);

function newCase(sim: Sim, kind: PhoneCaseRecord['kind'], deviceId: string, dataAtRisk: boolean): PhoneCaseRecord {
  const record: PhoneCaseRecord = { id: newId(sim, 'phone_case'), kind, day: sim.state.day, deviceId, status: 'open', dataAtRisk };
  (sim.state.phoneCases ??= []).push(record);
  return record;
}

/** Called at the point a handset is stolen; this does not assume that anything on it is later read. */
export function recordStolenPhone(sim: Sim, deviceId: string, passcodeProtected = false): PhoneCaseRecord {
  const item = newCase(sim, 'stolen_phone', deviceId, privateDataExists(sim));
  item.passcodeProtected = passcodeProtected;
  return item;
}

/** Record an actual police search from an existing case system. Search results never add an offence or prove guilt. */
export function recordPolicePhoneSearch(sim: Sim, entry: {
  id: string; day: number; deviceId: string; result: NonNullable<PhoneCaseRecord['searchResult']>;
}): PhoneCaseRecord | undefined {
  const cases = (sim.state.phoneCases ??= []);
  const existing = cases.find((x) => x.sourceId === entry.id);
  if (existing) return existing;
  const record = newCase(sim, 'police_search', entry.deviceId, false);
  record.day = entry.day;
  record.sourceId = entry.id;
  record.searchResult = entry.result;
  record.status = 'closed';
  return record;
}

function syncStreetSearches(sim: Sim): void {
  for (const entry of sim.state.streets?.phoneSearches ?? []) {
    recordPolicePhoneSearch(sim, entry);
  }
}

export function securePhone(sim: Sim): ActionOutcome {
  const phone = sim.state.phone;
  if (!phone) return { ok: false, outcome: 'no_phone', text: 'There is no phone to secure.' };
  if (phone.passcodeProtected) return { ok: false, outcome: 'already_secure', text: 'A passcode is already on it.' };
  phone.passcodeProtected = true;
  return { ok: true, outcome: 'secured', text: 'A passcode is on. It is one more thing between a lost phone and your messages.', inbox: { title: 'Phone secured', text: 'A passcode is now on your phone.', tone: 'good', importance: 1 } };
}

function cardFor(sim: Sim, item: PhoneCaseRecord): Card {
  const hacked = item.kind === 'hack_attempt';
  const title = hacked ? 'Someone tried your phone' : 'The old phone may still be open';
  const body = hacked
    ? item.dataAtRisk
      ? 'There was an attempt to get into your phone. Messages may be on it. A passcode helps, but it is not a guarantee.'
      : 'There was an attempt to get into your phone. There are no saved private messages on it, but it is still worth changing the lock.'
    : item.dataAtRisk
      ? item.passcodeProtected
        ? 'The handset is gone. It had a passcode, which helps. Nobody knows whether anyone got past it.'
        : 'The handset is gone. Messages on it could still be read. Nobody knows whether that has happened.'
      : 'The handset is gone. There were no saved private messages on it, so this is mostly the cost and inconvenience.';
  const choices = hacked
    ? [
      { id: 'secure', label: 'Put a passcode on it', hint: 'Make the next attempt harder.' },
      { id: 'report', label: 'Report the attempt', hint: 'Record what happened. It may help if it happens again.' },
      { id: 'ignore', label: 'Leave it for now', hint: 'The warning stays open.' },
    ]
    : [
      { id: 'report', label: 'Report the theft', hint: 'Close the phone and make a record.' },
      { id: 'warn', label: 'Warn people in your messages', hint: 'Awkward, but they will know to be careful.' },
      { id: 'ignore', label: 'Wait and see', hint: 'If messages are still on it, they may turn up later.' },
    ];
  return systemCard(sim, `fame_card_phone_case_${item.id}`, {
    title, body, choices, category: 'path', interrupt: 'people', roles: { case: item.id },
  });
}

function exposeMessage(sim: Sim, item: PhoneCaseRecord): void {
  const dms = sim.state.social?.dms ?? [];
  if (!dms.length) return;
  const dm = sideRng(sim, `phone-leak:${item.id}`).pick(dms);
  const npc = sim.state.npcs[dm.npcId];
  const withName = npc?.firstName ?? 'someone you know';
  const title = `A private message with ${withName} is being passed around`;
  const detail = `A saved message from ${yearOfDay(dm.day)} was taken from a lost phone. The message itself is not printed here.`;
  sim.state.player.stress = clamp(sim.state.player.stress + 4, 0, 100);
  feedFame(sim, { tag: 'private_life', title, detail, about: `phone_case:${item.id}`, ...(npc ? { npcIds: [npc.id] } : {}) });
  log(sim, { kind: 'event', title: 'A message gets out', text: detail, significance: 2, eventId: 'phone_private_message_leak', ...(npc ? { npcIds: [npc.id] } : {}) });
}

/** Resolve one phone warning through the same saved action flow used by other phone choices. */
export function answerPhoneCase(sim: Sim, caseId: string, choice: string): ActionOutcome {
  const item = (sim.state.phoneCases ?? []).find((x) => x.id === caseId);
  if (!item || item.status !== 'open') return { ok: false, outcome: 'case_closed', text: 'That phone issue is already settled.' };
  if (choice === 'secure' && item.kind === 'hack_attempt') {
    if (!sim.state.phone || sim.state.phone.deviceId !== item.deviceId) return { ok: false, outcome: 'phone_gone', text: 'That handset is gone. Secure the replacement instead.' };
    sim.state.phone.passcodeProtected = true;
    item.status = 'contained';
    return { ok: true, outcome: 'secured', text: 'You change the lock and sign out of the old sessions. Nothing shows that anyone got in.' };
  }
  if (choice === 'report') {
    item.status = 'contained';
    log(sim, { kind: 'system', title: item.kind === 'hack_attempt' ? 'Phone access reported' : 'Phone theft reported', text: 'A record is made. It does not tell you who was responsible.', significance: 1, eventId: 'phone_risk_reported' });
    return { ok: true, outcome: 'reported', text: 'You report it and keep the reference number. It is a record, not a promise.' };
  }
  if (choice === 'warn' && item.kind === 'stolen_phone') {
    item.status = 'contained';
    sim.state.player.stress = clamp(sim.state.player.stress + 1, 0, 100);
    return { ok: true, outcome: 'contacts_warned', text: 'You tell the people in those messages. It is an awkward afternoon, and a useful one.' };
  }
  if (choice === 'ignore') {
    item.nextReviewDay = sim.state.day + 60;
    return { ok: true, outcome: 'left_open', text: 'You leave it alone. The risk is not settled.' };
  }
  return { ok: false, outcome: 'unavailable', text: 'That choice does not fit this phone issue.' };
}

export function resolvePhoneCaseCard(sim: Sim, card: Card, choiceId: string): string {
  const result = resolveAction(sim, {
    system: 'fame', kind: 'phone_case_choice', actor: { type: 'player' }, origin: 'story_card',
    inputs: { caseId: card.roles.case ?? '', choice: choiceId }, stream: 'events',
  });
  return result.outcome?.text ?? '';
}

registerActionHandler('fame', 'secure_phone', (sim) => securePhone(sim));
registerActionHandler('fame', 'phone_case_choice', (sim, request) => answerPhoneCase(sim, String(request.inputs.caseId ?? ''), String(request.inputs.choice ?? '')));

/** Monthly phone risks use their own seed-derived stream; opening a page or taking another action cannot reroll them. */
export function phoneCasesMonthly(sim: Sim): Card[] {
  if (sim.state.ended) return [];
  syncStreetSearches(sim);
  const cards: Card[] = [];
  const phone = sim.state.phone;
  const device = phone && sim.content.devices.flatMap((pack) => pack.devices).find((d) => d.id === phone.deviceId);
  const life = sim.state.publicLife;
  if (phone && device?.capabilities.includes('internet') && playerAge(sim) >= 18 && (sim.state.social?.accounts.length || isKnown(sim))) {
    const lastCheck = life?.last.phone_hack_check ?? 0;
    const openHack = (sim.state.phoneCases ?? []).some((item) => item.kind === 'hack_attempt' && item.status === 'open');
    if (!openHack && sim.state.day - lastCheck >= 180) {
      const publicLifeState = publicLife(sim);
      publicLifeState.last.phone_hack_check = sim.state.day;
      const reach = sim.state.fameLayer?.reach;
      const heat = sim.state.fameLayer?.heat ?? 0;
      const chance = Math.min(0.045, 0.004 + (reach?.national ?? 0) * 0.0002 + heat * 0.00008);
      const rng = sideRng(sim, `phone-hack:${phone.deviceId}:${sim.state.day}`);
      if (rng.chance(phone.passcodeProtected ? chance * 0.35 : chance)) {
        const item = newCase(sim, 'hack_attempt', phone.deviceId, privateDataExists(sim));
        cards.push(cardFor(sim, item));
      }
    }
  }

  for (const item of sim.state.phoneCases ?? []) {
    if (item.status !== 'open' || item.kind === 'police_search') continue;
    const age = sim.state.day - item.day;
    if (item.kind === 'stolen_phone' && age >= 30 && item.nextReviewDay === undefined) {
      item.nextReviewDay = sim.state.day;
      cards.push(cardFor(sim, item));
      continue;
    }
    if (item.nextReviewDay === undefined || item.nextReviewDay > sim.state.day) continue;
    item.nextReviewDay = sim.state.day + 60;
    const rng = sideRng(sim, `phone-open-risk:${item.id}:${sim.state.day}`);
    if (item.dataAtRisk && rng.chance(item.kind === 'stolen_phone' ? item.passcodeProtected ? 0.06 : 0.18 : 0.08)) {
      item.status = 'leaked';
      if (item.kind === 'stolen_phone') exposeMessage(sim, item);
      else {
        sim.state.player.stress = clamp(sim.state.player.stress + 3, 0, 100);
        log(sim, { kind: 'event', title: 'An old phone session was used', text: 'A saved account session was closed. There is no sign that a message was published.', significance: 1, eventId: 'phone_session_misuse' });
      }
    } else if (!item.dataAtRisk && age >= 120) {
      item.status = 'closed';
    }
  }
  return cards;
}

