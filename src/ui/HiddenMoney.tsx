/** Crime → where the cash sits: hiding it, washing it, the things you know about people, and running. */
import { useState } from 'react';
import { yearOfDay } from '../engine/calendar';
import type { Game } from '../engine/game';
import { formatMoney, multiply, zero, type Money } from '../engine/money';
import type { StashMethod } from '../engine/state';
import { STASH_HINTS, WASH_METHODS, hideCash, recoverCash, scrutinyOf, spendBlackmail, stashLabel, washBlocker, washCash, type WashMethod } from '../systems/lifestyle';
import { HUBS, fleeAbroad, returnHome, travelState } from '../systems/travel';
import { Action, Group } from './kit';
import { youPageAccess } from './lifeGates';

const SUMS: { label: string; share: number }[] = [{ label: 'A little', share: 0.1 }, { label: 'A quarter', share: 0.25 }, { label: 'Half', share: 0.5 }, { label: 'All of it', share: 1 }];
const WAYS: readonly StashMethod[] = ['buried', 'crypto', 'offshore'];

export function Stash({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const [share, setShare] = useState(0.25);
  const [note, setNote] = useState<string>();
  if (youPageAccess(game.age).minor) return <p className="meta">Not at your age.</p>;
  const cash = (m: Money) => formatMoney(m, { date: s.day });
  const say = (text: string) => { setNote(text); onChange(); };
  const dirty = s.player.paths.crime.stash;
  const amount = multiply(s.player.money, share);
  const wash = dirty && dirty.units > 0n ? multiply(dirty, share) : amount;
  const year = yearOfDay(s.day);
  const look = scrutinyOf(game.sim);
  const held = (way: StashMethod) => s.lifestyle?.stash[way] ?? zero(s.player.money.currency);
  const known = s.lifestyle?.blackmail ?? 0;
  return (
    <>
      {note && <p className="shift-note">{note}</p>}
      <p>{look >= 60 ? 'The tax office has your name on a desk.' : look >= 30 ? 'Somebody at the bank has started asking.' : 'Nobody is asking where it came from.'}</p>
      <div className="fl-row" role="group" aria-label="How much">
        {SUMS.map((x) => <button key={x.label} data-nav type="button" aria-pressed={share === x.share} className={share === x.share ? 'fl-pick on' : 'fl-pick'} onClick={() => setShare(x.share)}>{x.label}</button>)}
      </div>
      <Group title="Hide it" collapsible open>
        <div className="acts">
          {WAYS.filter((way) => way !== 'crypto' || year >= 2010).map((way) => (
            <Action key={way} label={`${stashLabel(way)}: put ${cash(amount)} away`} hint={`${held(way).units > 0n ? `${cash(held(way))} there now. ` : ''}${STASH_HINTS[way]}`} reason={amount.units <= 0n ? 'You have nothing to hide.' : undefined} onClick={() => say(hideCash(game.sim, way, amount))} />
          ))}
          {WAYS.filter((way) => held(way).units > 0n).map((way) => <Action key={`back-${way}`} label={`Fetch ${cash(held(way))} back`} hint={`From the ${stashLabel(way).toLowerCase()}.`} onClick={() => say(recoverCash(game.sim, way))} />)}
        </div>
      </Group>
      <Group title="Give it a history" collapsible open>
        <div className="acts">
          {(Object.keys(WASH_METHODS) as WashMethod[]).filter((way) => way !== 'crypto' || year >= 2013).map((way) => (
            <Action key={way} label={`${WASH_METHODS[way].label}: ${cash(wash)}`} hint={`${WASH_METHODS[way].hint} It costs you ${cash(multiply(wash, WASH_METHODS[way].fee))}.`} reason={wash.units <= 0n ? 'There is nothing to wash.' : washBlocker(game.sim, way)} onClick={() => say(washCash(game.sim, wash, way))} />
          ))}
        </div>
      </Group>
      {known > 0 && (
        <Group title="What you know about people" collapsible>
          <Action label="Use it" hint={known >= 60 ? 'You could end careers. One word, and a file goes missing.' : 'A photograph, a name, and a quiet conversation.'} reason={known < 30 ? 'You do not know enough yet to frighten anybody.' : undefined} onClick={() => say(spendBlackmail(game.sim))} />
        </Group>
      )}
    </>
  );
}

/** Running: it is a way out of trouble, not a holiday. */
export function Exile({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  if (youPageAccess(game.age).minor) return null;
  const s = game.state;
  const travel = travelState(game.sim);
  const say = (text: string) => { setNote(text); onChange(); };
  const wanted = s.player.paths.crime.heat >= 50 || s.player.flags.includes('fugitive') || s.player.flags.includes('rico_target');
  if (!travel.exile && !wanted && !note) return null;
  return (
    <Group title={travel.exile ? 'In hiding' : 'Run'} collapsible open>
      {note && <p className="shift-note">{note}</p>}
      {travel.exile ? (
        <>
          <p>You are in {travel.hub === 'safe_haven' ? 'a small country with no treaty' : HUBS[travel.hub].label}. The file is still open at home.</p>
          <Action label="Go home" hint="If they are not waiting." onClick={() => say(returnHome(game.sim))} />
        </>
      ) : (
        <div className="acts">
          {(['marbella', 'dubai', 'safe_haven'] as const).filter((hub) => hub !== 'dubai' || yearOfDay(s.day) >= 1990).map((hub) => (
            <Action key={hub} label={hub === 'safe_haven' ? 'Somewhere with no treaty' : HUBS[hub].label} hint={HUBS[hub].hint} onClick={() => say(fleeAbroad(game.sim, hub))} />
          ))}
        </div>
      )}
    </Group>
  );
}
