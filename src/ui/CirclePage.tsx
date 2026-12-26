/** Everyone in the life, in one list: how things are, when you last saw them, and an afternoon to give. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { yearOfDay } from '../engine/calendar';
import { ageOf, fullName, isAlive } from '../engine/sim';
import type { Npc } from '../engine/state';
import { peopleAtWork } from '../systems/career';
import { knowsYourCrimes, lastSeen, livesWithYou, snitchRiskOf, spendTime, visitBlocker, visitsLeft } from '../systems/npcMemory';
import { talkTopics } from '../systems/ordinary/talk';
import { topicOf } from '../systems/ordinary';
import { LivesTab } from './LivesTab';
import { TopicList } from './Topics';
import { Portrait } from './frame/Portrait';
import { PersonLink, useProfiles } from './frame/Profiles';
import { relationLabel } from './frame/dossier';
import { subjectOf } from './frame/YouPanel';
import { Group } from './kit';
import './circle.css';

const SHOWN = 6;

function howItIs(n: Npc): string {
  const r = n.relationship;
  if (n.grudge >= 40 && r < 20) return 'Has not forgiven you.';
  return r >= 75 ? 'Would do anything for you.' : r >= 50 ? 'Close.' : r >= 25 ? 'You get on.' : r >= 5 ? 'Friendly enough.' : r > -10 ? 'You hardly know each other.' : r > -40 ? 'Things are cool between you.' : 'Wants nothing to do with you.';
}

export function CirclePage({ game, onChange }: { game: Game; onChange: () => void }) {
  const { sim } = game;
  const s = game.state;
  const [note, setNote] = useState<{ id: string; text: string }>();
  const [all, setAll] = useState<string>();
  const [tab, setTab] = useState<'people' | 'lives' | 'talk'>('people');
  const { openPerson } = useProfiles();
  const locked = game.blocked || s.ended ? 'Answer the card first.' : undefined;

  const remembered = new Set(s.memory.map((m) => m.npcId));
  const atWork = new Set(peopleAtWork(sim).filter(() => s.player.job).map((n) => n.id));
  const rest = Object.values(s.npcs).filter((n) => n.relation || n.bond !== 'acquaintance' || remembered.has(n.id) || atWork.has(n.id) || Math.abs(n.relationship) >= 25);
  const take = (test: (n: Npc) => boolean): Npc[] => {
    const out = rest.filter(test);
    for (const n of out) rest.splice(rest.indexOf(n), 1);
    return out.sort((a, b) => b.relationship - a.relationship || a.id.localeCompare(b.id));
  };
  const lost = take((n) => !isAlive(n)).sort((a, b) => b.deathDay! - a.deathDay!);
  const family = take((n) => n.relation !== undefined || n.bond === 'spouse' || n.bond === 'partner');
  const against = take((n) => n.relationship <= -25 || n.nemesis || (n.grudge >= 40 && n.relationship < 20)).reverse();
  const friends = take((n) => n.bond === 'friend' || (!atWork.has(n.id) && n.relationship >= 25));
  const work = take((n) => atWork.has(n.id));
  const groups = [
    { title: 'Family', people: family },
    { title: 'Friends', people: friends },
    { title: 'Work', people: work },
    { title: 'People who hold something against you', people: against },
    { title: 'Others you know', people: take(() => true) },
    { title: 'People you lost', people: lost },
  ].filter((g) => g.people.length > 0);
  if (groups.length === 0) return <p className="empty">Nobody yet.</p>;

  const seen = (n: Npc): string => {
    if (livesWithYou(sim, n)) return 'Under the same roof.';
    if (atWork.has(n.id)) return 'You see them at work.';
    const years = Math.floor((s.day - lastSeen(sim, n)) / 365.25);
    return years < 1 ? 'You saw them this year.' : years === 1 ? 'You last saw them a year ago.' : `You last saw them ${years} years ago.`;
  };
  const talk = (n: Npc): string => {
    if (!knowsYourCrimes(sim, n)) return '';
    const risk = snitchRiskOf(sim, n);
    return risk >= 65 ? ' If the police asked, they would talk.' : risk >= 40 ? ' If the police asked, they might talk.' : ' They would tell the police nothing.';
  };
  const left = visitsLeft(sim);
  const said = talkTopics(sim);
  const theirs = topicOf(sim, 'lives');
  return (
    <div className="circle-page">
      {(said.length > 0 || theirs) && (
        <div className="family-subtabs" role="tablist" aria-label="People">
          <button data-nav type="button" role="tab" aria-selected={tab === 'people'} className={`seg${tab === 'people' ? ' active' : ''}`} onClick={() => setTab('people')}>Everybody</button>
          {theirs && <button data-nav type="button" role="tab" aria-selected={tab === 'lives'} className={`seg${tab === 'lives' ? ' active' : ''}`} onClick={() => setTab('lives')}>Their lives</button>}
          {said.length > 0 && <button data-nav type="button" role="tab" aria-selected={tab === 'talk'} className={`seg${tab === 'talk' ? ' active' : ''}`} onClick={() => setTab('talk')}>What people are saying{said.length > 1 ? ` (${said.length - 1})` : ''}</button>}
        </div>
      )}
      {tab === 'lives' && theirs ? <LivesTab game={game} onChange={onChange} /> : tab === 'talk' && said.length > 0 ? <TopicList game={game} topics={said} onChange={onChange} /> : <>
      <p className="meta">{left === 0 ? 'You have no more afternoons to give this month.' : `You have time to see ${left === 1 ? 'one person' : `${['', 'one', 'two', 'three', 'four'][left]} people`} this month.`}</p>
      {groups.map((g) => (
        <Group key={g.title} title={g.title}>
          <ul className="circle-list">
            {(all === g.title ? g.people : g.people.slice(0, SHOWN)).map((n) => {
              const alive = isAlive(n);
              const why = locked ?? (alive ? visitBlocker(sim, n) : undefined);
              return (
                <li key={n.id} className={alive ? '' : 'lost'}>
                  <Portrait who={subjectOf(n, s.day)} size={52} onClick={() => openPerson(n.id)} />
                  <div>
                    <p className="circle-name"><PersonLink id={n.id}>{fullName(n)}</PersonLink> <span className="meta">{relationLabel(n)}{alive ? `, ${ageOf(n, s.day)}` : `, died ${yearOfDay(n.deathDay!)}`}</span></p>
                    <p>{alive ? `${howItIs(n)} ${seen(n)}${talk(n)}` : `Aged ${Math.floor((n.deathDay! - n.birthDay) / 365.25)}${n.deathCause ? `, ${n.deathCause}` : ''}.`}</p>
                    {note?.id === n.id && <p className="circle-note" role="status">{note.text}</p>}
                  </div>
                  {alive && <button data-nav type="button" disabled={Boolean(why)} title={why} onClick={() => { setNote({ id: n.id, text: spendTime(sim, n.id) }); onChange(); }}>{why && !locked && why !== 'Your month is full.' ? why : 'Spend time together'}</button>}
                </li>
              );
            })}
          </ul>
          {g.people.length > SHOWN && <button data-nav type="button" className="link" onClick={() => setAll(all === g.title ? undefined : g.title)}>{all === g.title ? 'Show fewer' : `Show all ${g.people.length}`}</button>}
        </Group>
      ))}
      </>}
    </div>
  );
}
