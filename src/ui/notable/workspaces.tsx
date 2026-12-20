/**
 * The nine notable-career boards. Each one is a distinct full-stage layout: pitch, ops room, war room, docket,
 * founder console, charts desk, crown chamber, operations table and trading desk. They share only the frame and the
 * board-move primitive; the centre of each board is deliberately its own thing.
 */
import { useState, type ReactElement } from 'react';
import type { Game } from '../../engine/game';
import type { NotableActionResult, NotableCareerId } from '../../notable/types';
import { NotableFrame, toneClass } from './NotableFrame';

function useMoves(game: Game, id: NotableCareerId, onChange: () => void) {
  const [note, setNote] = useState<NotableActionResult>();
  const views = game.notableBoards(id);
  const run = (actionId: string) => {
    setNote(game.notableBoardAction(id, actionId));
    onChange();
  };
  return { views, note, run };
}

function Moves({ game, id, onChange, only }: { game: Game; id: NotableCareerId; onChange: () => void; only?: string[] }) {
  const { views, note, run } = useMoves(game, id, onChange);
  return (
    <div className="nw-moves">
      {views.filter(({ action }) => !only || only.includes(action.id)).map(({ action, locked }) => (
        <button key={action.id} data-nav className="nw-btn" disabled={Boolean(locked)} title={locked ?? action.hint} onClick={() => run(action.id)}>
          <span className="nw-btn-top"><strong>{action.label}</strong>{action.costWeeks ? <span className="nw-tag">{action.costWeeks}w</span> : null}</span>
          <span className="nw-hint">{locked ?? action.hint}</span>
        </button>
      ))}
      {note && <p className={`nw-result ${toneClass(note.tone)}`} role="status">{note.text}</p>}
    </div>
  );
}

function Bars({ rows }: { rows: { label: string; value: number; note?: string; tone?: 'good' | 'bad' | 'warn' }[] }) {
  return (
    <div className="nw-bars">
      {rows.map((row) => (
        <div key={row.label} className="nw-bar-row">
          <span>{row.label}</span>
          <span className="nw-bar"><i className={row.tone ? `nw-${row.tone}` : ''} style={{ width: `${Math.max(0, Math.min(100, row.value))}%` }} /></span>
          <strong>{row.note ?? `${Math.round(row.value)}%`}</strong>
        </div>
      ))}
    </div>
  );
}

