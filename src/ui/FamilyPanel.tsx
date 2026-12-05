/**
 * Love tab: the dating app (filters, shortlist, like/date/propose), hands-on parenting for school-age children, and the
 * will editor. Three sub-tabs keep each on one clean screen; nothing here needs a second window.
 */
import { willOpen } from '../engine/earlyLife';
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import { beneficiaryOptions, makeWill, willPreview, CHARITY_ID } from '../systems/estate';
import {
  STATUS_LABEL,
  ageOfCandidate,
  askOnDate,
  browseDating,
  candidateWealth,
  candidatesOf,
  datingState,
  likeCandidate,
  proposeTo,
  setDatingFilters,
} from '../systems/dating';
import { PARENTING_FOCUS, childAge, childrenOf, coachChild, type LifePath } from '../systems/parenting';
import { PartnerPanel } from './PartnerPanel';
import { Action, Group, PanelHead, Pill, Pills } from './kit';

type FamilyTab = 'dating' | 'partner' | 'children' | 'will';
const SUB_TABS: { id: FamilyTab; label: string }[] = [
  { id: 'dating', label: 'Dating' },
  { id: 'partner', label: 'Partner' },
  { id: 'children', label: 'Children' },
  { id: 'will', label: 'Will & Estate' },
];

export function FamilyPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const [tab, setTab] = useState<FamilyTab>('dating');
  const s = game.state;
  // A will is for adults: until 18 it waits under "Later in life".
  const subTabs = SUB_TABS.filter((entry) => entry.id !== 'will' || willOpen(game.sim));
  const shown: FamilyTab = subTabs.some((entry) => entry.id === tab) ? tab : 'dating';
  const money = (value: Parameters<typeof formatMoney>[0]) => formatMoney(value, { date: s.day });
  return (
    <div className="family-workspace">
      <PanelHead kicker="Love" title="Who you love, what you leave">
        <Pills>
          <Pill label="Children" value={String(childrenOf(game.sim).length)} />
          <Pill label="Estate" value={money(willPreview(game.sim).estate)} tone="accent" />
          {willOpen(game.sim) && <Pill label="Will" value={willPreview(game.sim).signed ? 'Signed' : 'Not signed'} tone={willPreview(game.sim).signed ? 'good' : 'bad'} />}
        </Pills>
      </PanelHead>
      <div className="family-subtabs" role="tablist" aria-label="Love and family">
        {subTabs.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={shown === entry.id}
            className={`seg${shown === entry.id ? ' active' : ''}`}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      {shown === 'dating' && <Dating game={game} onChange={onChange} />}
      {shown === 'partner' && <PartnerPanel game={game} onChange={onChange} />}
      {shown === 'children' && <Children game={game} onChange={onChange} />}
      {shown === 'will' && <Will game={game} onChange={onChange} />}
    </div>
  );
}

