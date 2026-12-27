/** The people you know, and each other: what is going on with them, and a picture of who gets on with whom. */
import type { Game } from '../engine/game';
import { topicOf } from '../systems/ordinary';
import { tieWords, web } from '../systems/ordinary/lives';
import { TopicList } from './Topics';
import { Portrait } from './frame/Portrait';
import { useProfiles } from './frame/Profiles';
import { subjectOf } from './frame/YouPanel';
import { Group } from './kit';

const W = 720;

export function LivesTab({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const { openPerson } = useProfiles();
  const topic = topicOf(game.sim, 'lives');
  const ties = web(s);
  // Friends sit next to friends, so the lines cross less.
  const ids: string[] = [];
  const visit = (id: string): void => { if (ids.includes(id)) return; ids.push(id); for (const t of ties) if (t.kind !== 'feud') { if (t.a === id) visit(t.b); else if (t.b === id) visit(t.a); } };
  for (const t of ties) { visit(t.a); visit(t.b); }
  const H = ids.length <= 3 ? 220 : 360;
  const at = (id: string): { x: number; y: number } => {
    if (ids.length === 2) return { x: ids[0] === id ? W * 0.3 : W * 0.7, y: H / 2 - 12 };
    const a = (ids.indexOf(id) / ids.length) * Math.PI * 2 - Math.PI / 2;
    return { x: W / 2 + Math.cos(a) * (W / 2 - 80), y: H / 2 - 12 + Math.sin(a) * (H / 2 - 48) };
  };
  return (
    <>
      {topic && <TopicList game={game} topics={[topic]} onChange={onChange} />}
      {ties.length > 0 && (
        <Group title="Who gets on with whom">
          <div className="web" style={{ aspectRatio: `${W} / ${H}` }}>
            <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
              {ties.map((t) => { const a = at(t.a); const b = at(t.b); return <line key={`${t.a}:${t.b}`} className={`tie-${t.kind}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />; })}
            </svg>
            {ids.map((id) => {
              const n = s.npcs[id]!;
              const p = at(id);
              return (
                <div key={id} className="web-who" style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` }}>
                  <Portrait who={subjectOf(n, s.day)} size={56} onClick={() => openPerson(id)} />
                  <span className="web-name">{n.firstName}</span>
                </div>
              );
            })}
          </div>
          <p className="web-key"><span className="tie-close">Friends</span><span className="tie-couple">Together</span><span className="tie-feud">Not speaking</span></p>
          <ul className="web-list">
            {ties.map((t) => <li key={`${t.a}:${t.b}`}><strong>{s.npcs[t.a]!.firstName} and {s.npcs[t.b]!.firstName} {tieWords(t)}.</strong> {t.why}</li>)}
          </ul>
          <p className="meta">Be good to somebody and their friends will hear about it. So will the people who cannot stand them.</p>
        </Group>
      )}
    </>
  );
}