// 1 · Footballer -------------------------------------------------------------------------------------------------------
export function PitchWorkspace({ game, onChange }: { game: Game; onChange: () => void }) {
  const track = game.notableTrack('footballer')!;
  const form = track.metrics.form ?? 50;
  const club = track.metrics.club ?? 40;
  const fixtures = ['Riverside FC', 'Northgate United', 'Harbour City', 'Kings Park', 'Athletic Club'];
  return (
    <NotableFrame game={game} id="footballer" onChange={onChange}>
      <div className="nw-pitch-grid">
        <section className="nw-card nw-pitch-card">
          <h3>Tactical pitch</h3>
          <p className="nw-hint">Your role card for the next fixture. Form decides the role, load decides the minutes.</p>
          <div className="nw-pitch" aria-label="Pitch role">
            <span className="nw-pitch-line" />
            <span className="nw-pitch-circle" />
            <span className={`nw-role ${form >= 65 ? 'nw-role-hot' : form >= 45 ? '' : 'nw-role-cold'}`}>
              <strong>{form >= 70 ? 'Inside forward' : form >= 50 ? 'Wide midfielder' : 'Rotation option'}</strong>
              <span>{Math.round(form)} form</span>
            </span>
          </div>
          <div className="nw-record">
            <span>Club standing <strong>{Math.round(club)}</strong></span>
            <span>Wage <strong>{track.metrics.wageWeeks ?? 0}w</strong></span>
            <span>Minutes <strong>{track.load >= 75 ? 'Managed' : 'Full'}</strong></span>
          </div>
        </section>

        <section className="nw-card">
          <h3>League table</h3>
          <table className="nw-table"><thead><tr><th>#</th><th>Club</th><th>Pts</th></tr></thead><tbody>
            {['Riverside FC', 'Northgate United', 'Harbour City', 'Kings Park', club >= 60 ? 'Athletic Club' : 'Athletic Club'].map((name, index) => (
              <tr key={name} className={index === 0 && club >= 60 ? 'nw-ours' : undefined}><td>{index + 1}</td><td>{name}</td><td>{72 - index * 4 - (index > 0 && club < 40 ? 6 : 0)}</td></tr>
            ))}
          </tbody></table>
          <h3 className="nw-subhead">Fixture strip</h3>
          <div className="nw-fixtures">
            {fixtures.map((fixture, index) => (
              <span key={fixture} className={index === 0 ? 'nw-next' : undefined}><em>{index === 0 ? 'Next' : `+${index}`}</em>{fixture}</span>
            ))}
          </div>
        </section>

        <section className="nw-card nw-wide-card">
          <h3>Contract &amp; transfer console</h3>
          <p className="nw-hint">Release clauses, wage demands and the agent who always has another club on the line.</p>
          <Bars rows={[
            { label: 'Club standing', value: club, tone: club >= 60 ? 'good' : club <= 25 ? 'bad' : 'warn' },
            { label: 'Form', value: form, tone: form >= 60 ? 'good' : 'warn' },
            { label: 'Fitness', value: 100 - track.load, tone: 100 - track.load < 40 ? 'bad' : 'good' },
          ]} />
          <Moves game={game} id="footballer" onChange={onChange} only={['terms', 'transfer', 'media', 'first_team']} />
        </section>
      </div>
    </NotableFrame>
  );
}

// 2 · Military & Intelligence ----------------------------------------------------------------------------------------
export function ServiceWorkspace({ game, onChange }: { game: Game; onChange: () => void }) {
  const track = game.notableTrack('service')!;
  const readiness = track.metrics.readiness ?? 60;
  const brass = track.metrics.brass ?? 40;
  const intel = track.metrics.intel ?? 30;
  const ranks = ['Cadet', 'Lieutenant', 'Captain', 'Major', 'Colonel'];
  return (
    <NotableFrame game={game} id="service" onChange={onChange}>
      <div className="nw-ops-grid">
        <section className="nw-card nw-ladder">
          <h3>Rank &amp; branch ladder</h3>
          {ranks.map((rank, index) => (
            <div key={rank} className={`nw-rung${index === Math.min(4, track.tier) ? ' nw-current' : ''}${index < track.tier ? ' nw-passed' : ''}`}>
              <span>{index + 1}</span><strong>{rank}</strong><em>{index === 4 ? 'Top brass' : index === 2 ? 'Special forces' : index === 1 ? 'MI6 / CIA' : 'Enlisted'}</em>
            </div>
          ))}
        </section>

        <section className="nw-card">
          <h3>Readiness board</h3>
          <Bars rows={[
            { label: 'Unit readiness', value: readiness, tone: readiness >= 60 ? 'good' : 'warn' },
            { label: 'Brass loyalty', value: brass, tone: brass >= 55 ? 'good' : 'warn' },
            { label: 'Intel clearance', value: intel, tone: intel >= 50 ? 'good' : 'warn' },
          ]} />
          <p className="nw-hint">Clearance {track.metrics.clearance ?? 1} · operations {track.wins} · setbacks {track.setbacks}.</p>
          <Moves game={game} id="service" onChange={onChange} only={['patrol', 'sweep']} />
        </section>

        <section className="nw-card nw-wide-card">
          <h3>Command network</h3>
          <p className="nw-hint">The mess, the board and the general who remembers your name.</p>
          <Moves game={game} id="service" onChange={onChange} only={['mess', 'selection']} />
        </section>
      </div>
    </NotableFrame>
  );
}

