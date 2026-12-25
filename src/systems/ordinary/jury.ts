/**
 * Jury service on a case from the game's own courts. The accused is a person who goes on living afterwards; the
 * evidence is the evidence on file; eleven other people have jobs, moods and somewhere to be. Your vote decides what
 * happens to the case. Whether you were right is settled now and heard about years later.
 * Germany has no juries: two ordinary citizens sit beside the judge, and any two of the three decide.
 */
import { MONTH } from '../../engine/pace';
import { ageOf, clamp, fullName, isAlive, playerAge, type Sim } from '../../engine/sim';
import type { Card } from '../../engine/state';
import { setCaseStatus } from '../../engine/justiceLedger';
import type { RandomStream } from '../../engine/rng';
import { givenName } from '../../data/names';
import { remember } from '../../paths/streetCore';
import { byRegion } from '../../world/countries';
import { evidenceStrength, fileIncident, investigateIncident } from '../investigation';
import { LOCAL_MATTERS, incidentOf } from '../law';
import { bond, cap, charge, deal, feel, he, him, his, knack, note, ordOf, ordView, person, pick, rngOf, shuffled, yearNow, yearly, type Chapter, type Told, lastOf, layJudges, tenWillDo } from './kit';
import type { Juror, JurorTrait, JuryState } from './types';

type Exhibit = { note: string; strength: number };
const JOBS: Record<Exclude<JurorTrait, 'judge'>, readonly string[]> = {
  follower: ['a trainee in a bank', 'a florist’s assistant', 'a student'], stubborn: ['a retired bus inspector', 'a piano teacher', 'a scrap dealer'],
  hurry: ['a salesman with a train to catch', 'a hairdresser losing a week’s bookings', 'a chef'], hard: ['a shopkeeper who has been robbed twice', 'a former prison cook', 'a school caretaker'],
  soft: ['a youth club leader', 'a night nurse', 'a man who once spent a night in a cell'], careful: ['an accountant', 'a proofreader', 'a watch repairer'],
};
const TALK: Record<JurorTrait, [string, string]> = {
  follower: ['“I think what everybody thinks, really.”', '“I did wonder. But everybody else seems sure.”'],
  stubborn: ['“I said it on the first morning and I will say it again.”', '“You will not move me. They have been trying at home since the wedding.”'],
  hurry: ['“Guilty. Can we go?”', '“Not guilty. Can we go?”'],
  hard: ['“They do not put people in there for nothing.”', '“Even I am not sure about this one, and I am sure about most.”'],
  soft: ['“I kept looking at the mother.”', '“I do not like it, but I cannot get round it.”'],
  careful: ['“I have made a table.”', '“The second statement does not agree with the first. I have underlined it.”'],
  judge: ['The judge turns a pencil over and waits for you to finish.', 'The judge says there are forty years of cases on this, and names three.'],
};
const need = (n: number, majority: boolean): number => (n === 3 ? 2 : majority ? 10 : 12);
const place = (sim: Sim): string => byRegion(sim.state.region, { uk: 'the court', us: 'the courthouse', de: 'the regional court' });

function jurors(sim: Sim, rng: RandomStream, exhibits: Exhibit[], sound: boolean[]): Juror[] {
  const lay = layJudges(sim);
  const traits: JurorTrait[] = lay ? ['judge', rng.pick(['soft', 'hard', 'careful'] as const)] : shuffled(rng, ['follower', 'follower', 'stubborn', 'stubborn', 'hurry', 'hurry', 'hard', 'hard', 'soft', 'soft', 'careful'] as JurorTrait[]);
  const seen = exhibits.reduce((sum, e) => sum + e.strength, 0);
  const good = exhibits.reduce((sum, e, i) => sum + (sound[i] ? e.strength : 0), 0);
  const names = new Set<string>();
  return traits.map((trait) => {
    const sex = rng.chance(0.5) ? 'female' as const : 'male' as const;
    const age = rng.int(22, 69);
    let name = '';
    for (let i = 0; i < 12 && (!name || names.has(name)); i++) name = givenName(sim.state.region, sex, yearNow(sim) - age, rng);
    names.add(name);
    // The careful and the judge see which exhibits are weak; the rest go on how much of it there was.
    const base = (trait === 'careful' || trait === 'judge' ? good * 1.3 : seen * 0.85) - 52;
    const tilt = trait === 'hard' ? 24 : trait === 'soft' ? -24 : 0;
    return { name, sex, age, trait, job: trait === 'judge' ? 'the judge' : rng.pick(JOBS[trait]), lean: clamp(Math.round(base + tilt + rng.int(-28, 28)), -100, 100), talked: 0 };
  });
}

