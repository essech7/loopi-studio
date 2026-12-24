// Shared currency, date, and activity helpers for Loopi Studio.
// All currency values are stored as integer millimes (1 TND = 1000 millimes).

import { db, createId, createTimestamps } from "../db/database";

export function formatTnd(millimes: number | undefined | null): string {
  const safe = typeof millimes === "number" && Number.isFinite(millimes) ? millimes : 0;
  const value = safe / 1000;
  return `${value.toFixed(value % 1 === 0 ? 0 : 2)} TND`;
}

export function formatTndCompact(millimes: number): string {
  const safe = Number.isFinite(millimes) ? millimes : 0;
  const value = safe / 1000;
  return value.toFixed(value % 1 === 0 ? 0 : value * 10 % 1 === 0 ? 1 : 2);
}

export function parseTndToMillimes(input: string | number): number {
  const num = typeof input === "number" ? input : Number(input);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 1000);
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function currentMonthIso(): string {
  return todayIso().slice(0, 7);
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, "0");
  const nd = String(dt.getDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}

export function formatDateShort(iso?: string): string {
  if (!iso) return "";
  const datePart = iso.slice(0, 10);
  const [y, m, d] = datePart.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export function formatDateLong(iso?: string): string {
  if (!iso) return "";
  const datePart = iso.slice(0, 10);
  const [y, m, d] = datePart.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return "";
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return formatDateShort(iso);
}

export function monthLabel(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  if (!y || !m) return yyyyMm;
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  });
}

export async function logActivity(
  action: string,
  entityType: string,
  description: string,
  entityId?: string
): Promise<void> {
  try {
    await db.activityLogs.add({
      id: createId(),
      action,
      entityType,
      entityId,
      description,
      ...createTimestamps(),
    });
  } catch (err) {
    console.warn("Could not record activity log:", err);
  }
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
