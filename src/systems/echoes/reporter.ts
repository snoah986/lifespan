/**
 * Newspapers investigate you (docs/CASES_REDESIGN.md, feature 2). A named reporter starts from one real thing you did
 * and speaks, month by month, to the real people who know about it. What gets printed depends on who talks, and who
 * talks depends on how you have treated them.
 */
import type { Incident } from '../../contracts/incidents';
import { yearOfDay } from '../../engine/calendar';
import { log, systemCard } from '../../engine/events';
import { ageOf, clamp, fullName, isAlive, newId, playerAge, type Sim } from '../../engine/sim';
import type { Card, GameState, Npc } from '../../engine/state';
import { inPrison } from '../../paths/paths';
import { remember } from '../../paths/streetCore';
import { byCountry } from '../../world/countries';
import { feedFame, isKnown, outletsNow } from '../fameLayer';
import { fileIncident } from '../investigation';
import { bond, cap, charge, feel, he, him, his, paid, person, pick } from '../ordinary/kit';
import { pressMercy } from '../statutes';
import { alive, candidates, deed, echoesOf, gravity, name, reopen, roll } from './coldCases';
import { tooLate } from './coldLaw';

export const STORY_CARD = 'story_';
const YEARS_BETWEEN = 7;
const MOST_STORIES = 3;
/** Enough for an editor to print it. */
const ENOUGH = 60;

export interface Story {
  id: string;
  incidentId: string;
  /** The reporter. */
  npcId: string;
  paper: string;
  stage: 'asked' | 'digging' | 'ready' | 'printed' | 'over';
  /** 0–100: how much of it they can stand up. */
  knows: number;
  day: number;
  due: number;
  /** People they have been to, and whether they talked. */
  talked: string[];
  quiet: string[];
  /** You were asked about one of them before they got there. */
  warned?: boolean;
  answer?: string;
  end?: string;
}

const storyIncident = (s: GameState, y: Story): Incident | undefined => s.incidents?.find((x) => x.id === y.incidentId);
export const storyLive = (s: GameState): Story | undefined => (s.echoes?.stories ?? []).find((y) => y.stage !== 'over');
const threads = (y: Story): string[] => [y.incidentId];
const TABLE = new Set<Incident['kind']>(['corruption', 'fraud', 'abuse_of_power', 'electoral_fraud', 'business_misconduct', 'war_crime', 'unlawful_order', 'negligence']);

/** How much a paper would want you: nobody, somebody, or somebody with power over other people. */
function worth(sim: Sim): number {
  if (sim.state.politics?.office || sim.state.politics?.regime || sim.state.realm) return 3;
  return isKnown(sim) ? 2 : (sim.state.business?.companies.length ?? 0) > 0 ? 1.5 : 1;
}

/** Everybody still alive who knows, and is not you. */
export function whoKnows(sim: Sim, x: Incident): Npc[] {
  return alive(sim, [...new Set([...x.victimIds, ...x.witnessIds, ...x.offenderIds])]).filter((n) => ageOf(n, sim.state.day) >= 18);
}

/** What you have done that a paper could stand up: real, unsettled, at least a year old, and somebody is left who knows. */
export function stories(sim: Sim): Incident[] {
  const s = sim.state;
  const used = new Set([...(s.echoes?.stories ?? []).map((y) => y.incidentId), ...(s.echoes?.cold ?? []).map((c) => c.incidentId), ...(s.echoes?.wrongs ?? []).map((w) => w.incidentId)]);
  return (s.incidents ?? []).filter((x) => {
    if (!x.offenderIds.includes(s.player.id) || used.has(x.id) || ['charged', 'tried'].includes(x.status) || (x.status === 'closed' && !s.echoes?.loose?.includes(x.id))) return false;
    if (s.day - x.day < 365 || (x.day - s.player.birthDay) / 365.25 < 18) return false;
    if (!TABLE.has(x.kind) && gravity(x) < (worth(sim) >= 2 ? 3 : 4)) return false;
    return whoKnows(sim, x).length > 0 || x.evidence.some((e) => e.kind === 'document' || e.kind === 'financial' || e.kind === 'recording');
  });
}

