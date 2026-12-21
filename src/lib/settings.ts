import { invoke } from "@tauri-apps/api/core";

export interface AppSettings {
  theme: "system" | "dark" | "light";
  permissionMode: "full_access" | "ask";
  workspaceRoots: string[];
  defaultThinkingLevel: string;
  includeAttachmentText: boolean;
}

export interface CuaStatus {
  available: boolean;
  suspended: boolean;
  version?: string | null;
  sessionActive?: boolean;
  sessionsStarted?: number;
  restarts?: number;
  calls?: number;
  timeouts?: number;
  controlSeq?: number;
  lease?: {
    runId: string;
    conversationId: string;
    actions: number;
    leaseId?: number;
    createdAtMs?: number;
    lastActivityAtMs?: number;
    expiresAtMs?: number;
    expiresInMs?: number;
  } | null;
  lastCall?: { action: string; ok: boolean; elapsedMs: number } | null;
  lastError?: {
    code: string;
    stage: string;
    action: string;
    fatal: boolean;
    message: string;
  } | null;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  permissionMode: "ask",
  workspaceRoots: [],
  defaultThinkingLevel: "off",
  includeAttachmentText: true,
};

export function getSettings(): Promise<AppSettings> {
  try {
    return invoke<AppSettings>("settings_get");
  } catch {
    return Promise.resolve(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings: AppSettings): Promise<AppSettings> {
  return invoke<AppSettings>("settings_save", { settings });
}

export function respondApproval(id: string, approved: boolean): Promise<boolean> {
  return invoke<boolean>("approval_respond", { id, approved });
}

export function getCuaStatus(): Promise<CuaStatus> {
  try {
    return invoke<CuaStatus>("cua_status");
  } catch {
    return Promise.resolve({ available: false, suspended: false });
  }
}

export function takeControl(): Promise<{ suspended: boolean; seq?: number }> {
  return invoke<{ suspended: boolean; seq?: number }>("cua_take_control");
}

export function resumeControl(): Promise<{ suspended: boolean; seq?: number }> {
  return invoke<{ suspended: boolean; seq?: number }>("cua_resume");
}
