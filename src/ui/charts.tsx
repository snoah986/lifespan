/**
 * Small SVG charts for the analytics views: sparkline, line/area chart with an age axis, stacked meter rows, and a
 * radial relationship network. Pure presentation; inputs are plain numbers already derived from state.
 */
import type { ReactNode } from 'react';

export type ChartTone = 'accent' | 'good' | 'bad' | 'warn' | 'info' | 'violet';
const TONE_VAR: Record<ChartTone, string> = { accent: 'var(--accent)', good: 'var(--good)', bad: 'var(--bad)', warn: 'var(--warn)', info: 'var(--info)', violet: 'var(--violet)' };

export interface Series {
  label: string;
  tone: ChartTone;
  values: readonly number[];
  /** Draw as a filled area (first series only reads well). */
  area?: boolean;
}

/** A tiny trend line, no axes. */
export function Sparkline({ values, tone = 'accent', label }: { values: readonly number[]; tone?: ChartTone; label: string }) {
  if (values.length < 2) return <span className="spark-empty" aria-label={`${label}: not enough history yet`} />;
  const w = 100;
  const h = 28;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(2)},${(h - 2 - ((v - lo) / span) * (h - 4)).toFixed(2)}`);
  const last = pts.at(-1)!.split(',');
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <polyline points={pts.join(' ')} fill="none" stroke={TONE_VAR[tone]} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="2.2" fill={TONE_VAR[tone]} />
    </svg>
  );
}

/** Format an axis value compactly (1.2k, 3.4m). */
export function compact(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(1)}bn`;
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(1)}m`;
  if (a >= 1e4) return `${sign}${Math.round(a / 1e3)}k`;
  if (a >= 1e3) return `${sign}${(a / 1e3).toFixed(1)}k`;
  return `${sign}${Math.round(a)}`;
}

/**
 * A line chart over age. All series share the x axis (ages) and one y scale; zero is drawn when the range crosses it.
 * `prefix` is prepended to y labels (e.g. "£").
 */
export function LineChart({ ages, series, prefix = '', height = 150, fixed, label }: { ages: readonly number[]; series: readonly Series[]; prefix?: string; height?: number; fixed?: [number, number]; label: string }) {
  const w = 320;
  const h = height;
  const padL = 34;
  const padB = 16;
  const padT = 8;
  if (ages.length < 2) return <p className="meta chart-empty">The chart fills in as the years pass.</p>;
  const all = series.flatMap((s) => s.values);
  let lo = fixed ? fixed[0] : Math.min(0, ...all);
  let hi = fixed ? fixed[1] : Math.max(...all);
  if (hi === lo) hi = lo + 1;
  if (!fixed) {
    const pad = (hi - lo) * 0.06;
    hi += pad;
    if (lo < 0) lo -= pad;
  }
  const x = (i: number) => padL + (i / (ages.length - 1)) * (w - padL - 4);
  const y = (v: number) => padT + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (h - padT - padB);
  const ticks = [lo, (lo + hi) / 2, hi];
  const ageTicks = [0, Math.floor((ages.length - 1) / 2), ages.length - 1];
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - 4} y1={y(t)} y2={y(t)} className="grid" />
            <text x={padL - 4} y={y(t) + 3} className="axis" textAnchor="end">
              {t < 0 ? '−' : ''}
              {prefix}
              {compact(Math.abs(t))}
            </text>
          </g>
        ))}
        {lo < 0 && hi > 0 && <line x1={padL} x2={w - 4} y1={y(0)} y2={y(0)} className="zero" />}
        {ageTicks.map((i) => (
          <text key={i} x={x(i)} y={h - 3} className="axis" textAnchor={i === 0 ? 'start' : i === ages.length - 1 ? 'end' : 'middle'}>
            {ages[i]}
          </text>
        ))}
        {series.map((s) => {
          const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
          return (
            <g key={s.label}>
              {s.area && <polygon points={`${x(0)},${y(Math.max(lo, 0))} ${pts} ${x(s.values.length - 1)},${y(Math.max(lo, 0))}`} fill={TONE_VAR[s.tone]} opacity="0.14" />}
              <polyline points={pts} fill="none" stroke={TONE_VAR[s.tone]} strokeWidth="1.8" strokeLinejoin="round" />
            </g>
          );
        })}
      </svg>
      {series.length > 1 && (
        <figcaption className="legend">
          {series.map((s) => (
            <span key={s.label}>
              <i style={{ background: TONE_VAR[s.tone] }} />
              {s.label}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}

/** A labelled 0–100 bar with an optional delta arrow. */
export function Gauge({ label, value, tone = 'accent', delta, word }: { label: string; value: number; tone?: ChartTone; delta?: number; word?: ReactNode }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={`gauge gauge-${tone}`} title={`${label}: ${Math.round(v)}`}>
      <div className="gauge-top">
        <span>{label}</span>
        <strong>
          {word ?? Math.round(v)}
          {delta !== undefined && delta !== 0 && <em className={delta > 0 ? 'up' : 'down'}>{delta > 0 ? '▲' : '▼'}</em>}
        </strong>
      </div>
      <div className="gauge-track">
        <div className="gauge-fill" style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}

export interface NetNode {
  id: string;
  label: string;
  sub: string;
  /** −100 … 100. */
  weight: number;
  kind: 'family' | 'ally' | 'rival' | 'nemesis' | 'other';
}

/** The player at the centre; people on rings by closeness, coloured by stance. */
export function Network({ nodes, centre }: { nodes: readonly NetNode[]; centre: string }) {
  const size = 300;
  const c = size / 2;
  const shown = nodes.slice(0, 18);
  if (shown.length === 0) return <p className="meta chart-empty">Nobody close enough to chart yet.</p>;
  const colour: Record<NetNode['kind'], string> = { family: 'var(--info)', ally: 'var(--good)', rival: 'var(--warn)', nemesis: 'var(--bad)', other: 'var(--ink-faint)' };
  return (
    <figure className="chart network">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Relationship network">
        {[0.32, 0.6, 0.88].map((r) => (
          <circle key={r} cx={c} cy={c} r={(c - 18) * r} className="ring" />
        ))}
        {shown.map((n, i) => {
          const angle = (i / shown.length) * Math.PI * 2 - Math.PI / 2;
          const closeness = Math.abs(n.weight) / 100;
          const r = (c - 18) * (0.88 - closeness * 0.56);
          const nx = c + Math.cos(angle) * r;
          const ny = c + Math.sin(angle) * r;
          return (
            <g key={n.id}>
              <line x1={c} y1={c} x2={nx} y2={ny} stroke={colour[n.kind]} strokeOpacity={0.25 + closeness * 0.5} strokeWidth={0.6 + closeness * 2} strokeDasharray={n.weight < 0 ? '3 3' : undefined} />
              <circle cx={nx} cy={ny} r={4 + closeness * 4} fill={colour[n.kind]}>
                <title>{`${n.label} · ${n.sub}`}</title>
              </circle>
              <text x={nx} y={ny + (ny > c ? 15 : -9)} textAnchor="middle" className="node-label">
                {n.label}
              </text>
            </g>
          );
        })}
        <circle cx={c} cy={c} r="11" fill="var(--accent)" />
        <text x={c} y={c + 25} textAnchor="middle" className="node-label centre">
          {centre}
        </text>
      </svg>
      <figcaption className="legend">
        {(['family', 'ally', 'rival', 'nemesis'] as const).map((k) => (
          <span key={k}>
            <i style={{ background: colour[k] }} />
            {k === 'ally' ? 'Allies' : k === 'family' ? 'Family' : k === 'rival' ? 'Grudges' : 'Nemeses'}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** A horizontal timeline of dated marks (divergences, milestones) across a span of years. */
export function Timeline({ from, to, marks }: { from: number; to: number; marks: readonly { year: number; label: string; tone: ChartTone }[] }) {
  const span = Math.max(1, to - from);
  return (
    <div className="timeline" role="list">
      <div className="timeline-axis">
        <span>{from}</span>
        <span>{to}</span>
      </div>
      <div className="timeline-track">
        {marks.map((m, i) => (
          <span key={`${m.year}-${i}`} role="listitem" className={`timeline-mark tone-${m.tone}`} style={{ left: `${Math.max(0, Math.min(100, ((m.year - from) / span) * 100))}%` }} title={`${m.year}: ${m.label}`} />
        ))}
      </div>
    </div>
  );
}
