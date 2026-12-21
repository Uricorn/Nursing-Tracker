/** The preferences the Settings tab keeps, remembered on the device. */
import type { Units } from "./logic";

export type Theme = "system" | "light" | "dark";
/** How clock times are written: the device's own format, or a fixed one. */
export type Clock = "system" | "12" | "24";

export interface Settings {
  units: Units;
  theme: Theme;
  /** Keep the screen awake while a feed or a pump runs. */
  keepAwake: boolean;
  /** Amount in ml pre-filled on the Bottle tab, so one tap logs it. */
  bottleMl: number;
  /** 12-hour times with AM/PM, 24-hour times, or whatever the device uses. */
  clock: Clock;
}

export const DEFAULT_SETTINGS: Settings = {
  units: "ml",
  theme: "system",
  keepAwake: true,
  bottleMl: 120,
  clock: "system",
};

const KEY = "nursing-tracker:settings:v1";

const isUnits = (v: unknown): v is Units => v === "ml" || v === "oz";
const isTheme = (v: unknown): v is Theme => v === "system" || v === "light" || v === "dark";
const isClock = (v: unknown): v is Clock => v === "system" || v === "12" || v === "24";
/** A bottle size that makes sense: whole ml, from 10 ml to 3 l (the same ceiling as an amount). */
const isBottleMl = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 10 && v <= 3000;

/** Defensively read stored settings: anything unreadable falls back to the default. */
export function parseSettings(raw: string | null): Settings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
  if (typeof parsed !== "object" || parsed === null) return { ...DEFAULT_SETTINGS };
  const rec = parsed as Record<string, unknown>;
  return {
    units: isUnits(rec.units) ? rec.units : DEFAULT_SETTINGS.units,
    theme: isTheme(rec.theme) ? rec.theme : DEFAULT_SETTINGS.theme,
    keepAwake: typeof rec.keepAwake === "boolean" ? rec.keepAwake : DEFAULT_SETTINGS.keepAwake,
    bottleMl: isBottleMl(rec.bottleMl) ? Math.round(rec.bottleMl) : DEFAULT_SETTINGS.bottleMl,
    clock: isClock(rec.clock) ? rec.clock : DEFAULT_SETTINGS.clock,
  };
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* storage blocked or full: the setting still applies for this visit */
  }
}

/** "system" follows the device; the CSS reads data-theme for the explicit choice. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
}
