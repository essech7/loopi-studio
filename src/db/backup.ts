import { db } from "./database";

const BACKUP_FORMAT = "loopi-studio-backup";
const BACKUP_FORMAT_VERSION = 4;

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

const newTableNames = [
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

const tableNames = [
  ...legacyTableNames,
  ...newTableNames,
] as const;

type TableName = (typeof tableNames)[number];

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
  tableCounts: Record<TableName, number>;
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = reader.result;

      if (typeof result !== "string") {
        reject(new Error("Could not read an image attachment."));
        return;
      }

      const separatorIndex = result.indexOf(",");

      if (separatorIndex === -1) {
        reject(new Error("Could not encode an image attachment."));
        return;
      }

      resolve(result.slice(separatorIndex + 1));
    };

    reader.onerror = () => {
      reject(new Error("Could not read an image attachment."));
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

      return {
        ...metadata,
        blobBase64: await blobToBase64(blob),
      };
    })
  );
}

function restoreMediaAssets(records: unknown[]): unknown[] {
  return records.map((record) => {
    if (!record || typeof record !== "object") {
      throw new Error("An image attachment in the backup is invalid.");
    }

    const asset = record as Record<string, unknown>;

    if (typeof asset.blobBase64 !== "string") {
      throw new Error("An image attachment is missing its image data.");
    }

    if (typeof asset.mimeType !== "string") {
      throw new Error("An image attachment is missing its file type.");
    }

    const { blobBase64, ...metadata } = asset;

    return {
      ...metadata,
      blob: base64ToBlob(blobBase64, asset.mimeType),
    };
  });
}

export async function createBackup(): Promise<LoopiBackup> {
  await db.open();

  const [
    customers,
    yarnLots,
    yarnStockBatches,
    yarnSkeins,
    yarnAllocations,
    yarnMovements,
    mediaAssets,
    projects,
    products,
    finishedStock,
    stockMovements,
    scoopTiers,
    scoopOrders,
    scoopCardFlips,
    scoopCardAllocations,
    orders,
    orderItems,
    patterns,
    tasks,
    transactions,
    activityLogs,
    settings,
  ] = await Promise.all([
    db.customers.toArray(),
    db.yarnLots.toArray(),
    db.yarnStockBatches.toArray(),
    db.yarnSkeins.toArray(),
    db.yarnAllocations.toArray(),
    db.yarnMovements.toArray(),
    prepareMediaAssets(),
    db.projects.toArray(),
    db.products.toArray(),
    db.finishedStock.toArray(),
    db.stockMovements.toArray(),
    db.scoopTiers.toArray(),
    db.scoopOrders.toArray(),
    db.scoopCardFlips.toArray(),
    db.scoopCardAllocations.toArray(),
    db.orders.toArray(),
    db.orderItems.toArray(),
    db.patterns.toArray(),
    db.tasks.toArray(),
    db.transactions.toArray(),
    db.activityLogs.toArray(),
    db.settings.toArray(),
  ]);

  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    appName: "Loopi Studio",
    databaseVersion: db.verno,
    exportedAt: new Date().toISOString(),
    data: {
      customers,
      yarnLots,
      yarnStockBatches,
      yarnSkeins,
      yarnAllocations,
      yarnMovements,
      mediaAssets,
      projects,
      products,
      finishedStock,
      stockMovements,
      scoopTiers,
      scoopOrders,
      scoopCardFlips,
      scoopCardAllocations,
      orders,
      orderItems,
      patterns,
      tasks,
      transactions,
      activityLogs,
      settings,
    },
  };
}

export async function downloadBackup(): Promise<void> {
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
}