// 3 · Politician ------------------------------------------------------------------------------------------------------
export function WarRoomWorkspace({ game, onChange }: { game: Game; onChange: () => void }) {
  const track = game.notableTrack('politician')!;
  const approval = track.metrics.approval ?? 42;
  const party = track.metrics.party ?? 48;
  const capital = track.metrics.capital ?? 20;
  const bills = game.state.politics?.bills ?? [];
  return (
    <NotableFrame game={game} id="politician" onChange={onChange}>
      <div className="nw-war-grid">
        <section className="nw-card nw-wide-card">
          <h3>Live bill board</h3>
          <p className="nw-hint">Whip, cut a deal or free the vote. The bar is the room, not the speech.</p>
          <div className="nw-bills">
            {(bills.length ? bills.slice(0, 3) : [
              { id: 'bill_rates', title: 'Emergency Housing (Rates) Bill', status: 'draft' },
              { id: 'bill_defence', title: 'Defence Procurement Reform', status: 'draft' },
              { id: 'bill_data', title: 'Data & AI Accountability Bill', status: 'draft' },
            ]).map((bill, index) => {
              const support = Math.max(18, Math.min(72, approval + index * 4 - 6));
              return (
                <div key={bill.id} className="nw-bill">
                  <div className="nw-bill-head"><strong>{bill.title}</strong><span className="nw-tag">{bill.status}</span></div>
                  <div className="nw-vote"><span className="nw-vote-aye" style={{ width: `${support}%` }} /><span className="nw-vote-nay" style={{ width: `${100 - support}%` }} /></div>
                  <div className="nw-bill-foot"><span>Aye {support}</span><span>No {100 - support}</span><span>Pass odds {Math.round(support * 0.9)}%</span></div>
                </div>
              );
            })}
          </div>
          <Moves game={game} id="politician" onChange={onChange} only={['whip', 'deal']} />
        </section>

        <section className="nw-card">
          <h3>Cabinet &amp; dirt file</h3>
          <Bars rows={[
            { label: 'Party grip', value: party, tone: party >= 55 ? 'good' : 'bad' },
            { label: 'Public approval', value: approval, tone: approval >= 50 ? 'good' : 'warn' },
            { label: 'Political capital', value: capital, tone: capital >= 30 ? 'good' : 'warn' },
            { label: 'Military loyalty', value: track.metrics.military ?? 50, tone: 'good' },
          ]} />
          <Moves game={game} id="politician" onChange={onChange} only={['fundraise', 'dirt']} />
        </section>

        <section className="nw-card">
          <h3>Constituency &amp; media</h3>
          <p className="nw-hint">The local paper, the phone-in and the clip that decides the weekend.</p>
          <Moves game={game} id="politician" onChange={onChange} only={['whip', 'dirt']} />
        </section>
      </div>
    </NotableFrame>
  );
}

