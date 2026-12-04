/**
 * Politics tab: plan a campaign, face debates, draft bills, work the back rooms and whip the vote.
 * Engine calls are unchanged (paths/politics.ts and the bridges); this is layout and eligibility only.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import type { BridgeSpec } from '../engine/bridges';
import { draftBill, planCampaign, whipBill } from '../paths/politics';
import { Action, ButtonRow, Field, Group, LockNote, Meter, PanelHead, Pill, Pills, adultReason } from './kit';

const OFFICES = ['Councillor', 'MP', 'Mayor', 'Congressional seat'];

export function PoliticsPanel({ game, onChange, onBridge, onAutoBridge }: { game: Game; onChange: () => void; onBridge: (spec: BridgeSpec) => void; onAutoBridge: (spec: BridgeSpec) => void }) {
  const s = game.state;
  const [office, setOffice] = useState('Councillor');
  const [district, setDistrict] = useState(s.city === 'london' ? 'London constituency' : 'New York district');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState<string>();
  const p = s.politics ?? { bills: [] };
  const camp = p.campaign;
  const age = adultReason(game, 18, 'Standing for office');
  const blocked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const lock = age ?? blocked;
  const drafts = p.bills.filter((b) => b.status === 'draft');
  const debateWhy = game.bridgeUnavailable({ kind: 'debate' });

  return (
    <div className="politics-panel">
      <PanelHead kicker="Politics" title="Campaign & parliament">
        <Pills>
          {camp ? <Pill label="Support" value={`${Math.round(camp.support)}%`} tone={camp.support >= 50 ? 'good' : camp.support < 30 ? 'bad' : 'neutral'} /> : <Pill value="No campaign" />}
          <Pill label="Bills" value={`${drafts.length} draft · ${p.bills.filter((b) => b.status === 'passed').length} passed`} />
        </Pills>
      </PanelHead>
      {note && <p className="shift-note">{note}</p>}
      {age && <LockNote title="Not yet">{age} Until then, politics is something that happens on the news.</LockNote>}

      {!age && camp && (
        <Group title={`${camp.office} · ${camp.district}`} meta={camp.funding} tone="active">
          <Meter label="Support" value={camp.support} tone={camp.support >= 50 ? 'good' : 'accent'} word={`${Math.round(camp.support)}%`} />
          <Meter label="Ground game" value={camp.groundGame} tone="accent" />
          <Meter label="Media" value={camp.media} tone="accent" />
          {camp.planks.length > 0 && (
            <div className="chips">
              {camp.planks.map((x) => (
                <span className="chip" key={x}>
                  {x}
                </span>
              ))}
            </div>
          )}
          <h4>Debate</h4>
          {debateWhy && !blocked ? (
            <p className="meta">{debateWhy}</p>
          ) : (
            <ButtonRow>
              <button data-nav type="button" className="btn-play" disabled={Boolean(lock)} title={lock} onClick={() => onBridge({ kind: 'debate' })}>
                Face the debate
              </button>
              <button data-nav type="button" disabled={Boolean(lock)} onClick={() => onAutoBridge({ kind: 'debate' })}>
                Debate on the record
              </button>
            </ButtonRow>
          )}
        </Group>
      )}

      {!age && (
        <Group title={camp ? 'Relaunch the campaign' : 'Launch a campaign'} collapsible open={!camp}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              planCampaign(game.sim, { office, district, planks: ['housing', 'crime', 'health'], funding: 'grassroots', groundGame: 65, media: 35 });
              setNote(`Campaign launched for ${office} in ${district}.`);
              onChange();
            }}
          >
            <div className="fields">
              <Field label="Office">
                <select data-nav value={office} onChange={(e) => setOffice(e.target.value)}>
                  {OFFICES.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </Field>
              <Field label={s.region === 'uk' ? 'Constituency or ward' : 'District'}>
                <input data-nav value={district} onChange={(e) => setDistrict(e.target.value)} maxLength={60} />
              </Field>
            </div>
            <Action primary submit label="Launch the platform" hint="Housing, crime and health; grassroots money and a strong ground game." reason={blocked ?? (district.trim() ? undefined : 'Name the seat you are standing for.')} />
          </form>
        </Group>
      )}

      {!age && (
        <Group title="Draft a bill" collapsible open={p.bills.length === 0}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              draftBill(game.sim, { title, clauses: ['housing', 'health'], lobby: ['unions', 'business'], discipline: 65 });
              setTitle('');
              onChange();
            }}
          >
            <div className="fields">
              <Field label="Bill title" wide>
                <input data-nav value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Homes and Opportunity Bill" maxLength={90} />
              </Field>
            </div>
            <Action submit label="Table the draft" hint="Housing and health clauses, with unions and business in the coalition." reason={blocked} />
          </form>
        </Group>
      )}

      {p.bills
        .slice()
        .reverse()
        .map((b) => {
          const lobbyWhy = game.bridgeUnavailable({ kind: 'lobby', billId: b.id });
          return (
            <Group key={b.id} title={b.title} meta={<span className={`status ${b.status === 'passed' ? 'status-good' : b.status === 'failed' ? 'status-bad' : 'status-accent'}`}>{b.status}</span>} collapsible open={b.status === 'draft'}>
              <div className="chips">
                {b.clauses.map((x) => (
                  <span className="chip" key={x}>
                    {x}
                  </span>
                ))}
              </div>
              <p className="meta">Coalition: {b.lobby.filter((x) => x !== 'backroom').join(', ') || 'the party alone'}{b.lobby.includes('backroom') ? ' · back rooms worked' : ''}</p>
              <Meter label="Approval" value={b.approval} tone="good" />
              <Meter label="Discipline" value={b.discipline} tone="accent" />
              {b.status === 'draft' && !age && (
                <ButtonRow>
                  {!lobbyWhy && (
                    <>
                      <button data-nav type="button" className="btn-play" disabled={Boolean(blocked)} onClick={() => onBridge({ kind: 'lobby', billId: b.id })}>
                        Work the back rooms
                      </button>
                      <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => onAutoBridge({ kind: 'lobby', billId: b.id })}>
                        Lobby on reputation
                      </button>
                    </>
                  )}
                  <button
                    data-nav
                    type="button"
                    disabled={Boolean(blocked)}
                    onClick={() => {
                      setNote(whipBill(game.sim, b.id) ? `${b.title} passes.` : `${b.title} is defeated.`);
                      onChange();
                    }}
                  >
                    Whip the vote
                  </button>
                </ButtonRow>
              )}
            </Group>
          );
        })}
    </div>
  );
}
