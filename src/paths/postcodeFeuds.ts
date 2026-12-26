/**
 * Postcode feuds: a small, persistent street story that can begin around school, last for years and
 * sometimes put a player in the middle of a rideout. Incidents use the shared case flow; this file
 * models choices and consequences, not tactics or graphic violence.
 */
import { byCity } from '../world/countries';
import { registerActionHandler, resolveAction } from '../engine/actions';
import type { ActionOutcome } from '../contracts/actions';
import type { RandomStream } from '../engine/rng';
import { areaNow } from '../world/areas';
import { createNpc, birthDayForAge, clamp, newId, playerAge, type Sim } from '../engine/sim';
import { systemCard } from '../engine/events';
import { createRng } from '../engine/rng';
import { recordCrimeCase } from '../engine/justiceLedger';
import type { Card } from '../engine/state';
import { ymdFromDay } from '../engine/calendar';
import { cellById, cellsOf } from '../world/crews';
import { currentTie, ensureStreets, pushArea } from '../world/streets';
import type { PostcodeFeud, RideoutRecord, StreetChatAction, StreetGroupChat } from '../world/streetState';

/** When boys fighting over a few streets became a thing with a name here, and what people called a night like that. */
interface Local { from: number; feud: string; out: string; side: string }
const LOCAL: Record<'london' | 'new_york' | 'berlin', Local> = {
  london: { from: 1998, feud: 'postcode war', out: 'riding out', side: 'the next postcode' },
  new_york: { from: 1950, feud: 'fight over the block', out: 'going over there', side: 'the next block' },
  berlin: { from: 1985, feud: 'fight over the Kiez', out: 'going over there', side: 'the next Kiez' },
};
const local = (sim: Sim) => byCity<Local>(sim.state.city, LOCAL);

const SCHOOL_AGES = new Set(['primary', 'secondary', 'sixth_form']);
/** Modelled tuning chance for messages to be read once police seize a phone; not a real-world statistic. */
export const PHONE_READ_START_BP = 3_500;

function feudById(sim: Sim, id: string): PostcodeFeud | undefined {
  return sim.state.streets?.postcodeFeuds?.find((f) => f.id === id && f.status !== 'ended');
}

function latestRideoutChat(sim: Sim, feudId: string): StreetGroupChat | undefined {
  return sim.state.streets?.groupChats?.filter((chat) => chat.feudId === feudId && !chat.closedDay).at(-1);
}

function appendRideoutMessage(sim: Sim, chat: StreetGroupChat, action: StreetChatAction): void {
  const messageText: Record<StreetChatAction, string> = {
    invite: 'Someone asks if you are coming out tonight.',
    accept: 'You say you are coming.',
    leave: 'You say you are heading home.',
    call_for_help: 'You say you have called for help.',
    keep_distance: 'You say you are staying back.',
    decline: 'You say you are not coming.',
    cool_down: 'You ask everyone to leave it for tonight.',
  };
  chat.messages.push({
    id: `${chat.id}_${chat.messages.length + 1}`,
    day: sim.state.day,
    speakerId: sim.state.player.id,
    action,
    text: messageText[action],
  });
}

function recordRideoutChat(sim: Sim, feud: PostcodeFeud, action: StreetChatAction): StreetGroupChat | undefined {
  // Group messaging is only modelled once everyday internet phones exist in the content era.
  if (ymdFromDay(sim.state.day).year < 2005) return undefined;
  const st = ensureStreets(sim)!.st;
  st.groupChats ??= [];
  let chat = latestRideoutChat(sim, feud.id);
  if (!chat) {
    const crewIds = sim.state.player.paths.crime.crew?.map((member) => member.npcId) ?? [];
    const memberIds = [...new Set([sim.state.player.id, ...feud.peerIds, ...crewIds])];
    chat = {
      id: `street_chat_${st.nextId++}`,
      feudId: feud.id,
      createdDay: sim.state.day,
      memberIds,
      messages: [],
    };
    st.groupChats.push(chat);
    const inviterId = feud.peerIds[0] ?? sim.state.player.id;
    chat.messages.push({ id: `${chat.id}_1`, day: sim.state.day, speakerId: inviterId, action: 'invite', text: 'One of the group asks if you are coming out tonight.' });
  }
  appendRideoutMessage(sim, chat, action);
  return chat;
}

