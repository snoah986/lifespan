/**
 * Suing people. Every country does it differently, and the difference is the game:
 *  - New York: the lawyer takes a third and nothing if you lose, juries can punish, and an employer may let you go for
 *    no reason at all.
 *  - London: modest sums. Legal aid, then no win, no fee; tribunals for a sacking since 28 February 1972.
 *  - Berlin: smaller still, no punishment money, no contingency lawyers, and the loser pays — so people buy insurance.
 */
import { dayFromIso, yearsBetween } from '../../engine/calendar';
import { recordCrimeCase } from '../../engine/justiceLedger';
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { clamp, isAlive, newId, playerAge, type Sim } from '../../engine/sim';
import type { Card } from '../../engine/state';
import { careerById } from '../../data/careers';
import { byRegion } from '../../world/countries';
import { peopleAtWork, workBoss } from '../career';
import { fileIncident } from '../investigation';
import { adult, bond, canPay, cap, charge, deal, feel, give, knack, note, ordOf, ordView, person, pick, paid, price, rngOf, settle, short, show, weeks, yearNow, yearly, type Chapter, type Deed, lastOf, until, bigDamages, juriesSetDamages } from './kit';
import type { Claim, ClaimKind, LawyerKind } from './types';

const NAMES: Record<ClaimKind, string> = {
  work_injury: 'Hurt at work', sacking: 'Sacked', retaliation: 'Punished for speaking up', accident: 'An accident', landlord: 'Your landlord',
  medical: 'A botched operation', libel: 'Lies in print', idea: 'Your idea, their name on it', will: 'The will', faked: 'A bad back',
};
/** Heard by people who deal in work, not by an ordinary court. */
const WORK: ReadonlySet<ClaimKind> = new Set(['sacking', 'retaliation']);
const YEARS_TO_CLAIM: Partial<Record<ClaimKind, number>> = { sacking: 0.4, retaliation: 0.6, libel: 1, will: 0.6 };

export const TRIBUNALS_OPEN = dayFromIso('1972-02-28');
/** Years in the job before a British sacking could be called unfair. */
export function yearsNeeded(year: number): number {
  return year < 1974 ? 2 : year < 1979 ? 0.5 : year < 1985 ? 1 : year < 1999 ? 2 : year < 2012 ? 1 : year < 2027 ? 2 : 0.5;
}

export function openClaim(sim: Sim, c: Omit<Claim, 'id' | 'day' | 'stage' | 'expires'>): Claim {
  const claim: Claim = { ...c, id: newId(sim, 'claim'), day: sim.state.day, stage: 'open', expires: sim.state.day + Math.round((YEARS_TO_CLAIM[c.kind] ?? 3) * 365) };
  ordOf(sim).claims.push(claim);
  return claim;
}

interface Terms { cut: number; fee: number; loserPays: number; say: string }
/** What it costs, by country, year and lawyer. */
export function terms(sim: Sim, c: Claim, lawyer: LawyerKind): Terms {
  const y = yearNow(sim);
  if (lawyer === 'self') return { cut: 0, fee: 0, loserPays: 0, say: 'It costs nothing but the evenings.' };
  if (lawyer === 'union') return { cut: 0, fee: 0, loserPays: 0, say: 'The union pays. That is what the subscription was for.' };
  const size = lawyer === 'local' ? 1 : lawyer === 'specialist' ? 1.8 : 1.3;
  return byRegion(sim.state.region, {
    us: () => ({ cut: lawyer === 'shark' ? 0.4 : 1 / 3, fee: 0, loserPays: 0, say: `Nothing now. ${lawyer === 'shark' ? 'Four dollars in every ten' : 'A third'} if you win, nothing if you lose.` }),
    uk: () => {
      const loserPays = WORK.has(c.kind) || (y >= 2013 && c.kind !== 'libel' && c.kind !== 'idea' && c.kind !== 'will') ? 0 : 7;
      if (y >= 1995 && c.kind !== 'libel' && c.kind !== 'will') {
        const cut = y >= 2000 && y < 2013 ? 0 : lawyer === 'shark' ? 0.35 : 0.25;
        return { cut, fee: 0, loserPays, say: cut ? `No win, no fee. They keep ${Math.round(cut * 100)}% of what you get.` : 'No win, no fee, and the other side pays your lawyer if you win.' };
      }
      // Legal aid ran from 1950 for people without savings; libel never had it.
      if (y >= 1950 && c.kind !== 'libel' && !canPay(sim, 10)) return { cut: 0, fee: 0, loserPays: 0, say: 'You have little enough to qualify for legal aid.' };
      return { cut: 0, fee: 2.5 * size, loserPays, say: `${price(sim, 2.5 * size)} now, whatever happens.` };
    },
    de: () => {
      const insured = Boolean(ordView(sim.state).insured);
      return { cut: 0, fee: insured ? 0 : 1.6 * size, loserPays: insured || WORK.has(c.kind) ? 0 : 6, say: insured ? 'Your legal insurance covers it.' : `${price(sim, 1.6 * size)} now. No lawyer here may work for a share.` };
    },
  })();
}
const ABOUT: Record<LawyerKind, string> = { self: '', union: '', local: 'Does wills and house sales as well. ', specialist: 'Better at it. ', shark: 'Loud, and quick to settle. ' };
const SKILL: Record<LawyerKind, number> = { self: -0.08, local: 0, union: 0.05, specialist: 0.13, shark: 0.07 };

