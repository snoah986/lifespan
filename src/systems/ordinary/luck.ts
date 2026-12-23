/** The lottery and what came before it, the quiz show, and the thing in the loft. */
import { MONTH } from '../../engine/pace';
import { add, zero } from '../../engine/money';
import { addMoney, playerAge, type Sim } from '../../engine/sim';
import type { Card } from '../../engine/state';
import { byRegion } from '../../world/countries';
import { createHeirloom } from '../heirlooms';
import { adult, charge, deal, feel, give, note, ordOf, ordView, paid, percent, pick, price, rngOf, short, show, weeks, yearNow, yearly, type Chapter, type Deed } from './kit';

const FLUTTER = 0.03;
const game = (sim: Sim): string | undefined => byRegion(sim.state.region, {
  uk: yearNow(sim) >= 1995 ? 'the lottery' : 'the football pools',
  us: yearNow(sim) >= 1967 ? 'the state lottery' : 'the sweepstake at the corner shop',
  de: yearNow(sim) >= 1955 ? 'the lotto' : 'the class lottery',
});
const bondsOpen = (sim: Sim): boolean => byRegion(sim.state.region, { uk: yearNow(sim) >= 1957, us: false, de: false });

const QUESTIONS: readonly { q: string; a: string[]; right: number }[] = [
  { q: 'Which planet is closest to the sun?', a: ['Venus', 'Mercury', 'Mars'], right: 1 },
  { q: 'How many sides has a hexagon?', a: ['Six', 'Seven', 'Eight'], right: 0 },
  { q: 'Which river runs through Paris?', a: ['The Rhône', 'The Loire', 'The Seine'], right: 2 },
  { q: 'What is the hardest natural substance?', a: ['Quartz', 'Diamond', 'Granite'], right: 1 },
  { q: 'Who wrote “Great Expectations”?', a: ['Charles Dickens', 'Thomas Hardy', 'George Eliot'], right: 0 },
  { q: 'Which ocean is the largest?', a: ['The Atlantic', 'The Indian', 'The Pacific'], right: 2 },
  { q: 'What does a baker’s dozen come to?', a: ['Eleven', 'Twelve', 'Thirteen'], right: 2 },
  { q: 'Which metal is liquid at room temperature?', a: ['Tin', 'Mercury', 'Lead'], right: 1 },
  { q: 'In which country is the city of Marrakesh?', a: ['Morocco', 'Egypt', 'Tunisia'], right: 0 },
  { q: 'How many strings has a violin?', a: ['Four', 'Five', 'Six'], right: 0 },
  { q: 'What is the capital of Australia?', a: ['Sydney', 'Melbourne', 'Canberra'], right: 2 },
  { q: 'Who painted the ceiling of the Sistine Chapel?', a: ['Raphael', 'Michelangelo', 'Leonardo'], right: 1 },
  { q: 'Which gas do plants take in from the air?', a: ['Oxygen', 'Nitrogen', 'Carbon dioxide'], right: 2 },
  { q: 'In what year did the Second World War begin?', a: ['1939', '1938', '1941'], right: 0 },
  { q: 'What is the square root of 144?', a: ['Eleven', 'Twelve', 'Fourteen'], right: 1 },
  { q: 'Which bone is the longest in the body?', a: ['The shin', 'The upper arm', 'The thigh'], right: 2 },
];
const LADDER = [0.5, 2, 7, 25, 90] as const;

function question(sim: Sim): Card {
  const show_ = ordOf(sim).show!;
  const rng = rngOf(sim, `question:${show_.rung}`);
  const open = QUESTIONS.map((_, i) => i).filter((i) => !show_.asked.includes(i));
  const i = rng.pick(open);
  show_.asked.push(i);
  const q = QUESTIONS[i]!;
  const has = show_.rung ? LADDER[show_.rung - 1]! : 0;
  return deal(sim, 'luck:question', `For ${price(sim, LADDER[show_.rung]!)}`, `${show_.rung === 0 ? 'The lights are very hot and the host has more teeth than you had expected. ' : ''}${q.q}`, [
    ...q.a.map((a, k) => pick(`a${i}_${k}`, a)),
    ...(has ? [pick('stop', `Stop, and take ${price(sim, has)}`, 'A wrong answer loses most of it.')] : []),
  ]);
}