function validateBackup(value: unknown): LoopiBackup {
  if (!value || typeof value !== "object") {
    throw new Error("The selected file is not a valid Loopi backup.");
  }

  const backup = value as Partial<LoopiBackup>;

  if (backup.format !== BACKUP_FORMAT) {
    throw new Error("This file is not a Loopi Studio backup.");
  }

  if (
    backup.formatVersion !== 1 &&
    backup.formatVersion !== 2 &&
    backup.formatVersion !== 3 &&
    backup.formatVersion !== BACKUP_FORMAT_VERSION
  ) {
    throw new Error("This backup format is not supported.");
  }

  if (
    typeof backup.databaseVersion !== "number" ||
    backup.databaseVersion < 1 ||
    backup.databaseVersion > db.verno
  ) {
    throw new Error(
      `This backup uses database version ${backup.databaseVersion}, which this app cannot restore.`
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

  for (const tableName of newTableNames) {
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

  for (const tableName of tableNames) {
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

export async function restoreBackup(file: File): Promise<RestoreSummary> {
  const fileText = await file.text();

  let parsed: unknown;

  try {
    parsed = JSON.parse(fileText);
  } catch {
    throw new Error("The selected file is not valid JSON.");
  }

  await db.open();

  const backup = validateBackup(parsed);

  const mediaAssets = restoreMediaAssets(backup.data.mediaAssets);

  const restoreData: BackupData = {
    ...backup.data,
    mediaAssets,
  };

  const tableCounts = Object.fromEntries(
    tableNames.map((name) => [name, restoreData[name].length])
  ) as Record<TableName, number>;

  const recordCount = Object.values(tableCounts).reduce(
    (total, count) => total + count,
    0
  );

  await db.transaction(
    "rw",
    [
      db.customers,
      db.yarnLots,
      db.yarnStockBatches,
      db.yarnSkeins,
      db.yarnAllocations,
      db.yarnMovements,
      db.mediaAssets,
      db.projects,
      db.products,
      db.finishedStock,
      db.stockMovements,
      db.scoopTiers,
      db.scoopOrders,
      db.scoopCardFlips,
      db.scoopCardAllocations,
      db.orders,
      db.orderItems,
      db.patterns,
      db.tasks,
      db.transactions,
      db.activityLogs,
      db.settings,
    ],
    async () => {
      await Promise.all(
        tableNames.map((name) => db.table(name).clear())
      );

      await Promise.all([
        db.customers.bulkPut(restoreData.customers as never[]),
        db.yarnLots.bulkPut(restoreData.yarnLots as never[]),
        db.yarnStockBatches.bulkPut(restoreData.yarnStockBatches as never[]),
        db.yarnSkeins.bulkPut(restoreData.yarnSkeins as never[]),
        db.yarnAllocations.bulkPut(restoreData.yarnAllocations as never[]),
        db.yarnMovements.bulkPut(restoreData.yarnMovements as never[]),
        db.mediaAssets.bulkPut(restoreData.mediaAssets as never[]),
        db.projects.bulkPut(restoreData.projects as never[]),
        db.products.bulkPut(restoreData.products as never[]),
        db.finishedStock.bulkPut(restoreData.finishedStock as never[]),
        db.stockMovements.bulkPut(restoreData.stockMovements as never[]),
        db.scoopTiers.bulkPut(restoreData.scoopTiers as never[]),
        db.scoopOrders.bulkPut(restoreData.scoopOrders as never[]),
        db.scoopCardFlips.bulkPut(restoreData.scoopCardFlips as never[]),
        db.scoopCardAllocations.bulkPut(restoreData.scoopCardAllocations as never[]),
        db.orders.bulkPut(restoreData.orders as never[]),
        db.orderItems.bulkPut(restoreData.orderItems as never[]),
        db.patterns.bulkPut(restoreData.patterns as never[]),
        db.tasks.bulkPut(restoreData.tasks as never[]),
        db.transactions.bulkPut(restoreData.transactions as never[]),
        db.activityLogs.bulkPut(restoreData.activityLogs as never[]),
        db.settings.bulkPut(restoreData.settings as never[]),
      ]);
    }
  );

  return {
    restoredAt: new Date().toISOString(),
    recordCount,
    tableCounts,
  };
}