/** Creates the saved feud when a school conflict becomes a lasting sides-taking problem. */
export function startPostcodeFeud(sim: Sim, peerIds: string[] = []): PostcodeFeud | undefined {
  const layer = ensureStreets(sim);
  if (!layer) return undefined;
  const { st } = layer;
  st.postcodeFeuds ??= [];
  const current = st.postcodeFeuds.find((f) => f.status !== 'ended');
  if (current) return current;
  const area = sim.state.player.neighbourhood;
  const homeCell = cellsOf(sim.content, sim.state.city).find((cell) => cell.district === area);
  const rivalCell = homeCell?.neighbours.map((id) => cellById(sim.content, sim.state.city, id)).find(Boolean);
  const feud: PostcodeFeud = {
    id: `feud_${st.nextId++}`,
    startedDay: sim.state.day,
    homeArea: area,
    rivalArea: rivalCell?.label ?? local(sim).side,
    peerIds: peerIds.filter((id) => Boolean(sim.state.npcs[id])),
    status: 'tension',
    intensity: 18,
    playerStance: 'none',
    rideoutCount: 0,
    incidentIds: [],
  };
  st.postcodeFeuds.push(feud);
  return feud;
}

function schoolConflictCard(sim: Sim, feud: PostcodeFeud): Card {
  const peer = feud.peerIds.map((id) => sim.state.npcs[id]).find(Boolean);
  const name = peer ? `${peer.firstName} ${peer.surname}` : 'someone from school';
  const card = systemCard(sim, 'path_postcode_school', {
    title: 'It started at school',
    body: `${name} was chased home by three boys from ${feud.rivalArea}, over something said in a corridor. By Friday it is no longer about the corridor. Your friends would like to know where you stand, and so would the boys.`,
    category: 'crime', interrupt: 'people', significance: 3,
    ...(peer ? { roles: { peer: peer.id } } : {}),
    choices: [
      { id: 'stay_out', label: 'Stay out of it', hint: 'You will be called soft, for about a term.' },
      { id: 'back_friend', label: 'Back your friend', hint: 'They will remember it. So will the other side.' },
      { id: 'trusted_adult', label: 'Tell someone you trust', hint: 'It might stop. You will not be thanked.' },
    ],
  });
  card.eventId = `path_postcode_school_${feud.id}`;
  return card;
}

function rideoutCard(sim: Sim, feud: PostcodeFeud): Card {
  const card = systemCard(sim, 'path_postcode_rideout', {
    title: 'They want you there tonight',
    body: `Your phone, or a stone at the window: they are ${local(sim).out} tonight, to ${feud.rivalArea}, and there is a space for you. Nobody says what happens when you get there. Somebody has brought a bag he will not open.`,
    category: 'crime', interrupt: 'danger', significance: 4,
    choices: [
      { id: 'stay_back', label: 'Stay back', hint: 'They will go anyway.' },
      { id: 'cool_it', label: 'Try to cool it down', hint: 'Somebody has to say it first.' },
      { id: 'go', label: 'Go with them', hint: 'You can still leave. If you stay and somebody is hurt, you can be charged for it.' },
    ],
  });
  card.eventId = `path_postcode_rideout_${feud.id}`;
  return card;
}

function rideoutFollowUpCard(sim: Sim, feud: PostcodeFeud): Card {
  const card = systemCard(sim, 'path_postcode_rideout_followup', {
    title: 'The street gets loud',
    body: `People are shouting in ${feud.rivalArea}. You can leave, keep your distance, or call for help. No one can promise what the others will do.`,
    category: 'crime', interrupt: 'danger', significance: 4,
    choices: [
      { id: 'leave_now', label: 'Leave now', hint: 'Go home before the argument turns into something worse.' },
      { id: 'stay_near', label: 'Keep your distance', hint: 'Stay out of the argument, but be there. If somebody is hurt, you can be charged with the rest.' },
      { id: 'call_for_help', label: 'Call for help', hint: 'Get an adult or emergency help involved.' },
    ],
  });
  card.eventId = `path_postcode_rideout_followup_${feud.id}`;
  return card;
}

