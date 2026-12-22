/**
 * Midnight Command shell: the ambient frame around every workspace.
 *
 * - Starfield: a subtle, CSS-only void behind the app.
 * - DomainBar: the top switcher (Life / Crime / Business / Politics / Football / Royalty) with live alert badges.
 * - WorkspaceHeader: identity, age, cash/net worth, one two-button time bar and the active domain's telemetry.
 * - QuickJump: Space (or the button) opens a searchable command launcher for every unlocked workspace.
 * - PriorityTransmission: a full-stage takeover for urgent crises, with the standard card reduced to a holo modal.
 *
 * Presentation only — every action calls back into Play/Game.
 */
import { footballIsMain, footballJob, footballWage } from '../../systems/footballPay';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Game } from '../../engine/game';
import type { Card } from '../../engine/state';
import { add, currencySymbol, formatMoney, toMajor } from '../../engine/money';
import { estateValue } from '../../engine/annals';
import { careerById } from '../../data/careers';
import { weeklyWage } from '../../engine/sim';
import { stageWord } from '../kit';
import {
  domainAlerts,
  domainById,
  filterQuickJump,
  isPriorityTransmission,
  quickJumpItems,
  transmissionReason,
  visibleDomains,
  type DomainId,
} from './domains';

export function Starfield() {
  return (
    <div className="starfield" aria-hidden>
      <div className="starfield-nebula" />
      <div className="starfield-stars starfield-near" />
      <div className="starfield-stars starfield-far" />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Domain bar

export function DomainBar({
  game,
  activeDomain,
  labels,
  onDomain,
  onQuickJump,
}: {
  game: Game;
  activeDomain: DomainId;
  labels: Record<string, string>;
  onDomain: (domain: DomainId) => void;
  onQuickJump: () => void;
}) {
  const domains = visibleDomains(game.state);
  const alerts = domainAlerts(game.state);
  return (
    <header className="command-bar">
      <div className="brand">
        <span className="brand-mark" aria-hidden>◇</span>
        <span className="brand-name">LIFESPAN</span>
        <span className="brand-mode">MIDNIGHT COMMAND</span>
      </div>
      <nav className="domain-switch" aria-label="Domains">
        {domains.map((d) => {
          const n = alerts[d.id] ?? 0;
          return (
            <button
              key={d.id}
              data-nav
              type="button"
              className={`domain-pill tone-${d.accent}${activeDomain === d.id ? ' active' : ''}`}
              aria-pressed={activeDomain === d.id}
              title={d.blurb}
              onClick={() => onDomain(d.id)}
            >
              <span className="domain-glyph" aria-hidden>{d.glyph}</span>
              <span className="domain-name">{d.label}</span>
              {n > 0 && <span className="domain-badge" aria-label={`${n} alerts`}>{n > 99 ? '99+' : n}</span>}
            </button>
          );
        })}
      </nav>
      <button type="button" data-nav className="quickjump-trigger" onClick={onQuickJump} title="Quick-Jump (Space)">
        <span aria-hidden>⌕</span> Jump <kbd>Space</kbd>
      </button>
      <span className="sr-only">{Object.keys(labels).length} workspaces</span>
    </header>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Workspace header

export function WorkspaceHeader({
  game,
  domain,
  activeTab,
  labels,
  onAdvanceMonth,
  onAdvanceNext,
  onQuickJump,
  blocked,
}: {
  game: Game;
  domain: DomainId;
  activeTab: string;
  labels: Record<string, string>;
  onAdvanceMonth: () => void;
  onAdvanceNext: () => void;
  onQuickJump: () => void;
  /** A choice card is waiting: time cannot move until it is answered. */
  blocked?: boolean;
}) {
  const s = game.state;
  const def = domainById(domain);
  const estate = toMajor(estateValue(s), s.day);
  const currency = currencySymbol(s.player.money.currency, s.day);
  const netWorth = estate >= 1e6 ? `${currency}${(estate / 1e6).toFixed(2)}m` : estate >= 1e4 ? `${currency}${Math.round(estate / 1e3)}k` : `${currency}${Math.round(estate).toLocaleString('en-GB')}`;
  const fame = s.player.paths.fame;
  const liveDeals = (fame.contracts ?? []).filter((deal) => deal.until >= s.day).length + (fame.merchUntil && fame.merchUntil >= s.day ? 1 : 0);
  const telemetry = activeTab === 'fame' ? [
    { label: 'Audience', value: `${Math.round(fame.fanbase ?? 0)}%` },
    { label: 'Love / heat', value: `${Math.round(fame.love ?? 50)} / ${Math.round(fame.heat)}%` },
    { label: 'Brand / deals', value: `${(fame.brandImage ?? 'clean').replace('_', ' ')} · ${liveDeals}` },
  ] : activeTab === 'law' ? [
    { label: 'Cases won', value: `${s.law?.wins ?? 0} / ${(s.law?.wins ?? 0) + (s.law?.losses ?? 0)}` },
    { label: 'Chambers', value: s.law?.firm ?? 'No chambers' },
    { label: 'Standing', value: `${Math.round(s.law?.reputation ?? 0)}%` },
  ] : activeTab === 'empire' ? s.service?.active ? [
    { label: 'Branch / rank', value: `${s.service.branch} · ${s.service.rank}` },
    { label: 'Unit readiness', value: `${Math.round(s.service.morale)}%` },
    { label: 'Operational load', value: `${Math.round(s.service.intel)}%` },
  ] : s.venture?.status === 'operating' ? [
    { label: 'Company stage', value: s.venture.stage.toUpperCase() },
    { label: 'Runway', value: `${Math.max(0, Math.round(s.venture.raisedWeeks + s.venture.valuationWeeks - s.venture.mrrWeeks))} weeks` },
    { label: 'Founder stake', value: `${Math.round(s.venture.equityPct)}%` },
  ] : [
    { label: 'Studio', value: s.studio?.active ? s.studio.name : 'No studio' },
    { label: 'Royalties', value: `${Math.round(s.studio?.royaltiesWeeks ?? 0)}w / week` },
    { label: 'Reputation', value: `${Math.round(s.studio?.reputation ?? 0)}%` },
  ] : activeTab === 'career' ? [
    { label: 'Current role', value: footballIsMain(s) ? footballJob(s)?.title ?? 'Footballer' : s.player.job ? careerById(s.player.job.careerId)?.titles[s.player.job.level] ?? s.player.job.careerId : 'Between jobs' },
    { label: 'Weekly pay', value: formatMoney(add(weeklyWage(game.sim), footballWage(s)), { date: s.day }) },
    { label: 'Stress', value: `${Math.round(s.player.stress)}%` },
  ] : def.telemetry(s);
  return (
    <section className={`workspace-header tone-${def.accent}`} aria-label="Workspace header">
      <div className="wh-identity">
        <p className="wh-kicker">{def.label} · {labels[activeTab] ?? activeTab}</p>
        <h1>{s.player.firstName} {s.player.surname}</h1>
        <p className="wh-meta">
          <span className="wh-age">{game.age}</span> · {stageWord(game.age)} · {s.player.neighbourhood}
        </p>
      </div>
      <dl className="wh-money">
        <div>
          <dt>Cash</dt>
          <dd>{formatMoney(s.player.money, { date: s.day })}</dd>
        </div>
        <div>
          <dt>Net worth</dt>
          <dd>{netWorth}</dd>
        </div>
      </dl>
      <dl className="wh-telemetry">
        {telemetry.map((t) => (
          <div key={t.label} className={`telemetry telemetry-${t.tone ?? 'neutral'}`} title={t.note}>
            <dt>{t.label}</dt>
            <dd>{t.value}</dd>
          </div>
        ))}
      </dl>
      <div className="wh-actions">
        <button
          type="button"
          data-nav
          data-autofocus
          className="advance-month"
          disabled={blocked}
          onClick={onAdvanceNext}
          title={blocked ? 'Answer the card in front of you first' : 'Skip to the next event'}
        >
          <span aria-hidden>▶</span> Next Event <kbd>Enter · A · RT</kbd>
        </button>
        <button type="button" data-nav className="advance-month" disabled={blocked} onClick={onAdvanceMonth} title="Advance one month">Advance Month</button>
        <button type="button" data-nav className="wh-jump" onClick={onQuickJump} title="Quick-Jump (Space)">⌕</button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Quick-Jump Command Launcher

export function QuickJump({
  open,
  tabs,
  labels,
  onClose,
  onGo,
}: {
  open: boolean;
  tabs: readonly string[];
  labels: Record<string, string>;
  onClose: () => void;
  onGo: (tab: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const items = useMemo(() => quickJumpItems(tabs, labels), [tabs, labels]);
  const shown = useMemo(() => filterQuickJump(items, query), [items, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setIndex(0);
    requestAnimationFrame(() => input.current?.focus());
  }, [open]);

  useEffect(() => setIndex(0), [query]);

  if (!open) return null;
  const choose = (tab: string) => {
    onGo(tab);
    onClose();
  };
  return (
    <div className="command-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="command-modal" role="dialog" aria-modal="true" aria-label="Quick-Jump Command Launcher" onClick={(e) => e.stopPropagation()}>
        <header className="command-modal-head">
          <p className="panel-kicker">Quick-Jump</p>
          <div className="command-search">
            <span aria-hidden>⌕</span>
            <input
              ref={input}
              value={query}
              placeholder="Search workspaces — crime, bills, partner, matchday…"
              aria-label="Search workspaces"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') { e.preventDefault(); onClose(); }
                if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(shown.length - 1, i + 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => Math.max(0, i - 1)); }
                if (e.key === 'Enter') { e.preventDefault(); const pick = shown[index]; if (pick) choose(pick.tab); }
              }}
            />
          </div>
        </header>
        <ul className="command-list" role="listbox" aria-label="Workspaces">
          {shown.map((item, i) => {
            const def = domainById(item.group);
            return (
              <li key={item.tab} role="option" aria-selected={i === index}>
                <button
                  type="button"
                  className={`command-item tone-${def.accent}${i === index ? ' selected' : ''}`}
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => choose(item.tab)}
                >
                  <span className="command-glyph" aria-hidden>{def.glyph}</span>
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.hint}</small>
                  </span>
                  <span className="command-domain">{def.label}</span>
                </button>
              </li>
            );
          })}
          {shown.length === 0 && <li className="command-empty">Nothing matches “{query}”.</li>}
        </ul>
        <footer className="command-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> move</span>
          <span><kbd>Enter</kbd> open</span>
          <span><kbd>Esc</kbd> close</span>
        </footer>
      </div>
    </div>
  );
}

/** Space opens the launcher outside text fields; Escape closes it (handled inside the modal). */
export function useQuickJumpHotkey(onOpen: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpen();
        return;
      }
      if (e.code !== 'Space' && e.key !== ' ') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      // Never steal Space from a control the player is about to press.
      if (el?.closest('button, a, summary, [role="button"], [role="tab"], [role="radio"]')) return;
      e.preventDefault();
      onOpen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpen, enabled]);
}

