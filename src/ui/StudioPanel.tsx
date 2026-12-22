/** The label and studio page: sign people, release their work and collect the royalties (systems/studio.ts). */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { collectRoyalties, greenlight, handleStudioScandal, signTalent, startStudio, studioSummary, studioView, type ReleaseKind, type StudioKind } from '../systems/studio';
import { Action, ButtonRow, Field, Group, LockNote, Meter, Pill, Pills } from './kit';

function useNote() {
  const [note, setNote] = useState<string>();
  const act = (fn: () => { ok: boolean; text: string }, onChange: () => void) => {
    const result = fn();
    setNote(result.text);
    onChange();
  };
  return { note, act };
}

export function StudioPanel({ game, onChange }: { game: Game; onChange: () => void }) {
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
