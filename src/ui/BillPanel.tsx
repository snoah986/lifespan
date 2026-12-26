/** A law on its way to a vote: how the vote looks today, who could be won round, and the vote itself. */
import type { Game } from '../engine/game';
import { formatDate } from '../engine/calendar';
import { fullName } from '../engine/sim';
import type { BillRecord } from '../engine/state';
import { GROUP_NAME, LOBBY_GROUPS, PERSUASIONS, WHIP_MODES, billTags, groupBacks, likelyVotes, lobbyGroup, persuade, whipBill, whipOdds } from '../paths/politics';
import { moodTags } from '../systems/lawmaking';
import { statuteById, statuteOption } from '../systems/statutes';
import { PersonLink } from './frame/Profiles';
import { Action, Group, Meter } from './kit';

export const billName = (bill: BillRecord): string => {
  const law = bill.law && statuteById(bill.law.id);
  if (!bill.law || !law) return bill.title;
  return bill.law.to === 'as_is' ? `${law.title}: put it back how it was` : `${law.title}: ${statuteOption(law.id, bill.law.to)!.label.toLowerCase()}`;
};

const outlook = (odds: number) => (odds >= 0.75 ? 'You should win this.' : odds >= 0.55 ? 'You would probably win, but not by much.' : odds >= 0.4 ? 'It could go either way.' : 'You would probably lose.');

export function BillPanel({ game, bill, lock, onDone }: { game: Game; bill: BillRecord; lock?: string; onDone: (text: string) => void }) {
  const { sim } = game;
  const s = game.state;
  const name = billName(bill);
  if (bill.status !== 'draft') return (
    <Group title={name} meta={`${bill.status === 'passed' ? 'You won the vote' : 'You lost the vote'}, ${formatDate(bill.day, s.region)}`} collapsible open={false}>
      <p className="meta">{bill.law ? statuteOption(bill.law.id, bill.law.to)?.does : billTags(bill).join(', ')}</p>
    </Group>
  );
  const odds = whipOdds(sim, bill.id);
  const votes = likelyVotes(odds);
  const doubter = bill.doubterId ? s.npcs[bill.doubterId] : undefined;
  const talked = bill.lobby.includes('backroom');
  const friends = LOBBY_GROUPS.filter((g) => groupBacks(g, bill.area, bill.direction));
  const against = LOBBY_GROUPS.filter((g) => !friends.includes(g));
  return (
    <Group title={name} meta="Waiting for its vote" tone="active">
      <p>{bill.law ? statuteOption(bill.law.id, bill.law.to)?.does : ''}</p>
      <div className="chips">{(bill.law ? moodTags(s, bill.law.id, bill.law.to) : billTags(bill)).map((tag) => <span className="chip" key={tag}>{tag}</span>)}</div>
      <Meter label="Votes for it today" value={votes} tone={votes >= 51 ? 'good' : 'accent'} word={`About ${votes} in every 100. You need 51`} />
      <p><strong>{outlook(odds)}</strong></p>

      <h4>1. Win people round</h4>
      {friends.length > 0 && (
        <div className="acts">
          {friends.map((g) => (
            <Action key={g} label={`Ask ${GROUP_NAME[g].toLowerCase()} to back it`} hint="They like this one." tags={['More votes', '−Your party']} reason={bill.lobby.includes(g) ? 'They are helping already.' : lock} onClick={() => onDone(lobbyGroup(sim, bill.id, g).text)} />
          ))}
        </div>
      )}
      <p className="meta">{against.length === LOBBY_GROUPS.length ? 'None of the big groups will help with this one.' : `No help from ${against.map((g) => GROUP_NAME[g].toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' or $1')}.`}</p>
      {talked ? <p className="meta">You have talked to {doubter ? <PersonLink id={doubter.id}>{fullName(doubter)}</PersonLink> : 'the ones who were not sure'}.</p> : (
        <>
          <p>{doubter ? <><PersonLink id={doubter.id}>{fullName(doubter)}</PersonLink> is on your side, but is not sure about this.</> : 'Some people on your own side are not sure about this.'} You get one talk.</p>
          <div className="acts">
            {PERSUASIONS.map((x) => <Action key={x.id} label={x.label} hint={x.hint} tags={x.tags} reason={lock} onClick={() => onDone(persuade(sim, bill.id, x.id).text)} />)}
          </div>
        </>
      )}

      <h4>2. Hold the vote</h4>
      <div className="acts">
        {WHIP_MODES.map((mode) => (
          <Action
            key={mode.id}
            primary={mode.id === 'whip'}
            label={mode.label}
            hint={mode.hint}
            tag={`${Math.round(whipOdds(sim, bill.id, mode.id) * 100)}% to win`}
            tags={bill.law ? mode.tags.filter((tag) => tag !== 'Watered down' && tag !== 'Full effect') : mode.tags}
            reason={lock}
            onClick={() => onDone(whipBill(sim, bill.id, mode.id) ? `You won. ${name} is the law from today.` : `You lost the vote on ${name.toLowerCase()}.`)}
          />
        ))}
      </div>
    </Group>
  );
}
