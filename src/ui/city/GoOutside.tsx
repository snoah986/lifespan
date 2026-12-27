/** Straight out of your own front door, on foot, with your car at the kerb if you have one. */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { PlaceKind, SceneBrief, SceneResult } from '../../contracts/city';
import type { Game } from '../../engine/game';
import { strollBrief } from '../../systems/city/brief';
import { isHaunt, visit, visitWords } from '../../systems/city/haunts';
import { finishDrive } from '../../systems/city/journey';
import { cityView } from '../../systems/city/state';
import type { PageId } from '../frame/sections';
import { weatherFor } from '../streetView';
import { placeIn } from '../../world/places';
import { CarShop } from '../CarShop';
import { CityStage } from './CityStage';
import { facesOf } from './faces';
import './city.css';

/** The page a door leads to, and what the door says. */
const DOORS: Partial<Record<PlaceKind, { page: PageId; hint: string }>> = {
  home: { page: 'property', hint: 'Go in' }, work: { page: 'career', hint: 'See how the job is going' }, school: { page: 'school', hint: 'Go in' }, shop: { page: 'shop', hint: 'Go in and shop' },
  hospital: { page: 'health', hint: 'See somebody' }, police: { page: 'claims', hint: 'Report something, or ask' }, station: { page: 'map', hint: 'Look at the rest of the city' }, garage: { page: 'shop', hint: 'Look at the cars and motorbikes' },
};

export function GoOutside({ game, onChange, onPage, onSaid }: { game: Game; onChange: () => void; onPage: (p: PageId) => void; onSaid?: (text: string) => void }) {
  const { sim } = game;
  const s = game.state;
  const [brief, setBrief] = useState<SceneBrief>();
  const [showroom, setShowroom] = useState<string>();
  const plan = brief?.plan;
  const useDoor = (id: string): string => {
    const p = plan!.places.find((x) => x.id === id)!;
    const shut = cityView(s).shut[id];
    if (shut) return `${p.name} is ${shut.now} now. You stand there anyway for a minute.`;
    if (isHaunt(p.kind)) { const text = visit(sim, p.kind); onChange(); return text; }
    const to = DOORS[p.kind];
    if (!to || (p.kind === 'work' && !s.player.job)) return p.kind === 'work' ? 'There are people working in there. You are not one of them.' : 'It is locked.';
    setBrief(undefined);
    if (p.kind === 'garage') { setShowroom(p.name); return ''; }
    onPage(to.page);
    return '';
  };
  const hint = (id: string): string => {
    const p = plan!.places.find((x) => x.id === id);
    const shut = cityView(s).shut[id];
    return !p ? '' : shut ? `It is ${shut.now} now` : isHaunt(p.kind) ? visitWords(sim, p.kind).label : DOORS[p.kind]?.hint ?? '';
  };
  const done = (r: SceneResult) => { setBrief(undefined); const text = brief?.car ? finishDrive(sim, r.bumps) : ''; if (text) onSaid?.(text); onChange(); };
  // Back out on to the pavement by the garage, with whatever was bought standing at the kerb.
  const leave = () => { setShowroom(undefined); const b = strollBrief(sim, weatherFor(s.seed, s.day)); setBrief({ ...b, from: placeIn(b.plan, 'garage').door }); };
  return (
    <>
      <button data-nav type="button" className="out-go" disabled={game.blocked || s.ended} onClick={() => { onSaid?.(''); setBrief(strollBrief(sim, weatherFor(s.seed, s.day))); }}>Go outside</button>
      {brief && <CityStage brief={brief} faces={facesOf(game)} title="Outside your front door" onDone={done} onPlace={useDoor} doorHint={hint} />}
      {showroom && createPortal(<div className="showroom" role="dialog" aria-modal="true" aria-label={showroom}><button data-nav data-autofocus autoFocus type="button" className="showroom-out" onClick={leave}>Back outside</button><CarShop game={game} onChange={onChange} where="store" name={showroom} /></div>, document.body)}
    </>
  );
}
