/**
 * Fame (docs/FAME_REDESIGN.md §5). While nobody knows the player: one line on who does, and the real ways people get
 * noticed. Once they are known: the front page about them, then three tabs. No meters, no zero counters: everything
 * here is a person, a story, a deal or a choice that exists in the save.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatDate, yearOfDay } from '../engine/calendar';
import { fullName, isAlive } from '../engine/sim';
import { ACTION_COOLDOWN_DAYS } from '../paths/paths';
import { areaName, fameLayer, isKnown, myHeadlines, opinionWord, outletById, reachWord } from '../systems/fameLayer';
import { answerBlocker, interestedOutlets, interviewBlocker, liveScandals, prBlocker, rumourBlocker, rumourTargets, STAGE_WORDS, storyOf, type InterviewLine, type ScandalAnswer } from '../systems/pressLayer';
import { cashText, DEAL_LABEL, dealsClosedReason, weeksPay } from '../systems/publicMoney';
import { deviceAbilities, liveAccounts } from '../systems/socialLife';
import { platformById, platformsNow } from '../systems/platformRules';
import { FAME_AREAS, type FameAudience } from '../contracts/fame';
import { LegacyDesk } from './LegacyDesk';
import { Parties } from './Parties';
import { PathsPanel } from './PathsPanel';
import { ProjectStudio, UnderWay } from './ProjectStudio';
import { FrontPage } from './fame/FrontPage';
import { count, Do, following, Note, useAct } from './fame/parts';
import { Group } from './kit';

export const PUBLIC_LIFE_TABS = [
  { id: 'press', label: 'Press and scandals', groups: ['Press and PR', 'Beefs and scandals', 'Redemption'] },
  { id: 'fans', label: 'Fans and critics', groups: ['', 'Choose a lane', 'Work', 'Shows and merch', 'Public life', 'Inner circle'] },
  { id: 'deals', label: 'Deals and money', groups: ['Deals', 'Deals and empire', 'Politics and causes', 'Brand image'] },
] as const;
type TabId = (typeof PUBLIC_LIFE_TABS)[number]['id'];

type PageProps = { game: Game; onChange: () => void; onPlay: (actionId: string) => void; onPage?: (page: string) => void };

/** People who would know the player's name if it came up, from the save. */
function peopleWhoKnow(game: Game): string {
  const people = Object.values(game.state.npcs).filter(isAlive);
  const family = people.filter((n) => n.relation || n.bond === 'spouse' || n.bond === 'partner').length;
  const others = people.length - family;
  const parts = [family ? `${count(family, 'relative')}` : '', others ? `${count(others, 'person', 'people')} you have met` : ''].filter(Boolean);
  return parts.length ? `${parts.join(' and ')}.` : 'nobody at all.';
}

export function PublicLifePanel(props: PageProps) {
  return isKnown(props.game.sim) || myHeadlines(props.game.sim, 1).length > 0 && (props.game.state.publicLife?.knownDay !== undefined)
    ? <KnownPage {...props} /> : <QuietPage {...props} />;
}

