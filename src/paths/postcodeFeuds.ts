/**
 * Postcode feuds: a small, persistent street story that can begin around school, last for years and
 * sometimes put a player in the middle of a rideout. Incidents use the shared case flow; this file
 * models choices and consequences, not tactics or graphic violence.
 */
import { registerActionHandler, resolveAction } from '../engine/actions';
import type { ActionOutcome } from '../contracts/actions';
import type { RandomStream } from '../engine/rng';
import { areaNow } from '../world/areas';
import { createNpc, birthDayForAge, clamp, playerAge, type Sim } from '../engine/sim';
import { systemCard } from '../engine/events';
import { createRng } from '../engine/rng';
import type { Card } from '../engine/state';
import { ymdFromDay } from '../engine/calendar';
import { cellById, cellsOf } from '../world/crews';
import { ensureStreets, pushArea } from '../world/streets';
import type { PostcodeFeud, RideoutRecord } from '../world/streetState';

const SCHOOL_AGES = new Set(['primary', 'secondary', 'sixth_form']);

function feudById(sim: Sim, id: string): PostcodeFeud | undefined {
  return sim.state.streets?.postcodeFeuds?.find((f) => f.id === id && f.status !== 'ended');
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
    rivalArea: rivalCell?.label ?? `${area} nearby`,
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
    title: 'The argument follows you home',
    body: `${name} says people from the other side are looking for trouble again. Friends want you to show where you stand. A row at school can turn into a feud if everyone keeps feeding it.`,
    category: 'crime', interrupt: 'people', significance: 3,
    ...(peer ? { roles: { peer: peer.id } } : {}),
    choices: [
      { id: 'stay_out', label: 'Stay out of it', hint: 'Keep your distance. Some friends may call you soft.' },
      { id: 'back_friend', label: 'Back your friend', hint: 'You take a side. The feud is more likely to follow you.' },
      { id: 'trusted_adult', label: 'Tell someone you trust', hint: 'An adult may step in. Your friends may be annoyed.' },
    ],
  });
  card.eventId = `path_postcode_school_${feud.id}`;
  return card;
}

