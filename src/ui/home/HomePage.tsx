/**
 * Money & home → Home. The home you live in, cut open; the market, to move; the homes you let, with the people in them;
 * and life at home. Rules live in src/systems (homeState, furniture, homeMoves, lettings, homeLife); this is layout, and
 * every button that is closed says why beside itself.
 */
import { OFFERS, auctionNow, basketQuote, bid, bidStep, buySeveral, lotNeeds, makeOffer, openLot, sellerWhy, stopBidding } from '../../systems/landlord';
import type { AuctionLot } from '../../systems/homeTypes';
import { useState, type ReactNode } from 'react';
import { yearOfDay } from '../../engine/calendar';
import { regionTownIn } from '../../world/regionTowns';
import type { Game } from '../../engine/game';
import { add, formatMoney, multiply, type Money } from '../../engine/money';
import { finishesFor } from '../../systems/decor';
import { NEED_IDS, NEED_WORD } from '../../systems/homeNeeds';
import { FURNITURE, SLOT_WORD, buyFurniture, buySecondHand, familyThings, furnitureBlocker, furnitureFor, furniturePrice, secondHandFor, inOwnRoom, moveFurniture, resaleValue, sellFurniture, wearWord, type FurnitureModel } from '../../systems/furniture';
import { abroadOffers, moveAbroad, seekWorkAbroad, tiesList } from '../../systems/emigration';
import { catchText, dwellingRent, kindName, listings, openCatch, rentText } from '../../systems/homeMarket';
import { LET_LOANS, buyToLet, buyToLive, letQuote, liveQuote, moveInBlocker, moveIntoOwned, rentListing, rentQuote, sellPresentHome, type BuyQuote, type Finance, type Leave } from '../../systems/homeMoves';
import { GARDEN_WORD, bedroomsOf, comfortOf, placeOf, roomsOf } from '../../systems/homeState';
import type { HomeListing } from '../../systems/homeTypes';
import { housingView, remortgage } from '../../systems/housing';
import { countryOfCity } from '../../world/countries';
import { Facts, Group } from '../kit';
import { Facade } from './Facade';
import { HomeCutaway } from './HomeCutaway';
import { FurnitureThumb } from './furnitureArt';
import { HomeLifeTab } from './HomeLifeTab';
import { LetsTab } from './LetsTab';

export interface Said { ok: boolean; message: string }
export type Say = (result: Said) => void;

/** A button with its price or effect, and the reason it is closed right under it. */
export function Deal({ label, detail, why, onClick, main }: { label: string; detail?: ReactNode; why?: string | undefined; onClick: () => void; main?: boolean }) {
  return (
    <div className={`deal${why ? ' deal-shut' : ''}`}>
      <button data-nav type="button" className={main ? 'deal-main' : ''} disabled={Boolean(why)} onClick={onClick}>{label}</button>
      {(why ?? detail) && <span className="deal-note">{why ?? detail}</span>}
    </div>
  );
}

/** Sums over a few hundred do not need their pennies. */
export interface DealItem { key: string; label: string; detail?: ReactNode; why?: string | undefined; onClick: () => void; main?: boolean }
/** Several ways to do one thing. When the same reason shuts them all, it is said once. */
export function Deals({ items }: { items: DealItem[] }) {
  const why = items[0]?.why;
  if (items.length > 1 && why && items.every((i) => i.why === why)) {
    return (
      <div className="deal deal-shut deal-all">
        <div className="deal">{items.map((i) => <button key={i.key} data-nav type="button" disabled>{i.label}</button>)}</div>
        <span className="deal-note">{why}</span>
      </div>
    );
  }
  return <>{items.map(({ key, ...i }) => <Deal key={key} {...i} />)}</>;
}

export const roundly = (game: Game) => (m: Money): string => formatMoney(m, { date: game.state.day }).replace(/(\d{3,})\.\d\d$/, '$1');

export const cap = (t: string): string => t.slice(0, 1).toUpperCase() + t.slice(1);

type Tab = 'home' | 'move' | 'lets' | 'life';

