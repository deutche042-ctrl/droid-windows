import { invoke } from "@tauri-apps/api/core";

export const SETTINGS_SCHEMA_VERSION = 2;

export type ThemeSetting = "system" | "dark" | "light";
export type PaletteSetting = "periwinkle" | "oled" | "warm" | "custom";
export type MaterialSetting = "solid" | "glass" | "acrylic" | "frosted" | "minimal";
export type MotionStyleSetting = "gentle" | "snappy" | "playful";
export type MotionIntensitySetting = "subtle" | "balanced" | "expressive";
export type DensitySetting = "compact" | "comfortable" | "spacious";
export type TypographyFamilySetting = "system" | "segoe" | "rounded" | "mono";

export interface AppearanceSettings {
  theme: ThemeSetting;
  palette: PaletteSetting;
  customAccent: string;
  material: MaterialSetting;
  animationStyle: MotionStyleSetting;
  animationIntensity: MotionIntensitySetting;
  animationSpeed: number;
  reducedMotion: boolean;
  followSystemMotion: boolean;
  density: DensitySetting;
  sidebarWidth: number;
  spacingScale: number;
  openSidebarOnLaunch: boolean;
  typographyFamily: TypographyFamilySetting;
  typographySize: number;
  typographyWeight: number;
  enableBlur: boolean;
  enableTransparency: boolean;
  enableGlow: boolean;
  enableShadows: boolean;
  enableRefraction: boolean;
  enableHighlights: boolean;
  alwaysShowFocus: boolean;
}

export interface AppSettings {
  schemaVersion: typeof SETTINGS_SCHEMA_VERSION;
  appearance: AppearanceSettings;
  permissionMode: "full_access" | "ask";
  workspaceRoots: string[];
  defaultThinkingLevel: string;
  includeAttachmentText: boolean;
  /** Legacy v1 top-level theme, accepted on load and never required in v2. */
  theme?: ThemeSetting;
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  theme: "system",
  palette: "periwinkle",
  customAccent: "#5A5FD6",
  material: "glass",
  animationStyle: "gentle",
  animationIntensity: "balanced",
  animationSpeed: 1,
  reducedMotion: false,
  followSystemMotion: true,
  density: "comfortable",
  sidebarWidth: 264,
  spacingScale: 1,
  openSidebarOnLaunch: true,
  typographyFamily: "system",
  typographySize: 15,
  typographyWeight: 400,
  enableBlur: true,
  enableTransparency: true,
  enableGlow: true,
  enableShadows: true,
  enableRefraction: false,
  enableHighlights: true,
  alwaysShowFocus: false,
};

export const DEFAULT_SETTINGS: AppSettings = {
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  appearance: { ...DEFAULT_APPEARANCE },
  permissionMode: "ask",
  workspaceRoots: [],
  defaultThinkingLevel: "off",
  includeAttachmentText: true,
};

export type AppearancePresetId = "balanced" | "calm" | "highContrast" | "oled";

export interface AppearancePreset {
  id: AppearancePresetId;
  label: string;
  description: string;
  values: Partial<AppearanceSettings>;
}

/**
 * Presets are ordinary starting values. Selecting one copies these values into
 * the editable draft; no control is locked afterwards.
 */
