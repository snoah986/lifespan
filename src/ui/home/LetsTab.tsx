/** Homes you let: each one with its address, its books and the person who lives in it. */
import { useState } from 'react';
import { formatDate, yearOfDay } from '../../engine/calendar';
import type { Game } from '../../engine/game';
import { multiply } from '../../engine/money';
import type { OwnedProperty } from '../../engine/state';
import { kindName, rentText } from '../../systems/homeMarket';
import { improveLet, worksFor } from '../../systems/homeLife';
import { moveInBlocker, moveIntoOwned } from '../../systems/homeMoves';
import { REPAIR_WORDS, applicantsFor, chooseTenant, contentWord, giveNotice, noticeMonths, payRecord, raiseRent, rentReview, repairNow } from '../../systems/lettings';
import { portfolioView, propertyCashflow, sellProperty, setPropertyManager } from '../../world/property';
import { Facts, Group } from '../kit';
import { Portrait } from '../frame/Portrait';
import { subjectOf } from '../frame/YouPanel';
import { Facade } from './HomeCutaway';
import { AuctionRoom, Deal, LetMarket, cap, roundly, type Say } from './HomePage';

export function LetsTab({ game, say }: { game: Game; say: Say }) {
  const s = game.state;
  const view = portfolioView(game.sim);
  const m = roundly(game);
  const month = (w: typeof view.totals.net) => m(multiply(w, 52 / 12));
  const inside = s.player.paths.crime.busy === 'prison';
  const taking = view.rows.filter((r) => !r.empty);
  const net = taking.reduce((t, r) => t + r.net.units, 0n);
  return (
    <>
      {view.rows.length > 0 && (
        <section className="let-sum">
          <Facts rows={[
            [view.rows.length === 1 ? 'The home is worth' : 'Together worth', m(view.totals.value)],
            ...(view.totals.mortgage.units > 0n ? ([['Yours of that', m(view.totals.equity)]] as [string, string][]) : []),
            ...(taking.length === view.rows.length ? ([['Left each month', month({ ...view.totals.net, units: net })]] as [string, string][]) : [['Empty', `${view.rows.length - taking.length} of ${view.rows.length}`]] as [string, string][]),
          ]} />
          <Deal label={view.manager ? 'Run them yourself' : 'Hire a manager'} detail={view.manager ? 'The manager takes 8% of the rent, picks tenants, mends things and reviews the rent.' : 'For 8% of the rent: picks tenants, mends things, reviews the rent.'} onClick={() => say({ ok: true, message: setPropertyManager(game.sim, !view.manager) })} />
        </section>
      )}
      {view.rows.map((r) => <LetCard key={r.property.id} game={game} property={r.property} say={say} managed={view.manager} />)}
      {view.rows.length === 0 && <p className="meta">You let nothing yet. A home bought here is somebody else’s address and your boiler.</p>}
      {!inside && <AuctionRoom game={game} say={say} />}
      {!inside && <LetMarket game={game} say={say} />}
    </>
  );
}