// 4 · Lawyer -----------------------------------------------------------------------------------------------------------
export function DocketWorkspace({ game, onChange }: { game: Game; onChange: () => void }) {
  const track = game.notableTrack('lawyer')!;
  const activeCase = game.state.law?.activeCase;
  const docket = activeCase
    ? [{ id: activeCase.id, title: activeCase.title, stage: activeCase.stage, stake: activeCase.stake }]
    : [
      { id: 'case_criminal', title: 'R v Halloran — the warehouse assault', stage: 'review', stake: 'major' },
      { id: 'case_corporate', title: 'Meridian Holdings — shareholder action', stage: 'draft', stake: 'small' },
      { id: 'case_constitutional', title: 'The minister and the memo', stage: 'draft', stake: 'high' },
    ];
  return (
    <NotableFrame game={game} id="lawyer" onChange={onChange}>
      <div className="nw-docket-grid">
        <section className="nw-card nw-wide-card">
          <h3>Active case docket</h3>
          <p className="nw-hint">Select a brief, manage prep load and keep the client informed.</p>
          <div className="nw-docket">
            {docket.map((entry) => (
              <div key={entry.id} className="nw-docket-row">
                <span className="nw-docket-mark">§</span>
                <div><strong>{entry.title}</strong><span>{entry.stake} stake · {entry.stage}</span></div>
                <button data-nav className="nw-btn nw-small" disabled={Boolean(game.state.law?.activeCase)} onClick={() => undefined}>On the desk</button>
              </div>
            ))}
          </div>
          <Moves game={game} id="lawyer" onChange={onChange} only={['brief', 'witness']} />
        </section>

        <section className="nw-card">
          <h3>Evidence &amp; witness leverage</h3>
          <Bars rows={[
            { label: 'Win rate', value: track.metrics.winRate ?? 50, tone: 'good' },
            { label: 'Judicial standing', value: track.metrics.judicial ?? 35, tone: 'warn' },
            { label: 'Chambers prestige', value: track.metrics.prestige ?? 30, tone: 'warn' },
            { label: 'Caseload fatigue', value: track.metrics.fatigue ?? 0, tone: (track.metrics.fatigue ?? 0) > 65 ? 'bad' : 'good' },
          ]} />
          <Moves game={game} id="lawyer" onChange={onChange} only={['motion', 'chambers']} />
        </section>

        <section className="nw-card">
          <h3>Chambers ladder</h3>
          {['Trainee', 'Associate', 'KC / Partner', 'Judge'].map((rank, index) => (
            <div key={rank} className={`nw-rung${index === Math.min(3, track.tier) ? ' nw-current' : ''}`}><span>{index + 1}</span><strong>{rank}</strong><em>{index === 0 ? 'Pupillage' : index === 3 ? 'The bench' : 'Practice'}</em></div>
          ))}
        </section>
      </div>
    </NotableFrame>
  );
}

// 5 · Tech founder ----------------------------------------------------------------------------------------------------
export function FounderWorkspace({ game, onChange }: { game: Game; onChange: () => void }) {
  const track = game.notableTrack('founder')!;
  const equity = track.metrics.equity ?? 100;
  const rounds = [
    { name: 'Pre-seed', equity: 100, valuation: 1 },
    { name: 'Seed', equity: 88, valuation: 4 },
    { name: 'Series A', equity: 72, valuation: 14 },
    { name: 'Series B', equity: 55, valuation: 48 },
    { name: 'IPO / Exit', equity: 38, valuation: 160 },
  ];
  return (
    <NotableFrame game={game} id="founder" onChange={onChange}>
      <div className="nw-founder-grid">
        <section className="nw-card nw-wide-card">
          <h3>Cap table &amp; funding rounds</h3>
          <div className="nw-captable">
            {rounds.map((round, index) => (
              <div key={round.name} className={`nw-round${index <= track.tier ? ' nw-done' : ''}`}>
                <strong>{round.name}</strong>
                <span>{round.equity}% founder</span>
                <span>£{round.valuation}M</span>
              </div>
            ))}
          </div>
          <div className="nw-equity-bar"><i style={{ width: `${Math.max(0, Math.min(100, equity))}%` }} /><span>{Math.round(equity)}% yours</span></div>
          <Moves game={game} id="founder" onChange={onChange} only={['raise', 'burn']} />
        </section>

        <section className="nw-card">
          <h3>Product &amp; growth</h3>
          <Bars rows={[
            { label: 'Product', value: track.metrics.product ?? 35, tone: 'good' },
            { label: 'Users', value: Math.min(100, track.metrics.users ?? 10), note: `${Math.round(track.metrics.users ?? 10)}k`, tone: 'good' },
            { label: 'Runway', value: Math.min(100, (track.metrics.runway ?? 9) * 5), note: `${Math.round(track.metrics.runway ?? 9)} mo`, tone: (track.metrics.runway ?? 9) <= 4 ? 'bad' : 'good' },
            { label: 'Burn', value: Math.min(100, (track.metrics.burn ?? 1) * 8), note: `£${Math.round(track.metrics.burn ?? 1)}k/wk`, tone: 'warn' },
          ]} />
          <Moves game={game} id="founder" onChange={onChange} only={['ship', 'poach']} />
        </section>

        <section className="nw-card">
          <h3>Board &amp; narrative</h3>
          <p className="nw-hint">The board has a vote. The story has a life of its own.</p>
          <Bars rows={[{ label: 'Board control', value: track.metrics.board ?? 50, tone: (track.metrics.board ?? 50) >= 50 ? 'good' : 'bad' }]} />
          <Moves game={game} id="founder" onChange={onChange} only={['raise']} />
        </section>
      </div>
    </NotableFrame>
  );
}

