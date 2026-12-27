/** You: who you are, in words; what you would like; who has it in for you; and anything already on its way. */
import { Topics } from './Topics';
import type { Game } from '../engine/game';
import { VISIBLE_ATTRIBUTE_IDS, attributeLabel } from '../engine/attributes';
import { reputationTagLabel } from '../engine/lifeEvents';
import { PersonLink } from './frame/Profiles';
import { comingLine, rivalsOf, wishLines } from './frame/profileModel';
import { SeeInPerson } from './frame/InPerson';
import { StatWordView, YouPanel, subjectOf } from './frame/YouPanel';
import { looksOf } from '../systems/ordinary/look';
import { youPageAccess } from './lifeGates';

export function ProfilePage({ game, onChange }: { game: Game; onChange: () => void }) {
  const p = game.state.player;
  const access = youPageAccess(game.age);
  const rivals = access.showAttributes ? rivalsOf(game.sim) : [];
  const coming = comingLine(game.pendingLifeCallbacks(), game.state.day);
  const known = p.reputationTags ?? [];
  return (
    <div className="you-page profile-page">
      <div className="you-page-top">
        <YouPanel game={game} onProfile={() => undefined} />
        <div className="profile-side">
          <SeeInPerson who={subjectOf(game.state.player, game.state.day, looksOf(game.state))} label="Look in the mirror" />
          <section>
            <h2>What you want</h2>
            <ul className="profile-lines">{wishLines(game).map((line) => <li key={line}>{line}</li>)}</ul>
          </section>
          {known.length > 0 && (
            <section>
              <h2>What people say about you</h2>
              <p className="profile-lines">{known.map(reputationTagLabel).join(', ')}.</p>
            </section>
          )}
          {rivals.length > 0 && (
            <section>
              <h2>Who has it in for you</h2>
              <ul className="profile-lines">{rivals.map((r) => <li key={r.id}><PersonLink id={r.id}>{r.name}</PersonLink> {r.line}.</li>)}</ul>
            </section>
          )}
          {coming && <section><h2>On its way</h2><p className="profile-lines">{coming}</p></section>}
        </div>
      </div>
      {access.showAttributes && (
        <section className="you-attrs">
          <h2>What you are made of</h2>
          <div className="you-attr-grid">
            {VISIBLE_ATTRIBUTE_IDS.map((id) => <StatWordView key={id} scale="attribute" value={p.attributes[id]} label={attributeLabel(id)} />)}
          </div>
        </section>
      )}
      <Topics game={game} ids={['cult', 'tattoos']} onChange={onChange} />
    </div>
  );
}
