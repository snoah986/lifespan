/** The people over the fence: hedges, petitions and the quiz on Tuesdays. */
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { clamp, fullName, isAlive, playerAge, type Sim } from '../../engine/sim';
import { placeOf } from '../homeState';
import { knockNextDoor, neighboursOf } from '../homeLife';
import { bond, charge, deal, feel, give, he, him, his, knack, note, ordOf, ordView, paid, pick, price, rngOf, yearNow, yearly, type Chapter, type Deed } from './kit';
import { openClaim } from './claims';

const FEUDS = ['the hedge', 'the parking space', 'the drum kit', 'where the bins go', 'a tree and whose light it is', 'what your cat did'];
const CAUSES = [
  { kind: 'road', about: 'a crossing outside the school', won: 'There is a crossing now. You use it when you do not need to.', from: 1955 },
  { kind: 'library', about: 'the library they want to shut', won: 'The library stays open, two days a week, and has your photograph up by the toilets.', from: 1960 },
  { kind: 'factory', about: 'the smell from the glue works', won: 'The glue works puts a lid on it. You had stopped noticing, and now notice.', from: 1950 },
  { kind: 'safety', about: 'the street lights that have been out since spring', won: 'The lights come on, all at once, on a Tuesday. People come out to look.', from: 1945 },
] as const;