function QuietPage({ game, onChange, onPlay, onPage = () => {} }: PageProps) {
  const s = game.state;
  const [note, setNote] = useState('');
  const start = game.pathActions().find((a) => a.id === 'fame_start');
  const street = s.fameLayer?.reach.street ?? 0;
  const student = !['finished', 'none'].includes(s.player.education.stage);
  const apps = platformsNow(game.sim);
  const online = deviceAbilities(game.sim).has('internet');
  const active = s.player.paths.fame.active;
  const ways: { id: string; what: string; how: string; button: string; reason?: string; go: () => void }[] = [];
  if (start && !active) ways.push({ id: 'stage', what: 'Stand up in front of people', how: 'An open mic, an audition, a story sent to an editor. Most of it goes nowhere. Some of it does not.', button: start.label, reason: start.available ? undefined : start.reason ?? 'Not this month.', go: () => { if (game.takePathAction('fame_start')) { setNote('Done. Read the card for how it went.'); onChange(); } } });
  if (student) ways.push({ id: 'clubs', what: 'Be good at something at school', how: 'Teams, bands and plays. The local paper covers all three, and scouts read it.', button: 'See clubs', go: () => onPage('clubs') });
  if (s.player.football && !s.player.football.stopped) ways.push({ id: 'football', what: `Play well for ${s.player.football.club}`, how: 'A name in football is made on Saturdays.', button: 'Go to football', go: () => onPage('football') });
  if (game.age >= 18) ways.push({ id: 'vote', what: 'Ask people to vote for you', how: 'Even a council seat puts your face on lamp posts.', button: 'Go to politics', go: () => onPage('politics') });
  if (apps.length) ways.push({ id: 'post', what: 'Put yourself online', how: `${apps.slice(0, 3).map((p) => p.name).join(', ')}. Nearly every post is seen by the people who already know you. Nearly.`, button: online ? 'See the apps' : 'Look for a phone or computer', go: () => onPage(online ? 'social' : 'shop') });
  return (
    <div className="public-life fl-quiet">
      <p className="fl-lede">{street >= 15 ? `In ${areaName(game.sim, 'street')}, ${reachWord(street)}. ` : ''}The people who really know you: {peopleWhoKnow(game)}</p>
      <Note text={note} />
      <UnderWay game={game} />
      {active && (
        <section className="fl-block">
          <h3>Your work</h3>
          <PathsPanel game={game} onChange={onChange} onPlay={onPlay} paths={['fame']} actionGroups={['', 'Choose a lane', 'Work']} actionsOnly />
        </section>
      )}
      {ways.length > 0 && (
        <section className="fl-block">
          <h3>How people get noticed</h3>
          <ul className="fl-ways">
            {ways.map((w) => <li key={w.id}><div><strong>{w.what}</strong><p>{w.how}</p></div><Do label={w.button} reason={w.reason} onClick={w.go} /></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

function KnownPage({ game, onChange, onPlay, onPage = () => {} }: PageProps) {
  const [tab, setTab] = useState<TabId>('press');
  const s = game.state;
  const layer = fameLayer(game.sim);
  const path = s.player.paths.fame;
  const accounts = liveAccounts(game.sim);
  const apps = platformsNow(game.sim);
  const online = deviceAbilities(game.sim).has('internet');
  const nextMove = path.lastActionDay !== undefined && s.day - path.lastActionDay < ACTION_COOLDOWN_DAYS ? path.lastActionDay + ACTION_COOLDOWN_DAYS : undefined;
  const groups = PUBLIC_LIFE_TABS.find((t) => t.id === tab)!.groups;
  const hasGroup = path.active && game.pathActions().some((a) => a.path === 'fame' && (groups as readonly string[]).includes(a.group ?? '') && a.id !== 'fame_start');
  return (
    <div className="public-life">
      <FrontPage game={game} />
      {!isKnown(game.sim) && <p className="fl-lede">That was a while ago. People still say your name, but as a question.</p>}
      {(accounts.length > 0 || apps.length > 0) && (
        <p className="fl-social-link">
          <button data-nav type="button" onClick={() => onPage(accounts.length || online ? 'social' : 'shop')}>
            {accounts.length ? `Your apps: ${accounts.map((a) => `${platformById(game.sim, a.platformId)?.name}, ${following(a.followers)}`).join(' · ')}` : `You are not on ${apps.slice(0, 2).map((p) => p.name).join(' or ')}. ${online ? 'See the apps' : 'Look for a phone or computer'}`}
          </button>
        </p>
      )}
      <div className="sub-tabs" role="tablist" aria-label="Fame sections">
        {PUBLIC_LIFE_TABS.map((t) => <button key={t.id} data-nav role="tab" type="button" aria-selected={tab === t.id} className={tab === t.id ? 'sub-tab active' : 'sub-tab'} onClick={() => setTab(t.id)}>{t.label}</button>)}
      </div>
      <div className="sub-tab-body" role="tabpanel" aria-label={PUBLIC_LIFE_TABS.find((t) => t.id === tab)?.label}>
        {tab === 'press' && <PressTab game={game} onChange={onChange} />}
        {tab === 'fans' && <FansTab game={game} />}
        {tab === 'deals' && <DealsTab game={game} onChange={onChange} />}
        {hasGroup && (
          <section className="fl-block">
            <h3>{tab === 'press' ? 'Moves in the press' : tab === 'fans' ? 'Your work' : 'Bigger business'}</h3>
            <p className="meta">{nextMove === undefined ? 'You have time for one big move this month.' : `Your next big move can be on ${formatDate(nextMove, s.region)}.`}</p>
            <PathsPanel game={game} onChange={onChange} onPlay={onPlay} paths={['fame']} actionGroups={groups} actionsOnly />
          </section>
        )}
        {tab === 'fans' && path.active && <UnderWay game={game} />}
        {tab === 'fans' && path.active && <ProjectStudio game={game} onChange={onChange} />}
        {tab === 'fans' && game.age >= 18 && <Group title="Nights out" meta="Guest lists and parties" collapsible><Parties game={game} onChange={onChange} /></Group>}
        {tab === 'deals' && <LegacyDesk game={game} onChange={onChange} />}
        {tab === 'press' && layer.reach.national >= 25 && <Overlay game={game} onChange={onChange} />}
      </div>
    </div>
  );
}

function Overlay({ game, onChange }: { game: Game; onChange: () => void }) {
  const { act, note } = useAct(game, onChange);
  const on = game.state.fameLayer?.overlayOn;
  return <p className="fl-row"><Do label={on ? 'Turn the headline strip off' : 'Turn the headline strip on'} small="The line of headlines along the bottom of every page." onClick={() => act('toggle_overlay')} /><Note text={note} /></p>;
}

const ANSWERS: { id: ScandalAnswer; label: string; small: (game: Game) => string }[] = [
  { id: 'apologise', label: 'Apologise', small: () => 'Works best the first time.' },
  { id: 'deny', label: 'Deny it', small: () => 'It is true. If that comes out there are two stories.' },
  { id: 'lawyer', label: 'Send lawyers', small: (g) => cashText(g.sim, weeksPay(g.sim, 3)) },
  { id: 'ride', label: 'Say nothing', small: () => 'Slow, free, and dull for reporters.' },
];
const LINES: { id: InterviewLine; label: string }[] = [
  { id: 'open', label: 'Tell them everything' }, { id: 'charm', label: 'Turn on the charm' }, { id: 'careful', label: 'Stay careful' },
];

function PressTab({ game, onChange }: { game: Game; onChange: () => void }) {
  const { act, note, locked } = useAct(game, onChange);
  const s = game.state;
  const [outlet, setOutlet] = useState('');
  const live = liveScandals(game.sim);
  const wanted = interestedOutlets(game.sim);
  const chosen = wanted.find((o) => o.id === outlet) ?? wanted[0];
  const blocked = interviewBlocker(game.sim) ?? (wanted.length ? undefined : 'No outlet is asking this month.');
  const targets = rumourTargets(game.sim);
  const [picked, setAbout] = useState('');
  const about = targets.find((n) => n.id === picked)?.id ?? targets[0]?.id ?? '';
  const past = [...(s.press?.interviews ?? [])].reverse().slice(0, 3);
  const older = myHeadlines(game.sim, 30).slice(5);
  return (
    <>
      <Note text={note} />
      {live.length > 0 ? live.map((x) => {
        const story = storyOf(game.sim, x);
        const given = s.publicLife?.answers[x.id];
        return (
          <section className="fl-block fl-scandal" key={x.id}>
            <h3>{story?.coverage[0]?.headline ?? story?.what ?? 'A story about you'}</h3>
            <p><b>{STAGE_WORDS[x.stage]}.</b> It started {formatDate(x.startedDay, s.region)}{story ? `, with this: ${story.what.replace(/\.$/, '')}` : ''}. Running it: {x.outletIds.map((id) => outletById(game.sim, id)?.name).filter(Boolean).join(', ')}.</p>
            {given ? <p className="meta">{given === 'ride' ? 'You have said nothing.' : given === 'apologise' ? 'You have apologised.' : given === 'deny' ? 'You have denied it.' : 'Your lawyers have written.'}</p>
              : <div className="fl-row">{ANSWERS.map((a) => <Do key={a.id} label={a.label} small={a.small(game)} reason={locked ?? answerBlocker(game.sim, x, a.id)} onClick={() => act('answer_scandal', { scandal: x.id, how: a.id })} />)}</div>}
          </section>
        );
      }) : <p className="meta">No scandal running. Enjoy the quiet.</p>}
      <section className="fl-block">
        <h3>Give an interview</h3>
        {chosen && !blocked ? (
          <>
            <div className="fl-row" role="group" aria-label="Who to talk to">
              {wanted.map((o) => <button key={o.id} data-nav type="button" className={o.id === chosen.id ? 'fl-pick on' : 'fl-pick'} aria-pressed={o.id === chosen.id} onClick={() => setOutlet(o.id)}>{o.name}<small>{o.stance <= -2500 ? 'out for blood' : o.stance >= 1000 ? 'fair to people' : 'depends on the day'}</small></button>)}
            </div>
            <div className="fl-row">{LINES.map((l) => <Do key={l.id} label={l.label} reason={locked} onClick={() => act('give_interview', { outlet: chosen.id, line: l.id })} />)}</div>
          </>
        ) : <p className="fl-why">{blocked}</p>}
        {past.length > 0 && <ul className="fl-list">{past.map((i) => <li key={i.day}>{outletById(game.sim, i.outletId)?.name}, {formatDate(i.day, s.region)}: {i.outcome === 'good' ? 'went well' : i.outcome === 'bad' ? 'went badly' : 'came and went'}</li>)}</ul>}
      </section>
      {!s.player.paths.fame.active && <section className="fl-block">
        <h3>Someone to answer the phone</h3>
        <Do label="Hire a publicist for a year" small={cashText(game.sim, weeksPay(game.sim, 4))} reason={locked ?? prBlocker(game.sim)} onClick={() => act('hire_pr')} />
      </section>}
      {!rumourBlocker(game.sim) && targets.length > 0 && <Group title="Plant a story" meta="About somebody else" collapsible>
        <p>You pay a man who knows a man. It may run, it may not, and it may be traced back to you.</p>
        <div className="fl-row">
          <label>About <select data-nav value={about} onChange={(e) => setAbout(e.target.value)}>{targets.map((n) => <option key={n.id} value={n.id}>{fullName(n)}</option>)}</select></label>
          {([['money', 'Their money'], ['work', 'Their work'], ['private_life', 'Their private life']] as const).map(([id, label]) => <Do key={id} label={label} small={cashText(game.sim, weeksPay(game.sim, 2))} reason={locked} onClick={() => act('plant_rumour', { target: about, angle: id })} />)}
        </div>
      </Group>}
      {older.length > 0 && <Group title="Cuttings" meta={count(older.length, 'older story', 'older stories')} collapsible><ul className="fl-list">{older.map((x) => <li key={x.id}><b>{x.coverage[0]!.headline}</b> {outletById(game.sim, x.coverage[0]!.outletId)?.name}, {yearOfDay(x.day)}</li>)}</ul></Group>}
    </>
  );
}

const WHO: Record<FameAudience, string> = { general: 'People in general', young: 'The young', older: 'Older people', press: 'Reporters', industry: 'People in the business', street: 'Your own streets', online: 'People online', fans: 'Your fans' };

function FansTab({ game }: { game: Game }) {
  const s = game.state;
  const layer = fameLayer(game.sim);
  // Only the ones who have made up their minds; strangers online once there is an online.
  const shown = (Object.keys(WHO) as FameAudience[]).filter((a) => Math.abs(layer.opinion[a]) >= 15 && (a !== 'online' || platformsNow(game.sim).length > 0));
  const best = [...shown].sort((a, b) => layer.opinion[b] - layer.opinion[a]);
  const circle = s.player.paths.fame.fameCircle ?? [];
  return (
    <>
      <section className="fl-block">
        <h3>How far your name goes</h3>
        <ul className="fl-list">{FAME_AREAS.filter((a) => layer.reach[a] >= 4).map((a) => { const place = areaName(game.sim, a); return <li key={a}><b>{place[0]!.toUpperCase() + place.slice(1)}</b> {reachWord(layer.reach[a])}</li>; })}</ul>
      </section>
      <section className="fl-block">
        <h3>What they think</h3>
        {best.length ? <ul className="fl-list">{best.map((a) => <li key={a} className={layer.opinion[a] < -14 ? 'tone-bad' : undefined}><b>{WHO[a]}</b> {opinionWord(layer.opinion[a])}</li>)}<li>Everyone else is still deciding.</li></ul> : <p className="meta">They know the name. They have not decided about the person.</p>}
      </section>
      {circle.length > 0 && <section className="fl-block"><h3>Your people</h3><ul className="fl-list">{circle.map((m) => <li key={m.npcId}><b>{s.npcs[m.npcId] ? `${s.npcs[m.npcId]!.firstName} ${s.npcs[m.npcId]!.surname}` : 'Someone from before'}</b> {m.role === 'day_one' ? 'there from the start' : 'your manager'}, {m.loyalty >= 70 ? 'would take a call at four in the morning' : m.loyalty >= 40 ? 'loyal while it is going well' : 'has started asking what is in it for them'}</li>)}</ul></section>}
    </>
  );
}

function DealsTab({ game, onChange }: { game: Game; onChange: () => void }) {
  const { act, note, locked } = useAct(game, onChange);
  const s = game.state;
  const life = s.publicLife;
  const deals = life?.deals ?? [];
  const offers = deals.filter((d) => d.status === 'offered' && d.answerBy >= s.day);
  const running = deals.filter((d) => d.status === 'running');
  const lanes = (s.player.paths.fame.contracts ?? []).filter((c) => c.until > s.day);
  const lost = deals.filter((d) => d.status === 'dropped').slice(-3).reverse();
  const closed = dealsClosedReason(game.sim);
  const club = s.player.paths.fame.sportsClub;
  return (
    <>
      <Note text={note} />
      <section className="fl-block">
        <h3>On the table</h3>
        {offers.length ? offers.map((d) => (
          <div className="fl-deal" key={d.id}>
            <div><strong>{d.brand}</strong><p>{DEAL_LABEL[d.kind]}{d.platformId ? ` on ${platformById(game.sim, d.platformId)?.name}` : ''}: {cashText(game.sim, d.pay)}{d.months > 1 ? ` over ${d.months} months` : ''}. {d.postsOwed ? 'They want two posts, marked as adverts. ' : ''}{d.clean ? 'They leave if you are in a scandal.' : 'They don’t mind trouble; some people will mind them.'}</p></div>
            <div className="fl-row"><Do label="Sign" primary reason={locked ?? closed} onClick={() => act('answer_deal', { deal: d.id, accept: true })} /><Do label="Turn it down" reason={locked} onClick={() => act('answer_deal', { deal: d.id, accept: false })} /></div>
          </div>
        )) : <p className="meta">{closed ?? 'No offers this month. They come when people have seen you lately.'}</p>}
      </section>
      {(running.length > 0 || lanes.length > 0 || club) && (
        <section className="fl-block">
          <h3>Paying you now</h3>
          <ul className="fl-list">
            {running.map((d) => <li key={d.id}><b>{d.brand}</b> {DEAL_LABEL[d.kind].toLowerCase()}, {count(d.months - d.paidMonths, 'payment')} to come{d.postsOwed ? `; you still owe ${count(d.postsOwed, 'post')}` : ''}</li>)}
            {lanes.map((c, i) => <li key={`${c.kind}-${i}`}><b>{c.label}</b> {cashText(game.sim, c.weekly)} a week until {yearOfDay(c.until)}</li>)}
            {club && <li><b>{club.name}</b> you own {club.stakePct}%</li>}
          </ul>
        </section>
      )}
      {life?.earned && life.earned.units > 0n && <p className="meta">Brands and apps have paid you {cashText(game.sim, life.earned)} so far.</p>}
      {lost.length > 0 && <section className="fl-block"><h3>Deals that ended badly</h3><ul className="fl-list">{lost.map((d) => <li key={d.id}><b>{d.brand}</b> {d.dropReason}</li>)}</ul></section>}
    </>
  );
}