/** What claims like this fetch here, against the same thing in London. */
const scale = (sim: Sim, c: Claim): number => byRegion(sim.state.region, { uk: 1, de: WORK.has(c.kind) ? 1.1 : 0.5, us: c.kind === 'medical' ? 5 : c.kind === 'landlord' || c.kind === 'will' ? 1.3 : 3.5 });
const court = (sim: Sim, c: Claim): string => (WORK.has(c.kind) ? byRegion(sim.state.region, { uk: 'the tribunal', de: 'the labour court', us: 'the court' }) : c.kind === 'will' ? 'the probate court' : byRegion(sim.state.region, { uk: 'the county court', de: 'the regional court', us: 'the Supreme Court of New York' }));

const proofWord = (n: number): string => (n >= 75 ? 'You could show this to anybody.' : n >= 50 ? 'Most of it is on paper.' : n >= 28 ? 'It is your word and a few pieces of paper.' : 'It is your word against theirs.');

function stageLine(sim: Sim, c: Claim): string {
  const wait = Math.max(1, Math.round(((c.nextDay ?? sim.state.day) - sim.state.day) / 30));
  switch (c.stage) {
    case 'letter': return `Your letter has gone. Expect an answer in about ${wait === 1 ? 'a month' : `${wait} months`}.`;
    case 'court': return `${cap(court(sim, c))} has given you a date, in about ${wait === 1 ? 'a month' : `${wait} months`}.${court(sim, c).includes('Supreme') ? ' It is not the important Supreme Court.' : ''}`;
    default: return `${proofWord(c.proof)} You have ${until(sim, c.expires)} to bring it.`;
  }
}

function deeds(sim: Sim, c: Claim): Deed[] {
  if (c.stage === 'letter' || c.stage === 'court') return [
    { id: `claims:proof:${c.id}`, label: 'Find more proof', hint: 'Letters, dates, photographs, somebody who saw.', reason: proofWhy(sim, c) },
    { id: `claims:drop:${c.id}`, label: 'Let it go', hint: 'Write and say you will not go on.' },
  ];
  const out: Deed[] = [{ id: `claims:proof:${c.id}`, label: 'Collect proof', hint: 'Letters, dates, photographs, somebody who saw.', reason: proofWhy(sim, c) }];
  const w = c.witnessId ? sim.state.npcs[c.witnessId] : undefined;
  if (w && isAlive(w) && !c.asked) out.push({ id: `claims:ask:${c.id}`, label: `Ask ${w.firstName} to speak for you`, hint: `${w.firstName} saw it, and still works there.` });
  const union = ordView(sim.state).work.union && WORK.has(c.kind) || (ordView(sim.state).work.union && c.kind === 'work_injury');
  const offer = (kind: LawyerKind, label: string) => {
    const t = terms(sim, c, kind);
    out.push({ id: `claims:${kind}:${c.id}`, label, hint: `${ABOUT[kind]}${t.say}`, reason: t.fee ? short(sim, t.fee) : undefined, primary: kind === 'local' });
  };
  if (union) offer('union', 'Give it to the union');
  if (WORK.has(c.kind) || c.kind === 'landlord') offer('self', 'Do it yourself');
  offer('local', 'A lawyer from the high street');
  offer('specialist', 'Somebody who only does this');
  if (byRegion(sim.state.region, { us: true, uk: yearNow(sim) >= 1995, de: false })) offer('shark', byRegion(sim.state.region, { us: 'The one on the bus shelter', uk: 'The one from the daytime television', de: '' }));
  out.push({ id: `claims:drop:${c.id}`, label: 'Let it go', hint: 'Some people sleep better.' });
  return out;
}
const proofWhy = (sim: Sim, c: Claim) => (c.proof >= 95 ? 'There is nothing left to find.' : tooSoon(sim, `claim_proof:${c.id}`, MONTH));

