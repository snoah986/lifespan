/**
 * The full-stage frame every notable career sits inside: hero + telemetry, a load gauge, the training rail, the
 * one-edge prep slot and the board-triggered scenarios. Each career supplies its own centre board.
 */
import { useState, type ReactNode } from 'react';
import type { Game } from '../../engine/game';
import { formatMoney } from '../../engine/money';
import { attributeLabel } from '../../engine/attributes';
import { LOAD_RED, LOAD_MAX, coachCost, notableSummary, scenarioRun } from '../../notable/engine';
import type { NotableActionResult, NotableCareerId, NotableTone, NotableTrack, ScenarioDef } from '../../notable/types';

const RANKS: Record<NotableCareerId, string[]> = {
  footballer: ['Academy', 'Rotation', 'First team', 'Star', 'Icon'],
  service: ['Cadet', 'Lieutenant', 'Captain', 'Major', 'Colonel'],
  politician: ['Candidate', 'Councillor', 'MP', 'Minister', 'Leader'],
  lawyer: ['Trainee', 'Associate', 'KC', 'Judge', 'Law Lord'],
  founder: ['Garage', 'Seed', 'Series A', 'Scale', 'Unicorn'],
  studio: ['Demo', 'Signed', 'Charting', 'Headliner', 'Mogul'],
  royalty: ['Heir', 'Working royal', 'Senior royal', 'Heir apparent', 'Sovereign'],
  syndicate: ['Runner', 'Soldier', 'Lieutenant', 'Underboss', 'Boss'],
  finance: ['Analyst', 'Associate', 'VP', 'MD', 'Partner'],
};

export function rankLabel(track: NotableTrack): string {
  return rankLabelFor(track.career, track.tier);
}

export function rankLabelFor(career: NotableCareerId, tier: number): string {
  return RANKS[career][Math.min(4, Math.max(0, tier))]!;
}

export function toneClass(tone: NotableTone | undefined): string {
  return tone ? `nw-${tone}` : 'nw-neutral';
}

function Note({ note }: { note?: NotableActionResult }) {
  if (!note?.text) return null;
  return <p className={`nw-result ${toneClass(note.tone)}`} role="status">{note.text}</p>;
}

function LoadGauge({ track }: { track: NotableTrack }) {
  const width = Math.min(100, Math.max(0, track.load));
  return (
    <div className={`nw-gauge${track.load >= LOAD_RED ? ' nw-red-zone' : ''}`} aria-label={`Load ${Math.round(track.load)} of ${LOAD_MAX}`}>
      <div className="nw-gauge-head">
        <span>Load</span>
        <strong>{Math.round(track.load)}<em>/{LOAD_MAX}</em></strong>
      </div>
      <div className="nw-gauge-track"><span style={{ width: `${width}%` }} /></div>
      <p className="nw-gauge-note">
        {track.load >= LOAD_MAX ? 'Fully loaded — rest before another session.' : track.load >= LOAD_RED ? 'Red zone: injury or burnout risk rises with every push.' : 'Green. Push the ceiling while the body allows it.'}
      </p>
    </div>
  );
}

export function NotableFrame({
  game,
  id,
  onChange,
  children,
}: {
  game: Game;
  id: NotableCareerId;
  onChange: () => void;
  children: ReactNode;
}) {
  const summary = notableSummary(game.sim, id);
  const { def, track, youth } = summary;
  const [note, setNote] = useState<NotableActionResult>();
  const s = game.state;
  const run = scenarioRun(game.sim, id);

  if (!track?.active) {
    return (
      <section className={`notable-workspace accent-${def.accent}`}>
        <header className="nw-hero">
          <div>
            <p className="nw-kicker">{def.kicker}</p>
            <h2>{def.label}</h2>
            <p className="nw-blurb">{def.blurb}</p>
          </div>
        </header>
        <div className="nw-empty">
          <p>This board opens once you are on the {def.label} track. Pursue it from the Career tab’s notable careers board.</p>
        </div>
      </section>
    );
  }

  const act = (result: NotableActionResult) => {
    setNote(result);
    onChange();
  };

  return (
    <section className={`notable-workspace accent-${def.accent}${track.load >= LOAD_RED ? ' nw-pressured' : ''}`} aria-label={`${def.label}: ${def.title}`}>
      <header className="nw-hero">
        <div className="nw-identity">
          <p className="nw-kicker">{def.kicker} · {def.title}</p>
          <h2>{def.label}</h2>
          <p className="nw-rank">{rankLabel(track)} <span>· rung {Math.min(5, track.tier + 1)} of 5</span></p>
          <p className="nw-blurb">{def.blurb}</p>
        </div>
        <div className="nw-telemetry" aria-label="Career telemetry">
          {summary.telemetry.map((item) => (
            <span key={item.label} className={`nw-stat nw-${item.tone ?? 'neutral'}`} title={item.note}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
            </span>
          ))}
        </div>
      </header>

      <div className="nw-status">
        <LoadGauge track={track} />
        <div className="nw-standing">
          <span>Standing</span>
          <strong>{Math.round(track.standing)}</strong>
          <span className="nw-standing-track"><i style={{ width: `${track.standing}%` }} /></span>
        </div>
        <div className="nw-record">
          <span>Wins <strong>{track.wins}</strong></span>
          <span>Setbacks <strong>{track.setbacks}</strong></span>
          <span>Coach <strong>{track.coach}/3</strong></span>
        </div>
      </div>

      <Note note={note ?? (track.lastResult ? { ok: true, text: track.lastResult.text, tone: track.lastResult.tone } : undefined)} />

      {youth ? (
        <div className="nw-youth">
          <p className="nw-kicker">Under {def.fullAge}</p>
          <h3>{def.youth.title}</h3>
          <p>{def.youth.hint}</p>
          <p className="nw-hint">Adult powers stay locked until {def.fullAge}. Until then the only move is deliberate practice.</p>
          <button
            data-nav
            className="nw-btn nw-primary"
            disabled={(track.cooldowns.youth ?? -Infinity) > s.day}
            onClick={() => act(game.notableYouthPrep(id))}
          >
            { (track.cooldowns.youth ?? -Infinity) > s.day ? `Next session in ${track.cooldowns.youth! - s.day} days` : `Run ${def.youth.title.toLowerCase()}` }
          </button>
        </div>
      ) : (
        <div className="nw-body">
          <aside className="nw-rail" aria-label="Training and preparation">
            <TrainingPanel game={game} id={id} onResult={act} />
            <EdgePanel game={game} id={id} onResult={act} />
            <section className="nw-card">
              <h3>Backroom</h3>
              <p className="nw-hint">Better coaches raise the skill ceiling and unlock the best sessions.</p>
              <button data-nav className="nw-btn" onClick={() => act(game.notableHireCoach(id))}>
                {track.coach >= 3 ? 'Best team in place' : `Hire coach ${track.coach + 1} · ${formatMoney(coachCost(game.sim, id), { date: s.day })}`}
              </button>
              <button data-nav className="nw-btn" onClick={() => act(game.notableRest(id))}>
                Rest days · load −28
              </button>
            </section>
          </aside>

          <div className="nw-main">{children}</div>

          <aside className="nw-rail nw-rail-right" aria-label="Scenarios">
            <ScenarioPanel game={game} id={id} onResult={act} />
            <section className="nw-card nw-prep-card">
              <h3>Tactical prep</h3>
              {summary.edge ? (
                <>
                  <strong>{summary.edge.label}</strong>
                  <p className="nw-hint">Locked for {Math.max(0, (track.edgeUntil ?? 0) - s.day)} more days. It applies to the next scenario and unlocks its edge choice.</p>
                </>
              ) : (
                <p className="nw-hint">No edge locked. Choose one from the prep panel before a milestone or scenario.</p>
              )}
            </section>
          </aside>
        </div>
      )}

      {run && <p className="nw-hint nw-scenario-open">A board scenario is open — resolve it to continue.</p>}
    </section>
  );
}

