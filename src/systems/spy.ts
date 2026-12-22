/**
 * Spy game (A-WS-07): missions are generated from active wars, historical events and the highest-tension countries;
 * assets are real NPCs; each mission offers a lawful and an unlawful method; exposure creates an espionage incident
 * through the shared action flow and brings diplomatic fallout (sanctions, tension).
 */
import { pace } from '../engine/pace';
import { registerActionHandler, resolveAction, type ActionHandler } from '../engine/actions';
import { yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { clamp, createNpc, newId, type Sim } from '../engine/sim';
import type { GameState, SpyAsset, SpyMission, SpyState } from '../engine/state';
import type { ActionOutcome } from '../contracts/actions';
import { applySanctionShock } from './economy';

export const SPY_BRIEFING_ACTION = 'request_briefing';
export const SPY_RECRUIT_ACTION = 'recruit_asset';
export const SPY_RUN_ACTION = 'run_mission';

export type SpyMethod = 'lawful' | 'unlawful';

/** Places an agency worried about, by the years it worried about them. */
const TENSION_TARGETS: readonly { name: string; from: number; to: number }[] = [
  { name: 'Soviet Union', from: 1945, to: 1991 },
  { name: 'China', from: 1949, to: 2100 },
  { name: 'North Korea', from: 1950, to: 2100 },
  { name: 'East Germany', from: 1949, to: 1990 },
  { name: 'Cuba', from: 1960, to: 1991 },
  { name: 'Libya', from: 1970, to: 2011 },
  { name: 'Iran', from: 1979, to: 2100 },
  { name: 'Iraq', from: 1980, to: 2011 },
  { name: 'Russia', from: 1992, to: 2100 },
  { name: 'Syria', from: 2011, to: 2100 },
];
const targetsIn = (year: number): string[] => TENSION_TARGETS.filter((t) => year >= t.from && year <= t.to).map((t) => t.name);
const OPERATION_NAMES = ['Paper Lantern', 'Quiet Harbour', 'Copper Kettle', 'Long Shadow', 'Winter Bird', 'Glass Key', 'Salt Road'];

function spyOf(sim: Sim): SpyState {
  const s = sim.state;
  s.spy ??= { missions: [], assets: [], intel: 0 };
  s.spy.assets ??= [];
  s.spy.missions ??= [];
  s.spy.intel ??= 0;
  return s.spy;
}

function historicalMission(year: number): { title: string; brief: string; target: string; difficulty: number; rewardIntel: number } | undefined {
  if (year < 1945) {
    return {
      title: 'Wartime intelligence: the enemy capital',
      brief: 'A courier route and a safe house in occupied territory. Real borders, fictional network.',
      target: 'enemy territory',
      difficulty: 3,
      rewardIntel: 10,
    };
  }
  if (year < 1962) {
    return {
      title: 'Cold War: Berlin station',
      brief: 'A defector in East Berlin says he can copy the cipher ledger for one night only.',
      target: 'Soviet Union',
      difficulty: 2,
      rewardIntel: 10,
    };
  }
  if (year < 1980) {
    return {
      title: 'Cold War: the missile files',
      brief: 'Photographs of a transport yard, a timetable, and a lot of people who want the film destroyed.',
      target: 'Soviet Union',
      difficulty: 3,
      rewardIntel: 12,
    };
  }
  if (year < 1992) {
    return {
      title: 'Cold War: the last watch',
      brief: 'A station chief in a slowing alliance needs one more source before the budgets close.',
      target: 'Soviet Union',
      difficulty: 3,
      rewardIntel: 12,
    };
  }
  return {
    title: 'Modern intelligence: the hard target',
    brief: 'A network that meets face to face and leaves nothing on the wire.',
    target: 'a rival power',
    difficulty: 4,
    rewardIntel: 14,
  };
}

/** Generate the briefing from active wars, the historical moment and the highest-tension country. */
export function spyMissions(sim: Sim): SpyMission[] {
  const s = sim.state;
  const spy = spyOf(sim);
  if (spy.generatedDay !== undefined && spy.missions.length && spy.missions.some((mission) => mission.status === 'open')) return spy.missions;
  const rng = sim.rng.service;
  const year = yearOfDay(s.day);
  const fresh: SpyMission[] = [];
  const add = (mission: Omit<SpyMission, 'id' | 'status'>) => {
    if (spy.missions.some((item) => item.title === mission.title && item.status === 'open')) return;
    fresh.push({ ...mission, id: newId(sim, 'mis'), status: 'open' });
  };
  for (const war of (s.world?.wars ?? []).filter((item) => !item.endedDay)) {
    add({
      title: `Wartime intelligence: ${war.targetId.replace(/_/g, ' ')}`,
      brief: `The war cabinet wants order of battle and supply routes for ${war.targetId.replace(/_/g, ' ')}.`,
      source: 'war',
      target: war.targetId,
      warId: war.id,
      difficulty: 3,
      rewardIntel: 12,
    });
  }
  const historic = historicalMission(year);
  if (historic) add({ ...historic, source: 'history' });
  const tension = s.world?.tension ?? 20;
  const target = rng.pick(targetsIn(Math.min(2100, Math.max(1945, year))));
  const opName = OPERATION_NAMES[rng.int(0, OPERATION_NAMES.length - 1)] ?? 'Quiet Harbour';
  add({
    title: `Operation ${opName}`,
    brief: `Tension is ${tension}. Headquarters wants eyes on ${target}; the station has a local contact and a short window.`,
    source: 'tension',
    target,
    difficulty: tension >= 70 ? 4 : tension >= 40 ? 3 : 2,
    rewardIntel: tension >= 70 ? 14 : 10,
  });
  if (fresh.length) spy.missions.push(...fresh);
  spy.generatedDay = s.day;
  return spy.missions;
}

export function spyAssets(sim: Sim): SpyAsset[] {
  return spyOf(sim).assets.filter((asset) => asset.active && sim.state.npcs[asset.npcId]);
}

export function spySummary(sim: Sim): { missions: number; assets: number; intel: number } {
  const spy = spyOf(sim);
  return { missions: spy.missions.filter((item) => item.status === 'open').length, assets: spy.assets.filter((item) => item.active).length, intel: spy.intel };
}

function refuse(outcome: string, text: string): ActionOutcome {
  return {
    ok: false,
    outcome,
    text,
    inbox: { title: 'Intelligence request refused', text, tone: 'warning', importance: 2 },
    tags: ['refused'],
  };
}

const briefingHandler: ActionHandler = (sim): ActionOutcome => {
  const missions = spyMissions(sim);
  const open = missions.filter((item) => item.status === 'open');
  const lines = open.map((mission) => `${mission.title} (${mission.source}, difficulty ${mission.difficulty})`).join('; ');
  const text = open.length ? `The briefing desk has ${open.length} open tasking(s): ${lines}.` : 'The board is clear for now.';
  log(sim, { kind: 'system', title: 'Intelligence briefing', text, significance: 2, eventId: 'spy_briefing' });
  return {
    ok: true,
    outcome: 'briefing_ready',
    text,
    inbox: { title: 'Intelligence briefing', text, tone: 'neutral', importance: 3 },
    tags: ['spy', 'briefing'],
    data: { open: open.length, total: missions.length },
  };
};

const recruitHandler: ActionHandler = (sim, request, rng): ActionOutcome => {
  const s = sim.state;
  const spy = spyOf(sim);
  const role = String(request.inputs.role ?? 'local contact').slice(0, 60) || 'local contact';
  const soon = pace(sim, 'spy_recruit');
  if (soon) return refuse('too_soon', soon);
  const npc = createNpc(sim, rng, {
    birthDay: s.day - rng.int(26, 52) * 365,
    context: 'work',
    occupation: 'contact',
    bond: 'acquaintance',
    relationship: 35,
  });
  const asset: SpyAsset = {
    id: newId(sim, 'asset'),
    npcId: npc.id,
    role,
    loyalty: 50,
    exposure: 10,
    active: true,
    recruitedDay: s.day,
  };
  spy.assets.push(asset);
  const name = `${npc.firstName} ${npc.surname}`;
  const text = `You recruit ${name} as ${role}. A real person with a real file, a real landlord and real doubts.`;
  log(sim, { kind: 'milestone', title: `Asset recruited: ${name}`, text, significance: 3, eventId: 'spy_recruit' });
  return {
    ok: true,
    outcome: 'asset_recruited',
    text,
    inbox: { title: `Asset recruited: ${name}`, text, tone: 'neutral', importance: 3 },
    refs: { npcIds: [npc.id] },
    tags: ['spy', 'asset', 'recruited'],
    data: { assetId: asset.id, npcId: npc.id },
  };
};

const runMissionHandler: ActionHandler = (sim, request, rng): ActionOutcome => {
  const s = sim.state;
  const spy = spyOf(sim);
  const missionId = String(request.inputs.missionId ?? '');
  const assetId = String(request.inputs.assetId ?? '');
  const method: SpyMethod = request.inputs.method === 'unlawful' ? 'unlawful' : 'lawful';
  const mission = spy.missions.find((item) => item.id === missionId);
  if (!mission) return refuse('missing_mission', 'No such mission.');
  if (mission.status !== 'open') return refuse('mission_closed', 'That mission is already closed.');
  const asset = spy.assets.find((item) => item.id === assetId);
  if (!asset || !asset.active) return refuse('no_asset', 'You need an active asset for the operation.');
  if (!s.npcs[asset.npcId]) return refuse('missing_npc', 'The asset is no longer on the books.');
  const lawfulOnly = mission.source === 'history' && mission.title.includes('Wartime');
  if (lawfulOnly && method === 'unlawful') return refuse('lawful_only', 'In this wartime setting, headquarters will authorise only a lawful method.');
  const soon = pace(sim, 'spy_mission');
  if (soon) return refuse('too_soon', soon);
  const successChance = clamp(0.5 + asset.loyalty / 260 - mission.difficulty * 0.05 + (method === 'unlawful' ? 0.12 : 0), 0.15, 0.92);
  const success = rng.next() < successChance;
  const exposureChance = method === 'unlawful' ? 0.45 : success ? 0.12 : 0.3;
  const exposed = rng.next() < exposureChance;
  mission.status = exposed ? 'blown' : 'done';
  const exposureGain = method === 'unlawful' ? 25 : 12;
  asset.exposure = clamp(asset.exposure + exposureGain + (success ? 0 : 8), 0, 100);
  asset.loyalty = clamp(asset.loyalty + (success ? 5 : -6), 0, 100);
  if (asset.exposure >= 75 || exposed) asset.active = false;
  const world = (s.world ??= {});
  world.tension = clamp((world.tension ?? 20) + (exposed ? 12 : success ? 3 : 6), 0, 100);
  if (success && !exposed) spy.intel += mission.rewardIntel;
  else if (success) spy.intel += Math.round(mission.rewardIntel / 2);
  if (exposed) {
    world.sanctions ??= [];
    if (!world.sanctions.some((entry) => entry.by === mission.target)) {
      world.sanctions.push({ by: mission.target, since: s.day });
      applySanctionShock(sim, mission.target, { causedBy: request.id });
    }
  }
  const text = exposed
    ? method === 'unlawful'
      ? `The operation against ${mission.target} is blown. A foreign service has photographs, a recording and a name; sanctions follow.`
      : `The operation against ${mission.target} is exposed. The asset is burned, the embassy is complaining, and sanctions follow.`
    : success
      ? `The operation succeeds. ${mission.rewardIntel} points of intelligence reach the file; ${mission.target} notices nothing.`
      : `The operation fails quietly. No intelligence, a shaken asset, and a file that will need a second attempt.`;
  log(sim, {
    kind: 'milestone',
    title: `${mission.title}: ${exposed ? 'blown' : success ? 'success' : 'failed'}`,
    text,
    significance: exposed ? 4 : 3,
    eventId: 'spy_mission',
  });
  const outcome: ActionOutcome = {
    ok: true,
    outcome: exposed ? 'mission_blown' : success ? 'mission_success' : 'mission_failed',
    text,
    inbox: { title: `${mission.title}: ${exposed ? 'blown' : success ? 'success' : 'failed'}`, text, tone: exposed ? 'bad' : success ? 'good' : 'warning', importance: exposed ? 4 : 3 },
    refs: { npcIds: [asset.npcId], places: [mission.target] },
    tags: ['spy', 'mission', method, exposed ? 'exposed' : success ? 'success' : 'failed'],
    data: { missionId: mission.id, assetId: asset.id, success, exposed, method, intel: spy.intel },
  };
  if (exposed) {
    outcome.incidents = [
      {
        kind: 'espionage',
        place: { where: mission.target.replace(/\s+/g, '_').toLowerCase(), country: mission.target },
        offenderIds: [s.player.id, asset.npcId],
        witnessIds: [],
        evidence: [
          {
            kind: 'intercept',
            strength: method === 'unlawful' ? 70 : 50,
            heldBy: 'foreign service',
            note: 'Intercepted communications and a surveillance photograph from the operation.',
          },
        ],
        severity: method === 'unlawful' ? 5 : 4,
        summary: `An espionage operation against ${mission.target} was exposed; the asset and a handler are named in the foreign service report.`,
        jurisdiction: 'international',
      },
    ];
  }
  return outcome;
};

registerActionHandler('spy', SPY_BRIEFING_ACTION, briefingHandler);
registerActionHandler('spy', SPY_RECRUIT_ACTION, recruitHandler);
registerActionHandler('spy', SPY_RUN_ACTION, runMissionHandler);

export function requestSpyBriefing(sim: Sim) {
  return resolveAction(sim, {
    system: 'spy',
    kind: SPY_BRIEFING_ACTION,
    actor: { type: 'system', name: 'intelligence desk' },
    origin: 'player_choice',
    inputs: {},
    stream: 'service',
    refs: {},
  });
}

export function recruitAsset(sim: Sim, role = 'local contact') {
  return resolveAction(sim, {
    system: 'spy',
    kind: SPY_RECRUIT_ACTION,
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { role },
    stream: 'service',
    refs: {},
  });
}

export function runSpyMission(sim: Sim, missionId: string, method: SpyMethod, assetId: string) {
  return resolveAction(sim, {
    system: 'spy',
    kind: SPY_RUN_ACTION,
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { missionId, method, assetId },
    stream: 'service',
    refs: {},
  });
}
