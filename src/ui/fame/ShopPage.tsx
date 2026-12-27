/** The shops round here, this year (content/fame/shops.yaml). Furniture and homes are on the Home page. */
import { Topics } from '../Topics';
import { useState } from 'react';
import type { Game } from '../../engine/game';
import { isAlive } from '../../engine/sim';
import { formatMoney } from '../../engine/money';
import { cupboard, marketNews, outOf, shelf } from '../../systems/market';
import { asking, belongings, buyReason, goodById, worth, contractMonthly, EFFECT_WORDS, giftReason, goodsIn, phoneReason, phonesIn, priceNow, shopsNow, type Device, type Good, type Shop } from '../../systems/goods';
import { FOR_SALE, hasStatus, sellStatus, STATUS_ITEMS } from '../../systems/lifestyle';
import { weeksPay } from '../../systems/publicMoney';
import { CarShop } from '../CarShop';
import { Group } from '../kit';
import { Do, Note, useAct } from './parts';

const KIND: Record<Shop['kind'], string> = { department: 'Department store', high_street: 'High street', market: 'Market stalls', corner_shop: 'Corner shop', boutique: 'Boutique', electronics: 'Electrical shop', second_hand: 'Second-hand', catalogue: 'By post', online: 'Online' };
const phoneDoes = (d: Device): string => {
  const c = new Set<string>(d.capabilities);
  if (c.has('apps')) return 'Calls, messages, camera, and every app of the day.';
  if (c.has('internet')) return 'Calls, messages, email and a small, slow web.';
  if (c.has('camera')) return 'Calls, texts and grainy photographs.';
  if (c.has('texts') && c.has('calls')) return 'Calls and texts.';
  return c.has('texts') ? 'Buzzes, and shows a number to ring.' : d.kind === 'landline' ? 'Rings in the hall. Everyone hears your half.' : 'Calls. Nothing else, and heavily.';
};

const MOVED = { short: 'Hard to find, and dearer.', glut: 'Going cheap.', craze: 'Everybody wants one.' } as const;

