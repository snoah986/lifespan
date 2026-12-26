/**
 * Illness that runs in families: what has been said about it, what a doctor can do with that in this year and country,
 * and what a person may decide to know. Who has what is settled in npc/heredity.ts; this shows only what the player
 * could have been told, and never says how likely anything is.
 */
import { YEAR, pace, tooSoon } from '../../engine/pace';
import { yearOfDay } from '../../engine/calendar';
import { ageOf, clamp, isAlive, playerAge, type Sim } from '../../engine/sim';
import type { Card, CardChoice, Npc } from '../../engine/state';
import { SERIOUS, affected, carries, kinView, illOfCause, knownIlls, learn, near, parentsOf, personOf, relatives, sayable, settleKin, tellFamily, type Ill, type KinState, type Relative, type Test } from '../../npc/heredity';
import { byRegion, type Region } from '../../world/countries';
import { ailmentById, ailmentFor, findAilment, share, takeOffer, treatmentOffers } from '../doctor';
import { ILL_WORD, deathSaid, illLine, illWord, kinLine, list } from './kinWords';
import { adult, bond, cap, charge, deal, family, feel, he, him, his, knack, note, ordOf, partner, pick, price, rngOf, short, show, yearNow, type Chapter, type Deed } from './kit';
import { startStory } from './talk';

// ---------------------------------------------------------------------------------------------------------------------
// When each thing existed

/** Tablets for cholesterol: lovastatin in America in September 1987, simvastatin in Europe over the next few years. */
const statins = (sim: Sim): number => byRegion(sim.state.region, { us: 1988, uk: 1989, de: 1990 });
/** Huntington's by a direct test since 1993. BRCA from 1996 in America and a year or so later here; bowel genes about then. */
const TESTS: Record<Test, { from: (sim: Sim) => number; name: string; cost: Record<Region, number> }> = {
  hd: { from: () => 1994, name: 'Huntington’s', cost: { uk: 0, us: 1, de: 0 } },
  brca: { from: (sim) => byRegion(sim.state.region, { us: 1997, uk: 1998, de: 1998 }), name: 'the breast cancer genes', cost: { uk: 0, us: 5, de: 0 } },
  lynch: { from: () => 1998, name: 'the bowel cancer genes', cost: { uk: 0, us: 4, de: 0 } },
  cf: { from: () => 1991, name: 'cystic fibrosis', cost: { uk: 0, us: 0.4, de: 0.2 } },
};
const breastScreening = (sim: Sim): { from: number; at: number; to: number } => byRegion(sim.state.region, { uk: { from: 1990, at: 50, to: 70 }, us: { from: 1985, at: 50, to: 74 }, de: { from: 2006, at: 50, to: 69 } });
const bowelScreening = (sim: Sim): { from: number; at: number; to: number } => byRegion(sim.state.region, { uk: { from: 2008, at: 60, to: 74 }, us: { from: 1997, at: 50, to: 75 }, de: { from: 1977, at: 50, to: 75 } });
/** Looking at an embryo before there is anybody. Allowed in Germany by law since 2011, and done there some years later. */
const embryoTest = (sim: Sim): { from: number; weeks: number } => byRegion(sim.state.region, { uk: { from: 1994, weeks: 5 }, us: { from: 1994, weeks: 18 }, de: { from: 2014, weeks: 14 } });

// ---------------------------------------------------------------------------------------------------------------------
// What the family has

/** Relatives known to have had a thing, nearest first. */
const withIll = (sim: Sim, k: KinState, ...cs: Ill[]): Relative[] => relatives(sim.state, k).filter((r) => r.steps <= 3 && knownIlls(sim.state, k, r.id).some((c) => cs.includes(c)));
/** Somebody had it younger than people do. */
const young = (sim: Sim, k: KinState, rows: Relative[], ...cs: Ill[]): boolean => rows.some((r) => cs.some((c) => { const il = k.people[r.id]!.ill[c]; const p = personOf(sim.state, k, r.id); return il && p && ageOf(p as Npc, il.since) < 50; }));
const lower = (t: string): string => t.replace(/^Your /, 'your ');

/** Whether a clinic would test this family, by what it has been told. */
function wouldTest(sim: Sim, k: KinState, t: Test): boolean {
  if (yearNow(sim) < TESTS[t].from(sim) || k.own.tests[t]) return false;
  if (k.own.history === undefined && t !== 'cf') return false;
  if (t === 'hd') return withIll(sim, k, 'huntington').some((r) => r.steps <= 2) || relatives(sim.state, k).some((r) => r.steps === 1 && (k.known[r.id] ?? []).includes('gene') && k.people[r.id]?.tested?.includes('hd'));
  if (t === 'brca') { const rows = withIll(sim, k, 'breast', 'ovary'); return rows.length >= 2 || young(sim, k, rows, 'breast') || withIll(sim, k, 'ovary').length > 0; }
  if (t === 'lynch') { const rows = withIll(sim, k, 'bowel'); return rows.length >= 2 || young(sim, k, rows, 'bowel'); }
  return withIll(sim, k, 'cystic').length > 0;
}
/** Whether two people could have a child, for the questions that come before one. */
const couple = (sim: Sim): Npc | undefined => {
  const mate = partner(sim);
  if (!mate || mate.sex === sim.state.player.sex || !adult(sim)) return undefined;
  return ageOf(sim.state.player.sex === 'female' ? sim.state.player : mate, sim.state.day) < 45 ? mate : undefined;
};

const PATTERN: readonly Ill[] = ['huntington', 'cystic', 'ovary', 'breast', 'bowel', 'heart', 'dementia', 'diabetes', 'glaucoma', 'depression', 'pressure'];
/** What a doctor would want to hear. Everybody has a relative with blood pressure. */
const TELLING: readonly Ill[] = PATTERN.filter((c) => c !== 'pressure');
/** What it adds up to, said the way a sensible person would say it. */
function adding(sim: Sim, k: KinState): string[] {
  const out: string[] = [];
  const written = (k.own.history ?? 0) >= heard(sim, k);
  // An opened envelope has already said more than one relative can.
  const said = new Set<Ill>(([['hd', ['huntington']], ['brca', ['breast', 'ovary']], ['lynch', ['bowel']]] as [Test, Ill[]][]).flatMap(([test, ills]) => (k.own.tests[test]?.answer === undefined ? [] : ills)));
  for (const c of TELLING) {
    const rows = withIll(sim, k, c).filter((r) => r.side || r.steps === 1);
    if (!rows.length || out.length >= 2 || (rows.length === 1 && said.has(c))) continue;
    const word = cap(ILL_WORD(c, sim));
    if (c === 'huntington') out.push(`${word} is handed on from a parent, or it is not. Nobody can tell by looking, and nobody should try.`);
    else if (c === 'cystic') out.push(`${word} comes from two people who never knew they carried it.`);
    else if (rows.length >= 2) out.push(`${word} turns up more than once: ${list(rows.slice(0, 3).map((r) => lower(r.who)))}. ${written ? 'The doctor has it written down.' : 'It is worth saying to a doctor.'}`);
    else { const p = personOf(sim.state, k, rows[0]!.id); out.push(`${word}: ${lower(rows[0]!.who)} ${p?.deathDay === undefined || p.deathDay > sim.state.day ? 'has' : 'had'} it. It may be nothing.`); }
  }
  return out;
}

