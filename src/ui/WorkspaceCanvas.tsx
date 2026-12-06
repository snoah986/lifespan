import type { ReactNode } from 'react';

/** The active workspace occupies the full area beside the identity rail. */
export function WorkspaceCanvas({ children, underCard = false }: { children: ReactNode; underCard?: boolean }) {
  return <section className={`panel workspace-canvas${underCard ? ' panel-under-card' : ''}`} aria-label="Active workspace">{children}</section>;
}
