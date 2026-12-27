/**
 * Straight out of your own front door, on foot, with your car at the kerb if you have one.
 *
 * The street stays where it is while a menu page is open over it, so coming back puts you where you were standing.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PlaceKind, SceneBrief, SceneResult } from '../../contracts/city';
import { formatDate } from '../../engine/calendar';
import type { AdvanceMode, Game } from '../../engine/game';
import { strollBrief } from '../../systems/city/brief';
import { isHaunt, visit, visitWords } from '../../systems/city/haunts';
import { finishDrive } from '../../systems/city/journey';
import { pocketPhone } from '../../systems/city/pocket';
import { cityView } from '../../systems/city/state';
import type { PageId } from '../frame/sections';
import { weatherFor } from '../streetView';
import { placeIn } from '../../world/places';
import { CarShop } from '../CarShop';
import { CityStage } from './CityStage';
import { StreetPhone } from './StreetPhone';
import './city.css';

/** The page a door leads to, and what the door says. */
const DOORS: Partial<Record<PlaceKind, { page: PageId; hint: string }>> = {
  home: { page: 'property', hint: 'Go in' }, work: { page: 'career', hint: 'See how the job is going' }, school: { page: 'school', hint: 'Go in' }, shop: { page: 'shop', hint: 'Go in and shop' },
  hospital: { page: 'health', hint: 'See somebody' }, police: { page: 'claims', hint: 'Report something, or ask' }, station: { page: 'map', hint: 'Look at the rest of the city' }, garage: { page: 'shop', hint: 'Look at the cars and motorbikes' },
};

/** The button. The street itself belongs to the whole game, so it outlives the page the button is on. */
export function GoOutside({ game, onOutside }: { game: Game; onOutside: () => void }) {
  return <button data-nav type="button" className="out-go" disabled={game.blocked || Boolean(game.state.ended)} onClick={onOutside}>Go outside</button>;
}

interface StreetProps {
  game: Game;
  /** Covered: a page or a question is on the screen instead. */
  hidden: boolean;
  pages: ReadonlySet<PageId>;
  onChange: () => void;
  /** A door or the phone opened a page. The street waits. */
  onPage: (p: PageId) => void;
  onSkip: (m: AdvanceMode) => void;
  /** Gone in for good. */
  onHome: (said: string) => void;
}

export function Street({ game, hidden, pages, onChange, onPage, onSkip, onHome }: StreetProps) {
  const { sim } = game;
  const s = game.state;
  const out = (): SceneBrief => strollBrief(sim, weatherFor(s.seed, s.day));
  // Another day, another address or another car is another scene.
  const ride = s.player.assets?.vehicle;
  const now = [s.day, s.city, s.player.neighbourhood, ride?.kind, ride?.paint].join('|');
  const drawn = useRef(now);
  const day = useRef(s.day);
  const [arrival, setArrival] = useState<string>();
  const [brief, setBrief] = useState<SceneBrief>(out);
  const [showroom, setShowroom] = useState<string>();
  useEffect(() => { if (hidden || showroom || drawn.current === now) return; drawn.current = now; setArrival(s.day === day.current ? undefined : `It is ${formatDate(s.day, s.region)} now.`); day.current = s.day; setBrief(out()); }, [hidden, showroom, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = brief.plan;
  const phone = pocketPhone(sim);
  const useDoor = (id: string): string => {
    const p = plan.places.find((x) => x.id === id)!;
    const shut = cityView(s).shut[id];
    if (shut) return `${p.name} is ${shut.now} now. You stand there anyway for a minute.`;
    if (isHaunt(p.kind)) { const text = visit(sim, p.kind); onChange(); return text; }
    const to = DOORS[p.kind];
    if (!to || (p.kind === 'work' && !s.player.job)) return p.kind === 'work' ? 'There are people working in there. You are not one of them.' : 'It is locked.';
    if (p.kind === 'garage') { setShowroom(p.name); return ''; }
    onPage(to.page);
    return '';
  };
  const hint = (id: string): string => {
    const p = plan.places.find((x) => x.id === id);
    const shut = cityView(s).shut[id];
    return !p ? '' : shut ? `It is ${shut.now} now` : isHaunt(p.kind) ? visitWords(sim, p.kind).label : DOORS[p.kind]?.hint ?? '';
  };
  const done = (r: SceneResult) => { const text = brief.car ? finishDrive(sim, r.bumps) : ''; onChange(); onHome(text); };
  // Back out on to the pavement by the garage, with whatever was bought standing at the kerb.
  const leave = () => { drawn.current = now; const b = out(); setBrief({ ...b, from: placeIn(b.plan, 'garage').door }); setShowroom(undefined); };
  return (
    <>
      <CityStage brief={brief} title="Outside your front door" onDone={done} onPlace={useDoor} doorHint={hint} game={game} onChange={onChange} hidden={hidden || Boolean(showroom)} {...(arrival ? { arrival } : {})}
        {...(phone ? { phone: (close: () => void) => <StreetPhone game={game} phone={phone} pages={pages} onClose={close} onPage={(p) => { close(); onPage(p); }} onSkip={(m) => { close(); onSkip(m); }} /> } : {})} />
      {showroom && !hidden && createPortal(<div className="showroom" role="dialog" aria-modal="true" aria-label={showroom}><button data-nav data-autofocus autoFocus type="button" className="showroom-out" onClick={leave}>Back outside</button><CarShop game={game} onChange={onChange} where="store" name={showroom} /></div>, document.body)}
    </>
  );
}
