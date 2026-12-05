/**
 * Big plays: late-game wealth sized to the fortune (systems/wealth.ts). One card per play with its outcome tags and
 * the stake in money for each size, then the open positions with equity, debt, lock and an honest exit price.
 * Shown inside the Business tab once a life is near the first wealth tier; ordinary lives never see it.
 */
import type { Game } from '../engine/game';
import { exitPosition, makePlay, payDown, positionsView, TIER_LABEL, wealthPlays, wealthTier } from '../systems/wealth';
import { cooled } from '../engine/depthState';
import { Group, OutcomeTags, Pill, Pills } from './kit';

const KIND_WORD: Record<string, string> = { venture: 'Start-up', property_fund: 'Property fund', club_stake: 'Club stake', lbo: 'Buyout', sovereign: 'Sovereign', media: 'Newspaper' };

export function BigPlays({ game, lock, onNote }: { game: Game; lock?: string; onNote: (text: string) => void }) {
  const sim = game.sim;
  const tier = wealthTier(sim);
  const positions = positionsView(sim);
  const plays = wealthPlays(sim);
  if (tier === 0 && positions.length === 0) return null;
  const monthFree = cooled(sim, 'wealth_play', 28);
  return (
    <Group title="Big plays" meta={`${TIER_LABEL[tier]} · ${monthFree ? '1 play this month' : 'Next play next month'}`} tone="active" className="big-plays">
      <p className="meta">Sized to your cash. Each moves every month; one big play a month.</p>
      <div className="big-play-grid">
        {plays.map((p) => (
          <div className="deal-choice big-play" key={p.kind}>
            <strong>{p.label}</strong>
            <span className="meta">{p.hint}</span>
            <OutcomeTags tags={p.tags} />
            {p.reason ? (
              <span className="meta lock-reason">{p.reason}</span>
            ) : (
              <div className="btn-row">
                {p.sizes.map((size) => {
                  const why = lock ?? size.reason;
                  return (
                    <button key={size.id} data-nav type="button" disabled={Boolean(why)} title={why ?? `${size.stake} in.`} onClick={() => onNote(makePlay(sim, p.kind, size.id))}>
                      {size.stake} <span className="meta">({size.label})</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
      {positions.length > 0 && (
        <div className="big-positions">
          {positions.map((pos) => (
            <div className="listing holding-card" key={pos.id}>
              <span className="listing-name">{pos.label} <span className="meta">{KIND_WORD[pos.kind]}</span></span>
              <strong className="listing-price">{pos.equity}</strong>
              <Pills>
                <Pill value={`${pos.change >= 0 ? '+' : ''}${(pos.change * 100).toFixed(0)}%`} tone={pos.change >= 0 ? 'good' : 'bad'} />
                {pos.debt && <Pill label="Debt" value={pos.debt} tone="warn" />}
                {pos.locked && <Pill value={pos.locked} tone="warn" />}
                <Pill label="Operator" value={pos.operator >= 60 ? 'Strong' : pos.operator >= 35 ? 'Fair' : 'Weak'} tone={pos.operator >= 60 ? 'good' : pos.operator >= 35 ? 'neutral' : 'bad'} />
              </Pills>
              <div className="btn-row">
                <button data-nav type="button" disabled={Boolean(lock)} onClick={() => onNote(exitPosition(sim, pos.id))}>Sell for {pos.exit}</button>
                {pos.debt && <button data-nav type="button" disabled={Boolean(lock)} onClick={() => onNote(payDown(sim, pos.id))}>Pay down 25%</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </Group>
  );
}
