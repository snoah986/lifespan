import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props { children: ReactNode; onFailure: () => void }
interface State { failed: boolean }

/** Converts render-time minigame failures into the same stat-resolution path as a failed mount. */
export class MinigameErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State { return { failed: true }; }

  override componentDidCatch(error: Error, _info: ErrorInfo): void {
    console.error('Minigame render failed; resolving with stats instead.', error);
    this.props.onFailure();
  }

  override render(): ReactNode { return this.state.failed ? null : this.props.children; }
}
