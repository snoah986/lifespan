/**
 * Old lives come up again (owner request: baked-in history). About every third year something somebody else did in this
 * world reaches the person living in it now: a law with a birthday, a firm that is hiring, a box in a police basement,
 * a street nobody can afford. Each is a real fact with a real effect, and each comes up once.
 */
import { yearOfDay } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { multiply, neg, formatMoney } from '../engine/money';
import { createRng } from '../engine/rng';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import type { Card, CardChoice } from '../engine/state';
import { bringIn } from '../systems/lawmaking';
import { startJob } from '../systems/career';
import type { StatuteId } from '../systems/statutes';
import { lifeKey, universeOf, type WorldFact } from './record';

const CARD = 'worldecho_';
const YEARS_APART = 3;
const CHANCE = 0.42;

/** Facts left by somebody who is not the player. */
export const inherited = (sim: Pick<Sim, 'state'>): WorldFact[] => (sim.state.universe?.facts ?? []).filter((f) => f.lifeId !== lifeKey(sim.state.player));
const whose = (sim: Sim, f: WorldFact): string => sim.state.universe?.lives.find((l) => l.id === f.lifeId)?.name ?? 'somebody before your time';
const weeks = (sim: Sim, n: number) => multiply(sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day), n);
const about = (sim: Sim, n: number) => formatMoney(weeks(sim, n), { date: sim.state.day });

interface Echo { title: string; body: string; choices: CardChoice[] }
function tell(sim: Sim, f: WorldFact): Echo | undefined {
  const age = playerAge(sim);
  const years = yearOfDay(sim.state.day) - yearOfDay(f.day);
  const who = whose(sim, f);
  const here = f.city === undefined || f.city === sim.state.city;
  if (f.country !== sim.state.country || !here) return undefined;
  switch (f.kind) {
    case 'law':
      if (!f.open || age < 16 || years < 5) return undefined;
      return { title: `${years} years of it`, body: `“${f.title}” has been the law since ${yearOfDay(f.day)}, when ${who} brought it in. ${f.text} There is a march for it and a march against it, and they have been given the same street.`, choices: [
        { id: 'keep', label: 'March to keep it', hint: 'Calms things down a little.' }, { id: 'scrap', label: 'March to scrap it', hint: 'Now and then a march works.' }, { id: 'home', label: 'Go round the other way', hint: 'You have shopping.' },
      ] };
    case 'business':
      if (!f.open || age < 18) return undefined;
      return sim.state.player.job
        ? { title: `${f.title} is still going`, body: `${f.text} There is a photograph of ${who} in the lobby, looking at the lift. They are selling a few shares to the public.`, choices: [{ id: 'buy', label: 'Buy a few', hint: `Costs about ${about(sim, 3)}. It may grow. It may not.` }, { id: 'leave', label: 'Leave it', hint: 'You do not own a lobby.' }] }
        : { title: `${f.title} is hiring`, body: `${f.text} There is a photograph of ${who} in the lobby, looking at the lift. They want people for the office, and you need the work.`, choices: [{ id: 'apply', label: 'Go in and ask', hint: 'An office job, starting at the bottom.' }, { id: 'leave', label: 'Walk past', hint: 'Something else will turn up.' }] };
    case 'case':
      if (!f.open || age < 16 || years < 6) return undefined;
      return { title: f.title, body: `The paper runs it again: ${years} years, and nobody charged. ${f.text} You have walked past the place a hundred times. There is a number to ring.`, choices: [
        { id: 'ask', label: 'Ask around the neighbours', hint: 'Old people remember. Some of them would rather not.' }, { id: 'ring', label: 'Ring with a thing you once heard', hint: 'It is probably nothing.' }, { id: 'leave', label: 'Turn the page', hint: 'It was a long time ago.' },
      ] };
    case 'area':
      if (!f.open || f.area !== sim.state.player.neighbourhood || age < 18) return undefined;
      return f.ref.endsWith(':dear')
        ? { title: `What happened to ${f.area}`, body: `${f.text} The man who had the shop on the corner is moving out today, and he wants to tell somebody about it.`, choices: [{ id: 'help', label: 'Help him load the van', hint: 'Takes a morning.' }, { id: 'nod', label: 'Nod, and keep walking', hint: 'You moved here too.' }] }
        : { title: `What happened to ${f.area}`, body: `${f.text} Some people on your road have paint, a ladder and no permission.`, choices: [{ id: 'help', label: 'Take a brush', hint: 'It may not be legal. It will be yellow.' }, { id: 'nod', label: 'Wish them luck', hint: 'They will need it.' }] };
    case 'war':
      if (years < 8 || age < 8) return undefined;
      return { title: `They read the names out`, body: `${years} years since ${f.title.replace(/^The/, 'the')} began. ${f.text} An old soldier is standing by himself at the back with his medals on the wrong side.`, choices: [{ id: 'talk', label: 'Go and stand with him', hint: 'You do not have to say anything.' }, { id: 'watch', label: 'Watch from where you are', hint: 'Keep your hat off.' }] };
    case 'life':
      if (years < 40 || age < 10) return undefined;
      return { title: 'A name on a wall', body: `There is a new plaque on a house in ${f.area}: ${f.title}. Somebody has already drawn a moustache on it, and somebody is already cleaning it off.`, choices: [{ id: 'read', label: 'Find out who they were', hint: 'The library has a folder.' }, { id: 'pass', label: 'Walk on', hint: 'There are a lot of walls.' }] };
    case 'leader':
      if (!f.ref.includes(':rule:') || age < 12) return undefined;
      return { title: 'The years nobody talks about', body: `${f.text} Your class, or your office, or your bus, goes quiet when ${who} is mentioned. An old woman says she still has the list.`, choices: [{ id: 'ask', label: 'Ask to see the list', hint: 'It is quite long.' }, { id: 'quiet', label: 'Go quiet as well', hint: 'It is easy to do.' }] };
    default: return undefined;
  }
}