function summon(sim: Sim): Card | undefined {
  const s = sim.state;
  const rng = rngOf(sim, 'jury');
  let c = (s.courtCases ?? []).find((x) => (x.status === 'filed' || x.status === 'pre_trial') && !x.judgeId && !x.prosecutorId && !x.defenceId && x.defendantIds.length === 1 && s.npcs[x.defendantIds[0]!] && !s.npcs[x.defendantIds[0]!]!.relation && !ordOf(sim).crimes.some((v) => v.incidentId === x.incidentId) && (incidentOf(s, x)?.evidence.length ?? 0) >= 2);
  if (!c) {
    const pool = LOCAL_MATTERS.filter((m) => (m.from ?? 0) <= yearNow(sim) && m.severity >= 2);
    const m = rng.pick(pool);
    const accused = person(sim, rng, { from: 21, to: 58 });
    const inc = fileIncident(sim, {
      kind: m.kind, place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [accused.id], severity: Math.max(3, m.severity), summary: m.summary.replace('{name}', fullName(accused)),
      evidence: [{ kind: 'document', strength: rng.int(24, 62), heldBy: 'police', note: m.evidence[0] }, { kind: 'witness', strength: rng.int(16, 56), heldBy: 'police', note: m.evidence[1] }, { kind: 'report', strength: rng.int(8, 34), heldBy: 'police', note: rng.pick(['The interview, in which somebody kept asking for water', 'A map, with a cross on it', 'The arresting officer, who had it all written down very neatly']) }],
    }, { actionId: 'local_matter' });
    investigateIncident(sim, inc.id);
    c = s.courtCases?.find((x) => x.incidentId === inc.id);
  }
  const inc = c && incidentOf(s, c);
  const accused = c && s.npcs[c.defendantIds[0]!];
  if (!c || !inc || !accused) return undefined;
  c.status = 'trial';
  c.hearingDay = s.day;
  const truth = rng.chance(clamp(0.3 + evidenceStrength(inc) / 260, 0.35, 0.8));
  const sound = inc.evidence.map(() => rng.chance(truth ? 0.82 : 0.42));
  ordOf(sim).jury = { caseId: c.id, defendantId: accused.id, since: s.day, stage: 'prosecution', heard: 0, questions: 0, notes: [], jurors: jurors(sim, rng, inc.evidence, sound), truth, sound, rounds: 0 };
  return deal(sim, 'jury:summons', byRegion(s.region, { uk: 'Jury service', us: 'Jury duty', de: 'Lay judge' }), byRegion(s.region, {
    uk: `A brown envelope. You are to be at the court on Monday week, for as long as it takes, with ${bagOf(sim)}.`,
    us: 'A summons, with a bar code and a threat. You are to report to the courthouse, and to wait there until somebody wants you.',
    de: 'The city has chosen you to sit beside a judge as an ordinary citizen. You have the same vote as the judge has. The judge has been told this too.',
  }), [
    pick('go', 'Go', `They pay your bus fare. ${s.player.job ? 'Your employer is thrilled.' : 'You were free anyway.'}`),
    pick('excuse', 'Try to get out of it', 'A letter about your back, or your business.'),
    pick('ignore', 'Put it in the drawer', 'It is a crime, in a small way.'),
  ]);
}
const bagOf = (sim: Sim): string => (yearNow(sim) < 1990 ? 'a clean collar and a sandwich' : 'a sandwich and your phone switched off');

