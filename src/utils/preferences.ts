import { db } from "../db/database";

export type MotionIntensity = "full" | "subtle" | "off";

export type SoundCategories = {
  ui: boolean;
  cards: boolean;
  celebrations: boolean;
  saves: boolean;
};

export type AtelierPreferences = {
  soundEnabled: boolean;
  soundVolume: number; // 0 to 1
  soundCategories: SoundCategories;
  motionIntensity: MotionIntensity;
  hapticsEnabled: boolean;
  sidebarCollapsed: boolean;
};

export const DEFAULT_PREFERENCES: AtelierPreferences = {
  soundEnabled: false, // Strictly disabled by default until user opts in
  soundVolume: 0.65,
  soundCategories: {
    ui: true,
    cards: true,
    celebrations: true,
    saves: true,
  },
  motionIntensity: "full",
  hapticsEnabled: true,
  sidebarCollapsed: false,
};

const STORAGE_KEY = "loopi-atelier-preferences";
const DB_SETTINGS_KEY = "atelier-preferences";

let cachedPrefs: AtelierPreferences = readLocalCache();
const listeners = new Set<(prefs: AtelierPreferences) => void>();

function sanitizePreferences(raw: unknown): AtelierPreferences {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PREFERENCES };
  const r = raw as Partial<AtelierPreferences>;
  const cats = (r.soundCategories ?? {}) as Partial<SoundCategories>;
  const vol = typeof r.soundVolume === "number" && Number.isFinite(r.soundVolume)
    ? Math.max(0, Math.min(1, r.soundVolume))
    : DEFAULT_PREFERENCES.soundVolume;
  const motion: MotionIntensity =
    r.motionIntensity === "off" || r.motionIntensity === "subtle" || r.motionIntensity === "full"
      ? r.motionIntensity
      : DEFAULT_PREFERENCES.motionIntensity;

  return {
    soundEnabled: Boolean(r.soundEnabled),
    soundVolume: vol,
    soundCategories: {
      ui: cats.ui ?? DEFAULT_PREFERENCES.soundCategories.ui,
      cards: cats.cards ?? DEFAULT_PREFERENCES.soundCategories.cards,
      celebrations: cats.celebrations ?? DEFAULT_PREFERENCES.soundCategories.celebrations,
      saves: cats.saves ?? DEFAULT_PREFERENCES.soundCategories.saves,
    },
    motionIntensity: motion,
    hapticsEnabled: r.hapticsEnabled ?? DEFAULT_PREFERENCES.hapticsEnabled,
    sidebarCollapsed: Boolean(r.sidebarCollapsed),
  };
}

function readLocalCache(): AtelierPreferences {
  if (typeof window === "undefined") return { ...DEFAULT_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

function writeLocalCache(prefs: AtelierPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getCachedPreferences(): AtelierPreferences {
  return cachedPrefs;
}

export async function loadAtelierPreferences(): Promise<AtelierPreferences> {
  try {
    const row = await db.settings.get(DB_SETTINGS_KEY);
    if (row && row.value) {
      cachedPrefs = sanitizePreferences(row.value);
      writeLocalCache(cachedPrefs);
      emitPreferences(cachedPrefs);
      return cachedPrefs;
    }
  } catch {
    // Fall back to local cache if DB not ready yet
  }
  return cachedPrefs;
}

export async function saveAtelierPreferences(
  patch: Partial<AtelierPreferences> | ((prev: AtelierPreferences) => AtelierPreferences)
): Promise<AtelierPreferences> {
  const next = sanitizePreferences(
    typeof patch === "function" ? patch(cachedPrefs) : { ...cachedPrefs, ...patch }
  );
  cachedPrefs = next;
  writeLocalCache(next);
  emitPreferences(next);
  try {
    await db.settings.put({ key: DB_SETTINGS_KEY, value: next });
  } catch {
    // Local cache still reflects latest preference
  }
  return next;
}

function emitPreferences(prefs: AtelierPreferences): void {
  for (const listener of listeners) {
    listener(prefs);
  }
}

export function subscribePreferences(listener: (prefs: AtelierPreferences) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isOsReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function getEffectiveMotion(prefs: AtelierPreferences = cachedPrefs): MotionIntensity {
  if (isOsReducedMotion()) return "off";
  return prefs.motionIntensity;
}
