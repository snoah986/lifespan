/**
 * The armed forces and the intelligence service on one page: where you are, who you are with, what the next rank needs,
 * and one thing to do about it this month. The career itself is src/paths/paths.ts; the people are systems/uniform.ts.
 */
import { useState } from 'react';
import { formatDate, yearOfDay } from '../engine/calendar';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import { isAlive } from '../engine/sim';
import { serviceWage, type PathActionView } from '../paths/paths';
import { branchLabel, serviceEraBlocker, womensCorps, type UniformBranch } from '../paths/serviceRules';
import { CLEARANCE_LABELS, rankTitle } from '../paths/types';
import { BRANCHES, askNearerHome, chooseBranch, commandsForces, ensureUniform, nearerHomeBlocker, nextRankLine, servingAs, uniformBranchName } from '../systems/uniform';
import { resolveServiceDecision, serviceDecisions, serviceUnitReadout } from '../systems/army/commandBoard';
import { WAR_PLAN_OPTIONS, commandResult, planCampaign, resolveWarTurn, warSummary } from '../systems/war';
import { PersonLink } from './frame/Profiles';
import { Portrait } from './frame/Portrait';
import { subjectOf } from './frame/YouPanel';
import { Action, Group } from './kit';
import { usePlayable } from './PathsPanel';
import './service.css';