const facts = (sim: Sim, j: JuryState) => {
  const c = sim.state.courtCases!.find((x) => x.id === j.caseId)!;
  return { c, inc: incidentOf(sim.state, c)!, who: sim.state.npcs[j.defendantId]! };
};
const lc = (t: string) => t.replace(/^(The|A|An|Two|Eleven|Letters|Your)\b/, (w) => w.toLowerCase());

function exhibitCard(sim: Sim, j: JuryState): Card {
  const { inc, who } = facts(sim, j);
  const e = inc.evidence[j.heard]!;
  const last = j.heard === inc.evidence.length - 1;
  return deal(sim, 'jury:exhibit', j.heard === 0 ? `The case against ${fullName(who)}` : 'And then there is this', `${j.heard === 0 ? `${inc.summary} ${cap(he(who))} pleads not guilty, quietly. The prosecution begins with this: ` : 'The prosecution holds up the next thing: '}${lc(e.note)}. ${e.strength >= 55 ? 'You feel the room lean.' : e.strength >= 32 ? 'It sounds like something.' : 'It takes a while to explain why it matters.'}`, [
    pick('note', 'Pass the judge a question', j.questions >= 2 ? 'You have asked two. The judge has a look for a third.' : 'How do they know? You may learn whether it holds up.', j.questions >= 2 ? { disabled: true } : {}),
    pick('watch', `Watch ${who.firstName}`, `How ${he(who)} takes it. Faces are evidence of something.`),
    pick('listen', 'Just listen', last ? 'The defence is next.' : 'There is more to come.'),
  ], { accused: who.id });
}
function defenceCard(sim: Sim, j: JuryState): Card {
  const { who } = facts(sim, j);
  j.stage = 'defence';
  return deal(sim, 'jury:defence', `${who.firstName} takes the stand`, `${fullName(who)}, ${ageOf(who, sim.state.day)}, ${who.occupation ?? 'out of work'}, says ${he(who)} did not do it. ${cap(his(who))} lawyer says it better. The other side asks ${him(who)} the same thing five ways.`, [
    pick('words', 'Listen to the words', 'Does the story hold together?'),
    pick('hands', `Watch ${his(who)} hands`, 'People believe they can do this.'),
    pick('room', 'Watch the other jurors', 'You will be shut in with them soon.'),
  ], { accused: who.id });
}
const votes = (j: JuryState) => ({ guilty: j.jurors.filter((x) => x.lean > 0).length, not: j.jurors.filter((x) => x.lean <= 0).length });

