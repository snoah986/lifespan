import { systemCard } from '../engine/events';
import { clamp, playerAge, type Sim } from '../engine/sim';
import type { CareerTacticalEdge, NotableCareerId, NotableCareerProgress } from '../engine/state';

export interface TacticalApproach {
  id: string;
  label: string;
  edge: CareerTacticalEdge;
  attributes: readonly (keyof Sim['state']['player']['attributes'])[];
  detail: string;
}

export interface NotableCareerDefinition {
  id: NotableCareerId;
  title: string;
  workspace: string;
  scene: string;
  training: string;
  accent: string;
  minAge: number;
  attributes: readonly (keyof Sim['state']['player']['attributes'])[];
  approaches: readonly [TacticalApproach, TacticalApproach, TacticalApproach];
}

const approach = (id: string, label: string, edge: CareerTacticalEdge, attributes: TacticalApproach['attributes'], detail: string): TacticalApproach => ({ id, label, edge, attributes, detail });

export const NOTABLE_CAREERS: readonly NotableCareerDefinition[] = [
  { id: 'football', title: 'Football', workspace: 'Pitch & Locker Room', scene: 'Scout Showcase', training: 'Pitch Drills / Sports Science', accent: 'emerald', minAge: 10, attributes: ['fitness', 'coordination', 'stamina'], approaches: [approach('touch', 'Own the first touch', 'precision', ['coordination', 'fitness'], 'Show the scout clean control and quick feet.'), approach('engine', 'Outwork the room', 'command', ['stamina', 'fitness'], 'Set the pace, keep moving, make them notice.'), approach('composure', 'Stay calm under eyes', 'public', ['stressTolerance', 'assertiveness'], 'Turn a noisy showcase into a simple game.') ] },
  { id: 'military', title: 'Military & Intelligence', workspace: 'Tactical Ops & Command', scene: 'Officer Selection Board', training: 'War-Games / Field Craft', accent: 'steel', minAge: 18, attributes: ['fitness', 'analytical', 'stressTolerance'], approaches: [approach('field', 'Lead from the front', 'command', ['fitness', 'assertiveness'], 'Take the field exercise and bring the team with you.'), approach('brief', 'Get the details right', 'numbers', ['analytical', 'memory'], 'Read the brief twice and make a careful plan.'), approach('steady', 'Hold your nerve', 'quiet', ['stressTolerance', 'trustworthiness'], 'Stay steady when the board puts pressure on.') ] },
  { id: 'politics', title: 'Politics', workspace: 'War Room', scene: 'Party Vetting & Hustings', training: 'Debate & Media Drill', accent: 'violet', minAge: 18, attributes: ['publicSpeaking', 'networking', 'integrity'], approaches: [approach('doorstep', 'Work the doorstep', 'public', ['charisma', 'empathy'], 'Listen first and make the pitch local.'), approach('organise', 'Bring the team together', 'command', ['networking', 'assertiveness'], 'Show you can organise people, not just give a speech.'), approach('policy', 'Know the plan inside out', 'numbers', ['intelligence', 'publicSpeaking'], 'Make the policy plain and answer the hard questions.') ] },
  { id: 'law', title: 'Law & Judiciary', workspace: 'Case Docket & Chambers', scene: 'Pupillage & Chambers Trial', training: 'Mock Cross-Examination', accent: 'ivory', minAge: 18, attributes: ['languageAptitude', 'publicSpeaking', 'analytical'], approaches: [approach('cross', 'Take the hard question', 'casework', ['languageAptitude', 'assertiveness'], 'Pick apart the facts without losing the room.'), approach('research', 'Build the clean argument', 'numbers', ['analytical', 'memory'], 'Show the panel where every claim comes from.'), approach('client', 'Earn the client’s trust', 'public', ['empathy', 'trustworthiness'], 'Make the law feel clear to someone under pressure.') ] },
  { id: 'tech', title: 'Tech Startup', workspace: 'Founder Console', scene: 'Seed Pitch Deck', training: 'Prototype Sprints', accent: 'cyan', minAge: 18, attributes: ['analytical', 'creativity', 'mathAptitude'], approaches: [approach('prototype', 'Show the working demo', 'prototype', ['analytical', 'creativity'], 'Let the product answer before the pitch does.'), approach('market', 'Know who needs it', 'public', ['networking', 'charisma'], 'Make the customer problem impossible to miss.'), approach('runway', 'Know every pound', 'numbers', ['mathAptitude', 'memory'], 'Show how you will use the money and survive the year.') ] },
  { id: 'music_film', title: 'Music & Film', workspace: 'Studio & Charts', scene: 'A&R / Studio Audition', training: 'Studio Sessions', accent: 'rose', minAge: 16, attributes: ['creativity', 'charisma', 'publicSpeaking'], approaches: [approach('live', 'Play it live', 'rollout', ['creativity', 'coordination'], 'Make the room feel the work, not the plan.'), approach('story', 'Tell them what it means', 'public', ['charisma', 'publicSpeaking'], 'Give the work a story people can carry.'), approach('craft', 'Show the craft', 'precision', ['memory', 'creativity'], 'Make the detail worth a second listen.') ] },
  { id: 'royalty', title: 'Royalty', workspace: 'Crown Chamber', scene: 'Palace Duties & Intrigue Board', training: 'Patronage & Public Service', accent: 'royal', minAge: 16, attributes: ['integrity', 'publicSpeaking', 'empathy'], approaches: [approach('duty', 'Put duty first', 'duty', ['integrity', 'empathy'], 'Show the household you can serve without making it about you.'), approach('public', 'Meet the public', 'public', ['charisma', 'publicSpeaking'], 'Take the hard questions in the open.'), approach('quiet', 'Keep the household steady', 'quiet', ['stressTolerance', 'trustworthiness'], 'Cool the room and protect the institution.') ] },
  { id: 'syndicate', title: 'Organized Crime', workspace: 'Operations Table', scene: 'Syndicate Initiation', training: 'OpSec / Crew Drills', accent: 'crimson', minAge: 16, attributes: ['courage', 'networking', 'analytical'], approaches: [approach('quiet', 'Keep it quiet', 'quiet', ['analytical', 'trustworthiness'], 'Show you can follow a plan without drawing a crowd.'), approach('nerve', 'Prove your nerve', 'command', ['courage', 'assertiveness'], 'Take the risk and make sure the crew sees it.'), approach('network', 'Bring someone useful', 'public', ['networking', 'charisma'], 'Arrive with a contact who can open a door.') ] },
  { id: 'finance', title: 'Corporate & High Finance', workspace: 'Trading & Boardroom Desk', scene: 'Quant / IB Superday', training: 'Model & Deal Drills', accent: 'amber', minAge: 21, attributes: ['mathAptitude', 'analytical', 'stressTolerance'], approaches: [approach('numbers', 'Get every number right', 'numbers', ['mathAptitude', 'analytical'], 'Work the case quickly and show your sums.'), approach('deal', 'Read the people', 'public', ['networking', 'assertiveness'], 'Find the real decision-maker in the room.'), approach('pressure', 'Stay sharp under pressure', 'command', ['stressTolerance', 'memory'], 'Keep your head when the questions speed up.') ] },
];

