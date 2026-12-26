/**
 * The post-death Chronicle: the complete file (docs/UI_DESIGN.md). A cover with the face at every age, then an index
 * down the side and every part of the life — the story, its lines, the timeline, every person (each one opens their
 * file), what came back, the memories, who they really were, and what was left. The only screen that shows hidden
 * traits.
 */
import { looksOf } from '../systems/ordinary/look';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Game } from '../engine/game';
import { formatDate, yearOfDay } from '../engine/calendar';
import { longestThreads } from '../systems/echoes/thread';
import { Trail } from './HowItHappened';
import { buildChronicle } from '../engine/chronicle';
import { ageOf } from '../engine/sim';
import { NextLife } from './NextLife';
import { WorldRecord } from './WorldRecord';
import { focusFirst, useNav } from './nav';
import { LegacyRecap, lifeSeries } from './Analytics';
import { Universe } from './frame/Universe';
import { Portrait } from './frame/Portrait';
import { PersonLink, ProfilesProvider, Sparkline, useProfiles } from './frame/Profiles';
import { subjectOf } from './frame/YouPanel';
import { statWord } from './frame/words';
import { chronicleCast, facesThroughLife, lifeLines, timelineByDecade, traitWord } from './frame/chronicleFile';

const PARTS = [
  ['story', 'The story'],
  ['lines', 'The lines of a life'],
  ['timeline', 'Year by year'],
  ['people', 'The people'],
  ['came-back', 'What came back'],
  ['memories', 'Memories'],
  ['really', 'Who they really were'],
  ['world', 'The world they left'],
  ['legacy', 'What was left'],
] as const;

type NextLifeProps = Omit<Parameters<typeof NextLife>[0], 'state'>;

export function ChronicleView({ game, onDone, onContinueAsHeir, nextLife }: { game: Game; onDone: () => void; onContinueAsHeir?: (id: string) => void; nextLife?: NextLifeProps }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  return (
    <ProfilesProvider game={game} onOpenChange={setDrawerOpen}>
      <ChronicleFile game={game} navEnabled={!drawerOpen} onDone={onDone} onContinueAsHeir={onContinueAsHeir} nextLife={nextLife} />
    </ProfilesProvider>
  );
}

