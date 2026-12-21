import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { CloseIcon, SettingsIcon } from "./Icons";
import { DashMark } from "./DashMark";
import { formatIpcError } from "../lib/ipc";
import type { HealthStatus } from "../lib/ipc";
import { THINKING_LEVELS, type RuntimeStatus } from "../lib/providers";
import {
  DEFAULT_SETTINGS,
  getCuaStatus,
  getSettings,
  resumeControl,
  saveSettings,
  takeControl,
  type AppSettings,
  type CuaStatus,
} from "../lib/settings";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (settings: AppSettings) => void;
  onOpenProvider: () => void;
  runtime: RuntimeStatus | null;
  health: HealthStatus | null;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

type SectionId =
  | "appearance"
  | "general"
  | "providers"
  | "permissions"
  | "desktop"
  | "runtime"
  | "shortcuts";

const SECTIONS: Array<{ id: SectionId; label: string; hint: string }> = [
  { id: "appearance", label: "Appearance", hint: "Theme and visual mode" },
  { id: "general", label: "General", hint: "Thinking defaults and attachments" },
  { id: "providers", label: "Providers & models", hint: "Connections and capabilities" },
  { id: "permissions", label: "Agent permissions", hint: "Full Access / Ask and workspaces" },
  { id: "desktop", label: "Desktop control", hint: "CUA driver and Take Control" },
  { id: "runtime", label: "Runtime & diagnostics", hint: "Pi runtime status" },
  { id: "shortcuts", label: "Keyboard shortcuts", hint: "Quick actions" },
];

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