export const street: Chapter = {
  id: 'street',
  topic(sim) {
    if (playerAge(sim) < 16) return undefined;
    const o = ordView(sim.state).street;
    const foe = o.feud && sim.state.npcs[o.feud.npcId];
    const lines: string[] = [];
    const deeds: Deed[] = [];
    if (o.feud && foe) {
      lines.push(`You and ${foe.firstName} next door are not speaking, over ${o.feud.about}. ${o.feud.heat >= 60 ? 'It has reached the stage of photographs.' : o.feud.heat >= 30 ? 'You both take the long way to the bins.' : 'It could still be settled with a cake.'}`);
      deeds.push({ id: 'street:cake:', label: `Go round and make peace with ${foe.firstName}`, hint: 'Somebody has to.', reason: tooSoon(sim, 'feud_peace', MONTH) });
      deeds.push({ id: 'street:worse:', label: 'Make it worse', hint: 'You have some ideas about the hedge.', reason: tooSoon(sim, 'feud_worse', MONTH) });
      deeds.push({ id: 'street:sue:', label: 'Get a lawyer', hint: 'It would go in Claims. People have lost houses over hedges.', reason: ordView(sim.state).claims.some((c) => c.npcId === foe.id) ? 'It is already with the lawyers.' : o.feud.heat < 40 ? 'It has not got that bad.' : undefined });
    }
    if (o.campaign) {
      lines.push(`You are getting up a petition about ${o.campaign.about}. ${o.campaign.support >= 70 ? 'The council has started returning your calls.' : o.campaign.support >= 35 ? 'Half the street has signed.' : 'You have eleven names, and two of them are your own.'}`);
      deeds.push({ id: 'street:knock:', label: 'Knock on more doors', hint: 'With a clipboard.', reason: tooSoon(sim, 'campaign_knock', MONTH) });
      deeds.push({ id: 'street:council:', label: 'Take it to the council', hint: 'You get three minutes, and a glass of water.', reason: o.campaign.support < 30 ? 'You need more names than that.' : undefined });
    } else deeds.push({ id: 'street:start:', label: 'Start a petition', hint: 'There is always something.', reason: tooSoon(sim, 'campaign', 365) });
    if (o.quiz) {
      lines.push(`${o.quiz.name} play on Tuesdays. ${o.quiz.wins === 0 ? 'You have won nothing, together.' : o.quiz.wins === 1 ? 'You have won once, and mention it.' : `You have won ${o.quiz.wins === 2 ? 'twice' : `${o.quiz.wins} times`}. The Red Lion is watching you.`}`);
      deeds.push({ id: 'street:swot:', label: 'Read up on rivers', hint: 'It is always rivers.', reason: tooSoon(sim, 'quiz_swot', MONTH) }, { id: 'street:unquiz:', label: 'Leave the quiz team' });
    } else if (playerAge(sim) >= 18) deeds.push({ id: 'street:quiz:', label: 'Join a pub quiz team', hint: 'Tuesdays. They need somebody who knows about music.' });
    if (!lines.length) lines.push(neighboursOf(sim.state).length ? 'All quiet. Somebody is practising something, faintly.' : 'You do not know your neighbours yet.');
    return { id: 'street', title: 'Your street', lines, ...(foe ? { people: [foe.id] } : {}), deeds };
  },
  act(sim, what) {
    const o = ordOf(sim);
    const s = o.street;
    const rng = rngOf(sim, `street:${what}`);
    const foe = s.feud && sim.state.npcs[s.feud.npcId];
    if (what === 'cake' && s.feud && foe) {
      if (pace(sim, 'feud_peace', MONTH)) return 'Let the last cake settle.';
      if (rng.chance(clamp(0.75 - s.feud.heat / 130 + knack(sim, 'empathy') * 0.2, 0.08, 0.95))) { bond(sim, foe.id, { liking: 40, grudge: -40 }); s.feud = undefined; feel(sim, { happiness: 6, stress: -6 }); return `${foe.firstName} opens the door in slippers. It turns out neither of you can remember who started it. You are lent a drill.`; }
      s.feud.heat = clamp(s.feud.heat + 5, 0, 100);
      return 'The cake is on your own step in the morning. There is one slice out of it.';
    }
    if (what === 'worse' && s.feud && foe) { if (pace(sim, 'feud_worse', MONTH)) return 'One thing at a time.'; s.feud.heat = clamp(s.feud.heat + rng.int(12, 24), 0, 100); bond(sim, foe.id, { grudge: 20, liking: -15 }); feel(sim, { happiness: 3, stress: 4 }); return rng.pick(['You cut the hedge exactly along the line. It looks like half a haircut.', 'You buy wind chimes. You buy a great many.', 'You park with enormous care, eleven inches over.']); }
    if (what === 'sue' && s.feud && foe) { openClaim(sim, { kind: 'accident', against: fullName(foe), npcId: foe.id, story: `It began with ${s.feud.about}. It has not ended.`, worth: rng.int(3, 10), merit: rng.int(25, 75), proof: 35 }); s.feud.heat = 100; return 'It is in Claims now. There is a surveyor in the garden with a long tape.'; }
    if (what === 'start') { if (s.campaign || pace(sim, 'campaign', 365)) return 'One cause at a time.'; const c = rng.pick(CAUSES.filter((x) => x.from <= yearNow(sim))); s.campaign = { about: c.about, kind: c.kind, support: 8, since: sim.state.day, area: sim.state.player.neighbourhood }; return `It is about ${c.about}. You buy a clipboard, and feel your posture change.`; }
    if (what === 'knock' && s.campaign) { if (pace(sim, 'campaign_knock', MONTH)) return 'They have seen you this month.'; s.campaign.support = clamp(s.campaign.support + Math.round(rng.int(9, 20) + knack(sim, 'charisma') * 8), 0, 100); for (const n of neighboursOf(sim.state)) bond(sim, n.npc.id, { liking: 2 }); return rng.pick(['A man in a vest signs without reading it. He would sign anything.', 'You meet eleven people and a parrot. The parrot is against.', 'Somebody asks you in, and tells you about the war. They sign.']); }
    if (what === 'council' && s.campaign) {
      const c = s.campaign;
      s.campaign = undefined;
      if (rng.chance(clamp(c.support / 110 + knack(sim, 'publicSpeaking') * 0.12, 0.05, 0.92))) {
        for (const n of neighboursOf(sim.state)) bond(sim, n.npc.id, { liking: 12 });
        feel(sim, { happiness: 9 });
        note(sim, 'You won', `You got up a petition about ${c.about}, and it worked. ${CAUSES.find((x) => x.about === c.about)!.won}`, { weight: 4 });
        return CAUSES.find((x) => x.about === c.about)!.won;
      }
      feel(sim, { happiness: -3 });
      return 'You get three minutes. A councillor eats a sandwich during two of them. They will look into it, which is a place things go.';
    }
    if (what === 'quiz') { s.quiz = { name: rng.pick(['Quizzy Rascals', 'The Wrong Answers', 'Agatha Quiztie', 'Let’s Get Fizzical', 'Two Teachers and a Plumber']), since: sim.state.day, wins: 0, form: 30 }; return `You are ${s.quiz.name}. You did not choose the name. Nobody will say who did.`; }
    if (what === 'swot' && s.quiz) { if (pace(sim, 'quiz_swot', MONTH)) return 'Your head is full.'; s.quiz.form = clamp(s.quiz.form + 8 + knack(sim, 'memory') * 4, 0, 100); return 'You now know the four longest rivers, and wait for somebody to ask.'; }
    if (what === 'unquiz') { s.quiz = undefined; return 'You leave the team. They win the following week.'; }
    return '';
  },
  month(sim) {
    const s = ordOf(sim).street;
    const rng = rngOf(sim, 'street');
    if (s.feud) { const foe = sim.state.npcs[s.feud.npcId]; if (!foe || !isAlive(foe) || !neighboursOf(sim.state).some((n) => n.npc.id === foe.id)) s.feud = undefined; else feel(sim, { stress: s.feud.heat >= 50 ? 3 : 1 }); }
    if (s.quiz) {
      s.quiz.form = clamp(s.quiz.form + 1, 0, 80);
      if (rng.chance(0.02 + s.quiz.form / 900)) {
        s.quiz.wins++;
        give(sim, 0.05);
        feel(sim, { happiness: 3 });
        if (s.quiz.wins === 5) return deal(sim, 'street:final', 'The city final', `${s.quiz.name} have won five times, and are in the city final against a team of actual librarians. On the last question, one of them is quite clearly looking at something under the table.`, [pick('tell', 'Tell the quizmaster', 'In front of everybody.'), pick('beat', 'Beat them anyway', 'It is the principle.'), pick('look', 'Look under your own table', 'Somebody has left an encyclopaedia there.')]);
        note(sim, 'You won the quiz', `${s.quiz.name} won on a tie-break about ${rng.pick(['rivers', 'the periodic table', 'the wives of kings', 'a song from 1962'])}.`, { weight: 1, kind: 'system' });
      }
    }
    return undefined;
  },
  chance(sim) {
    const s = ordOf(sim).street;
    if (playerAge(sim) < 18 || s.feud || ['cell', 'barracks', 'care'].includes(placeOf(sim.state).status)) return undefined;
    const rng = rngOf(sim, 'feud');
    if (!yearly(rng, 0.06)) return undefined;
    if (!neighboursOf(sim.state).length) knockNextDoor(sim);
    const n = neighboursOf(sim.state).find((x) => isAlive(x.npc));
    if (!n) return undefined;
    const about = rng.pick(FEUDS);
    return deal(sim, `street:feud`, `About ${about}`, `${fullName(n.npc)} next door would like a word about ${about}. ${he(n.npc) === 'she' ? 'She' : 'He'} has brought ${rng.pick(['a ruler', 'a photograph', 'a copy of the deeds', his(n.npc) + ' brother'])}.`, [
      pick('give', `Let ${him(n.npc)} have it`, 'It is only a hedge.'), pick(`fight_${FEUDS.indexOf(about)}`, 'Stand your ground', 'It is never only a hedge.'), paid(sim, 'pay', 'Offer to pay half', 0.5),
    ], { neighbour: n.npc.id });
  },
  answer(sim, what, choice, card) {
    const o = ordOf(sim);
    const rng = rngOf(sim, `street:${what}:${choice}`);
    if (what === 'final') {
      const win = choice === 'tell' ? true : rng.chance(choice === 'look' ? 0.7 : 0.45 + knack(sim, 'memory') * 0.25);
      if (win) { give(sim, 1.5); feel(sim, { happiness: 8 }); note(sim, 'City quiz champions', `${o.street.quiz?.name ?? 'Your team'} beat four librarians in the final.`, { weight: 4 }); }
      if (o.street.quiz) o.street.quiz.wins++;
      return { text: choice === 'tell' ? 'There is a silence such as only librarians can make. You are given the cup, and no applause.' : win ? `You win, by one. ${price(sim, 1.5)} and a cup with somebody else’s name on it. ${choice === 'look' ? 'You never mention the encyclopaedia.' : ''}` : 'You lose, by one, to a woman who knows the Latin for everything.' };
    }
    const id = card.roles.neighbour;
    if (!id) return { text: '' };
    if (choice === 'give') { bond(sim, id, { liking: 15 }); return { text: 'You let it go. By the weekend you have been given tomatoes.' }; }
    if (choice === 'pay') { charge(sim, 0.5); bond(sim, id, { liking: 8 }); return { text: 'You pay half. You both feel you were robbed, which is how you can tell it was fair.' }; }
    o.street.feud = { npcId: id, about: FEUDS[Number(choice.split('_')[1] ?? 0)] ?? 'the hedge', heat: 30, since: sim.state.day };
    bond(sim, id, { liking: -30, grudge: 25 });
    return { text: 'Words are said over the fence. Two of them are new to the street.' };
  },
};
