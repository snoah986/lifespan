/**
 * What a lawyer or a judge can do besides the case in front of them: build a firm, bring somebody on, take a client from
 * a colleague, change the law through a courtroom, or do a favour that should not be done. Every one moves something the
 * rest of the game reads: money, people who remember, police attention, the law itself, or the policies of the country.
 *
 * Rolls use the `legal` stream; people come from `npc`.
 */
import { log } from '../engine/events';
import { formatMoney, multiply, neg } from '../engine/money';
import { pace, tooSoon, YEAR } from '../engine/pace';
import { addMoney, birthDayForAge, clamp, createNpc, fullName, isAlive, type Sim } from '../engine/sim';
import type { GameState, Npc } from '../engine/state';
import type { CourtCase } from '../contracts/incidents';
import { setCaseStatus } from '../engine/justiceLedger';
import { applyPolicyModifierShock } from './economy';
import { feedFame } from './fameLayer';
import { evidenceStrength } from './investigation';
import { incidentOf, lawView, notice, spend, weeksMoney } from './law';
import { stepOf } from './lawLadder';
import { bringIn, lawsInForce } from './lawmaking';
import type { StatuteId } from './statutes';
import { ruleCase } from './lawBench';

type Said = { ok: boolean; text: string };
const no = (text: string): Said => ({ ok: false, text });
const yes = (text: string): Said => ({ ok: true, text });

export type PowerGroup = 'people' | 'country' | 'quiet' | 'climb';
export const POWER_GROUPS: readonly { id: PowerGroup; title: string }[] = [
  { id: 'climb', title: 'Get ahead' },
  { id: 'people', title: 'People' },
  { id: 'country', title: 'Change something' },
  { id: 'quiet', title: 'Things nobody should hear about' },
];

export interface LawPower { id: string; group: PowerGroup; label: string; hint: string; reason?: string }

const alive = (s: GameState, id?: string): Npc | undefined => { const n = id ? s.npcs[id] : undefined; return n && isAlive(n) ? n : undefined; };
const rivals = (s: GameState): Npc[] => (s.law?.opponents ?? []).map((id) => alive(s, id)).filter((n): n is Npc => Boolean(n));

/** Fights a lawyer can take to court for everybody, and what winning one moves. */
const TEST_CASES = [
  { id: 'tenants', label: 'Fight for tenants in court', hint: 'Win, and rents and homes get a little easier for everybody, you included. Landlords will know your name.', mods: { housingCostBp: -250, housingAccessBp: 200 }, won: 'The court finds for the tenants. Letters go out to every landlord in the country.' },
  { id: 'workers', label: 'Fight for workers in court', hint: 'Win, and pay goes up a little everywhere. Companies cost more to run, and that means yours too.', mods: { wageBp: 150, businessCostBp: 200 }, won: 'The court finds for the workers. Payroll departments all over the country stay late.' },
  { id: 'police', label: 'Take the police to court', hint: 'Win, and they stop fewer people and watch everybody less. They will not forget it.', mods: { policeHeatBp: -600, unrestBp: -40 }, won: 'The court finds against the police. New rules go up in every station.' },
] as const;

/** A judge's settled way of sentencing, which other judges copy. */
const LINES = [
  { id: 'hard', label: 'Make examples of people', hint: 'Other judges copy you. Crime draws more attention everywhere, and more people are angry about the courts.', mods: { policeHeatBp: 450, unrestBp: 80 }, said: 'You start giving the long end of everything. By spring the other judges do too.' },
  { id: 'soft', label: 'Keep first offenders out of prison', hint: 'Other judges copy you. The streets are calmer and the police are less keen. The papers will call you soft.', mods: { policeHeatBp: -350, unrestBp: -120 }, said: 'You stop sending first offenders down. Most of them you never see again, which is the point.' },
] as const;

const struck = (s: GameState) => lawsInForce(s).filter((x) => x.law.id !== 'power');