// 6 · Music & film -----------------------------------------------------------------------------------------------------
export function StudioWorkspace({ game, onChange }: { game: Game; onChange: () => void }) {
  const track = game.notableTrack('studio')!;
  const streams = track.metrics.streams ?? 0;
  return (
    <NotableFrame game={game} id="studio" onChange={onChange}>
      <div className="nw-studio-grid">
        <section className="nw-card nw-wide-card">
          <h3>Charts &amp; royalty ledger</h3>
          <div className="nw-chart-head">
            <span className="nw-chart-rank">{track.metrics.chart ? `#${Math.round(track.metrics.chart)}` : '—'}</span>
            <div><strong>{track.metrics.chart ? 'On the chart' : 'Uncharted'}</strong><span>{Math.round(streams)}M streams · {Math.round(track.metrics.masters ?? 100)}% masters</span></div>
          </div>
          <table className="nw-table"><thead><tr><th>Release</th><th>Format</th><th>Streams</th><th>Royalty</th></tr></thead><tbody>
            <tr><td>Latest single</td><td>Single</td><td>{Math.round(streams * 0.6)}M</td><td>£{Math.round(streams * 1.4)}k</td></tr>
            <tr><td>Album cycle</td><td>Album</td><td>{Math.round(streams * 0.3)}M</td><td>£{Math.round(streams * 0.8)}k</td></tr>
            <tr><td>Tour receipts</td><td>Live</td><td>—</td><td>£{Math.round(streams * 0.5)}k</td></tr>
          </tbody></table>
          <Moves game={game} id="studio" onChange={onChange} only={['single', 'deal', 'tour']} />
        </section>

        <section className="nw-card">
          <h3>Release &amp; production board</h3>
          <p className="nw-hint">Independent or major, the rollout is the product.</p>
          <Bars rows={[
            { label: 'Clout', value: track.metrics.clout ?? 25, tone: 'good' },
            { label: 'Public love', value: track.metrics.reputation ?? 50, tone: 'good' },
            { label: 'Masters owned', value: track.metrics.masters ?? 100, tone: (track.metrics.masters ?? 100) >= 50 ? 'good' : 'bad' },
          ]} />
          <Moves game={game} id="studio" onChange={onChange} only={['beef']} />
        </section>

        <section className="nw-card">
          <h3>PR &amp; rival rollout</h3>
          <p className="nw-hint">A beef is a marketing plan with legal risk attached.</p>
          <Moves game={game} id="studio" onChange={onChange} only={['beef', 'single']} />
        </section>
      </div>
    </NotableFrame>
  );
}

