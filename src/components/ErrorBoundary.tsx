import { Component } from "react";
import type { ReactNode } from "react";
import { logFrontendEvent } from "../lib/ipc";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Last-resort boundary for render failures. The fallback never shows the raw
 * error (which could contain host paths or secrets) and logs only a
 * content-free `ui.error` event.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    try {
      logFrontendEvent("error", "ui.error", "Unhandled error in the Droid frontend shell.").catch(() => {
        // Host logging is unavailable; the fallback UI still renders.
      });
    } catch {
      // Ignore synchronous logging failures.
    }
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="app-shell">
          <header className="app-header">
            <span className="brand-mark" aria-hidden="true" />
            <h1 className="app-title">Droid</h1>
          </header>
          <main className="app-main">
            <section className="shell-card shell-card--error" aria-labelledby="boundary-error-heading">
              <div role="alert" className="shell-alert">
                <h2 id="boundary-error-heading" className="shell-alert-heading">
                  Something went wrong
                </h2>
                <p>The Droid interface stopped unexpectedly. Reload the window to try again.</p>
              </div>
              <button type="button" className="button-primary" onClick={() => window.location.reload()}>
                Reload
              </button>
            </section>
          </main>
        </div>
      );
    }

    return this.props.children;
  }
}