function ChronicleFile({ game, navEnabled, onDone, onContinueAsHeir, nextLife }: { game: Game; navEnabled: boolean; onDone: () => void; onContinueAsHeir?: (id: string) => void; nextLife?: NextLifeProps }) {
  const state = game.state;
  const c = useMemo(() => buildChronicle(state), [state]);
  const chains = useMemo(() => longestThreads(state), [state]);
  const faces = useMemo(() => facesThroughLife(state), [state]);
  const cast = useMemo(() => chronicleCast(state), [state]);
  const lines = useMemo(() => lifeLines(lifeSeries(state)), [state]);
  const decades = useMemo(() => timelineByDecade(c.timeline), [c]);
  const [part, setPart] = useState<string>('story');
  const body = useRef<HTMLDivElement>(null);
  const { openPerson } = useProfiles();
  useNav({ back: onDone }, navEnabled);
  useEffect(() => focusFirst('.chron-index [data-nav]', true), []);

  // Keep the index in step with whichever part is on screen.
  useEffect(() => {
    const root = body.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (seen) setPart(seen.target.id.replace('part-', ''));
      },
      { root, rootMargin: '0px 0px -60% 0px' },
    );
    root.querySelectorAll('section[id^="part-"]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const go = (id: string) => body.current?.querySelector(`#part-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const p = state.player;
  const adultChildren = Object.values(state.npcs).filter((npc) => npc.relation === 'child' && npc.deathDay === undefined && ageOf(npc, state.day) >= 18);
  const groomed = state.memoir?.heirId;
  const heirs = adultChildren.sort((a, b) => Number(b.id === groomed) - Number(a.id === groomed) || b.relationship - a.relationship);
  const family = cast.filter((x) => x.family);
  const others = cast.filter((x) => !x.family);

  return (
    <div className="chron">
      <Universe stage="stars" year={yearOfDay(p.deathDay ?? state.day)} />
      <aside className="chron-index">
        <p className="chron-mark">The Chronicle</p>
        <Portrait who={subjectOf(p, p.deathDay ?? state.day, looksOf(state))} size={88} ring="var(--accent)" />
        <p className="chron-index-name">{c.name}</p>
        <p className="meta">{c.lifespan}</p>
        <nav aria-label="The file">
          {PARTS.map(([id, label]) => (
            <button data-nav key={id} className={part === id ? 'on' : ''} onClick={() => go(id)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="chron-index-foot">
          <p className="chron-score">
            <span>Chronicle score</span>
            <strong>{c.score.total.toLocaleString('en-GB')}</strong>
          </p>
          <button data-nav className="ghost" onClick={onDone}>
            Back to the start
          </button>
        </div>
      </aside>

      <div className="chron-body" ref={body}>
        <header className="chron-cover">
          <p className="kicker">The complete file</p>
          <h1>{c.name}</h1>
          <p className="chron-years">{c.lifespan}</p>
          <ol className="chron-faces" aria-label="A face at every age">
            {faces.map((f) => (
              <li key={f.age}>
                <Portrait who={f.who} size={f === faces[faces.length - 1] ? 132 : 96} />
                <span>
                  {f.age} · {f.year}
                </span>
              </li>
            ))}
          </ol>
          <p className="chron-obituary">{c.obituary}</p>
        </header>

        <section id="part-story" className="chron-part">
          <h2>The story</h2>
          <div className="chron-story">
            <div className="chron-prose">
              {c.sections.map((s) => (
                <div key={s.heading}>
                  <h3>{s.heading}</h3>
                  {s.paragraphs.map((t, i) => (
                    <p key={i}>{t}</p>
                  ))}
                </div>
              ))}
            </div>
            <dl className="chron-infobox">
              {c.infobox.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}</dt>
                  <dd>{r.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="part-lines" className="chron-part">
          <h2>The lines of a life</h2>
          {lines.length === 0 ? (
            <p className="meta">Too short a life to draw.</p>
          ) : (
            <div className="chron-lines">
              {lines.map((l) => (
                <figure key={l.key} className={`chron-line line-${l.key}`}>
                  <figcaption>
                    <span>{l.label}</span>
                    <span className="meta">
                      Peak {l.format(l.peak.value)} at {l.peak.age}
                    </span>
                  </figcaption>
                  <Sparkline points={l.points} height={110} />
                </figure>
              ))}
            </div>
          )}
        </section>

        <section id="part-timeline" className="chron-part">
          <h2>Year by year</h2>
          {decades.map((d) => (
            <div key={d.label} className="chron-decade">
              <h3>{d.label}</h3>
              <ol>
                {d.entries.map((t, i) => (
                  <li key={`${t.year}-${i}`} className={`kind-${t.kind}`}>
                    <span className="chron-when">
                      {t.year}
                      <small>age {t.age}</small>
                    </span>
                    <div>
                      <strong>{t.title}</strong>
                      {t.text && <p>{t.text}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>

        <section id="part-people" className="chron-part">
          <h2>The people</h2>
          <p className="meta">Everyone who was part of it. Each has a file.</p>
          {[
            ['Family', family],
            ['Everyone else', others],
          ].map(([label, list]) =>
            (list as typeof cast).length ? (
              <div key={label as string} className="chron-cast">
                <h3>{label as string}</h3>
                <ul>
                  {(list as typeof cast).map(({ npc, relation }) => {
                    const feel = statWord('opinion', npc.relationship, 'Opinion');
                    return (
                      <li key={npc.id} className={npc.deathDay !== undefined ? 'gone' : ''}>
                        <Portrait who={subjectOf(npc, p.deathDay ?? state.day)} size={64} onClick={() => openPerson(npc.id)} />
                        <div>
                          <PersonLink id={npc.id}>
                            {npc.firstName} {npc.surname}
                          </PersonLink>
                          <span className="meta">
                            {relation}
                            {npc.nemesis ? ' · nemesis' : ''}
                            {npc.deathDay !== undefined ? ` · died ${yearOfDay(npc.deathDay)}` : ''}
                          </span>
                          <span className={`chron-feel tone-${feel.tone}`} title={feel.exact}>
                            {feel.word}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null,
          )}
        </section>

        <section id="part-came-back" className="chron-part">
          <h2>What came back</h2>
          {chains.length > 0 && (
            <div className="chron-chains">
              {chains.map(({ moment, thread }) => (
                <article key={`${moment.day}-${moment.title}`}>
                  <h3>{moment.title}, {yearOfDay(moment.day)}</h3>
                  <Trail state={state} moment={moment} thread={thread} />
                </article>
              ))}
            </div>
          )}
          {c.causality.length === 0 ? (chains.length > 0 ? null :
            <p className="meta">Nothing they did found its way back to them. Lucky, or careful.</p>
          ) : (
            <ul className="chron-causes">
              {c.causality.map((l, i) => (
                <li key={i}>
                  <strong>
                    {yearOfDay(l.day)} · {l.title}
                  </strong>
                  <span>
                    because of {l.causes.map((x) => `${x.interaction.replace(/_/g, ' ')} with ${x.npc} at ${x.age}`).join('; ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="part-memories" className="chron-part">
          <h2>Memories</h2>
          {c.memoryCards.length === 0 ? (
            <p className="meta">Nothing they kept.</p>
          ) : (
            <div className="chron-memories">
              {c.memoryCards.map((m) => (
                <figure key={m.id}>
                  <figcaption>
                    {m.title} · {formatDate(m.day, state.region)}
                  </figcaption>
                  <p>{m.text}</p>
                </figure>
              ))}
            </div>
          )}
        </section>

        <section id="part-really" className="chron-part">
          <h2>Who they really were</h2>
          <p className="meta">Traits nobody, including {p.firstName}, could see.</p>
          <ul className="chron-traits">
            {c.hiddenTraits.map((t) => {
              const w = traitWord(t.value);
              return (
                <li key={t.id} title={`${t.value} / 20`}>
                  <span>{t.label}</span>
                  <strong>{w.word}</strong>
                  <div className="sw-bar">
                    <span style={{ width: `${w.fill}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {(c.loves?.length > 0 || c.noLoves) && (
          <section id="part-loves" className="chron-part">
            <h2>What made them happy</h2>
            {c.loves?.length ? <ul className="chron-traits">{c.loves.map((l) => <li key={l.id}><span>{l.label}</span><strong>{l.fed}</strong></li>)}</ul> : <p>{c.noLoves}</p>}
          </section>
        )}

        <section id="part-world" className="chron-part">
          <h2>The world they left</h2>
          <WorldRecord state={state} />
        </section>

        <section id="part-legacy" className="chron-part">
          <h2>What was left</h2>
          {c.legacyMap.length ? (
            <ul className="chron-tree">
              {c.legacyMap.map((member) => (
                <li key={`${member.generation}-${member.name}`} style={{ marginInlineStart: `${Math.max(0, member.generation) * 2}rem` }}>
                  <strong>{member.name}</strong>
                  <span className="meta">
                    {member.relation}, generation {member.generation}
                    {member.inherited ? ` · inherited ${member.inherited}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="meta">No family records survived.</p>
          )}
          <LegacyRecap state={state} />
          <h3>Chronicle score · {c.score.total.toLocaleString('en-GB')}</h3>
          <ul className="chron-score-list">
            {c.score.breakdown.map((b) => (
              <li key={b.label}>
                <span>{b.label}</span>
                <strong>{b.points.toLocaleString('en-GB')}</strong>
              </li>
            ))}
          </ul>
          {heirs.length > 0 && onContinueAsHeir && (
            <div className="chron-heirs">
              <h3>Keep the family story going</h3>
              <p>{groomed && heirs.some((heir) => heir.id === groomed) ? 'Your groomed heir is first in line. Choose any adult child to continue.' : 'Choose an adult child to continue with their inheritance, family and the people they know.'}</p>
              <div className="chron-heir-list">
                {heirs.map((heir) => (
                  <button data-nav className="chron-heir" key={heir.id} onClick={() => onContinueAsHeir(heir.id)}>
                    <Portrait who={subjectOf(heir, state.day)} size={72} />
                    <span>
                      Continue as {heir.firstName} {heir.surname}
                      {heir.id === groomed ? <small>groomed heir</small> : null}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {nextLife && <NextLife state={state} {...nextLife} />}
          <button data-nav className="primary chron-done" onClick={onDone}>
            Back to the start
          </button>
        </section>
      </div>
    </div>
  );
}
