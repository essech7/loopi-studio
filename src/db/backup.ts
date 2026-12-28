import { db } from "./database";

const BACKUP_FORMAT = "loopi-studio-backup";
const ENCRYPTED_BACKUP_FORMAT = "loopi-studio-encrypted-backup";
const BACKUP_FORMAT_VERSION = 8;
const PBKDF2_ITERATIONS = 210_000;
const MIN_PBKDF2_ITERATIONS = 100_000;
const MAX_PBKDF2_ITERATIONS = 1_000_000;
const SUPPORTED_ENCRYPTED_KDF = "PBKDF2-SHA256";
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

const legacyTableNames = [
  "customers",
  "yarnLots",
  "projects",
  "products",
  "orders",
  "orderItems",
  "patterns",
  "tasks",
  "transactions",
  "activityLogs",
  "settings",
] as const;

const v2ToV4TableNames = [
  "yarnStockBatches",
  "yarnSkeins",
  "yarnAllocations",
  "yarnMovements",
  "mediaAssets",
  "finishedStock",
  "stockMovements",
  "scoopTiers",
  "scoopOrders",
  "scoopCardFlips",
  "scoopCardAllocations",
] as const;

const v5TableNames = [
  "scoopPacks",
  "brandDesigns",
  "calendarEvents",
  "notifications",
  "notes",
  "wishlistItems",
  "budgets",
] as const;

const v6TableNames = [
  "scoopCards",
  "scoopSelectionSnapshots",
  "customOrders",
] as const;

const v7TableNames = [
  "suppliers",
] as const;

const v8TableNames = [
  "importBatches",
  "importRecords",
  "monthlyCashBalances",
  "supplierCatalogueItems",
  "customPricingCatalogue",
  "giftsCatalogue",
  "collections",
  "loyaltyCards",
  "loyaltyEvents",
] as const;

export const BACKUP_TABLE_NAMES = [
  ...legacyTableNames,
  ...v2ToV4TableNames,
  ...v5TableNames,
  ...v6TableNames,
  ...v7TableNames,
  ...v8TableNames,
] as const;

type TableName = (typeof BACKUP_TABLE_NAMES)[number];

type BackupData = Record<TableName, unknown[]>;

export type LoopiBackup = {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  appName: string;
  databaseVersion: number;
  exportedAt: string;
  data: BackupData;
};

export type RestoreSummary = {
  restoredAt: string;
  recordCount: number;
  tableCount: number;
  tableCounts: Record<TableName, number>;
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = reader.result;

      if (typeof result !== "string") {
        reject(new Error("Could not read a stored attachment."));
        return;
      }

      const separatorIndex = result.indexOf(",");

      if (separatorIndex === -1) {
        reject(new Error("Could not encode a stored attachment."));
        return;
      }

      resolve(result.slice(separatorIndex + 1));
    };

    reader.onerror = () => {
      reject(new Error("Could not read a stored attachment."));
    };

    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new Blob([bytes], { type: mimeType });
}

async function prepareMediaAssets(): Promise<unknown[]> {
  const assets = await db.mediaAssets.toArray();

  return Promise.all(
    assets.map(async (asset) => {
      const { blob, ...metadata } = asset;

      if (blob instanceof Blob && blob.size > 0) {
        return {
          ...metadata,
          blobBase64: await blobToBase64(blob),
        };
      }

      const cached = await db.mediaBlobCache.get(asset.id);
      if (cached?.blob instanceof Blob && cached.blob.size > 0) {
        return {
          ...metadata,
          blobBase64: await blobToBase64(cached.blob),
        };
      }

      if (typeof asset.storagePath === "string" && asset.storagePath.trim().length > 0) {
        return {
          ...metadata,
          cloudStorageRefOnly: true,
          blobMissingStoragePath: asset.storagePath,
        };
      }

      if (blob instanceof Blob) {
        return {
          ...metadata,
          blobBase64: await blobToBase64(blob),
        };
      }

      throw new Error(`Attachment "${asset.filename || asset.id}" is missing its binary data and storage path.`);
    })
  );
}