// ---------------------------------------------------------------------------------------------------------------------
// Priority Transmission

export function PriorityTransmission({
  card,
  playable,
  onChoose,
  onContinue,
}: {
  card: Card;
  playable: (choiceId: string) => boolean;
  onChoose: (choiceId: string) => void;
  onContinue: () => void;
}) {
  const priority = isPriorityTransmission(card);
  return (
    <article className={`transmission${priority ? ' transmission-priority' : ''}`} aria-live="assertive">
      <header className="transmission-head">
        <span className="transmission-pulse" aria-hidden />
        <div>
          <p className="transmission-kicker">Priority transmission · {transmissionReason(card)}</p>
          <h2>{card.title}</h2>
        </div>
        <span className="transmission-risk">Risk: high</span>
      </header>
      <p className="transmission-body">{card.body}</p>
      {card.outcome ? (
        <>
          <p className="transmission-outcome">{card.outcome.text}</p>
          <button type="button" data-nav className="primary" onClick={onContinue}>Continue</button>
        </>
      ) : card.choices.length > 0 ? (
        <div className="transmission-choices">
          {card.choices.map((c, i) => (
            <button type="button" data-nav key={c.id} disabled={c.disabled} onClick={() => onChoose(c.id)} className="transmission-choice">
              <span className="key">{i + 1}</span>
              <span>
                <strong>{c.label}</strong>
                {c.hint && <small>{c.hint}</small>}
                {playable(c.id) && <span className="choice-tag" title="Opens a short game to decide the outcome">You play this</span>}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <button type="button" data-nav className="primary" onClick={onContinue}>Acknowledge</button>
      )}
    </article>
  );
}

/** Shared empty state for a domain whose workspace exists but has nothing to show yet. */
export function DomainEmpty({ children }: { children: ReactNode }) {
  return <div className="domain-empty">{children}</div>;
}
