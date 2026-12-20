import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { CheckIcon, CloseIcon, RetryIcon } from "./Icons";
import { formatIpcError } from "../lib/ipc";
import {
  PROVIDER_APIS,
  THINKING_LEVELS,
  fetchProviderModels,
  getProvider,
  getRuntimeStatus,
  saveProvider,
  testProvider,
} from "../lib/providers";
import type { ProviderApi, ProviderConfig, ProviderModel, RuntimeStatus } from "../lib/providers";

interface ProviderSetupProps {
  open: boolean;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

const DEFAULT_PROVIDER: ProviderConfig = {
  name: "",
  baseUrl: "",
  api: "openai-completions",
  model: "",
  contextWindow: 128000,
  maxTokens: 16384,
  reasoning: true,
  thinkingLevels: [...THINKING_LEVELS],
  thinkingLevel: "off",
  models: [],
};

function configFromFields(
  name: string,
  baseUrl: string,
  api: ProviderApi,
  model: string,
  contextWindow: number,
  maxTokens: number,
  reasoning: boolean,
  thinkingLevels: string[],
  thinkingLevel: string,
  models: ProviderModel[],
): ProviderConfig {
  return {
    name: name.trim(),
    baseUrl: baseUrl.trim(),
    api,
    model: model.trim(),
    contextWindow,
    maxTokens,
    reasoning,
    thinkingLevels,
    thinkingLevel,
    models,
  };
}

export function ProviderSetup({ open, onClose, returnFocusRef }: ProviderSetupProps) {
  const modalRef = useRef<HTMLElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const focusedOnceRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [name, setName] = useState(DEFAULT_PROVIDER.name);
  const [baseUrl, setBaseUrl] = useState(DEFAULT_PROVIDER.baseUrl);
  const [api, setApi] = useState<ProviderApi>(DEFAULT_PROVIDER.api);
  const [model, setModel] = useState(DEFAULT_PROVIDER.model);
  const [contextWindow, setContextWindow] = useState(DEFAULT_PROVIDER.contextWindow);
  const [maxTokens, setMaxTokens] = useState(DEFAULT_PROVIDER.maxTokens);
  const [reasoning, setReasoning] = useState(DEFAULT_PROVIDER.reasoning);
  const [thinkingLevels, setThinkingLevels] = useState<string[]>(DEFAULT_PROVIDER.thinkingLevels);
  const [thinkingLevel, setThinkingLevel] = useState(DEFAULT_PROVIDER.thinkingLevel);
  const [models, setModels] = useState<ProviderModel[]>(DEFAULT_PROVIDER.models);
  const [apiKey, setApiKey] = useState("");
  const [hasApiKey, setHasApiKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<RuntimeStatus | null>(null);

  useEffect(() => {
    if (!open) {
      setLoading(true);
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setNotice(null);
    Promise.all([getRuntimeStatus(), getProvider()])
      .then(([status, view]) => {
        if (!active) {
          return;
        }
        setRuntime(status);
        setName(view.name ?? "");
        setBaseUrl(view.baseUrl ?? "");
        setApi((PROVIDER_APIS as readonly string[]).includes(view.api) ? view.api : "openai-completions");
        setModel(view.model ?? "");
        setContextWindow(view.contextWindow || DEFAULT_PROVIDER.contextWindow);
        setMaxTokens(view.maxTokens || DEFAULT_PROVIDER.maxTokens);
        setReasoning(view.reasoning ?? true);
        setThinkingLevels(view.thinkingLevels && view.thinkingLevels.length > 0 ? view.thinkingLevels : [...THINKING_LEVELS]);
        setThinkingLevel(view.thinkingLevel ?? "off");
        setModels(view.models ?? []);
        setHasApiKey(Boolean(view.hasApiKey));
        setApiKey("");
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(formatIpcError(loadError));
          setLoading(false);
        }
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
    const modal = modalRef.current;
    modal?.focus();

    const getFocusable = (): HTMLElement[] =>
      Array.from(modal?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? []);
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") {
        return;
      }
      const items = getFocusable();
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      const active = document.activeElement;
      if (firstItem === undefined || lastItem === undefined) {
        event.preventDefault();
        modal?.focus();
        return;
      }
      const inside = modal?.contains(active) ?? false;
      if (event.shiftKey && (active === firstItem || !inside)) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && (active === lastItem || !inside)) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      for (const element of inerted) {
        element.removeAttribute("inert");
      }
      const target = returnFocusTarget ?? previouslyFocused;
      target?.focus();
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

  const selectedModelId = model.trim();
  const effectiveModels = models.map((item) =>
    item.id.trim() === selectedModelId
      ? {
          ...item,
          contextWindow,
          maxTokens,
          reasoning,
          thinkingLevels: [...thinkingLevels],
        }
      : item,
  );
  const currentConfig = (): ProviderConfig =>
    configFromFields(
      name,
      baseUrl,
      api,
      model,
      contextWindow,
      maxTokens,
      reasoning,
      thinkingLevels,
      thinkingLevel,
      effectiveModels,
    );
  const pendingKey = apiKey.trim().length > 0 ? apiKey.trim() : null;

  const handleFetchModels = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const discovered = await fetchProviderModels(baseUrl.trim(), pendingKey);
      setModels(discovered);
      if (model.trim().length === 0 && discovered[0] !== undefined) {
        setModel(discovered[0].id);
      }
      setNotice(`Found ${discovered.length} model${discovered.length === 1 ? "" : "s"}.`);
    } catch (fetchError) {
      setError(formatIpcError(fetchError));
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const message = await testProvider(currentConfig(), pendingKey);
      setNotice(message);
    } catch (testError) {
      setError(formatIpcError(testError));
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (): Promise<void> => {
    const submittedKey = pendingKey;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveProvider(currentConfig(), submittedKey);
      setHasApiKey(Boolean(saved.hasApiKey));
      setApiKey((current) => {
        if (submittedKey !== null && current.trim() === submittedKey) {
          return "";
        }
        return current;
      });
      setNotice("Provider saved. API keys stay in Windows secure storage.");
      const status = await getRuntimeStatus();
      setRuntime(status);
    } catch (saveError) {
      setError(formatIpcError(saveError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-scrim" role="presentation" ref={scrimRef} onClick={onClose}>
      <section
        ref={modalRef}
        tabIndex={-1}
        className="provider-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="provider-modal-heading"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="provider-modal__header">
          <div>
            <h2 id="provider-modal-heading" className="provider-modal__title">
              Provider setup
            </h2>
            <p className="provider-modal__subtitle">
              {runtime === null
                ? "Loading runtime status…"
                : `Pi runtime: ${runtime.state}${runtime.piVersion ? ` · Pi ${runtime.piVersion}` : ""}`}
            </p>
          </div>
          <button type="button" className="icon-button" aria-label="Close provider setup" onClick={() => onCloseRef.current()}>
            <CloseIcon size={18} />
          </button>
        </header>

        {loading ? (
          <p className="provider-modal__state" role="status">
            Loading provider configuration…
          </p>
        ) : (
          <form
            className="provider-form"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSave();
            }}
          >
            {error !== null && (
              <div className="provider-modal__error" role="alert">
                <p>{error}</p>
              </div>
            )}
            {notice !== null && (
              <p className="provider-modal__notice" role="status">
                <CheckIcon size={15} />
                <span>{notice}</span>
              </p>
            )}
            {runtime !== null && runtime.state !== "ready" && (
              <p className="provider-modal__error" role="alert">
                {runtime.message}
              </p>
            )}

            <div className="provider-form__grid">
              <label className="provider-field">
                <span>Provider name</span>
                <input data-autofocus aria-label="Provider name" value={name} onChange={(event) => setName(event.target.value)} placeholder="My provider" autoComplete="off" />
              </label>
              <label className="provider-field">
                <span>API type</span>
                <select aria-label="API type" value={api} onChange={(event) => setApi(event.target.value as ProviderApi)}>
                  {PROVIDER_APIS.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="provider-field">
              <span>Base URL</span>
              <input
                aria-label="Base URL"
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                placeholder="https://api.example.com/v1"
                inputMode="url"
                autoComplete="off"
              />
            </label>

            <label className="provider-field">
              <span>API key</span>
              <input
                type="password"
                aria-label="API key"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={hasApiKey ? "Saved securely — leave blank to keep it" : "Enter API key"}
                autoComplete="off"
                spellCheck={false}
              />
              <span className="provider-field__hint">
                {hasApiKey ? "A key is stored in Windows DPAPI storage." : "The key is sent only to your configured provider."}
              </span>
            </label>

            <div className="provider-form__grid">
              <label className="provider-field">
                <span>Model</span>
                <input
                  aria-label="Model"
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  placeholder="model-id"
                  list="provider-model-list"
                  autoComplete="off"
                />
                <datalist id="provider-model-list">
                  {models.map((item) => (
                    <option key={item.id} value={item.id} />
                  ))}
                </datalist>
              </label>
              <label className="provider-field">
                <span>Thinking level</span>
                <select aria-label="Thinking level" value={thinkingLevel} onChange={(event) => setThinkingLevel(event.target.value)}>
                  {thinkingLevels.map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="provider-form__grid provider-form__grid--three">
              <label className="provider-field">
                <span>Context window</span>
                <input
                  type="number"
                  aria-label="Context window"
                  min={1024}
                  value={contextWindow}
                  onChange={(event) => setContextWindow(Number(event.target.value) || 0)}
                />
              </label>
              <label className="provider-field">
                <span>Max output tokens</span>
                <input
                  type="number"
                  aria-label="Max output tokens"
                  min={1}
                  value={maxTokens}
                  onChange={(event) => setMaxTokens(Number(event.target.value) || 0)}
                />
              </label>
              <label className="provider-field provider-field--checkbox">
                <input type="checkbox" aria-label="Reasoning model" checked={reasoning} onChange={(event) => setReasoning(event.target.checked)} />
                <span>Reasoning model</span>
              </label>
            </div>

            {models.length > 0 && (
              <label className="provider-field">
                <span>Discovered models</span>
                <select aria-label="Discovered models" value={model} onChange={(event) => setModel(event.target.value)}>
                  {models.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.id}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="provider-form__actions">
              <button type="button" className="secondary-button" onClick={() => void handleFetchModels()} disabled={busy || baseUrl.trim().length === 0}>
                <RetryIcon size={15} />
                <span>Fetch models</span>
              </button>
              <button type="button" className="secondary-button" onClick={() => void handleTest()} disabled={busy || baseUrl.trim().length === 0}>
                <span>Test configuration</span>
              </button>
              <button type="submit" className="button-primary" disabled={busy}>
                <span>Save provider</span>
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