function restoreMediaAssets(records: unknown[]): unknown[] {
  return records.map((record) => {
    if (!record || typeof record !== "object") {
      throw new Error("An attachment in the backup is invalid.");
    }

    const asset = record as Record<string, unknown>;

    if (
      asset.cloudStorageRefOnly === true &&
      typeof asset.storagePath === "string" &&
      asset.storagePath.trim().length > 0
    ) {
      const {
        blobBase64: _unusedBase64,
        cloudStorageRefOnly: _unusedFlag,
        blobMissingStoragePath: _unusedMissing,
        ...metadata
      } = asset;
      void _unusedBase64;
      void _unusedFlag;
      void _unusedMissing;

      const mimeType =
        typeof asset.mimeType === "string" && asset.mimeType.length > 0
          ? asset.mimeType
          : "application/octet-stream";

      return {
        ...metadata,
        mimeType,
        uploadStatus: asset.uploadStatus ?? "uploaded",
        blob: new Blob([], { type: mimeType }),
      };
    }

    if (typeof asset.blobBase64 !== "string") {
      throw new Error("An attachment is missing its binary data.");
    }

    if (typeof asset.mimeType !== "string") {
      throw new Error("An attachment is missing its file type.");
    }

    const { blobBase64, ...metadata } = asset;

    return {
      ...metadata,
      blob: base64ToBlob(blobBase64, asset.mimeType),
    };
  });
}

export async function getEstimatedMediaBackupSize(): Promise<number> {
  await db.open();
  const assets = await db.mediaAssets.toArray();
  return assets.reduce((sum, a) => sum + (a.sizeBytes || (a.blob instanceof Blob ? a.blob.size : 0) || 0), 0);
}

export async function createBackup(): Promise<LoopiBackup> {
  await db.open();

  const entries = await Promise.all(
    BACKUP_TABLE_NAMES.map(async (name) => {
      if (name === "mediaAssets") {
        return [name, await prepareMediaAssets()] as const;
      }
      return [name, await db.table(name).toArray()] as const;
    })
  );

  const data = Object.fromEntries(entries) as BackupData;

  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    appName: "Loopi Studio",
    databaseVersion: db.verno,
    exportedAt: new Date().toISOString(),
    data,
  };
}

