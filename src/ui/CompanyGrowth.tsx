/** Inside one of your companies: the next size up, a deal with a known face, who runs it, and selling part of it. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatDate } from '../engine/calendar';
import { formatMoney, multiply } from '../engine/money';
import type { BusinessCompany } from '../engine/state';
import { advanceBusinessScale, assignBusinessManager, businessBuyers, businessDealBlocker, businessDealCandidates, businessDealCost, businessScaleReadiness, sellBusinessOwnership, signBusinessDeal, type BusinessDealTerms } from '../world/business';
import { companyWorth } from '../world/companyWorth';
import { ButtonRow, Field } from './kit';

const SIZE: Record<NonNullable<BusinessCompany['scaleTier']>, string> = { neighbourhood: 'A local name', city: 'Known across the city', national: 'Known across the country', global: 'Known around the world' };
const TERMS: Record<BusinessDealTerms, string> = { cash: 'Big fee, safe and quiet', balanced: 'Fair fee, fair reach', reach: 'Small fee, big push' };

export function CompanyGrowth({ game, c, off, run }: { game: Game; c: BusinessCompany; off: boolean; run: (fn: () => unknown, done?: string) => void }) {
  const [person, setPerson] = useState('');
  const [product, setProduct] = useState('');
  const [months, setMonths] = useState(12);
  const [terms, setTerms] = useState<BusinessDealTerms>('balanced');
  const [share, setShare] = useState(10);
  const [buyer, setBuyer] = useState('');
  const sim = game.sim;
  const s = game.state;
  const m = (x: Parameters<typeof formatMoney>[0]) => formatMoney(x, { date: s.day });
  const step = businessScaleReadiness(sim, c.id);
  const people = businessDealCandidates(sim, c.id).slice(0, 8);
  const chosen = people.find((x) => x.npcId === person) ?? people[0];
  const cost = businessDealCost(sim, c.id, terms);
  const dealBlock = businessDealBlocker(sim, c.id, chosen?.npcId) ?? (c.treasury.units < cost.units ? `The company needs ${m(cost)} in cash.` : undefined);
  const running = (s.business?.deals ?? []).filter((deal) => deal.companyId === c.id && deal.status === 'active');
  const buyers = businessBuyers(sim, c.id, share).slice(0, 8);
  const taker = buyers.find((x) => x.npcId === buyer) ?? buyers[0];
  const manager = c.managementNpcId ? s.npcs[c.managementNpcId] : undefined;
  const bosses = c.executives.filter((x) => x.npcId !== c.managementNpcId && s.npcs[x.npcId]?.deathDay === undefined && s.npcs[x.npcId]);
  return (
    <details className="sub-details">
      <summary data-nav>Grow it, sign a famous face, share it out</summary>
      <h4>Size · {SIZE[step.current]}</h4>
      {step.next && step.reasons.length > 0 && <ul className="path-facts">{step.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      {step.next && (
        <ButtonRow>
          <button data-nav type="button" disabled={off || !step.ready} onClick={() => run(() => advanceBusinessScale(sim, c.id), 'A bigger market is open to you.')}>Go {step.next === 'city' ? 'citywide' : step.next} · {m(step.cost)}</button>
        </ButtonRow>
      )}

      <h4>A deal with a known face</h4>
      {running.map((deal) => <p className="meta" key={deal.id}>{s.npcs[deal.notableNpcId]?.firstName} {s.npcs[deal.notableNpcId]?.surname} is the face of {deal.product} until {formatDate(deal.endsDay, s.region)}.</p>)}
      {chosen ? (
        <>
          <div className="fields">
            <Field label="Who">
              <select data-nav value={chosen.npcId} onChange={(e) => setPerson(e.target.value)}>
                {people.map((x) => <option key={x.npcId} value={x.npcId}>{x.name}, {x.occupation}</option>)}
              </select>
            </Field>
            <Field label="For what">
              <input data-nav value={product} maxLength={40} placeholder="the new range" onChange={(e) => setProduct(e.target.value)} />
            </Field>
            <Field label="How long">
              <select data-nav value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                {[3, 6, 12, 24].map((n) => <option key={n} value={n}>{n} months</option>)}
              </select>
            </Field>
            <Field label="Terms">
              <select data-nav value={terms} onChange={(e) => setTerms(e.target.value as BusinessDealTerms)}>
                {(Object.keys(TERMS) as BusinessDealTerms[]).map((t) => <option key={t} value={t}>{TERMS[t]}</option>)}
              </select>
            </Field>
          </div>
          <p className="meta">{chosen.fit >= 80 ? 'A natural fit.' : chosen.fit >= 62 ? 'A decent fit.' : 'A stretch.'} {chosen.risk > 45 ? 'It could easily go wrong.' : chosen.risk > 25 ? 'Some risk.' : 'Little risk.'} If it falls flat, the money is still gone.</p>
          <ButtonRow>
            <button data-nav type="button" disabled={off || Boolean(dealBlock)} onClick={() => run(() => {
              const deal = signBusinessDeal(sim, c.id, chosen.npcId, product.trim() || 'the new range', months, terms);
              if (deal.status === 'dropped') throw new Error(`${chosen.name} took the fee and the campaign fell flat. ${m(deal.cashCost)} of company cash is gone.`);
            }, `${chosen.name} signs.`)}>Offer {m(cost)} of company cash</button>
          </ButtonRow>
          {dealBlock && <p className="meta">{dealBlock}</p>}
        </>
      ) : <p className="meta">Nobody you know has the name or the trade for this.</p>}

      <h4>Who runs it</h4>
      <p className="meta">{manager ? `${manager.firstName} ${manager.surname} runs it day to day, so it takes none of your week.` : 'You do. Appoint an executive and you can hand over the daily work and keep the company.'}</p>
      {bosses.length > 0 && (
        <ButtonRow>
          {bosses.map((x) => <button key={x.npcId} data-nav type="button" disabled={off} onClick={() => run(() => assignBusinessManager(sim, c.id, x.npcId), 'The daily work is theirs now.')}>Let {s.npcs[x.npcId]!.firstName} run it</button>)}
        </ButtonRow>
      )}

      <h4>Sell a share to someone you know</h4>
      {(c.outsideOwners ?? []).length > 0 && <p className="meta">Also owned by {c.outsideOwners!.map((o) => `${s.npcs[o.npcId]?.firstName ?? 'someone'} ${s.npcs[o.npcId]?.surname ?? ''} (${Math.round(o.equityPct)}%)`).join(', ')}.</p>}
      <div className="fields">
        <Field label="How much">
          <select data-nav value={share} onChange={(e) => setShare(Number(e.target.value))}>
            {[5, 10, 25, 50].filter((n) => n <= c.equityPct).map((n) => <option key={n} value={n}>{n}%</option>)}
          </select>
        </Field>
        {taker && (
          <Field label="To">
            <select data-nav value={taker.npcId} onChange={(e) => setBuyer(e.target.value)}>
              {buyers.map((x) => <option key={x.npcId} value={x.npcId}>{x.name}</option>)}
            </select>
          </Field>
        )}
      </div>
      {taker ? (
        <ButtonRow>
          <button data-nav type="button" disabled={off || share > c.equityPct} onClick={() => run(() => sellBusinessOwnership(sim, c.id, taker.npcId, share), `${taker.name} owns ${share}% now.`)}>Sell {share}% for {m(multiply(companyWorth(c), share / 100))}</button>
        </ButtonRow>
      ) : <p className="meta">Nobody you know could pay {m(multiply(companyWorth(c), share / 100))} for it.</p>}
    </details>
  );
}