export function ShopPage({ game, onChange }: { game: Game; onChange: () => void }) {
  const { act, note, locked } = useAct(game, onChange);
  const [at, setAt] = useState('');
  const [who, setWho] = useState('');
  const [sold, setSold] = useState('');
  const sim = game.sim;
  const s = game.state;
  const news = marketNews(s);
  const mine = belongings(sim).flatMap((item) => { const good = goodById(sim, item.itemId); const price = worth(sim, item); return good && price ? [{ item, good, price }] : []; });
  const shops = shopsNow(sim);
  const shop = shops.find((x) => x.id === at) ?? shops[0];
  const cash = (m: ReturnType<typeof priceNow>) => formatMoney(m, { date: s.day });
  const people = Object.values(s.npcs).filter((n) => isAlive(n) && (n.relation || n.bond !== 'acquaintance')).sort((a, b) => b.relationship - a.relationship).slice(0, 12);
  const person = people.find((n) => n.id === who) ?? people[0];
  if (!shop) return <p className="fl-lede">There is nowhere to shop near {s.player.neighbourhood} this year.</p>;
  const goods = goodsIn(sim, shop);
  const phones = phonesIn(sim, shop);
  const reasonFor = (g: Good, price: ReturnType<typeof priceNow>) => locked ?? outOf(s, g.kind, shop.kind) ?? buyReason(sim, g, price) ?? (g.effects.includes('gift') ? (person ? giftReason(sim, person.id) : 'There is nobody to give it to.') : undefined);
  return (
    <div className="shop-page">
      <p className="fl-lede">You have {cash(s.player.money)}.</p>
      {(news.length > 0 || cupboard(sim).length > 0) && (
        <section className="shop-news">
          {news.length > 0 && <ul>{news.map((n) => <li key={n.text} className={`shelf-${n.kind}`}><strong>{n.kind === 'rumour' ? 'People are saying' : n.kind === 'short' ? 'Run out' : n.kind === 'glut' ? 'Going cheap' : 'The craze'}</strong><p>{n.text}</p></li>)}</ul>}
          <div className="acts">{cupboard(sim).map((d) => <Do key={d.id} label={d.label} small={d.hint} reason={locked ?? d.reason} onClick={() => act('cupboard', { what: d.id })} />)}</div>
        </section>
      )}
      <div className="fl-row" role="group" aria-label="Shops near you">
        {shops.map((x) => <button key={x.id} data-nav type="button" className={x.id === shop.id ? 'fl-pick on' : 'fl-pick'} aria-pressed={x.id === shop.id} onClick={() => setAt(x.id)}>{x.name}<small>{KIND[x.kind]}</small></button>)}
      </div>
      <Note text={note} />
      <section className="fl-block">
        <h3>{shop.name}</h3>
        {goods.some((g) => g.effects.includes('gift')) && person && (
          <label className="fl-for">A present for <select data-nav value={person.id} onChange={(e) => setWho(e.target.value)}>{people.map((n) => <option key={n.id} value={n.id}>{n.firstName} {n.surname}</option>)}</select></label>
        )}
        <ul className="fl-ways">
          {phones.map((d) => {
            const price = priceNow(sim, d.price, shop.priceBp);
            const contract = phoneReason(sim, d, price, true);
            return (
              <li key={d.id}><div><strong>{d.name}</strong><p>{phoneDoes(d)}</p></div>
                <Do label={`Buy, ${cash(price)}`} reason={locked ?? phoneReason(sim, d, price, false)} onClick={() => act('buy_phone', { model: d.id, shop: shop.id })} />
                {contract !== 'Not sold on contract.' && <Do label={`On contract, ${cash(contractMonthly(sim, d, price))} a month`} reason={locked ?? contract} small="Two years." onClick={() => act('buy_phone', { model: d.id, contract: true, shop: shop.id })} />}</li>
            );
          })}
          {goods.map((g) => {
            const price = asking(sim, g, shop);
            return <li key={g.id}><div><strong>{g.name}</strong><p>{g.effects.map((e) => EFFECT_WORDS[e]).filter(Boolean)[0]}{shelf(s, g.kind) && <span className={`shelf-${shelf(s, g.kind)!.kind}`}> {MOVED[shelf(s, g.kind)!.kind]}</span>}</p></div><Do label={`Buy, ${cash(price)}`} reason={reasonFor(g, price)} onClick={() => act('buy_item', { item: g.id, shop: shop.id, ...(g.effects.includes('gift') && person ? { for: person.id } : {}) })} /></li>;
          })}
        </ul>
        {!goods.length && !phones.length && <p className="meta">Nothing on the shelves for you this year.</p>}
      </section>
      {mine.length > 0 && (
        <Group title="Sell something of yours" meta={mine.length === 1 ? 'One thing' : `${mine.length} things`} collapsible>
          <ul className="fl-ways">
            {mine.map(({ item, good, price }) => (
              <li key={item.id}><div><strong>{good.name}</strong><p>You paid {cash(item.paid)}.{shelf(s, good.kind)?.kind === 'craze' ? ' Everybody wants one.' : item.wear > 50 ? ' It has seen better days.' : ''}</p></div><Do label={`Sell, ${cash(price)}`} reason={locked} onClick={() => act('sell_item', { item: item.id })} /></li>
            ))}
          </ul>
        </Group>
      )}
      {game.age >= 18 && (
        <Group title="Things that say something about you" meta="Watches, boats, planes" collapsible>
          <ul className="fl-ways">
            {STATUS_ITEMS.filter((i) => FOR_SALE.includes(i) || hasStatus(sim, i.id)).map((i) => {
              const price = weeksPay(sim, i.weeks);
              const mine = hasStatus(sim, i.id);
              return (
                <li key={i.id}><div><strong>{i.label}</strong><p>{i.hint}{i.yearly ? ` It costs about ${cash(weeksPay(sim, i.yearly))} a year to keep.` : ''}</p></div>
                  {mine ? <Do label={i.id === 'security' ? 'Let them go' : 'Sell it'} onClick={() => { setSold(sellStatus(sim, i.id)); onChange(); }} />
                    : <Do label={`Buy, ${cash(price)}`} reason={locked ?? (s.player.money.units < price.units ? 'You haven’t got that.' : undefined)} onClick={() => act('buy_status', { item: i.id })} />}</li>
              );
            })}
          </ul>
          <Note text={sold} />
        </Group>
      )}
      <Topics game={game} ids={['driving']} onChange={onChange} />
      <CarShop game={game} onChange={onChange} where="store" name="Cars and motorbikes" />
    </div>
  );
}
