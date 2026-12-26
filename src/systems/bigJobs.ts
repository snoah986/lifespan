/**
 * Big jobs (DECISIONS #86): doctor, police, journalist, teacher, scientist, banker. Seven rungs, something on the desk
 * that only that rung is given, a colleague after the same chair, somebody to bring on, and choices that move real
 * things: open crimes, sick relatives, the country's dials, the police. What was done quietly can come out, and then it
 * is an ordinary incident that courts and inquiries read like any other. Words are in data/bigJobs.
 */
import { GRADE, bigJobById, rungOf, type BigJob, type Effect, type Matter, type Power, type Rung } from '../data/bigJobs';
import type { Incident, IncidentKind } from '../contracts/incidents';
import { log } from '../engine/events';
import { registerActionHandler, resolveAction } from '../engine/actions';
import { pace, tooSoon, YEAR } from '../engine/pace';
import { createRng, type RandomStream } from '../engine/rng';
import { ageOf, clamp, fullName, isAlive, type Sim } from '../engine/sim';
import type { CallingState, Npc } from '../engine/state';
import { settleKin } from '../npc/heredity';
import { applyPolicyModifierShock } from './economy';
import { feedFame } from './fameLayer';
import { evidenceStrength, fileIncident, investigateIncident } from './investigation';
import { bond, cap, charge, family, feel, give, he, him, his, knack, person, short } from './ordinary/kit';
import { closeEmployment } from './workLife';

type Said = { ok: boolean; text: string };
const no = (text: string): Said => ({ ok: false, text });
export function notice(sim: Sim, title: string, text: string, tone: 'neutral' | 'bad' | 'warning'): void {
  resolveAction(sim, { system: 'life', kind: 'big_job_notice', actor: { type: 'system', name: 'work' }, origin: 'monthly_tick', inputs: { title, text, tone }, stream: 'events' });
}
registerActionHandler('life', 'big_job_notice', (_sim, request) => {
  const text = String(request.inputs.text ?? '');
  return { ok: true, outcome: 'big_job_notice', text, inbox: { title: String(request.inputs.title ?? ''), text, tone: request.inputs.tone as 'neutral', importance: 4 }, tags: ['work'] };
});
export const roll = (sim: Sim, key: string): RandomStream => createRng(`${sim.state.seed}:bigjob:${key}:${sim.state.day}`, 'events');
const fresh = (careerId: string, rung: Rung, day: number): CallingState => ({ careerId, rung, since: day, name: 40, dirt: 0, settled: 0, seen: {} });

/** Reads only: a page never writes to a save. */
export function callingView(s: Sim['state']): { job: BigJob; me: CallingState } | undefined {
  const rung = rungOf(s);
  const job = bigJobById(s.player.job?.careerId);
  if (rung === undefined || !job) return undefined;
  const c = s.calling;
  if (c?.careerId === job.id) return { job, me: c.rung === rung ? c : { ...c, rung } };
  return { job, me: { ...fresh(job.id, rung, s.player.job!.levelSince), name: 40 + rung * 5 } };
}
/** The same, kept: made on first use, and moved when the job itself moved a grade. */
function calling(sim: Sim): { job: BigJob; me: CallingState } | undefined {
  const s = sim.state;
  const view = callingView(s);
  if (!view) return undefined;
  if (s.calling !== view.me) {
    if (s.calling?.careerId === view.job.id) { view.me.since = s.day; view.me.settled = 0; delete view.me.matter; }
    s.calling = view.me;
  }
  return view;
}
export const alive = (sim: Sim, id?: string): Npc | undefined => { const n = id ? sim.state.npcs[id] : undefined; return n && isAlive(n) ? n : undefined; };

