/**
 * What the family does not talk about. A secret has a holder, a year and clues; three clues and you know. What you
 * hide yourself goes on the same list, for whoever comes after you to find.
 */
import { YEAR, pace, tooSoon } from '../../engine/pace';
import { ageOf, createNpc, fullName, isAlive, newId, playerAge, type Sim } from '../../engine/sim';
import { adult, bond, charge, deal, family, feel, he, his, knack, note, ordOf, ordView, person, pick, price, rngOf, short, yearNow, yearly, type Chapter, type Deed } from './kit';
import { learn, settleKin, tellFamily, type Ill } from '../../npc/heredity';
import type { FamilySecret, SecretKind } from './types';

export const MINE: Partial<Record<SecretKind, string>> = {
  new_name: 'You were once somebody else.', adopted: 'One of your children is adopted, and has not been told.', cult: 'You gave some years to people in matching clothes.', bankrupt: 'You were bankrupt.', faked_claim: 'The bad back was not a bad back.', illness: 'You know what a letter from the clinic said, and have not told the children.',
};
const CLUES: Partial<Record<SecretKind, readonly string[]>> = {
  half_sibling: ['a photograph of a baby nobody can name, with a date that does not fit', 'a postal order counterfoil, the same small amount, every month for sixteen years', 'a birthday card, never sent, to “my other one”'],
  not_your_father: ['your parents’ wedding certificate, dated four months after you were born', 'a letter that says “he has your eyes” about somebody who is not in the family', 'a soldier in a photograph, with your chin'],
  prison: ['a gap in the photograph album, three summers long', 'a letter on lined paper with a number at the top', 'a cousin who says “since he came home” and then stops'],
  bigamy: ['a second wedding ring, engraved with a different name', 'a photograph of the same suit at a different wedding', 'a hotel bill for two, from a year when there was only one'],
  new_name: ['a passport with the right face and the wrong name', 'a letter that begins “I know I must not write”', 'a school photograph with somebody else’s name under a face you know'],
  adopted: ['a court paper with a birth date and a different surname', 'a tiny knitted hat in tissue, with a hospital label', 'an aunt who says “when we got you”, and turns red'],
  cult: ['a white robe in a dry-cleaning bag', 'a song everybody of that age pretends not to know', 'a photograph of forty people smiling in exactly the same way'],
  bankrupt: ['a court letter folded very small', 'a list of furniture with prices beside it', 'a man in a shop who looks at your surname for too long'],
  illness: ['a doctor’s letter, folded inside a hymn book', 'a photograph of a large house with a lawn, which was always called “the country”', 'a death certificate that does not agree with the story'],
  faked_claim: ['a neck brace, hardly worn', 'a photograph of your parent carrying a wardrobe', 'a cheque stub from an insurance company'],
};
const TRUTH: Record<SecretKind, (s: FamilySecret) => string> = {
  half_sibling: (s) => `${s.holder} had another child, in ${s.year}, before you. It was arranged that nobody would say so, and nobody did.`,
  not_your_father: () => 'The man who taught you to ride a bicycle is not your father. He knew. He taught you anyway.',
  prison: (s) => `${s.holder} was in prison in ${s.year}, for something that was in the papers. The family said it was work, a long way away.`,
  bigamy: (s) => `${s.holder} was married to two people at once, for the whole of ${s.year}, and by all accounts was very tired.`,
  new_name: (s) => `${s.holder} was born with a different name, and gave evidence against somebody, and was moved in the night. Everything before ${s.year} was made up in an office.`,
  adopted: () => 'You were adopted. There is a paper, and a date, and somebody else’s surname.',
  cult: (s) => `${s.holder} spent years with some people who believed a great deal. There is a song, and ${s.holder} still knows all of it.`,
  bankrupt: (s) => `${s.holder} went bankrupt in ${s.year}. The good furniture was bought back, one chair at a time, by an uncle.`,
  illness: (s) => (s.who ? `${s.who.replace(/^./, (c) => c.toUpperCase())}${s.who.includes(',') ? ',' : ''} did not have “a long illness”. It was ${s.what}. It was decided, in ${s.year}, that nobody would be told, and it was decided kindly.` : `${s.holder} had a letter from a clinic, and it said ${s.what}. It was opened in ${s.year}, and folded up again, and put where you would find it one day.`),
  faked_claim: (s) => `The money that started everything came from an accident in ${s.year} that did not happen.`,
};
const known = (sim: Sim) => ordView(sim.state).secrets.filter((s) => !s.mine && s.known);
const hidden = (sim: Sim) => ordView(sim.state).secrets.filter((s) => !s.mine && !s.known && s.clues < 3);

