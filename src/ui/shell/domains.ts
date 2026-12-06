/**
 * Midnight Command — the domain model behind the shell.
 *
 * Pure data and predicates only: which domains exist, which are unlocked in the current life, what live telemetry
 * each one shows in the workspace header, what deserves an alert badge, and which cards take over the stage as a
 * Priority Transmission. No React, no gameplay writes — so the gating can be tested without a DOM.
 */
import type { Card, GameState } from '../../engine/state';
import { formatMoney, type Money } from '../../engine/money';

export type DomainId = 'life' | 'crime' | 'business' | 'politics' | 'football' | 'royalty' | 'service' | 'law' | 'founder' | 'studio' | 'finance';
export type AccentId = 'cyan' | 'crimson' | 'gold' | 'astral' | 'emerald' | 'steel' | 'ivory' | 'electric' | 'rose' | 'violet' | 'amber';

export type TelemetryTone = 'neutral' | 'good' | 'bad' | 'warn';

export interface Telemetry {
  label: string;
  value: string;
  tone?: TelemetryTone;
  /** One-line explanation on hover. */
  note?: string;
}

export interface DomainDef {
  id: DomainId;
  label: string;
  /** Domain accent pill: cyan = intel/life, crimson = crime/heat, gold = business/wealth, astral = politics/royalty, emerald = football/health. */
  accent: AccentId;
  /** The workspace tab this domain opens. */
  tab: string;
  glyph: string;
  blurb: string;
  /** Contextual gate: Politics, Football and Royalty stay out of the bar and launcher until the life unlocks them. */
  visible(state: GameState): boolean;
  telemetry(state: GameState): Telemetry[];
  alerts(state: GameState): number;
  /** Extra words the Quick-Jump search should match. */
  keywords: string[];
}

const pct = (n: number) => `${Math.round(n)}%`;

function moneyLabel(m: Money | undefined, date: number): string {
  return m ? formatMoney(m, { date }) : '—';
}

/** Sum a mixed-currency pile in the first currency seen (an approximate, display-only total). */
function sumMoney(parts: (Money | undefined)[], date: number): string {
  const first = parts.find((p): p is Money => Boolean(p));
  if (!first) return '—';
  const total = parts.reduce((units, p) => units + (p && p.currency === first.currency ? p.units : 0n), 0n);
  return formatMoney({ ...first, units: total }, { date });
}

/** Hidden cash across every stash method, in the player's own currency. */
function stashLabel(s: GameState): string {
  const stash = s.lifestyle?.stash;
  if (!stash) return '—';
  const parts = Object.values(stash).filter((m) => m.currency === s.player.money.currency);
  return moneyLabel(parts.reduce((total, m) => ({ ...m, units: total.units + m.units }), { ...s.player.money, units: 0n }), s.day);
}

function syndicateCrew(s: GameState): number {
  return s.syndicate?.lieutenants.length ?? 0;
}

function businessExposure(s: GameState): number {
  const audits = (s.business?.companies ?? []).filter((c) => c.playerManaged).map((c) => c.auditHeat);
  const schemes = (s.schemes ?? []).filter((f) => f.status === 'running').map((f) => f.heat);
  return Math.max(0, ...audits, ...schemes, s.venture?.regulatoryHeat ?? 0, s.syndicate?.customsHeat ?? 0);
}

