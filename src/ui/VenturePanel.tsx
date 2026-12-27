/** The start-up inside Business: found a software company, build it, raise money and decide when to let go (systems/venture.ts). */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney, multiply } from '../engine/money';
import { acceptBuyout, bootstrapPush, buildPrototype, fightBoard, launchProduct, raiseRound, startVenture, ventureSummary, ventureView } from '../systems/venture';
import { Action, ButtonRow, Field, Group, LockNote, Pill, Pills } from './kit';

function useNote() {
  const [note, setNote] = useState<string>();
  const act = (fn: () => { ok: boolean; text: string }, onChange: () => void) => {
    const result = fn();
    setNote(result.text);
    onChange();
  };
  return { note, act };
}

export function VenturePanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const v = ventureView(s);
  const summary = ventureSummary(s);
  const { note, act } = useNote();
  const [name, setName] = useState('');
  const [product, setProduct] = useState('');
  const [bootstrap, setBootstrap] = useState(true);
  if (!v || !summary) {
    return (
      <div>
        <LockNote title="No company yet">A company starts with a name, a product and about two weeks of runway. Bootstrapping keeps every share; a first cheque buys speed.</LockNote>
        <Field label="Company name">
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder={`${game.state.player.surname} Systems`} />
        </Field>
        <Field label="Product">
          <input value={product} onChange={(event) => setProduct(event.target.value)} placeholder="a scheduling tool for shift workers" />
        </Field>
        <label className="field">
          <span className="field-label">First money</span>
          <select value={bootstrap ? 'bootstrap' : 'angel'} onChange={(event) => setBootstrap(event.target.value === 'bootstrap')}>
            <option value="bootstrap">Bootstrap — every share stays yours</option>
            <option value="angel">Small angel cheque — 2 weeks of runway</option>
          </select>
        </label>
        <Action label="Incorporate" hint="Costs 2 weeks. Then build, launch and decide who owns what." primary tags={['Cost 2 weeks']} onClick={() => act(() => startVenture(game.sim, name, product, bootstrap), onChange)} />
        {note && <p className="meta">{note}</p>}
      </div>
    );
  }
  const sales = formatMoney(multiply(game.sim.economy.averageWeeklyEarnings(s.country, s.day), summary.mrr), { date: s.day });
  return (
    <div>
      <Pills>
        <Pill label="Stage" value={summary.stage} tone="accent" />
        <Pill label="Users" value={summary.users.toLocaleString()} />
        <Pill label="Sales a month" value={sales} />
        <Pill label="Your share" value={`${summary.equity}%`} tone={summary.equity < 50 ? 'warn' : 'good'} />
        <Pill label="Your grip on the board" value={summary.board >= 70 ? 'Firm' : summary.board >= 45 ? 'Loosening' : 'Slipping'} tone={summary.board < 45 ? 'bad' : 'good'} />
        <Pill label="Regulators" value={summary.heat > 60 ? 'Circling' : summary.heat > 25 ? 'Watching' : 'Quiet'} tone={summary.heat > 60 ? 'bad' : 'neutral'} />
      </Pills>
      <Group title={summary.name} meta={`${summary.stage} · ${summary.users.toLocaleString()} users`} tone="active">
        {summary.stage === 'Idea' && <Action label="Build the prototype" hint="1.5 weeks, a working demo and a much longer list of bugs." primary onClick={() => act(() => buildPrototype(game.sim), onChange)} />}
        {summary.stage === 'Prototype' && <Action label="Launch" hint="1 week. The sign-up graph is the verdict." primary onClick={() => act(() => launchProduct(game.sim), onChange)} />}
        {summary.stage !== 'Idea' && <Action label="Do the sales yourself" hint="1 week, real growth, no dilution." onClick={() => act(() => bootstrapPush(game.sim), onChange)} />}
        <ButtonRow>
          <Action label="Angel round" hint="8% dilution for 20 weeks of cash." onClick={() => act(() => raiseRound(game.sim, 'angel'), onChange)} />
          <Action label="Series A" hint="16% and a board seat, for 65 weeks." onClick={() => act(() => raiseRound(game.sim, 'vc'), onChange)} />
          <Action label="IPO" hint="12% and a share price; needs real scale." onClick={() => act(() => raiseRound(game.sim, 'ipo'), onChange)} />
        </ButtonRow>
        <ButtonRow>
          <Action label="Fight the board" hint="2 weeks for a proxy vote. Needs a weakened board." reason={summary.board < 55 ? undefined : 'You still control the board.'} onClick={() => act(() => fightBoard(game.sim), onChange)} />
          <Action label="Accept a buyout" hint="Cash now, company gone, earn-out somebody else’s problem." onClick={() => act(() => acceptBuyout(game.sim), onChange)} />
        </ButtonRow>
      </Group>
      {note && <p className="meta">{note}</p>}
    </div>
  );
}

