/**
 * Music as a way out (docs/CRIME_REDESIGN.md §9): the city's own scene, its own ladder, and a street that keeps
 * ringing. It feeds the fame path's music lane rather than being a second one: from the rung where strangers know a
 * track, the player is on that lane and everything there works as usual.
 *
 * Nothing here is a promise. Most tracks do nothing. A few get somebody out, and one or two of those get pulled back.
 *
 * Pure. Rolls come from the street layer's own streams.
 */
import { log, systemCard } from '../engine/events';
import { multiply } from '../engine/money';
import { createRng } from '../engine/rng';
import { clamp, newId, playerAge, write, type Sim } from '../engine/sim';
import type { Card } from '../engine/state';
import type { MusicScenesPack } from '../contracts/crime';
import { feedFame } from '../systems/fameLayer';
import { evidenceAgainst } from '../systems/localJustice';
import { activeMembers, crewsNear, meetPerson, stirBeef } from '../world/crews';
import { currentTie } from '../world/streets';
import type { MusicExitState, StreetState } from '../world/streetState';
import { leaveCrew } from './belonging';
import { nudge } from './effects';
import { joinFameLane } from './fame';
import { awe, card, cash, pay, paths, skill, type ActionDef } from './paths';
import { alive, clearOf, fullName, heOf, mark, myCrew, streetRoll, yearNow } from './streetCore';
import { worstBeef } from './street';

export type Scene = MusicScenesPack['scenes'][number];

export function sceneNow(sim: Sim): Scene | undefined {
  const y = yearNow(sim);
  return sim.content.musicScenes.find((p) => p.city === sim.state.city)?.scenes.find((s) => y >= s.from && y <= (s.to ?? 9_999));
}
/** Where they stand, in the scene's words. A scene that has moved on keeps the rung and changes the words. */
export function rungName(sim: Sim, m: MusicExitState): string {
  const l = sceneNow(sim)?.ladder ?? [];
  return l[Math.min(m.rung, l.length - 1)] ?? 'recordings';
}

const GROUP = 'Another way';
const musicOf = (sim: Sim) => sim.state.streets?.music;

/** Offered to somebody the street already has a hand on, or who has reason to want somewhere else to be. */
function offered(sim: Sim): boolean {
  const st = sim.state.streets;
  const age = playerAge(sim);
  if (!st || !sceneNow(sim) || st.music || age < 13 || age > 30) return false;
  return Boolean(currentTie(st) ?? st.grooming) || paths(sim).crime.active || (st.wary >= 25 && age <= 22 && crewsNear(sim, sim.state.player.neighbourhood).length > 0);
}