/** Another clue. The third one tells you. */
export function clue(sim: Sim, s: FamilySecret): string {
  const list = CLUES[s.kind] ?? [];
  const at = Math.min(s.clues, list.length - 1);
  s.clues++;
  if (s.clues < 3) return `You find ${list[at] ?? 'something that does not fit'}.`;
  return `You find ${list[at] ?? 'the last piece'}. ${reveal(sim, s)}`;
}
function reveal(sim: Sim, s: FamilySecret): string {
  s.known = true;
  s.clues = 3;
  if (s.aboutId && s.cond) { const k = settleKin(sim); learn(k, s.aboutId, s.cond as Ill); learn(k, s.aboutId, k.people[s.aboutId]?.tested ? 'gene' : 'story'); }
  const rng = rngOf(sim, `reveal:${s.id}`);
  const day = sim.state.day;
  if (s.kind === 'half_sibling' && !s.otherId) {
    const holder = s.holderId ? sim.state.npcs[s.holderId] : undefined;
    const n = createNpc(sim, rng, { birthDay: day - Math.round((yearNow(sim) - s.year) * 365.25) - rng.int(0, 200), bond: 'acquaintance', context: 'family', relationship: 5, occupation: rng.pick(['teacher', 'bus driver', 'nurse', 'baker', 'clerk']), ...(holder ? { parents: [holder] } : {}) });
    n.tier = 'background';
    s.otherId = n.id;
  }
  if (s.kind === 'not_your_father' && !s.otherId) { const n = person(sim, rng, { from: Math.min(88, playerAge(sim) + 20), to: Math.min(95, playerAge(sim) + 34), sex: 'male', context: 'family' }); s.otherId = n.id; }
  feel(sim, { stress: 10, happiness: s.kind === 'half_sibling' ? 2 : -5 });
  const text = TRUTH[s.kind](s);
  note(sim, 'What nobody said', text, { weight: 5, people: [s.holderId, s.otherId].filter((x): x is string => Boolean(x && sim.state.npcs[x])) });
  sim.state.queue.push(deal(sim, `secrets:known`, 'So that is what it was', `${text}${s.otherId ? ` There is a name: ${fullName(sim.state.npcs[s.otherId]!)}.` : ''}`, [
    ...(s.otherId ? [pick(`write_${s.id}`, `Write to ${sim.state.npcs[s.otherId]!.firstName}`, 'There is no telling what you will get back.')] : []),
    ...(s.holderId && sim.state.npcs[s.holderId] && isAlive(sim.state.npcs[s.holderId]!) ? [pick(`face_${s.id}`, `Ask ${s.holder} about it`, 'At the kitchen table, with the door shut.')] : []),
    pick(`keep_${s.id}`, 'Say nothing to anybody', 'It has kept this long.'),
  ], s.otherId ? { other: s.otherId } : {}));
  return text;
}

/** Some families have something. It is settled once, when you are old enough to notice a silence. */
function settleSecrets(sim: Sim): void {
  const o = ordOf(sim);
  if (o.secretsSet) return;
  o.secretsSet = true;
  const rng = rngOf(sim, 'secret');
  const mum = family(sim, 'mother')[0];
  const dad = family(sim, 'father')[0];
  const born = yearNow(sim) - playerAge(sim);
  if (!rng.chance(0.42)) return;
  const kind = rng.pick<SecretKind>(['half_sibling', 'half_sibling', 'half_sibling', 'not_your_father', 'prison', 'bigamy']);
  const holder = kind === 'not_your_father' ? mum : rng.pick([mum, dad]) ?? mum ?? dad;
  if (!holder || (kind === 'not_your_father' && !dad)) return;
  const adultYear = yearNow(sim) - ageOf(holder, sim.state.day) + 18;
  if (born - 2 < adultYear) return;
  o.secrets.push({ id: newId(sim, 'secret'), kind, holderId: holder.id, holder: holder.firstName, year: rng.int(adultYear, born - 1), clues: 0 });
}
const dnaOpen = (sim: Sim): boolean => yearNow(sim) >= 2007;