function TrainingPanel({ game, id, onResult }: { game: Game; id: NotableCareerId; onResult: (r: NotableActionResult) => void }) {
  const views = game.notableTraining(id);
  return (
    <section className="nw-card">
      <h3>Training</h3>
      <p className="nw-hint">Diminishing returns per module. Coach level gates the ceiling; the red zone gates your body.</p>
      <div className="nw-list">
        {views.map(({ module, uses, gain, locked }) => (
          <button key={module.id} data-nav className="nw-btn nw-train" disabled={Boolean(locked)} title={locked ?? module.hint} onClick={() => onResult(game.notableTrain(id, module.id))}>
            <span className="nw-btn-top"><strong>{module.label}</strong><span className="nw-tag">+{gain} · load {module.load}</span></span>
            <span className="nw-hint">{locked ?? `${module.hint}${uses ? ` · used ${uses}×` : ''}`}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function EdgePanel({ game, id, onResult }: { game: Game; id: NotableCareerId; onResult: (r: NotableActionResult) => void }) {
  const views = game.notableEdges(id);
  return (
    <section className="nw-card">
      <h3>Tactical edge</h3>
      <p className="nw-hint">One edge at a time. Lock it before the board opens.</p>
      <div className="nw-list">
        {views.map(({ edge, locked }) => (
          <button key={edge.id} data-nav className="nw-btn" disabled={Boolean(locked)} title={locked ?? edge.hint} onClick={() => onResult(game.notableLockEdge(id, edge.id))}>
            <span className="nw-btn-top"><strong>{edge.label}</strong><span className="nw-tag">+{edge.bonus}</span></span>
            <span className="nw-hint">{locked ?? `${edge.hint} · ${edge.costWeeks}w`}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function ScenarioPanel({ game, id, onResult }: { game: Game; id: NotableCareerId; onResult: (r: NotableActionResult) => void }) {
  const def = game.notableDefinition(id);
  const track = game.notableTrack(id);
  return (
    <section className="nw-card">
      <h3>Board scenarios</h3>
      <p className="nw-hint">Milestones that change the numbers. Each has its own window.</p>
      <div className="nw-list">
        {def.scenarios.map((scenario: ScenarioDef) => {
          const blocked = game.notableScenarioBlocked(id, scenario.id);
          const cooldown = track?.cooldowns[`scenario:${scenario.id}`];
          return (
            <button key={scenario.id} data-nav className="nw-btn nw-scenario" disabled={Boolean(blocked)} title={blocked ?? scenario.body} onClick={() => onResult(game.notableStartScenario(id, scenario.id))}>
              <span className="nw-btn-top"><strong>{scenario.label}</strong><span className="nw-tag">{scenario.kicker}</span></span>
              <span className="nw-hint">{blocked ?? (cooldown && cooldown > game.state.day ? `Ready in ${cooldown - game.state.day} days` : scenario.title)}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function AttributeRow({ ids, game }: { ids: string[]; game: Game }) {
  return (
    <span className="nw-attrs">
      {ids.map((attr) => (
        <span key={attr} className="nw-attr">{attributeLabel(attr)} <strong>{(game.state.player.attributes as Record<string, number>)[attr]}</strong></span>
      ))}
    </span>
  );
}
