/**
 * Upper-tier path dashboards (src/paths/): status, rank, risks and the actions the player can take on each path.
 * Shows only what the character would know — heat is "how hot things feel", never a hidden trait.
 */
import { useEffect, useState } from 'react';
import type { Game } from '../engine/game';
import { findPlayable } from './minigames';
import { yearOfDay } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import { CLEARANCE_LABELS, PATH_IDS, PATH_LABELS, rankTitle, type PathId, type PathState } from '../paths/types';
import { busyDaysLeft, serviceWage, type PathActionView } from '../paths/paths';
import { LANES, fameProfile } from '../paths/fame';
import { Action, Group, Meter } from './kit';

const BUSY_LABEL: Record<NonNullable<PathState['busy']>, string> = {
  prison: 'In prison',
  deployment: 'On deployment',
  assignment: 'On assignment',
  tour: 'On tour',
  training: 'At officer school',
};

/** "Calm" … "Red hot": how a person would feel their exposure, without a number. */
function heatWord(id: PathId, heat: number): string {
  const words = id === 'fame' ? ['Ignored', 'Noticed', 'Followed', 'Hounded'] : id === 'military' ? ['Quiet', 'Tense', 'Dangerous', 'Under fire'] : ['Calm', 'Warm', 'Hot', 'Red hot'];
  return words[heat >= 70 ? 3 : heat >= 40 ? 2 : heat >= 15 ? 1 : 0]!;
}

function statusLine(game: Game, id: PathId, path: PathState): string {
  const s = game.state;
  if (path.busy) {
    const days = busyDaysLeft(path, s.day);
    const until = days > 60 ? `until ${yearOfDay(path.busyUntil!)}` : `${Math.max(1, Math.round(days / 7))} more week${days > 7 ? 's' : ''}`;
    return `${BUSY_LABEL[path.busy]} · ${until}`;
  }
  if (path.active) return id === 'military' && path.conscript ? 'Serving (called up)' : 'Active';
  if (path.joinedDay === undefined && path.peakRank === 0) return 'Not on this path';
  if (id === 'intelligence' && path.burned) return 'Burned — out of the service';
  if (id === 'fame' && path.fallen) return 'Fallen from favour';
  if (id === 'military' && path.veteran) return path.pensioned ? 'Veteran · pensioned' : 'Veteran';
  return path.leftDay !== undefined ? `Left in ${yearOfDay(path.leftDay)}` : 'Inactive';
}

