/**
 * What the crime page says, in words: who the player runs with, where, what is on offer and what it risks, and what
 * could be proved. Reads the save and nothing else; if there is nothing to say, a part is simply missing.
 */
import { yearOfDay, yearsBetween } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import { playerAge, type Sim } from '../engine/sim';
import { offenceName } from '../systems/youthJustice';
import { canCharge, evidenceAgainst } from '../systems/localJustice';
import { activeMembers, adjacent, beefWith, crewTitle, crewsIn, crewsNear, faceOf, groundOf, liveCrews, rankName } from '../world/crews';
import { currentTie } from '../world/streets';
import { areaNow } from '../world/areas';
import { belongingWords, closestCrew, withArticle } from './belonging';
import { beefLines } from './beef';
import { linePage } from './countyLines';
import { rankTitle } from './types';
import { climbBlocker, linkOf, placeFor } from './street';
import { homeCell, myCrew } from './streetCore';
import { rungName, sceneNow } from './musicExit';

export interface PersonLine { id: string; name: string; what: string; how: string; met: boolean }
export interface StreetView {
  /** One sentence under the title. */
  standing: string;
  inLife: boolean;
  crew?: { name: string; ground: string; you: string; since: number; next?: string };
  people: PersonLine[];
  /** Your own recruited people (driver, lookout…), when they are not already listed. */
  link?: string;
  /** Who has hurt whom, and what was said about it. */
  beef: { name: string; score: string; said: string[] }[];
  /** Lines out of the city, worked or run. */
  lines: string[];
  /** Everybody with a name round here, for somebody who only lives here. */
  crews: { name: string; ground: string; how: string }[];
  across: { name: string; ground: string; how: string }[];
  /** Who holds the streets where the player lives, in plain words. */
  where: string[];
  against?: { text: string; hot: boolean };
  money?: string;
  carrying: boolean;
  music?: string;
  news: string[];
}

const loyaltyWord = (n: number) => (n >= 80 ? 'would not talk' : n >= 60 ? 'solid' : n >= 40 ? 'reliable enough' : n >= 20 ? 'looking elsewhere' : 'about to talk');
const likes = (n: number) => (n >= 50 ? 'a friend' : n >= 20 ? 'on your side' : n > -10 ? 'polite to you' : 'does not like you');

export function heatWords(heat: number): string {
  return heat <= 5 ? 'The police are not thinking about you.' : heat < 25 ? 'Your name has come up once or twice.' : heat < 50 ? 'They know your name and ask after you.' : heat < 75 ? 'Somebody is building a file.' : 'They are coming; it is a matter of which morning.';
}