export function startStory(sim: Sim, x: Incident): Card {
  const s = sim.state;
  const rng = roll(sim, `story:${x.id}`);
  const outlets = outletsNow(sim).filter((o) => o.kind === 'broadsheet' || o.kind === 'tabloid' || o.kind === 'local_paper');
  const paper = outlets.length ? rng.weighted(outlets.map((o) => ({ item: o, weight: (o.kind === 'local_paper') === (worth(sim) < 2) ? 3 : 1 }))).name : 'the local paper';
  const who = person(sim, rng, { from: 28, to: 57, job: 'reporter', context: 'other', liking: 0 });
  const paperwork = x.evidence.filter((e) => ['document', 'financial', 'recording'].includes(e.kind)).length;
  const y: Story = { id: newId(sim, 'story'), incidentId: x.id, npcId: who.id, paper, stage: 'asked', knows: 15 + Math.min(20, paperwork * 10), day: s.day, due: s.day, talked: [], quiet: [] };
  (echoesOf(sim).stories ??= []).push(y);
  const others = alive(sim, x.offenderIds).filter((n) => ageOf(n, s.day) >= 18);
  const card = systemCard(sim, `${STORY_CARD}asked:${y.id}`, {
    title: `${who.firstName} from ${paper}`, category: 'justice', interrupt: 'danger', significance: 4,
    body: `A reporter called ${fullName(who)} would like a word about ${yearOfDay(x.day)}. “${deed(x)}.” ${paperwork ? `${cap(he(who))} has one piece of paper, and reads you the date off the top of it.` : `${cap(he(who))} has a first name and a street, and is honest about that being all.`} ${cap(he(who))} will be talking to other people. ${cap(he(who))} thought you would like to be first.`,
    roles: { reporter: who.id, ...(others[0] ? { bigger: others[0].id } : {}) },
    choices: [
      pick('tell', 'Tell them your side', 'It will be printed, and it will be fair.'),
      pick('deny', 'Say it never happened', 'If they prove it, that goes in the first line.'),
      pick('nothing', 'Say nothing', 'It depends who else they find.'),
      paid(sim, 'letter', 'Have a lawyer write to them', 4, 'It slows them down.'),
      ...(others[0] ? [pick('bigger', `Give them ${others[0].firstName}`, `${fullName(others[0])} was in it too. They would rather have ${him(others[0])}.`)] : []),
    ],
  });
  log(sim, { kind: 'milestone', title: card.title, text: card.body, significance: 4, eventId: `${STORY_CARD}asked`, threads: threads(y), npcIds: [who.id] });
  return card;
}

/** Whether somebody opens the door: what they think of you, and what they owe you. */
const talks = (n: Npc): number => clamp(0.45 + n.grudge / 90 - n.relationship / 130 - n.favour / 140 - (n.relation || n.bond === 'spouse' || n.bond === 'partner' ? 0.3 : 0), 0.04, 0.95);

function month(sim: Sim, y: Story): Card[] {
  const s = sim.state;
  const x = storyIncident(s, y);
  const who = s.npcs[y.npcId];
  const over = (how: string) => { y.stage = 'over'; y.end = how; };
  if (!x || !who || !isAlive(who)) { over('Nobody took it up again.'); return []; }
  if (y.stage === 'printed') {
    if (s.day < y.due) return [];
    over('It was printed.');
    // Detectives read the paper as well.
    const again = y.knows >= 80 && !tooLate(sim, x) && !inPrison(sim) && roll(sim, `${y.id}:police`).chance(0.55) ? candidates(sim, 1).find((c) => c.x.id === x.id && c.who === 'you') : undefined;
    return again ? [reopen(sim, again, 'press')] : [];
  }
  if (['charged', 'tried'].includes(x.status)) { over('A court got there first.'); return []; }
  if (pressMercy(s) >= 100) { over('The paper was told to look at something else.'); return []; }
  if (y.stage !== 'digging' || s.day < y.due) return [];
  const left = whoKnows(sim, x).filter((n) => !y.talked.includes(n.id) && !y.quiet.includes(n.id));
  const next = left.sort((a, b) => talks(b) - talks(a))[0];
  if (!next || y.knows >= 85) return finish(sim, y, x, who);
  const near = next.relationship > -20 && next.grudge < 40;
  if (!y.warned && near) {
    y.warned = true;
    y.due = s.day;
    return [systemCard(sim, `${STORY_CARD}before:${y.id}`, {
      title: `${next.firstName} has had a call`, category: 'people', interrupt: 'people', significance: 3, roles: { knows: next.id, reporter: who.id },
      body: `${fullName(next)} rings you. ${fullName(who)} wants to come round on Thursday, about ${yearOfDay(x.day)}. “I have not said yes,” says ${next.firstName}. “I thought I would see what you said.”`,
      choices: [
        pick('ask', `Ask ${him(next)} not to`, next.relationship >= 45 ? 'You have been good to each other.' : 'It is a lot to ask of somebody you hardly see.'),
        paid(sim, 'pay', `Make it worth ${his(next)} while`, 6, 'It works. It is also another thing to find.'),
        pick('free', `Tell ${him(next)} to say what ${he(next)} likes`, 'It costs you the story. It does not cost you a friend.'),
      ],
    })];
  }
  meet(sim, y, x, who, next, roll(sim, `${y.id}:${next.id}`).chance(talks(next)));
  return [];
}