const answered = (sim: Sim, k: KinState): string[] => (Object.entries(k.own.tests) as [Test, NonNullable<KinState['own']['tests'][Test]>][]).flatMap(([t, x]) => {
  if (x.torn) return [`You had the test for ${TESTS[t].name}, and tore up the answer.`];
  if (x.answer === undefined) return [x.came !== undefined ? `There is an envelope in the drawer. It is the answer about ${TESTS[t].name}, and it is not open.` : `You are waiting for the answer about ${TESTS[t].name}.`];
  if (t === 'cf') return [x.answer ? 'You carry one copy of the cystic fibrosis gene. It does nothing to you.' : 'You do not carry cystic fibrosis.'];
  if (!x.answer) return [`The test for ${TESTS[t].name} said no.`];
  return [t === 'hd' ? 'The test for Huntington’s said yes. It did not say when.' : `The test said yes: you carry one of ${TESTS[t].name}. ${knownIlls(sim.state, k, sim.state.player.id).some((c) => (t === 'brca' ? c === 'breast' || c === 'ovary' : c === 'bowel')) ? 'It explains some things.' : 'It is not the same as having it.'}${k.own.surgery !== undefined && t === 'brca' ? ' You have had the operation.' : ' They see you every year.'}`];
});

function rowsOf(sim: Sim, k: KinState): NonNullable<import('./kit').Topic['rows']> {
  const s = sim.state;
  const row = (id: string, who: string) => ({ ...(s.npcs[id] ? { id } : {}), who, name: s.npcs[id] ? `${s.npcs[id]!.firstName} ${s.npcs[id]!.surname}` : k.people[s.player.id]!.parents.includes(id) && id.startsWith('v:') && !k.known[id] ? '' : personOf(s, k, id)?.firstName ?? '', text: kinLine(s, k, id) });
  const all = relatives(s, k).filter((r) => r.steps === 1 && r.side ? true : r.side || knownIlls(s, k, r.id).length || (k.known[r.id] ?? []).length);
  const shown = all.filter((r) => (r.steps <= 2 && r.side && !/sister|brother/.test(r.who)) || knownIlls(s, k, r.id).length || (k.known[r.id] ?? []).length);
  const own = k.people[s.player.id]!;
  const mine = knownIlls(s, k, s.player.id);
  const you = [illLine(s, k, s.player.id, mine), mine.some((c) => own.ill[c]!.treated === undefined && ailmentFor(c)?.how === 'tablets') ? 'Nothing is being done about it.' : '', affected(own.g, 'cb', s.player.sex) && playerAge(sim) >= 8 ? 'You cannot tell some reds from some greens.' : ''].filter(Boolean).join(' ');
  const mate = partner(sim) ?? undefined;
  const theirs = mate ? [mate.id, ...parentsOf(s, k, mate.id)].filter((id) => knownIlls(s, k, id).length || (k.known[id] ?? []).length) : [];
  return [
    ...(you ? [{ who: 'You', name: '', text: you }] : []),
    ...shown.slice(0, 14).map((r) => row(r.id, r.who)),
    ...theirs.map((id) => row(id, id === mate!.id ? `Your ${mate!.bond === 'spouse' ? (mate!.sex === 'female' ? 'wife' : 'husband') : 'partner'}` : `${mate!.firstName}’s ${personOf(s, k, id)?.sex === 'female' ? 'mother' : 'father'}`)),
  ];
}

const unhelped = (sim: Sim, k: KinState): Ill[] => { const ill = k.people[sim.state.player.id]!.ill; return knownIlls(sim.state, k, sim.state.player.id).filter((c) => { const how = ailmentFor(c)?.how; return ill[c]!.treated === undefined && how && how !== 'none' && how !== 'stop'; }); };
/** The older ones, who were there. */
const elders = (sim: Sim): Npc[] => [...family(sim, 'mother', 'father', 'grandparent').filter((n) => ageOf(n, sim.state.day) >= 35), ...(adult(sim) && partner(sim) ? [partner(sim)!] : [])];

