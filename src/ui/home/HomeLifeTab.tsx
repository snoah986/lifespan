/** Life at home: the people under the roof and next door, the door frame, jobs that want doing, and the area outside. */
import { Topics } from '../Topics';
import { formatDate, yearOfDay } from '../../engine/calendar';
import type { Game } from '../../engine/game';
import { ageOf, isAlive } from '../../engine/sim';
import { kindName, rentText, roomRent } from '../../systems/homeMarket';
import { haveRound, houseWarming, improveHome, knockNextDoor, lodgerBlocker, lodgerGoes, marksHere, neighboursOf, takeLodger, visitBlocker, warmingOffer, worksFor } from '../../systems/homeLife';
import { household, placeOf } from '../../systems/homeState';
import { neighbourhoodProfile } from '../../world/neighbourhoods';
import { areaNow } from '../../world/areas';
import { Facts } from '../kit';
import { Keepsakes } from './Keepsakes';
import { Portrait } from '../frame/Portrait';
import { subjectOf } from '../frame/YouPanel';
import { useProfiles } from '../frame/Profiles';
import { Deal, cap, roundly, type Say } from './HomePage';

const scale = (bp: number, words: [string, string, string, string]): string => words[bp < 0 ? 0 : bp < 700 ? 1 : bp < 1500 ? 2 : 3];

export function HomeLifeTab({ game, say }: { game: Game; say: Say }) {
  const s = game.state;
  const { openPerson } = useProfiles();
  const place = placeOf(s);
  const d = place.dwelling;
  const m = roundly(game);
  const adult = game.age >= 18;
  const mine = Boolean(s.home?.dwelling) && ['own', 'rented', 'council'].includes(place.status);
  const people = household(s);
  const near = neighboursOf(s);
  const marks = marksHere(s);
  const works = mine && adult ? worksFor(game.sim, d, place.status !== 'own') : [];
  const warming = warmingOffer(game.sim);
  const area = neighbourhoodProfile(d.city, d.area, yearOfDay(s.day), s.activeLaws, undefined, areaNow(game.sim, d.area, d.city));
  const lodger = s.home?.lodger;
  const visit = visitBlocker(game.sim);
  return (
    <div className="life-grid">
      <section>
        <h3>Under this roof</h3>
        {people.length === 0 && <p className="meta">Just you. The house rules are whatever you say they are.</p>}
        <ul className="life-people">
          {people.map(({ npc, as }) => (
            <li key={npc.id}><Portrait who={subjectOf(npc, s.day)} size={52} onClick={() => openPerson(npc.id)} /><div><strong>{npc.firstName}</strong><span className="listing-kind">Your {as}, {ageOf(npc, s.day)}</span>{as === 'lodger' && lodger && <span className="listing-kind">Pays {rentText(lodger.rentWeekly, d.city, s.day)}, and {lodger.habit}.</span>}</div></li>
          ))}
        </ul>
        {adult && mine && (lodger ? <Deal label="Ask the lodger to go" detail="You lose the rent and gain the bathroom." onClick={() => say(lodgerGoes(game.sim))} />
          : <Deal label="Take in a lodger" why={lodgerBlocker(game.sim)} detail={`About ${rentText(roomRent(game.sim, d.area, d.city), d.city, s.day)} for the spare room.`} onClick={() => say(takeLodger(game.sim))} />)}
      </section>

      {!['barracks', 'care'].includes(place.status) && (
        <section>
          <h3>Next door</h3>
          {near.length === 0 ? (adult ? <Deal label="Knock and say hello" detail="They have already noticed the curtains." onClick={() => say(knockNextDoor(game.sim))} /> : <p className="meta">Grown-ups nod to them over the wall.</p>) : (
            <ul className="life-people">
              {near.map(({ npc, habit, noisy }) => (
                <li key={npc.id}><Portrait who={subjectOf(npc, s.day)} size={52} onClick={() => openPerson(npc.id)} />
                  <div><strong>{npc.firstName} {npc.surname}</strong><span className={`listing-kind${noisy && npc.relationship < 30 ? ' bad' : ''}`}>{isAlive(npc) ? `${cap(npc.occupation ?? 'Between jobs')}. ${npc.firstName} ${habit}.` : 'Died. Somebody still takes the milk in.'}</span>
                    {isAlive(npc) && adult && <Deal label="Have them round" why={visit} onClick={() => say(haveRound(game.sim, npc.id))} />}</div></li>
              ))}
            </ul>
          )}
          {warming && <Deal main label={`House-warming · ${m(warming.cost)}`} why={warming.blocker} detail={`${warming.guests.slice(0, 5).map((g) => g.firstName).join(', ')}${warming.guests.length > 5 ? ` and ${warming.guests.length - 5} more` : ''} would come.`} onClick={() => say(houseWarming(game.sim))} />}
        </section>
      )}

      {!['barracks', 'care', 'cell'].includes(place.status) && <section><Topics game={game} ids={['street']} onChange={() => say({ ok: true, message: '' })} /></section>}

      {marks.length > 0 && <DoorFrame marks={marks} />}

      {works.length > 0 && (
        <section>
          <h3>Doing the place up</h3>
          <p className="meta">{d.condition < 35 ? 'The place is falling to bits.' : d.condition < 55 ? 'It has seen better decades.' : d.condition < 80 ? 'In fair repair.' : 'In good repair.'}{place.status === 'own' ? '' : ' The walls belong to somebody else, so paint is as far as it goes.'}</p>
          <div className="deal-col">
            {works.map((w) => <Deal key={w.id} label={`${w.label} · ${m(w.cost)}`} why={w.blocker} detail={`${w.effect}. ${place.status !== 'own' ? 'The landlord will thank you silently.' : w.adds.units > 0n ? `Adds about ${m(w.adds)} to the price.` : ''}`} onClick={() => say(improveHome(game.sim, w.id))} />)}
          </div>
        </section>
      )}

      <section>
        <h3>{d.area}</h3>
        <Facts rows={[
          ['Streets', scale(area.crimeExposureBp, ['Quiet', 'Mostly quiet', 'Rough in places', 'Rough'])],
          ['Getting about', scale(area.transitBp, ['Hard', 'Patchy', 'Easy', 'Very easy'])],
          ['Work within reach', scale(area.opportunityBp, ['Scarce', 'Some', 'Plenty', 'A great deal'])],
          ...(adult ? ([['A room here', rentText(roomRent(game.sim, d.area, d.city), d.city, s.day)]] as [string, string][]) : []),
        ]} />
      </section>

      {(s.home?.past?.length ?? 0) > 0 && (
        <section>
          <h3>Where you have lived</h3>
          <ul className="let-notes">{[...s.home!.past!].reverse().map((p, i) => <li key={i}><span>{yearOfDay(p.from)}{yearOfDay(p.to) !== yearOfDay(p.from) ? `–${yearOfDay(p.to)}` : ''}</span> {p.address}, {p.area}. {kindName(p, yearOfDay(p.from))}.</li>)}</ul>
        </section>
      )}
      <Keepsakes game={game} say={say} />
    </div>
  );
}