function meet(sim: Sim, y: Story, x: Incident, who: Npc, n: Npc, spoke: boolean): void {
  y.due = sim.state.day + roll(sim, `${y.id}:gap:${n.id}`).int(1, 3) * 30;
  if (spoke) {
    y.talked.push(n.id);
    y.knows = Math.min(100, y.knows + (x.victimIds.includes(n.id) || x.offenderIds.includes(n.id) ? 38 : 28));
    x.evidence.push({ id: newId(sim, 'ev'), kind: 'witness', strength: 20, heldBy: who.id, note: `${fullName(n)}, to a reporter.` });
    log(sim, { kind: 'event', title: `${n.firstName} talked`, text: `${fullName(who)} was in ${fullName(n)}’s kitchen for two hours. You hear about it from somebody who saw the car.`, significance: 3, eventId: `${STORY_CARD}talked`, threads: threads(y), npcIds: [n.id, who.id] });
  } else {
    y.quiet.push(n.id);
    bond(sim, n.id, { liking: 3 });
    log(sim, { kind: 'event', title: `${n.firstName} shut the door`, text: `${fullName(n)} told ${fullName(who)} there was nothing to say, and rang you to tell you so.`, significance: 2, eventId: `${STORY_CARD}quiet`, threads: threads(y), npcIds: [n.id, who.id] });
  }
}

function finish(sim: Sim, y: Story, x: Incident, who: Npc): Card[] {
  if (y.knows < ENOUGH) {
    y.stage = 'over';
    y.end = 'They could not stand it up.';
    feel(sim, { stress: -8 });
    log(sim, { kind: 'milestone', title: 'It did not run', text: `${fullName(who)} had most of a story about ${yearOfDay(x.day)}, and ${y.paper} does not print most of one. ${cap(he(who))} rings to say so, which is decent of ${him(who)}, and to say ${he(who)} has kept the notebook, which is not.`, significance: 3, eventId: `${STORY_CARD}spiked`, threads: threads(y), npcIds: [who.id] });
    return [];
  }
  y.stage = 'ready';
  const n = y.talked.length;
  // A court will hold a paper back in some places. In New York it almost never may (Near v. Minnesota, 1931).
  return [systemCard(sim, `${STORY_CARD}ready:${y.id}`, {
    title: 'It runs on Sunday', category: 'justice', interrupt: 'danger', significance: 4, roles: { reporter: who.id },
    body: `${fullName(who)} reads you the first paragraph down the telephone. “${deed(x)}.” ${n === 0 ? 'It is all from paper, and the paper is right.' : n === 1 ? 'Somebody who was there has put their name to it.' : `${n} people have put their names to it.`} ${cap(he(who))} asks if there is anything you would like to add.${y.answer === 'deny' ? ' You said it never happened. That is the second paragraph.' : ''}`,
    choices: [
      pick('first', 'Say it yourself, on Saturday', 'It is still you. At least it is your voice.'),
      paid(sim, 'stop', 'Ask a judge to stop it', 14, byCountry(sim.state.country, { UK: 'Judges here sometimes do.', US: 'A judge here almost never will.', DE: 'Judges here sometimes do.' })),
      pick('let', 'Let them print it', 'And stay in on Sunday.'),
    ],
  })];
}