export async function downloadBackup(): Promise<{ recordCount: number; tableCount: number; sizeBytes: number }> {
  const backup = await createBackup();
  const json = JSON.stringify(backup, null, 2);

  const blob = new Blob([json], {
    type: "application/json",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  const date = new Date().toISOString().slice(0, 10);

  link.href = url;
  link.download = `loopi-studio-backup-${date}.json`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  const recordCount = BACKUP_TABLE_NAMES.reduce(
    (sum, name) => sum + (backup.data[name]?.length ?? 0),
    0
  );

  return {
    recordCount,
    tableCount: BACKUP_TABLE_NAMES.length,
    sizeBytes: blob.size,
  };
}

function isCompatibleBackupVersionPair(formatVersion: number, databaseVersion: number): boolean {
  if (!Number.isInteger(formatVersion) || !Number.isInteger(databaseVersion)) {
    return false;
  }
  if (formatVersion < 1 || formatVersion > BACKUP_FORMAT_VERSION) {
    return false;
  }
  if (databaseVersion < 1 || databaseVersion > db.verno) {
    return false;
  }
  if (formatVersion === databaseVersion) {
    return true;
  }
  // Allow historical transition archives within the v2-v4 table band only when
  // formatVersion is at least as new as databaseVersion.
  if (formatVersion >= 2 && formatVersion <= 4 && databaseVersion >= 2 && databaseVersion <= 4) {
    return databaseVersion <= formatVersion;
  }
  return false;
}

export function validateBackup(value: unknown): LoopiBackup {
  if (!value || typeof value !== "object") {
    throw new Error("The selected file is not a valid Loopi backup.");
  }

  const backup = value as Partial<LoopiBackup>;

  if (backup.format !== BACKUP_FORMAT) {
    throw new Error("This file is not a Loopi Studio backup.");
  }

  if (
    typeof backup.formatVersion !== "number" ||
    !Number.isInteger(backup.formatVersion) ||
    backup.formatVersion < 1 ||
    backup.formatVersion > BACKUP_FORMAT_VERSION
  ) {
    throw new Error("This backup format is not supported.");
  }

  if (
    typeof backup.databaseVersion !== "number" ||
    !Number.isInteger(backup.databaseVersion) ||
    backup.databaseVersion < 1 ||
    backup.databaseVersion > db.verno
  ) {
    throw new Error(
      `This backup uses database version ${backup.databaseVersion}, which this app cannot restore.`
    );
  }

  if (!isCompatibleBackupVersionPair(backup.formatVersion, backup.databaseVersion)) {
    throw new Error(
      `Incompatible backup versions (format v${backup.formatVersion}, database v${backup.databaseVersion}).`
    );
  }

  if (!backup.data || typeof backup.data !== "object") {
    throw new Error("The backup does not contain database records.");
  }

  const sourceData = backup.data as Record<string, unknown>;
  const normalizedData = {} as BackupData;

  for (const tableName of legacyTableNames) {
    const records = sourceData[tableName];

    if (!Array.isArray(records)) {
      throw new Error(`Invalid or missing data for ${tableName}.`);
    }

    normalizedData[tableName] = records;
  }

  for (const tableName of v2ToV4TableNames) {
    const records = sourceData[tableName];

    if (records === undefined && backup.databaseVersion <= 3) {
      normalizedData[tableName] = [];
      continue;
    }

    if (!Array.isArray(records)) {
      throw new Error(`Invalid or missing data for ${tableName}.`);
    }

    normalizedData[tableName] = records;
  }

  for (const tableName of v5TableNames) {
    const records = sourceData[tableName];

    if (records === undefined && backup.databaseVersion <= 4) {
      normalizedData[tableName] = [];
      continue;
    }

    if (!Array.isArray(records)) {
      throw new Error(`Invalid or missing data for ${tableName}.`);
    }

    normalizedData[tableName] = records;
  }

  for (const tableName of v6TableNames) {
    const records = sourceData[tableName];

    if (records === undefined && backup.databaseVersion <= 5) {
      normalizedData[tableName] = [];
      continue;
    }

    if (!Array.isArray(records)) {
      throw new Error(`Invalid or missing data for ${tableName}.`);
    }

    normalizedData[tableName] = records;
  }

  for (const tableName of v7TableNames) {
    const records = sourceData[tableName];

    if (records === undefined && backup.databaseVersion <= 6) {
      normalizedData[tableName] = [];
      continue;
    }

    if (!Array.isArray(records)) {
      throw new Error(`Invalid or missing data for ${tableName}.`);
    }

    normalizedData[tableName] = records;
  }

  for (const tableName of v8TableNames) {
    const records = sourceData[tableName];

    if (records === undefined && backup.databaseVersion <= 7) {
      normalizedData[tableName] = [];
      continue;
    }

    if (!Array.isArray(records)) {
      throw new Error(`Invalid or missing data for ${tableName}.`);
    }

    normalizedData[tableName] = records;
  }

  for (const tableName of BACKUP_TABLE_NAMES) {
    const keyField = tableName === "settings" ? "key" : "id";

    for (const record of normalizedData[tableName]) {
      if (
        !record ||
        typeof record !== "object" ||
        typeof (record as Record<string, unknown>)[keyField] !== "string" ||
        !(record as Record<string, unknown>)[keyField]
      ) {
        throw new Error(`A record in ${tableName} has an invalid key.`);
      }
    }
  }

  return {
    format: BACKUP_FORMAT,
    formatVersion: backup.formatVersion,
    appName: backup.appName ?? "Loopi Studio",
    databaseVersion: backup.databaseVersion,
    exportedAt: backup.exportedAt ?? "",
    data: normalizedData,
  };
}

export type OrphanedMediaReport = {
  missingMediaAssetIds: Array<{ sourceTable: string; sourceId: string; field: string; missingAssetId: string }>;
  unlinkedMediaAssets: Array<{ mediaAssetId: string; ownerType: string; ownerId: string }>;
};

/**
 * Non-destructive read-only diagnostic helper. Never modifies or deletes data.
 */
export function findOrphanedMediaReferences(backup: LoopiBackup): OrphanedMediaReport {
  const toIdSet = (table: TableName): Set<string> => {
    const rows = backup.data[table] ?? [];
    const ids = new Set<string>();
    for (const row of rows) {
      if (row && typeof row === "object" && typeof (row as Record<string, unknown>).id === "string") {
        ids.add((row as Record<string, unknown>).id as string);
      }
    }
    return ids;
  };

  const mediaIds = toIdSet("mediaAssets");
  const ownerSets: Record<string, Set<string>> = {
    yarn: toIdSet("yarnLots"),
    project: toIdSet("projects"),
    product: toIdSet("products"),
    order: toIdSet("orders"),
    pattern: toIdSet("patterns"),
    "custom-order": toIdSet("customOrders"),
    "scoop-card": toIdSet("scoopCards"),
  };

  const missingMediaAssetIds: OrphanedMediaReport["missingMediaAssetIds"] = [];

  for (const row of backup.data.patterns ?? []) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id : "";
    for (const field of ["fileAssetId", "thumbnailAssetId"] as const) {
      const ref = rec[field];
      if (typeof ref === "string" && ref && !mediaIds.has(ref)) {
        missingMediaAssetIds.push({ sourceTable: "patterns", sourceId: id, field, missingAssetId: ref });
      }
    }
  }

  for (const row of backup.data.scoopCards ?? []) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id : "";
    const ref = rec.artworkMediaId;
    if (typeof ref === "string" && ref && !mediaIds.has(ref)) {
      missingMediaAssetIds.push({ sourceTable: "scoopCards", sourceId: id, field: "artworkMediaId", missingAssetId: ref });
    }
  }

  for (const row of backup.data.customOrders ?? []) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id : "";
    const refs = rec.attachmentAssetIds;
    if (Array.isArray(refs)) {
      for (const ref of refs) {
        if (typeof ref === "string" && ref && !mediaIds.has(ref)) {
          missingMediaAssetIds.push({ sourceTable: "customOrders", sourceId: id, field: "attachmentAssetIds", missingAssetId: ref });
        }
      }
    }
  }

  const unlinkedMediaAssets: OrphanedMediaReport["unlinkedMediaAssets"] = [];
  for (const row of backup.data.mediaAssets ?? []) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id : "";
    const ownerType = typeof rec.ownerType === "string" ? rec.ownerType : "";
    const ownerId = typeof rec.ownerId === "string" ? rec.ownerId : "";
    const ownerSet = ownerSets[ownerType];
    if (ownerSet && ownerId && !ownerSet.has(ownerId)) {
      unlinkedMediaAssets.push({ mediaAssetId: id, ownerType, ownerId });
    }
  }

  return { missingMediaAssetIds, unlinkedMediaAssets };
}

