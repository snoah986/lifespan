/** Out and about: walk your own streets, get to work, keep going to the same café, and look after the place. */
import { useMemo, useState } from 'react';
import type { PlaceKind, SceneBrief, SceneResult } from '../../contracts/city';
import type { Game } from '../../engine/game';
import { careerById } from '../../data/careers';
import { fullName } from '../../engine/sim';
import { strollBrief, wearOf } from '../../systems/city/brief';
import { causesOpen, deedsFor, dropCause, goodIn, mine, startCause, threatHere, workFor } from '../../systems/city/causes';
import { HAUNT_KINDS, hauntHere, isHaunt, isRegular, setHabit, visit, visitReason, visitWords } from '../../systems/city/haunts';
import { chooseWay, finishJourney, journeyBrief, journeyTo, latenessOf, playedThisMonth, wayToWork, workDistrict } from '../../systems/city/journey';
import { cityView } from '../../systems/city/state';
import { districtPlan, placeIn } from '../../world/places';
import type { PageId } from '../frame/sections';
import { Action, Group, cashOf } from '../kit';
import { weatherFor } from '../streetView';
import { CityStage } from './CityStage';
import { RealStage } from './RealStage';
import { hasStreets } from '../../world/map/sectors';
import './city.css';

/** The page a door leads to, and what the door says. */
const DOORS: Partial<Record<PlaceKind, { page: PageId; hint: string }>> = {
  home: { page: 'property', hint: 'Go in' }, work: { page: 'career', hint: 'See how the job is going' }, school: { page: 'school', hint: 'Go in' }, shop: { page: 'shop', hint: 'Go in and shop' },
  hospital: { page: 'health', hint: 'See somebody' }, police: { page: 'claims', hint: 'Report something, or ask' }, station: { page: 'map', hint: 'Look at the rest of the city' }, garage: { page: 'desk', hint: 'Cars, and what they cost' },
};
const CAUSE_NAME = { save_place: 'Keeping it open', watch: 'The neighbourhood watch', youth_team: 'The under-twelves', paper: 'The local paper' } as const;
const word = (n: number): string => (n >= 85 ? 'You could not ask for more behind it.' : n >= 60 ? 'It has real weight behind it.' : n >= 35 ? 'People have started to take it seriously.' : n >= 15 ? 'It is a few of you in a cold room.' : 'It is hanging on by you alone.');