const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function streetView(sim: Sim): StreetView {
  const s = sim.state;
  const st = s.streets;
  const c = s.player.paths.crime;
  const crew = myCrew(sim);
  const tie = currentTie(st);
  const today = s.day;
  const people: PersonLine[] = [];
  const seen = new Set<string>();
  const role = new Map((c.crew ?? []).map((m) => [m.npcId, m]));
  if (crew) for (const m of [...activeMembers(crew)].sort((a, b) => b.rank - a.rank)) {
    const f = faceOf(sim, m.npcId);
    if (!f) continue;
    seen.add(m.npcId);
    const own = role.get(m.npcId);
    people.push({ id: m.npcId, name: `${f.firstName} ${f.surname}`, met: Boolean(f.npc), what: `${rankName(sim.content, crew, m.rank, f.sex)}, ${yearsBetween(f.birthDay, today)}${own ? `, your ${own.role}` : ''}`, how: own ? loyaltyWord(own.loyalty) : f.npc?.bond === 'family' ? 'family' : f.npc ? likes(f.npc.relationship) : 'you know the name, not the person' });
  }
  if (c.active || c.busy) for (const m of c.crew ?? []) {
    const npc = s.npcs[m.npcId];
    if (!npc || seen.has(m.npcId) || npc.deathDay !== undefined) continue;
    people.push({ id: m.npcId, name: `${npc.firstName} ${npc.surname}`, met: true, what: `your ${m.role}${m.lieutenant ? ', runs people for you' : ''}, ${yearsBetween(npc.birthDay, today)}`, how: loyaltyWord(m.loyalty) });
  }
  const link = linkOf(sim);
  const home = s.player.neighbourhood;
  const area = areaNow(sim, home);
  const where: string[] = [];
  const door = homeCell(sim);
  const holders = s.crimeWorld ? crewsIn(sim, home) : [];
  if (door && s.crimeWorld) {
    const mine = holders.filter((x) => x.id !== crew?.id);
    if (mine.length) where.push(...mine.map((x) => `${upper(crewTitle(x))} hold streets in ${home}. Their ground is ${groundOf(sim, x)}.`));
    else if (!crew) {
      const near = crewsNear(sim, home)[0];
      where.push(near ? `Nobody holds your streets. ${crewTitle(near)} are the nearest, in ${groundOf(sim, near)}.` : `Nobody holds ${door.label === home ? home : `${door.label} or anywhere touching it`}.`);
    }
    const cell = s.crimeWorld.cells.find((x) => x.cellId === door.id);
    if (cell?.contested) where.push('There is trouble over your streets at the moment. People are going the long way round.');
  }
  if (area) where.push(area.violenceBp >= 5_500 ? `${home} is a rough place to be out in after dark.` : area.violenceBp >= 3_500 ? `${home} is rough in places, and everyone here knows which places.` : `${home} is mostly quiet.`);

  const across = crew
    ? liveCrews(sim).filter((x) => x.id !== crew.id && (beefWith(crew, x.id) || crew.alliances.includes(x.id) || adjacent(sim, crew, x))).map((x) => {
        const b = beefWith(crew, x.id);
        return { heat: b?.heat ?? 0, name: crewTitle(x), ground: groundOf(sim, x), how: b ? (b.heat >= 60 ? `at war with yours since ${yearOfDay(b.sinceDay)}` : b.heat >= 30 ? 'bad blood' : 'an old grievance') : crew.alliances.includes(x.id) ? 'friendly' : 'next door, and quiet' };
      }).sort((a, b) => b.heat - a.heat).slice(0, 4).map(({ name, ground, how }) => ({ name, ground, how }))
    : [];

  const basis = evidenceAgainst(sim);
  const against = c.active || c.heat > 5 || canCharge(basis)
    ? { hot: c.heat >= 50, text: `${canCharge(basis) && c.heat < 25 ? 'Nobody is pushing it yet, but it is written down.' : heatWords(c.heat)}${canCharge(basis) ? ` What they could put in front of a court: ${basis.item ? offenceName(sim) : 'something with your name on it'}, on ${basis.strength >= 110 ? 'strong evidence' : basis.strength >= 60 ? 'decent evidence' : 'thin evidence'}.` : c.active ? ' They can prove nothing, so far.' : ''}` }
    : undefined;

  const climb = c.active ? climbBlocker(sim, c.rank + 1) : undefined;
  const best = !crew && s.crimeWorld ? closestCrew(sim) : undefined;
  const why = best && best.score >= 15 && (c.active || best.inputs.familyInCrew || best.inputs.friendsInCrew) ? belongingWords(sim, best.crew, best.inputs) : [];
  const age = playerAge(sim);
  const standing = c.busy === 'prison' ? `Inside until ${yearOfDay(c.busyUntil ?? today)}. What you can do in there is under Custody.`
    : tie && crew && age < 18 ? `You are ${age}, and adults are sending you to do things. There is a way out below, and it works.`
      : crew && tie ? `You run with ${crew.name}, as ${withArticle(rankName(sim.content, crew, tie.rank, s.player.sex))}.`
        : c.active ? `${st?.route === 'outsider' ? 'You sell to people like yourself and answer to nobody local' : 'You work for yourself'}. In the trade you are known as: ${rankTitle('crime', c, s.region).toLowerCase()}.${why.length ? ` ${crewTitle(best!.crew)} know that ${why.slice(0, 2).join(' and ')}.` : ''}`
          : st?.grooming ? 'Somebody older has been very kind to you lately.'
            : (c.convictions ?? 0) > 0 || (st?.ties.length ?? 0) > 0 ? 'You are out of it. The record is not.'
              : 'Not your world. You have heard the same stories as everybody else.';
  const m = st?.music;
  return {
    standing, inLife: c.active || Boolean(tie),
    ...(crew && tie ? { crew: { name: crewTitle(crew), ground: groundOf(sim, crew), you: withArticle(rankName(sim.content, crew, tie.rank, s.player.sex)), since: yearOfDay(tie.joinedDay), ...(climb ? { next: climb } : {}) } } : {}),
    people,
    ...(link && c.active && !tie ? { link: `${link.firstName} ${link.surname}, ${link.occupation ?? 'who supplies you'}${climb ? `. ${climb}` : '.'}` } : {}),
    across, where, beef: beefLines(sim), lines: linePage(sim), crews: roundHere(sim, crew?.id),
    ...(against ? { against } : {}),
    ...(c.stash && c.stash.units > 0n ? { money: `${formatMoney(c.stash, { date: today })} in cash that has no explanation. If they come, it goes.` } : {}),
    carrying: st?.knife?.carrying ?? false,
    ...(m ? { music: m.outDay !== undefined ? 'The music got you out. It still has you up at two in the morning, for better reasons.' : `As far as ${rungName(sim, m)}${m.releases.length ? `, with ${m.releases.length} track${m.releases.length === 1 ? '' : 's'} out` : ''}. ${sceneNow(sim)?.ladder[m.rung + 1] ? `Next: ${sceneNow(sim)!.ladder[m.rung + 1]}.` : ''}` } : {}),
    news: (st?.news ?? []).filter((n) => today - n.day < 3 * 365 && (n.crewId === crew?.id || n.district === home || crewsNearIds(sim, home).has(n.crewId ?? ''))).slice(-3).reverse().map((n) => n.text),
  };
}
/** The crews whose ground touches the player's, and who they are not speaking to. */
function roundHere(sim: Sim, mine: string | undefined): StreetView['crews'] {
  if (!sim.state.crimeWorld) return [];
  return crewsNear(sim, sim.state.player.neighbourhood).filter((x) => x.id !== mine).slice(0, 5).map((x) => {
    const worst = [...x.beefs].sort((a, b) => b.heat - a.heat)[0];
    const them = worst && worst.heat >= 20 ? liveCrews(sim).find((c) => c.id === worst.crewId) : undefined;
    const n = activeMembers(x).length;
    const size = n >= 6 ? 'Everybody knows somebody in it' : n >= 3 ? 'A handful of them' : 'Hardly anybody left in it';
    return { name: crewTitle(x), ground: groundOf(sim, x), how: `${size}${them ? `, and ${worst!.heat >= 60 ? 'at war with' : 'not speaking to'} ${them.name}` : ''}.` };
  });
}
function crewsNearIds(sim: Sim, home: string): Set<string> {
  return new Set(sim.state.crimeWorld ? crewsNear(sim, home).map((c) => c.id) : []);
}

/** Where a job would happen this month and what it risks, in words, for its button. */
export function jobWords(sim: Sim, actionId: string, risk: { heat: number; odds: number; danger?: number } | undefined): string {
  if (!risk) return '';
  const place = placeFor(sim, actionId.replace('crime_op_', ''));
  const owner = place.owner && place.owner.id !== myCrew(sim)?.id ? ` ${crewTitle(place.owner)} hold it.` : '';
  const chance = risk.odds >= 0.78 ? 'Usually comes off.' : risk.odds >= 0.6 ? 'Comes off more often than not.' : risk.odds >= 0.45 ? 'About even.' : 'More likely to go wrong.';
  const noise = risk.heat >= 24 ? ' Every detective in the city would work it.' : risk.heat >= 13 ? ' It would be investigated properly.' : risk.heat >= 7 ? ' It would be written down.' : '';
  const hurt = risk.danger && risk.danger >= 0.05 ? ' Somebody could be hurt.' : '';
  return `${upper(place.label)}.${owner} ${chance}${noise}${hurt}`;
}
