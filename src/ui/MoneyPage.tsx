/** The household's money: what comes in, what goes out, what is left, and the pots and debts behind it. */
import { Topics } from './Topics';
import { useState } from 'react';
import type { Game } from '../engine/game';
import { add, fromMajor, multiply, sub, wholeMajor, type Money } from '../engine/money';
import { clearDebtBlocker, clearFamilyDebt, familyDebt } from '../systems/family';
import { contribute, householdAccount, withdraw, withdrawBlocker } from '../systems/finance';
import { portfolioView } from '../world/property';
import type { PageId } from './frame/sections';
import { Group, adultReason, cashOf, fundsReason } from './kit';
import { playSfx } from '../audio/audio';
import './money.css';

const POTS = [
  { id: 'savings', label: 'Savings', about: 'Keeps up with prices, and no more.' },
  { id: 'indexFund', label: 'Shares in a fund', about: 'Grows faster over the years, on average.' },
  { id: 'pensionPot', label: 'Private pension', about: 'Locked until you are 55.' },
] as const;

export function MoneyPage({ game, onChange, onPage }: { game: Game; onChange: () => void; onPage: (page: PageId) => void }) {
  const { sim } = game;
  const s = game.state;
  const assets = s.player.assets!;
  const [note, setNote] = useState<string>();
  const m = (x: Money) => cashOf(game, x);
  const month = (w: Money) => m(multiply(w, 52 / 12));
  const account = householdAccount(sim);
  const lets = s.property?.owned.length ? portfolioView(sim).totals.net : undefined;
  const left = lets ? add(account.left, lets) : account.left;
  // Four weeks' pay at a time, or one, or a day's: whatever they actually have. In whole pounds, once a pound is small.
  const week = sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day);
  const sums = [4, 1, 0.2].map((w) => multiply(week, w)).map((x) => { const whole = wholeMajor(x, s.day); return whole >= 5n ? fromMajor(x.currency, Number(whole), s.day) : x; });
  const lump = sums.find((x) => s.player.money.units >= x.units) ?? sums.at(-1)!;
  const minor = adultReason(game, 18, 'Saving and investing');
  const locked = game.blocked || s.ended ? 'Answer the card first.' : undefined;
  const owed = familyDebt(s);
  const car = assets.vehicle;
  const act = (text: string, ok: boolean, sound: 'moneyIn' | 'moneyOut') => { if (ok) { setNote(text); playSfx(sound); } onChange(); };
  const debts = [
    ...(assets.housing.mortgageBalance.units > 0n ? [{ id: 'home', label: 'Mortgage', amount: assets.housing.mortgageBalance, act: 'See your home', why: undefined, go: () => onPage('property') }] : []),
    ...(car && car.loanBalance.units > 0n ? [{ id: 'car', label: `Loan on the ${car.label.toLowerCase()}`, amount: car.loanBalance, act: 'See the car', why: undefined, go: () => onPage('shop') }] : []),
    ...(owed.units > 0n ? [{ id: 'family', label: 'What the family still owes', amount: owed, act: 'Pay it all off', why: clearDebtBlocker(s), go: () => { setNote(clearFamilyDebt(sim)); onChange(); } }] : []),
  ];
  return (
    <div className="money-page">
      {account.in.length + account.out.length === 0 ? <p className="meta">Somebody else pays for things, for now.</p> : (
        <section className="money-book" aria-label="A month">
          <div>
            <h3>Comes in, a month</h3>
            <dl>
              {account.in.map((l) => <div key={l.label}><dt>{l.label}</dt><dd>{month(l.weekly)}</dd></div>)}
              {lets && lets.units > 0n && <div><dt>Homes you let, after their costs</dt><dd>{month(lets)}</dd></div>}
            </dl>
          </div>
          <div>
            <h3>Goes out, a month</h3>
            <dl>
              {account.out.map((l) => <div key={l.label}><dt>{l.label}</dt><dd>{month(l.weekly)}</dd></div>)}
              {lets && lets.units < 0n && <div><dt>Homes you let, after their rent</dt><dd>{month(sub({ ...lets, units: 0n }, lets))}</dd></div>}
            </dl>
          </div>
          <p className={`money-left ${left.units < 0n ? 'bad' : ''}`}>{left.units < 0n ? <>You are short by <strong>{month({ ...left, units: -left.units })}</strong> a month.</> : <>About <strong>{month(left)}</strong> a month is left.</>}</p>
        </section>
      )}
      {note && <p className="money-note" role="status">{note}</p>}
      {!minor && (
        <Group title="Put away">
          <ul className="money-pots">
            {POTS.map((pot) => {
              const putWhy = locked ?? fundsReason(game, lump);
              const outWhy = locked ?? withdrawBlocker(sim, pot.id);
              const has = assets[pot.id];
              const out = has.units < lump.units ? has : lump;
              return (
                <li key={pot.id}>
                  <div><strong>{pot.label}</strong><p className="meta">{pot.about}</p></div>
                  <span className="money-sum">{m(has)}</span>
                  <button data-nav type="button" disabled={Boolean(putWhy)} title={putWhy} onClick={() => { act(`${m(lump)} put away.`, contribute(sim, pot.id, lump), 'moneyOut'); }}>Put in {m(lump)}</button>
                  <button data-nav type="button" disabled={Boolean(outWhy)} title={outWhy} onClick={() => { act(`${m(out)} taken out.`, withdraw(sim, pot.id, out), 'moneyIn'); }}>{has.units > 0n ? `Take out ${m(out)}` : 'Take out'}</button>
                </li>
              );
            })}
          </ul>
        </Group>
      )}
      {debts.length > 0 && (
        <Group title="Owed">
          <ul className="money-pots">
            {debts.map((d) => <li key={d.id} className="money-debt"><div><strong>{d.label}</strong></div><span className="money-sum">{m(d.amount)}</span><button data-nav type="button" disabled={Boolean(locked ?? d.why)} title={d.why} onClick={d.go}>{d.act}</button></li>)}
          </ul>
        </Group>
      )}
      <Topics game={game} ids={['debt', 'relatives', 'luck']} onChange={onChange} />
    </div>
  );
}