export const DOMAINS: readonly DomainDef[] = [
  {
    id: 'life',
    label: 'Life',
    accent: 'cyan',
    tab: 'people',
    glyph: '◈',
    blurb: 'People, love, school, home and the everyday pulse.',
    visible: () => true,
    telemetry: (s) => [
      { label: 'Wellbeing', value: pct((s.player.health + s.player.happiness) / 2), tone: s.player.health < 35 ? 'bad' : 'good', note: 'Health and happiness together' },
      { label: 'Stress', value: pct(s.player.stress), tone: s.player.stress >= 65 ? 'bad' : s.player.stress >= 40 ? 'warn' : 'good' },
      { label: 'Inner circle', value: String(Object.values(s.npcs).filter((n) => !n.deathDay && (n.relation || n.bond === 'friend' || n.bond === 'partner' || n.bond === 'spouse')).length), note: 'Living people who know you' },
    ],
    alerts: (s) => (s.inbox ?? []).filter((m) => !m.read).length,
    keywords: ['home', 'family', 'people', 'love', 'school', 'lifestyle', 'health', 'log', 'life'],
  },
  {
    id: 'crime',
    label: 'Crime',
    accent: 'crimson',
    tab: 'crime',
    glyph: '⌖',
    blurb: 'Scores, crew, supply and the heat that follows them.',
    // Crime is a standing domain (like Business); Politics, Football and Royalty are the contextual ones.
    visible: () => true,
    telemetry: (s) => {
      const heat = Math.max(s.player.paths.crime.heat, s.syndicate?.customsHeat ?? 0);
      return [
        { label: 'Heat', value: pct(heat), tone: heat >= 60 ? 'bad' : heat >= 30 ? 'warn' : 'good', note: 'Police and customs attention' },
        { label: 'Stash', value: stashLabel(s), note: 'Laundered and hidden cash' },
        { label: 'Syndicate', value: s.syndicate ? `${syndicateCrew(s)} crew` : 'none', tone: s.syndicate ? 'neutral' : 'warn', note: s.syndicate?.name ?? 'No organisation founded' },
      ];
    },
    alerts: (s) => (s.player.paths.crime.heat >= 50 ? 1 : 0) + (s.syndicate?.informants ?? 0) + (s.syndicate?.rivalWar ? 1 : 0),
    keywords: ['crime', 'heat', 'stash', 'syndicate', 'crew', 'fraud', 'prison', 'cases', 'launder'],
  },
  {
    id: 'business',
    label: 'Business',
    accent: 'gold',
    tab: 'business',
    glyph: '◆',
    blurb: 'Ventures, schemes, markets and the exposure that comes with them.',
    visible: () => true,
    telemetry: (s) => {
      const managed = (s.business?.companies ?? []).filter((c) => c.playerManaged && c.status === 'operating');
      const equity = s.venture?.active ? pct(s.venture.equityPct) : s.studio?.active ? pct(100 - s.studio.scandal / 4) : managed.length ? pct(managed[0]!.equityPct) : '—';
      const treasury = managed.reduce<Money | undefined>((best, c) => (!best || c.treasury.units > best.units ? c.treasury : best), undefined);
      return [
        { label: 'Cashflow', value: moneyLabel(treasury, s.day), tone: managed.length ? 'good' : 'neutral', note: 'Largest operating company treasury' },
        { label: 'Equity', value: equity, tone: 'neutral', note: 'Founder or held stake' },
        { label: 'Exposure', value: pct(businessExposure(s)), tone: businessExposure(s) >= 60 ? 'bad' : businessExposure(s) >= 30 ? 'warn' : 'good', note: 'Audit, SFO/SEC and scheme heat' },
      ];
    },
    alerts: (s) => (businessExposure(s) >= 50 ? 1 : 0) + (s.business?.companies.some((c) => c.status === 'distressed') ? 1 : 0),
    keywords: ['business', 'venture', 'company', 'market', 'fraud', 'sfo', 'sec', 'empire', 'tech', 'studio', 'film', 'music'],
  },
  {
    id: 'politics',
    label: 'Politics',
    accent: 'astral',
    tab: 'politics',
    glyph: '⚖',
    blurb: 'Campaigns, bills, cabinet and the defence of the realm.',
    visible: (s) => Boolean(s.politics?.campaign || s.politics?.office || s.politics?.regime || s.politics?.standing || (s.politics?.terms?.length ?? 0) > 0 || s.notable?.tracks?.politician?.active),
    telemetry: (s) => {
      const standing = s.politics?.standing;
      const forces = s.politics?.forces;
      return [
        { label: 'Approval', value: standing ? pct(standing.approval) : '—', tone: (standing?.approval ?? 50) < 35 ? 'bad' : 'good' },
        { label: 'Party', value: standing ? pct(standing.party) : '—', tone: (standing?.party ?? 50) < 30 ? 'bad' : 'neutral', note: 'Party grip and discipline' },
        { label: 'Military', value: forces ? pct(forces.readiness) : '—', tone: (forces?.readiness ?? 50) < 35 ? 'bad' : 'neutral', note: forces ? `Loyalty ${Math.round(forces.loyalty)}%` : 'No defence brief' },
      ];
    },
    alerts: (s) => {
      const bills = (s.politics?.bills ?? []).filter((b) => b.status === 'draft').length;
      return bills + ((s.politics?.standing?.scandal ?? 0) >= 40 ? 1 : 0) + (s.politics?.regime ? 1 : 0);
    },
    keywords: ['politics', 'bill', 'campaign', 'cabinet', 'whip', 'coup', 'office', 'election', 'defence'],
  },
  {
    id: 'football',
    label: 'Football',
    accent: 'emerald',
    tab: 'football',
    glyph: '◎',
    blurb: 'Training, form, the dressing room and matchday.',
    visible: (s) => Boolean(s.player.football || s.notable?.tracks?.footballer?.active),
    telemetry: (s) => {
      const f = s.player.football;
      if (!f) {
        const t = s.notable?.tracks?.footballer;
        if (!t) return [];
        return [
          { label: 'Form', value: pct(t.metrics.form ?? 0), tone: (t.metrics.form ?? 0) >= 60 ? 'good' : 'warn', note: 'Scout report' },
          { label: 'Fitness', value: pct(100 - t.load), tone: t.load >= 75 ? 'bad' : 'good' },
          { label: 'Club', value: pct(t.metrics.club ?? 0), tone: 'neutral', note: 'Standing at the club' },
        ];
      }
      return [
        { label: 'Form', value: pct(f.form), tone: f.form >= 60 ? 'good' : f.form < 35 ? 'bad' : 'warn' },
        { label: 'Fitness', value: pct(100 - f.fatigue), tone: 100 - f.fatigue < 45 || f.outDays > 0 ? 'bad' : 'good', note: f.outDays > 0 ? `Out ${f.outDays} days` : 'Fresh enough' },
        { label: 'Club', value: f.club, note: `Tier ${f.tier} · ${f.apps} apps · ${f.goals} goals` },
      ];
    },
    alerts: (s) => (s.player.football?.matchday ? 1 : 0) + (s.player.football?.outDays ? 1 : 0),
    keywords: ['football', 'club', 'matchday', 'form', 'fitness', 'training', 'transfer', 'scout'],
  },
  {
    id: 'royalty',
    label: 'Royalty',
    accent: 'astral',
    tab: 'crown',
    glyph: '♛',
    blurb: 'Succession, court, decrees and the crown chamber.',
    visible: (s) => Boolean(s.royalty?.active),
    telemetry: (s) => {
      const r = s.royalty;
      if (!r) return [];
      return [
        { label: 'Legitimacy', value: pct(r.legitimacy), tone: r.legitimacy < 40 ? 'bad' : 'good' },
        { label: 'Crown power', value: r.powers === 'ruling' ? 'Ruling' : 'Ceremonial', tone: r.powers === 'ruling' ? 'warn' : 'neutral', note: r.autocracy ? 'Parliament suspended' : `${r.title} · rank ${r.rank}` },
        { label: 'Approval', value: pct(r.publicApproval), tone: r.publicApproval < 40 ? 'bad' : 'good', note: `Republican pressure ${Math.round(r.republicanPressure)}%` },
      ];
    },
    alerts: (s) => (s.royalty?.scandals ?? 0) + ((s.royalty?.republicanPressure ?? 0) >= 60 ? 1 : 0),
    keywords: ['royal', 'crown', 'throne', 'succession', 'king', 'queen', 'palace', 'royalty'],
  },
  {
    id: 'service',
    label: 'Service',
    accent: 'steel',
    tab: 'service',
    glyph: '⌁',
    blurb: 'Rank, readiness, the ops board and the brass.',
    visible: (s) => Boolean(s.notable?.tracks?.service?.active),
    telemetry: (s) => {
      const t = s.notable?.tracks?.service;
      if (!t) return [];
      return [
        { label: 'Rank', value: ['Cadet', 'Lieutenant', 'Captain', 'Major', 'Colonel'][Math.min(4, t.tier)]!, note: 'Commission and branch ladder' },
        { label: 'Readiness', value: pct(t.metrics.readiness ?? 0), tone: (t.metrics.readiness ?? 0) < 45 ? 'bad' : 'good' },
        { label: 'Brass', value: pct(t.metrics.brass ?? 0), tone: (t.metrics.brass ?? 0) < 35 ? 'bad' : 'neutral' },
        { label: 'Op load', value: pct(t.load), tone: t.load >= 75 ? 'bad' : t.load >= 50 ? 'warn' : 'good' },
      ];
    },
    alerts: (s) => ((s.notable?.tracks?.service?.load ?? 0) >= 75 ? 1 : 0),
    keywords: ['service', 'military', 'army', 'navy', 'intelligence', 'rank', 'deployment', 'ops'],
  },
  {
    id: 'law',
    label: 'Law',
    accent: 'ivory',
    tab: 'law',
    glyph: '§',
    blurb: 'The docket, the evidence and the climb to the bench.',
    visible: (s) => Boolean(s.notable?.tracks?.lawyer?.active),
    telemetry: (s) => {
      const t = s.notable?.tracks?.lawyer;
      if (!t) return [];
      return [
        { label: 'Win rate', value: pct(t.metrics.winRate ?? 0), tone: (t.metrics.winRate ?? 0) >= 60 ? 'good' : (t.metrics.winRate ?? 0) < 45 ? 'bad' : 'warn' },
        { label: 'Prestige', value: pct(t.metrics.prestige ?? 0), tone: 'neutral' },
        { label: 'Fatigue', value: pct(t.metrics.fatigue ?? 0), tone: (t.metrics.fatigue ?? 0) >= 65 ? 'bad' : 'good' },
      ];
    },
    alerts: (s) => ((s.notable?.tracks?.lawyer?.metrics.fatigue ?? 0) >= 65 ? 1 : 0),
    keywords: ['law', 'lawyer', 'chambers', 'docket', 'case', 'court', 'judge', 'kc'],
  },
  {
    id: 'founder',
    label: 'Founder',
    accent: 'electric',
    tab: 'founder',
    glyph: '◇',
    blurb: 'Cap table, burn, runway and the next round.',
    visible: (s) => Boolean(s.notable?.tracks?.founder?.active),
    telemetry: (s) => {
      const t = s.notable?.tracks?.founder;
      if (!t) return [];
      return [
        { label: 'Valuation', value: `£${Math.round(t.metrics.valuation ?? 0)}M`, tone: 'neutral' },
        { label: 'Runway', value: `${Math.round(t.metrics.runway ?? 0)} mo`, tone: (t.metrics.runway ?? 0) <= 4 ? 'bad' : (t.metrics.runway ?? 0) <= 8 ? 'warn' : 'good' },
        { label: 'Equity', value: pct(t.metrics.equity ?? 0), tone: 'neutral' },
      ];
    },
    alerts: (s) => ((s.notable?.tracks?.founder?.metrics.runway ?? 99) <= 4 ? 1 : 0),
    keywords: ['founder', 'startup', 'venture', 'cap table', 'runway', 'funding', 'pitch', 'equity'],
  },
  {
    id: 'studio',
    label: 'Studio',
    accent: 'rose',
    tab: 'fame',
    glyph: '♪',
    blurb: 'Charts, masters, releases and the rollout.',
    visible: (s) => Boolean(s.notable?.tracks?.studio?.active),
    telemetry: (s) => {
      const t = s.notable?.tracks?.studio;
      if (!t) return [];
      return [
        { label: 'Chart', value: t.metrics.chart ? `#${Math.round(t.metrics.chart)}` : '—', tone: (t.metrics.chart ?? 99) <= 10 ? 'good' : 'neutral' },
        { label: 'Streams', value: `${Math.round(t.metrics.streams ?? 0)}M`, tone: 'neutral' },
        { label: 'Masters', value: pct(t.metrics.masters ?? 0), tone: (t.metrics.masters ?? 0) >= 50 ? 'good' : 'warn' },
      ];
    },
    alerts: () => 0,
    keywords: ['studio', 'music', 'film', 'label', 'album', 'tour', 'charts', 'release'],
  },
  {
    id: 'finance',
    label: 'Finance',
    accent: 'amber',
    tab: 'finance',
    glyph: '⌗',
    blurb: 'The desk, the deal and the compliance file.',
    visible: (s) => Boolean(s.notable?.tracks?.finance?.active),
    telemetry: (s) => {
      const t = s.notable?.tracks?.finance;
      if (!t) return [];
      return [
        { label: 'P&L', value: `£${Math.round(t.metrics.pnl ?? 0)}k`, tone: (t.metrics.pnl ?? 0) >= 0 ? 'good' : 'bad' },
        { label: 'Board', value: pct(t.metrics.board ?? 0), tone: 'neutral' },
        { label: 'Compliance', value: pct(t.metrics.compliance ?? 0), tone: (t.metrics.compliance ?? 0) >= 50 ? 'bad' : 'good' },
        { label: 'Stress', value: pct(t.metrics.stress ?? 0), tone: (t.metrics.stress ?? 0) >= 70 ? 'bad' : 'warn' },
      ];
    },
    alerts: (s) => ((s.notable?.tracks?.finance?.metrics.compliance ?? 0) >= 50 ? 1 : 0),
    keywords: ['finance', 'bank', 'trading', 'deal', 'm&a', 'compliance', 'board', 'quant'],
  },
] as const;

