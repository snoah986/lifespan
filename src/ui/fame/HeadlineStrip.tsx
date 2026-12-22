/** The optional strip along the bottom for someone the country knows: this month's real headlines. Can be turned off. */
import type { Game } from '../../engine/game';
import { myHeadlines, outletById } from '../../systems/fameLayer';
import { runPhoneShopAction } from '../../systems/phoneSocialShop';

export function stripStories(game: Game) {
  const layer = game.state.fameLayer;
  if (!layer?.overlayOn || layer.reach.national < 25) return [];
  return myHeadlines(game.sim, 3).filter((x) => game.state.day - x.day <= 45);
}

export function HeadlineStrip({ game, onChange, onPage }: { game: Game; onChange: () => void; onPage: (page: string) => void }) {
  const stories = stripStories(game);
  if (!stories.length || game.state.ended) return null;
  return (
    <aside className="headline-strip" aria-label="Headlines about you">
      <button data-nav type="button" className="headline-strip-open" onClick={() => onPage('fame')}>
        {stories.map((x) => <span key={x.id}><b>{outletById(game.sim, x.coverage[0]!.outletId)?.name}</b> {x.coverage[0]!.headline}</span>)}
      </button>
      <button data-nav type="button" className="headline-strip-off" onClick={() => { runPhoneShopAction(game.sim, 'toggle_overlay'); onChange(); }}>Turn off</button>
    </aside>
  );
}
