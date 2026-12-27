/** Out and about: walk your own streets, get to work, keep going to the same café, and look after the place. */
import { jobTitle } from '../../data/bigJobs';
import { useMemo, useState } from 'react';
import type { PlaceKind, SceneBrief, SceneResult } from '../../contracts/city';
import type { Game } from '../../engine/game';
import { careerById } from '../../data/careers';
import { fullName } from '../../engine/sim';
import { strollBrief, wearOf } from '../../systems/city/brief';
import { causesOpen, deedsFor, dropCause, goodIn, mine, startCause, threatHere, workFor } from '../../systems/city/causes';
import { HAUNT_KINDS, hauntHere, isHaunt, isRegular, setHabit, visit, visitReason, visitWords } from '../../systems/city/haunts';
import { chooseWay, finishJourney, journeyBrief, journeyTo, latenessOf, playedThisMonth, wayToWork, workDistrict } from '../../systems/city/journey';
import { carModel } from '../../data/cars';
import { fillUp, fillUpReason, fuelFillCost, fuelPermille, ownedVehicle } from '../../systems/vehicles';
import { GoOutside } from './GoOutside';
import { cityView } from '../../systems/city/state';
import { districtPlan, placeIn } from '../../world/places';
import type { PageId } from '../frame/sections';
import { Action, Group, cashOf } from '../kit';
import { weatherFor } from '../streetView';
import { CityStage } from './CityStage';
import { facesOf } from './faces';
import './city.css';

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
  const car = ownedVehicle(sim);
  const tell = (t: string) => { setNote(t); onChange(); };

  const done = (r: SceneResult) => { const was = scene!; setScene(undefined); tell(finishJourney(sim, was.brief, r)); };

  return (
    <div className="out-page">
      <header className="out-hero">
        <div>
          <h1>{here}</h1>
          <p>{wear < 0.2 ? 'Swept steps, painted doors, and nothing blowing about.' : wear < 0.42 ? 'It has been worse, and it has been better. Most of the lights work.' : 'There is litter in the gutters, and a shop with its shutter down for good.'}{good > 12 ? ' People here have put work into it, and it shows.' : ''}{threat ? ` There is a notice on the door of ${threat.name}.` : ''}</p>
        </div>
        <GoOutside game={game} onChange={onChange} onPage={onPage} onSaid={setNote} />
      </header>
      {note && <p className="out-note" role="status">{note}</p>}

      {s.player.job && way && where && (
        <Group title="Getting to work" meta={where === here ? 'Round the corner' : where}>
          <p className="out-lead">
            {jobTitle(s)} in {where}. Pick a way in and go.
            {late.count > 0 && ` ${late.suspended ? 'You have been suspended for lateness once. There will not be a second time.' : late.warned ? 'You have had a written warning about the time.' : late.count === 1 ? 'You have been late once lately, and it was noticed.' : 'You have been late more than once lately, and it was noticed.'}`}
          </p>
          <div className="out-doors">
            {car && fuelPermille(car) < 600 && <Action label={carModel(car.kind).electric ? 'Charge the car' : 'Fill the car up'} hint={`${Math.round(fuelPermille(car) / 10)}% left. ${cashOf(game, fuelFillCost(sim, car))} for a full one.`} {...(fillUpReason(sim) ? { reason: fillUpReason(sim)! } : {})} onClick={() => tell(fillUp(sim))} />}
            {journeyTo(sim, where).map((o) => <Action key={o.mode} primary={o.mode === way.mode} label={`${o.label} · about ${o.minutes} min`} hint={`${o.fare.units > 0n ? `${cashOf(game, o.fare)} each way` : 'Free'}. ${o.risk} Arrive on time and it counts for you; arrive late and it does not.`} {...(playedThisMonth(s) ? { reason: 'You have already made this month’s journey.' } : o.reason ? { reason: o.reason } : {})} onClick={() => { chooseWay(sim, o.mode); const b = journeyBrief(sim, weather); if (b) { setNote(undefined); setScene({ brief: b, title: 'Getting to work' }); } }} />)}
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

      {scene && <CityStage brief={scene.brief} faces={facesOf(game)} title={scene.title} onDone={done} />}
    </div>
  );
}
