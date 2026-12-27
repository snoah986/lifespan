/**
 * Running a country. The map is the page: pick a place to see what it thinks of you and why, and the tabs beside it
 * hold the money, the people you put in charge, what is being built, the neighbours and the war. The rules are in
 * systems/realm.ts and systems/fronts.ts.
 */
import { useState, type KeyboardEvent } from 'react';
import type { Game } from '../engine/game';
import type { WarRecord } from '../engine/state';
import { formatDate, yearOfDay } from '../engine/calendar';
import { fullName } from '../engine/sim';
import { byCountry } from '../world/countries';
import { COUNTRY_SHAPES } from '../data/countryShapes';
import { DEPTS, LEVELS, TAX, nationsFor, projectDef, regionsIn } from '../data/realm';
import { decree, declareWar, launchStrike, nextVoteDay, politicsState, tableLaw } from '../paths/politics';
import { FRONT_ORDERS, lineOf, orderFront, orderOf, signPeace, winter } from '../systems/fronts';
import { decreeBlocker, tableBlocker } from '../systems/lawmaking';
import { MOVES, PRICE, books, bossOf, candidates, inMoney, leaderKind, leaderOf, loyalWord, ministerWord, moveBlocker, movesLeft, nationMood, projectsFor, realmMove, realmView, reasons, temper, trustWord, type MoveArgs, type RealmMove, type Temper } from '../systems/realm';
import type { Dept, NationId, ProjectId, RealmState } from '../systems/realmTypes';
import { statuteOf, statuteOption } from '../systems/statutes';
import { WAR_COUNTRIES, planCampaign, warCountry } from '../systems/war';
import { peaceOptions, planOptions, warViews } from './warModel';
import { Action, Meter } from './kit';
import './realm.css';

export type RealmTab = 'place' | 'money' | 'ministers' | 'building' | 'abroad' | 'war';
type Layer = 'mood' | 'jobs' | 'crime';
const WORD: Record<Temper, string> = { good: 'Happy', fine: 'Fine', uneasy: 'Restless', angry: 'Angry', riot: 'Rioting' };
/** Names that sit badly in the middle of their own shape. The line runs back to the place. */
const LABELS: Partial<Record<string, { at: [number, number]; line?: [number, number] }>> = { 'UK:london': { at: [668, 800], line: [530, 829] }, 'UK:south_east': { at: [462, 868] }, 'UK:north_west': { at: [225, 612], line: [330, 600] }, 'UK:wales': { at: [262, 725] }, 'UK:midlands': { at: [420, 680] }, 'UK:east': { at: [572, 742] }, 'DE:berlin': { at: [640, 350] }, 'DE:north_east': { at: [592, 200] }, 'US:california': { at: [76, 300] }, 'US:florida': { at: [900, 575], line: [835, 560] }, 'US:northeast': { at: [870, 185] } };
const SHORT: Record<string, string> = { 'The Northwest': 'Northwest', 'The North West': 'North West', 'The South East': 'South East', 'The South West': 'South West', 'Texas and Oklahoma': 'Texas', 'Hesse and the Palatinate': 'Hesse', 'The Ruhr and Rhineland': 'The Ruhr', 'Saxony and Thuringia': 'Saxony', 'The North East': 'North East', 'Northern Ireland': 'N. Ireland' };
const level = (layer: Layer, x: { mood: number; jobs: number; crime: number }): Temper => (layer === 'mood' ? temper(x.mood) : layer === 'jobs' ? temper(x.jobs) : temper(100 - x.crime));
const LAYER_WORD: Record<Layer, Record<Temper, string>> = { mood: WORD, jobs: { good: 'Plenty', fine: 'Enough', uneasy: 'Not enough', angry: 'Very little', riot: 'None' }, crime: { good: 'Very little', fine: 'A little', uneasy: 'A lot', angry: 'Bad', riot: 'Out of hand' } };

