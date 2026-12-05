/**
 * Small shared building blocks for the side drawer and dashboards: metric pills, grouped cards, action buttons with
 * a hint or a lock reason, labelled fields and eligibility notices. Presentation only — no game rules live here.
 */
import { tagTone } from '../engine/earlyLife';
import { useState, type ReactNode } from 'react';
import type { Game } from '../engine/game';
import { formatMoney, type Money } from '../engine/money';

export type Tone = 'neutral' | 'good' | 'bad' | 'warn' | 'accent';

/** A compact label/value badge (cash, heat, reputation, status…). */
export function Pill({ label, value, tone = 'neutral', title }: { label?: string; value: ReactNode; tone?: Tone; title?: string }) {
  return (
    <span className={`pill pill-${tone}`} title={title}>
      {label && <span className="pill-label">{label}</span>}
      <span className="pill-value">{value}</span>
    </span>
  );
}

export function Pills({ children }: { children: ReactNode }) {
  return <div className="pills">{children}</div>;
}

/** The heading block at the top of a drawer tab. */
export function PanelHead({ title, kicker, children }: { title: string; kicker?: string; children?: ReactNode }) {
  return (
    <header className="panel-head">
      {kicker && <p className="panel-kicker">{kicker}</p>}
      <h2>{title}</h2>
      {children}
    </header>
  );
}

/**
 * A titled card. `collapsible` makes it a <details> (keyboard and gamepad friendly), closed unless `open`.
 */
export function Group({ title, meta, children, collapsible, open, tone, className }: { title: ReactNode; meta?: ReactNode; children: ReactNode; collapsible?: boolean; open?: boolean; tone?: 'active' | 'locked'; className?: string }) {
  const cls = `group${tone ? ` group-${tone}` : ''}${className ? ` ${className}` : ''}`;
  if (collapsible) {
    return (
      <details className={cls} open={open}>
        <summary data-nav className="group-head">
          <span className="group-title">{title}</span>
          {meta && <span className="group-meta">{meta}</span>}
        </summary>
        <div className="group-body">{children}</div>
      </details>
    );
  }
  return (
    <section className={cls}>
      <div className="group-head">
        <span className="group-title">{title}</span>
        {meta && <span className="group-meta">{meta}</span>}
      </div>
      <div className="group-body">{children}</div>
    </section>
  );
}

/**
 * A full-width action: bold label, a one-line hint (clamped; the full text shows on hover/focus), and when it is
 * unavailable the reason replaces the hint so locked options never look open.
 */
export function Action({ label, hint, reason, onClick, primary, tag, submit, tags }: { label: ReactNode; hint?: string; reason?: string; onClick?: () => void; primary?: boolean; tag?: ReactNode; submit?: boolean; tags?: string[] }) {
  const locked = Boolean(reason);
  return (
    <button data-nav type={submit ? 'submit' : 'button'} className={`act${primary ? ' act-primary' : ''}${locked ? ' act-locked' : ''}`} disabled={locked} title={reason ?? hint} onClick={onClick}>
      <span className="act-top">
        <strong>{label}</strong>
        {tag && <span className="act-tag">{tag}</span>}
      </span>
      {(reason ?? hint) && <span className="act-hint">{locked && <span className="lock-ico" aria-hidden />}{locked ? reason : hint}</span>}
      {!locked && tags && tags.length > 0 && <OutcomeTags tags={tags} />}
    </button>
  );
}

/** Outcome tags tied to real mechanics: gains in green, costs in red, plain facts in grey. */
export function OutcomeTags({ tags }: { tags: readonly string[] }) {
  return (
    <span className="outcome-tags">
      {tags.map((t) => (
        <span key={t} className={`otag otag-${tagTone(t)}`}>{t}</span>
      ))}
    </span>
  );
}

/** A row of small secondary buttons. */
export function ButtonRow({ children }: { children: ReactNode }) {
  return <div className="btn-row">{children}</div>;
}

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`field${wide ? ' field-wide' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

/** A clear "not yet" notice: why the whole section is closed and when it opens. */
export function LockNote({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="lock-note" role="note">
      <strong><span className="lock-ico" aria-hidden />{title}</strong>
      <p>{children}</p>
    </div>
  );
}

/** Label/value pairs in two columns. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="facts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A 0–100 meter with a label and a number. */
export function Meter({ label, value, tone = 'good', word }: { label: string; value: number; tone?: 'good' | 'bad' | 'accent'; word?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="meter">
      <span className="meter-label">{label}</span>
      <div className="track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)}>
        <div className={`fill ${tone}`} style={{ width: `${v}%` }} />
      </div>
      <span className="meter-value">{word ?? Math.round(v)}</span>
    </div>
  );
}

/** Long text shown as two lines with a "More" toggle. */
export function Clamp({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (text.length < 140) return <p className="clamp-text">{text}</p>;
  return (
    <p className={`clamp-text${open ? ' open' : ''}`}>
      {text}{' '}
      <button type="button" data-nav className="link more" onClick={() => setOpen((v) => !v)}>
        {open ? 'Less' : 'More'}
      </button>
    </p>
  );
}

export const cashOf = (game: Game, m: Money): string => formatMoney(m, { date: game.state.day });

/** "Needs £X" when the player can't cover a cost (compared in the player's currency). */
export function fundsReason(game: Game, cost: Money): string | undefined {
  const own = cost.currency === game.state.player.money.currency ? cost : game.sim.economy.convert(cost, game.state.player.money.currency, game.state.day);
  return game.state.player.money.units < own.units ? `Needs ${cashOf(game, own)} in cash` : undefined;
}

/** Adult-only sections (business, campaigning): the reason a child or teenager sees instead. */
export function adultReason(game: Game, minAge = 18, what = 'This'): string | undefined {
  if (game.age >= minAge) return undefined;
  return `${what} opens at ${minAge}. You are ${game.age}.`;
}

/** Life stage as a short badge word. */
export function stageWord(age: number): string {
  if (age <= 4) return 'Infancy';
  if (age <= 11) return 'Childhood';
  if (age <= 17) return 'Teens';
  if (age <= 29) return 'Young adult';
  if (age <= 64) return 'Adulthood';
  return 'Later life';
}