export function lawPowers(sim: Sim): LawPower[] {
  const s = sim.state;
  const law = lawView(s);
  if (!law || law.rank === 0) return [];
  const step = stepOf(law);
  const bench = law.rank === 3;
  const from = (needed: number, why: string) => (step < needed ? why : undefined);
  const suspended = (law.suspendedUntil ?? 0) > s.day ? 'Not while you are suspended.' : undefined;
  const out: LawPower[] = [];
  const add = (group: PowerGroup, id: string, label: string, hint: string, reason?: string, days = 28) => out.push({ id, group, label, hint, ...((reason ?? suspended ?? tooSoon(sim, `law_${id}`, days)) ? { reason: reason ?? suspended ?? tooSoon(sim, `law_${id}`, days)! } : {}) });
  const heat = s.player.paths.crime.heat;

  if (!bench) {
    const rival = rivals(s)[0];
    add('climb', 'poach', rival ? `Take a client from ${rival.firstName}` : 'Take a client from a colleague', 'Three weeks’ pay, and one more person who will not hold a lift for you.', rival ? undefined : 'You need to have met somebody across a courtroom first.', 90);
    if (!law.own) add('climb', 'firm', 'Open your own firm', `It costs ${formatMoney(weeksMoney(sim, 40), { date: s.day })}. You keep what it makes instead of a wage. With a good name that is a lot; with a bad one you pay the rent yourself.`, from(3, 'Nobody follows a lawyer this new.') ?? (s.player.money.units < weeksMoney(sim, 40).units ? 'You do not have the money.' : undefined));
    else add('climb', 'close', 'Close your firm', `Go back to working for somebody else. ${law.own.last ? `Last month it ${law.own.last.units < 0n ? 'lost' : 'made'} ${formatMoney(law.own.last.units < 0n ? neg(law.own.last) : law.own.last, { date: s.day })}.` : ''}`);
    const pupil = alive(s, law.pupilId);
    if (!pupil) add('people', 'pupil', 'Take on a young lawyer', 'You pay them a little every month. When you send them to a hearing, they argue as well as you would.', from(3, 'You are still learning yourself.'));
    else add('people', 'back', `Put in a good word for ${pupil.firstName}`, 'They leave for a better job, and owe you for it.', undefined, 365);
    for (const t of TEST_CASES) add('country', t.id, t.label, t.hint, from(3, 'A court would not take it seriously from you yet.'), 730);
    add('quiet', 'cells', 'Have a word at the police station', 'The police lose interest in you for a while. Somebody saw you go in.', heat > 0 ? undefined : 'The police are not interested in you.');
    if (!law.retained) add('quiet', 'retainer', 'Take money from the wrong people', 'About a week and a half’s pay, every month, to answer the telephone at night. It gets harder to explain each month.', from(2, 'They have not heard of you.'));
    else add('quiet', 'quit', 'Tell them you are done', 'No more money. They may not take it well.');
    return out;
  }

  const favourite = rivals(s)[0];
  add('people', 'silk', favourite ? `Recommend ${favourite.firstName} for promotion` : 'Recommend somebody for promotion', 'One letter from you makes a career, and they will not forget who wrote it.', favourite ? undefined : 'You have nobody to recommend.', YEAR);
  for (const l of LINES) add('country', l.id, l.label, l.hint, from(7, 'Nobody copies the first court.'), YEAR);
  add('country', 'inquiry', 'Lead a public inquiry', 'Five weeks’ extra pay and your face on the news. If you say what you find, the country is calmer and the government is not.', from(7, 'They ask judges people have heard of.'), YEAR * 2);
  for (const x of struck(s).slice(0, 3)) add('country', `strike:${x.law.id}`, `Strike down: ${x.law.title.toLowerCase()}, ${x.option.label.toLowerCase()}`, 'The law goes back to how it was, from tonight. The government will remember when it next picks a judge.', from(8, 'Only a senior judge can undo a law.'), YEAR);
  add('quiet', 'cells', 'Telephone the chief of police', 'The police lose interest in you for a while. He writes it down.', heat > 0 ? undefined : 'The police are not interested in you.');
  add('climb', 'speech', 'Give a speech the papers will print', 'More people know your name. Half of them will disagree with you.', undefined, 180);
  return out;
}

