/** The board of a business you run yourself: what you sell, what it costs, who works there, who is up against you, and last month in pounds. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import type { BusinessCompany } from '../engine/state';
import { formatMoney, multiply, type Money } from '../engine/money';
import { appointExecutive, businessExit, dividendBlocker, borrowingBlocker, injectCapital, issueDebt, openTrade, repayDebt, scaleBusiness, sweepDividend, tradeOpenBlocker, tradeOpenCost, tradePlace, unitCost, workTrade } from '../world/business';
import { borrowingRoom, companyWorth, ownStake, spareCash } from '../world/companyWorth';
import { adsFor, advice, capacityOf, goodness, month, optionsFor, shareOf, type Firm, type Place } from '../world/trade/sums';
import { firmOf, mergeBlocker, redesignWeeks, rivalSites, rivalWeeks, tasteOf, tradesOpen, troubleOf, weeksOf, type MergeTerms } from '../world/trade/firm';
import { SUPPLIERS, TASTE_WORDS, TRADES } from '../world/trade/trades';
import type { Rival, TradeId } from '../world/trade/types';
import { yearOfDay } from '../engine/calendar';
import { CompanyGrowth } from './CompanyGrowth';
import './trade.css';

type Run = (fn: () => unknown, done?: string) => void;
type Tab = 'month' | 'thing' | 'people' | 'heard' | 'rivals' | 'money';
const TABS: readonly [Tab, string][] = [['month', 'This month'], ['thing', 'What you sell'], ['people', 'People'], ['heard', 'Suppliers and adverts'], ['rivals', 'Rivals'], ['money', 'Money and growing']];
const AD_WORDS = ['None', 'A little', 'Plenty', 'Everywhere'];
const goodWord = (n: number): string => (n >= 82 ? 'Superb' : n >= 70 ? 'Very good' : n >= 58 ? 'Good' : n >= 46 ? 'All right' : n >= 34 ? 'Poor' : 'Bad');
const skillWord = (n: number): string => (n >= 78 ? 'Outstanding' : n >= 66 ? 'Very good' : n >= 54 ? 'Good' : n >= 42 ? 'Willing' : 'Green');
/** Nobody runs a firm to the penny: large sums lose theirs. */
const pounds = (x: Money, day: number): string => { const said = formatMoney(x, { date: day }); return /\d{3}\.\d\d$/.test(said) ? said.slice(0, -3) : said; };
const whole = (n: number): string => Math.round(n).toLocaleString('en-GB');