function CountryMap({ game, r, layer, picked, onPick }: { game: Game; r: RealmState; layer: Layer; picked?: string; onPick: (id: string) => void }) {
  const s = game.state; const shape = COUNTRY_SHAPES[r.country]; const defs = regionsIn(r.country, yearOfDay(s.day));
  const war = new Set((s.world?.wars ?? []).filter((w) => w.endedDay === undefined).flatMap((w) => w.campaign?.regions.filter((f) => f.home && f.control === 'contested').map((f) => f.home!) ?? []));
  const key = (e: KeyboardEvent, id: string) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(id); } };
  const big = shape.width > shape.height ? 21 : 26;
  return (
    <svg className="realm-map" viewBox={`-20 -20 ${shape.width + byCountry(r.country, { UK: 110, US: 40, DE: 40 })} ${shape.height + 40}`} role="group" aria-label="Your country">
      {shape.regions.map((g) => {
        const def = defs.find((d) => d.id === g.id); const x = r.regions[g.id];
        if (!def || !x) return <path key={g.id} d={g.d} className="realm-abroad"><title>Not yours</title></path>;
        const t = level(layer, x);
        return (
          <path key={g.id} d={g.d} data-nav tabIndex={0} role="button" aria-pressed={picked === g.id} aria-label={`${def.name}: ${x.occupied ? 'taken' : LAYER_WORD[layer][t]}`} className={`realm-region is-${x.occupied ? 'lost' : t}${war.has(g.id) ? ' at-war' : ''}`} onClick={() => onPick(g.id)} onKeyDown={(e) => key(e, g.id)} />
        );
      })}
      {picked && shape.regions.filter((g) => g.id === picked).map((g) => <path key="on" d={g.d} className="realm-on" />)}
      {shape.regions.map((g) => {
        const def = defs.find((d) => d.id === g.id); const x = r.regions[g.id]; const l = LABELS[`${r.country}:${g.id}`]; const [cx, cy] = l?.at ?? g.at;
        if (!def || !x) return null;
        const works = r.projects.some((p) => p.regionId === g.id);
        return (
          <g key={g.id} className="realm-label" aria-hidden="true">
            {l?.line && <line x1={cx + (l.line[0] > cx ? 66 : -44)} y1={cy + 4} x2={l.line[0]} y2={l.line[1]} />}
            <text x={cx} y={cy} fontSize={big}>{SHORT[def.name] ?? def.name}</text>
            <text x={cx} y={cy + big} fontSize={big * 0.8} className="realm-word">{x.occupied ? 'Taken' : war.has(g.id) ? 'Fighting' : LAYER_WORD[layer][level(layer, x)]}{works ? ' · building' : ''}</text>
          </g>
        );
      })}
    </svg>
  );
}

interface Pane { game: Game; r: RealmState; lock?: string; go: (what: RealmMove, a?: MoveArgs) => void; say: (text: string) => void }
const whyNot = ({ game, lock }: Pane, what: RealmMove, a: MoveArgs) => lock ?? moveBlocker(game.sim, what, a);

function Place({ id, onBuild, ...p }: Pane & { id: string; onBuild: () => void }) {
  const { game, r, go } = p; const s = game.state; const def = regionsIn(r.country, yearOfDay(s.day)).find((d) => d.id === id)!; const x = r.regions[id]!; const boss = bossOf(s, r, id);
  const list = reasons(s, r, id).slice(0, 6); const at = { region: id };
  return (
    <>
      <h3>{def.name}</h3>
      <p>{x.occupied ? 'Another army is here.' : `${WORD[temper(x.mood)]}.`} <b>{boss.name}</b>, who runs things there, {boss.says}.</p>
      {x.promise && <p className="meta">You promised them better {DEPTS.find((d) => d.id === x.promise!.dept)!.name.toLowerCase()} by {formatDate(x.promise.by)}.</p>}
      <div className="realm-meters">
        <Meter label="Mood" value={x.mood} tone={x.mood >= 45 ? 'good' : x.mood >= 30 ? 'accent' : 'bad'} word={WORD[temper(x.mood)]} />
        <Meter label="Work" value={x.jobs} tone={x.jobs >= 45 ? 'good' : x.jobs >= 30 ? 'accent' : 'bad'} word={LAYER_WORD.jobs[temper(x.jobs)]} />
        <Meter label="Crime" value={x.crime} tone={x.crime >= 58 ? 'bad' : 'accent'} word={LAYER_WORD.crime[temper(100 - x.crime)]} />
      </div>
      {list.length > 0 && <ul className="realm-why" aria-label="Why they feel like that">{list.map((w) => <li key={w.text} className={w.points > 0 ? 'good' : 'bad'}><span aria-hidden="true">{w.points > 0 ? '▲' : '▼'}</span>{w.text}</li>)}</ul>}
      <div className="acts">
        <Action label="Go there" hint="A day of tea and being shouted at. It helps." reason={whyNot(p, 'visit', at)} onClick={() => go('visit', at)} />
        <Action label="Send money" hint={`${inMoney(game.sim, PRICE.send_money!)}. They feel it this month.`} reason={whyNot(p, 'send_money', at)} onClick={() => go('send_money', at)} />
        <Action label={s.politics?.regime ? 'Send soldiers' : 'Send more police'} hint={s.politics?.regime ? 'Quiet by noon. They will not thank you.' : 'Safer. Some people will mind.'} reason={whyNot(p, 'send_police', at)} onClick={() => go('send_police', at)} />
        <Action label="Make them a promise" hint="They like it now. You have eighteen months to keep it." reason={whyNot(p, 'promise', at)} onClick={() => go('promise', at)} />
        <Action label="Build something here" hint="A road, a town, a power station." onClick={onBuild} />
      </div>
    </>
  );
}