function roomCard(sim: Sim, j: JuryState): Card {
  const { inc, who } = facts(sim, j);
  j.stage = 'room';
  const v = votes(j);
  const total = j.jurors.length + 1;
  const lay = total === 3;
  const loud = [...j.jurors].sort((a, b) => Math.abs(b.lean) - Math.abs(a.lean) || a.name.localeCompare(b.name));
  // Somebody to move from each side, preferring those not yet tried.
  const targets = [loud.find((x) => x.lean > 0 && x.trait !== 'stubborn') ?? loud.find((x) => x.lean > 0), lastOf(loud, (x) => x.lean <= 0)].filter((x): x is Juror => Boolean(x));
  const majority = tenWillDo(sim) && j.rounds >= 3;
  const face = loud[0]!;
  const before = j.lastVote ? (v.guilty !== j.lastVote.guilty ? ' Somebody has moved.' : ' Nobody has moved.') : '';
  j.lastVote = v;
  return deal(sim, 'jury:room', lay ? 'Three chairs and a radiator' : j.rounds === 0 ? 'Twelve people and a kettle' : 'Another show of hands', `${lay ? `The judge thinks ${j.jurors[0]!.lean > 0 ? 'guilty' : 'not guilty'}; ${j.jurors[1]!.name}, ${j.jurors[1]!.job}, thinks ${j.jurors[1]!.lean > 0 ? 'guilty' : 'not guilty'}.` : `${v.guilty === 0 ? 'Nobody says' : v.guilty === 1 ? 'One says' : `${v.guilty} say`} guilty, ${v.not === 0 ? 'nobody says' : `${v.not} ${v.not === 1 ? 'says' : 'say'}`} not.${before} That leaves you.`} ${face.name}, ${face.job}, speaks first. ${TALK[face.trait][face.trait === 'hurry' ? (face.lean > 0 ? 0 : 1) : j.rounds % 2]}${majority ? ' The judge will now take ten out of twelve.' : ''}${j.notes.length ? ` Your notes: ${j.notes.slice(-3).join(' ')}` : ''}`, [
    pick('guilty', 'Vote guilty', votesHint(j, true, majority)),
    pick('not', 'Vote not guilty', votesHint(j, false, majority)),
    // Three people can go round a table for ever. After six goes there is only the vote.
    ...(lay && j.rounds >= 6 ? [] : [...targets.map((x) => pick(`talk_${j.jurors.indexOf(x)}`, x.trait === 'judge' ? 'Argue with the judge' : `Work on ${x.name}`, `${cap(x.job)}, ${x.age}. ${x.lean > 0 ? 'Says guilty.' : 'Says not guilty.'}`)),
    pick('evidence', `Go back to ${lc(inc.evidence[j.rounds % inc.evidence.length]!.note).replace(/,.*$/, '')}`, 'Make everybody look at it again.')]),
  ], { accused: who.id });
}
function votesHint(j: JuryState, guilty: boolean, majority: boolean): string {
  const v = votes(j);
  const total = j.jurors.length + 1;
  const n = (guilty ? v.guilty : v.not) + 1;
  return n >= need(total, majority) ? 'That settles it.' : total === 3 ? 'You would be outvoted.' : `That makes ${n}. It has to be ${majority ? 'ten' : 'all twelve'}.`;
}

function close(sim: Sim, j: JuryState, verdict: 'guilty' | 'not_guilty' | 'hung', yours: boolean): string {
  const o = ordOf(sim);
  const { c, inc, who } = facts(sim, j);
  const what = c.charges[0] ?? 'the charge';
  const guilty = verdict === 'guilty';
  o.jury = undefined;
  o.served = sim.state.day;
  inc.status = 'tried';
  c.status = 'closed';
  c.verdict = verdict === 'hung' ? 'dismissed' : verdict;
  c.ruling = verdict === 'hung' ? `The jury could not agree on ${what}.` : guilty ? `Convicted of ${what}.` : `Acquitted of ${what}.`;
  if (c.justiceCaseId) setCaseStatus(sim, c.justiceCaseId, guilty ? 'convicted' : 'acquitted');
  o.verdicts.push({ caseId: c.id, defendantId: who.id, guilty, truth: j.truth, yourVote: yours, due: sim.state.day + rngOf(sim, 'due').int(4 * 365, 14 * 365) });
  bond(sim, who.id, guilty ? { liking: -30, grudge: 25 } : { liking: 25, favour: 20 });
  remember(sim, who.id, guilty ? 'You were on the jury that convicted them.' : 'You were on the jury that let them go.', guilty ? -60 : 50, 70);
  feel(sim, { stress: verdict === 'hung' ? 6 : 2 });
  const text = verdict === 'hung' ? `You cannot agree, and you are thanked and sent home. ${fullName(who)} will not be tried again.` : guilty ? `You all file back in and nobody looks at the dock. Guilty. ${fullName(who)} nods, as if you had told ${him(who)} the time.` : `Not guilty. ${fullName(who)} sits down very suddenly. Somebody in the gallery makes a noise you remember for years.`;
  note(sim, layJudges(sim) ? 'Lay judge' : 'Jury service', text, { weight: 4, people: [who.id] });
  return text;
}

