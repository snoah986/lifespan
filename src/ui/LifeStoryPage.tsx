/** The life so far, in chapters: the open one first, then back to the beginning. The full log stays behind a fold. */
import type { Game } from '../engine/game';
import { yearOfDay } from '../engine/calendar';
import { chapterViews, type ChapterView } from '../engine/chapters';
import { HowItHappened } from './HowItHappened';
import { PersonLink } from './frame/Profiles';
import { Group } from './kit';
import './lifeStory.css';

function Chapter({ game, chapter }: { game: Game; chapter: ChapterView }) {
  const s = game.state;
  return (
    <section className={`chapter${chapter.current ? ' chapter-now' : ''}`} aria-label={chapter.title}>
      <header>
        <span className="chapter-no">{chapter.current ? 'Now' : `Chapter ${chapter.number}`}</span>
        <h3>{chapter.title}</h3>
        <span className="meta">{chapter.years}</span>
      </header>
      <p className="chapter-text">{chapter.summary}</p>
      {chapter.moments.length > 0 && (
        <ul className="chapter-moments">
          {chapter.moments.map((m, i) => {
            const who = (m.npcIds ?? []).filter((id) => s.npcs[id]).slice(0, 3);
            return (
              <li key={`${m.day}-${i}`}>
                <span className="chapter-age">{m.age}</span>
                <div>
                  <strong>{m.title}</strong>
                  <p>{m.outcome ?? m.text}</p>
                  {who.length > 0 && <p className="meta">{who.map((id, k) => <span key={id}>{k > 0 && ', '}<PersonLink id={id}>{s.npcs[id]!.firstName} {s.npcs[id]!.surname}</PersonLink></span>)}</p>}
                  <HowItHappened state={s} entry={m} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function LifeStoryPage({ game }: { game: Game }) {
  const s = game.state;
  const chapters = chapterViews(s).reverse();
  const entries = s.log.slice(-60).reverse();
  return (
    <div className="life-story">
      {chapters.length === 0 && <p className="meta">The first chapter begins this month.</p>}
      {chapters.map((c) => <Chapter key={c.id} game={game} chapter={c} />)}
      <Group title="Full log" meta={`The latest ${entries.length}`} collapsible>
        <ol className="log">
          {entries.map((l, i) => (
            <li key={`${l.day}-${i}`} className={`log-${l.kind}`}>
              <span className="meta">{yearOfDay(l.day)} · age {l.age}</span>
              <strong>{l.title}</strong>
              <p>{l.text}</p>
              {l.kind !== 'history' && l.significance < 3 && <HowItHappened state={s} entry={l} />}
            </li>
          ))}
        </ol>
      </Group>
    </div>
  );
}