export function OutPage({ game, onChange, onPage }: { game: Game; onChange: () => void; onPage: (p: PageId) => void }) {
  const { sim } = game;
  const s = game.state;
  const [scene, setScene] = useState<{ brief: SceneBrief; title: string }>();
  const [note, setNote] = useState<string>();
  const here = s.player.neighbourhood;
  const plan = useMemo(() => districtPlan(s.city, here), [s.city, here]);
  const weather = weatherFor(s.seed, s.day);
  const wear = wearOf(sim, here);
  const good = goodIn(s);
  const threat = threatHere(s);
  const where = workDistrict(s);
  const way = wayToWork(sim);
  const late = latenessOf(s);
  const tell = (t: string) => { setNote(t); onChange(); };

  const done = (r: SceneResult) => {
    const was = scene!;
    setScene(undefined);
    if (was.brief.kind === 'journey') tell(finishJourney(sim, was.brief, r));
    else onChange();
  };
  const useDoor = (id: string): string => {
    const p = plan.places.find((x) => x.id === id)!;
    const shut = cityView(s).shut[id];
    if (shut) return `${p.name} is ${shut.now} now. You stand there anyway for a minute.`;
    if (isHaunt(p.kind)) { const text = visit(sim, p.kind); onChange(); return text; }
    const to = DOORS[p.kind];
    if (!to || (p.kind === 'work' && !s.player.job)) return p.kind === 'work' ? 'There are people working in there. You are not one of them.' : 'It is locked.';
    setScene(undefined);
    onPage(to.page);
    return '';
  };

  return (
    <div className="out-page">
      <header className="out-hero">
        <div>
          <h1>{here}</h1>
          <p>{wear < 0.2 ? 'Swept steps, painted doors, and nothing blowing about.' : wear < 0.42 ? 'It has been worse, and it has been better. Most of the lights work.' : 'There is litter in the gutters, and a shop with its shutter down for good.'}{good > 12 ? ' People here have put work into it, and it shows.' : ''}{threat ? ` There is a notice on the door of ${threat.name}.` : ''}</p>
        </div>
        <button data-nav type="button" className="out-go" onClick={() => { setNote(undefined); setScene({ brief: strollBrief(sim, weather), title: 'Out for a walk' }); }}>Go outside</button>
      </header>
      {note && <p className="out-note" role="status">{note}</p>}

      {s.player.job && way && where && (
        <Group title="Getting to work" meta={where === here ? 'Round the corner' : where}>
          <p className="out-lead">
            {careerById(s.player.job.careerId)?.titles[s.player.job.level]} in {where}. You {way.mode === 'walk' ? 'walk' : way.mode === 'car' ? 'drive' : way.mode === 'bicycle' ? 'cycle' : `take the ${way.mode}`}, about {way.minutes} minutes each way. {way.risk}
            {late.count > 0 && ` ${late.suspended ? 'You have been suspended for lateness once. There will not be a second time.' : late.warned ? 'You have had a written warning about the time.' : late.count === 1 ? 'You have been late once lately, and it was noticed.' : 'You have been late more than once lately, and it was noticed.'}`}
          </p>
          <div className="out-doors">
            <Action primary label={way.mode === 'car' ? 'Drive in this morning' : way.mode === 'bicycle' ? 'Cycle in this morning' : way.mode === 'walk' ? 'Walk in this morning' : `Run for the ${way.mode}`} hint="Play it. Arrive on time and it counts for you; arrive late and it does not." {...(playedThisMonth(s) ? { reason: 'You have made that journey this month.' } : {})} onClick={() => { const b = journeyBrief(sim, weather); if (b) { setNote(undefined); setScene({ brief: b, title: 'Getting to work' }); } }} />
            {journeyTo(sim, where).filter((o) => o.mode !== way.mode).map((o) => <Action key={o.mode} label={`Go by ${o.mode === 'walk' ? 'foot' : o.mode} instead`} hint={`${o.minutes} minutes, ${o.fare.units > 0n ? `${cashOf(game, o.fare)} each way` : 'free'}. ${o.risk}`} {...(o.reason ? { reason: o.reason } : {})} onClick={() => tell(chooseWay(sim, o.mode))} />)}
          </div>
        </Group>
      )}

      <Group title="Places you go" meta="Go often enough and they will know you">
        <div className="out-doors">
          {HAUNT_KINDS.map((k) => {
            const p = placeIn(plan, k);
            const h = hauntHere(s, k);
            const w = visitWords(sim, k);
            const why = visitReason(sim, k);
            const who = h?.people.map((id) => s.npcs[id]).filter((n) => n && n.deathDay === undefined).map((n) => fullName(n!));
            return (
              <div key={k}>
                <Action label={p.name} hint={`${w.label}. ${w.hint}.${h && isRegular(h) ? ` You are a regular${who?.length ? `: ${who.join(' and ')} will ask where you have been` : ''}.` : h ? ` You have been ${h.visits === 1 ? 'once' : h.visits === 2 ? 'twice' : `${h.visits} times`}.` : ''}`} {...(why ? { reason: why } : {})} onClick={() => tell(visit(sim, k))} />
                {h && !cityView(s).shut[p.id] && <button data-nav type="button" className="link" onClick={() => tell(setHabit(sim, k, !h.habit))}>{h.habit ? 'Stop going every month' : 'Go every month'}</button>}
              </div>
            );
          })}
        </div>
      </Group>

      <Group title="Looking after the place" meta={good > 25 ? 'It is a better street for you' : undefined}>
        {mine(s).map((c) => (
          <div key={c.id} className="out-cause">
            <h3>{c.kind === 'save_place' && threat ? `Saving ${threat.name}` : CAUSE_NAME[c.kind]}</h3>
            <p className="out-lead">{word(c.strength)}{c.wins ? ` Champions ${c.wins === 1 ? 'once' : c.wins === 2 ? 'twice' : `${c.wins} times`}.` : ''}</p>
            <div className="out-doors">
              {deedsFor(sim, c).map((d) => <Action key={d.id} label={d.label} hint={d.hint} {...(d.reason ? { reason: d.reason } : {})} onClick={() => tell(workFor(sim, c.id, d.id))} />)}
            </div>
            <button data-nav type="button" className="link" onClick={() => tell(dropCause(sim, c.id))}>Give it up</button>
          </div>
        ))}
        <div className="out-doors">
          {causesOpen(sim).map((c) => <Action key={c.kind} label={c.title} hint={c.line} {...(c.reason ? { reason: c.reason } : {})} onClick={() => tell(startCause(sim, c.kind))} />)}
        </div>
      </Group>

      {scene && (hasStreets(s.city, cityView(s).realStreet?.district ?? here)) ? <RealStage game={game} brief={scene.brief} title={scene.title} onDone={done} onPlace={useDoor} doorHint={(id) => { const p = plan.places.find((x) => x.id === id); return !p ? '' : cityView(s).shut[id] ? `It is ${cityView(s).shut[id]!.now} now` : isHaunt(p.kind) ? visitReason(sim, p.kind) ?? visitWords(sim, p.kind).label : DOORS[p.kind]?.hint ?? ''; }} /> : scene && <CityStage brief={scene.brief} title={scene.title} onDone={done} onPlace={useDoor} doorHint={(id) => { const p = plan.places.find((x) => x.id === id); return !p ? '' : cityView(s).shut[id] ? `It is ${cityView(s).shut[id]!.now} now` : isHaunt(p.kind) ? visitReason(sim, p.kind) ?? visitWords(sim, p.kind).label : DOORS[p.kind]?.hint ?? ''; }} />}
    </div>
  );
}
