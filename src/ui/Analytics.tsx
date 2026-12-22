/**
 * FM-style analytics built from the annals (engine/annals.ts): the life's arc on the Life tab, the relationship web on
 * People, the divergence timeline on World, and the legacy recap / hall of fame in the Chronicle. Visible quantities
 * only: no hidden trait is read here (AGENTS.md invariant 6).
 */
import { yearOfDay } from '../engine/calendar';
import { snapshotOf, type AnnalSnapshot } from '../engine/annals';
import { formatMoney, toMajor, type Money } from '../engine/money';
import { ageOf, isAlive } from '../engine/sim';
import type { GameState } from '../engine/state';
import { PATH_IDS, PATH_LABELS, rankTitle } from '../paths/types';
import { Gauge, LineChart, Network, Sparkline, Timeline, type NetNode } from './charts';
import { Group } from './kit';

/** Every recorded year plus today, oldest first. */
export function lifeSeries(state: GameState): AnnalSnapshot[] {
  const annals = state.annals ?? [];
  const age = Math.max(0, Math.floor((state.day - state.player.birthDay) / 365.25));
  const now = snapshotOf(state, age);
  return annals.at(-1)?.age === age ? [...annals.slice(0, -1), now] : [...annals, now];
}

const sym = (s: GameState) => s.player.money.currency === 'USD' ? '$' : s.player.money.currency === 'DEM' ? 'DM' : '£';
const moneyText = (state: GameState, m: Money) => formatMoney(m, { date: state.day, style: 'compact' });

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Life tab: wealth, standing and wellbeing over the years

