// Foundational Mutation Gateway for Loopi Studio (Phase A)
// ---------------------------------------------------------------------------
// Every genuine business-data mutation will route through this module in
// Phase B so local Dexie updates and syncOutbox entries commit atomically.
//
// CRITICAL SAFEGUARD:
// Only tables classified as synced enter `syncOutbox`.
// Device-specific preferences, temporary UI layout (`dashboard-widgets`),
// and locally computed notification scans stay strictly LOCAL-ONLY.

import { db, createId, type SyncOutboxItem } from "./database";

export type SyncTablePolicy =
  | "sync-row"          // Standard synced row with optimistic version / field merge
  | "sync-strict"       // Financial/order sensitive record — never silent LWW
  | "sync-append"       // Append-only ledger / immutable snapshot / audit log
  | "sync-ledger"       // Stock/yarn balance recomputed via signed movement RPC in Phase B
  | "sync-hybrid-state" // Computed locally; only read/dismiss/snooze state syncs
  | "sync-media"        // Metadata in Postgres, binary Blob in private Storage
  | "rpc-only"          // Exclusively mutated by server-side atomic RPC (e.g. migration)
  | "local-only";       // Never enters syncOutbox

export const SYNC_TABLE_POLICY: Readonly<Record<string, SyncTablePolicy>> = {
  // CRM & Loyalty
  customers: "sync-row",
  loyaltyCards: "rpc-only",
  loyaltyEvents: "sync-append",
  // Orders & Fulfillment
  orders: "sync-strict",
  orderItems: "sync-strict",
  customOrders: "sync-strict",
  scoopOrders: "sync-strict",
  // Mystery Scoops
  scoopTiers: "sync-row",
  scoopPacks: "sync-row",
  scoopCards: "sync-row",
  scoopSelectionSnapshots: "sync-append",
  scoopCardFlips: "sync-append",
  scoopCardAllocations: "sync-row",
  // Finances & Cash Flow
  transactions: "sync-strict",
  budgets: "sync-row",
  monthlyCashBalances: "sync-strict",
  // Inventory & Production (Phase A preserves existing local behavior; parity checked before Phase B RPC switch)
  products: "sync-row",
  finishedStock: "sync-ledger",
  stockMovements: "sync-append",
  yarnLots: "sync-ledger",
  yarnStockBatches: "sync-ledger",
  yarnSkeins: "sync-ledger",
  yarnAllocations: "sync-ledger",
  yarnMovements: "sync-append",
  projects: "sync-row",
  patterns: "sync-row",
  // Suppliers & Editable Catalogues
  suppliers: "sync-row",
  supplierCatalogueItems: "sync-row",
  customPricingCatalogue: "sync-row",
  giftsCatalogue: "sync-row",
  collections: "sync-row",
  // Studio Ops
  tasks: "sync-row",
  calendarEvents: "sync-row",
  notes: "sync-row",
  wishlistItems: "sync-row",
  brandDesigns: "sync-row",
  // Audit & Migration
  activityLogs: "sync-append",
  importBatches: "rpc-only",
  importRecords: "rpc-only",
  // Media & Hybrid
  mediaAssets: "sync-media",
  notifications: "sync-hybrid-state",
  // Settings split: default local-only unless explicitly allowlisted workspace setting
  settings: "local-only",
  // Local-only plumbing
  syncOutbox: "local-only",
  syncState: "local-only",
  syncConflicts: "local-only",
  mediaBlobCache: "local-only",
};

// Only explicit shared workspace keys in `settings` should sync (device prefs stay local)
export const SYNCED_SETTING_KEYS = new Set<string>([
  "atelier-brand-defaults",
  "loyalty-config",
]);

const DEVICE_ID_STORAGE_KEY = "loopi-device-id";

export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "non-browser";
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing) return existing;
    const fresh = createId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return createId();
  }
}

export function shouldSyncWrite(tableName: string, recordKey?: string): boolean {
  if (tableName === "settings") {
    return Boolean(recordKey && SYNCED_SETTING_KEYS.has(recordKey));
  }
  const policy = SYNC_TABLE_POLICY[tableName];
  // Never enqueue ordinary client outbox mutations for `local-only` or server `rpc-only` tables
  return Boolean(policy && policy !== "local-only" && policy !== "rpc-only");
}

const LOCAL_SEQ_KEY = "local-outbox-seq";

/**
 * Allocates a strictly monotonic local sequence number inside an active
 * `rw` Dexie transaction covering `db.syncState` so rapid writes in the same
 * millisecond never collide on `seqLocal`.
 */
async function nextLocalSeq(): Promise<number> {
  const existing = await db.syncState.get(LOCAL_SEQ_KEY);
  const next = (existing?.lastServerSeq ?? 0) + 1;
  await db.syncState.put({
    key: LOCAL_SEQ_KEY,
    deviceId: existing?.deviceId ?? getOrCreateDeviceId(),
    lastServerSeq: next,
    restoreEpoch: existing?.restoreEpoch ?? 1,
  });
  return next;
}

