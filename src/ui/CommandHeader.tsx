import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDate } from '../engine/calendar';
import type { AdvanceMode, Game } from '../engine/game';
import { estateValue } from '../engine/annals';
import { formatMoney } from '../engine/money';
import type { DrawerTab } from '../engine/earlyLife';
import { domainLabel } from './workspace';

export type WorkspaceTab = DrawerTab | 'football' | 'custody' | 'later';

const CORE_DOMAINS: DrawerTab[] = ['people', 'career', 'business', 'crime', 'family', 'lifestyle', 'cases', 'property'];

function alertCount(game: Game, tab: WorkspaceTab): number {
  const s = game.state;
  if (tab === 'crime') return s.player.paths.crime.heat >= 60 ? 1 : 0;
  if (tab === 'politics') return (s.politics?.bills ?? []).filter((bill) => bill.status === 'draft').length;
  if (tab === 'business') return (s.business?.companies ?? []).filter((company) => company.status === 'distressed').length;
  if (tab === 'cases') return (s.justiceLedger ?? []).filter((file) => file.status === 'charged').length;
  if (tab === 'desk') return s.inbox.filter((letter) => !letter.read).length;
  return 0;
}
function telemetry(game: Game, tab: WorkspaceTab): { label: string; value: string; tone?: string }[] {
  const s = game.state;
  const p = s.player;
  if (tab === 'politics') return [
    { label: 'Approval', value: `${Math.round(s.politics?.standing?.approval ?? 0)}%` },
    { label: 'Party grip', value: `${Math.round(s.politics?.standing?.party ?? 0)}%` },
    { label: 'Military loyalty', value: `${Math.round(s.politics?.forces?.loyalty ?? 0)}%` },
  ];
  if (tab === 'crime') return [
    { label: 'Heat', value: `${Math.round(p.paths.crime.heat)}%`, tone: p.paths.crime.heat >= 60 ? 'danger' : '' },
    { label: 'Dirty stash', value: formatMoney(p.paths.crime.stash ?? p.money, { date: s.day }) },
    { label: 'Syndicate', value: s.syndicate?.name ?? (p.paths.crime.active ? 'Crew active' : 'No crew') },
  ];
  if (tab === 'football') return [
    { label: 'Form', value: `${Math.round(p.football?.form ?? 0)}%` },
    { label: 'Fitness', value: `${100 - Math.round(p.football?.fatigue ?? 0)}%` },
    { label: 'Club', value: p.football?.club ?? 'No club' },
  ];
  if (tab === 'crown') return [
    { label: 'Legitimacy', value: `${Math.round(s.royalty?.legitimacy ?? 0)}%` },
    { label: 'Public favour', value: `${Math.round(s.royalty?.publicApproval ?? 0)}%` },
    { label: 'Power', value: s.royalty?.powers === 'ruling' ? 'Direct rule' : 'Ceremonial' },
  ];
  if (tab === 'business') return [
    { label: 'Businesses', value: `${s.business?.companies.filter((company) => company.status !== 'exited').length ?? 0}` },
    { label: 'Equity', value: formatMoney(estateValue(s), { date: s.day }) },
    { label: 'Audit heat', value: `${Math.max(0, ...((s.business?.companies ?? []).map((company) => company.auditHeat)))}%` },
  ];
  return [
    { label: 'Health', value: `${Math.round(p.health)}%` },
    { label: 'Stress', value: `${Math.round(p.stress)}%`, tone: p.stress >= 65 ? 'danger' : '' },
    { label: 'Wellbeing', value: `${Math.round((p.health + p.happiness) / 2)}%` },
  ];
}