const DEFAULT_PROGRESS: NotableCareerProgress = { load: 0, readiness: 0, setbacks: 0 };

function record(sim: Sim, id: NotableCareerId, create = false): NotableCareerProgress {
  const state = sim.state.careerDevelopment;
  const found = state?.careers[id];
  if (found) return found;
  if (!create) return { ...DEFAULT_PROGRESS };
  const development = sim.state.careerDevelopment ??= { careers: {}, outreachSeen: [] };
  return development.careers[id] ??= { ...DEFAULT_PROGRESS };
}

export function careerProgress(sim: Sim, id: NotableCareerId): NotableCareerProgress {
  const progress = record(sim, id);
  const elapsed = progress.lastTrainingDay === undefined ? 0 : Math.max(0, sim.state.day - progress.lastTrainingDay);
  return { ...progress, load: clamp(progress.load - elapsed * 2.2, 0, 100) };
}

/** Better coaches, mentors and facilities raise the readiness ceiling as the career grows. */
export function trainingCeiling(sim: Sim, id: NotableCareerId): number {
  const s = sim.state;
  let tier = 0;
  if (id === 'football' && (s.player.football?.tier ?? 0) >= 3) tier += 1;
  if (id === 'military' && Math.max(s.service?.rank ?? 0, s.player.paths.military.rank, s.player.paths.intelligence.rank) >= 2) tier += 1;
  if (id === 'politics' && (s.politics?.office || s.politics?.terms?.length)) tier += 1;
  if (id === 'law' && (s.law?.rank ?? 0) >= 1) tier += 1;
  if (id === 'tech' && ['growth', 'scale'].includes(s.venture?.stage ?? 'idea')) tier += 1;
  if (id === 'music_film' && ((s.player.paths.fame.rank ?? 0) >= 2 || s.studio?.active)) tier += 1;
  if (id === 'royalty' && s.royalty?.active) tier += 1;
  if (id === 'syndicate' && s.player.paths.crime.rank >= 2) tier += 1;
  if (id === 'finance' && (s.player.job?.careerId === 'analyst' || (s.business?.companies.length ?? 0) > 0)) tier += 1;
  if (s.player.education.level >= 3 || s.player.schooling?.major) tier += 1;
  return Math.min(100, 55 + tier * 15);
}

