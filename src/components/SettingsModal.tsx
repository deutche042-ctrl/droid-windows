import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { CloseIcon, SettingsIcon } from "./Icons";
import { Dash } from "./Dash";
import { formatIpcError } from "../lib/ipc";
import type { HealthStatus } from "../lib/ipc";
import { THINKING_LEVELS, type RuntimeStatus } from "../lib/providers";
import {
  APPEARANCE_PRESETS,
  DEFAULT_SETTINGS,
  SETTINGS_SCHEMA_VERSION,
  applyAppearancePreset,
  getCuaStatus,
  getSettings,
  normalizeSettings,
  resumeControl,
  saveSettings,
  takeControl,
  validateSettings,
  type AppearancePresetId,
  type AppearanceSettings,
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
  | "startup"
  | "providers"
  | "permissions"
  | "desktop"
  | "memory"
  | "voice"
  | "accessibility"
  | "privacy"
  | "updates"
  | "runtime"
  | "about"
  | "shortcuts";

const SECTIONS: Array<{ id: SectionId; label: string; hint: string; group: "Experience" | "Agent" | "System" }> = [
  { id: "appearance", label: "Appearance", hint: "Theme, materials, motion and layout", group: "Experience" },
  { id: "general", label: "General", hint: "Thinking defaults and attachments", group: "Experience" },
  { id: "startup", label: "Startup", hint: "Launch behavior", group: "Experience" },
  { id: "accessibility", label: "Accessibility", hint: "Focus visibility and keyboard", group: "Experience" },
  { id: "providers", label: "Providers & models", hint: "Connections and capabilities", group: "Agent" },
  { id: "permissions", label: "Agent permissions", hint: "Full Access / Ask and workspaces", group: "Agent" },
  { id: "desktop", label: "Desktop control", hint: "CUA driver and Take Control", group: "Agent" },
  { id: "memory", label: "Memory & data", hint: "Stored data status", group: "Agent" },
  { id: "voice", label: "Voice & notifications", hint: "Availability in this build", group: "Agent" },
  { id: "runtime", label: "Runtime & diagnostics", hint: "Pi runtime status", group: "System" },
  { id: "privacy", label: "Privacy", hint: "Storage and network posture", group: "System" },
  { id: "updates", label: "Updates", hint: "Version and update channel", group: "System" },
  { id: "about", label: "About", hint: "Droid for Windows", group: "System" },
  { id: "shortcuts", label: "Keyboard shortcuts", hint: "Quick actions", group: "System" },
];

const SECTION_GROUPS: Array<"Experience" | "Agent" | "System"> = ["Experience", "Agent", "System"];

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function presetMatches(appearance: AppearanceSettings, presetId: AppearancePresetId): boolean {
  const preset = APPEARANCE_PRESETS.find((item) => item.id === presetId);
  if (preset === undefined) {
    return false;
  }
  return Object.entries(preset.values).every(
    ([key, value]) => appearance[key as keyof AppearanceSettings] === value,
  );
}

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
  const [draft, setDraft] = useState<AppSettings>(() => normalizeSettings(DEFAULT_SETTINGS));
  const [baseline, setBaseline] = useState<AppSettings | null>(null);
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
        const normalized = normalizeSettings(settings);
        setDraft(normalized);
        setBaseline(normalized);
        setCua(status);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) {
          return;
        }
        const fallback = normalizeSettings(DEFAULT_SETTINGS);
        setDraft(fallback);
        setBaseline(fallback);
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

  const appearance = draft.appearance;
  const dirty = !loading && baseline !== null && JSON.stringify(draft) !== JSON.stringify(baseline);

  const updateAppearance = <K extends keyof AppearanceSettings>(
    key: K,
    value: AppearanceSettings[K],
  ): void => {
    setDraft((current) => ({
      ...current,
      appearance: { ...current.appearance, [key]: value },
    }));
    setNotice(null);
  };

  const choosePreset = (presetId: AppearancePresetId): void => {
    setDraft((current) => ({
      ...current,
      appearance: applyAppearancePreset(current.appearance, presetId),
    }));
    setNotice(null);
  };

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const validationErrors = validateSettings(draft);
    if (validationErrors.length > 0) {
      setError(validationErrors[0] ?? "Settings are invalid.");
      setBusy(false);
      return;
    }
    try {
      const saved = await saveSettings(draft);
      const normalized = normalizeSettings(saved);
      onSaved(normalized);
      setDraft(normalized);
      setBaseline(normalized);
      setNotice("Settings saved.");
    } catch (saveError) {
      setError(formatIpcError(saveError));
    } finally {
      setBusy(false);
    }
  };

  const resetDefaults = (): void => {
    setDraft(normalizeSettings(DEFAULT_SETTINGS));
    setNotice(null);
    setError(null);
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
    if (draft.workspaceRoots.length >= 16) {
      setError("At most 16 workspace folders can be configured.");
      return;
    }
    setError(null);
    setDraft((current) => ({ ...current, workspaceRoots: [...current.workspaceRoots, trimmed] }));
    setRootInput("");
  };

  const lastHeartbeat =
    typeof cua?.lease?.lastHeartbeatAtMs === "number" ? cua.lease.lastHeartbeatAtMs : null;

  return (
    <div className="modal-scrim" role="presentation" ref={scrimRef} onClick={() => onCloseRef.current()}>
      <section
        ref={modalRef}
        tabIndex={-1}
        className="settings-modal settings-modal--center"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-heading"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="settings-modal__header">
          <div className="settings-modal__heading">
            <Dash size={36} feel="content" className="settings-modal__dash" label="Dash, the Droid mascot" />
            <div>
              <h2 id="settings-modal-heading" className="settings-modal__title">
                Settings
              </h2>
              <p className="settings-modal__subtitle">
                Droid for Windows preferences, permissions and runtime
              </p>
            </div>
          </div>
          <div className="settings-modal__header-actions">
            {dirty && (
              <span className="settings-unsaved" aria-live="polite">
                Unsaved changes
              </span>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label="Close settings"
              data-autofocus
              onClick={() => onCloseRef.current()}
            >
              <CloseIcon size={18} />
            </button>
          </div>
        </header>

        <div className="settings-modal__layout">
          <nav className="settings-nav" aria-label="Settings sections">
            {SECTION_GROUPS.map((group) => (
              <div className="settings-nav__group" key={group}>
                <p className="settings-nav__group-label">{group}</p>
                {SECTIONS.filter((item) => item.group === group).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={
                      section === item.id
                        ? "settings-nav__item settings-nav__item--active"
                        : "settings-nav__item"
                    }
                    onClick={() => setSection(item.id)}
                    aria-current={section === item.id ? "page" : undefined}
                  >
                    <span className="settings-nav__label">{item.label}</span>
                    <span className="settings-nav__hint">{item.hint}</span>
                  </button>
                ))}
              </div>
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
                  <div className="settings-section settings-section--appearance">
                    <div className="settings-section__heading">
                      <div>
                        <h3>Appearance</h3>
                        <p className="settings-hint">
                          Presets copy starting values into the draft below; every control stays editable.
                        </p>
                      </div>
                      <span className="settings-schema">Schema v{SETTINGS_SCHEMA_VERSION}</span>
                    </div>

                    <div className="settings-presets" role="group" aria-label="Appearance presets">
                      {APPEARANCE_PRESETS.map((preset) => {
                        const active = presetMatches(appearance, preset.id);
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            className={
                              active ? "settings-preset settings-preset--active" : "settings-preset"
                            }
                            aria-pressed={active}
                            onClick={() => choosePreset(preset.id)}
                          >
                            <strong>{preset.label}</strong>
                            <span>{preset.description}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="settings-preview">
                      <Dash size={44} feel="content" className="settings-preview__dash" label="Dash preview" />
                      <div>
                        <strong>Droid</strong>
                        <span>Quiet neutrals with periwinkle where Droid asks for you.</span>
                      </div>
                    </div>

                    <section className="settings-control-group" aria-label="Theme and palette">
                      <h4>Theme and palette</h4>
                      <div className="settings-choice-row" role="radiogroup" aria-label="Theme">
                        {(["system", "dark", "light"] as const).map((theme) => (
                          <button
                            key={theme}
                            type="button"
                            role="radio"
                            aria-checked={appearance.theme === theme}
                            className={
                              appearance.theme === theme
                                ? "settings-choice settings-choice--selected"
                                : "settings-choice"
                            }
                            onClick={() => updateAppearance("theme", theme)}
                          >
                            {theme === "system" ? "System" : theme === "dark" ? "Dark" : "Light"}
                          </button>
                        ))}
                      </div>
                      <div className="settings-choice-row" role="radiogroup" aria-label="Palette">
                        {(
                          [
                            ["periwinkle", "Periwinkle"],
                            ["oled", "OLED"],
                            ["warm", "Warm"],
                            ["custom", "Custom"],
                          ] as const
                        ).map(([palette, label]) => (
                          <button
                            key={palette}
                            type="button"
                            role="radio"
                            aria-checked={appearance.palette === palette}
                            className={
                              appearance.palette === palette
                                ? "settings-choice settings-choice--selected"
                                : "settings-choice"
                            }
                            onClick={() => updateAppearance("palette", palette)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="settings-inline-field">
                        <label className="settings-field settings-field--inline">
                          <span>Custom accent</span>
                          <input
                            type="color"
                            aria-label="Custom accent"
                            value={appearance.customAccent}
                            onChange={(event) =>
                              updateAppearance("customAccent", event.target.value.toUpperCase())
                            }
                          />
                        </label>
                        <span className="settings-hint">{appearance.customAccent}</span>
                      </div>

                      <label className="settings-field">
                        <span>Material</span>
                        <select
                          aria-label="Material"
                          value={appearance.material}
                          onChange={(event) =>
                            updateAppearance(
                              "material",
                              event.target.value as AppearanceSettings["material"],
                            )
                          }
                        >
                          <option value="solid">Solid</option>
                          <option value="glass">Glass</option>
                          <option value="acrylic">Acrylic</option>
                          <option value="frosted">Frosted</option>
                          <option value="minimal">Minimal</option>
                        </select>
                      </label>
                    </section>

                    <section className="settings-control-group" aria-label="Motion">
                      <h4>Motion</h4>
                      <div className="settings-grid">
                        <label className="settings-field">
                          <span>Animation style</span>
                          <select
                            value={appearance.animationStyle}
                            onChange={(event) =>
                              updateAppearance(
                                "animationStyle",
                                event.target.value as AppearanceSettings["animationStyle"],
                              )
                            }
                          >
                            <option value="gentle">Gentle</option>
                            <option value="snappy">Snappy</option>
                            <option value="playful">Playful</option>
                          </select>
                        </label>
                        <label className="settings-field">
                          <span>Animation intensity</span>
                          <select
                            value={appearance.animationIntensity}
                            onChange={(event) =>
                              updateAppearance(
                                "animationIntensity",
                                event.target.value as AppearanceSettings["animationIntensity"],
                              )
                            }
                          >
                            <option value="subtle">Subtle</option>
                            <option value="balanced">Balanced</option>
                            <option value="expressive">Expressive</option>
                          </select>
                        </label>
                      </div>
                      <label className="settings-field">
                        <span>
                          Animation speed <output>{appearance.animationSpeed.toFixed(2)}×</output>
                        </span>
                        <input
                          type="range"
                          min={0.5}
                          max={2}
                          step={0.05}
                          value={appearance.animationSpeed}
                          onChange={(event) =>
                            updateAppearance(
                              "animationSpeed",
                              clampNumber(Number(event.target.value), 0.5, 2),
                            )
                          }
                        />
                      </label>
                      <label className="settings-check">
                        <input
                          type="checkbox"
                          checked={appearance.followSystemMotion}
                          onChange={(event) =>
                            updateAppearance("followSystemMotion", event.target.checked)
                          }
                        />
                        <span>
                          Follow Windows reduced-motion setting
                          <small>When Windows requests reduced motion, canvas and CSS animation settle immediately.</small>
                        </span>
                      </label>
                      <label className="settings-check">
                        <input
                          type="checkbox"
                          checked={appearance.reducedMotion}
                          disabled={appearance.followSystemMotion}
                          onChange={(event) => updateAppearance("reducedMotion", event.target.checked)}
                        />
                        <span>
                          Reduce motion in Droid
                          <small>Applies when “Follow Windows” is off.</small>
                        </span>
                      </label>
                    </section>

                    <section className="settings-control-group" aria-label="Layout and typography">
                      <h4>Layout and typography</h4>
                      <div className="settings-grid">
                        <label className="settings-field">
                          <span>Layout density</span>
                          <select
                            value={appearance.density}
                            onChange={(event) =>
                              updateAppearance(
                                "density",
                                event.target.value as AppearanceSettings["density"],
                              )
                            }
                          >
                            <option value="compact">Compact</option>
                            <option value="comfortable">Comfortable</option>
                            <option value="spacious">Spacious</option>
                          </select>
                        </label>
                        <label className="settings-field">
                          <span>
                            Sidebar width <output>{appearance.sidebarWidth}px</output>
                          </span>
                          <input
                            type="range"
                            min={220}
                            max={360}
                            step={4}
                            value={appearance.sidebarWidth}
                            onChange={(event) =>
                              updateAppearance(
                                "sidebarWidth",
                                Math.round(clampNumber(Number(event.target.value), 220, 360)),
                              )
                            }
                          />
                        </label>
                      </div>
                      <label className="settings-field">
                        <span>
                          Spacing scale <output>{appearance.spacingScale.toFixed(2)}×</output>
                        </span>
                        <input
                          type="range"
                          min={0.85}
                          max={1.25}
                          step={0.05}
                          value={appearance.spacingScale}
                          onChange={(event) =>
                            updateAppearance(
                              "spacingScale",
                              clampNumber(Number(event.target.value), 0.85, 1.25),
                            )
                          }
                        />
                      </label>
                      <div className="settings-grid">
                        <label className="settings-field">
                          <span>Typography family</span>
                          <select
                            value={appearance.typographyFamily}
                            onChange={(event) =>
                              updateAppearance(
                                "typographyFamily",
                                event.target.value as AppearanceSettings["typographyFamily"],
                              )
                            }
                          >
                            <option value="system">System UI</option>
                            <option value="segoe">Segoe UI</option>
                            <option value="rounded">Rounded display</option>
                            <option value="mono">Monospace</option>
                          </select>
                        </label>
                        <label className="settings-field">
                          <span>Typography weight</span>
                          <select
                            value={appearance.typographyWeight}
                            onChange={(event) =>
                              updateAppearance(
                                "typographyWeight",
                                Math.round(clampNumber(Number(event.target.value), 300, 700)),
                              )
                            }
                          >
                            {[300, 400, 500, 600, 700].map((weight) => (
                              <option key={weight} value={weight}>
                                {weight}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <label className="settings-field">
                        <span>
                          Typography size <output>{appearance.typographySize}px</output>
                        </span>
                        <input
                          type="range"
                          min={13}
                          max={20}
                          step={1}
                          value={appearance.typographySize}
                          onChange={(event) =>
                            updateAppearance(
                              "typographySize",
                              Math.round(clampNumber(Number(event.target.value), 13, 20)),
                            )
                          }
                        />
                      </label>
                    </section>

                    <section className="settings-control-group" aria-label="Effects">
                      <h4>Surface effects</h4>
                      <div className="settings-check-grid">
                        {(
                          [
                            ["enableBlur", "Background blur", "Uses the material blur radius."],
                            ["enableTransparency", "Transparency", "Lets the window backdrop show through surfaces."],
                            ["enableGlow", "Edge glow", "Highlights desktop-control activity."],
                            ["enableShadows", "Shadows", "Soft elevation for cards and dialogs."],
                            ["enableRefraction", "Refraction", "Subtle rim refraction token on glass surfaces."],
                            ["enableHighlights", "Highlights", "Top-edge light on raised surfaces."],
                          ] as const
                        ).map(([key, label, hint]) => (
                          <label className="settings-check" key={key}>
                            <input
                              type="checkbox"
                              checked={appearance[key]}
                              onChange={(event) => updateAppearance(key, event.target.checked)}
                            />
                            <span>
                              {label}
                              <small>{hint}</small>
                            </span>
                          </label>
                        ))}
                      </div>
                    </section>
                  </div>
                )}

                {section === "general" && (
                  <div className="settings-section">
                    <h3>General</h3>
                    <p className="settings-hint">Defaults for new providers and attachments.</p>
                    <label className="settings-field">
                      <span>Default thinking level for new providers</span>
                      <select
                        value={draft.defaultThinkingLevel}
                        onChange={(event) =>
                          setDraft({ ...draft, defaultThinkingLevel: event.target.value })
                        }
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
                        onChange={(event) =>
                          setDraft({ ...draft, includeAttachmentText: event.target.checked })
                        }
                      />
                      <span>
                        Include extracted text from text documents in the model prompt
                        <small>Images are always sent as real image content; binary files stay accessible through workspace tools.</small>
                      </span>
                    </label>
                  </div>
                )}

                {section === "startup" && (
                  <div className="settings-section">
                    <h3>Startup</h3>
                    <p className="settings-hint">
                      These preferences are applied after Droid loads settings from the host.
                    </p>
                    <label className="settings-check">
                      <input
                        type="checkbox"
                        checked={appearance.openSidebarOnLaunch}
                        onChange={(event) =>
                          updateAppearance("openSidebarOnLaunch", event.target.checked)
                        }
                      />
                      <span>
                        Open the sidebar on launch
                        <small>Compact windows always start with the sidebar closed until opened.</small>
                      </span>
                    </label>
                    <div className="settings-card settings-card--readonly">
                      <div>
                        <strong>Window geometry</strong>
                        <span>
                          Windows manages the native title bar and window frame; custom window-size
                          persistence is not configurable in this build.
                        </span>
                      </div>
                    </div>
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
                        {cua.lease && lastHeartbeat !== null && (
                          <p className="settings-hint">
                            Heartbeat: {new Date(lastHeartbeat).toLocaleTimeString()}
                            {typeof cua.leaseTtlMs === "number"
                              ? ` · lease TTL ${Math.ceil(cua.leaseTtlMs / 1000)}s`
                              : ""}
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
                    {cua?.lastError && (
                      <dl className="settings-diagnostics settings-diagnostics--compact">
                        <div>
                          <dt>Error category</dt>
                          <dd>{cua.lastError.code}</dd>
                        </div>
                        <div>
                          <dt>Stage</dt>
                          <dd>{cua.lastError.stage}</dd>
                        </div>
                        <div>
                          <dt>Action</dt>
                          <dd>{cua.lastError.action}</dd>
                        </div>
                        <div>
                          <dt>Fatal</dt>
                          <dd>{cua.lastError.fatal ? "yes" : "no"}</dd>
                        </div>
                      </dl>
                    )}
                    <p className="settings-hint">
                      Background actions are attempted first and never retried in the foreground after a
                      background refusal. UAC prompts and elevated windows remain governed by Windows UIPI.
                    </p>
                    {runtime?.state === "ready" && (
                      <p className="settings-hint">
                        Tip: when Droid is using the desktop, the edge of the window glows periwinkle and Take Control
                        stops scheduling further actions.
                      </p>
                    )}
                  </div>
                )}

                {section === "memory" && (
                  <div className="settings-section">
                    <h3>Memory &amp; data</h3>
                    <p className="settings-hint">
                      Droid keeps user settings in the host data folder and uses the Pi runtime&apos;s
                      single workspace/session store. Memory editing and import/export controls are not
                      implemented in this build, so no inactive controls are shown.
                    </p>
                    <dl className="settings-diagnostics">
                      <div>
                        <dt>Authorized workspace folders</dt>
                        <dd>{draft.workspaceRoots.length}</dd>
                      </div>
                      <div>
                        <dt>Settings storage</dt>
                        <dd>{health?.status === "ready" ? "host data folder" : "host-managed"}</dd>
                      </div>
                      <div>
                        <dt>Log directory</dt>
                        <dd>{health?.logDirectory ?? "unknown"}</dd>
                      </div>
                    </dl>
                  </div>
                )}

                {section === "voice" && (
                  <div className="settings-section">
                    <h3>Voice &amp; notifications</h3>
                    <p className="settings-hint">
                      Voice input, spoken replies and notification rules are not available in this
                      Windows build yet. Approval and control dialogs remain visible inside Droid.
                    </p>
                    <div className="settings-card settings-card--readonly">
                      <div>
                        <strong>Not configured</strong>
                        <span>No microphone or speech-model permissions are requested by this build.</span>
                      </div>
                    </div>
                  </div>
                )}

                {section === "accessibility" && (
                  <div className="settings-section">
                    <h3>Accessibility</h3>
                    <p className="settings-hint">
                      Keyboard access works across the sidebar, chat, dialogs and settings. Reduced-motion
                      preferences live in Appearance and are shared by CSS and Dash.
                    </p>
                    <label className="settings-check">
                      <input
                        type="checkbox"
                        checked={appearance.alwaysShowFocus}
                        onChange={(event) =>
                          updateAppearance("alwaysShowFocus", event.target.checked)
                        }
                      />
                      <span>
                        Always show keyboard focus rings
                        <small>Useful for high-contrast themes or when using keyboard navigation frequently.</small>
                      </span>
                    </label>
                    <dl className="settings-diagnostics">
                      <div><dt>Ctrl + K</dt><dd>Focus the message composer</dd></div>
                      <div><dt>Tab / Shift + Tab</dt><dd>Move through controls and dialog focus traps</dd></div>
                      <div><dt>Escape</dt><dd>Close dialogs and the compact sidebar</dd></div>
                      <div><dt>Enter / Space</dt><dd>Activate Dash and standard buttons</dd></div>
                    </dl>
                  </div>
                )}

                {section === "privacy" && (
                  <div className="settings-section">
                    <h3>Privacy</h3>
                    <p className="settings-hint">
                      Droid stores non-secret preferences in its local data folder. Provider credentials
                      are kept by the host&apos;s protected secret storage and are never written into
                      settings.json or exposed to Pi tool environments.
                    </p>
                    <dl className="settings-diagnostics">
                      <div><dt>Settings payload</dt><dd>Non-secret preferences only</dd></div>
                      <div><dt>Provider keys</dt><dd>Host-protected secret storage</dd></div>
                      <div><dt>Telemetry</dt><dd>Not added by this build</dd></div>
                      <div><dt>Network</dt><dd>Only configured provider endpoints</dd></div>
                    </dl>
                  </div>
                )}

                {section === "updates" && (
                  <div className="settings-section">
                    <h3>Updates</h3>
                    <p className="settings-hint">
                      Droid for Windows is updated by installing a newer signed/verified setup package.
                      Automatic background updates are not implemented in this build.
                    </p>
                    <dl className="settings-diagnostics">
                      <div><dt>Application</dt><dd>Droid for Windows</dd></div>
                      <div><dt>Pi runtime</dt><dd>{runtime?.piVersion ?? "unknown"}</dd></div>
                      <div><dt>Update channel</dt><dd>Manual installer</dd></div>
                    </dl>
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

                {section === "about" && (
                  <div className="settings-section">
                    <h3>About</h3>
                    <div className="settings-preview">
                      <Dash size={54} feel="happy" interactive className="settings-preview__dash" label="Dash, the Droid mascot" />
                      <div>
                        <strong>Droid for Windows</strong>
                        <span>Local Tauri 2 + Rust host with a React interface and the bundled Pi runtime.</span>
                      </div>
                    </div>
                    <dl className="settings-diagnostics">
                      <div><dt>Settings schema</dt><dd>v{SETTINGS_SCHEMA_VERSION}</dd></div>
                      <div><dt>Pi version</dt><dd>{runtime?.piVersion ?? "unknown"}</dd></div>
                      <div><dt>Host status</dt><dd>{health?.status ?? "unknown"}</dd></div>
                    </dl>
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
                  <button type="button" className="text-button settings-reset" onClick={resetDefaults}>
                    Reset defaults
                  </button>
                  <div className="settings-actions__primary">
                    <button type="button" className="secondary-button" onClick={() => onCloseRef.current()}>
                      Cancel
                    </button>
                    <button type="button" className="button-primary" disabled={busy} onClick={() => void save()}>
                      {busy ? "Saving…" : "Save settings"}
                    </button>
                  </div>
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