export function TradeBoard({ game, c, lock, run, onChange }: { game: Game; c: BusinessCompany; lock?: string; run: Run; onChange: () => void }) {
  const [tab, setTab] = useState<Tab>('month');
  const [said, setSaid] = useState<string>();
  const sim = game.sim;
  const t = c.trade!;
  const trade = TRADES[t.id];
  const at = tradePlace(sim, c);
  const firm = firmOf(c);
  const next = month(firm, at);
  const cash = (weeks: number): Money => weeksOf(sim, c, weeks);
  const m = (x: Money): string => pounds(x, game.state.day);
  const signed = (weeks: number): string => (weeks < 0 ? `−${m(cash(-weeks))}` : m(cash(weeks)));
  const off = Boolean(lock);
  /** Do it, and say what came of it here, where they are looking. */
  const work = (what: Parameters<typeof workTrade>[2], more: Record<string, unknown>, quiet = false): void => {
    try { const text = workTrade(sim, c.id, what, more); setSaid(quiet ? undefined : text); } catch (e) { setSaid((e as Error).message); }
    onChange();
  };
  const wrong = troubleOf(t);
  const each = multiply(cash(trade.takes / trade.sells), t.price / 100);

  return (
    <section className="trade" aria-label={c.name}>
      <header className="trade-head">
        <div><h3>{c.name}</h3><p>{trade.label} · {c.units === 1 ? (trade.local ? c.neighbourhood : 'one works') : `${c.units} ${trade.local ? 'sites' : 'works'}`}</p></div>
        <dl>
          <div><dt>In the till</dt><dd>{m(c.treasury)}</dd></div>
          <div><dt>Last month</dt><dd className={t.report ? (t.report.lines.reduce((n, l) => n + l.weeks, 0) < 0 ? 'bad' : 'good') : ''}>{t.report ? signed(t.report.lines.reduce((n, l) => n + l.weeks, 0)) : 'Not yet'}</dd></div>
          <div><dt>What people say</dt><dd>{t.months < 2 ? 'Nothing yet' : goodWord(c.reputation)}</dd></div>
        </dl>
      </header>
      {wrong && (
        <article className="trade-trouble">
          <h4>{wrong.title}</h4>
          <p>{wrong.text}</p>
          <div className="trade-answers">
            {wrong.answers.map((a) => (
              <button key={a.id} data-nav type="button" disabled={off} onClick={() => work('answer', { answer: a.id })}>
                <strong>{a.label}</strong><small>{a.hint}{a.costs ? ` About ${m(cash(a.costs * Math.sqrt(c.units)))}.` : ''}</small>
              </button>
            ))}
          </div>
        </article>
      )}
      <p className="trade-advice">{advice(firm, at)}</p>
      {said && <p className="trade-said" role="status">{said}</p>}
      {lock && <p className="meta">{lock}</p>}
      <nav className="trade-tabs" role="tablist" aria-label={`${c.name}: the board`}>
        {TABS.map(([id, label]) => <button key={id} data-nav type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
      </nav>

      {tab === 'month' && (
        <div className="trade-two">
          <div>
            <h4>One {trade.unit[0]} costs {m(each)}</h4>
            <Slide value={t.price} min={60} max={160} step={5} off={off} low="Cheap" high="Dear" say={(price) => { const x = month({ ...firm, trade: { ...t, price } }, at); return `${m(multiply(cash(trade.takes / trade.sells), price / 100))} each: about ${whole(x.report.sold)} sold, ${signed(x.profit)} a month`; }} set={(price) => work('set', { change: { price } }, true)} />
            <h4>{c.staff} {c.staff === 1 ? 'person works' : 'people work'} here</h4>
            <Slide value={c.staff} min={0} max={trade.hands * c.units * 2} step={1} off={off} low="Nobody" high="Packed" say={(staff) => { const x = month({ ...firm, staff }, at); return `${whole(staff)}: ${x.full > 1.05 ? 'some turned away' : x.full < 0.72 ? 'people standing about' : 'about right'}, ${signed(x.profit)} a month`; }} set={(staff) => work('staff', { staff }, true)} />
            <h4>This month’s plan</h4>
            <div className="trade-picks">
              {trade.plans.map((p) => <button key={p.id} data-nav type="button" disabled={off} aria-pressed={t.plan === p.id} onClick={() => work('set', { change: { plan: p.id } }, true)}><strong>{p.label}</strong><small>{p.hint}</small></button>)}
            </div>
          </div>
          <div>
            <h4>{t.report ? 'Where last month went' : 'What next month should look like'}</h4>
            <Report game={game} c={c} next={next.report} signed={signed} />
          </div>
        </div>
      )}
      {tab === 'thing' && <Design key={Object.values(t.design).join()} game={game} c={c} at={at} firm={firm} off={off} cash={cash} m={m} work={work} />}
      {tab === 'people' && <People c={c} off={off} m={m} cash={cash} work={work} sim={game} />}
      {tab === 'heard' && (
        <div className="trade-two">
          <div>
            <h4>Who supplies you</h4>
            <div className="trade-picks">
              {SUPPLIERS.map((s) => <button key={s.id} data-nav type="button" disabled={off} aria-pressed={t.supplier === s.id} onClick={() => work('set', { change: { supplier: s.id } }, true)}><strong>{s.label}</strong><small>{s.hint}</small></button>)}
            </div>
          </div>
          <div>
            <h4>How people hear about it</h4>
            {adsFor(trade, at.year, c.units).map((ad) => (
              <div className="trade-ad" key={ad.id}>
                <span>{ad.label}</span>
                <div>{AD_WORDS.map((w, i) => <button key={w} data-nav type="button" disabled={off} aria-pressed={(t.ads[ad.id] ?? 0) === i} onClick={() => work('set', { change: { ads: { [ad.id]: i } } }, true)}>{w}</button>)}</div>
              </div>
            ))}
            <p className="meta">Next month: about {whole(next.report.wanted)} people want one, and you can manage {whole(capacityOf(firm) * trade.sells)}. About {signed(next.profit)}.</p>
          </div>
        </div>
      )}
      {tab === 'rivals' && <Rivals c={c} at={at} off={off} m={m} cash={cash} work={work} />}
      {tab === 'money' && <MoneyTab game={game} c={c} off={off} run={run} m={m} />}
    </section>
  );
}

function Slide({ value, min, max, step, off, low, high, say, set }: { value: number; min: number; max: number; step: number; off: boolean; low: string; high: string; say: (n: number) => string; set: (n: number) => void }) {
  const [now, setNow] = useState<number>();
  const at = now ?? value;
  const done = (): void => { if (now !== undefined && now !== value) set(now); setNow(undefined); };
  return (
    <div className="trade-slide">
      <input data-nav type="range" min={min} max={max} step={step} value={at} disabled={off} aria-label={`${low} to ${high}`} onChange={(e) => setNow(Number(e.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} />
      <div><span>{low}</span><strong>{say(at)}</strong><span>{high}</span></div>
    </div>
  );
}

function Report({ game, c, next, signed }: { game: Game; c: BusinessCompany; next: ReturnType<typeof month>['report']; signed: (weeks: number) => string }) {
  const r = c.trade!.report ?? next;
  const total = r.lines.reduce((n, l) => n + l.weeks, 0);
  const most = Math.max(1, r.wanted, r.sold + r.left);
  void game;
  return (
    <>
      <div className="trade-bars">
        <Bar label="Wanted one" n={r.wanted} most={most} />
        <Bar label="Bought one" n={r.sold} most={most} tone="good" />
        {r.away > 0 && <Bar label="Went without" n={r.away} most={most} tone="bad" />}
        {r.left > 0 && <Bar label="Left over" n={r.left} most={most} tone="bad" />}
      </div>
      <table className="trade-lines">
        <tbody>
          {r.lines.map((l) => <tr key={l.label}><th scope="row">{l.label}{l.why && <small>{l.why}</small>}</th><td>{signed(l.weeks)}</td></tr>)}
          <tr className="total"><th scope="row">{total < 0 ? 'Lost' : 'Made'}</th><td className={total < 0 ? 'bad' : 'good'}>{signed(total)}</td></tr>
        </tbody>
      </table>
      {r.news.map((x) => <p className="meta" key={x}>{x}</p>)}
    </>
  );
}
const Bar = ({ label, n, most, tone }: { label: string; n: number; most: number; tone?: 'good' | 'bad' }) => <div className={`trade-bar ${tone ?? ''}`}><span>{label}</span><i style={{ width: `${Math.max(1, (n / most) * 100)}%` }} /><b>{whole(n)}</b></div>;

type Work = (what: Parameters<typeof workTrade>[2], more: Record<string, unknown>, quiet?: boolean) => void;
interface Bits { c: BusinessCompany; off: boolean; m: (x: Money) => string; cash: (weeks: number) => Money; work: Work }

function Design({ game, c, at, firm, off, m, cash, work }: Bits & { game: Game; at: Place; firm: Firm }) {
  const t = c.trade!;
  const trade = TRADES[t.id];
  const [design, setDesign] = useState(t.design);
  const trial: Firm = { ...firm, trade: { ...t, design, stale: 0 } };
  const now = month(firm, at);
  const then = month(trial, at);
  const cost = cash(redesignWeeks(c));
  const changed = trade.slots.some((s) => design[s.id] !== t.design[s.id]);
  const parts = trade.slots.map((s) => s.options.find((o) => o.id === design[s.id])!);
  const per = trade.stuff + parts.reduce((n, o) => n + o.cost, 0);
  const slow = parts.reduce((n, o) => n + o.pace, 0);
  void game;
  return (
    <div>
      <p className="trade-want">{trade.local ? `People in ${c.neighbourhood} want` : 'People want'} {TASTE_WORDS[at.taste]}, just now.</p>
      {trade.slots.map((s, i) => (
        <fieldset className="trade-slot" key={s.id} disabled={off}>
          <legend>{s.label}</legend>
          {optionsFor(trade, i, at.year).map((o) => (
            <button key={o.id} data-nav type="button" aria-pressed={design[s.id] === o.id} onClick={() => setDesign({ ...design, [s.id]: o.id })}>
              <strong>{o.label}</strong>
              <small>{[o.taste === at.taste ? 'What they want' : '', o.good >= 5 ? 'better' : o.good < 0 ? 'worse' : '', o.cost >= 5 ? 'dear to make' : o.cost < 0 ? 'cheap to make' : '', o.pace >= 4 ? 'quick' : o.pace <= -4 ? 'slow' : '', o.risk >= 3 ? 'risky' : o.risk < 0 ? 'safe' : ''].filter(Boolean).join(', ') || 'neither here nor there'}</small>
            </button>
          ))}
        </fieldset>
      ))}
      <div className="trade-verdict">
        <p><strong>{goodWord(goodness(trial.trade, at.taste))}</strong>, and it costs {Math.round(per)}% of the price to make{slow <= -8 ? '. Slow work, too' : slow >= 8 ? ', quickly' : ''}. About {then.profit < 0 ? 'a loss of ' : ''}{m(cash(Math.abs(then.profit)))} a month, against {now.profit < 0 ? 'a loss of ' : ''}{m(cash(Math.abs(now.profit)))} as it is.</p>
        <button data-nav type="button" className="primary" disabled={off || c.treasury.units < cost.units} title={c.treasury.units < cost.units ? 'There is not enough in the till.' : undefined} onClick={() => work('redesign', { design })}>{changed ? 'Change it' : 'Bring out a new one'} · {m(cost)}</button>
      </div>
    </div>
  );
}

function People({ c, off, m, cash, work, sim }: Bits & { sim: Game }) {
  const t = c.trade!;
  const ask = t.applicants;
  return (
    <div>
      <p className="meta">Everybody here: {c.staffMorale >= 65 ? 'happy enough to whistle' : c.staffMorale >= 48 ? 'getting on with it' : c.staffMorale >= 32 ? 'grumbling' : 'looking at other jobs'}.</p>
      {TRADES[t.id].posts.map((p) => {
        const who = t.team[p.id];
        return (
          <div className="trade-post" key={p.id}>
            <div><strong>{p.label}</strong><small>{p.hint}</small></div>
            {who ? (
              <div className="trade-who"><span>{who.name} · {skillWord(who.skill)} · {m(multiply(cash(who.pay), 52))} a year</span><button data-nav type="button" disabled={off} onClick={() => work('let_go', { post: p.id })}>Let them go</button></div>
            ) : ask?.post === p.id ? (
              <div className="trade-ask">
                {ask.people.filter((x) => sim.state.npcs[x.npcId]?.deathDay === undefined).map((x) => (
                  <button key={x.npcId} data-nav type="button" disabled={off} onClick={() => work('hire', { npcId: x.npcId })}><strong>{x.name}</strong><small>{x.friend ? 'You know them. ' : ''}{skillWord(x.skill)}. Wants {m(multiply(cash(x.pay), 52))} a year.</small></button>
                ))}
              </div>
            ) : <div className="trade-who"><span>Nobody. You do it, on top of everything else.</span><button data-nav type="button" disabled={off} onClick={() => work('interview', { post: p.id }, true)}>See who wants it · {m(cash(0.5))}</button></div>}
          </div>
        );
      })}
    </div>
  );
}

function Rivals({ c, at, off, m, cash, work }: Bits & { at: Place }) {
  const t = c.trade!;
  const [open, setOpen] = useState<string>();
  const [terms, setTerms] = useState<Omit<MergeTerms, 'name'>>({ pay: 'cash', called: 'yours', people: 'all' });
  const pick = <K extends keyof typeof terms>(k: K, v: (typeof terms)[K], label: string) => <button key={label} data-nav type="button" aria-pressed={terms[k] === v} onClick={() => setTerms({ ...terms, [k]: v })}>{label}</button>;
  const dearer = (r: Rival): string => (r.price > t.price + 8 ? 'dearer than you' : r.price < t.price - 8 ? 'cheaper than you' : 'about your price');
  return (
    <div>
      <p className="meta">Of everybody who might buy one, about {Math.round(shareOf({ trade: t, name: c.reputation }, at.taste) * 100)} in a hundred come to you.</p>
      {t.rivals.map((r) => {
        const no = mergeBlocker(c, r);
        const price = cash(rivalWeeks(c, r));
        const short = terms.pay === 'cash' ? c.treasury.units < price.units : terms.pay === 'debt' ? borrowingRoom(c).units < price.units : false;
        return (
          <div className="trade-rival" key={r.name}>
            <div><strong>{r.name}</strong><small>{goodWord(r.good)}, {dearer(r)}, {rivalSites(c, r)} {rivalSites(c, r) === 1 ? 'site' : 'sites'}{r.looked ? (r.rot ? '. There is a hole in the books' : '. The books add up') : ''}</small></div>
            <button data-nav type="button" disabled={off} aria-expanded={open === r.name} onClick={() => setOpen(open === r.name ? undefined : r.name)}>Buy them out · {m(price)}</button>
            {open === r.name && (no ? <p className="meta">{no}</p> : (
              <div className="trade-deal">
                <div><span>Pay with</span>{pick('pay', 'cash', 'The till')}{pick('pay', 'debt', 'The bank')}{pick('pay', 'shares', 'Shares in yours')}</div>
                <div><span>Call it</span>{pick('called', 'yours', c.name)}{pick('called', 'theirs', r.name)}{pick('called', 'both', 'Both')}</div>
                <div><span>Their people</span>{pick('people', 'all', 'Keep everybody')}{pick('people', 'half', 'Keep half')}</div>
                <div>
                  {!r.looked && <button data-nav type="button" disabled={off} onClick={() => work('look', { name: r.name })}>Look at the books first · {m(cash(1 + TRADES[t.id].open * 0.01))}</button>}
                  <button data-nav type="button" className="primary" disabled={off || short} onClick={() => work('merge', { terms: { name: r.name, ...terms } })}>Sign</button>
                </div>
                {short && <p className="meta">{terms.pay === 'cash' ? 'There is not that much in the till.' : 'The bank will not lend that much against the company.'}</p>}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function MoneyTab({ game, c, off, run, m }: { game: Game; c: BusinessCompany; off: boolean; run: Run; m: (x: Money) => string }) {
  const sim = game.sim;
  const site = unitCost(sim, c);
  const noPay = dividendBlocker(c);
  const noLoan = borrowingBlocker(sim, c);
  const take = multiply(spareCash(c), 0.5);
  const lend = multiply(borrowingRoom(c), 0.5);
  const put = multiply(game.state.player.money, 0.1);
  const pay = c.treasury.units > c.debt.units ? c.debt : c.treasury;
  return (
    <div>
      <p className="meta">Worth about {m(companyWorth(c))}. You own {c.equityPct.toFixed(0)}% of it.{c.debt.units > 0n ? ` It owes ${m(c.debt)}.` : ''}</p>
      <div className="trade-money">
        <button data-nav type="button" className="primary" disabled={off || c.treasury.units < site.units} title={c.treasury.units < site.units ? 'There is not enough in the till.' : undefined} onClick={() => run(() => scaleBusiness(sim, c.id, 1), `${c.name} opens another, with people in it.`)}>Open another · {m(site)}</button>
        <button data-nav type="button" disabled={off || Boolean(noPay)} title={noPay} onClick={() => run(() => sweepDividend(sim, c.id, take), 'Your share of half the spare cash is yours.')}>Take half the spare cash · {m(take)}</button>
        <button data-nav type="button" disabled={off || put.units <= 0n} onClick={() => run(() => injectCapital(sim, c.id, put), `${m(put)} of your own goes in.`)}>Put in {m(put)} of your own</button>
        <button data-nav type="button" disabled={off || Boolean(noLoan)} title={noLoan} onClick={() => run(() => issueDebt(sim, c.id, lend), `The bank lends ${m(lend)}.`)}>Borrow {m(lend)}</button>
        {c.debt.units > 0n && <button data-nav type="button" disabled={off || pay.units <= 0n} onClick={() => run(() => repayDebt(sim, c.id, pay), 'The bank is pleased, in its way.')}>Pay back {m(pay)}</button>}
        {c.executives.length < 3 && (c.units >= 3 || c.public) && <button data-nav type="button" disabled={off} onClick={() => run(() => appointExecutive(sim, c.id, 'Operations director'), 'Somebody now has a door with their name on it.')}>Appoint a director</button>}
        <button data-nav type="button" disabled={off} onClick={() => run(() => businessExit(sim, c.id), `Your share of ${c.name} is sold.`)}>Sell up · {m(ownStake(c))}</button>
      </div>
      <CompanyGrowth game={game} c={c} off={off} run={run} />
    </div>
  );
}

/** Ten to choose from, and what each would cost here. */
export function TradePicker({ game, lock, run, opened }: { game: Game; lock?: string; run: Run; opened: () => void }) {
  const [id, setId] = useState<TradeId>();
  const [name, setName] = useState('');
  const sim = game.sim;
  const s = game.state;
  const year = yearOfDay(s.day);
  const m = (x: Money): string => pounds(x, s.day);
  const pick = id ? TRADES[id] : undefined;
  const no = id ? tradeOpenBlocker(sim, id, false) : undefined;
  const noLoan = id ? tradeOpenBlocker(sim, id, true) : undefined;
  const open = (borrow: boolean): void => run(() => { openTrade(sim, id!, name, s.player.neighbourhood, borrow); opened(); }, 'It is yours. The board says how it is doing.');
  return (
    <section className="trade-picker">
      <h3>Open something of your own</h3>
      <div className="trade-picks">
        {tradesOpen(year).map((x) => <button key={x} data-nav type="button" aria-pressed={id === x} onClick={() => setId(x)}><strong>{TRADES[x].label}</strong><small>{TRADES[x].line}</small><small>{m(tradeOpenCost(sim, x))}</small></button>)}
      </div>
      {pick && (
        <div className="trade-open">
          <p>{pick.local ? `In ${s.player.neighbourhood}, people want` : 'People want'} {TASTE_WORDS[tasteOf(pick.id, s.city, s.player.neighbourhood, year)]}, just now. You start with {pick.hands} people and three rivals.</p>
          <label>Its name <input data-nav value={name} maxLength={40} placeholder={pick.label} onChange={(e) => setName(e.target.value)} /></label>
          <div className="trade-money">
            <button data-nav type="button" className="primary" disabled={Boolean(lock ?? no)} title={lock ?? no} onClick={() => open(false)}>Open it · {m(tradeOpenCost(sim, pick.id))}</button>
            <button data-nav type="button" disabled={Boolean(lock ?? noLoan)} title={lock ?? noLoan} onClick={() => open(true)}>Open it, half from the bank · {m(multiply(tradeOpenCost(sim, pick.id), 0.5))}</button>
          </div>
          {(lock ?? noLoan ?? no) && <p className="meta">{lock ?? noLoan ?? no}</p>}
        </div>
      )}
    </section>
  );
}