// 7 · Royalty ---------------------------------------------------------------------------------------------------------
export function CrownWorkspace({ game, onChange }: { game: Game; onChange: () => void }) {
  const [view, setView] = useState<'household' | 'duties' | 'power' | 'family'>('household');
  const track = game.notableTrack('royalty')!;
  const line = game.state.royalty?.line ?? [];
  const succession = line.length
    ? line.slice(0, 5).map((entry) => ({ name: entry.name, relation: entry.relation }))
    : [
      { name: 'The Sovereign', relation: 'monarch' },
      { name: 'The Prince of Wales', relation: 'heir apparent' },
      { name: 'The Duke of Mercia', relation: 'second in line' },
      { name: 'You', relation: 'third in line' },
      { name: 'The young heirs', relation: 'fourth and fifth' },
    ];
  return (
    <NotableFrame game={game} id="royalty" onChange={onChange}>
      <nav className="crown-tabs" aria-label="Crown sections">{(['household', 'duties', 'power', 'family'] as const).map((key) => <button data-nav key={key} className={view === key ? 'active' : ''} aria-pressed={view === key} onClick={() => setView(key)}>{({ household: 'Household', duties: 'Duties & visits', power: 'Public power', family: 'Family & succession' })[key]}</button>)}</nav>
      <div className="crown-focus">
        {(view === 'household' || view === 'family') && <section className="nw-card nw-crown-card">
          <h3>Line of succession</h3>
          <p className="nw-hint">See who comes next and where you stand in the family.</p>
          <ol className="nw-succession">
            {succession.map((entry, index) => (
              <li key={`${entry.name}-${index}`} className={entry.name === 'You' ? 'nw-me' : undefined}>
                <span>{index + 1}</span><strong>{entry.name}</strong><em>{entry.relation}</em>
              </li>
            ))}
          </ol>
        </section>}
        {view === 'duties' && <section className="nw-card">
          <h3>Palace duties &amp; intrigue</h3>
          <p className="nw-hint">Visits and causes can lift support. Family trouble can spill into the papers.</p>
          <Moves game={game} id="royalty" onChange={onChange} only={['tour', 'patron']} />
        </section>}
        {view === 'power' && <section className="nw-card nw-wide-card">
          <h3>Constitutional balance</h3>
          <Bars rows={[
            { label: 'Public favour', value: track.metrics.favor ?? 55, tone: 'good' },
            { label: 'Legitimacy', value: track.metrics.legitimacy ?? 72, tone: 'good' },
            { label: 'Royal treasury', value: track.metrics.treasury ?? 80, tone: 'good' },
            { label: 'Direct rule', value: track.metrics.directRule ?? 8, tone: (track.metrics.directRule ?? 8) >= 55 ? 'bad' : 'warn' },
          ]} />
          <p className="nw-hint">The more power you take, the more likely parliament and the public push back.</p>
          <Moves game={game} id="royalty" onChange={onChange} only={['pm']} />
        </section>}
        {view === 'family' && <section className="nw-card">
          <h3>Family pressure</h3><p className="nw-hint">Keep relatives close, or their private rows can become public ones.</p>
          <Moves game={game} id="royalty" onChange={onChange} only={['relative']} />
        </section>}
      </div>
    </NotableFrame>
  );
}

// 8 · Organized crime -------------------------------------------------------------------------------------------------
export function OperationsWorkspace({ game, onChange }: { game: Game; onChange: () => void }) {
  const track = game.notableTrack('syndicate')!;
  const heat = track.metrics.heat ?? 8;
  const crew = game.state.player.paths.crime.crew ?? [];
  return (
    <NotableFrame game={game} id="syndicate" onChange={onChange}>
      <div className="nw-ops-grid">
        <section className="nw-card nw-radar-card">
          <h3>Heat radar</h3>
          <div className={`nw-radar${heat >= 55 ? ' nw-hot' : ''}`} aria-label={`Heat ${Math.round(heat)}`}>
            <span className="nw-radar-sweep" />
            <strong>{Math.round(heat)}</strong>
          </div>
          <div className="nw-cash-split">
            <span><em>Clean</em><strong>£{Math.round(track.metrics.clean ?? 0)}k</strong></span>
            <span><em>Dirty</em><strong>£{Math.round(track.metrics.dirty ?? 0)}k</strong></span>
          </div>
          <Bars rows={[
            { label: 'Syndicate power', value: track.metrics.power ?? 28, tone: 'good' },
            { label: 'Judge immunity', value: track.metrics.immunity ?? 0, tone: (track.metrics.immunity ?? 0) >= 40 ? 'good' : 'warn' },
          ]} />
        </section>

        <section className="nw-card nw-wide-card">
          <h3>Territory, fronts &amp; supply</h3>
          <p className="nw-hint">Every front launders. Every route has a gate. Every gate has a price.</p>
          <Moves game={game} id="syndicate" onChange={onChange} only={['front', 'customs', 'informant', 'rival']} />
        </section>

        <section className="nw-card">
          <h3>Lieutenants</h3>
          {crew.length ? crew.slice(0, 4).map((member) => (
            <div key={member.npcId} className="nw-lieutenant"><strong>{member.role}</strong><span>Loyalty {Math.round(member.loyalty)}</span><span>Nerve {Math.round(member.nerve ?? 50)}</span></div>
          )) : <p className="nw-hint">No crew on the books yet. The table runs on people who owe you.</p>}
          <p className="nw-hint">Informants are a cost of doing business. So are the ones you miss.</p>
        </section>
      </div>
    </NotableFrame>
  );
}

