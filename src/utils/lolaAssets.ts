import { getCachedPreferences, type SoundCategories } from "./preferences";

export const LOOPI_LOGO_URL = "/assets/atelier/loopi-logo.webp";

export type LolaPose = {
  id: string;
  label: string;
  mood: string;
  url: string;
};

export const LOLA_POSES: LolaPose[] = [
  { id: "pose-01", label: "Shy Standing", mood: "sweet", url: "/assets/atelier/lola-pose-01.webp" },
  { id: "pose-02", label: "Hugging Yarn", mood: "cozy", url: "/assets/atelier/lola-pose-02.webp" },
  { id: "pose-03", label: "Cheer Jump", mood: "joyful", url: "/assets/atelier/lola-pose-03.webp" },
  { id: "pose-04", label: "Peeking Corner", mood: "playful", url: "/assets/atelier/lola-pose-04.webp" },
  { id: "pose-05", label: "Chin Rest Wink", mood: "dreamy", url: "/assets/atelier/lola-pose-05.webp" },
  { id: "pose-06", label: "Hook & Yarn", mood: "maker", url: "/assets/atelier/lola-pose-06.webp" },
  { id: "pose-07", label: "Holding Bunny", mood: "gentle", url: "/assets/atelier/lola-pose-07.webp" },
  { id: "pose-08", label: "Side Glance", mood: "mystic", url: "/assets/atelier/lola-pose-08.webp" },
  { id: "pose-09", label: "Pouty Sitting", mood: "waiting", url: "/assets/atelier/lola-pose-09.webp" },
  { id: "pose-10", label: "Sleeping", mood: "calm", url: "/assets/atelier/lola-pose-10.webp" },
  { id: "pose-11", label: "Yarn Heart", mood: "lucky", url: "/assets/atelier/lola-pose-11.webp" },
  { id: "pose-12", label: "Back View", mood: "mystery", url: "/assets/atelier/lola-pose-12.webp" },
];

export function getLolaPoseUrl(poseId?: string): string {
  const found = LOLA_POSES.find((p) => p.id === poseId);
  return found?.url ?? LOLA_POSES[5].url;
}

export const ALLOWED_PATTERN_EXTENSIONS = [".pdf", ".docx", ".txt", ".jpg", ".jpeg", ".png"] as const;
export const ALLOWED_PATTERN_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "image/jpeg",
  "image/png",
]);
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;
export const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function validatePatternFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_PATTERN_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasAllowedExt) {
    return "Unsupported format. Upload PDF, DOCX, TXT, JPG, or PNG files only.";
  }
  if (file.type && !ALLOWED_PATTERN_MIMES.has(file.type)) {
    return "This file MIME type is not allowed for pattern uploads.";
  }
  if (file.size <= 0) {
    return "The selected file is empty.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "File exceeds the 10 MB safe local storage limit.";
  }
  return null;
}

export function validateImageFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasAllowedExt) {
    return "Upload JPG, PNG, or WEBP images only.";
  }
  if (file.type && !ALLOWED_IMAGE_MIMES.has(file.type)) {
    return "Unsupported image type.";
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return "Image must be between 1 byte and 10 MB.";
  }
  return null;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Cohesive Web Audio API synthesizer — zero dependencies, strictly opt-in
let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockAtelierAudio(): void {
  getAudioContext();
}

export type AtelierSoundKind =
  | "button"
  | "menu"
  | "drawer"
  | "page"
  | "shuffle"
  | "flick"
  | "land"
  | "flip"
  | "select"
  | "save"
  | "task-done"
  | "order-done"
  | "pack-done"
  | "delivery"
  | "lucky"
  | "gold"
  | "complete";

const SOUND_CATEGORY_MAP: Record<AtelierSoundKind, keyof SoundCategories> = {
  button: "ui",
  menu: "ui",
  drawer: "ui",
  page: "ui",
  select: "ui",
  shuffle: "cards",
  flick: "cards",
  land: "cards",
  flip: "cards",
  save: "saves",
  "task-done": "celebrations",
  "order-done": "celebrations",
  "pack-done": "celebrations",
  delivery: "celebrations",
  lucky: "celebrations",
  gold: "celebrations",
  complete: "celebrations",
};

