/** Work history, notice and references. The optional state keeps older saves valid. */
import { registerActionHandler, resolveAction } from '../../engine/actions';
import { log } from '../../engine/events';
import { fullName, type Sim } from '../../engine/sim';
import { addCorrespondence, correspondenceKind } from '../../engine/desk';
import { formatDate } from '../../engine/calendar';
import { careerById } from '../../data/careers';
import type { EmploymentRecord } from '../../engine/state';

export const NOTICE_DAYS = 28;

function records(sim: Sim): EmploymentRecord[] {
  const work = sim.state.workLife ??= { jobs: [] };
  work.jobs ??= [];
  return work.jobs;
}

function currentRecord(sim: Sim): EmploymentRecord | undefined {
  const job = sim.state.player.job;
  if (!job) return undefined;
  const jobs = records(sim);
  let active = [...jobs].reverse().find((entry) => entry.endedDay === undefined && entry.careerId === job.careerId && entry.startedDay === job.startDay);
  if (!active) {
    const boss = Object.values(sim.state.npcs).find((n) => n.context === 'work' && n.isBoss && n.deathDay === undefined && n.metDay >= job.startDay);
    active = { careerId: job.careerId, startedDay: job.startDay, ...(boss ? { bossId: boss.id } : {}) };
    jobs.push(active);
  }
  return active;
}

/** What the latest reference on file is worth to the next employer: a warm one opens a door, a poor one half shuts it. */
export function referenceOdds(state: Sim['state']): number {
  const grade = [...(state.workLife?.jobs ?? [])].reverse().find((job) => job.reference)?.reference?.grade;
  return grade === 'strong' ? 0.08 : grade === 'poor' ? -0.08 : 0;
}

export function workHistory(sim: Sim): readonly EmploymentRecord[] {
  return sim.state.workLife?.jobs ?? [];
}

export function employmentStarted(sim: Sim, careerId: string, bossId?: string): void {
  const jobs = records(sim);
  const active = jobs.find((entry) => entry.endedDay === undefined);
  if (active) { active.endedDay = sim.state.day; active.exitReason = 'resigned'; }
  jobs.push({ careerId, startedDay: sim.state.day, ...(bossId ? { bossId } : {}) });
}

export function closeEmployment(sim: Sim, reason: NonNullable<EmploymentRecord['exitReason']>): void {
  const job = sim.state.player.job;
  const active = currentRecord(sim) ?? [...records(sim)].reverse().find((entry) => entry.endedDay === undefined && !job);
  if (!active) return;
  active.endedDay = sim.state.day;
  active.exitReason = reason;
  active.lastPerformance = job?.performance;
  const boss = active.bossId ? sim.state.npcs[active.bossId] : undefined;
  if (boss && boss.deathDay === undefined) active.bossId = boss.id;
  if (job) for (const person of Object.values(sim.state.npcs)) if (person.context === 'work' && person.metDay >= job.startDay) {
    person.context = 'other';
    person.occupation ??= 'former colleague';
  }
  sim.state.workLife!.notice = undefined;
}

export function noticeView(sim: Sim): { lastDay: number; remainingDays: number } | undefined {
  const notice = sim.state.workLife?.notice;
  return notice ? { lastDay: notice.lastDay, remainingDays: Math.max(0, notice.lastDay - sim.state.day) } : undefined;
}