export async function restoreBackup(file: File): Promise<RestoreSummary> {
  const fileText = await file.text();

  let parsed: unknown;

  try {
    parsed = JSON.parse(fileText);
  } catch {
    throw new Error("The selected file is not valid JSON.");
  }

  return restoreBackupFromObject(parsed);
}

// ---------------------------------------------------------------------------
// Independent Passphrase-Encrypted Portable Backups (AES-256-GCM + PBKDF2)
// ---------------------------------------------------------------------------

export type EncryptedLoopiBackup = {
  format: typeof ENCRYPTED_BACKUP_FORMAT;
  formatVersion: 1;
  cipher: "AES-256-GCM";
  kdf: "PBKDF2-SHA256";
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  exportedAt: string;
  tableCount: number;
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptBackupObject(
  backup: LoopiBackup,
  passphrase: string
): Promise<EncryptedLoopiBackup> {
  if (!passphrase || passphrase.length < 8) {
    throw new Error("Use a passphrase of at least 8 characters to encrypt your backup.");
  }
  const saltBuf = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuf);
  const ivBuf = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuf);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS);
  const plaintext = new TextEncoder().encode(JSON.stringify(backup));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);

  return {
    format: ENCRYPTED_BACKUP_FORMAT,
    formatVersion: 1,
    cipher: "AES-256-GCM",
    kdf: "PBKDF2-SHA256",
    iterations: PBKDF2_ITERATIONS,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(encrypted)),
    exportedAt: backup.exportedAt,
    tableCount: BACKUP_TABLE_NAMES.length,
  };
}

function assertValidBase64String(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length % 4 !== 0 || !BASE64_PATTERN.test(value)) {
    throw new Error(`The encrypted backup has invalid ${label} metadata.`);
  }
  return value;
}