export const secrets: Chapter = {
  id: 'secrets',
  topic(sim) {
    const o = ordView(sim.state);
    if (playerAge(sim) < 14) return undefined;
    const have = known(sim);
    const mine = o.secrets.filter((s) => s.mine && !s.told);
    const some = hidden(sim).find((s) => s.clues > 0);
    const lines = [
      ...have.map((s) => TRUTH[s.kind](s)),
      ...(some ? [`Something does not add up about ${some.holder}. You have ${some.clues === 1 ? 'one thing' : 'two things'} in an envelope.`] : []),
      ...mine.map((s) => `Yours to tell, or not: ${MINE[s.kind] ?? ''}`),
    ];
    if (!lines.length) lines.push('Every family has a drawer that sticks.');
    const elders = family(sim, 'mother', 'father', 'grandparent').filter((n) => ageOf(n, sim.state.day) >= 40);
    const kids = family(sim, 'child').filter((n) => ageOf(n, sim.state.day) >= 12);
    const deeds: Deed[] = [
      { id: 'secrets:drawer:', label: 'Go through the old papers', hint: 'A wet Sunday, a biscuit tin.', reason: tooSoon(sim, 'secret_drawer', YEAR) },
      ...elders.slice(0, 2).map((n) => ({ id: `secrets:ask:${n.id}`, label: `Ask ${n.firstName} about the old days`, hint: 'And watch what gets left out.', reason: tooSoon(sim, `secret_ask:${n.id}`, 200) })),
      ...(dnaOpen(sim) && adult(sim) ? [{ id: 'secrets:dna:', label: 'Send off a DNA test', hint: `You spit in a tube. ${price(sim, 0.15)}. Some people wish they had not.`, reason: o.seen && sim.state.paced?.dna !== undefined ? 'You know what is in there now.' : short(sim, 0.15) }] : []),
      ...(kids.length ? mine.map((s) => ({ id: `secrets:tell:${s.id}`, label: `Tell your children: ${(MINE[s.kind] ?? '').replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())}`, hint: 'Better from you than from a drawer.' })) : []),
    ];
    return { id: 'secrets', title: 'What nobody talks about', lines, people: have.map((s) => s.otherId).filter((x): x is string => Boolean(x)), deeds };
  },
  act(sim, what, arg) {
    const o = ordOf(sim);
    settleSecrets(sim);
    const s = hidden(sim)[0];
    const rng = rngOf(sim, `secrets:${what}`);
    if (what === 'drawer') { if (pace(sim, 'secret_drawer', YEAR)) return 'You have been through it all.'; return s && rng.chance(0.6) ? clue(sim, s) : rng.pick(['Eleven instruction booklets, for things nobody has any more.', 'Your own school report, which you put back.', 'A great many photographs of the same dog, or of several dogs.']); }
    if (what === 'ask') {
      if (pace(sim, `secret_ask:${arg}`, 200)) return 'You asked, and got the story about the horse.';
      const n = sim.state.npcs[arg];
      if (!n) return '';
      bond(sim, n.id, { liking: 4 });
      if (s && rng.chance(0.3 + n.relationship / 250 + knack(sim, 'empathy') * 0.15)) return `${n.firstName} tells you the usual story, and this time it has a gap in it. ${clue(sim, s)}`;
      return `${n.firstName} tells you about the horse on the stairs. You have heard it. It has got bigger.`;
    }
    if (what === 'dna') {
      if (pace(sim, 'dna', YEAR * 200)) return 'You have done one.';
      charge(sim, 0.15);
      const found = o.secrets.find((x) => !x.mine && !x.known && ['half_sibling', 'not_your_father', 'adopted'].includes(x.kind));
      return found ? `Six weeks later, an email with a cheerful heading. ${reveal(sim, found)}` : 'Six weeks later, an email with a cheerful heading. You are two per cent Finnish. You tell everybody.';
    }
    if (what === 'tell') {
      const x = o.secrets.find((y) => y.id === arg);
      if (!x) return '';
      x.told = true;
      for (const k of family(sim, 'child')) bond(sim, k.id, { liking: rng.chance(0.75) ? 10 : -12 });
      if (x.kind === 'illness') tellFamily(sim, 'child');
      if (x.kind === 'adopted') for (const a of o.adopted) a.told = true;
      feel(sim, { stress: -10, happiness: 4 });
      return 'You tell them at the kitchen table. There is a silence, and then more questions than you had prepared for, and then somebody makes toast.';
    }
    return '';
  },
  month(sim) { if (playerAge(sim) >= 12) settleSecrets(sim); return undefined; },
  chance(sim) {
    const s = hidden(sim)[0];
    if (!s || playerAge(sim) < 15) return undefined;
    const rng = rngOf(sim, 'secret_found');
    if (!yearly(rng, 0.07)) return undefined;
    return deal(sim, 'secrets:envelope', 'An envelope', `It was behind a drawer, and has ${s.holder}’s writing on it. It is not addressed to you. It is not sealed very well either.`, [pick(`open_${s.id}`, 'Open it'), pick('ask', `Give it to ${s.holder}`, 'And watch.'), pick('back', 'Put it back', 'Some drawers stick for a reason.')], s.holderId && sim.state.npcs[s.holderId] ? { holder: s.holderId } : {});
  },
  answer(sim, what, choice) {
    const o = ordOf(sim);
    const at = choice.indexOf('_');
    const verb = at < 0 ? choice : choice.slice(0, at);
    const s = o.secrets.find((x) => x.id === choice.slice(at + 1));
    const rng = rngOf(sim, `secrets:${choice}`);
    if (what === 'envelope') {
      if (verb === 'open' && s) return { text: clue(sim, s) };
      if (verb === 'ask') { const h = hidden(sim)[0]; bond(sim, h?.holderId, { liking: 8 }); return { text: `${h?.holder ?? 'They'} takes it from you, says thank you, and does not open it. It is not in the house the next day.` }; }
      return { text: 'You put it back exactly as it was. You know it is there, now, whenever you are in that room.' };
    }
    const other = s?.otherId ? sim.state.npcs[s.otherId] : undefined;
    if (verb === 'write' && s && other) {
      if (rng.chance(0.65)) {
        if (s.kind === 'half_sibling') { other.relation = 'sibling'; other.bond = 'family'; }
        other.tier = 'active';
        bond(sim, other.id, { liking: rng.int(20, 45) });
        feel(sim, { happiness: 9 });
        note(sim, `You found ${other.firstName}`, `You met at a station. ${fullName(other)} was early too. You have the same way of standing.`, { weight: 5, people: [other.id] });
        return { text: `You meet at a station café. ${other.firstName} is early too, and has ordered the same thing. ${s.kind === 'half_sibling' ? 'You laugh at the same moment, and then both stop.' : `“I wondered,” ${he(other)} says. “Every year, about this time, I wondered.”`}` };
      }
      bond(sim, other.id, { liking: -5 });
      return { text: `A short, kind letter. ${other.firstName} has ${his(other)} own family now, and would rather not. You keep it in the drawer that sticks.` };
    }
    if (verb === 'face' && s?.holderId) {
      const h = sim.state.npcs[s.holderId]!;
      const well = rng.chance(0.55 + h.relationship / 300);
      bond(sim, h.id, { liking: well ? 12 : -18 });
      feel(sim, { stress: well ? -6 : 6 });
      return { text: well ? `${h.firstName} sits down. It takes an hour, and two pots of tea, and at the end ${he(h)} looks ten years younger. “I was going to tell you,” ${he(h)} says. “Every Christmas.”` : `${h.firstName} says you had no right. Then ${he(h)} says it again, about somebody else, a long time ago.` };
    }
    return { text: 'You say nothing. Now there are two of you in the family who know how.' };
  },
};
