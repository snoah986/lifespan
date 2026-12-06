/**
 * Empire tab: the three signature careers — tech founder, label/studio mogul, and military/intelligence service.
 * Each sub-tab is a status header, a short action list with priced tags, and nothing else.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import {
  acceptBuyout,
  bootstrapPush,
  buildPrototype,
  fightBoard,
  launchProduct,
  raiseRound,
  startVenture,
  ventureSummary,
  ventureView,
} from '../systems/venture';
import { collectRoyalties, greenlight, handleStudioScandal, signTalent, startStudio, studioSummary, studioView, type ReleaseKind, type StudioKind } from '../systems/studio';
import { SERVICE_BRANCH_LABELS, SERVICE_OPS, promoteService, promotionServiceReady, runServiceOp, serviceSummary, serviceView, startService, type ServiceOp } from '../systems/service';
import type { ServiceBranch } from '../engine/state';
import { Action, ButtonRow, Field, Group, LockNote, Meter, PanelHead, Pill, Pills } from './kit';

type EmpireTab = 'venture' | 'studio' | 'service';

export function EmpirePanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const [tab, setTab] = useState<EmpireTab>(() => game.state.service?.active ? 'service' : game.state.studio?.active ? 'studio' : 'venture');
  const tabs: { id: EmpireTab; label: string }[] = [
    { id: 'venture', label: 'Tech' },
    { id: 'studio', label: 'Film & Music' },
    { id: 'service', label: 'Service' },
  ];
  return (
    <div>
      <PanelHead kicker="Empire" title="Build something that outlives the job">
        <Pills>
          <Pill label="Company" value={ventureView(game.state) ? 'Operating' : '—'} tone={ventureView(game.state) ? 'good' : 'neutral'} />
          <Pill label="Studio" value={studioView(game.state) ? 'Running' : '—'} tone={studioView(game.state) ? 'accent' : 'neutral'} />
          <Pill label="Service" value={serviceView(game.state) ? 'Serving' : '—'} />
        </Pills>
      </PanelHead>
      <div className="family-subtabs" role="tablist" aria-label="Empire">
        {tabs.map((entry) => (
          <button key={entry.id} type="button" role="tab" aria-selected={tab === entry.id} className={`seg${tab === entry.id ? ' active' : ''}`} onClick={() => setTab(entry.id)}>
            {entry.label}
          </button>
        ))}
      </div>
      {tab === 'venture' && <Venture game={game} onChange={onChange} />}
      {tab === 'studio' && <Studio game={game} onChange={onChange} />}
      {tab === 'service' && <Service game={game} onChange={onChange} />}
    </div>
  );
}

function useNote() {
  const [note, setNote] = useState<string>();
  const act = (fn: () => { ok: boolean; text: string }, onChange: () => void) => {
    const result = fn();
    setNote(result.text);
    onChange();
  };
  return { note, act };
}

function Venture({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const v = ventureView(s);
  const summary = ventureSummary(s);
  const { note, act } = useNote();
  const [name, setName] = useState('');
  const [product, setProduct] = useState('');
  const [bootstrap, setBootstrap] = useState(true);
  if (!v || !summary) {
    return (
      <div>
        <LockNote title="No company yet">A company starts with a name, a product and about two weeks of runway. Bootstrapping keeps every share; a first cheque buys speed.</LockNote>
        <Field label="Company name">
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Untitled Labs" />
        </Field>
        <Field label="Product">
          <input value={product} onChange={(event) => setProduct(event.target.value)} placeholder="a scheduling tool for shift workers" />
        </Field>
        <label className="field">
          <span className="field-label">First money</span>
          <select value={bootstrap ? 'bootstrap' : 'angel'} onChange={(event) => setBootstrap(event.target.value === 'bootstrap')}>
            <option value="bootstrap">Bootstrap — every share stays yours</option>
            <option value="angel">Small angel cheque — 2 weeks of runway</option>
          </select>
        </label>
        <Action label="Incorporate" hint="Costs 2 weeks. Then build, launch and decide who owns what." primary tags={['Cost 2 weeks']} onClick={() => act(() => startVenture(game.sim, name, product, bootstrap), onChange)} />
        {note && <p className="meta">{note}</p>}
      </div>
    );
  }
  return (
    <div>
      <Pills>
        <Pill label="Stage" value={summary.stage} tone="accent" />
        <Pill label="Users" value={summary.users.toLocaleString()} />
        <Pill label="MRR" value={`${summary.mrr}w`} />
        <Pill label="Founder equity" value={`${summary.equity}%`} tone={summary.equity < 50 ? 'warn' : 'good'} />
        <Pill label="Board" value={summary.board} tone={summary.board < 45 ? 'bad' : 'good'} />
        <Pill label="Heat" value={summary.heat} tone={summary.heat > 60 ? 'bad' : 'neutral'} />
      </Pills>
      <Group title={summary.name} meta={`${summary.stage} · ${summary.users.toLocaleString()} users`} collapsible open>
        {summary.stage === 'Idea' && <Action label="Build the prototype" hint="1.5 weeks, a working demo and a much longer list of bugs." primary onClick={() => act(() => buildPrototype(game.sim), onChange)} />}
        {summary.stage === 'Prototype' && <Action label="Launch" hint="1 week. The sign-up graph is the verdict." primary onClick={() => act(() => launchProduct(game.sim), onChange)} />}
        {summary.stage !== 'Idea' && <Action label="Do the sales yourself" hint="1 week, real growth, no dilution." onClick={() => act(() => bootstrapPush(game.sim), onChange)} />}
        <ButtonRow>
          <Action label="Angel round" hint="8% dilution for 20 weeks of cash." onClick={() => act(() => raiseRound(game.sim, 'angel'), onChange)} />
          <Action label="Series A" hint="16% and a board seat, for 65 weeks." onClick={() => act(() => raiseRound(game.sim, 'vc'), onChange)} />
          <Action label="IPO" hint="12% and a share price; needs real scale." onClick={() => act(() => raiseRound(game.sim, 'ipo'), onChange)} />
        </ButtonRow>
        <ButtonRow>
          <Action label="Fight the board" hint="2 weeks for a proxy vote. Needs a weakened board." reason={summary.board < 55 ? undefined : 'You still control the board.'} onClick={() => act(() => fightBoard(game.sim), onChange)} />
          <Action label="Accept a buyout" hint="Cash now, company gone, earn-out somebody else’s problem." onClick={() => act(() => acceptBuyout(game.sim), onChange)} />
        </ButtonRow>
      </Group>
      {note && <p className="meta">{note}</p>}
    </div>
  );
}

function Studio({ game, onChange }: { game: Game; onChange: () => void }) {
  const studio = studioView(game.state);
  const summary = studioSummary(game.state);
  const { note, act } = useNote();
  const [kind, setKind] = useState<StudioKind>('label');
  const [name, setName] = useState('');
  const [genre, setGenre] = useState('pop');
  const [releaseKind, setReleaseKind] = useState<ReleaseKind>('album');
  const [leadId, setLeadId] = useState('');
  const [budget, setBudget] = useState(5);
  const [marketing, setMarketing] = useState(2);
  if (!studio || !summary) {
    return (
      <div>
        <LockNote title="No label, no studio">Eight weeks buys a lease, a lawyer and a first slate. Signing is cheap; releasing is where the money goes.</LockNote>
        <Field label="Name">
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Second Take Records" />
        </Field>
        <label className="field">
          <span className="field-label">Kind</span>
          <select value={kind} onChange={(event) => setKind(event.target.value as StudioKind)}>
            <option value="label">Record label</option>
            <option value="studio">Film studio</option>
          </select>
        </label>
        <Action label="Open for business" hint="Costs 8 weeks." primary onClick={() => act(() => startStudio(game.sim, kind, name), onChange)} />
        {note && <p className="meta">{note}</p>}
      </div>
    );
  }
  const selected = studio.roster.find((entry) => entry.id === leadId) ?? studio.roster[0];
  return (
    <div>
      <Pills>
        <Pill label="Kind" value={summary.kind} />
        <Pill label="Roster" value={summary.roster} />
        <Pill label="Releases" value={summary.releases} />
        <Pill label="Reputation" value={summary.reputation} tone={summary.reputation >= 60 ? 'good' : 'neutral'} />
        {summary.scandal > 0 && <Pill label="Scandal" value={summary.scandal} tone="bad" />}
        <Pill label="Royalties" value={`${studio.royaltiesWeeks.toFixed(1)}w`} tone="accent" />
      </Pills>
      <Group title={summary.name} meta={`${summary.roster} on the roster`} collapsible open>
        <Field label="New signing genre">
          <input value={genre} onChange={(event) => setGenre(event.target.value)} />
        </Field>
        <Action label="Sign talent" hint="2 weeks. Fame is rolled; the advance is gone either way." onClick={() => act(() => signTalent(game.sim, genre), onChange)} />
        {studio.roster.length > 0 && (
          <>
            <ButtonRow>
              <Field label="Release">
                <select value={releaseKind} onChange={(event) => setReleaseKind(event.target.value as ReleaseKind)}>
                  <option value="album">Album</option>
                  <option value="film">Film</option>
                  <option value="tour">Tour</option>
                </select>
              </Field>
              <Field label="Lead">
                <select value={selected?.id ?? ''} onChange={(event) => setLeadId(event.target.value)}>
                  {studio.roster.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name} (fame {entry.fame})
                    </option>
                  ))}
                </select>
              </Field>
            </ButtonRow>
            <ButtonRow>
              <Field label="Budget (weeks)">
                <input type="number" min={1} max={30} value={budget} onChange={(event) => setBudget(Number(event.target.value))} />
              </Field>
              <Field label="Marketing (weeks)">
                <input type="number" min={0} max={20} value={marketing} onChange={(event) => setMarketing(Number(event.target.value))} />
              </Field>
            </ButtonRow>
            <Action
              label={`Greenlight ${releaseKind}`}
              hint={`${budget + marketing} weeks committed. Releases in about a month; score is fame, marketing and luck.`}
              primary
              reason={!selected ? 'Sign somebody first.' : undefined}
              tags={[`Budget ${budget}w`, `Marketing ${marketing}w`]}
              onClick={() => act(() => greenlight(game.sim, releaseKind, selected?.id ?? '', budget, marketing), onChange)}
            />
          </>
        )}
        <ButtonRow>
          <Action label="Collect royalties" hint="Late, disputed, and worth chasing." onClick={() => act(() => collectRoyalties(game.sim), onChange)} />
        </ButtonRow>
      </Group>
      {summary.scandal > 0 && (
        <Group title="A story about the label" meta={`Scandal ${summary.scandal}`} collapsible open>
          <ButtonRow>
            <Action label="Settle quietly" hint="1.5 weeks, biggest reduction." onClick={() => act(() => handleStudioScandal(game.sim, 'settle'), onChange)} />
            <Action label="Apologise" hint="Shorter story, smaller hit." onClick={() => act(() => handleStudioScandal(game.sim, 'apologise'), onChange)} />
            <Action label="Deny it" hint="Free, and it grows." onClick={() => act(() => handleStudioScandal(game.sim, 'deny'), onChange)} />
          </ButtonRow>
        </Group>
      )}
      {studio.projects.length > 0 && (
        <Group title="Slate" meta={`${studio.projects.length}`} collapsible>
          <ol className="career-entries">
            {studio.projects.slice().reverse().map((project) => (
              <li key={project.id}>
                <strong>{project.title}</strong> <span className="meta">{project.kind} · {project.status}</span>
                {project.result && <p className="meta">{project.result.note} · {project.result.revenueWeeks} weeks</p>}
              </li>
            ))}
          </ol>
        </Group>
      )}
      {note && <p className="meta">{note}</p>}
    </div>
  );
}

function Service({ game, onChange }: { game: Game; onChange: () => void }) {
  const service = serviceView(game.state);
  const summary = serviceSummary(game.state);
  const { note, act } = useNote();
  const [branch, setBranch] = useState<ServiceBranch>('army');
  const ready = promotionServiceReady(game.state);
  if (!service || !summary) {
    return (
      <div>
        <LockNote title="Not in uniform">Army, navy or intelligence. The ladder starts at the bottom; the operations are where rank comes from.</LockNote>
        <label className="field">
          <span className="field-label">Branch</span>
          <select value={branch} onChange={(event) => setBranch(event.target.value as ServiceBranch)}>
            {(Object.keys(SERVICE_BRANCH_LABELS) as ServiceBranch[]).map((id) => (
              <option key={id} value={id}>
                {SERVICE_BRANCH_LABELS[id]}
              </option>
            ))}
          </select>
        </label>
        <Action label="Enlist" hint="18+. A rank, a station and a first rotation." primary reason={game.age < 18 ? 'Opens at 18.' : undefined} onClick={() => act(() => startService(game.sim, branch), onChange)} />
        {note && <p className="meta">{note}</p>}
      </div>
    );
  }
  return (
    <div>
      <Pills>
        <Pill label="Branch" value={summary.branch} />
        <Pill label="Rank" value={summary.rank} tone="accent" />
        <Pill label="Ops" value={summary.ops} />
        <Pill label="Intel" value={summary.intel} tone={summary.intel >= 60 ? 'good' : 'neutral'} />
        <Pill label="Cover" value={summary.cover} tone={summary.cover < 35 ? 'bad' : 'good'} />
      </Pills>
      <Meter label="Loyalty" value={summary.loyalty} tone="good" />
      <Meter label="Intel" value={summary.intel} tone="accent" />
      <Meter label="Cover" value={summary.cover} tone={summary.cover < 35 ? 'bad' : 'good'} />
      <Group title="Operations" meta="Readiness · intel · cover" collapsible open>
        <div className="acts">
          {SERVICE_OPS.map((entry) => (
            <Action key={entry.id} label={entry.label} hint={entry.hint} tag={entry.id === 'covert' ? 'High risk' : undefined} onClick={() => act(() => runServiceOp(game.sim, entry.id as ServiceOp), onChange)} />
          ))}
        </div>
      </Group>
      <Group title="The ladder" meta={ready.ready ? `Ready: ${ready.next}` : summary.rank} collapsible>
        <p className="meta">{ready.needs.join(' · ') || 'The next rank is open.'}</p>
        <Action label={`Apply for ${ready.next || 'the next rank'}`} hint="Operations, intelligence and loyalty decide." primary reason={ready.ready ? undefined : ready.needs.join(', ')} onClick={() => act(() => promoteService(game.sim), onChange)} />
      </Group>
      {note && <p className="meta">{note}</p>}
    </div>
  );
}