function send(sim: Sim, c: Claim, lawyer: LawyerKind): string {
  const t = terms(sim, c, lawyer);
  if (t.fee) charge(sim, t.fee);
  c.lawyer = lawyer;
  c.stage = 'letter';
  c.nextDay = sim.state.day + rngOf(sim, `letter:${c.id}`).int(50, 110);
  const boss = workBoss(sim);
  if (boss && c.npcId === boss.id && sim.state.player.job) {
    bond(sim, boss.id, { liking: -40, grudge: 20 });
    feel(sim, { stress: 8 });
    return `The letter goes in the post. ${boss.firstName} reads it on Monday, and says good morning to everybody else.`;
  }
  return lawyer === 'self' ? 'You write it yourself, take out the adjectives, and post it.' : 'The letter goes off on somebody else’s headed paper. It sounds much angrier than you do.';
}

function finish(sim: Sim, c: Claim, won: boolean, text: string): string {
  const o = ordOf(sim);
  settle(o.claims, c);
  o.past.push({ day: sim.state.day, text, won });
  if (o.past.length > 20) o.past.shift();
  note(sim, won ? `${NAMES[c.kind]}: settled` : `${NAMES[c.kind]}: over`, text, { weight: won ? 4 : 3, people: c.npcId ? [c.npcId] : [] });
  return text;
}

function pay(sim: Sim, c: Claim, gross: number, how: string): string {
  const t = terms(sim, c, c.lawyer ?? 'local');
  const got = gross * (1 - t.cut);
  give(sim, got);
  if (got >= 20) ordOf(sim).windfall = sim.state.day;
  bond(sim, c.npcId, { liking: -20, grudge: 15 });
  feel(sim, { happiness: Math.min(14, 4 + got / 12), stress: -8 });
  if (c.kind === 'faked') hide(sim);
  return finish(sim, c, true, `${how} ${show(sim, weeks(sim, gross))}${t.cut ? `, of which ${show(sim, weeks(sim, got))} is yours` : ''}.`);
}
/** A lie that paid is a thing to be found out later. */
function hide(sim: Sim): void {
  const o = ordOf(sim);
  if (!o.secrets.some((x) => x.kind === 'faked_claim')) o.secrets.push({ id: newId(sim, 'secret'), kind: 'faked_claim', holderId: sim.state.player.id, holder: sim.state.player.firstName, year: yearNow(sim), clues: 0, mine: true });
}

export function fraudCaught(sim: Sim, c: Claim): string {
  const s = sim.state;
  recordCrimeCase(sim, { crimeType: 'insurance_fraud', perpetratorIds: [s.player.id], forensicClues: ['insurer_photographs'] });
  fileIncident(sim, { kind: 'fraud', place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [s.player.id], severity: 2, summary: 'A claim for a ruined back, and eleven photographs of the claimant carrying a wardrobe.', evidence: [{ kind: 'recording', strength: 70, heldBy: 'the insurer', note: 'Photographs, dated, with the wardrobe.' }] });
  feel(sim, { stress: 18, happiness: -10 });
  return finish(sim, c, false, 'The insurer had a man in a parked van. He has you carrying a wardrobe, and smiling. They withdraw the money and send the photographs to the police.');
}

const chanceToWin = (sim: Sim, c: Claim, manner: number): number => clamp(0.12 + c.merit * 0.0035 + c.proof * 0.0045 + SKILL[c.lawyer ?? 'local'] + knack(sim, 'publicSpeaking') * 0.05 + manner, 0.05, 0.94);