/** Pencil marks on the kitchen door frame, one a birthday. */
function DoorFrame({ marks }: { marks: ReturnType<typeof marksHere> }) {
  const names = [...new Set(marks.map((x) => x.name))];
  const low = 80;
  const y = (cm: number) => 262 - (cm - low) * 2.2;
  return (
    <section>
      <h3>The door frame</h3>
      <svg className="door-frame" viewBox="0 0 300 280" role="img" aria-label={marks.map((x) => `${x.name} at ${x.age}, ${x.cm} centimetres`).join('; ')}>
        <rect x={118} y={0} width={26} height={280} fill="#e9dfcb" /><rect x={144} y={0} width={5} height={280} fill="#b8ab92" />
        {marks.map((x) => {
          const side = names.indexOf(x.name) % 2 === 0;
          return <g key={`${x.who}${x.age}`}><path d={`M119 ${y(x.cm)}l24 -1`} stroke="#4c463f" strokeWidth={1.3} /><text x={side ? 108 : 160} y={y(x.cm) + 4} textAnchor={side ? 'end' : 'start'} fill="currentColor" fontSize={11}>{x.name}, {x.age}</text></g>;
        })}
      </svg>
      <p className="meta">{(() => { const last = marks.at(-1)!; return `${last.name} was ${last.cm} cm on ${formatDate(last.day, 'uk')}.`; })()}</p>
    </section>
  );
}