function details(game: Game, id: PathId, path: PathState): string[] {
  const s = game.state;
  const out: string[] = [];
  switch (id) {
    case 'crime':
      if (path.stash && path.stash.units > 0n) out.push(`Unlaundered cash: ${formatMoney(path.stash, { date: s.day })}`);
      if (path.convictions) out.push(`${path.convictions} conviction${path.convictions === 1 ? '' : 's'}`);
      if (path.operations) out.push(`${path.successes} of ${path.operations} jobs came off`);
      if (path.solo) out.push('Working alone');
      for (const m of path.crew ?? []) {
        const npc = s.npcs[m.npcId];
        if (npc) out.push(`Crew: ${npc.firstName} ${npc.surname} (${m.role}) · ${m.loyalty >= 70 ? 'loyal' : m.loyalty >= 35 ? 'reliable enough' : 'wavering'}`);
      }
      for (const k of (path.contacts ?? []).filter((x) => x.until > s.day)) out.push(`On the payroll: ${k.kind === 'police' ? 'a police officer' : k.kind === 'court' ? 'a court clerk' : 'a customs officer'} until ${yearOfDay(k.until)}`);
      if (path.fronts?.length) out.push(`Fronts: ${path.fronts.map((f) => f.kind).join(', ')}`);
      if (path.racket && path.racket.until > s.day) out.push(`Protection money: ${formatMoney(path.racket.weekly, { date: s.day })} a week`);
      if (path.prison && path.busy === 'prison') out.push(`Inside: ${path.prison.behaviour >= 70 ? 'a model prisoner' : path.prison.behaviour >= 40 ? 'keeping out of trouble' : 'a name on the governor’s list'}${path.prison.alliance === 'faction' ? ', with friends on the yard' : ''}`);
      break;
    case 'fame': {
      const profile = fameProfile(game.sim);
      out.push(`Tier: ${profile.tierLabel} · known for ${profile.knownFor.toLowerCase()}`);
      out.push(`${profile.loveWord} by the public (${profile.love}/100); ${profile.heatWord.toLowerCase()}.`);
      out.push(`Credibility ${profile.credibility}/100 · ${profile.perks[0] ?? 'No perks yet'}`);
      if (path.viral) out.push(`${path.viral} moment${path.viral === 1 ? '' : 's'} went further than the work did`);
      if (path.milestones) out.push(`${path.milestones} career milestone${path.milestones === 1 ? '' : 's'}`);
      if (path.villain) out.push('Villain era: attention high, affection spent');
      if (path.scandals) out.push(`${path.scandals} scandal${path.scandals === 1 ? '' : 's'}`);
      if (path.operations) out.push(`${path.operations} shows and releases`);
      if (path.lane) out.push(`Known for: ${LANES[path.lane].label}`);
      for (const w of (path.works ?? []).slice(-4).reverse()) out.push(`${yearOfDay(w.day)}: “${w.title}” (${w.kind})${w.quality >= 75 ? ' — a hit' : w.quality < 35 ? ' — a flop' : ''}`);
      for (const c of (path.contracts ?? []).filter((x) => x.until > s.day)) out.push(`${c.label}: ${formatMoney(c.weekly, { date: s.day })} a week until ${yearOfDay(c.until)}`);
      if (path.agent) {
        const npc = s.npcs[path.agent.npcId];
        out.push(`Agent: ${npc ? `${npc.firstName} ${npc.surname}` : 'yes'} (${Math.round(path.agent.cut * 100)}%)`);
      }
      if ((path.publicistUntil ?? 0) > s.day) out.push('A publicist handles the press');
      if (path.rivalId && s.npcs[path.rivalId]) out.push(`Rival: ${s.npcs[path.rivalId]!.firstName} ${s.npcs[path.rivalId]!.surname}`);
      if (path.awards || path.nominations) out.push(`Awards: ${path.awards ?? 0} won from ${path.nominations ?? 0} nominations`);
      out.push(`Press pressure: ${profile.pressure}`);
      break;
    }
    case 'military': {
      if (path.track) out.push(path.track === 'officer' ? 'Commissioned officer' : 'Other ranks');
      if (path.deployments) out.push(`${path.deployments} tour${path.deployments === 1 ? '' : 's'} overseas${path.theatre ? `, last in ${path.theatre}` : ''}`);
      if (path.injuries) out.push(`Wounded ${path.injuries === 1 ? 'once' : `${path.injuries} times`}`);
      const pay = path.active ? serviceWage(game.sim) : undefined;
      if (pay) out.push(`Pay: ${formatMoney(pay, { date: s.day })} a week`);
      break;
    }
    case 'intelligence': {
      if (path.active || path.clearance) out.push(`Clearance: ${CLEARANCE_LABELS[path.clearance ?? 0]}`);
      if (path.operations) out.push(`${path.operations} field assignment${path.operations === 1 ? '' : 's'}`);
      const pay = path.active ? serviceWage(game.sim) : undefined;
      if (pay) out.push(`Salary: ${formatMoney(pay, { date: s.day })} a week`);
      break;
    }
  }
  return out;
}