/** Sunday. `soft` is how much gentler it is because of what you did about it: 0 the worst, 1 the least. */
function printIt(sim: Sim, y: Story, x: Incident, who: Npc, soft: number): string {
  const s = sim.state;
  const p = s.player;
  const lied = y.answer === 'deny' && soft < 0.5;
  const hit = (1 - soft * 0.6) * (lied ? 1.3 : 1);
  y.stage = 'printed';
  y.due = s.day + roll(sim, `${y.id}:after`).int(2, 5) * 30;
  x.evidence.push({ id: newId(sim, 'ev'), kind: 'report', strength: 15, heldBy: y.paper, note: `${y.paper} printed it, with names.` });
  name(sim, -Math.round(12 * hit), 'family_scandal');
  feel(sim, { stress: Math.round(14 * hit) - (soft >= 0.5 ? 8 : 0), happiness: -Math.round(9 * hit) });
  if (s.politics?.standing) { const st = s.politics.standing; st.scandal = clamp(st.scandal + Math.round(28 * hit), 0, 100); st.approval = clamp(st.approval - Math.round(14 * hit), 0, 100); st.credibility = clamp(st.credibility - Math.round(12 * hit), 0, 100); }
  const boss = p.job ? Object.values(s.npcs).find((n) => n.isBoss && isAlive(n)) : undefined;
  if (boss) bond(sim, boss.id, { liking: -Math.round(18 * hit) });
  feedFame(sim, { tag: lied ? 'caught_lying' : 'scandal', title: `${yearOfDay(x.day)}: ${deed(x)}`, about: `story:${y.id}`, scale: hit });
  for (const n of alive(sim, x.victimIds)) { bond(sim, n.id, { grudge: soft >= 0.5 ? -12 : 10 }); remember(sim, n.id, soft >= 0.5 ? 'You said it in public, with your own name on it.' : 'They read it in the paper before they heard it from you.', soft >= 0.5 ? 2 : -3, 7); }
  const text = `${soft >= 0.5 ? `It runs under both your names, near enough: ${fullName(who)}’s at the top, and yours in every line. People have had worse Sundays. You have not.` : lied ? `They print it across two pages, and your denial in a box of its own, like something in a museum.` : `They print it across two pages, with a photograph you had forgotten was taken.`}${boss ? ` On Monday ${boss.firstName} has it folded on the desk, face down.` : ''}`;
  log(sim, { kind: 'milestone', title: `${y.paper}: ${yearOfDay(x.day)}`, text, significance: 5, eventId: `${STORY_CARD}printed`, threads: threads(y), npcIds: [who.id, ...y.talked] });
  return text;
}