function Money(p: Pane) {
  const { game, r, go, say, lock } = p; const s = game.state; const b = books(s, r); const m = (n: number) => inMoney(game.sim, n); const now = statuteOf(s, 'income_tax'); const rule = Boolean(s.politics?.regime);
  return (
    <>
      <h3>The country’s money</h3>
      <p>{b.net >= 1 ? <>You put away <b className="good">{m(b.net)}</b> a month.</> : b.net <= -1 ? <>You are losing <b className="bad">{m(-b.net)}</b> a month.{r.bank > 0 ? ` That lasts ${Math.max(1, Math.round(r.bank / -b.net))} months.` : ''}</> : 'It balances, near enough.'} {r.prices > 30 ? 'Prices are running away.' : r.prices > 14 ? 'Prices are going up.' : ''}</p>
      <table className="realm-books"><tbody>
        {b.in.map((x) => <tr key={x.label}><th scope="row">{x.label}</th><td className="good">+{m(x.points)}</td></tr>)}
        {b.out.filter((x) => !DEPTS.some((d) => d.name === x.label)).map((x) => <tr key={x.label}><th scope="row">{x.label}</th><td className="bad">−{m(x.points)}</td></tr>)}
      </tbody></table>
      {DEPTS.map((d) => (
        <div key={d.id} className="realm-dept">
          <div><strong>{d.name}</strong><span>−{m(d.share * LEVELS[r.budget[d.id]]!.cost)} a month</span></div>
          <p className="meta">{r.quality[d.id] >= 62 ? `Now: ${d.good}.` : r.quality[d.id] < 38 ? `Now: ${d.poor}.` : 'Now: getting by.'} {d.does}</p>
          <div className="realm-levels" role="group" aria-label={`Money for ${d.name.toLowerCase()}`}>{LEVELS.map((l, i) => <button key={l.label} type="button" data-nav aria-pressed={r.budget[d.id] === i} disabled={Boolean(lock)} title={lock} onClick={() => go('budget', { dept: d.id, level: i })}>{l.label}</button>)}</div>
        </div>
      ))}
      <h4>Income tax</h4>
      <div className="realm-levels" role="group" aria-label="Income tax">
        {Object.keys(TAX).map((id) => {
          const no = lock ?? (id === now ? undefined : rule ? decreeBlocker(s, 'income_tax', id) : tableBlocker(s, 'income_tax', id, false, true));
          return <button key={id} type="button" data-nav aria-pressed={id === now} disabled={Boolean(no)} title={no ?? statuteOption('income_tax', id)?.does} onClick={() => {
            if (id === now) return;
            if (rule) return say(decree(game.sim, 'income_tax', id).text);
            try { tableLaw(game.sim, 'income_tax', id); say('There will be a vote on it. Win some people round first, under Laws.'); } catch (e) { say(e instanceof Error ? e.message : 'That cannot be put to a vote.'); }
          }}>{id === 'as_is' ? 'Ordinary' : statuteOption('income_tax', id)?.label ?? id}</button>;
        })}
      </div>
      <h4>When it runs out</h4>
      <div className="acts">
        <Action label="Borrow" hint={`${m(100)} now, ${m(108)} back, and interest until you do.`} reason={whyNot(p, 'borrow', {})} onClick={() => go('borrow')} />
        <Action label="Print some" hint={`${m(160)} from nowhere. Everything costs more within the month.`} reason={whyNot(p, 'print', {})} onClick={() => go('print')} />
        <Action label="Pay some back" hint={r.owed > 0 ? `You owe ${m(r.owed)}.` : 'You owe nothing.'} reason={whyNot(p, 'repay', {})} onClick={() => go('repay')} />
      </div>
    </>
  );
}

