import Dexie, { type EntityTable } from "dexie";

// All records use local IDs and timestamps.
// Money is stored as integer millimes (1 TND = 1000 millimes).

export type BaseRecord = {
  id: string;
  createdAt: string;
  updatedAt: string;
};

export type Customer = BaseRecord & {
  name: string;
  phone?: string;
  email?: string;
  instagram?: string;
  address?: string;
  notes?: string;
};

export type YarnLot = BaseRecord & {
  brand: string;
  yarnName: string;
  color: string;
  colorCode?: string;
  weightCategory?: string;
  totalWeightGrams: number;
  remainingWeightGrams: number;
  legacyStockGrams?: number;
  isArchived?: boolean;
  purchaseCostMillimes?: number;
  supplierId?: string;
  notes?: string;
};

export type YarnStockBatch = BaseRecord & {
  yarnLotId: string;
  quantity: number;
  skeinWeightGrams: number;
  purchaseDate?: string;
  supplierId?: string;
  purchaseCostMillimes?: number;
  notes?: string;
};

export type YarnSkein = BaseRecord & {
  yarnLotId: string;
  sourceBatchId?: string;
  initialWeightGrams: number;
  remainingWeightGrams: number;
  status: "available" | "depleted" | "archived";
  openedAt?: string;
  notes?: string;
};

export type YarnAllocation = BaseRecord & {
  yarnLotId: string;
  projectId: string;
  reservedGrams: number;
  consumedGrams: number;
  status: "reserved" | "partially-consumed" | "consumed" | "released";
  notes?: string;
};

export type YarnMovement = BaseRecord & {
  yarnLotId: string;
  type:
    | "purchase"
    | "opened"
    | "reservation"
    | "release"
    | "consumption"
    | "adjustment"
    | "waste"
    | "legacy-migration";
  quantityGrams: number;
  quantitySkeins?: number;
  referenceType?: "project" | "batch" | "skein" | "manual";
  referenceId?: string;
  description: string;
  notes?: string;
};

export type MediaAsset = BaseRecord & {
  ownerType: "yarn" | "project" | "product" | "order" | "pattern" | "other";
  ownerId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  notes?: string;
};

export type Project = BaseRecord & {
  name: string;
  status: "idea" | "planned" | "in-progress" | "paused" | "completed" | "archived";
  description?: string;
  startDate?: string;
  deadline?: string;
  completedAt?: string;
  notes?: string;
};

export type Product = BaseRecord & {
  sku?: string;
  name: string;
  category?: string;
  description?: string;
  basePriceMillimes?: number;
  productionCostMillimes?: number;
  estimatedMinutes?: number;
  difficulty?: "beginner" | "intermediate" | "advanced";
  material?: string;
  colorTheme?: string;
  weightGrams?: number;
  isActive: boolean;
};

export type FinishedStockItem = BaseRecord & {
  productId: string;
  quantityOnHand: number;
  quantityReserved: number;
  quantitySold: number;
  location?: string;
  notes?: string;
};

export type StockMovement = BaseRecord & {
  finishedStockId: string;
  type: "addition" | "reservation" | "release" | "fulfillment" | "adjustment";
  quantityChange: number;
  referenceType?: "order" | "scoop" | "manual";
  referenceId?: string;
  notes?: string;
};

export type ScoopTier = BaseRecord & {
  name: string;
  description?: string;
  startCardCount: number;
  priceMillimes: number;
  isActive: boolean;
};

export type ScoopOrder = BaseRecord & {
  orderNumber: string;
  customerId: string;
  tierId: string;
  colorThemePreference?: string;
  skipList?: string;
  notes?: string;
  status: "ordered" | "flipping" | "packed" | "shipped" | "completed" | "cancelled";
  totalMillimes: number;
};

export type ScoopCardFlip = BaseRecord & {
  scoopOrderId: string;
  cardIndex: number;
  cardType: "standard" | "purple" | "gold" | "wish-color";
  isUpgraded: boolean;
};

export type ScoopCardAllocation = BaseRecord & {
  scoopCardFlipId: string;
  finishedStockId: string;
  allocationType: "primary" | "bonus" | "upgrade";
};

export type Order = BaseRecord & {
  orderNumber: string;
  customerId?: string;
  status: "received" | "confirmed" | "in-production" | "ready" | "shipped" | "delivered" | "cancelled" | "refunded";
  orderDate: string;
  deadline?: string;
  totalMillimes: number;
  notes?: string;
};

export type OrderItem = BaseRecord & {
  orderId: string;
  productId?: string;
  description: string;
  quantity: number;
  unitPriceMillimes: number;
};

export type Pattern = BaseRecord & {
  title: string;
  description?: string;
  category?: string;
  difficulty?: "beginner" | "intermediate" | "advanced";
  hookSizeMm?: number;
  yarnWeight?: string;
  htmlContent?: string;
  isFavorite: boolean;
  notes?: string;
};

export type Task = BaseRecord & {
  title: string;
  description?: string;
  status: "todo" | "in-progress" | "done";
  priority: "low" | "medium" | "high";
  dueDate?: string;
};

export type Transaction = BaseRecord & {
  type: "income" | "expense";
  category: string;
  description: string;
  amountMillimes: number;
  date: string;
  orderId?: string;
  notes?: string;
};

export type ActivityLog = BaseRecord & {
  action: string;
  entityType: string;
  entityId?: string;
  description: string;
};

export type AppSetting = {
  key: string;
  value: unknown;
};