/** Monthly, seeded, low-volume school conflict and long-running feud simulation. */
export function tickPostcodeFeuds(sim: Sim): Card | undefined {
  const layer = ensureStreets(sim);
  if (!layer) return undefined;
  const { st } = layer;
  if (sim.state.player.paths.crime.busy === 'prison') return undefined;
  st.postcodeFeuds ??= [];
  st.rideouts ??= [];
  const date = ymdFromDay(sim.state.day);
  const month = date.year * 12 + date.month;
  if (date.year < local(sim).from) return undefined;
  const rng = createRng(`${sim.state.seed}:postcode-feud:${sim.state.city}:${month}`, 'events');
  let feud = st.postcodeFeuds.find((item) => item.status !== 'ended');
  const age = playerAge(sim);
  const schoolStage = SCHOOL_AGES.has(sim.state.player.education.stage);

  // Once in a life is enough, and most lives never see one.
  if (!st.postcodeFeuds.length && age >= 11 && age <= 17 && schoolStage) {
    const area = areaNow(sim, sim.state.player.neighbourhood);
    // Area pressure changes the chance; it never means a child is destined to join a crew.
    const pressure = area ? clamp((area.deprivationBp + area.violenceBp - area.youthServicesBp * 0.7) / 10_000, 0.05, 0.72) : 0.12;
    if (rng.chance(0.001 + pressure * 0.006)) {
      const peer = createNpc(sim, rng, {
        birthDay: birthDayForAge(sim, rng, clamp(age + rng.int(-1, 1), 11, 18)),
        context: 'school', bond: 'friend', relationship: 22, occupation: 'student',
      });
      feud = startPostcodeFeud(sim, [peer.id]);
      if (feud) return schoolConflictCard(sim, feud);
    }
  }

  if (!feud || feud.status === 'ended') return undefined;
  const ageLong = sim.state.day - feud.startedDay;
  if (feud.status === 'tension' && ageLong >= 180) feud.status = 'feud';
  // Somebody who has joined a crew gets asked by the crew instead (beef.ts), never by both.
  if (!currentTie(st) && feud.playerStance === 'involved' && age >= 14 && feud.status === 'feud' && sim.state.day - (feud.lastIncidentDay ?? feud.startedDay) >= 120 && rng.chance(0.08)) {
    return rideoutCard(sim, feud);
  }
  // A feud can cool without another player prompt. It remains in the record for later callbacks.
  if (feud.status === 'cooling' && rng.chance(0.18)) feud.status = 'ended';
  return undefined;
}