function People({ game, rows }: { game: Game; rows: { id: string; role: string }[] }) {
  const s = game.state;
  return (
    <ul className="service-people">
      {rows.map(({ id, role }) => {
        const n = s.npcs[id];
        if (!n) return null;
        return (
          <li key={id}>
            <Portrait who={subjectOf(n, s.day)} size={52} />
            <span>
              <PersonLink id={id}>{n.firstName} {n.surname}</PersonLink>
              <span className="meta">{role}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function ServicePage({ game, onChange, onPlay }: { game: Game; onChange: () => void; onPlay?: (id: string) => void }) {
  const [note, setNote] = useState<string>();
  const [branch, setBranch] = useState<UniformBranch>(game.state.player.paths.military.branch ?? 'army');
  const s = game.state;
  const as = servingAs(s);
  const actions = game.pathActions().filter((a) => a.path === 'military' || a.path === 'intelligence');
  const playable = usePlayable(game, actions.map((a) => a.id));
  const locked = game.blocked ? 'Answer the card in front of you first.' : undefined;

  const take = (id: string) => {
    if (id.startsWith('military_')) chooseBranch(game.sim, branch);
    if (game.takePathAction(id)) setNote(undefined);
    onChange();
  };
  const row = (a: PathActionView, label = a.label) => (
    <div key={a.id} className="service-act">
      <Action label={label} hint={a.hint} reason={locked ?? (a.available ? undefined : a.reason ?? 'Not now.')} onClick={() => take(a.id)} />
      {onPlay && playable[a.id] && a.available && !locked && (
        <button
          data-nav
          type="button"
          className="play-btn"
          onClick={() => {
            if (a.id.startsWith('military_')) chooseBranch(game.sim, branch);
            onPlay(a.id);
          }}
        >
          Play it
        </button>
      )}
    </div>
  );
  const pick = (id: string) => actions.find((a) => a.id === id);

  if (!as) {
    const era = serviceEraBlocker(s.player.sex, s.region, s.day);
    const corps = womensCorps(s.player.sex, s.region, branch, s.day);
    const ranks = pick('military_enlist');
    const officer = pick('military_commission');
    const apply = pick('intel_apply');
    return (
      <div className="service-page">
        <Record game={game} />
        <Group title="Join the armed forces">
          <p className="meta">A full-time life: it takes the place of your job, pays a wage from the first week, and earns a pension after twelve years.</p>
          {era ? (
            <p>{era}</p>
          ) : (
            <>
              <div className="seg" role="group" aria-label="Which service">
                {BRANCHES.map((b) => (
                  <button key={b} data-nav type="button" aria-pressed={branch === b} className={branch === b ? 'on' : ''} onClick={() => setBranch(b)}>
                    {branchLabel(b, s.region, s.day)}
                  </button>
                ))}
              </div>
              {corps && <p className="meta">In {yearOfDay(s.day)} women serve in the {corps}, and are kept away from the fighting.</p>}
              <div className="acts">
                {ranks && row(ranks, 'Join the ranks')}
                {officer && row(officer)}
              </div>
            </>
          )}
        </Group>
        {apply && (
          <Group title="Something quieter">
            <div className="acts">{row(apply)}</div>
          </Group>
        )}
      </div>
    );
  }

  const u = ensureUniform(game.sim)!;
  const path = s.player.paths[as];
  const pay = serviceWage(game.sim);
  const away = path.busy === 'deployment' || path.busy === 'assignment';
  const training = path.busy === 'training';
  const back = path.busyUntil !== undefined ? formatDate(path.busyUntil, s.region) : '';
  const spy = as === 'intelligence';
  const alive = (id: string) => Boolean(s.npcs[id] && isAlive(s.npcs[id]!));
  const monthly = (spy ? ['intel_assignment', 'intel_vetting', 'intel_desk'] : ['military_deploy', 'military_course']).map(pick).filter((a): a is PathActionView => Boolean(a));
  const leave = pick(spy ? 'intel_resign' : 'military_leave');
  const contacts = u.contactIds.filter(alive);
  const unit = spy ? undefined : serviceUnitReadout(game.sim);
  const unitCooldown = u.unitState?.lastDecisionDay !== undefined && s.day - u.unitState.lastDecisionDay < 28
    ? 'You have made this month’s unit decision. Wait to see what changes.'
    : undefined;
  const activeWar = s.world?.wars?.find((war) => war.endedDay === undefined);
  const campaign = activeWar ? warSummary(game.sim, activeWar.id) : undefined;
  const decide = async (id: string) => {
    const result = await resolveServiceDecision(game.sim, id);
    setNote(result.outcome?.text ?? 'The decision did not go through.');
    onChange();
  };

  return (
    <div className="service-page">
      <section className="service-card">
        <p className="meta">{uniformBranchName(game.sim)}{path.conscript && path.serviceUntil !== undefined ? ` · called up until ${formatDate(path.serviceUntil, s.region)}` : ''}</p>
        <h2>{rankTitle(as, path, s.region)} {s.player.surname}</h2>
        <p className="service-where">
          {away
            ? `${spy ? 'Under another name in' : 'On a tour in'} ${path.theatre ?? 'a place you are not to name'}. Home on ${back}.`
            : training ? `${path.track === 'officer' ? 'At officer school' : 'In basic training'} until ${back}. No tours and no courses before then.` : `${spy ? `On ${u.unit}` : u.unit}, at ${u.base}${u.near ? ', close enough to go home' : ''}.`}
        </p>
        <p className="meta">
          {pay ? `${formatMoney(pay, { date: s.day })} a week` : ''}
          {spy ? ` · cleared to ${CLEARANCE_LABELS[path.clearance ?? 0]}` : ''}
          {spy && !away ? ` · ${path.heat >= 60 ? 'somebody out there knows your face' : path.heat >= 25 ? 'you have been noticed once or twice' : 'nobody is looking for you'}` : ''}
        </p>
        <p>{nextRankLine(game.sim)}</p>
      </section>

      {note && <p className="shift-note" role="status">{note}</p>}

      <Group title="The people beside you">
        <People
          game={game}
          rows={[
            { id: u.commanderId, role: spy ? 'Head of your section' : 'Commanding officer' },
            ...u.mateIds.filter(alive).map((id) => ({ id, role: s.npcs[id]!.bond === 'friend' ? 'A friend by now' : spy ? 'On your desk' : 'In your unit' })),
          ]}
        />
        {contacts.length > 0 && (
          <>
            <h3 className="drawer-sub">People who write to you</h3>
            <People game={game} rows={contacts.map((id) => ({ id, role: `${s.npcs[id]!.occupation ?? 'contact'}, met in ${yearOfDay(s.npcs[id]!.metDay)}` }))} />
          </>
        )}
      </Group>

      <Group title="This month" meta="One of these a month">
        <div className="acts">
          {monthly.map((a) => row(a))}
          <Action
            label="Ask to be posted nearer home"
            hint={`${s.npcs[u.commanderId]?.firstName ?? 'Your boss'} decides. Asking costs you a little on your next report.`}
            reason={locked ?? nearerHomeBlocker(game.sim)}
            onClick={() => {
              setNote(askNearerHome(game.sim));
              onChange();
            }}
          />
        </div>
      </Group>

      {!spy && unit && (
        <Group title={path.track === 'officer' ? 'Your command' : 'Your unit'} meta={path.track === 'officer' ? 'Choices change how the unit is prepared and how people do.' : 'Small calls change how the unit works.'}>
          <div className="path-facts" aria-label="Unit condition">
            <p>Readiness: {unit.readiness} · Team spirit: {unit.morale} · Supplies: {unit.supplies} · Standards: {unit.discipline}</p>
          </div>
          <div className="acts">
            {serviceDecisions(game.sim).map((choice) => (
              <Action key={choice.id} label={choice.label} hint={choice.hint}
                reason={locked ?? (away || training ? 'You are away from the unit or still in training.' : unitCooldown)}
                onClick={() => void decide(choice.id)} />
            ))}
          </div>
        </Group>
      )}

      {!spy && commandsForces(s) && activeWar && campaign && (
        <Group title={`Command the front · ${activeWar.targetId.replace(/_/g, ' ')}`} meta={`Turn ${campaign.turn + 1} · ${campaign.regions.filter((region) => region.control === 'taken').length} positions secured`}>
          <p className="meta">The government sets the war and budget. You set the plan for the forces already sent; your unit’s condition affects the result.</p>
          <div className="acts">
            {WAR_PLAN_OPTIONS.filter((plan) => plan.lawful).map((plan) => (
              <Action key={plan.id} label={plan.label} hint={plan.hint} reason={locked}
                onClick={() => { const result = planCampaign(game.sim, activeWar.id, plan.id); setNote(result.outcome?.text ?? 'The order was not accepted.'); onChange(); }} />
            ))}
            <Action label="Resolve this month’s orders" hint="The front moves, and the people there bear the cost. Your unit files its readiness assessment first." reason={locked}
              onClick={() => {
                const command = commandResult(game.sim, activeWar.id);
                const result = resolveWarTurn(game.sim, activeWar.id);
                setNote([command.outcome?.text, result.outcome?.text].filter(Boolean).join(' ') || 'The turn did not resolve.');
                onChange();
              }} />
          </div>
        </Group>
      )}

      <Record game={game} />
      {leave && (
        <Group title="Getting out" collapsible>
          <div className="acts">{row(leave)}</div>
        </Group>
      )}
    </div>
  );
}

const MISSION_ENDS = { open: '', success: 'It worked.', failed: 'It came to nothing.', exposed: 'They knew who you were.' } as const;

/** Tours, medals, wounds and the people who did not come back. */
function Record({ game }: { game: Game }) {
  const s = game.state;
  const { military: m, intelligence: i } = s.player.paths;
  const u = s.uniform;
  if (m.joinedDay === undefined && i.joinedDay === undefined) return null;
  const lines: string[] = [];
  if (m.joinedDay !== undefined) {
    lines.push(m.active ? `Joined up in ${yearOfDay(m.joinedDay)}.` : `In uniform from ${yearOfDay(m.joinedDay)} to ${yearOfDay(m.leftDay ?? s.day)}. You left as ${rankTitle('military', { ...m, rank: m.peakRank }, s.region)}${m.pensioned || m.disability ? ', with a pension' : ''}.`);
    if (m.injuries) lines.push(m.injuries === 1 ? 'Wounded once.' : `Wounded ${m.injuries} times.`);
    if (m.decorations?.length) lines.push(`Medals: ${m.decorations.join(', ')}.`);
  }
  if (i.joinedDay !== undefined) lines.push(i.active ? `Joined the service in ${yearOfDay(i.joinedDay)}.` : `A post in government from ${yearOfDay(i.joinedDay)} to ${yearOfDay(i.leftDay ?? s.day)}${i.burned ? '. Your cover was blown' : ''}.`);
  return (
    <Group title="Your record">
      <ul className="path-facts">
        {lines.map((l) => <li key={l}>{l}</li>)}
        {(u?.tours ?? []).map((t) => <li key={t.from}>{t.place}, {yearOfDay(t.from)}{t.to === undefined ? ' to now' : yearOfDay(t.to) !== yearOfDay(t.from) ? `–${yearOfDay(t.to)}` : ''}</li>)}
        {(i.missionLog ?? []).filter((x) => x.completedDay !== undefined).slice(-6).map((x) => <li key={x.id}>{x.title}, {yearOfDay(x.startedDay)}. {MISSION_ENDS[x.result]}</li>)}
        {(u?.lostIds ?? []).map((id) => s.npcs[id] && <li key={id}><PersonLink id={id}>{s.npcs[id]!.firstName} {s.npcs[id]!.surname}</PersonLink> did not come back.</li>)}
      </ul>
    </Group>
  );
}
