/** A big job from the inside: what is on the desk, what else you could do, and the ladder. Rules: systems/bigJobs.ts. */
import type { Game } from '../engine/game';
import { formatDate } from '../engine/calendar';
import { tooSoon, YEAR } from '../engine/pace';
import { fullName } from '../engine/sim';
import { applyUp, callingView, fill, matterOf, nextRung, powersOf, settleMatter, useJobPower } from '../systems/bigJobs';
import { PersonLink } from './frame/Profiles';
import { Portrait } from './frame/Portrait';
import { subjectOf } from './frame/YouPanel';
import { Action, Group } from './kit';
import './law.css';

const GROUPS = [['climb', 'You and the people around you'], ['country', 'Change something'], ['quiet', 'Things nobody should hear about']] as const;
const known = (n: number) => (n >= 80 ? 'People in other cities know your name.' : n >= 65 ? 'You are thought to be very good.' : n >= 48 ? 'You are thought well of.' : n >= 32 ? 'Nobody has a strong opinion of you.' : 'People are careful around you.');
const talk = (n: number) => (n >= 60 ? 'Too many people know something. It will come out.' : n >= 30 ? 'There are things in a drawer that somebody could find.' : n >= 10 ? 'There is one thing you would rather nobody asked about.' : '');

export function BigJob({ game, locked, say }: { game: Game; locked?: string; say: (text: string) => void }) {
  const { sim } = game;
  const s = game.state;
  const c = callingView(s);
  if (!c) return null;
  const { job, me } = c;
  const m = matterOf(job, me);
  const who = me.matter ? s.npcs[me.matter.npcId] : undefined;
  const next = nextRung(sim);
  const powers = powersOf(sim);
  const rival = me.rivalId ? s.npcs[me.rivalId] : undefined;
  return (
    <div className="law-page big-job">
      <p>{job.work[me.rung]} {known(me.name)} {talk(me.dirt)}{rival && <> <PersonLink id={rival.id}>{fullName(rival)}</PersonLink> is after the same job as you.</>}</p>
      {m && who && (
        <Group title={m.title} meta={`Since ${formatDate(me.matter!.day, s.region)}`} tone="active">
          <div className="law-file">
            <Portrait who={subjectOf(who, s.day)} size={64} />
            <div>
              <p className="law-note">{fill(m.body, who)}</p>
              <div className="acts">{m.ways.map((w) => <Action key={w.id} label={fill(w.label, who)} hint={fill(w.hint, who)} reason={locked} onClick={() => say(settleMatter(sim, w.id).text)} />)}</div>
            </div>
          </div>
        </Group>
      )}
      {GROUPS.map(([id, title]) => (
        <Group key={id} title={title}>
          <div className="acts">{powers.filter((p) => p.group === id).map((p) => <Action key={p.id} label={p.label} hint={p.hint} reason={locked ?? p.reason} onClick={() => say(useJobPower(sim, p.id).text)} />)}</div>
        </Group>
      ))}
      <Group title="The ladder">
        <ol className="law-ladder">
          {job.titles[s.country].map((t, i) => <li key={t} className={i === me.rung ? 'here' : i < me.rung ? 'done' : ''}><strong>{t}</strong><span>{job.work[i]}</span></li>)}
        </ol>
      </Group>
      {next && <div className="acts"><Action primary label={`Apply to be ${next.title}`} hint={job.work[next.rung]} reason={locked ?? next.needs ?? tooSoon(sim, 'big_job_up', YEAR)} onClick={() => say(applyUp(sim).text)} /></div>}
    </div>
  );
}