function LetCard({ game, property, say, managed }: { game: Game; property: OwnedProperty; say: Say; managed: boolean }) {
  const s = game.state;
  const [ask, setAsk] = useState<'sell' | 'notice'>();
  const record = s.home?.lets[property.id];
  if (!record) return null;
  const d = record.dwelling;
  const m = roundly(game);
  const row = propertyCashflow(game.sim, property);
  const month = (w: typeof row.net) => m(multiply(w, 52 / 12));
  const tenant = record.tenant;
  const npc = tenant && s.npcs[tenant.npcId];
  const review = tenant && rentReview(game.sim, property.id);
  const pays = tenant && payRecord(game.sim, property, tenant);
  const works = worksFor(game.sim, d, false);
  return (
    <article className="let-card">
      <header>
        <Facade kind={d.kind} city={d.city} garden={d.garden} tired={d.condition < 40} lit={Boolean(tenant)} />
        <div>
          <span className="listing-area">{d.area}</span>
          <h3>{d.address}</h3>
          <span className="listing-kind">{kindName(d, yearOfDay(s.day))}, {d.sqm} m², bought {yearOfDay(property.bought)}</span>
        </div>
        <Facts rows={[
          ['Worth', m(property.value)],
          ...(property.mortgage.units > 0n ? ([['Owed on it', `${m(property.mortgage)} at ${(row.rateBp / 100).toFixed(2)}%${record.finance === 'btl' ? ', interest only' : ''}`]] as [string, string][]) : []),
          [tenant ? 'Rent' : 'Would let for', rentText(property.rentWeekly, d.city, s.day)],
          ...(tenant ? ([['Left each month', month(row.net)]] as [string, string][]) : ([['Costs you, empty', `${month({ ...row.net, units: row.mortgage.units + row.costs.units })} a month`]] as [string, string][])),
        ]} />
      </header>
      {tenant && npc ? (
        <div className="let-tenant">
          <Portrait who={subjectOf(npc, s.day)} size={76} />
          <div className="let-who">
            <strong>{npc.firstName} {npc.surname}</strong>
            <span className="listing-kind">{cap(npc.occupation ?? 'Between jobs')}. {tenant.household}. Here since {yearOfDay(tenant.since)}.</span>
            <p>{npc.firstName} {tenant.habit}.</p>
            <p className={pays!.good ? 'good' : 'bad'}>{pays!.text}. <span className={tenant.content < 45 ? 'bad' : 'meta'}>{contentWord(tenant.content)}.</span></p>
            {tenant.leaving && <p className="let-going">Goes on {formatDate(tenant.leaving.day, s.region)}{record.wanted ? '. Then it is yours to move into.' : '.'}</p>}
          </div>
          <div className="deal-col">
            {tenant.repair && <Deal main label={`Mend it · ${m(tenant.repair.cost)}`} why={s.player.money.units < tenant.repair.cost.units ? 'You do not have it.' : undefined} detail={`${npc.firstName} ${REPAIR_WORDS[tenant.repair.kind].ask}.${tenant.repair.months >= 2 ? ` That was ${tenant.repair.months} months ago.` : ''}`} onClick={() => say(repairNow(game.sim, property.id))} />}
            {review && <Deal label="Put the rent up" why={review.blocker} detail={`To ${rentText(review.to, d.city, s.day)}.`} onClick={() => say(raiseRent(game.sim, property.id))} />}
            {!tenant.leaving && (ask === 'notice' ? (
              <>
                <Deal label="Yes, I want to live there" why={moveInBlocker(game.sim, property)} detail={noticeMonths(game.sim, record).why} onClick={() => { setAsk(undefined); say(giveNotice(game.sim, property.id, true)); }} />
                <Deal label="Yes, and find somebody else" onClick={() => { setAsk(undefined); say(giveNotice(game.sim, property.id, false)); }} />
              </>
            ) : <Deal label="Give notice" onClick={() => setAsk('notice')} />)}
          </div>
        </div>
      ) : (
        <div className="let-empty">
          <p>{record.wanted ? 'Empty, and waiting for you.' : managed ? 'Empty. The manager is showing people round.' : 'Empty. Three people have answered the advertisement.'}</p>
          <div className="let-applicants">
            {applicantsFor(game.sim, property.id).map((a, i) => (
              <div key={`${a.firstName}${a.surname}`} className="let-applicant">
                <Portrait who={{ id: `${property.id}:${record.tenants}:${i}`, firstName: a.firstName, surname: a.surname, sex: a.sex, age: a.age, year: yearOfDay(s.day), familyKey: a.surname }} size={60} />
                <div>
                  <strong>{a.firstName} {a.surname}</strong>
                  <span className="listing-kind">{cap(a.occupation)}, {a.age}. {a.household}.</span>
                  <q>{a.reference}</q>
                  <button data-nav type="button" onClick={() => say(chooseTenant(game.sim, property.id, i))}>Let it to {a.firstName}</button>
                </div>
              </div>
            ))}
          </div>
          <Deal main={Boolean(record.wanted)} label="Move in yourself" why={moveInBlocker(game.sim, property)} detail="Your present home is let or handed back." onClick={() => say(moveIntoOwned(game.sim, property.id, 'keep'))} />
        </div>
      )}
      <footer>
        {works.length > 0 && (
          <Group title="Do it up" collapsible>
            <div className="deal-row">
              {works.map((w) => <Deal key={w.id} label={`${w.label} · ${m(w.cost)}`} why={w.blocker} detail={`${w.effect}. ${w.adds.units > 0n ? `Adds about ${m(w.adds)}.` : 'Adds nothing to the price.'}`} onClick={() => say(improveLet(game.sim, property.id, w.id))} />)}
            </div>
          </Group>
        )}
        {record.notes.length > 0 && (
          <Group title="What has happened here" collapsible>
            <ul className="let-notes">{[...record.notes].reverse().map((n, i) => <li key={i}><span>{formatDate(n.day, s.region)}</span> {n.text}</li>)}</ul>
          </Group>
        )}
        <Deal label={ask === 'sell' ? 'Yes, sell it' : 'Sell'} detail={ask === 'sell' ? `${m(row.equity)} comes to you.${tenant ? ' The tenant goes with it.' : ''}` : undefined} onClick={() => { if (ask === 'sell') { setAsk(undefined); say({ ok: true, message: sellProperty(game.sim, property.id) }); } else setAsk('sell'); }} />
      </footer>
    </article>
  );
}