export function usePower(sim: Sim, id: string): Said {
  const s = sim.state;
  const law = lawView(s);
  const power = lawPowers(sim).find((p) => p.id === id);
  if (!law || !power) return no('That is not open to you.');
  if (power.reason) return no(power.reason);
  const chance = (p: number) => sim.rng.legal.chance(clamp(p, 0.05, 0.95));
  const days = { poach: 90, back: 365, silk: YEAR, hard: YEAR, soft: YEAR, inquiry: YEAR * 2, speech: 180, tenants: 730, workers: 730, police: 730 }[id] ?? (id.startsWith('strike:') ? YEAR : 28);
  pace(sim, `law_${id}`, days);
  const name = (by: number) => { law.reputation = clamp(law.reputation + by, 0, 100); };
  const dirt = (exposure: number, ethics: number) => { law.bribeExposure = clamp(law.bribeExposure + exposure, 0, 100); law.ethics = clamp(law.ethics - ethics, 0, 100); };
  const a = s.player.attributes;

  switch (id) {
    case 'poach': {
      const n = rivals(s)[0]!;
      n.grudge = clamp(n.grudge + 4, 0, 20);
      n.relationship = clamp(n.relationship - 25, -100, 100);
      law.ethics = clamp(law.ethics - 3, 0, 100);
      if (!chance(0.45 + (law.reputation - 50) * 0.01)) { name(-2); return yes(`Lunch, two bottles, and the client tells ${n.firstName} all about it. You pay for the lunch.`); }
      name(2);
      addMoney(sim, weeksMoney(sim, 3));
      return yes(`The client moves their boxes over on a Friday. ${n.firstName} finds out from the empty shelf.`);
    }
    case 'firm': {
      if (!spend(sim, 40)) return no('You do not have the money.');
      if (s.player.job?.careerId === 'lawyer') s.player.job = undefined;
      law.employed = false;
      law.own = { since: s.day };
      law.firm = `${s.player.surname} & Co`;
      const text = `The sign says ${law.firm}. It cost more than the first month’s rent, and you go outside twice to look at it.`;
      log(sim, { kind: 'milestone', title: 'Opened a law firm', text, significance: 4, eventId: 'law_firm' });
      return yes(text);
    }
    case 'close':
      delete law.own;
      law.firm = 'Marlow, Finch & Pell';
      name(-4);
      return yes('You sell the desks. The sign goes home with you, and lives behind the wardrobe.');
    case 'pupil': {
      const n = createNpc(sim, sim.rng.npc, { birthDay: birthDayForAge(sim, sim.rng.npc, sim.rng.npc.int(23, 28)), context: 'work', bond: 'friend', relationship: 30, occupation: 'Young lawyer' });
      law.pupilId = n.id;
      return yes(`${fullName(n)} starts on Monday, with a new bag and a great many questions. Most of them are good.`);
    }
    case 'back': {
      const n = alive(s, law.pupilId)!;
      delete law.pupilId;
      n.favour = clamp(n.favour + 6, 0, 20);
      n.relationship = clamp(n.relationship + 30, -100, 100);
      n.occupation = 'Lawyer';
      law.opponents = [...(law.opponents ?? []), n.id];
      name(2);
      return yes(`${n.firstName} gets the job. The next time you meet will be across a courtroom, and you taught ${n.firstName} everything you do.`);
    }
    case 'tenants': case 'workers': case 'police': {
      const t = TEST_CASES.find((x) => x.id === id)!;
      if (!spend(sim, 2)) return no('It costs two weeks’ pay to bring, and you do not have it.');
      if (!chance(0.2 + (law.reputation - 45) * 0.01 + (a.analytical + a.publicSpeaking - 20) * 0.012)) { name(-1); return yes('Nine months, four judges, and a judgment that says you were right about everything except the law. It changes nothing.'); }
      moveCountry(sim, t.mods, t.won);
      name(8);
      feedFame(sim, { tag: 'good_cause', title: t.won, about: `law_test:${id}:${s.day}` });
      if (id === 'police') s.player.paths.crime.heat = clamp(s.player.paths.crime.heat + 4, 0, 100);
      return yes(t.won);
    }
    case 'cells':
      dirt(law.rank === 3 ? 20 : 12, 8);
      if (!chance(0.7)) return yes('The desk sergeant listens to all of it, and then asks you to say it again for the tape. You remember an appointment.');
      s.player.paths.crime.heat = clamp(s.player.paths.crime.heat - 25, 0, 100);
      return yes('A cup of tea, a shut door, and a file moved from one pile to another.');
    case 'retainer':
      law.retained = s.day;
      dirt(8, 10);
      return yes('They never say what they do. They ask what you charge, and pay double, in an envelope that smells of the pub.');
    case 'quit': {
      delete law.retained;
      if (chance(0.35)) { const loss = multiply(weeksMoney(sim, 4), 1); addMoney(sim, neg(loss)); s.player.happiness = clamp(s.player.happiness - 5, 0, 100); return yes(`They are very understanding. That week somebody breaks every window you own, and it costs you ${formatMoney(loss, { date: s.day })}.`); }
      return yes('“No hard feelings,” they say, and there do not seem to be. You check the car anyway.');
    }
    case 'silk': {
      const n = rivals(s)[0]!;
      n.favour = clamp(n.favour + 7, 0, 20);
      n.relationship = clamp(n.relationship + 30, -100, 100);
      const other = rivals(s)[1];
      if (other) other.grudge = clamp(other.grudge + 3, 0, 20);
      return yes(`${n.firstName} gets it.${other ? ` ${other.firstName} had been hoping for the same letter, and knows it.` : ''}`);
    }
    case 'hard': case 'soft': {
      const l = LINES.find((x) => x.id === id)!;
      moveCountry(sim, l.mods, l.said);
      name(id === 'hard' ? 1 : -1);
      return yes(l.said);
    }
    case 'inquiry': {
      addMoney(sim, weeksMoney(sim, 5));
      moveCountry(sim, { unrestBp: -160, healthBp: 120 }, 'The inquiry reports, all of it, with names.');
      law.crossed = s.day;
      name(6);
      feedFame(sim, { tag: 'good_cause', title: 'Led a public inquiry', about: `law_inquiry:${s.day}` });
      return yes('Four hundred pages and eleven names. The minister thanks you on the radio, in the voice people use for parking fines.');
    }
    case 'speech':
      name(chance(0.6) ? 4 : -4);
      feedFame(sim, { tag: 'interview_good', title: 'A judge speaks out', about: `law_speech:${s.day}` });
      return yes('You say what you think about the prisons for forty minutes. The papers print two sentences of it, one of which you said.');
    default: {
      const law_ = struck(s).find((x) => `strike:${x.law.id}` === id);
      if (!law_) return no('That law has already gone.');
      bringIn(sim, law_.law.id as StatuteId, 'as_is', 'court');
      law.crossed = s.day;
      name(5);
      return yes(`You read the judgment out in eleven minutes, and the law on ${law_.law.title.toLowerCase()} is gone before lunch.`);
    }
  }
}

