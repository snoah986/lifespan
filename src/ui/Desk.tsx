import { formatDate } from '../engine/calendar';
import type { Game } from '../engine/game';

export function Desk({ game, onChange }: { game: Game; onChange: () => void }) {
  const items = [...game.state.inbox].reverse();
  if (items.length === 0) return <p className="empty">The desk is clear. Letters and account notices will arrive here.</p>;
  return (
    <div className="desk">
      <p className="meta">Letters, bills, job notices and later email.</p>
      {items.map((item) => (
        <article key={item.id} className={`desk-item ${item.read ? 'read' : 'unread'}`}>
          <div className="desk-item-head">
            <span className="desk-kind">{item.kind.replace('_', ' ')}</span>
            <span className="meta">{formatDate(item.day, game.state.region)}</span>
          </div>
          <h3>{item.subject}</h3>
          <p className="meta">From {item.sender}</p>
          <p>{item.body}</p>
          <button data-nav className="link" onClick={() => { item.read = !item.read; onChange(); }}>
            Mark {item.read ? 'unread' : 'read'}
          </button>
        </article>
      ))}
    </div>
  );
}