export function LifeArc({ state }: { state: GameState }) {
  const series = lifeSeries(state);
  const ages = series.map((a) => a.age);
  const estate = series.map((a) => toMajor(a.estate, state.day));
  const household = series.map((a) => toMajor(a.household, state.day));
  const business = series.map((a) => toMajor(a.business, state.day));
  const peakSnap = series.reduce((best, a) => (a.estate.units > best.estate.units ? a : best), series[0]!);
  const nowMoney = series.at(-1)!.estate;
  const fameOn = series.some((a) => a.clout > 0 || a.fanbase > 0);
  const politicsOn = series.some((a) => a.influence > 0);
  const career = series.map((a) => a.careerLevel * 33);
  const p = state.player;
  const worked = series.filter((a) => a.careerLevel > 0).length;
  return (
    <section className="analytics">
      <div className="stat-grid">
        <Stat label="Estate now" value={moneyText(state, nowMoney)} />
        <Stat label="Peak estate" value={moneyText(state, peakSnap.estate)} />
        <Stat label="Years in work" value={worked} />
        <Stat label="Convictions" value={p.paths.crime.convictions ?? 0} />
      </div>
      <Group title="Wealth" meta={moneyText(state, nowMoney)}>
        <LineChart
          label="Wealth by age"
          ages={ages}
          prefix={sym(state)}
          series={[
            { label: 'Estate', tone: 'accent', values: estate, area: true },
            { label: 'Household', tone: 'info', values: household },
            ...(business.some((v) => v > 0) ? [{ label: 'Business equity', tone: 'good' as const, values: business }] : []),
          ]}
        />
      </Group>
      <Group title="Career, fame and influence" meta="0–100">
        <LineChart
          label="Career, fame and influence by age"
          ages={ages}
          fixed={[0, 100]}
          series={[
            { label: 'Career level', tone: 'accent', values: career },
            ...(fameOn ? [{ label: 'Clout', tone: 'violet' as const, values: series.map((a) => a.clout) }, { label: 'Reputation', tone: 'good' as const, values: series.map((a) => a.reputation) }] : []),
            ...(politicsOn ? [{ label: 'Influence', tone: 'info' as const, values: series.map((a) => a.influence) }] : []),
            ...(series.some((a) => a.heat > 0) ? [{ label: 'Police heat', tone: 'bad' as const, values: series.map((a) => a.heat) }] : []),
          ]}
        />
      </Group>
      <Group title="Wellbeing" meta="0–100" collapsible>
        <LineChart
          label="Health, happiness and stress by age"
          ages={ages}
          fixed={[0, 100]}
          series={[
            { label: 'Health', tone: 'good', values: series.map((a) => a.health) },
            { label: 'Happiness', tone: 'accent', values: series.map((a) => a.happiness) },
            { label: 'Stress', tone: 'bad', values: series.map((a) => a.stress) },
          ]}
        />
      </Group>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// People tab: the web of allies, family and rivals

export function PeopleWeb({ state }: { state: GameState }) {
  const living = Object.values(state.npcs).filter(isAlive);
  const nodes: NetNode[] = living
    .filter((n) => n.relation || n.bond !== 'acquaintance' || Math.abs(n.relationship) >= 25 || n.grudge >= 25 || n.nemesis)
    .map((n): NetNode => {
      const weight = n.nemesis ? -100 : n.grudge >= 40 ? -Math.max(40, n.grudge) : n.relationship;
      const kind: NetNode['kind'] = n.nemesis ? 'nemesis' : n.grudge >= 40 ? 'rival' : n.relation ? 'family' : n.relationship >= 30 ? 'ally' : 'other';
      return { id: n.id, label: n.firstName, sub: `${n.relation ?? n.bond.replace('_', ' ')} · ${ageOf(n, state.day)}`, weight, kind };
    })
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  const series = lifeSeries(state);
  return (
    <Group title="Your web" meta={`The ${nodes.length} closest`} collapsible open>
      <Network nodes={nodes} centre={state.player.firstName} />
      <div className="web-trends">
        <div>
          <span className="meta">Allies by age</span>
          <Sparkline values={series.map((a) => a.allies)} tone="good" label="Allies over time" />
        </div>
        <div>
          <span className="meta">Rivals by age</span>
          <Sparkline values={series.map((a) => a.rivals)} tone="bad" label="Rivals over time" />
        </div>
      </div>
    </Group>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// World tab: where history bent

export function DivergenceTimeline({ state }: { state: GameState }) {
  const born = yearOfDay(state.player.birthDay);
  const now = yearOfDay(state.day);
  const marks = [
    ...(state.anchorLog ?? []).map((a) => ({ year: yearOfDay(a.day), label: `${a.anchor.replace(/_/g, ' ')} (${a.domain})`, tone: 'bad' as const })),
    ...(state.headlines ?? []).filter((h) => h.kind === 'counterfactual').map((h) => ({ year: yearOfDay(h.day), label: h.title, tone: 'info' as const })),
    ...(state.politics?.bills ?? []).filter((b) => b.status === 'passed').map((b) => ({ year: yearOfDay(b.day), label: `Bill passed: ${b.title}`, tone: 'good' as const })),
    ...(state.ripples ?? []).map((r) => ({ year: yearOfDay(r.day), label: r.title, tone: 'accent' as const })),
  ];
  const series = lifeSeries(state);
  return (
    <Group title="Where history bent" meta={`${born}–${now}`}>
      <Timeline from={born} to={Math.max(now, born + 1)} marks={marks} />
      <div className="legend">
        <span>
          <i style={{ background: 'var(--bad)' }} />
          Broken anchors
        </span>
        <span>
          <i style={{ background: 'var(--info)' }} />
          History that never happened
        </span>
        <span>
          <i style={{ background: 'var(--good)' }} />
          Laws you passed
        </span>
        <span>
          <i style={{ background: 'var(--accent)' }} />
          Knock-on effects
        </span>
      </div>
      {(state.ripples ?? []).length > 0 && (
        <>
          <h4>Knock-on effects</h4>
          <ul className="ripples">
            {[...(state.ripples ?? [])].reverse().slice(0, 8).map((r, i) => (
              <li key={`${r.day}-${i}`}>
                <span className="ripple-path">
                  {r.from} → {r.to.filter((t) => t !== r.from).join(' · ') || r.from}
                </span>
                <strong>{r.title}</strong>
                <span className="meta">
                  {yearOfDay(r.day)} · {r.text}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {series.some((a) => a.divergences > 0) && (
        <LineChart label="Divergences by age" ages={series.map((a) => a.age)} series={[{ label: 'Anchors broken', tone: 'bad', values: series.map((a) => a.divergences), area: true }]} height={90} />
      )}
    </Group>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Chronicle: the legacy recap and hall of fame

export function LegacyRecap({ state }: { state: GameState }) {
  const series = lifeSeries(state);
  const p = state.player;
  const estate = series.map((a) => toMajor(a.estate, state.day));
  const peakIdx = series.reduce((best, a, i) => (a.estate.units > series[best]!.estate.units ? i : best), 0);
  const fame = p.paths.fame;
  const honours: string[] = [];
  for (const id of PATH_IDS) {
    const path = p.paths[id];
    if (path.peakRank > 0) honours.push(`${PATH_LABELS[id].name}: ${rankTitle(id, { ...path, rank: path.peakRank }, state.region)}`);
  }
  if (p.office) honours.push(`Held office: ${p.office.office.replace(/_/g, ' ')}`);
  if ((fame.awards ?? 0) > 0) honours.push(`${fame.awards} award${fame.awards === 1 ? '' : 's'}`);
  const passed = (state.politics?.bills ?? []).filter((b) => b.status === 'passed').length;
  if (passed) honours.push(`${passed} law${passed > 1 ? 's' : ''} passed`);
  const companies = (state.business?.companies ?? []).length;
  if (companies) honours.push(`${companies} compan${companies > 1 ? 'ies' : 'y'} founded or bought`);
  const living = Object.values(state.npcs);
  const mourners = living.filter((n) => n.relationship >= 40).length;
  const enemies = living.filter((n) => n.nemesis || n.grudge >= 40).length;
  const happiness = series.length ? Math.round(series.reduce((t, a) => t + a.happiness, 0) / series.length) : p.happiness;
  return (
    <section className="legacy-recap">
      <h2>Legacy</h2>
      <div className="stat-grid">
        <Stat label="Peak estate" value={`${moneyText(state, series[peakIdx]!.estate)}${series[peakIdx] ? ` at ${series[peakIdx]!.age}` : ''}`} />
        <Stat label="Left behind" value={moneyText(state, series.at(-1)!.estate)} />
        <Stat label="Lifetime happiness" value={`${happiness}/100`} />
        <Stat label="Who cared" value={mourners} />
        <Stat label="Who didn't" value={enemies} />
        <Stat label="History bent" value={state.brokenAnchors.length} />
      </div>
      <div className="legacy-charts">
      <LineChart label="Estate over a lifetime" ages={series.map((a) => a.age)} prefix={sym(state)} series={[{ label: 'Estate', tone: 'accent', values: estate, area: true }]} />
      <LineChart
        label="Standing over a lifetime"
        ages={series.map((a) => a.age)}
        fixed={[0, 100]}
        height={110}
        series={[
          { label: 'Happiness', tone: 'good', values: series.map((a) => a.happiness) },
          { label: 'Career', tone: 'accent', values: series.map((a) => a.careerLevel * 33) },
          ...(series.some((a) => a.clout > 0) ? [{ label: 'Clout', tone: 'violet' as const, values: series.map((a) => a.clout) }] : []),
        ]}
      />
      </div>
      <h3>Hall of fame</h3>
      {honours.length ? (
        <ul className="hall">
          {honours.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      ) : (
        <p>A private life: no ranks, offices or trophies. The record is in the people.</p>
      )}
      <div className="legacy-gauges">
        <Gauge label={`Wealth (peak, log scale to ${sym(state)}10m)`} value={Math.min(100, (Math.log10(Math.max(1, estate[peakIdx] ?? 0)) / 7) * 100)} tone="accent" />
        <Gauge label="Love (people who thought well of you)" value={Math.min(100, mourners * 8)} tone="good" />
        <Gauge label="Mark on history" value={Math.min(100, state.brokenAnchors.length * 20 + passed * 10 + (fame.awards ?? 0) * 10)} tone="info" />
      </div>
    </section>
  );
}