/** A court moves the country a little: the same dials a law moves, for good. */
function moveCountry(sim: Sim, mods: Partial<GameState['policyModifiers']>, text: string): void {
  const m = sim.state.policyModifiers;
  for (const [k, v] of Object.entries(mods) as [keyof typeof m, number][]) m[k] += v;
  applyPolicyModifierShock(sim, mods, 'A ruling', { actor: { type: 'player' }, origin: 'player_choice' });
  (sim.state.headlines ??= []).push({ day: sim.state.day, kind: 'divergence', title: 'A court changes things', text });
}

// ---------------------------------------------------------------------------------------------------------------------
// The bench: envelopes and appeals

/** One case in four, somebody would pay for the right answer. The same case always has the same envelope. */
export function envelopeFor(sim: Sim, c: CourtCase): number | undefined {
  const sev = incidentOf(sim.state, c)?.severity ?? 1;
  if (sev < 3 || sim.state.law?.rank !== 3) return undefined;
  let h = 7;
  for (const ch of c.id) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return h % 4 === 0 ? sev * 6 : undefined;
}

export function takeEnvelope(sim: Sim, caseId: string): Said {
  const s = sim.state;
  const c = s.courtCases?.find((x) => x.id === caseId);
  const weeks = c && envelopeFor(sim, c);
  if (!c || !weeks || c.judgeId) return no('Nobody is offering.');
  if (!ruleCase(sim, caseId, 'not_guilty').outcome?.ok) return no('That case is not yours to decide.');
  const law = s.law!;
  addMoney(sim, weeksMoney(sim, weeks));
  law.bribeExposure = clamp(law.bribeExposure + 35, 0, 100);
  law.ethics = clamp(law.ethics - 25, 0, 100);
  const accused = alive(s, c.defendantIds[0]);
  if (accused) accused.favour = clamp(accused.favour + 5, 0, 20);
  return yes(`Not guilty, you say, and somebody at the back starts crying. The envelope holds ${formatMoney(weeksMoney(sim, weeks), { date: s.day })}. You count it with the curtains drawn.`);
}