export const claims: Chapter = {
  id: 'claims',
  topic(sim) {
    const s = sim.state;
    if (playerAge(sim) < 16) return undefined;
    const o = ordView(s);
    const lines = o.claims.map((c) => `${NAMES[c.kind]}, against ${c.against}. ${c.story} ${stageLine(sim, c)}`);
    if (!lines.length) lines.push(byRegion(s.region, {
      us: 'Nobody has wronged you lately. In New York the lawyer takes a third and costs nothing if you lose, so people do ask.',
      uk: 'Nobody has wronged you lately. The sums here are modest, and so are most of the people awarding them.',
      de: 'Nobody has wronged you lately. The loser pays both lawyers here, which concentrates the mind.',
    }));
    const list = o.claims.flatMap((c) => deeds(sim, c).map((d) => (o.claims.length > 1 ? { ...d, label: `${NAMES[c.kind]}: ${d.label.replace(/^./, (x) => x.toLowerCase())}` } : d)));
    if (adult(sim) && !o.claims.length) list.push({ id: 'claims:fake:', label: 'Invent a bad back', hint: 'People have retired on less. People have also been photographed.', reason: tooSoon(sim, 'claim_fake', 365 * 3) });
    return { id: 'claims', title: 'Claims', meta: o.past.length ? `${o.past.filter((p) => p.won).length} won, ${o.past.filter((p) => !p.won).length} not` : undefined, lines, deeds: list };
  },
  act(sim, what, arg) {
    const o = ordOf(sim);
    if (what === 'fake') {
      if (o.claims.length || pace(sim, 'claim_fake', 365 * 3)) return 'Not now.';
      const firm = rngOf(sim, 'fake').pick(['a supermarket with a wet floor', 'the bus company', 'a shop with a loose step']);
      openClaim(sim, { kind: 'faked', against: firm, story: 'You went down like a shot stag. Nobody was looking, which is a pity or a mercy.', worth: 22, merit: 4, proof: 12 });
      return `You lie on the floor belonging to ${firm} until somebody fetches a chair. You groan. You are rather good.`;
    }
    const c = o.claims.find((x) => x.id === arg);
    if (!c) return 'That is finished with.';
    switch (what) {
      case 'proof': {
        const why = proofWhy(sim, c);
        if (why) return why;
        pace(sim, `claim_proof:${c.id}`, MONTH);
        const rng = rngOf(sim, `proof:${c.id}`);
        c.proof = clamp(Math.round(c.proof + rng.int(9, 17) + knack(sim, 'analytical') * 6), 0, 100);
        return `${rng.pick(['You find the letter you were sure you had thrown away.', 'You write down every date you can remember, and then the ones you can check.', 'You go back with a camera.', 'The shop next door remembers the day. The shop next door remembers every day.'])} ${proofWord(c.proof)}`;
      }
      case 'ask': {
        const w = sim.state.npcs[c.witnessId ?? ''];
        if (!w || c.asked) return 'You have asked.';
        c.asked = true;
        if (rngOf(sim, `ask:${c.id}`).chance(clamp(0.5 + w.relationship / 140, 0.12, 0.95))) {
          c.proof = clamp(c.proof + 24, 0, 100);
          bond(sim, w.id, { favour: -5, liking: -2 });
          bond(sim, w.id, { liking: 4 });
          return `${w.firstName} looks at the door, then says yes. It will cost ${w.firstName} something, and you both know it.`;
        }
        bond(sim, w.id, { liking: -6 });
        return `${w.firstName} has a mortgage and two children, and did not see anything. It takes a while to say.`;
      }
      case 'drop': return finish(sim, c, false, 'You let it go. The file goes in a drawer, where it stays angry for a while on its own.');
      case 'self': case 'local': case 'specialist': case 'shark': case 'union': {
        if (c.stage !== 'open') return 'It is already with somebody.';
        const t = terms(sim, c, what);
        if (t.fee && !canPay(sim, t.fee)) return short(sim, t.fee)!;
        return send(sim, c, what);
      }
      default: return '';
    }
  },
  month(sim) {
    const o = ordOf(sim);
    const s = sim.state;
    // A sacking, looked at once the desk is empty.
    const gone = lastOf(s.log, (e) => e.eventId === 'dismissed');
    const job = o.lastJob;
    if (gone && gone.day > o.seen && job && !s.player.job) {
      const served = yearsBetween(job.startDay, s.day);
      const card = sacked(sim, served, job.bossId, job.careerId);
      o.lastJob = undefined;
      if (card) return card;
    }
    o.lastJob = s.player.job ? { careerId: s.player.job.careerId, startDay: s.player.job.startDay, ...(workBoss(sim) ? { bossId: workBoss(sim)!.id } : {}) } : undefined;

    for (const c of [...o.claims]) {
      if (c.stage === 'open' && s.day > c.expires) { finish(sim, c, false, `Too late: the time to bring a claim against ${c.against} has run out.`); continue; }
      if ((c.stage !== 'letter' && c.stage !== 'court') || s.day < (c.nextDay ?? 0)) continue;
      const rng = rngOf(sim, `turn:${c.id}`);
      const who = c.npcId && s.npcs[c.npcId] ? { them: c.npcId } : undefined;
      if (c.kind === 'faked' && rng.chance(0.3)) { fraudCaught(sim, c); continue; }
      if (c.stage === 'letter') {
        const strong = c.proof * 0.6 + c.merit * 0.4;
        c.stage = 'offer';
        if (strong < 26) {
          c.offer = 0;
          return deal(sim, `claims:deny`, `${cap(c.against)} deny everything`, `Two pages, beautifully typed. They deny that it happened, and add that if it did it was your fault.`, [
            pick('court', 'See them in court', terms(sim, c, c.lawyer!).loserPays ? 'If you lose, you pay their lawyer too.' : 'It costs you time.'),
            pick('drop', 'Let it go', 'They will take this as proof.'),
          ], who);
        }
        c.offer = Math.max(1, c.worth * scale(sim, c) * clamp(0.18 + strong / 260 + SKILL[c.lawyer!], 0.15, 0.6) * (0.85 + rng.next() * 0.3));
        return offerCard(sim, c, `${cap(c.against)} admit nothing at all, and would like to give you some money.`);
      }
      c.stage = 'hearing';
      return deal(sim, 'claims:hearing', `Your day at ${court(sim, c)}`, `${c.story} Now you have to say it aloud, to strangers, with ${c.against} sitting ${WORK.has(c.kind) ? 'across the table' : 'two rows away'}. How do you tell it?`, [
        pick('plain', 'Plainly', 'What happened, in the order it happened.'),
        pick('strong', 'With feeling', 'Juries like it. Judges have seen it before. It goes badly if they find a hole.'),
        pick('lawyer', c.lawyer === 'self' ? 'Read it from your notes' : 'Let the lawyer do the talking', 'Safe, and a little dull.'),
      ], who);
    }
    return undefined;
  },
  chance(sim) {
    const s = sim.state;
    const o = ordOf(sim);
    if (playerAge(sim) < 16 || o.claims.length >= 2) return undefined;
    const rng = rngOf(sim, 'wrong');
    const y = yearNow(sim);
    const job = s.player.job;
    const hands = job && /factory|warehouse|electric|mechanic|build|driver|chef|cook|nurse/.test(job.careerId);
    const mate = peopleAtWork(sim).find((n) => !n.isBoss);
    const boss = workBoss(sim);
    if (job && yearly(rng, hands ? 0.2 : 0.05)) {
      const what = hands ? rng.pick(['The guard had been off that machine for a month, and everybody knew.', 'The ladder had been reported twice. The second report was still in the tray.', 'Something heavy, stacked by somebody in a hurry.']) : 'A shelf of box files, a loose bracket, and you underneath.';
      feel(sim, { health: -rng.int(5, 12), stress: 8, happiness: -6 });
      const scheme = byRegion(s.region, { uk: false, us: true, de: true });
      return deal(sim, 'claims:hurt', 'Hurt at work', `${what} You are off your feet for weeks.${scheme ? ' The accident insurance pays here, whoever was to blame, and in return nobody may sue the firm.' : ''}`, scheme
        ? [pick('scheme', 'Claim from the scheme', `Forms, a doctor, and about ${price(sim, 9)}.`), pick('leave', 'Go back to work', 'Say it is only a sprain.')]
        : [pick('keep', 'Write it all down', 'You may want this later.'), pick('leave', 'Go back to work', 'Nobody likes a fuss.')], mate ? { mate: mate.id, ...(boss ? { boss: boss.id } : {}) } : {});
    }
    if (yearly(rng, 0.05)) {
      const what = rng.pick(['A van goes through a red light and you go over the bonnet.', 'A paving slab rocks, and you do not rock with it.', 'A shop has washed its floor and put the sign on afterwards.']);
      feel(sim, { health: -rng.int(4, 11), stress: 6 });
      return deal(sim, 'claims:accident', 'An accident', `${what} You are lucky, people keep saying, from above.`, [
        pick('keep', 'Take names', 'You may want this later.'),
        paid(sim, 'taxi', 'Take a taxi home', 0.05, 'And a stiff drink.'),
      ]);
    }
    const tenancy = s.player.assets?.housing.tenancy;
    if (tenancy && adult(sim) && yearly(rng, 0.09)) return deal(sim, 'claims:landlord', 'The landlord', rng.pick(['The ceiling has been coming down since October. The landlord has sent a bucket.', 'There has been no hot water for five weeks. The landlord says it is on order.', 'Black mould behind the wardrobe, and now in front of it. The landlord suggests you breathe less.']), [
      pick('keep', 'Keep a record', 'Dates, photographs, the bucket.'),
      pick('polite', 'Write a polite letter', 'It sometimes works.'),
      pick('leave', 'Put up with it'),
    ]);
    if (y >= 1950 && playerAge(sim) >= 25 && yearly(rng, 0.035)) {
      feel(sim, { health: -rng.int(8, 16), stress: 10 });
      return deal(sim, 'claims:medical', 'It should have been routine', 'A small operation, an hour at most. You wake up to three doctors, and one of them is looking at the floor.', [
        pick('keep', 'Ask for your notes', 'They can take their time about it.'),
        pick('leave', 'Say these things happen', 'They do.'),
      ]);
    }
    if ((s.player.paths.fame.active || s.social?.accounts.length) && yearly(rng, 0.06)) return deal(sim, 'claims:libel', 'A story about you', 'It is on page five, it has your photograph, and not one word of it is true. The photograph is also not good.', [
      pick('keep', 'Cut it out and keep it', 'Libel is expensive, for somebody.'),
      pick('leave', 'Laugh about it', 'In company, at least.'),
    ]);
    return undefined;
  },
  answer(sim, what, choice, card) {
    const o = ordOf(sim);
    const s = sim.state;
    const rng = rngOf(sim, `answer:${what}:${card.id}`);
    if (['offer', 'deny', 'hearing'].includes(what)) {
      const c = o.claims.find((x) => x.stage === (what === 'hearing' ? 'hearing' : 'offer'));
      if (!c) return { text: '' };
      if (what === 'hearing') return { text: heard(sim, c, choice) };
      if (choice === 'take') return { text: pay(sim, c, c.offer!, `You take it: ${c.against} pay`) };
      if (choice === 'drop') return { text: finish(sim, c, false, 'You let it go. They send a letter to say how glad they are.') };
      if (choice === 'court') {
        c.stage = 'court';
        c.nextDay = s.day + rng.int(120, 330);
        feel(sim, { stress: 8 });
        return { text: `You say you will see them at ${court(sim, c)}. There is a queue.` };
      }
      c.pushes = (c.pushes ?? 0) + 1;
      if (rng.chance(clamp(0.5 + c.proof / 400 + knack(sim, 'assertiveness') * 0.15 - c.pushes * 0.12, 0.1, 0.85))) {
        c.offer = c.offer! * (1.2 + rng.next() * 0.3);
        return { text: 'They come back within the week, which tells you something.', cards: [offerCard(sim, c, 'They have found some more money. It was apparently behind the first money.')] };
      }
      c.offer = 0;
      return { text: 'The offer is withdrawn.', cards: [deal(sim, 'claims:deny', 'No more offers', `${cap(c.against)} have had enough of being reasonable. It is court or nothing.`, [pick('court', 'Court, then'), pick('drop', 'Let it go')], c.npcId && s.npcs[c.npcId] ? { them: c.npcId } : {})] };
    }
    if (choice === 'leave') return { text: rng.pick(['You say no more about it, and think about it for a year.', 'You let it pass. It passes slowly.']) };
    if (choice === 'taxi') { charge(sim, 0.05); feel(sim, { stress: -3 }); return { text: 'You go home, and tell the story better each time.' }; }
    if (choice === 'scheme') { give(sim, 9); return { text: `The doctor signs, the office stamps, and ${price(sim, 9)} arrives with a leaflet about ladders.` }; }
    if (choice === 'polite') {
      const ok = rng.chance(0.4 + knack(sim, 'charisma') * 0.15);
      if (ok) feel(sim, { happiness: 3 });
      return { text: ok ? 'A man comes on the Thursday and fixes it. You had prepared a whole second letter.' : 'The landlord thanks you for your letter, and sends a second bucket.' };
    }
    const mate = card.roles.mate;
    const made: Record<string, () => Claim> = {
      hurt: () => openClaim(sim, { kind: 'work_injury', against: 'your employer', ...(card.roles.boss ? { npcId: card.roles.boss } : {}), story: 'They had been told about it, and it happened anyway.', worth: rng.int(10, 34), merit: rng.int(45, 90), proof: 22, gross: rng.chance(0.3), ...(mate ? { witnessId: mate } : {}) }),
      accident: () => openClaim(sim, { kind: 'accident', against: 'the other side’s insurer', story: 'You were where you should have been. They were not.', worth: rng.int(6, 26), merit: rng.int(40, 88), proof: 26 }),
      landlord: () => openClaim(sim, { kind: 'landlord', against: 'your landlord', story: 'You paid the rent. The house did not do its part.', worth: rng.int(4, 12), merit: rng.int(55, 92), proof: 30 }),
      medical: () => openClaim(sim, { kind: 'medical', against: byRegion(s.region, { uk: 'the hospital board', us: 'the hospital', de: 'the clinic' }), story: 'A routine operation that was not.', worth: rng.int(30, 130), merit: rng.int(25, 85), proof: 12, gross: rng.chance(0.2) }),
      libel: () => openClaim(sim, { kind: 'libel', against: 'the newspaper', story: 'None of it was true, except your name.', worth: rng.int(12, 60), merit: rng.int(50, 92), proof: 40, gross: rng.chance(0.3) }),
      sacked: () => {
        return openClaim(sim, { kind: 'sacking', against: 'your old employer', ...(card.roles.boss ? { npcId: card.roles.boss } : {}), story: 'You were given a box and twenty minutes.', worth: rng.int(8, 26), merit: rng.int(25, 85), proof: 20, ...(mate ? { witnessId: mate } : {}) });
      },
    };
    made[what]?.();
    return { text: 'You write it down while you still remember it: the date, the weather, who said what. It is in Claims, when you want it.' };
  },
};