function resolveFeudAction(sim: Sim, request: import('../engine/actions').QueuedRequest, _rng: RandomStream): ActionOutcome {
  const feud = feudById(sim, String(request.inputs.feudId ?? ''));
  const choice = String(request.inputs.choice ?? '');
  const st = sim.state.streets;
  if (!feud || !st) return { ok: false, outcome: 'feud_missing', text: 'That dispute has passed.' };
  // Each rideout gets its own saved-seed stream; resolving this card cannot move another gameplay roll.
  const rng = createRng(`${sim.state.seed}:postcode-rideout:${request.id}`, 'world');
  st.rideouts ??= [];
  if (request.kind === 'postcode_school_choice') {
    if (choice === 'stay_out') {
      feud.playerStance = 'staying_out';
      feud.intensity = Math.max(0, feud.intensity - 4);
      return { ok: true, outcome: 'stayed_out', text: 'You take the long way home for a while. Nobody chases you, and nobody saves you a seat.' };
    }
    if (choice === 'trusted_adult') {
      feud.playerStance = 'mediating';
      feud.status = 'cooling';
      feud.intensity = Math.max(0, feud.intensity - 12);
      return { ok: true, outcome: 'asked_for_help', text: 'Letters go home on both sides. It goes quiet. Somebody works out who told, and does not mention it for years.' };
    }
    if (choice === 'back_friend') {
      feud.playerStance = 'involved';
      feud.status = 'feud';
      feud.intensity = Math.min(100, feud.intensity + 16);
      return { ok: true, outcome: 'backed_friend', text: 'You stand by your friend at the gates. Nothing happens. Everybody sees you there, which is the thing that happened.' };
    }
    return { ok: false, outcome: 'choice_unknown', text: '' };
  }

  if (request.kind !== 'postcode_rideout_choice') return { ok: false, outcome: 'choice_unknown', text: '' };
  if (choice === 'stay_back') {
    feud.rideoutCount++;
    feud.lastIncidentDay = sim.state.day;
    const record: RideoutRecord = { id: `rideout_${st.nextId++}`, feudId: feud.id, day: sim.state.day, joined: false, sloppy: false, outcome: 'stood_back' };
    st.rideouts.push(record);
    feud.intensity = Math.min(100, feud.intensity + 2);
    return { ok: true, outcome: 'stayed_back', text: 'You stay in and watch something without following it. In the morning they are all still alive, and none of them looks at you.', inbox: { title: 'They went without you', text: `The ${local(sim).feud} goes on. You were not there.`, tone: 'neutral', importance: 2 } };
  }
  if (choice === 'cool_it') {
    feud.rideoutCount++;
    feud.lastIncidentDay = sim.state.day;
    feud.status = 'cooling';
    feud.intensity = Math.max(0, feud.intensity - 20);
    feud.playerStance = 'mediating';
    st.rideouts.push({ id: `rideout_${st.nextId++}`, feudId: feud.id, day: sim.state.day, joined: false, sloppy: false, outcome: 'cooled_down' });
    return { ok: true, outcome: 'cooled_it', text: 'You say what two of them were already thinking. The bag goes back under a bed. Nobody ever says you were right.', inbox: { title: 'Nobody went anywhere', text: 'You talked them out of it, for tonight.', tone: 'good', importance: 3 } };
  }
  if (choice === 'go') {
    feud.playerStance = 'involved';
    feud.status = 'feud';
    recordRideoutChat(sim, feud, 'accept');
    return { ok: true, outcome: 'rideout_started', text: `You go with them. There is still time to leave before anyone gets hurt.`, tags: ['crime', 'street'] };
  }
  if (!['leave_now', 'stay_near', 'call_for_help'].includes(choice)) return { ok: false, outcome: 'choice_unknown', text: '' };

  feud.rideoutCount++;
  feud.lastIncidentDay = sim.state.day;
  const chatAction: StreetChatAction = choice === 'call_for_help' ? 'call_for_help' : choice === 'leave_now' ? 'leave' : 'keep_distance';
  const chat = latestRideoutChat(sim, feud.id);
  if (chat) {
    appendRideoutMessage(sim, chat, chatAction);
    chat.closedDay = sim.state.day;
  }
  if (choice === 'call_for_help') {
    feud.status = 'cooling';
    feud.playerStance = 'mediating';
    st.rideouts.push({ id: `rideout_${st.nextId++}`, feudId: feud.id, day: sim.state.day, joined: true, sloppy: false, ...(chat ? { chatId: chat.id } : {}), outcome: 'cooled_down' });
    return { ok: true, outcome: 'called_for_help', text: 'You call for help and leave the argument to the adults who arrive. Nobody thanks you. The group chat goes quiet for a few days.', inbox: { title: 'Help called', text: 'A trusted adult and emergency help were brought in before anyone was badly hurt.', tone: 'good', importance: 3 }, tags: ['crime', 'street', 'safety'] };
  }
  const violence = rng.chance(choice === 'leave_now' ? 0.14 : 0.38);
  // Somebody who had gone home did not do it, and is never charged as if they had.
  const left = choice === 'leave_now';
  const sloppy = violence && rng.chance(left ? 0.25 : 0.52) && !left;
  feud.playerStance = choice === 'stay_near' ? 'involved' : feud.playerStance;
  feud.intensity = Math.min(100, feud.intensity + (violence ? 14 : 5));
  let incidents: import('../contracts/incidents').IncidentDraft[] = [];
  if (violence) {
    const victim = createNpc(sim, rng, {
      birthDay: birthDayForAge(sim, rng, rng.int(16, 38)),
      context: 'neighbourhood', bond: 'acquaintance', relationship: 8, occupation: 'local resident',
    });
    const evidence = sloppy
      ? [{ kind: rng.chance(0.5) && ymdFromDay(sim.state.day).year >= 2004 ? 'recording' as const : 'witness' as const, strength: 24, heldBy: 'police', note: '' }]
      : [{ kind: 'report' as const, strength: 0, heldBy: 'police', note: 'A report describes a confrontation but does not identify who took part.' }];
    incidents = [{
      kind: 'violence', place: { where: sim.state.city, neighbourhood: feud.homeArea, country: sim.state.country },
      offenderIds: left ? [] : [sim.state.player.id], victimIds: [victim.id], severity: 2,
      summary: `Two groups met at the edge of ${feud.homeArea}. ${victim.firstName} ${victim.surname}, who was walking home, was hurt.`,
      evidence,
    }];
    for (const e of incidents[0]!.evidence ?? []) if (!e.note) e.note = e.kind === 'recording' ? 'A recording shows a group running. One face is clear.' : 'A woman at a bus stop picked one face out of the group.';
    pushArea(sim, feud.homeArea, { violence: 25 });
  }
  const record: RideoutRecord = { id: `rideout_${st.nextId++}`, feudId: feud.id, day: sim.state.day, joined: true, sloppy, ...(chat ? { chatId: chat.id } : {}), outcome: violence ? 'incident_reported' : 'no_incident' };
  st.rideouts.push(record);
  const crime = sim.state.player.paths.crime;
  crime.heat = clamp(crime.heat + (violence ? (sloppy ? 16 : 9) : 3), 0, 100);
  return {
    ok: true,
    outcome: violence ? (sloppy ? 'rideout_evidence_left' : 'rideout_incident') : 'rideout_no_incident',
    text: violence
      ? (sloppy ? 'It turns into a brief fight. A person who was not with either group is hurt. A witness has given the police a description.' : 'The argument turns into a brief fight. Someone is hurt, but no witness can say who did what.')
      : 'A bus comes between the groups. The argument carries on online, but everyone gets home.',
    incidents,
    ...(violence ? { inbox: { title: 'Somebody was hurt', text: sloppy ? 'The police have a description, and it is not a bad one.' : 'The police are asking on the street. So far nobody saw anything.', tone: sloppy ? 'warning' as const : 'neutral' as const, importance: sloppy ? 4 : 3 } } : {}),
    tags: ['crime', 'street', 'justice'],
  };
}