export function domainById(id: DomainId): DomainDef {
  const found = DOMAINS.find((d) => d.id === id);
  if (!found) throw new Error(`unknown domain ${id}`);
  return found;
}

/** The domains unlocked in this life, always in a stable order with Life first. */
export function visibleDomains(state: GameState): DomainDef[] {
  return DOMAINS.filter((d) => d.visible(state));
}

/** Which domain a drawer tab belongs to (used to keep the bar highlighted while browsing). */
export function domainForTab(tab: string, state?: GameState): DomainId {
  switch (tab) {
    case 'crime':
    case 'cases':
      return 'crime';
    case 'business':
    case 'empire':
    case 'property':
    case 'wealth':
      return 'business';
    case 'politics':
      return 'politics';
    case 'football':
      return 'football';
    case 'service':
      return state?.notable?.tracks?.service?.active ? 'service' : 'life';
    case 'law':
      return state?.notable?.tracks?.lawyer?.active ? 'law' : 'life';
    case 'founder':
      return state?.notable?.tracks?.founder?.active ? 'founder' : 'life';
    case 'fame':
      return state?.notable?.tracks?.studio?.active ? 'studio' : 'life';
    case 'finance':
      return state?.notable?.tracks?.finance?.active ? 'finance' : 'life';
    case 'crown':
      return 'royalty';
    default:
      return 'life';
  }
}