function deedsOf(sim: Sim, k: KinState): Deed[] {
  const s = sim.state;
  const y = yearNow(sim);
  const own = k.own;
  const out: Deed[] = [];
  const pending = s.care?.found ? 'Decide about what the doctor found first.' : undefined;
  for (const [t, x] of Object.entries(own.tests) as [Test, NonNullable<typeof own.tests[Test]>][]) if (x.came !== undefined && x.answer === undefined && !x.torn) {
    out.push({ id: `kin:open:${t}`, label: 'Open the envelope', hint: 'It will still say the same thing next year.', primary: true }, { id: `kin:tear:${t}`, label: 'Tear it up', hint: 'You are allowed not to know.' });
  }
  if (playerAge(sim) >= 12) for (const n of elders(sim).filter((x) => !own.asked.includes(`said:${x.id}`)).slice(0, 4)) out.push({ id: `kin:ask:${n.id}`, label: n.relation ? `Ask ${n.firstName} what people died of` : `Ask ${n.firstName} what runs in ${his(n)} family`, hint: n.relation ? 'Bring biscuits. It is a long list, and it wanders.' : 'It matters if there are children.', reason: tooSoon(sim, `kin_ask:${n.id}`, 300) });
  if (!adult(sim)) return out;
  for (const c of unhelped(sim, k)) out.push({ id: `kin:see:${c}`, label: `See the doctor about the ${ILL_WORD(c, sim)}`, hint: 'You know. You have not done anything about it.', reason: pending, primary: true });
  const told = heard(sim, k);
  if (told > (own.history ?? 0)) out.push({ id: 'kin:doctor:', label: 'Tell the doctor what runs in the family', hint: `They write it down, and look at you slightly differently.${share(sim) ? ` ${price(sim, 0.15 * share(sim))}.` : ''}`, reason: share(sim) ? short(sim, 0.15 * share(sim)) : undefined });
  if (y >= 1950 && (own.advised.length || playerAge(sim) >= 40)) out.push({ id: 'kin:check:', label: 'Have a check-up', hint: `${y < 1975 ? 'Blood pressure, a sample in a bottle, and your eyes.' : 'Blood pressure, blood sugar, your eyes, and whatever the family makes them want to look at.'}${share(sim) ? ` ${price(sim, 0.4 * share(sim))}.` : ''}`, reason: pending ?? tooSoon(sim, 'kin_check', YEAR) ?? (share(sim) ? short(sim, 0.4 * share(sim)) : undefined) });
  if (own.guard !== undefined) out.push({ id: 'kin:unguard:', label: 'Stop the cholesterol tablets', hint: 'You feel exactly the same with them as without. That is the trouble with them.' });
  else if (y >= statins(sim) && playerAge(sim) >= 30 && (own.high || own.advised.includes('heart'))) out.push({ id: 'kin:guard:', label: 'Take a tablet for cholesterol', hint: 'Every night, for good, against something that has not happened.' });
  for (const t of ['hd', 'brca', 'lynch', 'cf'] as const) if (wouldTest(sim, k, t)) {
    const n = TESTS[t].cost[s.region] * (t === 'brca' && y >= 2014 ? 0.2 : 1);
    out.push({ id: `kin:test:${t}`, label: `Be tested for ${TESTS[t].name}`, hint: `${t === 'hd' ? 'There is no cure, and they make you talk to somebody twice first. You do not have to know.' : t === 'cf' ? 'To see if you carry it. You would never have noticed.' : 'A yes is not an illness. It is a reason to be looked at.'}${n ? ` ${price(sim, n)}.` : ''}`, reason: n ? short(sim, n) : undefined });
  }
  if (own.tests.brca?.answer && s.player.sex === 'female' && own.surgery === undefined) { const n = 16 * share(sim); out.push({ id: 'kin:surgery:', label: 'Have the operation before there is anything there', hint: `Some people do, and some have the scans instead, and both sleep better.${n ? ` ${price(sim, n)}.` : ''}`, reason: (n ? short(sim, n) : undefined) ?? ((s.care?.awayUntil ?? 0) > s.day ? 'Not while you are still getting over the last thing.' : undefined) }); }
  const mate = couple(sim);
  if (mate && y >= TESTS.cf.from(sim) && !own.couple && !s.partner?.expecting && [...relatives(s, k).map((r) => r.id), mate.id, ...parentsOf(s, k, mate.id)].some((id) => knownIlls(s, k, id).includes('cystic') || (k.known[id] ?? []).includes('gene') && k.people[id]?.tested?.includes('cf'))) out.push({ id: `kin:couple:${mate.id}`, label: `You and ${mate.firstName} could both be tested`, hint: 'Before there are any children, or not at all. People do either.' });
  const e = embryoTest(sim);
  if (mate && y >= e.from && !own.careful && (own.couple?.both && own.couple.npcId === mate.id || own.tests.hd?.answer)) out.push({ id: 'kin:careful:', label: 'Ask the clinic about having a child who would not have it', hint: `It is slower, and a good deal less romantic. Plenty of people decide against it, for good reasons. ${price(sim, e.weeks)}.`, reason: short(sim, e.weeks) });
  const say = sayable(s, k).length;
  const sibs = family(sim, 'sibling').filter((n) => ageOf(n, s.day) >= 16);
  const kids = family(sim, 'child').filter((n) => ageOf(n, s.day) >= 12);
  if (say > (own.toldSiblings ?? 0) && sibs.length) out.push({ id: 'kin:tell:sibling', label: `Tell ${list(sibs.slice(0, 3).map((n) => n.firstName))}`, hint: 'It is theirs as much as yours. They may not want it.' });
  if (say > (own.toldChildren ?? 0) && kids.length) out.push({ id: 'kin:tell:child', label: 'Tell your children', hint: 'What you know, in words they can carry. They will be looked after better for it.' });
  return out;
}
/** How many things there are to tell a doctor. */
const heard = (sim: Sim, k: KinState): number => relatives(sim.state, k).filter((r) => r.steps <= 2).reduce((n, r) => n + knownIlls(sim.state, k, r.id).filter((c) => TELLING.includes(c)).length + ((k.known[r.id] ?? []).includes('gene') ? 1 : 0), 0);

// ---------------------------------------------------------------------------------------------------------------------
// Asking

