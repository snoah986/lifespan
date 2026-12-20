/**
 * Profile page (B-LP-02, docs/LIFE_PAGES_REDESIGN.md): portrait, attribute words, reputation, people who matter,
 * wishes instead of stat goals, rivals, and a short "What's coming" line. Age-gated through youPageAccess.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { VISIBLE_ATTRIBUTE_IDS, attributeLabel } from '../engine/attributes';
import { lifeEventTitle, reputationTagLabel } from '../engine/lifeEvents';
import { Action, Group } from './kit';
import { StatWordView, YouPanel } from './frame/YouPanel';
import { comingLine, peopleWhoMatter, rivalsOf, wishLines } from './frame/profileModel';
import { youPageAccess } from './lifeGates';
import type { PageId } from './frame/sections';

function ReputationTags({ game }: { game: Game }) {
  const tags = game.state.player.reputationTags ?? [];
  if (tags.length === 0) return null;
  return (
    <section className="reputation-block">
      <h3 className="drawer-sub">Reputation</h3>
      <div className="reputation-tags">
        {tags.map((tag) => (
          <span className="tag-chip" key={tag}>{reputationTagLabel(tag)}</span>
        ))}
      </div>
    </section>
  );
}

export function ProfilePage({ game, onPage, onChange }: { game: Game; onPage: (p: PageId) => void; onChange: () => void }) {
  const p = game.state.player;
  const access = youPageAccess(game.age);
  const people = peopleWhoMatter(game.state);
  const rivals = rivalsOf(game.sim);
  const wishes = wishLines(game);
  const pending = game.pendingLifeCallbacks();
  const offers = game.lifeEventOffers(3);
  const coming = comingLine(pending, offers.map((o) => ({ title: lifeEventTitle(o) })), game.state.day);
  const [note, setNote] = useState<string>();
  const take = (id: string) => {
    if (game.takeLifeEvent(id)) {
      setNote('Taken. It will unfold in its own time.');
      onChange();
    }
  };
  return (
    <div className="you-page profile-page">
      <div className="you-page-top">
        <YouPanel game={game} onProfile={() => undefined} />
        {access.showAttributes && (
          <section className="you-attrs">
            <h2>What you are made of</h2>
            <p className="meta">Words first; hover for the number. What stays hidden about you only shows in the Chronicle.</p>
            <div className="you-attr-grid">
              {VISIBLE_ATTRIBUTE_IDS.map((id) => (
                <StatWordView key={id} scale="attribute" value={p.attributes[id]} label={attributeLabel(id)} />
              ))}
            </div>
            <ReputationTags game={game} />
          </section>
        )}
      </div>

      {access.showAttributes && (
        <Group title="People who matter" meta={people.length ? `${people.length} closest` : 'Nobody yet'}>
          {people.length === 0 ? (
            <p className="meta">Nobody close yet. People arrive as life goes on.</p>
          ) : (
            <ul className="profile-people">
              {people.map((person) => (
                <li key={person.id}>
                  <strong>{person.name}</strong>
                  <span className="meta"> · {person.relation}</span>
                  <span className={`opinion tone-${person.feel}`}>{person.feel === 'good' ? 'warm' : person.feel === 'bad' ? 'cold' : person.feel === 'warn' ? 'wary' : 'friendly'}</span>
                </li>
              ))}
            </ul>
          )}
          <button data-nav type="button" className="link" onClick={() => onPage('people')}>Everyone in your circle →</button>
        </Group>
      )}

      <Group title="Wishes" meta="What you hope for">
        <ul className="wishes">
          {wishes.length === 0 ? <li>Nothing yet. Life will put something in front of you.</li> : wishes.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </Group>

      {access.showAttributes && (
        <Group title="Rivals" meta={rivals.length ? `${rivals.length}` : 'None you know of'}>
          {rivals.length === 0 ? (
            <p className="meta">No one is keeping score against you. That you know of.</p>
          ) : (
            <ul className="profile-rivals">
              {rivals.map((rival) => (
                <li key={rival.id} className={`tone-${rival.tone}`}>
                  <strong>{rival.name}</strong> <span className="meta">{rival.line}.</span>
                </li>
              ))}
            </ul>
          )}
        </Group>
      )}

      <section className="profile-coming" aria-label="What's coming">
        <p className="meta"><strong>What&rsquo;s coming:</strong> {coming}</p>
        {access.minor ? null : note && <p className="shift-note">{note}</p>}
        {!access.minor && offers.length > 0 && (
          <details className="coming-more">
            <summary data-nav>See the {offers.length === 1 ? 'moment' : `${offers.length} moments`} on offer</summary>
            {offers.map((def) => (
              <Action key={def.id} label={lifeEventTitle(def)} hint={def.isWildcardShock ? 'Wildcard shock' : `A ${def.category} moment.`} onClick={() => take(def.id)} />
            ))}
          </details>
        )}
      </section>
    </div>
  );
}