export const APPEARANCE_PRESETS: AppearancePreset[] = [
  {
    id: "balanced",
    label: "Balanced",
    description: "Periwinkle glass with calm motion",
    values: {
      palette: "periwinkle",
      material: "glass",
      animationStyle: "gentle",
      animationIntensity: "balanced",
      animationSpeed: 1,
      density: "comfortable",
      spacingScale: 1,
      reducedMotion: false,
      followSystemMotion: true,
      enableBlur: true,
      enableTransparency: true,
      enableGlow: true,
      enableShadows: true,
      enableRefraction: false,
      enableHighlights: true,
    },
  },
  {
    id: "calm",
    label: "Calm",
    description: "Solid surfaces, minimal motion",
    values: {
      palette: "periwinkle",
      material: "solid",
      animationStyle: "gentle",
      animationIntensity: "subtle",
      animationSpeed: 0.75,
      density: "comfortable",
      spacingScale: 1,
      reducedMotion: true,
      followSystemMotion: false,
      enableBlur: false,
      enableTransparency: false,
      enableGlow: false,
      enableShadows: false,
      enableRefraction: false,
      enableHighlights: false,
    },
  },
  {
    id: "highContrast",
    label: "High contrast",
    description: "Strong focus rings, solid cards, no blur",
    values: {
      palette: "periwinkle",
      material: "minimal",
      animationStyle: "snappy",
      animationIntensity: "subtle",
      animationSpeed: 1,
      density: "comfortable",
      spacingScale: 1.05,
      reducedMotion: true,
      followSystemMotion: false,
      enableBlur: false,
      enableTransparency: false,
      enableGlow: false,
      enableShadows: false,
      enableRefraction: false,
      enableHighlights: false,
      alwaysShowFocus: true,
    },
  },
  {
    id: "oled",
    label: "OLED",
    description: "True-black surfaces with crisp periwinkle accents",
    values: {
      palette: "oled",
      material: "solid",
      animationIntensity: "subtle",
      animationSpeed: 0.9,
      enableBlur: false,
      enableTransparency: false,
      enableGlow: true,
      enableShadows: false,
      enableRefraction: false,
      enableHighlights: false,
    },
  },
];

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
  leaseTtlMs?: number;
  lease?: {
    runId: string;
    conversationId: string;
    actions: number;
    leaseId?: number;
    createdAtMs?: number;
    lastActivityAtMs?: number;
    lastHeartbeatAtMs?: number;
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

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function asEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const roots: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") {
      continue;
    }
    const trimmed = item.trim();
    if (trimmed.length === 0 || trimmed.length > 500 || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    roots.push(trimmed);
    if (roots.length >= 16) {
      break;
    }
  }
  return roots;
}

function asAccent(value: unknown, fallback: string): string {
  if (typeof value !== "string") {
    return fallback;
  }
  const trimmed = value.trim().toUpperCase();
  return /^#[0-9A-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

/**
 * Normalizes any persisted payload into schema version 2. Legacy v1 files had
 * flat `theme` and no `schemaVersion`/`appearance`; those values are folded into
 * the nested appearance object while every other v1 field is preserved.
 */
export function normalizeSettings(input: unknown): AppSettings {
  const raw = asRecord(input) ?? {};
  const legacyTheme =
    raw.theme === "system" || raw.theme === "dark" || raw.theme === "light"
      ? raw.theme
      : undefined;
  const rawAppearance = asRecord(raw.appearance) ?? (raw as Record<string, unknown>);
  const d = DEFAULT_APPEARANCE;
  const appearance: AppearanceSettings = {
    theme: asEnum(rawAppearance.theme ?? legacyTheme, ["system", "dark", "light"], d.theme),
    palette: asEnum(
      rawAppearance.palette,
      ["periwinkle", "oled", "warm", "custom"],
      d.palette,
    ),
    customAccent: asAccent(rawAppearance.customAccent, d.customAccent),
    material: asEnum(
      rawAppearance.material,
      ["solid", "glass", "acrylic", "frosted", "minimal"],
      d.material,
    ),
    animationStyle: asEnum(
      rawAppearance.animationStyle,
      ["gentle", "snappy", "playful"],
      d.animationStyle,
    ),
    animationIntensity: asEnum(
      rawAppearance.animationIntensity,
      ["subtle", "balanced", "expressive"],
      d.animationIntensity,
    ),
    animationSpeed: Math.round(asNumber(rawAppearance.animationSpeed, d.animationSpeed, 0.5, 2) * 20) / 20,
    reducedMotion: asBoolean(rawAppearance.reducedMotion, d.reducedMotion),
    followSystemMotion: asBoolean(rawAppearance.followSystemMotion, d.followSystemMotion),
    density: asEnum(
      rawAppearance.density,
      ["compact", "comfortable", "spacious"],
      d.density,
    ),
    sidebarWidth: Math.round(asNumber(rawAppearance.sidebarWidth, d.sidebarWidth, 220, 360)),
    spacingScale: Math.round(asNumber(rawAppearance.spacingScale, d.spacingScale, 0.85, 1.25) * 20) / 20,
    openSidebarOnLaunch: asBoolean(rawAppearance.openSidebarOnLaunch, d.openSidebarOnLaunch),
    typographyFamily: asEnum(
      rawAppearance.typographyFamily,
      ["system", "segoe", "rounded", "mono"],
      d.typographyFamily,
    ),
    typographySize: Math.round(asNumber(rawAppearance.typographySize, d.typographySize, 13, 20)),
    typographyWeight:
      Math.round(asNumber(rawAppearance.typographyWeight, d.typographyWeight, 300, 700) / 100) * 100,
    enableBlur: asBoolean(rawAppearance.enableBlur, d.enableBlur),
    enableTransparency: asBoolean(rawAppearance.enableTransparency, d.enableTransparency),
    enableGlow: asBoolean(rawAppearance.enableGlow, d.enableGlow),
    enableShadows: asBoolean(rawAppearance.enableShadows, d.enableShadows),
    enableRefraction: asBoolean(rawAppearance.enableRefraction, d.enableRefraction),
    enableHighlights: asBoolean(rawAppearance.enableHighlights, d.enableHighlights),
    alwaysShowFocus: asBoolean(rawAppearance.alwaysShowFocus, d.alwaysShowFocus),
  };
  const thinking = typeof raw.defaultThinkingLevel === "string" ? raw.defaultThinkingLevel.trim() : "";
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    appearance,
    permissionMode: asEnum(raw.permissionMode, ["full_access", "ask"], DEFAULT_SETTINGS.permissionMode),
    workspaceRoots: asStringList(raw.workspaceRoots),
    defaultThinkingLevel: thinking.length > 0 ? thinking : DEFAULT_SETTINGS.defaultThinkingLevel,
    includeAttachmentText: asBoolean(raw.includeAttachmentText, DEFAULT_SETTINGS.includeAttachmentText),
  };
}