function ask(sim: Sim, k: KinState, n: Npc): string {
  const s = sim.state;
  const rng = rngOf(sim, `kin:ask:${n.id}`);
  bond(sim, n.id, { liking: 3 });
  const open = rng.chance(clamp(0.62 + n.relationship / 260 + knack(sim, 'empathy') * 0.12, 0.2, 0.97));
  // Their own parents, the person they had children with, and that person's parents: whoever they buried.
  const kids = Object.keys(k.people).filter((id) => k.people[id]!.parents.includes(n.id));
  const others = kids.flatMap((id) => k.people[id]!.parents).filter((id) => id !== n.id && id !== s.player.id);
  const theirs = [...new Set([...parentsOf(s, k, n.id), ...(n.relation ? others : []), ...(n.relation ? others.flatMap((id) => parentsOf(s, k, id)) : [])])];
  const rel = new Map(relatives(s, k).map((r) => [r.id, r.who]));
  const called = (id: string): string => (rel.get(id) ? lower(rel.get(id)!) : `${his(n)} ${personOf(s, k, id)?.sex === 'female' ? 'mother' : 'father'}`);
  const story = theirs.filter((id) => id.startsWith('v:') && !(k.known[id] ?? []).includes('story'));
  if (story.length && open) {
    const id = story[0]!;
    const p = personOf(s, k, id)!;
    learn(k, id, 'story');
    // What they had, as well as what took them; the word nobody used stays unused, or nearly.
    const quiet = SERIOUS.find((c) => k.people[id]!.ill[c]?.hush && k.people[id]!.ill[c]!.since <= s.day);
    if (quiet && rng.chance(0.35)) learn(k, id, quiet);
    for (const c of Object.keys(k.people[id]!.ill) as Ill[]) if (!k.people[id]!.ill[c]!.hush && k.people[id]!.ill[c]!.since <= s.day) learn(k, id, c);
    const lives = p.deathDay === undefined || p.deathDay > s.day;
    const had = illLine(s, k, id, (k.known[id] ?? []).filter((c): c is Ill => c !== 'story' && c !== 'gene' && c !== illOfCause(lives ? undefined : p.deathCause)));
    // A parent who was never there is a name first.
    if (k.people[s.player.id]!.parents.includes(id)) return `“${p.firstName},” says ${n.firstName}, and it is the first time you have heard your ${p.sex === 'female' ? 'mother' : 'father'}’s name. ${had || 'There was nothing wrong with '.concat(p.sex === 'female' ? 'her' : 'him', ' that a doctor could have found.')} ${lives ? 'That is all there is, and it is more than there was.' : `${p.sex === 'female' ? 'She' : 'He'} died ${deathSaid(s, k, id)}.`}`;
    const what = lives ? `${cap(called(id))}, ${p.firstName}, is still going, and would be furious to be asked about in the past tense.${had ? ` ${had}` : ' Never a day ill, to hear it told.'}` : `${cap(called(id))}, ${p.firstName}, died ${deathSaid(s, k, id)}.${had ? ` ${had}` : ''}`;
    const tail = quiet && !(k.known[id] ?? []).includes(quiet) ? ` ${n.firstName} says that last part to the window.` : lives ? '' : rng.pick([` ${n.firstName} remembers the hat.`, ` It was raining, says ${n.firstName}, who was there.`, '']);
    return `${what}${tail}`;
  }
  const own = SERIOUS.find((c) => k.people[n.id]?.ill[c]?.hush && k.people[n.id]!.ill[c]!.since <= s.day && !(k.known[n.id] ?? []).includes(c));
  if (own && open && rng.chance(0.4)) {
    learn(k, n.id, own);
    feel(sim, { stress: 4 });
    return `${n.firstName} gets as far as an aunt, and stops. “I have it too,” ${he(n)} says. It is ${ILL_WORD(own, sim)}. ${cap(he(n))} had been waiting for somebody to ask the right question by accident.`;
  }
  if (!open || story.length || own) return `${n.firstName} says people just died, in those days, and offers you a biscuit. It is not an answer, but it is a good biscuit.`;
  k.own.asked.push(`said:${n.id}`);
  return `${n.firstName} goes through them all again, in a different order. Nobody new has died.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// The doctor, and looking

function tellDoctor(sim: Sim, k: KinState): string {
  const own = k.own;
  if (share(sim)) charge(sim, 0.15 * share(sim));
  own.history = heard(sim, k);
  const y = yearNow(sim);
  own.advised = [...new Set([...own.advised, ...PATTERN.filter((c) => withIll(sim, k, c).some((r) => r.steps <= 2))])];
  const says: string[] = [];
  if (withIll(sim, k, 'huntington').length) says.push(y >= TESTS.hd.from(sim) ? '“There is a test,” says the doctor, “and I am not going to recommend it, and I am not going to advise against it.”' : '“There is nothing I can test for, and nothing I could do,” says the doctor. “I would tell you to live as you were going to.”');
  if (wouldTest(sim, k, 'brca') || wouldTest(sim, k, 'lynch')) says.push('There is a clinic for families like this now. They draw it as a tree, with circles and squares.');
  if (own.advised.includes('heart')) says.push(y >= statins(sim) && playerAge(sim) >= 30 ? 'There is a tablet for families with bad hearts, if you want it.' : y >= 1960 ? 'The doctor says to walk more, and to go easy on the butter, and is eating a biscuit.' : 'The doctor says some families are like that.');
  if (own.advised.some((c) => ['bowel', 'glaucoma', 'diabetes', 'breast', 'pressure'].includes(c))) says.push(y >= 1950 ? 'You should come in once a year and be looked at.' : 'You should come back if anything changes.');
  return says.slice(0, 3).join(' ') || 'The doctor writes it down. “Bodies are mostly themselves,” the doctor says. “But it is useful to know.”';
}

/** What a check-up can see in this year. An ovary hides from all of them, and still does. */
const canSee = (sim: Sim, c: Ill): boolean => {
  const y = yearNow(sim); const a = playerAge(sim); const k = settleKin(sim); const own = k.own;
  switch (c) {
    case 'pressure': case 'diabetes': case 'glaucoma': return true;
    case 'heart': return y >= 1960;
    case 'breast': return y >= 1980 && (a >= 40 || own.advised.includes('breast'));
    case 'bowel': return y >= 1980 && (a >= 50 || own.advised.includes('bowel'));
    default: return false;
  }
};
function look(sim: Sim, k: KinState, only?: readonly Ill[]): Ill | undefined {
  const mine = k.people[sim.state.player.id]!;
  const rng = rngOf(sim, 'kin:look');
  for (const c of only ?? (['breast', 'bowel', 'heart', 'diabetes', 'pressure', 'glaucoma'] as const)) {
    const il = mine.ill[c];
    if (!il || il.known !== undefined || !canSee(sim, c) || !rng.chance(0.86)) continue;
    // Found before it could be felt, unless it has been there for years.
    if (sim.state.day - il.since < 4 * YEAR) il.early = true;
    return c;
  }
  return undefined;
}
function checkUp(sim: Sim, k: KinState): string {
  const why = pace(sim, 'kin_check', YEAR);
  if (why) return why;
  if (share(sim)) charge(sim, 0.4 * share(sim));
  if (canSee(sim, 'bowel')) k.own.scoped = sim.state.day;
  const c = look(sim, k);
  const g = k.people[sim.state.player.id]!.g;
  const cholesterol = yearNow(sim) >= 1985 && (carries(g, 'fh') || g.poly.heart > 0.9);
  if (cholesterol) k.own.high = true;
  const more = cholesterol ? ' Your cholesterol is high, and it is not the butter. It is the kind you are born with.' : '';
  const a = c && ailmentFor(c);
  if (a) { findAilment(sim, a.id); feel(sim, { stress: 6 }); return `They find something, and are glad they looked. ${a.name(yearNow(sim))}: “${a.says}” It is with your doctor now.${more}`; }
  feel(sim, { stress: -3 });
  return `${rngOf(sim, 'kin:check').pick(['Nothing. You get a leaflet about nothing.', 'All of it is as it should be. The nurse has cold hands, and says so first.', 'Nothing to find this year. You buy yourself a bun.'])}${more}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// The envelope

const GENE: Record<Test, 'hd' | 'brca' | 'lynch' | 'cf'> = { hd: 'hd', brca: 'brca', lynch: 'lynch', cf: 'cf' };
function open(sim: Sim, k: KinState, t: Test): string {
  const x = k.own.tests[t];
  if (!x || x.torn) return 'There is nothing in the drawer.';
  const mine = k.people[sim.state.player.id]!;
  x.answer = carries(mine.g, GENE[t]);
  const y = yearNow(sim);
  if (!x.answer) {
    feel(sim, { stress: -14, happiness: t === 'cf' ? 3 : 8 });
    note(sim, 'It said no', `You had the test for ${TESTS[t].name}. It said no.`, { weight: t === 'cf' ? 2 : 4 });
    return t === 'hd' ? 'It says no. You read it four times, looking for the place where it changes its mind. Then you think of the others, and do not know whom to ring.' : `It says no. It does not say you will never be ill. It says you will not be ill of that, or not because of ${t === 'cf' ? 'your' : 'the'} family.`;
  }
  (mine.tested ??= []).push(t);
  if (t === 'cf') return 'It says you carry one copy. It has been there all your life, and has never done anything, and never will to you.';
  const c = ({ hd: 'huntington', brca: 'breast', lynch: 'bowel' } as const)[t];
  feel(sim, { stress: 18, happiness: t === 'hd' ? -18 : -8 });
  note(sim, 'It said yes', `You had the test for ${TESTS[t].name}. It said yes.`, { weight: 5 });
  // It is a secret from the moment it is read. Telling them is what stops it being one.
  ordOf(sim).secrets.push({ id: `secret_kin_${t}_${sim.state.player.id}`, kind: 'illness', holderId: sim.state.player.id, holder: sim.state.player.firstName, year: y, clues: 0, mine: true, aboutId: sim.state.player.id, cond: c, what: t === 'hd' ? 'yes, to Huntington’s' : `yes, to ${TESTS[t].name}` });
  return t === 'hd' ? 'It says yes. It does not say when. The kettle has boiled, and you stand there, and it clicks off, and nothing in the kitchen is any different.' : 'It says yes. It is not an illness. It is a letter that says to be careful, and gives a telephone number, and somebody answers it.';
}

// ---------------------------------------------------------------------------------------------------------------------
// News

type Tale = (n: Npc, sim: Sim) => string;
/** Families hear the same news more than once. They should not hear it in the same words. */
const AGAIN: Partial<Record<Ill, Tale>> = {
  heart: (n) => `It was in the night, and ${n.firstName} drove ${n.sex === 'female' ? 'herself' : 'himself'} there, and parked properly. It is ${his(n)} heart. ${cap(he(n))} rings you on Thursday, to tell you about Monday.`,
  breast: (n) => `“It is only small,” says ${n.firstName}, before you know what “it” is. It is breast cancer. ${cap(he(n))} has bought a new nightdress for the hospital, and shows you that instead.`,
  bowel: (n, sim) => `${n.firstName} asks you to sit down, and nobody in your family has ever asked anybody to sit down. It is ${ILL_WORD('bowel', sim)}. There is a plan, with dates on it, on the fridge, under the magnet from ${byRegion(sim.state.region, { uk: 'Whitby', us: 'Niagara', de: 'Rügen' })}.`,
  dementia: (n) => `${n.firstName} has been covering it well: lists, and jokes, and letting other people finish. The doctor asked what month it was. It is dementia, and ${n.firstName} says that at least now ${he(n)} has an excuse.`,
};
const TOLD: Partial<Record<Ill, Tale>> = {
  heart: (n) => `${n.firstName} went grey at the bus stop, and sat down on somebody’s shopping. It is ${his(n)} heart. ${cap(he(n))} is home, and cross, and has been told to walk slowly, which ${he(n)} has never done.`,
  breast: (n) => `${n.firstName} says it while drying a plate. They have found something. It is breast cancer, and ${he(n)} has a date for the hospital, and would you mind the plants.`,
  ovary: (n) => `${n.firstName} had put it down to age, and so had the doctor. It is ovarian cancer. ${cap(he(n))} says it once, very clearly, so as not to have to say it again.`,
  bowel: (n, sim) => `${n.firstName} says there has been a test, and then another test. It is ${ILL_WORD('bowel', sim)}. ${cap(he(n))} makes one joke about it, a bad one, and watches to see if you laugh.`,
  dementia: (n) => `${n.firstName} asked you the same thing three times on Sunday. Today there is a word for it. It is dementia, and ${n.firstName} was in the room when they said so, and has asked what they said.`,
  huntington: (n) => `${n.firstName} has been dropping things, and losing ${his(n)} temper with them. It is Huntington’s. There is a leaflet. The second page is about the children of the person who has it, and ${n.firstName} has folded it so that you will see.`,
};
function newsCard(sim: Sim, n: Npc, c: Ill): Card | undefined {
  const y = yearNow(sim);
  if (c === 'cystic') return deal(sim, 'kin:child', `About ${n.firstName}`, `${n.firstName} coughs, and does not grow. ${y >= 1953 ? 'A doctor asks what it is like to kiss the baby. It is like kissing somebody who has been in the sea. They do a test for salt.' : 'It takes three doctors, and the third one is very quiet.'} It is cystic fibrosis. You both carried it, and neither of you could have known. ${y < 1980 ? 'They do not talk about growing up.' : y < 2015 ? 'They talk about growing up, carefully.' : 'There are new medicines, they say, and they say it as if they still cannot quite believe it.'}`, [
    pick('learn', 'Learn how to do it', 'Clapping the chest, morning and night, every day there is.'), pick('ask', 'Ask what to hope for'), pick('hold', `Hold ${n.firstName}`, 'The rest can wait until the afternoon.'),
  ], { who: n.id });
  const heardIt = withIll(sim, settleKin(sim), c).filter((r) => r.id !== n.id).length > 0;
  const tale = (heardIt && AGAIN[c]) || TOLD[c];
  if (!tale) return undefined;
  if (!adult(sim)) return deal(sim, 'kin:young', `${n.firstName} is not well`, `The door is shut, and the voices behind it are being careful. ${cap(he(n))} is ill. It is not a cold. ${playerAge(sim) < 13 ? 'Everybody is being very nice to you, which is how you know.' : 'You look the word up at school, and wish the book had been shorter.'}`, [
    pick('ask', 'Ask what is wrong', 'Somebody will have to decide how to say it.'), pick('sit', `Go and sit with ${n.firstName}`, 'You do not have to talk.'), pick('help', 'Do the washing-up without being told'),
  ], { who: n.id });
  return deal(sim, 'kin:news', `${n.firstName} has something to tell you`, tale(n, sim), [
    pick('go', `Go with ${him(n)}`, 'To the hospital, with sandwiches, for as many days as it takes.'), pick('ask', 'Ask if it runs in the family', n.relation && n.relation !== 'child' ? 'Somebody has to.' : 'For the children’s sake.'), pick('ring', 'Say you will ring on Sunday'),
  ], { who: n.id });
}

const FELT: Partial<Record<Ill, { after: number; title: string; body: (sim: Sim) => string }>> = {
  heart: { after: 500, title: 'On the stairs', body: () => 'There are fourteen stairs, and there have always been fourteen. Today you stop on the ninth, and hold the rail, and read the wallpaper until it passes.' },
  breast: { after: 250, title: 'In the bath', body: () => 'You find it by accident. You look for it again, to be sure it is not there, and it is there.' },
  ovary: { after: 220, title: 'Nothing fits', body: () => 'You are full after three mouthfuls, and none of your waistbands agree with you. You have been blaming the bread.' },
  bowel: { after: 400, title: 'Not the curry', body: () => 'There is blood, and you have been telling yourself for six weeks that there is not.' },
  diabetes: { after: 1100, title: 'Thirsty', body: () => 'You get up four times in the night, and drink from the tap like a horse. You have lost weight, and people have been congratulating you.' },
  depression: { after: 150, title: 'Grey', body: () => 'It is not that you are sad. It is that somebody has turned the colour down, and you cannot remember when, and it is a great deal of work to have a bath.' },
  dementia: { after: 700, title: 'The word for it', body: () => 'You stand in front of the thing you boil water in, and it does not have a name. It comes back in the afternoon: kettle. You write it down, and then you write down where you wrote it.' },
  huntington: { after: 500, title: 'Dropping things', body: (sim) => `You drop a cup, and then another cup. Your foot taps when you have not asked it to. ${withIll(sim, settleKin(sim), 'huntington').length ? 'You have seen this before, in somebody else, and you know exactly where.' : 'You blame the cups.'}` },
};
/** The doctor has a name for it, and the same offers as in the surgery. */
function yours(sim: Sim, c: Ill, title: string, body: string): Card | undefined {
  const a = ailmentFor(c);
  if (!a || sim.state.care?.found) return undefined;
  findAilment(sim, a.id);
  const offers = treatmentOffers(sim);
  const choices: CardChoice[] = a.how === 'none'
    ? [pick('tell', 'Tell the family', 'They have noticed. They have been waiting for you.'), pick('keep', 'Keep it to yourself', 'For now. Until it shows.'), pick('ask', 'Ask what can be done', a.treatment(yearNow(sim)))]
    : offers.map((o) => pick(o.id, o.id === 'leave' ? 'Leave it' : o.label, o.reason ?? `${o.hint}${o.cost.units > 0n ? ` ${show(sim, o.cost)}.` : ''}`, o.reason ? { disabled: true } : {}));
  return deal(sim, 'kin:yours', title, `${body} ${SERIOUS.includes(c) ? 'The doctor sees you quickly, which is not a good sign.' : 'You go to the doctor, in the end.'} “${a.says}” It is ${ILL_WORD(c, sim)}.`, choices);
}

function invitation(sim: Sim, k: KinState): Card | undefined {
  const y = yearNow(sim); const a = playerAge(sim);
  for (const [c, p] of [['breast', breastScreening(sim)], ['bowel', bowelScreening(sim)]] as const) {
    if (k.own.asked.includes(c) || (c === 'breast' && sim.state.player.sex !== 'female') || y < p.from || a < p.at || a > p.to - 4) continue;
    if (tooSoon(sim, 'kin_invite', 1000)) return undefined;
    pace(sim, 'kin_invite', 1000);
    k.own.asked.push(c);
    return deal(sim, 'kin:invite', c === 'breast' ? 'An invitation' : 'A parcel you did not order', c === 'breast' ? `A letter asks you to come and be looked at, every couple of years from now on. ${byRegion(sim.state.region, { uk: 'It is in a van, in a supermarket car park.', us: 'Your doctor has underlined the telephone number.', de: 'It gives a time, to the minute.' })} There is nothing wrong with you. That is the point of it.` : `${byRegion(sim.state.region, { uk: 'It is a small cardboard kit, with a stick, and instructions that somebody has clearly written several times.', us: 'Your doctor wants to look at your bowel, with a camera, while you are asleep.', de: 'Your doctor gives you a small folded card, a wooden stick and a frank explanation.' })} Everybody your age is asked. Nobody your age brings it up.`, [
      pick(`go_${c}`, 'Do it, and go on doing it', 'It is ten minutes you will not enjoy.'), pick(`no_${c}`, 'Put it behind the clock', 'With the other things.'),
    ]);
  }
  return undefined;
}

/** A thing the family hushed is a secret with a holder, and there are drawers. */
function hush(sim: Sim, k: KinState): void {
  const s = sim.state;
  const o = ordOf(sim);
  if (playerAge(sim) < 14) return;
  for (const r of relatives(s, k)) {
    if (!r.side || r.steps > 2 || k.own.asked.includes(`hush:${r.id}`)) continue;
    const rec = k.people[r.id]!;
    const c = SERIOUS.find((x) => x !== 'heart' && rec.ill[x]?.hush && s.day - rec.ill[x]!.since > 700 && !(k.known[r.id] ?? []).includes(x));
    if (!c) continue;
    k.own.asked.push(`hush:${r.id}`);
    const rng = rngOf(sim, `kin:hush:${rec.key}`);
    const n = s.npcs[r.id];
    if (n && isAlive(n)) {
      // Still alive and not saying: it is talked about, by somebody who means well.
      const near = [...family(sim, 'mother', 'father', 'sibling', 'grandparent')].filter((x) => x.id !== n.id && ageOf(x, s.day) >= 18);
      if (near.length && rng.chance(0.4)) startStory(sim, { kind: 'ill', aboutId: n.id, truth: true, first: [rng.pick(near).id], key: `ill:kin:${n.id}` });
    }
    if (!rng.chance(0.5) || o.secrets.some((x) => !x.mine && x.kind === 'illness')) continue;
    // Whoever kept it: the parent it came down through, or the other one.
    const holder = [r.side, ...parentsOf(s, k, s.player.id)].map((id) => s.npcs[id]).find((x) => x && x.id !== r.id);
    if (!holder) continue;
    o.secrets.push({ id: `secret_kin_${rec.key}`, kind: 'illness', holderId: holder.id, holder: holder.firstName, year: yearOfDay(rec.ill[c]!.since), clues: 0, aboutId: r.id, cond: c, who: `${lower(r.who)}${personOf(s, k, r.id) ? `, ${personOf(s, k, r.id)!.firstName}` : ''}`, what: c === 'depression' ? 'a hospital in the country, for nerves' : illWord(s, c) });
  }
}

export const kin: Chapter = {
  id: 'kin',
  topic(sim) {
    if (playerAge(sim) < 10) return undefined;
    const s = sim.state;
    const k = kinView(s);
    const me = k.people[s.player.id]!;
    const rows = rowsOf(sim, k);
    const lines: string[] = [];
    if (me.raisedBy && parentsOf(s, k, s.player.id) !== me.raisedBy && !me.parents.some((x) => !x.startsWith('v:'))) lines.push('You were adopted. What runs in the family that brought you up does not run in you, and nobody was given a paper about the other one.');
    if (adult(sim)) lines.push(...adding(sim, k), ...answered(sim, k), ...(k.own.guard !== undefined ? ['You take a tablet for your cholesterol, at night, with the radio on.'] : []), ...(k.own.screens.length ? ['You go when the letter says to go.'] : []));
    if (!lines.length) lines.push(rows.some((r) => !/^(Well|Gone|You have never)/.test(r.text)) ? 'Families have habits, and some of them are in the blood.' : 'Nobody has mentioned anything. Nobody has been asked.');
    const came = family(sim, 'child').filter((n) => k.people[n.id]?.raisedBy).map((n) => n.firstName);
    if (came.length) lines.push(`Nobody can say what runs in the family ${list(came)} ${came.length > 1 ? 'were' : 'was'} born to. There was one page about it, and it was mostly the weight at birth.`);
    return { id: 'kin', title: 'Family health', rows, lines, deeds: deedsOf(sim, k) };
  },
  act(sim, what, arg) {
    const s = sim.state;
    const k = settleKin(sim);
    const own = k.own;
    const t = arg as Test;
    switch (what) {
      case 'ask': { const n = s.npcs[arg]; return n ? pace(sim, `kin_ask:${arg}`, 300) ?? ask(sim, k, n) : ''; }
      case 'doctor': return tellDoctor(sim, k);
      case 'check': return checkUp(sim, k);
      case 'see': { const a = ailmentFor(arg as Ill); if (!a) return ''; findAilment(sim, a.id); return `You ring, and say the word out loud, and they find you a time. “${a.says}”`; }
      case 'guard': own.guard = s.day; return 'One at night. The leaflet is longer than the tablet has any right to.';
      case 'unguard': own.guard = undefined; return 'You put the packet at the back of the cupboard, behind the gravy.';
      case 'test': {
        if (own.tests[t]) return 'You have had it.';
        const n = TESTS[t].cost[s.region] * (t === 'brca' && yearNow(sim) >= 2014 ? 0.2 : 1);
        if (n) charge(sim, n);
        own.tests[t] = { due: s.day + (t === 'hd' ? 130 : t === 'cf' ? 25 : 80) };
        feel(sim, { stress: t === 'cf' ? 2 : 8 });
        return t === 'hd' ? 'You see a counsellor twice. She asks what you would do with a yes, and then what you would do with a no, and leaves you exactly the same silence after both.' : 'A small tube, with your name on it. They say it takes a while, and that you may change your mind at any time before the end of it.';
      }
      case 'open': return open(sim, k, t);
      case 'tear': { const x = own.tests[t]; if (x) x.torn = true; feel(sim, { stress: -6 }); return 'You tear it across, and across again, and put it in two different bins. Nobody can say you were not told that you could.'; }
      case 'surgery': {
        const n = 16 * share(sim);
        if (n) charge(sim, n);
        own.surgery = s.day;
        (s.care ??= { past: {} }).awayUntil = s.day + 42;
        feel(sim, { health: -4, happiness: -6, stress: -12 });
        note(sim, 'Before there was anything there', 'You had the operation that the family letter made you think about. You are home, and sore, and it is done.', { weight: 5 });
        return 'It is a long day, and then it is a sore month. One morning you notice that you have not been listening for it.';
      }
      case 'couple': {
        const mate = s.npcs[arg];
        if (!mate) return '';
        const mine = carries(k.people[s.player.id]!.g, 'cf'); const theirs = carries(k.people[mate.id]!.g, 'cf');
        own.couple = { npcId: mate.id, both: mine && theirs };
        own.tests.cf ??= { due: s.day, came: s.day, answer: mine };
        if (mine) (k.people[s.player.id]!.tested ??= []).push('cf');
        feel(sim, { stress: mine && theirs ? 10 : -4 });
        bond(sim, mate.id, { liking: 3 });
        return mine && theirs ? `You both carry it. A child of yours might have it, and most likely would not, and nobody can tell you which child you will have. The nurse says people do every possible thing with this news. ${mate.firstName} takes the leaflet, and your hand.` : mine || theirs ? `${mine ? 'You carry' : `${mate.firstName} carries`} it, and ${mine ? `${mate.firstName} does` : 'you do'} not. It takes two. You go for lunch.` : 'Neither of you carries it. You go for lunch.';
      }
      case 'careful': charge(sim, embryoTest(sim).weeks); own.careful = { since: s.day, loci: [...(own.couple?.both ? ['cf' as const] : []), ...(own.tests.hd?.answer ? ['hd' as const] : [])] }; feel(sim, { stress: 5 }); return 'They explain it with a diagram. There will be appointments. Nobody in the room says the word “perfect”, and you are grateful.';
      case 'tell': {
        const to = arg === 'child' ? 'child' : 'sibling';
        const c = sayable(s, k)[0];
        const told = tellFamily(sim, to);
        if (!told.length) return 'There is nobody there to tell.';
        const rng = rngOf(sim, `kin:tell:${to}`);
        const hard = rng.chance(0.3) ? rng.pick(told) : undefined;
        for (const n of told) bond(sim, n.id, n === hard ? { liking: -8 } : { liking: 6, favour: 2 });
        feel(sim, { stress: -8 });
        const word = c ? ILL_WORD(c, sim) : 'it';
        return `You tell ${list(told.slice(0, 4).map((n) => n.firstName))} about the ${word}. ${hard ? `${hard.firstName} says ${he(hard)} would rather not have known, and leaves early, and rings the next day.` : to === 'child' ? 'They ask better questions than you did.' : 'There is a silence, and then somebody says they had wondered.'} They will be looked at sooner than you were.`;
      }
      default: return '';
    }
  },
  month(sim) {
    const s = sim.state;
    const k = settleKin(sim);
    const own = k.own;
    const me = k.people[s.player.id]!;
    hush(sim, k);
    // Living with it, before anybody has done anything about it.
    const low = me.ill.depression;
    if (low && low.treated === undefined && s.day - low.since < 3 * YEAR && playerAge(sim) >= 15) feel(sim, { happiness: -1 });
    if ((me.ill.huntington || me.ill.dementia) && ordOf(sim).months % 3 === 0) feel(sim, { health: -1 });
    if (own.guard !== undefined && share(sim)) charge(sim, 0.08 * share(sim));
    if (s.queue.some((c) => c.choices.length && !c.outcome)) return undefined;

    for (const t of Object.keys(own.tests) as Test[]) {
      const x = own.tests[t]!;
      if (x.came !== undefined || s.day < x.due) continue;
      x.came = s.day;
      return deal(sim, 'kin:envelope', 'The envelope', `It is the answer about ${TESTS[t].name}. It is thinner than you had expected. ${t === 'hd' ? 'The counsellor said to have somebody with you, and to have thought about the day after. You have it in your hand, by yourself, on a Tuesday.' : 'You put it on the table, and make tea, and look at it.'}`, [
        pick(`open_${t}`, 'Open it'), pick(`drawer_${t}`, 'Put it in the drawer', 'It will keep. That is one of the things about it.'), pick(`tear_${t}`, 'Tear it up', 'You are allowed not to know.'),
      ]);
    }
    if (adult(sim)) {
      // A yes, or the letters: somebody looks every year or two, without being asked.
      const every = own.tests.brca?.answer || own.tests.lynch?.answer ? YEAR : own.screens.length ? 2 * YEAR : 0;
      if (every && s.day - (own.lastLook ?? -1e6) >= every) {
        own.lastLook = s.day;
        const what: Ill[] = [...(own.screens.includes('breast') || own.tests.brca?.answer ? ['breast' as const] : []), ...(own.screens.includes('bowel') || own.tests.lynch?.answer ? ['bowel' as const] : [])];
        if (what.includes('bowel')) own.scoped = s.day;
        const c = look(sim, k, what);
        const card = c && yours(sim, c, 'They would like you to come back', 'You went because the letter said to go, and felt nothing, and still do.');
        if (card) return card;
      }
      for (const c of Object.keys(FELT) as Ill[]) {
        const il = me.ill[c]; const f = FELT[c]!;
        if (!il || il.known !== undefined || s.day - il.since < f.after || tooSoon(sim, 'kin_yours', 150)) continue;
        const card = yours(sim, c, f.title, f.body(sim));
        if (!card) continue;
        pace(sim, 'kin_yours', 150);
        feel(sim, { stress: 8, health: SERIOUS.includes(c) ? -5 : -2, happiness: c === 'depression' ? -8 : -3 });
        return card;
      }
      // Nobody feels these. They come up at an optician's, or a medical for something else.
      for (const c of ['pressure', 'glaucoma'] as const) {
        const il = me.ill[c];
        if (!il || il.known !== undefined || s.day - il.since < 6 * YEAR) continue;
        il.known = s.day;
        note(sim, cap(ILL_WORD(c, sim)), c === 'pressure' ? 'Somebody put a cuff on your arm, for a form about something else, and then did it again. It is high. You should see your doctor about it.' : 'The optician stops humming. You have lost some of the edges, and had not noticed. You should see your doctor about it.', { weight: 3 });
      }
    }
    for (const [i, x] of k.news.entries()) {
      const n = s.npcs[x.id];
      const il = k.people[x.id]?.ill[x.c];
      if (!n || !il || !isAlive(n) || playerAge(sim) < 6) { k.news.splice(i, 1); return undefined; }
      if (il.hush) { k.news.splice(i, 1); return undefined; }
      k.news.splice(i, 1);
      const old = ageOf(n, s.day) >= 78;
      const card = near(n) && playerAge(sim) >= 8 && (x.c === 'cystic' || (!old && !tooSoon(sim, 'kin_news', 1500))) ? newsCard(sim, n, x.c) : undefined;
      if (card) { pace(sim, 'kin_news', 1500); return card; }
      if (playerAge(sim) >= 12 && n.relation !== 'sibling') note(sim, `${n.firstName} is not so well`, `${n.firstName} has been told it is ${ILL_WORD(x.c, sim)}. ${SERIOUS.includes(x.c) ? `${cap(he(n))} says not to fuss.` : `${cap(he(n))} has a tablet for it, and a box with the days on.`}`, { weight: 2, people: [n.id] });
      return undefined;
    }
    return undefined;
  },
  chance(sim) {
    return adult(sim) && !tooSoon(sim, 'kin_yours', 400) ? invitation(sim, settleKin(sim)) : undefined;
  },
  answer(sim, what, choice, card) {
    const s = sim.state;
    const k = settleKin(sim);
    const n = card.roles.who ? s.npcs[card.roles.who] : undefined;
    const [verb = '', arg = ''] = choice.split('_');
    if (what === 'envelope') {
      if (verb === 'open') return { text: open(sim, k, arg as Test) };
      if (verb === 'tear') return { text: kin.act!(sim, 'tear', arg) };
      return { text: 'It goes in the drawer with the batteries. You will always know which drawer.' };
    }
    if (what === 'invite') {
      if (verb === 'go') { k.own.screens.push(arg as 'breast' | 'bowel'); return { text: 'It takes ten minutes. The letter afterwards has one sentence in it, and you read it standing up, in the hall.' }; }
      return { text: 'It goes behind the clock. In two years there will be another one, and the clock will lean a little further.' };
    }
    if (what === 'yours') {
      const c = s.care?.found && ailmentById(s.care.found.id)?.ill;
      const il = c && k.people[s.player.id]!.ill[c];
      if (verb === 'keep' || verb === 'tell') {
        if (s.care) s.care.found = undefined;
        if (verb === 'keep') {
          if (il) il.hush = true;
          if (c && family(sim, 'child').length) ordOf(sim).secrets.push({ id: `secret_kin_${c}_${s.player.id}`, kind: 'illness', holderId: s.player.id, holder: s.player.firstName, year: yearNow(sim), clues: 0, mine: true, aboutId: s.player.id, cond: c, what: ILL_WORD(c, sim) });
          return { text: 'You say it was a check-up. You are asked how it went, and you say it went.' };
        }
        k.own.toldSiblings = undefined;
        for (const x of ['child', 'sibling'] as const) for (const m of tellFamily(sim, x)) bond(sim, m.id, { liking: 6 });
        feel(sim, { stress: -8 });
        return { text: 'You tell them on a Sunday, after the plates. They had noticed. It is easier to be looked at once they are allowed to look.' };
      }
      return { text: verb === 'ask' ? takeOffer(sim, 'list') : takeOffer(sim, verb as 'list') };
    }
    if (!n) return { text: '' };
    const il = k.people[n.id]?.ill[(what === 'child' ? 'cystic' : SERIOUS.filter((c) => k.people[n.id]?.ill[c]).sort((a, b) => k.people[n.id]!.ill[b]!.since - k.people[n.id]!.ill[a]!.since)[0]) as Ill];
    if (what === 'child') {
      if (verb === 'learn') { if (il) il.treated = s.day; bond(sim, n.id, { liking: 10 }); feel(sim, { stress: 8 }); return { text: 'Twenty minutes, twice a day, hands cupped. You learn it on a doll. By the winter you can do it with the radio on, and so can everybody in the house.' }; }
      if (verb === 'ask') { feel(sim, { stress: 4 }); return { text: `“I will tell you what we know this year,” says the doctor, “and next year it will be better than that.” You write down “this year”.` }; }
      feel(sim, { happiness: 3 });
      return { text: `${n.firstName} smells of salt and milk. The afternoon comes anyway, and you go and learn how it is done.` };
    }
    if (what === 'young') {
      if (verb === 'sit') { bond(sim, n.id, { liking: 10 }); return { text: `${n.firstName} moves over. You watch something neither of you would have chosen, to the end.` }; }
      if (verb === 'ask') { feel(sim, { stress: 5 }); bond(sim, n.id, { liking: 4 }); return { text: `They tell you, in ordinary words, and tell you what will happen on Monday, and that it is nobody’s fault. It is worse than not knowing, and also better.` }; }
      feel(sim, { stress: 2 });
      return { text: 'Nobody says anything about the plates. Somebody puts a hand on your head, on the way past, and leaves it there a moment.' };
    }
    if (verb === 'go') { bond(sim, n.id, { liking: 12, favour: 5 }); feel(sim, { stress: 5 }); if (il) il.treated ??= s.day; return { text: `There is a machine that sells soup and coffee through the same pipe. You come to know it well. ${n.firstName} says you need not have come, every time, and looks at the door until you do.` }; }
    if (verb === 'ask') { feel(sim, { stress: 3 }); k.people[n.id]!.warned = true; return { text: `${n.firstName} had not thought of it, and then ${he(n)} had. It is written down now, in the list of who had what. It may be nothing. It is on your Health page, with the rest of the family.` }; }
    bond(sim, n.id, { liking: -3 });
    return { text: `“Sunday, then,” says ${n.firstName}. You do ring. It is about the weather, and then, at the end, for one minute, it is not.` };
  },
};

/** What somebody being looked after really has, for the people doing the looking after. */
export function ailing(sim: Sim, id: string): Ill | undefined {
  const ill = kinView(sim.state).people[id]?.ill;
  return ill && (['huntington', 'dementia', 'ovary', 'bowel', 'breast', 'heart'] as const).find((c) => ill[c] && ill[c]!.since <= sim.state.day && (c === 'huntington' || c === 'dementia' || c === 'heart' || sim.state.day - ill[c]!.since < 5 * YEAR));
}
