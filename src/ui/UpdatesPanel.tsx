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
