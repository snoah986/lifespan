/** The phone, taken out on the pavement: the same pages the menus open, and a way to let time pass. */
import { formatDate } from '../../engine/calendar';
import type { AdvanceMode, Game } from '../../engine/game';
import { pocketPages, type PocketPage, type PocketPhone } from '../../systems/city/pocket';
import type { PageId } from '../frame/sections';
import { feedCount } from '../inboxModel';

const TILES: Record<PocketPage, string> = { people: 'Contacts', family: 'Love & family', world: 'News', social: 'Social', market: 'Jobs', desk: 'Money', map: 'The city', health: 'Health', shop: 'Shopping' };
const SKIPS: readonly { mode: AdvanceMode; label: string }[] = [{ mode: 'next', label: 'To the next big thing' }, { mode: 'month', label: 'A month' }, { mode: 'year', label: 'A year' }];

export function StreetPhone({ game, phone, pages, onPage, onSkip, onClose }: { game: Game; phone: PocketPhone; pages: ReadonlySet<PageId>; onPage: (p: PageId) => void; onSkip: (m: AdvanceMode) => void; onClose: () => void }) {
  const s = game.state;
  const waiting = feedCount(game.sim);
  return (
    <div className="street-phone-wrap" data-nav-scope>
      <div className={`street-phone street-phone-${phone.kind}`} role="dialog" aria-label={phone.name}>
        <header><strong>{formatDate(s.day, s.region)}</strong><small>{phone.name}</small></header>
        <button data-nav data-autofocus autoFocus type="button" className="street-phone-life" onClick={() => onPage('feed')}>
          <strong>Your life</strong><small>{waiting > 0 ? `${waiting} waiting for you` : 'Everything, on the main screen'}</small>
        </button>
        <div className="street-phone-tiles">{pocketPages(phone, pages).map((id) => <button key={id} data-nav type="button" onClick={() => onPage(id)}>{TILES[id]}</button>)}</div>
        <div className="street-phone-skip" role="group" aria-label="Skip time">
          <p>Skip time</p>
          {SKIPS.map((k) => <button key={k.mode} data-nav type="button" disabled={game.blocked} onClick={() => onSkip(k.mode)}>{k.label}</button>)}
        </div>
        <button data-nav type="button" className="street-phone-away" onClick={onClose}>Put it away</button>
      </div>
    </div>
  );
}
