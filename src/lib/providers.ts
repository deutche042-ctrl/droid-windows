import { invoke } from "@tauri-apps/api/core";

export const PROVIDER_APIS = ["openai-completions", "openai-responses"] as const;
export type ProviderApi = (typeof PROVIDER_APIS)[number];

export const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

export interface ProviderModel {
  id: string;
  name?: string;
  contextWindow?: number;
  maxTokens?: number;
  reasoning?: boolean;
  thinkingLevels?: string[];
  /** null/undefined means the provider did not report vision support. */
  image?: boolean | null;
}

export interface ProviderConfig {
  name: string;
  baseUrl: string;
  api: ProviderApi;
  model: string;
  contextWindow: number;
  maxTokens: number;
  reasoning: boolean;
  thinkingLevels: string[];
  thinkingLevel: string;
  thinkingFormat?: string | null;
  models: ProviderModel[];
}

export interface ProviderView extends ProviderConfig {
  hasApiKey: boolean;
}

export interface RuntimeStatus {
  state: string;
  message: string;
  nodeAvailable: boolean;
  piAvailable: boolean;
  adapterAvailable: boolean;
  providerConfigured: boolean;
  piVersion?: string | null;
}

export function getRuntimeStatus(): Promise<RuntimeStatus> {
  return invoke<RuntimeStatus>("runtime_status");
}

export function getProvider(): Promise<ProviderView> {
  return invoke<ProviderView>("provider_get");
}

export function saveProvider(config: ProviderConfig, apiKey: string | null): Promise<ProviderView> {
  return invoke<ProviderView>("provider_save", { config, apiKey });
}

export function fetchProviderModels(baseUrl: string, apiKey: string | null): Promise<ProviderModel[]> {
  return invoke<ProviderModel[]>("provider_fetch_models", { baseUrl, apiKey });
}

export function testProvider(config: ProviderConfig, apiKey: string | null): Promise<string> {
  return invoke<string>("provider_test", { config, apiKey });
}