export function buildOutboxEntry(
  kind: SyncOutboxItem["kind"],
  entityType: string,
  entityId: string,
  payload: Record<string, unknown>,
  seqLocal: number,
  baseVersion?: number
): SyncOutboxItem {
  const now = new Date().toISOString();
  return {
    opId: createId(),
    seqLocal,
    deviceId: getOrCreateDeviceId(),
    kind,
    entityType,
    entityId,
    baseVersion,
    payload,
    status: "pending",
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Atomically writes a local business record AND conditionally enqueues an outbox
 * entry if the table is classified as synced (never `local-only` or `rpc-only`).
 * Distinguishes `"create"` from `"patch"` by checking existence inside the same transaction.
 */
export async function putBusinessRecord<T extends { id?: string; key?: string; rowVersion?: number }>(
  tableName: string,
  record: T,
  options?: { enqueueOutbox?: boolean }
): Promise<{ opId?: string; kind?: "create" | "patch"; seqLocal?: number }> {
  const entityId = record.id ?? record.key;
  if (!entityId) {
    throw new Error(`Cannot write record to "${tableName}" without id or key.`);
  }

  const enqueue = (options?.enqueueOutbox ?? true) && shouldSyncWrite(tableName, record.key);

  if (!enqueue) {
    await db.table(tableName).put(record);
    return {};
  }

  let opId = "";
  let kind: "create" | "patch" = "create";
  let seqLocal = 0;

  await db.transaction("rw", [db.table(tableName), db.syncOutbox, db.syncState], async () => {
    const existing = (await db.table(tableName).get(entityId)) as { rowVersion?: number } | undefined;
    kind = existing ? "patch" : "create";
    seqLocal = await nextLocalSeq();
    const baseVersion = record.rowVersion ?? existing?.rowVersion;
    const entry = buildOutboxEntry(
      kind,
      tableName,
      entityId,
      record as unknown as Record<string, unknown>,
      seqLocal,
      baseVersion
    );
    opId = entry.opId;
    await db.table(tableName).put(record);
    await db.syncOutbox.add(entry);
  });

  return { opId, kind, seqLocal };
}

/**
 * Atomically patches a local business record AND enqueues the patch if synced.
 */
export async function patchBusinessRecord(
  tableName: string,
  entityId: string,
  patch: Record<string, unknown>,
  baseVersion?: number,
  options?: { enqueueOutbox?: boolean }
): Promise<{ opId?: string; seqLocal?: number }> {
  const enqueue = (options?.enqueueOutbox ?? true) && shouldSyncWrite(tableName, entityId);
  const now = new Date().toISOString();
  const stampedPatch = { ...patch, updatedAt: now };

  if (!enqueue) {
    await db.table(tableName).update(entityId, stampedPatch);
    return {};
  }

  let opId = "";
  let seqLocal = 0;

  await db.transaction("rw", [db.table(tableName), db.syncOutbox, db.syncState], async () => {
    const existing = (await db.table(tableName).get(entityId)) as { rowVersion?: number } | undefined;
    seqLocal = await nextLocalSeq();
    const entry = buildOutboxEntry(
      "patch",
      tableName,
      entityId,
      stampedPatch,
      seqLocal,
      baseVersion ?? existing?.rowVersion
    );
    opId = entry.opId;
    await db.table(tableName).update(entityId, stampedPatch);
    await db.syncOutbox.add(entry);
  });

  return { opId, seqLocal };
}

/**
 * Records a soft-delete tombstone BOTH locally (`deletedAt`) and in the outbox
 * so a sign-out or failed sync never silently destroys local records.
 * Only `local-only` tables perform an immediate local hard delete.
 */
export async function enqueueSoftDelete(
  tableName: string,
  entityId: string,
  baseVersion?: number
): Promise<{ opId?: string; seqLocal?: number; softDeleted: boolean }> {
  if (!shouldSyncWrite(tableName, entityId)) {
    const policy = SYNC_TABLE_POLICY[tableName];
    if (policy === "rpc-only") {
      throw new Error(`Direct deletion of rpc-only table "${tableName}" is forbidden.`);
    }
    await db.table(tableName).delete(entityId);
    return { softDeleted: false };
  }

  const now = new Date().toISOString();
  let opId = "";
  let seqLocal = 0;

  await db.transaction("rw", [db.table(tableName), db.syncOutbox, db.syncState], async () => {
    const existing = (await db.table(tableName).get(entityId)) as { rowVersion?: number } | undefined;
    seqLocal = await nextLocalSeq();
    const entry = buildOutboxEntry(
      "delete",
      tableName,
      entityId,
      { deletedAt: now },
      seqLocal,
      baseVersion ?? existing?.rowVersion
    );
    opId = entry.opId;
    await db.table(tableName).update(entityId, { deletedAt: now, updatedAt: now });
    await db.syncOutbox.add(entry);
  });

  return { opId, seqLocal, softDeleted: true };
}

export async function getOutboxSummary(): Promise<{
  pending: number;
  conflicts: number;
  failed: number;
}> {
  const [pending, conflicts, failed] = await Promise.all([
    db.syncOutbox.where("status").anyOf(["pending", "sending"]).count(),
    db.syncOutbox.where("status").equals("conflict").count(),
    db.syncOutbox.where("status").equals("failed").count(),
  ]);
  return { pending, conflicts, failed };
}