function offerCard(sim: Sim, c: Claim, line: string): Card {
  const sum = show(sim, weeks(sim, c.offer!));
  return deal(sim, 'claims:offer', `An offer: ${sum}`, `${line} ${sum}, if you sign today and never mention it again. ${terms(sim, c, c.lawyer!).cut ? 'Your lawyer’s share comes out of that.' : ''}`.trim(), [
    pick('take', `Take the ${sum}`, 'It is real, and it is now.'),
    pick('push', 'Ask for more', 'They may find some. They may also withdraw it.'),
    pick('court', 'Turn it down and go to court', terms(sim, c, c.lawyer!).loserPays ? 'You could get far more, or pay their lawyer.' : 'You could get far more, or nothing.'),
  ], c.npcId && sim.state.npcs[c.npcId] ? { them: c.npcId } : {});
}

function heard(sim: Sim, c: Claim, manner: string): string {
  const rng = rngOf(sim, `verdict:${c.id}`);
  const jury = juriesSetDamages(sim) && c.kind !== 'will';
  const hole = manner === 'strong' && rng.chance((100 - c.merit) / 160);
  const edge = hole ? -0.3 : manner === 'strong' ? (jury ? 0.12 : 0.02) + knack(sim, 'charisma') * 0.05 : manner === 'plain' ? 0.04 + knack(sim, 'resilience') * 0.03 : 0;
  if (hole && c.kind === 'faked') return fraudCaught(sim, c);
  if (rng.chance(chanceToWin(sim, c, edge))) {
    let sum = c.worth * scale(sim, c) * (0.65 + rng.next() * 0.8);
    let extra = '';
    if (jury && c.gross && rng.chance(0.45)) {
      sum *= rng.int(2, 5);
      extra = ' The jury foreman asks if they may add something. They may. It is the punishment money, and there is a gasp.';
      if (rng.chance(0.35)) { sum *= 0.4; extra += ' A higher court later cuts it by more than half, which still leaves you rich by the standards of the street.'; }
    }
    return `${pay(sim, c, sum, `You win. ${cap(c.against)} must pay`)}${extra}`;
  }
  const t = terms(sim, c, c.lawyer ?? 'local');
  if (t.loserPays) charge(sim, t.loserPays);
  feel(sim, { happiness: -10, stress: 10 });
  return finish(sim, c, false, `${hole ? 'They find the one thing you had made better than it was, and after that nobody believes the rest. ' : ''}You lose.${t.loserPays ? ` Their lawyer costs you ${price(sim, t.loserPays)}.` : ' You owe nobody anything, and nobody owes you.'}`);
}