function synthesizeSound(kind: AtelierSoundKind, volumeScale = 0.65): void {
  const ctx = getAudioContext();
  if (!ctx || volumeScale <= 0) return;

  const now = ctx.currentTime;
  const playTone = (
    freq: number,
    start: number,
    duration: number,
    gainPeak = 0.045,
    type: OscillatorType = "sine"
  ) => {
    const scaled = Math.max(0.0002, gainPeak * volumeScale);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(scaled, start + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  };

  switch (kind) {
    case "button":
      playTone(420, now, 0.045, 0.018, "triangle");
      break;
    case "menu":
    case "drawer":
      playTone(310, now, 0.075, 0.02, "sine");
      playTone(415, now + 0.03, 0.09, 0.018, "sine");
      break;
    case "page":
      playTone(349.23, now, 0.08, 0.014, "sine");
      break;
    case "select":
      playTone(493.88, now, 0.065, 0.022, "triangle");
      break;
    case "shuffle":
      playTone(255, now, 0.075, 0.026, "triangle");
      playTone(315, now + 0.055, 0.075, 0.026, "triangle");
      playTone(285, now + 0.11, 0.075, 0.024, "triangle");
      break;
    case "flick":
      playTone(390, now, 0.07, 0.028, "triangle");
      playTone(510, now + 0.035, 0.09, 0.02, "sine");
      break;
    case "land":
      playTone(195, now, 0.08, 0.03, "triangle");
      break;
    case "flip":
      playTone(523.25, now, 0.18, 0.038, "sine");
      break;
    case "save":
      playTone(440, now, 0.12, 0.028, "sine");
      playTone(587.33, now + 0.065, 0.16, 0.028, "sine");
      break;
    case "task-done":
      playTone(523.25, now, 0.13, 0.032, "sine");
      playTone(659.25, now + 0.06, 0.22, 0.032, "sine");
      break;
    case "pack-done":
      playTone(392, now, 0.14, 0.032, "triangle");
      playTone(523.25, now + 0.07, 0.2, 0.034, "sine");
      break;
    case "order-done":
    case "delivery":
      playTone(440, now, 0.18, 0.036, "sine");
      playTone(554.37, now + 0.08, 0.22, 0.036, "sine");
      playTone(659.25, now + 0.16, 0.34, 0.038, "sine");
      break;
    case "lucky":
      playTone(587.33, now, 0.22, 0.048, "sine");
      playTone(783.99, now + 0.08, 0.3, 0.044, "sine");
      playTone(987.77, now + 0.16, 0.36, 0.032, "sine");
      break;
    case "gold":
      playTone(523.25, now, 0.25, 0.052, "sine");
      playTone(659.25, now + 0.07, 0.28, 0.052, "sine");
      playTone(783.99, now + 0.14, 0.34, 0.052, "sine");
      playTone(1046.5, now + 0.22, 0.52, 0.048, "sine");
      break;
    case "complete":
      playTone(440, now, 0.25, 0.042, "sine");
      playTone(554.37, now + 0.08, 0.28, 0.042, "sine");
      playTone(659.25, now + 0.16, 0.45, 0.042, "sine");
      break;
  }
}

/**
 * Plays a gentle synthesized sound respecting global Atelier preferences.
 * Never autoplays when disabled in user preferences.
 */
export function playAtelierSound(kind: AtelierSoundKind, forcePreview = false): void {
  const prefs = getCachedPreferences();
  if (!forcePreview) {
    if (!prefs.soundEnabled) return;
    const cat = SOUND_CATEGORY_MAP[kind];
    if (!prefs.soundCategories[cat]) return;
  }
  synthesizeSound(kind, prefs.soundVolume || 0.65);
}

/** Backward-compatible card reveal chime API */
export function playCardChime(kind: "shuffle" | "flip" | "lucky" | "gold" | "complete"): void {
  const prefs = getCachedPreferences();
  synthesizeSound(kind, prefs.soundEnabled ? prefs.soundVolume : 0.65);
}

export type HapticKind = "tap" | "select" | "lucky" | "gold" | "complete";

/**
 * Safe Android vibration feedback. Silently no-ops when unsupported or disabled.
 */
export function triggerHaptic(kind: HapticKind = "tap"): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  const prefs = getCachedPreferences();
  if (!prefs.hapticsEnabled) return;
  try {
    const pattern: number | number[] =
      kind === "gold"
        ? [18, 45, 28, 45, 42]
        : kind === "lucky"
        ? [16, 35, 22]
        : kind === "complete"
        ? [20, 40, 26]
        : kind === "select"
        ? 12
        : 8;
    navigator.vibrate(pattern);
  } catch {
    // Ignore vibration permission/browser blocks
  }
}