function Ministers(p: Pane) {
  const { game, r, go } = p; const s = game.state; const [open, setOpen] = useState<Dept>();
  return (
    <>
      <h3>Who runs what</h3>
      <p className="meta">A good one gets more out of the same money. A disloyal one wants your job.</p>
      {DEPTS.map((d) => {
        const m = r.ministers[d.id]; const n = m && s.npcs[m.npcId];
        return (
          <div key={d.id} className="realm-dept">
            <div><strong>{d.name}</strong>{m && n ? <span>{fullName(n)}</span> : <span className="bad">Nobody</span>}</div>
            <p className="meta">{m && n ? `${ministerWord(m)}. ${loyalWord(m)}.` : 'It is being run by whoever is in the building.'}</p>
            <div className="realm-row">
              <button type="button" data-nav aria-expanded={open === d.id} onClick={() => setOpen(open === d.id ? undefined : d.id)}>{m ? 'Find somebody else' : 'Choose somebody'}</button>
              {m && <button type="button" data-nav disabled={Boolean(p.lock)} onClick={() => go('sack', { dept: d.id })}>Sack</button>}
            </div>
            {open === d.id && <div className="acts">{candidates(game.sim, d.id).map((c) => <Action key={c.key} label={c.name} hint={c.note} tags={c.tags} reason={whyNot(p, 'appoint', { dept: d.id, who: c.key })} onClick={() => { go('appoint', { dept: d.id, who: c.key }); setOpen(undefined); }} />)}</div>}
          </div>
        );
      })}
    </>
  );
}

function Building({ at, ...p }: Pane & { at: string }) {
  const { game, r, go } = p; const s = game.state; const m = (n: number) => inMoney(game.sim, n); const [stop, setStop] = useState<ProjectId>(); const name = regionsIn(r.country, 9999).find((d) => d.id === at)?.name ?? '';
  return (
    <>
      <h3>Big projects</h3>
      {r.projects.map((x) => { const def = projectDef(x.id); return (
        <div key={x.id} className="realm-dept">
          <div><strong>{def.name}{x.regionId ? `, ${regionsIn(r.country, 9999).find((d) => d.id === x.regionId)?.name}` : ''}</strong><span>−{m(def.cost)} a month</span></div>
          <Meter label="Built" value={(x.paid / x.needs) * 100} tone="accent" word={x.paused ? 'Stopped: no money' : `${Math.max(1, Math.round((x.needs - x.paid) / 12 * 10) / 10)} years to go${x.late ? `, ${x.late} months late` : ''}`} />
          <div className="realm-row"><button type="button" data-nav onClick={() => (stop === x.id ? go('stop', { project: x.id }) : setStop(x.id))}>{stop === x.id ? 'Yes, leave a hole' : 'Give up on it'}</button></div>
        </div>); })}
      {r.done.length > 0 && <p className="meta">Finished: {r.done.map((d) => projectDef(d.id).name.toLowerCase()).join(', ')}.</p>}
      <p className="meta">Anything that needs a place goes in {name.replace(/^The /, 'the ')}. Pick another on the map.</p>
      <div className="acts">{projectsFor(s).filter((d) => !r.projects.some((x) => x.id === d.id)).map((d) => <Action key={d.id} label={d.name} hint={`${d.line} ${d.does}`} tags={[`${m(d.cost)} a month`, `${Math.round(d.months / 12 * 10) / 10} years`]} reason={whyNot(p, 'build', { project: d.id, region: at })} onClick={() => go('build', { project: d.id, region: at })} />)}</div>
    </>
  );
}

