/**
 * Military tab (B-WS-03, docs/WORLD_SYSTEMS.md §4): the four branches, the rank ladder, postings, operations, the
 * promotion board and command. Every rule and change lives in systems/military.ts and systems/service.ts; this screen
 * only calls them.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { enlist, militarySummary, requestPosting, runPromotionBoard, serveOperation } from '../systems/military';
import {
  branchWord,
  commandWords,
  enlistOptions,
  eraWord,
  joinWords,
  operationOptions,
  postingsFor,
  promotionView,
  rankLadder,
  standingWord,
} from './militaryModel';
import { Action, Facts, Group, LockNote, Meter, PanelHead, Pill, Pills } from './kit';

export function MilitaryPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const [note, setNote] = useState<string>();
  /** Action-flow results carry their plain text on the outcome. */
  const actFlow = (fn: () => { outcome?: { ok: boolean; text: string } }) => {
    const result = fn();
    setNote(result.outcome?.text ?? '');
    onChange();
  };
  const service = s.service?.active ? s.service : undefined;
  const era = eraWord(s);

  if (!service) {
    const options = enlistOptions(game.sim);
    return (
      <div className="mil-screen">
        <PanelHead kicker="Military" title="Not in uniform">
          <Pills>
            <Pill label="Branch" value="None" />
            <Pill label="Age" value={String(game.age)} />
            <Pill label="Era" value={era} />
          </Pills>
        </PanelHead>
        <LockNote title="Choose a branch">Army, Navy, Air Force or Intelligence. You start at the bottom and the promotion board decides the rest.</LockNote>
        {note && <p className="meta">{note}</p>}
        <Group title="Join up" meta={joinWords(game.sim)} collapsible open>
          <div className="acts">
            {options.map((option) => (
              <Action
                key={option.branch}
                label={option.label}
                hint={option.hint}
                tag={option.startRank}
                reason={option.reason}
                primary={!option.reason}
                onClick={() => actFlow(() => enlist(game.sim, option.branch))}
              />
            ))}
          </div>
        </Group>
      </div>
    );
  }

  const summary = militarySummary(game.sim);
  const command = commandWords(s);
  const postings = postingsFor(s);
  const operations = operationOptions(s);
  const promo = promotionView(game.sim);
  const ladder = rankLadder(game.sim);
  const rank = summary?.rank ?? 'Serving';
  const posting = service.posting ?? service.station;

  return (
    <div className="mil-screen">
      <PanelHead kicker="Military" title={`${rank}, ${branchWord(service.branch)}`}>
        <Pills>
          <Pill label="Branch" value={branchWord(service.branch)} />
          <Pill label="Rank" value={`${service.rank + 1} of ${ladder.length || 5}`} />
          <Pill label="Posting" value={posting} />
          <Pill label="Command" value={command.held ? 'Held' : 'No'} tone={command.held ? 'good' : 'neutral'} />
          <Pill label="Era" value={era} />
        </Pills>
      </PanelHead>
      {note && <p className="meta">{note}</p>}

      <Group title="Service record" meta={posting} tone="active" collapsible open>
        <Facts
          rows={[
            ['Branch', branchWord(service.branch)],
            ['Rank', rank],
            ['Posting', posting],
            ['Command', command.label],
            ['Operations', String(service.ops)],
            ['Deployments', String(service.deployments)],
            ['Evaluations', String(service.evaluations ?? 0)],
          ]}
        />
        <p className="meta">{command.hint}</p>
        <div className="mil-meters">
          <Meter label="Loyalty" value={service.loyalty} tone={service.loyalty >= 50 ? 'good' : 'bad'} word={standingWord(service.loyalty)} />
          <Meter label="Morale" value={service.morale} tone={service.morale >= 50 ? 'good' : 'bad'} word={standingWord(service.morale)} />
          <Meter label="Intelligence" value={service.intel} tone={service.intel >= 50 ? 'good' : 'bad'} word={standingWord(service.intel)} />
          <Meter label="Cover" value={service.cover} tone={service.cover >= 50 ? 'good' : 'bad'} word={standingWord(service.cover)} />
        </div>
      </Group>

      <Group title="Postings" meta={`${postings.length} in the ${branchWord(service.branch)}`} collapsible open>
        <p className="meta">A posting decides where you serve and what the board sees on your file.</p>
        <div className="acts">
          {postings.map((item) => (
            <Action
              key={item.id}
              label={item.current ? `${item.label} (current)` : `Request posting: ${item.label}`}
              hint={item.note}
              tag={item.current ? 'Here now' : undefined}
              reason={item.current ? 'You are already posted here.' : undefined}
              onClick={() => actFlow(() => requestPosting(game.sim, item.id))}
            />
          ))}
        </div>
      </Group>

      <Group title="Operations" meta="Training · deployment · intelligence · covert" collapsible open>
        <p className="meta">Each operation is one evaluation toward the next promotion board.</p>
        <div className="acts">
          {operations.map((op) => (
            <Action
              key={op.id}
              label={op.label}
              hint={op.hint}
              reason={op.reason}
              onClick={() => actFlow(() => serveOperation(game.sim, op.id))}
            />
          ))}
        </div>
      </Group>

      <Group title="Command and promotion" meta={promo.command ? 'Command held' : promo.next ? `Next rank: ${promo.next}` : 'The board'} collapsible open>
        {promo.command ? (
          <p className="meta">{command.hint}</p>
        ) : (
          <>
            <p className="meta">{promo.ready ? 'The board is ready for you.' : `What the board wants: ${promo.needs.join(' · ')}`}</p>
            <Action
              label={promo.label}
              hint="Operations, evaluations, intelligence and loyalty decide. The board sits once a year."
              primary
              reason={promo.reason}
              onClick={() => actFlow(() => runPromotionBoard(game.sim))}
            />
          </>
        )}
      </Group>

      <Group title="The ladder" meta={`${rank} in the ${branchWord(service.branch)}`} collapsible>
        <ol className="mil-ladder">
          {ladder.map((rung) => (
            <li key={rung.name} className={rung.current ? 'current' : rung.reached ? 'reached' : undefined}>
              {rung.name}
              {rung.current ? ' — you are here' : ''}
            </li>
          ))}
        </ol>
      </Group>
    </div>
  );
}