export function notableCareerActive(sim: Sim, id: NotableCareerId): boolean {
  const s = sim.state;
  switch (id) {
    case 'football': return Boolean(s.player.football);
    case 'military': return Boolean(s.service?.active || s.player.paths.military.active || s.player.paths.intelligence.active);
    case 'politics': return Boolean(s.politics?.campaign || s.politics?.office || s.politics?.regime);
    case 'law': return Boolean(s.law?.active || s.player.job?.careerId === 'lawyer');
    case 'tech': return Boolean(s.venture);
    case 'music_film': return Boolean(s.player.paths.fame.active || s.studio?.active || s.player.paths.fame.works?.length);
    case 'royalty': return Boolean(s.royalty?.active);
    case 'syndicate': return Boolean(s.player.paths.crime.active || s.syndicate);
    case 'finance': return s.player.job?.careerId === 'analyst';
  }
}

export function entryBlocker(sim: Sim, id: NotableCareerId): string | undefined {
  const def = NOTABLE_CAREERS.find((item) => item.id === id)!;
  const p = record(sim, id);
  if (sim.state.ended) return 'This life is over.';
  if (sim.state.player.retired) return 'This chapter has closed.';
  if (sim.state.careerDevelopment?.careers[id]?.rejectedUntil && sim.state.day < p.rejectedUntil!) return 'The door is still closed after the last try.';
  if (p.lastAttemptDay !== undefined && sim.state.day - p.lastAttemptDay < 28) return 'Give it a month before another try.';
  if (playerAge(sim) < def.minAge) return `This opens at ${def.minAge}.`;
  if (id === 'royalty' && !notableCareerActive(sim, id)) return 'A royal role comes through birth, marriage or succession. It is not an open application.';
  if (id === 'law' && sim.state.player.schooling?.major !== 'law' && sim.state.player.job?.careerId !== 'lawyer') return 'Finish a law degree first.';
  if (id === 'finance' && (sim.state.player.education.level < 3 || !sim.state.player.schooling?.major)) return 'A degree or a strong record of numbers opens this room.';
  if (id === 'politics' && (sim.state.player.paths.crime.convictions ?? 0) >= 2) return 'Two convictions have closed the party door for now.';
  if (notableCareerActive(sim, id)) return 'You are already in this world.';
  return undefined;
}

export function trainNotableCareer(sim: Sim, id: NotableCareerId): { ok: boolean; text: string; readiness: number; load: number } {
  const p = record(sim, id, true);
  const live = careerProgress(sim, id);
  if (p.lastTrainingDay !== undefined && sim.state.day - p.lastTrainingDay < 7) return { ok: false, text: 'Training needs a week to settle. Come back after you have recovered.', readiness: live.readiness, load: live.load };
  const ceiling = trainingCeiling(sim, id);
  if (live.readiness >= ceiling) return { ok: false, text: `You have reached ${ceiling}% with the current coach and facilities. A higher rank, mentor or better setup will raise the ceiling.`, readiness: live.readiness, load: live.load };
  const gain = Math.min(ceiling - live.readiness, Math.max(2, Math.round(15 * (1 - live.load / 130) * (1 - live.readiness / 145))));
  const nextLoad = clamp(live.load + 19, 0, 100);
  p.load = nextLoad;
  p.readiness = clamp(live.readiness + gain, 0, 100);
  p.lastTrainingDay = sim.state.day;
  const risk = Math.max(0, nextLoad - 70) / 100;
  let text = `Practice pays off: +${gain} readiness. Load is ${Math.round(nextLoad)}%.`;
  if (risk > 0 && sim.rng.career.chance(risk)) {
    if (id === 'football') {
      sim.state.player.health = clamp(sim.state.player.health - 8, 1, 100);
      sim.state.player.stress = clamp(sim.state.player.stress + 8, 0, 100);
      if (sim.state.player.football) sim.state.player.football.fatigue = clamp(sim.state.player.football.fatigue + 18, 0, 100);
      text += ' You pushed too far and picked up a knock.';
    } else {
      sim.state.player.stress = clamp(sim.state.player.stress + 12, 0, 100);
      sim.state.player.happiness = clamp(sim.state.player.happiness - 5, 0, 100);
      text += id === 'syndicate' || id === 'military' ? ' You left a trace someone may remember.' : ' You are running on fumes.';
      if (id === 'syndicate') sim.state.player.paths.crime.heat = clamp(sim.state.player.paths.crime.heat + 4, 0, 100);
      if (id === 'music_film') sim.state.player.paths.fame.heat = clamp(sim.state.player.paths.fame.heat + 4, 0, 100);
    }
  }
  return { ok: true, text, readiness: p.readiness, load: p.load };
}