/** For each playable path action: the archetype of the real module it would launch, or null (auto-resolves). */
export function usePlayable(game: Game, ids: string[]): Record<string, string | null> {
  const [found, setFound] = useState<Record<string, string | null>>({});
  const key = ids.join(',');
  useEffect(() => {
    let live = true;
    void Promise.all(
      ids.map(async (id) => {
        const archetypes = game.pathSessionArchetypes(id);
        if (archetypes.length === 0) return [id, undefined] as const;
        const hit = await findPlayable(archetypes);
        return [id, hit ? hit.archetype : null] as const;
      }),
    ).then((pairs) => {
      if (live) setFound(Object.fromEntries(pairs.filter(([, v]) => v !== undefined)) as Record<string, string | null>);
    });
    return () => {
      live = false;
    };
  }, [game, key]);
  return found;
}

/** Ungrouped actions first, then each named group in first-seen order (crime: Jobs, Crew and contacts, Money, Prison). */
function groupActions(actions: PathActionView[]): [string, PathActionView[]][] {
  const groups = new Map<string, PathActionView[]>();
  for (const a of actions) {
    const key = a.group ?? '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(a);
  }
  return [...groups].sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : 0));
}

function ActionList({ actions, onAct, onPlay, playable }: { actions: PathActionView[]; onAct: (id: string) => void; onPlay?: (id: string) => void; playable: Record<string, string | null> }) {
  return (
    <>
      {groupActions(actions).map(([group, list]) => (
        <div className="path-actions" key={group || 'main'} role="group" aria-label={group || 'Actions'}>
          {group && <h4 className="path-group">{group}</h4>}
          {list.map((a) => {
            const session = playable[a.id];
            const reason = a.available ? undefined : a.reason ?? 'Not available now.';
            return (
              <div className={session && onPlay ? 'path-action' : 'path-action solo'} key={a.id}>
                <Action label={a.label} hint={`${a.hint ?? ''}${a.available && session === null ? ' Left to chance: no minigame for this yet.' : ''}`.trim()} reason={reason} onClick={() => onAct(a.id)} />
                {session && onPlay && (
                  <button data-nav type="button" className="play-btn" disabled={!a.available} title="Play it yourself: how well you do decides how it goes." onClick={() => onPlay(a.id)}>
                    Play it
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}

function PathCard({ game, id, actions, onAct, onPlay, playable }: { game: Game; id: PathId; actions: PathActionView[]; onAct: (id: string) => void; onPlay?: (id: string) => void; playable: Record<string, string | null> }) {
  const path = game.state.player.paths[id];
  const label = PATH_LABELS[id];
  const touched = path.active || path.joinedDay !== undefined || path.peakRank > 0 || (path.convictions ?? 0) > 0;
  const open = actions.filter((a) => a.available).length;
  return (
    <Group
      title={label.name}
      meta={touched ? statusLine(game, id, path) : open ? `${open} way${open === 1 ? '' : 's'} in` : 'Closed for now'}
      tone={path.active ? 'active' : touched || open ? undefined : 'locked'}
      collapsible
      open={touched}
    >
      {touched && (
        <>
          <p className="path-rank">
            {rankTitle(id, path, game.state.region)}
            {path.peakRank > path.rank && <span className="meta"> · once {rankTitle(id, { ...path, rank: path.peakRank }, game.state.region)}</span>}
          </p>
          {path.active && <Meter label={label.standing} value={path.standing} tone="good" />}
          {(path.active || path.heat > 0) && <Meter label={label.heat} value={path.heat} tone="bad" word={heatWord(id, path.heat)} />}
          {id === 'fame' && path.reputation !== undefined && <Meter label="Reputation" value={path.reputation} tone="good" />}
          {id === 'fame' && (
            <>
              <Meter label="Fanbase" value={path.fanbase ?? 0} tone="good" />
              <Meter label="Clout" value={path.clout ?? 0} tone="accent" />
              <Meter label="Public love" value={path.love ?? 50} tone="good" word={fameProfile(game.sim).loveWord} />
              <Meter label="Credibility" value={path.credibility ?? 55} tone="accent" />
            </>
          )}
          <ul className="path-facts">
            {details(game, id, path).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      )}
      {!touched && <p className="meta">{statusLine(game, id, path)}.</p>}
      <ActionList actions={actions} onAct={onAct} onPlay={onPlay} playable={playable} />
    </Group>
  );
}

/** The path dashboards with their actions. Pass `paths` to scope the panel to one workspace (fame, forces). */
export function PathsPanel({ game, onChange, onPlay, paths, heading = 'Other lives', actionGroups, actionsOnly }: { game: Game; onChange: () => void; onPlay?: (actionId: string) => void; paths?: readonly PathId[]; heading?: string; actionGroups?: readonly string[]; /** Just the buttons: the page around them already says how things stand. */ actionsOnly?: boolean }) {
  const actions = game.pathActions();
  const playable = usePlayable(game, actions.map((a) => a.id));
  const locked = game.blocked || game.state.ended;
  const act = (id: string) => {
    if (game.takePathAction(id)) onChange();
  };
  const record = game.state.log.filter((entry) => entry.eventId?.startsWith('path_')).slice(-12).reverse();
  const shown = paths ?? PATH_IDS;
  // Notable careers now use their stat-linked entry scenes. Keep the underlying
  // path actions available to simulation callers, but don't offer a bypass in UI.
  const entryActions = new Set(['crime_join', 'fame_start', 'military_enlist', 'military_commission', 'intel_apply']);
  const groupAllowed = (a: PathActionView) => !entryActions.has(a.id) && (!actionGroups || actionGroups.includes(a.group ?? ''));
  if (actionsOnly) return (
    <div className="paths-panel">
      {locked && <p className="meta">Answer the card in front of you first.</p>}
      {shown.map((id) => <ActionList key={id} actions={actions.filter((a) => a.path === id && groupAllowed(a)).map((a) => (locked ? { ...a, available: false, reason: a.reason ?? 'Answer the current card first.' } : a))} onAct={act} onPlay={locked ? undefined : onPlay} playable={playable} />)}
    </div>
  );
  return (
    <div className="paths-panel">
      <h3 className="drawer-sub">{heading}</h3>
      <p className="meta">
        {locked ? 'Answer the card in front of you first.' : 'One move per path each month. Heat, press and risk build up; they also cool if you let them.'}
      </p>
      <div className="path-grid">
        {shown.map((id) => (
          <PathCard key={id} game={game} id={id} actions={actions.filter((a) => a.path === id && groupAllowed(a)).map((a) => (locked ? { ...a, available: false, reason: a.reason ?? 'Answer the current card first.' } : a))} onAct={act} onPlay={locked ? undefined : onPlay} playable={playable} />
        ))}
      </div>
      {record.length > 0 && (
        <Group title="On the record" meta={`${record.length}`} collapsible>
          <ol className="career-entries">
            {record.map((entry, i) => (
              <li key={`${entry.day}-${i}`}>
                <span className="meta">
                  {yearOfDay(entry.day)} · age {entry.age}
                </span>
                <strong>{entry.title}</strong>
                <p>{entry.text}</p>
              </li>
            ))}
          </ol>
        </Group>
      )}
    </div>
  );
}

/** Compact sidebar summary: active paths with rank and the one risk that matters. */
export function PathSummary({ game }: { game: Game }) {
  const s = game.state;
  const rows = PATH_IDS.map((id) => ({ id, path: s.player.paths[id] })).filter(({ path }) => path.active || path.busy || path.heat >= 15);
  if (rows.length === 0) return null;
  return (
    <ul className="path-summary">
      {rows.map(({ id, path }) => (
        <li key={id}>
          <span>{rankTitle(id, path, s.region)}</span>
          <span className="meta">{path.busy ? BUSY_LABEL[path.busy] : `${PATH_LABELS[id].heat}: ${heatWord(id, path.heat).toLowerCase()}`}</span>
        </li>
      ))}
    </ul>
  );
}
