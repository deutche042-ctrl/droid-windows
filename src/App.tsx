import { useEffect, useState } from "react";
import { checkHealth, formatIpcError, getAppInfo, logFrontendEvent } from "./lib/ipc";
import type { AppInfo, FrontendLogLevel, HealthStatus } from "./lib/ipc";

type ShellState =
  | { status: "connecting" }
  | { status: "ready"; appInfo: AppInfo; health: HealthStatus }
  | { status: "error"; message: string };

/**
 * Log a content-free frontend event. Logging is best-effort: both synchronous
 * throws and rejected promises are ignored so logging can never break the UI.
 */
function logSafely(level: FrontendLogLevel, event: string, message: string): void {
  try {
    logFrontendEvent(level, event, message).catch(() => {
      // Host logging is unavailable; the shell must keep working regardless.
    });
  } catch {
    // Ignore synchronous failures from the logging bridge as well.
  }
}

export default function App() {
  const [state, setState] = useState<ShellState>({ status: "connecting" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // `attempt` is the retry trigger for this effect; referencing it keeps the
    // dependency intentional for react-hooks/exhaustive-deps.
    void attempt;
    let active = true;

    const connect = async (): Promise<void> => {
      try {
        const [appInfo, health] = await Promise.all([getAppInfo(), checkHealth()]);
        if (!active) {
          return;
        }
        setState({ status: "ready", appInfo, health });
        logSafely("info", "ui.ready", "Frontend shell connected to the Droid host.");
      } catch (error) {
        if (!active) {
          return;
        }
        setState({ status: "error", message: formatIpcError(error) });
        logSafely("error", "ui.error", "Frontend shell failed to connect to the Droid host.");
      }
    };

    connect().catch(() => {
      // connect() handles its own failures; this only guards unexpected throws.
    });

    return () => {
      active = false;
    };
  }, [attempt]);

  const handleRetry = (): void => {
    setState({ status: "connecting" });
    setAttempt((current) => current + 1);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <span className="brand-mark" aria-hidden="true" />
        <h1 className="app-title">Droid</h1>
      </header>
      <main className="app-main">
        {state.status === "connecting" && (
          <section className="shell-card" aria-label="Host connection">
            <p role="status" className="shell-status">
              <span className="shell-spinner" aria-hidden="true" />
              <span>Connecting to the Droid host...</span>
            </p>
          </section>
        )}

        {state.status === "ready" && (
          <section className="shell-card" role="status" aria-labelledby="host-ready-heading">
            <h2 id="host-ready-heading" className="shell-heading">
              Host ready
            </h2>
            <dl className="host-details">
              <div className="host-detail">
                <dt>Application</dt>
                <dd>{state.appInfo.name}</dd>
              </div>
              <div className="host-detail">
                <dt>Version</dt>
                <dd>{state.appInfo.version}</dd>
              </div>
              <div className="host-detail">
                <dt>Platform</dt>
                <dd>{state.appInfo.platform}</dd>
              </div>
              <div className="host-detail">
                <dt>Host health</dt>
                <dd>
                  <span className={state.health.status === "ok" ? "health-chip" : "health-chip health-chip--degraded"}>
                    {state.health.status}
                  </span>
                </dd>
              </div>
            </dl>
          </section>
        )}

        {state.status === "error" && (
          <section className="shell-card shell-card--error" aria-labelledby="host-error-heading">
            <div role="alert" className="shell-alert">
              <h2 id="host-error-heading" className="shell-alert-heading">
                Unable to connect to the Droid host
              </h2>
              <p>{state.message}</p>
            </div>
            <button type="button" className="button-primary" onClick={handleRetry}>
              Retry
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