/** Alert counts per visible domain, for the bar's live badges. */
export function domainAlerts(state: GameState): Partial<Record<DomainId, number>> {
  const out: Partial<Record<DomainId, number>> = {};
  for (const d of visibleDomains(state)) {
    const n = d.alerts(state);
    if (n > 0) out[d.id] = n;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Quick-Jump commands

export interface QuickJumpItem {
  /** Drawer tab to open. */
  tab: string;
  label: string;
  group: DomainId;
  hint: string;
  keywords: string[];
}

const JUMP_HINTS: Record<string, string> = {
  people: 'Family, partner, friends and the people around you',
  log: 'The life so far, newest first',
  family: 'Love, the partner hub and the family plan',
  school: 'School, exams, university and football at school',
  career: 'Job, market, armed forces and receipts',
  fame: 'Public life, deals, works and the spotlight',
  crime: 'Scores, crew, supply, heat and the syndicate',
  business: 'Companies, schemes, markets and big plays',
  property: 'Homes, mortgages and letting',
  lifestyle: 'Nights out, travel, the stash and washing',
  politics: 'Campaigns, bills, cabinet and defence',
  football: 'Locker room, training and matchday',
  crown: 'Succession, court and the crown chamber',
  law: 'Chambers, cases, trial and the bench',
  empire: 'Tech, film & music, military intelligence',
  cases: 'Court cases and the justice ledger',
  world: 'Economy, cycles and the wider world',
  desk: 'Letters, bills and email',
  settings: 'Save, load, interrupts and quit',
  custody: 'Prison: the block, the yard and release',
};

/** Every destination the launcher can offer, for tabs currently shown. */
export function quickJumpItems(tabs: readonly string[], labels: Record<string, string>): QuickJumpItem[] {
  return tabs.map((tab) => {
    const group = domainForTab(tab);
    const label = labels[tab] ?? tab;
    return { tab, label, group, hint: JUMP_HINTS[tab] ?? '', keywords: [tab, label.toLowerCase(), ...(DOMAINS.find((d) => d.id === group)?.keywords ?? [])] };
  });
}

/** Case-insensitive search over label, hint and keywords. Empty query returns everything. */
export function filterQuickJump(items: readonly QuickJumpItem[], query: string): QuickJumpItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((i) => `${i.label} ${i.hint} ${i.keywords.join(' ')}`.toLowerCase().includes(q));
}

// ---------------------------------------------------------------------------------------------------------------------
// Hybrid decisions: Priority Transmission vs standard holographic modal

const CRISIS_CATEGORIES = new Set(['legal_prison', 'karma', 'nemesis', 'finance_shocks', 'wildcard_shock']);
const CRISIS_TEXT = /raid|dawn|sfo|sec |subpoena|indict|impeach|coup|betray|ambush|wiretap|leak|bust|scandal|hostile takeover|injury/i;

/**
 * A Priority Transmission takes over the whole stage: danger interrupts, once-in-a-life shocks and named crises.
 * Routine cards keep the standard centred holo modal.
 */
export function isPriorityTransmission(card: Card | undefined): boolean {
  if (!card || card.outcome) return false;
  if (card.interrupt === 'danger' || card.wildcard) return true;
  return CRISIS_CATEGORIES.has(card.category) || CRISIS_TEXT.test(card.eventId) || CRISIS_TEXT.test(card.title);
}

/** A short reason line for the transmission's header. */
export function transmissionReason(card: Card): string {
  if (card.wildcard) return 'Once in a life';
  if (card.interrupt === 'danger') return 'Danger';
  if (card.category === 'crime' || card.category === 'legal_prison') return 'Underworld / legal';
  if (card.category === 'karma' || card.category === 'nemesis') return 'Someone from your past';
  if (card.category === 'finance_shocks') return 'Market shock';
  return 'Urgent';
}