/** Fill in who it is about. A word that starts a sentence gets its capital here. */
export function fill(text: string, n: Npc | undefined): string {
  if (!n) return text;
  const words: Record<string, string> = { n: n.firstName, full: fullName(n), he: he(n), him: him(n), his: his(n), He: cap(he(n)), His: cap(his(n)) };
  return text.replace(/\{(\w+)\}/g, (_, k: string) => words[k] ?? '').replace(/([.?!]”? |^)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

/** Everything an outcome does outside the job itself: money, how you feel, the person, the police, the country. */
export function touch(sim: Sim, e: Effect, n: Npc | undefined): void {
  const s = sim.state;
  if (e.cash) { if (e.cash > 0) give(sim, e.cash); else charge(sim, -e.cash); }
  feel(sim, { stress: e.stress ?? 0, happiness: e.happy ?? 0, health: e.health ?? 0 });
  if (n) bond(sim, n.id, { liking: e.liking ?? 0, grudge: e.grudge ?? 0, favour: e.favour ?? 0 });
  if (e.heat) s.player.paths.crime.heat = clamp(s.player.paths.crime.heat + e.heat, 0, 100);
  if (e.mods) {
    for (const [k, v] of Object.entries(e.mods) as [keyof typeof s.policyModifiers, number][]) s.policyModifiers[k] = (s.policyModifiers[k] ?? 0) + v;
    applyPolicyModifierShock(sim, e.mods, 'Your work', { actor: { type: 'player' }, origin: 'player_choice' });
  }
}
function apply(sim: Sim, job: BigJob, me: CallingState, e: Effect, n: Npc | undefined): string {
  const s = sim.state;
  me.name = clamp(me.name + (e.name ?? 0), 0, 100);
  me.dirt = clamp(me.dirt + (e.dirt ?? 0), 0, 100);
  touch(sim, e, n);
  const work = s.player.job;
  if (work && e.name) work.performance = clamp(work.performance + e.name / 150, 0, 1);
  const text = fill(e.text, n);
  if (e.news) feedFame(sim, { tag: e.news === 'good' ? 'good_cause' : 'scandal', title: `${job.titles[s.country][me.rung]} in the news`, detail: text, about: `bigjob:${job.id}:${s.day}`, scale: 0.4 + me.rung * 0.1 });
  return text;
}
export const goes = (sim: Sim, job: Pick<BigJob, 'knack'>, key: string, odds: number | undefined): boolean =>
  odds === undefined || roll(sim, key).chance(clamp(odds + (knack(sim, job.knack[0]) + knack(sim, job.knack[1])) * 0.08, 0.05, 0.97));

// ---------------------------------------------------------------------------------------------------------------------
// The desk

export const matterOf = (job: BigJob, me: CallingState): Matter | undefined => job.matters.find((m) => m.id === me.matter?.id);
const KEEP = 100;

export function settleMatter(sim: Sim, wayId: string): Said {
  const c = calling(sim);
  const m = c && matterOf(c.job, c.me);
  const way = m?.ways.find((w) => w.id === wayId);
  if (!c || !m || !way) return no('That has been dealt with.');
  const n = alive(sim, c.me.matter!.npcId);
  const good = goes(sim, c.job, `matter:${m.id}`, way.odds);
  delete c.me.matter;
  c.me.settled += 1;
  const text = apply(sim, c.job, c.me, good ? way.good : way.bad ?? way.good, n);
  log(sim, { kind: 'milestone', title: m.title, text, significance: c.me.rung >= 4 ? 4 : 3, eventId: 'big_job', npcIds: n ? [n.id] : [] });
  return { ok: true, text };
}

// ---------------------------------------------------------------------------------------------------------------------
// The ladder

const CLIMB: Record<number, { years: number; name: number; settled: number }> = {
  1: { years: 1.5, name: 42, settled: 0 }, 2: { years: 2, name: 46, settled: 1 }, 3: { years: 3, name: 52, settled: 1 }, 4: { years: 4, name: 62, settled: 1 }, 5: { years: 5, name: 76, settled: 2 }, 6: { years: 5, name: 88, settled: 1 },
};
export interface NextRung { rung: Rung; title: string; needs?: string }

export function nextRung(sim: Sim): NextRung | undefined {
  const c = callingView(sim.state);
  if (!c || c.me.rung >= 6) return undefined;
  const rung = (c.me.rung + 1) as Rung;
  const need = CLIMB[rung]!;
  const left = need.years - (sim.state.day - c.me.since) / YEAR;
  const out: string[] = [];
  if (left > 0.05) out.push(left > 1.5 ? `about ${Math.round(left)} more years where you are` : left > 0.7 ? 'another year where you are' : 'a few more months where you are');
  if (c.me.settled < need.settled) out.push('to settle something that landed on your desk');
  if (c.me.name < need.name) out.push(need.name - c.me.name > 15 ? 'a much better name' : 'a slightly better name');
  return { rung, title: c.job.titles[sim.state.country][rung], ...(out.length ? { needs: `You need ${out.length > 1 ? `${out.slice(0, -1).join(', ')} and ${out.at(-1)}` : out[0]}.` } : {}) };
}

export function applyUp(sim: Sim): Said {
  const s = sim.state;
  const c = calling(sim);
  const next = nextRung(sim);
  if (!c || !next) return no('There is nothing above you.');
  const why = next.needs ?? tooSoon(sim, 'big_job_up', YEAR);
  if (why) return no(why);
  pace(sim, 'big_job_up', YEAR);
  const rival = alive(sim, c.me.rivalId);
  // There are many consultants and one of the last chair.
  const odds = (next.rung >= 6 ? 0.06 : next.rung === 5 ? 0.2 : 0.5) + (c.me.name - CLIMB[next.rung]!.name) / 120 - (rival ? 0.15 : 0);
  if (!roll(sim, 'up').chance(clamp(odds, 0.05, 0.9))) {
    feel(sim, { happiness: -6 });
    if (rival) { bond(sim, rival.id, { liking: -8 }); delete c.me.rivalId; return { ok: true, text: `They give it to ${fullName(rival)}. ${cap(he(rival))} says that it should have been you, and looks as if ${he(rival)} had been practising saying it. You can ask again in a year.` }; }
    return { ok: true, text: 'They thank you for coming, and tell you how close it was. You can ask again in a year.' };
  }
  const grade = GRADE[next.rung]!;
  if (s.player.job!.level !== grade) Object.assign(s.player.job!, { level: grade, levelSince: s.day });
  Object.assign(c.me, { rung: next.rung, since: s.day, settled: 0 });
  delete c.me.matter;
  if (rival) { bond(sim, rival.id, { grudge: 8, liking: -12 }); delete c.me.rivalId; }
  feel(sim, { happiness: 9, stress: 4 });
  const text = `You are ${next.title}. ${c.job.work[next.rung]}`;
  log(sim, { kind: 'milestone', title: next.title, text, significance: next.rung >= 4 ? 5 : 3, eventId: 'big_job_up' });
  if (next.rung >= 5) feedFame(sim, { tag: 'business_big', title: `Made ${next.title}`, about: `bigjob:up:${next.rung}:${c.job.id}`, scale: 0.6 });
  return { ok: true, text };
}

// ---------------------------------------------------------------------------------------------------------------------
// What else can be done

export interface PowerView { id: string; group: Power['group']; label: string; hint: string; reason?: string }

/** Real crimes with somebody living behind them that no court has looked at, newest first. */
function unsolved(sim: Sim, ripe: (x: Incident) => boolean): Incident[] {
  const s = sim.state;
  return (s.incidents ?? []).filter((x) => x.severity >= 2 && ['unreported', 'reported', 'investigating', 'cold'].includes(x.status) && !x.offenderIds.includes(s.player.id) && x.offenderIds.some((id) => alive(sim, id)) && ripe(x)).slice(-6).reverse();
}
const sickOnes = (sim: Sim): { n: Npc; ill: { known?: number; treated?: number } }[] => {
  const people = sim.state.kin?.people ?? {};
  return family(sim, 'mother', 'father', 'sibling', 'child').flatMap((n) => Object.values(people[n.id]?.ill ?? {}).filter((i) => i && i.known !== undefined && i.treated === undefined).map((ill) => ({ n, ill: ill! }))).slice(0, 1);
};
const ownChild = (sim: Sim): Npc | undefined => family(sim, 'child').find((n) => ageOf(n, sim.state.day) >= 4 && ageOf(n, sim.state.day) <= 17);
const friend = (sim: Sim): Npc | undefined => Object.values(sim.state.npcs).filter((n) => isAlive(n) && ageOf(n, sim.state.day) >= 21 && (n.bond === 'friend' || n.bond === 'family') && n.relationship >= 20).sort((a, b) => b.relationship - a.relationship)[0];

function realReason(sim: Sim, p: Power): string | undefined {
  switch (p.real) {
    case 'solve': return unsolved(sim, () => true).length ? undefined : 'Nothing around here is waiting to be solved.';
    case 'expose': return unsolved(sim, (x) => evidenceStrength(x) > 0 || x.witnessIds.length > 0).length ? undefined : 'You have heard of nothing you could stand up.';
    case 'bury': return sim.state.player.paths.crime.heat > 0 ? undefined : 'They have nothing on you.';
    case 'treat': return sickOnes(sim).length ? undefined : 'Nobody of yours is ill, that you know of.';
    case 'own_child': return ownChild(sim) ? undefined : 'You have no child at school.';
    case 'loan_friend': return friend(sim) ? undefined : 'There is nobody close enough to ask you.';
    default: return undefined;
  }
}

export function powersOf(sim: Sim): PowerView[] {
  const c = callingView(sim.state);
  if (!c) return [];
  const { job, me } = c;
  const s = sim.state;
  const rival = alive(sim, me.rivalId);
  const pupil = alive(sim, me.pupilId);
  const out: PowerView[] = [];
  const add = (group: Power['group'], id: string, label: string, hint: string, reason: string | undefined, days: number) => { const why = reason ?? tooSoon(sim, `bigjob_${id}`, days); out.push({ id, group, label, hint, ...(why ? { reason: why } : {}) }); };
  if (rival) {
    add('climb', 'rival_help', `Do ${rival.firstName} a good turn`, `${cap(he(rival))} wants the same job as you. ${cap(he(rival))} may stop wanting it quite so much.`, undefined, 200);
    add('climb', 'rival_cut', `Let it be known what ${rival.firstName} got wrong`, `${cap(he(rival))} is out of the running, if it works. ${cap(he(rival))} will know that it was you.`, undefined, 200);
  }
  if (!pupil) add('climb', 'pupil', 'Bring on somebody young', 'It takes your evenings. One day they are somewhere useful, and remember it.', me.rung >= 2 ? undefined : 'You are still being brought on yourself.', 365);
  else add('climb', 'pupil_go', `Put ${pupil.firstName} up for a better job`, `You lose ${him(pupil)}, and ${he(pupil)} owes you.`, undefined, 365);
  for (const p of job.powers) {
    const low = me.rung < p.from ? `From ${job.titles[s.country][p.from]} up.` : undefined;
    add(p.group, p.id, p.label, p.hint, low ?? realReason(sim, p) ?? (p.cost ? short(sim, p.cost) : undefined), p.days);
  }
  return out;
}

export function useJobPower(sim: Sim, id: string): Said {
  const c = calling(sim);
  const view = powersOf(sim).find((p) => p.id === id);
  if (!c || !view) return no('That is not open to you.');
  if (view.reason) return no(view.reason);
  const { job, me } = c;
  const s = sim.state;
  pace(sim, `bigjob_${id}`, 0); // how long it must rest was checked above
  const rival = alive(sim, me.rivalId);
  const pupil = alive(sim, me.pupilId);
  if (id === 'rival_help' && rival) {
    bond(sim, rival.id, { liking: 22, favour: 12 });
    if (!roll(sim, id).chance(0.4)) return { ok: true, text: `You take ${his(rival)} bad week off ${him(rival)}. ${cap(he(rival))} is surprised, and says so, and still wants the job.` };
    delete me.rivalId;
    return { ok: true, text: `You take ${his(rival)} bad week off ${him(rival)}. A month later ${he(rival)} tells you, in the car park, that ${he(rival)} is not going to put in for it after all.` };
  }
  if (id === 'rival_cut' && rival) {
    bond(sim, rival.id, { liking: -40, grudge: 35 });
    me.dirt = clamp(me.dirt + 5, 0, 100);
    if (!goes(sim, job, id, 0.6)) { me.name = clamp(me.name - 6, 0, 100); return { ok: true, text: `It is known within the hour, and so is who said it. People stop talking when you come in, and ${rival.firstName} holds the door for you.` }; }
    delete me.rivalId;
    return { ok: true, text: `You only mention it. By Friday everybody has only mentioned it. ${rival.firstName} moves to another building, and takes ${his(rival)} mug.` };
  }
  if (id === 'pupil') {
    const n = person(sim, roll(sim, 'pupil'), { from: 21, to: 27, job: job.titles[s.country][0].toLowerCase(), context: 'work', liking: 30 });
    me.pupilId = n.id;
    feel(sim, { stress: 3 });
    return { ok: true, text: `${fullName(n)} asks good questions, and writes the answers on ${his(n)} hand. You start staying late, and find that you do not mind.` };
  }
  if (id === 'pupil_go' && pupil) {
    delete me.pupilId;
    me.name = clamp(me.name + 5, 0, 100);
    bond(sim, pupil.id, { favour: 35, liking: 25 });
    return { ok: true, text: `You write the letter, and ${pupil.firstName} gets it. On the last day ${he(pupil)} gives you a pen, and shows you ${his(pupil)} hand. It says “thank you”.` };
  }
  const p = job.powers.find((x) => x.id === id)!;
  if (p.cost) charge(sim, p.cost);
  const text = p.real ? real(sim, p, c) : (() => { const good = goes(sim, job, `power:${id}`, p.odds); return apply(sim, job, me, good ? p.good : p.bad ?? p.good, undefined); })();
  if (p.group !== 'climb') log(sim, { kind: 'milestone', title: p.label, text, significance: p.group === 'country' ? 4 : 2, eventId: 'big_job' });
  return { ok: true, text };
}

/** The ones that touch somebody or something already in the save. */
function real(sim: Sim, p: Power, { job, me }: { job: BigJob; me: CallingState }): string {
  const s = sim.state;
  const does = (e: Effect, n?: Npc) => apply(sim, job, me, e, n);
  switch (p.real) {
    case 'solve': {
      const x = unsolved(sim, () => true)[0]!;
      const n = alive(sim, x.offenderIds.find((id) => alive(sim, id)))!;
      if (!goes(sim, job, 'solve', 0.35 + Math.min(0.35, evidenceStrength(x) / 250 + x.witnessIds.length * 0.05))) return does({ text: `“${x.summary}” You go back to all of them, and ask it all again. People are kind about it. Nobody remembers what the weather was.`, stress: 4, name: -1 });
      x.evidence.push({ id: `${x.id}:police`, kind: 'witness', strength: 50, heldBy: 'police', note: 'Somebody finally said what they saw, to you, on their own step.' });
      x.status = 'reported';
      investigateIncident(sim, x.id);
      return does({ text: `“${x.summary}” It was {full}. You had walked past {his} house every day. {He} opens the door before you knock, with {his} coat already on.`, name: 9, liking: -60, grudge: 40 }, n);
    }
    case 'expose': {
      const x = unsolved(sim, (k) => evidenceStrength(k) > 0 || k.witnessIds.length > 0)[0]!;
      const n = alive(sim, x.offenderIds.find((id) => alive(sim, id)))!;
      if (!goes(sim, job, 'expose', 0.7)) return does({ text: `You ring {full} for a comment about it. “${x.summary}” Then a lawyer rings you for a comment about that. It does not run.`, name: -3, grudge: 20, liking: -30 }, n);
      x.evidence.push({ id: `${x.id}:press`, kind: 'document', strength: 35, heldBy: 'the paper', note: 'Your notebook, both sides of the page.' });
      x.status = 'reported';
      investigateIncident(sim, x.id);
      return does({ text: `“${x.summary}” You print it, with {full}’s name in the first line. By noon there are two police officers reading it, one of them with a finger under the words.`, name: 8, liking: -80, grudge: 55, news: 'good' }, n);
    }
    case 'bury':
      if (!goes(sim, job, 'bury', 0.75)) return does({ text: 'You have it under your coat, and you are at the door, when somebody asks you, quite nicely, what is under your coat.', dirt: 30, heat: 15, stress: 12, name: -6 });
      s.player.paths.crime.heat = clamp(s.player.paths.crime.heat - 45, 0, 100);
      return does({ text: 'It is thinner than you had thought it would be. You read it on the bus. They had spelled your name wrong all the way through.', dirt: 18, stress: 4 });
    case 'treat': {
      const { n, ill } = sickOnes(sim)[0]!;
      settleKin(sim);
      ill.treated = s.day;
      return does({ text: '{n} is seen on Thursday, by somebody who owes you a night shift. {He} asks how you managed it. You say that there was a gap. There was a gap: it had somebody else’s name on it.', dirt: 7, liking: 25, favour: 10, happy: 6 }, n);
    }
    case 'own_child':
      return does({ text: '{n} starts there in September, in a blazer. You are asked not to mention it. A woman at the bus stop is telling somebody that hers was next on the list.', dirt: 9, liking: 15, happy: 5 }, ownChild(sim));
    case 'loan_friend': {
      const n = friend(sim)!;
      return goes(sim, job, 'loan', 0.6)
        ? does({ text: '{n} cries, at your desk, and you have to give {him} one of the bank’s own tissues. {He} pays it back, too, all of it, early.', dirt: 7, liking: 30, favour: 30, happy: 4 }, n)
        : does({ text: '{n} pays for five months. After that {he} stops picking up the telephone, and then stops coming to things that you might be at. It is your signature on the form.', name: -8, dirt: 10, liking: -25, stress: 7 }, n);
    }
    default: return '';
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Months

const CRIME: Record<BigJob['id'], [IncidentKind, string]> = {
  doctor: ['negligence', 'A doctor hid mistakes and sold what was not theirs to sell.'], police_officer: ['corruption', 'A police officer took money and lost files.'], journalist: ['other', 'A reporter bought silence, and listened to private calls.'],
  teacher: ['corruption', 'A teacher sold marks, or gave them away, to people who mattered.'], scientist: ['business_misconduct', 'A scientist’s results were not results.'], bank_teller: ['fraud', 'A banker moved money that belonged to other people.'],
};

/** What was done quietly comes out: the job, or a rung of it, and a real case for the police. */
function fall(sim: Sim, job: BigJob, me: CallingState): void {
  const s = sim.state;
  const [kind, summary] = CRIME[job.id];
  const out = me.dirt >= 60;
  fileIncident(sim, { kind, place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [s.player.id], witnessIds: [me.rivalId, me.pupilId].filter((id): id is string => Boolean(alive(sim, id))), severity: out ? 4 : 3, summary, evidence: [{ kind: 'document', strength: Math.round(20 + me.dirt * 0.4), heldBy: 'your old office', note: 'Your own handwriting, in a folder with your name on it.' }] });
  feel(sim, { stress: 20, happiness: -16 });
  feedFame(sim, { tag: 'scandal', title: `${job.titles[s.country][me.rung]} caught`, about: `bigjob:fall:${s.day}`, scale: 0.5 + me.rung * 0.15 });
  const text = `${job.fall} ${out || me.rung === 0 ? 'You are asked for your keys. Somebody has already put your things in a box, quite carefully.' : `You keep a job, but not this one. You are ${job.titles[s.country][me.rung - 1]!} again by Monday.`}`;
  me.name = clamp(me.name - 30, 0, 100);
  me.dirt = Math.round(me.dirt * 0.4);
  if (out || me.rung === 0) {
    closeEmployment(sim, 'dismissed');
    s.player.job = undefined;
    delete s.calling;
  } else {
    me.rung = (me.rung - 1) as Rung;
    me.since = s.day;
    delete me.matter;
    const grade = GRADE[me.rung]!;
    if (s.player.job!.level !== grade) Object.assign(s.player.job!, { level: grade, levelSince: s.day });
  }
  notice(sim, 'It has come out', text, 'bad');
  log(sim, { kind: 'milestone', title: 'It has come out', text, significance: 5, eventId: 'big_job_fall' });
}

export function bigJobMonthly(sim: Sim): void {
  const s = sim.state;
  if (!bigJobById(s.player.job?.careerId) || s.player.paths.crime.busy === 'prison') return;
  const { job, me } = calling(sim)!;
  const rng = roll(sim, 'month');
  me.dirt = Math.max(0, me.dirt - 0.25);
  if (me.dirt >= 30 && rng.chance((me.dirt - 25) / 1100)) { fall(sim, job, me); return; }
  if (me.name > 45) me.name -= 0.2;
  if (me.matter) {
    if (!alive(sim, me.matter.npcId) || s.day - me.matter.day > KEEP) {
      const m = matterOf(job, me);
      delete me.matter;
      me.name = clamp(me.name - 3, 0, 100);
      if (m) notice(sim, m.title, 'You left it, and somebody else dealt with it. They mentioned that they had.', 'warning');
    }
  } else if (rng.chance(0.28)) {
    const open = job.matters.filter((m) => me.rung >= m.from && me.rung <= m.to && s.day - (me.seen[m.id] ?? -1e6) > 7 * YEAR);
    if (open.length) {
      const m = rng.pick(open);
      const n = person(sim, rng, { from: m.ages[0], to: m.ages[1], job: m.who, context: 'other', ...(m.sex ? { sex: m.sex } : {}) });
      me.matter = { id: m.id, npcId: n.id, day: s.day };
      me.seen[m.id] = s.day;
      notice(sim, m.title, `${fill(m.body, n)} It is on your desk, at work.`, 'neutral');
    }
  }
  if (!alive(sim, me.rivalId)) {
    delete me.rivalId;
    if (me.rung >= 1 && me.rung < 6 && rng.chance(0.03)) {
      const n = person(sim, rng, { from: 28, to: 54, job: job.titles[s.country][me.rung].toLowerCase(), context: 'work', liking: -5 });
      me.rivalId = n.id;
      notice(sim, `${fullName(n)} wants your next job`, `${n.firstName} has started coming in earlier than you, and brings cake.`, 'warning');
    }
  }
}