export const jury: Chapter = {
  id: 'jury',
  topic(sim) {
    const o = ordView(sim.state);
    if (!o.verdicts.length) return undefined;
    return {
      id: 'jury', title: layJudges(sim) ? 'Sitting beside the judge' : 'Jury service',
      lines: o.verdicts.map((v) => {
        const who = sim.state.npcs[v.defendantId];
        return `You sat on the case of ${who ? fullName(who) : 'somebody'}. ${v.guilty ? 'Convicted' : 'Not convicted'}${v.yourVote === v.guilty ? '' : ', against your vote'}.${v.told ? (v.truth === v.guilty ? ' You were right.' : ' You were wrong.') : ''}`;
      }),
      people: o.verdicts.map((v) => v.defendantId), deeds: [],
    };
  },
  month(sim) {
    const o = ordOf(sim);
    // A case that lost its card (an old save, a death) is not left open for ever.
    if (o.jury && sim.state.day - o.jury.since > MONTH * 3) close(sim, o.jury, 'hung', false);
    for (const v of o.verdicts) {
      const who = sim.state.npcs[v.defendantId];
      if (v.told || sim.state.day < v.due || !who) continue;
      v.told = true;
      const right = v.truth === v.guilty;
      if (right && v.guilty) { note(sim, 'You were right', `${fullName(who)} has admitted it, in a letter to the local paper about something else. You sat on that jury. You sleep a little better.`, { people: [who.id] }); feel(sim, { happiness: 3 }); return undefined; }
      if (right) { note(sim, 'You were right', `Somebody else has confessed to what ${fullName(who)} was tried for. You were on the jury that let ${him(who)} go.`, { people: [who.id] }); feel(sim, { happiness: 5 }); bond(sim, who.id, { favour: 15 }); return undefined; }
      feel(sim, { stress: 12, happiness: -8 });
      note(sim, 'You were wrong', v.guilty ? `Somebody else has confessed to what ${fullName(who)} was convicted of.` : `${fullName(who)}, whom you helped to acquit, has been boasting about it.`, { weight: 4, people: [who.id] });
      return deal(sim, v.guilty ? 'jury:innocent' : 'jury:boast', v.guilty ? `It was not ${who.firstName}` : `It was ${who.firstName} all along`, v.guilty ? `It is on page four. ${fullName(who)} did not do it. ${v.yourVote ? 'You put your hand up for guilty. You remember the wallpaper in that room.' : 'You said so at the time, and then the others went round you.'}` : `${fullName(who)} has been telling people in the pub how it was done. ${cap(he(who))} does the jury’s faces. ${cap(he(who))} does yours.`, v.guilty
        ? [pick('write', `Write to ${who.firstName}`, 'There is no good first line.'), pick('leave', 'Say nothing', 'It was twelve people.')]
        : [pick('police', 'Tell the police what was said', 'In some places they can try again. Not in most.'), pick('leave', 'Drink somewhere else')], isAlive(who) ? { them: who.id } : {});
    }
    return undefined;
  },
  chance(sim) {
    const o = ordOf(sim);
    const age = playerAge(sim);
    const [from, to, rate] = byRegion(sim.state.region, { uk: [yearNow(sim) < 1974 ? 21 : 18, yearNow(sim) < 2016 ? 69 : 75, 0.035], us: [yearNow(sim) < 1972 ? 21 : 18, 80, 0.06], de: [25, 69, 0.02] });
    if (o.jury || age < from || age > to || sim.state.player.flags.includes('criminal_record') || (o.served !== undefined && sim.state.day - o.served < 365 * 6)) return undefined;
    return yearly(rngOf(sim, 'jury_call'), rate) ? summon(sim) : undefined;
  },
  answer(sim, what, choice): Told {
    const o = ordOf(sim);
    const rng = rngOf(sim, `jury:${what}:${choice}:${o.jury?.heard}:${o.jury?.rounds}`);
    if (what === 'innocent' || what === 'boast') {
      const v = lastOf(o.verdicts, (x) => x.told);
      if (choice === 'write' && v) { bond(sim, v.defendantId, { grudge: -20, liking: 15 }); feel(sim, { stress: -6 }); return { text: 'It takes eleven drafts. Months later there is a card with one line on it. You keep it, and do not show anybody.' }; }
      if (choice === 'police' && v) { bond(sim, v.defendantId, { grudge: 30, favour: -30 }); return { text: 'They thank you, and explain why nothing can be done. Somebody tells the pub you asked.' }; }
      return { text: 'You say nothing. It does not go anywhere either.' };
    }
    const j = o.jury;
    if (!j) return { text: '' };
    const { inc, who } = facts(sim, j);
    if (what === 'summons') {
      if (choice === 'go') { if (sim.state.player.job) charge(sim, byRegion(sim.state.region, { uk: 0.25, us: 0.6, de: 0.25 })); return { text: `You report to ${place(sim)}, wait two days on a bench, and are called.`, cards: [exhibitCard(sim, j)] }; }
      // Somebody else takes the chair; the case goes back in the queue.
      const back = () => { facts(sim, j).c.status = 'filed'; o.jury = undefined; o.served = sim.state.day - 365 * 4; };
      if (choice === 'excuse') {
        if (rng.chance(0.55 + knack(sim, 'charisma') * 0.15)) { back(); return { text: 'They accept the back. They will write again, they say, when it is better.' }; }
        return { text: 'They have read a great many letters about backs. You are expected on Monday.', cards: [exhibitCard(sim, j)] };
      }
      back();
      if (rng.chance(0.5)) { charge(sim, 0.8); return { text: 'Four months later there is a fine, and a second envelope, browner than the first.' }; }
      return { text: 'Nothing happens. You feel slightly hunted every time the post comes.' };
    }
    if (what === 'exhibit') {
      const e = inc.evidence[j.heard]!;
      const ok = j.sound[j.heard]!;
      let text = 'You listen. You think about lunch, and then feel bad about thinking about lunch.';
      if (choice === 'note') {
        j.questions++;
        const saw = rng.chance(0.72 + knack(sim, 'analytical') * 0.2) ? ok : !ok;
        j.notes.push(saw ? `“${e.note.replace(/,.*$/, '')}: holds up.”` : `“${e.note.replace(/,.*$/, '')}: shaky.”`);
        // A good question is heard by the whole box.
        for (const x of j.jurors) x.lean = clamp(x.lean + (ok ? 5 : -9), -100, 100);
        text = saw ? 'The judge reads out your question. The answer is short and clear, and does the defence no good at all.' : 'The judge reads out your question. There is a pause, a look at some papers, and a much longer answer than you would expect.';
      } else if (choice === 'watch') text = `${who.firstName} looks ${rng.pick(['at the ceiling', 'at the clock', `at ${his(who)} shoes`, 'straight at you'])}. ${rng.pick(['You would swear it means something.', 'You would do the same, either way.'])}`;
      j.heard++;
      return { text, cards: [j.heard < inc.evidence.length ? exhibitCard(sim, j) : defenceCard(sim, j)] };
    }
    if (what === 'defence') {
      let text: string;
      if (choice === 'words') { const reads = rng.chance(0.62 + knack(sim, 'analytical') * 0.2) ? j.truth : !j.truth; j.notes.push(reads ? '“The story changed.”' : '“Told it the same way every time.”'); text = reads ? 'The third time round, the Tuesday has become a Wednesday. Perhaps it is nerves.' : 'It comes out the same way each time, with the same dull details. People who make things up usually do better.'; }
      else if (choice === 'hands') { const reads = rng.chance(0.52) ? j.truth : !j.truth; j.notes.push(reads ? '“Would not keep still.”' : '“Steady hands.”'); text = reads ? 'The hands will not keep still.' : 'The hands lie there like gloves.'; }
      else { const x = j.jurors.reduce((a, b) => (Math.abs(b.lean) > Math.abs(a.lean) ? b : a)); x.talked++; for (const y of j.jurors) if (y.trait === 'follower') y.lean = clamp(y.lean + (x.lean > 0 ? -6 : 6), -100, 100); text = `${x.name}, ${x.job}, has already made up ${his(x)} mind, and has started on a crossword. You talk to the younger ones at lunch.`; }
      return { text, cards: [roomCard(sim, j)] };
    }
    // The room.
    const total = j.jurors.length + 1;
    const majority = tenWillDo(sim) && j.rounds >= 3;
    if (choice === 'guilty' || choice === 'not') {
      const g = choice === 'guilty';
      const v = votes(j);
      const mine = (g ? v.guilty : v.not) + 1;
      const theirs = total - mine;
      if (mine >= need(total, majority)) return { text: close(sim, j, g ? 'guilty' : 'not_guilty', g) };
      if (theirs >= need(total, majority)) return { text: `You are outvoted. ${close(sim, j, g ? 'not_guilty' : 'guilty', g)}` };
      if (total === 3) return { text: close(sim, j, g ? 'not_guilty' : 'guilty', g) };
      if (j.rounds >= 7) return { text: close(sim, j, 'hung', g) };
      // A vote moves the followers towards the bigger side, and those in a hurry towards anything.
      const big = v.guilty >= v.not ? 1 : -1;
      for (const x of j.jurors) { if (x.trait === 'follower') x.lean = clamp(x.lean + big * 18 + (g ? 5 : -5), -100, 100); if (x.trait === 'hurry') x.lean = clamp(x.lean + big * 26, -100, 100); }
      j.rounds++;
      return { text: `You say it out loud. ${mine} to ${theirs}. Somebody puts the kettle on again.`, cards: [roomCard(sim, j)] };
    }
    j.rounds++;
    let text: string;
    if (choice === 'evidence') {
      const i = (j.rounds - 1) % inc.evidence.length;
      const ok = j.sound[i]!;
      const push = ok ? 12 : -16;
      for (const x of j.jurors) x.lean = clamp(x.lean + (x.trait === 'stubborn' ? push / 3 : x.trait === 'careful' || x.trait === 'judge' ? push * 1.6 : push) * (1 + knack(sim, 'publicSpeaking') * 0.4), -100, 100);
      text = ok ? 'You all look at it again. It looks worse for the accused than it did in court.' : 'You all look at it again. In this light, with a biscuit, it does not look like much.';
    } else {
      const x = j.jurors[Number(choice.slice(5))]!;
      const dir = x.lean > 0 ? -1 : 1;
      const power = (26 + knack(sim, 'charisma') * 9 + knack(sim, 'assertiveness') * 6) * (x.trait === 'stubborn' ? 0.35 : x.trait === 'follower' ? 1.4 : x.trait === 'judge' ? 0.6 : 1) * (x.talked > 1 ? 0.5 : 1) * (0.7 + rng.next() * 0.6);
      const was = x.lean > 0;
      x.talked++;
      x.lean = clamp(Math.round(x.lean + dir * power), -100, 100);
      text = (x.lean > 0) !== was ? `${x.name} looks at the table for a long time. “All right,” ${he(x)} says. “${x.lean > 0 ? 'Guilty' : 'Not guilty'}, then.”` : x.trait === 'judge' ? TALK.judge[1] : `${x.name} hears you out. ${TALK[x.trait][1]}`;
    }
    if (j.rounds >= 9 && total === 12) return { text: `${text} The foreman sends the judge a note. ${close(sim, j, 'hung', votes(j).guilty > votes(j).not)}` };
    return { text, cards: [roomCard(sim, j)] };
  },
};
