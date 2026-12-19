/**
 * Full-stage overlays for the notable careers: the stat-linked entry scene, the inbound scout/recruiter Priority
 * Transmission and the board-triggered tactical scenario.
 *
 * Every overlay offers a real decision (never a single "Continue" button): passive flavour stays in the timeline.
 */
import { useState } from 'react';
import type { Game } from '../../engine/game';
import type { NotableActionResult, NotableCareerId, ScenarioDef, ScenarioChoiceDef } from '../../notable/types';
import { AttributeRow, rankLabelFor, toneClass } from './NotableFrame';

function attrIds(def: { choices: { skills?: string[] }[] }): string[] {
  return [...new Set(def.choices.flatMap((choice) => choice.skills ?? []))];
}

/** Words for a stat-only entry projection; the exact figures stay in the tooltip (B-PT-04). */
export function entryOutlook(projection: number, pass: number, tier2: number, tier3: number): { word: string; exact: string } {
  const word =
    projection >= tier3 ? 'a real chance at the top rung'
      : projection >= tier2 ? 'a strong case for the fast track'
        : projection >= pass ? 'likely to get through the door'
          : 'a long shot this time';
  return { word, exact: `Projected ${projection} · pass ${pass} · fast track ${tier2} · elite ${tier3}` };
}

/** Entry and audition results read as words; an engine "(Score 88.)" tail goes in the tooltip. */
export function resultText(text: string): string {
  return text.replace(/\s*\(Score\s+\d+\.?\)/g, '').trim();
}

