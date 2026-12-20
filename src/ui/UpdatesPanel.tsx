/**
 * Game updates (Settings): shows what the auto-updater is doing and lets the player check now or restart to install.
 * Updates download quietly in the background and otherwise install the next time the game is closed.
 */
import { useEffect, useState } from 'react';
import { updates, type UpdateState } from './platform';

function describe(s: UpdateState): string {
  switch (s.state) {
    case 'disabled':
      return s.reason;
    case 'idle':
      return 'Updates are checked automatically.';
    case 'checking':
      return 'Checking for updates…';
    case 'available':
      return `Version ${s.version} is available. Downloading in the background.`;
    case 'downloading':
      return `Downloading version ${s.version}: ${s.percent}%.`;
    case 'downloaded':
      return `Version ${s.version} is ready. It will install when you close the game, or restart now.`;
    case 'up-to-date':
      return `You have the latest version (${s.version}).`;
    case 'error':
      return `Couldn't check for updates: ${s.message}`;
    case 'source':
      return s.message;
  }
}

export function UpdatesPanel({ beforeInstall }: { beforeInstall?: () => void }) {
  const [status, setStatus] = useState<UpdateState>();
  useEffect(() => {
    let live = true;
    void updates.get().then((s) => live && setStatus(s));
    const off = updates.onStatus((s) => live && setStatus(s));
    return () => {
      live = false;
      off();
    };
  }, []);
  if (!status) return null;
  if (status.state === 'source') return <SourceUpdates status={status} setStatus={setStatus} beforeInstall={beforeInstall} />;
  const busy = status.state === 'checking' || status.state === 'downloading' || status.state === 'available';
  return (
    <section className="updates" aria-live="polite">
      <h3>Updates</h3>
      <p className="meta">{describe(status)}</p>
      {status.state === 'downloaded' ? (
        <button
          data-nav
          className="primary"
          onClick={() => {
            beforeInstall?.();
            void updates.install();
          }}
        >
          Restart to update
        </button>
      ) : (
        status.state !== 'disabled' && (
          <button data-nav disabled={busy} onClick={() => void updates.check().then(setStatus)}>
            Check for updates
          </button>
        )
      )}
    </section>
  );
}

/** Run from a git checkout: checks GitHub every few minutes, builds new versions in the background, reloads on request. */
function SourceUpdates({
  status,
  setStatus,
  beforeInstall,
}: {
  status: Extract<UpdateState, { state: 'source' }>;
  setStatus: (s: UpdateState) => void;
  beforeInstall?: () => void;
}) {
  const working = status.phase === 'checking' || status.phase === 'pulling' || status.phase === 'installing' || status.phase === 'building';
  return (
    <section className="updates" aria-live="polite">
      <h3>Updates</h3>
      <p className="meta">{describe(status)}</p>
      <p className="meta">New changes on GitHub are fetched and built automatically every few minutes while you play.</p>
      {status.phase === 'ready' ? (
        <button
          data-nav
          className="primary"
          onClick={() => {
            beforeInstall?.();
            void updates.install();
          }}
        >
          Reload with update
        </button>
      ) : (
        <button data-nav disabled={working} onClick={() => void updates.check().then(setStatus)}>
          {working ? 'Updating…' : 'Get updates now'}
        </button>
      )}
    </section>
  );
}
