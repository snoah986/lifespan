/** Named things: what the family has always had, and what you would rather nobody found. */
import { formatDate, yearOfDay } from '../../engine/calendar';
import type { Game } from '../../engine/game';
import type { HeirloomEvent } from '../../engine/state';
import { fullName } from '../../engine/sim';
import { deed } from '../../systems/echoes/coldCases';
import { couldLeaveTo, gone, leaveTo, proofChoices, proofIncident, useProof } from '../../systems/echoes/keepsakes';
import { playerHeirlooms } from '../../systems/heirlooms';
import { Deal, type Say } from './HomePage';

const HOW: Partial<Record<HeirloomEvent['kind'], string>> = { made: 'Yours since', bought: 'You bought it in', gifted: 'Given to you in', inherited: 'It came to you in', bequeathed: 'Left to you in' };

export function Keepsakes({ game, say }: { game: Game; say: Say }) {
  const { sim, state: s } = game;
  const items = playerHeirlooms(sim).filter((h) => !gone(h));
  if (!items.length) return null;
  const people = game.age >= 18 ? couldLeaveTo(sim) : [];
  return (
    <section className="keepsakes">
      <h3>Things you have kept</h3>
      {items.map((h) => {
        const got = [...h.provenance].reverse().find((e) => HOW[e.kind]);
        const x = proofIncident(s, h);
        return (
          <article key={h.id}>
            <h4>{h.name}{h.proof?.hidden && <span className="meta"> · hidden</span>}</h4>
            <p className="meta">{got ? `${HOW[got.kind]} ${yearOfDay(got.day)}${got.fromName ? `, from ${got.fromName}` : ''}.` : `Yours since ${yearOfDay(h.since)}.`}</p>
            {h.proof && x && h.proof.seen === s.player.id && <>
              <p>{h.proof.note} It is about {formatDate(x.day, s.region)}: “{deed(x)}.”</p>
              <div className="deal-row">{proofChoices(sim, h).map((c) => <Deal key={c.id} label={c.label} detail={c.hint} why={c.why} onClick={() => say({ ok: true, message: useProof(sim, h.id, c.id) })} />)}</div>
            </>}
            {h.proof && h.proof.seen !== s.player.id && <p className="meta">You have not looked at it properly.</p>}
            {people.length > 0 && (
              <label className="leave-to">Leave it to{' '}
                <select data-nav value={people.some((n) => n.id === h.bequestTo) ? h.bequestTo : ''} onChange={(e) => say({ ok: true, message: leaveTo(sim, h.id, e.target.value || undefined) })}>
                  <option value="">whoever gets the rest</option>
                  {people.map((n) => <option key={n.id} value={n.id}>{fullName(n)}</option>)}
                </select>
              </label>
            )}
          </article>
        );
      })}
    </section>
  );
}
