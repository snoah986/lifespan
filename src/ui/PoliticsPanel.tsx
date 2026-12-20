/**
 * Politics tab: the current office and its real powers, the next rung and what it asks for, elections and
 * appointments, defence orders, war and emergency power, and bills that change live systems.
 *
 * Engine calls live in `paths/politics.ts`; this file is layout, gates and mechanic tags only.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import type { BridgeSpec } from '../engine/bridges';
import { BILL_OPTIONS, officePowerTags, type BillArea, type BillDirection } from '../paths/politicsOffices';
import { WAR_COUNTRIES } from '../systems/war';
import {
  LOBBY_GROUPS,
  abandonCampaign,
  bankrollCampaign,
  bribeOfficial,
  billTags,
  campaignMajor,
  canAttemptCoup,
  canLegislate,
  chamberName,
  contestElection,
  coupReadiness,
  fundCoup,
  currentOffice,
  defenceOrder,
  declareWar,
  draftBill,
  endWar,
  launchStrike,
  lobbyGroup,
  martialLaw,
  officeChoices,
  officePowers,
  politicsCountry,
  politicsState,
  purgeRivals,
  resignOffice,
  seekAppointment,
  stageCoup,
  startCampaign,
  whipBill,
  whipOdds,
  WHIP_MODES,
  type DefenceOrder,
  type LobbyGroup,
} from '../paths/politics';
import { Action, ButtonRow, Field, Group, LockNote, Meter, PanelHead, Pill, Pills, adultReason } from './kit';
import { byCountry } from '../world/countries';
import { PartyPanel } from './PartyPanel';

const DEFENCE_ORDERS: { id: DefenceOrder; label: string; hint: string }[] = [
  { id: 'recruit', label: 'Recruit', hint: '+4,000 troops, more budget, readiness dips.' },
  { id: 'readiness', label: 'Buy readiness', hint: 'Exercises, spares and fuel. The force works.' },
  { id: 'domestic', label: 'Buy at home', hint: 'Dearer kit, jobs in the constituency, party credit.' },
  { id: 'import', label: 'Buy abroad', hint: 'Faster and cheaper, and a procurement story.' },
  { id: 'morale', label: 'Tour the bases', hint: 'Morale and loyalty, for a price.' },
  { id: 'budget_up', label: 'Ask for more', hint: '+2 weeks of budget, approval and party cost.' },
  { id: 'budget_down', label: 'Give some back', hint: 'A peace dividend, and a colder officer corps.' },
];

export function PoliticsPanel({ game, onChange, onBridge, onAutoBridge }: { game: Game; onChange: () => void; onBridge: (spec: BridgeSpec) => void; onAutoBridge: (spec: BridgeSpec) => void }) {
  if (game.age < 18) return (
    <div className="youth-command-board">
      <PanelHead kicker="Politics · Heir prep" title="Learn before you lead" />
      <div className="board-grid">
        <Group title="Youth council"><p>Build a record at school and in your neighbourhood. Office, campaigns and political deals open at 18.</p></Group>
        <Group title="What opens later"><p>Local office · elections · bills · cabinet work</p></Group>
      </div>
    </div>
  );
  const s = game.state;
  const p = politicsState(s);
  const country = politicsCountry(s);
  const [note, setNote] = useState<string>();
  const [area, setArea] = useState<BillArea>('housing');
  const [direction, setDirection] = useState<BillDirection>('tenants');
  const [lobby, setLobby] = useState<LobbyGroup>('unions');
  const [billTitle, setBillTitle] = useState('');
  const [defence, setDefence] = useState<DefenceOrder>('readiness');
  const [target, setTarget] = useState(WAR_COUNTRIES[0]!.id);

  const age = adultReason(game, 18, 'Standing for office');
  const blocked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const lock = age ?? blocked;
  const office = currentOffice(s);
  const powers = officePowers(s);
  const choices = officeChoices(game.sim);
  const campaign = p.campaign;
  const drafts = p.bills.filter((bill) => bill.status === 'draft');
  const passed = p.bills.filter((bill) => bill.status === 'passed').length;
  const liveWars = (s.world?.wars ?? []).filter((war) => war.endedDay === undefined);
  const canBill = canLegislate(s);
  const debateWhy = game.bridgeUnavailable({ kind: 'debate' });
  const billOptions = BILL_OPTIONS.filter((option) => option.area === area);
  const pickedBill = billOptions.find((option) => option.direction === direction) ?? billOptions[0]!;
  const previewTags = billTags({ area: pickedBill.area, direction: pickedBill.direction, lobby: [lobby], discipline: 65 });

  const apply = (text: string) => {
    setNote(text);
    onChange();
  };

  return (
    <div className="politics-panel">
      <PanelHead kicker="Politics" title={office ? office.title : campaign ? 'On the stump' : p.regime ? 'Emergency powers' : 'The ladder'}>
        <Pills>
          {office && <Pill label="Approval" value={`${Math.round(p.standing.approval)}%`} tone={p.standing.approval >= 50 ? 'good' : p.standing.approval < 30 ? 'bad' : 'neutral'} />}
          {office && <Pill label="Party" value={`${Math.round(p.standing.party)}`} tone={p.standing.party >= 50 ? 'good' : p.standing.party < 25 ? 'bad' : 'neutral'} />}
          {p.standing.scandal > 0 && <Pill label="Scandal" value={`${Math.round(p.standing.scandal)}`} tone={p.standing.scandal >= 40 ? 'bad' : 'neutral'} />}
          {campaign && <Pill label="Support" value={`${Math.round(campaign.support)}%`} tone={campaign.support >= 50 ? 'good' : 'neutral'} />}
          <Pill label="Bills" value={`${drafts.length} draft · ${passed} passed`} />
          {p.regime && <Pill value="Dictatorship" tone="bad" />}
        </Pills>
      </PanelHead>
      {note && <p className="shift-note">{note}</p>}
      {age && <LockNote title="Not yet">{age} Until then, politics is something that happens on the news.</LockNote>}

      {!age && office && (
        <Group title={`${office.title} · ${p.office?.party ?? 'Independent'}`} meta={<span className="chips">{officePowerTags(office).map((tag) => <span className="chip" key={tag}>{tag}</span>)}</span>} tone="active">
          <Meter label="Approval" value={p.standing.approval} tone={p.standing.approval >= 50 ? 'good' : 'accent'} word={`${Math.round(p.standing.approval)}%`} />
          <Meter label="Party standing" value={p.standing.party} tone="accent" word={`${Math.round(p.standing.party)}`} />
          <p className="meta">{office.note} You sit for {office.seat === 'cabinet' ? 'a cabinet table' : office.seat}; {chamberName(s)} decides the rest.</p>
          <ButtonRow>
            <button data-nav type="button" disabled={Boolean(lock)} onClick={() => { const result = bribeOfficial(game.sim, 'official'); apply(result.text); }}>
              Buy access · 24 weeks' pay
            </button>
            <button data-nav type="button" disabled={Boolean(lock)} title="A bought judge throws out the next charge against you or your people, once." onClick={() => { const result = bribeOfficial(game.sim, 'judge'); apply(result.text); }}>
              Pay a judge · 24 weeks' pay{s.ventures?.bribed.judges ? ` · ${s.ventures.bribed.judges} on the payroll` : ''}
            </button>
            <button
              data-nav
              type="button"
              disabled={Boolean(lock)}
              onClick={() => {
                const result = resignOffice(game.sim);
                apply(result);
              }}
            >
              Resign
            </button>
          </ButtonRow>
        </Group>
      )}

      {!age && campaign && (
        <Group title={`${campaign.office} · ${campaign.district}`} meta={campaign.party ?? campaign.funding} tone="active">
          <Meter label="Support" value={campaign.support} tone={campaign.support >= 50 ? 'good' : 'accent'} word={`${Math.round(campaign.support)}%`} />
          <Meter label="Ground game" value={campaign.groundGame} tone="accent" />
          <Meter label="Media" value={campaign.media} tone="accent" />
          <div className="chips">
            {campaign.planks.map((plank) => (
              <span className="chip" key={plank}>
                {plank}
              </span>
            ))}
            <span className="chip">{campaignMajor(campaign) ? 'National debate' : 'Local debate'}</span>
          </div>
          <ButtonRow>
            <button data-nav type="button" disabled={Boolean(lock)} onClick={() => { try { apply(bankrollCampaign(game.sim, 20)); } catch (error) { apply(error instanceof Error ? error.message : 'The donation was not accepted.'); } }}>
              Add a donor · 20 weeks' pay
            </button>
            <button
              data-nav
              type="button"
              className="btn-play"
              disabled={Boolean(lock ?? debateWhy)}
              title={lock ?? debateWhy}
              onClick={() => onBridge({ kind: 'debate' })}
            >
              Face the debate
            </button>
            <button data-nav type="button" disabled={Boolean(lock ?? debateWhy)} onClick={() => onAutoBridge({ kind: 'debate' })}>
              Debate on the record
            </button>
            <button
              data-nav
              type="button"
              className="btn-play"
              disabled={Boolean(lock)}
              onClick={() => {
                const result = contestElection(game.sim);
                apply(`${result.won ? 'Won' : 'Lost'} in ${campaign.district} on ${result.support}% support. ${result.text}`);
              }}
            >
              Contest the election
            </button>
            <button data-nav type="button" disabled={Boolean(lock)} onClick={() => apply(abandonCampaign(game.sim))}>
              Stand down
            </button>
          </ButtonRow>
        </Group>
      )}

      {!age && !p.regime && (!office || choices.length > 0) && (
        <Group title="The next rung" meta={office ? 'Go higher without giving up your seat; lose, and you keep it' : `${byCountry(country, { UK: 'Wards, Westminster and the cabinet', US: 'Districts, states and the cabinet', DE: 'Districts, the Abgeordnetenhaus, the Bundestag and the cabinet' })}`} collapsible open={!office}>
          {choices.length === 0 && <p className="meta">No seat is open to you yet. Build credibility, a party base, or the money to buy one.</p>}
          {choices.map(({ office: option, gate }) => (
            <div className="gate-row" key={option.id}>
              <div className="chips">
                <span className="chip">{option.title}</span>
                <span className="chip">{option.seat}</span>
                {officePowerTags(option).map((tag) => (
                  <span className="chip" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
              <p className="meta">
                {option.note}{' '}
                {gate.open
                  ? option.entry === 'appointment'
                    ? 'The leader’s reshuffle could reach you.'
                    : 'The seat is open; the campaign would start now.'
                  : `Blocked: ${gate.blockers.join(', ')}.`}
              </p>
              <ButtonRow>
                {option.entry === 'election' ? (
                  <button
                    data-nav
                    type="button"
                    className="btn-play"
                    disabled={Boolean(lock ?? (gate.open ? undefined : gate.blockers.join(', ')))}
                    title={gate.blockers.join(', ')}
                    onClick={() => {
                      try {
                        const started = startCampaign(game.sim, { officeId: option.id, funding: 'grassroots', groundGame: 62, media: 38 });
                        apply(`Campaign launched: ${started.office} in ${started.district}.`);
                      } catch (error) {
                        apply(error instanceof Error ? error.message : 'That campaign cannot start.');
                      }
                    }}
                  >
                    Stand for {option.short}
                  </button>
                ) : (
                  <button
                    data-nav
                    type="button"
                    className="btn-play"
                    disabled={Boolean(lock ?? (gate.open ? undefined : gate.blockers.join(', ')))}
                    title={gate.blockers.join(', ')}
                    onClick={() => {
                      try {
                        const result = seekAppointment(game.sim, option.id);
                        apply(result.text);
                      } catch (error) {
                        apply(error instanceof Error ? error.message : 'No appointment is available.');
                      }
                    }}
                  >
                    Seek the post
                  </button>
                )}
              </ButtonRow>
            </div>
          ))}
        </Group>
      )}

      {!age && office && powers.includes('defence') && (
        <Group title="The ministry" meta="Recruitment, kit and the budget line" collapsible open>
          <div className="fields">
            <Field label="Order">
              <select data-nav value={defence} onChange={(e) => setDefence(e.target.value as DefenceOrder)}>
                {DEFENCE_ORDERS.map((order) => (
                  <option key={order.id} value={order.id}>
                    {order.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <p className="meta">{DEFENCE_ORDERS.find((order) => order.id === defence)?.hint}</p>
          <div className="chips">
            <span className="chip">{Math.round(p.forces.readiness)} readiness</span>
            <span className="chip">{Math.round(p.forces.morale)} morale</span>
            <span className="chip">{Math.round(p.forces.loyalty)} loyalty</span>
            <span className="chip">{p.forces.budgetWeeks} weeks</span>
            <span className="chip">{p.forces.troops.toLocaleString('en-GB')} troops</span>
          </div>
          <ButtonRow>
            <button
              data-nav
              type="button"
              className="btn-play"
              disabled={Boolean(lock)}
              onClick={() => {
                const result = defenceOrder(game.sim, defence);
                apply(result.text);
              }}
            >
              Sign the order
            </button>
          </ButtonRow>
        </Group>
      )}

      {!age && powers.includes('war') && (
        <Group title="War and the world" meta={`Tension ${Math.round(s.world?.tension ?? 20)} · ${liveWars.length} war${liveWars.length === 1 ? '' : 's'}`} collapsible open={liveWars.length > 0}>
          <div className="fields">
            <Field label="Country">
              <select data-nav value={target} onChange={(e) => setTarget(e.target.value)}>
                {WAR_COUNTRIES.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <ButtonRow>
            <button
              data-nav
              type="button"
              className="btn-play"
              disabled={Boolean(lock)}
              onClick={() => {
                const result = declareWar(game.sim, target);
                apply(result.ok ? result.text : result.reason ?? result.text);
              }}
            >
              Declare war
            </button>
            <button
              data-nav
              type="button"
              disabled={Boolean(lock)}
              onClick={() => {
                const result = launchStrike(game.sim, target);
                apply(result.ok ? result.text : result.reason ?? result.text);
              }}
            >
              Limited strike
            </button>
          </ButtonRow>
          {liveWars.map((war) => (
            <div className="gate-row" key={war.id}>
              <Meter label={`Weariness · ${WAR_COUNTRIES.find((option) => option.id === war.targetId)?.name ?? war.targetId}`} value={war.weariness} tone={war.weariness >= 55 ? 'bad' : 'accent'} word={`${Math.round(war.weariness)}`} />
              <p className="meta">{war.casualties.toLocaleString('en-GB')} dead so far.</p>
              <ButtonRow>
                <button data-nav type="button" disabled={Boolean(lock)} onClick={() => apply(endWar(game.sim, war.id).text)}>
                  End the war
                </button>
              </ButtonRow>
            </div>
          ))}
        </Group>
      )}

      {!age && (p.regime || canAttemptCoup(game.sim)) && (
        <Group title={p.regime ? 'Emergency powers' : 'The unthinkable'} meta={p.regime ? 'Martial law, purges and the loyalty of the army' : `Coup readiness ${coupReadiness(game.sim)}`} collapsible open={Boolean(p.regime)}>
          {!p.regime && <p className="meta">The army, the street and the money decide whether it works. Readiness comes from loyalty, unrest, a crew of scale and funds.</p>}
          {p.regime && (
            <div className="chips">
              <span className="chip">{p.regime.martialLaw ? 'Martial law in force' : 'No martial law'}</span>
              <span className="chip">{p.regime.purges} purges</span>
              <span className="chip">{Math.round(p.forces.loyalty)} army loyalty</span>
            </div>
          )}
          <ButtonRow>
            {!p.regime && (
              <button data-nav type="button" disabled={Boolean(lock)} onClick={() => { try { apply(fundCoup(game.sim, 40)); } catch (error) { apply(error instanceof Error ? error.message : 'The backers were not paid.'); } }}>
                Fund backers · 40 weeks' pay
              </button>
            )}
            {!p.regime && (
              <button
                data-nav
                type="button"
                className="btn-play"
                disabled={Boolean(lock)}
                onClick={() => {
                  const result = stageCoup(game.sim);
                  apply(result.attempted ? result.text : result.text);
                }}
              >
                Move against the government
              </button>
            )}
            {p.regime && (
              <>
                <button data-nav type="button" disabled={Boolean(lock)} onClick={() => apply(martialLaw(game.sim, !p.regime?.martialLaw).text)}>
                  {p.regime.martialLaw ? 'Lift martial law' : 'Declare martial law'}
                </button>
                <button data-nav type="button" disabled={Boolean(lock)} onClick={() => apply(purgeRivals(game.sim).text)}>
                  Purge rivals
                </button>
              </>
            )}
          </ButtonRow>
        </Group>
      )}

      {!age && canBill && (
        <Group title="Draft a bill" meta="It changes a live system, not just the mood" collapsible open={drafts.length === 0}>
          <div className="fields">
            <Field label="Area">
              <select
                data-nav
                value={area}
                onChange={(e) => {
                  const next = e.target.value as BillArea;
                  setArea(next);
                  setDirection(BILL_OPTIONS.find((option) => option.area === next)!.direction);
                }}
              >
                <option value="housing">Housing & property</option>
                <option value="policing">Crime, policing & justice</option>
                <option value="economy">Business, tax & economy</option>
                <option value="health">Health, welfare & services</option>
              </select>
            </Field>
            <Field label="Direction">
              <select data-nav value={direction} onChange={(e) => setDirection(e.target.value as BillDirection)}>
                {billOptions.map((option) => (
                  <option key={option.direction} value={option.direction}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Court a group">
              <select data-nav value={lobby} onChange={(e) => setLobby(e.target.value as LobbyGroup)}>
                {LOBBY_GROUPS.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Bill title" wide>
              <input data-nav value={billTitle} onChange={(e) => setBillTitle(e.target.value)} placeholder="Homes and Opportunity Bill" maxLength={90} />
            </Field>
          </div>
          <p className="meta">{pickedBill.hint}</p>
          <div className="chips">
            {previewTags.map((tag) => (
              <span className="chip" key={tag}>
                {tag}
              </span>
            ))}
          </div>
          <Action
            submit
            label="Table the draft"
            hint="Then lobby, whip and live with the result."
            reason={lock}
            onClick={() => {
              try {
                draftBill(game.sim, { title: billTitle, area: pickedBill.area, direction: pickedBill.direction, lobby: [lobby], discipline: 65 });
                setBillTitle('');
                apply('Bill tabled. The whips are counting.');
              } catch (error) {
                apply(error instanceof Error ? error.message : 'That bill cannot be tabled.');
              }
            }}
          />
        </Group>
      )}

      {p.bills
        .slice()
        .reverse()
        .map((bill) => {
          const lobbyWhy = game.bridgeUnavailable({ kind: 'lobby', billId: bill.id });
          return (
            <Group
              key={bill.id}
              title={bill.title}
              meta={<span className={`status ${bill.status === 'passed' ? 'status-good' : bill.status === 'failed' ? 'status-bad' : 'status-accent'}`}>{bill.status}</span>}
              collapsible
              open={bill.status === 'draft'}
            >
              <div className="chips">
                {billTags(bill).map((tag) => (
                  <span className="chip" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
              <p className="meta">Coalition: {bill.lobby.filter((group) => group !== 'backroom').join(', ') || 'the party alone'}{bill.lobby.includes('backroom') ? ' · back rooms worked' : ''}</p>
              <Meter label="Approval" value={bill.approval} tone="good" />
              <Meter label="Discipline" value={bill.discipline} tone="accent" />
              {bill.status === 'draft' && !age && (
                <ButtonRow>
                  {!lobbyWhy && (
                    <>
                      <button data-nav type="button" className="btn-play" disabled={Boolean(blocked)} onClick={() => onBridge({ kind: 'lobby', billId: bill.id })}>
                        Work the back rooms
                      </button>
                      <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => onAutoBridge({ kind: 'lobby', billId: bill.id })}>
                        Lobby on reputation
                      </button>
                    </>
                  )}
                </ButtonRow>
              )}
              {bill.status === 'draft' && !age && (
                <div className="whip-modes">
                  {WHIP_MODES.map((mode) => (
                    <Action
                      key={mode.id}
                      label={`${mode.label} · ${Math.round(whipOdds(game.sim, bill.id, mode.id) * 100)}% to pass`}
                      hint={mode.hint}
                      tags={mode.tags}
                      reason={blocked}
                      onClick={() => apply(whipBill(game.sim, bill.id, mode.id) ? `${bill.title} passes.` : `${bill.title} is defeated.`)}
                    />
                  ))}
                </div>
              )}
            </Group>
          );
        })}

      {!age && canBill && drafts.length > 0 && (
        <Group title="Work the corridors" meta="A favour spent is a vote earned, and a favour owed" collapsible>
          <ButtonRow>
            {LOBBY_GROUPS.map((group) => (
              <button
                key={group}
                data-nav
                type="button"
                disabled={Boolean(lock ?? (drafts[0] ? undefined : 'No draft to lobby'))}
                onClick={() => {
                  const draft = drafts[0]!;
                  apply(lobbyGroup(game.sim, draft.id, group).text);
                }}
              >
                Court {group}
              </button>
            ))}
          </ButtonRow>
          <p className="meta">Each group costs party standing. Groups that like the bill add to the whip count.</p>
        </Group>
      )}

      {!age && <PartyPanel game={game} onChange={onChange} />}

    </div>
  );
}