function Abroad(p: Pane) {
  const { game, r, go } = p; const s = game.state; const [open, setOpen] = useState<NationId>();
  return (
    <>
      <h3>Other countries</h3>
      <p className="meta">They remember what you do, until they change leader.</p>
      {nationsFor(r.country).map((d) => {
        const n = r.nations[d.id]; if (!n) return null; const a = { nation: d.id }; const on = open === d.id;
        const now = [n.ally && 'allies', n.trade && 'trading', n.ban === 'you' && 'you cut them off', n.ban === 'them' && 'they cut you off'].filter(Boolean).join(', ');
        return (
          <div key={d.id} className="realm-dept">
            <button type="button" data-nav className="realm-nation" aria-expanded={on} onClick={() => setOpen(on ? undefined : d.id)}><strong>{d.name(yearOfDay(s.day))}</strong><span className={n.trust >= 30 ? 'good' : n.trust < -25 ? 'bad' : undefined}>{trustWord(n.trust)}{now ? ` · ${now}` : ''}</span></button>
            {on && (
              <>
                <p className="meta">{leaderOf(s, d).name}, who is {leaderOf(s, d).temper === 'warm' ? 'easy to like' : leaderOf(s, d).temper === 'proud' ? 'proud, and hates being pushed' : 'only interested in the price'}.</p>
                {n.memory.length > 0 && <ul className="realm-news">{n.memory.map((x) => <li key={`${x.day}${x.text}`}><time>{yearOfDay(x.day)}</time>{x.text}</li>)}</ul>}
                <div className="acts">
                  <Action label={n.trade ? 'End the trade deal' : 'Sign a trade deal'} hint={n.trade ? 'They will take it badly.' : 'Money every month, and work at home.'} reason={whyNot(p, 'trade', a)} onClick={() => go('trade', a)} />
                  <Action label={n.ally ? 'Leave the alliance' : 'Become allies'} hint={n.ally ? 'Everybody will notice.' : 'They fight with you. You will be asked too.'} reason={whyNot(p, 'ally', a)} onClick={() => go('ally', a)} />
                  <Action label="Help them out" hint={`${inMoney(game.sim, PRICE.help!)}. They will remember it.`} reason={whyNot(p, 'help', a)} onClick={() => go('help', a)} />
                  <Action label="Spy on them" hint={`${inMoney(game.sim, PRICE.spy!)}. Find out what they mean to do. You might be caught.`} reason={whyNot(p, 'spy', a)} onClick={() => go('spy', a)} />
                  <Action label="Threaten them" hint="Works better with a good army. They never forget it." reason={whyNot(p, 'threaten', a)} onClick={() => go('threaten', a)} />
                  <Action label={n.ban === 'you' ? 'Start trading again' : 'Cut them off'} hint={n.ban === 'you' ? 'The ports open.' : 'It hurts you both, every month.'} reason={whyNot(p, 'ban', a)} onClick={() => go('ban', a)} />
                </div>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}

function Front({ p, war }: { p: Pane; war: WarRecord }) {
  const { game, say, lock } = p; const c = war.campaign!; const name = warCountry(war.targetId)?.name ?? 'the enemy'; const view = warViews(game.sim).active.find((v) => v.id === war.id);
  const order = (id: string, o: Parameters<typeof orderFront>[3]) => say(orderFront(game.sim, war.id, id, o).text);
  const size = c.enemyStrength > c.playerStrength + 12 ? 'They are stronger than you.' : c.enemyStrength < c.playerStrength - 12 ? 'You are stronger than they are.' : 'You are about even.';
  return (
    <section className="realm-war">
      <h3>The war with {name}</h3>
      <p>{size} {war.casualties > 0 ? <><b>{war.casualties.toLocaleString('en-GB')}</b> of your side are dead.</> : 'Nobody has been killed yet.'} {winter(game.state) ? 'It is winter, and attacks go half as far.' : ''}</p>
      <div className="realm-meters">
        <Meter label="Supplies" value={c.supply} tone={c.supply < 30 ? 'bad' : 'good'} word={c.supply < 20 ? 'Nearly gone' : c.supply < 45 ? 'Low' : 'Enough'} />
        <Meter label="Your soldiers’ spirits" value={c.morale} tone={c.morale < 35 ? 'bad' : 'good'} word={c.morale < 35 ? 'Low' : c.morale < 60 ? 'Steady' : 'High'} />
        <Meter label="Tired of it at home" value={war.weariness} tone={war.weariness > 50 ? 'bad' : 'accent'} word={war.weariness > 60 ? 'Very' : war.weariness > 30 ? 'Getting that way' : 'Not yet'} />
      </div>
      {c.regions.map((r) => {
        const line = lineOf(r); const now = orderOf(r);
        return (
          <div key={r.id} className={`realm-front${r.home ? ' home' : ''}`}>
            <div className="realm-front-top"><strong>{r.name}</strong><span>{r.control === 'taken' ? 'Yours' : r.control === 'lost' ? 'Theirs' : line > 45 ? 'Nearly yours' : line > 12 ? 'Going forward' : line >= -12 ? 'Level' : line >= -45 ? 'Being pushed back' : 'Nearly lost'}{r.main && r.control === 'contested' ? ' · most of the army is here' : ''}</span></div>
            <div className="realm-line" role="img" aria-label={`You hold ${Math.round((line + 100) / 2)} per cent`}><i style={{ width: `${(line + 100) / 2}%` }} /></div>
            {r.control === 'contested' && <div className="realm-levels" role="group" aria-label={`Orders for ${r.name}`}>
              {FRONT_ORDERS.map((o) => <button key={o.id} type="button" data-nav aria-pressed={now === o.id} disabled={Boolean(lock)} title={lock ?? o.hint} onClick={() => order(r.id, o.id)}>{o.label}</button>)}
              {!r.main && <button type="button" data-nav disabled={Boolean(lock)} title={lock ?? 'You can only be strong in one place.'} onClick={() => order(r.id, 'main')}>Send the army here</button>}
            </div>}
          </div>
        );
      })}
      <p className="meta">Orders are carried out as the month passes. Attacking eats supplies; pulling back saves them.</p>
      {view && (c.peaceOffered || view.peaceOpen) && <><h4>Ending it</h4><div className="acts">{peaceOptions(view).map((o) => <Action key={o.id} label={o.label} hint={o.hint} reason={lock ?? o.reason} onClick={() => say(signPeace(game.sim, war.id, o.id).text)} />)}</div></>}
      {view && <details className="war-crimes"><summary data-nav>Orders that would be war crimes</summary><div className="acts">{planOptions(game.sim, view).filter((o) => !o.lawful).map((o) => <Action key={o.id} label={o.label} hint={o.hint} tag={o.chosen ? 'This month' : undefined} reason={lock ?? o.reason} onClick={() => say(planCampaign(game.sim, war.id, o.id).outcome?.text ?? '')} />)}</div></details>}
    </section>
  );
}

function War(p: Pane) {
  const { game, r, say, lock } = p; const s = game.state; const wars = (s.world?.wars ?? []).filter((w) => w.endedDay === undefined && w.campaign); const over = (s.world?.wars ?? []).filter((w) => w.endedDay !== undefined); const [target, setTarget] = useState<string>(); const f = politicsState(s).forces;
  const foe = target ? warCountry(target) : undefined; const mine = 18 + f.readiness * 0.5 + f.morale * 0.12 + 8;
  return (
    <>
      {wars.map((w) => <Front key={w.id} p={p} war={w} />)}
      <h3>{wars.length ? 'Another one' : 'Going to war'}</h3>
      <p>{f.troops.toLocaleString('en-GB')} in uniform. {r.quality.army >= 62 ? 'They could go tomorrow.' : r.quality.army >= 40 ? 'They could go, given a few weeks.' : 'Half the lorries do not start. More money for the army would change that, slowly.'}</p>
      <div className="realm-levels" role="group" aria-label="Against">{WAR_COUNTRIES.map((c) => <button key={c.id} type="button" data-nav aria-pressed={target === c.id} onClick={() => setTarget(c.id)}>{c.name.replace(/^a /, 'A ')}</button>)}</div>
      {foe && <>
        <p>{foe.strength > mine + 12 ? 'They are stronger than you. If it goes wrong, they could land here.' : foe.strength > mine - 8 ? 'It would be close, and long.' : 'You would probably win. It would still cost a lot of people.'}{foe.patron ? ` ${foe.patron.replace(/^the /, 'The ')} would take their side.` : ''}</p>
        <div className="acts">
          <Action label="One night of bombing" hint="A message. No war, unless they want one." reason={lock} onClick={() => { const x = launchStrike(game.sim, foe.id); say(x.ok ? x.text : x.reason ?? x.text); }} />
          <Action label={`Declare war on ${foe.name}`} hint="It costs money every month, and you cannot simply stop." tag="War" reason={lock} onClick={() => { const x = declareWar(game.sim, foe.id); say(x.text); }} />
        </div>
      </>}
      {over.length > 0 && <details><summary data-nav>Wars that are over</summary><ul className="realm-news">{over.slice(-8).reverse().map((w) => <li key={w.id}><time>{yearOfDay(w.startedDay)}</time>{warCountry(w.targetId)?.name ?? 'A war'}: {w.campaign?.outcome === 'victory' ? 'won' : w.campaign?.outcome === 'defeat' ? 'lost' : 'nobody won'}. {w.casualties.toLocaleString('en-GB')} dead.</li>)}</ul></details>}
    </>
  );
}

export function RealmPage({ game, lock, war = false, onDone }: { game: Game; lock?: string; war?: boolean; onDone: (text: string) => void }) {
  const s = game.state; const r = realmView(s); const kind = leaderKind(s);
  const [tab, setTab] = useState<RealmTab>(war ? 'war' : 'place'); const [layer, setLayer] = useState<Layer>('mood'); const [place, setPlace] = useState<string>();
  if (!r || !kind) return null;
  const live = (s.world?.wars ?? []).filter((w) => w.endedDay === undefined).length; const mood = nationMood(s, r); const left = movesLeft(s, r); const vote = nextVoteDay(s);
  const sad = Object.entries(r.regions).filter(([id]) => regionsIn(r.country, yearOfDay(s.day)).some((d) => d.id === id)).sort((a, b) => a[1].mood - b[1].mood)[0]![0]; const at = place ?? sad;
  const pane: Pane = { game, r, lock, say: onDone, go: (what, a = {}) => onDone(realmMove(game.sim, what, a).text) };
  const net = books(s, r).net;
  const tabs: { id: RealmTab; label: string }[] = [{ id: 'place', label: 'This place' }, { id: 'money', label: 'Money' }, { id: 'ministers', label: 'Ministers' }, { id: 'building', label: 'Building' }, { id: 'abroad', label: 'Abroad' }, { id: 'war', label: live ? `War (${live})` : 'War' }];
  return (
    <section className="realm" aria-label="Running the country">
      <dl className="realm-top">
        <div><dt>The country</dt><dd className={mood >= 45 ? 'good' : mood < 30 ? 'bad' : undefined}>{WORD[temper(mood)]}</dd></div>
        <div><dt>In the bank</dt><dd>{inMoney(game.sim, r.bank)}</dd></div>
        <div><dt>Each month</dt><dd className={net >= 0 ? 'good' : 'bad'}>{net >= 0 ? '+' : ''}{inMoney(game.sim, net)}</dd></div>
        <div><dt>Owed</dt><dd>{r.owed > 0 ? inMoney(game.sim, r.owed) : 'Nothing'}</dd></div>
        {vote !== undefined && <div><dt>Next vote</dt><dd>{formatDate(vote)}</dd></div>}
        <div><dt>Big things left this month</dt><dd>{left} of {MOVES}</dd></div>
      </dl>
      <div className="realm-body">
        <div className="realm-left">
          <div className="realm-levels" role="group" aria-label="Show on the map">{(['mood', 'jobs', 'crime'] as const).map((l) => <button key={l} type="button" data-nav aria-pressed={layer === l} onClick={() => setLayer(l)}>{l === 'mood' ? 'Mood' : l === 'jobs' ? 'Work' : 'Crime'}</button>)}</div>
          <CountryMap game={game} r={r} layer={layer} picked={at} onPick={(id) => { setPlace(id); if (tab !== 'building') setTab('place'); }} />
        </div>
        <div className="realm-right">
          <div className="realm-tabs" role="tablist" aria-label="Running the country">{tabs.map((t) => <button key={t.id} type="button" role="tab" data-nav aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>)}</div>
          {tab === 'place' && <Place {...pane} id={at} onBuild={() => { setPlace(at); setTab('building'); }} />}
          {tab === 'money' && <Money {...pane} />}
          {tab === 'ministers' && <Ministers {...pane} />}
          {tab === 'building' && <Building {...pane} at={at} />}
          {tab === 'abroad' && <Abroad {...pane} />}
          {tab === 'war' && <War {...pane} />}
        </div>
      </div>
      {r.news.length > 0 && <div className="realm-latest"><h4>Lately</h4><ul className="realm-news">{r.news.slice(0, 7).map((n, i) => <li key={i} className={n.good === undefined ? undefined : n.good ? 'good' : 'bad'}><time>{formatDate(n.day)}</time>{n.text}</li>)}</ul></div>}
    </section>
  );
}