// 9 · Corporate & high finance ----------------------------------------------------------------------------------------
export function TradingDeskWorkspace({ game, onChange }: { game: Game; onChange: () => void }) {
  const track = game.notableTrack('finance')!;
  const pnl = track.metrics.pnl ?? 0;
  return (
    <NotableFrame game={game} id="finance" onChange={onChange}>
      <div className="nw-desk-grid">
        <section className="nw-card nw-pnl-card">
          <h3>P&amp;L desk</h3>
          <div className={`nw-pnl ${pnl >= 0 ? 'nw-good' : 'nw-bad'}`}>
            <span>{pnl >= 0 ? 'Up' : 'Down'}</span>
            <strong>{pnl >= 0 ? '+' : '−'}£{Math.abs(Math.round(pnl))}k</strong>
            <em>this quarter</em>
          </div>
          <Bars rows={[
            { label: 'Board influence', value: track.metrics.board ?? 30, tone: 'good' },
            { label: 'Compliance heat', value: track.metrics.compliance ?? 12, tone: (track.metrics.compliance ?? 12) >= 55 ? 'bad' : 'warn' },
            { label: 'Stress load', value: track.metrics.stress ?? 18, tone: (track.metrics.stress ?? 18) >= 70 ? 'bad' : 'warn' },
          ]} />
        </section>

        <section className="nw-card nw-wide-card">
          <h3>Deal &amp; market moves</h3>
          <p className="nw-hint">M&amp;A mandates, leverage and the tips that never go in the file.</p>
          <Moves game={game} id="finance" onChange={onChange} only={['pitch', 'leverage', 'board', 'compliance']} />
        </section>

        <section className="nw-card">
          <h3>Boardroom alliances</h3>
          <p className="nw-hint">The board is a constituency. So is the compliance team, unfortunately.</p>
          <Bars rows={[
            { label: 'Allies on the board', value: track.metrics.board ?? 30, tone: 'good' },
            { label: 'Regulator exposure', value: track.metrics.compliance ?? 12, tone: (track.metrics.compliance ?? 12) >= 40 ? 'bad' : 'good' },
          ]} />
        </section>
      </div>
    </NotableFrame>
  );
}

export const NOTABLE_WORKSPACES: Record<NotableCareerId, (props: { game: Game; onChange: () => void }) => ReactElement> = {
  footballer: PitchWorkspace,
  service: ServiceWorkspace,
  politician: WarRoomWorkspace,
  lawyer: DocketWorkspace,
  founder: FounderWorkspace,
  studio: StudioWorkspace,
  royalty: CrownWorkspace,
  syndicate: OperationsWorkspace,
  finance: TradingDeskWorkspace,
};

export function NotableWorkspace({ game, id, onChange }: { game: Game; id: NotableCareerId; onChange: () => void }) {
  const Workspace = NOTABLE_WORKSPACES[id];
  return <Workspace game={game} onChange={onChange} />;
}