export async function decryptBackupEnvelope(
  envelope: unknown,
  passphrase: string
): Promise<LoopiBackup> {
  if (!envelope || typeof envelope !== "object") {
    throw new Error("The selected encrypted backup file is invalid.");
  }
  const enc = envelope as Partial<EncryptedLoopiBackup>;
  if (enc.format !== ENCRYPTED_BACKUP_FORMAT || enc.cipher !== "AES-256-GCM") {
    throw new Error("This file is not a Loopi encrypted backup.");
  }
  if (enc.formatVersion !== 1) {
    throw new Error("This encrypted backup format version is not supported.");
  }
  if (enc.kdf !== SUPPORTED_ENCRYPTED_KDF) {
    throw new Error("This encrypted backup uses an unsupported key derivation function.");
  }
  if (
    typeof enc.iterations !== "number" ||
    !Number.isInteger(enc.iterations) ||
    enc.iterations < MIN_PBKDF2_ITERATIONS ||
    enc.iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error(
      `Invalid PBKDF2 iteration count (${String(enc.iterations)}). Expected ${MIN_PBKDF2_ITERATIONS}–${MAX_PBKDF2_ITERATIONS}.`
    );
  }
  const saltBase64 = assertValidBase64String(enc.saltBase64, "salt");
  const ivBase64 = assertValidBase64String(enc.ivBase64, "IV");
  const ciphertextBase64 = assertValidBase64String(enc.ciphertextBase64, "ciphertext");

  const saltBytes = base64ToBytes(saltBase64);
  const ivBytes = base64ToBytes(ivBase64);
  const ciphertextBytes = base64ToBytes(ciphertextBase64);

  if (saltBytes.byteLength < 16 || ivBytes.byteLength !== 12 || ciphertextBytes.byteLength < 16) {
    throw new Error("The encrypted backup contains malformed cryptographic parameters.");
  }
  if (!passphrase) {
    throw new Error("Enter the backup passphrase to decrypt this archive.");
  }

  const key = await deriveAesKey(passphrase, saltBytes, enc.iterations);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: ivBytes },
      key,
      ciphertextBytes
    );
  } catch {
    throw new Error("Incorrect passphrase or corrupted encrypted backup file.");
  }

  const parsed: unknown = JSON.parse(new TextDecoder().decode(plaintext));
  return validateBackup(parsed);
}

export async function downloadEncryptedBackup(
  passphrase: string
): Promise<{ recordCount: number; tableCount: number; sizeBytes: number }> {
  const backup = await createBackup();
  const envelope = await encryptBackupObject(backup, passphrase);
  const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const date = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `loopi-studio-backup-${date}.enc.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  const recordCount = BACKUP_TABLE_NAMES.reduce(
    (sum, name) => sum + (backup.data[name]?.length ?? 0),
    0
  );
  return {
    recordCount,
    tableCount: BACKUP_TABLE_NAMES.length,
    sizeBytes: blob.size,
  };
}

/**
 * Restores a validated LoopiBackup object into local Dexie tables.
 *
 * Phase B coordination contract (`restore_workspace_epoch()`):
 * Once bidirectional cloud sync is enabled, local-only restore must NOT silently
 * overwrite a live cloud workspace. Instead, Phase B must coordinate restore
 * through the server-side `restore_workspace_epoch()` RPC, advance the workspace
 * sync epoch, and clear/reconcile local-only metadata tables (`syncOutbox`,
 * `syncState`, `syncConflicts`, `mediaBlobCache`) while preserving device-local
 * `settings` keys (`atelier-preferences`, `dashboard-widgets`).
 */
export async function restoreBackupFromObject(parsed: unknown): Promise<RestoreSummary> {
  await db.open();
  const backup = validateBackup(parsed);
  const mediaAssets = restoreMediaAssets(backup.data.mediaAssets);
  const restoreData: BackupData = {
    ...backup.data,
    mediaAssets,
  };
  const tableCounts = Object.fromEntries(
    BACKUP_TABLE_NAMES.map((name) => [name, restoreData[name].length])
  ) as Record<TableName, number>;
  const recordCount = Object.values(tableCounts).reduce((total, count) => total + count, 0);

  await db.transaction(
    "rw",
    BACKUP_TABLE_NAMES.map((name) => db.table(name)),
    async () => {
      await Promise.all(BACKUP_TABLE_NAMES.map((name) => db.table(name).clear()));
      await Promise.all(
        BACKUP_TABLE_NAMES.map((name) => db.table(name).bulkPut(restoreData[name] as never[]))
      );
    }
  );

  return {
    restoredAt: new Date().toISOString(),
    recordCount,
    tableCount: BACKUP_TABLE_NAMES.length,
    tableCounts,
  };
}

export async function restoreEncryptedBackup(
  file: File,
  passphrase: string
): Promise<RestoreSummary> {
  let envelope: unknown;
  try {
    envelope = JSON.parse(await file.text());
  } catch {
    throw new Error("The selected file is not valid JSON.");
  }
  const backup = await decryptBackupEnvelope(envelope, passphrase);
  return restoreBackupFromObject(backup);
}

export function isEncryptedBackupText(text: string): boolean {
  try {
    const obj = JSON.parse(text) as { format?: string };
    return obj?.format === ENCRYPTED_BACKUP_FORMAT;
  } catch {
    return false;
  }
}