export function SettingsModal({
  open,
  onClose,
  onSaved,
  onOpenProvider,
  runtime,
  health,
  returnFocusRef,
}: SettingsModalProps) {
  const modalRef = useRef<HTMLElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [section, setSection] = useState<SectionId>("appearance");
  const [draft, setDraft] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [cua, setCua] = useState<CuaStatus | null>(null);
  const [rootInput, setRootInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const focusedOnceRef = useRef(false);

  useEffect(() => {
    if (!open) {
      setLoading(true);
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setNotice(null);
    Promise.all([getSettings(), getCuaStatus().catch(() => null)])
      .then(([settings, status]) => {
        if (!active) {
          return;
        }
        setDraft(settings);
        setCua(status);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) {
          return;
        }
        setDraft(DEFAULT_SETTINGS);
        setError(formatIpcError(loadError));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const returnFocusTarget = returnFocusRef?.current ?? null;
    const scrim = scrimRef.current;
    const parent = scrim?.parentElement ?? null;
    const inerted: HTMLElement[] = [];
    if (parent !== null && scrim !== null) {
      for (const child of Array.from(parent.children)) {
        if (child === scrim || !(child instanceof HTMLElement)) {
          continue;
        }
        if (!child.hasAttribute("inert")) {
          child.setAttribute("inert", "");
          inerted.push(child);
        }
      }
    }
    focusedOnceRef.current = false;
    modalRef.current?.focus();
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") {
        return;
      }
      const modal = modalRef.current;
      if (modal === null) {
        return;
      }
      const items = Array.from(modal.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      const first = items[0];
      const last = items[items.length - 1];
      if (first === undefined || last === undefined) {
        event.preventDefault();
        modal.focus();
        return;
      }
      const active = document.activeElement;
      const inside = modal.contains(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      for (const element of inerted) {
        element.removeAttribute("inert");
      }
      (returnFocusTarget ?? previouslyFocused)?.focus();
    };
  }, [open, returnFocusRef]);

  useEffect(() => {
    if (!open || loading || focusedOnceRef.current) {
      return;
    }
    focusedOnceRef.current = true;
    const modal = modalRef.current;
    if (modal === null) {
      return;
    }
    const target =
      modal.querySelector<HTMLElement>("[data-autofocus]") ??
      modal.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ??
      modal;
    target.focus();
  }, [open, loading]);

  if (!open) {
    return null;
  }

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveSettings(draft);
      onSaved(saved);
      setDraft(saved);
      setNotice("Settings saved.");
    } catch (saveError) {
      setError(formatIpcError(saveError));
    } finally {
      setBusy(false);
    }
  };

  const control = async (suspend: boolean): Promise<void> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (suspend) {
        await takeControl();
        setNotice("Take Control active. Droid will not schedule desktop actions until you return control.");
      } else {
        await resumeControl();
        setNotice("Control returned to Droid.");
      }
      setCua(await getCuaStatus().catch(() => ({ ...(cua ?? { available: false, suspended: false }), suspended: suspend })));
    } catch (controlError) {
      setError(formatIpcError(controlError));
    } finally {
      setBusy(false);
    }
  };

  const addRoot = (): void => {
    const trimmed = rootInput.trim();
    if (trimmed.length === 0 || draft.workspaceRoots.includes(trimmed)) {
      return;
    }
    setDraft({ ...draft, workspaceRoots: [...draft.workspaceRoots, trimmed] });
    setRootInput("");
  };

  return (
    <div className="modal-scrim" role="presentation" ref={scrimRef} onClick={() => onCloseRef.current()}>
      <section
        ref={modalRef}
        tabIndex={-1}
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-heading"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="settings-modal__header">
          <div className="settings-modal__heading">
            <DashMark size={28} />
            <div>
              <h2 id="settings-modal-heading" className="settings-modal__title">
                Settings
              </h2>
              <p className="settings-modal__subtitle">Droid for Windows preferences, permissions and runtime</p>
            </div>
          </div>
          <button type="button" className="icon-button" aria-label="Close settings" onClick={() => onCloseRef.current()}>
            <CloseIcon size={18} />
          </button>
        </header>

        <div className="settings-modal__layout">
          <nav className="settings-nav" aria-label="Settings sections">
            {SECTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={section === item.id ? "settings-nav__item settings-nav__item--active" : "settings-nav__item"}
                onClick={() => setSection(item.id)}
                aria-current={section === item.id ? "page" : undefined}
              >
                <span className="settings-nav__label">{item.label}</span>
                <span className="settings-nav__hint">{item.hint}</span>
              </button>
            ))}
          </nav>

          <div className="settings-panel">
            {loading ? (
              <p className="provider-modal__state" role="status">
                Loading settings…
              </p>
            ) : (
              <>
                {error !== null && (
                  <div className="provider-modal__error" role="alert">
                    <p>{error}</p>
                  </div>
                )}
                {notice !== null && (
                  <p className="provider-modal__notice" role="status">
                    <span>{notice}</span>
                  </p>
                )}

                {section === "appearance" && (
                  <div className="settings-section">
                    <h3>Appearance</h3>
                    <p className="settings-hint">Choose how Droid looks. System follows your Windows theme.</p>
                    <div className="settings-choice-row" role="radiogroup" aria-label="Theme">
                      {(["system", "dark", "light"] as const).map((theme) => (
                        <button
                          key={theme}
                          type="button"
                          role="radio"
                          aria-checked={draft.theme === theme}
                          className={draft.theme === theme ? "settings-choice settings-choice--selected" : "settings-choice"}
                          onClick={() => setDraft({ ...draft, theme })}
                        >
                          {theme === "system" ? "System" : theme === "dark" ? "Dark" : "Light"}
                        </button>
                      ))}
                    </div>
                    <div className="settings-preview">
                      <DashMark size={42} />
                      <div>
                        <strong>Droid</strong>
                        <span>Quiet neutrals with periwinkle where Droid asks for you.</span>
                      </div>
                    </div>
                  </div>
                )}

                {section === "general" && (
                  <div className="settings-section">
                    <h3>General</h3>
                    <label className="settings-field">
                      <span>Default thinking level for new providers</span>
                      <select
                        value={draft.defaultThinkingLevel}
                        onChange={(event) => setDraft({ ...draft, defaultThinkingLevel: event.target.value })}
                      >
                        {THINKING_LEVELS.map((level) => (
                          <option key={level} value={level}>
                            {level}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="settings-check">
                      <input
                        type="checkbox"
                        checked={draft.includeAttachmentText}
                        onChange={(event) => setDraft({ ...draft, includeAttachmentText: event.target.checked })}
                      />
                      <span>
                        Include extracted text from text documents in the model prompt
                        <small>Images are always sent as real image content; binary files stay accessible through workspace tools.</small>
                      </span>
                    </label>
                  </div>
                )}

                {section === "providers" && (
                  <div className="settings-section">
                    <h3>Providers &amp; models</h3>
                    <p className="settings-hint">
                      Configure OpenAI-compatible connections, model discovery, per-model context limits, thinking
                      levels, vision support and custom-provider thinking formats.
                    </p>
                    <div className="settings-card">
                      <div>
                        <strong>{runtime?.state === "ready" ? "Pi runtime ready" : runtime?.state ?? "Runtime status loading"}</strong>
                        <span>
                          {runtime?.providerConfigured
                            ? "A provider is configured. Open Provider setup to edit models and thinking."
                            : "No provider is configured yet."}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => {
                          onCloseRef.current();
                          onOpenProvider();
                        }}
                      >
                        Open Provider setup
                      </button>
                    </div>
                  </div>
                )}

                {section === "permissions" && (
                  <div className="settings-section">
                    <h3>Agent permissions</h3>
                    <p className="settings-hint">
                      Full Access lets Droid perform ordinary authorized work inside allowed roots; sensitive or
                      destructive commands still ask. Ask requests approval for protected actions.
                    </p>
                    <div className="settings-choice-row" role="radiogroup" aria-label="Permission mode">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={draft.permissionMode === "full_access"}
                        className={
                          draft.permissionMode === "full_access"
                            ? "settings-choice settings-choice--selected"
                            : "settings-choice"
                        }
                        onClick={() => setDraft({ ...draft, permissionMode: "full_access" })}
                      >
                        Full Access
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={draft.permissionMode === "ask"}
                        className={draft.permissionMode === "ask" ? "settings-choice settings-choice--selected" : "settings-choice"}
                        onClick={() => setDraft({ ...draft, permissionMode: "ask" })}
                      >
                        Ask
                      </button>
                    </div>
                    <h4>Authorized workspace folders</h4>
                    <p className="settings-hint">
                      Each chat always has its own workspace. Add folders here to let Droid read and write inside them.
                    </p>
                    <div className="settings-root-row">
                      <input
                        aria-label="Workspace folder path"
                        value={rootInput}
                        onChange={(event) => setRootInput(event.target.value)}
                        placeholder="C:\\Users\\you\\Projects"
                      />
                      <button type="button" className="secondary-button" onClick={addRoot}>
                        Add folder
                      </button>
                    </div>
                    {draft.workspaceRoots.length > 0 && (
                      <ul className="settings-root-list">
                        {draft.workspaceRoots.map((root) => (
                          <li key={root}>
                            <span>{root}</span>
                            <button
                              type="button"
                              className="text-button"
                              aria-label={`Remove workspace ${root}`}
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  workspaceRoots: draft.workspaceRoots.filter((item) => item !== root),
                                })
                              }
                            >
                              Remove
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {section === "desktop" && (
                  <div className="settings-section">
                    <h3>Desktop control</h3>
                    <p className="settings-hint">
                      Droid owns the official CUA driver connection and exposes allowlisted desktop actions through the
                      broker. Pi never receives the driver executable or pipe.
                    </p>
                    <div className="settings-card">
                      <div>
                        <strong>{cua?.available ? "CUA driver detected" : "CUA driver not detected"}</strong>
                        <span>
                          {cua?.version ?? "Install trycua/cua cua-driver or set DROID_CUA_DRIVER."}
                          {cua?.suspended ? " · Take Control is active." : ""}
                        </span>
                      </div>
                      {cua?.suspended ? (
                        <button type="button" className="secondary-button" disabled={busy} onClick={() => void control(false)}>
                          Return control
                        </button>
                      ) : (
                        <button type="button" className="secondary-button" disabled={busy} onClick={() => void control(true)}>
                          Take Control
                        </button>
                      )}
                    </div>
                    {cua?.lastError && (
                      <p className="settings-hint settings-hint--error" role="alert">
                        Last desktop-control error: {cua.lastError.message}
                      </p>
                    )}
                    {(cua?.calls !== undefined ||
                      cua?.timeouts !== undefined ||
                      cua?.lastCall ||
                      cua?.lease ||
                      cua?.sessionActive !== undefined) && (
                      <div className="settings-cua-diagnostics">
                        <p className="settings-hint">
                          {cua.sessionActive ? "Persistent driver session active" : "No active driver session"}
                          {typeof cua.calls === "number" ? ` · ${cua.calls} actions recorded` : ""}
                          {typeof cua.timeouts === "number" ? ` · ${cua.timeouts} timed out` : ""}
                          {typeof cua.restarts === "number" ? ` · ${cua.restarts} restarts` : ""}
                        </p>
                        {cua.lease && (
                          <p className="settings-hint">
                            Task lease held by run {cua.lease.runId} ({cua.lease.actions} actions
                            {typeof cua.lease.expiresInMs === "number"
                              ? `, expires in ${Math.max(1, Math.ceil(cua.lease.expiresInMs / 1000))}s`
                              : ""}
                            ).
                          </p>
                        )}
                        {cua.lastCall && (
                          <p className="settings-hint">
                            Last action: {cua.lastCall.action} {cua.lastCall.ok ? "succeeded" : "failed"} in{" "}
                            {cua.lastCall.elapsedMs} ms.
                          </p>
                        )}
                      </div>
                    )}
                    {runtime?.state === "ready" && (
                      <p className="settings-hint">
                        Tip: when Droid is using the desktop, the edge of the window glows periwinkle and Take Control
                        stops scheduling further actions.
                      </p>
                    )}
                  </div>
                )}

                {section === "runtime" && (
                  <div className="settings-section">
                    <h3>Runtime &amp; diagnostics</h3>
                    <dl className="settings-diagnostics">
                      <div>
                        <dt>Runtime state</dt>
                        <dd>{runtime?.state ?? "unknown"}</dd>
                      </div>
                      <div>
                        <dt>Pi version</dt>
                        <dd>{runtime?.piVersion ?? "unknown"}</dd>
                      </div>
                      <div>
                        <dt>Bundled Node</dt>
                        <dd>{runtime?.nodeAvailable ? "available" : "missing"}</dd>
                      </div>
                      <div>
                        <dt>Pi CLI</dt>
                        <dd>{runtime?.piAvailable ? "available" : "missing"}</dd>
                      </div>
                      <div>
                        <dt>Adapter + broker extension</dt>
                        <dd>{runtime?.adapterAvailable ? "available" : "missing"}</dd>
                      </div>
                      <div>
                        <dt>Provider</dt>
                        <dd>{runtime?.providerConfigured ? "configured" : "not configured"}</dd>
                      </div>
                      <div>
                        <dt>Host</dt>
                        <dd>{health?.status ?? "unknown"}</dd>
                      </div>
                      <div>
                        <dt>Logs</dt>
                        <dd>{health?.logDirectory ?? "unknown"}</dd>
                      </div>
                    </dl>
                    {runtime?.message && <p className="settings-hint">{runtime.message}</p>}
                    {health && !health.logWritable && (
                      <p className="settings-hint settings-hint--error" role="alert">
                        Logs cannot be written to {health.logDirectory}. Check folder permissions, then restart Droid.
                      </p>
                    )}
                  </div>
                )}

                {section === "shortcuts" && (
                  <div className="settings-section">
                    <h3>Keyboard shortcuts</h3>
                    <dl className="settings-diagnostics">
                      <div><dt>Ctrl + K</dt><dd>Focus the message composer</dd></div>
                      <div><dt>Enter</dt><dd>Send message</dd></div>
                      <div><dt>Shift + Enter</dt><dd>Insert a new line</dd></div>
                      <div><dt>Escape</dt><dd>Close dialogs and the compact sidebar</dd></div>
                      <div><dt>Ctrl + V</dt><dd>Paste text or an image into the composer</dd></div>
                    </dl>
                  </div>
                )}

                <div className="settings-actions">
                  <button type="button" className="secondary-button" onClick={() => onCloseRef.current()}>
                    Cancel
                  </button>
                  <button type="button" className="button-primary" disabled={busy} onClick={() => void save()}>
                    {busy ? "Saving…" : "Save settings"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

export { SettingsIcon };