function rideoutCard(sim: Sim, feud: PostcodeFeud): Card {
  const card = systemCard(sim, 'path_postcode_rideout', {
    title: 'They want you there tonight',
    body: `The postcode feud has been going on for a while. Your friends are heading out to confront the other side and ask you to come. Someone could get hurt, and police may look at everyone who was there.`,
    category: 'crime', interrupt: 'danger', significance: 4,
    choices: [
      { id: 'go', label: 'Go with them', hint: 'You may be named in a real police case if things turn violent.' },
      { id: 'stay_back', label: 'Stay back', hint: 'The group goes without you. The feud may still carry on.' },
      { id: 'cool_it', label: 'Try to cool it down', hint: 'Ask your side to leave it for tonight.' },
    ],
  });
  card.eventId = `path_postcode_rideout_${feud.id}`;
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
  const rng = createRng(`${sim.state.seed}:postcode-feud:${sim.state.city}:${month}`, 'events');
  let feud = st.postcodeFeuds.find((item) => item.status !== 'ended');
  const age = playerAge(sim);
  const schoolStage = SCHOOL_AGES.has(sim.state.player.education.stage);

  if (!feud && age >= 11 && age <= 17 && schoolStage) {
    const area = areaNow(sim, sim.state.player.neighbourhood);
    // Area pressure changes the chance; it never means a child is destined to join a crew.
    const pressure = area ? clamp((area.deprivationBp + area.violenceBp - area.youthServicesBp * 0.7) / 10_000, 0.05, 0.72) : 0.12;
    if (rng.chance(0.035 + pressure * 0.09)) {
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
  if (feud.playerStance === 'involved' && age >= 14 && feud.status === 'feud' && sim.state.day - (feud.lastIncidentDay ?? feud.startedDay) >= 120 && rng.chance(0.08)) {
    return rideoutCard(sim, feud);
  }
  // A feud can cool without another player prompt. It remains in the record for later callbacks.
  if (feud.status === 'cooling' && rng.chance(0.18)) feud.status = 'ended';
  return undefined;
}

function resolveFeudAction(sim: Sim, request: import('../engine/actions').QueuedRequest, rng: RandomStream): ActionOutcome {
  const feud = feudById(sim, String(request.inputs.feudId ?? ''));
  const choice = String(request.inputs.choice ?? '');
  const st = sim.state.streets;
  if (!feud || !st) return { ok: false, outcome: 'feud_missing', text: 'That dispute has passed.' };
  st.rideouts ??= [];
  if (request.kind === 'postcode_school_choice') {
    if (choice === 'stay_out') {
      feud.playerStance = 'staying_out';
      feud.intensity = Math.max(0, feud.intensity - 4);
      return { ok: true, outcome: 'stayed_out', text: 'You keep clear of it. A few people are disappointed, but you have not put yourself in the middle.' };
    }
    if (choice === 'trusted_adult') {
      feud.playerStance = 'mediating';
      feud.status = 'cooling';
      feud.intensity = Math.max(0, feud.intensity - 12);
      return { ok: true, outcome: 'asked_for_help', text: 'A trusted adult speaks to the school and families. Your friends may be annoyed, but the pressure eases.' };
    }
    if (choice === 'back_friend') {
      feud.playerStance = 'involved';
      feud.status = 'feud';
      feud.intensity = Math.min(100, feud.intensity + 16);
      return { ok: true, outcome: 'backed_friend', text: 'You stand by your friend. People now know which side you are on. You have not joined a gang, but the feud may now pull you into more trouble.' };
    }
    return { ok: false, outcome: 'choice_unknown', text: '' };
  }

  if (request.kind !== 'postcode_rideout_choice') return { ok: false, outcome: 'choice_unknown', text: '' };
  feud.rideoutCount++;
  feud.lastIncidentDay = sim.state.day;
  if (choice === 'stay_back') {
    const record: RideoutRecord = { id: `rideout_${st.nextId++}`, feudId: feud.id, day: sim.state.day, joined: false, sloppy: false, outcome: 'stood_back' };
    st.rideouts.push(record);
    feud.intensity = Math.min(100, feud.intensity + 2);
    return { ok: true, outcome: 'stayed_back', text: 'You stay home. The group goes without you. The feud is still there in the morning.', inbox: { title: 'You stayed out of the rideout', text: 'The postcode feud continues, but you were not there.', tone: 'neutral', importance: 2 } };
  }
  if (choice === 'cool_it') {
    feud.status = 'cooling';
    feud.intensity = Math.max(0, feud.intensity - 20);
    feud.playerStance = 'mediating';
    st.rideouts.push({ id: `rideout_${st.nextId++}`, feudId: feud.id, day: sim.state.day, joined: false, sloppy: false, outcome: 'cooled_down' });
    return { ok: true, outcome: 'cooled_it', text: 'You tell them this is going too far. A couple of people listen. The feud may cool, though old arguments do not vanish overnight.', inbox: { title: 'A rideout was called off', text: 'You helped your side leave it for tonight.', tone: 'good', importance: 3 } };
  }
  if (choice !== 'go') return { ok: false, outcome: 'choice_unknown', text: '' };

  const violence = rng.chance(0.46);
  const sloppy = violence && rng.chance(0.56);
  feud.playerStance = 'involved';
  feud.status = 'feud';
  feud.intensity = Math.min(100, feud.intensity + (violence ? 14 : 5));
  let incidents: import('../contracts/incidents').IncidentDraft[] = [];
  if (violence) {
    const victim = createNpc(sim, rng, {
      birthDay: birthDayForAge(sim, rng, rng.int(16, 38)),
      context: 'neighbourhood', bond: 'acquaintance', relationship: 8, occupation: 'local resident',
    });
    const evidence = sloppy
      ? [{ kind: rng.chance(0.5) ? 'recording' as const : 'witness' as const, strength: 24, heldBy: 'police', note: rng.chance(0.5) ? 'A nearby phone recording places the player with the group.' : 'A witness places the player with the group.' }]
      : [{ kind: 'report' as const, strength: 0, heldBy: 'police', note: 'A report describes a confrontation but does not identify who took part.' }];
    incidents = [{
      kind: 'violence', place: { where: sim.state.city, neighbourhood: feud.homeArea, country: sim.state.country },
      offenderIds: [sim.state.player.id], victimIds: [victim.id], severity: 2,
      summary: 'A confrontation between local groups left a local resident hurt. The player was reported as present.',
      evidence,
    }];
    pushArea(sim, feud.homeArea, { violence: 25 });
  }
  const record: RideoutRecord = { id: `rideout_${st.nextId++}`, feudId: feud.id, day: sim.state.day, joined: true, sloppy, outcome: violence ? 'incident_reported' : 'no_incident' };
  st.rideouts.push(record);
  const crime = sim.state.player.paths.crime;
  crime.heat = clamp(crime.heat + (violence ? (sloppy ? 16 : 9) : 3), 0, 100);
  return {
    ok: true,
    outcome: violence ? (sloppy ? 'rideout_evidence_left' : 'rideout_incident') : 'rideout_no_incident',
    text: violence
      ? (sloppy ? 'The confrontation turns violent. You leave in a hurry, but a nearby witness or phone recording may place you there. Police can use that in a case.' : 'The confrontation turns violent. Police hear about it, though there is no clear evidence tying you to what happened.')
      : 'The groups shout, then separate. Nobody is reported hurt. You were there, and the feud is now harder to leave.',
    incidents,
    ...(violence ? { inbox: { title: 'A postcode feud turned violent', text: sloppy ? 'A witness or phone recording may place you there. Investigators can follow that lead into a real case.' : 'Police are looking into the confrontation, but there is no clear evidence against you so far.', tone: sloppy ? 'warning' as const : 'neutral' as const, importance: sloppy ? 4 : 3 } } : {}),
    tags: ['crime', 'street', 'justice'],
  };
}

registerActionHandler('crime', 'postcode_school_choice', resolveFeudAction);
registerActionHandler('crime', 'postcode_rideout_choice', resolveFeudAction);

/** Resolve a card through the shared action record, incident and Inbox systems. */
export function resolvePostcodeFeudChoice(sim: Sim, card: Card, choiceId: string): string | undefined {
  const schoolPrefix = 'path_postcode_school_';
  const rideoutPrefix = 'path_postcode_rideout_';
  const rideout = card.eventId.startsWith(rideoutPrefix);
  if (!rideout && !card.eventId.startsWith(schoolPrefix)) return undefined;
  const feudId = card.eventId.slice(rideout ? rideoutPrefix.length : schoolPrefix.length);
  const resolution = resolveAction(sim, {
    system: 'crime', kind: rideout ? 'postcode_rideout_choice' : 'postcode_school_choice',
    actor: { type: 'player' }, origin: 'story_card',
    inputs: { feudId, choice: choiceId }, stream: 'events',
    refs: { npcIds: card.roles.peer ? [card.roles.peer] : [], places: [sim.state.player.neighbourhood] },
  });
  const feud = feudById(sim, feudId);
  const record = sim.state.streets?.rideouts?.at(-1);
  if (rideout && record?.feudId === feud?.id && resolution.incidents[0]) {
    if (record) record.incidentId = resolution.incidents[0].id;
    feud?.incidentIds.push(resolution.incidents[0].id);
  }
  return resolution.outcome?.text ?? '';
}