/** Once a year, perhaps: something from before. */
export function echoFromBefore(sim: Sim): Card[] {
  const s = sim.state;
  const old = inherited(sim);
  if (!old.length || s.queue.length > 2) return [];
  const u = universeOf(s);
  const seen = (u.echoed ??= {});
  const lastOne = Math.max(0, ...Object.entries(seen).filter(([k]) => k.startsWith(`${lifeKey(s.player)}|`)).map(([, d]) => d));
  if (lastOne && s.day - lastOne < YEARS_APART * 365) return [];
  const rng = createRng(`${s.seed}:worldecho:${yearOfDay(s.day)}`, 'events');
  if (!rng.chance(CHANCE)) return [];
  const ready = old.filter((f) => seen[`${lifeKey(s.player)}|${f.ref}`] === undefined).flatMap((f) => { const t = tell(sim, f); return t ? [{ f, t }] : []; });
  if (!ready.length) return [];
  const { f, t } = rng.pick(ready);
  seen[`${lifeKey(s.player)}|${f.ref}`] = s.day;
  const card = systemCard(sim, 'worldecho', { title: t.title, body: t.body, category: 'world', interrupt: 'people', significance: 3, choices: t.choices });
  card.eventId = `${CARD}${f.ref}`;
  return [card];
}

export function resolveWorldEcho(sim: Sim, card: Card, choice: string): string | undefined {
  if (!card.eventId.startsWith(CARD)) return undefined;
  const s = sim.state;
  const p = s.player;
  const f = s.universe?.facts.find((x) => x.ref === card.eventId.slice(CARD.length));
  if (!f) return 'It turns out to be nothing.';
  const rng = createRng(`${s.seed}:worldecho-answer:${card.id}:${s.day}`, 'events');
  const feel = (happy: number, stress = 0) => { p.happiness = clamp(p.happiness + happy, 0, 100); p.stress = clamp(p.stress + stress, 0, 100); };
  const who = whose(sim, f);
  const say = (text: string): string => { log(sim, { kind: 'milestone', title: card.title, text, eventId: card.eventId, significance: 3 }); return text; };
  switch (`${f.kind}:${choice}`) {
    case 'law:keep': feel(3); s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp - 40, -5000, 5000); return say('You carry one end of a banner for four miles. It stays the law. Your half of the banner said “AND”.');
    case 'law:scrap': {
      const id = f.ref.split(':')[2] as StatuteId;
      if (rng.chance(0.2)) { feel(10); bringIn(sim, id, 'as_is', 'vote'); f.text = `${f.text} It was scrapped in ${yearOfDay(s.day)}, after a march.`; return say(`A million people, and you were one of them. By the winter it is gone. ${who} would have been furious.`); }
      feel(2, 2); s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 40, -5000, 5000);
      return say('It is a very good march. The law is still there on Monday, looking rested.');
    }
    case 'law:home': return say('You go round by the canal. You can hear both sides from there, and they sound exactly alike.');
    case 'business:apply': { const told = startJob(sim, 'office_clerk', 0); return say(`They ask what you know about ${who}. You say you like the photograph, and that seems to do it. ${told}`); }
    case 'business:buy': {
      if (p.money.units < weeks(sim, 3).units) return say('You look at the price, and then at your money, and then at the lift.');
      addMoney(sim, neg(weeks(sim, 3)));
      if (rng.chance(0.55)) { addMoney(sim, weeks(sim, rng.int(4, 9))); feel(5); return say(`They go up, and you sell before Christmas. You feel you ought to thank the photograph of ${who}.`); }
      feel(-3); return say('They go down slowly and politely, like a lift. You keep the certificate. It has a nice border.');
    }
    case 'case:ask':
      if (rng.chance(0.3)) { f.open = undefined; f.endedDay = s.day; f.text = `Solved in ${yearOfDay(s.day)}, after somebody asked the right neighbour.`; addMoney(sim, weeks(sim, 5)); feel(8, 4); if (!p.flags.includes('solved_an_old_case')) p.flags.push('solved_an_old_case'); return say('A woman of ninety has been waiting all this time for somebody to ask her. She gives you a name, and then a cup of tea. There is a reward, and a trial.'); }
      feel(0, 4); return say('Three doors close quite gently. At the fourth, a man says you want to be careful, and he is not being unkind.');
    case 'case:ring': feel(2); return say('They thank you and give you a number for your number. It goes in the box with the others.');
    case 'area:help': feel(6); if (f.ref.endsWith(':hard')) s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp - 20, -5000, 5000); return say(f.ref.endsWith(':dear') ? 'He tells you who lived in every house, in order, with the van running. At the end he gives you the bell off the shop door.' : 'By evening the whole end of the road is yellow. The council sends a letter, and then a photographer.');
    case 'war:talk': feel(5); return say('He does not say anything either, for ten minutes. Then he tells you what they had for breakfast that day.');
    case 'life:read': feel(3); return say(`You read the folder until they put the lights out. ${f.text} It takes up less room than you would think, a whole life.`);
    case 'leader:ask': feel(-2, 5); if (!p.flags.includes('read_the_list')) p.flags.push('read_the_list'); return say('It is in a biscuit tin. She has written each one out by hand, and she says them aloud as you read, so that it takes all afternoon.');
    default: return say('You leave it. It was here before you were, and it will manage.');
  }
}
