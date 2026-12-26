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

const from = (e: HeirloomEvent): string => (e.fromName ? ` from ${e.fromName}` : '');
/** One line of an object's history. */
const LEDGER: Record<HeirloomEvent['kind'], (e: HeirloomEvent) => string> = {
  made: (e) => `It became ${e.ownerName}’s.`, bought: (e) => `${e.ownerName} bought it.`, gifted: (e) => `Given to ${e.ownerName}${from(e)}.`, inherited: (e) => `Came to ${e.ownerName}${from(e)}.`, bequeathed: (e) => `Left to ${e.ownerName}${from(e)}, in a will.`,
  pawned: (e) => `${e.ownerName} pawned it.`, sold: (e) => `${e.ownerName} sold it.`, lost: (e) => `${e.ownerName} lost it.`, stolen: (e) => `Stolen from ${e.ownerName}.`, recovered: (e) => `${e.ownerName} got it back.`, event: (e) => `${e.ownerName} had it with them that year.`,
};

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
            {h.provenance.length > 1 && (
              <details className="ledger"><summary data-nav>Where it has been</summary>
                <ol>{h.provenance.map((e, i) => <li key={i}><span className="meta">{yearOfDay(e.day)}</span> {LEDGER[e.kind](e)}</li>)}</ol>
              </details>
            )}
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