export function musicActions(): ActionDef[] {
  return [
    {
      id: 'music_start', path: 'crime', group: GROUP, free: true,
      label: () => 'Start writing lyrics',
      hint: (sim) => `A borrowed microphone and somewhere to be on a Thursday night. In this city, now, it goes by way of ${sceneNow(sim)?.platforms[0] ?? 'whoever will listen'}.`,
      show: offered,
      run: (sim) => {
        sim.state.streets!.music = { sceneId: sceneNow(sim)!.id, rung: 0, craft: clamp(12 + skill(sim, ['creativity', 'charisma']) * 14, 4, 30), following: 0, releases: [], startedDay: sim.state.day };
        return [card(sim, 'path_music', 'Sixteen bars', 'It is a cupboard with a duvet nailed up in it. You say sixteen bars into the dark, and play it back, and hate it, and do it again.', { significance: 3 })];
      },
    },
    {
      id: 'music_session', path: 'crime', group: GROUP, free: true,
      label: () => 'Spend the month recording',
      hint: 'Nobody hears any of it. That is the point of this part.',
      show: (sim) => Boolean(musicOf(sim)) && !paths(sim).crime.busy,
      blocker: (sim) => (clearOf(sim, sim.state.streets!, 'session', 28) ? undefined : 'You have had your studio time this month.'),
      run: (sim) => {
        const m = musicOf(sim)!;
        mark(sim, sim.state.streets!, 'session');
        const gain = (3 + skill(sim, ['creativity', 'resilience']) * 2.5 + streetRoll(sim, 'session').next() * 3) * (1 - m.craft / 130);
        m.craft = clamp(m.craft + gain, 0, 100);
        sim.state.player.stress = clamp(sim.state.player.stress - 2, 0, 100);
        return [card(sim, 'path_music', 'Studio time', m.craft < 35 ? 'Forty takes. The last one is nearly not embarrassing.' : m.craft < 65 ? 'You throw away a verse other people would have kept. That is new.' : `The engineer stops ${yearNow(sim) < 2000 ? 'reading the racing page' : 'looking at his phone'} halfway through.`, { significance: 1 })];
      },
    },
    {
      id: 'music_release', path: 'crime', group: GROUP, free: true,
      label: () => 'Put a track out',
      hint: (sim) => `Pick what it is about and who is on it. It goes to ${sceneNow(sim)?.gatekeepers[0] ?? 'whoever will listen'} first.`,
      show: (sim) => Boolean(musicOf(sim)) && !paths(sim).crime.busy,
      blocker: (sim) => {
        const m = musicOf(sim)!;
        if (m.craft < 20) return 'Nothing you have recorded is ready for anybody else.';
        return m.lastReleaseDay !== undefined && sim.state.day - m.lastReleaseDay < 90 ? 'The last one is still going round. Give it a few months.' : undefined;
      },
      run: (sim) => {
        const rival = worstBeef(sim);
        return [systemCard(sim, 'path_release', {
          title: 'What is it about?',
          body: write(sim, `Three minutes. ${cap(sceneNow(sim)?.gatekeepers[0] ?? 'Somebody')} will hear it before anyone else does, and will know in the first eight bars.`),
          choices: [
            { id: 'real_life', label: 'What it is like where you live', hint: 'True, and therefore quotable. By anybody.' },
            { id: 'come_up', label: 'Getting out', hint: 'Everybody likes that story. Everybody has also heard it.' },
            { id: 'pain', label: 'Somebody you lost', hint: 'Hard to record twice. People will write to you about it.' },
            ...(rival ? [{ id: 'beef', label: `${cap(rival.name)}, by name`, hint: 'It will travel further than anything you have made, and so will they.' }] : []),
          ],
          category: 'path', interrupt: 'none',
        })];
      },
    },
  ];
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const THEMES: Record<string, string> = { real_life: 'where you live', come_up: 'getting out', pain: 'somebody you lost', beef: 'a name' };

/** The second question: who is on it. */
export function releaseHow(sim: Sim, theme: string): Card {
  const crew = myCrew(sim);
  const m = crew && activeMembers(crew)[0];
  const face = m ? meetPerson(sim, m.npcId) : undefined;
  return systemCard(sim, `path_release_${theme}`, {
    title: 'Who is on it?',
    body: write(sim, `The track is about ${THEMES[theme] ?? 'you'}. There is money for one thing done properly.`),
    choices: [
      { id: 'solo', label: 'Just you', hint: 'Nobody to hide behind, nobody to split it with.' },
      { id: 'video', label: `A proper video (${cash(sim, multiply(awe(sim), 1.5))})`, hint: 'People listen with their eyes. Everybody in shot will be looked at closely, by all sorts.' },
      ...(face ? [{ id: 'crew', label: `${face.firstName} on the second verse`, hint: `${heOf(face) === 'he' ? 'He' : 'She'} has wanted to be asked for a year. It might be ${heOf(face) === 'he' ? 'his' : 'her'} way out as well.` }] : []),
    ],
    category: 'path', interrupt: 'none', roles: face ? { guest: face.id } : {},
  });
}

export function resolveRelease(sim: Sim, c: Card, choiceId: string): string {
  const st = sim.state.streets!;
  const m = st.music;
  if (!m) return 'The recording is gone. Nobody can say who had it last.';
  const theme = c.eventId.replace('path_release_', '');
  const rng = streetRoll(sim, `release:${m.releases.length}`);
  const tie = currentTie(st);
  if (choiceId === 'video') pay(sim, multiply(awe(sim), -1.5));
  // What people want this season is nobody's fault: the same for every track put out that quarter.
  const wanted = ['real_life', 'come_up', 'pain'][createRng(`${sim.state.seed}:trend:${Math.floor(sim.state.day / 120)}`, 'world').int(0, 2)];
  const cred = tie || st.route === 'street' || st.grewUp.length ? 6 : 0;
  const score = m.craft * 0.62 + skill(sim, ['creativity', 'charisma']) * 12 + (theme === wanted ? 10 : 0) + (theme === 'beef' ? 14 : 0) + (choiceId === 'video' ? 8 : 0) + (choiceId === 'crew' ? 4 : 0) + cred + Math.min(14, m.following / 6) + (rng.next() - 0.5) * 44;
  const result = score > 82 ? 'broke_out' : score > 60 ? 'moved' : score > 38 ? 'local' : 'nothing';
  m.releases.push({ day: sim.state.day, title: `about ${THEMES[theme] ?? 'you'}`, theme, result });
  m.lastReleaseDay = sim.state.day;
  m.craft = clamp(m.craft + 1.5, 0, 100);
  m.following = clamp(m.following + { broke_out: 30, moved: 12, local: 4, nothing: 0 }[result], 0, 100);
  const top = (sceneNow(sim)?.ladder.length ?? 5) - 1;
  const need = [0, 22, 40, 58, 72][m.rung + 1] ?? 80;
  const up = m.rung < top && m.craft >= need && (result === 'broke_out' || (result === 'moved' && rng.chance(0.7)) || (result === 'local' && m.rung === 0));
  if (up) m.rung++;
  // The public hears it too, as far as a track from here can carry.
  if (result !== 'nothing') {
    const caps = [{ street: 25, city: 4, national: 0, international: 0 }, { street: 40, city: 12, national: 2, international: 0 }, { city: 35, national: 12, international: 2 }, { city: 60, national: 35, international: 10 }][Math.min(3, m.rung)];
    feedFame(sim, { tag: result === 'broke_out' ? 'work_hit' : 'work_out', title: `A track about ${THEMES[theme] ?? 'you'}`, about: `street-track:${sim.state.day}`, scale: result === 'local' ? 0.4 : 0.8, caps, news: result === 'broke_out', slots: { work: `“${cap(THEMES[theme] ?? 'you')}”`, kind: 'track' } });
  }
  let text = {
    nothing: 'Forty people hear it, and you know thirty-one of them. It is out, though. Most people never put one out.',
    local: 'It goes round the estate and the two next to it. A child on a bus is playing it, badly, and does not know it is you.',
    moved: `${cap(sceneNow(sim)?.gatekeepers[0] ?? 'somebody')} plays it twice. Strangers know a line of it.`,
    broke_out: 'It gets away from you. By the weekend it is coming out of cars in places you have never been, and a man with a lanyard is being very friendly.',
  }[result];
  if (up) text += ` You have reached ${rungName(sim, m)}.`;
  if (up && m.rung >= 2) {
    const f = paths(sim).fame;
    if (!f.active) joinFameLane(sim, 'music', 'A track got out of the neighbourhood, and you with it.');
    const fame = paths(sim).fame;
    fame.fanbase = clamp((fame.fanbase ?? 0) + (result === 'broke_out' ? 10 : 4), 0, 100);
    nudge(fame, { standing: result === 'broke_out' ? 35 : 15, reputation: theme === 'beef' ? -4 : 3 });
  }
  if (up && m.rung === 3) { const advance = multiply(awe(sim), 16); pay(sim, advance); text += ` There is an advance: ${cash(sim, advance)}, most of which is a loan from people who say it is not.`; }
  // The street listens too.
  const rival = worstBeef(sim);
  const mine = myCrew(sim);
  if (theme === 'beef' && rival && mine) { stirBeef(sim, mine, rival, result === 'nothing' ? 10 : 30); st.wary = clamp(st.wary + 10, 0, 100); text += ` ${cap(rival.name)} have heard it. They have notes.`; }
  if (theme === 'beef' || theme === 'real_life') {
    const open = evidenceAgainst(sim).incidents[0];
    if (open && yearNow(sim) >= 1990 && !open.evidence.some((e) => /^Lyrics/.test(e.note))) {
      open.evidence.push({ id: newId(sim, 'ev'), kind: 'document', strength: 25, heldBy: 'police', note: 'Lyrics, transcribed by an officer with no rhythm.' });
      text += ' A detective has also written the words out, on lined paper, and put them in a file.';
    }
  }
  if (choiceId === 'crew' && c.roles.guest) {
    const npc = sim.state.npcs[c.roles.guest];
    if (alive(npc)) {
      npc.relationship = clamp(npc.relationship + 12, -100, 100);
      if (up && rng.chance(0.5)) {
        for (const x of mine?.members ?? []) if (x.npcId === npc.id) x.status = 'left';
        npc.occupation = 'musician';
        text += ` ${npc.firstName} does not go back to the corner after this. It got one of you out, at least.`;
      }
    }
  }
  log(sim, { kind: 'system', title: `A track ${THEMES[theme] ? `about ${THEMES[theme]}` : ''}`.trim(), text, significance: up ? 4 : 2, eventId: 'music_release' });
  return text;
}

export function tickMusic(sim: Sim, st: StreetState): Card | undefined {
  const m = st.music;
  if (!m || sim.state.queue.length || paths(sim).crime.busy) return undefined;
  const scene = sceneNow(sim);
  if (scene) m.sceneId = scene.id;
  const rng = streetRoll(sim, 'music');
  if (m.lastReleaseDay !== undefined && sim.state.day - m.lastReleaseDay > 540) m.following = clamp(m.following - 1, 0, 100);
  const tie = currentTie(st);
  if (m.rung >= 1 && scene?.policing.length && clearOf(sim, st, 'show', 1_200) && rng.chance(0.03)) {
    mark(sim, st, 'show');
    m.following = clamp(m.following - 2, 0, 100);
    return card(sim, 'path_music', 'The show is off', `${rng.pick(scene.policing)} The promoter is sorry, and has already let the room to a wedding.`, { significance: 2 });
  }
  if (!tie || m.rung < 2 || !clearOf(sim, st, 'pull', 300) || !rng.chance(m.rung >= 3 ? 0.12 : 0.07)) return undefined;
  const crew = myCrew(sim);
  const asker = crew && activeMembers(crew).sort((a, b) => b.rank - a.rank)[0];
  if (!crew || !asker) return undefined;
  mark(sim, st, 'pull');
  const npc = meetPerson(sim, asker.npcId);
  return systemCard(sim, 'path_pull', {
    title: `${npc.firstName} would like a word`,
    body: write(sim, `${fullName(npc)} is proud of you, and says so, and says that people are asking where the money is. ${crew.name.charAt(0).toUpperCase()}${crew.name.slice(1)} were there before any of this. ${m.rung >= 3 ? 'Your manager has asked, in a voice he thinks is casual, whether that is going to be a problem.' : 'There is a meeting next week with some people from a label.'}`),
    choices: [
      { id: 'out', label: 'Tell them it is finished', hint: 'You leave the crew. Some of them will mind for a long time.' },
      { id: 'pay', label: `Give them something (${cash(sim, multiply(awe(sim), 4))})`, hint: 'It buys a year. It does not buy two.' },
      { id: 'stay', label: 'Bring them along', hint: 'Loyal, warm, and in every photograph the police will ever use.' },
    ],
    category: 'path', interrupt: 'danger', roles: { asker: npc.id },
  });
}

export function resolvePull(sim: Sim, choiceId: string): string {
  const st = sim.state.streets!;
  const m = st.music!;
  if (choiceId === 'out') {
    const crew = leaveCrew(sim, 'the music got you out', 3);
    m.outDay = sim.state.day;
    const c = paths(sim).crime;
    c.active = false;
    c.leftDay = sim.state.day;
    nudge(paths(sim).fame, { reputation: 6 });
    sim.state.player.happiness = clamp(sim.state.player.happiness + 8, 0, 100);
    return `It is not a long conversation. ${crew ? cap(crew.name) : 'They'} let you go, in the sense that nobody stops you walking to the car. You write about it eventually. It is the best thing you do.`;
  }
  if (choiceId === 'pay') {
    pay(sim, multiply(awe(sim), -4));
    return 'You give them something and everyone hugs. It is understood to be a gift. It is also understood to be the first one.';
  }
  nudge(paths(sim).crime, { heat: 12 });
  nudge(paths(sim).fame, { reputation: -8, heat: 10 });
  m.following = clamp(m.following + 3, 0, 100);
  return 'Fourteen of you turn up to a video for three. Somebody counts the faces afterwards, on a wall, with string. The label’s next email has a lawyer copied in.';
}