/** People convicted here in the last three years whom a senior judge could look at again. */
export function appealList(sim: Sim): CourtCase[] {
  const s = sim.state;
  const law = lawView(s);
  if (!law || stepOf(law) < 8) return [];
  return (s.courtCases ?? []).filter((c) => (c.verdict === 'guilty') && c.judgeId !== s.player.id && !/On appeal/.test(c.ruling ?? '') && s.day - c.filedDay < YEAR * 3 && alive(s, c.defendantIds[0])).slice(-3).reverse();
}

export function decideAppeal(sim: Sim, caseId: string, free: boolean): Said {
  const s = sim.state;
  const c = appealList(sim).find((x) => x.id === caseId);
  if (!c) return no('That appeal is over.');
  const law = s.law!;
  const accused = alive(s, c.defendantIds[0])!;
  const incident = incidentOf(s, c);
  const thin = incident ? evidenceStrength(incident) < 70 : true;
  c.ruling = `${c.ruling ?? ''} On appeal: ${free ? 'freed' : 'conviction stands'}.`.trim();
  law.reputation = clamp(law.reputation + (free === thin ? 3 : -4), 0, 100);
  if (!free) { accused.grudge = clamp(accused.grudge + 2, 0, 20); return yes(`The conviction stands. ${accused.firstName} is taken down again, and looks at you the whole way.`); }
  c.verdict = 'not_guilty';
  if (c.justiceCaseId) setCaseStatus(sim, c.justiceCaseId, 'acquitted');
  accused.favour = clamp(accused.favour + 6, 0, 20);
  accused.relationship = clamp(accused.relationship + 40, -100, 100);
  log(sim, { kind: 'milestone', title: `Freed ${fullName(accused)}`, text: 'A conviction undone, by you, on a Thursday.', significance: 3, eventId: 'law_appeal', npcIds: [accused.id] });
  return yes(`${fullName(accused)} walks out through the front door. ${thin ? 'The evidence was never good enough, and now it is written down that it was not.' : 'The police say nothing, loudly. The evidence had looked good to them.'}`);
}

// ---------------------------------------------------------------------------------------------------------------------

export function lawPowersMonthly(sim: Sim): void {
  const s = sim.state;
  const law = s.law;
  if (!law?.active) return;
  if (law.own) {
    // The rent is the same every month. The clients are not.
    const weeks = 0.4 + (law.reputation - 45) * 0.32 + stepOf(law) * 0.5 + (sim.rng.legal.next() - 0.5) * 5;
    const made = weeksMoney(sim, Math.round(weeks * 100) / 100);
    addMoney(sim, made);
    law.own.last = made;
    if (made.units < 0n && s.player.money.units < 0n) {
      delete law.own;
      law.firm = 'Marlow, Finch & Pell';
      notice(sim, 'Your firm has closed', 'The rent was due and there was nothing to pay it with. Somebody else has the office by the end of the week.', 'bad');
    }
  }
  if (law.pupilId) {
    if (!alive(s, law.pupilId)) delete law.pupilId;
    else addMoney(sim, neg(weeksMoney(sim, 0.8)));
  }
  if (law.retained) {
    addMoney(sim, weeksMoney(sim, 1.5));
    law.bribeExposure = clamp(law.bribeExposure + 2, 0, 100);
  }
}
