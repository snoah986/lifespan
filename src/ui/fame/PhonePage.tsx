/** The phone the player actually owns: what it is, what it costs to run, how worn it is, and what is on it. */
import { CarShop } from '../CarShop';
import { stripStories } from './HeadlineStrip';
import { useState } from 'react';
import { outletById } from '../../systems/fameLayer';
import type { Game } from '../../engine/game';
import { formatMoney } from '../../engine/money';
import type { Money } from '../../engine/money';
import { formatDate, yearOfDay } from '../../engine/calendar';
import { belongings, deviceById, goodById, phoneWord, repairCost, repairReason } from '../../systems/goods';
import { liveAccounts } from '../../systems/socialLife';
import { platformById } from '../../systems/platformRules';
import { count, Do, following, Note, personName, useAct } from './parts';

export function PhonePage({ game, onChange, onPage = () => {} }: { game: Game; onChange: () => void; onPage?: (page: string) => void }) {
  const { act, note, locked } = useAct(game, onChange);
  const s = game.state;
  const [cars, setCars] = useState(false);
  const phone = s.phone;
  const d = deviceById(game.sim, phone?.deviceId);
  const cash = (m: Money) => formatMoney(m, { date: s.day });
  if (!phone || !d) return <div className="phone-page"><p className="fl-lede">You haven’t got a phone.</p><button data-nav type="button" onClick={() => onPage('shop')}>See what the shops have</button></div>;
  const bill = s.publicLife?.contract;
  const cost = repairCost(game.sim);
  const accounts = liveAccounts(game.sim);
  const waiting = (s.social?.dms ?? []).filter((m) => !m.fromPlayer && s.publicLife?.dms[m.id]?.status === 'open').slice(-3).reverse();
  const things = belongings(game.sim);
  const smart = d.capabilities.includes('apps');
  const pocket = d.kind === 'mobile' || d.kind === 'smartphone';
  // Only what has really arrived: people waiting for an answer, the bill, and this month's headlines about you.
  const alerts = !pocket ? [] : [
    ...waiting.map((m) => ({ id: m.id, from: personName(s, m.npcId), text: smart ? m.text : 'One message' })),
    ...(bill?.missed ? [{ id: 'bill', from: 'Your bill', text: `${count(bill.missed, 'month')} behind` }] : []),
    ...(smart ? stripStories(game).slice(0, 2).map((x) => ({ id: x.id, from: outletById(game.sim, x.coverage[0]!.outletId)?.name ?? 'The papers', text: x.coverage[0]!.headline })) : []),
  ];
  const crack = !pocket || phone.condition >= 55 ? '' : phone.condition < 25 ? ' handset-crack-heavy' : ' handset-crack-light';
  return (
    <div className="phone-page">
      <div className="handset-wrap">
        <div className={`handset handset-${d.kind}${crack}`} aria-label={d.name}>
          <span className="handset-date">{formatDate(s.day, s.region)}</span>
          {alerts.length > 0 && <ul className="handset-alerts" aria-label="Notifications">{alerts.map((x) => <li key={x.id}><b>{x.from}</b> {x.text}</li>)}</ul>}
          <strong>{d.name}</strong>
          {smart && <button data-nav type="button" aria-expanded={cars} onClick={() => setCars(!cars)}><b>Cars for sale</b><small>{cars ? 'close' : 'and motorbikes'}</small></button>}
          {smart || d.capabilities.includes('internet') ? (
            accounts.length ? accounts.map((a) => <button key={a.platformId} data-nav type="button" onClick={() => onPage('social')}><b>{platformById(game.sim, a.platformId)?.name}</b><small>{a.status === 'dark' ? 'quiet' : following(a.followers)}</small></button>)
              : <button data-nav type="button" onClick={() => onPage('social')}>Find an app</button>
          ) : <p>{d.kind === 'landline' ? 'It sits in the hall.' : d.kind === 'pager' ? 'No messages.' : 'Signal: some.'}</p>}
        </div>
        <div className="fl-block">
          <Note text={note} />
          <ul className="fl-list">
            {phone.everyday ? <li><b>Yours</b> since {formatDate(phone.boughtDay, s.region)}. You paid for it out of your ordinary spending</li> : <li><b>Bought</b> {formatDate(phone.boughtDay, s.region)}</li>}
            <li><b>Condition</b> {phoneWord(phone.condition)}</li>
            {bill && bill.deviceId === phone.deviceId && <li><b>Bill</b> {cash(bill.monthly)} a month{bill.until > s.day ? `, until ${yearOfDay(bill.until)}` : ''}{bill.missed ? `. ${count(bill.missed, 'month')} behind; at three they cut you off` : ''}</li>}
          </ul>
          <div className="fl-row">{cost && d.kind !== 'landline' && <Do label={`Have it mended, ${cash(cost)}`} reason={locked ?? repairReason(game.sim)} onClick={() => act('repair_phone')} />}{pocket && !phone.passcodeProtected && <Do label="Put a passcode on it" small="In case you lose it, or somebody takes it." reason={locked} onClick={() => act('secure_phone')} />}<Do label="Look at others" onClick={() => onPage('shop')} /></div>
          {waiting.length > 0 && <><h3>Waiting for an answer</h3><ul className="fl-list">{waiting.map((m) => <li key={m.id}><b>{personName(s, m.npcId)}</b> {m.text}</li>)}</ul></>}
        </div>
      </div>
      {cars && smart && <CarShop game={game} onChange={onChange} where="phone" />}
      {things.length > 0 && <section className="fl-block"><h3>What you have bought</h3><ul className="fl-list">{things.map((i) => <li key={i.id}><b>{goodById(game.sim, i.itemId)?.name}</b> {yearOfDay(i.boughtDay)}, {cash(i.paid)}{i.wear >= 70 ? '. Nearly worn out' : ''}</li>)}</ul></section>}
    </div>
  );
}