/** Validates an already-normalized settings object for saving. */
export function validateSettings(settings: AppSettings): string[] {
  const errors: string[] = [];
  if (settings.schemaVersion !== SETTINGS_SCHEMA_VERSION) {
    errors.push(`Settings schema version must be ${SETTINGS_SCHEMA_VERSION}.`);
  }
  if (settings.workspaceRoots.length > 16) {
    errors.push("At most 16 workspace folders can be configured.");
  }
  for (const root of settings.workspaceRoots) {
    const trimmed = root.trim();
    if (trimmed.length === 0 || trimmed.length > 500) {
      errors.push("Workspace folders must be non-empty paths.");
      break;
    }
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(settings.appearance.customAccent)) {
    errors.push("Custom accent must be a six-digit hex colour such as #5A5FD6.");
  }
  if (settings.appearance.sidebarWidth < 220 || settings.appearance.sidebarWidth > 360) {
    errors.push("Sidebar width must be between 220 and 360 pixels.");
  }
  if (settings.appearance.animationSpeed < 0.5 || settings.appearance.animationSpeed > 2) {
    errors.push("Animation speed must be between 0.5 and 2.");
  }
  if (settings.appearance.typographySize < 13 || settings.appearance.typographySize > 20) {
    errors.push("Typography size must be between 13 and 20 pixels.");
  }
  return errors;
}

export function applyAppearancePreset(
  current: AppearanceSettings,
  presetId: AppearancePresetId,
): AppearanceSettings {
  const preset = APPEARANCE_PRESETS.find((item) => item.id === presetId);
  return preset === undefined ? current : { ...current, ...preset.values };
}

export async function getSettings(): Promise<AppSettings> {
  try {
    const loaded = await invoke<unknown>("settings_get");
    return normalizeSettings(loaded);
  } catch {
    return normalizeSettings(DEFAULT_SETTINGS);
  }
}

export async function saveSettings(settings: AppSettings): Promise<AppSettings> {
  const errors = validateSettings(settings);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }
  const normalized = normalizeSettings(settings);
  const saved = await invoke<unknown>("settings_save", { settings: normalized });
  return normalizeSettings(saved ?? normalized);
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