function Dating({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const [note, setNote] = useState<string>();
  const filters = datingState(game.sim).filters;
  const candidates = candidatesOf(game.sim);
  const money = (value: Parameters<typeof formatMoney>[0]) => formatMoney(value, { date: s.day });
  const update = (patch: Parameters<typeof setDatingFilters>[1]) => {
    setDatingFilters(game.sim, patch);
    onChange();
  };
  const browse = () => {
    const result = browseDating(game.sim);
    setNote(result.note);
    onChange();
  };
  const act = (id: string, action: 'like' | 'date' | 'propose') => {
    setNote(action === 'like' ? likeCandidate(game.sim, id) : action === 'date' ? askOnDate(game.sim, id) : proposeTo(game.sim, id));
    onChange();
  };
  return (
    <div className="dating-app">
      <Group title="Filters" meta={`${filters.minAge}–${filters.maxAge}`} collapsible open>
        <div className="dating-filters">
          <label>
            Age from
            <input
              type="number"
              min={18}
              max={90}
              value={filters.minAge}
              onChange={(event) => update({ minAge: Math.max(18, Number(event.target.value) || 18) })}
            />
          </label>
          <label>
            to
            <input
              type="number"
              min={18}
              max={95}
              value={filters.maxAge}
              onChange={(event) => update({ maxAge: Math.min(95, Number(event.target.value) || 18) })}
            />
          </label>
          <label>
            Wealth, weeks
            <input
              type="number"
              min={0}
              max={500}
              step={1}
              value={filters.minWealthWeeks}
              onChange={(event) => update({ minWealthWeeks: Math.max(0, Number(event.target.value) || 0) })}
            />
          </label>
          <label>
            Status
            <select value={filters.status} onChange={(event) => update({ status: event.target.value as typeof filters.status })}>
              <option value="any">Any status</option>
              {(['commoner', 'comfortable', 'wealthy', 'celebrity', 'royalty'] as const).map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABEL[status]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="meta">Wealthier and famous matches only appear once your own life would plausibly meet them. Royalty is the last door to open.</p>
        <button data-nav type="button" className="opening-apply" onClick={browse}>
          {candidates.length ? 'Refresh the shortlist' : 'Browse the shortlist'}
        </button>
      </Group>
      {note && <p className="shift-note">{note}</p>}
      {candidates.length === 0 ? (
        <p className="meta">No one on the screen yet. Set the filters and browse.</p>
      ) : (
        <div className="dating-list">
          {candidates.map((npc) => {
            const status = npc.socialStatus ?? 'commoner';
            return (
              <article className="dating-card" key={npc.id}>
                <div>
                  <strong>
                    {npc.firstName} {npc.surname}
                  </strong>
                  <span className="meta"> · {ageOfCandidate(game.sim, npc)} · {STATUS_LABEL[status]}</span>
                </div>
                <p className="meta">{npc.occupation ?? 'works for a living'} · {candidateWealth(npc)}</p>
                <p className="meta">Interested: {Math.max(0, Math.min(100, npc.relationship))}%</p>
                <div className="dating-actions">
                  <button data-nav type="button" className="link" onClick={() => act(npc.id, 'like')}>
                    Like
                  </button>
                  <button data-nav type="button" className="link" onClick={() => act(npc.id, 'date')}>
                    Ask out (half a week's pay)
                  </button>
                  <button data-nav type="button" className="link" onClick={() => act(npc.id, 'propose')}>
                    Propose
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Children({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const children = childrenOf(game.sim);
  const coach = (id: string, path: LifePath) => {
    setNote(coachChild(game.sim, id, path));
    onChange();
  };
  if (children.length === 0) {
    return <p className="meta">No children yet. They arrive through relationships and the story, and school-age children can be coached here.</p>;
  }
  return (
    <div className="parenting-list">
      {note && <p className="shift-note">{note}</p>}
      {children.map((child) => (
        <Group
          key={child.id}
          title={`${child.firstName} ${child.surname}`}
          meta={`age ${childAge(game.sim, child)}${child.lifePath ? ` · ${child.lifePath}` : ''}`}
          collapsible
          open
        >
          <p className="meta">
            Fitness {child.attributes.fitness} · intelligence {child.attributes.intelligence} · creativity {child.attributes.creativity} ·
            resilience {child.attributes.resilience}
          </p>
          <p className="meta">
            {child.lifePath
              ? `On the ${child.lifePath} path. It carries into the heir record when this life ends.`
              : 'No path yet. A few weeks of coaching sets one.'}
          </p>
          <div className="parenting-actions">
            {(Object.keys(PARENTING_FOCUS) as LifePath[]).map((path) => (
              <button
                key={path}
                data-nav
                type="button"
                className={`seg${child.lifePath === path ? ' active' : ''}`}
                disabled={childAge(game.sim, child) > 18}
                onClick={() => coach(child.id, path)}
              >
                {PARENTING_FOCUS[path].label}
              </button>
            ))}
          </div>
          <p className="meta">Each session costs fees and a little of your week. School age only.</p>
        </Group>
      ))}
    </div>
  );
}

function Will({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const preview = willPreview(game.sim);
  const options = beneficiaryOptions(game.sim);
  const [selected, setSelected] = useState<string[]>(preview.rows.map((row) => row.id));
  const [note, setNote] = useState<string>();
  const money = (value: Parameters<typeof formatMoney>[0]) => formatMoney(value, { date: s.day });
  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));
  const sign = () => {
    setNote(makeWill(game.sim, selected));
    onChange();
  };
  return (
    <div className="will-editor">
      <Pills>
        <Pill label="Estate" value={money(preview.estate)} tone="accent" />
        <Pill label="Beneficiaries" value={String(preview.rows.length)} />
        <Pill label="Status" value={preview.signed ? 'Signed' : 'Draft'} tone={preview.signed ? 'good' : 'bad'} />
      </Pills>
      <p className="meta">
        The estate is cash, home equity and the property portfolio. Debts die with you; nothing is passed on. Shares are equal
        unless a will says otherwise.
      </p>
      {preview.problem && <p className="meta bad">{preview.problem}</p>}
      <Group title="Name your beneficiaries" meta={`${selected.length} chosen`} collapsible open>
        <div className="will-options">
          {options.map((option) => (
            <label key={option.id} className="will-option">
              <input type="checkbox" checked={selected.includes(option.id)} onChange={() => toggle(option.id)} />
              <span>
                <strong>{option.name}</strong>
                <span className="meta"> · {option.relation}{option.amountHint ? ` · ${option.amountHint}` : ''}</span>
              </span>
            </label>
          ))}
        </div>
        <button data-nav type="button" className="opening-apply" disabled={selected.length === 0} onClick={sign}>
          {preview.signed ? 'Update and sign the will' : 'Sign the will'}
        </button>
        {note && <p className="shift-note">{note}</p>}
      </Group>
      {preview.rows.length > 0 && (
        <Group title="What each would receive" meta={`${Math.round(preview.rows.reduce((sum, row) => sum + row.share, 0) * 100)}%`} collapsible open>
          <div className="property-table" role="table" aria-label="Will shares">
            <div className="property-row head" role="row">
              <span>Beneficiary</span>
              <span>Share</span>
              <span>Amount</span>
            </div>
            {preview.rows.map((row) => (
              <div className="property-row" role="row" key={row.id}>
                <span>{row.id === CHARITY_ID ? 'A charity' : row.name}</span>
                <span>{Math.round(row.share * 100)}%</span>
                <span>{money(row.amount)}</span>
              </div>
            ))}
          </div>
        </Group>
      )}
      <Group title="Why sign it" meta="One click" collapsible>
        <p className="meta">
          Without a will the estate splits between living children. A signed will can include a spouse, a sibling, a close
          friend or a charity — and the shares are honoured exactly.
        </p>
      </Group>
    </div>
  );
}

export const familyTabIds = SUB_TABS.map((tab) => tab.id);
