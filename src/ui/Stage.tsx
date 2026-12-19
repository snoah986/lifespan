/**
 * The command stage: the centre of the play screen between cards. A live street scene for the era and city, pulse
 * gauges, a dispatch ticker of headlines and consequences, the things waiting on the player, objectives and a rival
 * watch, and the time controls with the next milestone. Reads state only; every action routes to an existing engine
 * call (advance, a tab, a minigame) so nothing here changes the rules.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatDate, seasonOf, yearOfDay } from '../engine/calendar';
import type { Game } from '../engine/game';
import { estateValue } from '../engine/annals';
import { currencySymbol, toMajor } from '../engine/money';
import { isAlive } from '../engine/sim';
import { createRng } from '../engine/rng';
import { careerById } from '../data/careers';
import { PATH_IDS, PATH_LABELS, rankTitle, type PathId } from '../paths/types';
import type { StreetViewHandle } from '../contracts/render';
import { streetPropsFor, weatherFor } from './streetView';
import { Gauge, Sparkline } from './charts';
import { Pill, Pills, stageWord } from './kit';
import { dailyPulse } from '../systems/modernPulse';
import { cityName } from '../world/countries';

export type StageTab = 'people' | 'log' | 'school' | 'career' | 'business' | 'politics' | 'cases' | 'world' | 'desk' | 'settings';

// ---------------------------------------------------------------------------------------------------------------------
// Scene header: the PixiJS street view for the player's street, era and weather, with a styled fallback

export function SceneHeader({ game, compact }: { game: Game; compact?: boolean }) {
  const s = game.state;
  const p = s.player;
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<StreetViewHandle | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const props = useMemo(
    () =>
      streetPropsFor({
        seed: s.seed,
        day: s.day,
        socialClass: p.socialClass,
        neighbourhood: p.neighbourhood,
        happiness: p.happiness,
        health: p.health,
        city: s.city,
      }),
    // A new street only when the month, place or mood bracket changes: the renderer rebuilds static art on update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.seed, Math.floor(s.day / 30), p.neighbourhood, s.city, Math.round(p.happiness / 10), Math.round(p.health / 10)],
  );

  useEffect(() => {
    let live = true;
    const el = host.current;
    if (!el || typeof window === 'undefined') return;
    void import('../render/streetView')
      .then(({ default: renderer }) => {
        if (!live || !el) return;
        // A private stream: the scene's animation never touches a gameplay roll (AGENTS.md invariant 2).
        handle.current = renderer.mount(el, props, { rng: createRng(s.seed, 'stage_scene') });
      })
      .catch((error: unknown) => {
        console.warn('street view unavailable', error);
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      handle.current?.destroy();
      handle.current = undefined;
    };
    // Mount once per save; updates flow through update() below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.seed]);

  useEffect(() => {
    try {
      handle.current?.update(props);
    } catch (error) {
      console.warn('street view update failed', error);
    }
  }, [props]);

  const year = yearOfDay(s.day);
  const decade = `${Math.floor(year / 10) * 10}s`;
  const weather = weatherFor(s.seed, s.day);
  return (
    <header className={`scene ${compact ? 'scene-compact' : ''} era-${decade} city-${s.city}`}>
      <div className="scene-canvas" ref={host} aria-hidden />
      {failed && <div className="scene-fallback" aria-hidden />}
      <div className="scene-shade" aria-hidden />
      <div className="scene-caption">
        <p className="scene-kicker">
          {cityName(s.city)} · {p.neighbourhood} · {decade}
        </p>
        <p className="scene-date">
          {formatDate(s.day, s.region)} · {seasonOf(s.day)}, {weather}
        </p>
      </div>
    </header>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Pulse: momentum, wealth trend, standing, heat, wellbeing

export function PulseStrip({ game }: { game: Game }) {
  const s = game.state;
  const p = s.player;
  const annals = s.annals ?? [];
  const estate = toMajor(estateValue(s), s.day);
  const prior = annals.length ? toMajor(annals.at(-1)!.estate, s.day) : undefined;
  const wealthDelta = prior === undefined ? 0 : Math.sign(Math.round(estate - prior));
  const fame = p.paths.fame;
  const fameOn = fame.active || (fame.works?.length ?? 0) > 0;
  const momentum = p.job ? p.job.performance * 100 : p.schooling && p.education.stage !== 'finished' ? p.schooling.grades : activePathStanding(game);
  const heat = Math.max(p.paths.crime.heat, fameOn ? fame.heat : 0, p.paths.intelligence.active ? p.paths.intelligence.heat : 0);
  const living = Object.values(s.npcs).filter(isAlive);
  const circle = living.filter((n) => n.relation || n.bond === 'friend' || n.bond === 'partner' || n.bond === 'spouse');
  const warmth = circle.length ? circle.reduce((t, n) => t + n.relationship, 0) / circle.length : 0;
  const standing = fameOn ? fame.reputation ?? 50 : 50 + warmth / 2;
  const wealthTrail = [...annals.slice(-12).map((a) => toMajor(a.estate, s.day)), estate];
  return (
    <section className="pulse" aria-label="Pulse">
      <Gauge label={p.job ? 'Momentum' : p.schooling && p.education.stage !== 'finished' ? 'Schoolwork' : 'Momentum'} value={momentum} tone="accent" />
      <Gauge label={fameOn ? 'Public standing' : 'Standing with your people'} value={standing} tone={standing >= 55 ? 'good' : standing < 35 ? 'bad' : 'info'} />
      <Gauge label="Heat" value={heat} tone={heat >= 60 ? 'bad' : heat >= 30 ? 'warn' : 'good'} word={heatWord(heat)} />
      <Gauge label="Wellbeing" value={(p.health + p.happiness) / 2 - p.stress / 4} tone="good" />
      <div className="pulse-wealth" title="Estate value over the last twelve birthdays">
        <span>Estate</span>
        <strong>
          {money(game, estate)}
          {wealthDelta !== 0 && <em className={wealthDelta > 0 ? 'up' : 'down'}>{wealthDelta > 0 ? '▲' : '▼'}</em>}
        </strong>
        <Sparkline values={wealthTrail} tone={wealthDelta < 0 ? 'bad' : 'good'} label="Estate trend" />
      </div>
    </section>
  );
}

function heatWord(h: number): string {
  if (h >= 75) return 'Blazing';
  if (h >= 50) return 'Hot';
  if (h >= 25) return 'Warm';
  if (h >= 8) return 'Noticed';
  return 'Cold';
}

function activePathStanding(game: Game): number {
  const paths = game.state.player.paths;
  const active = PATH_IDS.filter((id) => paths[id].active);
  return active.length ? Math.max(...active.map((id) => paths[id].standing)) : game.state.player.happiness;
}

function money(game: Game, major: number): string {
  const sym = currencySymbol(game.state.player.money.currency, game.state.day);
  const a = Math.abs(major);
  const sign = major < 0 ? '−' : '';
  if (a >= 1e6) return `${sign}${sym}${(a / 1e6).toFixed(2)}m`;
  if (a >= 1e4) return `${sign}${sym}${Math.round(a / 1e3)}k`;
  return `${sign}${sym}${Math.round(a).toLocaleString('en-GB')}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Dispatch ticker: consequences, headlines and the life's big moments, newest first

interface Dispatch {
  day: number;
  tag: string;
  text: string;
  tone: 'accent' | 'bad' | 'good' | 'info';
}

export function Ticker({ game }: { game: Game }) {
  const s = game.state;
  // The day's #DAILY_PULSE line: deterministic per save+day and isolated from every gameplay stream.
  const pulse = dailyPulse(game.sim);
  const items: Dispatch[] = [
    { day: s.day, tag: 'daily pulse', text: pulse.text, tone: (pulse.tone === 'neutral' ? 'accent' : pulse.tone) as Dispatch['tone'] },
    ...(s.ripples ?? []).slice(-8).map((r) => ({ day: r.day, tag: r.from, text: r.title, tone: (r.from === 'justice' ? 'bad' : r.from === 'politics' ? 'info' : 'accent') as Dispatch['tone'] })),
    ...(s.headlines ?? []).slice(-6).map((h) => ({ day: h.day, tag: h.kind === 'divergence' ? 'history bends' : 'what might have been', text: h.title, tone: 'info' as const })),
    ...s.log
      .slice(-80)
      .filter((l) => l.significance >= 3 && !l.eventId?.startsWith('ripple_'))
      .slice(-8)
      .map((l) => ({ day: l.day, tag: l.kind === 'history' ? 'the news' : `age ${l.age}`, text: l.title, tone: (l.kind === 'history' ? 'info' : 'good') as Dispatch['tone'] })),
  ]
    .sort((a, b) => b.day - a.day)
    .filter((d, i, all) => all.findIndex((x) => x.text === d.text) === i)
    .slice(0, 12);
  if (items.length === 0) return null;
  const run = (prefix: string) =>
    items.map((d, i) => (
      <span key={`${prefix}${i}`} className={`tick tick-${d.tone}`}>
        <b>{d.tag}</b>
        {d.text}
      </span>
    ));
  return (
    <section className="ticker" aria-label="Dispatches">
      <span className="ticker-label">Dispatch</span>
      <div className="ticker-window">
        <div className="ticker-track" style={{ animationDuration: `${Math.max(30, items.length * 7)}s` }}>
          {run('a')}
          <span aria-hidden>{run('b')}</span>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Waiting on you: urgent matters across every pillar, each a jump to the tab that handles it

interface Waiting {
  id: string;
  urgency: 'high' | 'medium' | 'low';
  pillar: string;
  text: string;
  tab: StageTab;
}

export function waitingOn(game: Game): Waiting[] {
  const s = game.state;
  const p = s.player;
  const out: Waiting[] = [];
  for (const c of s.justiceLedger ?? []) {
    if (c.status !== 'charged' && c.status !== 'investigating') continue;
    const mine = c.perpetratorIds.includes(p.id);
    out.push({ id: `case-${c.caseId}`, urgency: mine && c.status === 'charged' ? 'high' : 'medium', pillar: 'Justice', text: mine ? `You face a ${c.crimeType.replace(/_/g, ' ')} charge` : `${c.crimeType.replace(/_/g, ' ')} case is open`, tab: 'cases' });
  }
  const camp = s.politics?.campaign;
  if (camp && !game.bridgeUnavailable({ kind: 'debate' })) out.push({ id: 'debate', urgency: 'high', pillar: 'Politics', text: `Debate night in ${camp.district} · support ${Math.round(camp.support)}%`, tab: 'politics' });
  const drafts = (s.politics?.bills ?? []).filter((b) => b.status === 'draft');
  if (drafts.length) out.push({ id: 'bills', urgency: 'medium', pillar: 'Politics', text: `${drafts.length} bill${drafts.length > 1 ? 's' : ''} waiting for a whip count`, tab: 'politics' });
  for (const c of s.business?.companies ?? []) {
    if (c.status === 'exited') continue;
    if (c.status === 'distressed' || (c.debt.units > 0n && c.debt.units > c.valuation.units)) out.push({ id: `co-${c.id}`, urgency: 'high', pillar: 'Business', text: `${c.name} is in trouble`, tab: 'business' });
    else if (c.auditHeat >= 70) out.push({ id: `audit-${c.id}`, urgency: 'medium', pillar: 'Business', text: `Auditors are circling ${c.name}`, tab: 'business' });
  }
  if (p.paths.crime.heat >= 60) out.push({ id: 'heat', urgency: 'high', pillar: 'Crime', text: 'Police heat is high: lie low or lose everything', tab: 'career' });
  if (p.paths.fame.heat >= 60 && (p.paths.fame.active || p.paths.fame.works?.length)) out.push({ id: 'press', urgency: 'medium', pillar: 'Fame', text: 'The press are camped outside', tab: 'career' });
  const pathMoves = game.pathActions().filter((a) => a.available && p.paths[a.path].active);
  if (pathMoves.length) out.push({ id: 'paths', urgency: 'medium', pillar: PATH_LABELS[pathMoves[0]!.path].name, text: `${pathMoves.length} move${pathMoves.length > 1 ? 's' : ''} open this month`, tab: 'career' });
  const uni = game.universityApplications();
  if (uni && (uni.open || uni.offers.length)) out.push({ id: 'uni', urgency: 'high', pillar: 'School', text: uni.used === 0 ? `${uni.scheme}: choose up to ${uni.max} courses` : `${uni.used} application${uni.used > 1 ? 's' : ''} sent · ${uni.offers.length} offer${uni.offers.length === 1 ? '' : 's'}`, tab: 'school' });
  const school = p.schooling && p.education.stage !== 'finished' ? game.schoolActions().filter((a) => a.available).length : 0;
  if (school) out.push({ id: 'school', urgency: 'medium', pillar: 'School', text: `${school} thing${school > 1 ? 's' : ''} to do this term`, tab: 'school' });
  const unread = s.inbox.filter((i) => !i.read).length;
  if (unread) out.push({ id: 'desk', urgency: 'low', pillar: 'Desk', text: `${unread > 99 ? '99+' : unread} unread letter${unread > 1 ? 's' : ''}`, tab: 'desk' });
  const order = { high: 0, medium: 1, low: 2 } as const;
  return out.sort((a, b) => order[a.urgency] - order[b.urgency]);
}

export function WaitingOn({ items, onTab }: { items: Waiting[]; onTab: (t: StageTab) => void }) {
  return (
    <section className="stage-box waiting" aria-label="Waiting on you">
      <h3>
        Waiting on you <span className="count">{items.length}</span>
      </h3>
      {items.length === 0 ? (
        <p className="meta">Nothing pressing. A quiet stretch — or the calm before something.</p>
      ) : (
        <ul>
          {items.slice(0, 6).map((w) => (
            <li key={w.id}>
              <button data-nav type="button" className={`wait wait-${w.urgency}`} onClick={() => onTab(w.tab)}>
                <span className="wait-pillar">{w.pillar}</span>
                <span className="wait-text">{w.text}</span>
                <span className="wait-go" aria-hidden>
                  →
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Objectives and rival watch

interface Objective {
  id: string;
  label: string;
  detail: string;
  progress: number;
}

function objectives(game: Game): Objective[] {
  const s = game.state;
  const p = s.player;
  const out: Objective[] = [];
  const job = p.job;
  const career = job && careerById(job.careerId);
  if (job && career && job.level < 2) out.push({ id: 'promotion', label: `Make ${career.titles[job.level + 1]}`, detail: 'Performance reviewed each year', progress: job.performance * 100 });
  for (const id of PATH_IDS as readonly PathId[]) {
    const path = p.paths[id];
    if (!path.active) continue;
    const next = { ...path, rank: path.rank + 1 };
    const title = rankTitle(id, next, s.region);
    if (title) out.push({ id: `path-${id}`, label: `${PATH_LABELS[id].name}: ${title}`, detail: PATH_LABELS[id].standing, progress: path.standing });
  }
  const camp = s.politics?.campaign;
  if (camp) out.push({ id: 'seat', label: `Win ${camp.district}`, detail: `${camp.office} · a majority needs 50%`, progress: Math.min(100, camp.support * 2) });
  if (p.schooling && p.education.stage !== 'finished' && p.education.stage !== 'none') out.push({ id: 'grades', label: 'Top of the class', detail: 'Grades this year', progress: p.schooling.grades });
  const estate = toMajor(estateValue(s), s.day);
  if (game.age >= 16) {
    const mark = [1e3, 1e4, 1e5, 1e6, 1e7, 1e8].find((m) => estate < m);
    if (mark) out.push({ id: 'wealth', label: `Worth ${money(game, mark)}`, detail: `Estate ${money(game, estate)}`, progress: Math.max(0, (estate / mark) * 100) });
  }
  const housing = p.assets?.housing;
  if (housing?.tenure === 'mortgaged' && housing.homeValue.units > 0n) {
    const owned = 1 - Number(housing.mortgageBalance.units) / Number(housing.homeValue.units);
    out.push({ id: 'home', label: 'Own your home outright', detail: `${housing.yearsLeft} years left on the mortgage`, progress: owned * 100 });
  }
  return out.slice(0, 4);
}

export function ObjectivesBox({ game }: { game: Game }) {
  const list = objectives(game);
  return (
    <section className="stage-box objectives" aria-label="Objectives">
      <h3>Objectives</h3>
      {list.length === 0 ? (
        <p className="meta">Grow up first. The ambitions come later.</p>
      ) : (
        list.map((o) => <Gauge key={o.id} label={o.label} value={o.progress} tone={o.progress >= 75 ? 'good' : 'accent'} word={<small>{o.detail}</small>} />)
      )}
    </section>
  );
}

export function RivalWatch({ game }: { game: Game }) {
  const s = game.state;
  const rivals = Object.values(s.npcs)
    .filter((n) => isAlive(n) && (n.nemesis || n.grudge >= 25))
    .sort((a, b) => Number(b.nemesis) - Number(a.nemesis) || b.grudge - a.grudge)
    .slice(0, 3);
  return (
    <section className="stage-box rivals" aria-label="Rival watch">
      <h3>Rival watch</h3>
      {rivals.length === 0 ? (
        <p className="meta">No one is keeping score against you. That you know of.</p>
      ) : (
        rivals.map((n) => (
          <Gauge
            key={n.id}
            label={`${n.firstName} ${n.surname}${n.nemesis ? ' · nemesis' : ''}`}
            value={n.grudge}
            tone={n.nemesis ? 'bad' : 'warn'}
            word={<small>{n.lastReappeared ? `last seen ${yearOfDay(n.lastReappeared)}` : n.occupation ?? 'grudge'}</small>}
          />
        ))
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Milestones: the next turning point, so time feels like it is going somewhere

const MILESTONES: [number, string][] = [
  [5, 'starts school'],
  [11, 'moves up to secondary school'],
  [16, 'can leave school'],
  [18, 'comes of age'],
  [21, 'turns twenty-one'],
  [30, 'turns thirty'],
  [40, 'turns forty'],
  [50, 'turns fifty'],
  [65, 'reaches pension age'],
  [80, 'turns eighty'],
  [100, 'turns a hundred'],
];

export function nextMilestone(game: Game): { age: number; text: string; monthsAway: number; progress: number } | undefined {
  const age = game.age;
  const idx = MILESTONES.findIndex(([a]) => a > age);
  if (idx < 0) return undefined;
  const [target, text] = MILESTONES[idx]!;
  const from = idx > 0 ? MILESTONES[idx - 1]![0] : 0;
  const birth = game.state.player.birthDay;
  const targetDay = birth + Math.round(target * 365.25);
  const fromDay = birth + Math.round(Math.min(from, age) * 365.25);
  const monthsAway = Math.max(0, Math.round((targetDay - game.state.day) / 30.4));
  const progress = ((game.state.day - fromDay) / Math.max(1, targetDay - fromDay)) * 100;
  return { age: target, text, monthsAway, progress };
}

export function StageColumns({ children }: { children: ReactNode }) {
  return <div className="stage-grid">{children}</div>;
}

export function IdentityLine({ game }: { game: Game }) {
  const s = game.state;
  const job = s.player.job;
  const career = job && careerById(job.careerId);
  return (
    <Pills>
      <Pill value={stageWord(game.age)} tone="accent" />
      <Pill label="Age" value={game.age} />
      <Pill value={cityName(s.city)} />
      {career && job && <Pill value={career.titles[job.level]} />}
    </Pills>
  );
}
