import { Component, type ReactNode } from 'react';
import { Button, Empty } from '../components/ui';

/** Keeps the menu usable when one screen breaks. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error) {
    console.error('This screen stopped working:', error);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="page">
        <Empty title="This screen stopped working">
          <p>Your games and players are safe. Reload the page to carry on.</p>
          <Button look="main" onClick={() => window.location.reload()}>Reload</Button>
        </Empty>
      </div>
    );
  }
}
