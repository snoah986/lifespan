/** After a life ends: start somebody else in the same world. Laws, wars, firms and grudges are all still there. */
import { useState } from 'react';
import { yearOfDay } from '../engine/calendar';
import type { BabyOption } from '../engine/creation';
import { rivalOf, type NextLifeOptions } from '../engine/newLife';
import type { GameState } from '../engine/state';
import type { City } from '../world/historyTypes';
import { cityName } from '../world/countries';
import './worldRecord.css';

const CITIES: readonly City[] = ['london', 'new_york', 'berlin'];

export function NextLife({ state, roll, onPick }: { state: GameState; roll: (o: NextLifeOptions) => BabyOption[]; onPick: (b: BabyOption) => void }) {
  const [who, setWho] = useState<NextLifeOptions['who']>('stranger');
  const [gap, setGap] = useState<NextLifeOptions['gap']>(1);
  const [city, setCity] = useState<City>(state.city);
  const [babies, setBabies] = useState<BabyOption[]>();
  const rival = rivalOf(state);
  const died = yearOfDay(state.player.deathDay ?? state.day);
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setBabies(undefined); };
  const button = <T,>(value: T, now: T, set: (v: T) => void, label: string) => <button key={label} data-nav type="button" aria-pressed={value === now} onClick={() => change(set)(value)}>{label}</button>;
  return (
    <div className="next-life">
      <h3>Start somebody new in this world</h3>
      <p>The laws, wars, firms, unsolved cases and changed streets that {state.player.firstName} left behind all stay. You are born into them.</p>
      {rival && (
        <fieldset><legend>Who</legend><div className="choices">
          {button('stranger', who, setWho, 'A family they never met')}
          {button('rival', who, setWho, `The family of ${rival.name} ${rival.surname}, who hated them`)}
        </div></fieldset>
      )}
      <fieldset><legend>When</legend><div className="choices">
        {button(1 as const, gap, setGap, `The next year, ${died + 1}`)}
        {button(20 as const, gap, setGap, `Twenty years on, ${died + 20}`)}
      </div></fieldset>
      <fieldset><legend>Where</legend><div className="choices">{CITIES.map((c) => button(c, city, setCity, cityName(c)))}</div></fieldset>
      <div><button data-nav type="button" className="primary" onClick={() => setBabies(roll({ who, gap, city }))}>{babies ? 'Show three others' : 'See who is born'}</button></div>
      {babies && (
        <div className="next-life-babies">
          {babies.map((b) => (
            <button key={b.seed} data-nav type="button" onClick={() => onPick(b)}>
              <strong>{b.name}</strong>
              <span>Born in {b.neighbourhood}, {yearOfDay(b.birthDay)}</span>
              <span className="meta">{b.family.slice(0, 3).map((f) => `${f.name}, ${f.relation}`).join(' · ')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
