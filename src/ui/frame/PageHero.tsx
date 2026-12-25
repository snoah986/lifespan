/**
 * The header a page opens with: section colour, a big title, where things stand in a sentence, facts in words with
 * the figure on hover, and the faces of the people that page is about (each opens their file).
 */
import type { Game } from '../../engine/game';
import { Portrait } from './Portrait';
import { useProfiles } from './Profiles';
import { subjectOf } from './YouPanel';
import { faceCaption, pageHero } from './pageHeroModel';
import type { PageId } from './sections';

export function PageHero({ game, page }: { game: Game; page: PageId }) {
  const s = game.state;
  const hero = pageHero(game.sim, page);
  const { openPerson } = useProfiles();
  if (!hero) return null;
  return (
    <header className={`page-hero${hero.faces.length ? ' has-faces' : ''}`}>
      <div className="page-hero-id">
        <p className="page-hero-kicker">{hero.kicker}</p>
        <h1 className="page-hero-title">{hero.title}</h1>
        <p className="page-hero-line">{hero.line}</p>
      </div>
      {hero.facts.length > 0 && (
        <dl className="page-hero-facts">
          {hero.facts.map((f) => (
            <div key={f.label} className={`tone-${f.tone ?? 'neutral'}`} title={f.exact}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {hero.faces.length > 0 && (
        <ul className="page-hero-faces" aria-label="People">
          {hero.faces.map((id) => {
            const c = faceCaption(s, id);
            const n = s.npcs[id];
            if (!c || !n) return null;
            return (
              <li key={id}>
                <Portrait who={subjectOf(n, s.day)} size={64} onClick={() => openPerson(id)} />
                <span className="page-hero-face-name">{c.name}</span>
                <span className="page-hero-face-rel">{c.relation}</span>
                <span className={`page-hero-face-feel tone-${c.feel.tone}`} title={c.feel.exact}>
                  {c.feel.word}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </header>
  );
}
