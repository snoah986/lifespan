/**
 * Project & release studio: plan the next creative release (format, deal, rights, rollout, spend) before taking a
 * creative action on the Career tab. Writes `state.creativeProject` exactly as before; layout and gating only.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { Action, Field, Group } from './kit';

const FORMATS = ['single', 'mixtape', 'album', 'tour', 'film', 'TV series', 'creator drop', 'book'];

export function ProjectStudio({ game, onChange }: { game: Game; onChange: () => void }) {
  const [format, setFormat] = useState('single');
  const [genre, setGenre] = useState('pop');
  const [collaborator, setCollaborator] = useState('');
  const [rollout, setRollout] = useState('underground');
  const [deal, setDeal] = useState('independent');
  const [rights, setRights] = useState('retain');
  const [audience, setAudience] = useState('core fans');
  const [pr, setPr] = useState('protect');
  const [marketing, setMarketing] = useState('0');
  const p = game.state.creativeProject;
  const fame = game.state.player.paths.fame;
  const creative = fame.active || (fame.works?.length ?? 0) > 0;
  if (!creative) {
    return (
      <Group title="Project & release studio" meta="Public careers" tone="locked" collapsible>
        <p className="meta">Plan records, films, tours and books here once you have a public career. Start one from Other lives on the Career tab.</p>
      </Group>
    );
  }
  return (
    <Group title="Project & release studio" meta={p ? `Queued: ${p.format}` : 'Nothing queued'} collapsible open={!p}>
      <p className="note">Plan a release before taking a creative action on the Career tab. Deal, rights, rollout and spend shape the next work.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          game.state.creativeProject = { format, genre, collaborator, rollout, deal, rights, marketing: Math.max(0, Math.min(100, Number(marketing) || 0)), audience, pr };
          onChange();
        }}
      >
        <div className="fields">
          <Field label="Format">
            <select data-nav value={format} onChange={(e) => setFormat(e.target.value)}>
              {FORMATS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Genre or tone">
            <input data-nav value={genre} onChange={(e) => setGenre(e.target.value)} maxLength={40} />
          </Field>
          <Field label="Collaborator" wide>
            <input data-nav value={collaborator} onChange={(e) => setCollaborator(e.target.value)} placeholder="Producer, director or co-star" maxLength={60} />
          </Field>
          <Field label="Rollout">
            <select data-nav value={rollout} onChange={(e) => setRollout(e.target.value)}>
              {['underground', 'mainstream', 'beef', 'message'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Deal">
            <select data-nav value={deal} onChange={(e) => setDeal(e.target.value)}>
              {['independent', 'label', 'studio', 'agency'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Rights">
            <select data-nav value={rights} onChange={(e) => setRights(e.target.value)}>
              <option value="retain">Keep masters / IP</option>
              <option value="cash">Trade rights for cash and reach</option>
            </select>
          </Field>
          <Field label="Marketing (weeks' pay)">
            <input data-nav type="number" min="0" max="100" value={marketing} onChange={(e) => setMarketing(e.target.value)} />
          </Field>
          <Field label="Target audience">
            <input data-nav value={audience} onChange={(e) => setAudience(e.target.value)} maxLength={40} />
          </Field>
          <Field label="PR stance">
            <select data-nav value={pr} onChange={(e) => setPr(e.target.value)}>
              <option value="protect">Protect reputation</option>
              <option value="provocative">Take the heat</option>
            </select>
          </Field>
        </div>
        <Action submit label="Save the studio plan" hint="Used by your next creative release." />
      </form>
      {p && (
        <div className="chips">
          {[p.format, p.genre, p.rollout, p.deal, p.rights === 'retain' ? 'keeps rights' : 'sold rights', p.audience].filter(Boolean).map((x, i) => (
            <span className="chip" key={`${x}-${i}`}>
              {x}
            </span>
          ))}
        </div>
      )}
    </Group>
  );
}
