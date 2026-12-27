/**
 * Having children some other way: help from a clinic, fostering, and adoption. Who was allowed to is part of the
 * history, and the rules here are the real ones for the country and year.
 */
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { ageOf, birthDayForAge, clamp, createNpc, fullName, isAlive, playerAge, type Sim } from '../../engine/sim';
import { playerGeneration } from '../../engine/state';
import { addCorrespondence, correspondenceKind } from '../../engine/desk';
import { byRegion } from '../../world/countries';
import { expectBaby, familyNameIdeas, resolveBabyName } from '../partner';
import { adult, bond, charge, deal, family, feel, give, he, his, knack, note, ordOf, ordView, partner, person, pick, price, rngOf, short, yearNow, type Chapter, type Deed, until } from './kit';

/** Joint adoption by two people of the same sex: New York 1995, England and Wales 30 December 2005, Germany October 2017. */
const together = (sim: Sim): number => byRegion(sim.state.region, { us: 1995, uk: 2006, de: 2018 });
const minAge = (sim: Sim): number => byRegion(sim.state.region, { uk: yearNow(sim) < 1976 ? 25 : 21, us: 18, de: yearNow(sim) < 1977 ? 35 : 25 });
export function adoptionBar(sim: Sim): string | undefined {
  const y = yearNow(sim);
  const mate = partner(sim);
  if (playerAge(sim) < minAge(sim)) return `The law here says ${minAge(sim)}.`;
  if (playerAge(sim) > 55) return 'They say, very politely, that you would be seventy at the school gate.';
  if (sim.state.player.flags.includes('criminal_record')) return 'With a criminal record, the answer is no before you sit down.';
  if (mate && mate.sex === sim.state.player.sex && y < together(sim)) return `They will not place a child with the two of you. The law here does not change until ${together(sim) - byRegion(sim.state.region, { uk: 1, us: 0, de: 1 })}.`;
  if (!mate && y < byRegion(sim.state.region, { uk: 1976, us: 1970, de: 1977 })) return 'They do not say “unmarried” aloud. They look at the space on the form.';
  return undefined;
}
const clinicFrom = (sim: Sim): number => byRegion(sim.state.region, { uk: 1981, us: 1982, de: 1983 });
const mother = (sim: Sim) => { const m = partner(sim); return sim.state.player.sex === 'female' ? sim.state.player : m?.sex === 'female' ? m : undefined; };
function clinicBar(sim: Sim): string | undefined {
  const mate = partner(sim);
  const m = mother(sim);
  if (!mate) return 'They see couples.';
  if (!m) return 'It would take somebody else to carry the child, and the clinic does not arrange that.';
  if (mate.sex === sim.state.player.sex && yearNow(sim) < 2009) return 'They will not treat the two of you, yet.';
  const a = ageOf(m, sim.state.day);
  if (a < 23) return 'They tell you to come back in a few years.';
  if (a >= 46) return 'The doctor closes the folder, and says it kindly.';
  if (sim.state.partner?.expecting) return 'There is one on the way.';
  return undefined;
}

function place(sim: Sim, age: number, seed: string): { text: string; kid: ReturnType<typeof createNpc> } {
  const s = sim.state;
  const rng = rngOf(sim, seed);
  const kid = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, age), surname: s.player.surname, relation: 'child', bond: 'family', context: 'family', relationship: age === 0 ? 55 : 15 });
  kid.happiness = clamp(kid.happiness - age * 3, 20, 100);
  s.legacy.push({ id: kid.id, name: fullName(kid), relation: 'child', generation: playerGeneration(s) + 1, birthDay: kid.birthDay, parentId: s.player.id });
  const o = ordOf(sim);
  o.adoption = undefined;
  const mate = partner(sim);
  const ideas = familyNameIdeas(sim, mate ?? s.player, kid.birthDay);
  o.adopted.push({
    npcId: kid.id,
    day: s.day,
    ...(age >= 4 ? { told: true } : {}),
    naming: { options: ideas.options, partnerSuggestions: mate ? ideas.partnerSuggestions : [] },
  });
  if (age < 4) o.secrets.push({ id: `secret_adopted_${kid.id}`, kind: 'adopted', holderId: s.player.id, holder: s.player.firstName, year: yearNow(sim), clues: 0, mine: true, otherId: kid.id });
  feel(sim, { happiness: 14, stress: 8 });
  const text = age === 0 ? `${fullName(kid)} is three weeks old, and is handed to you in a car park, with a bag. You drive home at eleven miles an hour.` : `${fullName(kid)} is ${age}. ${he(kid) === 'she' ? 'She' : 'He'} has one bag, and asks which bed is ${kid.sex === 'female' ? 'hers' : 'his'}, and does not unpack for a month.`;
  note(sim, `${kid.firstName} came home`, text, { weight: 5, people: [kid.id] });
  return { text, kid };
}

