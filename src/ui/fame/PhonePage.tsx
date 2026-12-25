/** The phone the player actually owns: what it is, what it costs to run, how worn it is, and what is on it. */
import type { Game } from '../../engine/game';
import { formatMoney } from '../../engine/money';
import { formatDate, yearOfDay } from '../../engine/calendar';
import { belongings, deviceById, goodById, phoneWord, repairCost, repairReason } from '../../systems/goods';
import { liveAccounts } from '../../systems/socialLife';
import { platformById } from '../../systems/platformRules';
import { count, Do, following, Note, personName, useAct } from './parts';

export function PhonePage({ game, onChange, onPage = () => {} }: { game: Game; onChange: () => void; onPage?: (page: string) => void }) {
  const { act, note, locked } = useAct(game, onChange);
  const s = game.state;
  const phone = s.phone;
  const d = deviceById(game.sim, phone?.deviceId);
  const cash = (m: { currency: 'GBP' | 'USD' | 'DEM'; units: bigint }) => formatMoney(m, { date: s.day });
  if (!phone || !d) return <div className="phone-page"><p className="fl-lede">You haven’t got a phone.</p><button data-nav type="button" onClick={() => onPage('shop')}>See what the shops have</button></div>;
  const bill = s.publicLife?.contract;
  const cost = repairCost(game.sim);
  const accounts = liveAccounts(game.sim);
  const waiting = (s.social?.dms ?? []).filter((m) => !m.fromPlayer && s.publicLife?.dms[m.id]?.status === 'open').slice(-3).reverse();
  const things = belongings(game.sim);
  const smart = d.capabilities.includes('apps');
  const worn = phone.condition < 70;
  const crackLevel = phone.condition < 35 ? 'heavy' : phone.condition < 70 ? 'light' : '';
  const notifications = phone.notifications ?? [];
  const lockTime = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="phone-page">
      <div className="handset-wrap">
        <div className={`handset handset-${d.kind} ${worn ? 'handset-worn' : ''} ${crackLevel ? `handset-crack-${crackLevel}` : ''}`} aria-label={d.name}>
          <div className="handset-lock" aria-label="Lock screen">
            <span className="handset-lock-time">{lockTime}</span>
            <span className="handset-lock-date">{formatDate(s.day, s.region)}</span>
            {notifications.length > 0 && (
              <ul className="handset-notifications" aria-label="Notifications">
                {notifications.slice(-5).reverse().map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            )}
            {notifications.length === 0 && <p className="handset-lock-empty">No new messages.</p>}
          </div>
          <span className="handset-date">{formatDate(s.day, s.region)}</span>
          <strong>{d.name}</strong>
          {smart || d.capabilities.includes('internet') ? (
            accounts.length ? accounts.map((a) => <button key={a.platformId} data-nav type="button" onClick={() => onPage('social')}><b>{platformById(game.sim, a.platformId)?.name}</b><small>{a.status === 'dark' ? 'quiet' : following(a.followers)}</small></button>)
              : <button data-nav type="button" onClick={() => onPage('social')}>Find an app</button>
          ) : <p>{d.kind === 'landline' ? 'It sits in the hall.' : d.kind === 'pager' ? 'No messages.' : 'Signal: some.'}</p>}
        </div>
        <div className="fl-block">
          <Note text={note} />
          <ul className="fl-list">
            <li><b>Bought</b> {formatDate(phone.boughtDay, s.region)}</li>
            <li><b>Condition</b> {phoneWord(phone.condition)}</li>
            {bill && bill.deviceId === phone.deviceId && <li><b>Bill</b> {cash(bill.monthly)} a month{bill.until > s.day ? `, until ${yearOfDay(bill.until)}` : ''}{bill.missed ? `. ${count(bill.missed, 'month')} behind; at three they cut you off` : ''}</li>}
          </ul>
          <div className="fl-row">{cost && d.kind !== 'landline' && <Do label={`Have it mended, ${cash(cost)}`} reason={locked ?? repairReason(game.sim)} onClick={() => act('repair_phone')} />}<Do label="Look at others" onClick={() => onPage('shop')} /></div>
          {waiting.length > 0 && <><h3>Waiting for an answer</h3><ul className="fl-list">{waiting.map((m) => <li key={m.id}><b>{personName(s, m.npcId)}</b> {m.text}</li>)}</ul></>}
        </div>
      </div>
      {things.length > 0 && <section className="fl-block"><h3>What you have bought</h3><ul className="fl-list">{things.map((i) => <li key={i.id}><b>{goodById(game.sim, i.itemId)?.name}</b> {yearOfDay(i.boughtDay)}, {cash(i.paid)}{i.wear >= 70 ? '. Nearly worn out' : ''}</li>)}</ul></section>}
    </div>
  );
}