export function HomePage({ game, onChange }: { game: Game; onChange: () => void }) {
  const [tab, setTab] = useState<Tab>('home');
  const [note, setNote] = useState<Said>();
  const s = game.state;
  const adult = game.age >= 18;
  const inside = placeOf(s).status === 'cell';
  const lets = s.property?.owned.length ?? 0;
  const tabs: [Tab, string][] = [['home', 'Your home'], ...(adult && !inside ? ([['move', 'Move']] as [Tab, string][]) : []), ...(adult && (!inside || lets) ? ([['lets', lets ? `Homes you let (${lets})` : 'Homes you let']] as [Tab, string][]) : []), ...(inside ? [] : ([['life', 'Life at home']] as [Tab, string][]))];
  const now = tabs.some(([id]) => id === tab) ? tab : 'home';
  const say: Say = (r) => { setNote(r.message ? r : undefined); onChange(); };
  return (
    <div className="home-page">
      <div className="family-subtabs" role="tablist" aria-label="Home">
        {tabs.map(([id, label]) => <button key={id} data-nav type="button" role="tab" aria-selected={now === id} className={now === id ? 'active' : ''} onClick={() => { setTab(id); setNote(undefined); }}>{label}</button>)}
      </div>
      {note && <p className={`home-note${note.ok ? '' : ' bad'}`} role="status">{note.message}</p>}
      {now === 'home' && <YourHome game={game} say={say} />}
      {now === 'move' && <MoveTab game={game} say={say} />}
      {now === 'lets' && <LetsTab game={game} say={say} />}
      {now === 'life' && <HomeLifeTab game={game} say={say} />}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Your home

const effect = (m: FurnitureModel): string => {
  const out: string[] = [];
  if (m.comfort > 0) out.push(m.comfort >= 6 ? 'Much more comfortable' : m.comfort >= 3 ? 'More comfortable' : 'A little more comfortable');
  if (m.mood > 0) out.push(m.mood >= 3 ? 'lifts the mood' : 'a small pleasure');
  if (m.company >= 3) out.push('good for company');
  const text = out.join(', ');
  return text ? text[0]!.toUpperCase() + text.slice(1) : 'Does its job';
};

function YourHome({ game, say }: { game: Game; say: Say }) {
  const s = game.state;
  const place = placeOf(s);
  const rooms = roomsOf(place, s);
  const [picked, setPicked] = useState<string>();
  const room = rooms.find((r) => r.id === picked) ?? rooms.find((r) => r.mine) ?? rooms[0]!;
  const comfort = comfortOf(s);
  const d = place.dwelling;
  const mine = inOwnRoom(s, room);
  const have = s.home?.furniture ?? [];
  const here = have.filter((f) => f.room === room.id);
  const stored = have.filter((f) => !f.room);
  const theirs = familyThings(s, room).filter((m) => !here.some((f) => FURNITURE[f.model]?.slot === m.slot));
  const shop = mine ? furnitureFor(game.sim, room) : [];
  const used = mine ? secondHandFor(game.sim, room) : [];
  const [market, setMarket] = useState<'new' | 'used'>('new');
  const [colours, setColours] = useState<Record<string, string>>({});
  const m = roundly(game);
  const year = yearOfDay(s.day);
  const snag = openCatch(d).comfort < 0;
  return (
    <>
      <section className="home-stage" aria-label="Your home, room by room">
        <HomeCutaway state={s} room={room.id} onRoom={setPicked} />
        <div className="home-rooms" role="group" aria-label="Rooms">
          {rooms.map((r) => <button key={r.id} data-nav type="button" aria-pressed={r.id === room.id} className={r.id === room.id ? 'active' : ''} onClick={() => setPicked(r.id)}>{r.label}</button>)}
        </div>
      </section>
      <div className="home-under">
        <section className="home-live">
          <h3>{comfort.word}</h3>
          <div className="home-needs" role="list" aria-label="What the home gives you">
            {NEED_IDS.map((id) => {
              const need = comfort.needs[id];
              return (
                <div key={id} role="listitem" className="need" title={need.reasons.map((r) => r.text).join(' ')}>
                  <span>{NEED_WORD[id]}</span>
                  <span className="need-bar"><span className={need.level < 35 ? 'low' : need.level < 60 ? 'mid' : 'high'} style={{ width: `${need.level}%` }} /></span>
                </div>
              );
            })}
          </div>
          {comfort.reasons.length > 0 && <ul>{comfort.reasons.map((r) => <li key={r.text} className={r.good ? 'good' : 'bad'}>{r.text}</li>)}</ul>}
          {snag && place.status !== 'cell' && place.status !== 'barracks' && <p className="home-catch">{catchText(d)}</p>}
          {place.waiting && <p className="home-catch">Outside, {place.waiting.address} is waiting, and so are its bills.</p>}
        </section>
        <Paperwork game={game} say={say} />
      </div>

      <section className="home-room" aria-label={room.label}>
        <h3>{room.label}</h3>
        {!mine && <p className="meta">{place.furnish === 'none' ? 'Nothing here is yours to change.' : 'The family’s things. Your own room is yours to change.'}</p>}
        {here.length + theirs.length > 0 && (
          <div className="fur-grid">
            {here.map((f) => {
              const model = FURNITURE[f.model]!;
              const value = resaleValue(game.sim, f);
              return (
                <article key={f.id} className="fur-card">
                  <FurnitureThumb art={model.art} tired={f.condition < 35} />
                  <div><strong>{model.name}</strong><span className="fur-sub">{wearWord(f)} · {yearOfDay(f.bought)}</span>
                    <button data-nav type="button" className="link" onClick={() => say(sellFurniture(game.sim, f.id))}>{value.units > 0n ? `Sell for ${m(value)}` : 'Throw out'}</button></div>
                </article>
              );
            })}
            {theirs.map((t) => <article key={t.id} className="fur-card fur-theirs"><FurnitureThumb art={t.art} /><div><strong>{t.name}</strong><span className="fur-sub">{place.furnish === 'all' ? 'The landlord’s' : 'The family’s'}</span></div></article>)}
          </div>
        )}
        {mine && here.length + theirs.length === 0 && <p className="meta">Empty. It echoes.</p>}
        {stored.length > 0 && mine && (
          <>
            <h4>In storage</h4>
            <div className="fur-grid">
              {stored.map((f) => {
                const model = FURNITURE[f.model]!;
                const fits = model.rooms.includes(room.type);
                return (
                  <article key={f.id} className="fur-card"><FurnitureThumb art={model.art} tired={f.condition < 35} /><div><strong>{model.name}</strong><span className="fur-sub">{wearWord(f)}{fits ? '' : ' · does not go in this room'}</span>
                    {fits && <button data-nav type="button" className="link" onClick={() => say(moveFurniture(game.sim, f.id, room.id))}>Put it here</button>}
                    <button data-nav type="button" className="link" onClick={() => say(sellFurniture(game.sim, f.id))}>{resaleValue(game.sim, f).units > 0n ? `Sell for ${m(resaleValue(game.sim, f))}` : 'Throw out'}</button></div></article>
                );
              })}
            </div>
          </>
        )}
        {mine && shop.length + used.length > 0 && (
          <>
            <div className="home-rooms" role="group" aria-label="Where to buy">
              <button data-nav type="button" aria-pressed={market === 'new'} className={market === 'new' ? 'active' : ''} onClick={() => setMarket('new')}>In the shops, {year}</button>
              <button data-nav type="button" aria-pressed={market === 'used'} className={market === 'used' ? 'active' : ''} onClick={() => setMarket('used')}>Second-hand this week</button>
            </div>
            {market === 'new' && (
              <div className="fur-grid fur-shop">
                {shop.map((model) => {
                  const why = furnitureBlocker(game.sim, room, model);
                  const finishes = finishesFor(model, year);
                  const colour = colours[model.id] ?? finishes[0]?.id;
                  return (
                    <article key={model.id} className={`fur-card${why ? ' fur-shut' : ''}`}>
                      <FurnitureThumb art={model.art} />
                      <div>
                        <strong>{model.name}</strong>
                        <span className="fur-sub">{SLOT_WORD[model.slot]} · {effect(model)}</span>
                        <span className="fur-line">{model.line}</span>
                        {finishes.length > 1 && (
                          <span className="fur-finishes" role="group" aria-label="Colour">
                            {finishes.map((f) => <button key={f.id} data-nav type="button" title={f.name} aria-label={f.name} aria-pressed={f.id === colour} className={`swatch${f.id === colour ? ' on' : ''}`} style={{ background: f.colour }} onClick={() => setColours({ ...colours, [model.id]: f.id })} />)}
                          </span>
                        )}
                        <button data-nav type="button" disabled={Boolean(why)} onClick={() => say(buyFurniture(game.sim, room.id, model.id, undefined, colour))}>Buy · {m(furniturePrice(game.sim, model))}</button>
                        {why && <span className="deal-note">{why}</span>}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            {market === 'used' && (
              <div className="fur-grid fur-shop">
                {used.length === 0 && <p className="meta">Nothing worth having this week.</p>}
                {used.map((o) => {
                  const why = furnitureBlocker(game.sim, room, o.model, o.price);
                  return (
                    <article key={o.id} className={`fur-card${why ? ' fur-shut' : ''}`}>
                      <FurnitureThumb art={o.model.art} tired={o.condition < 35} />
                      <div>
                        <strong>{o.model.name}</strong>
                        <span className="fur-sub">{SLOT_WORD[o.model.slot]} · {o.years} {o.years === 1 ? 'year' : 'years'} old · {o.condition >= 70 ? 'good' : o.condition >= 45 ? 'worn' : 'tired'}</span>
                        <span className="fur-line">{o.model.line}</span>
                        <button data-nav type="button" disabled={Boolean(why)} onClick={() => say(buySecondHand(game.sim, room.id, o.id))}>Buy · {m(o.price)}</button>
                        {why && <span className="deal-note">{why}</span>}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}

/** Rent book or mortgage, in figures, with only the lines that are true of this home. */
function Paperwork({ game, say }: { game: Game; say: Say }) {
  const s = game.state;
  const place = placeOf(s);
  const [sure, setSure] = useState(false);
  if (game.age < 18 || !s.player.assets || !['own', 'rented', 'council'].includes(place.status)) return null;
  const v = housingView(game.sim);
  const d = place.dwelling;
  const m = roundly(game);
  const rows: [string, ReactNode][] = [
    ['Size', `${d.sqm} m², built ${d.builtYear}`],
    ...(v.rentWeekly ? ([['Rent', rentText(v.rentWeekly, d.city, s.day)]] as [string, ReactNode][]) : []),
    ...(place.status === 'own' ? ([['Worth', m(v.homeValue)]] as [string, ReactNode][]) : []),
    ...(v.mortgageBalance.units > 0n ? ([['Still owed', m(v.mortgageBalance)], ...(v.monthly ? [['Each month', `${m(v.monthly)} for ${years(v.monthsLeft ?? 0)}, at ${((v.rateBp ?? 0) / 100).toFixed(2)}%`]] : [])] as [string, ReactNode][]) : []),
    ...(v.arrearsMonths > 0 || v.arrearsWeeks > 0 ? ([['Behind by', m(v.arrearsOwed)]] as [string, ReactNode][]) : []),
    ...(v.history.repossessions > 0 ? ([['Repossessed', times(v.history.repossessions)]] as [string, ReactNode][]) : []),
    ...(v.history.evictions > 0 ? ([['Evicted', times(v.history.evictions)]] as [string, ReactNode][]) : []),
  ];
  return (
    <section className="home-paper">
      <Facts rows={rows} />
      {place.status === 'own' && (
        <div className="deal-row">
          {v.tenure === 'mortgaged' && <Deal label={s.player.assets.housing.rateType === 'fixed' ? 'Go back to a variable rate' : 'Fix the rate for five years'} why={v.arrearsMonths > 0 ? 'Not while you are behind.' : undefined} onClick={() => say(remortgage(game.sim, s.player.assets!.housing.rateType === 'fixed' ? 'variable' : 'fixed'))} />}
          <Deal label={sure ? 'Yes, sell it' : 'Sell and rent a room'} detail={sure ? `You would clear about ${m(multiply(v.equity, 1))} before fees.` : 'To move and sell in one go, choose a home under Move.'} onClick={() => { if (sure) say(sellPresentHome(game.sim)); setSure(!sure); }} />
        </div>
      )}
    </section>
  );
}
const years = (months: number): string => (months >= 24 ? `${Math.round(months / 12)} more years` : `${months} more months`);
const times = (n: number): string => (n === 1 ? 'Once' : n === 2 ? 'Twice' : `${n} times`);

// ---------------------------------------------------------------------------------------------------------------------
// The listings

export function ListingCard({ game, listing, children }: { game: Game; listing: HomeListing; children: ReactNode }) {
  const d = listing.dwelling;
  const year = yearOfDay(game.state.day);
  const beds = bedroomsOf(d);
  const flat = d.kind !== 'house' && d.kind !== 'big_house';
  const regionTown = regionTownIn(d.city, d.area);
  const returnFare = regionTown ? multiply(game.sim.economy.averageWeeklyEarnings('UK', game.state.day), regionTown.weeklyFareShareBp / 10_000) : undefined;
  return (
    <article className="listing-card">
      <Facade d={d} />
      <div className="listing-body">
        <span className="listing-area">{d.area}</span>
        <strong>{d.address}</strong>
        <span className="listing-kind">{kindName(d, year)}, {d.sqm} m², {d.builtYear}{d.garden ? `, ${GARDEN_WORD[d.city]}` : ''}{beds > 1 && !/bedroom|room flat/i.test(kindName(d, year)) && !flat ? `, ${beds} bedrooms` : ''}</span>
        <p className="listing-catch">{catchText(d)}</p>
        <span className="home-price">{listing.tenure === 'rent' ? rentText(listing.rentWeekly, d.city, game.state.day) : roundly(game)(listing.price)}</span>
        {regionTown && <p className="meta">{regionTown.county} · Around {regionTown.centralMinutes} minutes by train to central London. A return ticket is about {roundly(game)(returnFare!)} a week. Nearby work may include {regionTown.localWork.join(', ')}.</p>}
        <div className="deal-row">{children}</div>
      </div>
    </article>
  );
}

export function loanWords(game: Game, q: BuyQuote): string {
  const m = roundly(game);
  if (q.loan.units <= 0n) return `${m(q.price)} and ${m(q.fees)} in fees`;
  return `${m(q.deposit)} down and ${m(q.fees)} fees, then ${m(q.monthly)} a month at ${(q.rateBp / 100).toFixed(2)}%`;
}

/** Another country, for good: what still ties you here, each with its way out, then where you could go. */
function Abroad({ game, say }: { game: Game; say: Say }) {
  const offers = abroadOffers(game.sim);
  const ties = tiesList(game.sim);
  const m = roundly(game);
  return (
    <div className="abroad-page">
      <p>You give up your job and your present home, and start again in a rented place. Your money comes with you. Homes you let and companies with a manager carry on without you.</p>
      {ties.length > 0 && (
        <Group title="First" meta="What keeps you here">
          <div className="deal-row">
            {ties.map((t) => t.fix
              ? <Deal key={t.text} label={t.fix.label} detail={t.text} onClick={() => say({ ok: true, message: t.fix!.run() })} />
              : <p key={t.text} className="meta">{t.text}</p>)}
          </div>
        </Group>
      )}
      <div className="abroad">
        {offers.map((o) => (
          <div key={o.city}>
            <h3>{o.name}</h3>
            <p>{[o.job ? `A job is waiting: ${o.job.toLowerCase()}.` : o.route, o.family].filter(Boolean).join(' ')}</p>
            {!o.job && <Deal label="Look for work there first" why={o.look ? undefined : 'You have written this month. Try again next month.'} detail="Write to employers from here. A job there gets you the papers." onClick={() => say(seekWorkAbroad(game.sim, o.city))} />}
            <Deal main label={`Move to ${o.name}`} why={o.blocker} detail={`${m(o.cost)} for the fares and the freight.`} onClick={() => say(moveAbroad(game.sim, o.city))} />
          </div>
        ))}
      </div>
    </div>
  );
}

function MoveTab({ game, say }: { game: Game; say: Say }) {
  const s = game.state;
  const [show, setShow] = useState<'rent' | 'sale' | 'mine' | 'abroad'>('rent');
  const [leave, setLeave] = useState<Leave>('sell');
  const owner = (s.player.assets?.housing.tenure ?? 'renting') !== 'renting';
  const market = listings(game.sim);
  const owned = s.property?.owned ?? [];
  const list = market.filter((l) => l.tenure === show && !l.letOnly).sort((a, b) => Number(a.price.units - b.price.units));
  const m = roundly(game);
  return (
    <>
      <div className="home-filters">
        <div className="home-rooms" role="group" aria-label="What to look at">
          <button data-nav type="button" aria-pressed={show === 'rent'} className={show === 'rent' ? 'active' : ''} onClick={() => setShow('rent')}>To rent</button>
          <button data-nav type="button" aria-pressed={show === 'sale'} className={show === 'sale' ? 'active' : ''} onClick={() => setShow('sale')}>To buy</button>
          {owned.length > 0 && <button data-nav type="button" aria-pressed={show === 'mine'} className={show === 'mine' ? 'active' : ''} onClick={() => setShow('mine')}>Ones you own</button>}
          <button data-nav type="button" aria-pressed={show === 'abroad'} className={show === 'abroad' ? 'active' : ''} onClick={() => setShow('abroad')}>Another country</button>
        </div>
        {owner && show !== 'abroad' && (
          <div className="home-rooms" role="group" aria-label="What to do with your present home">
            <button data-nav type="button" aria-pressed={leave === 'sell'} className={leave === 'sell' ? 'active' : ''} onClick={() => setLeave('sell')}>Sell this one</button>
            <button data-nav type="button" aria-pressed={leave === 'keep'} className={leave === 'keep' ? 'active' : ''} onClick={() => setLeave('keep')}>Keep it, to let</button>
          </div>
        )}
      </div>
      {show === 'abroad' ? <Abroad game={game} say={say} /> : show === 'mine' ? (
        <div className="listing-grid">
          {owned.map((p) => {
            const record = s.home?.lets[p.id];
            if (!record) return null;
            const tenant = record.tenant && s.npcs[record.tenant.npcId];
            return (
              <ListingCard key={p.id} game={game} listing={{ id: p.id, slot: 0, dwelling: record.dwelling, tenure: 'sale', price: p.value, rentWeekly: p.rentWeekly, untilMonth: 0 }}>
                <Deal main label="Move in" why={moveInBlocker(game.sim, p) ?? (tenant ? `${tenant.firstName} lives there. Give notice under Homes you let, and it is yours when the keys come back.` : undefined)}
                  detail={owner ? (leave === 'keep' ? 'Your present home is let.' : 'Your present home is sold.') : 'No rent to anybody.'} onClick={() => say(moveIntoOwned(game.sim, p.id, leave))} />
              </ListingCard>
            );
          })}
        </div>
      ) : (
        <div className="listing-grid">
          {list.map((l) => (
            <ListingCard key={l.id} game={game} listing={l}>
              {l.tenure === 'rent' ? (() => {
                const q = rentQuote(game.sim, l, leave);
                return <Deal main label="Take it" why={q.blockers[0]} detail={`${m(q.deposit)} deposit. ${q.left.units >= 0n ? `Leaves you about ${m(q.left)} a week.` : `You would be ${m(multiply(q.left, -1))} short every week.`}`} onClick={() => say(rentListing(game.sim, l.id, leave))} />;
              })() : <Deals items={(['mortgage', 'cash'] as const).map((how) => {
                const q = liveQuote(game.sim, l, how, leave);
                return { key: how, main: how === 'mortgage', label: how === 'mortgage' ? 'Buy with a mortgage' : 'Buy outright', why: q.blockers[0], detail: loanWords(game, q), onClick: () => say(buyToLive(game.sim, l.id, how, leave)) };
              })} />}
            </ListingCard>
          ))}
        </div>
      )}
      {show !== 'abroad' && <p className="meta">Homes stay on the market for about three months.</p>}
    </>
  );
}

const FINANCE: [Finance, string][] = [['btl', ''], ['mortgage', 'Borrow on your income'], ['cash', 'Buy outright']];

/** Homes for sale, priced as a landlord would look at them: tick several and buy the lot, or offer less. */
export function LetMarket({ game, say }: { game: Game; say: Say }) {
  const s = game.state;
  const year = yearOfDay(s.day);
  const rule = LET_LOANS[countryOfCity(s.city)];
  const m = roundly(game);
  const [picked, setPicked] = useState<string[]>([]);
  const [asking, setAsking] = useState<string>();
  const market = listings(game.sim).filter((l) => l.tenure === 'sale').sort((a, b) => Number(a.price.units - b.price.units));
  const chosen = picked.filter((id) => market.some((l) => l.id === id));
  const ways = FINANCE.filter(([how]) => how !== 'btl' || year >= rule.from);
  const nameOf = (how: Finance, label: string) => (how === 'btl' ? cap(rule.name) : label);
  return (
    <Group title="For sale" meta="To buy and let" collapsible open>
      {chosen.length > 1 && (
        <section className="let-basket" aria-label="Homes you have picked">
          <strong>{chosen.length} homes picked</strong>
          <div className="deal-row">
            <Deals items={ways.filter(([how]) => how !== 'mortgage').map(([how, label]) => {
              const q = basketQuote(game.sim, chosen, how);
              return { key: how, main: true, label: `Buy all ${chosen.length}: ${nameOf(how, label).toLowerCase()}`, why: q.blocker, detail: `${m(q.cashNeeded)} from you${q.borrowed.units > 0n ? `, ${m(q.borrowed)} borrowed` : ''}. ${q.rentLeft.units >= 0n ? `${m(q.rentLeft)} a month left from the rents.` : `${m(multiply(q.rentLeft, -1))} a month to find on top of the rents.`}`, onClick: () => { setPicked([]); say(buySeveral(game.sim, chosen, how)); } };
            })} />
            <Deal label="Clear" onClick={() => setPicked([])} />
          </div>
        </section>
      )}
      <div className="listing-grid">
        {market.map((l) => (
          <ListingCard key={l.id} game={game} listing={l}>
            <span className="listing-rent">Would let for {rentText(l.rentWeekly, l.dwelling.city, s.day)}</span>
            <Deals items={ways.map(([how, label]) => {
              const q = letQuote(game.sim, l, how);
              const left = q.monthlyLeft && (q.monthlyLeft.units >= 0n ? `${m(q.monthlyLeft)} a month left from the rent` : `${m(multiply(q.monthlyLeft, -1))} a month to find on top of the rent`);
              return { key: how, main: how === 'btl', label: nameOf(how, label), why: q.blockers[0], detail: `${loanWords(game, q)}. ${left}.`, onClick: () => say(buyToLet(game.sim, l.id, how)) };
            })} />
            <div className="home-rooms">
              <button data-nav type="button" aria-pressed={chosen.includes(l.id)} className={chosen.includes(l.id) ? 'active' : ''} onClick={() => setPicked(chosen.includes(l.id) ? chosen.filter((x) => x !== l.id) : [...chosen, l.id])}>{chosen.includes(l.id) ? 'Picked' : 'Pick this one'}</button>
              {!l.offered && <button data-nav type="button" aria-expanded={asking === l.id} onClick={() => setAsking(asking === l.id ? undefined : l.id)}>Offer less</button>}
            </div>
            {l.offered && <p className="meta">{l.offered === 'refused' ? 'They turned your offer down.' : 'This is the price you agreed.'}</p>}
            {asking === l.id && !l.offered && (
              <div className="let-offer">
                <p>{sellerWhy(game.sim, l)} You get one try.</p>
                <div className="home-rooms">
                  {OFFERS.map((cut) => <button key={cut} data-nav type="button" onClick={() => { setAsking(undefined); say(makeOffer(game.sim, l.id, cut)); }}>{m(multiply(l.price, 1 - cut / 100))}, {cut}% under</button>)}
                </div>
              </div>
            )}
          </ListingCard>
        ))}
      </div>
      {year < rule.from && <p className="meta">{rule.early} A landlord pays cash or borrows on their own income.</p>}
    </Group>
  );
}

/** The auction room: three lots a month, and people who want them too. */
export function AuctionRoom({ game, say }: { game: Game; say: Say }) {
  const s = game.state;
  const m = roundly(game);
  const a = auctionNow(game.sim);
  const live = a.live;
  const lot = live && a.lots.find((l) => l.id === live.lotId);
  const btl = yearOfDay(s.day) >= LET_LOANS[countryOfCity(s.city)].from;
  if (live && lot) {
    const step = bidStep(game.sim, lot);
    const one = add(live.bid, step), three = add(live.bid, multiply(step, 3));
    return (
      <Group title="Going once" meta={lotName(lot)}>
        <div className="auction-live">
          <p className="auction-bid">{m(live.bid)}</p>
          <p className="meta">Worth about {m(lot.worth)} as it stands.</p>
          <p role="status">{live.said}</p>
          <ul className="auction-room">{live.room.map((r) => <li key={r.name} className={r.out ? 'out' : ''}>{r.name}{r.out ? ' is out' : r.name === live.leader ? ' is winning' : ''}</li>)}</ul>
          <div className="deal-row">
            <Deal main label={`Bid ${m(one)}`} why={lotNeeds(game.sim, lot, one, live.finance).blocker} onClick={() => say(bid(game.sim))} />
            <Deal label={`Jump to ${m(three)}`} why={lotNeeds(game.sim, lot, three, live.finance).blocker} detail="May frighten somebody off." onClick={() => say(bid(game.sim, true))} />
            <Deal label="Let it go" onClick={() => say(stopBidding(game.sim))} />
          </div>
        </div>
      </Group>
    );
  }
  return (
    <Group title="This month’s auction" meta="Tired homes, sold on the day" collapsible open>
      <div className="listing-grid">
        {a.lots.map((l, i) => {
          const sold = a.sold.find((x) => x.id === l.id);
          const d = l.homes[0]!;
          return (
            <article key={l.id} className="listing-card">
              <Facade d={d} lit={false} />
              <div className="listing-body">
                <span className="listing-area">Lot {i + 1}, {d.area}</span>
                <strong>{lotName(l)}</strong>
                <span className="listing-kind">{l.homes.length > 1 ? `${l.homes.length} houses side by side, sold together` : `${kindName(d, yearOfDay(s.day))}, ${d.sqm} m², ${d.builtYear}`}</span>
                <p className="listing-catch">Needs work. Would let for {rentText(l.homes.map((h) => dwellingRent(game.sim, h)).reduce((x, y) => add(x, y)), d.city, s.day)}{l.homes.length > 1 ? ' altogether' : ''}.</p>
                <span className="home-price">Guide {m(l.guide)}</span>
                {sold ? <p className="meta">{sold.to === 'you' ? 'You bought it' : `${sold.to} bought it`} for {m(sold.price)}.</p> : (
                  <div className="deal-row">
                    {btl && <Deal main label="Bid, borrowing on the rent" why={lotNeeds(game.sim, l, l.guide, 'btl').blocker} detail={`${m(lotNeeds(game.sim, l, l.guide, 'btl').cash)} from you at the guide price.`} onClick={() => say(openLot(game.sim, l.id, 'btl'))} />}
                    <Deal main={!btl} label="Bid with your own money" why={lotNeeds(game.sim, l, l.guide, 'cash').blocker} onClick={() => say(openLot(game.sim, l.id, 'cash'))} />
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </Group>
  );
}

const lotName = (l: AuctionLot): string => (l.homes.length > 1 ? `${l.homes[0]!.address} to ${/\d+/.exec(l.homes.at(-1)!.address)?.[0]}` : l.homes[0]!.address);