/** What can be done about a sacking depends almost entirely on where and when it happened. */
function sacked(sim: Sim, served: number, bossId: string | undefined, careerId: string): Card | undefined {
  const y = yearNow(sim);
  const rng = rngOf(sim, 'sacked');
  const title = careerById(careerId)?.titles[0].toLowerCase() ?? 'worker';
  const boss = bossId ? { boss: bossId } : undefined;
  const people = { ...boss, ...(peopleAtWork(sim).find((n) => !n.isBoss) ? { mate: peopleAtWork(sim).find((n) => !n.isBoss)!.id } : {}) };
  const go = (body: string) => deal(sim, 'claims:sacked', 'Was that fair?', body, [pick('keep', 'Fight it', 'There are only months to do it in.'), pick('leave', 'Look for something else', 'Life is short, and so is the list of references.')], people);
  return byRegion(sim.state.region, {
    uk: () => (sim.state.day < TRIBUNALS_OPEN || served < yearsNeeded(y) ? undefined : go(`${served === 1 ? 'A year' : `${served} years`} as a ${title}, and they did it in twenty minutes. The law says they need a reason, and a proper way of saying it.`)),
    de: () => (y < 1951 || served < 0.5 ? undefined : go('You have three weeks to go to the labour court. Most people do. Most employers have already set the money aside.')),
    us: () => (y < 1965 || !rng.chance(0.3) ? undefined : go(`In New York they can let you go for no reason. They cannot do it for some reasons, and somebody has told you what was said about you in the office.`)),
  })();
}