export function prepareNotableCareer(sim: Sim, id: NotableCareerId, edge: CareerTacticalEdge): { ok: boolean; text: string } {
  const p = record(sim, id, true);
  if (sim.state.ended) return { ok: false, text: 'This life is over.' };
  if (p.tacticalEdge) return { ok: false, text: 'One tactical edge is already set. Use it in the next scene first.' };
  if (careerProgress(sim, id).load >= 90) return { ok: false, text: 'Load is in the red. Recover before you plan the next big move.' };
  p.tacticalEdge = edge;
  p.edgeSetDay = sim.state.day;
  return { ok: true, text: `Edge locked: ${edgeLabel(edge)}. It will help your next entry or major move.` };
}

export function clearTacticalEdge(sim: Sim, id: NotableCareerId): void {
  const p = sim.state.careerDevelopment?.careers[id];
  if (p) { delete p.tacticalEdge; delete p.edgeSetDay; }
}

/** Consume the one-use edge when its matching notable path takes a real action. */
export function consumeCareerPathEdge(sim: Sim, path: 'crime' | 'fame' | 'military' | 'intelligence'): number {
  const id: NotableCareerId = path === 'crime' ? 'syndicate' : path === 'fame' ? 'music_film' : 'military';
  const progress = sim.state.careerDevelopment?.careers[id];
  if (!progress?.tacticalEdge || careerProgress(sim, id).load >= 95) return 0;
  clearTacticalEdge(sim, id);
  return 0.14;
}

export function edgeLabel(edge: CareerTacticalEdge): string {
  const labels: Record<CareerTacticalEdge, string> = { precision: 'Precision', command: 'Command', public: 'Public reach', casework: 'Casework', prototype: 'Prototype', rollout: 'Rollout', duty: 'Duty', quiet: 'Keep it quiet', numbers: 'Numbers' };
  return labels[edge];
}

export function approachOdds(sim: Sim, id: NotableCareerId, tactic: TacticalApproach): number {
  const def = NOTABLE_CAREERS.find((item) => item.id === id)!;
  const p = careerProgress(sim, id);
  const attrs = tactic.attributes.reduce((sum, key) => sum + sim.state.player.attributes[key], 0) / tactic.attributes.length;
  const baseAttrs = def.attributes.reduce((sum, key) => sum + sim.state.player.attributes[key], 0) / def.attributes.length;
  const education = id === 'law' && sim.state.player.schooling?.major === 'law' ? 0.16 : id === 'finance' && sim.state.player.education.level >= 3 ? 0.12 : 0;
  const social = sim.state.player.socialClass === 'upper' && ['politics', 'tech', 'finance'].includes(id) ? 0.06
    : sim.state.player.socialClass === 'working' && id === 'syndicate' ? 0.06 : 0;
  const track = id === 'football' && sim.state.player.schooling?.youthTrack === 'academy' ? 0.1
    : id === 'music_film' && sim.state.player.schooling?.youthTrack === 'street' ? 0.08
      : ['law', 'tech', 'finance'].includes(id) && sim.state.player.schooling?.youthTrack === 'academics' ? 0.08 : 0;
  const edge = p.tacticalEdge === tactic.edge ? 0.16 : 0;
  return clamp(0.42 + (baseAttrs - 10) * 0.018 + (attrs - 10) * 0.012 + p.readiness * 0.0015 + education + social + track + edge - p.setbacks * 0.08, 0.08, 0.92);
}