export function resolveStory(sim: Sim, card: Card, choice: string): string {
  const s = sim.state;
  const [what, id] = card.eventId.slice(STORY_CARD.length).split(':');
  const y = s.echoes?.stories?.find((k) => k.id === id);
  const x = y && storyIncident(s, y);
  const who = y && s.npcs[y.npcId];
  if (!y || !x || !who || y.stage === 'over') return '';
  const rng = roll(sim, `${y.id}:${what}:${choice}`);
  const dig = (months: number) => { y.stage = 'digging'; y.due = s.day + months * 30; };
  if (what === 'asked') {
    y.answer = choice;
    if (choice === 'tell') {
      y.knows = 100;
      return printIt(sim, y, x, who, 1);
    }
    if (choice === 'bigger') {
      const other = s.npcs[card.roles.bigger ?? ''];
      if (other) {
        y.stage = 'over';
        y.end = `They wrote about ${fullName(other)} instead.`;
        x.evidence.push({ id: newId(sim, 'ev'), kind: 'document', strength: 20, heldBy: y.paper, note: `What you told ${y.paper} about ${fullName(other)}.` });
        bond(sim, other.id, { grudge: 45, liking: -60 });
        remember(sim, other.id, 'You gave a reporter their name, and kept your own out of it.', -5, 10);
        const text = `You meet in a café with steamed-up windows and talk about ${fullName(other)} for an hour. It runs on Sunday. You are in it as “a person familiar with the matter”. ${other.firstName} will know who that is.`;
        log(sim, { kind: 'milestone', title: `You gave them ${fullName(other)}`, text, significance: 4, eventId: `${STORY_CARD}bigger`, threads: threads(y), npcIds: [other.id, who.id] });
        return text;
      }
    }
    if (choice === 'letter') { charge(sim, 4); y.knows = Math.max(5, y.knows - 10); dig(rng.int(3, 5)); return `The letter is two pages and uses the word “regrettable” four times. ${fullName(who)} frames it.`; }
    dig(rng.int(1, 2));
    return choice === 'deny' ? `You say it never happened. ${who.firstName} asks how you spell “never”, and writes it down.` : `“No comment.” ${who.firstName} says that is quite all right, and thanks you, and does not sound like somebody going home.`;
  }
  if (what === 'before') {
    const n = s.npcs[card.roles.knows ?? ''];
    if (!n) { dig(1); return ''; }
    if (choice === 'pay') {
      charge(sim, 6);
      bond(sim, n.id, { favour: -10, liking: -4 });
      meet(sim, y, x, who, n, false);
      const kept = fileIncident(sim, { kind: 'other', place: x.place, offenderIds: [s.player.id], witnessIds: [n.id], severity: 2, summary: `${fullName(n)} was paid to say nothing to a newspaper.`, evidence: [{ kind: 'financial', strength: 15, heldBy: n.id, note: 'An envelope, and what was in it.' }] });
      kept.status = 'unreported';
      return `${n.firstName} counts it, and looks as if ${he(n)} wishes ${he(n)} had not. The kettle is not offered.`;
    }
    if (choice === 'ask') {
      const agreed = rng.chance(clamp(0.3 + n.relationship / 110 + n.favour / 120, 0.1, 0.95));
      bond(sim, n.id, { liking: agreed ? -2 : -10 });
      meet(sim, y, x, who, n, !agreed);
      return agreed ? `${n.firstName} says all right. There is a pause in which you both notice what has been asked.` : `${n.firstName} says ${he(n)} will think about it. ${cap(he(n))} thinks about it out loud, on Thursday, to ${fullName(who)}.`;
    }
    bond(sim, n.id, { liking: 10 });
    meet(sim, y, x, who, n, true);
    return `“Say what happened,” you tell ${him(n)}. ${n.firstName} is quiet, and then says that it will not be easy to make you sound that decent.`;
  }
  if (choice === 'first') return printIt(sim, y, x, who, 0.6);
  if (choice === 'stop') {
    charge(sim, 14);
    if (rng.chance(byCountry(s.country, { UK: 0.4, US: 0.04, DE: 0.45 }))) {
      y.stage = 'over';
      y.end = 'A judge stopped it.';
      const text = `The judge reads it twice, takes off a pair of glasses, and says not this Sunday. ${fullName(who)} waits for you on the steps to say that notebooks keep.`;
      log(sim, { kind: 'milestone', title: 'A judge stopped it', text, significance: 4, eventId: `${STORY_CARD}stopped`, threads: threads(y), npcIds: [who.id] });
      return text;
    }
    return `The judge says no in nine minutes. ${printIt(sim, y, x, who, 0)} The hearing is in it too.`;
  }
  return printIt(sim, y, x, who, y.answer === 'nothing' ? 0.15 : 0);
}

/** One reporter at a time, years apart, and never for a life with nothing in it. */
export function storyMonthly(sim: Sim, busy: boolean): Card[] {
  const s = sim.state;
  const live = storyLive(s);
  if (live) return month(sim, live);
  const all = s.echoes?.stories ?? [];
  const last = all.at(-1);
  if (busy || inPrison(sim) || playerAge(sim) < 21 || !s.incidents?.length || all.length >= MOST_STORIES || pressMercy(s) >= 100 || (last && s.day - last.day < YEARS_BETWEEN * 365.25)) return [];
  const rng = roll(sim, 'story');
  const w = worth(sim);
  if (!rng.chance((w >= 3 ? 0.16 : w >= 2 ? 0.1 : w > 1 ? 0.06 : 0.02) / 12)) return [];
  const found = stories(sim);
  return found.length ? [startStory(sim, rng.weighted(found.map((x) => ({ item: x, weight: gravity(x) ** 2 * (TABLE.has(x.kind) ? 2 : 1) }))))] : [];
}

export function storyLines(state: GameState): { id: string; title: string; text: string; open: boolean }[] {
  return (state.echoes?.stories ?? []).flatMap((y) => {
    const x = storyIncident(state, y);
    if (!x) return [];
    const n = y.talked.length;
    const text = y.stage === 'over' ? y.end ?? 'Over.' : y.stage === 'printed' ? 'It has been printed.' : y.stage === 'ready' ? 'They have enough to print it.' : `${state.npcs[y.npcId] ? fullName(state.npcs[y.npcId]!) : 'Somebody'} is still asking. ${n ? `${n === 1 ? 'One person has' : `${n} people have`} talked` : 'Nobody has talked yet'}${y.quiet.length ? `, and ${y.quiet.length} would not` : ''}.`;
    return [{ id: y.id, title: `${y.paper}, about ${yearOfDay(x.day)}`, text, open: y.stage !== 'over' }];
  });
}