// ---------------------------------------------------------------------------------------------------------------------
// Being sued, and the insurance against it

/** The stiff envelope, for whatever `suit` has just been set to. */
export function suedCard(sim: Sim, body: string): Card {
  const o = ordOf(sim);
  const suit = o.suit!;
  return deal(sim, 'suits:sued', 'You are being sued', body, [
    ...(o.insured ? [pick('insurer', 'Send it to the insurance', 'This is what the raincoat was for.')] : []),
    pick('settle', `Settle for ${price(sim, suit.worth * 0.45)}`, 'It goes away.'),
    pick('fight', 'Fight it', 'You may owe nothing. You may owe all of it.'),
    pick('visit', 'Go and see them', 'Without the lawyers.'),
  ], suit.npcId ? { them: suit.npcId } : {});
}

export const suits: Chapter = {
  id: 'suits',
  topic(sim) {
    if (!adult(sim)) return undefined;
    const o = ordView(sim.state);
    return {
      id: 'suits', title: 'If it goes wrong', meta: o.insured ? 'Insured' : 'Not insured',
      lines: [o.insured ? `You pay ${price(sim, 0.06)} a month. Burglars, burst pipes and people who trip on your step are somebody else’s problem.` : 'Nothing you own is insured, and neither are you.'],
      deeds: [o.insured ? { id: 'suits:stop:', label: 'Stop paying for insurance' } : { id: 'suits:insure:', label: 'Take out insurance', hint: `Home, contents and being sued. ${price(sim, 0.06)} a month.`, reason: short(sim, 0.06) }],
    };
  },
  act(sim, what) {
    ordOf(sim).insured = what === 'insure';
    return what === 'insure' ? 'A man in a good raincoat walks round your home and sighs at the windows. You are insured.' : 'You stop paying. The house feels exactly the same, which is how they get you.';
  },
  month(sim) {
    const o = ordOf(sim);
    if (o.insured) { if (canPay(sim, 0.06)) charge(sim, 0.06); else o.insured = false; }
    return undefined;
  },
  chance(sim) {
    const s = sim.state;
    const o = ordOf(sim);
    if (!adult(sim) || o.suit) return undefined;
    const rng = rngOf(sim, 'sued');
    const often = byRegion(s.region, { us: 2.2, uk: 1, de: 0.8 });
    const reasons: [boolean, string, string, number][] = [
      [Boolean(s.player.assets?.vehicle), 'the bump at the lights', 'A bump at the lights, hardly a scratch. The other driver now has a neck.', 9],
      [Boolean(s.property?.owned.length), 'the stairs in the house you let', 'The stairs in the house you let have been the subject of a letter. Two letters.', 14],
      [Boolean(s.business?.companies.some((c) => c.playerManaged && c.status === 'operating')), 'what your business sold', 'A customer, a product, and a rash.', 18],
      [s.player.assets?.housing.tenure !== 'renting', 'your front step', 'The man who came to read the meter met your front step, and then your path.', 7],
    ];
    const open = reasons.filter((r) => r[0]);
    if (!open.length || !yearly(rng, 0.05 * often)) return undefined;
    const r = rng.pick(open);
    const by = person(sim, rng, { from: 24, to: 68 });
    o.suit = { by: `${by.firstName} ${by.surname}`, npcId: by.id, about: r[1], worth: r[3] * (bigDamages(sim) ? 2.5 : 1), merit: rng.int(20, 85) };
    return suedCard(sim, `${r[2]} ${by.firstName} ${by.surname} would like ${price(sim, o.suit.worth)}, and has found a lawyer who would like it too.`);
  },
  answer(sim, _what, choice) {
    const o = ordOf(sim);
    const suit = o.suit;
    if (!suit) return { text: '' };
    o.suit = undefined;
    const rng = rngOf(sim, `suit:${suit.npcId}`);
    if (choice === 'insurer') return { text: 'You post it to the insurers. Three letters later it has stopped being about you.' };
    if (choice === 'settle') { charge(sim, suit.worth * 0.45); return { text: `You pay ${price(sim, suit.worth * 0.45)}, and they pay for a very good dinner.` }; }
    if (choice === 'visit' && rng.chance(0.35 + knack(sim, 'empathy') * 0.25)) {
      bond(sim, suit.npcId, { liking: 25 });
      charge(sim, suit.worth * 0.1);
      return { text: `You take a cake. It turns out nobody had said sorry. You say it, and pay for the glasses, and that is that.` };
    }
    const lost = rng.chance(clamp(0.2 + suit.merit / 160 - knack(sim, 'publicSpeaking') * 0.1, 0.1, 0.8));
    if (lost) { charge(sim, suit.worth); feel(sim, { stress: 12, happiness: -8 }); note(sim, 'Sued, and lost', `You lost over ${suit.about}, and paid ${price(sim, suit.worth)}.`, { people: suit.npcId ? [suit.npcId] : [] }); }
    else feel(sim, { stress: 4, happiness: 3 });
    return { text: `${choice === 'visit' ? 'You take a cake. It is mentioned in court. ' : ''}${lost ? `You lose. It is ${price(sim, suit.worth)}, and they do not take instalments with a good grace.` : 'You win. The judge has a dry word for the neck, and you walk home feeling ten feet tall.'}` };
  },
};