export const luck: Chapter = {
  id: 'luck',
  topic(sim) {
    if (!adult(sim)) return undefined;
    const o = ordView(sim.state);
    const deeds: Deed[] = [
      o.tickets ? { id: 'luck:stop:', label: `Stop playing ${game(sim)}` } : { id: 'luck:play:', label: `Play ${game(sim)} every week`, hint: `${price(sim, FLUTTER)} a month. Somebody has to win it. It has never been anybody you know.` },
      ...(bondsOpen(sim) ? [{ id: 'luck:bond:', label: 'Buy premium bonds', hint: `${price(sim, 1)}. You keep the money, and may win some more.`, reason: short(sim, 1) }] : []),
      ...(o.bonds && o.bonds.units > 0n ? [{ id: 'luck:cash:', label: `Cash in your ${show(sim, o.bonds)} of bonds` }] : []),
      ...(yearNow(sim) >= 1956 ? [{ id: 'luck:apply:', label: 'Apply for a quiz show', hint: 'You shout the answers at home. Everybody does.', reason: o.show ? 'You are waiting to hear.' : undefined }] : []),
    ];
    return { id: 'luck', title: 'A bit of luck', lines: [o.tickets ? `You play ${game(sim)}, with the same numbers. You can never stop now, in case they come up.` : 'You do not play anything.', ...(o.show ? ['Your quiz show form is in somebody’s tray.'] : [])], deeds };
  },
  act(sim, what) {
    const o = ordOf(sim);
    switch (what) {
      case 'play': o.tickets = true; return 'Birthdays, a bus route, and the number of the house you grew up in.';
      case 'stop': o.tickets = false; return 'You stop. You check the numbers for a month afterwards, in secret.';
      case 'bond': { const w = weeks(sim, 1); charge(sim, 1); o.bonds = add(o.bonds ?? zero(w.currency), w); return 'You are given a certificate, and a small feeling every month.'; }
      case 'cash': addMoney(sim, o.bonds!); o.bonds = undefined; return 'They send it by return of post, which seems unlike them.';
      case 'apply': if (o.show) return 'They have your form.'; o.show = { rung: 0, asked: [], nextDay: sim.state.day + rngOf(sim, 'apply').int(60, 240) }; return 'Under “tell us something interesting about yourself”, you write four drafts and send the worst.';
      default: return '';
    }
  },
  month(sim) {
    const o = ordOf(sim);
    const rng = rngOf(sim, 'luck_month');
    if (o.tickets) {
      charge(sim, FLUTTER);
      const r = rng.next() * 12;
      if (r < 0.0006) {
        const n = rng.int(900, 6000);
        give(sim, n);
        o.windfall = sim.state.day;
        o.tickets = false;
        feel(sim, { happiness: 25 });
        note(sim, 'The numbers came up', `All of them. ${price(sim, n)}. You sat on the stairs with the ticket in a sandwich bag until it was light.`, { weight: 5 });
        return deal(sim, 'luck:jackpot', 'The numbers have come up', `All of them. Your numbers, in the wrong order, and then in the right one. ${price(sim, n)}. A man in a suit is going to ask whether you want your photograph taken.`, [pick('quiet', 'No photograph', 'Tell nobody. Buy better bread.'), pick('photo', 'Yes, with the big cheque', 'Everybody you have ever met will write.')]);
      }
      if (r < 0.012) { const n = rng.int(8, 40); give(sim, n); feel(sim, { happiness: 6 }); note(sim, 'A win', `${price(sim, n)} on ${game(sim)}. You told four people, and then wished you had told three.`); }
      else if (r < 0.14) { give(sim, 0.2); feel(sim, { happiness: 1 }); }
    }
    if (o.bonds && o.bonds.units > 0n && rng.chance(0.08)) { addMoney(sim, percent(o.bonds, rng.chance(0.02) ? 900n : 6n)); }
    if (o.show?.nextDay !== undefined && sim.state.day >= o.show.nextDay) {
      if (sim.state.day - o.show.nextDay > MONTH * 3 || !rng.chance(0.55)) { o.show = undefined; note(sim, 'Not this time', 'The quiz show thanks you for your form. It enjoyed the part about the ferret.', { weight: 2, kind: 'system' }); return undefined; }
      o.show.nextDay = undefined;
      return deal(sim, 'luck:show', 'You are on', 'The quiz show wants you in the studio a week on Thursday. Wear plain colours. Bring somebody who claps.', [pick('go', 'Go on', 'Five questions, and the money gets silly.'), pick('no', 'Lose your nerve')]);
    }
    return undefined;
  },
  chance(sim) {
    if (playerAge(sim) < 21) return undefined;
    const rng = rngOf(sim, 'loft');
    if (ordOf(sim).loft || !yearly(rng, 0.025)) return undefined;
    const item = rng.pick(['a clock with a mermaid on it', 'a violin with a label inside', 'a tin soldier in his original box', 'a small ugly vase with a mark on the bottom', 'a book signed by somebody dead']);
    ordOf(sim).loft = { what: item, worth: rng.chance(0.25) ? rng.int(20, 260) : rng.int(0, 2) };
    return deal(sim, 'luck:loft', 'In the loft', `You go up for the Christmas decorations and come down with ${item}. It belonged to somebody’s aunt. Nobody can agree whose.`, [paid(sim, 'expert', 'Have it valued', 0.3), pick('keep', 'Keep it in the family', 'It can be left to somebody.'), pick('sell', 'Sell it to the man with the van', 'He has a very open face.')]);
  },
  answer(sim, what, choice) {
    const o = ordOf(sim);
    const rng = rngOf(sim, `luck:${what}:${choice}`);
    if (what === 'jackpot') {
      if (choice === 'photo') { feel(sim, { happiness: 5, stress: 10 }); return { text: 'You hold a cheque the size of a door. By the weekend there are four hundred letters, and one from a man who says he is your twin.' }; }
      o.windfall = undefined;
      return { text: 'You tell nobody. You buy better bread. Your neighbour remarks on the bread.' };
    }
    if (what === 'show') { if (choice === 'no') { o.show = undefined; return { text: 'You say you have a cold. You watch it at home, and get all of them right.' }; } return { text: 'Somebody powders your forehead. Somebody counts backwards from five.', cards: [question(sim)] }; }
    if (what === 'question' && o.show) {
      const had = o.show.rung ? LADDER[o.show.rung - 1]! : 0;
      const over = (n: number, text: string) => { o.show = undefined; if (n) give(sim, n); if (n >= 20) o.windfall = sim.state.day; note(sim, 'On the quiz show', n ? `You went home with ${price(sim, n)}. Your ${rng.pick(['dentist', 'postman', 'old maths teacher'])} mentions it for years.` : 'You went out on a question everybody at home knew.', { weight: n >= 20 ? 5 : 3 }); feel(sim, { happiness: n ? Math.min(15, 4 + n / 8) : -4 }); return { text }; };
      if (choice === 'stop') return over(had, `You stop. The host shakes your hand and tells you what the next one was. You knew it.`);
      const [i, k] = choice.slice(1).split('_').map(Number) as [number, number];
      const q = QUESTIONS[i]!;
      if (k !== q.right) return over(had * 0.2, `There is a noise. The answer was: ${q.a[q.right]}. ${had ? 'You keep a fifth, and the pen.' : 'You keep the pen.'}`);
      o.show.rung++;
      if (o.show.rung >= LADDER.length) return over(LADDER.at(-1)!, 'There is a different noise, and paper falls out of the ceiling. The host appears to be crying. It is in the contract.');
      return { text: 'Correct. Somebody in the dark claps by themselves.', cards: [question(sim)] };
    }
    const item = o.loft;
    if (!item) return { text: '' };
    if (choice === 'keep') { createHeirloom(sim, { name: item.what.replace(/^(a|an) /, '').replace(/^./, (c) => c.toUpperCase()), kind: 'other', value: weeks(sim, item.worth), note: 'Found in the loft, among the decorations.' }); return { text: 'It goes on the mantelpiece. It can be left to somebody you want to puzzle.' }; }
    if (choice === 'sell') { give(sim, 0.4); return { text: item.worth > 10 ? 'He gives you a few notes and drives off rather fast. You see it on television in the spring.' : 'He gives you a few notes. He has overpaid, and will find out.' }; }
    charge(sim, 0.3);
    if (item.worth < 5) return { text: 'The expert is kind about it. There are nine million of them.' };
    give(sim, item.worth);
    o.windfall = sim.state.day;
    note(sim, 'Found in the loft', `${item.what.replace(/^./, (c) => c.toUpperCase())}, sold for ${price(sim, item.worth)}.`, { weight: 4 });
    return { text: `The expert goes very quiet and asks you to put it down gently. It makes ${price(sim, item.worth)}.` };
  },
};