export function NotableEntryScene({ game, id, onClose, onChange }: { game: Game; id: NotableCareerId; onClose: () => void; onChange: () => void }) {
  const def = game.notableDefinition(id);
  const [result, setResult] = useState<{ ok: boolean; accepted: boolean; tier: number; score: number; text: string; cooldownUntil?: number }>();
  const blocked = game.notableEntryBlocked(id);

  const choose = (choiceId: string) => {
    const entered = game.enterNotableCareer(id, choiceId);
    setResult(entered);
    onChange();
  };

  return (
    <div className="nw-overlay" role="dialog" aria-modal="true" aria-label={`${def.entry.kicker}: ${def.entry.title}`}>
      <section className={`nw-overlay-card accent-${def.accent}`}>
        <header>
          <p className="nw-kicker">Priority transmission · {def.entry.kicker}</p>
          <h2>{def.entry.title}</h2>
          <p className="nw-blurb">{def.entry.intro}</p>
        </header>

        {!result && (
          <>
            <div className="nw-entry-stats">
              <span className="nw-hint">Your file</span>
              <AttributeRow ids={attrIds(def.entry)} game={game} />
            </div>
            {blocked ? (
              <div className="nw-entry-result">
                <p className="nw-result nw-warn">{blocked}</p>
                <button data-nav className="nw-btn" onClick={onClose}>Back to the board</button>
              </div>
            ) : (
              <div className="nw-entry-choices">
                {def.entry.choices.map((choice) => (
                  <button key={choice.id} data-nav className="nw-choice" onClick={() => choose(choice.id)}>
                    <strong>{choice.label}</strong>
                    <span>{choice.hint}</span>
                    {(() => {
                      const outlook = entryOutlook(game.notableEntryProjection(id, choice.id), def.entry.pass, def.entry.tier2, def.entry.tier3);
                      return (
                        <span className="nw-hint" title={outlook.exact}>
                          Projected: {outlook.word}
                        </span>
                      );
                    })()}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {result && (
          <div className="nw-entry-result">
            <p className={`nw-result ${result.accepted ? 'nw-good' : 'nw-bad'}`} role="status" title={result.text}>{resultText(result.text)}</p>
            {result.accepted ? (
              <p className="nw-hint" title={`Entry score ${result.score}`}>Starting rung: <strong>{rankLabelFor(id, result.tier)}</strong> · entry score {result.score >= 80 ? 'strong' : result.score >= 60 ? 'fair' : 'slim'}.</p>
            ) : (
              <p className="nw-hint">{result.cooldownUntil ? `The door reopens in about ${result.cooldownUntil - game.state.day} days.` : 'You can try again when the next window opens.'}</p>
            )}
            <button data-nav className="nw-btn nw-primary" onClick={onClose}>Back to the board</button>
          </div>
        )}
      </section>
    </div>
  );
}

export function NotableOutreachTransmission({ game, onChange, onClose }: { game: Game; onChange: () => void; onClose: () => void }) {
  const offer = game.state.notable?.outreach;
  const [result, setResult] = useState<NotableActionResult>();
  if (!offer && !result) return null;
  const def = offer ? game.notableDefinition(offer.career) : undefined;

  const answer = (accept: boolean) => {
    setResult(game.answerNotableOutreach(accept));
    onChange();
  };

  return (
    <div className="nw-overlay nw-outreach-layer" role="dialog" aria-modal="true" aria-label="Inbound career offer">
      <section className={`nw-overlay-card nw-priority accent-${def?.accent ?? 'steel'}`}>
        <header>
          <p className="nw-kicker">Priority transmission · Inbound offer</p>
          <h2>{offer?.title ?? 'The call is over'}</h2>
          <p className="nw-blurb">{offer?.body ?? (result ? resultText(result.text) : '')}</p>
          {offer && <p className="nw-hint">From <strong>{offer.source}</strong> · starting rung {offer.tier + 1} of 5.</p>}
        </header>
        {!result && offer && (
          <div className="nw-entry-choices nw-two">
            <button data-nav className="nw-choice" onClick={() => answer(true)}>
              <strong>Take the meeting</strong>
              <span>Start the {def?.label} track at the offered rung. The board opens at once.</span>
            </button>
            <button data-nav className="nw-choice" onClick={() => answer(false)}>
              <strong>Not now</strong>
              <span>Keep your current life. They will not call again for a while.</span>
            </button>
          </div>
        )}
        {result && (
          <div className="nw-entry-result">
            <p className={`nw-result ${toneClass(result.tone)}`} role="status" title={result.text}>{resultText(result.text)}</p>
            <button data-nav className="nw-btn nw-primary" onClick={onClose}>Return to the desk</button>
          </div>
        )}
      </section>
    </div>
  );
}

export function NotableScenarioOverlay({ game, id, onChange, onClose }: { game: Game; id: NotableCareerId; onChange: () => void; onClose: () => void }) {
  const run = game.state.notable?.scenarios?.[id];
  const def = game.notableDefinition(id);
  const scenario: ScenarioDef | undefined = run ? def.scenarios.find((entry) => entry.id === run.scenario) : undefined;
  const [result, setResult] = useState<NotableActionResult>();
  const [kept, setKept] = useState<ScenarioDef>();

  if (!scenario && !result) return null;
  const shown = scenario ?? kept;

  const choose = (choice: ScenarioChoiceDef) => {
    setKept(shown);
    setResult(game.notableResolveScenario(id, choice.id));
    onChange();
  };

  return (
    <div className="nw-overlay nw-scenario-layer" role="dialog" aria-modal="true" aria-label={shown?.label ?? 'Board scenario'}>
      <section className={`nw-overlay-card nw-priority accent-${def.accent}`}>
        <header>
          <p className="nw-kicker">Board scenario · {shown?.kicker}</p>
          <h2>{shown?.title}</h2>
          <p className="nw-blurb">{shown?.body}</p>
          {run?.edge && <p className="nw-hint">Tactical edge locked: <strong>{def.edges.find((edge) => edge.id === run.edge)?.label}</strong>.</p>}
        </header>
        {!result && shown && (
          <div className="nw-entry-choices">
            {shown.choices.map((choice) => {
              const locked = choice.edgeOnly && run?.edge !== choice.edgeOnly;
              return (
                <button key={choice.id} data-nav className="nw-choice" disabled={Boolean(locked)} title={locked ? 'Requires a different tactical edge.' : choice.hint} onClick={() => choose(choice)}>
                  <strong>{choice.label}</strong>
                  <span>{locked ? 'Requires the matching tactical edge.' : choice.hint}</span>
                  {choice.tags && <span className="nw-tag">{choice.tags.join(' · ')}</span>}
                </button>
              );
            })}
          </div>
        )}
        {result && (
          <div className="nw-entry-result">
            <p className={`nw-result ${toneClass(result.tone)}`} role="status" title={result.text}>{resultText(result.text)}</p>
            <button data-nav className="nw-btn nw-primary" onClick={onClose}>Back to the board</button>
          </div>
        )}
      </section>
    </div>
  );
}