function workDecision(sim: Sim, action: string, recordDay?: number): { ok: boolean; outcome: string; text: string; inbox?: { title: string; text: string; tone: 'neutral' | 'warning'; importance: number } } {
  const p = sim.state.player;
  const life = sim.state.workLife ??= { jobs: [] };
  if (action === 'give_notice') {
    const job = p.job;
    if (!job) return { ok: false, outcome: 'no_job', text: 'There is no job to give notice from.' };
    currentRecord(sim);
    if (life.notice?.jobStartedDay === job.startDay) return { ok: false, outcome: 'notice_given', text: 'Your notice is already running.' };
    const lastDay = sim.state.day + NOTICE_DAYS;
    life.notice = { jobStartedDay: job.startDay, givenDay: sim.state.day, lastDay };
    const text = `You give four weeks’ notice. Your last day is in ${NOTICE_DAYS} days.`;
    log(sim, { kind: 'milestone', title: 'Notice given', text, significance: 3, eventId: 'work_notice_given' });
    addCorrespondence(sim, { kind: correspondenceKind(sim, 'job_notice'), sender: 'Personnel office', subject: 'Notice received', body: `Your last day is ${formatDate(lastDay, sim.state.region)}. Your final pay and handover are being prepared.` });
    return { ok: true, outcome: 'notice_given', text, inbox: { title: 'Notice given', text, tone: 'neutral', importance: 3 } };
  }
  if (action === 'request_reference') {
    const record = records(sim).find((entry) => entry.startedDay === recordDay && entry.endedDay !== undefined);
    if (!record) return { ok: false, outcome: 'job_not_found', text: 'That old job is no longer on file.' };
    if (record.reference) return { ok: false, outcome: 'already_requested', text: 'The reference is already on file.' };
    const boss = record.bossId ? sim.state.npcs[record.bossId] : undefined;
    const standing = (record.lastPerformance ?? 0.5) + (boss?.deathDay === undefined ? (boss?.relationship ?? 0) / 500 : 0);
    const grade = standing >= 0.68 ? 'strong' : standing >= 0.38 ? 'plain' : 'poor';
    const name = boss && boss.deathDay === undefined ? fullName(boss) : 'the personnel office';
    const text = grade === 'strong' ? `${name} gives you a warm reference: reliable, capable, and good to have on a difficult day.` : grade === 'plain' ? `${name} confirms your dates and duties. Nothing more, nothing less.` : `${name} confirms the dates but will not recommend you.`;
    record.reference = { day: sim.state.day, grade, text };
    log(sim, { kind: 'system', title: 'Reference', text, significance: 2, eventId: 'work_reference' });
    return { ok: true, outcome: `reference_${grade}`, text, inbox: { title: 'Reference received', text, tone: grade === 'poor' ? 'warning' : 'neutral', importance: 2 } };
  }
  return { ok: false, outcome: 'unknown_work_action', text: 'That work choice is no longer available.' };
}

registerActionHandler('life', 'work_lifecycle', (sim, request) => workDecision(sim, String(request.inputs.action ?? ''), Number(request.inputs.recordDay ?? -1)));

export function workLifecycleAction(sim: Sim, action: 'give_notice' | 'request_reference', recordDay?: number): string {
  const result = resolveAction(sim, {
    system: 'life', kind: 'work_lifecycle', actor: { type: 'player' }, origin: 'player_choice',
    inputs: { action, ...(recordDay === undefined ? {} : { recordDay }) }, stream: 'events',
  });
  return result.outcome?.text ?? '';
}

/** Called at the monthly work boundary; notice ends the contract on the promised day. */
export function finishNoticeIfDue(sim: Sim): boolean {
  const notice = sim.state.workLife?.notice;
  const job = sim.state.player.job;
  if (!notice || !job || notice.jobStartedDay !== job.startDay || sim.state.day < notice.lastDay) return false;
  const title = careerById(job.careerId)?.titles[job.level] ?? job.careerId;
  closeEmployment(sim, 'resigned');
  sim.state.player.job = undefined;
  log(sim, { kind: 'milestone', title: 'Last day', text: `Your four weeks’ notice is up. You finish as ${title.toLowerCase()}, hand over the keys, and leave on time.`, significance: 3, eventId: 'work_notice_complete' });
  addCorrespondence(sim, { kind: correspondenceKind(sim, 'job_notice'), sender: 'Personnel office', subject: 'Final pay', body: 'Your final pay has been sent. Your reference is available when you need it.' });
  return true;
}