registerActionHandler('crime', 'postcode_school_choice', resolveFeudAction);
registerActionHandler('crime', 'postcode_rideout_choice', resolveFeudAction);

function seizedPhoneSearchHandler(sim: Sim, request: import('../engine/actions').QueuedRequest): ActionOutcome {
  const holderId = String(request.inputs.holderId ?? '');
  const phone = sim.state.phone;
  const st = sim.state.streets;
  if (!phone || phone.condition <= 0 || holderId !== sim.state.player.id || !st) {
    return { ok: false, outcome: 'phone_unavailable', text: 'There is no working phone to search.' };
  }
  st.phoneSearches ??= [];
  const prior = st.phoneSearches.find((entry) => entry.id === request.id);
  if (prior) return { ok: true, outcome: prior.result, text: '' };
  const chats = (st.groupChats ?? []).filter((chat) => chat.memberIds.includes(holderId) && chat.messages.some((message) => message.speakerId === holderId));
  const read = chats.length > 0 && createRng(`${sim.state.seed}:street-phone-read:${holderId}:${request.id}`, 'world').int(0, 9_999) < PHONE_READ_START_BP;
  const relevantChatIds = read ? chats.map((chat) => chat.id) : [];
  const incidentIds: string[] = [];
  if (read) {
    for (const rideout of st.rideouts ?? []) {
      if (!rideout.chatId || !relevantChatIds.includes(rideout.chatId) || !rideout.incidentId) continue;
      const incident = sim.state.incidents?.find((item) => item.id === rideout.incidentId);
      if (!incident || !['reported', 'investigating', 'charged'].includes(incident.status)) continue;
      const evidenceNote = `A message from ${sim.state.player.firstName} says they were going out; it does not show who caused the injury.`;
      if (incident.evidence.some((entry) => entry.note === evidenceNote)) continue;
      incident.evidence.push({
        id: newId(sim, 'ev'),
        kind: 'document',
        strength: 8,
        heldBy: 'police',
        note: evidenceNote,
      });
      incidentIds.push(incident.id);
    }
  }
  const result = chats.length === 0 ? 'read_no_relevant_chat' : read ? 'messages_read' : 'not_read';
  st.phoneSearches.push({ id: request.id, day: sim.state.day, holderId, deviceId: phone.deviceId, result, chatIds: relevantChatIds });
  const text = result === 'messages_read'
    ? 'A few messages from the group chat were copied into the file. They show who was talking, not who hurt anyone.'
    : result === 'not_read'
      ? 'The phone was searched, but the messages do not open.'
      : 'The phone was searched. There is no relevant group chat on it.';
  return {
    ok: true,
    outcome: result,
    text,
    ...(incidentIds.length ? { refs: { incidentIds } } : {}),
    ...(result === 'messages_read' ? { inbox: { title: 'Messages added to the case file', text, tone: 'warning' as const, importance: 3 } } : {}),
    tags: ['crime', 'justice', 'phone'],
  };
}

