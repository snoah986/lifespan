/** The front page about this life, in the medium of the day. Every line comes from a story the fame layer holds. */
import type { Game } from '../../engine/game';
import { formatDate, yearOfDay } from '../../engine/calendar';
import { myHeadlines, outletById, sideWrite, type PressOutlet } from '../../systems/fameLayer';
import type { PublicStory } from '../../systems/fameTypes';

type Look = 'paper' | 'radio' | 'tv' | 'web';
const lookOf = (o: PressOutlet | undefined): Look => (o?.kind === 'tv' ? 'tv' : o?.kind === 'radio' ? 'radio' : o?.kind === 'online' || o?.kind === 'gossip_site' ? 'web' : 'paper');
const MEDIUM: Record<Look, string> = { paper: 'In print', radio: 'On the wireless', tv: 'On television', web: 'Online' };

/** The best thing to lead on: recent beats old, far beats near. */
export function leadStory(stories: PublicStory[]): PublicStory | undefined {
  const far = { street: 0, city: 1, national: 2, international: 3 };
  const newest = stories[0]?.day ?? 0;
  return stories.filter((x) => newest - x.day <= 180).sort((a, b) => far[b.area] - far[a.area] || b.day - a.day)[0];
}

export function FrontPage({ game }: { game: Game }) {
  const s = game.state;
  const stories = myHeadlines(game.sim, 9);
  const lead = leadStory(stories);
  if (!lead) return null;
  const main = lead.coverage[0]!;
  const outlet = outletById(game.sim, main.outletId);
  const look = lookOf(outlet);
  const label = outlet ? sideWrite(game.sim, `{{@${outlet.headlineRule}}}`, `label:${lead.id}`) : '';
  const rest = stories.filter((x) => x.id !== lead.id).slice(0, 4);
  return (
    <section className={`front front-${look}`} aria-label="Latest headlines about you">
      <header className="front-mast">
        <strong>{outlet?.name ?? 'The papers'}</strong>
        <span>{formatDate(lead.day, s.region)}</span>
      </header>
      <div className="front-body">
        <article className="front-lead">
          {label && <p className="front-label">{label}</p>}
          <h3>{main.headline}</h3>
          <p>{lead.detail && lead.detail !== lead.what ? lead.detail : `${lead.what}.`}</p>
          {lead.coverage.slice(1).map((c) => {
            const o = outletById(game.sim, c.outletId);
            return <p className="front-also" key={c.outletId}><span>{MEDIUM[lookOf(o)]}, {o?.name}</span> {c.headline}</p>;
          })}
        </article>
        {rest.length > 0 && (
          <ol className="front-rest">
            {rest.map((x) => {
              const o = outletById(game.sim, x.coverage[0]!.outletId);
              return <li key={x.id}><b>{x.coverage[0]!.headline}</b><span>{o?.name}, {yearOfDay(x.day) === yearOfDay(s.day) ? formatDate(x.day, s.region) : yearOfDay(x.day)}</span></li>;
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