export function resolveNotableEntry(sim: Sim, id: NotableCareerId, tactic: TacticalApproach): { ok: boolean; odds: number; text: string; tier?: 1 | 2 | 3 } {
  const blocker = entryBlocker(sim, id);
  const p = record(sim, id, true);
  if (blocker) return { ok: false, odds: 0, text: blocker };
  const odds = approachOdds(sim, id, tactic);
  const passed = sim.rng.career.chance(odds);
  p.lastAttemptDay = sim.state.day;
  if (!passed) {
    p.setbacks += 1;
    p.rejectedUntil = sim.state.day + Math.min(365, 70 + p.setbacks * 45);
    clearTacticalEdge(sim, id);
    return { ok: false, odds, text: `Not this time. The panel saw promise, but not enough yet. Try again after ${Math.ceil((p.rejectedUntil - sim.state.day) / 30)} months of work.` };
  }
  const tier = (odds >= 0.74 && p.readiness >= 35 ? 3 : odds >= 0.56 ? 2 : 1) as 1 | 2 | 3;
  p.entryTier = tier;
  p.readiness = clamp(p.readiness - 18, 0, 100);
  p.setbacks = 0;
  delete p.rejectedUntil;
  clearTacticalEdge(sim, id);
  return { ok: true, odds, tier, text: `You made it through. Entry tier ${tier} is yours to build on.` };
}

function careerOffer(sim: Sim): { id: NotableCareerId; sender: string; title: string; body: string } | undefined {
  const s = sim.state;
  const age = playerAge(sim);
  const attr = s.player.attributes;
  const p = s.player.paths;
  const seen = new Set(s.careerDevelopment?.outreachSeen ?? []);
  const offers: { id: NotableCareerId; sender: string; title: string; body: string; ready: boolean }[] = [
    { id: 'football', sender: 'Club scout', title: 'Scout wants a look', body: 'Your recent form has reached a club scout. They want you at a showcase.', ready: !s.player.football && age >= 10 && (s.player.schooling?.sports.football?.level ?? 0) >= 2 && attr.fitness >= 14 },
    { id: 'military', sender: 'Recruiting office', title: 'A place on the board', body: 'Your record has reached a service recruiter. There is a selection board next month.', ready: !s.service?.active && !p.military.active && age >= 18 && attr.fitness >= 13 && attr.stressTolerance >= 12 },
    { id: 'politics', sender: 'Party organiser', title: 'A local seat is open', body: 'Your public support has caught a party organiser’s eye. They want to talk about a local campaign.', ready: !s.politics?.campaign && !s.politics?.office && age >= 18 && ((s.player.paths.fame.clout ?? 0) >= 45 || (s.politics?.standing?.credibility ?? 0) >= 50) },
    { id: 'law', sender: 'Chambers clerk', title: 'A pupillage conversation', body: 'A chambers clerk has read your law results and wants to hear your case for a pupillage.', ready: !s.law?.active && age >= 18 && s.player.schooling?.major === 'law' },
    { id: 'tech', sender: 'Seed investor', title: 'A founder meeting', body: 'A seed investor has heard about your prototype idea and has offered a first meeting.', ready: !s.venture && age >= 18 && attr.creativity >= 14 && attr.analytical >= 14 && s.player.money.units > 0n },
    { id: 'music_film', sender: 'A&R scout', title: 'Studio wants a demo', body: 'Your work has travelled beyond your circle. A&R wants a demo and a conversation.', ready: !p.fame.active && age >= 16 && (p.fame.clout ?? 0) >= 35 },
    { id: 'syndicate', sender: 'A neighbourhood contact', title: 'A quiet introduction', body: 'Someone with a crew has noticed your nerve and asked to meet. The invitation carries real risk.', ready: !p.crime.active && age >= 16 && (p.crime.stash?.units ?? 0n) > 0n && p.crime.heat < 70 },
    { id: 'finance', sender: 'Investment bank recruiter', title: 'A numbers interview', body: 'Your grades and number sense caught a recruiter’s eye. They want you for a Superday.', ready: s.player.job?.careerId !== 'analyst' && age >= 21 && s.player.education.level >= 3 && attr.mathAptitude >= 14 && attr.analytical >= 14 },
  ];
  return offers.find((offer) => offer.ready && !seen.has(offer.id));
}

/** Called from the monthly simulation loop; at most one stat-qualified recruiter reaches out per month. */
export function tickNotableCareer(sim: Sim) {
  const offer = careerOffer(sim);
  if (!offer) return undefined;
  const state = sim.state.careerDevelopment ??= { careers: {}, outreachSeen: [] };
  state.outreachSeen.push(offer.id);
  return systemCard(sim, 'career_priority_outreach', {
    title: offer.title,
    body: `${offer.sender}: ${offer.body} Open Career → Notable Careers to prepare and answer.`,
    category: 'path',
    interrupt: 'danger',
    significance: 4,
  });
}
