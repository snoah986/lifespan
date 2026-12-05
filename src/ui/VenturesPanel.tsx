/**
 * Syndicate and schemes: the bankrolled underworld (paths/syndicate.ts) and white-collar fraud (paths/fraud.ts).
 * Shown under the Crime tab's rooms; the fraud group also appears on Business → Deals.
 * Raids, betrayals and regulators arrive as cards (paths/powerCards.ts).
 * Every action shows its cost, its gate and short outcome tags; nothing hides behind a form.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { SCHEMES, schemeBlocker, schemePreview, schemesView, startScheme, sweetenPartners, windDown } from '../paths/fraud';
import { startSyndicate, syndicateMove, syndicateMoves, syndicateStarts, syndicateView } from '../paths/syndicate';
import { cashText } from '../paths/ventures';
import { Action, Group, Meter, OutcomeTags, Pill, Pills } from './kit';

export function SyndicateGroup({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const view = syndicateView(game.sim);
  const bribed = game.state.ventures?.bribed;
  const locked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const run = (text: string) => { setNote(text); onChange(); };
  if (!view) {
    return (
      <Group title="Bankroll a syndicate" meta="Capital, not corners" tone="active">
        {note && <p className="shift-note">{note}</p>}
        <p className="meta">Skip the street. Money buys lieutenants, routes and fronts, along with their enemies.</p>
        {syndicateStarts(game.sim).map((x) => (
          <Action key={x.id} label={`${x.label} · ${cashText(game.sim, x.cost)}`} hint={x.hint} reason={locked ?? x.reason} tags={x.tags} onClick={() => run(startSyndicate(game.sim, x.id))} />
        ))}
      </Group>
    );
  }
  return (
    <Group title={view.name} meta={`${view.monthly} a month · ${view.washShare}% laundered`} tone="active">
      {note && <p className="shift-note">{note}</p>}
      <Pills>
        <Pill label="Invested" value={view.invested} />
        <Pill label="Lieutenants" value={view.lieutenants.length} />
        <Pill label="Informants" value={view.informants ? `${view.informants} inside` : 'None known'} tone={view.informants ? 'bad' : 'good'} />
        {view.war && <Pill label="War" value={`${view.war.name} · ${view.war.intensity}`} tone="bad" />}
        {bribed && (bribed.officials > 0 || bribed.judges > 0) && <Pill label="On the payroll" value={`${bribed.officials} official${bribed.officials === 1 ? '' : 's'} · ${bribed.judges} judge${bribed.judges === 1 ? '' : 's'}`} tone="warn" />}
      </Pills>
      <Meter label="Turf" value={view.turf} tone="accent" />
      <Meter label="Customs heat" value={view.customsHeat} tone="bad" word={view.customsHeat >= 60 ? 'Raid risk' : view.customsHeat >= 30 ? 'Watched' : 'Quiet'} />
      <div className="chips">
        {view.routes.map((r) => (
          <span className="chip" key={r.id}>{r.label} {r.control}%</span>
        ))}
      </div>
      {view.lieutenants.length > 0 && (
        <p className="meta">{view.lieutenants.map((l) => `${l.name} (${l.role}, loyalty ${l.loyalty})`).join(' · ')}</p>
      )}
      {syndicateMoves(game.sim).map((m) => (
        <Action key={m.id} label={m.cost ? `${m.label} · ${cashText(game.sim, m.cost)}` : m.label} hint={m.hint} reason={locked ?? m.reason} tags={m.tags} onClick={() => run(syndicateMove(game.sim, m.id))} />
      ))}
    </Group>
  );
}

export function FraudGroup({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const [partners, setPartners] = useState(1);
  const [cut, setCut] = useState(70);
  const running = schemesView(game.sim);
  const locked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const run = (text: string) => { setNote(text); onChange(); };
  return (
    <Group title="White-collar schemes" meta={`${running.filter((x) => x.status === 'running').length} running`} collapsible open={running.length > 0}>
      {note && <p className="shift-note">{note}</p>}
      {running.map((x) => (
        <div className="listing holding-card" key={x.id}>
          <span className="listing-name">{x.label} <span className="meta">{x.status.replace('_', ' ')} · you keep {x.cut}%</span></span>
          <strong className="listing-price">{x.take}</strong>
          <Meter label="Regulator heat" value={x.heat} tone="bad" word={x.heat >= 80 ? 'Inquiry' : x.heat >= 50 ? 'Noticed' : 'Quiet'} />
          {x.partners.length > 0 && <p className="meta">{x.partners.map((p) => `${p.name}, ${p.role} (loyalty ${p.loyalty})`).join(' · ')}</p>}
          {x.status === 'running' && (
            <div className="btn-row">
              {x.partners.length > 0 && <button data-nav type="button" disabled={Boolean(locked)} onClick={() => run(sweetenPartners(game.sim, x.id))}>Sweeten the split</button>}
              <button data-nav type="button" disabled={Boolean(locked)} onClick={() => run(windDown(game.sim, x.id))}>Wind it down</button>
            </div>
          )}
        </div>
      ))}
      <div className="fields">
        <label className="dating-filters">
          <span className="meta">Partners</span>
          <select data-nav value={partners} onChange={(e) => setPartners(Number(e.target.value))}>
            <option value={0}>Alone</option>
            <option value={1}>One insider</option>
            <option value={2}>Two insiders</option>
          </select>
        </label>
        {partners > 0 && (
          <label className="dating-filters">
            <span className="meta">Your cut</span>
            <select data-nav value={cut} onChange={(e) => setCut(Number(e.target.value))}>
              {[50, 60, 70, 80, 90].map((n) => <option key={n} value={n}>{n}%</option>)}
            </select>
          </label>
        )}
      </div>
      {SCHEMES.map((def) => {
        const preview = schemePreview(game.sim, def, partners, partners ? cut / 100 : 1);
        return (
          <Action
            key={def.kind}
            label={`${def.label} · ${preview.setup}`}
            hint={`${def.hint} About ${preview.monthly} a month to you.`}
            reason={locked ?? schemeBlocker(game.sim, def)}
            tags={[...def.tags, `Heat +${preview.heat}/mo`, `Snitch risk: ${preview.snitch}`]}
            onClick={() => run(startScheme(game.sim, def.kind, partners, cut / 100))}
          />
        );
      })}
    </Group>
  );
}

export function VenturesRoom({ game, onChange }: { game: Game; onChange: () => void }) {
  return (
    <>
      <SyndicateGroup game={game} onChange={onChange} />
      <FraudGroup game={game} onChange={onChange} />
      <p className="meta">Raids, betrayals and regulators arrive as cards. Cases opened against you are on the Cases tab.</p>
      <OutcomeTags tags={['Policing bills raise heat', 'Bought officials cool customs', 'Bought judges throw out charges']} />
    </>
  );
}