export const adoption: Chapter = {
  id: 'adoption',
  topic(sim) {
    if (!adult(sim) || playerAge(sim) > 62) return undefined;
    const o = ordView(sim.state);
    const a = o.adoption;
    const lines: string[] = [];
    if (o.fostered) lines.push(`${sim.state.npcs[o.fostered.npcId]?.firstName ?? 'A child'} is staying with you, until somebody decides.`);
    if (a) lines.push(a.stage === 'checks' ? `A social worker called Mrs Fenn is finding out everything about you. It takes ${until(sim, Math.max(a.nextDay, sim.state.day))} more.` : 'You are approved. Now you wait for the telephone.');
    if (!lines.length) lines.push(family(sim, 'child').length ? 'There is always room for one more, people say, who have none.' : 'There are other ways to have a family.');
    const bar = adoptionBar(sim);
    const deeds: Deed[] = [
      ...(a ? [{ id: 'adoption:stop:', label: 'Withdraw', hint: 'They will not hold it against you. They will write it down.' }] : [{ id: 'adoption:apply:', label: 'Apply to adopt', hint: 'Months of questions about your childhood, your money and your stairs.', reason: bar ?? tooSoon(sim, 'adopt', 365) }]),
      ...(!o.fostered ? [{ id: 'adoption:foster:', label: 'Foster a child', hint: 'For a while. You are paid a little. You are not supposed to get attached.', reason: bar ?? tooSoon(sim, 'foster', 365) }] : []),
      ...(yearNow(sim) >= clinicFrom(sim) && partner(sim) ? [{ id: 'adoption:clinic:', label: 'Go to a fertility clinic', hint: `${price(sim, clinicCost(sim))} a go. About one in four works, and fewer with every year.`, reason: clinicBar(sim) ?? tooSoon(sim, 'clinic', MONTH * 4) ?? short(sim, clinicCost(sim)) }] : []),
      ...o.adopted.filter((x) => !x.told && sim.state.npcs[x.npcId] && isAlive(sim.state.npcs[x.npcId]!) && ageOf(sim.state.npcs[x.npcId]!, sim.state.day) >= 4).map((x) => ({ id: `adoption:tell:${x.npcId}`, label: `Tell ${sim.state.npcs[x.npcId]!.firstName} about being adopted`, hint: 'Early is easier. There is no early enough.' })),
    ];
    return { id: 'adoption', title: 'Another way to have children', lines, people: o.fostered ? [o.fostered.npcId] : [], deeds };
  },
  act(sim, what, id) {
    const o = ordOf(sim);
    const rng = rngOf(sim, `adoption:${what}`);
    if (what === 'stop') { o.adoption = undefined; return 'Mrs Fenn shakes your hand and says it is a brave thing to know.'; }
    if (what === 'apply') { const bar = adoptionBar(sim) ?? pace(sim, 'adopt', 365); if (bar) return bar; o.adoption = { stage: 'checks', since: sim.state.day, nextDay: sim.state.day + rng.int(150, 320), turned: 0 }; return 'Mrs Fenn comes on a Wednesday. She looks in the airing cupboard. She asks you to describe your father in three words, and writes down eleven.'; }
    if (what === 'foster') {
      const bar = adoptionBar(sim) ?? pace(sim, 'foster', 365);
      if (bar) return bar;
      const n = person(sim, rng, { from: 3, to: 13, context: 'family', liking: 5 });
      o.fostered = { npcId: n.id, until: sim.state.day + rng.int(120, 700) };
      return `${n.firstName}, ${ageOf(n, sim.state.day)}, comes at nine at night with a social worker and a carrier bag. ${n.firstName} eats four bowls of cereal, looking at you the whole time.`;
    }
    if (what === 'tell') { const x = o.adopted.find((y) => y.npcId === id); const n = sim.state.npcs[id]; if (!x || !n) return ''; x.told = true; const sec = o.secrets.find((y) => y.kind === 'adopted' && y.otherId === id); if (sec) sec.told = true; const age = ageOf(n, sim.state.day); bond(sim, id, { liking: age < 10 ? 8 : -10 }); return age < 10 ? `You tell ${n.firstName} the story of how you met. ${he(n) === 'she' ? 'She' : 'He'} asks for it again the next night, and the one after that, with the car park.` : `${n.firstName} is quiet for two days. Then ${he(n)} asks who else knew.`; }
    if (what === 'clinic') {
      const bar = clinicBar(sim) ?? pace(sim, 'clinic', MONTH * 4) ?? short(sim, clinicCost(sim));
      if (bar) return bar;
      charge(sim, clinicCost(sim));
      const m = mother(sim)!;
      const mate = partner(sim)!;
      const a = ageOf(m, sim.state.day);
      const era = clamp(0.55 + (yearNow(sim) - 1985) / 50, 0.5, 1.15);
      o.fertility = { tries: (o.fertility?.tries ?? 0) + 1 };
      feel(sim, { stress: 6 });
      if (sim.state.partner && rng.chance((a < 35 ? 0.32 : a < 38 ? 0.24 : a < 41 ? 0.15 : 0.05) * era)) { expectBaby(sim, mate.id, sim.state.day + 260); feel(sim, { happiness: 14 }); note(sim, 'It worked', `After ${o.fertility.tries === 1 ? 'one go' : `${o.fertility.tries} goes`} at the clinic. You both sit in the car and do not start it.`, { weight: 5, people: [mate.id] }); return 'It works. You both sit in the car park, and neither of you starts the car.'; }
      feel(sim, { happiness: -9 });
      return o.fertility.tries > 2 ? `Not this time. There is a drawer with ${o.fertility.tries} folders in it.` : 'Not this time. The nurse has a way of saying your first name that tells you before she does.';
    }
    return '';
  },
  month(sim) {
    const o = ordOf(sim);
    const rng = rngOf(sim, 'adopt_month');
    const f = o.fostered;
    if (f) {
      const n = sim.state.npcs[f.npcId];
      if (!n || !isAlive(n)) o.fostered = undefined;
      else {
        give(sim, 0.45);
        bond(sim, n.id, { liking: rng.int(0, 4) });
        if (sim.state.day >= f.until) {
          const stay = n.relationship > 25 && rng.chance(0.6);
          return deal(sim, stay ? 'adoption:stay' : 'adoption:back', stay ? `Could ${n.firstName} stay` : `${n.firstName} is going home`, stay ? `${n.firstName} is not going back. There is nobody to go back to. Mrs Fenn asks, without looking up from the form, whether you had thought about it being permanent. You can hear ${n.firstName} not listening, on the stairs.` : `${n.firstName}’s mother is better, and has a flat. It is good news. You all keep saying so.`, stay ? [pick('yes', 'Say yes', 'You had thought about it since the cereal.'), pick('no', 'Say you cannot')] : [pick('bag', `Buy ${n.firstName} a proper suitcase`, 'Nobody should do it twice with a carrier bag.'), pick('wave', 'Wave from the door')], { child: n.id });
        }
      }
    }
    const a = o.adoption;
    if (!a || sim.state.day < a.nextDay) return undefined;
    if (adoptionBar(sim)) { o.adoption = undefined; note(sim, 'They said no', adoptionBar(sim) ?? '', { weight: 3 }); return undefined; }
    if (a.stage === 'checks') {
      const ok = rng.chance(clamp(0.62 + (sim.state.player.happiness - 50) / 200 - (sim.state.player.stress - 40) / 200 + (partner(sim) ? 0.12 : 0) + knack(sim, 'empathy') * 0.1 - (sim.state.player.money.units < 0n ? 0.3 : 0), 0.1, 0.95));
      if (!ok) { o.adoption = undefined; feel(sim, { happiness: -10 }); note(sim, 'Not approved', 'Mrs Fenn says it is not a no. It is a no. You may ask again in a year.', { weight: 4 }); return undefined; }
      a.stage = 'approved';
      a.nextDay = sim.state.day + rng.int(60, 500);
      feel(sim, { happiness: 8 });
      note(sim, 'Approved', 'You are allowed to be somebody’s parent. Most people are not asked.', { weight: 4 });
      addCorrespondence(sim, { kind: correspondenceKind(sim), sender: 'Mrs Fenn', subject: 'Approved to adopt', body: 'The checks are finished. You are approved, and the next call may be about a child who needs a home.' });
      return undefined;
    }
    // Babies were many before about 1970, and have been few ever since.
    const baby = rng.chance(yearNow(sim) < 1970 ? 0.7 : yearNow(sim) < 1985 ? 0.35 : 0.15);
    const age = baby ? 0 : rng.int(3, 11);
    a.nextDay = sim.state.day + rng.int(90, 300);
    return deal(sim, 'adoption:match', 'The telephone', baby ? 'It is Mrs Fenn. There is a baby, three weeks old. She needs to know by four o’clock.' : `It is Mrs Fenn. There is a child who is ${age}, and has been in four homes, and likes ${rng.pick(['trains', 'horses, though has never met one', 'being asked first', 'drawing maps of places that do not exist'])}. People mostly ask for babies, she says, and waits.`, [pick(`yes_${age}`, 'Say yes'), pick('no', a.turned ? 'Say no again' : 'Say it is not the right time', 'She will ring again. Probably.')]);
  },
  chance(sim) {
    const o = ordOf(sim);
    const rng = rngOf(sim, 'adopted_asks');
    const x = o.adopted.find((y) => { const n = sim.state.npcs[y.npcId]; return n && isAlive(n) && !y.asked && y.told && ageOf(n, sim.state.day) >= 16; });
    if (!x || !rng.chance(0.03)) return undefined;
    const n = sim.state.npcs[x.npcId]!;
    x.asked = true;
    return deal(sim, 'adoption:search', `${n.firstName} would like to know`, `${n.firstName} is ${ageOf(n, sim.state.day)} now, and has something to say, and has clearly practised it. ${he(n) === 'she' ? 'She' : 'He'} wants to find the woman who had ${he(n) === 'she' ? 'her' : 'him'}. “It is not because of you,” ${he(n)} says.`, [pick('help', 'Help', 'You kept the papers. You always knew where they were.'), pick('wait', 'Ask for a little time'), pick('hurt', 'Say what you feel')], { child: n.id });
  },
  answer(sim, what, choice, card) {
    const o = ordOf(sim);
    const n = card.roles.child ? sim.state.npcs[card.roles.child] : undefined;
    const rng = rngOf(sim, `adoption:${what}:${choice}`);
    if (what === 'match') {
      if (choice === 'no') {
        if (o.adoption) { o.adoption.turned++; if (o.adoption.turned > 2) o.adoption = undefined; }
        return { text: 'There is a pause on the line. “Of course,” says Mrs Fenn.' };
      }
      const placed = place(sim, Number(choice.split('_')[1] ?? 0), 'placed');
      const row = o.adopted.find((item) => item.npcId === placed.kid.id)!;
      const options = row.naming!.options;
      const mate = partner(sim);
      const suggestions = row.naming!.partnerSuggestions;
      const detail = mate && suggestions.length ? `${mate.firstName} has put forward ${suggestions.join(' and ')}.` : 'There is time to choose a name together.';
      const nameCard = deal(
        sim,
        `adoption:name_${placed.kid.id}`,
        `A name for ${placed.kid.firstName}`,
        `${detail} Choose one for the family record.`,
        options.map((name) => pick(name, name, suggestions.includes(name) ? `${mate?.firstName}’s suggestion` : undefined)),
        { child: placed.kid.id },
      );
      return { text: `${placed.text} ${mate ? `${mate.firstName} has two names in mind.` : 'You can choose a name for the family record.'}`, cards: [nameCard] };
    }
    if (what.startsWith('name_')) return { text: resolveBabyName(sim, choice, what.slice('name_'.length)) };
    if (!n) { return { text: '' }; }
    if (what === 'stay') {
      o.fostered = undefined;
      if (choice === 'no') { bond(sim, n.id, { liking: -40, grudge: 20 }); feel(sim, { happiness: -10 }); return { text: 'There is a creak on the stairs, and a door, closed very quietly.' }; }
      n.relation = 'child'; n.bond = 'family'; n.surname = sim.state.player.surname; n.tier = 'active';
      bond(sim, n.id, { liking: 40, favour: 40 });
      sim.state.legacy.push({ id: n.id, name: fullName(n), relation: 'child', generation: playerGeneration(sim.state) + 1, birthDay: n.birthDay, parentId: sim.state.player.id });
      o.adopted.push({ npcId: n.id, day: sim.state.day, told: true });
      feel(sim, { happiness: 16 });
      note(sim, `${n.firstName} stayed`, `${fullName(n)} came for a while, with a carrier bag, and stayed.`, { weight: 5, people: [n.id] });
      return { text: `You say yes before she has finished. There is a thump on the stairs, which is ${n.firstName} pretending to have been walking past.` };
    }
    if (what === 'back') { o.fostered = undefined; bond(sim, n.id, { liking: choice === 'bag' ? 15 : 0, favour: 15 }); if (choice === 'bag') charge(sim, 0.08); feel(sim, { happiness: -6 }); return { text: `${choice === 'bag' ? `It is blue, with wheels. ${n.firstName} packs it four times.` : `${n.firstName} waves back, once, without turning round.`} The house is very tidy.` }; }
    const x = o.adopted.find((y) => y.npcId === n.id);
    if (choice === 'help') { bond(sim, n.id, { liking: 18, favour: 15 }); const ok = rng.chance(0.6); if (x) x.found = ok; feel(sim, { stress: 6 }); note(sim, `${n.firstName} went looking`, ok ? `${n.firstName} found ${his(n)} birth mother, in a town with one hill. They have lunch twice a year. You drove ${n.firstName} to the first one, and waited in the car.` : `${n.firstName} went looking, and found a grave, and a brother who was glad of the letter.`, { weight: 4, people: [n.id] }); return { text: ok ? 'You drive there together, and wait in the car, and do the crossword very badly.' : 'There is a grave, and a brother who is glad of the letter. You go together. You take flowers.' }; }
    if (choice === 'wait') { if (x) x.asked = false; return { text: `“Yes,” says ${n.firstName}, “of course.” It is the voice ${he(n)} used about the bed.` }; }
    bond(sim, n.id, { liking: -14 });
    return { text: 'You say what you feel. It is all true, and none of it helps.' };
  },
};
const clinicCost = (sim: Sim): number => byRegion(sim.state.region, { uk: yearNow(sim) >= 2004 && (ordView(sim.state).fertility?.tries ?? 0) === 0 ? 0.1 : 8, us: 16, de: yearNow(sim) >= 2004 && (ordView(sim.state).fertility?.tries ?? 0) < 3 ? 3 : 7 });
