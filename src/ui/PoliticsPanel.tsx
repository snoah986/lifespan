/**
 * Politics tab: the current office and its real powers, the next rung and what it asks for, elections and
 * appointments, defence orders, war and emergency power, and bills that change live systems.
 *
 * Engine calls live in `paths/politics.ts`; this file is layout, gates and mechanic tags only.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import type { BridgeSpec } from '../engine/bridges';
import { officePowerTags } from '../paths/politicsOffices';
import { WAR_COUNTRIES } from '../systems/war';
import { claimThrone } from '../systems/royalty';
import { officeById } from '../paths/politicsOffices';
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
  lobbyGroup,
  officeChoices,
  politicsCountry,
  nextVoteDay,
  politicsState,
  resignOffice,
  seekAppointment,
  stageCoup,
  startCampaign,
  whipBill,
  whipOdds,
  WHIP_MODES,
} from '../paths/politics';
import { Action, ButtonRow, Facts, Field, Group, LockNote, Meter, PanelHead, Pill, Pills, adultReason } from './kit';
import { byCountry } from '../world/countries';
import { PartyPanel } from './PartyPanel';
import { LawsPanel, RulePanel } from './RulePanel';
import { armyLoyaltyWord } from './partyModel';
import { lawsInForce, moodTags, rulerTitle } from '../systems/lawmaking';
import { statuteOption } from '../systems/statutes';
import { WarPanel } from './WarPanel';
import type { PageId } from './frame/sections';
import { formatDate } from '../engine/calendar';

type PoliticsTab = 'seat' | 'laws' | 'people' | 'power';

export function PoliticsPanel({ game, war = false, onPage, onChange, onBridge, onAutoBridge }: { game: Game; war?: boolean; onPage?: (page: PageId) => void; onChange: () => void; onBridge: (spec: BridgeSpec) => void; onAutoBridge: (spec: BridgeSpec) => void }) {
  const s = game.state;
  const p = politicsState(s);
  const country = politicsCountry(s);
  const [note, setNote] = useState<string>();
  const [picked, setPicked] = useState<PoliticsTab>('seat');

  const age = adultReason(game, 18, 'Standing for office');
  const blocked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const lock = age ?? blocked;
  const office = currentOffice(s);
  const choices = officeChoices(game.sim);
  const campaign = p.campaign;
  const drafts = p.bills.filter((bill) => bill.status === 'draft');
  const passed = p.bills.filter((bill) => bill.status === 'passed').length;
  const liveWars = (s.world?.wars ?? []).filter((war) => war.endedDay === undefined);
  const canBill = canLegislate(s);
  const debateWhy = game.bridgeUnavailable({ kind: 'debate' });

  const apply = (text: string) => {
    setNote(text);
    onChange();
  };

  const tabs: { id: PoliticsTab | 'war'; label: string }[] = [{ id: 'seat', label: p.regime ? 'Your rule' : office ? 'Your seat' : 'Getting elected' }];
  if (!age && (canBill || p.bills.length > 0)) tabs.push({ id: 'laws', label: drafts.length ? `Laws (${drafts.length})` : 'Laws' });
  if (!age && !p.regime) tabs.push({ id: 'people', label: 'People & deals' });
  if (!age && !p.regime && canAttemptCoup(game.sim)) tabs.push({ id: 'power', label: 'Seizing power' });
  tabs.push({ id: 'war', label: liveWars.length ? `War (${liveWars.length})` : 'War' });
  const tab = war ? 'war' : tabs.some((x) => x.id === picked) ? picked : 'seat';

  return (
    <div className="politics-panel">
      <SeatCard game={game} />
      <div className="family-subtabs" role="tablist" aria-label="Politics">
        {tabs.map((x) => (
          <button key={x.id} data-nav type="button" role="tab" aria-selected={tab === x.id} className={`seg${tab === x.id ? ' active' : ''}`} onClick={() => {
            if (x.id !== 'war') setPicked(x.id);
            if ((x.id === 'war') !== war) onPage?.(x.id === 'war' ? 'war' : 'politics');
          }}>
            {x.label}
          </button>
        ))}
      </div>
      {note && <p className="shift-note" role="status">{note}</p>}
      {age && tab === 'seat' && <LockNote title="Not yet">{age} Until then, politics is something that happens on the news.</LockNote>}

      {tab === 'seat' && !age && campaign && (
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

      {tab === 'seat' && !age && !p.regime && (!office || choices.length > 0) && (
        <Group title="The next rung" meta={office ? 'Go higher without giving up your seat; lose, and you keep it' : `${byCountry(country, { UK: 'Wards, Westminster and the cabinet', US: 'Districts, states and the cabinet', DE: 'Districts, the Abgeordnetenhaus, the Bundestag and the cabinet' })}`} >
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

      {!age && !p.regime && s.royalty?.rank !== 'monarch' && tab === 'seat' && officeById(s.politics?.office?.officeId)?.tier === 'executive' && (
        <Group title="A crown of your own" meta="Nobody has ever been voted back out of one" collapsible>
          <Action
            label="Crown yourself"
            hint="Declare a monarchy with yourself on top, and rule by decree. If the army is not behind you, you lose everything the same day."
            reason={lock || undefined}
            onClick={() => apply(claimThrone(game.sim).text)}
          />
        </Group>
      )}

      {tab === 'power' && !age && !p.regime && canAttemptCoup(game.sim) && (
        <Group title="The unthinkable" meta={`Coup readiness ${coupReadiness(game.sim)}`} collapsible open>
          <p className="meta">The army, the street and the money decide whether it works. Win, and there are no more votes: you sign the laws, start the wars and answer to nobody. Lose, and it is prison or worse.</p>
          <ButtonRow>
            <button data-nav type="button" disabled={Boolean(lock)} onClick={() => { try { apply(fundCoup(game.sim, 40)); } catch (error) { apply(error instanceof Error ? error.message : 'The backers were not paid.'); } }}>
              Fund backers · 40 weeks' pay
            </button>
            <button data-nav type="button" className="btn-play" disabled={Boolean(lock)} onClick={() => apply(stageCoup(game.sim).text)}>
              Move against the government
            </button>
          </ButtonRow>
        </Group>
      )}

      {tab === 'seat' && !age && p.regime && <RulePanel game={game} lock={lock} onDone={apply} onLaws={() => setPicked('laws')} />}

      {tab === 'laws' && !age && canBill && <LawsPanel game={game} lock={lock} onDone={apply} />}

      {tab === 'laws' && p.bills
        .filter((bill) => bill.status === 'draft' || !p.regime)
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
                {(bill.law ? moodTags(s, bill.law.id, bill.law.to) : billTags(bill)).map((tag) => (
                  <span className="chip" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
              {bill.law && <p>{statuteOption(bill.law.id, bill.law.to)?.does}</p>}
              <p className="meta">Coalition: {bill.lobby.filter((group) => group !== 'backroom').join(', ') || 'the party alone'}{bill.lobby.includes('backroom') ? ' · back rooms worked' : ''}</p>
              <Meter label="Approval" value={bill.approval} tone="good" />
              <Meter label="Discipline" value={bill.discipline} tone="accent" />
              {bill.status === 'draft' && !age && p.regime && (
                <Action label="Sign it" hint="There is nobody left to vote on it." primary reason={blocked} onClick={() => { whipBill(game.sim, bill.id, 'whip'); apply(`Signed: ${bill.title}.`); }} />
              )}
              {bill.status === 'draft' && !age && !p.regime && (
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
              {bill.status === 'draft' && !age && !p.regime && (
                <div className="whip-modes">
                  {WHIP_MODES.map((mode) => (
                    <Action
                      key={mode.id}
                      label={`${mode.label} · ${Math.round(whipOdds(game.sim, bill.id, mode.id) * 100)}% to pass`}
                      hint={mode.hint}
                      tags={bill.law ? mode.tags.filter((tag) => tag !== 'Watered down' && tag !== 'Full effect') : mode.tags}
                      reason={blocked}
                      onClick={() => apply(whipBill(game.sim, bill.id, mode.id) ? `${bill.title} passes.` : `${bill.title} is defeated.`)}
                    />
                  ))}
                </div>
              )}
            </Group>
          );
        })}

      {tab === 'laws' && !age && canBill && !p.regime && drafts.length > 0 && (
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

      {tab === 'people' && office && (
        <Group title="Favours" meta="Each one is a crime somebody else knows about">
          <div className="acts">
            <Action label="Buy access" hint="24 weeks’ pay. An official remembers your name at the right moment." reason={lock} onClick={() => apply(bribeOfficial(game.sim, 'official').text)} />
            <Action label="Pay a judge" hint={`24 weeks’ pay. The next charge against you or your people is thrown out, once.${s.ventures?.bribed.judges ? ` ${s.ventures.bribed.judges} on the payroll.` : ''}`} reason={lock} onClick={() => apply(bribeOfficial(game.sim, 'judge').text)} />
          </div>
        </Group>
      )}
      {tab === 'people' && <PartyPanel game={game} onChange={onChange} />}
      {tab === 'seat' && !age && office && !p.regime && (
        <ButtonRow>
          <button data-nav type="button" disabled={Boolean(lock)} onClick={() => apply(resignOffice(game.sim))}>Resign as {office.title}</button>
        </ButtonRow>
      )}
      {tab === 'war' && <WarPanel game={game} onChange={onChange} />}

    </div>
  );
}

const MOOD = (n: number) => (n >= 65 ? 'They like you' : n >= 50 ? 'They mostly like you' : n >= 38 ? 'They are not sure about you' : n >= 25 ? 'They are tired of you' : 'They want you gone');
const PARTY_MOOD = (n: number) => (n >= 60 ? 'Behind you' : n >= 35 ? 'Watching you' : 'Looking for somebody else');

/** The top of the page: the office really held (or the nearest one), the next vote, and what is waiting. */
export function SeatCard({ game }: { game: Game }) {
  const s = game.state;
  const p = politicsState(s);
  const office = currentOffice(s);
  const vote = nextVoteDay(s);
  const drafts = p.bills.filter((bill) => bill.status === 'draft');
  const wars = (s.world?.wars ?? []).filter((w) => w.endedDay === undefined);
  const first = !office && !p.campaign && !p.regime && game.age >= 18 ? officeChoices(game.sim).find((c) => c.office.entry === 'election' && c.gate.open)?.office : undefined;
  const title = p.regime ? rulerTitle(s) : office ? office.title : p.campaign ? `Standing for ${p.campaign.office}` : 'You hold no office';
  const line = p.regime
    ? `In power since ${formatDate(p.regime.since)}. No parliament, no opposition and no next election. What you sign is the law.`
    : office
      ? `${p.office?.party ?? 'Independent'}, in office since ${formatDate(p.office!.from)}. ${office.note}`
      : p.campaign
        ? `${p.campaign.district}, ${p.campaign.party ?? 'Independent'}.`
        : first
          ? `The nearest open seat: ${first.title}. ${first.note}`
          : game.age < 18 ? 'You can stand from 18.' : 'No seat is open to you yet.';
  const facts: [string, string][] = [];
  if (p.campaign) facts.push(['Next vote', 'When you call the count']);
  else if (vote !== undefined) facts.push(['Next vote', formatDate(vote)]);
  else if (office && !p.regime) facts.push(['Next vote', 'None. You serve until you are moved']);
  if (p.regime) {
    facts.push(['The public', MOOD(p.standing.approval)]);
    facts.push(['The army', armyLoyaltyWord(p.forces.loyalty)]);
    facts.push(['Laws you signed', String(lawsInForce(s).filter((l) => l.by === 'decree').length)]);
  } else if (office) facts.push(['The voters', MOOD(p.standing.approval)]);
  if (office && !p.regime && p.office?.party !== 'Independent') facts.push(['Your party', PARTY_MOOD(p.standing.party)]);
  if (office && p.standing.scandal >= 20) facts.push(['The papers', p.standing.scandal >= 50 ? 'Running a story about you' : 'Asking questions']);
  const desk = [
    ...drafts.map((bill) => `${bill.title}: waiting for its vote`),
    ...wars.map((w) => `War with ${WAR_COUNTRIES.find((c) => c.id === w.targetId)?.name ?? 'an enemy'}: ${w.casualties.toLocaleString('en-GB')} dead`),
    ...(vote !== undefined && vote - s.day <= 365 ? ['Your seat is up within the year'] : []),
  ];
  return (
    <section className="seat-card" aria-label="Your place in politics">
      <h2>{title}</h2>
      <p>{line}</p>
      {facts.length > 0 && <Facts rows={facts} />}
      {desk.length > 0 && (
        <>
          <h3>On your desk</h3>
          <ul>{desk.map((d) => <li key={d}>{d}</li>)}</ul>
        </>
      )}
    </section>
  );
}
