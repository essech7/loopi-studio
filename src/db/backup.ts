
import { db } from "./database";

const BACKUP_FORMAT = "loopi-studio-backup";
const BACKUP_FORMAT_VERSION = 1;

const tableNames = [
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

export async function createBackup(): Promise<LoopiBackup> {
  await db.open();

  const [
    customers,
    yarnLots,
    projects,
    products,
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
    db.projects.toArray(),
    db.products.toArray(),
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
      projects,
      products,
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

  if (backup.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new Error("This backup format is not supported.");
  }

  if (backup.databaseVersion !== db.verno) {
    throw new Error(
      `Database version mismatch. This backup uses version ${backup.databaseVersion}, but this app uses version ${db.verno}.`
    );
  }

  if (!backup.data || typeof backup.data !== "object") {
    throw new Error("The backup does not contain database records.");
  }

  for (const tableName of tableNames) {
    const records = backup.data[tableName];

    if (!Array.isArray(records)) {
      throw new Error(`Invalid or missing data for ${tableName}.`);
    }

    const keyField = tableName === "settings" ? "key" : "id";

    for (const record of records) {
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

  return backup as LoopiBackup;
}

export async function restoreBackup(file: File): Promise<RestoreSummary> {
  const text = await file.text();

  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("The selected file is not valid JSON.");
  }

  await db.open();

  // Validate everything before touching existing database records.
  const backup = validateBackup(parsed);

  const tableCounts = Object.fromEntries(
    tableNames.map((name) => [name, backup.data[name].length])
  ) as Record<TableName, number>;

  const recordCount = Object.values(tableCounts).reduce(
    (total, count) => total + count,
    0
  );

  // All table changes happen in one transaction.
  // If an operation fails, IndexedDB rolls back the transaction.
  await db.transaction(
    "rw",
    [
      db.customers,
      db.yarnLots,
      db.projects,
      db.products,
      db.orders,
      db.orderItems,
      db.patterns,
      db.tasks,
      db.transactions,
      db.activityLogs,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.customers.clear(),
        db.yarnLots.clear(),
        db.projects.clear(),
        db.products.clear(),
        db.orders.clear(),
        db.orderItems.clear(),
        db.patterns.clear(),
        db.tasks.clear(),
        db.transactions.clear(),
        db.activityLogs.clear(),
        db.settings.clear(),
      ]);

      await Promise.all([
        db.customers.bulkPut(backup.data.customers as never[]),
        db.yarnLots.bulkPut(backup.data.yarnLots as never[]),
        db.projects.bulkPut(backup.data.projects as never[]),
        db.products.bulkPut(backup.data.products as never[]),
        db.orders.bulkPut(backup.data.orders as never[]),
        db.orderItems.bulkPut(backup.data.orderItems as never[]),
        db.patterns.bulkPut(backup.data.patterns as never[]),
        db.tasks.bulkPut(backup.data.tasks as never[]),
        db.transactions.bulkPut(backup.data.transactions as never[]),
        db.activityLogs.bulkPut(backup.data.activityLogs as never[]),
        db.settings.bulkPut(backup.data.settings as never[]),
      ]);
    }
  );

  return {
    restoredAt: new Date().toISOString(),
    recordCount,
    tableCounts,
  };
}