export function CommandHeader({
  game, activeTab, tabs, onTab, onAdvance, onOpenLauncher,
}: {
  game: Game;
  activeTab: WorkspaceTab;
  tabs: WorkspaceTab[];
  onTab: (tab: WorkspaceTab) => void;
  onAdvance: (mode: AdvanceMode) => void;
  onOpenLauncher: () => void;
}) {
  const s = game.state;
  const domainTabs = useMemo(() => [
    ...CORE_DOMAINS.filter((tab) => tabs.includes(tab)),
    ...(['politics', 'football', 'crown'] as const).filter((tab) => tabs.includes(tab)),
  ], [tabs]);
  const stats = telemetry(game, activeTab);
  const monthBlocked = Boolean(game.currentCard) || s.ended;
  return <header className="command-header">
    <div className="command-topline">
      <div className="command-identity">
        <span className="command-date">LIFESPAN <i /> {formatDate(s.day, s.region)}</span>
        <strong>{s.player.firstName} {s.player.surname} <small>· age {game.age}</small></strong>
        <span className="command-money"><b>Cash</b> {formatMoney(s.player.money, { date: s.day })} <i /> <b>Net worth</b> {formatMoney(estateValue(s), { date: s.day })}</span>
      </div>
      <div className="command-actions">
        <button data-nav className="command-advance" disabled={monthBlocked} onClick={() => onAdvance('month')}>
          <span>Advance month</span><kbd>→</kbd>
        </button>
        <button data-nav className="command-launch" onClick={onOpenLauncher}><kbd>Space</kbd><span>Quick jump</span></button>
      </div>
    </div>
    <div className="command-lower">
      <nav className="command-domains" aria-label="Life domains">
        {domainTabs.map((tab) => {
          const count = alertCount(game, tab);
          return <button data-nav key={tab} aria-current={activeTab === tab ? 'page' : undefined} className={activeTab === tab ? 'active' : ''} onClick={() => onTab(tab)}>
            {domainLabel(tab)}{count > 0 && <span className={`domain-alert ${tab === 'crime' ? 'alert-red' : tab === 'politics' ? 'alert-purple' : 'alert-gold'}`}>{count > 9 ? '9+' : count}</span>}
          </button>;
        })}
      </nav>
      <div className="command-telemetry" aria-label={`${domainLabel(activeTab)} live status`}>
        {stats.map((stat) => <span key={stat.label} className={stat.tone ?? ''}><small>{stat.label}</small><b>{stat.value}</b></span>)}
      </div>
    </div>
  </header>;
}

export function CommandLauncher({ game, open, tabs, onClose, onTab }: {
  game: Game;
  open: boolean;
  tabs: WorkspaceTab[];
  onClose: () => void;
  onTab: (tab: WorkspaceTab) => void;
}) {
  const [search, setSearch] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) {
      setSearch('');
      requestAnimationFrame(() => input.current?.focus());
    }
  }, [open]);
  if (!open) return null;
  const matches = tabs.filter((tab) => domainLabel(tab).toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="command-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="command-launcher" role="dialog" aria-modal="true" aria-labelledby="command-title">
      <header><div><p className="eyebrow">Jump to a workspace</p><h2 id="command-title">Command launcher</h2></div><button data-nav onClick={onClose} aria-label="Close command launcher">Close <kbd>Esc</kbd></button></header>
      <label className="sr-only" htmlFor="command-search">Search workspaces</label>
      <input ref={input} id="command-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search life, crime, business…" />
      <div className="command-results">
        {matches.map((tab) => {
          const count = alertCount(game, tab);
          return <button data-nav key={tab} onClick={() => onTab(tab)}><span>{domainLabel(tab)}</span>{count > 0 ? <b className={`domain-alert ${tab === 'crime' ? 'alert-red' : tab === 'politics' ? 'alert-purple' : 'alert-gold'}`}>{count > 9 ? '9+' : count}</b> : <kbd>↵</kbd>}</button>;
        })}
        {matches.length === 0 && <p className="meta">No workspace matches that search.</p>}
      </div>
      <p className="command-hint">Use arrows to move · Enter to open · Space to jump</p>
    </section>
  </div>;
}