registerActionHandler('crime', 'seized_phone_search', seizedPhoneSearchHandler);

/** Search the player's seized phone once per arrest. Membership alone never names a person as an offender. */
export function searchSeizedStreetPhone(sim: Sim, holderId: string, searchId: string): void {
  const st = sim.state.streets;
  if (!sim.state.phone || sim.state.phone.condition <= 0 || holderId !== sim.state.player.id || !st?.groupChats?.some((chat) => chat.memberIds.includes(holderId)) || st.phoneSearches?.some((entry) => entry.id === searchId)) return;
  resolveAction(sim, {
    id: searchId,
    system: 'crime',
    kind: 'seized_phone_search',
    actor: { type: 'system', name: 'police phone search' },
    origin: 'follow_up',
    inputs: { holderId },
    stream: 'world',
    refs: { npcIds: holderId === sim.state.player.id ? [] : [holderId] },
  });
}

/** Resolve a card through the shared action record, incident and Inbox systems. */
export function resolvePostcodeFeudChoice(sim: Sim, card: Card, choiceId: string): string | undefined {
  const schoolPrefix = 'path_postcode_school_';
  const rideoutPrefix = 'path_postcode_rideout_';
  const followUpPrefix = 'path_postcode_rideout_followup_';
  const followUp = card.eventId.startsWith(followUpPrefix);
  const rideout = followUp || card.eventId.startsWith(rideoutPrefix);
  if (!rideout && !card.eventId.startsWith(schoolPrefix)) return undefined;
  const feudId = card.eventId.slice(followUp ? followUpPrefix.length : rideout ? rideoutPrefix.length : schoolPrefix.length);
  const resolution = resolveAction(sim, {
    system: 'crime', kind: rideout ? 'postcode_rideout_choice' : 'postcode_school_choice',
    actor: { type: 'player' }, origin: 'story_card',
    inputs: { feudId, choice: choiceId }, stream: 'events',
    refs: { npcIds: card.roles.peer ? [card.roles.peer] : [], places: [sim.state.player.neighbourhood] },
  });
  const feud = feudById(sim, feudId);
  if (!followUp && rideout && choiceId === 'go' && feud) {
    sim.state.queue.splice(1, 0, rideoutFollowUpCard(sim, feud));
  }
  const record = sim.state.streets?.rideouts?.at(-1);
  if (rideout && record?.feudId === feud?.id && resolution.incidents[0]) {
    if (record) record.incidentId = resolution.incidents[0].id;
    feud?.incidentIds.push(resolution.incidents[0].id);
    if (record?.sloppy) recordCrimeCase(sim, { crimeType: 'gang_conflict', perpetratorIds: [sim.state.player.id] }).status = 'investigating';
  }
  return resolution.outcome?.text ?? '';
}