class LoopiDatabase extends Dexie {
  customers!: EntityTable<Customer, "id">;
  yarnLots!: EntityTable<YarnLot, "id">;
  yarnStockBatches!: EntityTable<YarnStockBatch, "id">;
  yarnSkeins!: EntityTable<YarnSkein, "id">; // wait, let's fix type
  yarnAllocations!: EntityTable<YarnAllocation, "id">;
  yarnMovements!: EntityTable<YarnMovement, "id">;
  mediaAssets!: EntityTable<MediaAsset, "id">;
  projects!: EntityTable<Project, "id">;
  products!: EntityTable<Product, "id">;
  finishedStock!: EntityTable<FinishedStockItem, "id">;
  stockMovements!: EntityTable<StockMovement, "id">;
  scoopTiers!: EntityTable<ScoopTier, "id">;
  scoopOrders!: EntityTable<ScoopOrder, "id">;
  scoopCardFlips!: EntityTable<ScoopCardFlip, "id">;
  scoopCardAllocations!: EntityTable<ScoopCardAllocation, "id">;
  orders!: EntityTable<Order, "id">;
  orderItems!: EntityTable<OrderItem, "id">;
  patterns!: EntityTable<Pattern, "id">;
  tasks!: EntityTable<Task, "id">;
  transactions!: EntityTable<Transaction, "id">;
  activityLogs!: EntityTable<ActivityLog, "id">;
  settings!: EntityTable<AppSetting, "key">;

  constructor() {
    super("LoopiStudio");

    this.version(1).stores({
      customers: "id, name, phone, email",
      yarnLots: "id, brand, yarnName, color, supplierId",
      projects: "id, name, status, startDate, deadline",
      products: "id, name, category, isActive",
      orders: "id, orderNumber, customerId, status, orderDate, deadline",
      orderItems: "id, orderId, productId",
      patterns: "id, title, category, difficulty, isFavorite",
      tasks: "id, title, status, priority, dueDate",
      transactions: "id, type, category, date, orderId",
      activityLogs: "id, action, entityType, entityId, createdAt",
      settings: "key",
    });

    this.version(2).stores({
      customers: "id, name, phone, email",
      yarnLots: "id, brand, yarnName, color, supplierId",
      yarnStockBatches: "id, yarnLotId, purchaseDate, supplierId",
      yarnSkeins: "id, yarnLotId, status, sourceBatchId",
      yarnAllocations: "id, yarnLotId, projectId, status",
      yarnMovements: "id, yarnLotId, type, createdAt, referenceId",
      mediaAssets: "id, ownerType, ownerId, createdAt",
      projects: "id, name, status, startDate, deadline",
      products: "id, name, category, isActive",
      orders: "id, orderNumber, customerId, status, orderDate, deadline",
      orderItems: "id, orderId, productId",
      patterns: "id, title, category, difficulty, isFavorite",
      tasks: "id, title, status, priority, dueDate",
      transactions: "id, type, category, date, orderId",
      activityLogs: "id, action, entityType, entityId, createdAt",
      settings: "key",
    });

    this.version(3).stores({
      customers: "id, name, phone, email",
      yarnLots: "id, brand, yarnName, color, supplierId",
      yarnStockBatches: "id, yarnLotId, purchaseDate, supplierId",
      yarnSkeins: "id, yarnLotId, status, sourceBatchId",
      yarnAllocations: "id, yarnLotId, projectId, status",
      yarnMovements: "id, yarnLotId, type, createdAt, referenceId",
      mediaAssets: "id, ownerType, ownerId, createdAt",
      products: "id, sku, name, category, isActive",
      finishedStock: "id, productId",
      stockMovements: "id, finishedStockId, type, createdAt",
      orders: "id, orderNumber, customerId, status, orderDate, deadline",
      orderItems: "id, orderId, productId",
      patterns: "id, title, category, difficulty, isFavorite",
      tasks: "id, title, status, priority, dueDate",
      transactions: "id, type, category, date, orderId",
      activityLogs: "id, action, entityType, entityId, createdAt",
      settings: "key",
    });

    this.version(4).stores({
      customers: "id, name, phone, email",
      yarnLots: "id, brand, yarnName, color, supplierId",
      yarnStockBatches: "id, yarnLotId, purchaseDate, supplierId",
      yarnSkeins: "id, yarnLotId, status, sourceBatchId",
      yarnAllocations: "id, yarnLotId, projectId, status",
      yarnMovements: "id, yarnLotId, type, createdAt, referenceId",
      mediaAssets: "id, ownerType, ownerId, createdAt",
      products: "id, sku, name, category, isActive",
      finishedStock: "id, productId",
      stockMovements: "id, finishedStockId, type, createdAt",
      scoopTiers: "id, name, isActive",
      scoopOrders: "id, orderNumber, customerId, tierId, status, createdAt",
      scoopCardFlips: "id, scoopOrderId",
      scoopCardAllocations: "id, scoopCardFlipId, finishedStockId",
      orders: "id, orderNumber, customerId, status, orderDate, deadline",
      orderItems: "id, orderId, productId",
      patterns: "id, title, category, difficulty, isFavorite",
      tasks: "id, title, status, priority, dueDate",
      transactions: "id, type, category, date, orderId",
      activityLogs: "id, action, entityType, entityId, createdAt",
      settings: "key",
    });
  }
}

export const db = new LoopiDatabase();

export function createId(): string {
  return crypto.randomUUID();
}

export function createTimestamps() {
  const now = new Date().toISOString();

  return {
    createdAt: now,
    updatedAt: now,
  };
}